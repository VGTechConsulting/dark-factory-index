/* The share image: the 1200×630 card that LinkedIn, Slack, X and messengers show for a link to the site.
   tools/build.js calls this with the card's content from assets/app.js (shareCard), so it follows the data.

   It is drawn as HTML in a headless Chromium (Playwright), in the site's own type and colours. Playwright is the
   site's only dependency and is used for nothing else: `npm install`, then `npx playwright install --only-shell chromium`. */
'use strict';

const fs = require('fs');
const path = require('path');

const WIDTH = 1200;
const HEIGHT = 630;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Logos go in as data URLs, so the page needs no server. Same files and names as the site (assets/icons/<set>-<name>.svg).
function logo(key, initials, iconDir) {
  const [set, name] = String(key || '').split(':');
  const file = key && set !== 'glyph' ? path.join(iconDir, `${set}-${name}.svg`) : null;
  if (file && fs.existsSync(file)) {
    return `<img class="logo" alt="" src="data:image/svg+xml;base64,${fs.readFileSync(file).toString('base64')}">`;
  }
  return `<span class="logo gram">${esc(initials)}</span>`;
}

function cardHtml(card, iconDir) {
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300..700&family=JetBrains+Mono:wght@400..600&display=block">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; background: #fff; color: #000; overflow: hidden; }
  body { font-family: Inter, system-ui, sans-serif; padding: 56px 64px 48px; display: flex; flex-direction: column; }
  .mono { font-family: "JetBrains Mono", ui-monospace, monospace; text-transform: uppercase; }
  .top { display: flex; align-items: center; gap: 16px; font-size: 22px; padding-bottom: 26px; border-bottom: 1px dashed #c6c6c6; }
  .brand { font-weight: 600; letter-spacing: .04em; }
  .brand i { color: #e23122; font-style: normal; }
  .sep { width: 1px; height: 24px; background: #c6c6c6; }
  .sub { color: #555; letter-spacing: .12em; font-size: 19px; }
  .eyebrow { margin-top: 34px; font-size: 17px; letter-spacing: .2em; color: #555; }
  h1 { margin-top: 14px; font-size: 64px; font-weight: 300; line-height: 1.02; letter-spacing: -0.035em; }
  h1 b { font-weight: 600; }
  .stack { margin-top: auto; display: grid; grid-template-columns: repeat(${Math.max(1, card.layers.length)}, 1fr); border: 1px dashed #c6c6c6; }
  .layer { padding: 20px 22px 22px; border-left: 1px dashed #c6c6c6; min-width: 0; }
  .layer:first-child { border-left: 0; }
  .label { font-size: 14px; letter-spacing: .14em; color: #6b6b6b; }
  .pick { margin-top: 12px; min-height: 58px; display: flex; align-items: center; gap: 12px; font-size: 26px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.1; }
  /* long names wrap to a second line rather than being cut */
  .pick span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .logo { width: 34px; height: 34px; flex: none; object-fit: contain; filter: grayscale(1); }
  .gram { display: inline-flex; align-items: center; justify-content: center; background: #ededed; font-size: 14px; font-family: "JetBrains Mono", monospace; }
  .foot { margin-top: 22px; display: flex; justify-content: space-between; font-size: 15px; letter-spacing: .12em; color: #6b6b6b; }
</style></head><body>
  <div class="top mono"><span class="brand">VG<i>/</i>Tech</span><span class="sep"></span><span class="sub">Dark Factory Index</span></div>
  <div class="eyebrow mono">${esc(card.eyebrow)}</div>
  <h1>${esc(card.headline[0])}<br><b>${esc(card.headline[1])}</b></h1>
  <div class="stack">${card.layers.map((l) => `<div class="layer"><div class="label mono">${esc(l.label)}</div><div class="pick">${logo(l.icon, l.initials, iconDir)}<span>${esc(l.name)}</span></div></div>`).join('')}</div>
  <div class="foot mono"><span>The stack AI models pick</span><span>${esc(card.domain)}</span></div>
</body></html>`;
}

// Writes the PNG and returns true, or returns false when Playwright is not installed (the caller decides if that is fatal).
async function renderShareImage(card, { iconDir, outFile }) {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { return false; }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.setContent(cardHtml(card, iconDir), { waitUntil: 'networkidle', timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    await page.screenshot({ path: outFile, type: 'png' });
  } finally {
    await browser.close();
  }
  return true;
}

module.exports = { renderShareImage, WIDTH, HEIGHT };
