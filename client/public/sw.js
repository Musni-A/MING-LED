// No session pages, account data, clock records or API responses go into Cache Storage.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(request).catch(() => new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
     <meta name="viewport" content="width=device-width,initial-scale=1">
     <title>MING LED</title>
     <style>body{background:#f4f8fc;color:#122738;font:16px system-ui;display:grid;place-items:center;
     min-height:92vh;text-align:center}main{max-width:22rem;padding:2rem}h1{font-size:1.5rem}
     button{font:inherit;background:#1d4ed8;color:white;border:0;padding:.8rem 2rem;border-radius:.8rem}</style>
     </head><body><main><strong>MING LED</strong><h1>Connection unavailable</h1>
     <p>Reconnect to the internet to open your workspace and see current stock.</p>
     <button onclick="location.reload()">Try again</button></main></body></html>`,
    { status: 503, headers: { "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
