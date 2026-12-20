# MING LED website and iPhone web app

Run `npm ci` and `npm run build` from `client`. Deploy `dist` over HTTPS.
To package the site and its hosting rules in one ZIP, run the following
command from `client` with the JDK's `jar` tool on your path.

```sh
jar cMf MING-LED-web.zip -C dist . vercel.json netlify.toml
```

- On `ming-led.onrender.com`, the website calls
  `https://ming-led-server.onrender.com/api` directly.
- On Vercel or Netlify, keep the `/api/*` forwarding rule in `vercel.json` or
  `netlify.toml` before the fallback to `index.html`. On other hosts using
  the same routing, forward `/api/*` to
  `https://ming-led-server.onrender.com/api/*` with request bodies and cookies.

Set the server's `CLIENT_URL` to the website origin for password reset links.
After deployment, check that `/api/me` on the backend or proxy returns
JSON with status 401 when signed out. Opening `/inventory` directly should
load the application.

In iPhone Safari, open the deployed site, tap **Share**, choose **Add to
Home Screen**, enable **Open as Web App** if shown and tap **Add**.
The service worker provides a reconnect page and does not store business
data for offline use. Opening Attendance as an admin starts a full K1000
import through the [office reader](../server/clock/README.md). Use the date
list to view saved punches without starting another import.

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
