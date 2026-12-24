import http from "http";
import { assertValidAgronomyRules } from "./agronomy/rules-engine";
import { assertProductionChannelConfig } from "./channels";
import { captureError } from "./monitoring/error-tracker";
import { handleApiRequest } from "./router";
import { assertValidCropCalendar } from "./watch/calendar-engine";
import { assertValidAlertRules } from "./watch/watch-engine";

// Fail loudly on startup if agronomy rules, crop calendar, alert rules, or prod channels are invalid.
const bootRules = assertValidAgronomyRules();
const bootCal = assertValidCropCalendar();
const bootAlertRules = assertValidAlertRules();
assertProductionChannelConfig();
console.log(
  `[soily-backend] loaded rules v${bootRules.rules_version} (${bootRules.source_system}, validated=${bootRules.validated}), calendar v${bootCal.calendar_version}, alerts v${bootAlertRules.rules_version}`
);

const PORT = Number(process.env.PORT || 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://127.0.0.1:3000";

async function readBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function toWebRequest(req: http.IncomingMessage): Promise<Request> {
  const host = req.headers.host || `127.0.0.1:${PORT}`;
  const url = `http://${host}${req.url || "/"}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else if (v !== undefined) {
      headers.set(k, v);
    }
  }

  const method = (req.method || "GET").toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const body = hasBody ? await readBody(req) : undefined;

  return new Request(url, {
    method,
    headers,
    body: body ? new Uint8Array(body) : undefined,
  });
}

const server = http.createServer(async (req, res) => {
  const method = (req.method || "GET").toUpperCase();

  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": CORS_ORIGIN,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
    });
    res.end();
    return;
  }

  try {
    const webReq = await toWebRequest(req);
    const webRes = await handleApiRequest(webReq);

    const outHeaders: Record<string, string | string[]> = {};
    webRes.headers.forEach((value, key) => {
      if (key.toLowerCase() === "set-cookie") return;
      outHeaders[key] = value;
    });

    const getSetCookie = (webRes.headers as Headers & { getSetCookie?: () => string[] })
      .getSetCookie;
    if (typeof getSetCookie === "function") {
      const cookies = getSetCookie.call(webRes.headers);
      if (cookies.length > 0) outHeaders["set-cookie"] = cookies;
    }

    res.writeHead(webRes.status, outHeaders);
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  } catch (err) {
    captureError(err, { source: "server", route: req.url || "/" });
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

server.listen(PORT, () => {
  console.log(`[soily-backend] listening on http://127.0.0.1:${PORT}`);
});

function shutdown() {
  if (typeof server.closeAllConnections === "function") {
    server.closeAllConnections();
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 300).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
