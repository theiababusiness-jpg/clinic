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

function futureWeekday(target) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = fmt.format(new Date());
  for (let add = 1; add < 10; add++) {
    const d = new Date(`${today}T12:00:00+03:00`);
    d.setUTCDate(d.getUTCDate() + add);
    if (d.getDay() === target) return d.toISOString().slice(0, 10);
  }
  throw new Error("no date");
}

const monday = futureWeekday(1);
const tuesday = futureWeekday(2);

const reception = await login("reception@noor.test");
const patient = await login("patient@noor.test");
check("logins", reception.status === 200 && patient.status === 200);

const entryBody = (patientId) => ({
  patientId, branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  preferredDate: monday, windowStart: "10:00", windowEnd: "12:00",
});

const entryA = await postJson("/api/waitlist", reception.cookie, entryBody("pat-demo-2"));
check("entry A (pat2) -> 201", entryA.status === 201, `HTTP ${entryA.status} ${monday}`);
const entryB = await postJson("/api/waitlist", reception.cookie, entryBody("pat-demo-1"));
check("entry B (pat1) -> 201", entryB.status === 201, `HTTP ${entryB.status}`);

const appt = await postJson("/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  date: monday, startTime: "10:30", patientId: "pat-demo-1",
});
check("booking to cancel -> 201", appt.status === 201, `HTTP ${appt.status}`);
const apptId = appt.json.id;

const cancel = await postJson(`/api/appointments/${apptId}/transition`, reception.cookie, {
  to: "CANCELLED", reason: "patient_request",
});
check("cancel frees slot -> 200", cancel.status === 200, `HTTP ${cancel.status}`);

const wlPage1 = await fetch(`${base}/dashboard/waitlist`, { headers: { Cookie: reception.cookie } });
const wlText1 = await wlPage1.text();
check("auto-offer: first entry offered (page shows offered state + pat2)", wlText1.includes("معروض عليه موعد") && wlText1.includes("خالد عمر التجريبي"), `HTTP ${wlPage1.status}`);

const declineA = await postJson(`/api/waitlist/${entryA.json.id}/decline`, reception.cookie, {});
check("reception declines A -> 200 (promotes B)", declineA.status === 200, `HTTP ${declineA.status}`);

const portal = await fetch(`${base}/portal`, { headers: { Cookie: patient.cookie } });
const portalText = await portal.text();
check("portal shows offer to pat1", portalText.includes("معروض عليك") && portalText.includes("مراجعة علاج"), `HTTP ${portal.status}`);

const acceptB = await postJson(`/api/waitlist/${entryB.json.id}/accept`, patient.cookie, {});
check("patient accepts offer -> 201 appointment", acceptB.status === 201 && !!acceptB.json.appointmentId, `HTTP ${acceptB.status} ${JSON.stringify(acceptB.json)}`);

// Manual offer + staff cancel
const entryC = await postJson("/api/waitlist", reception.cookie, {
  patientId: "pat-demo-2", branchId: "branch-demo", doctorId: "doc-demo",
  serviceId: "svc-followup", preferredDate: monday, windowStart: "09:00", windowEnd: "10:00",
});
check("entry C -> 201", entryC.status === 201, `HTTP ${entryC.status}`);

const acceptWaiting = await postJson(`/api/waitlist/${entryC.json.id}/accept`, reception.cookie, {});
check("accept WAITING (not offered) -> 422", acceptWaiting.status === 422, `HTTP ${acceptWaiting.status}`);

const offerC = await postJson(`/api/waitlist/${entryC.json.id}/offer`, reception.cookie, {
  doctorId: "doc-demo", serviceId: "svc-followup", date: monday, startTime: "09:00",
});
check("manual offer C -> 200", offerC.status === 200, `HTTP ${offerC.status}`);

const cancelC = await postJson(`/api/waitlist/${entryC.json.id}/cancel`, reception.cookie, {});
check("staff cancels offered entry -> 200", cancelC.status === 200, `HTTP ${cancelC.status}`);

// No-show follow-up
const tueAppt = await postJson("/api/appointments", reception.cookie, {
  branchId: "branch-demo", doctorId: "doc-demo", serviceId: "svc-followup",
  date: tuesday, startTime: "11:00", patientId: "pat-demo-1",
});
check("Tuesday booking -> 201", tueAppt.status === 201, `HTTP ${tueAppt.status} ${tuesday}`);
const tueId = tueAppt.json.id;

const noShow = await postJson(`/api/appointments/${tueId}/transition`, reception.cookie, {
  to: "NO_SHOW", reason: "لم يحضر دون اتصال",
});
check("mark no-show -> 200", noShow.status === 200, `HTTP ${noShow.status}`);

const tasksPage = await fetch(`${base}/dashboard/tasks`, { headers: { Cookie: reception.cookie } });
const tasksText = await tasksPage.text();
check("auto follow-up task created", tasksText.includes("متابعة غياب: سارة محمد"), `HTTP ${tasksPage.status}`);

const followAgain = await postJson(`/api/appointments/${tueId}/follow-up`, reception.cookie, {});
check("follow-up endpoint reuses existing task", followAgain.status === 200 && followAgain.json.reused === true, `HTTP ${followAgain.status} ${JSON.stringify(followAgain.json)}`);

const wlPage2 = await fetch(`${base}/dashboard/waitlist`, { headers: { Cookie: reception.cookie } });
const wlText2 = await wlPage2.text();
check("waitlist page stats + reason + task status", wlText2.includes("حالات لم يحضر") && wlText2.includes("لم يحضر دون اتصال") && wlText2.includes("متابعة:"), `HTTP ${wlPage2.status}`);

const patientCreate = await postJson("/api/waitlist", patient.cookie, entryBody("pat-demo-2"));
check("patient cannot create entry for other -> 403", patientCreate.status === 403, `HTTP ${patientCreate.status}`);

const expire = await postJson("/api/waitlist/expire", reception.cookie, {});
check("expire sweep endpoint -> 200", expire.status === 200, `HTTP ${expire.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
