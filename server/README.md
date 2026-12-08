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

Run the OTP utility tests with `npm test` from this directory.
