// The tag and the React component on a stand-in page, in demo mode (no worker, no Turnstile):
// they show the messages, sign, follow the language and clean up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tick } from "./dom.js";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { defineLeaveAMark, createGuestbook, COMMENTS, LABELS, SAMPLE } from "../src/index.js";
import { LeaveAMark } from "../src/react.js";

defineLeaveAMark();

function sign(root, name, message) {
  root.querySelector("input[name=name]").value = name;
  root.querySelector("textarea[name=message]").value = message;
  root.querySelector("form").dispatchEvent(new Event("submit", { cancelable: true }));
}

test("<leave-a-mark demo> shows the messages, signs, follows lang and cleans up", async () => {
  document.body.innerHTML = `<leave-a-mark demo></leave-a-mark>`;
  const el = document.querySelector("leave-a-mark");
  const root = el.shadowRoot;
  await tick(10);
  const names = [...root.querySelectorAll(".lm-entries li .lm-who b, .lm-entries li .lm-who a")].map((n) => n.textContent);
  assert.deepEqual(names, SAMPLE.map((e) => e.name));
  assert.equal(root.querySelector(".lm-send").textContent, LABELS.en.send);

  el.setAttribute("lang", "es");
  assert.equal(root.querySelector(".lm-send").textContent, LABELS.es.send, "the words follow lang");

  sign(root, "", "");
  assert.equal(root.querySelector(".lm-error").textContent, LABELS.es.missing, "a name and a message are needed");

  const signed = new Promise((r) => el.addEventListener("signed", r, { once: true }));
  sign(root, "Ana", "Hola");
  await signed;
  assert.equal(root.querySelector(".lm-sent").hidden, false);
  assert.equal(root.querySelector(".lm-sent").textContent, LABELS.es.sent);

  el.remove();
  assert.equal(el.guestbook, null);
  assert.equal(root.querySelector(".lm"), null, "removing it takes the guestbook away");
});

test("parts: the form and the messages can go in different places", () => {
  const a = document.createElement("div");
  const b = document.createElement("div");
  document.body.append(a, b);
  const form = createGuestbook(a, { demo: true, parts: "form" });
  const list = createGuestbook(b, { demo: true, parts: "entries" });
  assert.equal(a.querySelector(".lm-form").hidden, false);
  assert.equal(a.querySelector(".lm-list").hidden, true);
  assert.equal(b.querySelector(".lm-form").hidden, true);
  assert.equal(b.querySelector(".lm-list").hidden, false);
  form.destroy();
  list.destroy();
});

test("<LeaveAMark> renders, signs through onSigned, updates and unmounts cleanly", async () => {
  const box = document.createElement("div");
  document.body.append(box);
  const root = createRoot(box);
  const got = [];
  await act(() => root.render(createElement(LeaveAMark, { demo: true, lang: "en", onSigned: (m) => got.push(m) })));
  assert.equal(box.querySelector(".lm-title").textContent, LABELS.en.messages);

  await act(() => root.render(createElement(LeaveAMark, { demo: true, lang: "es", title: false, onSigned: (m) => got.push(m) })));
  assert.equal(box.querySelector(".lm-send").textContent, LABELS.es.send);
  assert.equal(box.querySelector(".lm-title").hidden, true);

  await act(() => sign(box, "Sam", "Hi from another tiny site"));
  assert.deepEqual(got, [{ name: "Sam", website: "", message: "Hi from another tiny site" }]);

  await act(() => root.unmount());
  assert.equal(box.innerHTML, "");
});

test("a reply shows under its message, as text, with the reply label", async () => {
  const box = document.createElement("div");
  document.body.append(box);
  const g = createGuestbook(box, { demo: true, labels: { reply: "Kanu says" } });
  await tick(5);
  const replies = box.querySelectorAll(".lm-reply");
  assert.equal(replies.length, SAMPLE.filter((e) => e.reply).length);
  assert.equal(replies[0].querySelector(".lm-reply-who").textContent, "Kanu says");
  assert.equal(replies[0].querySelector(".lm-msg").textContent, SAMPLE.find((e) => e.reply).reply.message);
  g.update({ lang: "es", labels: null });
  assert.equal(box.querySelector(".lm-reply-who").textContent, LABELS.es.reply);
  g.destroy();
  box.remove();
});

test("a thread asks for that page's comments and speaks of comments", async () => {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    const thread = new URL(url).searchParams.get("thread") ?? "";
    // "old" plays a worker from before threads, which doesn't send the thread back
    return new Response(JSON.stringify(thread === "old" ? { entries: [] } : { entries: [], thread }));
  };
  try {
    const box = document.createElement("div");
    document.body.append(box);
    const g = createGuestbook(box, { api: "https://gb.example/", siteKey: "k", thread: "notes/my-note", lang: "es" });
    await tick(5);
    assert.equal(asked[0].url, "https://gb.example/entries?thread=notes%2Fmy-note");
    assert.equal(box.querySelector(".lm-send").textContent, COMMENTS.es.send);
    assert.equal(box.querySelector(".lm-list .lm-note").textContent, COMMENTS.es.empty);
    g.update({ thread: "" });
    await tick(5);
    assert.equal(asked.at(-1).url, "https://gb.example/entries", "no thread is the guestbook");
    assert.equal(box.querySelector(".lm-send").textContent, LABELS.es.send);
    g.update({ thread: "old" });
    await tick(5);
    assert.equal(box.querySelector(".lm-list .lm-note").textContent, COMMENTS.es.unavailable, "an old worker's guestbook isn't shown as comments");
    g.destroy();
    box.remove();
  } finally {
    globalThis.fetch = real;
  }
});

test("moving to another page's thread leaves nothing of the last one behind", async () => {
  const box = document.createElement("div");
  document.body.append(box);
  const g = createGuestbook(box, { demo: true, thread: "notes/a", lang: "en" });
  await tick(5);
  sign(box, "Sam", "On page a");
  await tick(5);
  assert.equal(box.querySelector(".lm-form").hidden, true, "thanked on page a");
  box.querySelector("textarea").value = "half a draft";
  g.update({ thread: "notes/b" });
  assert.equal(box.querySelector(".lm-form").hidden, false, "page b has its form");
  assert.equal(box.querySelector(".lm-sent").hidden, true);
  assert.equal(box.querySelector("textarea").value, "");
  assert.equal(box.querySelector("input[name=name]").value, "");
  g.destroy();
  box.remove();
});
