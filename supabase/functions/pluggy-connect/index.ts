import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ success: false, message: "Use POST." }), { status: 405, headers: cors });
  }

  const clientId = Deno.env.get("PLUGGY_CLIENT_ID");
  const clientSecret = Deno.env.get("PLUGGY_CLIENT_SECRET");

  if (!clientId || !clientSecret) {
    return new Response(JSON.stringify({
      success: false,
      stage: "configuration",
      message: "Credenciais da Pluggy não encontradas no servidor. Confira os nomes dos segredos.",
    }), { status: 500, headers: cors });
  }

  try {
    const response = await fetch("https://api.pluggy.ai/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });

    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      const code = typeof detail?.codeDescription === "string" ? detail.codeDescription : null;
      return new Response(JSON.stringify({
        success: false,
        stage: "pluggy_auth",
        status: response.status,
        code,
        message: response.status === 401
          ? "A Pluggy recusou as credenciais. Confira Client ID e Client Secret ou se a aplicação está ativa."
          : response.status === 403
          ? "A Pluggy bloqueou a autenticação. Confira restrições de IP e configurações da aplicação."
          : "A Pluggy não concluiu a autenticação. Tente novamente mais tarde.",
      }), { status: 200, headers: cors });
    }

    const data = await response.json();
    if (!data?.apiKey) {
      return new Response(JSON.stringify({
        success: false,
        stage: "pluggy_auth",
        message: "A Pluggy respondeu, mas não retornou a API Key esperada.",
      }), { status: 502, headers: cors });
    }

    return new Response(JSON.stringify({
      success: true,
      stage: "pluggy_auth",
      message: "Autenticação com a Pluggy concluída. A API Key foi mantida somente no servidor e não foi exibida.",
    }), { status: 200, headers: cors });
  } catch {
    return new Response(JSON.stringify({
      success: false,
      stage: "network",
      message: "Não foi possível alcançar a API da Pluggy. Tente novamente.",
    }), { status: 502, headers: cors });
  }
});