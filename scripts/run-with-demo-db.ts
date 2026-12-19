/**
 * Runs a command against the local demo database URL derived from DATABASE_URL.
 * Does not print credentials.
 */
import "dotenv/config";
import { spawn } from "child_process";

const src = process.env.DATABASE_URL;
if (!src) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const demoUrl = new URL(src);
demoUrl.pathname = "/gias_hospital_demo";

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: tsx scripts/run-with-demo-db.ts <command> [args...]");
  process.exit(1);
}

const child = spawn(args[0], args.slice(1), {
  stdio: "inherit",
  shell: true,
  env: {
    ...process.env,
    DATABASE_URL: demoUrl.toString(),
    APP_MODE: "demo",
    DEMO_JWT_SECRET:
      process.env.DEMO_JWT_SECRET || "local_demo_jwt_secret_not_for_production_use",
    DEMO_SEED_CONFIRM: "yes",
    DEMO_ENVIRONMENT_IDENTITY: "ghias-hospital-demo",
    DEMO_CLEANUP_SECRET: process.env.DEMO_CLEANUP_SECRET || "local_demo_cleanup_secret",
    COOKIE_NAME: "gias_demo_auth_token",
  },
});

child.on("exit", (code) => process.exit(code ?? 1));
