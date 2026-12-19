const base = process.argv[2] || "http://localhost:3002";
const secret = process.env.DEMO_CLEANUP_SECRET || "local_demo_cleanup_secret";

function cookieFrom(res: Response) {
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
}

async function login(role: string) {
  const res = await fetch(`${base}/api/auth/demo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error(`login ${role} failed ${res.status}`);
  return cookieFrom(res);
}

async function main() {
  const admin = await login("ADMIN");
  const desk = await login("RECEPTIONIST");
  const doctorsRes = await fetch(`${base}/api/admin/doctors`, { headers: { cookie: admin } });
  const doctorId = (await doctorsRes.json())?.data?.[0]?.id;
  const phone = `0300555${String(Date.now()).slice(-4)}`;

  const booking = await fetch(`${base}/api/appointments`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: desk },
    body: JSON.stringify({
      registerNewPatient: true,
      patientName: "Cleanup Temp Patient",
      patientPhone: phone,
      gender: "FEMALE",
      age: 29,
      doctorId,
      appointmentDate: new Date().toISOString().slice(0, 10),
      appointmentTime: "12:00 PM",
      appointmentType: "REGULAR",
      serviceCategory: "OPD",
      reason: "Cleanup isolation check",
    }),
  });
  if (booking.status !== 201) {
    const booked = await booking.json();
    throw new Error(`booking failed: ${booking.status} ${booked.error || ""}`);
  }

  const logout = await fetch(`${base}/api/auth/logout`, {
    method: "POST",
    headers: { cookie: desk },
  });
  if (!logout.ok) throw new Error("logout failed");

  const cleanup = await fetch(`${base}/api/demo/cleanup`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
  });
  const cleanupJson = await cleanup.json();
  if (!cleanup.ok) throw new Error(`cleanup failed: ${cleanup.status}`);
  console.log("cleanup", cleanupJson);

  const adminAfter = await login("ADMIN");
  const patients = await fetch(`${base}/api/patients?limit=100`, {
    headers: { cookie: adminAfter },
  });
  const patientsJson = await patients.json();
  const total = patientsJson?.pagination?.total;
  const leaked = JSON.stringify(patientsJson).includes("Cleanup");
  console.log("patients after cleanup", total, "leaked", leaked);
  if (Number(total) < 50) throw new Error(`seed patients missing after cleanup: ${total}`);
  if (leaked) throw new Error("temporary visitor patient survived cleanup");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
