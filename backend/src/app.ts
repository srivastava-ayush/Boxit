import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.routes";
import workoutRoutes from "./routes/workout.routes";
import { env } from "./configs/env";
import { apiLimiter } from "./middlewares/rate-limit.middleware";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware";
import { HttpError } from "./utils/http-error";

const app = express();

// Required for correct client IPs (rate limiting) behind a single proxy such
// as Render/Railway/Vercel. Without it every request looks like the proxy.
if (env.isProduction) {
  app.set("trust proxy", 1);
}

app.disable("x-powered-by");

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser clients (curl, mobile) that send no Origin header.
      if (!origin) return callback(null, true);

      if (env.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      callback(new HttpError(403, "Origin not allowed by CORS"));
    },
    credentials: true,
  }),
);

app.use(express.json({ limit: "16kb" }));
app.use(cookieParser());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

app.use("/auth", apiLimiter, authRoutes);
app.use("/workouts", apiLimiter, workoutRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
