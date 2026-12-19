import fs from "fs";
import os from "os";
import path from "path";
import { spawn, spawnSync } from "child_process";

const frontendDir = process.cwd();
const backendDir = path.resolve(frontendDir, "..", "backend");
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "soily-e2e-"));

const sharedEnv = {
  ...process.env,
  SOILY_DATA_DIR: tmpDataDir,
  RATE_LIMIT_DISABLED: "true",
  NO_PROXY: "127.0.0.1,localhost",
  E2E_MANAGED: "1",
};

const backend = spawn(process.execPath, [path.join(backendDir, "dist", "server.js")], {
  cwd: backendDir,
  env: sharedEnv,
  stdio: "inherit",
});

const frontend = spawn(
  process.execPath,
  [path.join(frontendDir, "node_modules", "next", "dist", "bin", "next"), "start", "-p", "3000"],
  {
    cwd: frontendDir,
    env: sharedEnv,
    stdio: "inherit",
  }
);

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      proc.kill("SIGKILL");
    }
  } catch {
    // Ignore
  }
}

async function waitForUrl(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

let exitCode = 1;
try {
  await Promise.all([
    waitForUrl("http://127.0.0.1:4000/health"),
    waitForUrl("http://127.0.0.1:3000/login"),
  ]);

  const extraArgs = process.argv.slice(2);
  const pw = spawnSync(
    process.execPath,
    [path.join(frontendDir, "node_modules", "@playwright", "test", "cli.js"), "test", ...extraArgs],
    {
      cwd: frontendDir,
      env: sharedEnv,
      stdio: "inherit",
    }
  );
  exitCode = pw.status ?? 1;
} finally {
  killTree(frontend);
  killTree(backend);
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
}

process.exit(exitCode);
