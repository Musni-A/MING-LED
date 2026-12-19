const server = "https://ming-led-server.onrender.com";
const localServer = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):5000(?:\/api)?$/i;

export function apiBaseURL(hostname, configuredURL, android = false) {
  // Android serves its bundled pages at the API origin.
  if (android) return "/api";

  // Render's static site rewrites /api to index.html. Only the Vercel and
  // Netlify deployments have a same-origin production API proxy.
  if (hostname === "ming-led.onrender.com") return server + "/api";
  const url = configuredURL?.trim().replace(/\/+$/, "");
  if (!url || localServer.test(url)) return "/api";
  if (url === server || url === server + "/api") {
    return hostname.endsWith(".vercel.app") || hostname.endsWith(".netlify.app")
      ? "/api"
      : server + "/api";
  }
  return url;
}
