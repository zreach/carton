# 卡坦岛 3D Online（Catan 3D）

完整可玩、支持公网多人联机的高颜值 **3D 卡坦岛（Catan）** 网页游戏。全场景采用 Three.js 几何体与 GLSL 着色器纯程序化生成，零外部素材依赖。

## 工程结构（Monorepo）
- `shared/`：六边形轴向坐标与拓扑生成（19 地块 / 54 顶点 / 72 边 / 9 港口）、完整规则状态机与合法性校验函数。
- `server/`：Node.js + TypeScript + Express + Socket.io 权威服务端、6 位房间码与断线重连管理、AI 机器人决策引擎。生产环境下直接托管 `client/dist` 并与 Socket.io 共用同一端口（无 CORS 跨域烦恼）。
- `client/`：Vite + React + TypeScript + Tailwind CSS + Three.js（React Three Fiber / Drei / Postprocessing Bloom）+ Zustand 前端。

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式（前端 http://localhost:5173 + 后端 http://localhost:3001）
npm run dev

# 引擎规则与 AI 机器人自测（跑完 30 局完整对战）
npm run test:engine

# 生产构建并单端口启动（http://localhost:3001）
npm run build
npm start

# 一键启动生产服务 + 公网 HTTPS 隧道
npm run start:public

# 一键停机（关闭后台 3001 服务与公网隧道）
npm run stop

# 改完代码后一键重新构建并重启（本地 / 公网）
npm run restart
npm run restart:public
```

公网一键部署（Render / Railway / Zeabur / Docker）与 Cloudflare Tunnel 内网穿透联机说明请参见 [DEPLOY.md](./DEPLOY.md)。
