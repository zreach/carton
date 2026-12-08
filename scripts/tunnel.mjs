// One-click Public HTTPS Tunnel launcher:
// 1. Tries Cloudflare Quick Tunnel (trycloudflare.com)
// 2. Automatically falls back to localhost.run (SSH HTTPS + WebSocket tunnel, zero account & zero interstitial page) if trycloudflare returns 429 rate-limit.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { get } from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const binDir = path.join(root, '.bin');
const localBin = path.join(binDir, isWin ? 'cloudflared.exe' : 'cloudflared');
const port = process.env.PORT || '3001';
const target = `http://127.0.0.1:${port}`;

function download(url, dest) {
  return new Promise((resolve, reject) => {
    get(url, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(download(res.headers.location, dest));
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
      const out = createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    }).on('error', reject);
  });
}

async function ensureCloudflared() {
  if (existsSync(localBin)) return localBin;
  if (!isWin) return 'cloudflared';
  mkdirSync(binDir, { recursive: true });
  const url = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';
  console.log('[tunnel] 正在下载官方 cloudflared 客户端...');
  await download(url, localBin);
  return localBin;
}

function announce(url, provider) {
  console.log('\n============================================================');
  console.log(`🌍 公网多人联机地址已就绪 [${provider}]（发给好友即可直接打开联机）：`);
  console.log(`   ${url}`);
  console.log('============================================================\n');
}

function runCloudflared(cmd) {
  return new Promise((resolve) => {
    console.log(`[tunnel] 正在尝试 Cloudflare Tunnel -> ${target} ...`);
    const child = spawn(cmd, ['tunnel', '--url', target, '--protocol', 'http2', '--no-autoupdate'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let announced = false;
    let rateLimited = false;
    const onData = (buf) => {
      const text = buf.toString();
      process.stderr.write(text);
      if (/status 429/i.test(text)) rateLimited = true;
      const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (m && !announced) {
        announced = true;
        announce(m[0], 'Cloudflare Tunnel');
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => resolve({ code, rateLimited, announced }));
  });
}

function runLocalhostRun() {
  return new Promise((resolve) => {
    console.log(`[tunnel] 正在启用免注册 HTTPS + WebSocket 隧道 (localhost.run) -> 127.0.0.1:${port} ...`);
    const nullFile = isWin ? 'NUL' : '/dev/null';
    const child = spawn(
      'ssh',
      [
        '-T',
        '-o',
        'StrictHostKeyChecking=no',
        '-o',
        `UserKnownHostsFile=${nullFile}`,
        '-o',
        'PubkeyAuthentication=no',
        '-o',
        'PreferredAuthentications=keyboard-interactive,password,none',
        '-o',
        'ServerAliveInterval=30',
        '-o',
        'ExitOnForwardFailure=yes',
        '-R',
        `80:127.0.0.1:${port}`,
        'nokey@localhost.run',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let announced = false;
    const onData = (buf) => {
      const text = buf.toString();
      process.stdout.write(text);
      const m = text.match(/https:\/\/[a-z0-9-]+\.(?:app\.)?lhr\.life/i);
      if (m && !announced) {
        announced = true;
        announce(m[0], 'localhost.run HTTPS + WebSocket');
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => resolve(code ?? 0));
  });
}

const forceSsh = process.argv.includes('--ssh');
if (!forceSsh) {
  const cmd = await ensureCloudflared();
  const res = await runCloudflared(cmd);
  if (!res.rateLimited) process.exit(res.code ?? 0);
  console.log('[tunnel] 当前网络出口触发 trycloudflare 匿名节点限流 (429)，自动切换至免注册 HTTPS 隧道...');
}

const exitCode = await runLocalhostRun();
process.exit(exitCode);
