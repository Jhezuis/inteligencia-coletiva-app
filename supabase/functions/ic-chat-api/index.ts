import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const ALLOWED_ORIGINS = new Set([
  "https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev",
  "https://vytria-save-preview.inteligencia-coletiva.workers.dev",
  "https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost"
]);
function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  return !origin || ALLOWED_ORIGINS.has(origin);
}
function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    ...(originAllowed(req) && origin ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600"
  };
}

function supabaseHeaders(prefer = ""): Record<string, string> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("Serviço de mensagens não configurado.");
  return {
    apikey: key,
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function db(path: string, method = "GET", body?: unknown, prefer = ""): Promise<any> {
  const baseValue = Deno.env.get("SUPABASE_URL");
  if (!baseValue) throw new Error("Banco de dados indisponível.");
  const base = baseValue.endsWith("/") ? baseValue.slice(0, -1) : baseValue;
  const response = await fetch(base + "/rest/v1/" + path, {
    method,
    headers: supabaseHeaders(prefer),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  if (!response.ok) throw new Error("Banco de mensagens respondeu com erro (" + response.status + ").");
  return raw ? JSON.parse(raw) : null;
}

async function storageRequest(path: string, method = "POST", body?: unknown): Promise<any> {
  const baseValue = Deno.env.get("SUPABASE_URL");
  if (!baseValue) throw new Error("Armazenamento de áudio indisponível.");
  const base = baseValue.endsWith("/") ? baseValue.slice(0, -1) : baseValue;
  const headers = supabaseHeaders();
  // DELETE sem corpo não pode enviar Content-Type: application/json:
  // o Storage rejeita a requisição vazia com HTTP 400.
  if (body === undefined) delete headers["Content-Type"];
  const response = await fetch(base + "/storage/v1" + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  if (!response.ok) throw new Error("Armazenamento respondeu com erro (" + response.status + ").");
  return raw ? JSON.parse(raw) : null;
}
function storageAbsoluteUrl(value: unknown): string {
  const baseValue = Deno.env.get("SUPABASE_URL") || "";
  const base = baseValue.endsWith("/") ? baseValue.slice(0, -1) : baseValue;
  const raw = typeof value === "string" ? value : "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return base + (raw.startsWith("/storage/v1/") ? raw : "/storage/v1" + (raw.startsWith("/") ? raw : "/" + raw));
}
function storagePath(value: string): string {
  return value.split("/").map((part) => encodeURIComponent(part)).join("/");
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}
async function authenticate(token: unknown): Promise<any | null> {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return null;
  const hash = await sha256Hex(token);
  const rows = await db("ic_community_accounts?select=id,username,token_expires_at&auth_token_hash=eq." + encodeURIComponent(hash) + "&limit=1");
  const account = Array.isArray(rows) ? rows[0] : null;
  if (!account?.token_expires_at || new Date(account.token_expires_at).getTime() < Date.now()) return null;
  return account;
}
function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function safeText(value: unknown, max = 4000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function inFilter(values: string[]): string {
  return "in.(" + values.join(",") + ")";
}


async function getCollectiveAIAccount(): Promise<any | null> {
  const rows = await db("ic_community_accounts?select=id,username&username_normalized=eq.iacoletiva&limit=1");
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function ensureDirectConversation(accountId: string, recipientId: string): Promise<any> {
  const low = accountId < recipientId ? accountId : recipientId;
  const high = accountId < recipientId ? recipientId : accountId;
  let rows = await db("ic_direct_conversations?select=id,user_low_id,user_high_id&user_low_id=eq." + low + "&user_high_id=eq." + high + "&limit=1");
  let conversation = Array.isArray(rows) ? rows[0] : null;
  if (!conversation) {
    try {
      const created = await db("ic_direct_conversations", "POST", [{ user_low_id: low, user_high_id: high }], "return=representation");
      conversation = Array.isArray(created) ? created[0] : null;
    } catch {
      rows = await db("ic_direct_conversations?select=id,user_low_id,user_high_id&user_low_id=eq." + low + "&user_high_id=eq." + high + "&limit=1");
      conversation = Array.isArray(rows) ? rows[0] : null;
    }
  }
  if (!conversation?.id) throw new Error("Não foi possível preparar a conversa com a IA Coletiva.");
  return conversation;
}
async function callCollectiveAI(authToken: string, conversationId: string, question: string, context: string, previousSessionToken: unknown): Promise<{answer:string,session_token:string}> {
  const baseValue = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!baseValue || !serviceKey) throw new Error("Serviço de IA indisponível.");
  const endpoint = (baseValue.endsWith("/") ? baseValue.slice(0, -1) : baseValue) + "/functions/v1/ic-ai-api";
  const headers = { "Content-Type": "application/json", "apikey": serviceKey, "Authorization": "Bearer " + serviceKey };
  const post = async (body: unknown) => {
    const response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
    const raw = await response.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    return { response, data };
  };
  const createSession = async (): Promise<string> => {
    const init = await post({ action: "session_init", account_token: authToken });
    if (!init.response.ok || !init.data?.success || typeof init.data.session_token !== "string") {
      throw new Error("Não foi possível iniciar a sessão da IA.");
    }
    return init.data.session_token;
  };
  let sessionToken = typeof previousSessionToken === "string" && /^[a-f0-9]{64}$/i.test(previousSessionToken)
    ? previousSessionToken : await createSession();
  const detailed = /an[aá]lis|compar|estrat[eé]g|planej|detalhad|passo a passo|viabilidade|riscos|delibera/i.test(question) || question.length > 650;
  const ask = (token: string) => post({
    account_token: authToken,
    session_token: token,
    question,
    current_message: question,
    conversation_id: conversationId,
    conversation_context: context,
    provider: "Inteligência Coletiva",
    response_mode: detailed ? "long" : "quick"
  });
  let result = await ask(sessionToken);
  if (result.response.status === 401 && sessionToken) {
    sessionToken = await createSession();
    result = await ask(sessionToken);
  }
  if (!result.response.ok || !result.data?.success) throw new Error("A IA Coletiva não conseguiu responder agora.");
  const answer = typeof result.data.synthesis === "string" ? result.data.synthesis : result.data.answer;
  if (typeof answer !== "string" || !answer.trim()) throw new Error("A IA Coletiva retornou uma resposta vazia.");
  return { answer: safeText(answer, 4000), session_token: sessionToken };
}

async function handle(payload: any) {
  const account = await authenticate(payload.auth_token);
  if (!account) throw new Error("Entre no seu perfil para acessar as mensagens.");
  const action = payload.action;

  if (action === "chat_users") {
    const term = safeText(payload.search, 40).replace(/[,%()]/g, "");
    const filter = term ? "&username=ilike." + encodeURIComponent("%" + term + "%") : "";
    // Exibe somente relações recíprocas em pelo menos uma direção:
    // quem segue a conta autenticada OU quem é seguido por ela.
    const relations = await db(
      "ic_community_account_follows?select=follower_account_id,followed_account_id&or=(follower_account_id.eq." +
      account.id + ",followed_account_id.eq." + account.id + ")&limit=1000"
    );
    const relatedIds = [...new Set((Array.isArray(relations) ? relations : []).flatMap((row: any) => [
      row.follower_account_id === account.id ? row.followed_account_id : row.follower_account_id,
    ]).filter((id: string) => uuid(id) && id !== account.id))];
    const bot = await getCollectiveAIAccount();
    const includeBot = !!bot && (!term || "iacoletiva".includes(term.toLowerCase()) || "ia coletiva".includes(term.toLowerCase()));
    if (includeBot && !relatedIds.includes(bot.id)) relatedIds.unshift(bot.id);
    if (!relatedIds.length) return { success: true, users: [] };
    const rows = await db(
      "ic_community_accounts?select=id,username&id=" + inFilter(relatedIds) +
      filter + "&order=username.asc&limit=50"
    );
    const result = (Array.isArray(rows) ? rows : []).map((row: any) => ({ ...row, is_ai: !!bot && row.id === bot.id }));
    if (includeBot && !result.some((row: any) => row.id === bot.id)) result.unshift({ id: bot.id, username: bot.username, is_ai: true });
    result.sort((a: any, b: any) => Number(!!b.is_ai) - Number(!!a.is_ai));
    return { success: true, users: result };
  }

  if (action === "chat_conversations") {
    const bot = await getCollectiveAIAccount();
    if (bot && bot.id !== account.id) await ensureDirectConversation(account.id, bot.id);
    const rows = await db("ic_direct_conversations?select=id,user_low_id,user_high_id,last_message_at&or=(user_low_id.eq." + account.id + ",user_high_id.eq." + account.id + ")&order=last_message_at.desc&limit=50");
    const conversations = Array.isArray(rows) ? rows : [];
    if (!conversations.length) return { success: true, conversations: [], unread_count: 0 };
    const otherIds = [...new Set(conversations.map((row: any) => row.user_low_id === account.id ? row.user_high_id : row.user_low_id))];
    const ids = conversations.map((row: any) => row.id);
    const [users, messages, unread] = await Promise.all([
      db("ic_community_accounts?select=id,username&id=" + inFilter(otherIds)),
      db("ic_direct_messages?select=id,conversation_id,sender_account_id,content,created_at,read_at&conversation_id=" + inFilter(ids) + "&order=created_at.desc&limit=500"),
      db("ic_direct_messages?select=id,conversation_id&conversation_id=" + inFilter(ids) + "&sender_account_id=neq." + account.id + "&read_at=is.null&limit=500"),
    ]);
    const userMap = new Map((Array.isArray(users) ? users : []).map((u: any) => [u.id, u.username]));
    const lastMap = new Map<string, any>();
    for (const message of Array.isArray(messages) ? messages : []) {
      if (!lastMap.has(message.conversation_id)) lastMap.set(message.conversation_id, message);
    }
    const unreadMap = new Map<string, number>();
    for (const message of Array.isArray(unread) ? unread : []) unreadMap.set(message.conversation_id, (unreadMap.get(message.conversation_id) || 0) + 1);
    const result = conversations.map((row: any) => {
      const otherId = row.user_low_id === account.id ? row.user_high_id : row.user_low_id;
      const last = lastMap.get(row.id);
      return {
        id: row.id,
        recipient_id: otherId,
        username: otherId === (bot?.id || "") ? "IA Coletiva" : (userMap.get(otherId) || "Usuário"),
        is_ai: otherId === (bot?.id || ""),
        last_message: last?.content || "",
        last_sender_is_me: last?.sender_account_id === account.id,
        last_message_at: last?.created_at || row.last_message_at,
        unread_count: unreadMap.get(row.id) || 0,
      };
    }).sort((a: any, b: any) => Number(!!b.is_ai) - Number(!!a.is_ai) || new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime());
    return { success: true, conversations: result, unread_count: result.reduce((sum: number, row: any) => sum + row.unread_count, 0) };
  }

  if (action === "chat_messages") {
    const conversationId = payload.conversation_id;
    if (!uuid(conversationId)) throw new Error("Conversa inválida.");
    const allowed = await db("ic_direct_conversations?select=id&id=eq." + conversationId + "&or=(user_low_id.eq." + account.id + ",user_high_id.eq." + account.id + ")&limit=1");
    if (!Array.isArray(allowed) || !allowed.length) throw new Error("Esta conversa não está disponível.");
    const messages = await db("ic_direct_messages?select=id,sender_account_id,content,created_at,read_at,message_type,media_path,media_mime_type,media_duration_ms&conversation_id=eq." + conversationId + "&order=created_at.asc&limit=150");
    for (const message of Array.isArray(messages) ? messages : []) {
      if (message.message_type === "audio" && typeof message.media_path === "string") {
        try {
          const signed = await storageRequest("/object/sign/ic-chat-audio/" + storagePath(message.media_path), "POST", { expiresIn: 604800 });
          message.audio_url = storageAbsoluteUrl(signed.signedURL || signed.signedUrl || signed.url);
        } catch {
          message.audio_url = "";
        }
      }
    }
    if (Array.isArray(messages) && messages.some((message:any) => message.sender_account_id !== account.id && !message.read_at)) {
      await db("ic_direct_messages?conversation_id=eq." + conversationId + "&sender_account_id=neq." + account.id + "&read_at=is.null", "PATCH", { read_at: new Date().toISOString() }, "return=minimal");
    }
    return { success: true, current_account_id: account.id, messages: Array.isArray(messages) ? messages : [] };
  }

  if (action === "chat_audio_prepare") {
    const recipientId = payload.recipient_id;
    if (!uuid(recipientId) || recipientId === account.id) throw new Error("Destinatário inválido.");
    const recipient = await db("ic_community_accounts?select=id&id=eq." + recipientId + "&limit=1");
    if (!Array.isArray(recipient) || !recipient.length) throw new Error("Este usuário não está disponível.");
    const low = account.id < recipientId ? account.id : recipientId;
    const high = account.id < recipientId ? recipientId : account.id;
    let conversations = await db("ic_direct_conversations?select=id&user_low_id=eq." + low + "&user_high_id=eq." + high + "&limit=1");
    let conversation = Array.isArray(conversations) ? conversations[0] : null;
    if (!conversation) {
      try {
        const created = await db("ic_direct_conversations", "POST", [{ user_low_id: low, user_high_id: high }], "return=representation");
        conversation = Array.isArray(created) ? created[0] : null;
      } catch {
        conversations = await db("ic_direct_conversations?select=id&user_low_id=eq." + low + "&user_high_id=eq." + high + "&limit=1");
        conversation = Array.isArray(conversations) ? conversations[0] : null;
      }
    }
    if (!conversation?.id) throw new Error("Não foi possível abrir a conversa.");
    const mime = safeText(payload.mime_type, 80).toLowerCase();
    const extensions: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/aac": "aac" };
    const extension = extensions[mime];
    if (!extension) throw new Error("Formato de áudio não suportado.");
    const path = conversation.id + "/" + account.id + "/" + crypto.randomUUID() + "." + extension;
    const signed = await storageRequest("/object/upload/sign/ic-chat-audio/" + storagePath(path), "POST", { upsert: false });
    return { success: true, conversation_id: conversation.id, path, upload_token: signed.token };
  }

  if (action === "chat_audio_send") {
    const recipientId = payload.recipient_id;
    const conversationId = payload.conversation_id;
    const path = safeText(payload.path, 500);
    const mime = safeText(payload.mime_type, 80).toLowerCase();
    const duration = Number(payload.duration_ms);
    const size = Number(payload.size_bytes);
    const allowedMime = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"]);
    if (!uuid(recipientId) || !uuid(conversationId) || recipientId === account.id) throw new Error("Conversa inválida.");
    if (!allowedMime.has(mime) || !Number.isFinite(duration) || duration < 1 || duration > 120000 || !Number.isFinite(size) || size < 1 || size > 10 * 1024 * 1024) throw new Error("Áudio inválido. O limite é de 2 minutos e 10 MB.");
    const expectedPrefix = conversationId + "/" + account.id + "/";
    if (!path.startsWith(expectedPrefix) || !/^[0-9a-f-]{36}\.(webm|ogg|m4a|mp3|wav|aac)$/i.test(path.slice(expectedPrefix.length))) throw new Error("Arquivo de áudio inválido.");
    const allowed = await db("ic_direct_conversations?select=id&id=eq." + conversationId + "&or=(user_low_id.eq." + account.id + ",user_high_id.eq." + account.id + ")&limit=1");
    if (!Array.isArray(allowed) || !allowed.length) throw new Error("Esta conversa não está disponível.");
    const recipientAllowed = await db("ic_direct_conversations?select=id&id=eq." + conversationId + "&or=(user_low_id.eq." + recipientId + ",user_high_id.eq." + recipientId + ")&limit=1");
    if (!Array.isArray(recipientAllowed) || !recipientAllowed.length) throw new Error("Destinatário inválido.");
    const recent = await db("ic_direct_messages?select=id&sender_account_id=eq." + account.id + "&created_at=gte." + encodeURIComponent(new Date(Date.now() - 10000).toISOString()) + "&limit=10");
    if (Array.isArray(recent) && recent.length >= 10) throw new Error("Você está enviando mensagens muito rápido. Aguarde alguns segundos.");
    const inserted = await db("ic_direct_messages", "POST", [{
      conversation_id: conversationId, sender_account_id: account.id, content: "Mensagem de áudio",
      message_type: "audio", media_path: path, media_mime_type: mime, media_duration_ms: Math.round(duration),
    }], "return=representation");
    await db("ic_direct_conversations?id=eq." + conversationId, "PATCH", { last_message_at: new Date().toISOString() }, "return=minimal");
    return { success: true, conversation_id: conversationId, message: Array.isArray(inserted) ? inserted[0] : null };
  }

  if (action === "chat_send") {
    const recipientId = payload.recipient_id;
    const content = safeText(payload.content);
    if (!uuid(recipientId) || recipientId === account.id) throw new Error("Destinatário inválido.");
    if (!content) throw new Error("Digite uma mensagem antes de enviar.");
    const recipient = await db("ic_community_accounts?select=id&id=eq." + recipientId + "&limit=1");
    if (!Array.isArray(recipient) || !recipient.length) throw new Error("Este usuário não está disponível.");
    const recent = await db("ic_direct_messages?select=id&sender_account_id=eq." + account.id + "&created_at=gte." + encodeURIComponent(new Date(Date.now() - 10000).toISOString()) + "&limit=10");
    if (Array.isArray(recent) && recent.length >= 10) throw new Error("Você está enviando mensagens muito rápido. Aguarde alguns segundos.");
    const low = account.id < recipientId ? account.id : recipientId;
    const high = account.id < recipientId ? recipientId : account.id;
    let conversations = await db("ic_direct_conversations?select=id&user_low_id=eq." + low + "&user_high_id=eq." + high + "&limit=1");
    let conversation = Array.isArray(conversations) ? conversations[0] : null;
    if (!conversation) {
      try {
        const created = await db("ic_direct_conversations", "POST", [{ user_low_id: low, user_high_id: high }], "return=representation");
        conversation = Array.isArray(created) ? created[0] : null;
      } catch {
        conversations = await db("ic_direct_conversations?select=id&user_low_id=eq." + low + "&user_high_id=eq." + high + "&limit=1");
        conversation = Array.isArray(conversations) ? conversations[0] : null;
      }
    }
    if (!conversation?.id) throw new Error("Não foi possível abrir a conversa. Tente novamente.");
    const bot = await getCollectiveAIAccount();
    const isCollectiveAI = !!bot && recipientId === bot.id;
    let aiContext = "";
    if (isCollectiveAI) {
      const previous = await db("ic_direct_messages?select=sender_account_id,content,message_type&conversation_id=eq." + conversation.id + "&order=created_at.desc&limit=12");
      aiContext = (Array.isArray(previous) ? previous.slice().reverse() : []).map((row: any) =>
        (row.sender_account_id === account.id ? "Usuário" : "IA Coletiva") + ": " +
        (row.message_type === "audio" ? "[mensagem de áudio]" : safeText(row.content, 1200))
      ).join("\n");
    }
    const inserted = await db("ic_direct_messages", "POST", [{ conversation_id: conversation.id, sender_account_id: account.id, content }], "return=representation");
    await db("ic_direct_conversations?id=eq." + conversation.id, "PATCH", { last_message_at: new Date().toISOString() }, "return=minimal");
    if (isCollectiveAI && bot) {
      let answer = "Recebi sua mensagem, mas não consegui gerar uma resposta agora. Tente novamente em instantes.";
      let aiAvailable = false;
      let nextSessionToken = "";
      try {
        const ai = await callCollectiveAI(payload.auth_token, conversation.id, content, aiContext, payload.ai_session_token);
        answer = ai.answer;
        nextSessionToken = ai.session_token;
        aiAvailable = true;
      } catch (error) {
        console.error("Falha na resposta da IA Coletiva pelo Chat:", error);
      }
      const aiMessage = await db("ic_direct_messages", "POST", [{
        conversation_id: conversation.id, sender_account_id: bot.id, content: safeText(answer, 4000), message_type: "text"
      }], "return=representation");
      await db("ic_direct_conversations?id=eq." + conversation.id, "PATCH", { last_message_at: new Date().toISOString() }, "return=minimal");
      return { success: true, conversation_id: conversation.id, message: Array.isArray(inserted) ? inserted[0] : null, ai_message: Array.isArray(aiMessage) ? aiMessage[0] : null, ai_available: aiAvailable, ai_session_token: nextSessionToken };
    }
    return { success: true, conversation_id: conversation.id, message: Array.isArray(inserted) ? inserted[0] : null };
  }

  if (action === "chat_delete_message") {
    const messageId = payload.message_id;
    if (!uuid(messageId)) throw new Error("Mensagem inválida.");
    const rows = await db(
      "ic_direct_messages?select=id,sender_account_id,conversation_id,message_type,media_path&id=eq." +
      messageId + "&limit=1"
    );
    const message = Array.isArray(rows) ? rows[0] : null;
    if (!message) throw new Error("Esta mensagem não está mais disponível.");
    if (message.sender_account_id !== account.id) {
      throw new Error("Você só pode apagar mensagens que enviou.");
    }

    // Remove o arquivo privado antes do registro para evitar deixar mídia órfã.
    if (message.message_type === "audio" && typeof message.media_path === "string" && message.media_path) {
      await storageRequest(
        "/object/ic-chat-audio/" + storagePath(message.media_path),
        "DELETE"
      );
    }

    await db(
      "ic_direct_messages?id=eq." + messageId + "&sender_account_id=eq." + account.id,
      "DELETE",
      undefined,
      "return=minimal"
    );

    const remaining = await db(
      "ic_direct_messages?select=id,created_at&conversation_id=eq." + message.conversation_id +
      "&order=created_at.desc&limit=1"
    );
    const latest = Array.isArray(remaining) ? remaining[0] : null;
    await db(
      "ic_direct_conversations?id=eq." + message.conversation_id,
      "PATCH",
      { last_message_at: latest?.created_at || new Date(0).toISOString() },
      "return=minimal"
    );
    return { success: true, deleted_message_id: messageId };
  }

  throw new Error("Ação de mensagens não reconhecida.");
}

serve(async (req: Request) => {
  if (!originAllowed(req)) {
    return new Response(JSON.stringify({ success: false, error: "Origem não autorizada." }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Vary": "Origin" }
    });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return new Response(JSON.stringify({ success: false, error: "Use POST" }), { status: 405, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  try {
    const payload = await req.json();
    if (typeof payload.action !== "string" || !payload.action.startsWith("chat_")) throw new Error("Ação inválida.");
    const result = await handle(payload);
    return new Response(JSON.stringify(result), { status: 200, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = /muito rápido/.test(message) ? 429 : /^(Entre no seu perfil|Conversa inválida|Esta conversa|Destinatário inválido|Digite uma mensagem|Este usuário|Ação inválida|Ação de mensagens)/i.test(message) ? 400 : 500;
    return new Response(JSON.stringify({ success: false, error: message }), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  }
});
