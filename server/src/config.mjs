const production = process.env.NODE_ENV === "production";
const defaultOrigins = production
    ? ["https://ming-led.vercel.app", "https://ming-led.onrender.com"]
    : ["http://localhost:5173"];

const client = new URL(process.env.CLIENT_URL || defaultOrigins[0]);
if (client.protocol !== "https:" && (production || client.protocol !== "http:")) {
    throw new Error("CLIENT_URL must use HTTPS in production.");
}
export const clientOrigin = client.origin;
export const allowedOrigins = [...new Set([clientOrigin, ...defaultOrigins])];

export const sessionName = "sessionId";
export const sessionLifetimeSeconds = 24 * 60 * 60;
export const cookieOptions = {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    path: "/",
};
