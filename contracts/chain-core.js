'use strict';

// 自研联盟链核心：区块结构、SHA-256 哈希、Merkle 根、链校验与持久化。
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { GENESIS_TIME } = require('./config');

function sha256(input) {
  return '0x' + crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

// 稳定序列化：保证同一份数据在任何机器上得到完全相同的哈希
function canonical(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}

// 交易哈希：对交易正文（不含 txId 字段）做稳定序列化后取 SHA-256，交易 ID 即该哈希
function hashTx(tx) {
  const body = {};
  Object.keys(tx).forEach(key => {
    if (key !== 'txId') body[key] = tx[key];
  });
  return sha256(canonical(body));
}

// 单笔业务事件的交易摘要：作为交易在主键与 Merkle 叶子
function merkleRoot(txs) {
  if (!txs || txs.length === 0) return sha256('EMPTY_TREE');
  let layer = txs.map(t => hashTx(t));
  while (layer.length > 1) {
    if (layer.length % 2 === 1) layer.push(layer[layer.length - 1]);
    const next = [];
    for (let i = 0; i < layer.length; i += 2) next.push(sha256(layer[i] + layer[i + 1]));
    layer = next;
  }
  return layer[0];
}

function hashBlock(block) {
  const body = [
    block.height,
    block.prevHash,
    block.merkleRoot,
    block.timestamp,
    block.proposer,
    block.txs.map(t => t.txId).join(',')
  ].join('|');
  return sha256(body);
}

class Chain {
  constructor(node) {
    this.node = node;
    this.file = path.join(__dirname, '..', 'data', node.id + '-chain.json');
    this.blocks = [];
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (Array.isArray(raw.blocks) && raw.blocks.length > 0 && this.verify(raw.blocks)) {
          this.blocks = raw.blocks;
          return;
        }
      }
    } catch (err) {
      console.error('[chain] 落盘文件读取失败，重建创世链：' + err.message);
    }
    this.blocks = [this.createGenesis()];
    this.save();
  }

  createGenesis() {
    const genesis = {
      height: 0,
      timestamp: GENESIS_TIME,
      prevHash: '0x' + '0'.repeat(64),
      merkleRoot: merkleRoot([]),
      proposer: 'GENESIS',
      txs: []
    };
    genesis.hash = hashBlock(genesis);
    return genesis;
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ node: this.node.id, blocks: this.blocks }, null, 2), 'utf8');
  }

  get height() {
    return this.blocks.length - 1;
  }

  get last() {
    return this.blocks[this.blocks.length - 1];
  }

  verifyBlock(block, prev) {
    if (!block || !prev) return false;
    if (block.height !== prev.height + 1) return false;
    if (block.prevHash !== prev.hash) return false;
    if (hashBlock(block) !== block.hash) return false;
    if (merkleRoot(block.txs) !== block.merkleRoot) return false;
    if (block.txs.some(t => hashTx(t) !== t.txId)) return false;
    return true;
  }

  verify(blocks) {
    if (!Array.isArray(blocks) || blocks.length === 0) return false;
    if (blocks[0].hash !== hashBlock(blocks[0])) return false;
    for (let i = 1; i < blocks.length; i++) {
      if (!this.verifyBlock(blocks[i], blocks[i - 1])) return false;
    }
    return true;
  }

  append(txs, proposer, timestamp) {
    const block = {
      height: this.height + 1,
      timestamp: timestamp || new Date().toISOString(),
      prevHash: this.last.hash,
      merkleRoot: merkleRoot(txs),
      proposer,
      txs
    };
    block.hash = hashBlock(block);
    this.blocks.push(block);
    this.save();
    return block;
  }

  // 只接受严格延续当前链的区块，防止分叉与重复写入
  accept(block) {
    if (block.height <= this.height) {
      return { ok: true, height: this.height, duplicated: true };
    }
    if (block.height !== this.height + 1) {
      return { ok: false, reason: 'height_gap' };
    }
    if (!this.verifyBlock(block, this.last)) {
      return { ok: false, reason: 'invalid_block' };
    }
    this.blocks.push(block);
    this.save();
    return { ok: true, height: this.height };
  }

  replace(blocks) {
    if (!this.verify(blocks) || blocks.length <= this.blocks.length) return false;
    this.blocks = blocks;
    this.save();
    return true;
  }
}

module.exports = { Chain, sha256, canonical, hashTx, merkleRoot, hashBlock };
