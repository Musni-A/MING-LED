import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { sendOtpEmail } from "../src/util/email.mjs";
import { generateOtp, hashOtp, verifyOtp } from "../src/util/otp.mjs";

const originalSessionSecret = process.env.SESSION_SECRET;

before(() => {
    process.env.SESSION_SECRET = "otp-test-session-secret";
});

after(() => {
    if (originalSessionSecret === undefined) {
        delete process.env.SESSION_SECRET;
    } else {
        process.env.SESSION_SECRET = originalSessionSecret;
    }
});

test("generateOtp returns a six-digit string", () => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        assert.match(generateOtp(), /^\d{6}$/);
    }
});

test("OTP hashes verify only the matching six-digit code", () => {
    const code = "004281";
    const hash = hashOtp(code);

    assert.match(hash, /^[a-f\d]{64}$/);
    assert.notEqual(hash, code);
    assert.equal(verifyOtp(code, hash), true);
    assert.equal(verifyOtp("004282", hash), false);
    assert.equal(verifyOtp("4281", hash), false);
    assert.equal(verifyOtp("abcdef", hash), false);
    assert.equal(verifyOtp(code, "invalid"), false);
});

test("sendOtpEmail submits verification email through Resend", async () => {
    const originalApiKey = process.env.RESEND_API_KEY;
    const originalSender = process.env.RESEND_FROM;
    const originalFetch = globalThis.fetch;
    let request;

    process.env.RESEND_API_KEY = "test-api-key";
    process.env.RESEND_FROM = "MING LED <auth@example.com>";
    globalThis.fetch = async (url, options) => {
        request = { url, options };
        return new Response(JSON.stringify({ id: "email-test-id" }), {
            status: 200,
            headers: { "content-type": "application/json" },
        });
    };


    try {
        await sendOtpEmail("person@example.com", "004281", "email-verification");
        assert.equal(request.url, "https://api.resend.com/emails");
        assert.equal(request.options.headers.get("Authorization"), "Bearer test-api-key");
        assert.deepEqual(JSON.parse(request.options.body), {
            from: "MING LED <auth@example.com>",
            to: "person@example.com",
            subject: "Verify your MING LED email address",
            text: "Your MING LED verification code is 004281. It expires in 10 minutes. If you did not request this code, you can ignore this email.",
            html: "<p>Your MING LED verification code is <strong style=\"font-size:24px;letter-spacing:4px\">004281</strong>.</p><p>It expires in 10 minutes. If you did not request this code, you can ignore this email.</p>",
        });
    } finally {
        globalThis.fetch = originalFetch;
        if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = originalApiKey;
        if (originalSender === undefined) delete process.env.RESEND_FROM;
        else process.env.RESEND_FROM = originalSender;
    }
});
