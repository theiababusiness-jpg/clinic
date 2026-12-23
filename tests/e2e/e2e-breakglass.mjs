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

const owner = await login("owner@noor.test");
const reception = await login("reception@noor.test");
const engineer = await login("platform@clinic-saas.local");
check("logins", [owner, reception, engineer].every((x) => x.status === 200));

// 1) Engineer without grant cannot search patients
const noGrant = await call("GET", "/api/patients/search?q=سارة", engineer.cookie);
check("engineer search without grant -> 403", noGrant.status === 403, `HTTP ${noGrant.status}`);

// 2) Reception cannot grant
const receptionGrant = await call("POST", "/api/break-glass", reception.cookie, {
  engineerUserId: "user-engineer", reason: "اختبار صلاحية", hours: 2,
});
check("reception grant -> 403", receptionGrant.status === 403, `HTTP ${receptionGrant.status}`);

// 3) Owner grants 2 hours
const grant = await call("POST", "/api/break-glass", owner.cookie, {
  engineerUserId: "user-engineer", reason: "دعم فني لاختبار الوصول الطارئ", hours: 2,
});
check("owner grants break-glass -> 201", grant.status === 201 && !!grant.json.id, `HTTP ${grant.status} ${JSON.stringify(grant.json)}`);
const grantId = grant.json.id;

// 4) Engineer session now carries grant: search works via API
const search = await call("GET", "/api/patients/search?q=سارة", engineer.cookie);
check("engineer search with grant -> 200 Sara", search.status === 200 && search.text.includes("سارة محمد"), `HTTP ${search.status}`);

// 5) Engineer patients page renders with BG indicator
const engPatients = await call("GET", "/dashboard/patients", engineer.cookie);
check("engineer patients page (BG) -> 200", engPatients.status === 200 && engPatients.text.includes("المرضى"), `HTTP ${engPatients.status}`);

// 6) Engineer cannot write clinical (grant is read-only) — appoints create via API should 403
const engWrite = await call("POST", "/api/appointments", engineer.cookie, {
  patientId: "pat-demo-1", branchId: "branch-demo", doctorId: "doc-demo",
  serviceId: "svc-followup", date: "2027-01-04", startTime: "10:00",
});
check("engineer write appointment -> 403", engWrite.status === 403, `HTTP ${engWrite.status}`);

// 7) Revoke
const revoke = await call("POST", `/api/break-glass/${grantId}/revoke`, owner.cookie, {});
check("owner revokes grant -> 200", revoke.status === 200, `HTTP ${revoke.status}`);

const afterRevoke = await call("GET", "/api/patients/search?q=سارة", engineer.cookie);
check("engineer search after revoke -> 403", afterRevoke.status === 403, `HTTP ${afterRevoke.status}`);

// 8) Subscription update by engineer only
const subForbidden = await call("PATCH", "/api/platform/subscriptions", owner.cookie, {
  tenantId: "tenant-demo", status: "ACTIVE",
});
check("non-engineer subscription update -> 403", subForbidden.status === 403, `HTTP ${subForbidden.status}`);

const subUpdate = await call("PATCH", "/api/platform/subscriptions", engineer.cookie, {
  tenantId: "tenant-demo", status: "ACTIVE", planCode: "phase1",
});
check("engineer updates subscription -> 200 ACTIVE", subUpdate.status === 200 && subUpdate.json.status === "ACTIVE", `HTTP ${subUpdate.status} ${JSON.stringify(subUpdate.json)}`);

const engDash = await call("GET", "/dashboard", engineer.cookie);
check("engineer console shows subscriptions + grants sections", engDash.status === 200 && engDash.text.includes("اشتراكات العيادات") && engDash.text.includes("منح الوصول الطارئ"), `HTTP ${engDash.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
