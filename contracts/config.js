'use strict';

// 联盟链网络配置：三个业务方各运行一个节点，节点之间通过 P2P 接口互相同步区块。
const NODES = {
  node1: {
    id: 'node1',
    name: 'Node 1',
    org: '海南洋浦国际供应链有限公司',
    shortOrg: '供应商',
    role: '供应商',
    port: 7001,
    peers: ['node2', 'node3'],
    allowedTypes: ['SP_REG']
  },
  node2: {
    id: 'node2',
    name: 'Node 2',
    org: '中远海运冷链物流（海南）有限公司',
    shortOrg: '物流企业',
    role: '物流企业',
    port: 7002,
    peers: ['node1', 'node3'],
    allowedTypes: ['LOGISTICS']
  },
  node3: {
    id: 'node3',
    name: 'Node 3',
    org: '海口海关洋浦海关',
    shortOrg: '海关',
    role: '海关',
    port: 7003,
    peers: ['node1', 'node2'],
    allowedTypes: ['CUSTOMS']
  }
};

const GENESIS_TIME = '2026-11-20T09:00:00+08:00';

module.exports = { NODES, GENESIS_TIME };
