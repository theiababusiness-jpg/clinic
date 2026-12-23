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
    body: JSON.stringify(body ?? {}),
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

const doctor = await login("doctor@noor.test");
const reception = await login("reception@noor.test");
const lab = await login("lab@noor.test");
const patient = await login("patient@noor.test");
check("logins incl lab", [doctor, reception, lab, patient].every((x) => x.status === 200));

const monday = futureMonday();
const booking = await postJson("/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  date: monday, startTime: "09:00", patientId: "pat-demo-1",
});
check("booking -> 201", booking.status === 201, `HTTP ${booking.status} ${monday}`);
const apptId = booking.json.id;

for (const to of ["ARRIVED", "WAITING", "IN_CONSULTATION"]) {
  const t = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, { to });
  check(`transition ${to}`, t.status === 200, `HTTP ${t.status}`);
}

const enc = await postJson("/api/encounters", doctor.cookie, { appointmentId: apptId });
check("doctor opens encounter", enc.status === 201, `HTTP ${enc.status}`);
const encId = enc.json.id;

const order = await postJson("/api/lab-orders", doctor.cookie, {
  encounterId: encId, testNameAr: "صورة دم كاملة CBC", priority: "URGENT", notes: "صائم",
});
check("doctor orders CBC -> 201", order.status === 201, `HTTP ${order.status} ${JSON.stringify(order.json)}`);
const orderId = order.json.id;

const receptionResult = await postJson(`/api/lab-orders/${orderId}/result`, reception.cookie, {
  resultBody: "نتيجة من الاستقبال",
});
check("reception cannot enter result -> 403", receptionResult.status === 403, `HTTP ${receptionResult.status}`);

const labResult = await postJson(`/api/lab-orders/${orderId}/result`, lab.cookie, {
  resultBody: "Hb 13.5 g/dL — ضمن الطبيعي (اختبار)",
});
check("lab enters result -> 200", labResult.status === 200, `HTTP ${labResult.status}`);

const portalBefore = await fetch(`${base}/portal`, { headers: { Cookie: patient.cookie } });
const portalBeforeText = await portalBefore.text();
check("patient NOT notified before approval", !portalBeforeText.includes("نتيجة مختبر جاهزة"), "");

const approve = await postJson(`/api/lab-orders/${orderId}/approve`, doctor.cookie, {});
check("doctor approves result -> 200", approve.status === 200, `HTTP ${approve.status}`);

const portalAfter = await fetch(`${base}/portal`, { headers: { Cookie: patient.cookie } });
const portalAfterText = await portalAfter.text();
check("patient notified after approval", portalAfterText.includes("نتيجة مختبر جاهزة"), "");

const reApprove = await postJson(`/api/lab-orders/${orderId}/approve`, doctor.cookie, {});
check("re-approve -> 422", reApprove.status === 422, `HTTP ${reApprove.status}`);

// Reject -> re-enter -> approve cycle
const order2 = await postJson("/api/lab-orders", doctor.cookie, {
  encounterId: encId, testNameAr: "سكر صائم", priority: "ROUTINE",
});
const order2Id = order2.json.id;
check("second order -> 201", order2.status === 201, `HTTP ${order2.status}`);

await postJson(`/api/lab-orders/${order2Id}/result`, lab.cookie, { resultBody: "95 mg/dL" });
const reject = await postJson(`/api/lab-orders/${order2Id}/reject`, doctor.cookie, { reason: "أعد المعايرة ثم أعد الإدخال" });
check("doctor rejects result -> 200", reject.status === 200, `HTTP ${reject.status}`);

const reenter = await postJson(`/api/lab-orders/${order2Id}/result`, lab.cookie, { resultBody: "96 mg/dL بعد المعايرة" });
check("lab re-enters corrected result -> 200", reenter.status === 200, `HTTP ${reenter.status}`);

const approve2 = await postJson(`/api/lab-orders/${order2Id}/approve`, doctor.cookie, {});
check("doctor approves corrected result -> 200", approve2.status === 200, `HTTP ${approve2.status}`);

const labPage = await fetch(`${base}/dashboard/lab`, { headers: { Cookie: lab.cookie } });
const labText = await labPage.text();
check("lab board shows orders + approved status", labPage.status === 200 && labText.includes("صورة دم كاملة CBC") && labText.includes("معتمدة وأُشعر المريض"), `HTTP ${labPage.status}`);

const patPage = await fetch(`${base}/dashboard/patients/pat-demo-1`, { headers: { Cookie: doctor.cookie } });
const patText = await patPage.text();
check("patient timeline includes LAB_ORDER + approved result", patText.includes("طلب مختبر: صورة دم كاملة CBC") && patText.includes("96 mg/dL"), `HTTP ${patPage.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
