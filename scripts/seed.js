'use strict';

// 演示数据：按真实业务时间顺序，把 5 个跨境批次的建档与流转事件逐笔写入联盟链。
const { requestJson } = require('../contracts/http-client');

const API_PORT = 4000;

function api(apiPath, body) {
  return requestJson(API_PORT, apiPath, { method: body ? 'POST' : 'GET', body, timeout: 8000 }).then(r => {
    if (r.status >= 400) throw new Error((r.data && r.data.message) || ('接口返回 ' + r.status));
    return r.data;
  });
}

const batches = [
  {
    batchNo: 'SP20261124',
    time: '2026-11-24T09:12:33+08:00',
    info: {
      name: '泰国金枕头榴莲冻肉',
      category: '冷冻水果制品',
      origin: '泰国·尖竹汶府',
      weight: '18.6 吨',
      spec: '-18℃ 冷链 / 20GP 冷藏集装箱',
      supplier: '海南洋浦国际供应链有限公司',
      logistics: '中远海运冷链物流（海南）有限公司',
      customsDeclNo: '洋浦关进字 20261124-0371'
    },
    events: [
      { time: '2026-11-25T08:40:12+08:00', role: '物流企业', event: '装运出库', payload: { status: '运输中', location: '泰国林查班港', carrier: '中远海运“丹戎”轮', vessel: 'CSCL DANONG / 012E', containerNo: 'CSNU 4821763', temperature: '-18.4℃' } },
      { time: '2026-11-29T16:05:44+08:00', role: '物流企业', event: '到港卸货', payload: { status: '已到港', location: '洋浦港国际集装箱码头', containerNo: 'CSNU 4821763', temperature: '-18.1℃', remark: '舱单信息一致，集装箱铅封完好' } },
      { time: '2026-11-30T10:21:09+08:00', role: '海关', event: '查验放行', payload: { status: '已放行', location: '洋浦海关查验中心', inspector: '查验一科 陈立', result: '查验合格', remark: '机检加人工抽检，随附输出国植物检疫证书' } },
      { time: '2026-12-01T14:32:51+08:00', role: '物流企业', event: '入区仓储', payload: { status: '已入库', location: '洋浦保税港区 3 号冷库', temperature: '-18.6℃', remark: '入库单号 RK202612010087' } }
    ]
  },
  {
    batchNo: 'SP20261126',
    time: '2026-11-26T10:05:18+08:00',
    info: {
      name: '澳大利亚谷饲牛排（冰鲜）',
      category: '冰鲜肉类',
      origin: '澳大利亚·昆士兰州',
      weight: '6.2 吨',
      spec: '0~4℃ 冰鲜 / 40HQ 冷藏集装箱',
      supplier: '海南洋浦国际供应链有限公司',
      logistics: '中远海运冷链物流（海南）有限公司',
      customsDeclNo: '洋浦关进字 20261126-0402'
    },
    events: [
      { time: '2026-11-28T07:12:40+08:00', role: '物流企业', event: '装运出库', payload: { status: '运输中', location: '澳大利亚布里斯班港', carrier: 'ANL 航运“KARUMBA”轮', vessel: 'KARUMBA / 118S', containerNo: 'ANLU 9073214', temperature: '1.2℃' } },
      { time: '2026-12-02T09:18:26+08:00', role: '物流企业', event: '到港卸货', payload: { status: '已到港', location: '洋浦港国际集装箱码头', containerNo: 'ANLU 9073214', temperature: '1.5℃', remark: '全程温控曲线无断点' } },
      { time: '2026-12-03T11:07:55+08:00', role: '海关', event: '查验放行', payload: { status: '已放行', location: '洋浦海关查验中心', inspector: '查验一科 李欣', result: '查验合格', remark: '澳大利亚官方卫生证书与检疫证明齐全' } }
    ]
  },
  {
    batchNo: 'SP20261128',
    time: '2026-11-28T15:22:07+08:00',
    info: {
      name: '法国波尔多 AOC 干红葡萄酒',
      category: '酒类',
      origin: '法国·波尔多',
      weight: '12,000 瓶 / 9.0 吨',
      spec: '750ml×6 纸箱 / 恒温集装箱',
      supplier: '海南洋浦国际供应链有限公司',
      logistics: '中远海运冷链物流（海南）有限公司',
      customsDeclNo: '洋浦关进字 20261128-0455'
    },
    events: [
      { time: '2026-11-30T09:03:19+08:00', role: '物流企业', event: '装运出库', payload: { status: '运输中', location: '法国勒阿弗尔港', carrier: '达飞轮船“MARCO POLO”轮', vessel: 'CMA CGM MARCO POLO / 0FL9E', containerNo: 'CMAU 3318876', temperature: '18.5℃' } },
      { time: '2026-12-03T15:44:02+08:00', role: '物流企业', event: '到港卸货', payload: { status: '已到港', location: '洋浦港国际集装箱码头', containerNo: 'CMAU 3318876', temperature: '18.2℃' } },
      { time: '2026-12-04T09:36:41+08:00', role: '海关', event: '查验中', payload: { status: '查验中', location: '洋浦海关查验中心', inspector: '查验二科 王海', result: '待检验', remark: '中文标签备案审核中，已抽样送检' } }
    ]
  },
  {
    batchNo: 'SP20261129',
    time: '2026-11-29T11:41:26+08:00',
    info: {
      name: '新西兰麦卢卡蜂蜜（UMF10+）',
      category: '蜂产品',
      origin: '新西兰·怀卡托',
      weight: '3.4 吨',
      spec: '250g×12 礼盒 / 常温',
      supplier: '海南洋浦国际供应链有限公司',
      logistics: '中远海运冷链物流（海南）有限公司',
      customsDeclNo: '洋浦关进字 20261129-0478'
    },
    events: [
      { time: '2026-12-01T08:55:03+08:00', role: '物流企业', event: '装运出库', payload: { status: '运输中', location: '新西兰陶朗加港', carrier: '中远海运“北极星”轮', vessel: 'COSCO POLARIS / 023W', containerNo: 'CSNU 6612904', temperature: '常温' } }
    ]
  },
  {
    batchNo: 'SP20261201',
    time: '2026-12-01T16:20:44+08:00',
    info: {
      name: '印度尼西亚溯源燕窝（盏）',
      category: '滋补食品',
      origin: '印度尼西亚·加里曼丹',
      weight: '860 千克',
      spec: '500g 礼盒 / 恒温运输',
      supplier: '海南洋浦国际供应链有限公司',
      logistics: '中远海运冷链物流（海南）有限公司',
      customsDeclNo: '洋浦关引字 20261201-0512'
    },
    events: [
      { time: '2026-12-02T10:11:37+08:00', role: '物流企业', event: '装运出库', payload: { status: '运输中', location: '印度尼西亚丹戎不碌港', carrier: '海丰国际“SITC HAINAN”轮', vessel: 'SITC HAINAN / 2601S', containerNo: 'SITU 2204571', temperature: '22℃' } },
      { time: '2026-12-04T10:52:18+08:00', role: '物流企业', event: '到港卸货', payload: { status: '已到港', location: '洋浦港国际集装箱码头', containerNo: 'SITU 2204571', temperature: '22.3℃', remark: '待海关查验' } }
    ]
  }
];

async function post(pathname, body) {
  return api('/api' + pathname, body);
}

async function main() {
  const health = await api('/api/jiankang');
  console.log('后端健康检查：', health.ok, health.service);

  const existing = await api('/api/shangpin');
  if (existing.total > 0) {
    console.log('链上已有 ' + existing.total + ' 个批次，跳过初始化数据写入。');
    return;
  }

  // 按业务发生时间排序，保证区块高度与真实时间轴一致
  const timeline = [];
  batches.forEach(b => {
    timeline.push({ kind: 'reg', batch: b, time: b.time });
    b.events.forEach(e => timeline.push({ kind: 'event', batch: b, event: e, time: e.time }));
  });
  timeline.sort((a, b) => new Date(a.time) - new Date(b.time));

  for (const item of timeline) {
    if (item.kind === 'reg') {
      const r = await post('/shangpin', Object.assign({ batchNo: item.batch.batchNo, blockTime: item.time }, item.batch.info));
      console.log('建档 ' + item.batch.batchNo + ' → 区块高度 ' + r.block.height);
    } else {
      const r = await post('/suyuan/shijian', {
        batchNo: item.batch.batchNo,
        role: item.event.role,
        event: item.event.event,
        payload: item.event.payload,
        blockTime: item.time
      });
      console.log(item.event.event + ' ' + item.batch.batchNo + ' → 区块高度 ' + r.block.height);
    }
  }

  const chain = await api('/api/jiedian/qukuai');
  console.log('初始化完成：当前链高度 ' + chain.height + '，累计交易 ' + chain.txCount + ' 笔。');
}

main().catch(err => {
  console.error('初始化失败：' + err.message);
  process.exit(1);
});
