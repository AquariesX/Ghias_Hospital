/**
 * Creates the local demo database if it does not exist.
 * Never touches the production hospital database contents.
 */
import "dotenv/config";
import { Client } from "pg";

async function main() {
  const src = process.env.DATABASE_URL;
  if (!src) throw new Error("DATABASE_URL is not set");

  const adminUrl = new URL(src);
  adminUrl.pathname = "/postgres";

  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  const exists = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = $1",
    ["gias_hospital_demo"]
  );
  if (!exists.rowCount) {
    await client.query("CREATE DATABASE gias_hospital_demo");
    console.log("created gias_hospital_demo");
  } else {
    console.log("gias_hospital_demo already exists");
  }
  await client.end();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
