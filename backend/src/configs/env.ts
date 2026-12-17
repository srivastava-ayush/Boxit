import dotenv from "dotenv";

dotenv.config({ quiet: true });

/**
 * Reads an environment variable and fails fast when it is missing.
 * Missing auth secrets must never silently fall back to a default value.
 */
function required(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `[env] Missing required environment variable: ${name}. See backend/.env.example.`,
    );
  }

  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

const isProduction = process.env.NODE_ENV === "production";

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) {
  throw new Error("[env] JWT_SECRET must be at least 32 characters long.");
}
if (/^(supersecretkey|secret|changeme|password)$/i.test(jwtSecret)) {
  throw new Error(
    "[env] JWT_SECRET is set to a known placeholder value. Generate a real secret.",
  );
}

const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`[env] PORT must be a positive integer, received "${process.env.PORT}".`);
}

const frontendUrl =
  optional("FRONTEND_URL") ?? (isProduction ? undefined : "http://localhost:5173");
if (!frontendUrl) {
  throw new Error(
    "[env] Missing required environment variable: FRONTEND_URL (needed for email links).",
  );
}

const defaultOrigins = isProduction
  ? ["https://boxlit.vercel.app"]
  : ["http://localhost:5173"];

const configuredOrigins = optional("ALLOWED_ORIGINS")
  ?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins =
  configuredOrigins && configuredOrigins.length > 0
    ? configuredOrigins
    : defaultOrigins;

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction,
  port,
  jwtSecret,
  mongoUri: required("MONGO_URI"),
  frontendUrl,
  allowedOrigins,
  /**
   * Optional. Set this when the frontend and API share a parent domain
   * (for example ".boxit.app") so the auth cookie is shared by both.
   */
  cookieDomain: optional("COOKIE_DOMAIN"),
  /**
   * Optional. Google OAuth Web Client ID. Leave unset to disable Google
   * sign-in (POST /auth/google returns 503).
   */
  googleClientId: optional("GOOGLE_CLIENT_ID"),
  brevoApiKey: optional("BREVO_API_KEY"),
  mailFrom: optional("SMTP_FROM"),
  mailFromName: optional("SMTP_FROM_NAME") ?? "Boxlit",
} as const;
