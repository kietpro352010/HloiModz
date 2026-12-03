export async function GET(request?: Request): Promise<Response> {
  if (request) {
    try {
      const url = new URL(request.url);
      if (
        url.searchParams.get("204") === "1" ||
        url.searchParams.get("empty") === "1"
      ) {
        return new Response(null, {
          status: 204,
          headers: {
            "Cache-Control": "no-store",
          },
        });
      }
    } catch {
      // Fallback to 200 "ok" response
    }
  }

  return new Response("ok", {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function HEAD(): Promise<Response> {
  return new Response(null, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
