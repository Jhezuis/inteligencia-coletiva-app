import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:cors});}
function hex(b:Uint8Array){return Array.from(b).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function sha(v:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))));}
function cfg(){const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!base||!key)throw new Error("Serviço de dados indisponível.");return{base:base.replace(/\/$/,""),key};}
async function db(path:string,init:RequestInit={}){const{base,key}=cfg();const r=await fetch(base+"/rest/v1/"+path,{...init,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",...(init.headers||{})}});const t=await r.text();if(!r.ok)throw new Error("Falha ao consultar ou salvar dados da carteira.");return t?JSON.parse(t):null;}
async function authAccount(token:unknown){if(typeof token!=="string"||token.length<32||token.length>128)return null;const rows=await db("ic_community_accounts?select=id,token_expires_at,password_upgrade_required&auth_token_hash=eq."+encodeURIComponent(await sha(token))+"&limit=1");const a=Array.isArray(rows)?rows[0]:null;if(!a||!a.token_expires_at||new Date(a.token_expires_at).getTime()<Date.now()||a.password_upgrade_required)return null;return a;}
async function apiKey(){const clientId=Deno.env.get("PLUGGY_CLIENT_ID"),clientSecret=Deno.env.get("PLUGGY_CLIENT_SECRET");if(!clientId||!clientSecret)throw new Error("Credenciais Pluggy não configuradas.");const r=await fetch("https://api.pluggy.ai/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId,clientSecret})});if(!r.ok)throw new Error("Autenticação Pluggy falhou.");const d=await r.json();if(!d.apiKey)throw new Error("A Pluggy não retornou uma API Key.");return d.apiKey as string;}
async function pluggyGet(path:string,key:string){const r=await fetch("https://api.pluggy.ai"+path,{headers:{"X-API-KEY":key}});const t=await r.text();if(!r.ok)throw new Error("A Pluggy não disponibilizou um dos conjuntos de dados ("+r.status+").");return t?JSON.parse(t):{};}
async function pageResults(path:string,key:string){const d=await pluggyGet(path,key);return Array.isArray(d.results)?d.results:[];}
const ALLOWED_ORIGINS=new Set(["https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev","https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev","https://localhost","http://localhost","capacitor://localhost", "https://vytria-save-preview.inteligencia-coletiva.workers.dev"]);
function originAllowed(req:Request){const origin=req.headers.get("origin");return !origin||ALLOWED_ORIGINS.has(origin);}
function accountIdentitySignature(rows:any[]){return JSON.stringify(rows.map((r:any)=>{const p=r.payload&&typeof r.payload==="object"?r.payload:{};return {type:p.type||null,subtype:p.subtype||null,number:p.number||null,name:p.name||null,currencyCode:p.currencyCode||null,marketingName:p.marketingName||null,transferNumber:p.bankData?.transferNumber||null,creditBrand:p.creditData?.brand||null,creditLevel:p.creditData?.level||null};}).sort((a:any,b:any)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));}
Deno.serve(async(req:Request)=>{
 if(!originAllowed(req))return json({success:false,message:"Origem não autorizada."},403);
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({success:false,message:"Use POST."},405);
 try{
  const body=await req.json(),account=await authAccount(body?.auth_token);
  if(!account)return json({success:false,message:"Sessão VYTRIA inválida ou expirada. Entre novamente."},401);
  const itemId=body?.item_id;
  if(typeof itemId!=="string"||!/^[0-9a-f-]{36}$/i.test(itemId))return json({success:false,message:"Identificador de conexão inválido."},400);
  const connections=await db("vytria_pluggy_connections?select=id,account_id,pluggy_item_id,connector_name,environment,last_synced_at&pluggy_item_id=eq."+encodeURIComponent(itemId)+"&account_id=eq."+encodeURIComponent(account.id)+"&limit=1");
  const connection=Array.isArray(connections)?connections[0]:null;
  if(!connection)return json({success:false,message:"Esta conexão ainda não está vinculada à sua conta VYTRIA. Use primeiro Vincular conexão já criada."},404);
  if(String(connection.environment||"").toLowerCase()==="sandbox"&&String(connection.connector_name||"").trim()){
   const [allConnections,accountResources]=await Promise.all([
    db("vytria_pluggy_connections?select=id,pluggy_item_id,connector_name,environment,last_synced_at&account_id=eq."+encodeURIComponent(account.id)),
    db("vytria_pluggy_resources?select=connection_id,resource_type,payload&account_id=eq."+encodeURIComponent(account.id)+"&resource_type=eq.account")
   ]);
   const currentAccounts=Array.isArray(accountResources)?accountResources.filter((r:any)=>String(r.connection_id)===String(connection.id)):[];
   if(currentAccounts.length){
    const signature=accountIdentitySignature(currentAccounts);
    const peers=(Array.isArray(allConnections)?allConnections:[]).filter((c:any)=>{
     if(String(c.id)===String(connection.id))return true;
     if(String(c.environment||"").toLowerCase()!=="sandbox"||String(c.connector_name||"").toLowerCase()!==String(connection.connector_name||"").toLowerCase())return false;
     const peerAccounts=accountResources.filter((r:any)=>String(r.connection_id)===String(c.id));
     return peerAccounts.length>0&&accountIdentitySignature(peerAccounts)===signature;
    });
    if(peers.length>1){
     peers.sort((a:any,b:any)=>new Date(b.last_synced_at||0).getTime()-new Date(a.last_synced_at||0).getTime()||String(a.pluggy_item_id).localeCompare(String(b.pluggy_item_id)));
     const canonical=peers[0];
     if(String(canonical.id)!==String(connection.id)){
      return json({success:true,skipped:true,reason:"MIRRORED_SANDBOX_CONNECTION",canonical_item_id:canonical.pluggy_item_id,counts:{accounts:0,investments:0,transactions:0},message:"Sincronização ignorada: esta conexão Sandbox é um espelho de outra conexão já consolidada."});
     }
    }
   }
  }
  const key=await apiKey();
  const item=await pluggyGet("/items/"+encodeURIComponent(itemId),key);
  if(item?.clientUserId && String(item.clientUserId)!==String(account.id))return json({success:false,message:"A conexão pertence a outro usuário."},403);
  const accounts=await pageResults("/accounts?itemId="+encodeURIComponent(itemId)+"&pageSize=500&page=1",key);
  const investments=await pageResults("/investments?itemId="+encodeURIComponent(itemId)+"&pageSize=500&page=1",key);
  const records:{account_id:string;connection_id:string;pluggy_item_id:string;resource_type:string;external_id:string;payload:unknown;synced_at:string}[]=[];
  const syncedAt=new Date().toISOString();
  for(const a of accounts){if(a?.id)records.push({account_id:account.id,connection_id:connection.id,pluggy_item_id:itemId,resource_type:"account",external_id:String(a.id),payload:a,synced_at:syncedAt});}
  for(const v of investments){if(v?.id)records.push({account_id:account.id,connection_id:connection.id,pluggy_item_id:itemId,resource_type:"investment",external_id:String(v.id),payload:v,synced_at:syncedAt});}
  let transactionCount=0,transactionPages=0;
  for(const a of accounts.filter((x:any)=>x?.id)){
   let path="/v2/transactions?accountId="+encodeURIComponent(a.id),guard=0;
   while(path&&guard<10){
    const d=await pluggyGet(path,key);
    for(const tx of (Array.isArray(d.results)?d.results:[])){if(tx?.id){records.push({account_id:account.id,connection_id:connection.id,pluggy_item_id:itemId,resource_type:"transaction",external_id:String(tx.id),payload:tx,synced_at:syncedAt});transactionCount++;}}
    transactionPages++;guard++;
    if(typeof d.next==="string"&&d.next.startsWith("?"))path="/v2/transactions"+d.next;else path="";
   }
  }
  for(let i=0;i<records.length;i+=100){
   await db("vytria_pluggy_resources?on_conflict=connection_id%2Cresource_type%2Cexternal_id",{
    method:"POST",headers:{"Prefer":"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(records.slice(i,i+100))
   });
  }
  await db("vytria_pluggy_connections?id=eq."+encodeURIComponent(connection.id),{
   method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({item_status:item?.status||"UPDATED",last_synced_at:syncedAt,updated_at:syncedAt,metadata:{connector:item?.connector||null,lastSync:syncedAt}})
  });
  return json({success:true,counts:{accounts:accounts.length,investments:investments.length,transactions:transactionCount},transactionPages,syncedAt,message:"Dados da conexão importados e organizados na VYTRIA."});
 }catch(e){return json({success:false,message:e instanceof Error?e.message:"Não foi possível sincronizar a carteira."},500);}
});