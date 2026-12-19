const base = process.argv[2] || "http://localhost:3002";

async function main() {
  const login = await fetch(`${base}/api/auth/demo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "ADMIN" }),
  });
  const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const today = new Date().toISOString().slice(0, 10);
  for (const path of [
    "/api/appointments?limit=20",
    `/api/appointments?limit=20&date=${today}`,
    "/api/appointments?limit=20&date=all",
  ]) {
    const res = await fetch(`${base}${path}`, { headers: { cookie } });
    const json = await res.json();
    const total = json?.pagination?.total ?? json?.data?.length ?? json?.appointments?.length;
    console.log(path, res.status, "total", total, json.error || "");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
