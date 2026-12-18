// Локальный сервер для разработки (на Vercel он не нужен: там работает api/summarize.js).
const http = require('http');
const fs = require('fs');
const path = require('path');
try { process.loadEnvFile?.('.env'); } catch {}
const handler = require('./api/summarize');

const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

http.createServer(async (req, res) => {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); };

  if (req.url.startsWith('/api/summarize')) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    try { req.body = JSON.parse(raw || '{}'); } catch { req.body = {}; }
    return handler(req, res);
  }
  const file = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : path.normalize(req.url));
  if (!file.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(file)) return res.status(404).end('Not found');
  res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
