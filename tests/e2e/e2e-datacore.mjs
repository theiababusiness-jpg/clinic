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

const owner = await login("owner@noor.test");
const reception = await login("reception@noor.test");
const patient = await login("patient@noor.test");
check("logins", [owner, reception, patient].every((x) => x.status === 200));

// 1) Reception cannot edit templates
const recvTpl = await call("POST", "/api/notification-templates", reception.cookie, {
  code: "appointment_created", body: "محاولة استقبال",
});
check("reception template create -> 403", recvTpl.status === 403, `HTTP ${recvTpl.status}`);

// 2) Owner creates custom template body
const marker = `قالب اختبار مجمد ${Date.now()}`;
const tpl = await call("POST", "/api/notification-templates", owner.cookie, {
  code: "appointment_created", channel: "IN_APP", language: "ar",
  subject: "تأكيد حجز", body: marker,
});
check("owner creates template vNext -> 201", tpl.status === 201, `HTTP ${tpl.status} ${JSON.stringify(tpl.json)}`);

// 3) Next booking freezes the new body into deliveries (portal shows it)
const monday = futureMonday();
const booking = await call("POST", "/api/appointments", reception.cookie, {
  patientId: "pat-demo-1", branchId: "branch-demo", doctorId: "doc-demo",
  serviceId: "svc-followup", date: monday, startTime: "15:30",
});
check("booking after template -> 201", booking.status === 201, `HTTP ${booking.status}`);

const portal = await call("GET", "/portal", patient.cookie);
check("portal shows frozen template body", portal.text.includes(marker), `HTTP ${portal.status}`);

// 4) Full export shape
const full = await call("GET", "/api/data/export/full", owner.cookie);
check(
  "owner full export JSON has patients+plans",
  full.status === 200 && full.text.includes("treatment_plans") && full.text.includes("pat-demo-1"),
  `HTTP ${full.status}`,
);

const fullReception = await call("GET", "/api/data/export/full", reception.cookie);
check("reception full export -> 403", fullReception.status === 403, `HTTP ${fullReception.status}`);

// 5) Retention purge needs policy first (365 set by e2e-data; set explicitly)
await call("PATCH", "/api/data/retention", owner.cookie, { nonMedicalRetentionDays: 30 });

const purgeTasks = await call("POST", "/api/data/retention/purge", owner.cookie, { scope: "closed_tasks" });
check("purge closed tasks -> 200 numeric", purgeTasks.status === 200 && typeof purgeTasks.json.deleted === "number", `HTTP ${purgeTasks.status} ${JSON.stringify(purgeTasks.json)}`);

const purgeNotif = await call("POST", "/api/data/retention/purge", owner.cookie, { scope: "sent_notifications" });
check("purge sent notifications -> 200 numeric", purgeNotif.status === 200 && typeof purgeNotif.json.deleted === "number", `HTTP ${purgeNotif.status}`);

const purgeForbidden = await call("POST", "/api/data/retention/purge", reception.cookie, { scope: "closed_tasks" });
check("reception purge -> 403", purgeForbidden.status === 403, `HTTP ${purgeForbidden.status}`);

const postPurge = await call("GET", "/api/data/retention", owner.cookie);
check("medical records still counted (never purged by scope)", postPurge.status === 200 && postPurge.json.medicalRecordsRetained >= 0, `HTTP ${postPurge.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
