import "dotenv/config";
import { spawnSync } from "child_process";

const src = process.env.DATABASE_URL;
if (!src) throw new Error("DATABASE_URL missing");

const result = spawnSync("npx", ["tsx", "prisma/seed-demo.ts"], {
  stdio: "inherit",
  shell: true,
  env: {
    ...process.env,
    APP_MODE: "demo",
    DEMO_SEED_CONFIRM: "yes",
    DATABASE_URL: src,
  },
});

if (result.status === 0) {
  console.error("Guard failed: seed-demo ran against a non-demo database name.");
  process.exit(1);
}
console.log("Guard passed: seed-demo refused the non-demo database.");
