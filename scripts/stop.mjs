// Safely stops the Catan server on PORT (default 3001) and any active public tunnel (cloudflared / localhost.run SSH)
import { execSync } from 'node:child_process';

const port = Number(process.env.PORT) || 3001;
const isWin = process.platform === 'win32';
let stopped = 0;

function run(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

if (isWin) {
  // 1. Find & stop any process listening on `port`
  const netstat = run(`netstat -ano -p tcp`);
  const pids = new Set();
  for (const line of netstat.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('TCP')) continue;
    const parts = trimmed.split(/\s+/);
    const localAddr = parts[1] || '';
    const state = parts[3] || '';
    const pid = Number(parts[4]);
    if (state === 'LISTENING' && localAddr.endsWith(`:${port}`) && pid > 0 && pid !== process.pid) {
      pids.add(pid);
    }
  }

  // 2. Find any tunnel launcher, cloudflared, or ssh localhost.run processes for this port
  const psCmd = `powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { (($_.Name -match '^(cloudflared|ssh)\\.exe$') -and ($_.CommandLine -match '${port}|localhost\\.run')) -or (($_.Name -eq 'node.exe') -and ($_.CommandLine -match 'scripts[\\\\/]tunnel\\.mjs')) } | Select-Object -ExpandProperty ProcessId"`;
  for (const line of run(psCmd).split(/\r?\n/)) {
    const pid = Number(line.trim());
    if (pid > 0 && pid !== process.pid) pids.add(pid);
  }

  for (const pid of pids) {
    run(`taskkill /PID ${pid} /T /F`);
    console.log(`[stop] 已终止进程树 PID=${pid}`);
    stopped++;
  }
} else {
  const out = run(`lsof -ti tcp:${port}`);
  for (const line of out.split(/\r?\n/)) {
    const pid = Number(line.trim());
    if (pid > 0 && pid !== process.pid) {
      run(`kill -9 ${pid}`);
      console.log(`[stop] Killed PID=${pid}`);
      stopped++;
    }
  }
  run(`pkill -f "cloudflared.*${port}"`);
  run(`pkill -f "ssh.*${port}.*localhost.run"`);
}

if (stopped === 0) {
  console.log(`[stop] 当前没有在端口 ${port} 运行的服务或公网隧道。`);
} else {
  console.log(`[stop] 已完成停机（共清理 ${stopped} 个服务/隧道进程）。`);
}
