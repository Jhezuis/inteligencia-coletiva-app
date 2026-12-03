import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const ALLOWED_ORIGINS = new Set([
  "https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev",
  "https://inteligencia-coletiva-projeto.inteligencia-coletiva.workers.dev",
  "http://localhost",
  "https://localhost",
  "capacitor://localhost"
]);

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    ...(origin && ALLOWED_ORIGINS.has(origin) ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store"
  };
}
function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8" } });
}
function toHex(bytes: Uint8Array): string { return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}
function serviceHeaders(prefer = ""): Record<string, string> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("Serviço temporariamente indisponível.");
  return { apikey: key, Authorization: "Bearer " + key, Accept: "application/json", "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) };
}
function baseUrl(): string {
  const value = Deno.env.get("SUPABASE_URL");
  if (!value) throw new Error("Serviço temporariamente indisponível.");
  return value.replace(/\/$/, "");
}
async function db(path: string, method = "GET", body?: unknown, prefer = ""): Promise<any> {
  const response = await fetch(baseUrl() + "/rest/v1/" + path, {
    method, headers: serviceHeaders(prefer),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  if (!response.ok) throw new Error("Falha ao consultar os dados da carteira (" + response.status + ").");
  return text ? JSON.parse(text) : null;
}
async function authenticate(token: unknown): Promise<any | null> {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return null;
  const params = new URLSearchParams({
    select: "id,token_expires_at,password_upgrade_required,locked_until",
    auth_token_hash: "eq." + await sha256(token),
    limit: "1"
  });
  const rows = await db("ic_community_accounts?" + params.toString());
  const account = Array.isArray(rows) ? rows[0] : null;
  if (!account || account.password_upgrade_required || !account.token_expires_at) return null;
  if (new Date(account.token_expires_at).getTime() <= Date.now()) return null;
  if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) return null;
  return account;
}
async function findAssets(query: string, assetType?: string): Promise<any[]> {
  const base = baseUrl() + "/rest/v1/ic_fin_instruments";
  const headers = serviceHeaders();
  const term = query.toUpperCase().replace(/[,*()%_]/g, "").trim();
  const allowedTypes = new Set(["stock","reit","etf","bdr","fixed_income","crypto","other"]);
  if (assetType && !allowedTypes.has(assetType)) throw new Error("Categoria de ativo inválida.");
  const makeParams = (fallback = false) => {
    const params = new URLSearchParams({select:"symbol,market,asset_type,currency,name,provider_symbol",order:"market.asc,symbol.asc",limit:"24"});
    if (assetType) params.set("asset_type","eq."+assetType);
    if (fallback) { params.set("market","eq.BR"); params.set("symbol","ilike."+term.slice(0,2)+"*"); }
    else params.set("or","(symbol.ilike.*"+term+"*,name.ilike.*"+term+"*)");
    return params;
  };
  const first = await fetch(base+"?"+makeParams().toString(),{headers});
  if (!first.ok) throw new Error("Não foi possível pesquisar o catálogo.");
  let rows:any[] = await first.json();
  if (!Array.isArray(rows)) rows=[];
  if (rows.length<5 && /^[A-Z0-9]{2,10}$/.test(term)) {
    const fallback=await fetch(base+"?"+makeParams(true).toString(),{headers});
    if (!fallback.ok) throw new Error("Não foi possível concluir a pesquisa.");
    const more=await fallback.json();
    if (Array.isArray(more)) { const seen=new Set(rows.map((x)=>x.market+":"+x.symbol)); rows=rows.concat(more.filter((x:any)=>!seen.has(x.market+":"+x.symbol))); }
  }
  return rows.sort((a,b)=>{const rank=(x:any)=>String(x.symbol).toUpperCase()===term?0:String(x.symbol).toUpperCase().startsWith(term)?1:2;return rank(a)-rank(b)||String(a.symbol).localeCompare(String(b.symbol));}).slice(0,24);
}
async function listPositions(accountId: string): Promise<any[]> {
  const aid = encodeURIComponent(accountId);
  const [transactions, instruments] = await Promise.all([
    db("ic_fin_transactions?select=id,symbol,market,side,quantity,unit_price,fees,trade_date,currency,created_at&account_id=eq." + aid + "&order=trade_date.asc,created_at.asc&limit=2000"),
    db("ic_fin_instruments?select=symbol,market,asset_type,name&limit=2000")
  ]);
  const catalog = new Map<string, any>();
  if (Array.isArray(instruments)) for (const item of instruments) catalog.set(item.market + ":" + item.symbol, item);
  const positions = new Map<string, any>();
  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const symbol = String(tx.symbol || "").toUpperCase();
    const market = String(tx.market || "BR").toUpperCase();
    const qty = Number(tx.quantity), price = Number(tx.unit_price), fees = Number(tx.fees || 0);
    if (!symbol || !Number.isFinite(qty) || qty <= 0) continue;
    const key = market + ":" + symbol;
    const p = positions.get(key) || { symbol, market, quantity: 0, average_price: 0, currency: tx.currency || "BRL", asset_type: catalog.get(key)?.asset_type || "other", name: catalog.get(key)?.name || symbol };
    const side = String(tx.side || "").toLowerCase();
    if (["buy", "bonus", "transfer_in", "split"].includes(side)) {
      const nextQty = p.quantity + qty;
      if (side === "buy") p.average_price = nextQty > 0 ? (p.quantity * p.average_price + qty * price + fees) / nextQty : 0;
      else if (side === "split") p.average_price = nextQty > 0 ? p.quantity * p.average_price / nextQty : 0;
      p.quantity = nextQty;
    } else if (["sell", "transfer_out"].includes(side)) {
      p.quantity = Math.max(0, p.quantity - qty);
    }
    positions.set(key, p);
  }
  return Array.from(positions.values()).filter((p) => p.quantity > 0).sort((a, b) => a.symbol.localeCompare(b.symbol));
}
async function addPosition(accountId: string, payload: any): Promise<void> {
  const symbol = typeof payload.symbol === "string" ? payload.symbol.trim().toUpperCase() : "";
  const market = typeof payload.market === "string" ? payload.market.trim().toUpperCase() : "BR";
  const side = payload.action === "add_transaction" ? String(payload.side || "").toLowerCase() : "buy";
  const quantity = Number(payload.quantity), unitPrice = Number(payload.unit_price), fees = Number(payload.fees || 0);
  const tradeDate = typeof payload.trade_date === "string" ? payload.trade_date : "";
  if (!/^[A-Z0-9.]{3,12}$/.test(symbol) || !["BR", "US", "GLOBAL", "OTHER"].includes(market)) throw new Error("Selecione um ativo válido no catálogo.");
  if (!["buy", "sell"].includes(side)) throw new Error("Selecione compra ou venda.");
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000000000) throw new Error("Informe uma quantidade válida.");
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1000000000) throw new Error("Informe um preço unitário válido.");
  if (!Number.isFinite(fees) || fees < 0 || fees > 1000000) throw new Error("Informe taxas válidas.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate) || Number.isNaN(Date.parse(tradeDate + "T12:00:00Z"))) throw new Error("Informe uma data válida.");
  const instrumentParams = new URLSearchParams({
    select: "id,symbol,market,currency", symbol: "eq." + symbol, market: "eq." + market, limit: "1"
  });
  const found = await db("ic_fin_instruments?" + instrumentParams.toString());
  const instrument = Array.isArray(found) ? found[0] : null;
  if (!instrument) throw new Error("Ativo não encontrado no catálogo. Não foi cadastrado nenhum ticker inventado.");
  if (side === "sell") {
    const current = await listPositions(accountId);
    const position = current.find((p) => p.symbol === symbol && p.market === market);
    if (!position || position.quantity < quantity) throw new Error("A quantidade de venda supera a posição cadastrada.");
  }
  const aid = encodeURIComponent(accountId);
  const portfolios = await db("ic_fin_portfolios?select=id&account_id=eq." + aid + "&order=created_at.asc&limit=1");
  let portfolioId = Array.isArray(portfolios) && portfolios[0]?.id;
  if (!portfolioId) {
    const created = await db("ic_fin_portfolios", "POST", [{ account_id: accountId, name: "Minha carteira", base_currency: "BRL" }], "return=representation");
    portfolioId = Array.isArray(created) ? created[0]?.id : null;
  }
  if (!portfolioId) throw new Error("Não foi possível preparar a carteira.");
  const inserted = await db("ic_fin_transactions", "POST", [{
    account_id: accountId, portfolio_id: portfolioId, instrument_id: instrument.id,
    symbol: instrument.symbol, market: instrument.market, side,
    trade_date: tradeDate, quantity, unit_price: unitPrice, fees,
    currency: instrument.currency, source_type: "manual", notes: "Movimentação manual"
  }], "return=representation");
  return Array.isArray(inserted) ? inserted[0] : null;
}



async function listTransactions(accountId: string): Promise<any[]> {
  const aid=encodeURIComponent(accountId);
  const rows=await db("ic_fin_transactions?select=id,symbol,market,side,trade_date,quantity,unit_price,fees,currency,source_type,created_at&account_id=eq."+aid+"&order=trade_date.desc,created_at.desc&limit=2000");
  return Array.isArray(rows)?rows:[];
}
function buildPortfolioHistoryFromTransactions(input: any[]): any[] {
  const rows = (Array.isArray(input) ? [...input] : []).sort((a, b) =>
    String(a.trade_date || "").localeCompare(String(b.trade_date || "")) ||
    String(a.created_at || "").localeCompare(String(b.created_at || ""))
  );
  const balances = new Map<string, { quantity: number; averageCost: number }>();
  const daily = new Map<string, number>();
  let activeDate = "";
  const saveDay = (date: string) => {
    let total = 0;
    for (const position of balances.values()) total += position.quantity * position.averageCost;
    daily.set(date, Math.round((total + Number.EPSILON) * 100) / 100);
  };
  for (const tx of rows) {
    const date = String(tx.trade_date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (activeDate && date !== activeDate) saveDay(activeDate);
    activeDate = date;
    const key = String(tx.market || "BR").toUpperCase() + ":" + String(tx.symbol || "").toUpperCase();
    const quantity = Number(tx.quantity), price = Number(tx.unit_price), fees = Number(tx.fees || 0);
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    const position = balances.get(key) || { quantity: 0, averageCost: 0 };
    const side = String(tx.side || "").toLowerCase();
    if (side === "buy") {
      const nextQuantity = position.quantity + quantity;
      position.averageCost = nextQuantity > 0 ? (position.quantity * position.averageCost + quantity * price + fees) / nextQuantity : 0;
      position.quantity = nextQuantity;
    } else if (side === "sell" || side === "transfer_out") {
      position.quantity = Math.max(0, position.quantity - quantity);
      if (position.quantity === 0) position.averageCost = 0;
    } else if (side === "bonus" || side === "transfer_in") {
      position.quantity += quantity;
    } else if (side === "split") {
      const nextQuantity = position.quantity + quantity;
      if (nextQuantity > 0) position.averageCost = position.quantity * position.averageCost / nextQuantity;
      position.quantity = nextQuantity;
    }
    balances.set(key, position);
  }
  if (activeDate) saveDay(activeDate);
  return Array.from(daily.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value, basis: "acquisition_cost" }));
}
async function buildPortfolioHistory(accountId: string): Promise<any[]> {
  const aid = encodeURIComponent(accountId);
  const rows = await db("ic_fin_transactions?select=id,symbol,market,side,trade_date,quantity,unit_price,fees,created_at&account_id=eq." + aid + "&order=trade_date.asc,created_at.asc&limit=2000");
  return buildPortfolioHistoryFromTransactions(Array.isArray(rows) ? rows : []);
}
async function getOwnedTransaction(accountId:string,transactionId:unknown):Promise<any>{
  if(typeof transactionId!=="string"||!/^[0-9a-f-]{36}$/i.test(transactionId))throw new Error("Identificador de operação inválido.");
  const rows=await db("ic_fin_transactions?select=id,account_id,symbol,market,side,trade_date,quantity,unit_price,fees,currency,source_type,created_at&account_id=eq."+encodeURIComponent(accountId)+"&id=eq."+encodeURIComponent(transactionId)+"&limit=1");
  const row=Array.isArray(rows)?rows[0]:null;
  if(!row||row.source_type!=="manual")throw new Error("Operação não encontrada nesta conta.");
  return row;
}
async function validateTransactionEdit(accountId:string,current:any,candidate:any):Promise<any>{
  const symbol=String(candidate.symbol||"").trim().toUpperCase(),market=String(candidate.market||"BR").trim().toUpperCase(),side=String(candidate.side||"").toLowerCase();
  const quantity=Number(candidate.quantity),unitPrice=Number(candidate.unit_price),fees=Number(candidate.fees||0),tradeDate=String(candidate.trade_date||"");
  if(!/^[A-Z0-9.]{3,12}$/.test(symbol)||!["BR","US","GLOBAL","OTHER"].includes(market))throw new Error("Selecione um ativo válido.");
  if(!["buy","sell"].includes(side))throw new Error("Operação inválida.");
  if(!Number.isFinite(quantity)||quantity<=0||quantity>1000000000)throw new Error("Quantidade inválida.");
  if(!Number.isFinite(unitPrice)||unitPrice<0||unitPrice>1000000000)throw new Error("Preço inválido.");
  if(!Number.isFinite(fees)||fees<0||fees>1000000)throw new Error("Taxas inválidas.");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)||Number.isNaN(Date.parse(tradeDate+"T12:00:00Z")))throw new Error("Data inválida.");
  const found=await db("ic_fin_instruments?select=id,symbol,market,currency&symbol=eq."+encodeURIComponent(symbol)+"&market=eq."+encodeURIComponent(market)+"&limit=1");
  const instrument=Array.isArray(found)?found[0]:null;
  if(!instrument)throw new Error("Ativo não encontrado no catálogo.");
  const all=await listTransactions(accountId);
  const sequence=all.map((tx:any)=>tx.id===current.id?{...tx,...candidate,symbol,market,side,quantity,unit_price:unitPrice,fees,trade_date:tradeDate}:tx)
    .sort((a:any,b:any)=>String(a.trade_date).localeCompare(String(b.trade_date))||String(a.created_at).localeCompare(String(b.created_at)));
  const balances=new Map<string,number>();
  for(const tx of sequence){
    const key=String(tx.market)+":"+String(tx.symbol).toUpperCase(),qty=Number(tx.quantity),old=balances.get(key)||0;
    if(["buy","bonus","transfer_in","split"].includes(String(tx.side)))balances.set(key,old+qty);
    else if(["sell","transfer_out"].includes(String(tx.side))){if(old+1e-9<qty)throw new Error("Esta edição deixaria uma venda maior que a posição disponível. Ajuste ou remova a venda correspondente.");balances.set(key,old-qty);}
  }
  return {symbol:instrument.symbol,market:instrument.market,side,trade_date:tradeDate,quantity,unit_price:unitPrice,fees,currency:instrument.currency,instrument_id:instrument.id};
}
async function updateTransaction(accountId:string,payload:any):Promise<void>{
  const current=await getOwnedTransaction(accountId,payload.transaction_id),candidate=await validateTransactionEdit(accountId,current,payload);
  await db("ic_fin_transactions?id=eq."+encodeURIComponent(current.id)+"&account_id=eq."+encodeURIComponent(accountId),"PATCH",candidate,"return=minimal");
}
async function deleteTransaction(accountId:string,transactionId:unknown):Promise<void>{
  const current=await getOwnedTransaction(accountId,transactionId);
  await db("ic_fin_transactions?id=eq."+encodeURIComponent(current.id)+"&account_id=eq."+encodeURIComponent(accountId),"DELETE");
}
function parseMarketCsv(input: string): string[][] {
  const firstLine = input.split(/\r?\n/, 1)[0] || "";
  const delimiter = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === delimiter && !quoted) {
      row.push(value); value = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(value); value = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
    } else value += ch;
  }
  if (value !== "" || row.length) { row.push(value); if (row.some((cell) => cell.trim() !== "")) rows.push(row); }
  return rows;
}
function parseMarketNumber(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  let text = String(value).trim().replace(/[R$%\s]/g, "");
  if (!text || text.startsWith("#")) return null;
  if (text.includes(",") && text.includes(".")) {
    text = text.lastIndexOf(",") > text.lastIndexOf(".")
      ? text.replace(/\./g, "").replace(",", ".")
      : text.replace(/,/g, "");
  } else if (text.includes(",")) text = text.replace(",", ".");
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}
function parseSheetTimestamp(value: string): string | null {
  const text = String(value || "").trim();
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (br) {
    const [, day, month, year, hour = "00", minute = "00", second = "00"] = br;
    const date = new Date(year+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0")+"T"+hour.padStart(2,"0")+":"+minute+":"+second+"-03:00");
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  const date = new Date(text);
  return text && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

async function fetchGoogleSheetQuotes(): Promise<Map<string, any> | null> {
  const sheetId = "17P1-cVWTf0cWbp8hK_Y9jVs4NsLiFlnEFop_ofctwVw";
  const urls = [
    "https://docs.google.com/spreadsheets/d/"+sheetId+"/export?format=csv&gid=0",
    "https://docs.google.com/spreadsheets/d/"+sheetId+"/gviz/tq?tqx=out:csv&sheet="+encodeURIComponent("COTAÇÕES")
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, { headers: { "Accept": "text/csv" }, redirect: "follow" });
      if (!response.ok) continue;
      const csv = await response.text();
      if (csv.length > 1500000 || /<html[\s>]/i.test(csv.slice(0, 500))) continue;
      const rows = parseMarketCsv(csv);
      if (rows.length < 2) continue;
      const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
      const headers = rows[0].map(normalize);
      const index = (test: (value: string) => boolean) => headers.findIndex(test);
      const tickerIndex = index((v) => v === "TICKER");
      const nameIndex = index((v) => v === "NOME");
      const priceIndex = index((v) => v.includes("COTACAO"));
      const changeIndex = index((v) => v.includes("VARIACAO"));
      const updatedIndex = index((v) => v.includes("ATUALIZACAO"));
      const statusIndex = index((v) => v === "STATUS");
      if (tickerIndex < 0 || priceIndex < 0) continue;
      const map = new Map<string, any>();
      const fetchedAt = new Date().toISOString();
      for (const row of rows.slice(1)) {
        const symbol = String(row[tickerIndex] || "").trim().toUpperCase();
        if (!/^[A-Z0-9.]{1,12}$/.test(symbol)) continue;
        const status = statusIndex >= 0 ? normalize(String(row[statusIndex] || "")) : "";
        if (status && /ERRO|INDISPONIVEL|SEM COTACAO|NAO DISPONIVEL/.test(status)) continue;
        const price = parseMarketNumber(row[priceIndex]);
        if (price === null || price <= 0) continue;
        const changeRaw = changeIndex >= 0 ? String(row[changeIndex] || "").trim() : "";
        let changePercent = changeIndex >= 0 ? parseMarketNumber(changeRaw) : null;
        if (changePercent !== null && !changeRaw.includes("%") && Math.abs(changePercent) <= 1) changePercent *= 100;
        const previousClose = changePercent === null || 1 + changePercent / 100 <= 0
          ? null : price / (1 + changePercent / 100);
        const changeValue = previousClose === null ? null : price - previousClose;
        const updateText = updatedIndex >= 0 ? String(row[updatedIndex] || "").trim() : "";
        map.set(symbol, {
          symbol, name: nameIndex >= 0 ? String(row[nameIndex] || "").trim().slice(0,160) : null,
          last_price: price, change_value: changeValue,
          change_percent: changePercent, previous_close: previousClose,
          currency: "BRL", market_time: parseSheetTimestamp(updateText),
          fetched_at: fetchedAt, source: "google_finance",
          status: "ok", stale: false, cached: false,
          spreadsheet_update: updateText
        });
      }
      if (map.size) return map;
    } catch (_error) {
      continue;
    }
  }
  return null;
}

async function getMarketQuotes(accountId: string, requestedSymbols: unknown, allowCatalogSymbols = false): Promise<any> {
  const positions = await listPositions(accountId);
  const owned = new Map<string, any>();
  for (const p of positions) {
    if (String(p.market || "").toUpperCase() !== "BR") continue;
    if (!["stock", "reit", "etf", "bdr"].includes(String(p.asset_type || ""))) continue;
    owned.set(String(p.symbol).toUpperCase(), p);
  }
  const requested = Array.isArray(requestedSymbols) ? requestedSymbols : Array.from(owned.keys());
  if (allowCatalogSymbols) {
    const catalogRows = await db("ic_fin_instruments?select=symbol,market,asset_type,name&market=eq.BR&limit=2000");
    for (const item of Array.isArray(catalogRows) ? catalogRows : []) {
      if (["stock","reit","etf","bdr"].includes(String(item.asset_type || ""))) {
        const symbol = String(item.symbol || "").toUpperCase();
        if (symbol) owned.set(symbol, {symbol, market:"BR", asset_type:item.asset_type, name:item.name || symbol});
      }
    }
  }
  const symbols = [...new Set(requested.map((v: unknown) => typeof v === "string" ? v.trim().toUpperCase() : "")
    .filter((v: string) => /^[A-Z0-9.]{1,12}$/.test(v)))].slice(0, 40);
  const allowed = symbols.filter((symbol: string) => owned.has(symbol));
  const ignored = symbols.filter((symbol: string) => !owned.has(symbol));
  const apiKey = Deno.env.get("BRAPI_API_KEY") || "";
  const noToken = new Set(["PETR4", "MGLU3", "VALE3", "ITUB4", "MXRF11", "HGLG11"]);
  const now = Date.now(), sheetTtl = 20 * 60 * 1000, brapiTtl = 180 * 60 * 1000;
  const results: any[] = [];
  let sheetMap: Map<string, any> | null = null, sheetChecked = false;
  for (const symbol of allowed) {
    const rows = await db("ic_fin_market_quotes?select=market,symbol,asset_type,currency,last_price,change_value,change_percent,previous_close,market_time,fetched_at,source,provider_symbol,quote_status,raw_data&market=eq.BR&symbol=eq." + encodeURIComponent(symbol) + "&limit=1");
    const cached = Array.isArray(rows) ? rows[0] : null;
    const cachedAt = cached?.fetched_at ? new Date(cached.fetched_at).getTime() : 0;
    const cachedTtl = cached?.source === "google_finance" ? sheetTtl : brapiTtl;
    const cachedResult = (status: string, stale: boolean) => ({
      symbol, name: cached?.raw_data?.shortName || owned.get(symbol)?.name || null,
      last_price: cached?.last_price === null || cached?.last_price === undefined ? null : Number(cached.last_price),
      change_value: cached?.change_value === null || cached?.change_value === undefined ? null : Number(cached.change_value),
      change_percent: cached?.change_percent === null || cached?.change_percent === undefined ? null : Number(cached.change_percent),
      previous_close: cached?.previous_close === null || cached?.previous_close === undefined ? null : Number(cached.previous_close),
      currency: cached?.currency || "BRL", market_time: cached?.market_time || null,
      fetched_at: cached?.fetched_at || null, source: cached?.source || null,
      status, stale, cached: true
    });
    if (cached && cached.last_price !== null && cachedAt > 0 && now - cachedAt < cachedTtl) {
      const cacheAge = now - cachedAt;
      const isOldBrapiCache = cached.source === "brapi" && cacheAge > 30 * 60 * 1000;
      results.push(cachedResult(isOldBrapiCache ? "cached" : "ok", isOldBrapiCache));
      continue;
    }
    if (!sheetChecked) {
      sheetMap = await fetchGoogleSheetQuotes();
      sheetChecked = true;
    }
    const sheetQuote = sheetMap?.get(symbol);
    if (sheetQuote) {
      const row = {
        market: "BR", symbol, asset_type: owned.get(symbol)?.asset_type || null,
        currency: "BRL", last_price: sheetQuote.last_price,
        change_value: sheetQuote.change_value, change_percent: sheetQuote.change_percent,
        previous_close: sheetQuote.previous_close, market_time: sheetQuote.market_time,
        fetched_at: sheetQuote.fetched_at, source: "google_finance",
        provider_symbol: symbol, quote_status: "ok",
        raw_data: { shortName: sheetQuote.name || owned.get(symbol)?.name || "", spreadsheet_update: sheetQuote.spreadsheet_update || "" }
      };
      await db("ic_fin_market_quotes?on_conflict=market,symbol", "POST", [row], "resolution=merge-duplicates,return=minimal");
      results.push(sheetQuote);
      continue;
    }
    if (!apiKey && !noToken.has(symbol)) {
      results.push(cached && cached.last_price !== null ? cachedResult("stale", true) : {
        symbol, status: "provider_auth_required", stale: false, fetched_at: null
      });
      continue;
    }
    try {
      const headers: Record<string, string> = { "Accept": "application/json" };
      if (apiKey) headers.Authorization = "Bearer " + apiKey;
      const response = await fetch("https://brapi.dev/api/quote/" + encodeURIComponent(symbol), { headers });
      if (!response.ok) {
        const status = response.status;
        const statusName = status === 401 || status === 403 ? "provider_auth_required" : status === 429 ? "rate_limited" : "unavailable";
        results.push(cached && cached.last_price !== null ? cachedResult("stale", true) : {
          symbol, status: statusName, stale: false, fetched_at: null
        });
        if (status === 429) break;
        continue;
      }
      const payload = await response.json();
      const quote = Array.isArray(payload?.results) ? payload.results.find((item: any) => item?.symbol === symbol) || payload.results[0] : null;
      const price = Number(quote?.regularMarketPrice);
      if (!quote || !Number.isFinite(price) || price <= 0) {
        results.push({ symbol, status: "unavailable", stale: false, fetched_at: null });
        continue;
      }
      const changeValue = quote.regularMarketChange === null || quote.regularMarketChange === undefined ? null : Number(quote.regularMarketChange);
      const changePercent = quote.regularMarketChangePercent === null || quote.regularMarketChangePercent === undefined ? null : Number(quote.regularMarketChangePercent);
      const previousClose = quote.regularMarketPreviousClose === null || quote.regularMarketPreviousClose === undefined ? null : Number(quote.regularMarketPreviousClose);
      const marketTime = typeof quote.regularMarketTime === "string" && !Number.isNaN(Date.parse(quote.regularMarketTime)) ? new Date(quote.regularMarketTime).toISOString() : null;
      const fetchedAt = new Date().toISOString();
      const row = {
        market: "BR", symbol, asset_type: owned.get(symbol)?.asset_type || null,
        currency: String(quote.currency || "BRL").toUpperCase(),
        last_price: price, change_value: Number.isFinite(changeValue) ? changeValue : null,
        change_percent: Number.isFinite(changePercent) ? changePercent : null,
        previous_close: Number.isFinite(previousClose) ? previousClose : null,
        market_time: marketTime, fetched_at: fetchedAt, source: "brapi",
        provider_symbol: String(quote.symbol || symbol).slice(0, 24),
        quote_status: "ok", raw_data: { shortName: String(quote.shortName || quote.longName || owned.get(symbol)?.name || "").slice(0, 160) }
      };
      await db("ic_fin_market_quotes?on_conflict=market,symbol", "POST", [row], "resolution=merge-duplicates,return=minimal");
      results.push({
        symbol, name: row.raw_data.shortName || null, last_price: price,
        change_value: row.change_value, change_percent: row.change_percent,
        previous_close: row.previous_close, currency: row.currency,
        market_time: marketTime, fetched_at: fetchedAt, source: "brapi",
        status: "ok", stale: false, cached: false
      });
    } catch (_error) {
      results.push(cached && cached.last_price !== null ? cachedResult("stale", true) : {
        symbol, status: "unavailable", stale: false, fetched_at: null
      });
    }
  }
  return {
    success: true, provider: "google_finance_with_brapi_fallback",
    sheet_checked: sheetChecked, sheet_source_available: sheetChecked ? !!sheetMap : null,
    brapi_api_key_configured: !!apiKey, cache_ttl_minutes: { google_finance: 20, brapi: 180 },
    results, ignored_symbols: ignored
  };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { success: false, error: "Use POST." }, 405);
  const origin = req.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(req, { success: false, error: "Origem não autorizada." }, 403);
  try {
    const payload = await req.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json(req, { success: false, error: "Corpo inválido." }, 400);
    const account = await authenticate(payload.account_token);
    if (!account) return json(req, { success: false, error: "Faça login na VYTRIA para acessar sua carteira." }, 401);
    if (payload.action === "market_quotes") {
      const result = await getMarketQuotes(account.id, payload.symbols);
      return json(req, result);
    }
    if (payload.action === "trade_quote") {
      const symbol = typeof payload.symbol === "string" ? payload.symbol.trim().toUpperCase() : "";
      if (!/^[A-Z0-9.]{3,12}$/.test(symbol)) return json(req, {success:false,error:"Ticker inválido."},400);
      const result = await getMarketQuotes(account.id, [symbol], true);
      return json(req, result);
    }
    if (payload.action === "search_assets") {
      if (typeof payload.query !== "string") return json(req, { success: false, error: "Digite o ticker ou nome do ativo." }, 400);
      const query = payload.query.trim();
      if (query.length < 2 || query.length > 40) return json(req, { success: false, error: "A pesquisa deve ter entre 2 e 40 caracteres." }, 400);
      const assetType = typeof payload.asset_type === "string" && payload.asset_type ? payload.asset_type : undefined;
      const assets = await findAssets(query, assetType);
      return json(req, { success: true, query, asset_type: assetType || "all", assets, catalog_scope: "curated_b3_catalog", quote_data_included: false, message: assets.length ? null : "Nenhum ativo encontrado nesta categoria." });
    }
    if (payload.action === "list_positions") {
      const positions = await listPositions(account.id);
      return json(req, { success: true, positions });
    }
    if(payload.action==="list_transactions"){const transactions=await listTransactions(account.id);return json(req,{success:true,transactions,history_points:buildPortfolioHistoryFromTransactions(transactions),history_basis:"acquisition_cost"});}
    if(payload.action==="portfolio_history")return json(req,{success:true,history_points:await buildPortfolioHistory(account.id),history_basis:"acquisition_cost"});
    if(payload.action==="delete_transaction"){await deleteTransaction(account.id,payload.transaction_id);const transactions=await listTransactions(account.id);return json(req,{success:true,positions:await listPositions(account.id),transactions,history_points:buildPortfolioHistoryFromTransactions(transactions),history_basis:"acquisition_cost"});}
    if(payload.action==="update_transaction"){await updateTransaction(account.id,payload);const transactions=await listTransactions(account.id);return json(req,{success:true,positions:await listPositions(account.id),transactions,history_points:buildPortfolioHistoryFromTransactions(transactions),history_basis:"acquisition_cost"});}
    if (payload.action === "add_position" || payload.action === "add_transaction") {
      const transaction=await addPosition(account.id,payload);
      const transactions=await listTransactions(account.id);
      return json(req,{success:true,transaction,positions:await listPositions(account.id),transactions,history_points:buildPortfolioHistoryFromTransactions(transactions),history_basis:"acquisition_cost",message:payload.action==="add_transaction"?"Movimentação registrada na carteira desta conta.":"Ativo cadastrado na carteira desta conta."});
    }
    return json(req, { success: false, error: "Ação não autorizada." }, 400);
  } catch (error) {
    console.error("portfolio API error", error);
    return json(req, { success: false, error: error instanceof Error ? error.message : "Erro interno." }, 400);
  }
});