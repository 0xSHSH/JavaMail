import pg from "pg";
import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const hash = (s) => createHash("sha256").update(s).digest("hex");
const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 5000,
});
db.on("error", () => console.error("Database connection interrupted"));
const profile = "id,email,name,contact,to_char(dob,'YYYY-MM-DD') as dob";
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { http: status });
};
const clean = (v, max = 150) => {
  if (typeof v !== "string" || v.length > max || v.includes("\0"))
    fail("Invalid or oversized field.");
  return v.trim();
};
function address(value) {
  const email = clean(value).toLowerCase();
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email))
    fail("Enter a valid email address.");
  return email;
}
function nameOf(value) {
  const name = clean(value, 80);
  if (!name) fail("Enter your name.");
  return name;
}
function secret(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128)
    fail("Use 8 to 128 characters for your password.");
  return value;
}
async function encode(value) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(secret(value), salt, 64)).toString("hex");
}
async function matches(value, stored) {
  const [salt, digest] = stored?.split(":") || ["missing", "00".repeat(64)];
  return timingSafeEqual(
    await derive(secret(value), salt, 64),
    Buffer.from(digest, "hex"),
  );
}
async function quota(key, limit) {
  const { rows } = await db.query(
    `INSERT INTO jm_limits AS l VALUES($1,1,now()+interval '10 minutes')
 ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN l.expires<now() THEN 1 ELSE l.hits+1 END,
 expires=CASE WHEN l.expires<now() THEN excluded.expires ELSE l.expires END RETURNING hits`,
    [hash(key)],
  );
  if (rows[0].hits > limit)
    fail("Too many attempts. Try again in 10 minutes.", 429);
}
async function transaction(fn) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function save(user, input, draft) {
  const fields = ["to", "cc", "bcc"].map((k) => clean(input[k] ?? "", 500));
  const subject = clean(input.subject ?? "", 300),
    body = clean(input.body ?? "", 50000);
  if (!draft && !fields[0]) fail("Enter a recipient.");
  if (!subject && !body && !fields.some(Boolean))
    fail("Write something first.");
  const groups = draft
    ? fields
    : fields.map((v) => (v ? v.split(/[,;]/).map(address).join(", ") : ""));
  const recipients = [
    ...new Set(groups.flatMap((x) => (x ? x.split(", ") : []))),
  ];
  if (!draft && recipients.length > 12)
    fail("Up to 12 recipients per message.");
  await quota("write:" + user.id, 100);
  return transaction(async (c) => {
    if (input.id) {
      const old = await c.query(
        "DELETE FROM jm_mail WHERE id=$1 AND owner=$2 AND folder='draft' AND NOT trash",
        [input.id, user.id],
      );
      if (!old.rowCount) fail("This draft changed. Refresh your inbox.", 409);
    }
    const insert = `INSERT INTO jm_mail (id,owner,sender,recipient,cc,bcc,subject,body,folder,seen)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`;
    const id = randomUUID();
    await c.query(insert, [
      id,
      user.id,
      user.email,
      ...groups,
      subject,
      body,
      draft ? "draft" : "sent",
      true,
    ]);
    if (!draft) {
      const { rows } = await c.query(
        "SELECT id FROM jm_users WHERE email=ANY($1::text[])",
        [recipients],
      );
      if (rows.length !== recipients.length)
        fail(
          "All recipients must have a JavaMail account. Check To, Cc and Bcc.",
        );
      for (const r of rows)
        await c.query(insert, [
          randomUUID(),
          r.id,
          user.email,
          groups[0],
          groups[1],
          "",
          subject,
          body,
          "inbox",
          false,
        ]);
    }
    return { id };
  });
}

async function route(req, res, p) {
  const token =
    (req.headers.cookie || "").match(
      /(?:^|;\s*)jm=([a-f0-9]{64})(?:;|$)/,
    )?.[1] || "";
  const cookie = (raw, seconds) =>
    res.setHeader(
      "Set-Cookie",
      "jm=" +
        raw +
        "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
        seconds +
        (process.env.VERCEL || process.env.NODE_ENV === "production"
          ? "; Secure"
          : ""),
    );
  if (p.action === "login" || p.action === "register") {
    const email = address(p.email);
    const ip =
      req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown";
    await quota("auth:" + ip, 40);
    await quota("login:" + email, 15);
    let user;
    if (p.action === "register") {
      const name = nameOf(p.name);
      user = (
        await db.query(
          `INSERT INTO jm_users(id,email,name,password_hash) VALUES($1,$2,$3,$4) RETURNING ${profile}`,
          [randomUUID(), email, name, await encode(p.password)],
        )
      ).rows[0];
    } else {
      user = (
        await db.query(
          `SELECT ${profile},password_hash FROM jm_users WHERE email=$1`,
          [email],
        )
      ).rows[0];
      if (!(await matches(p.password, user?.password_hash)) || !user)
        fail("Incorrect email or password.", 401);
      delete user.password_hash;
    }
    const raw = randomBytes(32).toString("hex");
    await db.query(
      "DELETE FROM jm_sessions WHERE expires<now() OR token_hash=$1",
      [hash(token)],
    );
    await db.query("DELETE FROM jm_limits WHERE expires<now()");
    await db.query(
      "INSERT INTO jm_sessions(token_hash,user_id) VALUES($1,$2)",
      [hash(raw), user.id],
    );
    cookie(raw, 604800);
    return { user };
  }
  if (p.action === "logout") {
    await db.query("DELETE FROM jm_sessions WHERE token_hash=$1", [
      hash(token),
    ]);
    cookie("", 0);
    return {};
  }
  const user = token
    ? (
        await db.query(
          `SELECT ${profile} FROM jm_users WHERE id=(SELECT user_id FROM jm_sessions WHERE token_hash=$1 AND expires>now())`,
          [hash(token)],
        )
      ).rows[0]
    : null;
  if (!user) fail("Sign in to continue.", 401);
  switch (p.action) {
    case "profile": {
      const dob = clean(p.dob || "", 10);
      await db.query(
        "UPDATE jm_users SET name=$1,contact=$2,dob=$3 WHERE id=$4",
        [nameOf(p.name), clean(p.contact || "", 25), dob || null, user.id],
      );
      return {};
    }
    case "password": {
      await quota("password:" + user.id, 10);
      const stored = (
        await db.query("SELECT password_hash FROM jm_users WHERE id=$1", [
          user.id,
        ])
      ).rows[0].password_hash;
      if (!(await matches(p.current, stored)))
        fail("Current password is incorrect.");
      const replacement = await encode(p.password);
      return transaction(async (c) => {
        if (
          !(
            await c.query(
              "UPDATE jm_users SET password_hash=$1 WHERE id=$2 AND password_hash=$3",
              [replacement, user.id, stored],
            )
          ).rowCount
        )
          fail("Please retry.");
        await c.query(
          "DELETE FROM jm_sessions WHERE user_id=$1 AND token_hash<>$2",
          [user.id, hash(token)],
        );
        return {};
      });
    }
    case "draft":
    case "send":
      return save(user, p, p.action === "draft");
    case "list": {
      const where = new Map([
        ["inbox", "folder='inbox' AND NOT spam"],
        ["sent", "folder='sent' AND NOT spam"],
        ["draft", "folder='draft' AND NOT spam"],
        ["spam", "spam"],
        ["starred", "starred AND NOT spam"],
        ["important", "important AND NOT spam"],
        ["trash", "trash"],
      ]).get(p.folder);
      if (!where) fail("Invalid folder.");
      const q = clean(p.query || "", 200),
        offset = Number.isSafeInteger(p.offset) && p.offset >= 0 ? p.offset : 0;
      const { rows } = await db.query(
        `SELECT id,sender,recipient,subject,left(body,140) AS snippet,seen,starred,important,folder,spam,trash,updated FROM jm_mail WHERE owner=$1 AND ${where} ${p.folder === "trash" ? "" : "AND NOT trash"}
 AND strpos(lower(concat_ws(' ',subject,body,sender,recipient,cc,bcc)),lower($2))>0 ORDER BY updated DESC,id LIMIT 26 OFFSET $3`,
        [user.id, q, offset],
      );
      const counts = (
        await db.query(
          "SELECT count(*) FILTER(WHERE folder='inbox' AND NOT seen AND NOT spam)::int AS unread,count(*) FILTER(WHERE folder='draft')::int AS drafts FROM jm_mail WHERE owner=$1 AND NOT trash",
          [user.id],
        )
      ).rows[0];
      return { user, counts, items: rows.slice(0, 25), more: rows.length > 25 };
    }
    case "read": {
      const m = (
        await db.query(
          "UPDATE jm_mail SET seen=true WHERE id=$1 AND owner=$2 RETURNING *",
          [p.id, user.id],
        )
      ).rows[0];
      if (!m) fail("Message unavailable.", 404);
      return { mail: m };
    }
    case "flag": {
      if (
        !["spam", "trash", "starred", "important", "seen"].includes(p.field) ||
        typeof p.value !== "boolean" ||
        !Array.isArray(p.ids) ||
        p.ids.length > 25
      )
        fail("Invalid selection.");
      await db.query(
        `UPDATE jm_mail SET ${p.field}=$1 WHERE owner=$2 AND id=ANY($3::uuid[])`,
        [p.value, user.id, p.ids],
      );
      return {};
    }
    case "empty":
      await db.query("DELETE FROM jm_mail WHERE owner=$1 AND trash", [user.id]);
      return {};
    default:
      fail("Unknown action.");
  }
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json");
  try {
    if (
      req.method !== "POST" ||
      req.headers["x-javamail"] !== "1" ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      fail("Unsupported request.", 405);
    if (!process.env.DATABASE_URL)
      fail("Database connection has not been configured.", 503);
    const data = await route(req, res, req.body || {});
    res.end(JSON.stringify(data));
  } catch (e) {
    if (e.code === "23505")
      e = { http: 409, message: "Email already registered." };
    if (["22P02", "22007", "22008"].includes(e.code))
      e = { http: 400, message: "Invalid input." };
    res.statusCode = e.http || 500;
    if (!e.http) console.error("Mail service failure", e.code || e.name);
    res.end(
      JSON.stringify({
        error: e.http ? e.message : "Mail service unavailable. Retry shortly.",
      }),
    );
  }
}
