// Makes the Spanish page of a demo, at es/index.html, from the English one: run by demo.yml on the
// built site (node .github/es-page.mjs _site). The page's text is translated in place by kit.js;
// what this changes is what a search engine or a link preview reads before any script runs.
// Shared by the four demos (dither-moon, dither-model, dither-player, leave-a-mark): keep them the same.
//
// In index.html, each head tag with a Spanish version carries it in data-es:
//   <title data-es="…">…</title>, <meta … content="…" data-es="…">
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const site = process.argv[2];
if (!site) throw new Error("usage: node .github/es-page.mjs <built site folder>");
const file = join(site, "index.html");
const en = readFileSync(file, "utf8");

/** Replaces exactly one match, or stops the deploy: a page that changed shape must not ship half-translated. */
function once(html, find, replace, what) {
  const n = html.match(new RegExp(find.source, find.flags.includes("g") ? find.flags : find.flags + "g"))?.length ?? 0;
  if (n !== 1) throw new Error(`es-page: expected one ${what}, found ${n}`);
  return html.replace(find, replace);
}

const canonical = en.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
if (!canonical?.endsWith("/")) throw new Error("es-page: no canonical address ending in /");
const esUrl = `${canonical}es/`;

let es = en;
es = once(es, /<html lang="en">/, '<html lang="es">', '<html lang="en">');
// every relative address (styles, scripts, sounds, models, icons) still points at the site's root
es = once(es, /<meta charset="utf-8">/, '<meta charset="utf-8">\n<base href="../">', "charset");
es = once(es, /<title data-es="([^"]+)">[^<]*<\/title>/, "<title>$1</title>", "title with data-es");
const swapped = es.match(/ content="[^"]*" data-es="[^"]*"/g)?.length ?? 0;
if (swapped < 4) throw new Error(`es-page: only ${swapped} meta tags have data-es`);
es = es.replace(/ content="[^"]*" data-es="([^"]*)"/g, ' content="$1"');
es = once(es, /<link rel="canonical" href="[^"]+">/, `<link rel="canonical" href="${esUrl}">`, "canonical");
es = once(es, /<meta property="og:url" content="[^"]+">/, `<meta property="og:url" content="${esUrl}">`, "og:url");
es = once(es, /<meta property="og:locale" content="en_US">/, '<meta property="og:locale" content="es_ES">', "og:locale");

// the English page keeps its text; the Spanish is only needed in the Spanish page
const plain = en.replace(/<title data-es="[^"]*">/, "<title>").replace(/ data-es="[^"]*"/g, "");

mkdirSync(join(site, "es"), { recursive: true });
writeFileSync(join(site, "es", "index.html"), es);
writeFileSync(file, plain);
console.log(`es-page: wrote es/index.html (${swapped} meta tags in Spanish) for ${esUrl}`);
