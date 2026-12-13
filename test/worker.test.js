// Runs the worker against an in-memory database, with Turnstile, Discord and Resend faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import worker from "../worker/worker.js";

function setup(extra = {}) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(fs.readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8"));
  // the small part of Cloudflare D1's API the worker uses
  const DB = {
    prepare(q) {
      let args = [];
      const st = {
        bind: (...a) => ((args = a), st),
        all: async () => ({ results: sql.prepare(q).all(...args) }),
        first: async () => sql.prepare(q).get(...args) ?? null,
        run: async () => sql.prepare(q).run(...args),
        // what batch() runs: rows for a query, nothing for a change
        now: () => (/^\s*select/i.test(q) ? { results: sql.prepare(q).all(...args) } : (sql.prepare(q).run(...args), { results: [] })),
      };
      return st;
    },
    // D1 runs a batch as one transaction, start to end, before the next one
    async batch(list) {
      sql.exec("BEGIN");
      try {
        const out = list.map((st) => st.now());
        sql.exec("COMMIT");
        return out;
      } catch (err) {
        sql.exec("ROLLBACK");
        throw err;
      }
    },
  };
  const env = { DB, ALLOWED_ORIGINS: "https://my.site/", TURNSTILE_SECRET: "s", ADMIN_KEY: "k".repeat(32), SITE_NAME: "Test book", ...extra };
  const sent = []; // every outside request the worker makes, except Turnstile
  const turnstile = { hostname: "my.site" }; // the site Turnstile says the check was passed on
  const outside = async (url, init) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: init.body.get("response") === "good-token", ...turnstile }));
    sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return new Response("{}", { status: String(url).includes("fail") ? 500 : 200 });
  };
  const site = "https://my.site";
  const call = (path, init = {}) => worker.fetch(new Request(`https://gb.example${path}`, init), env, {}, outside);
  const sign = (body, ip = "1.2.3.4") =>
    call("/entries", { method: "POST", headers: { origin: site, "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });
  const login = async () => {
    const form = new FormData();
    form.append("key", env.ADMIN_KEY);
    const r = await call("/admin/login", { method: "POST", body: form, headers: { origin: "https://gb.example" } });
    return r.headers.get("set-cookie").split(";")[0];
  };
  const tryKey = (key, ip = "9.9.9.9") => {
    const form = new FormData();
    form.append("key", key);
    return call("/admin/login", { method: "POST", body: form, headers: { origin: "https://gb.example", "cf-connecting-ip": ip } });
  };
  return { env, sent, site, call, sign, login, tryKey, turnstile, sql };
}

test("signing: held for approval, checked, limited", async () => {
  const { call, sign, site } = setup();
  let r = await sign({ name: "Ana", message: "Hola!", token: "good-token", website: "ana.neocities.org" });
  assert.equal(r.status, 202);
  assert.equal(r.headers.get("access-control-allow-origin"), site);
  assert.equal((await (await call("/entries")).json()).entries.length, 0, "held until approved");

  assert.equal((await sign({ name: "Bot", message: "spam", token: "bad" })).status, 403, "Turnstile failure is refused");
  assert.equal((await sign({ name: "Bot", message: "spam", token: "good-token", company: "x" })).status, 202, "trap field pretends to work");
  r = await call("/entries", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" });
  assert.equal(r.status, 403, "other sites can't post");
  assert.equal((await sign({ name: "", message: "x", token: "good-token" })).status, 400, "name required");

  for (let i = 0; i < 2; i++) await sign({ name: "Ana", message: `again ${i}`, token: "good-token" });
  assert.equal((await sign({ name: "Ana", message: "fourth", token: "good-token" })).status, 429, "3 per hour per person");
});

test("admin: the key is typed once, never in the address", async () => {
  const { env, call, sign, login } = setup();
  await sign({ name: "Ana", message: "Hola!", token: "good-token", website: "ana.neocities.org" });
  await sign({ name: "<b>x</b>", message: "<script>alert(1)</script>", token: "good-token" }, "5.6.7.8");

  let page = await (await call("/admin")).text();
  assert.match(page, /Admin key/);
  assert.doesNotMatch(page, /Hola/);
  // the old way in, a key in the address, no longer opens anything
  page = await (await call(`/admin?key=${env.ADMIN_KEY}`)).text();
  assert.doesNotMatch(page, /Hola/);

  const wrong = new FormData();
  wrong.append("key", "nope");
  assert.equal((await call("/admin/login", { method: "POST", body: wrong })).status, 401);

  const cookie = await login();
  assert.match(cookie, /^lm_session=\d+\.[0-9a-f]{64}$/);
  page = await (await call("/admin", { headers: { cookie } })).text();
  assert.match(page, /Waiting for you \(2\)/);
  assert.doesNotMatch(page, /<script>alert/, "messages are escaped");
  assert.doesNotMatch(page, new RegExp(env.ADMIN_KEY), "the key is never on the page");

  // a forged or expired pass is refused
  assert.match(await (await call("/admin", { headers: { cookie: cookie.replace(/.$/, "0") + "0" } })).text(), /Admin key/);
  assert.match(await (await call("/admin", { headers: { cookie: `lm_session=${Date.now() - 1000}.${"a".repeat(64)}` } })).text(), /Admin key/);

  const form = new FormData();
  form.append("id", "1");
  assert.equal((await call("/admin/approve", { method: "POST", body: form })).status, 401, "not without signing in");
  assert.equal((await call("/admin/approve", { method: "POST", body: form, headers: { cookie, origin: "https://evil.example" } })).status, 403, "not from another site");
  page = await (await call("/admin/approve", { method: "POST", body: form, headers: { cookie, origin: "https://gb.example" } })).text();
  assert.match(page, /Approved/);
  const list = (await (await call("/entries")).json()).entries;
  assert.equal(list.length, 1);
  assert.equal(list[0].website, "https://ana.neocities.org/");

  const del = new FormData();
  del.append("id", "2");
  page = await (await call("/admin/delete", { method: "POST", body: del, headers: { cookie } })).text();
  assert.match(page, /Waiting for you \(0\)/);
});

test("admin stays shut until a real key is set", async () => {
  const { call } = setup({ ADMIN_KEY: "short" });
  assert.match(await (await call("/admin")).text(), /Not set up yet/);
});

test("alerts: Discord and email, without the key and without pings", async () => {
  const { sent, sign, env } = setup({ DISCORD_WEBHOOK: "https://discord.example/hook", RESEND_API_KEY: "re_x", ALERT_EMAIL: "me@my.site" });
  const r = await sign({ name: "Ana", message: "Hi @everyone, nice site", token: "good-token", website: "ana.neocities.org" });
  assert.equal(r.status, 202);
  assert.equal(sent.length, 2);
  const discord = sent.find((s) => s.url.includes("discord"));
  assert.deepEqual(discord.body.allowed_mentions, { parse: [] });
  assert.equal(discord.body.embeds[0].url, "https://gb.example/admin");
  assert.match(discord.body.embeds[0].description, /nice site/);
  const mail = sent.find((s) => s.url.includes("resend"));
  assert.equal(mail.headers.authorization, "Bearer re_x");
  assert.deepEqual(mail.body.to, ["me@my.site"]);
  assert.match(mail.body.subject, /Test book: new message from Ana/);
  assert.match(mail.body.text, /Approve or delete it: https:\/\/gb\.example\/admin/);
  assert.doesNotMatch(JSON.stringify(sent), new RegExp(env.ADMIN_KEY));
});

test("no alerts for spam, and a failing alert doesn't lose the message", async () => {
  const quiet = setup({ DISCORD_WEBHOOK: "https://discord.example/hook" });
  await quiet.sign({ name: "Bot", message: "spam", token: "bad" });
  await quiet.sign({ name: "Bot", message: "spam", token: "good-token", company: "x" });
  assert.equal(quiet.sent.length, 0);

  const broken = setup({ DISCORD_WEBHOOK: "https://discord.example/fail" });
  const r = await broken.sign({ name: "Ana", message: "still saved", token: "good-token" });
  assert.equal(r.status, 202);
  const cookie = await broken.login();
  assert.match(await (await broken.call("/admin", { headers: { cookie } })).text(), /still saved/);
});

test("a name is one line, whatever is sent", async () => {
  const { call, sign, login } = setup();
  assert.equal((await sign({ name: "Ana\n\nNot  a\tname", message: "Line one\nline two", token: "good-token" })).status, 202);
  const page = await (await call("/admin", { headers: { cookie: await login() } })).text();
  assert.match(page, /<b>Ana Not a name<\/b>/, "line breaks and runs of spaces in the name become one space");
  assert.match(page, /Line one\nline two/, "the message keeps its line breaks");

  assert.equal((await sign({ name: " \n\t\u0085 ", message: "x", token: "good-token" }, "5.6.7.8")).status, 400, "a name of only spaces is missing");
  await sign({ name: "Bo\u0001b \u0085 Lee", message: "x", token: "good-token" }, "5.6.7.8");
  await sign({ name: "a ".repeat(30), message: "long name", token: "good-token" }, "5.6.7.8");
  const after = await (await call("/admin", { headers: { cookie: await login() } })).text();
  assert.match(after, /<b>Bob Lee<\/b>/, "control characters go before spaces are joined");
  const long = after.match(/<b>(a[ a]*)<\/b>/)[1];
  assert.ok(long.length <= 40 && !long.endsWith(" "), "the 40-character limit applies after joining, with no space left at the end");
});

test("a Turnstile pass only counts when it was earned on one of your sites", async () => {
  const { sign, turnstile, env } = setup();
  turnstile.hostname = "elsewhere.example";
  assert.equal((await sign({ name: "Ana", message: "Hola!", token: "good-token" })).status, 403, "a pass from another page is refused");
  turnstile.hostname = "my.site";
  assert.equal((await sign({ name: "Ana", message: "Hola!", token: "good-token" })).status, 202);
  // Turnstile's test secret answers for any site, so local testing keeps working
  env.TURNSTILE_SECRET = "1x0000000000000000000000000000000AA";
  turnstile.hostname = "example.com";
  assert.equal((await sign({ name: "Ana", message: "again", token: "good-token" })).status, 202);
});

test("admin login: five wrong keys, then a wait", async () => {
  const { env, tryKey, sql } = setup();
  sql.exec("DROP TABLE login_failures"); // a guestbook set up before this table existed (the worker makes it again)
  for (let i = 0; i < 5; i++) assert.equal((await tryKey("nope")).status, 401);
  let r = await tryKey(env.ADMIN_KEY);
  assert.equal(r.status, 429, "even the right key waits");
  assert.match(await r.text(), /Too many wrong keys\. Wait 15 minutes/);
  assert.equal((await tryKey(env.ADMIN_KEY, "8.8.8.8")).status, 303, "someone else isn't held up");

  // fifteen minutes later
  sql.exec("UPDATE login_failures SET at = '2000-01-01T00:00:00.000Z'");
  r = await tryKey(env.ADMIN_KEY);
  assert.equal(r.status, 303);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM login_failures").get().n, 0, "old tries are cleared");
  for (let i = 0; i < 4; i++) await tryKey("nope");
  await tryKey(env.ADMIN_KEY); // signing in clears this visitor's count
  assert.equal((await tryKey("nope")).status, 401);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM login_failures").get().n, 1);
});

test("admin login: a burst of guesses gets no more tries, and IPv6 counts by the /64", async () => {
  const { tryKey } = setup();
  const burst = await Promise.all(Array.from({ length: 20 }, () => tryKey("nope", "7.7.7.7")));
  assert.equal(burst.filter((r) => r.status === 401).length, 5, "five wrong keys, sent at once or not");
  assert.equal(burst.filter((r) => r.status === 429).length, 15);

  // the same /64, written every way
  for (const ip of ["2001:db8:1:2::1", "2001:0db8:0001:0002:ffff::9", "2001:DB8:1:2:a:b:c:d", "2001:db8:1:2::42", "2001:db8:1:2:0:0:0:7"]) {
    assert.equal((await tryKey("nope", ip)).status, 401, ip);
  }
  assert.equal((await tryKey("nope", "2001:db8:1:2::abcd")).status, 429, "a new address in the same block is the same visitor");
  assert.equal((await tryKey("nope", "2001:db8:1:3::1")).status, 401, "the next block is someone else");
  assert.equal((await tryKey("nope", "")).status, 401, "without an address, it still counts");
});

test("replies: written on the admin page, shown under the message, gone with it", async () => {
  const { call, sign, login, sql } = setup();
  await sign({ name: "Ana", message: "Hola!", token: "good-token" });
  const cookie = await login();
  const post = (path, fields) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    return call(path, { method: "POST", body: form, headers: { cookie, origin: "https://gb.example" } });
  };
  let page = await (await post("/admin/reply", { id: "1", reply: "  Gracias, <Ana>!  " })).text();
  assert.match(page, /once you approve the message/, "a reply to a waiting message waits with it");
  assert.match(page, /Your reply<\/b>Gracias, &lt;Ana&gt;!/, "escaped and trimmed on the admin page");
  assert.equal((await (await call("/entries")).json()).entries.length, 0);

  await post("/admin/approve", { id: "1" });
  let [entry] = (await (await call("/entries")).json()).entries;
  assert.equal(entry.reply.message, "Gracias, <Ana>!");
  assert.match(entry.reply.date, /^\d{4}-\d\d-\d\dT/);

  page = await (await post("/admin/reply", { id: "1", reply: "Changed my mind" })).text();
  assert.match(page, /shows under the message on the site/);
  [entry] = (await (await call("/entries")).json()).entries;
  assert.equal(entry.reply.message, "Changed my mind", "one reply per message, replaced");
  assert.match(await (await post("/admin/reply", { id: "1", reply: "   " })).text(), /needs some words/);
  assert.match(await (await post("/admin/reply", { id: "99", reply: "hi" })).text(), /isn&#39;t here anymore/);

  await post("/admin/unreply", { id: "1" });
  assert.equal((await (await call("/entries")).json()).entries[0].reply, null);
  await post("/admin/reply", { id: "1", reply: "Again" });
  await post("/admin/delete", { id: "1" });
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM replies").get().n, 0, "deleting a message deletes its reply");

  const form = new FormData();
  form.append("id", "1");
  form.append("reply", "x");
  assert.equal((await call("/admin/reply", { method: "POST", body: form })).status, 401, "not without signing in");
});

test("replies: a guestbook set up before them gets the table on its own", async () => {
  const { call, sign, login, sql } = setup();
  sql.exec("DROP TABLE replies");
  await sign({ name: "Ana", message: "Hola!", token: "good-token" });
  const cookie = await login();
  const form = new FormData();
  form.append("id", "1");
  await call("/admin/approve", { method: "POST", body: form, headers: { cookie, origin: "https://gb.example" } });
  const [entry] = (await (await call("/entries")).json()).entries;
  assert.equal(entry.reply, null);
});

test("threads: each page's comments stay apart from the guestbook and from each other", async () => {
  const { call, sign, login, sent } = setup({ DISCORD_WEBHOOK: "https://discord.example/hook" });
  await sign({ name: "Ana", message: "In the guestbook", token: "good-token" });
  await sign({ name: "Sam", message: "On note a", token: "good-token", thread: "notes/a" }, "5.6.7.8");
  await sign({ name: "Lu", message: "On note b", token: "good-token", thread: "notes/b" }, "9.8.7.6");
  assert.equal(sent.at(-1).body.embeds[0].title, "New comment on notes/b", "the alert says where");
  assert.equal(sent[0].body.embeds[0].title, "New guestbook message");

  const cookie = await login();
  const admin = await (await call("/admin", { headers: { cookie } })).text();
  assert.match(admin, /on <code>notes\/a<\/code>/, "the admin page says which page a comment is on");
  for (const id of ["1", "2", "3"]) {
    const form = new FormData();
    form.append("id", id);
    await call("/admin/approve", { method: "POST", body: form, headers: { cookie, origin: "https://gb.example" } });
  }
  const read = async (q) => (await (await call(`/entries${q}`)).json()).entries.map((e) => e.message);
  assert.deepEqual(await read(""), ["In the guestbook"]);
  assert.deepEqual(await read("?thread=notes/a"), ["On note a"]);
  assert.deepEqual(await read("?thread=notes%2Fb"), ["On note b"]);
  assert.deepEqual(await read("?thread=notes/c"), []);
  assert.equal((await (await call("/entries?thread=notes/a")).json()).thread, "notes/a", "the thread goes back with its comments");

  assert.equal((await call("/entries?thread=<script>")).status, 400, "a thread is a plain name");
  assert.equal((await call(`/entries?thread=${"a".repeat(101)}`)).status, 400, "and a short one");
  assert.equal((await sign({ name: "Bo", message: "x", token: "good-token", thread: "a b" }, "1.1.1.1")).status, 400);
  assert.equal((await sign({ name: "Bo", message: "x", token: "good-token", thread: ["notes/a"] }, "1.1.1.1")).status, 400);
});

test("threads: a guestbook set up before them gets the column on its own, and keeps its messages", async () => {
  const { call, sign, login, sql } = setup();
  sql.exec("DROP TABLE entries");
  sql.exec("CREATE TABLE entries (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, website TEXT, message TEXT NOT NULL, created_at TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0, ip_hash TEXT)");
  sql.exec("INSERT INTO entries (name, message, created_at, approved) VALUES ('Old', 'From before', '2026-01-01T00:00:00Z', 1)");
  assert.deepEqual((await (await call("/entries")).json()).entries.map((e) => e.message), ["From before"]);
  assert.equal((await sign({ name: "Sam", message: "New", token: "good-token", thread: "notes/a" })).status, 202);
  const cookie = await login();
  const form = new FormData();
  form.append("id", "2");
  await call("/admin/approve", { method: "POST", body: form, headers: { cookie, origin: "https://gb.example" } });
  assert.deepEqual((await (await call("/entries?thread=notes/a")).json()).entries.map((e) => e.message), ["New"]);
});
