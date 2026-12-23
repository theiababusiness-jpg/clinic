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

async function call(method, path, cookie, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text };
}

function futureDateForWeekday(target) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(new Date());
  for (let add = 1; add < 10; add++) {
    const d = new Date(`${today}T12:00:00+03:00`);
    d.setUTCDate(d.getUTCDate() + add);
    if (d.getDay() === target) return d.toISOString().slice(0, 10);
  }
  throw new Error("no date");
}

const owner = await login("owner@noor.test");
const reception = await login("reception@noor.test");
const doctor = await login("doctor@noor.test");
check("logins", [owner, reception, doctor].every((x) => x.status === 200));

// --- Services ---
const svcBody = {
  specialtyId: "spec-dental", code: "E2EIMG3", nameAr: "خدمة تصوير اختبار ثانية",
  nameEn: "E2E Imaging Service", price: 300, durationMinutes: 20,
  preparationRequired: true,
};
const receptionSvc = await call("POST", "/api/services", reception.cookie, { ...svcBody, code: "E2EIMG2" });
check("reception cannot create service -> 403", receptionSvc.status === 403, `HTTP ${receptionSvc.status}`);

const created = await call("POST", "/api/services", owner.cookie, svcBody);
check("owner creates service -> 201", created.status === 201, `HTTP ${created.status} ${JSON.stringify(created.json)}`);
const svcId = created.json.id;

let pub = await call("GET", "/clinic/noor-dental", "");
check("active service appears on public page", pub.status === 200 && pub.text.includes("خدمة تصوير اختبار ثانية"), `HTTP ${pub.status}`);

const off = await call("PATCH", `/api/services/${svcId}`, owner.cookie, { isActive: false });
check("owner deactivates service -> 200", off.status === 200, `HTTP ${off.status}`);
pub = await call("GET", "/clinic/noor-dental", "");
check("inactive service hidden from public page", !pub.text.includes("خدمة تصوير اختبار ثانية"), "");

const on = await call("PATCH", `/api/services/${svcId}`, owner.cookie, { isActive: true });
check("owner reactivates service -> 200", on.status === 200, `HTTP ${on.status}`);

// --- Schedules ---
const sunday = futureDateForWeekday(0);
const sched = await call("POST", "/api/schedules", owner.cookie, {
  doctorId: "doc-demo", branchId: "branch-demo", weekday: 0, startMinute: 600, endMinute: 720,
});
check("owner sets Sunday schedule -> 201", sched.status === 201, `HTTP ${sched.status}`);

const sundayBooking = await call("POST", "/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-consult",
  date: sunday, startTime: "10:00", patientId: "pat-demo-1",
});
check("booking on newly scheduled Sunday -> 201", sundayBooking.status === 201, `HTTP ${sundayBooking.status} ${sunday}`);

const receptionSched = await call("POST", "/api/schedules", reception.cookie, {
  doctorId: "doc-demo", branchId: "branch-demo", weekday: 3, startMinute: 540, endMinute: 1020,
});
check("reception cannot manage schedules -> 403", receptionSched.status === 403, `HTTP ${receptionSched.status}`);

const doctorOwn = await call("POST", "/api/schedules", doctor.cookie, {
  doctorId: "doc-demo", branchId: "branch-demo", weekday: 2, startMinute: 540, endMinute: 1020,
});
check("doctor updates own schedule -> 201", doctorOwn.status === 201, `HTTP ${doctorOwn.status}`);

const doctorOther = await call("POST", "/api/schedules", doctor.cookie, {
  doctorId: "doc-other", branchId: "branch-demo", weekday: 2, startMinute: 540, endMinute: 1020,
});
check("doctor cannot schedule someone else -> 403", doctorOther.status === 403, `HTTP ${doctorOther.status}`);

// --- Tasks ---
const taskTitle = "مهمة متابعة اختبار E2E";
const task = await call("POST", "/api/tasks", reception.cookie, {
  titleAr: taskTitle, assigneeId: "user-reception", branchId: "branch-demo", patientId: "pat-demo-1",
});
check("reception creates task -> 201", task.status === 201, `HTTP ${task.status}`);
const taskId = task.json.id;

const doctorPatch = await call("PATCH", `/api/tasks/${taskId}`, doctor.cookie, { status: "DONE" });
check("non-assignee doctor cannot complete task -> 403", doctorPatch.status === 403, `HTTP ${doctorPatch.status}`);

const tasksPage = await call("GET", "/dashboard/tasks", reception.cookie);
check("tasks page lists task", tasksPage.status === 200 && tasksPage.text.includes(taskTitle), `HTTP ${tasksPage.status}`);

const done = await call("PATCH", `/api/tasks/${taskId}`, reception.cookie, { status: "DONE" });
check("assignee completes task -> 200", done.status === 200, `HTTP ${done.status}`);

// --- Notifications consent gate ---
const monday = futureDateForWeekday(1);
const noConsentBooking = await call("POST", "/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  date: monday, startTime: "12:00",
  newPatient: { fullName: "مريض بلا موافقة اختبار", phone: "0555000088", consentToTreatmentComms: false },
});
check("booking without consent -> 201", noConsentBooking.status === 201, `HTTP ${noConsentBooking.status} ${monday}`);

let notifPage = await call("GET", "/dashboard/notifications", owner.cookie);
check("notifications log shows skipped (no consent)", notifPage.status === 200 && notifPage.text.includes("تخطي"), `HTTP ${notifPage.status}`);
check("notifications log shows created confirmations", notifPage.text.includes("تأكيد حجز"), "");

const freshBooking = await call("POST", "/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  date: monday, startTime: "12:30", patientId: "pat-demo-1",
});
check("fresh consent-granted booking queues notifications", freshBooking.status === 201, `HTTP ${freshBooking.status}`);

const processed = await call("POST", "/api/notifications/process", owner.cookie, {});
check("process notifications -> 200 with count", processed.status === 200 && (processed.json.processed ?? 0) >= 1, `HTTP ${processed.status} ${JSON.stringify(processed.json)}`);

notifPage = await call("GET", "/dashboard/notifications", owner.cookie);
check("notifications page shows WHATSAPP channel", notifPage.text.includes("WHATSAPP"), "");

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
