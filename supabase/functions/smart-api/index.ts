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


function bytesToHex(bytes: Uint8Array): string { return Array.from(bytes).map((b)=>b.toString(16).padStart(2,"0")).join(""); }
function randomHex(length=32): string { const bytes=new Uint8Array(length); crypto.getRandomValues(bytes); return bytesToHex(bytes); }
async function sha256Hex(value: string): Promise<string> { const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)); return bytesToHex(new Uint8Array(digest)); }
async function pinHash(pin: string, salt: string): Promise<string> {
  const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:210000,hash:"SHA-256"},material,256);
  return bytesToHex(new Uint8Array(bits));
}
async function authenticateCommunityToken(token: unknown, allowPasswordUpgrade = false): Promise<any|null> {
  if(typeof token!=="string" || token.length<32 || token.length>128) return null;
  const hash=await sha256Hex(token);
  const rows=await databaseRequest("ic_community_accounts?select=id,username,auth_token_hash,token_expires_at,password_upgrade_required&auth_token_hash=eq."+encodeURIComponent(hash)+"&limit=1");
  const account=Array.isArray(rows)?rows[0]:null;
  if(!account || !account.token_expires_at || new Date(account.token_expires_at).getTime()<Date.now()) return null;
  if(account.password_upgrade_required && !allowPasswordUpgrade) throw new Error("Atualize sua senha para continuar usando sua conta.");
  return account;
}
async function passwordHash(password: string, salt: string): Promise<string> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 310000, hash: "SHA-256" }, material, 256);
  return bytesToHex(new Uint8Array(bits));
}
function validPassword(value: string): boolean {
  return value.length >= 6 && value.length <= 128 && /\d/.test(value);
}
function normalizeCpf(value: unknown): string {
  return typeof value === "string" ? value.replace(/\D/g, "") : "";
}
function validCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (base: string, factor: number) => {
    let sum = 0;
    for (let i = 0; i < base.length; i++) sum += Number(base[i]) * (factor - i);
    const result = (sum * 10) % 11;
    return result === 10 ? 0 : result;
  };
  return digit(cpf.slice(0, 9), 10) === Number(cpf[9]) && digit(cpf.slice(0, 10), 11) === Number(cpf[10]);
}
async function cpfLookupHash(cpf: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret) throw new Error("Proteção de CPF indisponível no momento.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("vytria-cpf-v1:" + cpf));
  return bytesToHex(new Uint8Array(signature));
}
async function issueAccountToken(account: any, message: string, needsPasswordUpgrade = false) {
  const token = randomHex(32);
  await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
    auth_token_hash: await sha256Hex(token),
    token_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    failed_attempts: 0,
    locked_until: null,
    updated_at: new Date().toISOString()
  }, "return=minimal");
  return { success: true, token, username: account.username, needs_password_upgrade: needsPasswordUpgrade, message };
}
async function accountAction(payload: any) {
  const action = payload.action;
  const username = typeof payload.username === "string" ? payload.username.trim() : "";
  const normalized = username.toLowerCase();
  const password = typeof payload.password === "string" ? payload.password : (typeof payload.pin === "string" ? payload.pin : "");
  const legacyPin = typeof payload.legacy_pin === "string" ? payload.legacy_pin : (typeof payload.pin === "string" ? payload.pin : password);
  const cpf = normalizeCpf(payload.cpf);
  const usernamePattern = /^[A-Za-z0-9_.-]{3,30}$/;

  if (action === "community_register") {
    if (!usernamePattern.test(username)) throw new Error("Escolha um usuário de 3 a 30 caracteres, usando letras, números, ponto, hífen ou sublinhado.");
    if (!validPassword(password)) throw new Error("A senha precisa ter pelo menos 6 caracteres e 1 número.");
    if (payload.cpf && !validCpf(cpf)) throw new Error("Informe um CPF válido ou deixe o campo em branco.");
    const existing = await databaseRequest("ic_community_accounts?select=id&username_normalized=eq." + encodeURIComponent(normalized) + "&limit=1");
    if (Array.isArray(existing) && existing.length) throw new Error("Esse nome de usuário já está em uso.");
    const cpfHash = cpf ? await cpfLookupHash(cpf) : null;
    if (cpfHash) {
      const cpfExisting = await databaseRequest("ic_community_accounts?select=id&cpf_hash=eq." + encodeURIComponent(cpfHash) + "&limit=1");
      if (Array.isArray(cpfExisting) && cpfExisting.length) throw new Error("Esse CPF já está associado a uma conta.");
    }
    const salt = randomHex(16);
    const hash = await passwordHash(password, salt);
    const token = randomHex(32);
    const expiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await databaseRequest("ic_community_accounts", "POST", [{
      username, username_normalized: normalized, pin_salt: salt, pin_hash: hash,
      cpf_hash: cpfHash, password_upgrade_required: false,
      auth_token_hash: await sha256Hex(token), token_expires_at: expiry,
      failed_attempts: 0, locked_until: null
    }], "return=minimal");
    return { success: true, token, username, needs_password_upgrade: false, message: "Conta VYTRIA criada com sucesso." };
  }

  let account: any = null;
  const rawIdentifier = String(payload.identifier || payload.username || "").trim();
  const normalizedIdentifier = normalizeCpf(rawIdentifier);
  const isCpfIdentifier = normalizedIdentifier.length === 11 && (/[.\-/ ]/.test(rawIdentifier) || validCpf(normalizedIdentifier));
  if (isCpfIdentifier) {
    const identifierCpf = normalizeCpf(payload.identifier || payload.username);
    if (!validCpf(identifierCpf)) throw new Error("CPF ou senha incorretos.");
    const hash = await cpfLookupHash(identifierCpf);
    const rows = await databaseRequest("ic_community_accounts?select=id,username,pin_salt,pin_hash,password_upgrade_required,failed_attempts,locked_until&cpf_hash=eq." + encodeURIComponent(hash) + "&limit=1");
    account = Array.isArray(rows) ? rows[0] : null;
  } else {
    const identifier = typeof payload.identifier === "string" ? payload.identifier.trim() : username;
    if (!usernamePattern.test(identifier)) throw new Error("Informe seu nome de usuário ou CPF.");
    const rows = await databaseRequest("ic_community_accounts?select=id,username,pin_salt,pin_hash,password_upgrade_required,failed_attempts,locked_until&username_normalized=eq." + encodeURIComponent(identifier.toLowerCase()) + "&limit=1");
    account = Array.isArray(rows) ? rows[0] : null;
  }
  if (!account) throw new Error("Usuário, CPF ou senha incorretos.");
  if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) throw new Error("Muitas tentativas. Tente novamente em 15 minutos.");

  let valid = false;
  const needsUpgrade = account.password_upgrade_required !== false;
  if (needsUpgrade) {
    // Algumas contas já receberam senha nova, mas ficaram com a flag antiga.
    // Primeiro valida a senha atual; mantém o PIN legado apenas como compatibilidade.
    if (validPassword(password)) {
      valid = (await passwordHash(password, account.pin_salt)) === account.pin_hash;
      if (valid) {
        await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
          password_upgrade_required: false, failed_attempts: 0, locked_until: null,
          updated_at: new Date().toISOString()
        }, "return=minimal");
      }
    }
    if (!valid && /^\d{4}$/.test(legacyPin)) {
      valid = (await pinHash(legacyPin, account.pin_salt)) === account.pin_hash;
    }
  } else if (validPassword(password)) {
    valid = (await passwordHash(password, account.pin_salt)) === account.pin_hash;
  }
  if (!valid) {
    const attempts = (account.failed_attempts || 0) + 1;
    await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
      failed_attempts: attempts,
      locked_until: attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null,
      updated_at: new Date().toISOString()
    }, "return=minimal");
    throw new Error("Usuário, CPF ou senha incorretos.");
  }
  return await issueAccountToken(account, needsUpgrade ? "Acesso reconhecido. Atualize sua senha para continuar." : "Login realizado com sucesso.", needsUpgrade);
}

async function upgradeAccountCredentials(payload: any) {
  const account = await authenticateCommunityToken(payload.auth_token, true);
  if (!account) throw new Error("Sua sessão expirou. Entre novamente.");
  const password = typeof payload.new_password === "string" ? payload.new_password : "";
  if (!validPassword(password)) throw new Error("A nova senha precisa ter pelo menos 6 caracteres e 1 número.");
  const cpf = normalizeCpf(payload.cpf);
  if (payload.cpf && !validCpf(cpf)) throw new Error("Informe um CPF válido ou deixe o campo em branco.");
  let cpfHash: string | null = null;
  if (cpf) {
    cpfHash = await cpfLookupHash(cpf);
    const existing = await databaseRequest("ic_community_accounts?select=id&cpf_hash=eq." + encodeURIComponent(cpfHash) + "&limit=1");
    if (Array.isArray(existing) && existing.some((row: any) => row.id !== account.id)) throw new Error("Esse CPF já está associado a outra conta.");
  }
  const salt = randomHex(16);
  const hash = await passwordHash(password, salt);
  await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
    pin_salt: salt, pin_hash: hash, password_upgrade_required: false,
    ...(cpfHash ? { cpf_hash: cpfHash } : {}),
    failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString()
  }, "return=minimal");
  return { success: true, username: account.username, message: "Senha atualizada. Sua conta e seus dados foram preservados." };
}
async function changeAccountPassword(payload: any) {
  const account = await authenticateCommunityToken(payload.auth_token);
  if (!account) throw new Error("Entre novamente para alterar sua senha.");
  const currentPassword = typeof payload.current_password === "string" ? payload.current_password : "";
  const newPassword = typeof payload.new_password === "string" ? payload.new_password : "";
  if (!validPassword(newPassword)) throw new Error("A nova senha precisa ter pelo menos 6 caracteres e 1 número.");
  if (currentPassword === newPassword) throw new Error("A nova senha precisa ser diferente da senha atual.");
  const rows = await databaseRequest("ic_community_accounts?select=id,pin_salt,pin_hash,failed_attempts,locked_until,password_upgrade_required&id=eq." + encodeURIComponent(account.id) + "&limit=1");
  const stored = Array.isArray(rows) ? rows[0] : null;
  if (!stored) throw new Error("Conta não encontrada.");
  if (stored.locked_until && new Date(stored.locked_until).getTime() > Date.now()) throw new Error("Muitas tentativas. Tente novamente em 15 minutos.");
  const currentHash = stored.password_upgrade_required ? await pinHash(currentPassword, stored.pin_salt) : await passwordHash(currentPassword, stored.pin_salt);
  if (currentHash !== stored.pin_hash) {
    const attempts = (stored.failed_attempts || 0) + 1;
    await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
      failed_attempts: attempts,
      locked_until: attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null,
      updated_at: new Date().toISOString()
    }, "return=minimal");
    throw new Error("Senha atual incorreta.");
  }
  const salt = randomHex(16);
  const hash = await passwordHash(newPassword, salt);
  const token = randomHex(32);
  await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
    pin_salt: salt, pin_hash: hash, password_upgrade_required: false,
    auth_token_hash: await sha256Hex(token),
    token_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString()
  }, "return=minimal");
  return { success: true, token, username: account.username, message: "Senha alterada com sucesso." };
}

async function logoutAccount(payload: any) {
  const account = await authenticateCommunityToken(payload.auth_token, true);
  if (!account) return { success: true, message: "Sessão encerrada neste dispositivo." };
  await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", {
    auth_token_hash: null, token_expires_at: null, updated_at: new Date().toISOString()
  }, "return=minimal");
  return { success: true, message: "Sessão encerrada." };
}

async function handleCommunity(payload: any) {
  const action = payload.action;
  if(action==="community_register" || action==="community_login") return await accountAction(payload);
  if(action==="community_upgrade_credentials") return await upgradeAccountCredentials(payload);
  if(action==="community_logout") return await logoutAccount(payload);
  if(action==="community_password_change") return await changeAccountPassword(payload);
  if(action==="community_account_status") {
    const account = await authenticateCommunityToken(payload.auth_token, true);
    if (!account) throw new Error("Entre no seu perfil para consultar a conta.");
    return { success: true, username: account.username, needs_password_upgrade: account.password_upgrade_required !== false };
  }
  if (action === "community_profile_get") {
    const account = await authenticateCommunityToken(payload.auth_token);
    if (!account) throw new Error("Entre no seu perfil para consultar seus dados.");
    const rows = await databaseRequest("ic_community_accounts?select=username,bio,display_name,phone,monthly_income,profile_avatar_data&id=eq." + encodeURIComponent(account.id) + "&limit=1");
    const profile = Array.isArray(rows) ? rows[0] : null;
    if (!profile) throw new Error("Perfil não encontrado.");
    return {
      success: true,
      username: profile.username,
      display_name: profile.display_name || profile.username,
      phone: profile.phone || "",
      monthly_income: profile.monthly_income === null ? "" : String(profile.monthly_income),
      avatar_data: profile.profile_avatar_data || "",
      bio: profile.bio || ""
    };
  }

  if (action === "community_profile_update") {
    const account = await authenticateCommunityToken(payload.auth_token);
    if (!account) throw new Error("Entre no seu perfil para editar seus dados.");
    const displayName = typeof payload.display_name === "string" ? payload.display_name.trim() : "";
    const phone = typeof payload.phone === "string" ? payload.phone.replace(/\D/g, "") : "";
    const incomeRaw = payload.monthly_income === "" || payload.monthly_income === null || payload.monthly_income === undefined ? null : Number(payload.monthly_income);
    const avatarData = typeof payload.avatar_data === "string" ? payload.avatar_data : "";
    if (!displayName || displayName.length > 80) throw new Error("Informe um nome de exibição com até 80 caracteres.");
    if (phone && !/^\d{10,13}$/.test(phone)) throw new Error("Informe um telefone válido com DDD.");
    if (incomeRaw !== null && (!Number.isFinite(incomeRaw) || incomeRaw < 0 || incomeRaw > 999999999)) throw new Error("Informe uma renda mensal válida.");
    if (avatarData && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatarData) || avatarData.length > 550000)) throw new Error("A foto precisa ser JPG, PNG ou WEBP e ter tamanho reduzido.");
    const patch: Record<string, unknown> = {
      display_name: displayName,
      phone: phone || null,
      monthly_income: incomeRaw,
      updated_at: new Date().toISOString()
    };
    if (avatarData) patch.profile_avatar_data = avatarData;
    await databaseRequest("ic_community_accounts?id=eq." + encodeURIComponent(account.id), "PATCH", patch, "return=minimal");
    return { success: true, display_name: displayName, phone, monthly_income: incomeRaw === null ? "" : String(incomeRaw), avatar_data: avatarData };
  }

  const sessionId = typeof payload.session_id === "string" && payload.session_id.length >= 16 && payload.session_id.length <= 128
    ? payload.session_id : null;
  if (!sessionId) throw new Error("Sessão inválida. Atualize a página e tente novamente.");

  if (action === "community_list") {
    const posts = await databaseRequest("ic_community_posts?select=id,author_name,post_type,title,body,created_at,report_count&status=eq.published&order=created_at.desc&limit=30");
    const viewer = payload.auth_token ? await authenticateCommunityToken(payload.auth_token) : null;
    const follows = viewer
      ? await databaseRequest("ic_community_follows?select=post_id&session_id=eq." + encodeURIComponent(viewer.id))
      : [];
    const followedIds = new Set((Array.isArray(follows) ? follows : []).map((item: any) => item.post_id));
    return { success: true, posts: (Array.isArray(posts) ? posts : []).map((post: any) => ({ ...post, followed: followedIds.has(post.id) })) };
  }

  if (action === "community_create") {
    const account = await authenticateCommunityToken(payload.auth_token);
    if (!account) throw new Error("Entre no seu perfil para publicar.");

    const title = typeof payload.title === "string" ? payload.title.trim().slice(0, 100) : "";
    const body = typeof payload.body === "string" ? payload.body.trim().slice(0, 3000) : "";
    const postType = "idea";

    if ((body.match(/https?:\/\//gi) || []).length > 2) throw new Error("Por segurança, limite a publicação a dois links.");

    const recent = await databaseRequest("ic_community_posts?select=id&session_id=eq." + encodeURIComponent(account.id) +
      "&created_at=gte." + encodeURIComponent(new Date(Date.now() - 30 * 1000).toISOString()) + "&limit=1");
    if (Array.isArray(recent) && recent.length) throw new Error("Aguarde 30 segundos antes de publicar outra contribuição.");

    const authorName = account.username;
    const rows = await databaseRequest("ic_community_posts", "POST", [{
      session_id: account.id, author_name: authorName, post_type: postType, title, body, status: "published"
    }], "return=representation");
    return { success: true, post: rows?.[0] || null, message: "Sua publicação já está na Comunidade." };
  }

  if (action === "community_delete") {
    const account = await authenticateCommunityToken(payload.auth_token);
    if (!account) throw new Error("Entre no seu perfil para apagar publicações.");

    const postId = typeof payload.post_id === "string" ? payload.post_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(postId)) throw new Error("Publicação inválida.");

    const rows = await databaseRequest(
      "ic_community_posts?select=id,author_name,session_id,media_path&id=eq." + encodeURIComponent(postId) + "&limit=1"
    );
    const post = Array.isArray(rows) ? rows[0] : null;
    if (!post) throw new Error("Esta publicação não está disponível.");
    const ownsByAccountId = String(post.session_id || "") === String(account.id);
    const ownsLegacyPost = String(post.author_name || "").trim().toLowerCase() === String(account.username || "").trim().toLowerCase();
    if (!ownsByAccountId && !ownsLegacyPost) {
      throw new Error("Você só pode apagar suas próprias publicações.");
    }

    await databaseRequest("ic_community_follows?post_id=eq." + encodeURIComponent(postId), "DELETE");
    await databaseRequest("ic_community_reports?post_id=eq." + encodeURIComponent(postId), "DELETE");
    await databaseRequest("ic_community_posts?id=eq." + encodeURIComponent(postId), "DELETE");

    let mediaRemoved = true;
    if (typeof post.media_path === "string" && post.media_path.trim()) {
      try {
        const baseValue = Deno.env.get("SUPABASE_URL");
        const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (!baseValue || !key) throw new Error("Storage não configurado");
        const base = baseValue.endsWith("/") ? baseValue.slice(0, -1) : baseValue;
        const response = await fetch(base + "/storage/v1/object/ic-media", {
          method: "DELETE",
          headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: [post.media_path] })
        });
        if (!response.ok) mediaRemoved = false;
      } catch (error) {
        console.error("Falha ao remover mídia da publicação:", error);
        mediaRemoved = false;
      }
    }
    return { success: true, media_removed: mediaRemoved, message: "Publicação apagada." };
  }

  if (action === "community_follow") {
    const account = await authenticateCommunityToken(payload.auth_token);
    if (!account) throw new Error("Entre no seu perfil para seguir publicações.");
    const postId = typeof payload.post_id === "string" ? payload.post_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(postId)) throw new Error("Publicação inválida.");
    const posts = await databaseRequest("ic_community_posts?select=id&id=eq." + encodeURIComponent(postId) + "&status=eq.published&limit=1");
    if (!Array.isArray(posts) || !posts.length) throw new Error("Esta publicação não está disponível.");
    const identity = String(account.id);
    const existing = await databaseRequest("ic_community_follows?select=id&post_id=eq." + encodeURIComponent(postId) +
      "&session_id=eq." + encodeURIComponent(identity) + "&limit=1");
    if (Array.isArray(existing) && existing.length) {
      await databaseRequest("ic_community_follows?id=eq." + encodeURIComponent(existing[0].id), "DELETE");
      return { success: true, followed: false };
    }
    await databaseRequest("ic_community_follows", "POST", [{ post_id: postId, session_id: identity }], "return=minimal");
    return { success: true, followed: true };
  }

  if (action === "community_report") {
    const account = await authenticateCommunityToken(payload.auth_token);
    if (!account) throw new Error("Entre no seu perfil para denunciar publicações.");
    const postId = typeof payload.post_id === "string" ? payload.post_id : "";
    const reason = typeof payload.reason === "string" ? payload.reason.trim().slice(0, 300) : "Conteúdo inadequado";
    if (!/^[0-9a-f-]{36}$/i.test(postId)) throw new Error("Publicação inválida.");
    const posts = await databaseRequest("ic_community_posts?select=id&id=eq." + encodeURIComponent(postId) + "&status=eq.published&limit=1");
    if (!Array.isArray(posts) || !posts.length) throw new Error("Esta publicação não está disponível.");
    const identity = String(account.id);
    const recentReports = await databaseRequest("ic_community_reports?select=id&reporter_session_id=eq." + encodeURIComponent(identity) +
      "&created_at=gte." + encodeURIComponent(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()));
    if (Array.isArray(recentReports) && recentReports.length >= 5) throw new Error("Aguarde 24 horas antes de enviar novas denúncias.");
    const existing = await databaseRequest("ic_community_reports?select=id&post_id=eq." + encodeURIComponent(postId) +
      "&reporter_session_id=eq." + encodeURIComponent(identity) + "&limit=1");
    if (Array.isArray(existing) && existing.length) return { success: true, message: "Você já sinalizou esta publicação." };
    await databaseRequest("ic_community_reports", "POST", [{ post_id: postId, reporter_session_id: identity, reason: reason || "Conteúdo inadequado" }], "return=minimal");
    const reports = await databaseRequest("ic_community_reports?select=id&post_id=eq." + encodeURIComponent(postId));
    const count = Array.isArray(reports) ? reports.length : 0;
    // Denúncias registram um alerta para moderação; não ocultam conteúdo automaticamente.
    await databaseRequest("ic_community_posts?id=eq." + encodeURIComponent(postId), "PATCH",
      { report_count: count, updated_at: new Date().toISOString() }, "return=minimal");
    return { success: true, message: "Obrigado. Sua sinalização foi registrada para análise." };
  }

  throw new Error("Ação da Comunidade não reconhecida.");
}


serve(async (req) => {
  if (!originAllowed(req)) {
    return new Response(JSON.stringify({ success: false, error: "Origem não autorizada." }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Vary": "Origin" }
    });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ success: false, error: "Use POST" }), { status: 405, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    const payload = await req.json();
    if (typeof payload.action !== "string" || !payload.action.startsWith("community_")) {
      return new Response(JSON.stringify({ success: false, error: "Esta API aceita somente comandos da comunidade." }), { status: 400, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }
    const result = await handleCommunity(payload);
    return new Response(JSON.stringify(result), { status: 200, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = (message.startsWith("Aguarde 30 segundos") || message.startsWith("Aguarde 24 horas")) ? 429
      : /^(Entre no seu perfil|Sua sessão expirou|Atualize sua senha|Sessão inválida|Por segurança|Publicação inválida|Esta publicação|Perfil inválido|Perfil não encontrado|A bio pode|Você só pode|Ação da Comunidade|Escolha um usuário|Informe seu nome|A senha precisa|A nova senha precisa|Senha atual incorreta|A nova senha precisa|A nova senha precisa ser diferente|Informe um nome de exibição|Informe um telefone|Informe uma renda mensal|A foto precisa|Esse nome de usuário|Esse CPF|Informe um CPF|Usuário, CPF ou senha|CPF ou senha incorretos|Muitas tentativas)/i.test(message) ? 400
      : 500;
    return new Response(JSON.stringify({ success: false, error: message }), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
  }
});
