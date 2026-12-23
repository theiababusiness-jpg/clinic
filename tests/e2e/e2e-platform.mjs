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
  return { status: res.status, json, text };
}

const engineer = await login("platform@clinic-saas.local");
const reception = await login("reception@noor.test");
check("engineer + reception logins", engineer.status === 200 && reception.status === 200);

const clinicBody = {
  slug: "e2e-clinic-1", nameAr: "عيادة الاختبار الأولى", nameEn: "E2E Test Clinic",
  brandColor: "#7c3aed", branchSlug: "main", branchNameAr: "الفرع الرئيسي",
  branchNameEn: "Main Branch", ownerName: "مالك الاختبار",
  ownerEmail: "owner@e2e-clinic.test", ownerPassword: "Clinic123!",
};

const forbidden = await postJson("/api/platform/clinics", reception.cookie, { ...clinicBody, slug: "e2e-clinic-2" });
check("non-engineer create clinic -> 403", forbidden.status === 403, `HTTP ${forbidden.status}`);

const created = await postJson("/api/platform/clinics", engineer.cookie, clinicBody);
check("engineer creates clinic -> 201", created.status === 201 && !!created.json.tenantId, `HTTP ${created.status} ${JSON.stringify(created.json)}`);
const tenantId = created.json.tenantId;
const _mainBranchId = created.json.branchId;
void _mainBranchId;

const dup = await postJson("/api/platform/clinics", engineer.cookie, clinicBody);
check("duplicate slug -> 409", dup.status === 409, `HTTP ${dup.status}`);

const branch = await postJson("/api/platform/branches", engineer.cookie, {
  tenantId, slug: "north", nameAr: "فرع الشمال", nameEn: "North Branch",
});
check("engineer creates branch -> 201", branch.status === 201 && !!branch.json.id, `HTTP ${branch.status}`);
const northBranchId = branch.json.id;

const user = await postJson("/api/platform/users", engineer.cookie, {
  tenantId, email: "reception@e2e-clinic.test", name: "استقبال الاختبار",
  password: "Clinic123!", role: "RECEPTION", branchIds: [northBranchId],
});
check("engineer creates reception user -> 201", user.status === 201, `HTTP ${user.status}`);

const crossBranch = await postJson("/api/platform/users", engineer.cookie, {
  tenantId, email: "cross@e2e-clinic.test", name: "مستخدم عابر",
  password: "Clinic123!", role: "RECEPTION", branchIds: ["branch-demo"],
});
check("branch from other clinic -> 422", crossBranch.status === 422, `HTTP ${crossBranch.status}`);

const newOwner = await login("owner@e2e-clinic.test");
const newDash = await fetch(`${base}/dashboard`, { headers: { Cookie: newOwner.cookie } });
const newDashText = await newDash.text();
check("new clinic owner dashboard shows own clinic", newDash.status === 200 && newDashText.includes("عيادة الاختبار الأولى"), `HTTP ${newDash.status}`);

const oldOwner = await login("owner@noor.test");
const oldDash = await fetch(`${base}/dashboard`, { headers: { Cookie: oldOwner.cookie } });
const oldText = await oldDash.text();
check("old clinic owner does NOT see new clinic", !oldText.includes("عيادة الاختبار الأولى"), "");

const engDash = await fetch(`${base}/dashboard`, { headers: { Cookie: engineer.cookie } });
const engText = await engDash.text();
check("engineer console lists new clinic + no patient names", engText.includes("عيادة الاختبار الأولى") && !engText.includes("سارة محمد"), `HTTP ${engDash.status}`);

const newClinicPublic = await fetch(`${base}/clinic/e2e-clinic-1`);
check("new clinic public page -> 200", newClinicPublic.status === 200, `HTTP ${newClinicPublic.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
