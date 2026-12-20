const $ = (s) => document.querySelector(s),
  app = $("#app"),
  modal = $("#modal");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
const brand =
  '<strong class="brand"><img src="/logo.svg" alt="">JavaMail</strong>';
const folders = {
  inbox: "Inbox",
  starred: "Starred",
  important: "Important",
  sent: "Sent",
  draft: "Drafts",
  spam: "Spam",
  trash: "Trash",
};
const icons = ["▣", "☆", "◇", "➤", "▤", "⊘", "♧"];
let folder = "inbox",
  query = "",
  offset = 0,
  user,
  serial = 0,
  timer;
const button = (label, action, cls = "") =>
  '<button type="button" class="' +
  cls +
  '" data-do="' +
  action +
  '">' +
  label +
  "</button>";
const field = (name, label, type = "text", value = "", extra = "") =>
  "<label>" +
  label +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  extra +
  "></label>";
function notice(text) {
  clearTimeout(timer);
  const n = $("#notice");
  n.textContent = text;
  timer = setTimeout(() => (n.textContent = ""), 5000);
}
function error(e) {
  const target = modal.open
    ? modal.querySelector(".error")
    : app.querySelector(".error");
  if (target) target.textContent = e.message;
  else notice(e.message);
}
async function api(action, args = {}) {
  const r = await fetch("/api/mail", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-JavaMail": "1" },
    body: JSON.stringify({ ...args, action }),
  });
  const data = await r
    .json()
    .catch(() => ({ error: "Could not reach JavaMail." }));
  if (r.status === 401 && action !== "login") {
    auth();
    throw Error("Sign in to continue.");
  }
  if (!r.ok || data.error) throw Error(data.error || "Request failed.");
  return data;
}
function auth(join = false) {
  user = null;
  serial++;
  folder = "inbox";
  query = "";
  offset = 0;
  modal.close();
  modal.innerHTML = "";
  document.title = "JavaMail · " + (join ? "Register" : "Sign in");
  app.innerHTML =
    '<div class="auth"><section>' +
    brand +
    "<h1>" +
    (join ? "Create an account" : "Welcome back") +
    '</h1><p>Private messages between JavaMail members.</p><form id="access">' +
    (join
      ? field(
          "name",
          "Full name",
          "text",
          "",
          'required maxlength="80" autocomplete="name"',
        )
      : "") +
    field(
      "email",
      "Email address",
      "email",
      "",
      'required autocomplete="username"',
    ) +
    field(
      "password",
      "Password",
      "password",
      "",
      'required minlength="8" maxlength="128" autocomplete="' +
        (join ? "new" : "current") +
        '-password"',
    ) +
    '<div class="error" role="alert"></div><button class="primary">' +
    (join ? "Create account" : "Sign in") +
    "</button></form>" +
    button(
      join ? "Already a member? Sign in" : "New here? Create account",
      "swap",
      "link",
    ) +
    '<small>Use a unique password. Addresses are unverified usernames. No external email is sent.</small></section><aside><div class="orbit"><img src="/logo.svg" alt=""></div><h2>Your conversations,<br>in one place.</h2><p>Organize your inbox, save drafts and reply to your team.</p></aside></div>';
  $("[data-do=swap]").onclick = () => auth(!join);
  bind($("#access"), async (data) => {
    await api(join ? "register" : "login", data);
    await list();
  });
}
function bind(form, fn) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.ariaBusy === "true") return;
    form.ariaBusy = "true";
    try {
      await fn(Object.fromEntries(new FormData(form)), e.submitter?.value);
    } catch (e) {
      error(e);
    } finally {
      form.ariaBusy = "false";
    }
  };
}
function row(m) {
  const who = m.folder === "inbox" ? m.sender : m.recipient || "No recipient";
  return (
    '<div class="row ' +
    (m.seen ? "" : "new") +
    '" data-id="' +
    m.id +
    '"><input type="checkbox" aria-label="Select message">' +
    button(m.starred ? "★" : "☆", "starred", m.starred ? "gold" : "") +
    button(m.important ? "◆" : "◇", "important", m.important ? "gold" : "") +
    '<button data-do="read" class="preview"><b>' +
    esc(who) +
    "</b><span>" +
    esc(m.subject || "(No subject)") +
    " <small>" +
    esc(m.snippet) +
    "</small></span><time>" +
    new Date(m.updated).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    }) +
    "</time></button></div>"
  );
}
async function list() {
  const id = ++serial;
  const data = await api("list", { folder, query, offset });
  if (id !== serial) return;
  if (offset && !data.items.length) {
    offset = Math.max(0, offset - 25);
    return list();
  }
  user = data.user;
  document.title = folders[folder] + " · JavaMail";
  app.innerHTML =
    '<div class="shell"><nav>' +
    brand +
    button("＋ Compose", "compose", "primary") +
    '<div class="folders">' +
    Object.entries(folders)
      .map(([k, v], i) =>
        button(
          "<i>" +
            icons[i] +
            "</i>" +
            v +
            " <small>" +
            ((k === "inbox"
              ? data.counts.unread
              : k === "draft"
                ? data.counts.drafts
                : 0) || "") +
            "</small>",
          "go-" + k,
          k === folder ? "selected" : "",
        ),
      )
      .join("") +
    "</div>" +
    button("Profile", "profile") +
    button("Sign out", "logout") +
    '</nav><section class="box"><header><form id="search"><input type="search" name="q" aria-label="Search" placeholder="Search this folder" maxlength="200" value="' +
    esc(query) +
    '"><button>Search</button></form>' +
    button(esc(user.name), "profile", "account") +
    "</header><h1>" +
    folders[folder] +
    '</h1><div class="bar"><input id="all" type="checkbox" aria-label="Select all">' +
    button("Refresh", "refresh") +
    button(folder === "trash" ? "Restore" : "Delete", "trash") +
    button(folder === "spam" ? "Not spam" : "Spam", "spam") +
    (folder === "trash" ? button("Empty trash", "empty") : "") +
    (offset ? button("Previous", "prev") : "") +
    (data.more ? button("Next", "next") : "") +
    '</div><div class="rows">' +
    (data.items.map(row).join("") ||
      '<div class="empty"><img src="/logo.svg" alt=""><h2>' +
        (query ? "No matches" : "No messages here") +
        "</h2><p>" +
        (query
          ? "Try another search."
          : "Send a message to another registered member.") +
        "</p>" +
        button(
          query ? "Clear search" : "Compose a message",
          query ? "clear" : "compose",
          "link",
        ) +
        "</div>") +
    "</div></section></div>";
  $("#all").onchange = (e) =>
    document
      .querySelectorAll(".row input")
      .forEach((el) => (el.checked = e.target.checked));
  bind($("#search"), (data) => {
    query = data.q;
    offset = 0;
    return list();
  });
  document.querySelectorAll(".row").forEach((el, i) => {
    const m = data.items[i];
    el.querySelectorAll("button").forEach((b) => {
      const k = b.dataset.do;
      b.title = k === "read" ? "Open message" : k;
      b.onclick = () =>
        run(async () => {
          if (k !== "read") return flag([m.id], k, !m[k]);
          const { mail } = await api("read", { id: m.id });
          if (mail.folder === "draft" && !mail.trash && !mail.spam)
            compose(mail);
          else view(mail);
          await list();
        });
    });
  });
  app.querySelectorAll("button[data-do]").forEach((b) => {
    if (!b.onclick) b.onclick = () => run(() => act(b.dataset.do));
  });
}
async function run(fn) {
  try {
    await fn();
  } catch (e) {
    error(e);
  }
}
async function flag(ids, field, value) {
  if (!ids.length) return notice("Select a message first.");
  await api("flag", { ids, field, value });
  modal.close();
  await list();
}
async function act(k) {
  if (k === "compose") return compose();
  if (k === "profile") return profile();
  if (k === "logout") {
    await api("logout");
    return auth();
  }
  if (k.startsWith("go-") || k === "clear") {
    if (k !== "clear") folder = k.slice(3);
    offset = 0;
    query = "";
  }
  if (k === "next") offset += 25;
  if (k === "prev") offset = Math.max(0, offset - 25);
  if (k === "empty") {
    if (!confirm("Permanently delete all messages in your trash?")) return;
    await api("empty");
  }
  if (["spam", "trash"].includes(k))
    return flag(
      [...document.querySelectorAll(".row input:checked")].map(
        (el) => el.parentNode.dataset.id,
      ),
      k,
      folder !== k,
    );
  await list();
}
function show(title, body) {
  modal.innerHTML =
    "<header><h2>" +
    esc(title) +
    "</h2>" +
    button("Close", "close") +
    '</header><div class="error" role="alert"></div>' +
    body;
  modal.querySelector("[data-do=close]").onclick = () => modal.close();
  if (!modal.open) modal.showModal();
}
function compose(m = {}) {
  show(
    m.id ? "Edit draft" : "New message",
    '<form id="write">' +
      field(
        "to",
        "To · registered members",
        "text",
        m.recipient,
        'maxlength="500"',
      ) +
      '<div class="pair">' +
      field("cc", "Cc", "text", m.cc) +
      field("bcc", "Bcc", "text", m.bcc) +
      "</div>" +
      field("subject", "Subject", "text", m.subject, 'maxlength="300"') +
      '<textarea aria-label="Message" name="body" placeholder="Write a message…" maxlength="50000">' +
      esc(m.body) +
      '</textarea><footer><button class="primary" value="send">Send</button><button value="draft">Save draft</button></footer></form>',
  );
  bind($("#write"), async (data, action) => {
    const draft = action === "draft";
    await api(draft ? "draft" : "send", { ...data, id: m.id });
    modal.close();
    notice(draft ? "Draft saved" : "Message sent");
    query = "";
    offset = 0;
    folder = draft ? "draft" : "sent";
    await list();
  });
  $("#write input").focus();
}
function view(m) {
  show(
    m.subject || "(No subject)",
    "<p>From " +
      esc(m.sender) +
      "<br>To " +
      esc(m.recipient) +
      (m.cc ? "<br>Cc " + esc(m.cc) : "") +
      (m.bcc ? "<br>Bcc " + esc(m.bcc) : "") +
      "</p><small>" +
      new Date(m.updated).toLocaleString() +
      "</small><article>" +
      esc(m.body) +
      "</article><footer>" +
      button("Reply", "reply", "primary") +
      button("Forward", "forward") +
      button("Mark unread", "unread") +
      button(m.trash ? "Restore" : "Delete", "del") +
      "</footer>",
  );
  modal.querySelector("[data-do=reply]").onclick = () =>
    compose({
      recipient: m.sender === user.email ? m.recipient : m.sender,
      subject: "Re: " + m.subject,
      body:
        "\n\nOn " +
        new Date(m.updated).toLocaleString() +
        ", " +
        m.sender +
        " wrote:\n" +
        m.body,
    });
  modal.querySelector("[data-do=forward]").onclick = () =>
    compose({
      subject: "Fwd: " + m.subject,
      body: "\n\nFrom " + m.sender + "\n" + m.body,
    });
  modal.querySelector("[data-do=unread]").onclick = () =>
    run(() => flag([m.id], "seen", false));
  modal.querySelector("[data-do=del]").onclick = () =>
    run(() => flag([m.id], "trash", !m.trash));
}
function profile() {
  show(
    "Profile",
    "<p>" +
      esc(user.email) +
      '</p><form id="personal">' +
      field("name", "Name", "text", user.name, 'required maxlength="80"') +
      '<div class="pair">' +
      field("dob", "Birthday", "date", user.dob) +
      field("contact", "Contact", "tel", user.contact, 'maxlength="25"') +
      '</div><button class="primary">Save changes</button></form><form id="password">' +
      field("current", "Current password", "password", "", "required") +
      field(
        "password",
        "New password",
        "password",
        "",
        'required minlength="8" maxlength="128"',
      ) +
      "<button>Change password</button></form>",
  );
  for (const k of ["personal", "password"])
    bind($("#" + k), async (data) => {
      await api(k === "personal" ? "profile" : "password", data);
      modal.close();
      notice("Changes saved");
      await list();
    });
}
document.addEventListener("keydown", (e) => {
  if ($("#write") && modal.open && (e.ctrlKey || e.metaKey) && e.key === "s") {
    e.preventDefault();
    $("#write").requestSubmit($("#write button[value=draft]"));
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && user && !modal.open) run(list);
});
list().catch((e) => {
  if (!$("#access")) {
    auth();
    error(e);
  }
});
