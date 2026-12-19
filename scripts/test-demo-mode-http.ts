/**
 * HTTP verification for production-default and demo-mode flows.
 * Usage:
 *   npx tsx scripts/test-demo-mode-http.ts production http://localhost:3001
 *   npx tsx scripts/test-demo-mode-http.ts demo http://localhost:3002
 */
const mode = process.argv[2] || "production";
const base = process.argv[3] || "http://localhost:3001";

type Jar = { cookie: string };

async function req(
  path: string,
  init: RequestInit & { jar?: Jar } = {}
): Promise<{ status: number; json: any; headers: Headers }> {
  const headers = new Headers(init.headers);
  if (init.jar?.cookie) headers.set("cookie", init.jar.cookie);
  const res = await fetch(`${base}${path}`, { ...init, headers, redirect: "manual" });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (init.jar && setCookie.length) {
    init.jar.cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json, headers: res.headers };
}

function assert(cond: unknown, message: string) {
  if (!cond) throw new Error(message);
  console.log(`  ✓ ${message}`);
}

async function testProduction() {
  console.log("Production-mode checks");
  const appMode = await req("/api/app-mode");
  assert(appMode.status === 200 && appMode.json.demo === false, "APP_MODE defaults to production");

  const loginPage = await fetch(`${base}/login`);
  const html = await loginPage.text();
  assert(loginPage.ok, "Login page loads");
  assert(!html.includes("Explore Live Demo"), "Demo button hidden in production");
  assert(
    !html.includes("Explore the hospital management system using fictional patient records"),
    "Demo helper text hidden in production"
  );

  const demoLogin = await req("/api/auth/demo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "ADMIN" }),
  });
  assert(demoLogin.status === 404, "Demo login endpoint disabled in production");

  const jar: Jar = { cookie: "" };
  const login = await req("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier: "admin_user", password: "Admin@1234" }),
    jar,
  });
  if (login.status !== 200) {
    const retry = await req("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier: "admin", password: "Admin@1234" }),
      jar,
    });
    assert(retry.status === 200, `Production login succeeded (${retry.status})`);
  } else {
    assert(true, "Production login succeeded");
  }

  const me = await req("/api/auth/me", { jar });
  assert(me.status === 200 && me.json.user?.role === "ADMIN", "Production session returns admin user");
}

async function demoLogin(role: string): Promise<Jar> {
  const jar: Jar = { cookie: "" };
  const res = await req("/api/auth/demo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role }),
    jar,
  });
  assert(res.status === 200 && jar.cookie, `Demo login works for ${role}`);
  return jar;
}

async function testDemo() {
  console.log("Demo-mode checks");
  const appMode = await req("/api/app-mode");
  assert(appMode.status === 200 && appMode.json.demo === true, "Demo mode enabled");

  const loginPage = await fetch(`${base}/login`);
  const html = await loginPage.text();
  assert(html.includes("Login as Guest"), "Login as Guest button is visible");
  assert(
    html.includes(
      "Explore the hospital management system using fictional patient records. No account required."
    ),
    "Required demo helper text is visible"
  );
  assert(!html.includes("Admin@1234"), "Production passwords are not in the login HTML");

  for (const role of ["ADMIN", "DOCTOR", "NURSE", "RECEPTIONIST"]) {
    const jar = await demoLogin(role);
    const me = await req("/api/auth/me", { jar });
    assert(me.status === 200, `${role} session is valid`);
    await req("/api/auth/logout", { method: "POST", jar });
  }

  const admin = await demoLogin("ADMIN");
  const patients = await req("/api/patients?limit=50", { jar: admin });
  assert(patients.status === 200, "Admin can list demo patients");
  const total = patients.json?.pagination?.total ?? patients.json?.data?.length;
  assert(Number(total) >= 50, `Dashboard/patient list is populated (${total})`);

  const doctors = await req("/api/admin/doctors", { jar: admin });
  assert(doctors.status === 200, "Admin can list doctors");

  const visitorA = await demoLogin("RECEPTIONIST");
  const visitorB = await demoLogin("RECEPTIONIST");

  const doctorsLookup = await req("/api/admin/doctors", { jar: admin });
  const doctorId =
    doctorsLookup.json?.data?.[0]?.id ||
    doctorsLookup.json?.doctors?.[0]?.id ||
    doctorsLookup.json?.[0]?.id;

  const uniquePhone = `0300555${String(Date.now()).slice(-4)}`;
  const booking = await req("/api/appointments", {
    method: "POST",
    headers: { "content-type": "application/json" },
    jar: visitorA,
    body: JSON.stringify({
      registerNewPatient: true,
      patientName: "Demo Visitor Patient",
      patientPhone: uniquePhone,
      gender: "MALE",
      age: 34,
      doctorId,
      appointmentDate: new Date().toISOString().slice(0, 10),
      appointmentTime: "11:00 AM",
      appointmentType: "REGULAR",
      serviceCategory: "OPD",
      reason: "Demo consultation",
    }),
  });
  assert(
    booking.status === 200 || booking.status === 201,
    `Appointment creation works (${booking.status} ${booking.json?.error || ""})`
  );
  const created = booking.json?.appointment || booking.json?.data || booking.json;
  assert(created?.tokenNumber || created?.appointment?.tokenNumber, "OPD token allocated");
  const mr =
    created?.mrNumber ||
    created?.patient?.mrNumber ||
    created?.appointment?.mrNumber;
  assert(Boolean(mr), `MR allocated (${mr || "missing"})`);

  const appointmentId = created?.id || created?.appointment?.id;
  if (appointmentId) {
    const printRes = await fetch(`${base}/appointments/${appointmentId}/print`, {
      headers: { cookie: visitorA.cookie },
    });
    assert(printRes.ok, `Sample receipt/print page loads (${printRes.status})`);
  }

  const listB = await req("/api/patients?search=Demo%20Visitor%20Patient", { jar: visitorB });
  const foundB = JSON.stringify(listB.json).includes("Demo Visitor Patient");
  assert(!foundB, "Visitor B cannot see Visitor A's temporary patient");

  const statusPatch = await req("/api/admin/users/does-not-matter/status", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    jar: admin,
    body: JSON.stringify({ status: "SUSPENDED" }),
  });
  assert(statusPatch.status === 403, "Demo admin cannot change user account status");

  const cleanupDenied = await req("/api/demo/cleanup", { method: "POST" });
  assert(cleanupDenied.status === 401, "Cleanup endpoint rejects unauthenticated calls");
}

async function main() {
  if (mode === "demo") await testDemo();
  else await testProduction();
  console.log("All requested checks passed.");
}

main().catch((err) => {
  console.error("Test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
