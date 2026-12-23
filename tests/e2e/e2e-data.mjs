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

const owner = await login("owner@noor.test");
const reception = await login("reception@noor.test");
check("logins", owner.status === 200 && reception.status === 200);

const csvText = [
  "fullName,phone,email,birthDate,gender",
  "مريض مستورد اختبار,0555000777,imported@test.local,1990-05-17,M",
  "سارة مكررة,0555000001,,1992-01-01,F",
  "بدون جوال صحيح,abc,,,"
].join("\r\n");

function csvForm(csv, branchId) {
  const fd = new FormData();
  fd.set("file", new Blob([csv], { type: "text/csv" }), "patients.csv");
  if (branchId) fd.set("branchId", branchId);
  return fd;
}

const preview = await fetch(`${base}/api/data/import/patients/preview`, {
  method: "POST", headers: { Cookie: owner.cookie }, body: csvForm(csvText),
});
const previewJson = await preview.json().catch(() => ({}));
check(
  "preview: 1 valid new, 1 already, 1 invalid",
  preview.status === 200 && previewJson.valid === 1 && previewJson.alreadyExisting === 1 && previewJson.invalid >= 1,
  `HTTP ${preview.status} ${JSON.stringify(previewJson)}`,
);

const commit = await fetch(`${base}/api/data/import/patients/commit`, {
  method: "POST", headers: { Cookie: owner.cookie }, body: csvForm(csvText, "branch-demo"),
});
const commitJson = await commit.json().catch(() => ({}));
check("commit import -> 201 created=1", commit.status === 201 && commitJson.created === 1, `HTTP ${commit.status} ${JSON.stringify(commitJson)}`);

const commitAgain = await fetch(`${base}/api/data/import/patients/commit`, {
  method: "POST", headers: { Cookie: owner.cookie }, body: csvForm(csvText, "branch-demo"),
});
const againJson = await commitAgain.json().catch(() => ({}));
check("re-commit idempotent -> created=0", commitAgain.status === 201 && againJson.created === 0, `HTTP ${commitAgain.status} ${JSON.stringify(againJson)}`);

const receptionPreview = await fetch(`${base}/api/data/import/patients/preview`, {
  method: "POST", headers: { Cookie: reception.cookie }, body: csvForm(csvText),
});
check("reception preview allowed (patient:create)", receptionPreview.status === 200, `HTTP ${receptionPreview.status}`);

const exportPatients = await call("GET", "/api/data/export?kind=patients", owner.cookie);
check("owner exports patients CSV incl imported", exportPatients.status === 200 && exportPatients.text.includes("مريض مستورد اختبار") && exportPatients.text.includes("fullName"), `HTTP ${exportPatients.status}`);

const exportReception = await call("GET", "/api/data/export?kind=patients", reception.cookie);
check("reception export -> 403", exportReception.status === 403, `HTTP ${exportReception.status}`);

const retentionBefore = await call("GET", "/api/data/retention", owner.cookie);
check("retention report -> 200", retentionBefore.status === 200 && typeof retentionBefore.json.medicalRecordsRetained === "number", `HTTP ${retentionBefore.status}`);

const retentionSave = await call("PATCH", "/api/data/retention", owner.cookie, {
  retentionYears: 15, nonMedicalRetentionDays: 365,
});
check("owner saves retention policy -> 200", retentionSave.status === 200, `HTTP ${retentionSave.status}`);

const retentionAfter = await call("GET", "/api/data/retention", owner.cookie);
check("retention persisted 15y/365d", retentionAfter.json.retentionYears === 15 && retentionAfter.json.nonMedicalRetentionDays === 365, JSON.stringify(retentionAfter.json));

const badRetention = await call("PATCH", "/api/data/retention", owner.cookie, {
  nonMedicalRetentionDays: 10,
});
check("non-medical < 30d rejected -> 400", badRetention.status === 400, `HTTP ${badRetention.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
