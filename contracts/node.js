'use strict';

// 联盟链节点进程：对外提供 RPC（状态、账本、交易上链、区块接收、链同步）。
const http = require('http');
const { Chain } = require('./chain-core');
const { NODES } = require('./config');
const { requestJson } = require('./http-client');

const nodeId = process.env.NODE_ID || 'node1';
const node = NODES[nodeId];

if (!node) {
  console.error('未知节点：' + nodeId);
  process.exit(1);
}

const chain = new Chain(node);
const startedAt = new Date().toISOString();

function json(res, code, data) {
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
        reject(new Error('body too large'));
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

async function peerStatus(peerId) {
  const peer = NODES[peerId];
  try {
    const { data } = await requestJson(peer.port, '/rpc/status?brief=1', { timeout: 1200 });
    return { nodeId: peer.id, role: peer.role, org: peer.org, online: true, height: data.height, lastBlockTime: data.lastBlockTime };
  } catch (err) {
    return { nodeId: peer.id, role: peer.role, org: peer.org, online: false, height: null, lastBlockTime: null };
  }
}

async function broadcastBlock(block) {
  await Promise.all(node.peers.map(async peerId => {
    const peer = NODES[peerId];
    try {
      await requestJson(peer.port, '/rpc/block', { method: 'POST', body: { block }, timeout: 1500 });
    } catch (err) {
      console.error('[p2p] 广播到 ' + peerId + ' 失败：' + err.message);
    }
  }));
}

async function pullFromPeers() {
  let adopted = null;
  for (const peerId of node.peers) {
    const peer = NODES[peerId];
    try {
      const { data } = await requestJson(peer.port, '/rpc/chain', { timeout: 2500 });
      if (data && Array.isArray(data.blocks) && data.blocks.length > chain.blocks.length) {
        if (chain.replace(data.blocks)) {
          adopted = { from: peerId, height: chain.height };
        }
      }
    } catch (err) {
      // 忽略不可达节点
    }
  }
  return adopted;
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
    if (pathname === '/rpc/status') {
      // brief=1 供节点之间互相探活使用，不再向下递归探测，避免状态查询形成环
      if (url.searchParams.get('brief') === '1') {
        return json(res, 200, {
          nodeId: node.id,
          role: node.role,
          height: chain.height,
          lastBlockTime: chain.last.timestamp
        });
      }
      const peers = await Promise.all(node.peers.map(peerStatus));
      return json(res, 200, {
        nodeId: node.id,
        name: node.name,
        org: node.org,
        role: node.role,
        port: node.port,
        height: chain.height,
        lastHash: chain.last.hash,
        lastBlockTime: chain.last.timestamp,
        txCount: chain.blocks.reduce((sum, b) => sum + b.txs.length, 0),
        chainValid: chain.verify(chain.blocks),
        startedAt,
        peers
      });
    }

    if (pathname === '/rpc/chain') {
      return json(res, 200, { node: node.id, height: chain.height, blocks: chain.blocks });
    }

    if (pathname === '/rpc/tx' && req.method === 'POST') {
      const body = await readBody(req);
      const tx = body.tx;
      if (!tx || !tx.txId) return json(res, 400, { ok: false, message: '交易格式不合法' });
      if (tx.role !== node.role) {
        return json(res, 403, { ok: false, message: '节点权限不足：本节点仅受理“' + node.role + '”业务' });
      }
      if (!node.allowedTypes.includes(tx.type)) {
        return json(res, 403, { ok: false, message: '交易类型未被该节点授权' });
      }
      const block = chain.append([tx], node.id, body.blockTime);
      // 等待记账结果广播到其余节点，保证下一次业务写入发生在全网一致的高度上
      await broadcastBlock(block);
      return json(res, 200, { ok: true, height: block.height, hash: block.hash, timestamp: block.timestamp });
    }

    if (pathname === '/rpc/block' && req.method === 'POST') {
      const body = await readBody(req);
      const result = chain.accept(body.block);
      if (!result.ok) {
        pullFromPeers();
        return json(res, 409, result);
      }
      return json(res, 200, result);
    }

    if (pathname === '/rpc/sync' && req.method === 'POST') {
      const before = chain.height;
      const adopted = await pullFromPeers();
      return json(res, 200, {
        ok: true,
        node: node.id,
        before,
        after: chain.height,
        synced: chain.height > before,
        source: adopted ? adopted.from : null
      });
    }

    return json(res, 404, { ok: false, message: 'not found' });
  } catch (err) {
    return json(res, 500, { ok: false, message: err.message });
  }
});

server.listen(node.port, '127.0.0.1', () => {
  console.log('[' + node.id + '] ' + node.name + ' 已启动，端口 ' + node.port + '，当前高度 ' + chain.height);
});
