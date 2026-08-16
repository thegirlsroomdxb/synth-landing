/* Range-capable static dev server for the synth-landing draft.
   python -m http.server sends no Accept-Ranges, which stops Chromium from
   seeking the scrub video (the page looks broken locally while being fine
   on GitHub Pages). This serves 206s like production does.
   Usage: node serve.mjs [port]   (default 8768) */

import http from 'http';
import { stat, open as fopen, readFile } from 'fs/promises';
import { join, extname, dirname, normalize } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = +(process.argv[2] || 8768);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json'
};

http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = join(ROOT, normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    const st = await stat(file);
    const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
    /* never cache code during dev: a stale site.js against fresh CSS makes
       ghost bugs that survive normal reloads */
    const cache = /\.(html|css|js)$/i.test(file) ? 'no-store' : 'public, max-age=60';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? +range[1] : Math.max(0, st.size - +range[2]);
      const end = Math.min(range[2] && range[1] ? +range[2] : st.size - 1, st.size - 1);
      const fh = await fopen(file);
      const buf = Buffer.alloc(end - start + 1);
      await fh.read(buf, 0, buf.length, start);
      await fh.close();
      res.writeHead(206, {
        'content-type': type, 'accept-ranges': 'bytes', 'cache-control': cache,
        'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': buf.length
      });
      res.end(buf);
    } else {
      res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': cache, 'content-length': st.size });
      res.end(await readFile(file));
    }
  } catch (e) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}).listen(PORT, () => console.log(`synth-landing draft with Range support on http://localhost:${PORT}`));
