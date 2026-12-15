import dns from "dns";
import app from "./app";
import connectDB from "./configs/db";
import { env } from "./configs/env";

dns.setDefaultResultOrder("ipv4first");

const start = async (): Promise<void> => {
  await connectDB();

  app.listen(env.port, () => {
    console.log(
      `🚀 Server running on port ${env.port} (${env.nodeEnv})`,
    );
  });
};

start().catch((err) => {
  console.error("[startup] Failed to start server:", err);
  process.exit(1);
});
