import { Resend } from "resend";

let resend;

function getResendClient() {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM;

    if (!apiKey || !from) {
        const error = new Error("Resend settings are incomplete.");
        error.code = "EMAIL_CONFIG_ERROR";
        throw error;
    }

    if (!resend) resend = new Resend(apiKey);
    return { client: resend, from };
}

async function deliverEmail(message) {
    const { client, from } = getResendClient();
    const { error } = await client.emails.send({ from, ...message });
    if (error) {
        const deliveryError = new Error(error.message || "Resend could not deliver the email.");
        deliveryError.code = "EMAIL_DELIVERY_ERROR";
        throw deliveryError;
    }
}

export function sendOtpEmail(to, code, purpose) {
    const subject =
        purpose === "email-verification"
            ? "Verify your MING LED email address"
            : "Your MING LED password change code";

    return deliverEmail({
        to,
        subject,
        text:
            `Your MING LED verification code is ${code}. ` +
            "It expires in 10 minutes. If you did not request this code, you can ignore this email.",
        html:
            `<p>Your MING LED verification code is ` +
            `<strong style="font-size:24px;letter-spacing:4px">${code}</strong>.</p>` +
            "<p>It expires in 10 minutes. If you did not request this code, you can ignore this email.</p>",
    });
}

export function sendResetEmail(to, link, minutes) {
    return deliverEmail({
        to,
        subject: "Reset your MING LED password",
        text: `Reset your MING LED password using this link within ${minutes} minutes:\n${link}\n\n` +
            "If you did not request a reset, you can ignore this email.",
        html: `<p><a href="${link}">Reset your MING LED password</a></p>` +
            `<p>This link expires in ${minutes} minutes and can be used once.</p>` +
            "<p>If you did not request a reset, you can ignore this email.</p>",
    });
}

export function sendPasswordResetNotice(to) {
    return deliverEmail({
        to,
        subject: "Your MING LED password was reset",
        text: "Your password was reset and your sessions were signed out. " +
            "If you did not make this change, contact your administrator immediately.",
    });
}
