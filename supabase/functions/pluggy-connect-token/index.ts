import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
const ALLOWED_ORIGINS=new Set(["https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev","https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev","https://localhost","http://localhost","capacitor://localhost", "https://vytria-save-preview.inteligencia-coletiva.workers.dev"]);
function originAllowed(req:Request){const origin=req.headers.get("origin");return !origin||ALLOWED_ORIGINS.has(origin);}

function hex(bytes: Uint8Array) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}

async function db(path: string) {
  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) throw new Error("Serviço de autenticação indisponível.");
  const response = await fetch(base.replace(/\/$/, "") + "/rest/v1/" + path, {
    headers: { apikey: key, Authorization: "Bearer " + key },
  });
  const raw = await response.text();
  if (!response.ok) throw new Error("Não foi possível validar a sessão VYTRIA.");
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

Deno.serve(async (req: Request) => {
  if (!originAllowed(req)) return json({success:false,message:"Origem não autorizada."},403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, message: "Use POST." }, 405);

  try {
    const payload = await req.json();
    const account = await authenticate(payload?.auth_token);
    if (!account) return json({ success: false, message: "Sessão VYTRIA inválida ou expirada. Entre novamente." }, 401);

    const clientId = Deno.env.get("PLUGGY_CLIENT_ID");
    const clientSecret = Deno.env.get("PLUGGY_CLIENT_SECRET");
    if (!clientId || !clientSecret) {
      return json({ success: false, stage: "configuration", message: "Credenciais Pluggy não configuradas no servidor." }, 500);
    }

    const authResponse = await fetch("https://api.pluggy.ai/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    if (!authResponse.ok) {
      return json({ success: false, stage: "pluggy_auth", message: "A autenticação com a Pluggy falhou. Verifique a aplicação de Desenvolvimento." }, 502);
    }
    const authData = await authResponse.json();
    if (typeof authData?.apiKey !== "string" || !authData.apiKey) {
      return json({ success: false, stage: "pluggy_auth", message: "A Pluggy não retornou uma chave de API válida." }, 502);
    }

    const tokenResponse = await fetch("https://api.pluggy.ai/connect_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-KEY": authData.apiKey },
      body: JSON.stringify({
        options: {
          clientUserId: account.id,
          avoidDuplicates: true
        }
      }),
    });

    if (!tokenResponse.ok) {
      const detail = await tokenResponse.json().catch(() => ({}));
      const code = typeof detail?.codeDescription === "string" ? detail.codeDescription : undefined;
      return json({ success: false, stage: "connect_token", code, message: "A Pluggy não conseguiu emitir o token de conexão. Tente novamente." }, 502);
    }

    const tokenData = await tokenResponse.json();
    if (typeof tokenData?.accessToken !== "string" || !tokenData.accessToken) {
      return json({ success: false, stage: "connect_token", message: "A Pluggy respondeu sem o Connect Token esperado." }, 502);
    }

    return json({
      success: true,
      stage: "connect_token",
      connectToken: tokenData.accessToken,
      expiresInMinutes: 30,
      includeSandbox: true,
      message: "Connect Token emitido para a sessão autenticada da VYTRIA."
    });
  } catch {
    return json({ success: false, stage: "server", message: "Não foi possível gerar o token de conexão. Tente novamente." }, 500);
  }
});