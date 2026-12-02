import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")??"";
let SERVICE_KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
try{const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")??"{}");SERVICE_KEY||=keys.default??keys.service_role??"";}catch{}
const BUCKET="ic-media",MAX_BYTES=100*1024*1024;
const ALLOWED=new Set(["image/jpeg","image/png","image/webp","image/gif","image/avif","video/mp4","video/webm","video/quicktime","video/ogg"]);
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
async function sha256(value:string){const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,"0")).join("");}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({success:false,error:"Método não permitido."},405);
 if(!SUPABASE_URL||!SERVICE_KEY)return reply({success:false,error:"Configuração segura da função incompleta."},500);
 const admin=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 async function authorize(body:Record<string,unknown>){
  const token=String(body.auth_token??""),sessionId=String(body.session_id??"");
  if(!token||!sessionId)throw new Error("Sessão inválida. Entre novamente no perfil.");
  const {data:account,error}=await admin.from("ic_community_accounts").select("id,username,username_normalized,token_expires_at").eq("auth_token_hash",await sha256(token)).maybeSingle();
  if(error)throw new Error("Não foi possível validar a conta.");
  if(!account||(account.token_expires_at&&new Date(account.token_expires_at).getTime()<=Date.now()))throw new Error("Sessão expirada. Entre novamente no perfil.");
  return {account,sessionId};
 }
 async function ownedPost(body:Record<string,unknown>){
  const {account,sessionId}=await authorize(body),postId=String(body.post_id??"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId))throw new Error("Publicação inválida.");
  const {data:post,error}=await admin.from("ic_community_posts").select("id,author_name,session_id,media_path").eq("id",postId).eq("session_id",sessionId).ilike("author_name",account.username).maybeSingle();
  if(error)throw new Error("Não foi possível verificar a publicação.");
  if(!post)throw new Error("A publicação não pertence a este perfil.");
  return {account,post};
 }
 try{
  const body=await req.json(),action=String(body.action??"");
  if(action==="prepare_upload"){
   const {account,post}=await ownedPost(body),mime=String(body.mime_type??"").toLowerCase(),size=Number(body.size_bytes);
   if(!ALLOWED.has(mime))throw new Error("Formato de mídia não permitido.");
   if(!Number.isSafeInteger(size)||size<1||size>MAX_BYTES)throw new Error("O arquivo deve ter até 100 MB.");
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov","video/ogg":"ogv"} as Record<string,string>)[mime];
   const path=`users/${account.id}/${post.id}/${crypto.randomUUID()}.${ext}`;
   const {data,error}=await admin.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
   if(error||!data?.signedUrl)throw new Error(error?.message??"Não foi possível preparar o envio.");
   return reply({success:true,path,signed_url:data.signedUrl});
  }
  if(action==="finalize_upload"){
   const {account,post}=await ownedPost(body),path=String(body.path??""),mime=String(body.mime_type??"").toLowerCase(),size=Number(body.size_bytes);
   const mediaType=mime.startsWith("image/")?"image":mime.startsWith("video/")?"video":"";
   if(!path.startsWith(`users/${account.id}/${post.id}/`)||!ALLOWED.has(mime)||!mediaType||!Number.isSafeInteger(size)||size<1||size>MAX_BYTES)throw new Error("Dados da mídia inválidos.");
   const folder=path.slice(0,path.lastIndexOf("/")),filename=path.slice(path.lastIndexOf("/")+1);
   const {data:files,error:listError}=await admin.storage.from(BUCKET).list(folder,{search:filename,limit:10});
   if(listError||!files?.some(file=>file.name===filename))throw new Error("O arquivo não foi encontrado no armazenamento.");
   const {error:updateError}=await admin.from("ic_community_posts").update({media_path:path,media_type:mediaType,media_mime_type:mime,media_size_bytes:size,updated_at:new Date().toISOString()}).eq("id",post.id).eq("session_id",post.session_id).ilike("author_name",account.username);
   if(updateError)throw new Error("O arquivo foi enviado, mas não foi possível vinculá-lo à publicação.");
   if(post.media_path&&post.media_path!==path)await admin.storage.from(BUCKET).remove([post.media_path]);
   return reply({success:true,message:"Mídia vinculada à publicação."});
  }

  if(action==="publish_text_story"){
   const {account}=await authorize(body),text=String(body.text_content??"").trim();
   if(!text||text.length>500)throw new Error("Escreva uma mensagem de até 500 caracteres.");
   const {data:story,error}=await admin.from("ic_community_stories").insert({account_id:account.id,username:account.username,text_content:text,expires_at:new Date(Date.now()+24*60*60*1000).toISOString()}).select("id,username,text_content,created_at,expires_at").single();
   if(error||!story)throw new Error("Não foi possível publicar o story.");
   return reply({success:true,story,message:"Story publicado por 24 horas."});
  }
  if(action==="prepare_story_upload"){
   const {account}=await authorize(body),mime=String(body.mime_type??"").toLowerCase(),size=Number(body.size_bytes);
   if(!ALLOWED.has(mime))throw new Error("Formato de mídia não permitido.");
   if(!Number.isSafeInteger(size)||size<1||size>MAX_BYTES)throw new Error("O arquivo deve ter até 100 MB.");
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov","video/ogg":"ogv"} as Record<string,string>)[mime];
   const path=`users/${account.id}/stories/${crypto.randomUUID()}.${ext}`;
   const {data,error}=await admin.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
   if(error||!data?.signedUrl)throw new Error(error?.message??"Não foi possível preparar o envio do story.");
   return reply({success:true,path,signed_url:data.signedUrl});
  }
  if(action==="finalize_story_upload"){
   const {account}=await authorize(body),path=String(body.path??""),mime=String(body.mime_type??"").toLowerCase(),size=Number(body.size_bytes),duration=Number(body.duration_seconds??0),caption=String(body.text_content??"").trim();
   const mediaType=mime.startsWith("image/")?"image":mime.startsWith("video/")?"video":"";
   if(!path.startsWith(`users/${account.id}/stories/`)||!ALLOWED.has(mime)||!mediaType||!Number.isSafeInteger(size)||size<1||size>MAX_BYTES||caption.length>500)throw new Error("Dados do story inválidos.");
   if(mediaType==="video"&&(!Number.isFinite(duration)||duration<=0||duration>60))throw new Error("O vídeo precisa ter no máximo 1 minuto.");
   const folder=path.slice(0,path.lastIndexOf("/")),filename=path.slice(path.lastIndexOf("/")+1);
   const {data:files,error:listError}=await admin.storage.from(BUCKET).list(folder,{search:filename,limit:10});
   if(listError||!files?.some(file=>file.name===filename))throw new Error("O arquivo não foi encontrado no armazenamento.");
   const {data:story,error}=await admin.from("ic_community_stories").insert({account_id:account.id,username:account.username,text_content:caption||null,media_path:path,media_type:mediaType,media_mime_type:mime,media_size_bytes:size,duration_seconds:mediaType==="video"?duration:null,expires_at:new Date(Date.now()+24*60*60*1000).toISOString()}).select("id,username,media_type,created_at,expires_at").single();
   if(error||!story)throw new Error("O arquivo foi enviado, mas não foi possível publicar o story.");
   return reply({success:true,story,message:"Story publicado por 24 horas."});
  }
  if(action==="stories_for_feed"){
   const now=new Date().toISOString();
   const {data:rows,error}=await admin.from("ic_community_stories").select("id,account_id,username,text_content,media_path,media_type,media_mime_type,duration_seconds,created_at,expires_at").gt("expires_at",now).order("created_at",{ascending:true}).limit(150);
   if(error)throw new Error("Não foi possível carregar os stories.");
   const stories=await Promise.all((rows??[]).map(async(story:any)=>{
    const [{data:mediaUrl},{data:account}]=await Promise.all([
      story.media_path?admin.storage.from(BUCKET).createSignedUrl(story.media_path,3600):Promise.resolve({data:null}),
      admin.from("ic_community_accounts").select("avatar_path").eq("id",story.account_id).maybeSingle()
    ]);
    let avatarUrl:string|null=null;
    if(account?.avatar_path){const {data}=await admin.storage.from(BUCKET).createSignedUrl(account.avatar_path,3600);avatarUrl=data?.signedUrl??null;}
    return (!story.media_path||mediaUrl?.signedUrl)?{id:story.id,username:story.username,text_content:story.text_content,media_type:story.media_type,media_mime_type:story.media_mime_type,duration_seconds:story.duration_seconds,created_at:story.created_at,expires_at:story.expires_at,media_url:mediaUrl?.signedUrl??null,avatar_url:avatarUrl}:null;
   }));
   const visibleStories=stories.filter(Boolean);
   const welcomeExpiresAt="2026-11-29T07:30:00.000Z";
   if(Date.now()<new Date(welcomeExpiresAt).getTime()){
    visibleStories.unshift({id:"ic-welcome-story-20261129",username:"Inteligência Coletiva",media_type:"image",media_mime_type:"image/svg+xml",created_at:"2026-11-29T06:30:00.000Z",expires_at:welcomeExpiresAt,media_url:"data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22540%22%20height%3D%22960%22%20viewBox%3D%220%200%20540%20960%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22bg%22%20x2%3D%221%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%2307152f%22%2F%3E%3Cstop%20offset%3D%22.55%22%20stop-color%3D%22%23102b59%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2307152f%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22cyan%22%3E%3Cstop%20stop-color%3D%22%2322d3ee%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23818cf8%22%2F%3E%3C%2FlinearGradient%3E%3CradialGradient%20id%3D%22glow%22%3E%3Cstop%20stop-color%3D%22%230ea5e9%22%20stop-opacity%3D%22.55%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%230ea5e9%22%20stop-opacity%3D%220%22%2F%3E%3C%2FradialGradient%3E%3C%2Fdefs%3E%3Crect%20width%3D%22540%22%20height%3D%22960%22%20fill%3D%22url(%23bg)%22%2F%3E%3Ccircle%20cx%3D%22270%22%20cy%3D%22310%22%20r%3D%22280%22%20fill%3D%22url(%23glow)%22%3E%3Canimate%20attributeName%3D%22r%22%20values%3D%22240%3B300%3B240%22%20dur%3D%225s%22%20repeatCount%3D%22indefinite%22%2F%3E%3C%2Fcircle%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%2338bdf8%22%20stroke-opacity%3D%22.3%22%3E%3Cpath%20d%3D%22M0%20690%20Q270%20570%20540%20690M0%20730%20Q270%20610%20540%20730M0%20770%20Q270%20650%20540%20770%22%2F%3E%3C%2Fg%3E%3Cg%20transform%3D%22translate(270%20205)%22%3E%3Ccircle%20r%3D%2288%22%20fill%3D%22%230b2348%22%20stroke%3D%22url(%23cyan)%22%20stroke-width%3D%225%22%2F%3E%3Cpath%20d%3D%22M0-55V55M-45-35L-15-12M45-35L15-12M-45%2035L-15%2012M45%2035L15%2012%22%20stroke%3D%22url(%23cyan)%22%20stroke-width%3D%228%22%20stroke-linecap%3D%22round%22%2F%3E%3Cg%20fill%3D%22%2322d3ee%22%3E%3Ccircle%20cx%3D%22-45%22%20cy%3D%22-35%22%20r%3D%229%22%2F%3E%3Ccircle%20cx%3D%22-45%22%20cy%3D%2235%22%20r%3D%229%22%2F%3E%3Ccircle%20cx%3D%2245%22%20cy%3D%22-35%22%20r%3D%229%22%2F%3E%3Ccircle%20cx%3D%2245%22%20cy%3D%2235%22%20r%3D%229%22%2F%3E%3Ccircle%20cy%3D%22-55%22%20r%3D%229%22%2F%3E%3Ccircle%20cy%3D%2255%22%20r%3D%229%22%2F%3E%3C%2Fg%3E%3Ccircle%20r%3D%2213%22%20fill%3D%22%23a78bfa%22%2F%3E%3C%2Fg%3E%3Ctext%20x%3D%22270%22%20y%3D%22390%22%20text-anchor%3D%22middle%22%20fill%3D%22%23fff%22%20font-family%3D%22Arial%2Csans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22700%22%3EINTELIG%C3%8ANCIA%3C%2Ftext%3E%3Ctext%20x%3D%22270%22%20y%3D%22445%22%20text-anchor%3D%22middle%22%20fill%3D%22%2322d3ee%22%20font-family%3D%22Arial%2Csans-serif%22%20font-size%3D%2248%22%20font-weight%3D%22800%22%3ECOLETIVA%3C%2Ftext%3E%3Ctext%20x%3D%22270%22%20y%3D%22510%22%20text-anchor%3D%22middle%22%20fill%3D%22%23e2e8f0%22%20font-family%3D%22Arial%2Csans-serif%22%20font-size%3D%2224%22%3EUma%20nova%20forma%20de%20conectar%20pessoas.%3C%2Ftext%3E%3Cg%20font-family%3D%22Arial%2Csans-serif%22%20text-anchor%3D%22middle%22%3E%3Crect%20x%3D%2262%22%20y%3D%22590%22%20width%3D%22416%22%20height%3D%2264%22%20rx%3D%2218%22%20fill%3D%22%2312345c%22%20stroke%3D%22%232563eb%22%2F%3E%3Ctext%20x%3D%22270%22%20y%3D%22630%22%20fill%3D%22%23fff%22%20font-size%3D%2222%22%3ECompartilhe%20ideias%2C%20fotos%20e%20v%C3%ADdeos%3C%2Ftext%3E%3Crect%20x%3D%2262%22%20y%3D%22675%22%20width%3D%22416%22%20height%3D%2264%22%20rx%3D%2218%22%20fill%3D%22%2312345c%22%20stroke%3D%22%230ea5e9%22%2F%3E%3Ctext%20x%3D%22270%22%20y%3D%22715%22%20fill%3D%22%23fff%22%20font-size%3D%2222%22%3EConhe%C3%A7a%20pessoas%20e%20interaja%3C%2Ftext%3E%3Crect%20x%3D%2262%22%20y%3D%22760%22%20width%3D%22416%22%20height%3D%2264%22%20rx%3D%2218%22%20fill%3D%22%2312345c%22%20stroke%3D%22%238b5cf6%22%2F%3E%3Ctext%20x%3D%22270%22%20y%3D%22800%22%20fill%3D%22%23fff%22%20font-size%3D%2222%22%3EConstrua%20projetos%20coletivos%3C%2Ftext%3E%3C%2Fg%3E%3Ctext%20x%3D%22270%22%20y%3D%22885%22%20text-anchor%3D%22middle%22%20fill%3D%22%23bae6fd%22%20font-family%3D%22Arial%2Csans-serif%22%20font-size%3D%2224%22%20font-weight%3D%22700%22%3EBEM-VINDO%20%C3%80%20COMUNIDADE!%3C%2Ftext%3E%3Crect%20x%3D%2275%22%20y%3D%22918%22%20width%3D%22390%22%20height%3D%225%22%20rx%3D%223%22%20fill%3D%22%2322d3ee%22%3E%3Canimate%20attributeName%3D%22opacity%22%20values%3D%22.35%3B1%3B.35%22%20dur%3D%222s%22%20repeatCount%3D%22indefinite%22%2F%3E%3C%2Frect%3E%3C%2Fsvg%3E",avatar_url:null,is_system:true});
   }
   return reply({success:true,stories:visibleStories});
  }
  if(action==="delete_story"){
   const {account}=await authorize(body),storyId=String(body.story_id??"");
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storyId))throw new Error("Story inválido.");
   const {data:story,error}=await admin.from("ic_community_stories").select("id,account_id,media_path").eq("id",storyId).eq("account_id",account.id).maybeSingle();
   if(error||!story)throw new Error("Você só pode apagar seus próprios stories.");
   const {error:deleteError}=await admin.from("ic_community_stories").delete().eq("id",storyId).eq("account_id",account.id);
   if(deleteError)throw new Error("Não foi possível apagar o story.");
   await admin.storage.from(BUCKET).remove([story.media_path]);
   return reply({success:true,message:"Story apagado."});
  }

  if(action==="prepare_profile_upload"){
   const {account}=await authorize(body),asset=String(body.asset??""),mime=String(body.mime_type??"").toLowerCase(),size=Number(body.size_bytes);
   const imageTypes=new Set(["image/jpeg","image/png","image/webp","image/gif","image/avif"]);
   if(!["avatar","cover"].includes(asset)||!imageTypes.has(mime))throw new Error("Escolha uma imagem válida para o avatar ou plano de fundo.");
   if(!Number.isSafeInteger(size)||size<1||size>10*1024*1024)throw new Error("A imagem deve ter até 10 MB.");
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif"} as Record<string,string>)[mime];
   const path=`users/${account.id}/profile/${asset}-${crypto.randomUUID()}.${ext}`;
   const {data,error}=await admin.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
   if(error||!data?.signedUrl)throw new Error(error?.message??"Não foi possível preparar o envio da imagem.");
   return reply({success:true,path,signed_url:data.signedUrl});
  }
  if(action==="finalize_profile_upload"){
   const {account}=await authorize(body),asset=String(body.asset??""),path=String(body.path??""),mime=String(body.mime_type??"").toLowerCase(),size=Number(body.size_bytes);
   const imageTypes=new Set(["image/jpeg","image/png","image/webp","image/gif","image/avif"]);
   if(!["avatar","cover"].includes(asset)||!path.startsWith(`users/${account.id}/profile/${asset}-`)||!imageTypes.has(mime)||!Number.isSafeInteger(size)||size<1||size>10*1024*1024)throw new Error("Dados da imagem do perfil inválidos.");
   const folder=path.slice(0,path.lastIndexOf("/")),filename=path.slice(path.lastIndexOf("/")+1);
   const {data:files,error:listError}=await admin.storage.from(BUCKET).list(folder,{search:filename,limit:10});
   if(listError||!files?.some(file=>file.name===filename))throw new Error("A imagem não foi encontrada no armazenamento.");
   const column=asset==="avatar"?"avatar_path":"cover_path";
   const {data:current,error:readError}=await admin.from("ic_community_accounts").select(column).eq("id",account.id).maybeSingle();
   if(readError||!current)throw new Error("Não foi possível carregar as configurações do perfil.");
   const {error:updateError}=await admin.from("ic_community_accounts").update({[column]:path,updated_at:new Date().toISOString()}).eq("id",account.id);
   if(updateError)throw new Error("A imagem foi enviada, mas não foi possível salvar no perfil.");
   const oldPath=(current as Record<string,string|null>)[column];
   if(oldPath&&oldPath!==path)await admin.storage.from(BUCKET).remove([oldPath]);
   const {data:signed}=await admin.storage.from(BUCKET).createSignedUrl(path,3600);
   return reply({success:true,asset,path,url:signed?.signedUrl??null});
  }
  if(action==="save_profile_cover_preset"){
   const {account}=await authorize(body),preset=String(body.preset??"");
   const allowed=new Set(["ic","aurora","cosmos","sunset","montanhas","praia","floresta","lago","aurora-paisagem","deserto"]);
   if(!allowed.has(preset))throw new Error("Plano de fundo inválido.");
   const {data:current,error:readError}=await admin.from("ic_community_accounts").select("cover_path").eq("id",account.id).maybeSingle();
   if(readError||!current)throw new Error("Não foi possível carregar as configurações do perfil.");
   const {error:updateError}=await admin.from("ic_community_accounts").update({cover_preset:preset,cover_path:null,updated_at:new Date().toISOString()}).eq("id",account.id);
   if(updateError)throw new Error("Não foi possível salvar o plano de fundo.");
   if(current.cover_path)await admin.storage.from(BUCKET).remove([current.cover_path]);
   return reply({success:true,preset});
  }
  if(action==="save_profile_avatar_preset"){
   const {account}=await authorize(body),preset=String(body.preset??""),gender=String(body.gender??"unspecified");
   const allowed=new Set(["ic0","ic1","ic2","ic3","ic4","ic5","ic6","ic7","ic8","ic9","ic10","ic11","ic12","ic13","ic14","ic15"]);
   if(!allowed.has(preset))throw new Error("Avatar inválido.");
   if(!["unspecified","male","female"].includes(gender))throw new Error("Gênero inválido.");
   const {error}=await admin.from("ic_community_accounts").update({avatar_preset:preset,avatar_gender:gender,avatar_path:null,updated_at:new Date().toISOString()}).eq("id",account.id);
   if(error)throw new Error("Não foi possível salvar o avatar.");
   return reply({success:true,preset,gender});
  }
  if(action==="profile_assets"){
   const usernames=Array.isArray(body.usernames)?[...new Set(body.usernames.map((v:unknown)=>String(v).trim().toLocaleLowerCase("pt-BR")).filter(v=>/^[a-z0-9_]{1,32}$/.test(v)))].slice(0,30):[];
   if(!usernames.length)return reply({success:true,profiles:{}});
   const {data:accounts,error}=await admin.from("ic_community_accounts").select("username_normalized,avatar_path,cover_path,cover_preset,avatar_preset,avatar_gender").in("username_normalized",usernames);
   if(error)throw new Error("Não foi possível carregar as imagens dos perfis.");
   const profiles:Record<string,unknown>={};
   await Promise.all((accounts??[]).map(async(account:any)=>{
    const item:Record<string,unknown>={cover_preset:account.cover_preset??"ic",avatar_preset:account.avatar_preset??"ic0",avatar_gender:account.avatar_gender??"unspecified"};
    if(account.avatar_path){const {data}=await admin.storage.from(BUCKET).createSignedUrl(account.avatar_path,3600);if(data?.signedUrl)item.avatar_url=data.signedUrl;}
    if(account.cover_path){const {data}=await admin.storage.from(BUCKET).createSignedUrl(account.cover_path,3600);if(data?.signedUrl)item.cover_url=data.signedUrl;}
    profiles[account.username_normalized]=item;
   }));
   return reply({success:true,profiles});
  }
  if(action==="media_for_posts"){
   const ids=Array.isArray(body.post_ids)?[...new Set(body.post_ids.map((v:unknown)=>String(v)).filter(v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)))].slice(0,30):[];
   if(!ids.length)return reply({success:true,posts:{}});
   const {data:rows,error}=await admin.from("ic_community_posts").select("id,media_path,media_type,media_mime_type,media_size_bytes").eq("status","published").in("id",ids).not("media_path","is",null);
   if(error)throw new Error("Não foi possível localizar as mídias das publicações.");
   const result:Record<string,unknown>={};
   await Promise.all((rows??[]).map(async(post:any)=>{
    const {data,error:signError}=await admin.storage.from(BUCKET).createSignedUrl(post.media_path,3600);
    if(!signError&&data?.signedUrl)result[post.id]={media_path:post.media_path,media_type:post.media_type,media_mime_type:post.media_mime_type,media_size_bytes:post.media_size_bytes,media_url:data.signedUrl};
   }));
   return reply({success:true,posts:result});
  }

  if(action==="likes_for_posts"){
   const ids=Array.isArray(body.post_ids)?[...new Set(body.post_ids.map((v:unknown)=>String(v)).filter(v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)))].slice(0,30):[];
   if(!ids.length)return reply({success:true,likes:{}});
   let accountId:string|null=null;
   if(body.auth_token&&body.session_id){const auth=await authorize(body);accountId=auth.account.id;}
   const {data:rows,error}=await admin.from("ic_community_post_likes").select("post_id,account_id").in("post_id",ids).limit(10000);
   if(error)throw new Error("Não foi possível carregar as curtidas.");
   const likes:Record<string,unknown>={};
   for(const id of ids){const related=(rows??[]).filter((row:any)=>row.post_id===id);likes[id]={count:related.length,liked:!!accountId&&related.some((row:any)=>row.account_id===accountId)};}
   return reply({success:true,likes});
  }
  if(action==="toggle_like"){
   const {account}=await authorize(body),postId=String(body.post_id??"");
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId))throw new Error("Publicação inválida.");
   const {data:post,error:postError}=await admin.from("ic_community_posts").select("id,status").eq("id",postId).maybeSingle();
   if(postError||!post||post.status!=="published")throw new Error("Esta publicação não está disponível para curtidas.");
   const {data:existing,error:findError}=await admin.from("ic_community_post_likes").select("id").eq("post_id",postId).eq("account_id",account.id).maybeSingle();
   if(findError)throw new Error("Não foi possível verificar sua curtida.");
   let liked:boolean;
   if(existing){const {error}=await admin.from("ic_community_post_likes").delete().eq("id",existing.id);if(error)throw new Error("Não foi possível remover a curtida.");liked=false;}
   else{const {error}=await admin.from("ic_community_post_likes").insert({post_id:postId,account_id:account.id});if(error)throw new Error("Não foi possível registrar a curtida.");liked=true;}
   const {count,error:countError}=await admin.from("ic_community_post_likes").select("id",{count:"exact",head:true}).eq("post_id",postId);
   if(countError)throw new Error("Curtida atualizada, mas não foi possível atualizar a contagem.");
   return reply({success:true,liked,count:count??0});
  }


  if(action==="comments_for_post"){
   const postId=String(body.post_id??"");
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId))throw new Error("Publicação inválida.");
   const {data:post,error:postError}=await admin.from("ic_community_posts").select("id,status").eq("id",postId).maybeSingle();
   if(postError||!post||post.status!=="published")throw new Error("Esta publicação não está disponível.");
   const {data:comments,error,count}=await admin.from("ic_community_post_comments").select("id,post_id,account_id,username,content,created_at",{count:"exact"}).eq("post_id",postId).eq("status","published").order("created_at",{ascending:true}).limit(100);
   if(error)throw new Error("Não foi possível carregar os comentários.");
   return reply({success:true,comments:comments??[],count:count??0});
  }
  if(action==="create_comment"){
   const {account}=await authorize(body),postId=String(body.post_id??""),content=String(body.content??"").trim();
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId))throw new Error("Publicação inválida.");
   if(!content||content.length>1000)throw new Error("O comentário deve ter entre 1 e 1.000 caracteres.");
   const {data:post,error:postError}=await admin.from("ic_community_posts").select("id,status").eq("id",postId).maybeSingle();
   if(postError||!post||post.status!=="published")throw new Error("Esta publicação não está disponível para comentários.");
   const {data:comment,error}=await admin.from("ic_community_post_comments").insert({post_id:postId,account_id:account.id,username:account.username,content}).select("id,post_id,account_id,username,content,created_at").single();
   if(error||!comment)throw new Error("Não foi possível publicar o comentário.");
   return reply({success:true,comment,message:"Comentário publicado."});
  }
  if(action==="delete_comment"){
   const {account}=await authorize(body),commentId=String(body.comment_id??body.id??"").trim();
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commentId))throw new Error("Identificador do comentário inválido.");
   const {data:comment,error:readError}=await admin.from("ic_community_post_comments").select("id,post_id,account_id").eq("id",commentId).eq("status","published").maybeSingle();
   if(readError||!comment)throw new Error("Comentário não encontrado ou já removido.");
   const isCommentAuthor=comment.account_id===account.id;
   let isPostAuthor=false;
   if(!isCommentAuthor){
    const {data:post,error:postError}=await admin.from("ic_community_posts").select("id,account_id").eq("id",comment.post_id).maybeSingle();
    if(postError)throw new Error("Não foi possível verificar a publicação.");
    isPostAuthor=!!post&&post.account_id===account.id;
   }
   if(!isCommentAuthor&&!isPostAuthor)throw new Error("Você só pode apagar seus comentários ou comentários nas suas publicações.");
   const {data:deletedComment,error:deleteError}=await admin.from("ic_community_post_comments").update({status:"deleted",updated_at:new Date().toISOString()}).eq("id",commentId).eq("status","published").select("id,status").maybeSingle();
   if(deleteError)throw new Error("Falha ao apagar comentário: "+deleteError.message);
   if(!deletedComment||deletedComment.status!=="deleted")throw new Error("O banco não confirmou a exclusão do comentário. Atualize a tela e tente novamente.");
   return reply({success:true,message:"Comentário apagado.",comment_id:deletedComment.id});
  }

  if(action==="signed_urls"){
   const paths=Array.isArray(body.paths)?body.paths.map((v:unknown)=>String(v)).filter(Boolean).slice(0,30):[];
   if(!paths.length)return reply({success:true,urls:{}});
   const {data:posts,error}=await admin.from("ic_community_posts").select("media_path").eq("status","published").in("media_path",paths);
   if(error)throw new Error("Não foi possível localizar as mídias públicas.");
   const valid=[...new Set((posts??[]).map((p:any)=>p.media_path).filter(Boolean))] as string[],urls:Record<string,string>={};
   await Promise.all(valid.map(async path=>{const {data,error:signError}=await admin.storage.from(BUCKET).createSignedUrl(path,3600);if(!signError&&data?.signedUrl)urls[path]=data.signedUrl;}));
   return reply({success:true,urls});
  }
  return reply({success:false,error:"Ação não reconhecida."},400);
 }catch(error){return reply({success:false,error:error instanceof Error?error.message:"Erro inesperado."},400);}
});