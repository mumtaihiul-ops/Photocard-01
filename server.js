// Local dev server:  node server.js   ->  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const handler = require('./api/fetch.js');

const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.png':'image/png', '.woff2':'font/woff2', '.css':'text/css' };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/fetch') {
    req.query = Object.fromEntries(u.searchParams);
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); };
    const send = res.send; res.send = b => res.end(b);
    const orig = res.status;
    // emulate res.status(200).json(...) used by the handler
    res.status = c => { res.statusCode = c; return Object.assign(res, { json: o => { res.setHeader('Content-Type','application/json; charset=utf-8'); res.end(JSON.stringify(o)); } }); };
    return handler(req, res);
  }
  let f = path.join(__dirname, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(__dirname) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
