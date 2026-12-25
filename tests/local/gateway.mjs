// Local stand-in for Supabase's API gateway. Data requests go to a real PostgREST and Postgres with the real policies;
// only auth and file storage are simplified. Also serves the static build the way GitHub Pages does.
import { execFile } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, request } from "node:http";
import { extname, join, normalize } from "node:path";

const SECRET = "local-test-secret-that-is-long-enough-1234567890";
const BASE = "/team-task-management";
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const jwt = (claims) => { const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ exp: Math.floor(Date.now() / 1000) + 36000, ...claims })}`; return `${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`; };
const claimsOf = (token) => { const [h, p, s] = (token ?? "").split("."); if (!s || createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url") !== s) return null; return JSON.parse(Buffer.from(p, "base64url")); };
export const ANON = jwt({ role: "anon", iss: "local" }), SERVICE = jwt({ role: "service_role", iss: "local" });
if (process.argv[2] === "keys") { console.log(`ANON=${ANON}\nSERVICE=${SERVICE}`); process.exit(); }

const sql = (query, vars = {}) => new Promise((ok, no) => {
  const args = ["-h", "127.0.0.1", "-p", "55432", "-U", "postgres", "-d", "ttm", "-qAtv", "ON_ERROR_STOP=1", ...Object.entries(vars).flatMap(([k, v]) => ["-v", `${k}=${v}`]), "-f", "-"];
  const p = execFile("psql", args, (e, out, err) => (e ? no(new Error(err)) : ok(out.trim())));
  p.stdin.end(query);
});
const files = new Map(), tokens = new Map();
const userRow = async (where, vars) => { const r = await sql(`select json_build_object('id', id, 'email', email, 'aud', 'authenticated', 'role', 'authenticated', 'app_metadata', '{}'::json, 'user_metadata', '{}'::json, 'last_sign_in_at', now(), 'created_at', now()) from auth.users where ${where}`, vars); return r ? JSON.parse(r) : null; };
const session = (user) => ({ access_token: jwt({ sub: user.id, role: "authenticated", email: user.email, session_id: randomUUID() }), token_type: "bearer", expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: user.id, user });

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, range, x-upsert, cache-control, x-supabase-api-version", "access-control-allow-methods": "*, GET, POST, PATCH, PUT, DELETE, HEAD", "access-control-expose-headers": "content-range" };
createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const send = (status, body, headers = {}) => { res.writeHead(status, { ...cors, "content-type": "application/json", ...headers }); res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  if (req.method === "OPTIONS") return send(200, {});
  const proxy = (port, path) => req.pipe(request({ host: "127.0.0.1", port, path, method: req.method, headers: { ...req.headers, host: "localhost" } }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res); }).on("error", (e) => send(502, { message: e.message })));
  if (url.pathname.startsWith("/rest/v1")) return proxy(54322, req.url.slice(8));
  if (url.pathname.startsWith("/functions/v1/")) return proxy(54323, "/");
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks), token = (req.headers.authorization ?? "").replace("Bearer ", ""), who = claimsOf(token);
  const body = () => { try { return JSON.parse(raw); } catch { return {}; } };
  const path = decodeURIComponent(url.pathname);
  try {
    if (path === "/auth/v1/token") {
      const b = body();
      const u = url.searchParams.get("grant_type") === "password" ? await userRow("email = :'e' and test_password = :'p'", { e: b.email, p: b.password }) : await userRow("id::text = :'r'", { r: b.refresh_token });
      return u ? send(200, session(u)) : send(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    if (path === "/auth/v1/user") {
      const u = who?.sub && (await userRow("id::text = :'i'", { i: who.sub }));
      if (!u) return send(401, { msg: "no session" });
      if (req.method === "PUT") await sql("update auth.users set test_password = :'p' where id::text = :'i'", { p: body().password, i: who.sub });
      return send(200, u);
    }
    if (path === "/auth/v1/verify") { const id = tokens.get(body().token_hash); tokens.delete(body().token_hash); const u = id && (await userRow("id::text = :'i'", { i: id })); return u ? send(200, session(u)) : send(403, { error_code: "otp_expired", msg: "Email link is invalid or has expired" }); }
    if (path === "/auth/v1/logout" || path === "/auth/v1/recover") return send(200, {});
    if (path.startsWith("/auth/v1/admin/")) {
      if (who?.role !== "service_role") return send(403, { msg: "forbidden" });
      if (path.endsWith("/generate_link")) {
        const b = body();
        if (b.type === "invite") await sql("insert into auth.users (email) values (:'e')", { e: b.email });
        const u = await userRow("email = :'e'", { e: b.email }), hash = randomUUID();
        tokens.set(hash, u.id);
        return send(200, { ...u, action_link: "", email_otp: "", hashed_token: hash, redirect_to: "", verification_type: b.type });
      }
      if (req.method === "DELETE") { await sql("delete from auth.users where id::text = :'i'", { i: path.split("/").pop() }); return send(200, {}); }
    }
    if (path.startsWith("/storage/v1/object")) {
      const as = (q, v) => sql(`begin; set local role authenticated; select set_config('request.jwt.claims', :'c', true) \\g /dev/null\n${q}; commit;`, { c: JSON.stringify(who ?? {}), ...v });
      let m;
      if ((m = path.match(/^\/storage\/v1\/object\/list\/([\w-]+)$/))) return send(200, [...files.keys()].filter((k) => k.startsWith(`${m[1]}/${body().prefix}`)).map((k) => ({ name: k.split("/").pop() })));
      if ((m = path.match(/^\/storage\/v1\/object\/sign\/([\w-]+)\/(.+)$/)) && req.method === "POST") { const ok = await as("select 1 from storage.objects where bucket_id = :'b' and name = :'n'", { b: m[1], n: m[2] }); return ok ? send(200, { signedURL: `/object/public/${m[1]}/${m[2]}?token=x` }) : send(400, { message: "Object not found" }); }
      if ((m = path.match(/^\/storage\/v1\/object\/public\/(.+)$/))) { const f = files.get(m[1]); return f ? send(200, f, { "content-type": "application/octet-stream" }) : send(404, {}); }
      if (req.method === "DELETE" && (m = path.match(/^\/storage\/v1\/object\/([\w-]+)$/))) { for (const n of body().prefixes) if (await as("delete from storage.objects where bucket_id = :'b' and name = :'n' returning 1", { b: m[1], n })) files.delete(`${m[1]}/${n}`); return send(200, []); }
      if ((m = path.match(/^\/storage\/v1\/object\/([\w-]+)\/(.+)$/))) { await as("insert into storage.objects (bucket_id, name, owner_id) values (:'b', :'n', :'o')", { b: m[1], n: m[2], o: who?.sub ?? "" }); files.set(`${m[1]}/${m[2]}`, raw); return send(200, { Id: randomUUID(), Key: `${m[1]}/${m[2]}` }); }
    }
  } catch (e) { return send(400, { message: e.message, msg: e.message }); }
  if (path.startsWith(BASE)) {
    let f = join("out", normalize(path.slice(BASE.length) || "/"));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    const found = existsSync(f); if (!found) f = "out/404.html";
    res.writeHead(found ? 200 : 404, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" }[extname(f)] ?? "application/octet-stream" });
    return createReadStream(f).pipe(res);
  }
  send(404, { message: "not found" });
}).listen(54321, "127.0.0.1", () => console.log("gateway on http://localhost:54321" + BASE));
