const base = process.argv[2] || "http://localhost:3002";

async function main() {
  const login = await fetch(`${base}/api/auth/demo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "ADMIN" }),
  });
  const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  if (!login.ok) throw new Error("admin demo login failed");

  const page = await fetch(`${base}/admin`, { headers: { cookie } });
  const html = await page.text();
  if (!page.ok) throw new Error(`admin page ${page.status}`);
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const match = text.match(/Total Patients\s+(\d+)/i);
  console.log("admin status", page.status);
  console.log("patient count", match?.[1] || "not found");
  console.log("doctors", (text.match(/Total Doctors\s+(\d+)/i) || [])[1]);
  console.log("staff", (text.match(/Total Staff\s+(\d+)/i) || [])[1]);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
