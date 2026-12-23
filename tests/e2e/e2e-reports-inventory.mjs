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

const owner = await login("owner@noor.test");
const reception = await login("reception@noor.test");
const patient = await login("patient@noor.test");
check("logins", [owner, reception, patient].every((x) => x.status === 200));

// Reports
const reports = await call("GET", "/dashboard/reports?days=30", owner.cookie);
check("owner reports page", reports.status === 200 && reports.text.includes("تقارير العيادة") && reports.text.includes("الفرع الرئيسي") && reports.text.includes("صافي المدفوعات"), `HTTP ${reports.status}`);

const reportsReception = await call("GET", "/dashboard/reports?days=30", reception.cookie);
check("reception reports denied notice (no KPIs)", reportsReception.text.includes("متاحة لحسابات المالك"), `HTTP ${reportsReception.status}`);

// Inventory
const item = await call("POST", "/api/inventory/items", owner.cookie, {
  branchId: "branch-demo", sku: "E2E-STOCK1", nameAr: "مادة اختبار مخزون",
  unit: "pcs", reorderLevel: 10, openingQuantity: 50,
});
check("owner creates inventory item -> 201", item.status === 201, `HTTP ${item.status} ${JSON.stringify(item.json)}`);
const itemId = item.json.id;

const tooMuch = await call("POST", "/api/inventory/movements", reception.cookie, {
  itemId, kind: "OUT", quantity: 60, reason: "اختبار تجاوز الرصيد",
});
check("OUT beyond stock -> 422", tooMuch.status === 422, `HTTP ${tooMuch.status}`);

const out20 = await call("POST", "/api/inventory/movements", reception.cookie, {
  itemId, kind: "OUT", quantity: 20, reason: "استهلاك اختبار",
});
check("OUT 20 -> 201 qty 30", out20.status === 201 && out20.json.quantityOnHand === 30, `HTTP ${out20.status} ${JSON.stringify(out20.json)}`);

const patch = await call("PATCH", `/api/inventory/items/${itemId}`, owner.cookie, { reorderLevel: 40 });
check("owner raises reorder level -> 200", patch.status === 200, `HTTP ${patch.status}`);

const invPage = await call("GET", "/dashboard/inventory", owner.cookie);
check("inventory page shows item + low-stock flag", invPage.text.includes("مادة اختبار مخزون") && invPage.text.includes("منخفض"), `HTTP ${invPage.status}`);

// Patient self-booking
const monday = futureMonday();
const selfBooking = await call("POST", "/api/appointments", patient.cookie, {
  patientId: "pat-demo-1", branchId: "branch-demo", doctorId: "doc-demo",
  serviceId: "svc-followup", date: monday, startTime: "13:00",
});
check("patient self-booking -> 201", selfBooking.status === 201, `HTTP ${selfBooking.status} ${monday} ${JSON.stringify(selfBooking.json)}`);

const otherBooking = await call("POST", "/api/appointments", patient.cookie, {
  patientId: "pat-demo-2", branchId: "branch-demo", doctorId: "doc-demo",
  serviceId: "svc-followup", date: monday, startTime: "13:30",
});
check("patient booking for other -> 403", otherBooking.status === 403, `HTTP ${otherBooking.status}`);

const portal = await call("GET", "/portal", patient.cookie);
check("portal shows booking form + upcoming", portal.text.includes("احجز موعداً جديداً") && portal.text.includes("مواعيدي القادمة"), `HTTP ${portal.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
