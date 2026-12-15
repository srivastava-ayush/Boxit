import https from "https";
import { env } from "../configs/env";

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const MAX_ATTEMPTS = 3;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Usernames end up inside HTML emails, so escape them. */
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] as string);

function sendEmail(to: string, subject: string, htmlContent: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!env.brevoApiKey || !env.mailFrom) {
      reject(
        new Error(
          "Email service is not configured (BREVO_API_KEY / SMTP_FROM are missing)",
        ),
      );
      return;
    }

    const data = JSON.stringify({
      sender: {
        name: env.mailFromName,
        email: env.mailFrom,
      },
      to: [{ email: to }],
      subject,
      htmlContent,
    });

    const url = new URL(BREVO_API_URL);
    const options: https.RequestOptions = {
      hostname: url.hostname,
      path: url.pathname,
      method: "POST",
      family: 4,
      timeout: 30000,
      headers: {
        "api-key": env.brevoApiKey,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data),
      },
    };

    const req = https.request(options, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        if (res.statusCode! >= 200 && res.statusCode! < 300) {
          resolve();
        } else {
          reject(new Error(`Brevo API error ${res.statusCode}: ${body}`));
        }
      });
    });

    req.on("error", (err) => reject(err));
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Brevo API timeout"));
    });

    req.write(data);
    req.end();
  });
}

async function sendEmailWithRetry(
  to: string,
  subject: string,
  htmlContent: string,
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await sendEmail(to, subject, htmlContent);
      return;
    } catch (err) {
      if (attempt === MAX_ATTEMPTS) throw err;

      const delay = Math.pow(2, attempt - 1) * 1000;
      console.warn(
        `⚠️ Email send attempt ${attempt} failed, retrying in ${delay}ms...`,
      );
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

const frontendUrl = env.frontendUrl.replace(/\/$/, "");

export const sendVerificationEmail = async (
  email: string,
  token: string,
): Promise<void> => {
  const verifyUrl = `${frontendUrl}/verify-email?token=${token}`;

  try {
    await sendEmailWithRetry(
      email,
      "Verify your Boxlit email",
      `
        <h2>Welcome to Boxlit 👋</h2>

        <p>Please verify your email by clicking the button below.</p>

        <a href="${verifyUrl}"
          style="
            display:inline-block;
            padding:12px 24px;
            background:#6C63FF;
            color:#fff;
            text-decoration:none;
            border-radius:8px;
          ">
          Verify Email
        </a>

        <p>This link expires in 24 hours.</p>

        <p>If you didn't create an account, you can ignore this email.</p>
      `,
    );

    console.log("✅ Verification email sent via Brevo");
  } catch (err) {
    console.error("❌ Verification Email Error");
    console.error(err);
  }
};

export const sendWelcomeEmail = async (
  email: string,
  username: string,
): Promise<void> => {
  try {
    await sendEmailWithRetry(
      email,
      "Welcome to Boxlit 🎉",
      `
        <h2>Welcome ${escapeHtml(username)}! 🥊</h2>

        <p>Your account is ready.</p>

        <p>
          Start training, earn XP, maintain your streak,
          and become a better boxer every day.
        </p>

        <p>See you inside!</p>

        <strong>— Team Boxlit</strong>
      `,
    );

    console.log("✅ Welcome email sent via Brevo");
  } catch (err) {
    console.error("❌ Welcome Email Error");
    console.error(err);
  }
};

export const sendResetEmail = async (
  email: string,
  token: string,
): Promise<void> => {
  const resetUrl = `${frontendUrl}/reset-password?token=${token}`;

  try {
    await sendEmailWithRetry(
      email,
      "Reset your Boxlit password",
      `
        <p>You requested a password reset.</p>

        <a href="${resetUrl}"
          style="
            display:inline-block;
            padding:12px 24px;
            background:#6C63FF;
            color:white;
            text-decoration:none;
            border-radius:8px;
          ">
          Reset Password
        </a>

        <p>This link expires in 1 hour.</p>
      `,
    );

    console.log("✅ Password reset email sent via Brevo");
  } catch (err) {
    console.error("❌ Reset Email Error");
    console.error(err);
  }
};
