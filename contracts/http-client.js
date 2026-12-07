'use strict';

// 节点之间、后端与节点之间的内部调用统一走原生 http 模块，避免受系统代理与 fetch 连接池影响。
const http = require('http');

function requestJson(port, apiPath, options) {
  const opts = options || {};
  return new Promise((resolve, reject) => {
    const payload = opts.body ? JSON.stringify(opts.body) : null;
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: apiPath,
      method: opts.method || 'GET',
      timeout: opts.timeout || 2000,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : {}
    }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = data ? JSON.parse(data) : null; } catch (err) { parsed = null; }
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

module.exports = { requestJson };
