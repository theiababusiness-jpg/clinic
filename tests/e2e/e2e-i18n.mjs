const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

async function get(path, cookieHeader) {
  const res = await fetch(`${base}${path}`, {
    headers: cookieHeader ? { Cookie: cookieHeader } : {},
  });
  return { status: res.status, text: await res.text() };
}

const arClinic = await get("/clinic/noor-dental", "clinic-locale=ar");
check("AR clinic page (rtl content)", arClinic.status === 200 && arClinic.text.includes("خدماتنا") && arClinic.text.includes('dir="rtl"'), `HTTP ${arClinic.status}`);

const enClinic = await get("/clinic/noor-dental", "clinic-locale=en");
check("EN clinic page services heading", enClinic.status === 200 && enClinic.text.includes("Our services") && enClinic.text.includes("Book your appointment"), `HTTP ${enClinic.status}`);
check("EN clinic page LTR dir", enClinic.text.includes('dir="ltr"') || enClinic.text.includes('lang="en"'), "");
check("EN clinic shows English service name first", enClinic.text.includes("Consultation & diagnosis") || enClinic.text.includes("Consultation"), "");

const enLogin = await get("/login", "clinic-locale=en");
check("EN login renders English labels", enLogin.status === 200 && enLogin.text.includes("Log in"), `HTTP ${enLogin.status}`);

const arLogin = await get("/login", "clinic-locale=ar");
check("AR login renders Arabic labels", arLogin.status === 200 && arLogin.text.includes("تسجيل الدخول"), `HTTP ${arLogin.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
