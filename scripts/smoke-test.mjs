import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

const port = Number(process.env.SMOKE_PORT || 4199);
const baseUrl = `http://127.0.0.1:${port}`;
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "soily-smoke-"));

const child = spawn(process.execPath, ["dist/server.js"], {
  cwd: path.resolve(process.cwd(), "backend"),
  env: {
    ...process.env,
    PORT: String(port),
    SOILY_DATA_DIR: tmpDataDir,
    SOIL_PROVIDER: "mock",
    SPEECH_PROVIDER: "mock",
    LLM_PROVIDER: "mock",
    VISION_PROVIDER: "mock",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let logs = "";
child.stdout.on("data", (d) => (logs += d.toString()));
child.stderr.on("data", (d) => (logs += d.toString()));

async function waitForHealth() {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`${baseUrl}/health`);
      if (r.ok) return r;
    } catch {
      // Wait 250ms
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error(`Server did not respond on ${baseUrl}/health.\nLogs:\n${logs}`);
}

try {
  const healthRes = await waitForHealth();
  const health = await healthRes.json();
  if (!health.ok) throw new Error("Health check returned ok=false");

  const cfgRes = await fetch(`${baseUrl}/api/config`);
  if (!cfgRes.ok) throw new Error(`/api/config returned ${cfgRes.status}`);
  const cfg = await cfgRes.json();
  if (!Array.isArray(cfg.supportedLanguages) || cfg.supportedLanguages.length < 3) {
    throw new Error("Missing supportedLanguages in /api/config");
  }

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
  });
  if (!loginRes.ok) throw new Error(`Login failed with ${loginRes.status}`);
  const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

  const plotsRes = await fetch(`${baseUrl}/api/plots`, { headers: { cookie } });
  if (!plotsRes.ok) throw new Error(`/api/plots returned ${plotsRes.status}`);

  const opsRes = await fetch(`${baseUrl}/api/ops/status`, { headers: { cookie } });
  if (!opsRes.ok) throw new Error(`/api/ops/status returned ${opsRes.status}`);

  console.log(
    JSON.stringify({
      event: "smoke_test.passed",
      baseUrl,
      rulesVersion: cfg.rulesVersion,
      languages: cfg.supportedLanguages.map((l) => l.code),
    })
  );
} finally {
  child.kill();
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
}
