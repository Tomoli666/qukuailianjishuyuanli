'use strict';

// 一键演示与截图：启动三节点 + 后端 → 初始化链上数据 → 用无头 Chrome 截取四张页面 → 关闭进程。
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { NODES } = require('../contracts/config');

const root = path.join(__dirname, '..');
const shots = path.join(root, 'screenshots');
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const children = [];

fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(path.join(root, 'logs'), { recursive: true });

function log(msg) {
  console.log('[' + new Date().toISOString().slice(11, 19) + '] ' + msg);
}

function launch(name, script, env, logFile) {
  const out = fs.openSync(path.join(root, 'logs', logFile), 'a');
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: Object.assign({}, process.env, env || {}),
    stdio: ['ignore', out, out]
  });
  children.push(child);
  return child;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getJson(port, apiPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: apiPath, timeout: 2000 }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (err) { reject(err); }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
  });
}

async function waitFor(port, apiPath, label, tries) {
  for (let i = 0; i < (tries || 40); i++) {
    try {
      await getJson(port, apiPath);
      log(label + ' 就绪');
      return true;
    } catch (err) {
      await sleep(400);
    }
  }
  throw new Error(label + ' 启动超时');
}

function runNode(script, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      cwd: root,
      env: Object.assign({}, process.env, env || {}),
      stdio: 'inherit'
    });
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(script + ' 退出码 ' + code)));
  });
}

function screenshot(url, file, height) {
  return new Promise((resolve, reject) => {
    const profile = path.join(root, 'logs', 'chrome-profile-' + Date.now());
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--force-device-scale-factor=2',
      '--window-size=1440,' + (height || 1160),
      '--virtual-time-budget=7000',
      '--user-data-dir=' + profile,
      '--screenshot=' + path.join(shots, file),
      url
    ];
    const child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let errText = '';
    child.stderr.on('data', c => { errText += c.toString(); });
    child.on('exit', code => {
      log(file + ' 截图完成，退出码 ' + code);
      code === 0 ? resolve() : reject(new Error(errText.slice(-400)));
    });
  });
}

async function main() {
  // 每次演示都从创世区块重新开始，避免历史账本干扰截图
  Object.keys(NODES).forEach(id => {
    const file = path.join(root, 'data', id + '-chain.json');
    if (fs.existsSync(file)) fs.unlinkSync(file);
  });

  Object.values(NODES).forEach(node => {
    launch(node.id, path.join(root, 'contracts', 'node.js'), { NODE_ID: node.id }, node.id + '.log');
  });
  log('三个联盟链节点已拉起');

  launch('backend', path.join(root, 'backend', 'server.js'), { API_PORT: '4000' }, 'backend.log');
  log('业务后端已拉起');

  await waitFor(4000, '/api/jiankang', '后端 API');
  await waitFor(7001, '/rpc/status', 'Node 1');
  await waitFor(7002, '/rpc/status', 'Node 2');
  await waitFor(7003, '/rpc/status', 'Node 3');

  await runNode(path.join('scripts', 'seed.js'));
  await sleep(800);

  const status = await getJson(4000, '/api/jiedian/zhuangtai');
  log('节点状态：' + status.nodes.map(n => n.nodeId + '=' + (n.online ? n.height : '离线')).join(' '));

  const base = 'http://127.0.0.1:4000/';
  await screenshot(base + '?tab=overview', '01-overview.png', 800);
  await screenshot(base + '?tab=overview&batch=SP20261124', '02-trace.png', 1140);
  await screenshot(base + '?tab=ledger', '03-ledger.png', 1140);
  await screenshot(base + '?tab=nodes', '04-nodes.png', 800);

  log('全部截图输出至 ' + shots);
}

main()
  .then(() => {
    children.forEach(c => { try { c.kill(); } catch (err) {} });
    setTimeout(() => process.exit(0), 400);
  })
  .catch(err => {
    console.error('演示执行失败：' + err.message);
    children.forEach(c => { try { c.kill(); } catch (e) {} });
    setTimeout(() => process.exit(1), 400);
  });
