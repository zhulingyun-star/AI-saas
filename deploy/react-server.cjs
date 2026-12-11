'use strict';
// Production React assets and same-origin Java API proxy. No model credentials here.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.env.WEB_ROOT || path.join(__dirname, '../fronted/dist'));
const backend = new URL(process.env.JAVA_API_URL || 'http://127.0.0.1:8081');
if (backend.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(backend.hostname)) throw Error('Java API must use loopback');
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.mp4':'video/mp4', '.csv':'text/csv; charset=utf-8', '.json':'application/json; charset=utf-8', '.ico':'image/x-icon', '.woff2':'font/woff2' };
const server = http.createServer((req, res) => {
  if (!req.url.startsWith('/') || req.url.startsWith('//')) {res.writeHead(400);res.end();return;}
  const target = new URL(req.url, 'http://localhost');
  const pathname = target.pathname;
  if (pathname.startsWith('/api/') || pathname === '/actuator/health') {
    const upstream = http.request({ hostname:backend.hostname,port:backend.port,method:req.method,path:pathname+target.search,headers:{...req.headers,host:backend.host} }, response => {
      res.writeHead(response.statusCode, response.headers); response.pipe(res);
    });
    upstream.setTimeout(330000, () => upstream.destroy());
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(502, {'Content-Type':'application/json; charset=utf-8'}); res.end('{"message":"后端暂不可用，请稍后重试"}'); });
    req.on('aborted', () => upstream.destroy());req.pipe(upstream);return;
  }
  if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405);res.end();return;}
  let file;
  try {file=path.resolve(root, '.'+decodeURIComponent(pathname));} catch {res.writeHead(400);res.end();return;}
  if (!file.startsWith(root+path.sep) && file !== root) {res.writeHead(403);res.end();return;}
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    if (path.extname(pathname)) {res.writeHead(404);res.end();return;}
    file=path.join(root,'index.html');
  }
  res.writeHead(200, {'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'",'Cache-Control':path.basename(file)==='index.html'?'no-store':'public, max-age=3600'});
  if(req.method==='HEAD')res.end();else fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
});
server.listen(Number(process.env.WEB_PORT||58271),process.env.WEB_HOST||'127.0.0.1',()=>console.log('React frontend proxy ready'));
for(const event of ['SIGTERM','SIGINT'])process.on(event,()=>server.close(()=>process.exit(0)));
