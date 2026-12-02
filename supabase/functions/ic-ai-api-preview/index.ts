import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const ALLOWED_ORIGINS = new Set(["https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev", "https://inteligencia-coletiva-projeto.felipejesus1887.workers.dev", "https://localhost", "http://localhost", "capacitor://localhost", "https://vytria-save-preview.inteligencia-coletiva.workers.dev"]);
function originAllowed(req: Request): boolean { const origin = req.headers.get("origin"); return !origin || ALLOWED_ORIGINS.has(origin); }

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    ...(originAllowed(req) && origin ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600"
  };
}
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY");
const GROQ_KEY = Deno.env.get("GROQ_API_KEY");
const OPENAI_KEY = Deno.env.get("OPENAI_API_KEY");
const PROVIDERS = ["Gemini", "Groq", "OpenAI"] as const;
type Provider = typeof PROVIDERS[number];
const GEMINI_MODEL = "gemini-3-flash-preview";
const GROQ_MODEL = "openai/gpt-oss-120b";
const OPENAI_MODEL = "gpt-4.1-mini";

async function requestAI(provider: Provider, question: string): Promise<string> {
  let url = "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: unknown;
  if (provider === "Gemini") {
    if (!GEMINI_KEY) throw new Error("GEMINI_API_KEY não configurada");
    url = "https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODEL + ":generateContent?key=" + GEMINI_KEY;
    body = { contents: [{ parts: [{ text: question }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 1400 } };
  } else {
    const isGroq = provider === "Groq";
    const key = isGroq ? GROQ_KEY : OPENAI_KEY;
    if (!key) throw new Error((isGroq ? "GROQ" : "OPENAI") + "_API_KEY não configurada");
    url = isGroq ? "https://api.groq.com/openai/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
    headers.Authorization = "Bearer " + key;
    body = {
      model: isGroq ? GROQ_MODEL : OPENAI_MODEL,
      messages: [
        { role: "system", content: "Você é um especialista analítico. Seja claro, preciso, crítico e honesto sobre incertezas." },
        { role: "user", content: question },
      ],
      temperature: 0.3,
      max_tokens: 1400,
    };
  }
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || ("Erro HTTP " + response.status));
  if (provider === "Gemini") {
    const answer = data?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("\n");
    if (!answer) throw new Error("Gemini não retornou uma resposta");
    return answer;
  }
  const answer = data?.choices?.[0]?.message?.content;
  if (!answer) throw new Error(provider + " não retornou resposta");
  return answer;
}

async function safeRequest(provider: Provider, question: string) {
  try {
    return { success: true, answer: await requestAI(provider, question), error: null };
  } catch (error) {
    return { success: false, answer: null, error: error instanceof Error ? error.message : String(error) };
  }
}
function clip(value: unknown, limit = 5000): string {
  const valueText = typeof value === "string" ? value : "";
  return valueText.length > limit ? valueText.slice(0, limit) + "\n[trecho limitado para caber na deliberação]" : valueText;
}
function verdictOf(answer: string | null): string {
  if (!answer) return "NÃO PARTICIPOU";
  const first = answer.split("\n").slice(0, 3).join(" ").toUpperCase();
  if (first.includes("DISCORDO")) return "DISCORDA";
  if (first.includes("RESSALVA")) return "CONCORDA COM RESSALVAS";
  if (first.includes("CONCORDO")) return "CONCORDA";
  return "VEREDITO NÃO IDENTIFICADO";
}
async function coordinator(prompt: string) {
  let lastError: string | null = null;
  for (const provider of ["OpenAI", "Groq", "Gemini"] as Provider[]) {
    const result = await safeRequest(provider, prompt);
    if (result.success) return { ...result, provider };
    lastError = result.error;
  }
  return { success: false, answer: null, provider: null, error: lastError };
}

async function collective(question: string, thoughtContext = "") {
  const identityInstruction = "IDENTIDADE OBRIGATÓRIA: Você é a VYTRIA, assistente de inteligência artificial da plataforma VYTRIA. Apresente-se somente como VYTRIA. Nunca se identifique como Assistente Coletivo, Assistente coletivo ou Inteligência Coletiva. Se perguntarem seu nome, responda: Sou a VYTRIA, sua assistente de inteligência artificial. A marca antiga Inteligência Coletiva pode aparecer apenas como nome legado interno, nunca como identidade pública.\\n\\n";
  const contextualQuestion = identityInstruction + (thoughtContext
    ? "CONTEXTO RECUPERADO DA MEMÓRIA (use criticamente; não trate como verdade automática):\\n" + thoughtContext + "\\n\\nPERGUNTA ATUAL:\\n" + question
    : question);
  const initialEntries = await Promise.all(PROVIDERS.map(async (provider) => [provider, await safeRequest(provider, contextualQuestion)] as const));
  const responses = Object.fromEntries(initialEntries) as Record<Provider, Awaited<ReturnType<typeof safeRequest>>>;
  const available = PROVIDERS.filter((provider) => responses[provider].success);
  if (available.length === 0) {
    return { success: false, provider: "VYTRIA", responses, reviews: {}, synthesis: null, answer: null, error: "Nenhum provedor conseguiu responder." };
  }

  const material = available.map((provider) => "ANÁLISE ORIGINAL — " + provider + ":\n" + clip(responses[provider].answer)).join("\n\n");
  const candidatePrompt = [
    "Você coordena a VYTRIA. Produza uma conclusão provisória aprofundada, organizada em seções claras, com no máximo 100 linhas. Use linguagem simples, evidências e contexto recuperado do banco quando pertinente.",
    "Compare as análises originais, identifique fatos sustentados, pontos sem evidência, concordâncias e divergências.",
    "Não invente fontes, dados ou consenso. Se houver lacunas, declare-as.",
    "Apresente uma proposta que será submetida à avaliação independente das três IAs.",
    "\nPERGUNTA:\n" + question,
    "\nANÁLISES ORIGINAIS:\n" + material,
  ].join("\n");
  const candidate = await coordinator(candidatePrompt);
  if (!candidate.success || !candidate.answer) {
    return { success: false, provider: "VYTRIA", responses, reviews: {}, synthesis: null, answer: null, error: "Não foi possível gerar a conclusão provisória: " + (candidate.error || "erro desconhecido") };
  }

  const reviewPrompt = (reviewer: Provider) => [
    "Você é " + reviewer + ", participante independente da deliberação.",
    "Avalie criticamente a conclusão provisória usando a pergunta e as análises originais. Não finja concordância.",
    "Diferencie erro factual, inferência, opinião e informação não verificada. Cite pontos específicos das análises como evidência; não invente fontes.",
    "Sua primeira linha DEVE ser exatamente uma destas opções:",
    "VEREDITO: CONCORDO",
    "VEREDITO: CONCORDO COM RESSALVAS",
    "VEREDITO: DISCORDO",
    "Depois apresente no máximo 3 tópicos curtos: principal evidência, ressalva importante e posição final. Limite total: 70 palavras.",
    "Se não houver evidência suficiente, diga isso claramente.",
    "\nPERGUNTA:\n" + question,
    "\nANÁLISES ORIGINAIS:\n" + material,
    "\nCONCLUSÃO PROVISÓRIA:\n" + clip(candidate.answer, 6000),
  ].join("\n");

  const reviewEntries = await Promise.all(PROVIDERS.map(async (provider) => [provider, await safeRequest(provider, reviewPrompt(provider))] as const));
  const reviews = Object.fromEntries(reviewEntries) as Record<Provider, Awaited<ReturnType<typeof safeRequest>>>;
  const reviewMaterial = PROVIDERS.map((provider) => {
    const review = reviews[provider];
    return review.success
      ? "AVALIAÇÃO DE " + provider + " — " + verdictOf(review.answer) + ":\n" + clip(review.answer, 3500)
      : "AVALIAÇÃO DE " + provider + " — NÃO PARTICIPOU: " + review.error;
  }).join("\n\n");

  const finalPrompt = [
    "Você é o relator final interno da VYTRIA. Entregue somente a resposta ao usuário, em linguagem simples e natural. Não mencione nomes de provedores ou modelos, votações, revisões internas, etapas de deliberação, créditos, APIs ou falhas técnicas. Não mostre análises brutas. Comece respondendo diretamente. Seja conciso por padrão (até 120 palavras), mas aprofunde quando a pergunta exigir. Preserve apenas incertezas ou divergências que mudem a conclusão, explicando-as sem expor o processo interno. Inclua próximo passo apenas quando realmente ajudar.",
    "Não trate silêncio, falha técnica ou resposta incompleta como concordância.",
    "Não declare unanimidade se os vereditos não forem todos CONCORDO.",
    "Preserve somente divergências relevantes. Explique em uma frase qual argumento está mais bem sustentado.",
    "Entregue somente: conclusão prática; uma ressalva se necessária; próximo passo se útil. Não repita o processo, não copie análises originais, não use referências externas que não estejam nas contribuições. Não diga que houve votação ou consentimento humano.",
    "\nPERGUNTA:\n" + question,
    "\nCONCLUSÃO PROVISÓRIA:\n" + clip(candidate.answer, 5000),
    "\nAVALIAÇÕES INDEPENDENTES:\n" + reviewMaterial,
  ].join("\n");
  const finalResult = await coordinator(finalPrompt);
  const finalText = finalResult.success && finalResult.answer
    ? finalResult.answer
    : "Não foi possível gerar a síntese final automatizada. A conclusão provisória e as avaliações individuais seguem abaixo.";

  const verdicts = Object.fromEntries(PROVIDERS.map((provider) => [provider, reviews[provider].success ? verdictOf(reviews[provider].answer) : "NÃO PARTICIPOU"])) as Record<Provider, string>;
  const participated = Object.values(verdicts).filter((v) => v !== "NÃO PARTICIPOU" && v !== "VEREDITO NÃO IDENTIFICADO");
  const unanimous = participated.length === 3 && participated.every((v) => v === "CONCORDA");
  const consensusLabel = unanimous ? "UNANIMIDADE ENTRE AS TRÊS AVALIAÇÕES" : participated.length === 0 ? "SEM VALIDAÇÃO CONCLUÍDA" : "CONSENSO NÃO UNÂNIME — VER DIVERGÊNCIAS";
  const visibleReport = [
    "CONCLUSÃO\n" + clip(finalText, 6000),
    "DELIBERAÇÃO: " + consensusLabel,
    ...PROVIDERS.map((provider) => "• " + provider + ": " + verdicts[provider] + (reviews[provider].success ? "" : " (" + clip(reviews[provider].error || "indisponível", 90) + ")")),
    ...(() => {
      const notes = PROVIDERS.filter((provider) => reviews[provider].success)
        .map((provider) => provider + ": " + clip(reviews[provider].answer.replace(/^VEREDITO:.*$/m, "").trim(), 180))
        .filter((note) => note.length > 8);
      return notes.length ? ["RESSALVAS IMPORTANTES", ...notes.slice(0, 2)] : [];
    })(),
  ].join("\n\n");
  return {
    success: true,
    provider: "VYTRIA",
    model: "Gemini 3 + Groq + OpenAI",
    responses,
    candidate: { provider: candidate.provider, answer: candidate.answer },
    reviews,
    consensus: { label: consensusLabel, verdicts },
    synthesis: visibleReport,
    answer: visibleReport,
  };
}



function supabaseHeaders(prefer = ""): Record<string, string> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada");
  return {
    "apikey": key,
    "Authorization": "Bearer " + key,
    "Content-Type": "application/json",
    ...(prefer ? { "Prefer": prefer } : {}),
  };
}

async function databaseRequest(path: string, method = "GET", body?: unknown, prefer = "") {
  const baseValue = Deno.env.get("SUPABASE_URL");
  if (!baseValue) throw new Error("SUPABASE_URL não configurada");
  const base = baseValue.endsWith("/") ? baseValue.slice(0, -1) : baseValue;
  const response = await fetch(base + "/rest/v1/" + path, {
    method,
    headers: supabaseHeaders(prefer),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error("Supabase DB " + response.status + ": " + text.slice(0, 500));
  return text ? JSON.parse(text) : null;
}

function hex(bytes: Uint8Array): string { return Array.from(bytes).map((b) => b.toString(16).padStart(2,"0")).join(""); }
async function hashSessionToken(token: string): Promise<string> {
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)); return hex(new Uint8Array(digest));
}
async function authenticateAIAccountToken(value: unknown): Promise<any | null> {
  if (typeof value !== "string" || value.length < 32 || value.length > 128) return null;
  const tokenHash = await hashSessionToken(value);
  const rows = await databaseRequest("ic_community_accounts?select=id,username,auth_token_hash,token_expires_at,password_upgrade_required&auth_token_hash=eq." + tokenHash + "&limit=1");
  const account = Array.isArray(rows) ? rows[0] : null;
  if (!account || !account.token_expires_at || new Date(account.token_expires_at).getTime() <= Date.now() || account.password_upgrade_required) return null;
  return account;
}
async function createAISession(accountId: string | null = null): Promise<{session_token:string;expires_at:string}> {
 const token=hex(crypto.getRandomValues(new Uint8Array(32))); const sessionId=crypto.randomUUID();
 const expiresAt=new Date(Date.now()+90*24*60*60*1000).toISOString();
 await databaseRequest("ic_ai_sessions","POST",[{session_id:sessionId,account_id:accountId,token_hash:await hashSessionToken(token),expires_at:expiresAt}],"return=minimal");
  await databaseRequest("sessions?on_conflict=id","POST",[{id:sessionId,created_at:new Date().toISOString(),updated_at:new Date().toISOString()}],"resolution=ignore-duplicates,return=minimal");
 return {session_token:token,expires_at:expiresAt};
}
async function linkSessionDataToAccount(sessionId: string, accountId: string): Promise<void> {
  const sid = encodeURIComponent(sessionId), aid = encodeURIComponent(accountId);
  try {
    const [profiles, preferences] = await Promise.all([
      databaseRequest("ic_user_profiles?select=session_id&account_id=eq." + aid + "&limit=1"),
      databaseRequest("ic_ai_memory_preferences?select=session_id&account_id=eq." + aid + "&limit=1")
    ]);
    const jobs: Promise<unknown>[] = [
      databaseRequest("ic_ai_memory_items?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal"),
      databaseRequest("ic_ai_memory_events?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal"),
      databaseRequest("ic_ai_memory_decisions?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal"),
      databaseRequest("ic_long_term_memory?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal"),
      databaseRequest("ic_thought_cycles?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal")
    ];
    if (!Array.isArray(profiles) || !profiles.length) jobs.push(
      databaseRequest("ic_user_profiles?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal")
    );
    if (!Array.isArray(preferences) || !preferences.length) jobs.push(
      databaseRequest("ic_ai_memory_preferences?session_id=eq." + sid + "&or=(account_id.is.null,account_id.eq." + aid + ")", "PATCH", {account_id:accountId}, "return=minimal")
    );
    await Promise.all(jobs.map(job => job.catch(error => {
      console.error("Falha ao vincular dado de sessão à conta:", error);
      return null;
    })));
  } catch (error) {
    console.error("Falha na migração segura da sessão para a conta:", error);
  }
}
async function resolveAISession(value:unknown, accountId: string | null = null):Promise<string|null>{
 if(typeof value!=="string"||!/^[a-f0-9]{64}$/i.test(value))return null;
 const hash=await hashSessionToken(value),now=new Date().toISOString();
 const rows=await databaseRequest("ic_ai_sessions?select=session_id,account_id&token_hash=eq."+hash+"&revoked_at=is.null&expires_at=gt."+encodeURIComponent(now)+"&limit=1");
 const row=Array.isArray(rows)?rows[0]:null; if(typeof row?.session_id!=="string")return null;
 if (row.account_id !== null && row.account_id !== undefined && row.account_id !== accountId) return null;
 const patch: Record<string,unknown> = {last_seen_at:now};
 if (accountId && !row.account_id) {
   patch.account_id = accountId;
   await databaseRequest("ic_ai_sessions?session_id=eq."+encodeURIComponent(row.session_id)+"&account_id=is.null","PATCH",patch,"return=minimal");
   const verified = await databaseRequest("ic_ai_sessions?select=session_id,account_id&session_id=eq."+encodeURIComponent(row.session_id)+"&limit=1");
   if (Array.isArray(verified) && verified[0]?.account_id === accountId) {
     await linkSessionDataToAccount(row.session_id, accountId);
   } else {
     return null;
   }
 } else {
   databaseRequest("ic_ai_sessions?session_id=eq."+encodeURIComponent(row.session_id),"PATCH",patch,"return=minimal").catch(()=>{});
 }
 return row.session_id;
}
async function saveConversationTurn(accountId: string | null, sessionId: string, conversationId: string, userText: string, assistantText: string) {
  if (!accountId) return;
  await databaseRequest("ic_ai_conversation_messages", "POST", [
    {account_id:accountId,session_id:sessionId,conversation_id:conversationId,role:"user",content:clip(userText,20000)},
    {account_id:accountId,session_id:sessionId,conversation_id:conversationId,role:"assistant",content:clip(assistantText,20000)}
  ], "return=minimal");
}


function validMemorySession(sessionId: string | null): string | null {
  return sessionId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    ? sessionId : null;
}

async function loadInstitutionalContext(): Promise<string> {
  try {
    const rows = await databaseRequest("ic_ai_institutional_knowledge?select=knowledge_key,title,content,category&status=eq.active&order=category.asc,knowledge_key.asc&limit=40");
    const entries = Array.isArray(rows) ? rows : [];
    const facts = [
      "IDENTIDADE DA PLATAFORMA: VYTRIA (IC).",
      "PROPOSTA: transformar ideias em oportunidades, apoiar projetos, geração de renda e construção de negócios com IA.",
      "ASSISTENTE: Assistente Coletivo, a interface conversacional da plataforma.",
      "ARQUITETURA: três provedores de IA estão integrados atualmente: " + [...PROVIDERS].join(", ") + ". São provedores/modelos usados pelo motor coletivo, não três assistentes independentes cadastrados em catálogo público.",
      "RECONHECIMENTO DO SITE: quando a conversa ocorre dentro da VYTRIA, reconheça o próprio ambiente. Não pergunte qual site se a referência for 'este site', 'aqui' ou 'VYTRIA'.",
      "IDIOMAS: responda no idioma da mensagem atual, respeite a preferência explícita e interprete erros de digitação pelo contexto."
    ];
    const stored = entries.map((entry: any) => "[" + entry.category + "/" + entry.knowledge_key + "] " + entry.title + ": " + entry.content);
    return [...facts, ...stored].join("\n").slice(0, 6500);
  } catch (error) {
    console.error("Falha ao recuperar memória institucional:", error);
    return "A plataforma é VYTRIA (IC), e você é o Assistente Coletivo. Reconheça o site atual sem pedir seu endereço quando o contexto já estiver claro.";
  }
}

async function loadThoughtContext(sessionId: string | null, accountId: string | null = null): Promise<string> {
  try {
    const safeSession = validMemorySession(sessionId);
    const memoryScopeFilter = accountId
      ? "&or=(and(memory_scope.eq.private,account_id.eq." + encodeURIComponent(accountId) + "),memory_scope.eq.collective)"
      : safeSession
        ? "&or=(and(memory_scope.eq.private,session_id.eq." + encodeURIComponent(safeSession) + "),memory_scope.eq.collective)"
        : "&memory_scope=eq.collective";
    const memoryPromise = databaseRequest(
      "ic_long_term_memory?select=memory_type,title,content,confidence,status,memory_scope" +
      "&status=eq.active&order=importance.desc,updated_at.desc&limit=8" + memoryScopeFilter
    );
    const cycleFilter = accountId ? "account_id=eq." + encodeURIComponent(accountId) : "session_id=eq." + encodeURIComponent(safeSession || "");
    const cyclePromise = (accountId || safeSession)
      ? databaseRequest("ic_thought_cycles?select=user_input,final_conclusion,consensus_status,created_at&" + cycleFilter + "&status=eq.completed&final_conclusion=not.is.null&order=updated_at.desc&limit=5")
      : Promise.resolve([]);
    const [memories, cycles] = await Promise.all([memoryPromise, cyclePromise]);
    const memoryText = (Array.isArray(memories) ? memories : []).map((m: any) =>
      "[MEMÓRIA " + m.memory_scope + "/" + m.memory_type + " | confiança " + m.confidence + "] " + m.title + ": " + m.content
    );
    const cycleText = (Array.isArray(cycles) ? cycles : []).map((c: any) =>
      "[DELIBERAÇÃO ANTERIOR | " + c.consensus_status + "] Pergunta: " + c.user_input + "\nConclusão: " + c.final_conclusion
    );
    return [...memoryText, ...cycleText].join("\n\n").slice(0, 9000);
  } catch (error) {
    console.error("Falha ao recuperar memória:", error);
    return "";
  }
}

async function persistThoughtCycle(question: string, result: any, sessionId: string | null, accountId: string | null = null) {
  try {
    const cycleRows = await databaseRequest(
      "ic_thought_cycles",
      "POST",
      [{
        session_id: validMemorySession(sessionId),
        account_id: accountId,
        user_input: question,
        intent: "complex",
        status: "collecting",
        consensus_status: result?.consensus?.label?.includes("UNANIMIDADE") ? "unanimous" :
          result?.consensus?.label?.includes("NÃO UNÂNIME") ? "divergent" : "pending",
        final_conclusion: result?.synthesis || null,
        metadata: { model: result?.model || null, provider: result?.provider || null },
      }],
      "return=representation"
    );
    const cycleId = cycleRows?.[0]?.id;
    if (!cycleId) return;

    const providers = ["Gemini", "Groq", "OpenAI"];
    const contributionRows = providers.map((agent) => {
      const original = result?.responses?.[agent];
      const review = result?.reviews?.[agent];
      return {
        cycle_id: cycleId,
        agent_name: agent,
        role: "independent_evaluator",
        participated: Boolean(original?.success || review?.success),
        verdict: review?.success ? verdictOf(review.answer) : "NÃO PARTICIPOU",
        response: original?.success ? clip(original.answer, 12000) : null,
        failure_reason: !original?.success && !review?.success ? (review?.error || original?.error || "Não participou") : null,
        metadata: {
          review: review?.success ? clip(review.answer, 12000) : null,
          review_error: review?.success ? null : review?.error || null,
        },
      };
    });
    await databaseRequest("ic_thought_contributions", "POST", contributionRows, "return=minimal");

    const revisions = [];
    if (result?.candidate?.answer) revisions.push({
      cycle_id: cycleId, revision_no: 1, stage: "initial", author: result.candidate.provider || "coordinator",
      content: clip(result.candidate.answer, 16000),
      rationale: null,
    });
    if (result?.synthesis) revisions.push({
      cycle_id: cycleId, revision_no: 2, stage: "final", author: "collective_coordinator",
      content: clip(result.synthesis, 20000),
      rationale: "Síntese após comparação das contribuições e avaliações independentes.",
    });
    if (revisions.length) await databaseRequest("ic_thought_revisions", "POST", revisions, "return=minimal");

    await databaseRequest(
      "ic_thought_cycles?id=eq." + cycleId,
      "PATCH",
      { status: result?.success ? "completed" : "failed", updated_at: new Date().toISOString() },
      "return=minimal"
    );
  } catch (error) {
    console.error("Falha ao registrar ciclo de pensamento:", error);
  }
}

function normalizeText(input: string): string {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function requestsForeignAccountAccess(input: unknown, authenticatedAccountId: string | null): boolean {
  if (typeof input !== "string") return false;
  const firstBrace = input.indexOf("{");
  const lastBrace = input.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) return false;
  let parsed: any;
  try {
    parsed = JSON.parse(input.slice(firstBrace, lastBrace + 1));
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  if (parsed.action !== "access_account") return false;
  const targetAccountId = parsed.identity && typeof parsed.identity.account_id === "string"
    ? parsed.identity.account_id.trim()
    : "";
  if (!targetAccountId) return true;
  return !authenticatedAccountId || targetAccountId !== authenticatedAccountId;
}

function extractPresentedName(input: string): string | null {
  const match = input.trim().match(/(?:meu nome [eé]|me chamo|pode me chamar de|me chama de|sou(?!\s+(?:a|o|um|uma)\b)|my name is|call me|me llamo|mi nombre es)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]{1,39}(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]{1,39}){0,2})/i);
  if (!match) return null;
  return match[1].trim().replace(/\s+/g, " ").slice(0, 80);
}
let greetingCounter = 0;
function quickPlatformReply(input: string): string | null {
  const normalized = normalizeText(input);
  const asksCount = /\b(?:quantas?|quantos?|numero|quantidade)\b.*\b(?:ias?|inteligencia\s+artificial|inteligencias\s+artificiais|assistente|assistentes|modelos?\s+de\s+ia|provedores?\s+de\s+ia)\b/.test(normalized) ||
    (/\b(?:ias?|assistentes|modelos?\s+de\s+ia)\b/.test(normalized) && /\b(?:cadastrad[oa]s?|integradas?|disponiveis?|existem|temos?)\b/.test(normalized) && /\b(?:quant[oa]s?|numero|quantidade)\b/.test(normalized));
  if (asksCount) {
    return "No motor do Assistente Coletivo estão integrados três provedores de IA. Isso não significa que existam três assistentes independentes cadastrados em um catálogo público.";
  }
  const asksIdentity = /\b(?:qual site|que site|nome do site|onde estou|este site|nesse site|neste site|aqui na plataforma|aqui no site|qual e esta plataforma|que plataforma e esta|inteligencia coletiva)\b/.test(normalized);
  if (asksIdentity) {
    return "Você está na VYTRIA (IC), uma plataforma para explorar ideias, desenvolver projetos e criar oportunidades de renda e negócios com apoio de inteligência artificial.";
  }
  return null;
}
function quickSocialReply(input: string, displayName: string | null = null): string | null {
  const normalized = normalizeText(input);
  const presentedName = extractPresentedName(input);
  const english = /\b(?:hi|hello|hey|good morning|good afternoon|good evening|im fine|i am fine|im good|i am good|thank you|thanks|goodbye|see you|my name is|call me|what is my name|whats my name|do you know my name)\b/.test(normalized);
  const spanish = /\b(?:hola|holla|buenos dias|buenas tardes|buenas noches|que tal|estoy bien|gracias|muchas gracias|adios|hasta luego|me llamo|mi nombre es|como me llamo|cual es mi nombre|sabes mi nombre)\b/.test(normalized);
  const language = english ? "en" : spanish ? "es" : "pt";
  if (presentedName) {
    if (language === "en") return "Nice to meet you, " + presentedName + "! I'll remember your name for future conversations on this account.";
    if (language === "es") return "¡Mucho gusto, " + presentedName + "! Recordaré tu nombre para futuras conversaciones en esta cuenta.";
    return "Prazer, " + presentedName + "! Vou lembrar seu nome para as próximas conversas desta conta.";
  }
  const asksName = /\b(?:qual meu nome|como e meu nome|como me chamo|voce sabe meu nome|lembra meu nome|what is my name|whats my name|do you know my name|what am i called|como me llamo|cual es mi nombre|sabes mi nombre)\b/.test(normalized);
  if (asksName) {
    if (!displayName) {
      if (language === "en") return "I don't know your name yet. If you'd like, tell me “My name is ...” and I'll remember it for this account.";
      if (language === "es") return "Todavía no sé tu nombre. Si quieres, dime “Me llamo ...” y lo recordaré para esta cuenta.";
      return "Ainda não sei seu nome. Se quiser, diga “Meu nome é ...” e vou guardar essa informação na sua conta.";
    }
    if (language === "en") return "Your name is " + displayName + ". You told me before.";
    if (language === "es") return "Tu nombre es " + displayName + ". Ya me lo habías dicho.";
    return "Seu nome é " + displayName + ". Você já me contou isso anteriormente.";
  }
  const englishGreetings = new Set(["hi", "hello", "hey", "good morning", "good afternoon", "good evening"]);
  const spanishGreetings = new Set(["hola", "holla", "buenos dias", "buenas tardes", "buenas noches", "que tal"]);
  const portugueseGreetings = new Set(["oi", "ola", "ola tudo bem", "oi tudo bem", "e ai", "eai", "bom dia", "boa tarde", "boa noite", "tudo bem", "opa"]);
  if (/\b(?:im fine|i am fine|im good|i am good)\b/.test(normalized)) {
    if (language === "en") return "Glad to hear that! How can I help you today?";
    if (language === "es") return "¡Me alegra saberlo! ¿En qué puedo ayudarte hoy?";
    return "Que bom! Como posso ajudar você hoje?";
  }
  if (englishGreetings.has(normalized) || spanishGreetings.has(normalized) || portugueseGreetings.has(normalized)) {
    const variants = language === "en"
      ? ["Hi! What would you like to explore today?", "Hello! How can I help?", "Hey! What are we working on today?"]
      : language === "es"
        ? ["¡Hola! ¿Qué te gustaría explorar hoy?", "¡Buenas! ¿En qué puedo ayudarte?", "¡Hola! ¿Qué idea o duda trabajamos hoy?"]
        : ["Oi! O que vamos explorar hoje?", "Olá! Em que posso ajudar?", "Oi, que bom ter você por aqui. O que precisa?", "Olá! Qual ideia ou dúvida vamos trabalhar?"];
    const seed = greetingCounter++ + normalized.length + (displayName || "").length;
    return variants[seed % variants.length];
  }
  if (/^(?:thank you|thanks|muchas gracias|gracias|obrigado|obrigada|valeu|muito obrigado|muito obrigada)$/.test(normalized)) {
    if (language === "en") return "You're welcome! Let's keep going whenever you're ready.";
    if (language === "es") return "¡De nada! Seguimos cuando quieras.";
    return "Por nada! Vamos em frente quando precisar.";
  }
  if (/^(?:goodbye|bye|see you|adios|hasta luego|tchau|ate mais|ate logo)$/.test(normalized)) {
    if (language === "en") return "See you! We can continue whenever you like.";
    if (language === "es") return "¡Hasta luego! Continuamos cuando quieras.";
    return "Até mais! Quando quiser, continuamos.";
  }
  return null;
}
function classifyIntent(input: string): "social" | "direct" | "collective" {
  if (quickSocialReply(input) !== null) return "social";
  const normalized = normalizeText(input);
  const collectiveTerms = /\b(analise|analisar|avalie|avaliar|compare|comparar|estrategia|plano detalhado|planejamento|desenvolva|desenvolver|crie um negocio|projeto|viabilidade|riscos|oportunidade|decisao|deliberacao|pesquise|pesquisa|passo a passo|modelo de negocio)\b/;
  if (collectiveTerms.test(normalized) || input.length > 260) return "collective";
  return "direct";
}
async function loadUserProfile(sessionId: string | null, accountId: string | null = null): Promise<{display_name: string | null}> {
  if (!sessionId && !accountId) return { display_name: null };
  try {
    const filter = accountId ? "account_id=eq." + encodeURIComponent(accountId) : "session_id=eq." + encodeURIComponent(sessionId!);
    let rows = await databaseRequest("ic_user_profiles?select=display_name&" + filter + "&limit=1");
    if ((!Array.isArray(rows) || !rows.length) && accountId && sessionId) {
      rows = await databaseRequest("ic_user_profiles?select=display_name&session_id=eq." + encodeURIComponent(sessionId) + "&limit=1");
      if (Array.isArray(rows) && rows[0]?.display_name) await saveUserName(sessionId, rows[0].display_name, accountId);
    }
    const savedName = Array.isArray(rows) ? rows[0]?.display_name || null : null;
    const normalizedName = savedName ? normalizeText(savedName) : "";
    const safeName = normalizedName.includes("inteligencia") || normalizedName.includes("coletiva") ? null : savedName;
    return { display_name: safeName };
  } catch (error) {
    console.error("Falha ao recuperar perfil:", error);
    return { display_name: null };
  }
}
async function saveUserName(sessionId: string | null, displayName: string, accountId: string | null = null): Promise<void> {
  if (!sessionId && !accountId) return;
  try {
    const row: Record<string,unknown> = {session_id: sessionId, display_name: displayName, updated_at: new Date().toISOString()};
    if (accountId) row.account_id = accountId;
    await databaseRequest(accountId ? "ic_user_profiles?on_conflict=account_id" : "ic_user_profiles?on_conflict=session_id", "POST", [row], "resolution=merge-duplicates,return=minimal");
  } catch (error) {
    console.error("Falha ao salvar nome do perfil:", error);
  }
}




async function loadPrivateMemoryContext(sessionId: string | null, accountId: string | null = null): Promise<string> {
  if (!sessionId && !accountId) return "";
  try {
    const ownerFilter = accountId ? "account_id=eq." + encodeURIComponent(accountId) : "session_id=eq." + encodeURIComponent(sessionId!);
    let prefs = await databaseRequest("ic_ai_memory_preferences?select=memory_enabled,revoked_at&" + ownerFilter + "&limit=1");
    if (!Array.isArray(prefs) || !prefs[0]?.memory_enabled || prefs[0]?.revoked_at) return "";
    const memoryFilter = ownerFilter;
    const rows = await databaseRequest("ic_ai_memory_items?select=memory_category,title,content,summary,importance,confidence&" + memoryFilter +
      "&status=eq.active&confirmation_status=eq.confirmed&sensitivity=eq.ordinary&or=(expires_at.is.null,expires_at.gt." +
      encodeURIComponent(new Date().toISOString()) + ")&order=importance.desc,last_used_at.desc.nullslast&limit=12");
    if (!Array.isArray(rows)) return "";
    return rows.map((m: any) => "[" + m.memory_category + "] " + m.title + ": " + (m.summary || m.content)).join("\\n").slice(0, 5000);
  } catch (error) {
    console.error("Falha ao recuperar memórias privadas:", error);
    return "";
  }
}

async function loadPortfolioContext(accountId: string): Promise<string> {
  try {
    const aid = encodeURIComponent(accountId);
    const [transactions, instruments, resources, portfolios, connections] = await Promise.all([
      databaseRequest("ic_fin_transactions?select=symbol,market,side,quantity,trade_date&account_id=eq." + aid + "&order=trade_date.desc&limit=1000"),
      databaseRequest("ic_fin_instruments?select=symbol,market,asset_type,name&limit=1000"),
      databaseRequest("vytria_pluggy_resources?select=resource_type,payload,synced_at,connection_id,pluggy_item_id,external_id&account_id=eq." + aid + "&resource_type=in.(investment,account)&order=synced_at.desc&limit=250"),
      databaseRequest("ic_fin_portfolios?select=id,name,base_currency&account_id=eq." + aid + "&limit=10"),
      databaseRequest("vytria_pluggy_connections?select=id,pluggy_item_id,environment,connector_name,last_synced_at&account_id=eq." + aid)
    ]);
    const instrumentMap = new Map<string, any>();
    if (Array.isArray(instruments)) for (const item of instruments) {
      instrumentMap.set(String(item.market || "BR").toUpperCase() + ":" + String(item.symbol || "").toUpperCase(), item);
    }
    const positions = new Map<string, {symbol:string;market:string;quantity:number;assetType:string;name:string}>();
    if (Array.isArray(transactions)) for (const tx of transactions) {
      const symbol = String(tx.symbol || "").toUpperCase();
      const market = String(tx.market || "BR").toUpperCase();
      const quantity = Number(tx.quantity);
      if (!symbol || !Number.isFinite(quantity) || quantity <= 0) continue;
      const side = String(tx.side || "").toLowerCase();
      const sign = ["buy","bonus","transfer_in","split"].includes(side) ? 1 :
        ["sell","transfer_out"].includes(side) ? -1 : 0;
      if (!sign) continue;
      const key = market + ":" + symbol;
      const current = positions.get(key) || {symbol,market,quantity:0,assetType:"",name:""};
      current.quantity += sign * quantity;
      const instrument = instrumentMap.get(key);
      if (instrument) {
        current.assetType = String(instrument.asset_type || "");
        current.name = String(instrument.name || "");
      }
      positions.set(key,current);
    }
    const openPositions = Array.from(positions.values()).filter(p=>p.quantity>0.00000001);
    const connectionMap = new Map<string, any>();
    if (Array.isArray(connections)) for (const c of connections) connectionMap.set(String(c.id), c);
    const rawInvestmentResources = Array.isArray(resources) ? resources.filter((r:any)=>r.resource_type==="investment") : [];
    const normalize = (v:any) => v===null || v===undefined ? "" : String(v).trim().toUpperCase();
    const numeric = (v:any) => v===null || v===undefined || v==="" ? "" : String(Number(v));
    const duplicateKey = (r:any) => {
      const c = connectionMap.get(String(r.connection_id || ""));
      const p = r.payload || {};
      if (!c || String(c.environment || "").toLowerCase()!=="sandbox" || !c.connector_name || !r.pluggy_item_id) return null;
      return JSON.stringify([
        String(c.connector_name).toUpperCase(), normalize(p.type), normalize(p.subtype),
        normalize(p.code), normalize(p.name), normalize(p.isin), normalize(p.number),
        normalize(p.issuer), normalize(p.issuerCNPJ), normalize(p.institution?.name),
        numeric(p.balance), numeric(p.quantity), numeric(p.amount), numeric(p.amountOriginal),
        numeric(p.amountProfit), normalize(p.status), normalize(p.currencyCode)
      ]);
    };
    const grouped = new Map<string, any[]>(), consolidatedResources:any[] = [];
    for (const r of rawInvestmentResources) {
      const key = duplicateKey(r);
      if (!key) { consolidatedResources.push(r); continue; }
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(r);
    }
    let duplicateRecords = 0;
    for (const group of grouped.values()) {
      const itemIds = new Set(group.map((r:any)=>String(r.pluggy_item_id || "")));
      if (group.length < 2 || itemIds.size < 2) {
        consolidatedResources.push(...group);
        continue;
      }
      const sorted = group.slice().sort((a:any,b:any)=>new Date(b.synced_at || 0).getTime()-new Date(a.synced_at || 0).getTime());
      const chosen = {...sorted[0], _duplicate_count:group.length-1, _duplicate_connections:itemIds.size};
      consolidatedResources.push(chosen);
      duplicateRecords += group.length-1;
    }
    const valueOf = (p:any) => {
      const value = [p.balance,p.currentValue,p.marketValue,p.market_value].find((v:any)=>typeof v==="number" && Number.isFinite(v));
      return value===undefined ? null : value as number;
    };
    const closed = (p:any) => String(p.status || "").toUpperCase()==="TOTAL_WITHDRAWAL" || (p.quantity!==null && p.quantity!==undefined && Number(p.quantity)===0);
    const rawActive = rawInvestmentResources.filter((r:any)=>!closed(r.payload||{}));
    const consolidatedActive = consolidatedResources.filter((r:any)=>!closed(r.payload||{}));
    const grossValue = rawActive.reduce((sum:number,r:any)=>sum+(valueOf(r.payload||{}) ?? 0),0);
    const consolidatedValue = consolidatedActive.reduce((sum:number,r:any)=>sum+(valueOf(r.payload||{}) ?? 0),0);
    const duplicateValue = Math.max(0,grossValue-consolidatedValue);
    const investmentRows = consolidatedResources.map((r:any)=>{
      const p=r.payload||{};
      const symbolCandidates=[p.ticker,p.symbol,p.tradingSymbol,p.trading_symbol,p.code];
      const symbol=symbolCandidates.find((v:any)=>typeof v==="string"&&/^[A-Z]{4}[0-9]{1,2}$/.test(v.toUpperCase()));
      return {
        name:String(p.name||p.description||"Investimento"),type:String(p.type||""),subtype:String(p.subtype||""),
        symbol:symbol?String(symbol).toUpperCase():null,current_value:valueOf(p),
        quantity:p.quantity??null,status:String(p.status||""),
        duplicate_records:r._duplicate_count||0,source_item_id:r.pluggy_item_id||null,
        currency:String(p.currencyCode||"BRL"),synced_at:r.synced_at||p.updatedAt||null
      };
    });
    const activeInvestmentRows = investmentRows.filter((r:any)=>r.status.toUpperCase()!=="TOTAL_WITHDRAWAL" && !(r.quantity!==null && Number(r.quantity)===0));
    const confirmedFii = activeInvestmentRows.filter((r:any)=>r.type.toUpperCase()==="EQUITY" && /REAL_ESTATE|REAL ESTATE|FII|FUNDO IMOBILI/i.test(r.subtype));
    const unclassifiedTickers = openPositions.filter(p=>!p.assetType && /^[A-Z]{4}11$/.test(p.symbol)).map(p=>p.symbol);
    const rawBankRows = Array.isArray(resources) ? resources.filter((r:any)=>r.resource_type==="account" && String(r.payload?.type||"").toUpperCase()==="BANK").map((r:any)=>{
      const p=r.payload||{}, c=connectionMap.get(String(r.connection_id||""));
      return {name:String(p.name||p.marketingName||"Conta bancária"),number:String(p.number||p.accountNumber||""),balance:typeof p.balance==="number"?p.balance:null,currency:String(p.currencyCode||"BRL"),connector:String(c?.connector_name||""),environment:String(c?.environment||"").toLowerCase(),itemId:String(r.pluggy_item_id||""),synced_at:r.synced_at||p.updatedAt||null};
    }) : [];
    const bankGroups = new Map<string, any[]>();
    const bankRows:any[] = [];
    for (const row of rawBankRows) {
      const mirrorEligible = row.environment==="sandbox" && row.connector && row.number && row.balance!==null;
      const key = mirrorEligible ? JSON.stringify([row.connector.toUpperCase(),row.name.trim().toUpperCase(),row.number.trim().toUpperCase(),row.currency.toUpperCase(),Number(row.balance)]) : null;
      if (!key) { bankRows.push(row); continue; }
      if (!bankGroups.has(key)) bankGroups.set(key, []);
      bankGroups.get(key)!.push(row);
    }
    let duplicateBankRecords = 0;
    for (const group of bankGroups.values()) {
      const itemIds = new Set(group.map((r:any)=>r.itemId).filter(Boolean));
      if (group.length>1 && itemIds.size>1) {
        const chosen=group.slice().sort((a:any,b:any)=>new Date(b.synced_at||0).getTime()-new Date(a.synced_at||0).getTime())[0];
        bankRows.push(chosen);
        duplicateBankRecords += group.length-1;
      } else bankRows.push(...group);
    }
    const bankTotal = bankRows.reduce((sum:number,r:any)=>sum+(r.currency.toUpperCase()==="BRL" && typeof r.balance==="number" ? r.balance : 0),0);
    const totalPatrimony = bankTotal + consolidatedValue;
    const latestSync = Array.isArray(resources) && resources.length ? resources.map((r:any)=>r.synced_at).filter(Boolean).sort().slice(-1)[0] : null;
    const lines = ["DADOS FINANCEIROS PRIVADOS DA CONTA AUTENTICADA — fonte interna VYTRIA."];
    lines.push("Carteiras registradas: " + (Array.isArray(portfolios)?portfolios.length:0) + "; lançamentos considerados: " + (Array.isArray(transactions)?transactions.length:0) + ".");
    lines.push("Conexões Pluggy registradas: " + (Array.isArray(connections)?connections.length:0) + "; conexões Sandbox com dados espelhados devem ser tratadas como uma única origem lógica quando conta e posição coincidem.");
    lines.push("Investimentos brutos recebidos: " + rawInvestmentResources.length + "; registros repetidos entre conexões Sandbox do mesmo conector: " + duplicateRecords + "; posições consolidadas: " + investmentRows.length + ".");
    lines.push("Valor bruto dos investimentos ativos recebidos: R$ " + grossValue.toFixed(2) + "; valor de registros repetidos: R$ " + duplicateValue.toFixed(2) + "; valor consolidado após deduplicação cautelosa: R$ " + consolidatedValue.toFixed(2) + ".");
    lines.push("Posições calculadas por lançamentos manuais de compras/vendas/transferências: " + openPositions.length + ".");
    lines.push("FIIs confirmados na Pluggy após consolidação: " + confirmedFii.length + (confirmedFii.length ? " (" + confirmedFii.map((p:any)=>p.symbol+" — "+(p.quantity===null?"quantidade não informada":p.quantity+" cotas")).join("; ") + ")" : " (nenhum classificado com segurança)"));
    if (unclassifiedTickers.length) lines.push("Tickers terminados em 11 sem classificação confirmada nos lançamentos manuais (NÃO contar automaticamente como FII): " + unclassifiedTickers.join(", ") + ".");
    if (openPositions.length) lines.push("Posições manuais calculadas: " + openPositions.map(p=>p.symbol+" ("+p.market+"): "+p.quantity+(p.assetType?" — "+p.assetType:"")).join("; "));
    if (investmentRows.length) lines.push("Investimentos retornados pela Pluggy (lista consolidada; duplicate_records indica cópias equivalentes em outra conexão Sandbox): " + JSON.stringify(investmentRows.slice(0,80)));
    if (bankRows.length) lines.push("Contas bancárias BRL consolidadas (duplicidades espelhadas da mesma conta Sandbox removidas apenas na leitura): " + JSON.stringify(bankRows.slice(0,30)));
    lines.push("Registros bancários repetidos entre conexões Sandbox: " + duplicateBankRecords + "; saldo bancário consolidado BRL: R$ " + bankTotal.toFixed(2) + ".");
    lines.push("Patrimônio bruto conectado estimado: R$ " + totalPatrimony.toFixed(2) + " (saldo bancário BRL consolidado + investimentos ativos consolidados). Não incluir cartões de crédito, limites, faturas ou sub-saldos/caixinhas já contidos no saldo da conta. Salários e demais transações históricas são fluxo de caixa e nunca devem ser somados novamente ao saldo atual.");
    lines.push("Última sincronização registrada: " + (latestSync || "não informada") + ".");
    lines.push("REGRAS: para patrimônio conectado, some o saldo bancário BRL consolidado com os investimentos ativos consolidados, pois são categorias distintas; nunca some registros repetidos. Para conexões Sandbox espelhadas, deduplique contas apenas quando conector, nome, número, moeda e saldo coincidirem; deduplique investimentos apenas quando os atributos de identificação e valores coincidirem. A deduplicação é somente na leitura: não apagar registros originais. Informe separadamente conta corrente, investimentos, registros repetidos e patrimônio bruto conectado estimado. Não inclua cartão de crédito, limite, fatura ou sub-saldos internos já incluídos no saldo da conta. Salários e transações históricas são fluxo de caixa, não patrimônio adicional. Não conte posições encerradas/resgatadas no patrimônio ativo. Premium e Basic são fundos de investimento, não FIIs. Só classifique como FII quando type/subtype indicar explicitamente fundo imobiliário. Nunca invente valores ou quantidades. Valores de amount não são valor de mercado quando balance estiver disponível. Se algum componente não tiver valor confiável, explique a limitação e não invente o total.");
    return lines.join("\n");
  } catch (error) {
    console.error("Falha ao carregar contexto financeiro privado:", error);
    return "Os dados financeiros da conta não puderam ser consultados nesta solicitação. Não estime patrimônio nem quantidade de ativos.";
  }
}

async function handleMemoryAction(action: string, payload: any, req: Request): Promise<Response | null> {
  const hasAccountToken = typeof payload.account_token === "string" && payload.account_token.length > 0;
  const account = await authenticateAIAccountToken(payload.account_token);
  if (!account) return new Response(JSON.stringify({success:false,error:"Autenticação obrigatória para operações de memória."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  const accountId = account.id;
  const sessionId = await resolveAISession(payload.session_token, accountId);
  if (!sessionId) return new Response(JSON.stringify({success:false,error:"Sessão inválida ou não pertence à conta autenticada."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  const ownerFilter = accountId ? "account_id=eq." + encodeURIComponent(accountId) : "session_id=eq." + encodeURIComponent(sessionId);
  if (action === "memory_status") {
    const rows = await databaseRequest("ic_ai_memory_preferences?select=memory_enabled,auto_capture_enabled,collective_sharing_enabled,consent_version,consented_at,revoked_at&" + ownerFilter + "&limit=1");
    return new Response(JSON.stringify({success:true,preferences:Array.isArray(rows)?(rows[0]||null):null}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  }
  if (action === "memory_consent") {
    const enabled = payload.memory_enabled === true;
    const autoCapture = enabled && payload.auto_capture_enabled === true;
    const collective = enabled && payload.collective_sharing_enabled === true;
    const version = typeof payload.consent_version === "string" ? payload.consent_version.slice(0,40) : "ic-memory-v1";
    const prefRow: Record<string,unknown> = {
      session_id:sessionId,account_id:accountId,memory_enabled:enabled,auto_capture_enabled:autoCapture,
      collective_sharing_enabled:collective,consent_version:version,
      consented_at:enabled?new Date().toISOString():null,revoked_at:enabled?null:new Date().toISOString(),updated_at:new Date().toISOString()
    };
    await databaseRequest(accountId ? "ic_ai_memory_preferences?on_conflict=account_id" : "ic_ai_memory_preferences?on_conflict=session_id","POST",[prefRow],"resolution=merge-duplicates,return=minimal");
    await databaseRequest("ic_ai_memory_events","POST",[{
      session_id:sessionId,account_id:accountId,event_type:enabled?"consent_granted":"consent_revoked",
      event_details:{auto_capture:autoCapture,collective_sharing:collective,version}
    }],"return=minimal");
    return new Response(JSON.stringify({success:true,memory_enabled:enabled,auto_capture_enabled:autoCapture,collective_sharing_enabled:collective}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  }
  if (action === "memory_pending") {
    const rows = await databaseRequest("ic_ai_memory_decisions?select=id,candidate_title,candidate_summary,proposed_category,decision,created_at&" + ownerFilter +
      "&decision=eq.ask_confirmation&order=created_at.desc&limit=20");
    return new Response(JSON.stringify({success:true,candidates:Array.isArray(rows)?rows:[]}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  }
  if (action === "memory_propose") {
    const category = payload.category;
    const allowed = new Set(["individual", "active", "affective", "regular"]);
    const title = typeof payload.title === "string" ? payload.title.trim().slice(0, 160) : "";
    const summary = typeof payload.summary === "string" ? payload.summary.trim().slice(0, 1200) : "";
    if (!allowed.has(category) || !title || !summary) {
      return new Response(JSON.stringify({success:false,error:"Informe categoria válida, título e resumo."}),{status:400,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    const prefs = await databaseRequest("ic_ai_memory_preferences?select=memory_enabled,revoked_at&" + ownerFilter + "&limit=1");
    if (!Array.isArray(prefs) || !prefs[0]?.memory_enabled || prefs[0]?.revoked_at) {
      return new Response(JSON.stringify({success:false,error:"Ative a memória privada antes de propor uma lembrança."}),{status:403,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    const rules = await databaseRequest("ic_ai_memory_policy_rules?select=rule_key,confirmation_required,sensitivity_guard,default_importance,default_confidence,enabled&memory_category=eq." + encodeURIComponent(category) + "&enabled=eq.true&limit=1");
    if (!Array.isArray(rules) || !rules[0]) {
      return new Response(JSON.stringify({success:false,error:"Categoria indisponível."}),{status:400,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    const rule = rules[0];
    const decision = await databaseRequest("ic_ai_memory_decisions","POST",[{
      session_id:sessionId,account_id:accountId,candidate_title:title,candidate_summary:summary,
      proposed_category:category,decision:"ask_confirmation",reason_code:"category_match",
      confidence:rule.default_confidence,importance:rule.default_importance,
      sensitivity:"ordinary",consent_checked:true,policy_rule_key:rule.rule_key,
      metadata:{origin:"explicit_user_request",confirmation_required:true}
    }],"return=representation");
    const candidateId = Array.isArray(decision) ? decision[0]?.id : null;
    if (!candidateId) throw new Error("Não foi possível criar a proposta de memória.");
    await databaseRequest("ic_ai_memory_events","POST",[{
      session_id:sessionId,account_id:accountId,event_type:"candidate_created",
      event_details:{decision_id:candidateId,category,confirmation_required:true}
    }],"return=minimal");
    return new Response(JSON.stringify({success:true,decision:"ask_confirmation",candidate_id:candidateId,category,title,summary,requires_confirmation:true}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  }
  if (action === "memory_confirm") {
    if (typeof payload.candidate_id !== "string") return new Response(JSON.stringify({success:false,error:"candidate_id obrigatório"}),{status:400,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    const candidates = await databaseRequest("ic_ai_memory_decisions?select=id,session_id,account_id,candidate_title,candidate_summary,proposed_category,confidence,importance,sensitivity,decision&id=eq." +
      encodeURIComponent(payload.candidate_id) + "&" + ownerFilter + "&decision=eq.ask_confirmation&limit=1");
    if (!Array.isArray(candidates) || !candidates[0]) return new Response(JSON.stringify({success:false,error:"Candidato não encontrado ou já processado"}),{status:404,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    const c=candidates[0];
    if (payload.confirmed !== true) {
      await databaseRequest("ic_ai_memory_decisions?id=eq."+encodeURIComponent(c.id)+"&" + ownerFilter,"PATCH",{decision:"discard",reason_code:"user_requested"},"return=minimal");
      return new Response(JSON.stringify({success:true,decision:"rejected"}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    const ruleKey=({individual:"individual_preference",active:"active_goal",affective:"affective_context",regular:"regular_context"} as Record<string,string>)[c.proposed_category]||"regular_context";
    const rules=await databaseRequest("ic_ai_memory_policy_rules?select=suggested_ttl&rule_key=eq."+encodeURIComponent(ruleKey)+"&limit=1");
    const ttl=Array.isArray(rules)&&rules[0]?.suggested_ttl?String(rules[0].suggested_ttl):"";
    const days=ttl.includes("30")?30:ttl.includes("180")?180:ttl.includes("90")?90:null;
    const expiresAt=days?new Date(Date.now()+days*86400000).toISOString():null;
    const saved=await databaseRequest("ic_ai_memory_items","POST",[{
      session_id:sessionId,account_id:accountId,memory_category:c.proposed_category,title:c.candidate_title||"Memória confirmada",
      content:c.candidate_summary||"",summary:c.candidate_summary||null,confidence:c.confidence,
      importance:c.importance,sensitivity:"ordinary",source_type:"user_confirmation",
      confirmation_status:"confirmed",expires_at:expiresAt
    }],"return=representation");
    const memoryId=Array.isArray(saved)?saved[0]?.id:null;
    if (!memoryId) throw new Error("Não foi possível gravar a memória confirmada");
    await databaseRequest("ic_ai_memory_events","POST",[{
      session_id:sessionId,account_id:accountId,memory_item_id:memoryId,event_type:"confirmed",
      event_details:{decision_id:c.id,source:"user_confirmation"}
    }],"return=minimal");
    await databaseRequest("ic_ai_memory_decisions?id=eq."+encodeURIComponent(c.id)+"&" + ownerFilter,"PATCH",{decision:"eligible_to_save"},"return=minimal");
    return new Response(JSON.stringify({success:true,decision:"saved",memory_id:memoryId}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  }
  return null;
}

serve(async (req) => {
  if (!originAllowed(req)) return new Response(JSON.stringify({success:false,error:"Origem não autorizada."}), {status:403,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ success: false, error: "Use POST" }), { status: 405, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    const payload = await req.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return new Response(JSON.stringify({success:false,error:"Corpo JSON inválido."}), {status:400,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    const authenticatedAccount = await authenticateAIAccountToken(payload.account_token);
    if (!authenticatedAccount) return new Response(JSON.stringify({success:false,error:"Faça login na VYTRIA para utilizar a IA."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    const allowedActions = new Set(["session_init","conversation_history","memory_status","memory_consent","memory_pending","memory_propose","memory_confirm"]);
    if (payload.action !== undefined && (typeof payload.action !== "string" || !allowedActions.has(payload.action))) return new Response(JSON.stringify({success:false,error:"Comando não reconhecido ou não autorizado."}), {status:400,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    if (typeof payload.action === "string" && payload.action.startsWith("memory_") && payload.action !== "memory_init") {
      const allowedMemoryActions = new Set(["memory_status","memory_consent","memory_pending","memory_propose","memory_confirm"]);
      if (!allowedMemoryActions.has(payload.action)) return new Response(JSON.stringify({success:false,error:"Ação de memória não autorizada."}), {status:400,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
      const memoryResponse = await handleMemoryAction(payload.action, payload, req);
      if (memoryResponse) return memoryResponse;
    }
    if (payload.action === "conversation_history") {
      const account = await authenticateAIAccountToken(payload.account_token);
      if (!account) return new Response(JSON.stringify({success:false,error:"Entre na sua conta para recuperar o histórico."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
      const sessionId = await resolveAISession(payload.session_token, account.id);
      if (!sessionId) return new Response(JSON.stringify({success:false,error:"Sessão inválida."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
      const requestedConversationId = typeof payload.conversation_id === "string" && /^[0-9a-f-]{36}$/i.test(payload.conversation_id) ? payload.conversation_id : null;
      const latest = requestedConversationId ? [] : await databaseRequest("ic_ai_conversation_messages?select=conversation_id&account_id=eq." + encodeURIComponent(account.id) + "&session_id=eq." + encodeURIComponent(sessionId) + "&order=created_at.desc&limit=1");
      const conversationId = requestedConversationId || (Array.isArray(latest) && latest[0]?.conversation_id ? latest[0].conversation_id : null);
      const rows = conversationId
        ? await databaseRequest("ic_ai_conversation_messages?select=conversation_id,role,content,created_at&account_id=eq." + encodeURIComponent(account.id) + "&session_id=eq." + encodeURIComponent(sessionId) + "&conversation_id=eq." + encodeURIComponent(conversationId) + "&order=created_at.asc&limit=30")
        : [];
      return new Response(JSON.stringify({success:true,conversation_id:conversationId,messages:Array.isArray(rows)?rows:[]}), {status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    if (payload.action === "session_init") {
      const canInitSession = await databaseRequest("rpc/vytria_consume_rate_limit", "POST", {
        p_bucket: "ai:session-init:" + authenticatedAccount.id, p_limit: 10, p_window_seconds: 600
      });
      if (canInitSession !== true) {
        return new Response(JSON.stringify({success:false,error:"Muitas tentativas de iniciar sessão. Aguarde alguns minutos."}), {
          status:429,headers:{...corsHeaders(req),"Content-Type":"application/json","Retry-After":"600"}
        });
      }
      const session=await createAISession(authenticatedAccount.id);
      return new Response(JSON.stringify({success:true,...session}),{status:200,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    if (typeof payload.action === "string" && payload.action.startsWith("community_")) {
      return new Response(JSON.stringify({ success: false, error: "Ações da comunidade pertencem à API do site." }), { status: 400, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    const question = payload.question;
    const currentMessage = typeof payload.current_message === "string" && payload.current_message.trim()
      ? payload.current_message.trim()
      : (typeof question === "string" && question.includes("NOVA MENSAGEM:\\n")
        ? question.split("NOVA MENSAGEM:\\n").pop()!.trim()
        : question);
    const provider = payload.provider || "VYTRIA";
    const account = authenticatedAccount;
    const accountId = account.id;
    if (requestsForeignAccountAccess(currentMessage, accountId)) {
      return new Response(JSON.stringify({success:false,error:"Não é permitido consultar ou alternar para outra conta. A identidade é determinada exclusivamente pela autenticação da sessão."}), {status:403,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    }
    const sessionId = await resolveAISession(payload.session_token, accountId);
    if (accountId && !sessionId) return new Response(JSON.stringify({success:false,error:"Sessão autenticada obrigatória para acessar dados privados."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    if (typeof payload.session_token === "string" && payload.session_token.length > 0 && !sessionId) return new Response(JSON.stringify({success:false,error:"Sessão inválida ou não pertence a esta conta."}), {status:401,headers:{...corsHeaders(req),"Content-Type":"application/json"}});
    const conversationContext = typeof payload.conversation_context === "string" ? clip(payload.conversation_context, 5000) : "";
    const language = payload.language === "en" ? "en" : "pt-BR";
    const languageInstruction = language === "en"
      ? "LANGUAGE REQUIREMENT: Reply only in English. All user-facing text must be in English, including greetings, explanations, headings, and follow-up questions. Do not switch languages unless the user explicitly asks.\n\n"
      : "REGRA DE IDIOMA: Responda exclusivamente em português do Brasil. Todo texto destinado ao usuário deve estar em português brasileiro. Não mude de idioma, a menos que a pessoa peça explicitamente.\n\n";
    if (typeof question !== "string" || !question.trim()) {
      return new Response(JSON.stringify({ success: false, error: "Pergunta obrigatória" }), { status: 400, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    if (question.length > 20000) {
      return new Response(JSON.stringify({ success: false, error: "Pergunta muito longa" }), { status: 400, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    const aiMinuteAllowed = await databaseRequest("rpc/vytria_consume_rate_limit", "POST", {
      p_bucket: "ai:minute:" + accountId, p_limit: 30, p_window_seconds: 60
    });
    if (aiMinuteAllowed !== true) {
      return new Response(JSON.stringify({ success: false, error: "Limite temporário de solicitações atingido. Aguarde um minuto e tente novamente." }), {
        status: 429, headers: { ...corsHeaders(req), "Content-Type": "application/json", "Retry-After": "60" }
      });
    }
    const aiHourAllowed = await databaseRequest("rpc/vytria_consume_rate_limit", "POST", {
      p_bucket: "ai:hour:" + accountId, p_limit: 300, p_window_seconds: 3600
    });
    if (aiHourAllowed !== true) {
      return new Response(JSON.stringify({ success: false, error: "Limite de solicitações por hora atingido. Tente novamente mais tarde." }), {
        status: 429, headers: { ...corsHeaders(req), "Content-Type": "application/json", "Retry-After": "3600" }
      });
    }
    let result;
    if (["VYTRIA", "Inteligência Coletiva", "Coletiva", "all"].includes(provider)) {
      const profile = await loadUserProfile(sessionId, accountId);
      const presentedName = extractPresentedName(currentMessage);
      if (presentedName) await saveUserName(sessionId, presentedName, accountId);
      const platformReply = quickPlatformReply(currentMessage);
      const quickReply = language === "pt-BR" ? (platformReply || quickSocialReply(currentMessage, presentedName || profile.display_name)) : null;
      if (quickReply) {
        result = { success: true, provider: "VYTRIA", mode: "social", profile: { display_name: presentedName || profile.display_name }, responses: {}, reviews: {}, synthesis: quickReply, answer: quickReply };
      } else {
        const responseMode = payload.response_mode === "long" ? "long" : "quick";
        const safeConversationContext = conversationContext
          .replace(/Prazer,\\s+[^.!?\\n]{1,80}\\s+Inteligência![^\\n]*/gi, "")
          .replace(/Olá,\\s+[^.!?\\n]{1,80}\\s+Inteligência!/gi, "Olá!");
        const nameInstruction = "Não chame a pessoa pelo nome automaticamente. Não acrescente a palavra Inteligência ao nome de ninguém. Responda diretamente à mensagem atual, sem repetir respostas antigas.\\n\\n";
        const privateMemoryContext = await loadPrivateMemoryContext(sessionId, accountId);
        const portfolioContext = accountId ? await loadPortfolioContext(accountId) : "";
        const institutionalContext = await loadInstitutionalContext();
        const memoryPrefix = privateMemoryContext ? "MEMÓRIAS PRIVADAS CONFIRMADAS PELO USUÁRIO (use somente se pertinentes; não exponha como lista):\\n" + privateMemoryContext + "\\n\\n" : "";
        const portfolioPrefix = portfolioContext ? "CONTEXTO DA CARTEIRA DO USUÁRIO (dados privados consultados nesta requisição):\\n" + portfolioContext + "\\n\\n" : "";
        const institutionalPrefix = institutionalContext ? "MEMÓRIA INSTITUCIONAL DA PLATAFORMA (contexto oficial; não invente dados):\n" + institutionalContext + "\n\n" : "";
        const contextualQuestion = languageInstruction + nameInstruction + institutionalPrefix + memoryPrefix + portfolioPrefix + (safeConversationContext ? "CONTEXTO RECENTE DA CONVERSA:\n" + safeConversationContext + "\n\nMENSAGEM ATUAL:\n" + question : question);
        if (responseMode === "quick") {
          const quickPrompt = "IDENTIDADE OBRIGATÓRIA: Você é a VYTRIA, assistente de inteligência artificial da plataforma VYTRIA. Apresente-se somente como VYTRIA. Nunca diga que seu nome é Assistente Coletivo, Assistente coletivo ou Inteligência Coletiva. Se perguntarem seu nome, responda: Sou a VYTRIA, sua assistente de inteligência artificial.\\n\\nMODO RESPOSTA RÁPIDA: responda de forma curta, direta e útil, no idioma selecionado. Reconheça que está dentro da plataforma VYTRIA; não pergunte qual site quando isso já estiver explícito. Para perguntas sobre quantidade de IAs, diferencie provedores/modelos integrados de assistentes cadastrados como entidades independentes. Há três provedores integrados (Gemini, Groq e OpenAI), mas não afirme que existe um catálogo de três assistentes cadastrados. Siga rigorosamente o idioma selecionado no início do contexto e interprete erros de digitação pelo contexto. Para perguntas factuais simples, responda em 1 a 3 frases, sem seções, sem conclusão formal e sem repetir a pergunta. Como padrão, fique abaixo de 70 palavras. Responda primeiro ao que foi perguntado. Não inclua nomes de provedores, créditos, erros internos, etapas de deliberação ou detalhes técnicos da infraestrutura. Se um provedor falhar, tente outro silenciosamente; se todos falharem, informe apenas que não conseguiu responder agora. Você é parceiro de construção: quando a pessoa quiser criar algo, transforme a intenção em um próximo passo concreto. CONTINUIDADE: trate respostas curtas como escolhas para a pergunta anterior; se a pessoa disser 'TikTok', 'Instagram', 'design' ou outro caminho, avance a partir dessa escolha e não reinicie o aconselhamento nem repita perguntas já respondidas. RENDA E NEGÓCIOS: considere habilidades, orçamento, tempo e recursos que a pessoa já informou; priorize validação de baixo custo, oferta simples e primeiros clientes; diferencie audiência, faturamento, lucro e dinheiro recebido; nunca prometa renda, viralização ou resultados garantidos. CRIAÇÃO DE CONTEÚDO: ao escolher TikTok ou outra plataforma, avance por nicho, público, problema que resolve, pilares de conteúdo, calendário inicial, roteiros e caminho de monetização adequado ao estágio; entregue uma etapa prática de cada vez. Se a pessoa disser que não sabe por onde começar ou ainda não souber o nicho, NÃO comece mandando criar conta, bio, hashtags ou publicar vídeo. Primeiro descubra matéria-prima pessoal com uma única pergunta fácil: o que ela sabe fazer, viveu, aprendeu ou gosta de explicar; ofereça exemplos concretos e aceite que ainda não tenha experiência. Depois sugira até três nichos possíveis com justificativa simples e ajude a escolher um. Não presuma paixão, habilidade, equipamento ou orçamento que não foram informados. Use o contexto recente e as memórias pertinentes. Não dê listas genéricas. Faça no máximo uma pergunta objetiva por vez. Em RPG, comece ajudando a definir cenário/tema. Não invente decisões. Não faça deliberação coletiva neste modo.\\n\\n" + contextualQuestion;
          const direct = await coordinator(quickPrompt);
          result = direct.success
            ? { success: true, provider: "VYTRIA", mode: "quick", responding_provider: direct.provider, answer: direct.answer, synthesis: direct.answer, profile: { display_name: profile.display_name } }
            : { success: false, provider: "VYTRIA", mode: "quick", error: direct.error, answer: null };
        } else {
          const thoughtContext = await loadThoughtContext(sessionId, accountId);
          result = await collective(contextualQuestion, thoughtContext);
          result.mode = "long";
          await persistThoughtCycle(question, result, sessionId, accountId);
        }
      }
    } else if (PROVIDERS.includes(provider as Provider)) {
      const selected = provider as Provider;
      result = { success: true, provider: selected, answer: await requestAI(selected, languageInstruction + question) };
    } else {
      return new Response(JSON.stringify({ success: false, error: "Provedor desconhecido" }), { status: 400, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    if (accountId && sessionId && result?.success && currentMessage && typeof (result.synthesis || result.answer) === "string") {
      const conversationId = typeof payload.conversation_id === "string" && /^[0-9a-f-]{36}$/i.test(payload.conversation_id)
        ? payload.conversation_id : crypto.randomUUID();
      await saveConversationTurn(accountId, sessionId, conversationId, currentMessage, String(result.synthesis || result.answer));
      result.conversation_id = conversationId;
    }
    return new Response(JSON.stringify(result), { status: result.success ? 200 : 502, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error instanceof Error ? error.message : String(error) }), { status: 500, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  }
});
