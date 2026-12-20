import { test } from "node:test";
import assert from "node:assert/strict";
import { server } from "../server.js";
import { randomUUID } from "node:crypto";
test("mail delivery and folder isolation", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const client = () => {
    let cookie = "";
    return async (action, params = {}, status = 200) => {
      const r = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/mail",
        {
          method: "POST",
          headers: {
            cookie,
            "content-type": "application/json",
            "x-javamail": "1",
          },
          body: JSON.stringify({ action, ...params }),
        },
      );
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const body = await r.json();
      assert.equal(r.status, status, body.error);
      return body;
    };
  };
  const a = client(),
    b = client(),
    password = randomUUID(),
    email = randomUUID() + "@example.org",
    to = randomUUID() + "@example.org";
  await a("register", { name: "Alice", email, password });
  await b("register", { name: "Bob", email: to, password });
  const { id } = await a("draft", { to, subject: "Hi" });
  await a("send", { id, to: "unknown@example.invalid", subject: "Hi" }, 400);
  assert.equal((await a("list", { folder: "draft" })).items.length, 1);
  await a("send", { id, to, bcc: to, subject: "Hi", body: "Message" });
  assert.equal((await a("list", { folder: "draft" })).items.length, 0);
  const inbox = await b("list", { folder: "inbox", query: "Message" });
  assert.equal(inbox.counts.unread, 1);
  assert.equal(inbox.items.length, 1);
  const key = inbox.items[0].id;
  await a("read", { id: key }, 404);
  assert.equal((await b("read", { id: key })).mail.bcc, "");
  await b("flag", { ids: [key], field: "trash", value: true });
  await b("empty");
  assert.equal((await a("list", { folder: "sent" })).items.length, 1);
  await a("logout");
  await a("list", { folder: "sent" }, 401);
  await a("login", { email, password });
});
