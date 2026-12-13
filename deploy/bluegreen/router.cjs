'use strict';
// 光影云蓝绿入口：对外只开这一个端口，把每个新请求转给当前在线的槽（blue / green）。
// 切换 = 改写 slots/active；已经在路上的请求继续走原来的槽，不会被掐断。
// 这个文件尽量少改：改它就得重启入口，会断开当时的连接。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const slots = path.resolve(process.env.SLOTS_DIR || path.join(__dirname, 'slots'));
const port = Number(process.env.ROUTER_PORT || 58271);
const host = process.env.ROUTER_HOST || '0.0.0.0';

let cache = { at: 0, slot: '', port: 0 };
function target() {
  const now = Date.now();
  if (now - cache.at < 500 && cache.port) return cache;
  try {
    const slot = fs.readFileSync(path.join(slots, 'active'), 'utf8').trim();
    if (!/^(blue|green)$/.test(slot)) throw Error('bad slot');
    const env = fs.readFileSync(path.join(slots, slot + '.env'), 'utf8');
    const webPort = Number((env.match(/^WEB_PORT=(\d+)$/m) || [])[1]);
    if (!webPort) throw Error('no WEB_PORT');
    cache = { at: now, slot, port: webPort };
  } catch (e) {
    if (!cache.port) throw e; // 读不到新配置时沿用上一次的，不让入口跟着坏
  }
  return cache;
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });
const server = http.createServer((req, res) => {
  let t;
  try { t = target(); } catch { res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' }); res.end('{"message":"服务正在切换，请稍后重试"}'); return; }
  const forwarded = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
  const upstream = http.request({ host: '127.0.0.1', port: t.port, method: req.method, path: req.url, agent,
    headers: { ...req.headers, 'x-forwarded-for': forwarded, 'x-lightshadow-slot': t.slot } }, response => {
    res.writeHead(response.statusCode, response.headers); response.pipe(res);
  });
  upstream.setTimeout(340000, () => upstream.destroy());
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end('{"message":"后端暂不可用，请稍后重试"}');
  });
  req.on('aborted', () => upstream.destroy());
  req.pipe(upstream);
});
server.keepAliveTimeout = 5000;
server.listen(port, host, () => console.log(`蓝绿入口就绪 ${host}:${port}，槽目录 ${slots}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => server.close(() => process.exit(0)));
