const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createOssStorage } = require('../storage/oss.cjs');

test('OSS未配置时保持本地模式', () => {
  const storage = createOssStorage({});
  assert.equal(storage.enabled, false);
});

test('OSS对象使用签名请求写入并回读', async () => {
  const objects = new Map();
  const requests = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ method: request.method, url: request.url, authorization: request.headers.authorization });
    const key = decodeURIComponent(request.url.split('/').slice(3).join('/'));
    if (request.method === 'PUT') objects.set(key, Buffer.concat(chunks));
    if (request.method === 'GET' && !objects.has(key)) { response.writeHead(404); response.end(); return; }
    response.writeHead(200); response.end(request.method === 'GET' ? objects.get(key) : undefined);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const storage = createOssStorage({
      XINLIU_OSS_BUCKET: 'caiwenli',
      XINLIU_OSS_ENDPOINT: `http://127.0.0.1:${server.address().port}`,
      XINLIU_OSS_ACCESS_KEY_ID: 'test-id',
      XINLIU_OSS_ACCESS_KEY_SECRET: 'test-secret',
      XINLIU_OSS_PREFIX: 'xinliu'
    });
    await storage.put('asset one.bin', Buffer.from('hello'), 'application/octet-stream');
    assert.equal((await storage.get('asset one.bin')).toString(), 'hello');
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, '/caiwenli/xinliu/asset%20one.bin');
    assert.match(requests[0].authorization, /^OSS test-id:/);
    assert.match(requests[1].authorization, /^OSS test-id:/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
