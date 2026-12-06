#!/usr/bin/env node
/* Serve the site locally the way GitHub Pages serves it: a folder answers with its index.html, and anything else
   that does not exist gets 404.html (or index.html when there is none) so the router can render it.

   Usage: node tools/serve.js            # the source: every page renders in the browser, edits show on reload
          node tools/serve.js dist       # the build: what will be published (run node tools/build.js first)
          PORT=9000 node tools/serve.js  */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', process.argv[2] || '.');
const PORT = Number(process.env.PORT) || 8000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon',
};

function send(res, status, file) {
  res.writeHead(status, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end(); return; }
  const file = path.join(ROOT, p);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (stat && stat.isFile()) return send(res, 200, file);
  if (stat && stat.isDirectory()) {
    if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '') }).end(); return; }
    if (fs.existsSync(path.join(file, 'index.html'))) return send(res, 200, path.join(file, 'index.html'));
  }
  const fallback = fs.existsSync(path.join(ROOT, '404.html')) ? '404.html' : 'index.html';
  send(res, fallback === '404.html' ? 404 : 200, path.join(ROOT, fallback));
}).listen(PORT, () => console.log(`Serving ${path.relative(process.cwd(), ROOT) || '.'} at http://localhost:${PORT}`));
