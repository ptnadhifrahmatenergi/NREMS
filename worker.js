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
const PBKDF2_ITERATIONS = 210000;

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
  const base = String(env.FIREBASE_DATABASE_URL || "").replace(/\/$/, "");
  if (!base) throw new Error("Missing database configuration");
  const token = await googleAccessToken(env);
  const cleanPath = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const url = `${base}/${ROOT_PATH}/${cleanPath}.json?access_token=${encodeURIComponent(token)}`;
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) throw new Error(`Database request failed (${response.status})`);
  return response.status === 204 ? null : response.json();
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
  const session = JSON.parse(raw);
  if (!session.expiresAt || session.expiresAt < Date.now()) {
    await env.AUTH_KV.delete(`session:${tokenHash}`);
    return null;
  }
  return { tokenHash, ...session };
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
  if (profile.passwordHash) verified = await verifyPasswordHash(password, profile.passwordHash);
  else verified = await verifyLegacyPassword(password, profile.password);
  if (!verified) return json({ ok: false, message: "Akun tidak ditemukan atau password salah." }, 401);

  // First successful legacy login upgrades password storage. Original legacy field is
  // intentionally retained for rollback/audit and must be removed only after validation.
  if (!profile.passwordHash) {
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
// ============================================================
// NREMS DATA API + ROLE ACCESS CONTROL
// Root: NRE_SYSTEM_DB_V1
// ============================================================

const NODE_READ_ROLES = {
  armada_internal: ["admin", "operasional", "owner"],
  claim_susut: ["admin", "finance", "owner"],
  company_settings: ["admin", "owner"],
  customer_tujuan: ["admin", "operasional", "finance", "owner"],
  customers: ["admin", "operasional", "finance", "owner"],
  delivery_orders: ["admin", "operasional", "finance", "owner"],
  drivers: ["admin", "operasional", "owner"],
  expenses: ["admin", "finance", "owner"],
  messages: ["admin", "operasional", "finance"],
  notifications: ["admin", "operasional", "finance"],
  products: ["admin", "operasional", "owner"],
  role_menus: ["admin", "owner"],
  uang_jalan: ["admin", "operasional", "finance"],
  users: ["admin"]
};

const NODE_WRITE_ROLES = {
  armada_internal: ["admin", "operasional"],
  claim_susut: ["admin", "finance"],
  company_settings: ["admin"],
  customer_tujuan: ["admin", "operasional", "finance"],
  customers: ["admin", "operasional", "finance"],
  delivery_orders: ["admin", "operasional"],
  drivers: ["admin", "operasional"],
  expenses: ["admin", "finance"],
  messages: ["admin", "operasional", "finance"],
  notifications: ["admin", "operasional", "finance"],
  products: ["admin", "operasional"],
  role_menus: ["admin"],
  uang_jalan: ["admin", "operasional", "finance"]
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

  if (!session) {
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

async function readData(env, session, node) {
  if (!node) {
    const root = await rtdb(env, "");

    const result = {};

    for (const [name, value] of Object.entries(root || {})) {
      if (name === "is_seeded" || canReadNode(session, name)) {
        result[name] =
          name === "users"
            ? sanitizeUserData(value)
            : value;
      }
    }

    return json({
      ok: true,
      data: result
    });
  }

  if (
    !Object.prototype.hasOwnProperty.call(NODE_READ_ROLES, node) ||
    !canReadNode(session, node)
  ) {
    return json({
      ok: false,
      message: "Role Anda tidak memiliki izin membaca data ini."
    }, 403);
  }

  const value = await rtdb(env, node);

  return json({
    ok: true,
    data: node === "users"
      ? sanitizeUserData(value || {})
      : (value || {})
  });
}

async function writeData(request, env, session, node, recordId) {
  if (
    !Object.prototype.hasOwnProperty.call(NODE_WRITE_ROLES, node) ||
    !canWriteNode(session, node)
  ) {
    return json({
      ok: false,
      message: "Role Anda tidak memiliki izin mengubah data ini."
    }, 403);
  }

  const method = request.method;

  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return json({
      ok: false,
      message: "Metode tidak didukung."
    }, 405);
  }

  if (method === "DELETE" && !recordId) {
    return json({
      ok: false,
      message: "Penghapusan seluruh node tidak diizinkan."
    }, 400);
  }

  const path = recordId
    ? `${node}/${recordId}`
    : node;

  if (method === "DELETE") {
    await rtdb(env, path, "DELETE");

    return json({
      ok: true,
      message: "Data berhasil dihapus."
    });
  }

  const body = await request.json().catch(() => null);

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return json({
      ok: false,
      message: "Body JSON tidak valid."
    }, 400);
  }

  if (JSON.stringify(body).length > 512 * 1024) {
    return json({
      ok: false,
      message: "Ukuran data melebihi batas 512 KB."
    }, 413);
  }

  if (
    node === "users" ||
    Object.keys(body).some(key =>
      ["password", "passwordHash", "passwordAlgorithm"].includes(key)
    )
  ) {
    return json({
      ok: false,
      message: "Perubahan kredensial harus melalui endpoint akun khusus."
    }, 403);
  }

  if (method === "POST" && !recordId) {
    const created = await rtdb(env, node, "POST", body);

    return json({
      ok: true,
      id: created?.name || null,
      data: body
    }, 201);
  }

  if (!recordId) {
    return json({
      ok: false,
      message: "ID record wajib diisi untuk PUT/PATCH."
    }, 400);
  }

  await rtdb(env, path, method, body);

  return json({
    ok: true,
    message: "Data berhasil disimpan."
  });
}

async function dataRouter(request, env, url) {
  const auth = await requireActiveSession(request, env);

  if (auth.error) return auth.error;

  const parts = url.pathname.split("/").filter(Boolean);

  const node = parts[2] || "";
  const recordId = parts[3] || "";

  if (parts.length > 4) {
    return json({
      ok: false,
      message: "Path data tidak valid."
    }, 400);
  }

  if (request.method === "GET") {
    return readData(env, auth.session, node);
  }

  return writeData(
    request,
    env,
    auth.session,
    node,
    recordId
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
        url.pathname === "/api/data" ||
        url.pathname.startsWith("/api/data/")
      ) {
        response = await dataRouter(request, env, url);

      } else {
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
