'use strict';

// 业务后端：对外提供溯源与存证 REST 接口，对内作为独立客户端访问联盟链的每一个节点。
const http = require('http');
const fs = require('fs');
const path = require('path');
const { NODES } = require('../contracts/config');
const { hashTx } = require('../contracts/chain-core');
const { requestJson } = require('../contracts/http-client');

const PORT = Number(process.env.API_PORT || 4000);
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

const ROLE_TO_NODE = {};
Object.values(NODES).forEach(n => { ROLE_TO_NODE[n.role] = n.id; });

function sendJson(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function callNode(nodeId, apiPath, options) {
  const node = NODES[nodeId];
  const { status, data } = await requestJson(node.port, apiPath, {
    method: (options && options.method) || 'GET',
    body: options && options.body,
    timeout: 5000
  });
  return { status, data };
}

async function allNodeStatus() {
  return Promise.all(Object.values(NODES).map(async node => {
    try {
      const { data } = await callNode(node.id, '/rpc/status');
      return Object.assign({}, data, { online: true });
    } catch (err) {
      return {
        nodeId: node.id,
        name: node.name,
        org: node.org,
        role: node.role,
        port: node.port,
        online: false,
        height: null,
        chainValid: false
      };
    }
  }));
}

function makeTx(type, event, batchNo, role, actor, payload, timestamp) {
  const body = { type, event, batchNo, role, actor, payload, timestamp: timestamp || new Date().toISOString() };
  return Object.assign({ txId: hashTx(body) }, body);
}

// 以链上交易为唯一事实来源，重建商品档案与流转轨迹
function buildIndex(blocks) {
  const products = new Map();
  blocks.forEach(block => {
    block.txs.forEach(tx => {
      const record = {
        txId: tx.txId,
        type: tx.type,
        event: tx.event,
        batchNo: tx.batchNo,
        role: tx.role,
        actor: tx.actor,
        payload: tx.payload || {},
        timestamp: tx.timestamp,
        height: block.height,
        blockHash: block.hash,
        blockTime: block.timestamp,
        proposer: block.proposer
      };
      if (tx.type === 'SP_REG') {
        products.set(tx.batchNo, {
          batchNo: tx.batchNo,
          name: tx.payload.name,
          category: tx.payload.category,
          origin: tx.payload.origin,
          weight: tx.payload.weight,
          spec: tx.payload.spec,
          supplier: tx.payload.supplier,
          logistics: tx.payload.logistics,
          customsDeclNo: tx.payload.customsDeclNo,
          status: tx.payload.status || '待装运',
          createdAt: block.timestamp,
          updatedAt: block.timestamp,
          lastEvent: tx.event,
          events: [record]
        });
      } else if (products.has(tx.batchNo)) {
        const product = products.get(tx.batchNo);
        product.events.push(record);
        product.status = tx.payload.status || product.status;
        product.updatedAt = block.timestamp;
        product.lastEvent = tx.event;
      }
    });
  });
  return products;
}

async function loadChain() {
  const statuses = await allNodeStatus();
  const online = statuses.filter(s => s.online);
  if (online.length === 0) {
    throw new Error('联盟链节点均不可达，请先启动 contracts/start-all.js');
  }
  const primary = online.sort((a, b) => (b.height || 0) - (a.height || 0))[0];
  const { data } = await callNode(primary.nodeId, '/rpc/chain');
  return { primary, statuses, blocks: data.blocks };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const file = path.normalize(path.join(FRONTEND_DIR, rel));
  if (!file.startsWith(FRONTEND_DIR)) {
    res.writeHead(403); res.end('forbidden'); return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' });
    res.end();
    return;
  }

  try {
    if (pathname === '/api/jiankang') {
      return sendJson(res, 200, {
        ok: true,
        service: '自贸港跨境商品溯源与存证系统',
        version: '1.0.0',
        chain: 'self-developed-permissioned-chain',
        time: new Date().toISOString()
      });
    }

    if (pathname === '/api/jiedian/zhuangtai') {
      const statuses = await allNodeStatus();
      const heights = statuses.filter(s => s.online).map(s => s.height);
      return sendJson(res, 200, {
        ok: true,
        nodes: statuses.map(s => ({
          nodeId: s.nodeId,
          name: s.name,
          org: s.org,
          role: s.role,
          port: s.port,
          online: s.online !== false,
          height: s.height,
          lastHash: s.lastHash,
          lastBlockTime: s.lastBlockTime,
          txCount: s.txCount,
          chainValid: s.chainValid,
          peers: s.peers || []
        })),
        height: heights.length ? Math.max(...heights) : 0,
        consistent: heights.length === 3 && new Set(heights).size === 1,
        onlineCount: statuses.filter(s => s.online).length
      });
    }

    if (pathname.startsWith('/api/jiedian/tongbu/') && req.method === 'POST') {
      const key = decodeURIComponent(pathname.split('/').pop());
      const nodeId = ROLE_TO_NODE[key] || (NODES[key] ? key : null);
      if (!nodeId) return sendJson(res, 400, { ok: false, message: '未知的业务角色：' + key });
      const { data } = await callNode(nodeId, '/rpc/sync', { method: 'POST', body: {} });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/jiedian/qukuai') {
      const { primary, statuses, blocks } = await loadChain();
      return sendJson(res, 200, {
        ok: true,
        node: primary.nodeId,
        height: blocks.length - 1,
        txCount: blocks.reduce((s, b) => s + b.txs.length, 0),
        blocks: blocks.map(b => ({
          height: b.height,
          hash: b.hash,
          prevHash: b.prevHash,
          merkleRoot: b.merkleRoot,
          timestamp: b.timestamp,
          proposer: b.proposer,
          txCount: b.txs.length,
          txs: b.txs
        })),
        nodes: statuses.map(s => ({ nodeId: s.nodeId, role: s.role, height: s.height, online: s.online !== false }))
      });
    }

    if (pathname === '/api/shangpin' && req.method === 'GET') {
      const { blocks } = await loadChain();
      const products = Array.from(buildIndex(blocks).values())
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .map(p => ({
          batchNo: p.batchNo,
          name: p.name,
          category: p.category,
          origin: p.origin,
          weight: p.weight,
          spec: p.spec,
          supplier: p.supplier,
          logistics: p.logistics,
          customsDeclNo: p.customsDeclNo,
          status: p.status,
          lastEvent: p.lastEvent,
          eventCount: p.events.length,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt
        }));
      return sendJson(res, 200, { ok: true, total: products.length, products });
    }

    if (pathname === '/api/shangpin' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.batchNo || !body.name) {
        return sendJson(res, 400, { ok: false, message: '批次号与商品名称为必填项' });
      }
      const { blocks } = await loadChain();
      if (buildIndex(blocks).has(body.batchNo)) {
        return sendJson(res, 409, { ok: false, message: '该批次号已存在，链上批次号不可重复' });
      }
      const payload = {
        name: body.name,
        category: body.category || '进口食品',
        origin: body.origin || '',
        weight: body.weight || '',
        spec: body.spec || '',
        supplier: body.supplier || NODES.node1.org,
        logistics: body.logistics || NODES.node2.org,
        customsDeclNo: body.customsDeclNo || '',
        status: '待装运'
      };
      const tx = makeTx('SP_REG', '商品批次建档', body.batchNo, '供应商', payload.supplier, payload, body.blockTime);
      const { data } = await callNode('node1', '/rpc/tx', { method: 'POST', body: { tx, blockTime: body.blockTime } });
      return sendJson(res, 200, { ok: true, txId: tx.txId, block: data });
    }

    if (pathname === '/api/suyuan/shijian' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.batchNo || !body.role || !body.event) {
        return sendJson(res, 400, { ok: false, message: '批次号、业务身份与事件名称为必填项' });
      }
      const nodeId = ROLE_TO_NODE[body.role];
      if (!nodeId) return sendJson(res, 400, { ok: false, message: '未知的业务身份：' + body.role });
      const { blocks } = await loadChain();
      if (!buildIndex(blocks).has(body.batchNo)) {
        return sendJson(res, 404, { ok: false, message: '链上不存在该批次，请先由供应商建档' });
      }
      const type = body.role === '供应商' ? 'SP_REG' : body.role === '物流企业' ? 'LOGISTICS' : 'CUSTOMS';
      const payload = Object.assign({ status: body.status || '流转中' }, body.payload || {});
      const tx = makeTx(type, body.event, body.batchNo, body.role, body.actor || NODES[nodeId].org, payload, body.blockTime);
      const { data } = await callNode(nodeId, '/rpc/tx', { method: 'POST', body: { tx, blockTime: body.blockTime } });
      return sendJson(res, 200, { ok: true, txId: tx.txId, block: data });
    }

    if (pathname.startsWith('/api/suyuan/') && req.method === 'GET') {
      const batchNo = decodeURIComponent(pathname.split('/').pop());
      const { blocks, primary } = await loadChain();
      const product = buildIndex(blocks).get(batchNo);
      if (!product) return sendJson(res, 404, { ok: false, message: '未找到该批次的链上记录' });
      return sendJson(res, 200, {
        ok: true,
        batchNo,
        node: primary.nodeId,
        product: {
          batchNo: product.batchNo,
          name: product.name,
          category: product.category,
          origin: product.origin,
          weight: product.weight,
          spec: product.spec,
          supplier: product.supplier,
          logistics: product.logistics,
          customsDeclNo: product.customsDeclNo,
          status: product.status
        },
        events: product.events.map(e => ({
          txId: e.txId,
          event: e.event,
          role: e.role,
          actor: e.actor,
          payload: e.payload,
          timestamp: e.timestamp,
          height: e.height,
          blockHash: e.blockHash,
          blockTime: e.blockTime
        }))
      });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { ok: false, message: '接口不存在：' + pathname });
    }

    return serveStatic(req, res, pathname);
  } catch (err) {
    return sendJson(res, 500, { ok: false, message: err.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[backend] API 已启动：http://127.0.0.1:' + PORT + '/api');
  console.log('[backend] 前端页面：http://127.0.0.1:' + PORT + '/');
});
