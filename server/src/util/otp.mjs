import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export function generateOtp() {
    return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtp(code) {
    const secret = process.env.SESSION_SECRET;
    if (!secret) {
        throw new Error("SESSION_SECRET must be configured before generating OTP challenges.");
    }

    return createHmac("sha256", secret).update(String(code)).digest("hex");
}

export function verifyOtp(code, expectedHash) {
    if (!/^\d{6}$/.test(String(code)) || !/^[a-f\d]{64}$/i.test(expectedHash || "")) {
        return false;
    }

    const actual = Buffer.from(hashOtp(code), "hex");
    const expected = Buffer.from(expectedHash, "hex");
    return timingSafeEqual(actual, expected);
}
