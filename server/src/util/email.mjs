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

export async function sendOtpEmail(to, code, purpose) {
    const { client, from } = getResendClient();
    const subject =
        purpose === "email-verification"
            ? "Verify your MING LED email address"
            : "Your MING LED password change code";

    const { error } = await client.emails.send({
        from,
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

    if (error) {
        const deliveryError = new Error(error.message || "Resend could not deliver the email.");
        deliveryError.code = "EMAIL_DELIVERY_ERROR";
        throw deliveryError;
    }
}
