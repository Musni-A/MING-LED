# Server configuration

Copy `.env.example` to `.env` for local development and fill in the required
values. Never commit `.env` or use real credentials in `.env.example`.

After a user verifies their email, it becomes their login username. Before
verification, they continue to sign in with the username created at registration.

The server requires `MONGO_URI_CLOUD` and a long, random `SESSION_SECRET`.
Email verification and password-change codes are delivered through Resend. Set
`RESEND_API_KEY` and `RESEND_FROM`; the sender address must be verified in your
Resend account. Keep the API key in the server's runtime environment, never in
client-side `VITE_` variables.

Profile photos are uploaded to Cloudinary by the authenticated server. Set
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in
the server environment; never expose these values to the client. Uploads accept
JPEG, PNG, or WebP images up to 5 MB.

## Account recovery

The client uses `VITE_API_URL` with an `/api` suffix. It defaults to `/api` through
the Vite development proxy. Set the server's `CLIENT_URL` to the browser origin,
for example `http://localhost:5173` locally or the deployed HTTPS URL in production.
The production fallback is `https://ming-led.vercel.app`. The origin is used for
CORS and reset links. The static host must serve `index.html` for direct visits to
`/reset-password`. The client includes [Vercel's SPA rewrite](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas)
and a Netlify rewrite.

A user must first verify their email in Profile. The forgot-password form sends
a one-time link via Resend. Links expire after 15 minutes and a new link replaces
the previous one. Wait at least a minute before requesting another. The server
stores only a hash of the token. A completed reset signs out all sessions.
Changing passwords in Profile keeps the current verified session active.
New passwords require at least 12 characters and must fit within
[bcrypt's 72-byte input limit](https://github.com/kelektiv/node.bcrypt.js#security-issues-and-concerns).
Existing passwords continue to work.

## Tests

Run `npm test` in `server`. The API integration suite also needs a local test
MongoDB instance. To enable it, set `MING_TEST_MONGO_URI` to a loopback URI
with an explicit port, such as `mongodb://127.0.0.1:27017`. The suite creates
a uniquely named database, removes it on completion and mocks email delivery.
It never reads the application's `.env` or `MONGO_URI_CLOUD`.
