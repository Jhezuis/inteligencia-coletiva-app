import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:cors});}
function hex(b:Uint8Array){return Array.from(b).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function sha(v:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))));}
function cfg(){const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!base||!key)throw new Error("Serviço de dados indisponível.");return{base:base.replace(/\/$/,""),key};}
async function db(path:string){const{base,key}=cfg();const r=await fetch(base+"/rest/v1/"+path,{headers:{apikey:key,Authorization:"Bearer "+key}});const t=await r.text();if(!r.ok)throw new Error("Não foi possível carregar os dados Sandbox.");return t?JSON.parse(t):[];}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({success:false,message:"Use POST."},405);try{
const body=await req.json(),token=body?.auth_token;
if(typeof token!=="string"||token.length<32||token.length>128)return json({success:false,message:"Sessão VYTRIA inválida."},401);
const{base,key}=cfg();const hash=await sha(token);
const ar=await db("ic_community_accounts?select=id,token_expires_at,password_upgrade_required&auth_token_hash=eq."+encodeURIComponent(hash)+"&limit=1");
const account=ar[0];if(!account||!account.token_expires_at||new Date(account.token_expires_at).getTime()<Date.now()||account.password_upgrade_required)return json({success:false,message:"Sessão VYTRIA inválida ou expirada."},401);
const rows=await db("vytria_pluggy_resources?select=resource_type,payload,external_id,synced_at&account_id=eq."+encodeURIComponent(account.id)+"&order=resource_type.asc");
const group=(type:string)=>rows.filter((r:any)=>r.resource_type===type).map((r:any)=>r.payload);
const connections=await db("vytria_pluggy_connections?select=pluggy_item_id,connector_name,item_status,last_synced_at,environment&account_id=eq."+encodeURIComponent(account.id));
return json({success:true,accounts:group("account"),investments:group("investment"),transactions:group("transaction"),connection:connections[0]||null,connections});
}catch(e){return json({success:false,message:e instanceof Error?e.message:"Não foi possível carregar a carteira Sandbox."},500);}});
