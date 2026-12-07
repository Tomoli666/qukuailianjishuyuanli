'use strict';

// 一键启动：三个联盟链节点 + 业务后端。
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { NODES } = require('./config');

const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.mkdirSync(path.join(root, 'logs'), { recursive: true });

const children = [];

function launch(name, script, env, logFile) {
  const out = fs.openSync(path.join(root, 'logs', logFile), 'a');
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: Object.assign({}, process.env, env || {}),
    stdio: ['ignore', out, out]
  });
  child.on('exit', code => console.log('[' + name + '] 进程退出，退出码 ' + code));
  children.push(child);
  return child;
}

Object.values(NODES).forEach(node => {
  launch(node.id, path.join(root, 'contracts', 'node.js'), { NODE_ID: node.id }, node.id + '.log');
  console.log('[' + node.id + '] 启动中，端口 ' + node.port + '（' + node.role + '）');
});

setTimeout(() => {
  launch('backend', path.join(root, 'backend', 'server.js'), { API_PORT: '4000' }, 'backend.log');
  console.log('[backend] 启动中，API 端口 4000');
  console.log('打开 http://127.0.0.1:4000 查看系统页面');
}, 1200);

function shutdown() {
  children.forEach(c => { try { c.kill(); } catch (err) {} });
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
