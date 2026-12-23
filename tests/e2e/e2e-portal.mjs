const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

async function login(email) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Clinic123!" }),
  });
  const cookie = (res.headers.getSetCookie?.() ?? [])[0]?.split(";")[0] ?? "";
  return { status: res.status, cookie };
}

async function postJson(path, cookie, body) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

function futureMonday() {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(new Date());
  for (let add = 1; add < 10; add++) {
    const d = new Date(`${today}T12:00:00+03:00`);
    d.setUTCDate(d.getUTCDate() + add);
    if (d.getDay() === 1) return d.toISOString().slice(0, 10);
  }
  throw new Error("no monday");
}

const patient = await login("patient@noor.test");
const reception = await login("reception@noor.test");
check("patient + reception logins", patient.status === 200 && reception.status === 200);

const dashRedir = await fetch(`${base}/dashboard`, { headers: { Cookie: patient.cookie }, redirect: "manual" });
check("patient /dashboard -> redirect /portal", dashRedir.status >= 300 && dashRedir.status < 400 && (dashRedir.headers.get("location") ?? "").includes("/portal"), `HTTP ${dashRedir.status}`);

const portal1 = await fetch(`${base}/portal`, { headers: { Cookie: patient.cookie } });
const portalText1 = await portal1.text();
check("portal shows own name + seeded document", portal1.status === 200 && portalText1.includes("سارة محمد") && portalText1.includes("referral"), `HTTP ${portal1.status}`);

const monday = futureMonday();
const booking = await postJson("/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  date: monday, startTime: "15:00", patientId: "pat-demo-1",
});
check("reception booking for portal patient -> 201", booking.status === 201, `HTTP ${booking.status} ${monday}`);

const portal2 = await fetch(`${base}/portal`, { headers: { Cookie: patient.cookie } });
const portalText2 = await portal2.text();
check("portal shows booking confirmation notification", portalText2.includes("تأكيد حجز موعد"), "");

// Upload (declared PDF mime, marker content for verification)
const fd = new FormData();
fd.set("patientId", "pat-demo-1");
fd.set("kind", "referral");
fd.set("file", new Blob(["PORTAL-UPLOAD-MARKER"], { type: "application/pdf" }), "referral.pdf");
const uploadRes = await fetch(`${base}/api/documents`, {
  method: "POST", headers: { Cookie: reception.cookie }, body: fd,
});
const uploadJson = await uploadRes.json().catch(() => ({}));
check("reception uploads document -> 201", uploadRes.status === 201 && !!uploadJson.id, `HTTP ${uploadRes.status}`);
const docId = uploadJson.id;

const fdBad = new FormData();
fdBad.set("patientId", "pat-demo-1");
fdBad.set("file", new Blob(["plain"], { type: "text/plain" }), "note.txt");
const badRes = await fetch(`${base}/api/documents`, {
  method: "POST", headers: { Cookie: reception.cookie }, body: fdBad,
});
check("text upload rejected -> 422", badRes.status === 422, `HTTP ${badRes.status}`);

const dl = await fetch(`${base}/api/documents/${docId}/download`, { headers: { Cookie: patient.cookie } });
const dlText = await dl.text();
check("patient downloads own uploaded document", dl.status === 200 && dlText.includes("PORTAL-UPLOAD-MARKER"), `HTTP ${dl.status}`);

const seedDl = await fetch(`${base}/api/documents/doc-seed-1/download`, { headers: { Cookie: patient.cookie } });
const seedText = await seedDl.text();
check("patient downloads seeded document", seedDl.status === 200 && seedText.includes("SEED-REFERRAL-DOC"), `HTTP ${seedDl.status}`);

// Consent self-service
const grant = await postJson("/api/patients/pat-demo-1/consents", reception.cookie, { type: "MARKETING", status: "GRANTED" });
check("reception grants marketing consent -> 201", grant.status === 201, `HTTP ${grant.status}`);

const withdrawOwn = await postJson("/api/patients/pat-demo-1/consents", patient.cookie, { type: "MARKETING", status: "WITHDRAWN" });
check("patient withdraws OWN consent -> 201", withdrawOwn.status === 201, `HTTP ${withdrawOwn.status}`);

const withdrawOther = await postJson("/api/patients/pat-demo-2/consents", patient.cookie, { type: "MARKETING", status: "WITHDRAWN" });
check("patient cannot withdraw OTHER consent -> 403", withdrawOther.status === 403, `HTTP ${withdrawOther.status}`);

const clinicRedir = await fetch(`${base}/dashboard/clinic`, { headers: { Cookie: patient.cookie }, redirect: "manual" });
check("patient blocked from staff settings -> redirect portal", clinicRedir.status >= 300 && clinicRedir.status < 400, `HTTP ${clinicRedir.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
