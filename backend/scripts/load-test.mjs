import fs from "fs";
import os from "os";
import path from "path";
import { handleApiRequest } from "../dist/router.js";

const concurrency = Number(process.env.LOAD_CONCURRENCY || 8);
const iterations = Number(process.env.LOAD_ITERATIONS || 24);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "soily-load-"));
process.env.SOILY_DATA_DIR = tmpDir;
process.env.RATE_LIMIT_DISABLED = "true";

async function timed(fn) {
  const start = performance.now();
  const res = await fn();
  return { status: res.status, ms: performance.now() - start, res };
}

try {
  const login = await timed(() =>
    handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    )
  );
  if (login.status !== 200) throw new Error(`Login failed (${login.status})`);
  const cookie = (login.res.headers.get("set-cookie") || "").split(";")[0];

  const plotsRes = await handleApiRequest(
    new Request("http://127.0.0.1:4000/api/plots", { headers: { cookie } })
  );
  const { plots } = await plotsRes.json();
  const plotId = plots[0].id;

  const latencies = [];
  let failures = 0;
  const wallStart = performance.now();

  let cursor = 0;
  async function worker() {
    while (cursor < iterations) {
      const idx = cursor++;
      const step = idx % 3;
      const run = await timed(() => {
        if (step === 0) {
          return handleApiRequest(
            new Request("http://127.0.0.1:4000/api/plots", { headers: { cookie } })
          );
        }
        if (step === 1) {
          return handleApiRequest(
            new Request(`http://127.0.0.1:4000/api/plots/${plotId}/plan`, {
              method: "POST",
              headers: { "Content-Type": "application/json", cookie },
              body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
            })
          );
        }
        return handleApiRequest(
          new Request(`http://127.0.0.1:4000/api/plots/${plotId}/explain`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({
              question: "Why tef?",
              language: "en",
              withAudio: false,
            }),
          })
        );
      });
      latencies.push(run.ms);
      if (run.status >= 400) failures += 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalWallMs = performance.now() - wallStart;
  latencies.sort((a, b) => a - b);
  const p50 = Math.round(latencies[Math.floor(latencies.length * 0.5)] || 0);
  const p95 = Math.round(latencies[Math.floor(latencies.length * 0.95)] || 0);

  const opsRes = await handleApiRequest(
    new Request("http://127.0.0.1:4000/api/ops/status", { headers: { cookie } })
  );
  const ops = await opsRes.json();

  console.log(
    JSON.stringify({
      event: "load_test.completed",
      requests: iterations,
      concurrency,
      failures,
      total_wall_ms: Math.round(totalWallMs),
      rps: Math.round((iterations / (totalWallMs / 1000)) * 10) / 10,
      p50_ms: p50,
      p95_ms: p95,
      estimated_spend_etb: ops.usage_and_budgets.usage.estimatedSpendEtb,
      daily_budget_etb: ops.usage_and_budgets.costBudgets.dailyBudgetEtb,
    })
  );

  if (failures > 0) process.exit(1);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
