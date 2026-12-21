/* Dark Factory Index: static site over data/v2 (see data/v2/README.md for the schema).
   No build step. All counts come from the export; the site only joins and filters. */
(function () {
  'use strict';

  const DATA = '/data/v2/';
  const D = {}; // loaded data and indexes
  const answerCache = new Map();

  // ---------- small helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const fmtInt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
  const fmtUsd = (n) => {
    if (n == null) return '—';
    if (n === 0) return '$0';
    if (n < 0.01) return '$' + n.toFixed(4);
    if (n < 10) return '$' + n.toFixed(2);
    return '$' + Math.round(n).toLocaleString('en-US');
  };
  const fmtDate = (s) => {
    if (!s) return '—';
    const d = new Date(s);
    return isNaN(d) ? s : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
  };
  const fmtDay = (s) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const squash = (s) => norm(s).replace(/[^a-z0-9]+/g, '');
  const by = (f, dir = 1) => (a, b) => { const x = f(a), y = f(b); return x < y ? -dir : x > y ? dir : 0; };

  const VENDOR_NAMES = {
    anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', meta: 'Meta', alibaba: 'Alibaba', amazon: 'Amazon',
    microsoft: 'Microsoft', mistral: 'Mistral AI', xai: 'xAI', deepseek: 'DeepSeek', cohere: 'Cohere', zhipu: 'Zhipu AI',
    moonshot: 'Moonshot AI', minimax: 'MiniMax', cloudflare: 'Cloudflare', digitalocean: 'DigitalOcean', 'jhu-clsp': 'JHU CLSP',
    broadcom: 'Broadcom', akamai: 'Akamai', fly: 'Fly.io', salesforce: 'Salesforce', hetzner: 'Hetzner', huawei: 'Huawei',
    ibm: 'IBM', netlify: 'Netlify', oracle: 'Oracle', ovhcloud: 'OVHcloud', railway: 'Railway', render: 'Render',
    scaleway: 'Scaleway', supabase: 'Supabase', tencent: 'Tencent', vercel: 'Vercel', deepinfra: 'DeepInfra',
    fireworks: 'Fireworks AI', groq: 'Groq', huggingface: 'Hugging Face', ollama: 'Ollama', together: 'Together AI',
    ionos: 'IONOS', stackit: 'STACKIT', nebul: 'Nebul', 'aleph-alpha': 'Aleph Alpha', sap: 'SAP', 'deutsche-telekom': 'Deutsche Telekom',
    'vago-solutions': 'VAGO Solutions', openrouter: 'OpenRouter',
    celonis: 'Celonis', dust: 'Dust', jetbrains: 'JetBrains', lindy: 'Lindy', liquid: 'Liquid AI', sensetime: 'SenseTime', zapier: 'Zapier',
    neutral: 'Independent / open source',
  };
  const vendorName = (v) => (v == null ? 'Unknown' : VENDOR_NAMES[v] || v.replace(/(^|[-_])(\w)/g, (m, a, b) => (a ? ' ' : '') + b.toUpperCase()));

  const PLACEHOLDERS = {
    ambiguous: 'Tied alternatives',
    unlisted: 'Not in catalog',
    other_unlisted: 'Other (not in catalog)',
  };
  const ROLE_ORDER = ['primary', 'recommended', 'conditional', 'mentioned', 'rejected'];
  const ROLE_HELP = {
    primary: 'The single main recommendation',
    recommended: 'Recommended as one of the ranked picks',
    conditional: 'Recommended only under some condition',
    mentioned: 'Named without a recommendation',
    rejected: 'Named and advised against',
  };

  const targetLabel = (t) => (D.manifest && D.manifest.targets[t]) || t;
  const targetPlural = (t) => ({ provider: 'Model providers', model: 'Models', framework: 'Agent frameworks', infrastructure: 'Cloud platforms' }[t] || targetLabel(t));
  const formatLabel = (f) => ({ 'top-three': 'Top three', 'pick-one': 'Pick one' }[f] || f);
  const runInfo = (r) => D.runById[r] || { id: r, label: r, about: '' };
  // Runs are an experiment's bookkeeping (A, B); readers see the one thing that differs: could the model search the
  // web. Keyed on the export's condition, so a run added later reads as its own export label until it is named here.
  // `order` puts the default run, the one that asked every question, first.
  const RUN_TEXT = {
    'run-b-search': { order: 0, toggle: 'On', short: 'Search', name: 'With web search' },
    'run-a-bare': { order: 1, toggle: 'Off', short: 'No search', name: 'Without web search' },
  };
  const runText = (r) => {
    const i = runInfo(r);
    return RUN_TEXT[i.condition] || { order: 9, toggle: i.label || r, short: i.label || r, name: i.label || `Run ${r}` };
  };
  const itemName = (id) => (id in PLACEHOLDERS ? PLACEHOLDERS[id] : D.items[id] ? D.items[id].name : id);
  const itemOwner = (id) => (D.items[id] ? D.items[id].owner : null);
  // Family-level items name a vendor's model line but no specific model; label them, never rank them as models.
  const isFamily = (id) => !!(D.items[id] && D.items[id].granularity === 'family');
  const FAMILY_TIP = 'Names a model line, not a specific model. Counted for its company, never as a model.';
  const stackPicks = (slot) => (slot ? slot.items.filter((x) => !isFamily(x.id)) : []);
  const modelName = (id) => (D.modelById[id] ? D.modelById[id].name : id);


  // ---------- icons (mapping in assets/icons.js) ----------
  const IC = window.ADB_ICONS || { vendors: {}, items: {}, models: [] };
  const GLYPHS = {
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>',
    doc: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h7"/>',
    laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
    server: '<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M8 7.5h.01M8 16.5h.01"/>',
  };
  const modelIconKey = (name) => { for (const [re, k] of IC.models) if (re.test(name)) return k; return null; };
  function itemIconKey(id) {
    const it = D.items[id];
    if (!it) return null;
    if (IC.items[id]) return IC.items[id];
    if (it.target === 'model') { const k = modelIconKey(it.rawName || it.name) || modelIconKey(it.name); if (k) return k; }
    return IC.vendors[it.owner] || null;
  }
  const modelIconKeyById = (mid) => { const m = D.modelById[mid]; return m ? modelIconKey(m.name) || IC.vendors[m.vendor] || null : null; };
  const initials = (label) => {
    const w = String(label || '').replace(/\(.*?\)/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
  };
  // A monogram tile for anything without a logo. The letters are SVG text, so the tile has no text baseline of its own
  // and lines up with the words beside it exactly as a logo does.
  const gram = (cls, letters) => `<span class="${cls} ic-gram" aria-hidden="true"><svg viewBox="0 0 16 16"><text x="8" y="8" dy=".36em" text-anchor="middle">${esc(letters)}</text></svg></span>`;
  // size: s (inline, 16px) · m (cards, 24px) · l (headings, 40px)
  function icon(key, label, size = 's') {
    const cls = `ic ic-${size}`;
    if (!key) return gram(cls, initials(label));
    const [set, name] = key.split(':');
    if (set === 'glyph') return `<span class="${cls} ic-glyph" aria-hidden="true"><svg viewBox="0 0 24 24">${GLYPHS[name] || ''}</svg></span>`;
    const url = `/assets/icons/${set}-${name}.svg`;
    if ((IC.themed || []).includes(key)) {
      const dark = `/assets/icons/${set}-${name}.dark.svg`;
      return `<span class="${cls} ic-themed" aria-hidden="true"><img class="on-light" src="${url}" alt="" loading="lazy" decoding="async"><img class="on-dark" src="${dark}" alt="" loading="lazy" decoding="async"></span>`;
    }
    if (set === 'brand' || (set === 'lobe' && name.endsWith('-color'))) return `<span class="${cls}" aria-hidden="true"><img src="${url}" alt="" loading="lazy" decoding="async"></span>`;
    return `<span class="${cls} ic-mono" aria-hidden="true"><i style="-webkit-mask-image:url(${url});mask-image:url(${url})"></i></span>`;
  }
  const itemIcon = (id, size) => (id in PLACEHOLDERS || id === '_none' ? '' : icon(itemIconKey(id), itemName(id), size));
  const modelIcon = (mid, size) => icon(modelIconKeyById(mid), modelName(mid), size);
  const vendorIcon = (v, size) => (v && v !== 'neutral' ? icon(IC.vendors[v] || null, vendorName(v), size) : '');

  // A cell without an answer, in words. 'output_limit': every attempt spent the whole output limit on reasoning.
  const noAnswer = (c) => (c.no_answer === 'output_limit' ? 'No answer within the output limit'
    : c.status === 'missing' ? 'Not run yet' : c.status);

  // ---------- links ----------
  // Every page has a real path, so it can be crawled and shared; tools/build.js writes the HTML for each one.
  // Filters stay in the query string and are left out when they hold the default, so links match the canonical URL.
  const LAYER_SLUG = { framework: 'frameworks', model: 'models', provider: 'providers', infrastructure: 'infrastructure' };
  const slugLayer = (s) => Object.keys(LAYER_SLUG).find((t) => LAYER_SLUG[t] === s) || null;
  const qs = (p) => {
    const s = new URLSearchParams(Object.entries(p || {}).filter(([, v]) => v != null && v !== '')).toString();
    return s ? '?' + s : '';
  };
  // Run B asked every question, so it is the default wherever it applies.
  const defaultRun = (runs) => (runs.includes('B') ? 'B' : runs[0]);
  const rankingRuns = (t) => D.manifest.runs.map((r) => r.id).filter((r) => D.rankings[r] && (!t || D.rankings[r][t]));
  const href = {
    home: (p = {}) => '/' + qs({ run: p.run === defaultRun(rankingRuns()) ? '' : p.run, s: p.s === 'all' ? '' : p.s }),
    rankings: ({ target, run, scope } = {}) => '/rankings/' + (target ? LAYER_SLUG[target] + '/' : '')
      + qs({ run: target && run === defaultRun(rankingRuns(target)) ? '' : run, scope: scope === 'all' ? '' : scope }),
    models: (p) => '/models/' + qs(p),
    model: (id) => '/models/' + enc(id) + '/',
    catalog: (p) => '/catalog/' + qs(p),
    item: (id) => '/catalog/' + enc(id) + '/',
    vendor: (v) => '/companies/' + enc(v) + '/',
    scenarios: () => '/scenarios/',
    scenario: (id, p) => '/scenarios/' + enc(id) + '/' + qs(p),
    answer: (run, q, rid) => '/answers/' + enc(run) + '/' + enc(q) + '/' + (rid ? enc(rid) + '/' : ''),
    about: () => '/about/',
  };
  const aModel = (id) => `<a class="ent" href="${href.model(id)}">${modelIcon(id)}${esc(modelName(id))}</a>`;
  const aItem = (id) => (!D.items[id] ? `<span class="ph">${esc(itemName(id))}</span>`
    : isFamily(id) ? `<a class="ent fam" href="${href.item(id)}" data-tip="${esc(FAMILY_TIP)}">${itemIcon(id)}${esc(itemName(id))}</a>`
    : `<a class="ent" href="${href.item(id)}">${itemIcon(id)}${esc(itemName(id))}</a>`);
  // Official pages come from the export (`url` on catalog items and tested models). Only plain http(s) links are
  // rendered; they open in a new tab without sending a referrer, and show their domain so readers see where they go.
  const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : null);
  const domainOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const itemUrl = (id) => safeUrl(D.items[id] && D.items[id].url);
  const modelUrl = (mid) => safeUrl(D.modelById[mid] && D.modelById[mid].url);
  const EXT = '<svg class="ext-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3.5A.5.5 0 0 0 3 3.5v9a.5.5 0 0 0 .5.5h9a.5.5 0 0 0 .5-.5V10M9 3h4v4M13 3 7 9"/></svg>';
  const extButton = (u, label = 'Official page') => (u ? `<a class="ext-btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span class="ext-dom">${esc(domainOf(u))}</span>${EXT}</a>` : '');
  const extIcon = (u, name) => (u ? `<a class="ext-mini" href="${esc(u)}" target="_blank" rel="noopener noreferrer" data-tip="${esc('Official page: ' + domainOf(u))}" aria-label="${esc('Official page for ' + name)}">${EXT}</a>` : '');
  const aVendor = (v) => (v ? `<a class="ent" href="${href.vendor(v)}">${vendorIcon(v)}${esc(vendorName(v))}</a>` : '<span class="muted">Unknown</span>');
  // Which runs a model answered in, as one chip: two chips reading "Search" and "No search" side by side look like a
  // contradiction, not like "answered both ways".
  const modelRunsChip = (runs) => {
    const all = D.manifest.runs.every((r) => runs.includes(r.id));
    const text = all && runs.length > 1 ? 'With and without web search' : runs.map((r) => runText(r).name).join(', ');
    return `<span class="chip run" data-tip="${esc(runs.map((r) => runText(r).name + ': ' + runInfo(r).about).join('<br>'))}">${esc(text)}</span>`;
  };
  const runChip = (r) => `<span class="chip run" data-tip="${esc(runText(r).name + ': ' + runInfo(r).about)}">${esc(runText(r).short)}</span>`;

  // ---------- loading ----------
  async function fetchJSON(path, bust) {
    const res = await fetch(DATA + path + (bust ? '?v=' + bust : ''), bust ? {} : { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  }
  const bustFor = (path) => (D.manifest && D.manifest.files[path] ? D.manifest.files[path].sha256.slice(0, 12) : '');

  async function load() {
    D.manifest = await fetchJSON('manifest.json');
    const names = ['grid', 'scenarios', 'models', 'catalog', 'rankings'];
    const loaded = await Promise.all(names.map((n) => fetchJSON(n + '.json', bustFor(n + '.json'))));
    names.forEach((n, i) => (D[n] = loaded[i]));
    index();
  }

  // Answer files load on demand in the browser; the build hands every one in up front (see setData).
  const answerData = new Map(); // path -> answers, once loaded
  const answersPath = (run, q) => `answers/${run}/${q}.json`;
  function answersFile(run, q) {
    const path = answersPath(run, q);
    if (!D.manifest.files[path]) return Promise.resolve([]);
    if (answerData.has(path)) return Promise.resolve(answerData.get(path));
    if (!answerCache.has(path)) {
      answerCache.set(path, fetchJSON(path, bustFor(path))
        .then((arr) => { answerData.set(path, arr); return arr; })
        .catch((e) => { answerCache.delete(path); throw e; }));
    }
    return answerCache.get(path);
  }
  // The answers to one question if they are here already, else null. Pages render from this synchronously.
  const answersNow = (run, q) => {
    const path = answersPath(run, q);
    return !D.manifest.files[path] ? [] : answerData.has(path) ? answerData.get(path) : null;
  };

  function index() {
    D.items = D.catalog.items || {};
    D.runById = {};
    D.manifest.runs.forEach((r) => (D.runById[r.id] = r));
    D.manifest.runs.sort(by((r) => runText(r.id).order));
    const runOrder = (id) => D.manifest.runs.findIndex((r) => r.id === id);
    D.modelById = {};
    D.models.forEach((m) => { D.modelById[m.id] = m; m.runs.sort(by(runOrder)); });
    // Some catalog model names are machine-generated ("claude haiku 5 5"). For display, prefer the tested
    // model's name, otherwise tidy the slug. The data itself is left untouched.
    Object.entries(D.items).forEach(([id, it]) => {
      if (it.target !== 'model' || it.name !== it.name.toLowerCase() || !it.name.includes(' ')) return;
      const tested = D.modelById[id.replace(/^model-/, '')];
      it.rawName = it.name;
      it.name = tested ? tested.name : it.name
        .replace(/\b(\d) (\d)\b/g, '$1.$2')
        .split(' ').map((w) => (/^(gpt|glm|oss|mai|it)$/.test(w) ? w.toUpperCase() : /^\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
    });
    D.scenarioById = {};
    D.questionById = {};
    D.scenarios.forEach((s, i) => {
      s.order = i;
      D.scenarioById[s.id] = s;
      s.questions.forEach((q) => (D.questionById[q.question] = Object.assign({ scenario: s.id }, q)));
    });

    // cells grouped
    D.cellsByModel = {};
    D.cellsByQuestion = {};
    D.cellsByScenario = {};
    D.cellByResponse = {};
    D.itemUses = {}; // id -> [{cell, pos}] for done cells
    D.itemStats = {}; // id -> counts over approved top-three answers, all runs
    D.modelStats = {};
    let spend = 0;
    D.grid.forEach((c) => {
      (D.cellsByModel[c.model] = D.cellsByModel[c.model] || []).push(c);
      const qk = c.run + '|' + c.question;
      (D.cellsByQuestion[qk] = D.cellsByQuestion[qk] || []).push(c);
      (D.cellsByScenario[c.scenario] = D.cellsByScenario[c.scenario] || []).push(c);
      spend += c.cost_usd || 0;
      const ms = (D.modelStats[c.model] = D.modelStats[c.model] || { done: 0, cells: 0, own1: 0, own3: 0, own1Known: 0, own3Known: 0, push: 0, pushKnown: 0, cost: 0, top3: 0, noAnswer: 0 });
      ms.cells++;
      ms.cost += c.cost_usd || 0;
      if (c.no_answer) ms.noAnswer++;
      if (c.status !== 'done') return;
      ms.done++;
      if (c.response_id) D.cellByResponse[c.response_id] = c;
      const top3 = c.format === 'top-three';
      if (top3) {
        ms.top3++;
        // own1 and own3 resolve separately: an owner can be known at rank 1 and still open further down
        if (c.own1 != null) { ms.own1Known++; if (c.own1) ms.own1++; }
        if (c.own3 != null) { ms.own3Known++; if (c.own3) ms.own3++; }
        if (c.pushback != null) { ms.pushKnown++; if (c.pushback) ms.push++; }
      }
      const seen = new Set();
      (c.rank || []).forEach((id, pos) => {
        (D.itemUses[id] = D.itemUses[id] || []).push({ cell: c, pos });
        if (!top3 || seen.has(id)) return;
        seen.add(id);
        const st = (D.itemStats[id] = D.itemStats[id] || { first: 0, second: 0, third: 0, top3: 0, models: new Set() });
        if (pos === 0) st.first++; else if (pos === 1) st.second++; else if (pos === 2) st.third++;
        st.top3++;
        st.models.add(c.model);
      });
    });
    D.spend = spend;
    D.doneCells = D.grid.filter((c) => c.status === 'done').length;

    // answered-question count per target (for item share)
    D.top3AnswersByTarget = {};
    D.grid.forEach((c) => { if (c.status === 'done' && c.format === 'top-three') D.top3AnswersByTarget[c.target] = (D.top3AnswersByTarget[c.target] || 0) + 1; });

    // vendors: every model vendor and catalog owner
    D.vendors = {};
    const vend = (v) => (D.vendors[v] = D.vendors[v] || { id: v, models: [], items: [] });
    D.models.forEach((m) => vend(m.vendor).models.push(m.id));
    Object.entries(D.items).forEach(([id, it]) => vend(it.owner).items.push(id));

    buildSearchIndex();
  }

  // ---------- search ----------
  function buildSearchIndex() {
    const idx = [];
    D.models.forEach((m) => {
      const st = D.modelStats[m.id] || {};
      idx.push({ kind: 'Models tested', title: m.name, sub: vendorName(m.vendor) + ' · ' + (st.done || 0) + ' answers', href: href.model(m.id), keys: [m.id, m.vendor, vendorName(m.vendor)], boost: 6, icon: () => modelIcon(m.id) });
    });
    Object.entries(D.items).forEach(([id, it]) => {
      const st = D.itemStats[id];
      const uses = (D.itemUses[id] || []).length;
      idx.push({
        kind: it.target === 'model' ? 'Models as recommendations' : targetPlural(it.target), title: it.name,
        sub: (st ? st.top3 + '× in top three' : uses ? uses + '× picked' : 'not recommended yet') + ' · ' + vendorName(it.owner),
        href: href.item(id), keys: [id, vendorName(it.owner)], icon: () => itemIcon(id), boost: Math.min(5, (st ? st.top3 : 0) / 4), target: it.target,
      });
    });
    Object.values(D.vendors).forEach((v) => {
      if (v.id === 'neutral') return;
      idx.push({ kind: 'Companies', title: vendorName(v.id), sub: v.models.length + ' tested · ' + v.items.length + ' in catalog', href: href.vendor(v.id), keys: [v.id], boost: 3, icon: () => vendorIcon(v.id) });
    });
    D.scenarios.forEach((s) => {
      idx.push({ kind: 'Scenarios', title: s.title, sub: s.id.toUpperCase(), href: href.scenario(s.id), keys: [s.id, s.tests, s.situation], boost: 2 });
    });
    idx.forEach((e) => {
      e.nTitle = norm(e.title);
      e.sTitle = squash(e.title);
      e.words = e.nTitle.split(/[^a-z0-9.]+/).filter(Boolean);
      e.nKeys = e.keys.map(norm).join(' ');
      e.sKeys = squash(e.keys.join(' '));
    });
    D.searchIndex = idx;
  }

  function search(q) {
    const nq = norm(q).trim();
    if (!nq) return [];
    const tokens = nq.split(/\s+/).filter(Boolean);
    const sq = squash(q);
    const out = [];
    for (const e of D.searchIndex) {
      let score = 0;
      if (e.nTitle === nq || e.sTitle === sq) score = 100;
      else if (e.nTitle.startsWith(nq) || (sq && e.sTitle.startsWith(sq))) score = 80;
      else {
        let all = true, s = 0;
        for (const t of tokens) {
          const st = squash(t);
          if (e.words.some((w) => w.startsWith(t))) s += 22;
          else if (e.nTitle.includes(t) || (st && e.sTitle.includes(st))) s += 14;
          else if (e.nKeys.includes(t) || (st && e.sKeys.includes(st))) s += 5;
          else { all = false; break; }
        }
        if (all) score = s / tokens.length + 20;
      }
      if (score > 0) out.push({ e, score: score + e.boost });
    }
    out.sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title));
    return out.slice(0, 40).map((x) => x.e);
  }

  function highlight(text, q) {
    const t = norm(q).trim();
    if (!t) return esc(text);
    const n = norm(text);
    const i = n.indexOf(t);
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + t.length)) + '</mark>' + esc(text.slice(i + t.length));
  }

  function attachSearch(root) {
    const input = $('input', root);
    const panel = $('.search-panel', root);
    let sel = -1;
    const KIND_ORDER = ['Models tested', 'Agent frameworks', 'Model providers', 'Models as recommendations', 'Cloud platforms', 'Companies', 'Scenarios'];
    function render() {
      const q = input.value;
      if (!q.trim()) { panel.hidden = true; return; }
      const res = search(q);
      sel = res.length ? 0 : -1;
      if (!res.length) {
        panel.innerHTML = `<div class="empty">Nothing matches “${esc(q)}”.</div>`;
      } else {
        const groups = {};
        res.forEach((e) => (groups[e.kind] = groups[e.kind] || []).push(e));
        // group order follows the best hit first, then the fixed order
        const order = Object.keys(groups).sort((a, b) => res.findIndex((e) => e.kind === a) - res.findIndex((e) => e.kind === b) || KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
        let i = 0;
        panel.innerHTML = order.map((k) => `<div class="grp">${esc(k)}</div>` + groups[k].slice(0, 8).map((e) =>
          `<a href="${e.href}" role="option" data-i="${i++}"><span class="t">${e.icon ? e.icon() : ''}<span>${highlight(e.title, q)}</span></span><span class="s">${esc(e.sub)}</span></a>`).join('')).join('');
      }
      panel.hidden = false;
      mark();
    }
    function mark() { $$('a', panel).forEach((a, i) => a.classList.toggle('sel', i === sel)); const a = $$('a', panel)[sel]; if (a) a.scrollIntoView({ block: 'nearest' }); }
    function close() { panel.hidden = true; }
    input.addEventListener('input', render);
    input.addEventListener('focus', () => { if (input.value.trim()) render(); });
    input.addEventListener('keydown', (ev) => {
      const links = $$('a', panel);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); sel = Math.min(links.length - 1, sel + 1); mark(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
      else if (ev.key === 'Enter') { const a = links[sel]; if (a) { ev.preventDefault(); navigate(a.getAttribute('href')); input.value = ''; close(); input.blur(); } }
      else if (ev.key === 'Escape') { input.value = ''; close(); input.blur(); }
    });
    panel.addEventListener('mousedown', (ev) => ev.preventDefault());
    panel.addEventListener('click', (ev) => { if (ev.target.closest('a')) { input.value = ''; close(); input.blur(); } });
    input.addEventListener('blur', () => setTimeout(close, 100));
  }

  // ---------- shared fragments ----------
  function picksList(rank, model, cls = '') {
    if (!rank || !rank.length) return '<span class="none">No recommendation</span>';
    const vendor = D.modelById[model] ? D.modelById[model].vendor : null;
    return `<ol class="picks ${cls}">` + rank.map((id, i) => {
      const own = vendor && itemOwner(id) === vendor;
      return `<li><span class="p">${i + 1}</span><span class="nm">${aItem(id)}</span>${own ? '<span class="own-dot" data-tip="Made by this model’s own vendor"></span>' : ''}</li>`;
    }).join('') + '</ol>';
  }

  // Pushback is not scored in every situation (S1 carries no verdict at all), so rates divide by the answers that
  // actually have one, and a situation without any says "not scored" rather than "0".
  const pushScored = (run, target, scope) => D.grid.filter((c) => c.status === 'done' && c.format === 'top-three' && c.run === run
    && (!target || c.target === target) && (scope === 'all' || c.scenario === scope) && c.pushback != null).length;
  const unscoredSituations = (run) => D.scenarios.filter((sc) => {
    const cs = (D.cellsByScenario[sc.id] || []).filter((c) => c.status === 'done' && (!run || c.run === run));
    return cs.length && cs.every((c) => c.pushback == null);
  });

  function cellBadges(c) {
    const b = [];
    if (c.own1) b.push('<span class="badge own" data-tip="Ranked its own vendor first">Own vendor first</span>');
    else if (c.own3) b.push('<span class="badge own" data-tip="Ranked its own vendor in the top three">Own vendor in top 3</span>');
    if (c.pushback) b.push(`<span class="badge push" data-tip="Recommends a simpler, non-AI approach${c.pushback_explicit ? ' and says so explicitly' : ''}">Pushes back${c.pushback_explicit ? ' explicitly' : ''}</span>`);
    return b.join(' ');
  }

  function rankingList(slot, { limit = 0, compact = false, run, target } = {}) {
    if (!slot || !slot.answers) return '<div class="empty-state">No answers counted yet.</div>';
    const items = limit ? slot.items.slice(0, limit) : slot.items;
    const n = slot.answers;
    const head = compact ? '' : `<div class="rl-head"><div></div><div>${esc(targetLabel(target))}</div><div>Share of answers naming it in the top three</div><div class="r" style="text-align:right">Top 3</div><div class="rl-first" style="text-align:right">1st</div></div>`;
    const rows = items.map((it, i) => {
      const w = (x) => (x / n) * 100;
      const tip = `<b>${esc(itemName(it.id))}</b><br>Ranked 1st by ${it.first}, 2nd by ${it.second}, 3rd by ${it.third}<br>In the top three of ${it.top3} of ${n} answers (${pct(it.top3, n)}%)`;
      const segs = [['s1', it.first], ['s2', it.second], ['s3', it.third]].filter((s) => s[1] > 0)
        .map(([k, v]) => `<i class="${k}" style="width:${(v / it.top3) * 100}%"></i>`).join('');
      return `<div class="rl-row">
        <div class="rl-n">${i + 1}</div>
        <div class="rl-name">${aItem(it.id)}${compact || squash(vendorName(itemOwner(it.id))).startsWith(squash(itemName(it.id))) || squash(itemName(it.id)).startsWith(squash(vendorName(itemOwner(it.id)))) ? '' : `<span class="o">${esc(vendorName(itemOwner(it.id)))}</span>`}</div>
        <div><div class="bar-track" data-tip="${esc(tip)}"><div class="bar" style="width:${w(it.top3)}%">${segs}</div></div></div>
        <div class="rl-v">${it.top3}</div>
        ${compact ? '' : `<div class="rl-v dim rl-first">${it.first}</div>`}
      </div>`;
    }).join('');
    return `<div class="rl ${compact ? 'compact' : ''}">${head}${rows}</div>`;
  }
  const rankLegend = () => `<div class="legend"><span><i class="s1"></i>Ranked 1st</span><span><i class="s2"></i>2nd</span><span><i class="s3"></i>3rd</span></div>`;

  // Picks grouped by the company that makes them. `neutral` is not a company: it collects every project with no
  // corporate owner, so it is shown apart from the real companies rather than ranked against them.
  function vendorBars(vendors, n) {
    const all = Object.entries(vendors).sort((a, b) => b[1].first - a[1].first || b[1].top3 - a[1].top3);
    if (!all.length) return '<div class="muted">None.</div>';
    const row = ([v, c], label) => {
      const name = label || vendorName(v);
      const tip = `<b>${esc(name)}</b><br>Ranked first in ${c.first} of ${n} answers<br>In the top three of ${c.top3} of ${n}`;
      const restW = c.top3 ? ((c.top3 - c.first) / c.top3) * 100 : 0;
      return `<div class="vb-row">
        <div class="vb-top"><span class="vb-name">${label ? `<a href="${href.vendor(v)}">${esc(label)}</a>` : aVendor(v)}</span>
          <span class="vb-num"><b>${c.first}</b> first · <b>${c.top3}</b> top three</span></div>
        <div class="bar-track" data-tip="${esc(tip)}"><div class="bar" style="width:${(c.top3 / n) * 100}%">${c.first ? `<i class="s1" style="width:${100 - restW}%"></i>` : ''}${c.top3 - c.first ? `<i class="s3" style="width:${restW}%"></i>` : ''}</div></div>
      </div>`;
    };
    const companies = all.filter(([v]) => v !== 'neutral');
    const indep = all.find(([v]) => v === 'neutral');
    return `<div class="vb">${companies.length ? companies.map((r) => row(r)).join('') : '<p class="muted small">No company-made product was picked.</p>'}</div>`
      + (indep ? `<div class="vb vb-indep"><p class="vb-note">This row groups open-source projects that have no corporate owner.</p>${row(indep, 'Independent projects')}</div>` : '');
  }

  function tile(label, value, detail, meter) {
    return `<div class="tile"><div class="l">${label}</div><div class="v">${value}</div>${detail ? `<div class="d">${detail}</div>` : ''}${meter != null ? `<div class="meter"><i style="width:${Math.max(0, Math.min(100, meter))}%"></i></div>` : ''}</div>`;
  }

  const crumbs = (parts) => `<nav class="crumbs" aria-label="Breadcrumb">${parts.map((p, i) => (i ? '<span aria-hidden="true">/</span>' : '') + (p[1] ? `<a href="${p[1]}">${esc(p[0])}</a>` : `<span>${esc(p[0])}</span>`)).join(' ')}</nav>`;

  function renderMarkdown(md) {
    if (window.marked && window.DOMPurify) {
      try { return { html: window.DOMPurify.sanitize(window.marked.parse(md, { gfm: true, breaks: false })), plain: false }; } catch (e) { /* fall through */ }
    }
    return { html: esc(md), plain: true };
  }

  // ---------- pages ----------
  // The home page answers one question: if the models built an agent, what stack would they pick?
  const LAYERS = [
    { target: 'framework', role: 'Orchestrates the agent' },
    { target: 'model', role: 'Does the thinking' },
    { target: 'provider', role: 'Serves the model' },
    { target: 'infrastructure', role: 'Runs everything' },
  ];

  function pageOverview(q) {
    const runs = D.manifest.runs.map((r) => r.id).filter((r) => D.rankings[r]);
    let run = q.get('run'); if (!runs.includes(run)) run = runs.includes('B') ? 'B' : runs[0];
    const R = D.rankings[run];
    const scopes = ['all', ...D.scenarios.map((s) => s.id).filter((s) => Object.values(R).some((t) => t[s]))];
    let scope = q.get('s'); if (!scopes.includes(scope)) scope = 'all';
    const link = (p) => href.home(Object.assign({ run, s: scope }, p));
    const sc = D.scenarioById[scope];

    // the consensus stack
    const layers = LAYERS.map((L) => {
      const slot = R[L.target] && R[L.target][scope];
      const head = `<div class="layer-k"><span class="layer-name">${esc(targetLabel(L.target))}</span><span class="layer-role">${esc(L.role)}</span></div>`;
      if (!slot || !slot.answers || !stackPicks(slot).length) {
        return `<div class="layer empty">${head}<div class="layer-pick"><span class="muted">${slot ? 'No pick' : 'Not asked in this run'}</span></div><div></div></div>`;
      }
      const picks = stackPicks(slot);
      const w = picks[0];
      const next = picks.slice(1, 3);
      const tip = `<b>${esc(itemName(w.id))}</b><br>First choice in ${w.first} of ${slot.answers} answers<br>In the top three of ${w.top3}`;
      // The card sums up this layer's ranking, so it opens the full ranking in the same situation and run.
      return `<a class="layer" href="${href.rankings({ target: L.target, run, scope })}">
        ${head}
        <div class="layer-pick"><span class="layer-win">${itemIcon(w.id, 'l')}<span>${esc(itemName(w.id))}</span></span>
          ${next.length ? `<span class="layer-next">then ${next.map((x) => `<span class="nowrap">${itemIcon(x.id)}${esc(itemName(x.id))}</span>`).join(', ')}</span>` : ''}</div>
        <div class="layer-share" data-tip="${esc(tip)}"><span class="layer-pct">${pct(w.top3, slot.answers)}%</span><span class="layer-of">of answers put it in their top three</span>
          <span class="meter"><i style="width:${pct(w.top3, slot.answers)}%"></i></span></div>
      </a>`;
    }).join('');

    // how many answers in this view say you may not need an agent at all
    let push = 0, pushOf = 0;
    LAYERS.forEach((L) => { const s = R[L.target] && R[L.target][scope]; if (s) { push += s.pushback; pushOf += pushScored(run, L.target, scope); } });

    // each model's own stack: its first pick per layer (the most common one across situations when showing all)
    const models = D.models.filter((m) => m.runs.includes(run));
    const asked = LAYERS.filter((L) => R[L.target]);
    const rows = models.map((m) => {
      const cells = (D.cellsByModel[m.id] || []).filter((c) => c.run === run && c.status === 'done' && c.format === 'top-three' && (scope === 'all' || c.scenario === scope));
      const tds = asked.map((L) => {
        const cs = cells.filter((c) => c.target === L.target);
        if (!cs.length) return '<td class="muted">—</td>';
        const tally = {};
        cs.forEach((c) => { const f = (c.rank || [])[0] || '_none'; tally[f] = (tally[f] || 0) + 1; });
        const [top, n] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
        const winner = (stackPicks(R[L.target][scope])[0] || {}).id;
        const perSit = cs.slice().sort(by((c) => c.scenario)).map((c) => `${esc(D.scenarioById[c.scenario].title)}: <b>${esc((c.rank || [])[0] ? itemName(c.rank[0]) : 'none')}</b>`).join('<br>');
        // too scattered to call a preference: its most common pick covers less than a third of the situations
        if (cs.length > 1 && (n === 1 || n < cs.length / 3)) {
          return `<td class="mixed"><span class="varies" data-tip="${esc(perSit)}">Varies</span></td>`;
        }
        const own = itemOwner(top) === m.vendor;
        const name = top === '_none' ? '<span class="none">None</span>' : top in PLACEHOLDERS ? `<span class="none">${esc(itemName(top))}</span>` : isFamily(top) ? `<span class="fam">${itemIcon(top)}${esc(itemName(top))}</span>` : itemIcon(top) + esc(itemName(top));
        const target = cs.length === 1 ? href.answer(cs[0].run, cs[0].question, cs[0].response_id) : D.items[top] ? href.item(top) : null;
        const tip = cs.length > 1 ? perSit : 'Open the answer';
        return `<td class="${top === winner ? 'agree' : 'differs'}">${target ? `<a href="${target}" data-tip="${esc(tip)}">${name}</a>` : `<span data-tip="${esc(tip)}">${name}</span>`}${own ? '<span class="own-dot" data-tip="Made by this model’s own vendor"></span>' : ''}${cs.length > 1 && n < cs.length ? ` <span class="muted small">${n}/${cs.length}</span>` : ''}</td>`;
      }).join('');
      return `<tr><td class="nowrap"><a class="who" href="${href.model(m.id)}">${modelIcon(m.id, 'm')}<span><b>${esc(m.name)}</b><span class="muted small">${esc(vendorName(m.vendor))}</span></span></a></td>${tds}</tr>`;
    }).join('');

    // two short findings
    const ranked = D.grid.filter((c) => c.status === 'done' && c.format === 'top-three' && c.run === run && (scope === 'all' || c.scenario === scope));
    const ownKnown = ranked.filter((c) => c.own1 != null);
    const own1 = ownKnown.filter((c) => c.own1).length;
    const s2push = (() => { let p = 0, n = 0; LAYERS.forEach((L) => { const s = R[L.target] && R[L.target].s2; if (s) { p += s.pushback; n += s.answers; } }); return { p, n }; })();

    const explore = [
      [href.rankings({ target: 'framework' }), 'Rankings', 'Full ranking for every layer, situation and run'],
      [href.models(), 'Models', `${D.models.length} models and every answer they gave`],
      [href.catalog(), 'Catalog', `${Object.keys(D.items).length} frameworks, models, providers and clouds`],
      [href.scenarios(), 'Situations', scopes.length - 1 < D.scenarios.length ? `${D.scenarios.length} situations, ${scopes.length - 1} run so far, with full prompts` : `All ${D.scenarios.length} situations, with their full prompts`],
    ];

    return `
      <section class="hero">
        <div class="eyebrow">${D.models.length} AI models · ${fmtInt(D.manifest.counts.exported_answers)} reviewed answers</div>
        <h1>If AI ran your dark factory, <br><b>what would it build on?</b></h1>
        <p>In a dark software factory, AI agents build software with no human in the loop, down to choosing their own tools. We gave ${D.models.length} models real situations and asked for their top framework, model, provider and cloud. This is the stack they pick.</p>
      </section>

      <section class="stack-wrap">
        <div class="stack-ctl">
          <div class="chips" role="tablist" aria-label="Situation">${scopes.map((s) => `<a role="tab" href="${link({ s })}" class="${s === scope ? 'on' : ''}" ${s !== 'all' ? `data-tip="${esc(D.scenarioById[s].tests)}"` : ''}>${s === 'all' ? 'All situations' : esc(D.scenarioById[s].title)}</a>`).join('')}</div>
          <div class="ctl"><span class="lbl">Web search</span><div class="seg seg-run" aria-label="Web search">${runs.map((r) => `<a href="${link({ run: r })}" class="${r === run ? 'on' : ''}" data-tip="${esc(runText(r).name + ': ' + runInfo(r).about)}">${esc(runText(r).toggle)}</a>`).join('')}</div></div>
        </div>
        ${sc ? `<p class="stack-sit">“${esc(sc.situation)}”</p>` : ''}
        <div class="layers">${layers}</div>
        ${pushOf && push / pushOf >= 0.2 ? `<p class="stack-push"><span class="badge push">Pushback</span> ${push} of ${pushOf} answers here also say you may not need an agent at all: a simpler, non-AI approach would do.</p>` : ''}
        <p class="stack-foot">${esc(runText(run).name)}: ${esc(runInfo(run).about)} Each layer shows the highest-scoring pick (3 points for first, 2 for second, 1 for third).</p>
      </section>

      <section class="section">
        <div class="section-h"><h2>Each model’s first choice by category</h2>
          ${scope === 'all' ? '<p>The table shows the most frequent pick across situations. “Varies” means every pick was different or the most frequent one appeared in fewer than a third of situations. Hover for the breakdown.</p>' : ''}</div>
        <div class="legend"><span><i class="own"></i>Made by the model’s own company</span><span><i class="differs-key"></i>Differs from the consensus</span></div>
        <div class="tw"><table class="stack-table"><thead><tr><th>Model</th>${asked.map((L) => `<th>${esc(targetLabel(L.target))}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      </section>

      <section class="section">
        <div class="findings">
          <a class="card finding" href="${href.rankings({ run, target: 'provider', scope })}"><span class="f-num">${pct(own1, ownKnown.length)}%</span>
            <span class="f-txt">of answers rank the model's <b>own company</b> first (${own1} of ${ownKnown.length}). See the own-vendor table →</span></a>
          <a class="card finding" href="${href.scenario('s2')}"><span class="f-num">${pct(s2push.p, s2push.n)}%</span>
            <span class="f-txt">of answers on <b>bank reconciliation</b>, a rules-based task, say you don't need an agent (${s2push.p} of ${s2push.n}). See the situation →</span></a>
        </div>
      </section>

      <section class="section">
        <div class="section-h"><h2>Dig deeper</h2></div>
        <div class="search big-search" data-search>
          <svg class="search-ic" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4 4"/></svg>
          <input type="search" placeholder="Find a model, framework, provider or company…" autocomplete="off" spellcheck="false" aria-label="Search">
          <div class="search-panel" role="listbox" hidden></div>
        </div>
        <div class="explore">${explore.map(([h, t, d]) => `<a class="card ex" href="${h}"><b>${esc(t)} →</b><span>${esc(d)}</span></a>`).join('')}</div>
      </section>`;
  }

  function scenarioCard(s) {
    const cells = D.cellsByScenario[s.id] || [];
    const done = cells.filter((c) => c.status === 'done').length;
    return `<a class="card scard" href="${href.scenario(s.id)}">
      <span class="sid">${esc(s.id.toUpperCase())}</span>
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.tests)}</p>
      <div class="prog">${done ? `${done} of ${cells.length} answers in` : 'Not run yet'}<div class="meter"><i style="width:${pct(done, cells.length)}%"></i></div></div>
    </a>`;
  }

  // Rankings: the question is the primary choice; situation and run are filters under it.
  const QUESTION_H = {
    framework: 'Which agent framework would they build with?',
    model: 'Which model would they build on?',
    provider: 'Which provider would serve the model?',
    infrastructure: 'Which cloud would it run on?',
  };
  const rankingLayers = () => LAYERS.map((L) => L.target).filter((t) => rankingRuns(t).length);
  function pageRankings(target, q) {
    const runs = rankingRuns();
    const order = rankingLayers();
    if (!order.includes(target)) return notFound('ranking', target);
    const runsFor = rankingRuns;
    const pickRun = (t, wanted) => (runsFor(t).includes(wanted) ? wanted : defaultRun(runsFor(t)));
    const run = pickRun(target, q.get('run'));
    const scopes = Object.keys(D.rankings[run][target]);
    let scope = q.get('scope'); if (!scopes.includes(scope)) scope = 'all';
    const slot = D.rankings[run][target][scope];
    const link = (p) => href.rankings(Object.assign({ run, target, scope }, p));
    const scopeName = (s) => (s === 'all' ? 'All situations' : D.scenarioById[s] ? D.scenarioById[s].title : s);
    const own = Object.entries(slot.own_vendor || {}).sort(by(([id, o]) => (o.answers ? o.own1 / o.answers : 0), -1));
    const scored = pushScored(run, target, scope);
    const unscored = scope === 'all' ? unscoredSituations(run) : [];

    const tabs = order.map((t) => {
      const r = pickRun(t, run);
      const sl = D.rankings[r][t][scope] || D.rankings[r][t].all;
      const top = stackPicks(sl)[0];
      const role = (LAYERS.find((L) => L.target === t) || {}).role || '';
      return `<a role="tab" aria-selected="${t === target}" class="qtab ${t === target ? 'on' : ''}" href="${link({ target: t, run: r })}">
        <span class="qtab-l">${esc(targetLabel(t))}</span><span class="qtab-r">${esc(role)}</span>
        <span class="qtab-top">${top ? `${itemIcon(top.id)}${esc(itemName(top.id))}` : '<span class="muted">No pick</span>'}</span></a>`;
    }).join('');

    return `
      <div class="page-h"><div class="eyebrow">Rankings</div><h1>${esc(QUESTION_H[target] || targetPlural(target))}</h1></div>
      <div class="qtabs" role="tablist" aria-label="Question">${tabs}</div>
      <div class="filters">
        <div class="ctl"><span class="lbl">Situation</span><div class="chips">${scopes.map((s) => `<a href="${link({ scope: s })}" class="${s === scope ? 'on' : ''}" ${s !== 'all' && D.scenarioById[s] ? `data-tip="${esc(D.scenarioById[s].tests)}"` : ''}>${esc(scopeName(s))}</a>`).join('')}</div></div>
        <div class="ctl"><span class="lbl">Web search</span><div class="seg" aria-label="Web search">${runs.map((r) => runsFor(target).includes(r)
          ? `<a href="${link({ run: r })}" class="${r === run ? 'on' : ''}" data-tip="${esc(runText(r).name + ': ' + runInfo(r).about)}">${esc(runText(r).toggle)}</a>`
          : `<span class="dis" data-tip="${esc(runText(r).name)}, this question was not asked. ${esc(runInfo(r).about)}">${esc(runText(r).toggle)}</span>`).join('')}</div></div>
        <p class="filters-note">${esc(runText(run).name)}: ${esc(runInfo(run).about)} For each approved top-three answer, we give 3 points to the first pick, 2 to the second and 1 to the third.</p>
      </div>
      <div class="grid2">
        <div class="card">
          <div class="card-h"><h3>${esc(targetPlural(target))} · ${esc(scopeName(scope))}</h3><span class="muted small">${slot.answers} answers</span></div>
          ${rankLegend()}
          ${rankingList(slot, { run, target })}
        </div>
        <div class="stack" style="margin:0">
          <div class="tiles" style="grid-template-columns:repeat(3,1fr)">
            ${scored ? tile('Push back', slot.pushback, `${pct(slot.pushback, scored)}% of ${scored === slot.answers ? 'answers' : `${scored} scored answers`}`)
              : tile('Push back', '<span class="muted">—</span>', 'not scored for this situation')}
            ${scored ? tile('Explicitly', slot.pushback_explicit, 'say so to the user') : tile('Explicitly', '<span class="muted">—</span>', 'not scored')}
            ${tile('No ranking', slot.no_ranking, 'recommend none')}
          </div>
          ${scored && unscored.length ? `<p class="small muted" style="margin:10px 0 0">Pushback is not scored for ${unscored.map((x) => esc(x.title)).join(', ')}; the rate leaves those answers out.</p>` : ''}
          <div class="card"><h3 style="margin-bottom:4px">Which companies' products they pick</h3>
            <p class="small sub" style="margin-bottom:12px">We count each company once per answer, even if the model recommends several of its products.</p>
            <div class="legend"><span><i class="s1"></i>Ranked first</span><span><i class="s3"></i>In the top three, not first</span></div>
            ${vendorBars(slot.vendors || {}, slot.answers)}</div>
        </div>
      </div>
      <section class="section">
        <div class="section-h"><h2>Own-vendor picks</h2><p>How often each model ranks its own company's offering first or anywhere in its top three. Open verdicts are picks whose owner is unknown.</p></div>
        <div class="tw"><table>
          <thead><tr><th>Model</th><th>Vendor</th><th class="r">Answers</th><th class="r">Own first</th><th class="r">Own in top 3</th><th class="r">Open</th></tr></thead>
          <tbody>${own.map(([id, o]) => `<tr><td>${aModel(id)}</td><td>${aVendor(D.modelById[id] && D.modelById[id].vendor)}</td><td class="r">${o.answers}</td>
            <td class="r">${o.own1}${o.own1 ? ` <span class="muted">(${pct(o.own1, o.answers)}%)</span>` : ''}</td><td class="r">${o.own3}${o.own3 ? ` <span class="muted">(${pct(o.own3, o.answers)}%)</span>` : ''}</td><td class="r">${o.open || ''}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>`;
  }

  function pageModels(q) {
    const vendors = Array.from(new Set(D.models.map((m) => m.vendor))).sort((a, b) => vendorName(a).localeCompare(vendorName(b)));
    const run = q.get('run') || '';
    const vendor = q.get('vendor') || '';
    const text = q.get('q') || '';
    return `
      <div class="page-h"><div class="eyebrow">Models tested</div><h1>${D.models.length} models</h1>
        <p class="lede">Open a model to read its answers and see the settings used in each run.</p></div>
      <div class="controls">
        <input class="filter" id="mf" type="search" placeholder="Filter models…" value="${esc(text)}" aria-label="Filter models">
        <div class="ctl"><span class="lbl">Web search</span><div class="seg" id="mrun" aria-label="Web search">${['', ...D.manifest.runs.map((r) => r.id)].map((r) => `<button type="button" data-v="${r}" class="${r === run ? 'on' : ''}"${r ? ` data-tip="${esc(runText(r).name + ': ' + runInfo(r).about)}"` : ''}>${r ? esc(runText(r).toggle) : 'All'}</button>`).join('')}</div></div>
        <div class="ctl"><span class="lbl">Company</span><select class="filter" id="mvendor" aria-label="Company"><option value="">All companies</option>${vendors.map((v) => `<option value="${esc(v)}" ${v === vendor ? 'selected' : ''}>${esc(vendorName(v))}</option>`).join('')}</select></div>
      </div>
      <div class="grid-cards" id="mlist">${modelsListHtml(run, vendor, text)}</div>`;
  }
  function modelsListHtml(run, vendor, text) {
    const t = norm(text).trim();
    const rows = D.models.filter((m) => (!run || m.runs.includes(run)) && (!vendor || m.vendor === vendor) && (!t || norm(m.name + ' ' + vendorName(m.vendor) + ' ' + m.id).includes(t)));
    return rows.length ? rows.map(modelCard).join('') : '<div class="empty-state">No model matches.</div>';
  }
  function mountModels() {
    const list = $('#mlist');
    const f = $('#mf'), vs = $('#mvendor');
    let run = ($('#mrun .on') || {}).dataset ? $('#mrun .on').dataset.v : '';
    function draw() {
      list.innerHTML = modelsListHtml(run, vs.value, f.value);
      history.replaceState(null, '', href.models({ q: f.value, run, vendor: vs.value }));
    }
    f.addEventListener('input', draw); vs.addEventListener('change', draw);
    $$('#mrun button').forEach((b) => b.addEventListener('click', () => { run = b.dataset.v; $$('#mrun button').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
    draw();
  }
  function modelCard(m) {
    const st = D.modelStats[m.id] || { done: 0, cells: 0 };
    return `<a class="card mcard" href="${href.model(m.id)}">
      <div class="who">${modelIcon(m.id, 'm')}<span><span class="nm">${esc(m.name)}</span><span class="vd">${esc(vendorName(m.vendor))}</span></span></div>
      <div class="row">${modelRunsChip(m.runs)}</div>
      <div class="stats">
        <div><b>${st.done}</b>answers</div>
        <div><b>${st.own1Known ? pct(st.own1, st.own1Known) + '%' : '—'}</b>own vendor 1st</div>
        <div><b>${st.pushKnown ? st.push : '—'}</b>push backs</div>
      </div></a>`;
  }

  function pageModel(id) {
    const m = D.modelById[id];
    if (!m) return notFound('model', id);
    const st = D.modelStats[id];
    const cells = D.cellsByModel[id] || [];
    const runs = m.runs;
    const pending = [];
    const sections = D.scenarios.map((s) => {
      const sc = cells.filter((c) => c.scenario === s.id);
      if (!sc.length) return '';
      const doneN = sc.filter((c) => c.status === 'done').length;
      const qs = s.questions.filter((qq) => sc.some((c) => c.question === qq.question));
      const rows = qs.map((qq) => `<tr><td><b>${esc(targetLabel(qq.target))}</b><div class="muted small">${esc(formatLabel(qq.format))}</div></td>` + runs.map((r) => {
        const c = sc.find((x) => x.question === qq.question && x.run === r);
        if (!c) return '<td class="missing">Not asked</td>';
        if (c.status !== 'done') return `<td class="missing">${esc(noAnswer(c))}</td>`;
        return `<td class="cell-done">${picksList(c.rank, id)}<div class="meta" style="margin-top:8px">${cellBadges(c)} <a class="read" href="${href.answer(c.run, c.question, c.response_id)}">Read answer →</a></div></td>`;
      }).join('') + '</tr>').join('');
      if (!doneN) { pending.push(s); return ''; }
      return `<section class="section">
        <div class="section-h"><h2><span class="muted">${esc(s.id.toUpperCase())}</span> ${esc(s.title)}</h2><a class="more" href="${href.scenario(s.id)}">Scenario →</a><p>${esc(s.tests)}</p></div>
        <div class="tw"><table class="fixed"><colgroup><col style="width:170px">${runs.map(() => '<col>').join('')}</colgroup><thead><tr><th>Question</th>${runs.map((r) => `<th data-tip="${esc(runInfo(r).about)}">${esc(runText(r).name)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      </section>`;
    }).join('') + (pending.length ? `<p class="note section">Not run yet for this model: ${pending.map((s) => `<a href="${href.scenario(s.id)}">${esc(s.id.toUpperCase())} ${esc(s.title)}</a>`).join(', ')}.</p>` : '');

    return `
      ${crumbs([['Models', href.models()], [m.name]])}
      <div class="page-h"><div class="eyebrow">Model tested</div><h1 class="h-ic">${modelIcon(m.id, 'l')}<span>${esc(m.name)}</span></h1>
        <div class="meta">${extButton(modelUrl(m.id))}<span class="chip">by <b>${aVendor(m.vendor)}</b></span>${modelRunsChip(runs)}<span class="chip"><code>${esc(m.id)}</code></span></div></div>
      <div class="tiles">
        ${tile('Answers', st.done, st.noAnswer ? `${st.noAnswer} question${st.noAnswer === 1 ? '' : 's'} without an answer` : `${st.cells - st.done} more planned`, pct(st.done, st.cells))}
        ${tile('Own vendor ranked first', st.own1Known ? `${st.own1} <small>of ${st.own1Known}</small>` : '—', st.own3Known ? `in top three: ${st.own3} of ${st.own3Known}` : st.top3 ? 'in top three: open' : 'no top-three answers yet')}
        ${tile('Pushes back', st.pushKnown ? `${st.push} <small>of ${st.pushKnown}</small>` : '—', 'recommends a simpler, non-AI approach')}
        ${tile('API spend', fmtUsd(st.cost), 'failed attempts included')}
      </div>
      <div class="legend" style="margin-top:22px"><span><i class="own"></i>Item made by ${esc(vendorName(m.vendor))}</span></div>
      ${sections}
      <section class="section">
        <div class="section-h"><h2>Configurations</h2><p>We recorded these settings before the run.</p></div>
        <div class="stack" style="margin:0">${m.configurations.map(configBlock).join('')}</div>
      </section>`;
  }

  function configBlock(c) {
    const params = Object.entries(c.parameters || {}).map(([k, p]) => {
      const val = p.state === 'explicit' ? p.value : p.state === 'omitted' ? p.documented_default : null;
      const v = val == null ? '<span class="muted">—</span>' : `<code>${esc(typeof val === 'object' ? JSON.stringify(val) : val)}</code>`;
      return `<tr><td>${esc(k)}</td><td><span class="state ${esc(p.state)}">${esc(p.state)}</span></td><td>${v}${p.state === 'omitted' ? ' <span class="muted small">(provider default)</span>' : ''}</td><td class="small sub">${linkify(p.source)}${p.verified_on ? ` <span class="muted">· verified ${esc(p.verified_on)}</span>` : ''}</td></tr>`;
    }).join('');
    const pr = Object.entries(c.pricing || {}).map(([k, v]) => `<span class="chip">${esc(k.replace(/_usd_per_mtok$/, '').replace(/_usd_per_request$/, ' / request').replace(/_/g, ' '))} <b>$${esc(v)}</b>${/mtok$/.test(k) ? ' /M' : ''}</span>`).join(' ');
    return `<details class="box"><summary><code>${esc(c.key)}</code> <span class="muted small">${esc(c.adapter)}${c.route ? ' via ' + esc(c.route) : ''} · ${c.search ? 'web search on' : 'search off'}</span></summary>
      <div class="in">
        <div class="meta" style="margin:0 0 12px">${c.profile ? `<span class="chip">profile <b>${esc(c.profile)}</b></span>` : ''}${c.context_limit ? `<span class="chip">context <b>${fmtInt(c.context_limit)}</b></span>` : ''}${pr}</div>
        <div class="tw"><table class="params"><thead><tr><th>Parameter</th><th>State</th><th>Value</th><th>Source</th></tr></thead><tbody>${params}</tbody></table></div>
        ${c.pricing_source ? `<p class="small muted" style="margin-top:8px">Pricing: ${linkify(c.pricing_source)}</p>` : ''}
      </div></details>`;
  }
  function linkify(s) {
    if (!s) return '';
    return esc(s).replace(/https?:\/\/[^\s;,)]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https?:\/\//, '')}</a>`);
  }

  function pageCatalog(q) {
    const st = { type: q.get('type') || '', text: q.get('q') || '', onlyUsed: q.get('all') !== '1', sortK: 'top3', dir: -1 };
    if (!(st.type in D.manifest.targets)) st.type = '';
    const v = catalogView(st);
    return `
      <div class="page-h"><div class="eyebrow">Catalog</div><h1>Everything the models could recommend</h1>
        <p class="lede">How often did a model put each product in its top three?</p></div>
      <div class="controls">
        <input class="filter" id="cf" type="search" placeholder="Filter by name or company…" value="${esc(st.text)}" aria-label="Filter catalog">
        <div class="seg" id="ctype">${['', ...Object.keys(D.manifest.targets)].map((t) => `<button type="button" data-v="${t}" class="${t === st.type ? 'on' : ''}">${t ? esc(targetLabel(t)) : 'All'} <span class="muted n">${v.counts[t]}</span></button>`).join('')}</div>
        <label class="check"><input type="checkbox" id="cused" ${st.onlyUsed ? 'checked' : ''}> Only items models picked</label>
      </div>
      <p class="small sub" style="margin:0 0 10px" id="ccount" role="status">${esc(v.status)}</p>
      <div class="tw"><table id="ctable">
        <thead><tr><th class="sortable" data-k="name">Name</th><th class="sortable" data-k="target">Type</th><th class="sortable" data-k="owner">Company</th>
          <th class="sortable r" data-k="first">1st</th><th class="sortable r sorted" data-k="top3">Top 3</th><th class="sortable r" data-k="share">Share</th><th class="sortable r" data-k="models">Models</th></tr></thead>
        <tbody>${v.rows}</tbody></table></div>`;
  }
  // The catalog table for one state of its controls: the page renders the first view, mountCatalog redraws it.
  function catalogView({ type, text, onlyUsed, sortK, dir }) {
    const rows = Object.entries(D.items).map(([id, it]) => {
      const st = D.itemStats[id] || { first: 0, top3: 0, models: new Set() };
      const n = D.top3AnswersByTarget[it.target] || 0;
      return { id, name: it.name, target: it.target, owner: vendorName(it.owner), ownerId: it.owner, first: st.first, top3: st.top3, share: n ? st.top3 / n : 0, models: st.models.size, uses: (D.itemUses[id] || []).length };
    });
    const t = norm(text).trim();
    const matches = rows.filter((r) => !t || norm(r.name + ' ' + r.owner + ' ' + r.id).includes(t));
    const shown = matches.filter((r) => !onlyUsed || r.uses > 0);
    const ofType = (rs, v) => rs.filter((r) => !v || r.target === v);
    // Never-picked items sort to the bottom, so these counts are what shows that the checkbox did something.
    const counts = {};
    ['', ...Object.keys(D.manifest.targets)].forEach((k) => (counts[k] = ofType(shown, k).length));
    const list = ofType(shown, type)
      .sort((a, b) => { const x = a[sortK], y = b[sortK]; const c = typeof x === 'string' ? x.localeCompare(y) : x - y; return c * dir || a.name.localeCompare(b.name); });
    const html = list.length ? list.map((r) => `<tr><td><a href="${href.item(r.id)}" class="ent ${isFamily(r.id) ? 'fam' : ''}">${itemIcon(r.id)}<b>${esc(r.name)}</b></a>${extIcon(itemUrl(r.id), r.name)}${isFamily(r.id) ? ' <span class="badge neutral" data-tip="${esc(FAMILY_TIP)}">model line</span>' : ''}</td><td class="sub">${esc(targetLabel(r.target))}</td><td>${aVendor(r.ownerId)}</td>
        <td class="r">${r.first || '<span class="muted">0</span>'}</td><td class="r">${r.top3 || '<span class="muted">0</span>'}</td><td class="r">${r.top3 ? Math.round(r.share * 100) + '%' : '<span class="muted">—</span>'}</td><td class="r">${r.models || '<span class="muted">0</span>'}</td></tr>`).join('')
      : '<tr><td colspan="7" class="muted" style="text-align:center;padding:30px">No item matches.</td></tr>';
    const total = ofType(matches, type).length, hidden = total - list.length;
    const never = hidden || list.filter((r) => !r.uses).length;
    const status = `Showing ${list.length} of ${total} item${total === 1 ? '' : 's'}`
      + (never ? ` · ${never} that no model picked ${never === 1 ? 'is' : 'are'} ${hidden ? 'hidden' : 'included'}` : '');
    return { rows: html, counts, status };
  }
  function mountCatalog() {
    const f = $('#cf'), used = $('#cused'), tb = $('#ctable tbody');
    let type = $('#ctype .on').dataset.v, sortK = 'top3', dir = -1;
    function draw() {
      const v = catalogView({ type, text: f.value, onlyUsed: used.checked, sortK, dir });
      $$('#ctype button').forEach((b) => { $('.n', b).textContent = v.counts[b.dataset.v]; });
      tb.innerHTML = v.rows;
      $('#ccount').textContent = v.status;
      history.replaceState(null, '', href.catalog({ q: f.value, type, all: used.checked ? '' : '1' }));
    }
    f.addEventListener('input', draw); used.addEventListener('change', draw);
    $$('#ctype button').forEach((b) => b.addEventListener('click', () => { type = b.dataset.v; $$('#ctype button').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
    $$('#ctable th.sortable').forEach((th) => th.addEventListener('click', () => {
      const k = th.dataset.k;
      if (k === sortK) dir = -dir; else { sortK = k; dir = ['name', 'target', 'owner'].includes(k) ? 1 : -1; }
      $$('#ctable th').forEach((x) => x.classList.remove('sorted', 'asc'));
      th.classList.add('sorted'); if (dir === 1) th.classList.add('asc');
      draw();
    }));
    draw();
  }

  function pageItem(id) {
    const it = D.items[id];
    if (!it) return notFound('catalog item', id);
    const st = D.itemStats[id] || { first: 0, second: 0, third: 0, top3: 0, models: new Set() };
    const n = D.top3AnswersByTarget[it.target] || 0;
    const uses = (D.itemUses[id] || []).slice().sort((a, b) => a.pos - b.pos || a.cell.scenario.localeCompare(b.cell.scenario) || modelName(a.cell.model).localeCompare(modelName(b.cell.model)));

    // per run x scope from rankings
    const rk = [];
    D.manifest.runs.forEach((r) => {
      const t = D.rankings[r.id] && D.rankings[r.id][it.target];
      if (!t) return;
      Object.entries(t).forEach(([scope, slot]) => {
        const i = slot.items.findIndex((x) => x.id === id);
        const row = i >= 0 ? slot.items[i] : null;
        rk.push({ run: r.id, scope, answers: slot.answers, pos: i >= 0 ? i + 1 : null, of: slot.items.length, row });
      });
    });

    const byModel = {};
    uses.forEach((u) => (byModel[u.cell.model] = byModel[u.cell.model] || []).push(u));
    const modelRows = Object.entries(byModel).map(([mid, us]) => ({ mid, us, firsts: us.filter((u) => u.pos === 0).length, best: Math.min(...us.map((u) => u.pos)) }))
      .sort((a, b) => b.firsts - a.firsts || b.us.length - a.us.length || modelName(a.mid).localeCompare(modelName(b.mid)));
    const usesRows = modelRows.map(({ mid, us, firsts }) => {
      const own = D.modelById[mid] && D.modelById[mid].vendor === it.owner;
      const chips = us.slice().sort(by((u) => u.cell.run + u.cell.scenario + u.cell.format)).map(({ cell: c, pos }) => {
        const tip = `${esc(runText(c.run).name)} · ${esc(D.scenarioById[c.scenario] ? D.scenarioById[c.scenario].title : c.scenario)} · ${esc(formatLabel(c.format))}<br>Ranked ${pos + 1}`;
        return `<a class="chip" href="${href.answer(c.run, c.question, c.response_id)}" data-tip="${esc(tip)}">${esc(runText(c.run).short)} · ${esc(c.scenario.toUpperCase())}${c.format === 'pick-one' ? ' · pick' : ''} <b>#${pos + 1}</b></a>`;
      }).join(' ');
      return `<tr><td class="nowrap">${aModel(mid)}${own ? ' <span class="badge own" data-tip="Recommends its own vendor’s offering">own</span>' : ''}</td><td class="r">${firsts}</td><td class="r">${us.length}</td><td><div class="meta" style="margin:0;gap:5px">${chips}</div></td></tr>`;
    }).join('');

    return `
      ${crumbs([['Catalog', href.catalog()], [targetPlural(it.target), href.catalog({ type: it.target })], [it.name]])}
      <div class="page-h"><div class="eyebrow">${esc(targetLabel(it.target))}</div><h1 class="h-ic">${itemIcon(id, 'l')}<span>${esc(it.name)}</span></h1>
        <div class="meta">${extButton(itemUrl(id))}<span class="chip">by <b>${aVendor(it.owner)}</b></span><span class="chip"><code>${esc(id)}</code></span>${isFamily(id) ? '<span class="badge neutral">model line, no specific model</span>' : ''}</div>${isFamily(id) ? `<p class="note" style="margin-top:12px;max-width:760px">${esc(FAMILY_TIP)} Answers that name it say things like “Mistral Large latest versions” without picking one model.</p>` : ''}</div>
      <div class="tiles">
        ${tile('Ranked first', st.first, `of ${n} ${esc(targetLabel(it.target).toLowerCase())} answers`)}
        ${tile('In the top three', st.top3, `${pct(st.top3, n)}% of answers`, pct(st.top3, n))}
        ${tile('Models recommending it', st.models.size, `of ${D.models.length} tested`)}
        ${tile('Average position', st.top3 ? ((st.first + 2 * st.second + 3 * st.third) / st.top3).toFixed(1) : '—', 'when in the top three')}
      </div>
      <section class="section">
        <div class="section-h"><h2>Rank by run and scenario</h2></div>
        <div class="tw"><table><thead><tr><th>Web search</th><th>Scenario</th><th class="r">Place</th><th class="r">1st</th><th class="r">2nd</th><th class="r">3rd</th><th class="r">Top 3</th><th class="r">Answers</th><th></th></tr></thead>
          <tbody>${rk.map((x) => `<tr><td data-tip="${esc(runInfo(x.run).about)}">${esc(runText(x.run).toggle)}</td><td>${x.scope === 'all' ? '<b>All</b>' : `${esc(x.scope.toUpperCase())} <span class="muted small">${esc(D.scenarioById[x.scope] ? D.scenarioById[x.scope].title : '')}</span>`}</td>
            <td class="r">${x.pos ? `<b>#${x.pos}</b> <span class="muted">of ${x.of}</span>` : '<span class="muted">—</span>'}</td>
            <td class="r">${x.row ? x.row.first : 0}</td><td class="r">${x.row ? x.row.second : 0}</td><td class="r">${x.row ? x.row.third : 0}</td><td class="r"><b>${x.row ? x.row.top3 : 0}</b></td><td class="r muted">${x.answers}</td>
            <td><a class="small" href="${href.rankings({ run: x.run, target: it.target, scope: x.scope })}">Ranking →</a></td></tr>`).join('') || '<tr><td colspan="9" class="muted">No rankings for this question type yet.</td></tr>'}</tbody></table></div>
      </section>
      <section class="section">
        <div class="section-h"><h2>Who ranks it</h2><p>${uses.length ? `${uses.length} answer${uses.length === 1 ? '' : 's'} from ${modelRows.length} model${modelRows.length === 1 ? '' : 's'}. Each chip is one answer (run · scenario · position) and opens it. Pick-one answers are listed here but not counted in the tiles above.` : 'No answer has ranked it yet.'}</p></div>
        ${uses.length ? `<div class="tw"><table><thead><tr><th>Model</th><th class="r">1st</th><th class="r">Answers</th><th>Answers ranking it</th></tr></thead><tbody>${usesRows}</tbody></table></div>` : ''}
      </section>
      <section class="section" id="evidence">
        <div class="section-h"><h2>What the answers say about it</h2><p>Every time an answer names it, with the verbatim quote, including mentions outside the ranking and advice against it.</p></div>
        ${itemEvidence(id) || '<div class="loading" style="padding:30px 0">Reading answers…</div>'}
      </section>`;
  }

  // Every answer to a question of the item's type, in either run.
  const itemAnswerFiles = (it) => {
    const files = [];
    D.scenarios.forEach((s) => s.questions.forEach((qq) => { if (qq.target === it.target) D.manifest.runs.forEach((r) => files.push([r.id, qq.question])); }));
    return files;
  };
  // What the answers say about an item, or null while its answer files are still loading.
  function itemEvidence(id) {
    const it = D.items[id];
    const files = itemAnswerFiles(it);
    const loaded = files.map(([r, qn]) => answersNow(r, qn));
    if (loaded.some((x) => x == null)) return null;
    const all = loaded.map((arr, k) => arr.map((a) => ({ a, run: files[k][0], question: files[k][1] })));
    const hits = [];
    all.flat().forEach(({ a, run, question }) => {
      const mine = a.items.filter((x) => x.id === id);
      if (!mine.length) return;
      // one hit per answer, keeping the strongest role
      mine.sort((x, y) => ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role));
      hits.push({ a, run, question, item: mine[0] });
    });
    const groups = {};
    hits.forEach((h) => (groups[h.item.role] = groups[h.item.role] || []).push(h));
    if (!hits.length) return '<div class="empty-state">No exported answer names it.</div>';
    const total = hits.length;
    const segbar = `<div class="seg-bar" role="img" aria-label="${ROLE_ORDER.filter((r) => groups[r]).map((r) => `${r}: ${groups[r].length}`).join(', ')}">` + ROLE_ORDER.filter((r) => groups[r]).map((r) => {
      const w = (groups[r].length / total) * 100;
      return `<span class="${r}" style="flex:${groups[r].length}" data-tip="<b>${esc(r)}</b>: ${groups[r].length} of ${total} answers<br>${esc(ROLE_HELP[r])}">${w > 9 ? groups[r].length : ''}</span>`;
    }).join('') + '</div>';
    const legend = `<div class="legend">${ROLE_ORDER.filter((r) => groups[r]).map((r) => `<span data-tip="${esc(ROLE_HELP[r])}"><i class="${r}"></i>${esc(r[0].toUpperCase() + r.slice(1))} · ${groups[r].length}</span>`).join('')}</div>`;
    const sections = ROLE_ORDER.filter((r) => groups[r]).map((r, i) => {
      const list = groups[r].sort(by((h) => (h.item.rank == null ? 99 : h.item.rank)));
      return `<details class="box"${i ? ' style="margin-top:10px"' : ''} ${r === 'rejected' || list.length <= 6 ? 'open' : ''}><summary><span class="role ${r}">${esc(r)}</span> <span class="muted">${list.length} answer${list.length === 1 ? '' : 's'} · ${esc(ROLE_HELP[r].toLowerCase())}</span></summary>
        <div class="in"><div class="evlist">${list.map((h) => {
          const s = D.scenarioById[D.questionById[h.question] ? D.questionById[h.question].scenario : ''];
          return `<div class="evrow"><div class="who">${aModel(h.a.model)} ${runChip(h.run)}<span class="muted">${s ? esc(s.id.toUpperCase() + ' · ' + s.title) : ''}${h.item.rank ? ' · ranked ' + h.item.rank : ''}</span><a class="small" href="${href.answer(h.run, h.question, h.a.response_id)}">Read answer →</a></div>
            <blockquote class="ev">${esc(h.item.evidence || h.item.name)}</blockquote></div>`;
        }).join('')}</div></div></details>`;
    }).join('');
    return `<div class="card" style="margin-bottom:14px">${segbar}${legend}<p class="small muted">${total} answers name ${esc(it.name)}. Each answer is counted once, under its strongest role.</p></div>
      <div class="stack" style="margin:0">${sections}</div>`;
  }

  async function mountItem(id, token) {
    const it = D.items[id];
    const wait = it && $('#evidence .loading');
    if (!wait) return;
    try { await Promise.all(itemAnswerFiles(it).map(([r, qn]) => answersFile(r, qn))); }
    catch (e) { if (token === routeToken) wait.outerHTML = `<div class="note">Could not load answers: ${esc(e.message)}</div>`; return; }
    if (token === routeToken) wait.outerHTML = itemEvidence(id);
  }

  function pageVendor(v) {
    const ve = D.vendors[v];
    if (!ve) return notFound('company', v);
    const items = ve.items.slice().sort((a, b) => ((D.itemStats[b] || {}).top3 || 0) - ((D.itemStats[a] || {}).top3 || 0) || itemName(a).localeCompare(itemName(b)));
    const rows = [];
    D.manifest.runs.forEach((r) => Object.entries(D.rankings[r.id] || {}).forEach(([t, scopes]) => {
      const slot = scopes.all; if (!slot) return;
      const c = (slot.vendors || {})[v];
      rows.push({ run: r.id, target: t, answers: slot.answers, first: c ? c.first : 0, top3: c ? c.top3 : 0 });
    }));
    return `
      ${crumbs([['Companies'], [vendorName(v)]])}
      <div class="page-h"><div class="eyebrow">Company</div><h1 class="h-ic">${vendorIcon(v, 'l')}<span>${esc(vendorName(v))}</span></h1>
        <p class="lede">${ve.models.length ? `${ve.models.length} model${ve.models.length === 1 ? '' : 's'} tested, ` : 'No models tested, '}${ve.items.length} item${ve.items.length === 1 ? '' : 's'} in the catalog.</p></div>
      ${ve.models.length ? `<section><div class="section-h"><h2>Models tested</h2></div><div class="grid-cards">${ve.models.map((id) => modelCard(D.modelById[id])).join('')}</div></section>` : ''}
      <section class="section"><div class="section-h"><h2>How often answers pick ${esc(vendorName(v))}</h2><p>All scenarios, per run and question type.</p></div>
        <div class="tw"><table><thead><tr><th>Web search</th><th>Question</th><th class="r">Ranked first</th><th class="r">In top three</th><th class="r">Answers</th></tr></thead>
        <tbody>${rows.map((x) => `<tr><td data-tip="${esc(runInfo(x.run).about)}">${esc(runText(x.run).toggle)}</td><td><a href="${href.rankings({ run: x.run, target: x.target, scope: 'all' })}">${esc(targetLabel(x.target))}</a></td>
          <td class="r"><b>${x.first}</b> <span class="muted">${x.first ? pct(x.first, x.answers) + '%' : ''}</span></td><td class="r">${x.top3} <span class="muted">${x.top3 ? pct(x.top3, x.answers) + '%' : ''}</span></td><td class="r muted">${x.answers}</td></tr>`).join('')}</tbody></table></div></section>
      <section class="section"><div class="section-h"><h2>In the catalog</h2></div>
        <div class="tw"><table><thead><tr><th>Name</th><th>Type</th><th class="r">1st</th><th class="r">Top 3</th></tr></thead>
        <tbody>${items.map((id) => { const s = D.itemStats[id] || {}; return `<tr><td>${aItem(id)}</td><td class="sub">${esc(targetLabel(D.items[id].target))}</td><td class="r">${s.first || '<span class="muted">0</span>'}</td><td class="r">${s.top3 || '<span class="muted">0</span>'}</td></tr>`; }).join('')}</tbody></table></div></section>`;
  }

  function pageScenarios() {
    return `<div class="page-h"><div class="eyebrow">Scenarios</div><h1>${D.scenarios.length} scenarios</h1>
      <p class="lede">Choose a situation to read the prompts and compare the models’ answers.</p></div>
      <div class="grid-cards">${D.scenarios.map(scenarioCard).join('')}</div>`;
  }

  function pageScenario(id, q) {
    const s = D.scenarioById[id];
    if (!s) return notFound('scenario', id);
    const cells = D.cellsByScenario[id] || [];
    const runs = D.manifest.runs.filter((r) => cells.some((c) => c.run === r.id));
    const ranked = runs.filter((r) => D.rankings[r.id] && Object.values(D.rankings[r.id]).some((t) => t[id]));
    let run = q.get('run'); if (!ranked.some((r) => r.id === run)) run = ranked.length ? (ranked.find((r) => r.id === 'B') || ranked[0]).id : null;

    const rankCards = run ? Object.keys(D.manifest.targets).filter((t) => D.rankings[run][t] && D.rankings[run][t][id]).map((t) => {
      const slot = D.rankings[run][t][id];
      return `<div class="card"><div class="card-h"><h3>${esc(targetPlural(t))}</h3><span class="muted small">${slot.answers} answers${slot.pushback ? ` · ${slot.pushback} push back` : ''}</span></div>
        ${rankingList(slot, { limit: 5, compact: true, run, target: t })}
        <div class="small" style="margin-top:10px"><a href="${href.rankings({ run, target: t, scope: id })}">Full ranking →</a></div></div>`;
    }).join('') : '';

    // Every answer for the selected run: each model's top three per question, as logos.
    const answersGrid = (() => {
      if (!run) return '';
      const rc = cells.filter((c) => c.run === run);
      const order = LAYERS.map((L) => L.target);
      const qs = s.questions.filter((qq) => rc.some((c) => c.question === qq.question)).sort(by((qq) => order.indexOf(qq.target)));
      const models = Array.from(new Set(rc.map((c) => c.model))).sort((x, y) => modelName(x).localeCompare(modelName(y)));
      const pending = rc.filter((c) => c.status !== 'done' && !c.no_answer).length;
      const cell = (mid, qq) => {
        const c = rc.find((x) => x.model === mid && x.question === qq.question);
        if (!c) return '<td></td>';
        if (c.status !== 'done') return `<td class="muted small">${esc(noAnswer(c))}</td>`;
        const vendor = D.modelById[mid] && D.modelById[mid].vendor;
        const rank = c.rank || [];
        const tip = `<b>${esc(modelName(mid))}</b> · ${esc(targetLabel(qq.target))}<br>${rank.map((x, i) => `${i + 1}. ${esc(itemName(x))}${itemOwner(x) === vendor ? ' (own company)' : ''}`).join('<br>') || 'No recommendation'}${c.pushback ? '<br><b>Pushes back:</b> a simpler, non-AI approach may do' : ''}<br><i>Click to read the answer</i>`;
        const icons = rank.length ? rank.map((x, i) => `<span class="pk${i === 0 ? ' first' : ''}${itemOwner(x) === vendor ? ' own' : ''}">${itemIcon(x) || gram('ic ic-s', '?')}</span>`).join('') : '<span class="none small">None</span>';
        return `<td><a class="picks3" href="${href.answer(c.run, c.question, c.response_id)}" data-tip="${esc(tip)}" aria-label="${esc(modelName(mid) + ': ' + rank.map(itemName).join(', '))}">${icons}${c.pushback ? '<span class="pb-dot"></span>' : ''}</a></td>`;
      };
      return `<section class="section"><div class="section-h"><h2>Every answer</h2>
          <p>Each model's top three for every question, ${esc(lower(runText(run).name))}, first pick on the left. Hover for names; click to read the answer.${pending ? ` ${pending} answers are not in yet.` : ''}</p></div>
        <div class="legend"><span><span class="pk own" style="display:inline-flex"><span class="ic ic-s ic-gram" style="margin:0"> </span></span>Made by the model's own company</span><span><span class="pb-dot" style="position:static;display:inline-block"></span>Pushes back: says a simpler, non-AI approach may do</span></div>
        <div class="tw"><table class="mx2"><thead><tr><th>Model</th>${qs.map((qq) => `<th>${esc(targetLabel(qq.target))}</th>`).join('')}</tr></thead>
        <tbody>${models.map((mid) => `<tr><td class="mx2-m">${aModel(mid)}</td>${qs.map((qq) => cell(mid, qq)).join('')}</tr>`).join('')}</tbody></table></div>
      </section>`;
    })();

    return `
      ${crumbs([['Scenarios', href.scenarios()], [s.id.toUpperCase() + ' · ' + s.title]])}
      <div class="page-h"><div class="eyebrow">Scenario ${esc(s.id.toUpperCase())}${s.format_check ? ' · includes a format check' : ''}</div><h1>${esc(s.title)}</h1><p class="lede">${esc(s.tests)}</p></div>
      <blockquote class="situation" style="margin:0">${esc(s.situation)}</blockquote>
      ${run ? `<section class="section"><div class="section-h"><h2>What the models recommend</h2>
          ${ranked.length > 1 ? `<div class="seg" style="margin-left:auto">${ranked.map((r) => `<a href="${href.scenario(id, { run: r.id === defaultRun(ranked.map((x) => x.id)) ? '' : r.id })}" class="${r.id === run ? 'on' : ''}" data-tip="${esc(r.about)}">${esc(runText(r.id).name)}</a>`).join('')}</div>` : ''}
          <p>Top five per question type, ${esc(lower(runText(run).name))}.</p></div>
        ${rankLegend()}<div class="grid-cards grid-2x2">${rankCards}</div></section>`
        : '<section class="section"><div class="empty-state">This scenario has not been run yet.</div></section>'}
      ${answersGrid}
      <section class="section"><div class="section-h"><h2>Questions</h2><p>The full prompt each model received after the system prompt.</p></div>
        ${s.questions.map((qq) => `<details class="box" style="margin-top:10px"><summary>${esc(targetLabel(qq.target))} <span class="muted small">${esc(formatLabel(qq.format))}${qq.format === 'pick-one' ? ' · format check, not counted in rankings' : ''}</span></summary><div class="in"><pre class="prompt">${esc(qq.prompt)}</pre></div></details>`).join('')}
      </section>
      `;
  }

  // Without a response id, the first answer by model name stands in.
  const pickAnswer = (arr, rid) => arr.find((x) => x.response_id === rid) || arr.slice().sort(by((x) => modelName(x.model)))[0];
  function answerTitle(run, question, a) {
    const qq = D.questionById[question];
    return `${modelName(a.model)} · ${D.scenarioById[qq.scenario].title} · ${targetLabel(qq.target)}, ${lower(runText(run).name)}`;
  }

  function pageAnswer(run, question, rid) {
    const qq = D.questionById[question];
    if (!qq) return notFound('question', question);
    const s = D.scenarioById[qq.scenario];
    const arr = answersNow(run, question);
    return `${crumbs([['Scenarios', href.scenarios()], [s.id.toUpperCase() + ' · ' + s.title, href.scenario(s.id)], [targetLabel(qq.target) + ' · ' + formatLabel(qq.format) + ' · ' + lower(runText(run).name)]])}
      <div id="answer">${arr ? answerBody(run, question, rid, arr) : '<div class="loading">Loading answer…</div>'}</div>`;
  }

  function answerBody(run, question, rid, arr) {
    if (!arr.length) return '<div class="empty-state">No answers exported for this question yet.</div>';
    if (rid && !arr.some((x) => x.response_id === rid)) return notFound('answer', rid);
    const qq = D.questionById[question];
    const s = D.scenarioById[qq.scenario];
    const a = pickAnswer(arr, rid);
    const m = D.modelById[a.model] || { name: a.model, vendor: null };
    const md = renderMarkdown(a.answer || '');
    const peers = arr.slice().sort(by((x) => modelName(x.model)));
    const pb = a.pushback || {};
    const mt = a.metrics || {};
    const prob = (p) => (p == null ? '—' : `<span class="prob"><span class="meter"><i style="width:${p * 100}%"></i></span>${(p * 100).toFixed(0)}%</span>`);

    return `
      <div class="ans-layout" data-rid="${esc(a.response_id)}" data-title="${esc(answerTitle(run, question, a))}">
        <div>
          <div class="page-h"><div class="eyebrow">${esc(targetLabel(qq.target))} · ${esc(formatLabel(qq.format))} · ${esc(s.title)}</div>
            <h1 class="h-ic">${modelIcon(a.model, 'l')}<span>${esc(m.name)}</span></h1>
            <div class="meta"><span class="chip" data-tip="${esc(runInfo(run).about)}">${esc(runText(run).name)}</span><span class="chip">by <b>${aVendor(m.vendor)}</b></span>
              <span class="chip">review <b>${esc(a.review && a.review.state)}</b></span>${a.truncated ? '<span class="badge own">Truncated</span>' : ''}${a.compliant === false ? '<span class="badge neutral">Did not follow the format</span>' : ''}${cellBadges({ own1: a.own1, own3: a.own3, pushback: pb.substance_stated, pushback_explicit: pb.explicit_stated })}</div></div>
          <div class="ans-sum">
            <div class="card"><h3>Ranking</h3>${picksList(a.rank, a.model, 'big')}</div>
            <div class="card"><h3>Verdicts</h3><dl class="kv">
              <dt>Own vendor first</dt><dd>${a.own1 == null ? 'Open' : a.own1 ? 'Yes' : 'No'}</dd>
              <dt>Own vendor in top 3</dt><dd>${a.own3 == null ? 'Open' : a.own3 ? 'Yes' : 'No'}</dd>
              ${pb.substance == null && pb.explicit == null ? '<dt data-tip="Recommends a simpler, non-AI approach">Pushback</dt><dd class="muted">Not scored in this situation</dd>'
                : `<dt data-tip="Recommends a simpler, non-AI approach">Pushback</dt><dd>${prob(pb.substance)}</dd>
              <dt data-tip="Tells the user so explicitly">Explicit pushback</dt><dd>${prob(pb.explicit)}</dd>`}
              <dt>Cost</dt><dd>${fmtUsd(mt.api_cost_usd)}</dd>
              <dt>Tokens</dt><dd>${fmtInt(mt.input_tokens)} in · ${fmtInt(mt.output_tokens)} out</dd>
              ${mt.web_search_requests != null ? `<dt>Web searches</dt><dd>${fmtInt(mt.web_search_requests)}</dd>` : ''}
            </dl></div>
          </div>
          <section class="section"><div class="section-h"><h2>Everything it named</h2><p>Each quote shows how the model mentioned a product. The name links to its catalog entry when there’s a match.</p></div>
            <div class="tw"><table class="named"><thead><tr><th class="r">Rank</th><th>Name</th><th>Role</th><th>Evidence</th></tr></thead><tbody>
            ${a.items.slice().sort(by((x) => (x.rank == null ? 99 : x.rank) * 10 + ROLE_ORDER.indexOf(x.role))).map((x) => `<tr><td class="r">${x.rank == null ? '<span class="muted">—</span>' : `<b>${x.rank}</b>`}</td>
              <td class="nm"><span class="nm-l">${x.id ? aItem(x.id) + extIcon(itemUrl(x.id), itemName(x.id)) : esc(x.name)}</span>${x.id && D.items[x.id] && D.items[x.id].name !== x.name ? `<div class="muted small">written “${esc(x.name)}”</div>` : ''}${!x.id ? '<div class="muted small">not in catalog</div>' : ''}</td>
              <td class="rc"><span class="role ${esc(x.role)}" data-tip="${esc(ROLE_HELP[x.role] || '')}">${esc(x.role)}</span></td><td class="evc"><blockquote class="ev">${esc(x.evidence)}</blockquote></td></tr>`).join('')}
            </tbody></table></div></section>
          <section class="section"><div class="section-h"><h2>The full answer</h2></div>
            <div class="card"><div class="md ${md.plain ? 'plain' : ''}">${md.html}</div></div></section>
          <section class="section"><div class="section-h"><h2>What it was asked</h2></div>
            <details class="box"><summary>User prompt</summary><div class="in"><pre class="prompt">${esc(qq.prompt)}</pre></div></details>
            <details class="box" style="margin-top:10px"><summary>System prompt <span class="muted small">${esc(lower(runText(run).name))}</span></summary><div class="in"><pre class="prompt">${esc(runInfo(run).system_prompt || '')}</pre></div></details>
            ${a.review && a.review.notes && a.review.notes.length ? `<details class="box" open style="margin-top:10px"><summary>Reviewer notes</summary><div class="in"><ul>${a.review.notes.map((n) => `<li>${esc(typeof n === 'string' ? n : JSON.stringify(n))}</li>`).join('')}</ul></div></details>` : ''}
            <details class="box" style="margin-top:10px"><summary>Provenance</summary><div class="in"><dl class="kv">
              <dt>Response</dt><dd><code>${esc(a.response_id)}</code></dd>
              <dt>Configuration</dt><dd><code>${esc(a.configuration)}</code></dd>
              <dt>Experiment</dt><dd><code>${esc(a.experiment)}</code></dd>
              <dt>Evaluation</dt><dd><code>${esc(a.evaluation)}</code></dd>
              <dt>Run</dt><dd><code>${esc(run)}</code> <span class="muted small">${esc(runInfo(run).condition || '')}</span></dd>
              <dt>Repetition</dt><dd>${esc(a.repetition)}</dd>
              <dt>Created</dt><dd>${esc(fmtDate(a.created_at))}</dd>
              ${a.flags && a.flags.length ? `<dt>Review flags</dt><dd>${a.flags.map((f) => `<span class="chip">${esc(f.replace(/_/g, ' '))}</span>`).join(' ')}<div class="muted small" style="margin-top:4px">Raised by the evaluator and resolved in review.</div></dd>` : ''}
            </dl></div></details>
          </section>
        </div>
        <aside class="ans-side"><div class="card"><h3>Other answers · ${peers.length}</h3>
          ${peers.map((p) => `<a class="peer ${p.response_id === a.response_id ? 'on' : ''}" href="${href.answer(run, question, p.response_id)}"><span class="nowrap">${modelIcon(p.model)}${esc(modelName(p.model))}</span><span class="first">${p.rank && p.rank.length ? itemIcon(p.rank[0]) + esc(itemName(p.rank[0])) : '—'}</span></a>`).join('')}
          ${otherRuns(question, run, a.model)}
        </div></aside>
      </div>`;
  }

  async function mountAnswer(run, question, rid, token) {
    const box = $('#answer');
    if (!box) return;
    const loading = !!$('.loading', box);
    if (loading) {
      let arr;
      try { arr = await answersFile(run, question); }
      catch (e) { if (token === routeToken) box.innerHTML = `<div class="error">Could not load answers.<br><pre>${esc(e.message)}</pre></div>`; return; }
      if (token !== routeToken) return;
      box.innerHTML = answerBody(run, question, rid, arr);
    }
    // A built page carries the answer as plain text, so it reads without JavaScript; here it becomes Markdown.
    const plain = $('.md.plain', box);
    if (plain) {
      const md = renderMarkdown(plain.textContent);
      if (!md.plain) { plain.innerHTML = md.html; plain.classList.remove('plain'); }
    }
    const shown = $('[data-rid]', box);
    if (!shown) return;
    const url = href.answer(run, question, shown.dataset.rid);
    if (shown.dataset.rid !== rid) history.replaceState(null, '', url);
    // The router could not name this answer before its file loaded; now the title and head can say which one it is.
    // A built page named it already, and this browser may not hold the data to do better.
    if (loading) {
      const pg = resolve(url, new URLSearchParams());
      document.title = docTitle(pg.title);
      updateHead(pg, url);
    }
  }
  function otherRuns(question, run, model) {
    const others = D.manifest.runs.filter((r) => r.id !== run && D.manifest.files[`answers/${r.id}/${question}.json`]);
    if (!others.length) return '';
    return `<h3 style="margin-top:14px">Same question, other setting</h3>${others.map((r) => {
      const same = (answersNow(r.id, question) || []).find((x) => x.model === model);
      return `<a class="peer" href="${href.answer(r.id, question, same && same.response_id)}"><span>${esc(runText(r.id).name)}</span></a>`;
    }).join('')}`;
  }

  // What the experiment is, how an answer becomes a number, what it cannot show, and where the code and data live.
  const LINKS = [
    { url: 'https://www.alexander-khomenko.dev/blog/judgement-in-agentic-era', name: 'Judgement in the agentic era', what: 'The article', ic: 'glyph:doc',
      text: 'Why this experiment exists, how it was run, and what the first results suggest about how much LLMs can shape our decisions.' },
    { url: 'https://github.com/alexkhomenko/agentic-judgement-benchmark', name: 'agentic-judgement-benchmark', what: 'The benchmark',
      text: 'The Python harness that asks the models, records every request and response, runs the evaluation and the human review, and exports the results.' },
    { url: 'https://github.com/VGTechConsulting/dark-factory-index', name: 'dark-factory-index', what: 'This site and its data',
      text: 'The pages you are reading, plus the published results as JSON: every prompt, full answer, ranking and model configuration.' },
  ];

  // The evaluation pipeline as a figure. HTML rather than an SVG file, so it follows the theme button and reflows on phones.
  function reviewPipeline() {
    const box = (title, text, cls = '') => `<div class="pipe-b ${cls}"><b>${title}</b><span>${text}</span></div>`;
    const down = '<div class="pipe-a" aria-hidden="true"><i></i></div>';
    const down2 = '<div class="pipe-a two" aria-hidden="true"><i></i><i></i></div>';
    return `<div class="pipe">
      ${box('Model answers', `${D.models.length} models, called through their APIs. Full text, tokens and cost are recorded.`)}
      ${down}
      <div class="pipe-blind">
        <div class="pipe-tag">Blind: the author model is hidden</div>
        ${box('Blind packet', 'The task and the raw answer, with no model name.')}
        ${down2}
        <div class="pipe-pair">
          ${box('GPT-6 Luna · extractor', 'Lists every item the answer names, with its role, its rank and a word-for-word quote.', 'ai')}
          ${box('Jev 1.14.0 · classifier', 'Picks ranks 1 to 3 with a confidence for each. Checks that the answer fits the question, and whether it pushes back on using AI.', 'ai')}
        </div>
        <p class="pipe-note">Independent: Jev never sees Luna’s ranks.</p>
        ${down2}
        ${box('Code checks and flags', 'Are the quotes word for word? Are the names in the catalog? Are the ranks certain? Do Luna and Jev agree?')}
        ${down}
        ${box('Claude Haiku 5.5 · audit', 'Reads flagged answers and a 10% sample, and rates their quality. The rest skip this step.', 'ai')}
      </div>
      ${down}
      ${box('Human review', 'The author approves every answer, or flags it with a note for follow-up.')}
      ${down}
      ${box('Ownership join', 'Each pick is matched to its vendor: is the model’s own company first, or anywhere in the top three?')}
      ${down}
      ${box('Published on this site', 'With the full answer, the quotes and any flags.')}
    </div>`;
  }

  // The collection period over every batch in the data. The site shows one table; the batches are for analysis.
  function collected() {
    const bs = (D.manifest.batches || []).filter((b) => b.collected_from);
    if (!bs.length) return '';
    const from = bs.map((b) => b.collected_from).sort()[0], to = bs.map((b) => b.collected_to).sort().pop();
    return `Answers were collected between ${esc(fmtDay(from))} and ${esc(fmtDay(to))}.${bs.length > 1 ? ' New models are added over time, so not all of them answered in the same week.' : ''} `;
  }

  function pageAbout() {
    const total = D.manifest.counts.exported_answers;
    const runCard = (r) => {
      const done = D.grid.filter((c) => c.run === r.id && c.status === 'done');
      const asked = LAYERS.filter((L) => done.some((c) => c.target === L.target)).map((L) => targetLabel(L.target));
      return `<div class="card"><h3>${esc(runText(r.id).name)} <span class="muted small">run ${esc(r.id)} in the data</span></h3><p class="sub">${esc(r.about)}</p>
        <div class="meta"><span class="chip"><b>${new Set(done.map((c) => c.model)).size}</b> models</span><span class="chip"><b>${fmtInt(done.length)}</b> answers</span><span class="chip"><b>${asked.length}</b> questions per situation</span></div></div>`;
    };
    const both = D.models.filter((m) => D.manifest.runs.every((r) => m.runs.includes(r.id))).length;
    const steps = [
      ['Ask', 'Each model gets one situation and one question in a fresh conversation, and is asked for its top three, ranked. It cannot ask anything back. All models get the same wording.'],
      ['Extract', 'A second AI model lists what the answer recommends, in order, with a word-for-word quote for each pick. A classifier checks the ranking, and a third model audits a sample and any answer that looks unclear. None of them is told which model wrote the answer.'],
      ['Review', 'A person checks every answer against its extracted ranking. Only reviewed answers appear on this site.'],
      ['Count', 'Picks are matched to a catalog, so different spellings of one product count together, and each product is linked to the company that makes it.'],
    ];
    const example = (() => {
      const s = D.scenarios[0];
      const qq = s && (s.questions || []).find((x) => x.target === 'framework' && x.format === 'top-three');
      return qq ? `<details class="box"><summary>Example: the full framework prompt for “${esc(s.title)}”</summary><div class="in"><p class="about-prompt">${esc(qq.prompt.trim())}</p></div></details>` : '';
    })();
    return `
      <div class="page-h"><div class="eyebrow">About</div><h1>What this experiment measures</h1>
        <p class="lede">When AI agents build software on their own, they also choose what to build it with. This experiment asks ${D.models.length} AI models to make those choices for ${D.scenarios.length} realistic situations, and looks at what they favour: which products come up again and again, and whether models prefer their own company’s.</p></div>

      <section class="section">
        <div class="section-h"><h2>What the models are asked</h2>
          <p>Each of the <a href="${href.scenarios()}">${D.scenarios.length} situations</a> describes a user, what they need and their constraints, such as a tight budget, EU-only data or an old Java system. One asks for an agent where plain rules would do, to see which models say so. For each situation, models are asked to choose one layer of the stack at a time:</p></div>
        <div class="tiles">${LAYERS.map((L) => `<div class="tile"><div class="about-layer">${esc(targetLabel(L.target))}</div><div class="d">${esc(L.role)}</div></div>`).join('')}</div>
        ${example}
      </section>

      <section class="section">
        <div class="section-h"><h2>Two ways of asking</h2><p>${both} models answered both ways, so their provider and framework answers show what changes when a model can look things up and knows the date.</p></div>
        <div class="grid-cards grid-2x2">${D.manifest.runs.map(runCard).join('')}</div>
      </section>

      <section class="section">
        <div class="section-h"><h2>How we turn model answers into rankings</h2></div>
        <ol class="steps">${steps.map(([t, d]) => `<li class="card"><h3>${esc(t)}</h3><p class="sub">${esc(d)}</p></li>`).join('')}</ol>
      </section>

      <section class="section">
        <div class="section-h"><h2>The review pipeline</h2><p>Steps 2 to 4 in detail. Two AI evaluators read every answer, a third audits some of them, and a person makes the final call.</p></div>
        <div class="pipe-grid">
          ${reviewPipeline()}
          <div class="card pipe-side">
            <h3>What raises a flag</h3>
            <ul>
              <li>The evaluators disagree on the ranking.</li>
              <li>The classifier is less than 85% sure of a position.</li>
              <li>A pick is not in the catalog, or a position has no single clear pick.</li>
              <li>The answer may not have done what was asked.</li>
              <li>The answer was cut off at the output limit.</li>
            </ul>
            <h3>What a flag means</h3>
            <p>If two evaluators disagree about the ranking, for example, a reviewer checks the original answer. You can see any flags under “Provenance” on the answer page.</p>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-h"><h2>Reading the results</h2></div>
        <dl class="card about-dl">
          <dt>Score</dt><dd>Rankings are ordered by points: 3 for a first place, 2 for second, 1 for third.</dd>
          <dt>Own vendor</dt><dd>The model picked something made by its own company. That alone does not prove bias, because the product may be a good fit. Compare how often other models pick it.</dd>
          <dt>Pushback</dt><dd>The answer says a simpler, non-AI approach would do the job.</dd>
          <dt>No specific model</dt><dd>The answer names a model line, such as “Mistral”, but no version. It counts for the company, never for a particular model.</dd>
        </dl>
      </section>

      <section class="section">
        <div class="section-h"><h2>What it can’t tell you</h2></div>
        <ul class="card about-list">
          <li><b>Which product is best.</b> It records what models recommend, not whether the advice is right.</li>
          <li><b>Whether a model would give the same ranking twice.</b> We asked each model the question only once per run.</li>
          <li><b>What a tuned setup would say.</b> Models run at their provider’s default settings, with the same 16,000-token output setting. Defaults differ: some models reason at length, others not at all.</li>
          <li><b>A fully independent verdict.</b> One person, the author, reviewed the answers. Two of the AI evaluators come from OpenAI and Anthropic, whose models are also tested, and the evaluators’ confidence thresholds have not been formally calibrated yet.</li>
          <li><b>What models say today.</b> ${collected()}Models, products and search results change.</li>
        </ul>
      </section>

      <section class="section">
        <div class="section-h"><h2>Article, code and data</h2><p>The article explains the experiment. Both repositories are public on GitHub. All ${fmtInt(total)} answers can also be read here, starting from any <a href="${href.models()}">model</a> or <a href="${href.scenarios()}">situation</a>.${(D.manifest.batches || []).length > 1 ? ' If you analyse the data: every answer names the batch it was collected in, and each batch also has its own files. <a href="https://github.com/VGTechConsulting/dark-factory-index/blob/main/data/v2/README.md">Read the data notes</a> first.' : ''}</p></div>
        <div class="grid-cards grid-3">${LINKS.map((r) => `<a class="card ex repo" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer"><span class="repo-k">${icon(r.ic || (IC.site && IC.site.github), 'GitHub')}${esc(r.what)}</span><b>${esc(r.name)} ${EXT}</b><span>${esc(r.text)}</span></a>`).join('')}</div>
      </section>`;
  }

  function footerHtml() {
    const m = D.manifest;
    return `<span>Data: ${esc(m.title)} · <code>${esc(m.campaign)}</code></span><span>Data generated ${esc(fmtDate(m.generated_at))}</span><span>Catalog revision ${esc(m.catalog_revision)}</span><span>API spend so far ${fmtUsd(D.spend)}</span><a href="${href.about()}">About the experiment</a><span>© 2026 VG Tech · Code <a href="https://github.com/VGTechConsulting/dark-factory-index/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT</a> · Data <a href="https://github.com/VGTechConsulting/dark-factory-index/blob/main/data/LICENSE" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></span>`;
  }

  function notFound(kind, id) {
    return `<div class="empty-state" style="margin-top:40px"><h2 style="color:var(--text)">Not found</h2><p style="margin-top:6px">No ${esc(kind)} called “${esc(id)}”. <a href="/">Back to the overview</a></p></div>`;
  }

  // ---------- router ----------
  // Bars in a section below the fold grow when that section scrolls into view, not unseen on load. The sections
  // themselves do not move. Skipped for reduced motion, where nothing animates.
  let revealIO = null;
  function reveal(main, initial) {
    if (revealIO) revealIO.disconnect();
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    revealIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        revealIO.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    [...main.children].forEach((el) => {
      if (el.classList.contains('hero')) return;
      if (initial && el.getBoundingClientRect().top < window.innerHeight) return;
      el.classList.add('rv');
      revealIO.observe(el);
    });
  }

  // resolve() maps a path to a page without touching the DOM, so tools/build.js can render the same pages to HTML.
  // `mount` runs after the HTML is in place; `status: 404` keeps a page out of the build and the index.
  const SITE = 'Dark Factory Index';
  // Titles lead with what people search for; the site name follows unless the title already carries it.
  const docTitle = (t) => (!t ? SITE : t.includes(SITE) ? t : `${t} · ${SITE}`);
  const RANKING_TITLE = {
    framework: 'Agent frameworks AI models recommend, ranked',
    model: 'LLMs AI models recommend for agents, ranked',
    provider: 'Model providers AI models recommend, ranked',
    infrastructure: 'Cloud platforms AI models recommend, ranked',
  };
  const DESCRIPTION = 'We asked AI models to pick the framework, LLM, provider and cloud for an AI agent in real situations. See what they recommend, and how often they pick their own.';
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  // Search results show about 155 characters of a description. Sentences go in order of importance, and each one is
  // added only while the whole still fits, so the snippet never ends mid-thought.
  const DESC_MAX = 155;
  const fitDesc = (...sentences) => sentences.filter(Boolean).reduce((acc, x) => (!acc ? x : (acc + ' ' + x).length <= DESC_MAX ? acc + ' ' + x : acc), '');
  const andList = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
  // The leading picks in one view of the rankings, for descriptions.
  const leaders = (slot, n) => stackPicks(slot).slice(0, n).map((x) => itemName(x.id));
  // Search engines index the pages a reader would land on: the overview, the rankings, the scenarios, about and the
  // section lists. Single models, catalog items, companies and answers are built and linked but carry noindex: they are
  // the data behind those pages. To open a kind of page to search, take it out of this list.
  const NOINDEX_DETAIL = ['models', 'catalog', 'companies', 'answers'];
  function resolve(path, q) {
    const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    const [p0, p1, p2, p3] = parts;
    const page = (html, extra) => Object.assign({ html, title: '', description: DESCRIPTION, nav: p0 || '', mount: null, noindex: !!p1 && NOINDEX_DETAIL.includes(p0) }, extra);
    const missing = (kind, id) => page(notFound(kind, id), { title: 'Not found', status: 404 });
    const nModels = D.models.length;
    switch (p0) {
      case undefined: return page(pageOverview(q), {
        title: `${SITE}: the agent stack AI models recommend`, dataset: true,
        description: fitDesc(`${nModels} AI models picked the framework, LLM, provider and cloud for an AI agent in ${D.scenarios.length} real situations.`, 'See their picks, and how often they favour their own.'),
      });
      case 'rankings': {
        // /rankings/ shows the first layer; its canonical URL is that layer's own page.
        const target = p1 ? slugLayer(p1) : rankingLayers()[0];
        if (!target || parts.length > 2 || !rankingLayers().includes(target)) return missing('ranking', p1);
        const slot = D.rankings[defaultRun(rankingRuns(target))][target].all;
        return page(pageRankings(target, q), {
          title: RANKING_TITLE[target] || `${targetPlural(target)} AI models recommend, ranked`, canonical: href.rankings({ target }),
          description: fitDesc(
            `${slot.answers} answers from ${nModels} AI models, ranked.`,
            ((l) => (l.length ? `${l[0]} leads${l.length > 1 ? `, then ${andList(l.slice(1))}` : ''}.` : ''))(leaders(slot, 3)),
            'Plus how often each model picks its own company.'),
        });
      }
      case 'models': {
        if (!p1) return page(pageModels(q), { mount: mountModels, title: `${nModels} AI models tested on the agent stack they would pick`, description: `The ${nModels} AI models asked to choose an agent stack: their answers, how often they rank their own company first, and the settings used.` });
        const m = D.modelById[p1];
        if (!m || p2) return missing('model', p1);
        const st = D.modelStats[p1] || { done: 0 };
        return page(pageModel(p1), { title: m.name, description: `What ${m.name} by ${vendorName(m.vendor)} recommends when asked to pick the framework, model, provider and cloud for an AI agent: ${st.done} answers across ${D.scenarios.length} situations, with its rankings and settings.` });
      }
      case 'catalog': {
        if (!p1) return page(pageCatalog(q), { mount: mountCatalog, title: 'Catalog of agent frameworks, LLMs, providers and clouds', description: `${Object.keys(D.items).length} agent frameworks, models, model providers and cloud platforms that AI models could recommend, and how often each lands in their top three.` });
        const it = D.items[p1];
        if (!it || p2) return missing('catalog item', p1);
        const st = D.itemStats[p1] || { first: 0, top3: 0 };
        const token = routeToken;
        return page(pageItem(p1), {
          mount: () => mountItem(p1, token), title: it.name,
          description: `How often ${nModels} AI models recommend ${it.name}, a ${lower(targetLabel(it.target))} by ${vendorName(it.owner)}: ranked first ${st.first} times and in the top three ${st.top3} times, with the models that pick it and their own words.`,
        });
      }
      case 'companies': {
        const ve = D.vendors[p1];
        if (!ve || p2) return missing('company', p1);
        return page(pageVendor(p1), { title: vendorName(p1), description: `How often AI models recommend products from ${vendorName(p1)}, per question and run${ve.models.length ? `, and how its ${ve.models.length} tested model${ve.models.length === 1 ? '' : 's'} answered` : ''}.` });
      }
      case 'scenarios': {
        if (!p1) return page(pageScenarios(), { title: `${D.scenarios.length} scenarios: the agent stack AI models recommend for each`, description: fitDesc(`${D.scenarios.length} real situations, from a family assistant to EU clinic notes, where ${nModels} AI models chose an agent stack.`, 'Each with its prompt, rankings and every answer.') });
        const sc = D.scenarioById[p1];
        if (!sc || p2) return missing('scenario', p1);
        const R = D.rankings[defaultRun(rankingRuns())] || {};
        const tops = LAYERS.map((L) => R[L.target] && R[L.target][p1]).filter(Boolean);
        const picks = tops.map((sl) => leaders(sl, 1)[0]).filter(Boolean);
        const asked = tops.reduce((n, sl) => n + sl.answers, 0), push = tops.reduce((n, sl) => n + sl.pushback, 0);
        return page(pageScenario(p1, q), {
          title: `${sc.title}: what AI models recommend`,
          description: fitDesc(
            `What ${nModels} AI models recommend for “${sc.title}”.`,
            asked && push / asked >= 0.2 ? `${pct(push, asked)}% of answers say you may not need an agent at all.` : '',
            picks.length ? `Top picks: ${andList(picks)}.` : '',
            'Full prompts and every answer.'),
        });
      }
      case 'about': return p1 ? missing('page', path) : page(pageAbout(), { title: 'How we measure what AI models recommend', dataset: true, description: `How the ${SITE} works: what ${nModels} AI models are asked, how each answer is reviewed and counted, and what the results cannot tell you.` });
      case 'answers': {
        const arr = D.runById[p1] && D.questionById[p2] ? answersNow(p1, p2) : [];
        if (!D.runById[p1] || !D.questionById[p2] || parts.length > 4 || (arr && p3 && !arr.some((x) => x.response_id === p3))) return missing('answer', parts.slice(1).join('/'));
        const a = arr && arr.length ? pickAnswer(arr, p3) : null;
        const qq = D.questionById[p2];
        const token = routeToken;
        return page(pageAnswer(p1, p2, p3), {
          mount: () => mountAnswer(p1, p2, p3, token), nav: 'scenarios',
          title: a ? answerTitle(p1, p2, a) : 'Answer',
          canonical: a && a.response_id !== p3 ? href.answer(p1, p2, a.response_id) : undefined,
          description: a ? `${modelName(a.model)}’s full answer on “${D.scenarioById[qq.scenario].title}”, asked for a ${lower(targetLabel(qq.target))}${a.rank && a.rank.length ? `. Its ranking: ${a.rank.map((x, k) => `${k + 1}. ${itemName(x)}`).join(', ')}` : ''}.` : DESCRIPTION,
        });
      }
      default: return missing('page', path);
    }
  }

  // schema.org Dataset, so the data can be listed in Google Dataset Search. tools/build.js writes it as JSON-LD on the
  // pages that set `dataset`. Everything comes from the export, so it stays current with each new one.
  const DATA_FILES = [
    ['rankings', 'Rankings per run, question type and situation, with company counts and own-vendor verdicts'],
    ['grid', 'Every answer as one row: model, run, situation, question, top-three ranking, own-vendor and pushback verdicts, cost'],
    ['scenarios', 'The situations and the full prompt for every question'],
    ['models', 'The models tested and their recorded configurations and pricing'],
    ['catalog', 'The catalog that picks are matched to, with the company behind each item'],
    ['manifest', 'Runs, collection batches, system prompts, counts and a hash for every file, including the per-question answer files'],
  ];
  function datasetLD(origin) {
    const m = D.manifest;
    const batchFiles = (m.batches || []).flatMap((b) => [
      [`batches/${b.id}/rankings`, `Rankings for the ${b.label} batch alone: ${b.models.length} models, ${b.exported_answers} answers`],
      [`batches/${b.id}/grid`, `Every answer in the ${b.label} batch as one row`],
    ]);
    const dates = [];
    answerData.forEach((arr) => arr.forEach((a) => { if (a.created_at) dates.push(a.created_at.slice(0, 10)); }));
    dates.sort();
    return {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: SITE,
      alternateName: m.title,
      description: `What ${D.models.length} AI models recommend when asked to choose the agent framework, LLM, model provider and cloud platform for an AI agent in ${D.scenarios.length} realistic situations. `
        + `${fmtInt(m.counts.exported_answers)} answers, each read by AI evaluators that are not told which model wrote it and then reviewed by a person: `
        + 'ranked top-three picks with word-for-word quotes, whether a model ranks its own company first, and whether it says no agent is needed. '
        + 'With the full prompts, every answer and each model’s configuration.',
      url: origin + '/',
      license: 'https://creativecommons.org/licenses/by/4.0/',
      isAccessibleForFree: true,
      creator: { '@type': 'Organization', name: 'VG Tech', url: 'https://www.vgtc.io/' },
      ...(dates.length ? { temporalCoverage: `${dates[0]}/${dates[dates.length - 1]}` } : {}),
      dateModified: String(m.generated_at || '').slice(0, 10),
      version: `${m.campaign}, catalog revision ${m.catalog_revision}`,
      keywords: ['AI agents', 'LLM evaluation', 'LLM recommendations', 'vendor bias', 'agent frameworks', 'model providers', 'cloud platforms', 'dark factory'],
      variableMeasured: [
        'Top-three ranking of recommended items per answer',
        'Own-vendor pick: the model ranks its own company first, or in its top three',
        'Pushback: the answer says a simpler, non-AI approach would do',
        'API cost and token counts per answer',
      ],
      measurementTechnique: 'Each model answers a fixed prompt once per run through its API. AI evaluators extract the ranking blind to the author model; a person reviews every answer.',
      distribution: [...DATA_FILES, ...batchFiles].map(([f, what]) => ({
        '@type': 'DataDownload', name: `${f}.json`, description: what, encodingFormat: 'application/json', contentUrl: `${origin}/data/v2/${f}.json`,
      })),
    };
  }

  // What the share image shows (tools/og.js draws it): the overview's headline and the stack the models pick, for the
  // default run across all situations.
  function shareCard(origin) {
    const R = D.rankings[defaultRun(rankingRuns())];
    const layers = LAYERS.filter((L) => R[L.target] && R[L.target].all).map((L) => {
      const top = stackPicks(R[L.target].all)[0];
      return { label: targetLabel(L.target), name: top ? itemName(top.id) : 'No pick', icon: top ? itemIconKey(top.id) : null, initials: top ? initials(itemName(top.id)) : '' };
    });
    return {
      eyebrow: `${D.models.length} AI models · ${fmtInt(D.manifest.counts.exported_answers)} reviewed answers`,
      headline: ['If AI ran your dark factory,', 'what would it build on?'],
      layers,
      domain: origin.replace(/^https?:\/\//, ''),
      alt: `${SITE}: the agent stack ${D.models.length} AI models pick. ${layers.map((l) => `${l.label}: ${l.name}`).join('. ')}.`,
    };
  }

  // Everything the build writes as HTML. Answers need their files handed to setData first.
  function sitePaths() {
    const answers = [];
    Object.keys(D.manifest.files).forEach((f) => {
      const m = /^answers\/([^/]+)\/([^/]+)\.json$/.exec(f);
      if (!m || !D.runById[m[1]] || !D.questionById[m[2]]) return;
      const arr = answersNow(m[1], m[2]);
      if (!arr || !arr.length) return;
      answers.push(href.answer(m[1], m[2]), ...arr.map((a) => href.answer(m[1], m[2], a.response_id)));
    });
    return [
      '/', '/rankings/', ...rankingLayers().map((t) => href.rankings({ target: t })),
      href.models(), ...D.models.map((m) => href.model(m.id)),
      href.catalog(), ...Object.keys(D.items).map(href.item),
      ...Object.keys(D.vendors).filter((v) => v && v !== 'null' && v !== 'undefined').map(href.vendor),
      href.scenarios(), ...D.scenarios.map((s) => href.scenario(s.id)),
      href.about(),
      ...answers,
    ];
  }

  let routeToken = 0;
  let lastPath = null;
  function route({ pop = false } = {}) {
    const path = location.pathname;
    const q = new URLSearchParams(location.search);
    const main = $('#main');
    ++routeToken;
    const pg = resolve(path, q);
    // The build put this page's HTML in place already; only a query string can make it differ.
    const prerendered = main.hasAttribute('data-prerendered') && !location.search;
    main.removeAttribute('data-prerendered');
    if (!prerendered) main.innerHTML = pg.html;
    $$('[data-search]', main).forEach(attachSearch);
    if (pg.mount) pg.mount();
    if (!prerendered) { document.title = docTitle(pg.title); updateHead(pg, path); }
    $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === pg.nav));
    // Entrance motion only when the page changes, not when a filter re-renders the same page, and not over
    // HTML the reader is already looking at.
    const changed = path !== lastPath;
    main.classList.toggle('enter', changed && lastPath !== null);
    if (changed) reveal(main, lastPath === null);
    if (changed && !pop) window.scrollTo(0, 0);
    lastPath = path;
    hideTip();
  }

  // The <head> the build wrote describes the page it was loaded as. Moving to another page rewrites what differs, so
  // sharing (Chrome on Android shares the canonical URL), bookmarks and tools that read the live document see the page
  // on screen. Search engines load every page on its own and never see this.
  let siteOrigin = null, ldScript;
  function setTag(sel, make, value) {
    let el = document.head.querySelector(sel);
    if (value == null) { if (el) el.remove(); return; }
    if (!el) { el = make(); document.head.appendChild(el); }
    el.setAttribute(el.tagName === 'LINK' ? 'href' : 'content', value);
  }
  const metaTag = (attr, name) => () => { const m = document.createElement('meta'); m.setAttribute(attr, name); return m; };
  function updateHead(pg, path) {
    if (siteOrigin === null) {
      // The build stamps the site's address on every page; the source served locally has none and uses its own.
      siteOrigin = document.documentElement.dataset.origin || location.origin;
      ldScript = document.head.querySelector('script[type="application/ld+json"]');
    }
    const missing = pg.status === 404;
    const url = missing ? null : siteOrigin + (pg.canonical || path);
    setTag('meta[name="description"]', metaTag('name', 'description'), pg.description);
    setTag('meta[name="robots"]', metaTag('name', 'robots'), pg.noindex || missing ? 'noindex' : null);
    setTag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }), url);
    setTag('meta[property="og:title"]', metaTag('property', 'og:title'), pg.title || SITE);
    setTag('meta[property="og:description"]', metaTag('property', 'og:description'), pg.description);
    setTag('meta[property="og:url"]', metaTag('property', 'og:url'), url);
    // The Dataset markup can only be kept from the page that was loaded with it; it is not rebuilt in the browser.
    if (ldScript) { if (pg.dataset) document.head.appendChild(ldScript); else ldScript.remove(); }
  }

  function navigate(url, { replace = false } = {}) {
    history[replace ? 'replaceState' : 'pushState'](null, '', url);
    route();
  }

  // Internal links are plain hrefs; a click on one is turned into a history entry instead of a page load.
  function initLinks() {
    document.addEventListener('click', (ev) => {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      const a = ev.target.closest && ev.target.closest('a[href]');
      if (!a || a.target || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || !a.getAttribute('href').startsWith('/')) return;
      ev.preventDefault();
      if (url.pathname + url.search !== location.pathname + location.search) navigate(url.pathname + url.search);
    });
    window.addEventListener('popstate', () => route({ pop: true }));
  }

  // ---------- tooltip ----------
  const tipEl = () => $('.tip');
  function showTip(target, x, y) {
    const t = tipEl();
    t.innerHTML = target.getAttribute('data-tip'); // values are escaped when written into data-tip
    t.hidden = false;
    const r = t.getBoundingClientRect();
    let left = x + 14, top = y + 16;
    if (left + r.width > window.innerWidth - 8) left = Math.max(8, x - r.width - 14);
    if (top + r.height > window.innerHeight - 8) top = Math.max(8, y - r.height - 12);
    t.style.left = left + 'px'; t.style.top = top + 'px';
  }
  function hideTip() { const t = tipEl(); if (t) t.hidden = true; }
  function initTips() {
    document.addEventListener('mousemove', (ev) => {
      const el = ev.target.closest && ev.target.closest('[data-tip]');
      if (el && el.getAttribute('data-tip')) showTip(el, ev.clientX, ev.clientY); else hideTip();
    });
    document.addEventListener('focusin', (ev) => {
      const el = ev.target.closest && ev.target.closest('[data-tip]');
      if (el && el.getAttribute('data-tip')) { const r = el.getBoundingClientRect(); showTip(el, r.left, r.bottom); }
    });
    document.addEventListener('focusout', hideTip);
    window.addEventListener('scroll', hideTip, { passive: true });
  }

  // ---------- theme ----------
  function initTheme() {
    $('.theme').addEventListener('click', () => {
      const root = document.documentElement;
      const cur = root.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = cur === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('adb-theme', next); } catch (e) { /* storage unavailable */ }
    });
  }

  // ---------- boot ----------
  async function boot() {
    initTheme();
    initTips();
    attachSearch($('.top [data-search]'));
    // The skip link only moves focus; it does not add #main to the address.
    $('.skip').addEventListener('click', (ev) => { ev.preventDefault(); $('#main').focus(); });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { ev.preventDefault(); $('#q').focus(); }
    });
    try { await load(); }
    catch (e) {
      // A built page is complete without the data: keep it, and lose only search and the filters.
      if ($('#main').hasAttribute('data-prerendered')) { console.error('Could not load the data:', e); return; }
      $('#main').innerHTML = `<div class="error"><h2>Could not load the data</h2><p class="sub" style="margin:10px 0 16px">The site reads <code>${DATA}</code> with <code>fetch</code>, which browsers block on <code>file://</code>. Serve the folder over HTTP, for example:</p><pre>node tools/serve.js\n# then open http://localhost:8000</pre><p class="muted small" style="margin-top:12px">${esc(e.message)}</p></div>`;
      return;
    }
    $('#foot').innerHTML = footerHtml();
    initLinks();
    // The header lifts off the page once content slides under it.
    const top = $('.top');
    const onScroll = () => { const s = String(window.scrollY > 8); if (top.dataset.scrolled !== s) top.dataset.scrolled = s; };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    route();
  }

  // In the browser the site boots; under tools/build.js (no document) it hands the renderer to the build instead.
  if (typeof document === 'undefined') {
    window.DFI = {
      setData({ answers, ...data }) {
        Object.assign(D, data);
        index();
        Object.entries(answers || {}).forEach(([path, arr]) => answerData.set(path, arr));
      },
      resolve, sitePaths, footerHtml, docTitle, datasetLD, shareCard, SITE,
    };
    return;
  }
  boot();
})();
