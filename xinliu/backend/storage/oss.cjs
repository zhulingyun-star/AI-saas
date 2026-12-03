'use strict';

const crypto = require('node:crypto');

function encodePath(value) {
  return String(value).split('/').map(part => encodeURIComponent(part)).join('/');
}

function createOssStorage(environment = process.env) {
  const bucket = String(environment.XINLIU_OSS_BUCKET || '').trim();
  const endpoint = String(environment.XINLIU_OSS_ENDPOINT || '').trim().replace(/\/$/, '');
  const accessKeyId = String(environment.XINLIU_OSS_ACCESS_KEY_ID || '').trim();
  const accessKeySecret = String(environment.XINLIU_OSS_ACCESS_KEY_SECRET || '');
  const prefix = String(environment.XINLIU_OSS_PREFIX || 'xinliu').trim().replace(/^\/+|\/+$/g, '');
  const enabled = Boolean(bucket && endpoint && accessKeyId && accessKeySecret);

  if (!enabled) return { enabled: false, bucket: bucket || null, prefix: prefix || null };
  let endpointUrl;
  try { endpointUrl = new URL(endpoint); } catch { throw new Error('XINLIU_OSS_ENDPOINT 不是有效URL'); }
  if (!['http:', 'https:'].includes(endpointUrl.protocol)) throw new Error('XINLIU_OSS_ENDPOINT 仅支持HTTP或HTTPS');
  const alreadyVirtualHosted = endpointUrl.hostname.startsWith(`${bucket}.`);
  const virtualHost = endpointUrl.hostname.endsWith('.aliyuncs.com') && !alreadyVirtualHosted
    ? `${bucket}.${endpointUrl.hostname}` : endpointUrl.hostname;
  const virtualHosted = alreadyVirtualHosted || virtualHost !== endpointUrl.hostname;

  function objectKey(name) { return prefix ? `${prefix}/${name}` : name; }
  function signedHeaders(method, key, contentType, contentLength) {
    const date = new Date().toUTCString();
    const headers = { Date: date, Host: `${virtualHost}${endpointUrl.port ? `:${endpointUrl.port}` : ''}` };
    if (contentType) headers['Content-Type'] = contentType;
    if (contentLength != null) headers['Content-Length'] = String(contentLength);
    const canonical = Object.entries(headers)
      .filter(([name]) => name.toLowerCase().startsWith('x-oss-'))
      .sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()))
      .map(([name, value]) => `${name.toLowerCase()}:${String(value).trim().replace(/[ \t]+/g, ' ')}`)
      .join('\n');
    // Alibaba OSS V1 signing keeps the bucket in CanonicalizedResource even
    // when the HTTP request uses the bucket's virtual-hosted domain.
    const resource = `/${bucket}/${encodePath(key)}`;
    const stringToSign = `${method}\n\n${contentType || ''}\n${date}\n${canonical ? `${canonical}\n` : ''}${resource}`;
    const signature = crypto.createHmac('sha1', accessKeySecret).update(stringToSign).digest('base64');
    headers.Authorization = `OSS ${accessKeyId}:${signature}`;
    return headers;
  }
  async function request(method, name, body, contentType) {
    const key = objectKey(name);
    const url = new URL(endpointUrl.href);
    url.hostname = virtualHost;
    url.pathname = virtualHosted ? `/${encodePath(key)}` : `/${encodePath(bucket)}/${encodePath(key)}`;
    const bytes = body == null ? null : Buffer.from(body);
    const response = await fetch(url, {
      method,
      headers: signedHeaders(method, key, contentType, bytes?.length ?? 0),
      body: bytes,
      redirect: 'error',
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500).replace(/\s+/g, ' ');
      const error = new Error(`阿里云OSS ${method} ${name} 失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`);
      error.status = response.status;
      throw error;
    }
    return response;
  }
  return {
    enabled: true,
    bucket,
    prefix: prefix || null,
    objectKey,
    async put(name, bytes, contentType) { await request('PUT', name, bytes, contentType || 'application/octet-stream'); },
    async get(name) { return Buffer.from(await (await request('GET', name, null, '')).arrayBuffer()); },
    async head(name) { await request('HEAD', name, null, ''); }
  };
}

module.exports = { createOssStorage };
