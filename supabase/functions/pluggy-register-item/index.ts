import "jsr:@supabase/functions-js/edge-runtime.d.ts";

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    ...(origin && originAllowed(req) ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Content-Type": "application/json",
  };
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}
const ALLOWED_ORIGINS=new Set(["https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev","https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev","https://localhost","http://localhost","capacitor://localhost", "https://vytria-save-preview.inteligencia-coletiva.workers.dev"]);
function originAllowed(req:Request){const origin=req.headers.get("origin");return !origin||ALLOWED_ORIGINS.has(origin);}
function hex(bytes: Uint8Array) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
function supabaseConfig() {
  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) throw new Error("Serviço de dados indisponível.");
  return { base: base.replace(/\/$/, ""), key };
}
async function db(path: string, init: RequestInit = {}) {
  const { base, key } = supabaseConfig();
  const response = await fetch(base + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const raw = await response.text();
  if (!response.ok) throw new Error("Não foi possível registrar a conexão.");
  return raw ? JSON.parse(raw) : null;
}
async function authenticate(token: unknown) {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return null;
  const hash = await sha256(token);
  const rows = await db("ic_community_accounts?select=id,token_expires_at,password_upgrade_required&auth_token_hash=eq." + encodeURIComponent(hash) + "&limit=1");
  const account = Array.isArray(rows) ? rows[0] : null;
  if (!account || !account.token_expires_at ||
      new Date(account.token_expires_at).getTime() < Date.now() ||
      account.password_upgrade_required) return null;
  return account;
}
async function pluggyApiKey() {
  const clientId = Deno.env.get("PLUGGY_CLIENT_ID");
  const clientSecret = Deno.env.get("PLUGGY_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Credenciais Pluggy não configuradas.");
  const response = await fetch("https://api.pluggy.ai/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!response.ok) throw new Error("Falha na autenticação Pluggy.");
  const data = await response.json();
  if (typeof data?.apiKey !== "string") throw new Error("Resposta de autenticação Pluggy inválida.");
  return data.apiKey as string;
}

Deno.serve(async (req: Request) => {
  const respond = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: corsHeaders(req) });
  if (!originAllowed(req)) return respond({success:false,message:"Origem não autorizada."},403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return respond({ success: false, message: "Use POST." }, 405);
  try {
    const payload = await req.json();
    const account = await authenticate(payload?.auth_token);
    if (!account) return respond({ success: false, message: "Sessão VYTRIA inválida ou expirada. Entre novamente." }, 401);

    const itemId = payload?.item_id;
    if (typeof itemId !== "string" || !/^[0-9a-f-]{36}$/i.test(itemId)) {
      return respond({ success: false, message: "Identificador de conexão inválido." }, 400);
    }

    const apiKey = await pluggyApiKey();
    const itemResponse = await fetch("https://api.pluggy.ai/items/" + encodeURIComponent(itemId), {
      headers: { "X-API-KEY": apiKey },
    });
    if (!itemResponse.ok) return respond({ success: false, stage: "item_validation", message: "A Pluggy não confirmou essa conexão. Tente novamente." }, 502);
    const item = await itemResponse.json();

    if (String(item?.clientUserId || "") !== String(account.id)) {
      return respond({ success: false, stage: "ownership", message: "A conexão não pertence à sessão atual da VYTRIA." }, 403);
    }

    const existing = await db("vytria_pluggy_connections?select=id,account_id,pluggy_item_id&pluggy_item_id=eq." + encodeURIComponent(itemId) + "&limit=1");
    if (Array.isArray(existing) && existing.length) {
      if (existing[0].account_id !== account.id) {
        return respond({ success: false, message: "Esta conexão já está vinculada a outra conta." }, 409);
      }
      return respond({ success: true, registered: true, alreadyRegistered: true, itemId, message: "Conexão já registrada nesta conta." });
    }

    const connectorId = Number(item?.connector?.id ?? item?.connectorId);
    const record = {
      account_id: account.id,
      pluggy_item_id: itemId,
      environment: "sandbox",
      connector_id: Number.isFinite(connectorId) ? connectorId : null,
      connector_name: typeof item?.connector?.name === "string" ? item.connector.name : null,
      item_status: typeof item?.status === "string" ? item.status : "UPDATED",
      metadata: {
        type: item?.type ?? null,
        createdAt: item?.createdAt ?? null,
        updatedAt: item?.updatedAt ?? null,
        executionStatus: item?.executionStatus ?? null
      }
    };
    const inserted = await db("vytria_pluggy_connections", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(record)
    });
    return respond({
      success: true,
      registered: true,
      itemId,
      connectorName: record.connector_name,
      status: record.item_status,
      message: "Conexão Sandbox registrada com segurança na conta VYTRIA."
    });
  } catch (error) {
    return respond({ success: false, stage: "server", message: error instanceof Error ? error.message : "Não foi possível registrar a conexão." }, 500);
  }
});