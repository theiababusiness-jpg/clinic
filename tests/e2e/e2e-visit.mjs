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
  return { status: res.status, json };
}

async function getText(path, cookie) {
  const res = await fetch(`${base}${path}`, { headers: { Cookie: cookie } });
  return { status: res.status, text: await res.text() };
}

function nextWorkday() {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(new Date());
  for (let add = 3; add < 10; add++) {
    const d = new Date(`${today}T12:00:00+03:00`);
    d.setUTCDate(d.getUTCDate() + add);
    const wd = d.getDay();
    if (wd >= 1 && wd <= 5) return d.toISOString().slice(0, 10);
  }
  throw new Error("no workday found");
}

const date = nextWorkday();
const reception = await login("reception@noor.test");
const doctor = await login("doctor@noor.test");
check("logins", reception.status === 200 && doctor.status === 200);

const booking = await postJson("/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-consult",
  date, startTime: "15:00", patientId: "pat-demo-1",
});
check("booking created", booking.status === 201, `HTTP ${booking.status} ${date}`);
const apptId = booking.json.id;

const earlyEnc = await postJson("/api/encounters", doctor.cookie, { appointmentId: apptId });
check("encounter while BOOKED -> 422", earlyEnc.status === 422, `HTTP ${earlyEnc.status}`);

for (const to of ["ARRIVED", "WAITING", "IN_CONSULTATION"]) {
  const t = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, { to });
  check(`transition -> ${to}`, t.status === 200, `HTTP ${t.status}`);
}

const enc = await postJson("/api/encounters", doctor.cookie, { appointmentId: apptId });
check("doctor opens encounter -> 201", enc.status === 201 && !!enc.json.id, `HTTP ${enc.status}`);
const encId = enc.json.id;

const recBody1 = "E2E-INTERNAL-BODY-XYZ تشخيص تجريبي";
const rec1 = await postJson(`/api/encounters/${encId}/records`, doctor.cookie, {
  type: "DIAGNOSIS", sectionKey: "diagnosis", body: recBody1,
  customFields: { toothNumber: 16, painScale: "moderate" }, sign: true,
});
check("signed record v1 -> 201", rec1.status === 201 && rec1.json.version === 1, `HTTP ${rec1.status} ${JSON.stringify(rec1.json)}`);

const invalid = await postJson(`/api/encounters/${encId}/records`, doctor.cookie, {
  type: "DIAGNOSIS", sectionKey: "diagnosis", body: "missing pain",
  customFields: { toothNumber: 16 }, sign: false,
});
check("record missing required custom field -> 422", invalid.status === 422, `HTTP ${invalid.status}`);

const receptionWrite = await postJson(`/api/encounters/${encId}/records`, reception.cookie, {
  type: "NOTE", sectionKey: "diagnosis", body: "reception attempt",
  customFields: { toothNumber: 16, painScale: "mild" }, sign: false,
});
check("reception clinical write -> 403", receptionWrite.status === 403, `HTTP ${receptionWrite.status}`);

const resign = await postJson(`/api/records/${rec1.json.id}/sign`, doctor.cookie, {});
check("re-sign signed record -> 409", resign.status === 409, `HTTP ${resign.status}`);

const recBody2 = "E2E-CORRECTION-BODY-XYZ تصحيح السن";
const rec2 = await postJson(`/api/encounters/${encId}/records`, doctor.cookie, {
  type: "DIAGNOSIS", sectionKey: "diagnosis", body: recBody2,
  customFields: { toothNumber: 17, painScale: "mild" }, sign: false,
});
check("correction as new version -> 201 v2", rec2.status === 201 && rec2.json.version === 2, `HTTP ${rec2.status}`);

const sign2 = await postJson(`/api/records/${rec2.json.id}/sign`, doctor.cookie, {});
check("sign draft v2 -> 200", sign2.status === 200, `HTTP ${sign2.status}`);

const visitPage = await getText(`/dashboard/appointments/${apptId}/visit`, doctor.cookie);
check("visit page shows both versions to doctor", visitPage.status === 200 && visitPage.text.includes(recBody1) && visitPage.text.includes(recBody2), `HTTP ${visitPage.status}`);

const patDoctor = await getText(`/dashboard/patients/pat-demo-1`, doctor.cookie);
check("patient timeline shows clinical bodies to doctor", patDoctor.status === 200 && patDoctor.text.includes(recBody1), `HTTP ${patDoctor.status}`);

const patReception = await getText(`/dashboard/patients/pat-demo-1`, reception.cookie);
check("patient page hides clinical bodies from reception", patReception.status === 200 && !patReception.text.includes(recBody1) && patReception.text.includes("سارة محمد"), `HTTP ${patReception.status}`);

const withdraw = await postJson(`/api/patients/pat-demo-1/consents`, reception.cookie, { type: "TREATMENT_COMMS", status: "WITHDRAWN" });
check("withdraw treatment-comms consent -> 201", withdraw.status === 201, `HTTP ${withdraw.status}`);
const afterWithdraw = await getText(`/dashboard/patients/pat-demo-1`, reception.cookie);
check("patient page shows withdrawn consent", afterWithdraw.text.includes("مسحوبة"), "");
const grant = await postJson(`/api/patients/pat-demo-1/consents`, reception.cookie, { type: "TREATMENT_COMMS", status: "GRANTED" });
check("re-grant consent -> 201", grant.status === 201, `HTTP ${grant.status}`);

const complete = await postJson(`/api/encounters/${encId}/complete`, doctor.cookie, {});
check("complete visit -> 200", complete.status === 200, `HTTP ${complete.status}`);

const afterComplete = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, { to: "CANCELLED", reason: "patient_request" });
check("completed appointment terminal -> 422", afterComplete.status === 422, `HTTP ${afterComplete.status}`);

const visitDone = await getText(`/dashboard/appointments/${apptId}/visit`, doctor.cookie);
check("visit page shows completed", visitDone.text.includes("الزيارة منتهية"), `HTTP ${visitDone.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
