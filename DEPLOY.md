# 卡坦岛 3D Online（Catan 3D）公网部署指南

本项目采用 **前后端同端口架构**：生产环境下由 `server`（Express）直接托管 `client/dist` 前端静态资源，并与 `Socket.io` 共用同一个 `PORT` 端口，**天然零 CORS 跨域问题**，非常适合一键部署到各类云平台或使用内网穿透与朋友联机。

---

## 一、本地运行与生产构建

```bash
# 1. 安装依赖
npm install

# 2. 开发模式（同时启动后端 3001 + 前端 Vite 5173 热更新）
npm run dev

# 3. 生产单端口模式（构建前端与后端，并在 3001 端口统一提供服务）
npm run build
npm start
```

启动后访问 `http://localhost:3001`（开发模式为 `http://localhost:5173`），创建房间后点击 **「一键复制邀请链接」** 发给朋友即可加入。

---

## 二、临时公网联机：Cloudflare Tunnel（免服务器、一键搞定）

项目已内置官方 `cloudflared` 自动下载与一键穿透脚本，无需手动配置环境：

```bash
# 方式 A：一条命令同时启动生产服务端 + 公网 HTTPS 隧道（推荐）
npm run build
npm run start:public

# 方式 B：如果本地 3001 服务已在运行，仅单独开启公网隧道
npm run tunnel
```

启动后终端会自动打印形如 `https://xxxx-xxxx.trycloudflare.com` 的公网 HTTPS 链接：
- 自己打开该公网链接创建房间，点击 **「一键复制邀请链接」** 发给朋友；
- 由于静态页面与 Socket.io WebSocket 走同一域名与端口，朋友点开链接输入昵称即可秒进联机！

---

## 三、一键部署到 Google Cloud Run（常驻公网域名 + 免费额度）

项目已配置好 `.gcloudignore` 与多阶段 `Dockerfile`，以后修改完代码只需在项目根目录执行一条命令即可热更新线上版本：

```bash
npm run deploy:gcp
```

对应的完整 `gcloud` 命令为：
```bash
gcloud run deploy catan-3d \
  --source=. \
  --project=gen-lang-client-0156615621 \
  --region=us-west1 \
  --allow-unauthenticated \
  --min=0 \
  --max=1 \
  --cpu=1 \
  --memory=512Mi \
  --timeout=3600 \
  --session-affinity \
  --port=3001 \
  --quiet
```

---

## 四、一键部署到其他云平台（Render / Railway / Zeabur）

将本目录推送到你的 GitHub 仓库后，任选以下平台之一即可自动部署：

### 1. Render（支持 Docker 或原生 Node）
1. 登录 [Render](https://render.com/) → **New +** → **Web Service** → 连接你的 GitHub 仓库。
2. 方式 A（推荐，自动识别根目录 `Dockerfile`）：
   - **Runtime** 选择 `Docker`；
   - Render 会自动注入 `PORT` 环境变量，无需额外配置，直接点击 **Deploy Web Service**。
3. 方式 B（Node 环境）：
   - **Runtime**: `Node`
   - **Build Command**: `npm ci && npm run build`
   - **Start Command**: `npm start`
   - **Environment Variables**: `NODE_ENV=production`
4. > **注意**：房间状态保存在服务端内存中，请保持实例数为 **1（Single Instance）**。免费实例若长时间无流量休眠，重新访问即可唤醒。

### 2. Railway
1. 登录 [Railway](https://railway.app/) → **New Project** → **Deploy from GitHub repo**。
2. Railway 会自动检测根目录的 `Dockerfile` 进行构建并注入 `PORT`。
3. 部署完成后进入服务 **Settings → Networking → Generate Domain** 生成公网 HTTPS 域名即可分享游玩。

### 3. Zeabur
1. 登录 [Zeabur](https://zeabur.com/) → 创建项目 → **Add Service → Git** 选择你的仓库。
2. Zeabur 会自动识别根目录 `Dockerfile`（或 Monorepo Node 构建命令），暴露容器端口并分配 `.zeabur.app` 公网域名。
3. 在 **Networking** 中绑定自动生成的域名后即可公网访问与多人实时联机。

---

## 四、Docker 本地自建验证

```bash
docker build -t catan-3d .
docker run -d --name catan-3d -p 3001:3001 catan-3d
```

打开 `http://localhost:3001/healthz` 返回 `{"ok":true,...}` 即代表运行正常。
