const { createApp } = Vue;

const STATUS_CLASS = {
  '待装运': 'gray',
  '运输中': 'blue',
  '已到港': 'cyan',
  '查验中': 'amber',
  '已放行': 'green',
  '已入库': 'purple',
  '流转中': 'blue'
};

const ROLE_CLASS = {
  '供应商': 'blue',
  '物流企业': 'cyan',
  '海关': 'green'
};

const PROPOSER_NAME = {
  GENESIS: '系统',
  node1: 'Node 1',
  node2: 'Node 2',
  node3: 'Node 3'
};

const PAYLOAD_LABEL = {
  name: '品名',
  category: '品类',
  origin: '原产地',
  weight: '数量',
  spec: '规格',
  supplier: '供应商',
  logistics: '承运方',
  customsDeclNo: '报关单号',
  status: '状态',
  location: '地点',
  carrier: '承运',
  vessel: '船名航次',
  containerNo: '箱号',
  temperature: '温度',
  inspector: '查验人',
  result: '结论',
  remark: '备注'
};

createApp({
  data() {
    return {
      tab: 'overview',
      products: [],
      blocks: [],
      nodes: [],
      chainHeight: 0,
      txTotal: 0,
      latestHash: '',
      today: '',
      detail: null,
      toast: '',
      syncLogs: [],
      lastReceipt: null,
      form: {
        batchNo: '',
        role: '物流企业',
        event: '到港卸货',
        status: '已到港',
        location: '洋浦港国际集装箱码头',
        operator: ''
      }
    };
  },
  computed: {
    onlineCount() {
      return this.nodes.filter(n => n.online).length;
    },
    consistent() {
      if (this.nodes.length === 0) return false;
      const heights = this.nodes.filter(n => n.online).map(n => n.height);
      return heights.length === this.nodes.length && new Set(heights).size === 1;
    },
    recentBlocks() {
      return this.blocks
        .filter(b => b.height > 0)
        .slice()
        .reverse()
        .slice(0, 6)
        .map(b => this.toRow(b));
    },
    ledgerRows() {
      return this.blocks
        .filter(b => b.height > 0)
        .slice()
        .reverse()
        .slice(0, 12)
        .map(b => this.toRow(b));
    }
  },
  methods: {
    toRow(block) {
      const tx = (block.txs && block.txs[0]) || {};
      const payload = tx.payload || {};
      let summary = tx.actor || '';
      if (payload.result) summary = '结论：' + payload.result;
      else if (payload.location) summary = payload.location;
      return {
        height: block.height,
        hash: block.hash,
        prevHash: block.prevHash,
        merkleRoot: block.merkleRoot,
        timestamp: block.timestamp,
        proposer: block.proposer,
        txCount: block.txCount || (block.txs ? block.txs.length : 0),
        event: tx.event || '创世区块',
        batchNo: tx.batchNo || '',
        summary
      };
    },
    fmt(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      const p = n => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
        p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    },
    fmtShort(iso) {
      if (!iso) return '';
      return this.fmt(iso).slice(5, 16);
    },
    shortHash(hash) {
      if (!hash) return '—';
      return hash.slice(0, 10) + '…' + hash.slice(-8);
    },
    statusClass(status) {
      return STATUS_CLASS[status] || 'gray';
    },
    roleClass(role) {
      return ROLE_CLASS[role] || 'gray';
    },
    dotClass(e) {
      if (e.role === '海关') return 'green';
      if (e.event === '查验中') return 'amber';
      return '';
    },
    proposerName(id) {
      return PROPOSER_NAME[id] || id;
    },
    payloadLabel(key) {
      return PAYLOAD_LABEL[key] || key;
    },
    go(tab) {
      this.tab = tab;
      const url = new URL(location.href);
      url.searchParams.set('tab', tab);
      history.replaceState(null, '', url);
      window.scrollTo(0, 0);
    },
    showToast(msg) {
      this.toast = msg;
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { this.toast = ''; }, 2600);
    },
    async load() {
      const now = new Date();
      const p = n => String(n).padStart(2, '0');
      this.today = now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate());
      try {
        const [productsRes, chainRes, nodesRes] = await Promise.all([
          fetch('/api/shangpin').then(r => r.json()),
          fetch('/api/jiedian/qukuai').then(r => r.json()),
          fetch('/api/jiedian/zhuangtai').then(r => r.json())
        ]);
        if (productsRes.ok) {
          this.products = productsRes.products;
          if (!this.form.batchNo && this.products.length) this.form.batchNo = this.products[0].batchNo;
        }
        if (chainRes.ok) {
          this.blocks = chainRes.blocks;
          this.chainHeight = chainRes.height;
          this.txTotal = chainRes.txCount;
          this.latestHash = chainRes.blocks[chainRes.blocks.length - 1].hash;
        }
        if (nodesRes.ok) {
          this.nodes = nodesRes.nodes;
        }
      } catch (err) {
        this.showToast('数据加载失败：' + err.message);
      }
    },
    async openTrace(batchNo) {
      try {
        const res = await fetch('/api/suyuan/' + encodeURIComponent(batchNo)).then(r => r.json());
        if (!res.ok) {
          this.showToast(res.message || '未找到溯源记录');
          return;
        }
        this.detail = res;
      } catch (err) {
        this.showToast('溯源记录加载失败');
      }
    },
    async submitEvent() {
      if (!this.form.batchNo) {
        this.showToast('请选择商品批次');
        return;
      }
      try {
        const res = await fetch('/api/suyuan/shijian', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            batchNo: this.form.batchNo,
            role: this.form.role,
            event: this.form.event,
            status: this.form.status,
            payload: {
              location: this.form.location,
              operator: this.form.operator,
              remark: '业务系统提交'
            }
          })
        }).then(r => r.json());
        if (!res.ok) {
          this.showToast(res.message || '上链失败');
          return;
        }
        this.lastReceipt = {
          txId: res.txId,
          height: res.block.height,
          hash: res.block.hash,
          timestamp: res.block.timestamp
        };
        this.showToast('上链成功：区块高度 ' + res.block.height);
        await this.load();
      } catch (err) {
        this.showToast('上链请求失败：' + err.message);
      }
    },
    async syncNode(node) {
      try {
        const res = await fetch('/api/jiedian/tongbu/' + encodeURIComponent(node.role), { method: 'POST' }).then(r => r.json());
        const text = res.ok
          ? (res.synced
            ? node.name + ' 已从 ' + res.source + ' 同步至高度 ' + res.after
            : node.name + ' 账本已是最新（高度 ' + res.after + '）')
          : (res.message || '同步失败');
        this.syncLogs.unshift({ time: this.fmt(new Date().toISOString()).slice(11), text, ok: !!res.ok });
        this.showToast(text);
        await this.load();
      } catch (err) {
        this.showToast('同步失败：' + err.message);
      }
    }
  },
  async mounted() {
    const params = new URLSearchParams(location.search);
    if (params.get('tab')) this.tab = params.get('tab');
    await this.load();
    const batch = params.get('batch');
    if (batch) await this.openTrace(batch);
    setInterval(() => this.load(), 20000);
  }
}).mount('#app');
