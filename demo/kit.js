// Shared by the four demos (dither-moon, dither-model, dither-player, leave-a-mark): the top bar,
// English and Spanish, copy buttons, the code panel and the playground controls.
// Each repo has its own copy of kit.css and kit.js: keep them the same.

(() => {
  const DEMOS = [
    ["dither-moon", "https://moon.erickdonado.com/"],
    ["dither-model", "https://spin.erickdonado.com/"],
    ["dither-player", "https://radio.erickdonado.com/"],
    ["leave-a-mark", "https://guestbook.erickdonado.com/"],
  ];
  const WORDS = {
    en: { copy: "Copy", copied: "Copied", demos: "The demos", language: "Language" },
    es: { copy: "Copiar", copied: "Copiado", demos: "Las demos", language: "Idioma" },
  };

  // ---- language: the page's, remembered; the elements follow <html lang>

  const KEY = "dither-demos:lang";
  const listeners = new Set();
  const stored = (() => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  })();
  // The choice made before, else the browser's first language that is Spanish or English, else English.
  const browser = (navigator.languages?.length ? navigator.languages : [navigator.language || ""]).map((c) => c.slice(0, 2).toLowerCase());
  // ?lang= is a choice made on another page (the switch, or another demo's top bar): it wins, and
  // is kept, then taken out of the address. It works even where the browser keeps nothing.
  const params = new URLSearchParams(location.search);
  const asked = params.get("lang");
  if (asked === "es" || asked === "en") {
    try {
      localStorage.setItem(KEY, asked);
    } catch {
      /* private mode */
    }
    params.delete("lang");
    history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
  }
  const wanted = asked === "es" || asked === "en" ? asked : stored === "es" || stored === "en" ? stored : browser.find((c) => c === "es" || c === "en") || "en";

  // Each demo has an English page at / and a Spanish one at /es/ (made when it's deployed, by
  // .github/es-page.mjs), named by its <link rel="alternate" hreflang> tags. A reader is taken to
  // the page in their language, and the switch moves between the two. A copy run somewhere else
  // (on your own machine, say) has only the one page, which switches in place.
  const served = document.documentElement.lang === "es" ? "es" : "en";
  const pageFor = (l) => {
    const link = document.querySelector(`link[rel="alternate"][hreflang="${l}"]`);
    if (!link) return null;
    const url = new URL(link.href, location.href);
    if (url.host !== location.host) return null;
    url.search = location.search;
    url.hash = location.hash;
    return url;
  };
  const twoPages = !!pageFor(served === "es" ? "en" : "es");
  // search engines read each page as it is, in its own language
  const crawler = /googlebot|bingbot|applebot|duckduckbot|yandex|baiduspider|crawler|spider|slurp|lighthouse/i.test(navigator.userAgent);
  let lang = twoPages ? served : wanted;
  if (twoPages && wanted !== served && !crawler) location.replace(pageFor(wanted));

  function setLang(next) {
    next = next === "es" ? "es" : "en";
    if (twoPages && next !== served) {
      const url = pageFor(next);
      url.searchParams.set("lang", next); // the next page keeps it, even where nothing can be stored
      location.assign(url);
      return;
    }
    lang = next;
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* private mode */
    }
    for (const fn of listeners) fn(lang);
  }
  const onLang = (fn) => (listeners.add(fn), fn(lang));
  const pick = (text) => (text && typeof text === "object" ? text[lang] ?? text.en : text);

  /** Fills every [data-t] (text) and [data-t-label] (aria-label) from `dict`, now and on each switch. */
  function translate(dict) {
    onLang(() => {
      const d = dict[lang] || dict.en;
      for (const el of document.querySelectorAll("[data-t]")) {
        const v = d[el.dataset.t] ?? dict.en[el.dataset.t];
        if (v != null) el.textContent = v;
      }
      for (const el of document.querySelectorAll("[data-t-label]")) {
        const v = d[el.dataset.tLabel] ?? dict.en[el.dataset.tLabel];
        if (v != null) el.setAttribute("aria-label", v);
      }
      if (d.title) document.title = d.title;
    });
  }

  // ---- small DOM helper

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.flat().filter((k) => k != null && k !== false));
    return el;
  }

  // ---- top bar

  function bar(current) {
    const slot = document.getElementById("kit-bar");
    if (!slot) return;
    const langs = h("div", { class: "kit-lang", role: "group" });
    const buttons = ["en", "es"].map((l) =>
      h("button", { type: "button", lang: l, onclick: () => setLang(l), text: l === "en" ? "English" : "Español" }),
    );
    langs.append(...buttons);
    const nav = h("nav", {}, h("ul", { class: "kit-family" }, DEMOS.map(([name, url]) =>
      h("li", {}, h("a", { href: url, "aria-current": name === current ? "page" : null, text: name })))));
    slot.className = "kit-bar";
    slot.append(h("div", { class: "wrap" }, nav, langs));
    // the install line gets a copy button
    for (const box of document.querySelectorAll(".kit-install")) {
      const code = box.querySelector("code");
      box.append(copyButton(() => code.textContent));
    }
    onLang((l) => {
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.lang === l));
      // the other demos open in this language (a ?lang= they don't know yet is harmless)
      nav.querySelectorAll("a").forEach((a, i) => (a.href = `${DEMOS[i][1]}?lang=${l}`));
      nav.setAttribute("aria-label", WORDS[l].demos);
      langs.setAttribute("aria-label", WORDS[l].language);
    });
  }

  // ---- copy

  function copyButton(getText, extraClass = "") {
    const b = h("button", { type: "button", class: `kit-btn ${extraClass}`.trim() });
    let timer = 0;
    const label = (done) => (b.textContent = WORDS[lang][done ? "copied" : "copy"]);
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(getText());
        label(true);
        clearTimeout(timer);
        timer = setTimeout(() => label(false), 1400);
      } catch {
        /* the clipboard needs https and a click; nothing to do */
      }
    });
    onLang(() => label(false));
    return b;
  }

  /** Turns every [data-copy] code block into one with a copy button next to it. */
  function copyables() {
    for (const code of document.querySelectorAll("[data-copy]")) code.after(copyButton(() => code.textContent));
  }

  // ---- code, lightly colored

  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const span = (cls, s) => `<span class="${cls}">${esc(s)}</span>`;
  const RULES = {
    html: /(<!--[\s\S]*?-->)|(<\/?)([\w-]+)|([\w:-]+)(=)("[^"]*")|(\{[^}\n]*\})/g,
    sh: /(^|\s)(#[^\n]*)|("[^"\n]*"|'[^'\n]*')|^(npx|npm|git|cd|cp)\b/gm, // no lookbehind: Safari before 16.4 can't read it
    js: /(\/\/[^\n]*)|("[^"\n]*"|'[^'\n]*'|`[^`]*`)|\b(import|from|const|let|await|async|export|new|return|function)\b|(<\/?)([A-Z][\w.]*|[a-z][\w-]*)(?=[\s>/])/g,
  };
  function highlight(code, mode) {
    let out = "", last = 0;
    for (const m of code.matchAll(RULES[mode])) {
      out += esc(code.slice(last, m.index));
      if (mode === "html") {
        if (m[1]) out += span("c", m[1]);
        else if (m[3]) out += esc(m[2]) + span("t", m[3]);
        else if (m[4]) out += span("a", m[4]) + esc(m[5]) + span("s", m[6]);
        else out += span("s", m[7]);
      } else if (mode === "sh") {
        if (m[2]) out += esc(m[1]) + span("c", m[2]);
        else if (m[3]) out += span("s", m[3]);
        else out += span("t", m[4]);
      } else if (m[1]) out += span("c", m[1]);
      else if (m[2]) out += span("s", m[2]);
      else if (m[3]) out += span("t", m[3]);
      else out += esc(m[4]) + span("t", m[5]);
      last = m.index + m[0].length;
    }
    return out + esc(code.slice(last));
  }

  /**
   * A code panel with tabs: [{ name, mode: "html" | "js", code: () => string }].
   * Returns { refresh } to call when what the code describes changes.
   */
  function codePanel(slot, tabs) {
    if (typeof tabs === "string") {
      const text = tabs;
      tabs = [{ name: slot.dataset.name || "", mode: slot.dataset.mode || "html", code: () => text }];
    }
    let at = 0;
    const pre = h("pre", { tabindex: "0" });
    const tablist = h("div", { class: "kit-tabs", role: "tablist" });
    const buttons = tabs.map((t, i) =>
      h("button", { type: "button", role: "tab", text: t.name, onclick: () => ((at = i), refresh()) }),
    );
    tablist.append(...buttons);
    tablist.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      at = (at + step + tabs.length) % tabs.length;
      refresh();
      buttons[at].focus();
    });
    const bar = h("div", { class: "kit-code-bar" }, tablist, copyButton(() => tabs[at].code()));
    slot.classList.add("kit-code");
    slot.append(bar, pre);
    function refresh() {
      buttons.forEach((b, i) => {
        b.setAttribute("aria-selected", String(i === at));
        b.tabIndex = i === at ? 0 : -1;
      });
      pre.innerHTML = highlight(tabs[at].code(), tabs[at].mode);
    }
    onLang(refresh);
    return { refresh };
  }

  // ---- playground controls

  /**
   * Builds controls from a list, calls `change(state, key)` on every change, and returns the state.
   * Each control: { key, label, type: "range" | "select" | "check" | "swatches" | "text", value, … }.
   * Labels can be { en, es }.
   */
  function controls(slot, list, change) {
    const state = Object.fromEntries(list.map((c) => [c.key, c.value]));
    const labels = [];
    slot.classList.add("kit-controls");
    const set = (key, v) => {
      state[key] = v;
      change(state, key);
    };
    for (const c of list) {
      const id = `kit-${c.key}`;
      const name = h("label", { for: id });
      labels.push([name, c.label]);
      if (c.type === "check") {
        const input = h("input", { type: "checkbox", id, onchange: (e) => set(c.key, e.target.checked) });
        input.checked = !!c.value;
        slot.append(h("div", { class: "kit-check" }, input, name));
        continue;
      }
      let field, out = null;
      if (c.type === "range") {
        out = h("output", { for: id });
        const show = (v) => (out.textContent = c.format ? c.format(v) : String(v));
        field = h("input", { type: "range", id, min: c.min, max: c.max, step: c.step ?? 1, value: c.value });
        field.addEventListener("input", (e) => {
          show(Number(e.target.value));
          set(c.key, Number(e.target.value));
        });
        show(c.value);
      } else if (c.type === "select") {
        field = h("select", { id, onchange: (e) => set(c.key, e.target.value) });
        const opts = c.options.map(([v]) => h("option", { value: v }));
        field.append(...opts);
        field.value = c.value;
        onLang(() => opts.forEach((o, i) => (o.textContent = pick(c.options[i][1]))));
      } else if (c.type === "swatches") {
        field = h("div", { class: "kit-swatches", role: "group", id });
        const bs = c.options.map((o) =>
          h("button", { type: "button", style: `background:${o.swatch}`, onclick: () => {
            bs.forEach((b) => b.setAttribute("aria-pressed", String(b === btn(o))));
            set(c.key, o.value);
          } }),
        );
        const btn = (o) => bs[c.options.indexOf(o)];
        bs.forEach((b, i) => b.setAttribute("aria-pressed", String(c.options[i].value === c.value)));
        onLang(() => bs.forEach((b, i) => b.setAttribute("aria-label", pick(c.options[i].label))));
        field.append(...bs);
        name.removeAttribute("for");
        name.id = `${id}-name`;
        field.setAttribute("aria-labelledby", name.id);
      } else {
        field = h("input", { type: "text", id, value: c.value ?? "", oninput: (e) => set(c.key, e.target.value) });
      }
      slot.append(h("div", { class: "kit-control" }, h("span", {}, name, out), field));
    }
    onLang(() => labels.forEach(([el, text]) => (el.textContent = pick(text))));
    change(state, null);
    return state;
  }

  /** `attr="value"` pairs for the code panel, leaving out the ones at their default. */
  function attrs(pairs) {
    return pairs
      .filter(([, v, def]) => v !== def && v !== undefined && v !== null && v !== false)
      .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${String(v).replace(/"/g, "&quot;")}"`))
      .join("");
  }

  window.Kit = { bar, setLang, onLang, translate, pick, h, copyButton, copyables, codePanel, controls, attrs, get lang() { return lang; } };
  document.documentElement.lang = lang;
})();
