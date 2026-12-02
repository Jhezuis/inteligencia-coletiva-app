import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Endpoint legado sem autenticação. Desativado preventivamente: a conexão Pluggy
// deve ser iniciada exclusivamente por pluggy-connect-token, que valida a sessão VYTRIA.
const ALLOWED_ORIGINS = new Set([
  "https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev",
  "https://vytria-save-preview.inteligencia-coletiva.workers.dev",
  "https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev",
  "https://localhost", "http://localhost", "capacitor://localhost"
]);
Deno.serve((req: Request) => {
  const origin = req.headers.get("origin") || "";
  const allowed = !origin || ALLOWED_ORIGINS.has(origin);
  const headers: Record<string, string> = {
    ...(origin && allowed ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Content-Type": "application/json"
  };
  if (!allowed) return new Response(JSON.stringify({ success: false, message: "Origem não autorizada." }), { status: 403, headers });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  return new Response(JSON.stringify({
    success: false,
    code: "ENDPOINT_DEPRECATED",
    message: "Endpoint desativado. Use o fluxo autenticado de conexão Pluggy da VYTRIA."
  }), { status: 410, headers });
});