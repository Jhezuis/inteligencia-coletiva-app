import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const ALLOWED_ORIGINS = new Set([
  "https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev",
  "https://vytria-save-preview.inteligencia-coletiva.workers.dev",
  "https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev",
  "https://localhost", "http://localhost", "capacitor://localhost"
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
    "Access-Control-Max-Age": "600",
    "Content-Type": "application/json"
  };
}

function hex(bytes: Uint8Array) { return Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join(""); }
async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
function json(data: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(data), { status, headers: req ? corsHeaders(req) : { "Content-Type": "application/json" } });
}
async function db(path: string, method = "GET", body?: unknown, prefer = "") {
  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) throw new Error("Serviço financeiro indisponível.");
  const response = await fetch(base.replace(/\/$/, "") + "/rest/v1/" + path, {
    method,
    headers: {
      apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const raw = await response.text();
  if (!response.ok) {
    console.error("Finance DB error", response.status, raw.slice(0, 300));
    throw new Error("Não foi possível concluir a operação financeira.");
  }
  return raw ? JSON.parse(raw) : null;
}
async function auth(token: unknown) {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return null;
  const hash = await sha256(token);
  const rows = await db("ic_community_accounts?select=id,username,token_expires_at,password_upgrade_required&auth_token_hash=eq." + encodeURIComponent(hash) + "&limit=1");
  const account = Array.isArray(rows) ? rows[0] : null;
  if (!account || !account.token_expires_at || new Date(account.token_expires_at).getTime() < Date.now() || account.password_upgrade_required) return null;
  return account;
}
function str(v: unknown, max = 120) { return typeof v === "string" ? v.trim().slice(0, max) : ""; }
function num(v: unknown, min = 0, max = 1e15) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error("Confira os valores informados.");
  return n;
}
function date(v: unknown) {
  const s = str(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + "T00:00:00Z"))) throw new Error("Informe uma data válida.");
  return s;
}
async function portfolioFor(accountId: string) {
  const rows = await db("ic_fin_portfolios?select=id,name,base_currency,created_at,updated_at&account_id=eq." + encodeURIComponent(accountId) + "&order=created_at.asc&limit=1");
  if (Array.isArray(rows) && rows[0]) return rows[0];
  const created = await db("ic_fin_portfolios", "POST", [{ account_id: accountId, name: "Minha carteira", base_currency: "BRL" }], "return=representation");
  return created?.[0] ?? null;
}
async function handle(account: any, p: any) {
  const portfolio = await portfolioFor(account.id);
  if (!portfolio) throw new Error("Não foi possível preparar sua carteira.");
  if (p.action === "bootstrap") {
    const [transactions, income, batches] = await Promise.all([
      db("ic_fin_transactions?select=id,symbol,market,side,trade_date,quantity,unit_price,fees,taxes,currency,source_type,created_at&account_id=eq." + encodeURIComponent(account.id) + "&portfolio_id=eq." + encodeURIComponent(portfolio.id) + "&order=trade_date.desc&limit=500"),
      db("ic_fin_income?select=id,symbol,income_type,event_date,payment_date,gross_amount,tax_amount,net_amount,currency,source_type,created_at&account_id=eq." + encodeURIComponent(account.id) + "&portfolio_id=eq." + encodeURIComponent(portfolio.id) + "&order=payment_date.desc&limit=500"),
      db("ic_fin_import_batches?select=id,source_type,source_name,file_name,status,records_total,records_imported,records_rejected,error_summary,created_at,completed_at&account_id=eq." + encodeURIComponent(account.id) + "&order=created_at.desc&limit=30")
    ]);
    return { success: true, portfolio, transactions: transactions || [], income: income || [], imports: batches || [] };
  }
  if (p.action === "transaction_add") {
    const symbol = str(p.symbol, 24).toUpperCase();
    const side = str(p.side, 20);
    const market = str(p.market || "BR", 12).toUpperCase();
    const currency = str(p.currency || (market === "BR" ? "BRL" : "USD"), 8).toUpperCase();
    if (!/^[A-Z0-9.\-]{1,24}$/.test(symbol) || !["buy","sell","split","bonus","transfer_in","transfer_out"].includes(side) || !["BR","US","GLOBAL","OTHER"].includes(market)) throw new Error("Ativo ou tipo de operação inválido.");
    const quantity = num(p.quantity, 0.0000000001);
    const unit_price = num(p.unit_price);
    const fees = num(p.fees ?? 0);
    const taxes = num(p.taxes ?? 0);
    const trade_date = date(p.trade_date);
    const dedupe_hash = str(p.dedupe_hash, 128) || null;
    const row = {
      account_id: account.id, portfolio_id: portfolio.id, symbol, market, side, trade_date,
      settlement_date: p.settlement_date ? date(p.settlement_date) : null,
      quantity, unit_price, fees, taxes, currency,
      fx_rate: p.fx_rate == null || p.fx_rate === "" ? null : num(p.fx_rate, 0.000000000001, 1e12),
      source_type: str(p.source_type || "manual", 24), source_name: str(p.source_name, 100) || null,
      external_reference: str(p.external_reference, 160) || null, dedupe_hash,
      notes: str(p.notes, 500) || null
    };
    const result = await db("ic_fin_transactions", "POST", [row], "return=representation");
    return { success: true, transaction: result?.[0] ?? null };
  }
  if (p.action === "income_add") {
    const symbol = str(p.symbol, 24).toUpperCase();
    if (!/^[A-Z0-9.\-]{1,24}$/.test(symbol)) throw new Error("Informe um ticker válido.");
    const gross_amount = num(p.gross_amount);
    const tax_amount = num(p.tax_amount ?? 0);
    const net_amount = num(p.net_amount ?? Math.max(0, gross_amount - tax_amount));
    const row = {
      account_id: account.id, portfolio_id: portfolio.id, symbol,
      income_type: str(p.income_type || "dividend", 32),
      event_date: p.event_date ? date(p.event_date) : null,
      payment_date: date(p.payment_date), gross_amount, tax_amount, net_amount,
      currency: str(p.currency || "BRL", 8).toUpperCase(),
      source_type: str(p.source_type || "manual", 24),
      source_name: str(p.source_name, 100) || null,
      dedupe_hash: str(p.dedupe_hash, 128) || null
    };
    const result = await db("ic_fin_income", "POST", [row], "return=representation");
    return { success: true, income: result?.[0] ?? null };
  }
  if (p.action === "import_create") {
    const source_type = str(p.source_type, 24);
    if (!["manual","csv","xlsx","ofx","pdf","broker_api","open_finance","b3"].includes(source_type)) throw new Error("Formato ou origem de importação não reconhecido.");
    const rows = await db("ic_fin_import_batches", "POST", [{
      account_id: account.id, portfolio_id: portfolio.id, source_type,
      source_name: str(p.source_name, 100) || null, file_name: str(p.file_name, 180) || null,
      status: "pending"
    }], "return=representation");
    return { success: true, batch: rows?.[0] ?? null };
  }
  throw new Error("Ação financeira não reconhecida.");
}

serve(async (req) => {
  if (!originAllowed(req)) return json({ success: false, error: "Origem não autorizada." }, 403, req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json({ success: false, error: "Use POST." }, 405, req);
  try {
    const p = await req.json();
    const account = await auth(p.auth_token);
    if (!account) return json({ success: false, error: "Sessão inválida. Entre novamente na VYTRIA." }, 401, req);
    const result = await handle(account, p);
    return json(result, 200, req);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erro inesperado.";
    return json({ success: false, error: message }, 400, req);
  }
});