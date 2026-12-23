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

const doctor = await login("doctor@noor.test");
const reception = await login("reception@noor.test");
const patient = await login("patient@noor.test");
check("logins", [doctor, reception, patient].every((x) => x.status === 200));

const planRes = await postJson("/api/treatment-plans", doctor.cookie, {
  patientId: "pat-demo-1",
  branchId: "branch-demo",
  titleAr: "خطة علاج اختبار Phase2",
  items: [
    { serviceId: "svc-consult", descriptionAr: "كشف", quantity: 1, unitPrice: 999 },
    { serviceId: "svc-cleaning", descriptionAr: "تنظيف", quantity: 2, unitPrice: 999 },
  ],
});
check("doctor creates plan (service prices snapshot) -> 201", planRes.status === 201, `HTTP ${planRes.status} ${JSON.stringify(planRes.json)}`);
const planId = planRes.json.id;

const patPage1 = await fetch(`${base}/dashboard/patients/pat-demo-1`, { headers: { Cookie: doctor.cookie } });
const patText1 = await patPage1.text();
check("patient page shows plan total 700 (server prices)", patText1.includes("خطة علاج اختبار Phase2") && patText1.includes("700"), "");

const earlyApprove = await postJson(`/api/treatment-plans/${planId}/approve`, patient.cookie, {});
check("approve before submit -> 422", earlyApprove.status === 422, `HTTP ${earlyApprove.status}`);

const receptionSubmit = await postJson(`/api/treatment-plans/${planId}/submit`, reception.cookie, {});
check("reception submit -> 403", receptionSubmit.status === 403, `HTTP ${receptionSubmit.status}`);

const submit = await postJson(`/api/treatment-plans/${planId}/submit`, doctor.cookie, {});
check("doctor submits plan -> 200", submit.status === 200, `HTTP ${submit.status}`);

const receptionApprove = await postJson(`/api/treatment-plans/${planId}/approve`, reception.cookie, { approverName: "سارة محمد التجريبية" });
check("reception approve -> 403", receptionApprove.status === 403, `HTTP ${receptionApprove.status}`);

const approve = await postJson(`/api/treatment-plans/${planId}/approve`, patient.cookie, {});
check("patient approves via portal -> 200 + invoice", approve.status === 200 && !!approve.json.invoiceNumber, `HTTP ${approve.status} ${JSON.stringify(approve.json)}`);

const reApprove = await postJson(`/api/treatment-plans/${planId}/approve`, patient.cookie, {});
check("re-approve approved plan -> 422", reApprove.status === 422, `HTTP ${reApprove.status}`);

const doctorPay = await postJson("/api/payments", doctor.cookie, {
  patientId: "pat-demo-1", planId, amount: 10, kind: "PAYMENT", method: "CASH",
});
check("doctor cannot record payment -> 403", doctorPay.status === 403, `HTTP ${doctorPay.status}`);

const pay1 = await postJson("/api/payments", reception.cookie, {
  patientId: "pat-demo-1", planId, invoiceId: approve.json.invoiceId, branchId: "branch-demo",
  amount: 300, kind: "PAYMENT", method: "CASH", reference: "RCPT-1",
});
check("reception records payment 300 -> 201 balance 300", pay1.status === 201 && String(pay1.json.patientBalance).startsWith("300"), `HTTP ${pay1.status} ${JSON.stringify(pay1.json)}`);

const refund = await postJson("/api/payments", reception.cookie, {
  patientId: "pat-demo-1", planId, amount: 50, kind: "REFUND", method: "CARD", reference: "REF-1",
});
check("reception records refund 50 -> 201 balance 250", refund.status === 201 && String(refund.json.patientBalance).startsWith("250"), `HTTP ${refund.status} ${JSON.stringify(refund.json)}`);

const badPay = await postJson("/api/payments", reception.cookie, {
  patientId: "pat-demo-1", amount: 0, kind: "PAYMENT", method: "CASH",
});
check("zero payment -> 400", badPay.status === 400, `HTTP ${badPay.status}`);

const portal = await fetch(`${base}/portal`, { headers: { Cookie: patient.cookie } });
const portalText = await portal.text();
check("portal shows plan, invoice number, net paid 250", portalText.includes("خطة علاج اختبار Phase2") && portalText.includes(approve.json.invoiceNumber ?? "INV-") && portalText.includes("250"), `HTTP ${portal.status}`);

// Minor guardian flow
const minorPlan = await postJson("/api/treatment-plans", doctor.cookie, {
  patientId: "pat-demo-3",
  branchId: "branch-demo",
  titleAr: "خطة قاصر اختبار",
  items: [{ serviceId: "svc-followup", descriptionAr: "مراجعة", quantity: 1, unitPrice: 100 }],
});
check("doctor creates minor plan -> 201", minorPlan.status === 201, `HTTP ${minorPlan.status}`);
const minorPlanId = minorPlan.json.id;
await postJson(`/api/treatment-plans/${minorPlanId}/submit`, doctor.cookie, {});

const noGuardian = await postJson(`/api/treatment-plans/${minorPlanId}/approve`, doctor.cookie, {
  approverName: "خالد عمر التجريبي",
});
check("minor approve without guardian -> 422", noGuardian.status === 422, `HTTP ${noGuardian.status}`);

const withGuardian = await postJson(`/api/treatment-plans/${minorPlanId}/approve`, doctor.cookie, {
  approverName: "خالد عمر التجريبي",
  guardianName: "خالد عمر التجريبي",
  guardianPhone: "0555000002",
});
check("minor approve with guardian -> 200", withGuardian.status === 200, `HTTP ${withGuardian.status}`);

const minorPage = await fetch(`${base}/dashboard/patients/pat-demo-3`, { headers: { Cookie: doctor.cookie } });
const minorText = await minorPage.text();
check("minor patient page shows guardian approval", minorText.includes("خالد عمر التجريبي") && minorText.includes("خطة قاصر اختبار"), `HTTP ${minorPage.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
