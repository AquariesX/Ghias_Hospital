const base = process.argv[2] || "http://localhost:3002";

async function login(role: string) {
  const res = await fetch(`${base}/api/auth/demo`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role }),
  });
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const json = await res.json();
  if (!res.ok) throw new Error(`login ${role} failed: ${res.status} ${json.error || ""}`);
  return cookie;
}

async function main() {
  const desk = await login("RECEPTIONIST");
  const before = await fetch(`${base}/api/patients?limit=5`, { headers: { cookie: desk } });
  const beforeJson = await before.json();
  console.log("desk before status", before.status, "total", beforeJson.pagination?.total, beforeJson.error);

  const admin = await login("ADMIN");
  const doctorsRes = await fetch(`${base}/api/admin/doctors`, { headers: { cookie: admin } });
  const doctorsJson = await doctorsRes.json();
  const doctorId = doctorsJson.data[0].id;
  const phone = `0300555${String(Date.now()).slice(-4)}`;
  const booking = await fetch(`${base}/api/appointments`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: desk },
    body: JSON.stringify({
      registerNewPatient: true,
      patientName: "Isolation Probe Patient",
      patientPhone: phone,
      gender: "MALE",
      age: 41,
      doctorId,
      appointmentDate: new Date().toISOString().slice(0, 10),
      appointmentTime: "01:00 PM",
      appointmentType: "REGULAR",
      serviceCategory: "OPD",
      reason: "Isolation probe",
    }),
  });
  const booked = await booking.json();
  console.log("booking", booking.status, booked.appointment?.id, booked.error);

  const deskAfter = await fetch(`${base}/api/patients?limit=100`, { headers: { cookie: desk } });
  const deskAfterJson = await deskAfter.json();
  const deskNames = (deskAfterJson.data || []).map((p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`);
  console.log("desk total", deskAfterJson.pagination?.total);
  console.log("desk sees Isolation", deskNames.some((n: string) => n.includes("Isolation")));

  const other = await login("NURSE");
  const otherAfter = await fetch(`${base}/api/patients?limit=100`, { headers: { cookie: other } });
  const otherJson = await otherAfter.json();
  const otherNames = (otherJson.data || []).map((p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`);
  console.log("nurse status", otherAfter.status, "total", otherJson.pagination?.total, otherJson.error);
  console.log("nurse sees Isolation", otherNames.some((n: string) => n.includes("Isolation")));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
