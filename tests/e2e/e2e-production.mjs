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

const monday = futureMonday();
void monday;
function riYadhNowHHMM() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());
}
function futureTimeHHMM() {
  const [h, m] = riYadhNowHHMM().split(":").map(Number);
  const nowMinutes = h * 60 + m;
  // Doctor schedule 09:00-17:00. Pick a time safely after now inside it.
  const total = nowMinutes < 15 * 60 ? Math.max(nowMinutes + 60, 10 * 60) : 16 * 60;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
const doctor = await login("doctor@noor.test");
const reception = await login("reception@noor.test");
const patient = await login("patient@noor.test");
check("logins", [doctor, reception, patient].every((x) => x.status === 200));

// --- Walk-in ---
const walk = await call("POST", "/api/walk-ins", reception.cookie, {
  patientId: "pat-demo-1", branchId: "branch-demo",
  doctorId: "doc-demo", serviceId: "svc-followup",
});
check("reception registers walk-in -> 201", walk.status === 201, `HTTP ${walk.status} ${JSON.stringify(walk.json)}`);
const walkId = walk.json.id;

const walkPage1 = await call("GET", "/dashboard/walk-ins", reception.cookie);
check("walk-in board lists patient", walkPage1.text.includes("سارة محمد"), `HTTP ${walkPage1.status}`);

const called = await call("POST", `/api/walk-ins/${walkId}/call`, reception.cookie);
check("call walk-in -> 200", called.status === 200, `HTTP ${called.status}`);

function nextDoctorDay() {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });
  const [h] = riYadhNowHHMM().split(":").map(Number);
  const today = fmt.format(new Date());
  const start = new Date(`${today}T12:00:00+03:00`);
  // After-hours (past 17:00 shift end): test against the next Mon-Fri day.
  const from = h >= 17 ? 1 : 0;
  let found = 0;
  for (let add = from; add < 12; add++) {
    const d = new Date(start.getTime());
    d.setUTCDate(d.getUTCDate() + add);
    const wd = d.getDay();
    if (wd >= 1 && wd <= 5) {
      found++;
      // Seed puts doctor leave on the first day after the seed date; skip it.
      if (found >= 2) return d.toISOString().slice(0, 10);
    }
  }
  throw new Error("no doctor day");
}
const converted = await call("POST", `/api/walk-ins/${walkId}/convert`, reception.cookie, {
  doctorId: "doc-demo", serviceId: "svc-followup",
  startTime: futureTimeHHMM(), date: nextDoctorDay(),
});
check("convert walk-in to consultation -> 201", converted.status === 201 && !!converted.json.appointmentId, `HTTP ${converted.status} ${JSON.stringify(converted.json)}`);

const reConvert = await call("POST", `/api/walk-ins/${walkId}/convert`, reception.cookie, {
  doctorId: "doc-demo", serviceId: "svc-followup", startTime: "14:30",
});
check("re-convert converted walk-in -> 422", reConvert.status === 422, `HTTP ${reConvert.status}`);

// --- Plan sessions + revision ---
const plan = await call("POST", "/api/treatment-plans", doctor.cookie, {
  patientId: "pat-demo-1", branchId: "branch-demo", titleAr: "خطة جلسات اختبار",
  items: [
    { serviceId: "svc-cleaning", descriptionAr: "تنظيف", quantity: 1, unitPrice: 250, plannedSessions: 4 },
  ],
});
check("plan with plannedSessions -> 201", plan.status === 201, `HTTP ${plan.status}`);
const planId = plan.json.id;
await call("POST", `/api/treatment-plans/${planId}/submit`, doctor.cookie);
const approve = await call("POST", `/api/treatment-plans/${planId}/approve`, patient.cookie, {});
check("patient approves session plan -> 200", approve.status === 200, `HTTP ${approve.status}`);

const patPage = await call("GET", "/dashboard/patients/pat-demo-1", doctor.cookie);
const itemIdMatch = patPage.text.match(/item_[a-z0-9]+/);
check("patient page exposes session item id", !!itemIdMatch, "");

// Obtain item id via portal page HTML embedded data is hard; use API list through patient page JSON payload search
const itemMatch = patPage.text.match(/item_[a-z0-9]+/);
const itemId = itemMatch?.[0];
const sessionRes = itemId
  ? await call("POST", `/api/treatment-plan-items/${itemId}/sessions`, doctor.cookie, { delta: 1 })
  : { status: 0, json: {} };
check("record delivered session +1 -> 200 delivered=1", sessionRes.status === 200 && sessionRes.json.delivered === 1, `HTTP ${sessionRes.status} ${JSON.stringify(sessionRes.json)} item=${itemId}`);

const overSession = itemId
  ? await call("POST", `/api/treatment-plan-items/${itemId}/sessions`, doctor.cookie, { delta: 99 })
  : { status: 0 };
check("session beyond planned -> 422", overSession.status === 422, `HTTP ${overSession.status}`);

const revise = await call("POST", `/api/treatment-plans/${planId}/revise`, doctor.cookie, {
  items: [
    { serviceId: "svc-followup", descriptionAr: "مراجعة", quantity: 1, unitPrice: 100, plannedSessions: 2 },
  ],
});
check("revise approved plan -> 201 new draft", revise.status === 201 && revise.json.id !== planId, `HTTP ${revise.status} ${JSON.stringify(revise.json)}`);

const reviseAgain = await call("POST", `/api/treatment-plans/${revise.json.id}/revise`, doctor.cookie, {
  items: [{ descriptionAr: "x", quantity: 1, unitPrice: 10 }],
});
check("revise unapproved draft -> 422", reviseAgain.status === 422, `HTTP ${reviseAgain.status}`);

const portal = await call("GET", "/portal", patient.cookie);
check("portal shows sessions progress + revision notice", portal.text.includes("1") && portal.text.includes("الجلسات") && portal.text.includes("نسخة معدّلة"), `HTTP ${portal.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
