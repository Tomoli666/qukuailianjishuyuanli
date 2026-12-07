'use strict';

// 清空三个节点的本地账本，便于重新初始化演示数据。
const fs = require('fs');
const path = require('path');
const { NODES } = require('../contracts/config');

Object.keys(NODES).forEach(id => {
  const file = path.join(__dirname, '..', 'data', id + '-chain.json');
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
    console.log('已删除 ' + id + ' 的本地账本');
  }
});
console.log('重置完成，重新启动服务后会生成创世区块。');
