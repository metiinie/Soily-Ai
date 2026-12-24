import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function resolveBackendBase(): string {
  return (
    process.env.SOILY_BACKEND_URL ||
    process.env.BACKEND_URL ||
    "http://127.0.0.1:4000"
  ).replace(/\/$/, "");
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path: segments } = await context.params;
  const incomingUrl = new URL(req.url);
  const targetUrl = `${resolveBackendBase()}/api/${segments.map(encodeURIComponent).join("/")}${incomingUrl.search}`;

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "host" || lower === "connection" || lower === "content-length") return;
    headers.set(key, value);
  });

  const method = req.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const bodyBuf = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: bodyBuf && bodyBuf.byteLength > 0 ? bodyBuf : undefined,
      redirect: "manual",
    });

    const outHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower === "set-cookie" || lower === "transfer-encoding" || lower === "content-encoding") {
        return;
      }
      outHeaders.set(key, value);
    });

    const getSetCookie = (
      upstream.headers as Headers & { getSetCookie?: () => string[] }
    ).getSetCookie;
    if (typeof getSetCookie === "function") {
      for (const c of getSetCookie.call(upstream.headers)) {
        outHeaders.append("set-cookie", c);
      }
    } else {
      const single = upstream.headers.get("set-cookie");
      if (single) outHeaders.append("set-cookie", single);
    }

    const buf = await upstream.arrayBuffer();
    return new Response(buf, { status: upstream.status, headers: outHeaders });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: "Backend API unreachable",
        detail: err instanceof Error ? err.message : String(err),
      }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function OPTIONS(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}
