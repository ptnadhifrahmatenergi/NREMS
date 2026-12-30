/**
 * NREMS Authentication API - Cloudflare Workers
 * Phase 1 only: secure login/session API. This does NOT yet replace the
 * application's Realtime Database CRUD/listener calls.
 *
 * Required bindings:
 *   env.AUTH_KV (KV namespace)
 *   env.RATE_KV (KV namespace)
 * Required secrets/vars:
 *   FIREBASE_SERVICE_ACCOUNT_JSON (secret JSON)
 *   FIREBASE_DATABASE_URL (var, e.g. https://...firebasedatabase.app)
 *   ALLOWED_ORIGINS (comma-separated exact origins, e.g. https://OWNER.github.io)
 */

const ROOT_PATH = "NRE_SYSTEM_DB_V1";
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const RATE_WINDOW_SECONDS = 15 * 60;
const MAX_LOGIN_ATTEMPTS = 8;
const PBKDF2_ITERATIONS = 100000;

let cachedGoogleToken = null;
let cachedGoogleTokenExpiry = 0;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
  return allowed.includes(origin) ? origin : "";
}

function corsHeaders(request, env) {
  const origin = allowedOrigin(request, env);
  const headers = {
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "Content-Type, Authorization",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };

  if (origin) headers["access-control-allow-origin"] = origin;
  return headers;
}

function withSecurityHeaders(response) {
  const h = new Headers(response.headers);
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "no-referrer");
  h.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, headers: h });
}

function b64url(bytes) {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromB64url(value) {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = s + "=".repeat((4 - s.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

function pemToBytes(pem) {
  const clean = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  return fromB64url(clean.replace(/\+/g, "-").replace(/\//g, "_"));
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function googleAccessToken(env) {
  const now = Date.now();
  if (cachedGoogleToken && now < cachedGoogleTokenExpiry - 60000) return cachedGoogleToken;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("Missing server credential configuration");

  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const issued = Math.floor(now / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(new TextEncoder().encode(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
    aud: tokenUri,
    iat: issued,
    exp: issued + 3600
  })));
  const unsigned = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToBytes(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${b64url(signature)}`;
  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  if (!response.ok) throw new Error("Server database authorization failed");
  const tokenData = await response.json();
  cachedGoogleToken = tokenData.access_token;
  cachedGoogleTokenExpiry = now + Number(tokenData.expires_in || 3600) * 1000;
  return cachedGoogleToken;
}


async function rtdb(env, path, method = "GET", body = undefined) {
  const base = String(env.FIREBASE_DATABASE_URL || "")
    .replace(/\/$/, "");

  if (!base) {
    throw new Error("Missing database configuration");
  }

  const token = await googleAccessToken(env);

  const cleanPath = String(path || "")
    .split("/")
    .filter(Boolean)
    .map(segment => encodeURIComponent(segment))
    .join("/");

  const dbPath = cleanPath
    ? `/${cleanPath}`
    : "";

  const url =
    `${base}/${ROOT_PATH}${dbPath}.json?access_token=${encodeURIComponent(token)}`;

  const response = await fetch(url, {
    method,
    headers: {
      "content-type": "application/json"
    },
    body: body === undefined
      ? undefined
      : JSON.stringify(body)
  });

  if (!response.ok) {
    const detail = await response.text();

    console.error(
      "Firebase RTDB error:",
      response.status,
      detail
    );

    throw new Error(
      `Database request failed (${response.status})`
    );
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

function legacyFallbackHash(plainText) {
  const salted = "NRE_SALT_2026_" + String(plainText ?? "");
  let h1 = 0xdeadbeef ^ salted.length;
  let h2 = 0x41c6ce57 ^ salted.length;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return "sha256:" + (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

async function verifyLegacyPassword(input, stored) {
  const raw = String(input ?? "");
  const trimmed = raw.trim();
  const value = String(stored ?? "");
  if (value.startsWith("sha256:")) {
    const candidates = await Promise.all([raw, trimmed].map(async p => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("NRE_SALT_2026_" + p));
      return "sha256:" + [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
    }));
    return candidates.some(candidate => candidate === value) || legacyFallbackHash(raw) === value || legacyFallbackHash(trimmed) === value;
  }
  return value === raw || value === trimmed || value.trim() === trimmed;
}

async function createPasswordHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, material, 256);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${b64url(salt)}$${b64url(bits)}`;
}

async function verifyPasswordHash(password, encoded) {
  const parts = String(encoded || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 600000) return false;
  const salt = fromB64url(parts[2]);
  const expected = fromB64url(parts[3]);
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const actual = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, expected.length * 8));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

function normalizeIdentifier(value) {
  return String(value || "").trim().toLocaleLowerCase("en-US");
}

function publicProfile(profile, key) {
  const { password, passwordHash, passwordAlgorithm, ...safe } = profile || {};
  return { ...safe, id: key, uid: key };
}

async function rateLimit(request, env, identifier) {
  if (!env.RATE_KV) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = `login:${await sha256Hex(`${ip}|${normalizeIdentifier(identifier)}`)}`;
  const current = Number(await env.RATE_KV.get(key) || 0);
  if (current >= MAX_LOGIN_ATTEMPTS) return true;
  await env.RATE_KV.put(key, String(current + 1), { expirationTtl: RATE_WINDOW_SECONDS });
  return false;
}

async function issueSession(env, userKey, profile) {
  if (!env.AUTH_KV) throw new Error("Session storage is not configured");
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = b64url(tokenBytes);
  const tokenHash = await sha256Hex(token);
  const session = {
    userKey,
    issuedAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    role: String(profile.role || "").trim().toLowerCase()
  };
  await env.AUTH_KV.put(`session:${tokenHash}`, JSON.stringify(session), { expirationTtl: SESSION_TTL_SECONDS });
  return token;
}

async function getSession(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || !env.AUTH_KV) return null;
  const tokenHash = await sha256Hex(token);
  const raw = await env.AUTH_KV.get(`session:${tokenHash}`);
  if (!raw) return null;
  let session;

  try {
    session = JSON.parse(raw);
  } catch {
    await env.AUTH_KV.delete(`session:${tokenHash}`);
    return null;
  }

  if (!session || typeof session !== "object" || Array.isArray(session)) {
    await env.AUTH_KV.delete(`session:${tokenHash}`);
    return null;
  }
  if (!session.expiresAt || session.expiresAt < Date.now()) {
    await env.AUTH_KV.delete(`session:${tokenHash}`);
    return null;
  }
  return { tokenHash, ...session };
}

async function verifyFirebaseAdmin(email, password, env) {
  const apiKey = env.FIREBASE_WEB_API_KEY;

  if (!apiKey) {
    throw new Error("FIREBASE_WEB_API_KEY belum dikonfigurasi.");
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true
      })
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.localId) {
    const errorCode = result?.error?.message || "UNKNOWN_ERROR";

    console.error(
      "Firebase Admin authentication gagal:",
      response.status,
      errorCode
    );

    throw new Error(`Verifikasi Firebase gagal: ${errorCode}`);
  }

  return result.localId;
}


async function login(request, env) {
  const body = await request.json().catch(() => null);
  const identifier = normalizeIdentifier(body?.identifier);
  const password = String(body?.password || "");
  if (!identifier || !password || identifier.length > 160 || password.length > 256) {
    return json({ ok: false, message: "Username/email dan password wajib diisi." }, 400);
  }
  if (await rateLimit(request, env, identifier)) {
    return json({ ok: false, message: "Terlalu banyak percobaan login. Coba lagi setelah beberapa saat." }, 429);
  }

  // User node is intentionally read only by the trusted backend; never returned to the browser.
  const users = await rtdb(env, "users");
  if (!users || typeof users !== "object") return json({ ok: false, message: "Akun tidak ditemukan atau password salah." }, 401);
  const matches = Object.entries(users).filter(([key, user]) => {
    if (!user || typeof user !== "object") return false;
    return normalizeIdentifier(user.username) === identifier || normalizeIdentifier(user.email) === identifier;
  });
  if (matches.length !== 1) return json({ ok: false, message: "Akun tidak ditemukan atau password salah." }, 401);

  const [userKey, profile] = matches[0];
  if (profile.active === false) return json({ ok: false, message: "Akun dinonaktifkan. Hubungi administrator." }, 403);
  const allowedRoles = ["admin", "operasional", "finance", "owner"];
  if (!allowedRoles.includes(String(profile.role || "").trim().toLowerCase())) return json({ ok: false, message: "Profil pengguna tidak memiliki role yang valid." }, 403);

  
  let verified = false;

  if (
    String(profile.authProvider || "").toLowerCase() === "firebase"
  ) {
    let firebaseUid = "";

    try {
      firebaseUid = await verifyFirebaseAdmin(
        profile.email || identifier,
        password,
        env
      );
    } catch (error) {
      const errorCode = String(error?.message || "");

      if (errorCode.includes("INVALID_LOGIN_CREDENTIALS")) {
        return json({
          ok: false,
          message: "Email atau password salah."
        }, 401);
      }

      // Kesalahan konfigurasi atau gangguan Firebase tetap menjadi 500.
      throw error;
    }

    // UID Firebase harus sama dengan key profil pada node users.
    verified = Boolean(firebaseUid && firebaseUid === userKey);
  } else {
    if (profile.passwordHash) {
      verified = await verifyPasswordHash(password, profile.passwordHash);
    } else {
      verified = await verifyLegacyPassword(password, profile.password);
    }
  }

  if (!verified) {
    return json({
      ok: false,
      message: "Akun tidak ditemukan atau password salah."
    }, 401);
  }

  
  // Upgrade password lama hanya untuk akun non-Firebase.
  // Akun Admin diverifikasi melalui Firebase Authentication.
  if (
    !profile.passwordHash &&
    String(profile.authProvider || "").toLowerCase() !== "firebase"
  ) {
    const passwordHash = await createPasswordHash(password);

    await rtdb(env, `users/${userKey}`, "PATCH", {
      passwordHash,
      passwordAlgorithm: "pbkdf2_sha256",
      passwordUpdatedAt: new Date().toISOString()
    });
  }

  const sessionToken = await issueSession(env, userKey, profile);

  return json({
    ok: true,
    sessionToken,
    expiresIn: SESSION_TTL_SECONDS,
    user: publicProfile(profile, userKey)
  });
}


async function currentUser(request, env) {
  const session = await getSession(request, env);
  if (!session) return json({ ok: false, message: "Sesi tidak valid atau sudah berakhir." }, 401);
  const profile = await rtdb(env, `users/${session.userKey}`);
  if (!profile || profile.active === false || String(profile.role || "").trim().toLowerCase() !== session.role) {
    await env.AUTH_KV.delete(`session:${session.tokenHash}`);
    return json({ ok: false, message: "Akun tidak aktif atau hak akses telah berubah." }, 403);
  }
  return json({ ok: true, user: publicProfile(profile, session.userKey), expiresAt: session.expiresAt });
}

async function logout(request, env) {
  const session = await getSession(request, env);
  if (session && env.AUTH_KV) await env.AUTH_KV.delete(`session:${session.tokenHash}`);
  return json({ ok: true, message: "Sesi telah diakhiri." });
}

async function manageUsers(request, env, userId = "") {
  const auth = await requireActiveSession(request, env);

  if (auth.error) return auth.error;

  if (String(auth.session.role || "").toLowerCase() !== "admin") {
    return json({
      ok: false,
      message: "Hanya Admin yang boleh mengelola akun pengguna."
    }, 403);
  }

  const isEdit = request.method === "PATCH";
  if (!["POST", "PATCH"].includes(request.method)) {
    return json({ ok: false, message: "Metode tidak didukung." }, 405);
  }

  if (isEdit && (
    !userId ||
    userId.length > 180 ||
    /[.#$[\]/]/.test(userId)
  )) {
    return json({ ok: false, message: "ID akun tidak valid." }, 400);
  }

  const body = await request.json().catch(() => null);

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, message: "Data akun tidak valid." }, 400);
  }

  const allowedFields = [
    "nama", "username", "email", "role", "hp", "password"
  ];

  if (Object.keys(body).some(key => !allowedFields.includes(key))) {
    return json({ ok: false, message: "Ada kolom yang tidak diizinkan." }, 400);
  }

  const nama = String(body.nama || "").trim();
  const username = String(body.username || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const hp = String(body.hp || "").trim();
  const role = String(body.role || "").trim().toLowerCase();
  const password = String(body.password || "");

  const allowedRoles = ["admin", "operasional", "finance", "owner"];

  if (!nama || !username || !allowedRoles.includes(role)) {
    return json({
      ok: false,
      message: "Nama, username, dan role akun harus valid."
    }, 400);
  }

  if (
    nama.length > 120 ||
    username.length > 80 ||
    email.length > 160 ||
    hp.length > 30 ||
    password.length > 256
  ) {
    return json({ ok: false, message: "Data akun melebihi batas." }, 400);
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, message: "Format email tidak valid." }, 400);
  }

  if (!isEdit && password.length < 8) {
    return json({
      ok: false,
      message: "Password akun baru minimal 8 karakter."
    }, 400);
  }

  if (isEdit && password && password.length < 8) {
    return json({
      ok: false,
      message: "Password baru minimal 8 karakter."
    }, 400);
  }

  const users = await rtdb(env, "users") || {};
  const existing = isEdit ? users[userId] : null;
if (isEdit && (!existing || typeof existing !== "object")) {
  return json({ ok: false, message: "Akun tidak ditemukan." }, 404);
}

if (
  role === "admin" &&
  (
    !isEdit ||
    String(existing?.authProvider || "").toLowerCase() !== "firebase"
  )
) {
  return json({
    ok: false,
    message: "Akun Admin hanya dapat menggunakan akun Firebase yang sudah terdaftar."
  }, 403);
}
  if (isEdit && (!existing || typeof existing !== "object")) {
    return json({ ok: false, message: "Akun tidak ditemukan." }, 404);
  }

  // Akun Firebase tidak boleh diubah autentikasinya melalui endpoint Worker.
  if (
    isEdit &&
    String(existing.authProvider || "").toLowerCase() === "firebase"
  ) {
    if (
      (email && email !== String(existing.email || "").toLowerCase()) ||
      role !== String(existing.role || "").toLowerCase() ||
      password
    ) {
      return json({
        ok: false,
        message: "Akun Firebase tidak dapat diubah email, role, atau password-nya melalui menu ini."
      }, 403);
    }
  }

  const normalizedUsername = normalizeIdentifier(username);
  const normalizedEmail = normalizeIdentifier(email);

  const duplicate = Object.entries(users).some(([id, user]) => {
    if (isEdit && id === userId) return false;
    if (!user || typeof user !== "object") return false;

    const otherUsername = normalizeIdentifier(user.username);
    const otherEmail = normalizeIdentifier(user.email);

    return (
      normalizedUsername === otherUsername ||
      (normalizedEmail && (
        normalizedEmail === otherEmail ||
        normalizedEmail === otherUsername
      )) ||
      (normalizedUsername === otherEmail)
    );
  });

  if (duplicate) {
    return json({
      ok: false,
      message: "Username atau email sudah digunakan akun lain."
    }, 409);
  }

  const updates = {
    nama,
    username,
    email,
    role,
    hp
  };

  if (!isEdit) {
    updates.authProvider = "worker";
    updates.active = true;
    updates.createdAt = new Date().toISOString();
  }

  if (password) {
    updates.passwordHash = await createPasswordHash(password);
    updates.passwordAlgorithm = "pbkdf2_sha256";
    updates.passwordUpdatedAt = new Date().toISOString();
  }

  let savedId = userId;

  if (isEdit) {
    await rtdb(env, `users/${userId}`, "PATCH", updates);
  } else {
    const result = await rtdb(env, "users", "POST", updates);
    savedId = result?.name;

    if (!savedId) {
      throw new Error("Gagal mendapatkan ID akun baru.");
    }
  }

  const savedProfile = await rtdb(env, `users/${savedId}`);

  return json({
    ok: true,
    message: isEdit ? "Akun berhasil diperbarui." : "Akun berhasil dibuat.",
    user: publicProfile(savedProfile, savedId)
  });
}

async function updateMyProfile(request, env) {
  const auth = await requireActiveSession(request, env);

  if (auth.error) return auth.error;

  const userKey = auth.session.userKey;
  const body = await request.json().catch(() => null);

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return json({
      ok: false,
      message: "Data profil tidak valid."
    }, 400);
  }

  const allowedFields = ["nama", "username", "hp", "newPassword"];

  if (Object.keys(body).some(key => !allowedFields.includes(key))) {
    return json({
      ok: false,
      message: "Ada kolom yang tidak diizinkan."
    }, 400);
  }

  const nama = String(body.nama || "").trim();
  const username = String(body.username || "").trim();
  const hp = String(body.hp || "").trim();
  const newPassword = String(body.newPassword || "");

  if (!nama || !username || !hp) {
    return json({
      ok: false,
      message: "Nama, username, dan nomor HP wajib diisi."
    }, 400);
  }

  if (
    nama.length > 120 ||
    username.length > 160 ||
    hp.length > 30 ||
    newPassword.length > 256
  ) {
    return json({
      ok: false,
      message: "Data profil melebihi batas yang diizinkan."
    }, 400);
  }
  if (newPassword.trim() && newPassword.length < 8) {
    return json({
      ok: false,
      message: "Password baru minimal 8 karakter."
    }, 400);
  }
  const users = await rtdb(env, "users");

  const normalizedUsername = normalizeIdentifier(username);

  const duplicate = Object.entries(users || {}).some(([id, user]) => {
    if (id === userKey || !user || typeof user !== "object") {
      return false;
    }

    const otherUsername = normalizeIdentifier(user.username);
    const otherEmail = normalizeIdentifier(user.email);

    return (
      normalizedUsername === otherUsername ||
      normalizedUsername === otherEmail
    );
  });

  if (duplicate) {
    return json({
      ok: false,
      message: "Username atau email sudah digunakan akun lain."
    }, 409);
  }
  const updates = {
    nama,
    username,
    hp
  };

  if (newPassword.trim()) {
    updates.passwordHash = await createPasswordHash(newPassword);
    updates.passwordAlgorithm = "pbkdf2_sha256";
    updates.passwordUpdatedAt = new Date().toISOString();
  }

  await rtdb(
    env,
    `users/${userKey}`,
    "PATCH",
    updates
  );

  const updatedProfile = await rtdb(
    env,
    `users/${userKey}`
  );

  return json({
    ok: true,
    message: "Profil berhasil diperbarui.",
    user: publicProfile(updatedProfile, userKey)
  });
}
// ============================================================
// NREMS DATA API + ROLE ACCESS CONTROL
// Root: NRE_SYSTEM_DB_V1
// ============================================================


const NODE_READ_ROLES = {
  aset_tetap: ["admin", "finance", "owner"],
  armada_internal: ["admin", "operasional", "owner"],
  vendors: ["admin", "operasional", "owner"],
  drivers: ["admin", "operasional", "owner"],
  customers: ["admin", "operasional", "finance", "owner"],
  customer_tujuan: ["admin", "operasional", "finance", "owner"],
  products: ["admin", "operasional", "finance", "owner"],
  spareparts: ["admin", "operasional", "owner"],
  delivery_orders: ["admin", "operasional", "finance", "owner"],
  claim_susut: ["admin", "finance", "owner"],
  penebusan_bbm: ["admin", "finance", "owner"],
  invoices: ["admin", "finance", "owner"],
  payments: ["admin", "finance", "owner"],
  maintenance: ["admin", "operasional", "owner"],
  expenses: ["admin", "finance", "owner"],
  uang_jalan: ["admin", "operasional", "finance", "owner"],
  tagihan_vendor: ["admin", "finance", "owner"],
  notifications: ["admin", "operasional", "finance", "owner"],
  messages: ["admin", "operasional", "finance", "owner"],
  role_menus: ["admin", "owner"],
  company_settings: ["admin", "owner"],
  users: ["admin"]
};

const NODE_WRITE_ROLES = {
  aset_tetap: ["admin", "finance"],
  armada_internal: ["admin", "operasional"],
  vendors: ["admin", "operasional"],
  drivers: ["admin", "operasional"],
  customers: ["admin", "operasional", "finance"],
  customer_tujuan: ["admin", "operasional", "finance"],
  products: ["admin", "operasional"],
  spareparts: ["admin", "operasional"],
  delivery_orders: ["admin", "operasional"],
  claim_susut: ["admin", "finance"],
  penebusan_bbm: ["admin", "finance"],
  invoices: ["admin", "finance"],
  payments: ["admin", "finance"],
  maintenance: ["admin", "operasional"],
  expenses: ["admin", "finance"],
  uang_jalan: ["admin", "operasional", "finance"],
  tagihan_vendor: ["admin", "finance"],
  notifications: ["admin", "operasional", "finance"],
  messages: ["admin", "operasional", "finance"],
  role_menus: ["admin"],
  company_settings: ["admin"]
};

function roleOf(session) {
  return String(session?.role || "").trim().toLowerCase();
}

function canReadNode(session, node) {
  return (NODE_READ_ROLES[node] || []).includes(roleOf(session));
}

  

function canWriteNode(session, node) {
  return (NODE_WRITE_ROLES[node] || []).includes(roleOf(session));
}

async function requireActiveSession(request, env) {
  const session = await getSession(request, env);

  if (
    !session ||
    typeof session.userKey !== "string" ||
    !session.userKey.trim() ||
    session.userKey.includes("/") ||
    session.userKey.includes(".")
  ) {
    return {
      error: json({
        ok: false,
        message: "Sesi tidak valid atau sudah berakhir."
      }, 401)
    };
  }
  const profile = await rtdb(env, `users/${session.userKey}`);

  const actualRole = String(profile?.role || "")
    .trim()
    .toLowerCase();

  if (
    !profile ||
    profile.active === false ||
    actualRole !== roleOf(session)
  ) {
    await env.AUTH_KV.delete(`session:${session.tokenHash}`);

    return {
      error: json({
        ok: false,
        message: "Akun tidak aktif atau hak akses telah berubah."
      }, 403)
    };
  }

  return {
    session: {
      ...session,
      profile: publicProfile(profile, session.userKey)
    }
  };
}

function sanitizeUserData(value) {
  if (!value || typeof value !== "object") return value;

  if (Array.isArray(value)) {
    return value.map(item => sanitizeUserData(item));
  }

  const {
    password,
    passwordHash,
    passwordAlgorithm,
    ...safe
  } = value;

  return safe;
}


function validDataPath(parts) {
  if (
    !Array.isArray(parts) ||
    parts.length < 1 ||
    parts.length > 8
  ) {
    return false;
  }

  return parts.every(part =>
    typeof part === "string" &&
    part.length > 0 &&
    part.length <= 180 &&
    !/[.#$\[\]\/]/.test(part) &&
    part !== "is_seeded"
  );
}

async function readData(env, session, node) {
  // Nama node wajib diisi.
  // Worker tidak boleh membaca seluruh root database.
  if (!node) {
    return json({
      ok: false,
      message: "Nama node wajib ditentukan."
    }, 400);
  }

  // Periksa whitelist node dan hak akses role.
  if (
    !Object.prototype.hasOwnProperty.call(NODE_READ_ROLES, node) ||
    !canReadNode(session, node)
  ) {
    return json({
      ok: false,
      message: "Role Anda tidak memiliki izin membaca data ini."
    }, 403);
  }

  // Baca hanya node yang diminta.
  const value = await rtdb(env, node);

  return json({
    ok: true,
    data: node === "users"
      ? sanitizeUserData(value || {})
      : (value || {})
  });
}



async function writeData(request, env, session, parts) {
  const [node, ...subPath] = parts;

  if (
    !Object.prototype.hasOwnProperty.call(
      NODE_WRITE_ROLES,
      node
    ) ||
    !canWriteNode(session, node)
  ) {
    return json({
      ok: false,
      message: "Role Anda tidak memiliki izin mengubah data ini."
    }, 403);
  }

  // Pengelolaan akun harus melalui endpoint khusus.
  if (node === "users") {
    return json({
      ok: false,
      message: "Perubahan akun harus melalui endpoint akun khusus."
    }, 403);
  }

  const method = request.method;

  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return json({
      ok: false,
      message: "Metode tidak didukung."
    }, 405);
  }

  // Melindungi seluruh isi node agar tidak terhapus.
  if (method === "DELETE" && subPath.length === 0) {
    return json({
      ok: false,
      message: "Penghapusan seluruh node tidak diizinkan."
    }, 400);
  }

  if (method === "POST" && subPath.length > 0) {
    return json({
      ok: false,
      message: "POST hanya diizinkan pada tingkat node."
    }, 400);
  }

  const path = [node, ...subPath].join("/");

  if (method === "DELETE") {
    await rtdb(env, path, "DELETE");

    return json({
      ok: true,
      message: "Data berhasil dihapus."
    });
  }

  const body = await request.json().catch(() => null);


  // Body harus berupa objek, kecuali array khusus role_menus.
  if (
    !body ||
    typeof body !== "object"
  ) {
    return json({
      ok: false,
      message: "Body JSON tidak valid."
    }, 400);
  }

  // Array hanya diizinkan untuk pengaturan menu role oleh Admin.
  if (Array.isArray(body)) {
    if (
      node !== "role_menus" ||
      method !== "PUT" ||
      subPath.length !== 1 ||
      !body.every(item =>
        typeof item === "string" &&
        item.trim().length > 0 &&
        item.length <= 80
      )
    ) {
      return json({
        ok: false,
        message: "Format array hanya diizinkan untuk pengaturan menu role."
      }, 403);
    }
  }


  if (JSON.stringify(body).length > 512 * 1024) {
    return json({
      ok: false,
      message: "Ukuran data melebihi batas 512 KB."
    }, 413);
  }

  const forbiddenKeys = new Set([
    "password",
    "passwordHash",
    "passwordAlgorithm",
    "private_key",
    "serviceAccount"
  ]);

  if (
    Object.keys(body).some(key => forbiddenKeys.has(key))
  ) {
    return json({
      ok: false,
      message: "Data memuat properti yang tidak diizinkan."
    }, 403);
  }
  // Pengaturan perusahaan disimpan langsung pada tingkat node.
  // Hanya Admin yang boleh mengganti seluruh objek company_settings.
  if (node === "company_settings") {
    if (method !== "PUT" || subPath.length !== 0) {
      return json({
        ok: false,
        message: "company_settings hanya boleh disimpan dengan PUT oleh Admin."
      }, 403);
    }

    await rtdb(env, "company_settings", "PUT", body);

    return json({
      ok: true,
      message: "Pengaturan perusahaan berhasil disimpan."
    });
  }
  if (method === "POST") {
    const created = await rtdb(
      env,
      node,
      "POST",
      body
    );

    return json({
      ok: true,
      id: created?.name || null,
      data: body
    }, 201);
  }

  if (subPath.length === 0) {
    return json({
      ok: false,
      message: "ID/path record wajib diisi untuk PUT/PATCH."
    }, 400);
  }
  
  await rtdb(env, path, method, body);

  return json({
    ok: true,
    message: "Data berhasil disimpan."
  });
}

// Validasi isi data batch
function validateBatchValue(value) {
  if (Array.isArray(value)) {
    return value.every(validateBatchValue);
  }

  if (value && typeof value === "object") {
    const forbiddenKeys = new Set([
      "password",
      "passwordHash",
      "passwordAlgorithm",
      "private_key",
      "serviceAccount"
    ]);

    return Object.entries(value).every(([key, item]) => {
      if (
        !key ||
        /[.#$\[\]\/]/.test(key) ||
        forbiddenKeys.has(key)
      ) {
        return false;
      }

      return validateBatchValue(item);
    });
  }

  return true;
}

// Endpoint batch update
async function batchDataRouter(request, env) {
  const auth = await requireActiveSession(request, env);

  if (auth.error) return auth.error;

  if (request.method !== "POST") {
    return json({
      ok: false,
      message: "Metode batch harus POST."
    }, 405);
  }

  const body = await request.json().catch(() => null);
  const updates = body?.updates;

  if (
    !updates ||
    typeof updates !== "object" ||
    Array.isArray(updates)
  ) {
    return json({
      ok: false,
      message: "Format batch tidak valid."
    }, 400);
  }

  const entries = Object.entries(updates);

  if (entries.length === 0 || entries.length > 300) {
    return json({
      ok: false,
      message: "Jumlah perubahan batch tidak valid."
    }, 400);
  }

  if (JSON.stringify(updates).length > 512 * 1024) {
    return json({
      ok: false,
      message: "Ukuran batch melebihi batas 512 KB."
    }, 413);
  }

  for (const [path, value] of entries) {
    const parts = path.split("/");

    if (!validDataPath(parts)) {
      return json({
        ok: false,
        message: `Path batch tidak valid: ${path}`
      }, 400);
    }

    const node = parts[0];

    if (
      !Object.prototype.hasOwnProperty.call(
        NODE_WRITE_ROLES,
        node
      ) ||
      !canWriteNode(auth.session, node)
    ) {
      return json({
        ok: false,
        message: `Role tidak diizinkan mengubah node: ${node}`
      }, 403);
    }

    if (node === "users" || !validateBatchValue(value)) {
      return json({
        ok: false,
        message: "Data batch memuat properti yang tidak diizinkan."
      }, 403);
    }
  }

  await rtdb(env, "", "PATCH", updates);

  return json({
    ok: true,
    message: "Batch berhasil disimpan.",
    count: entries.length
  });
}




async function dataRouter(request, env, url) {
  const auth = await requireActiveSession(request, env);

  if (auth.error) return auth.error;

  const rawParts = url.pathname.split("/").filter(Boolean);

  if (
    rawParts[0] !== "api" ||
    rawParts[1] !== "data"
  ) {
    return json({
      ok: false,
      message: "Path data tidak valid."
    }, 400);
  }

  // Ambil node dan jalur record.
  const parts = rawParts.slice(2);

  // Root database tidak boleh dibaca atau ditulis.
  if (parts.length === 0) {
    return json({
      ok: false,
      message: "Nama node wajib ditentukan."
    }, 400);
  }

  // Validasi seluruh bagian path.
  if (!validDataPath(parts)) {
    return json({
      ok: false,
      message: "Path data tidak valid."
    }, 400);
  }

  // GET hanya membaca satu node penuh.
  if (request.method === "GET") {
    if (parts.length !== 1) {
      return json({
        ok: false,
        message: "Pembacaan harus menggunakan nama node."
      }, 400);
    }

    return readData(
      env,
      auth.session,
      parts[0]
    );
  }

  // Kirim array parts sesuai parameter writeData().
  return writeData(
    request,
    env,
    auth.session,
    parts
  );
}
export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      if (!allowedOrigin(request, env)) {
        return new Response(null, { status: 403 });
      }

      return new Response(null, {
        status: 204,
        headers: cors
      });
    }

    const origin = request.headers.get("Origin");

    if (origin && !allowedOrigin(request, env)) {
      return withSecurityHeaders(
        json({
          ok: false,
          message: "Origin tidak diizinkan."
        }, 403, cors)
      );
    }

    const url = new URL(request.url);

    try {
      let response;

      if (
        url.pathname === "/api/health" &&
        request.method === "GET"
      ) {
        response = json({
          ok: true,
          service: "NREMS API",
          phase: "auth-and-data-api",
          databaseMigrationComplete: false
        });

      } else if (
        url.pathname === "/api/auth/login" &&
        request.method === "POST"
      ) {
        response = await login(request, env);

      } else if (
        url.pathname === "/api/auth/me" &&
        request.method === "GET"
      ) {
        response = await currentUser(request, env);

      } else if (
        url.pathname === "/api/auth/logout" &&
        request.method === "POST"
      ) {
        response = await logout(request, env);
     
} else if (
  url.pathname === "/api/admin/users" &&
  request.method === "POST"
) {
  response = await manageUsers(request, env);

} else if (
  url.pathname.startsWith("/api/admin/users/") &&
  request.method === "PATCH"
) {
  const userId = decodeURIComponent(
    url.pathname.slice("/api/admin/users/".length)
  );

  response = await manageUsers(request, env, userId);


      } else if (
        url.pathname === "/api/account/profile" &&
        request.method === "PATCH"
      ) {
        response = await updateMyProfile(request, env);
      
} else if (
  url.pathname === "/api/data/batch"
) {
  response = await batchDataRouter(request, env);

} else if (
  url.pathname === "/api/data" ||
  url.pathname.startsWith("/api/data/")
) {
  response = await dataRouter(request, env, url);
}
 else {
        response = json({
          ok: false,
          message: "Endpoint tidak ditemukan."
        }, 404);
      }

      const headers = new Headers(response.headers);

      for (const [key, value] of Object.entries(cors)) {
        headers.set(key, value);
      }

      return withSecurityHeaders(
        new Response(response.body, {
          status: response.status,
          headers
        })
      );

    } catch (error) {
      console.error(
        "NREMS API internal error:",
        error?.message || "unknown"
      );

      return withSecurityHeaders(
        json({
          ok: false,
          message: "Layanan NREMS sementara tidak dapat memproses permintaan."
        }, 500, cors)
      );
    }
  }
};


async function testFirebaseWrite() {
  const testPath = "_system_test/firebase_connection";

  try {
    const testData = {
      status: "CONNECTED",
      testedAt: Date.now(),
      database: ROOT_PATH
    };

    await set(
      ref(db, `${ROOT_PATH}/${testPath}`),
      testData
    );

    const snapshot = await get(
      ref(db, `${ROOT_PATH}/${testPath}`)
    );

    if (!snapshot.exists()) {
      throw new Error("Data pengujian tidak ditemukan setelah disimpan.");
    }

    console.log("FIREBASE WRITE TEST BERHASIL:", snapshot.val());

    return true;
  } catch (error) {
    console.error("FIREBASE WRITE TEST GAGAL:", error);
    return false;
  }
}

await testFirebaseWrite();