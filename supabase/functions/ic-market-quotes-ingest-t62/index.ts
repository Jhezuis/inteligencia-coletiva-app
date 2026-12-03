import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const ALLOWED_ORIGINS = new Set([
  "https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev"
]);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_QUOTES = 100;
const SYMBOL_RE = /^[A-Z0-9.]{3,12}$/;
const ALLOWED_SOURCES = new Set(["google_finance", "b3", "manual", "other"]);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    ...(origin && ALLOWED_ORIGINS.has(origin)
      ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
      : {}),
    "Access-Control-Allow-Headers": "content-type, x-vytria-ingest-key",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store"
  };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json; charset=utf-8" }
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ah = new Uint8Array(enc.encode(a));
  const bh = new Uint8Array(enc.encode(b));
  let diff = ah.length ^ bh.length;
  const size = Math.max(ah.length, bh.length);
  for (let i = 0; i < size; i++) diff |= (ah[i] ?? 0) ^ (bh[i] ?? 0);
  return diff === 0;
}

function parseFinite(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { success: false, error: "Use POST." }, 405);

  const origin = req.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return json(req, { success: false, error: "Origem não autorizada." }, 403);
  }

  const expectedKey = Deno.env.get("VYTRIA_QUOTES_INGEST_KEY") || "";
  if (expectedKey.length < 32) {
    return json(req, { success: false, error: "Integração ainda não configurada no T62." }, 503);
  }
  const suppliedKey = req.headers.get("x-vytria-ingest-key") || "";
  if (!constantTimeEqual(suppliedKey, expectedKey)) {
    return json(req, { success: false, error: "Não autorizado." }, 401);
  }

  const length = Number(req.headers.get("content-length") || "0");
  if (length > MAX_BODY_BYTES) return json(req, { success: false, error: "Envio muito grande." }, 413);

  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return json(req, { success: false, error: "Envio muito grande." }, 413);
    }
    const payload = JSON.parse(raw);
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.quotes)) {
      return json(req, { success: false, error: "Envie uma lista em quotes." }, 400);
    }
    if (payload.quotes.length < 1 || payload.quotes.length > MAX_QUOTES) {
      return json(req, { success: false, error: "A lista deve conter de 1 a 100 cotações." }, 400);
    }

    const rows = [];
    const seen = new Set<string>();
    for (const item of payload.quotes) {
      if (!item || typeof item !== "object") return json(req, { success: false, error: "Cotação inválida." }, 400);
      const symbol = typeof item.symbol === "string" ? item.symbol.trim().toUpperCase() : "";
      const name = typeof item.name === "string" ? item.name.trim().slice(0, 160) : null;
      const price = parseFinite(item.price);
      const changePct = item.change_pct === null || item.change_pct === undefined || item.change_pct === ""
        ? null : parseFinite(item.change_pct);
      const source = typeof item.source === "string" ? item.source : "google_finance";
      if (!SYMBOL_RE.test(symbol) || seen.has(symbol)) {
        return json(req, { success: false, error: "Ticker inválido ou repetido: " + symbol }, 400);
      }
      if (price === null || price <= 0 || price > 10000000) {
        return json(req, { success: false, error: "Preço inválido para " + symbol }, 400);
      }
      if (item.change_pct !== null && item.change_pct !== undefined && item.change_pct !== "" &&
          (changePct === null || changePct < -100 || changePct > 10000)) {
        return json(req, { success: false, error: "Variação inválida para " + symbol }, 400);
      }
      if (!ALLOWED_SOURCES.has(source)) {
        return json(req, { success: false, error: "Fonte inválida para " + symbol }, 400);
      }
      let sourceQuotedAt: string | null = null;
      if (item.source_quoted_at) {
        const d = new Date(item.source_quoted_at);
        if (Number.isNaN(d.getTime())) return json(req, { success: false, error: "Data de cotação inválida para " + symbol }, 400);
        sourceQuotedAt = d.toISOString();
      }
      seen.add(symbol);
      rows.push({
        symbol,
        name,
        price,
        change_pct: changePct,
        currency: "BRL",
        source,
        source_quoted_at: sourceQuotedAt,
        received_at: new Date().toISOString(),
        metadata: { environment: "T62", ingest: "google_sheets" }
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) {
      return json(req, { success: false, error: "Serviço de banco indisponível no T62." }, 503);
    }

    const response = await fetch(supabaseUrl.replace(/\/$/, "") +
      "/rest/v1/ic_market_quotes?on_conflict=symbol", {
      method: "POST",
      headers: {
        "apikey": serviceKey,
        "Authorization": "Bearer " + serviceKey,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify(rows)
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("market quote upsert failed", response.status, detail.slice(0, 500));
      return json(req, { success: false, error: "Não foi possível gravar as cotações no T62." }, 502);
    }
    return json(req, {
      success: true,
      environment: "T62",
      received: rows.length,
      symbols: rows.map((r) => r.symbol),
      received_at: new Date().toISOString()
    });
  } catch (error) {
    console.error("market quotes ingest error", error);
    return json(req, { success: false, error: "Requisição inválida." }, 400);
  }
});