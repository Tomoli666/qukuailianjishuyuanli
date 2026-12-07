# 自贸港跨境商品溯源与存证系统

基于自研联盟链的跨境商品溯源与存证系统。供应商、物流企业、海关三方各运行一个节点，
商品批次建档与流转事件经所属节点校验后出块，并向其余节点广播，业务台账由链上交易重建。

## 目录结构

```
contracts/   链端：区块结构、哈希与 Merkle 校验、PoA 出块、P2P 广播与同步、节点 RPC
backend/     业务后端：REST 接口、交易组装、按业务身份路由、链上数据重建
frontend/    Vue 3 单页应用：追溯总览、流转上链、区块链账本、节点状态
scripts/     演示数据写入（seed.js）、重置账本（reset.js）、一键截图（capture.js）
data/        各节点账本（JSON，运行时生成）
```

## 运行

需要 Node.js 18 及以上版本，无第三方依赖，无需安装。

```bash
node contracts/start-all.js     # 启动 3 个节点（7001-7003）与后端（4000）
node scripts/seed.js            # 写入 5 个批次的演示数据（仅首次）
```

浏览器打开 http://127.0.0.1:4000 即可访问。

## 接口

接口基址 `http://127.0.0.1:4000/api`：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /jiankang | 健康检查 |
| GET | /jiedian/zhuangtai | 三节点状态与高度 |
| POST | /jiedian/tongbu/:juese | 触发指定角色节点同步（供应商 / 物流企业 / 海关） |
| GET | /jiedian/qukuai | 读取账本（区块与交易） |
| GET | /shangpin | 商品档案列表 |
| POST | /shangpin | 商品批次建档上链 |
| POST | /suyuan/shijian | 流转事件上链 |
| GET | /suyuan/:batchNo | 单批次全链路轨迹 |

## 链端要点

- 交易 ID：对交易正文做键名排序的稳定序列化后取 SHA-256
- 区块哈希：高度、前序哈希、Merkle 根、时间戳、提议节点、交易 ID 序列拼接后取 SHA-256
- 共识：PoA，三节点为授权验证人；写入权限按业务身份划分，跨角色写入返回 403
- 同步：出块后等待广播完成再应答；节点落后时按最长链优先、逐块校验后替换

## 重新演示

```bash
node scripts/reset.js           # 删除本地账本
node contracts/start-all.js     # 重新启动，生成创世区块
node scripts/seed.js            # 写入演示数据
node scripts/capture.js         # 自动启动、写数、截取四张页面截图到 screenshots/
```
