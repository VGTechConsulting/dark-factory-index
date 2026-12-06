#!/usr/bin/env node
/* Build the published site into dist/: one HTML file per page, with the page already rendered, so search engines
   and link previews see the content without running JavaScript. The browser then runs the same app.js over it.
   Answer pages are built too, so every link to one works, but they carry noindex and stay out of the sitemap.

   Usage: node tools/build.js [out-dir]     (default: dist)

   The pages come from assets/app.js itself: it is run here in a sandbox with no document, where it hands back its
   router instead of booting. Nothing is rendered twice in two ways. Node 18+; Playwright only for the share image
   (tools/og.js). Without it a local build skips the image with a warning; under CI it fails instead. */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { renderShareImage, WIDTH, HEIGHT } = require('./og');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'dist');
const DATA = path.join(ROOT, 'data', 'v2');
const COPY = ['assets', 'data', 'CNAME', '.nojekyll', 'LICENSE'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const readJSON = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
function replaceOnce(s, from, to) {
  const i = s.indexOf(from);
  if (i < 0 || s.indexOf(from, i + 1) >= 0) throw new Error(`index.html: expected exactly one ${JSON.stringify(from.slice(0, 60))}`);
  return s.slice(0, i) + to + s.slice(i + from.length);
}

// ---------- load the app ----------
const ctx = { console, URL, URLSearchParams };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['assets/icons.js', 'assets/app.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const app = ctx.DFI;
if (!app) throw new Error('assets/app.js did not expose DFI');

const manifest = readJSON('manifest.json');
const data = { manifest };
for (const n of ['grid', 'scenarios', 'models', 'catalog', 'rankings']) data[n] = readJSON(n + '.json');
// Every answer file, so answer pages and the quotes on item pages render here rather than load in the browser.
data.answers = {};
for (const f of Object.keys(manifest.files)) if (f.startsWith('answers/')) data.answers[f] = readJSON(f);
app.setData(data);

const cname = fs.existsSync(path.join(ROOT, 'CNAME')) ? fs.readFileSync(path.join(ROOT, 'CNAME'), 'utf8').trim() : '';
if (!cname) throw new Error('CNAME is empty: canonical URLs need the site origin');
const ORIGIN = 'https://' + cname;

// ---------- output dir ----------
if (path.dirname(OUT) !== ROOT && !OUT.startsWith(ROOT + path.sep)) throw new Error(`refusing to write outside the repository: ${OUT}`);
if (OUT === ROOT) throw new Error('refusing to build into the repository root');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of COPY) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(OUT, f), { recursive: true });
}

// ---------- share image ----------
// The URL carries the image's hash: apps cache a preview by URL, so new data gets a new picture.
let share = null;
async function buildShareImage() {
  const card = app.shareCard(ORIGIN);
  const file = path.join(OUT, 'assets', 'og.png');
  if (await renderShareImage(card, { iconDir: path.join(ROOT, 'assets', 'icons'), outFile: file })) {
    share = { url: `${ORIGIN}/assets/og.png?v=${hashOf(file)}`, alt: card.alt };
  } else if (process.env.CI) {
    throw new Error('Playwright is not installed, so the share image cannot be drawn: run npm ci, then npx playwright install --only-shell chromium');
  } else {
    console.warn('warning: no share image, because Playwright is not installed (npm install, then npx playwright install --only-shell chromium)');
  }
}

// ---------- pages ----------
// Each local stylesheet and script is linked with a hash of its contents, so a deploy that changes one is fetched at
// once and an unchanged one stays cached. The source index.html links them bare; the local server sends no-cache.
const hashOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
const shell = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  // the router builds canonical URLs on this origin when it moves between pages, 404.html included
  .replace('<html lang="en">', () => `<html lang="en" data-origin="${ORIGIN}">`)
  .replace(/(href|src)="(\/assets\/[^"?]+\.(?:css|js))(?:\?[^"]*)?"/g, (m, attr, url) => {
    const file = path.join(ROOT, url);
    if (!fs.existsSync(file)) throw new Error(`index.html links ${url}, which does not exist`);
    return `${attr}="${url}?v=${hashOf(file)}"`;
  });
const EMPTY_MAIN = '<main id="main" tabindex="-1">\n  <div class="loading">Loading data…</div>\n</main>';
const EMPTY_FOOT = '<div class="foot-in" id="foot"></div>';
const DEFAULT_DESC = /<meta name="description" content="[^"]*">/;
const footer = app.footerHtml();

// JSON-LD inside <script>: `<` is escaped so no value can close the tag.
const ldJSON = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

// Google requires a name and a description of 50 to 5000 characters; check what it needs, and that every file it
// points to is published.
function checkDataset(ld) {
  const errs = [];
  if (!ld.name) errs.push('no name');
  if (!ld.description || ld.description.length < 50 || ld.description.length > 5000) errs.push(`description is ${ld.description.length} characters`);
  if (!ld.temporalCoverage) errs.push('no temporalCoverage (no answer dates)');
  for (const d of ld.distribution) if (!fs.existsSync(path.join(OUT, new URL(d.contentUrl).pathname))) errs.push(`missing ${d.contentUrl}`);
  if (errs.length) throw new Error('Dataset markup: ' + errs.join('; '));
}

function render(urlPath, pg) {
  const title = app.docTitle(pg.title);
  const canonical = ORIGIN + (pg.canonical || urlPath);
  let html = shell;
  html = replaceOnce(html, `<title>${app.SITE}</title>`, `<title>${esc(title)}</title>`);
  if (!DEFAULT_DESC.test(html)) throw new Error('index.html: no meta description');
  html = html.replace(DEFAULT_DESC, () => [
    `<meta name="description" content="${esc(pg.description)}">`,
    ...(pg.noindex ? ['<meta name="robots" content="noindex">'] : []),
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(app.SITE)}">`,
    `<meta property="og:title" content="${esc(pg.title || app.SITE)}">`,
    `<meta property="og:description" content="${esc(pg.description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    ...(share ? [
      `<meta property="og:image" content="${esc(share.url)}">`,
      `<meta property="og:image:type" content="image/png">`,
      `<meta property="og:image:width" content="${WIDTH}">`,
      `<meta property="og:image:height" content="${HEIGHT}">`,
      `<meta property="og:image:alt" content="${esc(share.alt)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    ] : [`<meta name="twitter:card" content="summary">`]),
  ].join('\n'));
  html = replaceOnce(html, EMPTY_MAIN, `<main id="main" tabindex="-1" data-prerendered>${pg.html}</main>`);
  html = replaceOnce(html, EMPTY_FOOT, `<div class="foot-in" id="foot">${footer}</div>`);
  if (pg.dataset) html = replaceOnce(html, '</head>', `<script type="application/ld+json">${ldJSON(app.datasetLD(ORIGIN))}</script>\n</head>`);
  if (pg.nav && html.includes(`data-nav="${pg.nav}">`)) html = replaceOnce(html, `data-nav="${pg.nav}">`, `data-nav="${pg.nav}" class="on">`);
  return html;
}

function write(urlPath, html) {
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  const file = path.join(OUT, rel, 'index.html');
  if (!file.startsWith(OUT + path.sep)) throw new Error(`path escapes the output: ${urlPath}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

async function main() {
  await buildShareImage();

  const paths = app.sitePaths();
  const built = new Set();
  const pages = [];
  for (const p of paths) {
    if (built.has(p)) throw new Error(`duplicate page ${p}`);
    const pg = app.resolve(p, new URLSearchParams());
    if (pg.status === 404) throw new Error(`page in sitePaths() does not resolve: ${p}`);
    const html = render(p, pg);
    // Anything still marked as loading would reach search engines as a placeholder.
    if (/class="loading"/.test(html)) throw new Error(`page still has a loading placeholder: ${p}`);
    write(p, html);
    built.add(p);
    pages.push({ path: p, pg, html });
  }

  // Paths with no file get the plain shell, served with status 404; the router shows Not found.
  const notFound = replaceOnce(shell, '<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"');
  fs.writeFileSync(path.join(OUT, '404.html'), notFound);

  checkDataset(app.datasetLD(ORIGIN));

  // ---------- sitemap and robots ----------
  const lastmod = (manifest.generated_at || '').slice(0, 10);
  const indexed = pages.filter(({ path: p, pg }) => !pg.noindex && (!pg.canonical || pg.canonical === p));
  for (const { path: p, pg } of indexed) {
    if (pg.description.length > 160) console.warn(`warning: ${p} has a ${pg.description.length}-character description; search results cut it at about 155`);
  }
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + indexed.map(({ path: p }) => `  <url><loc>${esc(ORIGIN + p)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`).join('\n')
    + '\n</urlset>\n');
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);

  // ---------- check every internal link ----------
  // A link must land on a built page or on a file that was copied.
  const broken = new Map();
  for (const { path: from, html } of pages) {
    if (/href="#\//.test(html)) broken.set(from + ' → #/…', 1);
    for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      const raw = m[1].replace(/&amp;/g, '&');
      if (raw.startsWith('//')) continue;
      const u = new URL(raw, ORIGIN);
      if (built.has(u.pathname)) continue;
      if (fs.existsSync(path.join(OUT, decodeURIComponent(u.pathname)))) continue;
      broken.set(`${from} → ${raw}`, 1);
    }
  }
  if (broken.size) {
    console.error(`${broken.size} broken internal link(s):\n` + [...broken.keys()].slice(0, 30).join('\n'));
    process.exit(1);
  }

  const hidden = pages.length - indexed.length;
  console.log(`Built ${pages.length} pages (${hidden} kept out of search), 404.html, sitemap.xml (${indexed.length} URLs), robots.txt${share ? ' and the share image' : ''} into ${path.relative(ROOT, OUT) || '.'}/`);
}

main().catch((e) => { console.error(e); process.exit(1); });
