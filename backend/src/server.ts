import http from "http";
import { Readable } from "stream";
import { handleApiRequest } from "./router";

const PORT = Number(process.env.PORT || 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://127.0.0.1:3000";

function toWebRequest(req: http.IncomingMessage): Request {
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

  return new Request(url, {
    method,
    headers,
    body: hasBody ? (Readable.toWeb(req) as unknown as ReadableStream) : undefined,
    // @ts-expect-error Node fetch Request requires duplex for stream bodies
    duplex: hasBody ? "half" : undefined,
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
    const webReq = toWebRequest(req);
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
    console.error("[backend] unhandled error:", err);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

server.listen(PORT, () => {
  console.log(`[soily-backend] listening on http://127.0.0.1:${PORT}`);
});
