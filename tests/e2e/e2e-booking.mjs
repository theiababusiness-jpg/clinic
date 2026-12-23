const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

async function login(email) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Clinic123!" }),
  });
  const setCookies = res.headers.getSetCookie?.() ?? [];
  const cookie = setCookies[0]?.split(";")[0] ?? "";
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
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text };
}

const reception = await login("reception@noor.test");
check("reception login", reception.status === 200 && !!reception.cookie, `HTTP ${reception.status}`);

// NOTE: 2026-12-28 is a Monday; seed puts doctor leave on 2026-12-24.
const validBody = {
  branchId: "branch-demo",
  doctorId: "doc-demo",
  serviceId: "svc-consult",
  date: "2026-12-28",
  startTime: "14:00",
  patientId: "pat-demo-1",
  chiefComplaint: "ألم في السن العلوي",
};

const first = await postJson("/api/appointments", reception.cookie, validBody);
check("create booking Mon 11:00 -> 201", first.status === 201 && !!first.json.id, `HTTP ${first.status} ${JSON.stringify(first.json)}`);
const apptId = first.json.id;

const overlap = await postJson("/api/appointments", reception.cookie, validBody);
check("overlapping booking -> 409", overlap.status === 409, `HTTP ${overlap.status}`);

const outside = await postJson("/api/appointments", reception.cookie, { ...validBody, startTime: "07:00" });
check("outside schedule 07:00 -> 422", outside.status === 422, `HTTP ${outside.status}`);

if (apptId) {
  const skip = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, { to: "COMPLETED" });
  check("BOOKED->COMPLETED direct -> 422", skip.status === 422, `HTTP ${skip.status}`);

  const noReason = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, { to: "CANCELLED" });
  check("cancel without reason -> 422", noReason.status === 422, `HTTP ${noReason.status}`);

  const cancel = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, { to: "CANCELLED", reason: "patient_request" });
  check("cancel with reason -> 200 CANCELLED", cancel.status === 200 && cancel.json.status === "CANCELLED", `HTTP ${cancel.status}`);

  const rebook = await postJson("/api/appointments", reception.cookie, validBody);
  check("rebook freed slot -> 201", rebook.status === 201, `HTTP ${rebook.status}`);
}

const newPat = await postJson("/api/appointments", reception.cookie, {
  branchId: "branch-demo",
  doctorId: "doc-demo",
  serviceId: "svc-cleaning",
  date: "2026-12-28",
  startTime: "16:00",
  newPatient: { fullName: "مريض حجز اختبار", phone: "0555000099", consentToTreatmentComms: true },
});
check("new-patient booking -> 201", newPat.status === 201, `HTTP ${newPat.status}`);

const bookPage = await fetch(`${base}/dashboard/book`, { headers: { Cookie: reception.cookie } });
const bookText = await bookPage.text();
check("booking page renders patients/form", bookPage.status === 200 && bookText.includes("سارة محمد") && bookText.includes("حجز موعد جديد"), `HTTP ${bookPage.status}`);

const doctor = await login("doctor@noor.test");
const doctorCreate = await postJson("/api/appointments", doctor.cookie, { ...validBody, startTime: "15:00" });
check("doctor cannot create booking -> 403", doctorCreate.status === 403, `HTTP ${doctorCreate.status}`);

const owner = await login("owner@noor.test");
const dash = await fetch(`${base}/dashboard`, { headers: { Cookie: owner.cookie } });
const dashText = await dash.text();
check("owner dashboard renders today+controls", dash.status === 200 && dashText.includes("سارة محمد") && dashText.includes("حجز جديد"), `HTTP ${dash.status}`);

const clinicRes = await fetch(`${base}/clinic/noor-dental`);
const clinicText = await clinicRes.text();
check("public clinic page", clinicRes.status === 200 && clinicText.includes("عيادة النور") && clinicText.includes("تنظيف وتلميع الأسنان"), `HTTP ${clinicRes.status}`);

const missing = await fetch(`${base}/clinic/unknown-clinic-xyz`);
check("unknown clinic slug -> 404", missing.status === 404, `HTTP ${missing.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
