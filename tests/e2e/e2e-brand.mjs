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

const badHex = await call("PATCH", "/api/clinic/branding", owner.cookie, { brandColor: "not-a-color" });
check("invalid hex -> 422", badHex.status === 422, `HTTP ${badHex.status}`);

const lightColor = await call("PATCH", "/api/clinic/branding", owner.cookie, { brandColor: "#fde68a" });
check("low-contrast amber -> 422 AA", lightColor.status === 422, `HTTP ${lightColor.status}`);

const receptionTry = await call("PATCH", "/api/clinic/branding", reception.cookie, { brandColor: "#1d4ed8" });
check("reception branding -> 403", receptionTry.status === 403, `HTTP ${receptionTry.status}`);

const violet = await call("PATCH", "/api/clinic/branding", owner.cookie, { brandColor: "#7C3AED" });
check("owner sets violet preset -> 200 normalized", violet.status === 200 && violet.json.brandColor === "#7c3aed", `HTTP ${violet.status} ${JSON.stringify(violet.json)}`);

const clinicPage = await call("GET", "/clinic/noor-dental", "");
check("public clinic page uses new brand var", clinicPage.status === 200 && clinicPage.text.includes("#7c3aed"), `HTTP ${clinicPage.status}`);

const backTeal = await call("PATCH", "/api/clinic/branding", owner.cookie, { brandColor: "#0f766e" });
check("restore teal -> 200", backTeal.status === 200, `HTTP ${backTeal.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
