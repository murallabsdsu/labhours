import * as F from "./fb.js?v=33";
const { auth, db } = F;

const DEF_LOCS = ["Lab", "Greenhouse", "Field", "Computer or office", "Other"];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseD = (s) => { const p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
let todayS = fmtDate(new Date());
const r2 = (n) => Math.round(n * 100) / 100;
const fh = (n) => String(r2(n));
const toMin = (t) => { const p = t.split(":").map(Number); return p[0] * 60 + p[1]; };
const fmtT = (t) => { const p = t.split(":").map(Number), h = p[0] % 12 || 12; return h + ":" + pad(p[1]) + " " + (p[0] < 12 ? "AM" : "PM"); };
const shortDate = (s) => parseD(s).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const longDate = (s) => parseD(s).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (ym) => { const p = ym.split("-").map(Number); return new Date(p[0], p[1] - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" }); };
const shiftMonth = (ym, n) => { const p = ym.split("-").map(Number); const d = new Date(p[0], p[1] - 1 + n, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
const dayDiff = (a, b) => Math.round((parseD(a) - parseD(b)) / 86400000);
const NAME_RE = /^[A-Za-z][A-Za-z .'-]{0,39}$/;

let me = null, isAdmin = false, profile = null, view = "dash", month = todayS.slice(0, 7);
let locations = DEF_LOCS.slice(), entries = [], timeoff = [], users = {}, unsubs = [];
let tf = { from: "", date: "", hours: "", discussed: false, dnote: "", note: "" }, declId = null, declNote = "";
let busy = false, editingId = null, selLoc = "", armed = null, armTimer = null;
let fStudent = "all", fStatus = "all", returningId = null, returnNote = "", addOpen = false, addErr = "";
let addForm = { uid: "", date: "", start: "", end: "", loc: "", place: "", task: "", approve: true, extra: {} };
let authMode = "in", autoMade = false;
const DEF_PROFILE = [{ key: "student_id", label: "Student ID" }, { key: "phone", label: "Phone / contact" }, { key: "role", label: "Role" }, { key: "program", label: "Program / year" }, { key: "start_date", label: "Start date" }];
const CORE_DEF = { date: { label: "Date worked", locked: true, on: true, req: true }, start: { label: "Start", locked: true, on: true, req: true }, end: { label: "End", locked: true, on: true, req: true }, loc: { label: "Where did you work?", hint: "", on: true, req: true }, place: { label: "Room, field or plot", hint: "Example: Greenhouse 2 bench A, Field 3 rows 1 to 40, Lab room 214.", on: false, req: false }, task: { label: "What work did you do?", hint: "", on: true, req: true } };
const cloneCore = () => JSON.parse(JSON.stringify(CORE_DEF));
let core = cloneCore();
let adminProf = {}, fields = [], profileFields = DEF_PROFILE.slice(), notes = {}, editingProfile = null;
const slug = (t) => (String(t).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20) || "field") + "_" + Math.random().toString(36).slice(2, 5);
function validField(f) { return f && /^[a-z0-9_]{1,30}$/.test(f.key || "") && typeof f.label === "string" && f.label.length >= 1 && f.label.length <= 40 && ["text", "select", "number"].includes(f.type); }
const cleanField = (f) => ({ key: f.key, label: f.label.slice(0, 40), type: f.type, required: f.required === true, hint: typeof f.hint === "string" ? f.hint.slice(0, 150) : "", options: Array.isArray(f.options) ? f.options.filter((o) => typeof o === "string" && o.length && o.length <= 40).slice(0, 20) : [] });
const extraBody = (obj) => { const o = {}; Object.keys(obj || {}).forEach((k) => { const v = String(obj[k] == null ? "" : obj[k]).trim(); if (v) o[k] = v.slice(0, 200); }); return o; };
function fieldHtml(f, pre, vals) {
  const id = pre + f.key, v = (vals && vals[f.key]) || "";
  const hn = f.hint ? `<small>${esc(f.hint)}</small>` : "";
  if (f.type === "select") return `<label>${esc(f.label)}${hn}<select id="${esc(id)}"><option value="">Choose…</option>${f.options.map((o) => `<option${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
  return `<label>${esc(f.label)}${hn}<input id="${esc(id)}" type="${f.type === "number" ? "number" : "text"}" ${f.type === "number" ? 'step="any"' : ""} maxlength="200" value="${esc(v)}"></label>`;
}
function readExtra(pre) { const o = {}; fields.forEach((f) => { const el = $(pre + f.key); if (el) o[f.key] = el.value; }); return o; }
function extraErr(vals) { for (const f of fields) { const v = String((vals && vals[f.key]) || "").trim(); if (f.required && !v) return `Fill in "${f.label}".`; if (v && f.type === "number" && !isFinite(Number(v))) return `"${f.label}" must be a number.`; } return ""; }
const extraLine = (r) => fields.filter((f) => r.extra && r.extra[f.key]).map((f) => esc(f.label) + ": " + esc(r.extra[f.key])).join(" · ");

/* ---------- helpers ---------- */
let toastT = null;
function toast(m) { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3400); }
function banner(m) { const b = $("banner"); if (m) { b.textContent = m; b.hidden = false; } else b.hidden = true; }
function errMsg(e) {
  const c = e && e.code || "";
  if (c.includes("permission-denied")) return "Not allowed. Your account may not be approved yet, or this entry is already approved.";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Wrong email or password.";
  if (c.includes("email-already-in-use")) return "That email already has an account. Sign in instead.";
  if (c.includes("weak-password")) return "Use a password with at least 8 characters.";
  if (c.includes("invalid-email")) return "That email address is not valid.";
  if (c.includes("too-many-requests")) return "Too many tries. Wait a minute and try again.";
  if (c.includes("unavailable") || c.includes("network")) return "No connection. Check your internet and try again.";
  return "Something went wrong. Try again.";
}
function clearSubs() { unsubs.forEach((u) => { try { u(); } catch (e) {} }); unsubs = []; }
function refreshToday() { const t = fmtDate(new Date()); if (t !== todayS) { todayS = t; render(); } }
window.addEventListener("focus", refreshToday);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshToday(); });

/* ---------- entries ---------- */
function norm(id, d) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || "") || !/^\d{2}:\d{2}$/.test(d.start || "") || !/^\d{2}:\d{2}$/.test(d.end || "")) return null;
  const mins = toMin(d.end) - toMin(d.start); if (!(mins > 0 && mins <= 720)) return null;
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
  return { id, uid: String(d.uid || ""), date: d.date, start: d.start, end: d.end, hours: r2(mins / 60), loc: String(d.loc || "").slice(0, 40), place: String(d.place || "").slice(0, 80),
    task: String(d.task || "").slice(0, 600), status: ["approved", "returned"].includes(d.status) ? d.status : "pending",
    extra: d.extra && typeof d.extra === "object" ? Object.fromEntries(Object.entries(d.extra).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v.slice(0, 200)])) : {}, note: String(d.note || "").slice(0, 300), approvedHours: Number(d.approvedHours) || 0, createdAt: ms(d.createdAt), by: d.addedBy === "owner" ? "owner" : "" };
}
const nameOf = (uid) => (users[uid] && users[uid].name) || "";
const rows = () => entries.map((e) => norm(e.id, e.data)).filter(Boolean);
const apprH = (r) => (r.status === "approved" ? r.hours : 0);
const pendH = (r) => (r.status === "approved" ? 0 : r.hours);
const capOf = (uid) => (users[uid] && users[uid].cap) || 0;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const toffs = () => timeoff.map((t) => { const d = t.data || {}; return { id: t.id, uid: String(d.uid || ""), fromDate: String(d.fromDate || d.fromWeek || ""), toDate: String(d.toDate || ""), hours: Number(d.hours) || 0, discussed: d.discussed === true, dnote: String(d.discussedNote || "").slice(0, 200), note: String(d.note || "").slice(0, 300), status: ["approved", "declined"].includes(d.status) ? d.status : "pending", adminNote: String(d.adminNote || "").slice(0, 300) }; }).filter((t) => t.uid && ISO.test(t.fromDate) && ISO.test(t.toDate) && t.hours > 0);
const moves = () => toffs().filter((t) => t.status === "approved");
/* Extra hours = hours above the weekly limit in a Monday-to-Sunday week. A student moves them from a worked day to a paid day off.
   Paid hours of a week = worked - approved moved out of its days + approved moved into it (this is what payroll sees). */
function weekBank(uid) {
  const cap = capOf(uid), W = {}, O = {}, P = {}, I = {};
  rows().filter((r) => r.uid === uid && r.status !== "returned").forEach((r) => { const k = mondayOf(r.date); W[k] = (W[k] || 0) + r.hours; });
  toffs().filter((t) => t.uid === uid && t.status !== "declined").forEach((t) => { const f = mondayOf(t.fromDate); O[f] = (O[f] || 0) + t.hours; if (t.status === "approved") { P[f] = (P[f] || 0) + t.hours; const g = mondayOf(t.toDate); I[g] = (I[g] || 0) + t.hours; } });
  return Array.from(new Set(Object.keys(W).concat(Object.keys(O), Object.keys(I)))).sort().reverse().map((k) => { const worked = r2(W[k] || 0), extra = cap ? r2(Math.max(0, worked - cap)) : 0, used = r2(O[k] || 0); return { wk: k, worked, extra, used, out: r2(P[k] || 0), inn: r2(I[k] || 0), paid: r2(worked - (P[k] || 0) + (I[k] || 0)), left: r2(Math.max(0, extra - used)) }; });
}
const bankLeft = (uid) => r2(weekBank(uid).reduce((a, b) => a + b.left, 0));
/* worked days that still have extra hours that can be moved, oldest first */
function moveOpts(uid) {
  const B = weekBank(uid), leftW = {}; B.forEach((b) => (leftW[b.wk] = b.left));
  const dh = {}, dout = {};
  rows().filter((r) => r.uid === uid && r.status !== "returned").forEach((r) => { dh[r.date] = (dh[r.date] || 0) + r.hours; });
  toffs().filter((t) => t.uid === uid && t.status !== "declined").forEach((t) => { dout[t.fromDate] = (dout[t.fromDate] || 0) + t.hours; });
  return Object.keys(dh).sort().map((d) => ({ d, worked: r2(dh[d]), max: r2(Math.min(dh[d] - (dout[d] || 0), leftW[mondayOf(d)] || 0)) })).filter((o) => o.max > 0.0001);
}
const weekHours = (uid, date, skipId) => r2(rows().filter((r) => r.uid === uid && r.id !== skipId && mondayOf(r.date) === mondayOf(date)).reduce((a, r) => a + r.hours, 0));
const whereOf = (r) => ((r.loc || "") + (r.loc && r.place ? ": " : "") + (r.place || "")) || "Not given";
const pill = (r) => r.status === "approved" ? '<span class="pill ok">Approved</span>' : r.status === "returned" ? '<span class="pill bad">Returned</span>' : '<span class="pill warn">Waiting for approval</span>';
const byPill = (r) => (r.by === "owner" ? ' <span class="pill soft">Added by supervisor</span>' : "");
const approvedStudents = () => Object.keys(users).filter((u) => users[u].approved && users[u].name).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
const CV = (uid) => { const i = approvedStudents().indexOf(uid); return "var(--s" + (((i < 0 ? 0 : i) % 8) + 1) + ")"; };

/* ---------- auth screen ---------- */
function renderAuth() {
  $("tabs").hidden = true; $("who").hidden = true;
  const up = authMode === "up";
  $("main").innerHTML = `<form class="card narrow" id="auth-f" novalidate><h2>${up ? "Create your account" : "Sign in"}</h2>
    ${up ? '<label>Your full name<input id="au-name" maxlength="40" autocomplete="name"></label>' : ""}
    <label>Email<input id="au-email" type="email" autocomplete="email"></label>
    <label>Password<input id="au-pass" type="password" autocomplete="${up ? "new-password" : "current-password"}"><small>${up ? "At least 8 characters." : ""}</small></label>
    <div class="err" id="au-err" role="alert"></div>
    <button class="btn primary" type="submit">${up ? "Create account" : "Sign in"}</button>
    <div class="ctrl"><button class="link" type="button" id="au-switch">${up ? "I already have an account" : "First time? Create an account"}</button>${up ? "" : '<button class="link" type="button" id="au-reset">Forgot password</button>'}</div>
    ${up ? '<p class="muted">After you sign up, the lab supervisor must approve your account before you can log hours.</p>' : ""}</form>`;
  $("au-switch").onclick = () => { authMode = up ? "in" : "up"; renderAuth(); };
  if ($("au-reset")) $("au-reset").onclick = async () => {
    const em = $("au-email").value.trim(); if (!em) { $("au-err").textContent = "Type your email first."; return; }
    try { await F.sendPasswordResetEmail(auth, em); } catch (e) {} toast("If that email has an account, a reset link was sent.");
  };
  $("auth-f").onsubmit = async (ev) => {
    ev.preventDefault(); if (busy) return;
    const em = $("au-email").value.trim(), pw = $("au-pass").value, err = $("au-err");
    let nm = ""; if (up) { nm = $("au-name").value.trim().replace(/\s+/g, " "); if (!NAME_RE.test(nm)) { err.textContent = "Enter your name using letters only."; return; } }
    if (!em || pw.length < (up ? 8 : 1)) { err.textContent = up ? "Enter your email and a password of 8 or more characters." : "Enter your email and password."; return; }
    busy = true; err.textContent = "";
    try {
      if (up) {
        const cred = await F.createUserWithEmailAndPassword(auth, em, pw);
        try { await F.updateProfile(cred.user, { displayName: nm }); } catch (e2) {}
        try { await F.sendEmailVerification(cred.user); } catch (e2) {}
      } else await F.signInWithEmailAndPassword(auth, em, pw);
    } catch (e) {
      if (up && String(e && e.code).includes("email-already-in-use")) {
        /* A login from an earlier sign-up is still there (for example the account was erased). Try the password they just typed. */
        try { await F.signInWithEmailAndPassword(auth, em, pw); busy = false; return; }
        catch (e3) { authMode = "in"; renderAuth(); $("au-email").value = em; $("au-err").textContent = "This email was used before. Enter your old password, or tap Forgot password to set a new one. Then you can send your request again."; busy = false; return; }
      }
      err.textContent = errMsg(e);
    }
    busy = false;
  };
}

/* ---------- session ---------- */
F.onAuthStateChanged(auth, async (u) => {
  clearSubs(); me = u; isAdmin = false; profile = null; entries = []; timeoff = []; users = {}; banner("");
  if (!u) { renderAuth(); return; }
  if (!u.emailVerified) { renderVerify(u); return; }
  startSession(u);
});
function renderVerify(u) {
  $("tabs").hidden = true; $("who").hidden = false;
  $("who").innerHTML = `<span>${esc(u.email)}</span><button class="btn sm" id="so">Sign out</button>`; $("so").onclick = () => F.signOut(auth);
  $("main").innerHTML = `<div class="card narrow"><h2>Verify your email</h2><p class="muted">We sent a link to <b>${esc(u.email)}</b>. Open it, then come back here and click the button below. Check spam if you don't see it. Wrong email? Sign out and create the account again.</p>
   <div class="err" id="vf-e" role="alert"></div><button class="btn primary" id="vf-go">I verified my email</button><button class="btn" id="vf-re">Send the email again</button></div>`;
  $("vf-go").onclick = async () => { try { await u.reload(); if (auth.currentUser && auth.currentUser.emailVerified) { await auth.currentUser.getIdToken(true); me = auth.currentUser; startSession(me); } else $("vf-e").textContent = "Not verified yet. Open the link in the email first."; } catch (e) { $("vf-e").textContent = errMsg(e); } };
  $("vf-re").onclick = async () => { try { await F.sendEmailVerification(u); toast("Verification email sent"); } catch (e) { $("vf-e").textContent = errMsg(e); } };
}
async function startSession(u) {
  clearSubs(); isAdmin = false; profile = null; entries = []; timeoff = []; users = {};
  $("main").innerHTML = '<p class="empty">Loading…</p>';
  try { const a = await F.getDoc(F.doc(db, "admins", u.uid)); isAdmin = a.exists(); } catch (e) { isAdmin = false; }
  unsubs.push(F.onSnapshot(F.doc(db, "settings", "main"), (s) => {
    const d = s.exists() ? s.data() : null;
    if (d && Array.isArray(d.locations)) { const l = d.locations.filter((x) => typeof x === "string" && x.length >= 2 && x.length <= 40).slice(0, 12); if (l.length) locations = l; }
    core = cloneCore();
    if (d && d.core && typeof d.core === "object") Object.keys(CORE_DEF).forEach((k) => { const c = d.core[k], t = core[k]; if (!c || typeof c !== "object") return;
      if (typeof c.label === "string" && c.label.trim().length >= 1 && c.label.length <= 60) t.label = c.label;
      if (typeof c.hint === "string" && c.hint.length <= 150 && "hint" in t) t.hint = c.hint;
      if (!t.locked) { if (typeof c.on === "boolean") t.on = c.on; if (typeof c.req === "boolean") t.req = c.req; else if (k === "place" && c.req === "always") t.req = true; } });
    if (d && Array.isArray(d.fields)) fields = d.fields.filter(validField).slice(0, 10).map(cleanField);
    if (d && Array.isArray(d.profileFields)) profileFields = d.profileFields.filter((f) => f && /^[a-z0-9_]{1,30}$/.test(f.key || "") && typeof f.label === "string" && f.label.length <= 40).slice(0, 12);
    if (d && d.pfv !== 2 && !profileFields.some((f) => f.key === "role")) profileFields = profileFields.concat([{ key: "role", label: "Role" }]).slice(0, 12);
    render();
  }, () => {}));
  $("who").hidden = false;
  $("who").innerHTML = `<span>${esc(u.email)}</span><button class="btn sm" id="so">Sign out</button>`;
  $("so").onclick = () => F.signOut(auth);
  if (isAdmin) {
    view = "dash"; try { history.replaceState({ v: "dash" }, "", "#dash"); } catch (e) {}
    unsubs.push(F.onSnapshot(F.collection(db, "users"), (s) => { users = {}; s.docs.forEach((d) => { const x = d.data(); users[d.id] = { email: x.email || "", requested: x.requestedName || "", name: x.name || "", approved: x.approved === true, denied: x.denied === true, cap: Number(x.weeklyCap) > 0 ? Number(x.weeklyCap) : 0, info: x.info && typeof x.info === "object" ? x.info : {} }; }); render(); }, onErr));
    unsubs.push(F.onSnapshot(F.doc(db, "adminProfile", u.uid), (s) => { adminProf = s.exists() ? s.data() || {} : {}; if (view !== "prof") render(); }, () => {}));
    unsubs.push(F.onSnapshot(F.collection(db, "adminNotes"), (s) => { notes = {}; s.docs.forEach((d) => { notes[d.id] = String((d.data() || {}).text || ""); }); render(); }, () => {}));
    unsubs.push(F.onSnapshot(F.collection(db, "entries"), (s) => { entries = s.docs.map((d) => ({ id: d.id, data: d.data() })); render(); }, onErr));
    unsubs.push(F.onSnapshot(F.collection(db, "timeoff"), (s) => { timeoff = s.docs.map((d) => ({ id: d.id, data: d.data() })); render(); }, () => {}));
  } else {
    unsubs.push(F.onSnapshot(F.doc(db, "users", u.uid), (s) => {
      if (!s.exists()) { profile = { missing: true }; const dn = (u.displayName || "").trim(); if (NAME_RE.test(dn) && !autoMade) { autoMade = true; F.setDoc(F.doc(db, "users", u.uid), { email: u.email || "", requestedName: dn, approved: false, createdAt: F.serverTimestamp() }).catch(() => { autoMade = false; }); } } else { const x = s.data(); profile = { approved: x.approved === true, name: x.name || "", requested: x.requestedName || "", denied: x.denied === true && x.approved !== true, info: (x.info && typeof x.info === "object") ? x.info : {}, cap: Number(x.weeklyCap) > 0 ? Number(x.weeklyCap) : 0 }; if (profile.approved) users[u.uid] = { name: profile.name, approved: true, cap: profile.cap }; }
      render();
    }, onErr));
    unsubs.push(F.onSnapshot(F.query(F.collection(db, "entries"), F.where("uid", "==", u.uid)), (s) => { entries = s.docs.map((d) => ({ id: d.id, data: d.data() })); render(); }, onErr));
    unsubs.push(F.onSnapshot(F.query(F.collection(db, "timeoff"), F.where("uid", "==", u.uid)), (s) => { timeoff = s.docs.map((d) => ({ id: d.id, data: d.data() })); render(); }, () => {}));
  }
}
function onErr(e) { banner(e && e.code === "permission-denied" ? "You don't have access to this data." : "Could not load the log. Reload the page."); }

function go(v) { if (v === view) return; view = v; try { history.pushState({ v }, "", "#" + v); } catch (e) {} render(); }
window.addEventListener("popstate", (e) => { const v = e.state && e.state.v; if (me && (v === "dash" || v === "acc" || v === "set" || v === "prof" || v === "stats") && v !== view) { view = v; render(); } else if (me && !v && view !== "dash") { view = "dash"; render(); } });
function drawTabs(t) { const tabs = $("tabs"); tabs.hidden = false;
  tabs.innerHTML = t.map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${view === k}">${l}${k === "acc" && pendingUsers().length ? " (" + pendingUsers().length + ")" : ""}</button>`).join("");
  tabs.querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.v))); }
function pwError(e) { const c = e && e.code || ""; return /wrong-password|invalid-credential|invalid-login/.test(c) ? "The current password is not correct." : c === "auth/weak-password" ? "Choose a stronger new password." : c === "auth/too-many-requests" ? "Too many attempts. Please wait a few minutes and try again." : c === "auth/network-request-failed" ? "No connection. Check your internet and try again." : "Could not change the password. Please try again."; }
const pfLabel = (k, d) => (profileFields.find((f) => f.key === k) || { label: d }).label;
function renderProfile() {
  const u = auth.currentUser || me, nm = isAdmin ? (adminProf.name || u.displayName || "") : (profile && profile.name) || u.displayName || "";
  const info = !isAdmin && profile && profile.info ? profile.info : {};
  const roRows = (isAdmin ? [["Email", esc(u.email)], ["Access", "Supervisor (owner)"]]
    : [["Name", esc(nm || "Not set")], ["Email", esc(u.email)], ["Weekly hour limit", profile && profile.cap ? fh(profile.cap) + " h per week" : "No limit set"]]
      .concat(profileFields.filter((f) => f.key !== "phone" && f.key !== "role").map((f) => [esc(f.label), info[f.key] ? esc(String(info[f.key])) : '<span class="muted">Not set</span>'])))
    .map(([k, v]) => `<div class="srow"><span class="muted">${k}</span><b>${v}</b></div>`).join("");
  const editCard = isAdmin
    ? `<div class="card"><h3>Edit your details</h3><form id="pe" autocomplete="off"><label>Name<input id="pe-name" maxlength="40" value="${esc(nm)}"></label><label>Role or title<input id="pe-role" maxlength="60" value="${esc(adminProf.role || "")}"></label><label>Phone or contact<input id="pe-phone" maxlength="60" value="${esc(adminProf.phone || "")}"></label><div class="err" id="pe-err" role="alert"></div><button class="btn primary" type="submit">Save details</button></form></div>`
    : `<div class="card"><h3>Contact and role</h3><form id="pe" autocomplete="off"><label>${esc(pfLabel("phone", "Phone / contact"))}<input id="pe-phone" maxlength="120" value="${esc(info.phone || "")}"></label><label>${esc(pfLabel("role", "Role"))}<input id="pe-role" maxlength="120" value="${esc(info.role || "")}"></label><div class="err" id="pe-err" role="alert"></div><button class="btn primary" type="submit">Save</button><p class="tfoot-note">You can change your contact and role here. Everything else on this page is managed by the lab supervisor.</p></form></div>`;
  $("main").innerHTML = `<div class="log-grid"><div style="display:flex;flex-direction:column;gap:22px"><div class="card"><h3>Your profile</h3>${roRows}</div>${editCard}</div>
  <div class="card"><h3>Change password</h3><form id="pw" autocomplete="off"><label>Current password<input id="pw-cur" type="password" autocomplete="current-password"></label>
  <label>New password<small>At least 8 characters</small><input id="pw-new" type="password" autocomplete="new-password"></label><label>Repeat new password<input id="pw-rep" type="password" autocomplete="new-password"></label>
  <div class="err" id="pw-err" role="alert"></div><button class="btn primary" id="pw-go" type="submit">Change password</button></form></div></div>`;
  $("pe").onsubmit = async (ev) => { ev.preventDefault(); const er = $("pe-err"), ph = $("pe-phone").value.trim().replace(/\s+/g, " "), ro = $("pe-role").value.trim().replace(/\s+/g, " "); er.textContent = "";
    try {
      if (isAdmin) { const name = $("pe-name").value.trim().replace(/\s+/g, " "); if (name.length < 2 || name.length > 40) { er.textContent = "Enter your name (2 to 40 characters)."; return; }
        await F.setDoc(F.doc(db, "adminProfile", me.uid), { name, role: ro, phone: ph }); try { await F.updateProfile(auth.currentUser || me, { displayName: name }); } catch (e) {} adminProf = { name, role: ro, phone: ph }; }
      else { const next = Object.assign({}, info); if (ph) next.phone = ph; else delete next.phone; if (ro) next.role = ro; else delete next.role; await F.updateDoc(F.doc(db, "users", me.uid), { info: next }); }
      toast("Saved");
    } catch (e) { er.textContent = "Could not save. Please try again."; } };
  $("pw").onsubmit = async (ev) => { ev.preventDefault(); const cur = $("pw-cur").value, nw = $("pw-new").value, rp = $("pw-rep").value, er = $("pw-err"), go2 = $("pw-go");
    er.textContent = ""; if (!cur) { er.textContent = "Enter your current password."; return; } if (nw.length < 8) { er.textContent = "The new password needs at least 8 characters."; return; }
    if (nw !== rp) { er.textContent = "The two new passwords do not match."; return; } if (nw === cur) { er.textContent = "The new password must be different from the current one."; return; }
    go2.disabled = true; const cu = auth.currentUser || me;
    try { await F.reauthenticateWithCredential(cu, F.EmailAuthProvider.credential(cu.email, cur)); await F.updatePassword(cu, nw); ["pw-cur", "pw-new", "pw-rep"].forEach((i) => ($(i).value = "")); toast("Password changed"); }
    catch (e) { er.textContent = pwError(e); } finally { go2.disabled = false; } };
}
function render() {
  if (!me) return;
  const tabs = $("tabs");
  if (isAdmin) {
    tabs.hidden = false;
    drawTabs([["dash", "Dashboard"], ["stats", "Stats"], ["acc", "Accounts"], ["set", "Settings"], ["prof", "Profile"]]);
    const ae = document.activeElement; if (ae && ae.closest && ae.closest("#main") && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (view === "dash") renderDash(); else if (view === "stats") renderStatsAdmin(); else if (view === "acc") renderAccounts(); else if (view === "prof") renderProfile(); else renderSettings();
  } else {
    tabs.hidden = true;
    if (!profile) return;
    if (profile.missing) { renderMissing(); return; }
    if (!profile.approved && profile.denied) { $("main").innerHTML = `<div class="card narrow"><h2>Request not approved</h2><p class="muted">The lab supervisor did not approve the account ${esc(me.email)}. Please contact the supervisor directly.</p></div>`; return; }
    if (!profile.approved) { $("main").innerHTML = `<div class="card narrow"><h2>Waiting for the supervisor</h2><p class="muted">Your account (${esc(me.email)}) was created. When the lab supervisor approves it, this page will show your log form. You can close this page and come back later.</p></div>`; return; }
    drawTabs([["dash", "My hours"], ["stats", "My stats"], ["prof", "Profile"]]);
    if (view === "stats") { renderStats(); return; }
    if (view === "prof") { const ae2 = document.activeElement; if (!(ae2 && ae2.closest && ae2.closest("#main") && /INPUT/.test(ae2.tagName))) renderProfile(); return; }
    const ae = document.activeElement; if (ae && ae.closest && ae.closest("#wk") && /INPUT|TEXTAREA|SELECT|BUTTON/.test(ae.tagName)) return;
    if (ae && ae.closest && ae.closest("#log-wrap, #bank") && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) { renderMineOnly(); renderWeek(); return; }
    renderStudent();
  }
}
function renderMissing() {
  $("main").innerHTML = `<div class="card narrow"><h2>Finish setting up</h2><p class="muted">Your account has no profile yet.</p><input id="mn" placeholder="Your full name" maxlength="40"><div class="err" id="mn-e"></div><button class="btn primary" id="mn-b">Send to supervisor</button></div>`;
  $("mn-b").onclick = async () => { const nm = $("mn").value.trim().replace(/\s+/g, " "); if (!NAME_RE.test(nm)) { $("mn-e").textContent = "Enter your name using letters only."; return; }
    try { await F.setDoc(F.doc(db, "users", me.uid), { email: me.email || "", requestedName: nm, approved: false, createdAt: F.serverTimestamp() }); } catch (e) { $("mn-e").textContent = errMsg(e); } };
}


/* ---------- statistics (students and supervisor) ---------- */
let stPer = "week", stAnchor = todayS, stBy = "task";
const normW = (t) => (t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const rangeFor = (per, anc) => { if (per === "week") { const a = mondayOf(anc); return [a, addDays(a, 6)]; } if (per === "year") { const y = anc.slice(0, 4); return [y + "-01-01", y + "-12-31"]; } const ym = anc.slice(0, 7), p = ym.split("-").map(Number); return [ym + "-01", ym + "-" + pad(new Date(p[0], p[1], 0).getDate())]; };
const stRange = () => rangeFor(stPer, stAnchor);
const prevAnc = () => (stPer === "week" ? addDays(mondayOf(stAnchor), -7) : stPer === "month" ? shiftMonth(stAnchor.slice(0, 7), -1) + "-01" : (Number(stAnchor.slice(0, 4)) - 1) + "-01-01");
const perWord = () => (stPer === "week" ? "week" : stPer === "month" ? "month" : "year");
const stTitle = () => { const [a, b] = stRange(); return stPer === "week" ? shortDate(a) + " to " + shortDate(b) + ", " + b.slice(0, 4) : stPer === "month" ? monthLabel(a.slice(0, 7)) : a.slice(0, 4); };
const stNav = (n) => { if (n === 0) stAnchor = todayS; else if (stPer === "week") stAnchor = addDays(mondayOf(stAnchor), 7 * n); else if (stPer === "month") stAnchor = shiftMonth(stAnchor.slice(0, 7), n) + "-01"; else stAnchor = (Number(stAnchor.slice(0, 4)) + n) + "-01-01"; if (stAnchor > todayS) stAnchor = todayS; };
const stAtEnd = () => stRange()[1] >= todayS;
const counted = (r) => r.status !== "returned";
const sumH = (a) => r2(a.reduce((x, r) => x + r.hours, 0));
const inR = (r, [a, b]) => r.date >= a && r.date <= b;
const wcol = (i) => (i < 6 ? "var(--s" + (i + 1) + ")" : "var(--s8)");
function workAgg(rs, by) {
  const m = {};
  rs.filter(counted).forEach((r) => {
    const raw = by === "loc" ? (r.loc || "").trim() : (r.task || "").trim().replace(/\s+/g, " "), k = by === "loc" ? (raw || "(not given)") : (normW(raw) || "(not described)");
    const o = m[k] || (m[k] = { key: k, hours: 0, ap: 0, pe: 0, who: {}, forms: {} });
    o.hours += r.hours; if (r.status === "approved") o.ap += r.hours; else o.pe += r.hours; o.who[r.uid] = (o.who[r.uid] || 0) + r.hours; o.forms[raw] = (o.forms[raw] || 0) + 1;
  });
  return Object.values(m).map((o) => { const top = Object.keys(o.forms).sort((a, b) => o.forms[b] - o.forms[a])[0] || ""; return { ...o, hours: r2(o.hours), ap: r2(o.ap), pe: r2(o.pe), label: o.key.startsWith("(") ? o.key : top.charAt(0).toUpperCase() + top.slice(1) }; }).sort((a, b) => b.hours - a.hours || a.label.localeCompare(b.label));
}
const sbar = (ap, pe, max) => `<div class="sbar" role="img" aria-label="${fh(ap)} approved, ${fh(pe)} waiting"><i class="a" style="width:${max ? (ap / max) * 100 : 0}%"></i><i class="p" style="width:${max ? (pe / max) * 100 : 0}%"></i></div>`;
function trendChart(items, cap) {
  const max = Math.max(1, cap || 0, ...items.map((i) => i.ap + i.pe)) * 1.08;
  return `<div class="trend"><div class="tplot">${cap ? `<div class="tcap" style="bottom:${(cap / max) * 100}%"><span>limit ${fh(cap)} h</span></div>` : ""}${items.map((i) => `<div class="tc${i.cur ? " cur" : ""}" title="${esc(i.title || i.label)}: ${fh(i.ap + i.pe)} h"><div class="tb"><i class="a" style="height:${(i.ap / max) * 100}%"></i><i class="p" style="height:${(i.pe / max) * 100}%"></i></div></div>`).join("")}</div><div class="tlab">${items.map((i) => `<div class="${i.cur ? "cur" : ""}"><small>${esc(i.label)}</small><b class="mono">${fh(i.ap + i.pe)}</b></div>`).join("")}</div></div>`;
}
function stackChart(cols, keys, labels) {
  const max = Math.max(1, ...cols.map((c) => Object.values(c.parts).reduce((a, b) => a + b, 0))) * 1.08;
  return `<div class="trend"><div class="tplot">${cols.map((c) => `<div class="tc${c.cur ? " cur" : ""}" title="${esc(c.title)}: ${fh(Object.values(c.parts).reduce((a, b) => a + b, 0))} h"><div class="tb">${keys.map((k, i) => (c.parts[k] ? `<i style="height:${(c.parts[k] / max) * 100}%;background:${wcol(i)}" title="${esc(labels[k])}: ${fh(c.parts[k])} h"></i>` : "")).join("")}</div></div>`).join("")}</div><div class="tlab">${cols.map((c) => `<div class="${c.cur ? "cur" : ""}"><small>${esc(c.label)}</small><b class="mono">${fh(Object.values(c.parts).reduce((a, b) => a + b, 0))}</b></div>`).join("")}</div></div>`;
}
const stLegend = '<div class="mleg"><span><i class="dot ok"></i>Approved</span><span><i class="dot warn"></i>Waiting for approval</span><span class="muted">Returned entries are not counted.</span></div>';
function donut(agg, total) {
  if (!total) return "";
  const top = agg.slice(0, 6), rest = agg.slice(6), parts = top.map((o, i) => ({ label: o.label, h: o.hours, c: wcol(i) }));
  if (rest.length) parts.push({ label: "Other (" + rest.length + ")", h: r2(rest.reduce((a, o) => a + o.hours, 0)), c: "var(--s8)" });
  let off = 0;
  const segs = parts.map((p) => { const len = (p.h / total) * 100, sg = `<circle r="15.9155" cx="21" cy="21" fill="none" style="stroke:${p.c}" stroke-width="6" stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${25 - off}"><title>${esc(p.label)}: ${fh(p.h)} h</title></circle>`; off += len; return sg; }).join("");
  return `<svg viewBox="0 0 42 42" class="donut" role="img" aria-label="Share of hours by work"><circle r="15.9155" cx="21" cy="21" fill="none" style="stroke:var(--line-2)" stroke-width="6"/>${segs}<text x="21" y="21.5" text-anchor="middle" class="dn">${fh(total)}</text><text x="21" y="26.5" text-anchor="middle" class="dl">hours</text></svg>`;
}
function ring(v, cap) {
  const pct = Math.min(100, (v / cap) * 100), over = v > cap;
  return `<div class="ringbox"><svg viewBox="0 0 42 42" class="donut sm" role="img" aria-label="${fh(v)} of ${fh(cap)} hours"><circle r="15.9155" cx="21" cy="21" fill="none" style="stroke:var(--line-2)" stroke-width="5"/><circle r="15.9155" cx="21" cy="21" fill="none" style="stroke:${over ? "var(--bad)" : "var(--ok)"}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="25"/><text x="21" y="23" text-anchor="middle" class="dn">${Math.round((v / cap) * 100)}%</text></svg><div><small>Weekly limit</small><b class="mono">${fh(v)} / ${fh(cap)} h</b><span class="muted">${over ? fh(r2(v - cap)) + " h over the limit" : fh(r2(cap - v)) + " h left this week"}</span></div></div>`;
}
function heat(rs, ym) {
  const p = ym.split("-").map(Number), first = ym + "-01", lead = (parseD(first).getDay() + 6) % 7, dim = new Date(p[0], p[1], 0).getDate(), by = {};
  rs.filter(counted).forEach((r) => { by[r.date] = (by[r.date] || 0) + r.hours; });
  const mx = Math.max(1, ...Object.values(by));
  let h = `<div class="hcal">${DOW.map((x) => `<div class="mdow">${x}</div>`).join("")}`;
  for (let k = 0; k < lead; k++) h += "<div></div>";
  for (let n = 1; n <= dim; n++) { const d = ym + "-" + pad(n), v = r2(by[d] || 0); h += `<div class="hc${v ? "" : " z"}${v && v / mx > 0.55 ? " hi" : ""}${d === todayS ? " today" : ""}" style="--i:${v ? (0.18 + 0.82 * (v / mx)).toFixed(2) : 0}" title="${esc(longDate(d))}: ${fh(v)} h"><small>${n}</small>${v ? `<b class="mono">${fh(v)}</b>` : ""}</div>`; }
  return h + '</div><div class="mleg"><span class="muted">Darker = more hours that day</span></div>';
}
const dlt = (cur, prev) => { const d = r2(cur - prev); return `<span class="dlt${d > 0 ? " up" : d < 0 ? " dn" : ""}">${d > 0 ? "▲ " + fh(d) : d < 0 ? "▼ " + fh(-d) : "no change"} h vs last ${perWord()}</span>`; };
function jumpOptions() {
  const cur = stPer === "week" ? mondayOf(stAnchor) : stPer === "month" ? stAnchor.slice(0, 7) : stAnchor.slice(0, 4);
  const opts = [];
  if (stPer === "week") for (let i = 0; i < 40; i++) { const w = addDays(mondayOf(todayS), -7 * i); opts.push([w, shortDate(w) + " to " + shortDate(addDays(w, 6)) + (i === 0 ? " (this week)" : ""), w]); }
  else if (stPer === "month") for (let i = 0; i < 24; i++) { const m = shiftMonth(todayS.slice(0, 7), -i); opts.push([m + "-01", monthLabel(m) + (i === 0 ? " (this month)" : ""), m]); }
  else for (let i = 0; i < 5; i++) { const y = String(Number(todayS.slice(0, 4)) - i); opts.push([y + "-01-01", y, y]); }
  return `<select data-stjump aria-label="Jump to an earlier ${perWord()}">${opts.map(([v, l, k]) => `<option value="${v}"${k === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
}
function stControls() {
  const sw = (id, opts, cur) => `<div class="vsw" role="group">${opts.map(([k, l]) => `<button type="button" class="${cur === k ? "on" : ""}" data-${id}="${k}" aria-pressed="${cur === k}">${l}</button>`).join("")}</div>`;
  return `<div class="stctl">${sw("stper", [["week", "Week"], ["month", "Month"], ["year", "Year"]], stPer)}<div class="ctrl"><button class="btn sm" type="button" data-stnav="-1" aria-label="Previous ${perWord()}">‹ Previous</button><span class="mlabel">${esc(stTitle())}</span><button class="btn sm" type="button" data-stnav="1" aria-label="Next ${perWord()}"${stAtEnd() ? " disabled" : ""}>Next ›</button>${stAtEnd() && stAnchor === todayS ? "" : '<button class="btn sm" type="button" data-stnav="0">Today</button>'}${jumpOptions()}</div>${sw("stby", [["task", "By work done"], ["loc", "By place"]], stBy)}</div>`;
}
function wireStats(box) {
  const redo = () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); render(); };
  box.onclick = (ev) => {
    const p = ev.target.closest("[data-stper]"); if (p) { stPer = p.dataset.stper; redo(); return; }
    const b = ev.target.closest("[data-stby]"); if (b) { stBy = b.dataset.stby; redo(); return; }
    const n = ev.target.closest("[data-stnav]"); if (n) { stNav(Number(n.dataset.stnav)); redo(); return; }
    if (ev.target.closest("[data-stcsv]")) statsCsv();
  };
  box.onchange = (ev) => { const j = ev.target.closest("[data-stjump]"); if (j) { stAnchor = j.value > todayS ? todayS : j.value; redo(); } };
}
const kpi = (l, v, sub) => `<div class="kpi"><small>${esc(l)}</small><b class="mono">${v}</b>${sub ? `<span class="muted">${sub}</span>` : ""}</div>`;
function workTable(agg, total, showN) {
  if (!agg.length) return '<p class="empty">No hours logged in this period.</p>';
  const max = agg[0].hours;
  return `<div class="scroll"><table class="wt"><thead><tr><th>${stBy === "loc" ? "Place" : "Work"}</th><th class="n">Hours</th><th class="bcol"></th><th class="n">Share</th><th class="n">Approved</th><th class="n">Waiting</th>${showN ? '<th class="n">Students</th>' : ""}</tr></thead><tbody>${agg.map((o, i) => `<tr><td><i class="sw" style="background:${wcol(i)}"></i>${esc(o.label)}</td><td class="n mono"><b>${fh(o.hours)}</b></td><td class="bcol">${sbar(o.ap, o.pe, max)}</td><td class="n mono">${total ? Math.round((o.hours / total) * 100) : 0}%</td><td class="n mono">${fh(o.ap)}</td><td class="n mono">${fh(o.pe)}</td>${showN ? `<td class="n mono">${Object.keys(o.who).length}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
}
const weeksBack = (a, n) => Array.from({ length: n }, (_, i) => addDays(mondayOf(a), -7 * (n - 1 - i)));
const monthsBack = (a, n) => Array.from({ length: n }, (_, i) => shiftMonth(a.slice(0, 7), -(n - 1 - i)));
const yearsBack = (a, n) => Array.from({ length: n }, (_, i) => String(Number(a.slice(0, 4)) - (n - 1 - i)));
/* columns for the "trend" chart: weeks, months or years, ending at the selected period */
function trendCols() {
  if (stPer === "week") return weeksBack(stAnchor, 8).map((w) => ({ label: shortDate(w), title: "Week of " + shortDate(w), test: (r) => r.date >= w && r.date <= addDays(w, 6), cur: w === mondayOf(stAnchor) }));
  if (stPer === "month") return monthsBack(stAnchor, 6).map((m) => ({ label: parseD(m + "-01").toLocaleDateString("en-US", { month: "short" }), title: monthLabel(m), test: (r) => r.date.slice(0, 7) === m, cur: m === stAnchor.slice(0, 7) }));
  return yearsBack(stAnchor, 4).map((y) => ({ label: y, title: y, test: (r) => r.date.slice(0, 4) === y, cur: y === stAnchor.slice(0, 4) }));
}
/* columns inside the selected period: days of a week, weeks of a month, months of a year */
function innerCols() {
  const [a, b] = stRange();
  if (stPer === "week") return Array.from({ length: 7 }, (_, i) => { const d = addDays(a, i); return { label: DOW[i], title: longDate(d), test: (r) => r.date === d, cur: d === todayS }; });
  if (stPer === "year") return Array.from({ length: 12 }, (_, i) => { const m = a.slice(0, 4) + "-" + pad(i + 1); return { label: parseD(m + "-01").toLocaleDateString("en-US", { month: "short" }), title: monthLabel(m), test: (r) => r.date.slice(0, 7) === m, cur: m === todayS.slice(0, 7) }; });
  const out = []; for (let w = mondayOf(a); w <= b; w = addDays(w, 7)) { const lo = w < a ? a : w, hi = addDays(w, 6) > b ? b : addDays(w, 6); out.push({ label: shortDate(lo), title: shortDate(lo) + " to " + shortDate(hi), test: (r) => r.date >= lo && r.date <= hi, cur: todayS >= lo && todayS <= hi }); }
  return out;
}
const toSeries = (cols, rs) => cols.map((c) => { const x = rs.filter((r) => counted(r) && c.test(r)); return { ...c, ap: sumH(x.filter((r) => r.status === "approved")), pe: sumH(x.filter((r) => r.status !== "approved")) }; });
const workCard = (agg, tot, showN) => `<div class="card"><h3>${stBy === "loc" ? "Where the hours went" : "What the hours went into"}</h3><div class="wsplit">${tot ? `<div class="wdonut">${donut(agg, tot)}</div>` : ""}<div class="wtab">${workTable(agg, tot, showN)}</div></div></div>`;
const heatCard = (rs) => (stPer === "month" ? `<div class="card"><h3>Day by day</h3>${heat(rs, stAnchor.slice(0, 7))}</div>` : "");
function renderStats() {
  const R = stRange(), mine = rows().filter((r) => r.uid === me.uid), rs = mine.filter((r) => inR(r, R)), cnt = rs.filter(counted), pr = mine.filter((r) => inR(r, rangeFor(stPer, prevAnc())) && counted(r));
  const tot = sumH(cnt), ap = sumH(cnt.filter((r) => r.status === "approved")), pe = r2(tot - ap), days = new Set(cnt.map((r) => r.date)).size, cap = capOf(me.uid), agg = workAgg(rs, stBy), ptot = sumH(pr);
  const busy = (() => { const m = {}; cnt.forEach((r) => (m[r.date] = (m[r.date] || 0) + r.hours)); const k = Object.keys(m).sort((a, b) => m[b] - m[a])[0]; return k ? shortDate(k) + ", " + fh(r2(m[k])) + " h" : "none"; })();
  const h = `<div class="card"><div class="mhead"><h2>My statistics</h2></div>${stControls()}
   <div class="kpis">${stPer === "week" && cap ? `<div class="kpi wide">${ring(tot, cap)}</div>` : kpi("Hours", fh(tot), dlt(tot, ptot))}${stPer === "week" && cap ? kpi("Hours", fh(tot), dlt(tot, ptot)) : ""}${kpi("Approved", fh(ap), tot ? Math.round((ap / tot) * 100) + "% of the hours" : "")}${kpi("Waiting for approval", fh(pe))}${kpi("Days worked", String(days))}${kpi("Average per day worked", days ? fh(r2(tot / days)) : "0")}${kpi("Busiest day", busy.split(", ")[0], busy.includes(",") ? busy.split(", ")[1] : "")}</div></div>
   ${workCard(agg, tot, false)}
   <div class="log-grid"><div class="card"><h3>${stPer === "week" ? "Hours by day" : stPer === "month" ? "Hours by week" : "Hours by month"}</h3>${trendChart(toSeries(innerCols(), rs), 0)}${stLegend}</div>
   <div class="card"><h3>${stPer === "week" ? "Last 8 weeks" : stPer === "month" ? "Last 6 months" : "Last 4 years"}</h3>${trendChart(toSeries(trendCols(), mine), stPer === "week" ? cap : 0)}${stLegend}</div></div>
   ${heatCard(rs)}`;
  $("main").innerHTML = h; wireStats($("main"));
}
function statsCsv() {
  const [a, b] = stRange(), studs = approvedStudents(), rs = rows().filter((r) => studs.includes(r.uid) && inR(r, [a, b])), agg = workAgg(rs, stBy);
  const L = [[stBy === "loc" ? "Place" : "Work"].concat(studs.map((u) => csvCell(nameOf(u))), ["Total", "Approved", "Waiting"]).join(",")];
  agg.forEach((o) => L.push([csvCell(o.label)].concat(studs.map((u) => r2(o.who[u] || 0)), [o.hours, o.ap, o.pe]).join(",")));
  downloadCsv("lab-stats-" + stPer + "-" + a + ".csv", "Period," + a + " to " + b + "\n" + L.join("\n"));
}
function renderStatsAdmin() {
  const R = stRange(), studs = approvedStudents(), all = rows().filter((r) => studs.includes(r.uid)), rs = all.filter((r) => inR(r, R)), cnt = rs.filter(counted), pr = all.filter((r) => inR(r, rangeFor(stPer, prevAnc())) && counted(r));
  const tot = sumH(cnt), ap = sumH(cnt.filter((r) => r.status === "approved")), pe = r2(tot - ap), who = new Set(cnt.map((r) => r.uid)), agg = workAgg(rs, stBy), ptot = sumH(pr);
  const per = studs.map((u) => { const ur = cnt.filter((r) => r.uid === u), t = sumH(ur); return { u, t, ap: sumH(ur.filter((r) => r.status === "approved")), cap: capOf(u) }; });
  /* things worth a look */
  const ins = [];
  if (stPer === "week") per.filter((x) => x.cap && x.t > x.cap).forEach((x) => ins.push(["bad", esc(nameOf(x.u)) + " is " + fh(r2(x.t - x.cap)) + " h over the weekly limit (" + fh(x.t) + " of " + fh(x.cap) + " h)."]));
  per.filter((x) => r2(x.t - x.ap) > 0).forEach((x) => ins.push(["warn", esc(nameOf(x.u)) + " has " + fh(r2(x.t - x.ap)) + " h waiting for your approval."]));
  if (R[0] <= todayS) per.filter((x) => x.t === 0).forEach((x) => ins.push(["info", esc(nameOf(x.u)) + " has not logged any hours in this " + perWord() + "."]));
  if (agg.length && tot) ins.push(["ok", "Most hours went into <b>" + esc(agg[0].label) + "</b>: " + fh(agg[0].hours) + " h (" + Math.round((agg[0].hours / tot) * 100) + "%)."]);
  const topS = per.slice().sort((a, b) => b.t - a.t)[0]; if (topS && topS.t > 0) ins.push(["ok", "Most hours logged: " + esc(nameOf(topS.u)) + ", " + fh(topS.t) + " h."]);
  let h = `<div class="card"><div class="mhead"><h2>Statistics</h2></div>${stControls()}
   <div class="kpis">${kpi("Total hours", fh(tot), dlt(tot, ptot))}${kpi("Approved", fh(ap), tot ? Math.round((ap / tot) * 100) + "% of the hours" : "")}${kpi("Waiting", fh(pe))}${kpi("Students who worked", who.size + " of " + studs.length)}${kpi("Average per student who worked", who.size ? fh(r2(tot / who.size)) : "0")}${kpi("Work types", String(agg.filter((o) => !o.key.startsWith("(")).length))}</div></div>
   <div class="card"><h3>Worth a look</h3>${ins.length ? `<ul class="ins">${ins.map(([c, t]) => `<li class="${c}"><i></i><span>${t}</span></li>`).join("")}</ul>` : '<p class="empty">Nothing needs attention.</p>'}</div>
   ${workCard(agg, tot, true)}`;
  /* team trend, stacked by work */
  const tcols = trendCols(), keysAll = workAgg(all.filter((r) => tcols.some((c) => c.test(r))), stBy), keys = keysAll.slice(0, 5).map((o) => o.key), labels = {}; keysAll.forEach((o) => (labels[o.key] = o.label)); keys.push("~other"); labels["~other"] = "Other";
  const scols = tcols.map((c) => { const parts = {}; all.filter((r) => counted(r) && c.test(r)).forEach((r) => { const raw = stBy === "loc" ? (r.loc || "").trim() || "(not given)" : normW(r.task) || "(not described)"; const k = keys.includes(raw) ? raw : "~other"; parts[k] = r2((parts[k] || 0) + r.hours); }); return { label: c.label, title: c.title, cur: c.cur, parts }; });
  if (scols.some((c) => Object.keys(c.parts).length)) h += `<div class="card"><h3>What the team worked on over time</h3>${stackChart(scols, keys, labels)}<div class="mleg">${keys.filter((k) => scols.some((c) => c.parts[k])).map((k) => `<span><i class="sw" style="background:${wcol(keys.indexOf(k))}"></i>${esc(labels[k])}</span>`).join("")}</div></div>`;
  if (stPer === "month") h += `<div class="card"><h3>Day by day, all students</h3>${heat(rs, stAnchor.slice(0, 7))}</div>`;
  /* every student */
  h += `<div class="card"><h3>Each student: ${stBy === "loc" ? "hours by place" : "hours by work"}</h3><div class="scards">${studs.map((u) => {
    const ur = rs.filter((r) => r.uid === u), uc = ur.filter(counted), ut = sumH(uc), ua = sumH(uc.filter((r) => r.status === "approved")), ag = workAgg(ur, stBy), cap = capOf(u), pv = sumH(all.filter((r) => r.uid === u && counted(r) && inR(r, rangeFor(stPer, prevAnc()))));
    return `<div class="scard" style="--c:${CV(u)}"><div class="who2"><i class="dot"></i><b>${esc(nameOf(u))}</b></div><div class="big mono">${fh(ut)}<small> h</small></div><div class="muted" style="font-size:12.5px">${fh(ua)} approved, ${fh(r2(ut - ua))} waiting${stPer === "week" && cap ? ` · limit ${fh(cap)} h` : ""}</div>${dlt(ut, pv)}${stPer === "week" && cap ? `<div class="sbar thin"><i class="${ut > cap ? "o" : "a"}" style="width:${Math.min(100, (ut / cap) * 100)}%"></i></div>` : ""}${ag.length ? `<ul class="wl2">${ag.map((o, i) => `<li><span><i class="sw" style="background:${wcol(i)}"></i>${esc(o.label)}</span><b class="mono">${fh(o.hours)}</b>${sbar(o.ap, o.pe, ag[0].hours)}</li>`).join("")}</ul>` : '<p class="empty" style="margin:8px 0 0">No hours.</p>'}</div>`; }).join("")}</div>${stLegend}</div>`;
  if (agg.length && studs.length) h += `<div class="card"><div class="tbar"><h3 style="margin:0">Work by student</h3><button class="btn sm" type="button" data-stcsv>Download CSV</button></div><p class="muted" style="margin:6px 0 8px">Hours in ${esc(stTitle())}.</p><div class="scroll"><table class="mx"><thead><tr><th>${stBy === "loc" ? "Place" : "Work"}</th>${studs.map((u) => `<th class="n"><i class="dot" style="--c:${CV(u)}"></i> ${esc(nameOf(u))}</th>`).join("")}<th class="n">Total</th></tr></thead><tbody>${agg.map((o) => `<tr><td>${esc(o.label)}</td>${studs.map((u) => `<td class="n mono">${o.who[u] ? fh(r2(o.who[u])) : ""}</td>`).join("")}<td class="n mono"><b>${fh(o.hours)}</b></td></tr>`).join("")}</tbody><tfoot><tr><td>Total</td>${studs.map((u) => `<td class="n mono">${fh(sumH(cnt.filter((r) => r.uid === u)))}</td>`).join("")}<td class="n mono"><b>${fh(tot)}</b></td></tr></tfoot></table></div></div>`;
  const cols = trendCols();
  h += `<div class="card"><h3>${stPer === "week" ? "Hours per week, last 8 weeks" : stPer === "month" ? "Hours per month, last 6 months" : "Hours per year, last 4 years"}</h3><div class="scroll"><table class="mx"><thead><tr><th>Student</th>${cols.map((c) => `<th class="n${c.cur ? " cur" : ""}">${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${studs.map((u) => `<tr><td><i class="dot" style="--c:${CV(u)}"></i> ${esc(nameOf(u))}</td>${cols.map((c) => { const v = sumH(all.filter((r) => r.uid === u && counted(r) && c.test(r))), cap = capOf(u); return `<td class="n mono${stPer === "week" && cap && v > cap ? " over" : ""}">${v ? fh(v) : ""}</td>`; }).join("")}</tr>`).join("")}</tbody><tfoot><tr><td>All students</td>${cols.map((c) => `<td class="n mono"><b>${fh(sumH(all.filter((r) => counted(r) && c.test(r))))}</b></td>`).join("")}</tr></tfoot></table></div>${stPer === "week" ? '<p class="tfoot-note">Red numbers are above that student\'s weekly limit.</p>' : ""}</div>`;
  $("main").innerHTML = h; wireStats($("main"));
}

/* ---------- student view ---------- */
function renderStudent() {
  $("main").innerHTML = `<div class="card" id="wk" hidden></div><details class="more" id="more"${editingId || !gridUsable() ? " open" : ""}><summary>Add an entry with a form instead</summary><div class="log-grid" id="log-wrap"><form id="f" class="card" novalidate>
    <h2 id="f-title">${editingId ? "Edit entry" : "Add your work"}</h2>
    <div class="row2"><label>Your name<input value="${esc(profile.name)}" disabled></label><label>${esc(core.date.label)}<input id="f-date" type="date" max="${todayS}" value="${todayS}"></label></div>
    <div class="row3"><label>${esc(core.start.label)}<input id="f-start" type="time"></label><label>${esc(core.end.label)}<input id="f-end" type="time"></label><div class="lab"><small>Hours</small><div class="hours-out" id="f-hours">0 h</div></div></div>
    <label id="f-extra-wrap" hidden style="flex-direction:row;align-items:flex-start;gap:8px"><input id="f-extra" type="checkbox"><span id="f-extra-txt"></span></label>
    ${core.loc.on ? `<div class="lab" role="radiogroup"><span>${esc(core.loc.label)}</span>${core.loc.hint ? `<small>${esc(core.loc.hint)}</small>` : ""}<div class="chips" id="f-loc"></div></div>` : ""}
    ${core.place.on ? `<label>${esc(core.place.label)}${core.place.hint ? `<small>${esc(core.place.hint)}</small>` : ""}<input id="f-place" maxlength="80" autocomplete="off"></label>` : ""}
    ${fields.map((f) => fieldHtml(f, "x-", null)).join("")}
    ${core.task.on ? `<label>${esc(core.task.label)}${core.task.hint ? `<small>${esc(core.task.hint)}</small>` : ""}<textarea id="f-task" maxlength="600"></textarea></label>` : ""}
    <div class="err" id="f-err" role="alert"></div>
    <div class="btnrow"><button class="btn primary" id="f-submit" type="submit">${editingId ? "Save changes" : "Save entry"}</button>${editingId ? "" : '<button class="btn" id="f-more" type="button">Save and add another time</button>'}<button class="btn" id="f-cancel" type="button" ${editingId ? "" : "hidden"}>Cancel</button></div></form>
    <div class="card" id="mine"></div></div></details><div class="card" id="bank"></div>`;
  fillLocs(); renderWeek(); renderMineOnly(); renderBank();
  const calc = () => { const s = $("f-start").value, e = $("f-end").value; const m = s && e ? toMin(e) - toMin(s) : 0; $("f-hours").textContent = m > 0 ? fh(m / 60) + " h" : "0 h";
    const d = $("f-date").value, cap = capOf(me.uid), have = ISO.test(d) ? weekHours(me.uid, d, editingId) : 0, over = cap && m > 0 && ISO.test(d) && have + m / 60 > cap + 0.0001;
    $("f-extra-wrap").hidden = !over; if (over) $("f-extra-txt").textContent = "This puts you " + fh(have + m / 60 - cap) + " h over your " + fh(cap) + " h weekly limit for the week of " + shortDate(mondayOf(d)) + ". Tick this box if you really worked these extra hours. You can later ask to take that time off."; else $("f-extra").checked = false; };
  $("f-start").oninput = calc; $("f-end").oninput = calc; $("f-date").oninput = calc;
  $("f-cancel").onclick = () => { editingId = null; selLoc = ""; renderStudent(); };
  $("f").onsubmit = submitStudent;
  if ($("f-more")) $("f-more").onclick = (ev) => submitStudent(ev, true);
  if ($("f-loc")) $("f-loc").onclick = (ev) => { const b = ev.target.closest("[data-loc]"); if (!b) return; selLoc = b.dataset.loc; fillLocs(); };
  if (editingId) { const r = rows().find((x) => x.id === editingId); if (r) { $("f-date").value = r.date; $("f-start").value = r.start; $("f-end").value = r.end; selLoc = r.loc; fillLocs(); if ($("f-place")) $("f-place").value = r.place; if ($("f-task")) $("f-task").value = r.task; fields.forEach((f) => { const el = $("x-" + f.key); if (el) el.value = (r.extra && r.extra[f.key]) || ""; }); calc(); } }
}
function fillLocs() {
  const box = $("f-loc"); if (!box) return; if (!locations.includes(selLoc) && selLoc) locations = locations.concat([selLoc]);
  box.innerHTML = locations.map((l) => `<button type="button" class="chip" role="radio" aria-checked="${l === selLoc}" data-loc="${esc(l)}">${esc(l)}</button>`).join("");
  const p = $("f-place"); if (p) p.placeholder = needsPlace(selLoc) ? "Required" : "Optional";
}
const needsPlace = () => core.place.on && core.place.req;
const needsLoc = () => core.loc.on && core.loc.req;
const needsTask = () => core.task.on && core.task.req;
function overlapMsg(uid, date, start, end, skipId) {
  for (const l of rows()) if (l.uid === uid && l.id !== skipId && l.date === date && toMin(start) < toMin(l.end) && toMin(l.start) < toMin(end)) return "This overlaps an entry already logged (" + fmtT(l.start) + " to " + fmtT(l.end) + ").";
  return "";
}
function capMsg(uid, date, h, skipId) {
  const cap = capOf(uid); if (!cap) return "";
  const have = weekHours(uid, date, skipId);
  return have + h > cap + 0.0001 ? "Your weekly limit is " + fh(cap) + " h. You already have " + fh(have) + " h logged for the week of " + shortDate(mondayOf(date)) + ", so this entry would go over it. If you really worked these extra hours, tick the box under the times to log them as extra hours." : "";
}
async function submitStudent(ev, more) {
  ev.preventDefault(); more = more === true; if (busy) return; refreshToday();
  const cur0 = editingId ? rows().find((x) => x.id === editingId) : null;
  const v = { date: $("f-date").value, start: $("f-start").value, end: $("f-end").value, loc: core.loc.on ? selLoc : (cur0 ? cur0.loc : ""), place: $("f-place") ? $("f-place").value.trim() : (cur0 ? cur0.place : ""), task: $("f-task") ? $("f-task").value.trim() : (cur0 ? cur0.task : "") };
  const err = $("f-err"); let m = v.start && v.end ? toMin(v.end) - toMin(v.start) : 0;
  const cur = editingId ? rows().find((x) => x.id === editingId) : null;
  err.textContent = "";
  if (editingId && (!cur || cur.status === "approved")) { err.textContent = "This entry was approved, so it can't be changed now."; editingId = null; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) err.textContent = "Pick the date you worked.";
  else if (v.date > todayS) err.textContent = "The date can't be in the future.";
  else if (dayDiff(todayS, v.date) > 31) err.textContent = "Entries older than 31 days can't be added. Ask the lab supervisor.";
  else if (!v.start || !v.end) err.textContent = "Enter your start and end time.";
  else if (m <= 0) err.textContent = "End time must be after start time.";
  else if (m > 720) err.textContent = "One entry can't be longer than 12 hours. Split it into two.";
  else if (needsLoc() && !v.loc) err.textContent = "Choose where you worked.";
  else if (needsPlace() && v.place.length < 2) err.textContent = "Fill in \"" + core.place.label + "\".";
  else if (needsTask() && v.task.length < 2) err.textContent = "Fill in \"" + core.task.label + "\".";
  else if (extraErr(readExtra("x-"))) err.textContent = extraErr(readExtra("x-"));
  else { err.textContent = overlapMsg(me.uid, v.date, v.start, v.end, editingId); if (!err.textContent) { const cm = capMsg(me.uid, v.date, m / 60, editingId); if (cm && !($("f-extra") && $("f-extra").checked)) err.textContent = cm; } }
  if (err.textContent) return;
  busy = true; $("f-submit").disabled = true;
  const body = { uid: me.uid, date: v.date, start: v.start, end: v.end, hours: r2(m / 60), loc: v.loc, place: v.place, task: v.task, extra: extraBody(readExtra("x-")), status: "pending" };
  try {
    if (editingId) { body.updatedAt = F.serverTimestamp(); await F.updateDoc(F.doc(db, "entries", editingId), body); toast("Changes saved. It goes back to the supervisor for approval."); }
    else { body.createdAt = F.serverTimestamp(); await F.addDoc(F.collection(db, "entries"), body); toast("Saved. It counts once it is approved."); }
    const keep = more ? { date: v.date, loc: v.loc, place: v.place, task: v.task } : null;
    editingId = null; selLoc = more ? v.loc : ""; renderStudent();
    if (keep) { $("f-date").value = keep.date; if ($("f-place")) $("f-place").value = keep.place; if ($("f-task")) $("f-task").value = keep.task; fillLocs(); const d = $("more"); if (d) d.open = true; $("f-start").focus(); toast("Saved. Now add the next time slot for " + shortDate(keep.date) + "."); }
  } catch (e) { err.textContent = errMsg(e); $("f-submit").disabled = false; }
  busy = false;
}
function renderMineOnly() {
  const box = $("mine"); if (!box) return;
  const all = rows().filter((r) => r.uid === me.uid), wk = mondayOf(todayS), ym = todayS.slice(0, 7);
  let td = 0, w = 0, mo = 0, mA = 0; all.forEach((r) => { if (r.date === todayS) td += r.hours; if (mondayOf(r.date) === wk) w += r.hours; if (r.date.slice(0, 7) === ym) { mo += r.hours; mA += apprH(r); } }); moves().filter((t) => t.uid === me.uid).forEach((t) => { if (t.toDate.slice(0, 7) === ym) mA += t.hours; if (t.fromDate.slice(0, 7) === ym) mA -= t.hours; });
  const list = all.sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)).slice(0, 25);
  let h = `<div class="mhead"><h2>${esc(profile.name)}’s entries</h2><div class="stats"><span>Today <b class="mono">${fh(td)} h</b></span><span>This week <b class="mono">${fh(w)} h</b>${capOf(me.uid) ? ` of ${fh(capOf(me.uid))} h limit` : ""}</span><span>${MON[+ym.slice(5) - 1]} <b class="mono">${fh(mo)} h</b> logged, <b class="mono">${fh(mA)} h</b> approved</span></div></div>`;
  if (!list.length) h += '<p class="empty">No entries yet. Add your first one on the left.</p>';
  else { let cur = ""; const tot = {}; list.forEach((r) => (tot[r.date] = (tot[r.date] || 0) + r.hours));
    list.forEach((r) => { if (r.date !== cur) { if (cur) h += "</div>"; cur = r.date; h += `<div class="day"><div class="dayhead"><span>${esc(longDate(r.date))}</span><span class="mono">${fh(tot[r.date])} h</span></div>`; }
      h += `<div class="entry"><div class="meta"><span class="mono muted">${esc(fmtT(r.start))} to ${esc(fmtT(r.end))}</span><span class="mono"><b>${fh(r.hours)} h</b></span>${pill(r)}${byPill(r)}</div>
      <div class="acts">${r.status !== "approved" ? `<button class="btn sm" data-edit="${esc(r.id)}">Edit</button><button class="btn sm danger" data-del="${esc(r.id)}">Delete</button>` : ""}</div>
      ${r.note && r.status === "returned" ? `<div class="note">Returned: ${esc(r.note)}</div>` : ""}<div class="out"><b>Where:</b> ${esc(whereOf(r))}</div><div class="what">${esc(r.task)}</div>${extraLine(r) ? `<div class="out">${extraLine(r)}</div>` : ""}</div>`; });
    h += "</div>"; }
  box.innerHTML = h;
  box.onclick = async (ev) => {
    const e = ev.target.closest("[data-edit]"); if (e) { editingId = e.dataset.edit; renderStudent(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    const b = ev.target.closest("[data-del]"); if (!b) return; const id = b.dataset.del;
    if (armed !== id) { armed = id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderMineOnly(); }, 4000); b.textContent = "Tap again to delete"; return; }
    armed = null; clearTimeout(armTimer);
    try { await F.deleteDoc(F.doc(db, "entries", id)); if (editingId === id) editingId = null; toast("Entry deleted"); } catch (er) { toast(errMsg(er)); }
  };
}
/* ---------- week grid: type times straight into a day's row, like the old sheet ---------- */
let gridEdit = null, drafts = {};
let gridWeek = mondayOf(todayS), xRows = {}, gridDay = todayS, gridMonth = todayS.slice(0, 7);
let gridView = (() => { try { const v = localStorage.getItem("lh-view"); if (v === "day" || v === "week" || v === "month") return v; } catch (e) {} return window.innerWidth < 760 ? "day" : "week"; })();
const viewSw = () => `<div class="vsw" role="group" aria-label="View">${["day", "week", "month"].map((v) => `<button type="button" class="${gridView === v ? "on" : ""}" data-wview="${v}" aria-pressed="${gridView === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join("")}</div>`;
const dowOf = (d) => (parseD(d).getDay() + 6) % 7;
const addDays = (s0, n) => { const d = parseD(s0); d.setDate(d.getDate() + n); return fmtDate(d); };
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const gridUsable = () => !fields.some((f) => f.required);
function renderWeek() {
  const box = $("wk"); if (!box) return;
  if (!gridUsable()) { box.hidden = true; return; }
  box.hidden = false;
  captureDrafts(box);
  const cur0 = mondayOf(todayS); if (gridWeek > cur0) gridWeek = cur0; if (gridDay > todayS) gridDay = todayS;
  if (gridView === "month") { renderMonth(box); wireWeek(box); return; }
  if (gridView === "day") gridWeek = mondayOf(gridDay);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(gridWeek, i)), days = gridView === "day" ? [gridDay] : weekDays, cap = capOf(me.uid);
  const wkRows = rows().filter((r) => r.uid === me.uid && weekDays.includes(r.date)), mv = toffs().filter((t) => t.uid === me.uid && t.status !== "declined");
  const worked = r2(wkRows.filter((r) => r.status !== "returned").reduce((a, r) => a + r.hours, 0));
  const B = weekBank(me.uid).find((b) => b.wk === gridWeek) || { out: 0, inn: 0, paid: worked, extra: 0 };
  const cols = "92px 116px 116px 62px" + (core.loc.on ? " 130px" : "") + (core.place.on ? " minmax(120px,1fr)" : "") + (core.task.on ? " minmax(170px,2fr)" : "") + " minmax(150px,auto)";
  const lab = (t) => ` data-l="${t}"`;
  const inp = (f, v, dis) => f === "loc" ? `<select data-f="loc"${dis ? " disabled" : ""} aria-label="${esc(core.loc.label)}"><option value=""></option>${locations.map((l) => `<option${l === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>` : `<input data-f="${f}" ${f === "start" || f === "end" ? 'type="time"' : `maxlength="${f === "place" ? 80 : 600}" autocomplete="off"`} value="${esc(v || "")}"${dis ? " disabled" : ""} aria-label="${f}">`;
  const dayCell = (d, i, first) => `<div class="wd">${first ? `<b>${DOW[i]}</b> <span class="muted">${esc(shortDate(d))}</span>` : ""}</div>`;
  const isDay = gridView === "day", nowBtn = isDay ? gridDay !== todayS : gridWeek !== cur0, atEnd = isDay ? gridDay >= todayS : gridWeek >= cur0;
  let h = `<div class="mhead"><h2>Log your hours</h2>${viewSw()}<div class="ctrl"><button class="btn sm" type="button" data-wnav="-1" aria-label="Previous ${isDay ? "day" : "week"}">‹</button><span class="mlabel">${isDay ? esc(longDate(gridDay)) : esc(shortDate(gridWeek)) + " to " + esc(shortDate(weekDays[6]))}</span><button class="btn sm" type="button" data-wnav="1" aria-label="Next ${isDay ? "day" : "week"}"${atEnd ? " disabled" : ""}>›</button>${nowBtn ? `<button class="btn sm" type="button" data-wnav="0">${isDay ? "Today" : "This week"}</button>` : ""}</div></div>
    <p class="muted" style="margin:4px 0 10px">Type the time you started and finished in the day's row, then press Save. After you save, you can still press Edit until the supervisor approves it. Approved entries cannot be changed. Hours are worked out for you.</p>
    <div class="wgrid" style="--cols:${cols}"><div class="wrow whead"><div>Day</div><div>Start</div><div>End</div><div>Hours</div>${core.loc.on ? `<div>${esc(core.loc.label)}</div>` : ""}${core.place.on ? `<div>${esc(core.place.label)}</div>` : ""}${core.task.on ? `<div>${esc(core.task.label)}</div>` : ""}<div></div></div>`;
  days.forEach((d) => {
    const i = dowOf(d);
    const ents = wkRows.filter((r) => r.date === d).sort((a, b) => a.start.localeCompare(b.start)), future = d > todayS, old = !future && dayDiff(todayS, d) > 31;
    const nBlank = future || old ? (ents.length ? 0 : 1) : (xRows[d] || 0) + (ents.length ? 0 : 1);
    let first = true;
    ents.forEach((r) => {
      if (r.status === "approved") h += `<div class="wrow lock" data-date="${d}">${dayCell(d, i, first)}<div${lab("Start")}>${esc(fmtT(r.start))}</div><div${lab("End")}>${esc(fmtT(r.end))}</div><div class="wh mono"${lab("Hours")}><b>${fh(r.hours)}</b></div>${core.loc.on ? `<div${lab(core.loc.label)}>${esc(r.loc)}</div>` : ""}${core.place.on ? `<div class="wl"${lab(core.place.label)}>${esc(r.place)}</div>` : ""}${core.task.on ? `<div class="wl"${lab(core.task.label)}>${esc(r.task)}</div>` : ""}<div class="ws">${pill(r)}${byPill(r)}</div></div>`;
      else if (r.id !== gridEdit) h += `<div class="wrow lock" data-date="${d}">${dayCell(d, i, first)}<div${lab("Start")}>${esc(fmtT(r.start))}</div><div${lab("End")}>${esc(fmtT(r.end))}</div><div class="wh mono"${lab("Hours")}><b>${fh(r.hours)}</b></div>${core.loc.on ? `<div${lab(core.loc.label)}>${esc(r.loc)}</div>` : ""}${core.place.on ? `<div class="wl"${lab(core.place.label)}>${esc(r.place)}</div>` : ""}${core.task.on ? `<div class="wl"${lab(core.task.label)}>${esc(r.task)}</div>` : ""}<div class="ws">${pill(r)} <button class="btn sm" type="button" data-wedit="${esc(r.id)}">Edit</button> <button class="btn sm danger" type="button" data-wdel="${esc(r.id)}" aria-label="Delete this entry">Delete</button><div class="wm">${r.note && r.status === "returned" ? "Returned: " + esc(r.note) : ""}</div></div></div>`;
      else h += `<div class="wrow" data-row data-date="${d}" data-id="${esc(r.id)}">${dayCell(d, i, first)}<div${lab("Start")}>${inp("start", r.start)}</div><div${lab("End")}>${inp("end", r.end)}</div><div class="wh mono"${lab("Hours")}><b>${fh(r.hours)}</b></div>${core.loc.on ? `<div${lab(core.loc.label)}>${inp("loc", r.loc)}</div>` : ""}${core.place.on ? `<div class="wl"${lab(core.place.label)}>${inp("place", r.place)}</div>` : ""}${core.task.on ? `<div class="wl"${lab(core.task.label)}>${inp("task", r.task)}</div>` : ""}<div class="ws"><button class="btn sm primary" type="button" data-wsave>Save</button> <button class="btn sm" type="button" data-wcancel>Cancel</button> <button class="btn sm danger" type="button" data-wdel="${esc(r.id)}" aria-label="Delete this entry">Delete</button><div class="wm"></div></div></div>`;
      first = false;
    });
    for (let k = 0; k < nBlank; k++) {
      h += `<div class="wrow${future || old ? " off" : ""}" ${future || old ? "" : "data-row"} data-date="${d}" data-id="">${dayCell(d, i, first)}<div${lab("Start")}>${future || old ? "" : inp("start", "")}</div><div${lab("End")}>${future || old ? "" : inp("end", "")}</div><div class="wh mono"${lab("Hours")}>${future || old ? "" : "0"}</div>${core.loc.on ? `<div${lab(core.loc.label)}>${future || old ? "" : inp("loc", "")}</div>` : ""}${core.place.on ? `<div class="wl"${lab(core.place.label)}>${future || old ? "" : inp("place", "")}</div>` : ""}${core.task.on ? `<div class="wl"${lab(core.task.label)}>${future || old ? "" : inp("task", "")}</div>` : ""}<div class="ws">${future || old ? "" : '<button class="btn sm primary" type="button" data-wsave>Save</button>'}<div class="wm muted">${old ? "Too old to add. Ask the supervisor." : ""}</div></div></div>`;
      first = false;
    }
    mv.filter((t) => t.toDate === d).forEach((t) => { h += `<div class="wrow note"><div class="wd"></div><div class="wnote">Paid day off: <b>+${fh(t.hours)} h</b> moved from ${esc(shortDate(t.fromDate))} <span class="pill ${t.status === "approved" ? "ok" : "warn"}">${t.status === "approved" ? "Approved" : "Waiting for approval"}</span></div></div>`; });
    mv.filter((t) => t.fromDate === d).forEach((t) => { h += `<div class="wrow note"><div class="wd"></div><div class="wnote"><b>-${fh(t.hours)} h</b> moved to ${esc(shortDate(t.toDate))} <span class="pill ${t.status === "approved" ? "ok" : "warn"}">${t.status === "approved" ? "Approved" : "Waiting for approval"}</span></div></div>`; });
    if (!future && !old) h += `<div class="wrow add"><div class="wd"></div><div><button class="btn sm slot" type="button" data-waddrow="${d}">+ Add another time slot on ${DOW[i]}</button></div></div>`;
  });
  h += `</div><div class="wfoot">${gridView === "day" ? `<span>This day <b class="mono">${fh(r2(wkRows.filter((r) => r.date === gridDay && r.status !== "returned").reduce((a, r) => a + r.hours, 0)))} h</b></span>` : ""}<span>${gridView === "day" ? "This week" : "Worked"} <b class="mono">${fh(worked)} h</b></span>${cap ? `<span>Weekly limit <b class="mono">${fh(cap)} h</b></span>` : ""}${cap && worked > cap ? `<span class="pill warn">${fh(worked - cap)} h extra</span>` : ""}${B.out || B.inn ? `<span>Moved out <b class="mono">${fh(B.out)} h</b></span><span>Moved in <b class="mono">${fh(B.inn)} h</b></span>` : ""}<span>Paid this week <b class="mono">${fh(B.paid)} h</b></span></div>`;
  box.innerHTML = h;
  restoreDrafts(box);
  wireWeek(box);
}
function renderMonth(box) {
  const [Y, M] = gridMonth.split("-").map(Number), first = gridMonth + "-01", lead = dowOf(first), dim = new Date(Y, M, 0).getDate(), curM = todayS.slice(0, 7);
  const rs = rows().filter((r) => r.uid === me.uid && r.date.startsWith(gridMonth)), mv = toffs().filter((t) => t.uid === me.uid && t.status !== "declined");
  const sum = (a) => r2(a.reduce((x, r) => x + r.hours, 0)), okH = sum(rs.filter((r) => r.status === "approved")), wtH = sum(rs.filter((r) => r.status === "pending")), rtH = sum(rs.filter((r) => r.status === "returned"));
  const mIn = r2(mv.filter((t) => t.status === "approved" && t.toDate.startsWith(gridMonth)).reduce((a, t) => a + t.hours, 0)), mOut = r2(mv.filter((t) => t.status === "approved" && t.fromDate.startsWith(gridMonth)).reduce((a, t) => a + t.hours, 0));
  let h = `<div class="mhead"><h2>Log your hours</h2>${viewSw()}<div class="ctrl"><button class="btn sm" type="button" data-wnav="-1" aria-label="Previous month">‹</button><span class="mlabel">${esc(parseD(first).toLocaleDateString("en-US", { month: "long", year: "numeric" }))}</span><button class="btn sm" type="button" data-wnav="1" aria-label="Next month"${gridMonth >= curM ? " disabled" : ""}>›</button>${gridMonth !== curM ? '<button class="btn sm" type="button" data-wnav="0">This month</button>' : ""}</div></div><p class="muted" style="margin:4px 0 10px">Tap a day to open it and add or change times.</p><div class="mcal">${DOW.map((x) => `<div class="mdow">${x}</div>`).join("")}`;
  for (let k = 0; k < lead; k++) h += '<div class="mday blank"></div>';
  for (let n = 1; n <= dim; n++) {
    const d = gridMonth + "-" + String(n).padStart(2, "0"), ds = rs.filter((r) => r.date === d), fut = d > todayS, tot = sum(ds.filter((r) => r.status !== "returned"));
    const st = ds.some((r) => r.status === "returned") ? "bad" : ds.some((r) => r.status === "pending") ? "warn" : ds.length ? "ok" : "";
    const pin = mv.filter((t) => t.toDate === d).reduce((a, t) => a + t.hours, 0), pout = mv.filter((t) => t.fromDate === d).reduce((a, t) => a + t.hours, 0);
    h += `<button type="button" class="mday ${st}${d === todayS ? " today" : ""}" data-wgo="${d}"${fut ? " disabled" : ""} aria-label="${esc(longDate(d))}${tot ? ", " + fh(tot) + " hours" : ""}"><span class="mn">${n}</span>${tot ? `<b class="mono">${fh(tot)}</b>` : ""}${pin ? `<small class="mv">+${fh(pin)} paid</small>` : ""}${pout ? `<small class="mv">-${fh(pout)} moved</small>` : ""}</button>`;
  }
  h += `</div><div class="mleg"><span><i class="dot ok"></i>Approved</span><span><i class="dot warn"></i>Waiting</span><span><i class="dot bad"></i>Returned</span></div><div class="wfoot"><span>Approved <b class="mono">${fh(okH)} h</b></span><span>Waiting <b class="mono">${fh(wtH)} h</b></span>${rtH ? `<span>Returned <b class="mono">${fh(rtH)} h</b></span>` : ""}${mIn || mOut ? `<span>Moved in <b class="mono">${fh(mIn)} h</b></span><span>Moved out <b class="mono">${fh(mOut)} h</b></span>` : ""}</div>`;
  box.innerHTML = h;
}
function wireWeek(box) {
  box.onclick = async (ev) => {
    const vw = ev.target.closest("[data-wview]"); if (vw) { gridView = vw.dataset.wview; try { localStorage.setItem("lh-view", gridView); } catch (e) {} if (gridView === "month") gridMonth = gridDay.slice(0, 7); else if (gridView === "week") gridWeek = mondayOf(gridDay); renderWeek(); return; }
    const go = ev.target.closest("[data-wgo]"); if (go) { gridDay = go.dataset.wgo; gridWeek = mondayOf(gridDay); gridView = window.innerWidth < 760 ? "day" : "week"; renderWeek(); return; }
    const nv = ev.target.closest("[data-wnav]"); if (nv) { const n = Number(nv.dataset.wnav);
      if (gridView === "month") { const [y, m] = gridMonth.split("-").map(Number); gridMonth = n === 0 ? todayS.slice(0, 7) : fmtDate(new Date(y, m - 1 + n, 1)).slice(0, 7); gridDay = gridMonth === todayS.slice(0, 7) ? todayS : gridMonth + "-01"; }
      else if (gridView === "day") { gridDay = n === 0 ? todayS : addDays(gridDay, n); gridWeek = mondayOf(gridDay); }
      else { gridWeek = n === 0 ? mondayOf(todayS) : addDays(gridWeek, 7 * n); gridDay = gridWeek > mondayOf(todayS) ? todayS : (gridWeek === mondayOf(todayS) ? todayS : gridWeek); }
      renderWeek(); return; }
    const sv = ev.target.closest("[data-wsave]"); if (sv) { const row = sv.closest("[data-row]"); if (row) gridSave(row, false); return; }
    const ed = ev.target.closest("[data-wedit]"); if (ed) { gridEdit = ed.dataset.wedit; renderWeek(); const f = box.querySelector(`[data-row][data-id="${gridEdit}"] [data-f="start"]`); if (f) f.focus(); return; }
    const cn = ev.target.closest("[data-wcancel]"); if (cn) { const row = cn.closest("[data-row]"); if (row) delete drafts["e|" + row.dataset.id]; gridEdit = null; renderWeek(); return; }
    const ar = ev.target.closest("[data-waddrow]"); if (ar) { xRows[ar.dataset.waddrow] = (xRows[ar.dataset.waddrow] || 0) + 1; renderWeek(); return; }
    const ex = ev.target.closest("[data-wextra]"); if (ex) { const row = ex.closest("[data-row]"); if (row) gridSave(row, true); return; }
    const dl = ev.target.closest("[data-wdel]"); if (!dl) return; const id = dl.dataset.wdel;
    if (armed !== id) { armed = id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; dl.textContent = "Delete"; }, 4000); dl.textContent = "Tap again to delete"; return; }
    armed = null; clearTimeout(armTimer);
    try { await F.deleteDoc(F.doc(db, "entries", id)); delete drafts["e|" + id]; if (gridEdit === id) gridEdit = null; toast("Entry deleted"); renderWeek(); } catch (e) { toast(errMsg(e)); }
  };
  box.onchange = null;
  box.oninput = (ev) => { const row = ev.target.closest("[data-row]"); if (!row || !/^(start|end)$/.test(ev.target.dataset.f || "")) return; const a = row.querySelector('[data-f="start"]').value, b = row.querySelector('[data-f="end"]').value, m = a && b ? toMin(b) - toMin(a) : 0; row.querySelector(".wh").textContent = m > 0 ? fh(m / 60) : "0"; };
  box.onfocusout = () => setTimeout(() => { if ($("wk") === box && !box.contains(document.activeElement)) render(); }, 200);
}
const rowKey = (box, row) => row.dataset.id ? "e|" + row.dataset.id : "n|" + row.dataset.date + "|" + [...box.querySelectorAll(`[data-row][data-id=""][data-date="${row.dataset.date}"]`)].indexOf(row);
const hrsText = (row) => { const a = row.querySelector('[data-f="start"]'), b = row.querySelector('[data-f="end"]'); if (!a || !b) return null; const m = a.value && b.value ? toMin(b.value) - toMin(a.value) : 0; return m > 0 ? fh(m / 60) : "0"; };
function captureDrafts(box) {
  box.querySelectorAll("[data-row]").forEach((row) => {
    const k = rowKey(box, row), v = {}; let any = false;
    row.querySelectorAll("[data-f]").forEach((el) => { v[el.dataset.f] = el.value; if (el.value) any = true; });
    if (any) drafts[k] = v; else delete drafts[k];
  });
}
function restoreDrafts(box) {
  box.querySelectorAll("[data-row]").forEach((row) => {
    const v = drafts[rowKey(box, row)]; if (!v) return;
    row.querySelectorAll("[data-f]").forEach((el) => { if (v[el.dataset.f] != null) el.value = v[el.dataset.f]; });
    const t = hrsText(row), h = row.querySelector(".wh"); if (t != null && h) h.textContent = t;
  });
}
async function gridSave(row, extraOk) {
  if (row.dataset.busy) return;
  const q = (f) => row.querySelector(`[data-f="${f}"]`), val = (f) => (q(f) ? q(f).value.trim() : "");
  const d = row.dataset.date, id = row.dataset.id || "", cur = id ? rows().find((x) => x.id === id) : null, msg = row.querySelector(".wm");
  const say = (t, bad, btn) => { msg.className = "wm " + (bad ? "bad" : "okmsg"); msg.innerHTML = esc(t) + (btn ? ' <button type="button" class="btn sm" data-wextra>Save as extra hours</button>' : ""); };
  const start = val("start"), end = val("end");
  if (!start || !end) { say("Add both the start and the end time, then press Save.", true); return; }
  if (cur && cur.status === "approved") return;
  refreshToday();
  const m = toMin(end) - toMin(start);
  const loc = core.loc.on ? val("loc") : (cur ? cur.loc : ""), place = core.place.on ? val("place") : (cur ? cur.place : ""), task = core.task.on ? val("task") : (cur ? cur.task : "");
  const err = d > todayS ? "The date can't be in the future." : dayDiff(todayS, d) > 31 ? "Entries older than 31 days can't be added. Ask the lab supervisor." : m <= 0 ? "The end time must be after the start time." : m > 720 ? "One entry can't be longer than 12 hours. Split it into two." : needsLoc() && !loc ? "Choose where you worked." : needsPlace() && place.length < 2 ? "Fill in \"" + core.place.label + "\"." : needsTask() && task.length < 2 ? "Fill in \"" + core.task.label + "\"." : overlapMsg(me.uid, d, start, end, id || null);
  if (err) { say(err, true); return; }
  const cm = capMsg(me.uid, d, m / 60, id || null); if (cm && !extraOk) { say(cm, true, true); return; }
  row.dataset.busy = "1";
  const body = { uid: me.uid, date: d, start, end, hours: r2(m / 60), loc, place, task, extra: cur ? (cur.extra || {}) : {}, status: "pending" };
  try {
    const box = $("wk"), key = box ? rowKey(box, row) : "";
    if (id) { body.updatedAt = F.serverTimestamp(); await F.updateDoc(F.doc(db, "entries", id), body); }
    else { body.createdAt = F.serverTimestamp(); await F.addDoc(F.collection(db, "entries"), body); }
    delete drafts[key];
    if (!id) { const pre = "n|" + d + "|", n = Number(key.split("|")[2]); Object.keys(drafts).filter((k) => k.startsWith(pre) && Number(k.split("|")[2]) > n).sort().forEach((k) => { drafts[pre + (Number(k.split("|")[2]) - 1)] = drafts[k]; delete drafts[k]; }); }
    gridEdit = null; delete row.dataset.busy; toast("Saved. It is waiting for the supervisor's approval. You can press Edit until it is approved."); renderWeek(); return;
  } catch (e) { say(errMsg(e), true); }
  delete row.dataset.busy;
}
function renderBank() {
  const box = $("bank"); if (!box) return;
  const cap = capOf(me.uid), B = weekBank(me.uid), mine = toffs().filter((t) => t.uid === me.uid).sort((a, b) => b.toDate.localeCompare(a.toDate));
  const sum = (f) => r2(mine.filter(f).reduce((a, t) => a + t.hours, 0));
  const earned = r2(B.reduce((a, b) => a + b.extra, 0)), okH = sum((t) => t.status === "approved"), wtH = sum((t) => t.status === "pending"), avail = r2(B.reduce((a, b) => a + b.left, 0));
  let h = `<div class="mhead"><h2>Extra hours and paid days off</h2><div class="stats"><span>Extra worked <b class="mono">${fh(earned)} h</b></span><span>Moved (approved) <b class="mono">${fh(okH)} h</b></span><span>Waiting <b class="mono">${fh(wtH)} h</b></span><span>Still available to move <b class="mono">${fh(avail)} h</b></span></div></div>`;
  if (!cap) { box.innerHTML = h + '<p class="muted" style="margin-top:8px">Your supervisor has not set a weekly hour limit for you, so extra hours are not counted. Ask your supervisor if you need this.</p>'; return; }
  h += `<p class="muted" style="margin:6px 0 12px">Your weekly limit is ${fh(cap)} h. Hours above it in a week are extra hours. You can move them to another day, so you get paid for that day without working it. "Paid" below is what payroll sees for the week: hours worked, minus hours moved out, plus hours moved in. The supervisor approves each move.</p>`;
  const shown = B.filter((b, i) => i < 12 || b.left > 0 || b.inn > 0);
  h += shown.length ? `<div class="scroll"><table><thead><tr><th>Week of</th><th class="n">Worked</th><th class="n">Extra</th><th class="n">Moved out</th><th class="n">Moved in</th><th class="n">Paid</th><th class="n">Left to move</th></tr></thead><tbody>${shown.map((b) => `<tr><td class="mono">${esc(shortDate(b.wk))}</td><td class="n mono">${fh(b.worked)}</td><td class="n mono">${b.extra ? `<span class="pill warn">+${fh(b.extra)}</span>` : "0"}</td><td class="n mono">${b.out ? fh(b.out) : ""}</td><td class="n mono">${b.inn ? fh(b.inn) : ""}</td><td class="n mono"><b>${fh(b.paid)}</b>${b.paid > cap + 0.0001 ? ` <span class="pill bad">over ${fh(cap)}</span>` : ""}</td><td class="n mono">${b.left ? `<b>${fh(b.left)}</b>` : ""}</td></tr>`).join("")}</tbody></table></div>` : '<p class="empty">No hours yet.</p>';
  const opts = moveOpts(me.uid);
  if (opts.length) {
    if (!opts.some((o) => o.d === tf.from)) tf.from = opts[0].d;
    const cur = opts.find((o) => o.d === tf.from);
    h += `<form id="tf" novalidate style="margin-top:18px"><h3>Move extra hours to another day</h3>
      <div class="row3"><label>Move hours worked on<select id="tf-from">${opts.map((o) => `<option value="${esc(o.d)}"${o.d === tf.from ? " selected" : ""}>${esc(longDate(o.d))} (worked ${fh(o.worked)} h, up to ${fh(o.max)} h can move)</option>`).join("")}</select></label>
      <label>To this day (paid day off)<input id="tf-date" type="date" min="${esc(tf.from)}" value="${esc(tf.date)}"></label>
      <label>Hours to move<input id="tf-hours" type="number" min="0.25" max="${fh(cur.max)}" step="0.25" value="${esc(tf.hours)}"></label></div>
      <label style="flex-direction:row;align-items:center;gap:8px"><input id="tf-disc" type="checkbox"${tf.discussed ? " checked" : ""}> I talked to my supervisor about this</label>
      <div class="row2"><label>When or how did you talk? (optional)<input id="tf-dnote" maxlength="120" value="${esc(tf.dnote)}" placeholder="For example: in the lab on Tuesday"></label><label>Note (optional)<input id="tf-note" maxlength="200" value="${esc(tf.note)}"></label></div>
      <div class="err" id="tf-err" role="alert"></div><div class="btnrow"><button class="btn primary" type="submit">Send for approval</button></div></form>`;
  } else h += '<p class="muted" style="margin-top:14px">You have no extra hours left to move right now.</p>';
  if (mine.length) h += `<h3 style="margin-top:18px">Your moves</h3>` + mine.map((t) => `<div class="srow"><span><b>${fh(t.hours)} h</b> from <b>${esc(longDate(t.fromDate))}</b> to <b>${esc(longDate(t.toDate))}</b><br><span class="pill ${t.status === "approved" ? "ok" : t.status === "declined" ? "bad" : "warn"}">${t.status === "approved" ? "Approved" : t.status === "declined" ? "Declined" : "Waiting for approval"}</span> ${t.discussed ? '<span class="pill soft">Discussed with supervisor</span>' : ""}${t.adminNote ? `<div class="muted" style="font-size:12.5px">Supervisor: ${esc(t.adminNote)}</div>` : ""}</span>${t.status === "pending" ? `<button class="btn sm danger" data-tcancel="${esc(t.id)}">Cancel request</button>` : ""}</div>`).join("");
  box.innerHTML = h;
  const readTf = () => { if ($("tf-from")) { tf.from = $("tf-from").value; tf.date = $("tf-date").value; tf.hours = $("tf-hours").value; tf.discussed = $("tf-disc").checked; tf.dnote = $("tf-dnote").value; tf.note = $("tf-note").value; } };
  box.oninput = readTf; box.onchange = (ev) => { readTf(); if (ev.target.id === "tf-from") renderBank(); };
  box.onsubmit = async (ev) => {
    ev.preventDefault(); if (busy) return; readTf(); refreshToday(); const err = $("tf-err"), o = moveOpts(me.uid).find((x) => x.d === tf.from), hrs = Number(tf.hours);
    err.textContent = !o ? "That day has no extra hours left to move." : !ISO.test(tf.date) ? "Pick the day you want paid without working." : tf.date < tf.from ? "The paid day can't be before the day the hours were worked." : tf.date > fmtDate(new Date(parseD(todayS).getTime() + 366 * 86400000)) ? "That day is too far ahead." : !(hrs > 0) ? "Enter how many hours to move." : hrs > 12 ? "One request can't be longer than 12 hours." : hrs > o.max + 0.0001 ? "Only " + fh(o.max) + " h can be moved from that day." : "";
    if (err.textContent) return;
    busy = true;
    try { await F.addDoc(F.collection(db, "timeoff"), { uid: me.uid, fromDate: tf.from, toDate: tf.date, hours: r2(hrs), discussed: tf.discussed, discussedNote: tf.dnote.trim().slice(0, 120), note: tf.note.trim().slice(0, 200), status: "pending", createdAt: F.serverTimestamp() }); toast("Sent to the supervisor for approval."); tf = { from: tf.from, date: "", hours: "", discussed: false, dnote: "", note: "" }; renderBank(); }
    catch (e) { err.textContent = errMsg(e); }
    busy = false;
  };
  box.onclick = async (ev) => { const b = ev.target.closest("[data-tcancel]"); if (!b) return; const id = b.dataset.tcancel;
    if (armed !== "t" + id) { armed = "t" + id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderBank(); }, 4000); b.textContent = "Tap again to cancel"; return; }
    armed = null; clearTimeout(armTimer); try { await F.deleteDoc(F.doc(db, "timeoff", id)); toast("Request cancelled"); } catch (e) { toast(errMsg(e)); } };
}
function mondayOf(s) { const d = parseD(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return fmtDate(d); }

/* ---------- admin ---------- */
const pendingUsers = () => Object.keys(users).filter((u) => !users[u].approved && !users[u].denied);
const declinedUsers = () => Object.keys(users).filter((u) => !users[u].approved && users[u].denied);
function renderAccounts() {
  const pend = pendingUsers(), appr = Object.keys(users).filter((u) => users[u].approved).sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
  const prof = (u) => `<div class="card" style="margin:8px 0 12px;background:var(--bg)"><h3 style="margin:0 0 10px">Edit profile</h3>
    <div class="row2"><label>Name<input id="pf-name" maxlength="40" value="${esc(users[u].name)}"></label><label>Email (from login)<input value="${esc(users[u].email)}" disabled></label></div>
    <div class="row2" style="margin-top:10px">${profileFields.map((f) => `<label>${esc(f.label)}<input id="pf-${esc(f.key)}" maxlength="120" value="${esc((users[u].info || {})[f.key] || "")}"></label>`).join("")}</div>
    <label style="margin-top:10px">Weekly hour limit (Monday to Sunday; leave empty or 0 for no limit)<input id="pf-cap" type="number" min="0" max="168" step="0.5" value="${users[u].cap || ""}"></label>
    <label style="margin-top:10px">Private notes (only you see these)<textarea id="pf-notes" maxlength="1000">${esc(notes[u] || "")}</textarea></label>
    <div class="btnrow" style="margin-top:10px"><button class="btn primary" data-save-profile="${esc(u)}">Save profile</button><button class="btn" data-close-profile>Cancel</button></div></div>`;
  let h = `<div class="card"><h3>Waiting for approval</h3>${pend.length ? pend.map((u) => `<div class="srow"><span><b>${esc(users[u].requested || "(no name)")}</b> <span class="muted">${esc(users[u].email)}</span></span><span class="ctrl"><input data-nm="${esc(u)}" value="${esc(users[u].requested)}" maxlength="40" aria-label="Name to use"><button class="btn sm" data-approve-user="${esc(u)}">Approve</button><button class="btn sm" data-decline="${esc(u)}">Decline</button><button class="btn sm danger" data-erase="${esc(u)}">Erase</button></span></div>`).join("") : '<p class="empty">No one is waiting.</p>'}
  <p class="tfoot-note">Check the email before you approve. The name you type here is the name used for all of that student's hours. <b>Decline</b> keeps the request on file as declined, so the same person can't ask again. <b>Erase</b> deletes the request completely, and if they sign in again they can ask again.</p></div>
  ${declinedUsers().length ? `<div class="card"><h3>Declined requests</h3>${declinedUsers().map((u) => `<div class="srow"><span><b>${esc(users[u].requested || "(no name)")}</b> <span class="muted">${esc(users[u].email)}</span></span><span class="ctrl"><input data-nm="${esc(u)}" value="${esc(users[u].requested)}" maxlength="40" aria-label="Name to use"><button class="btn sm" data-approve-user="${esc(u)}">Approve</button><button class="btn sm danger" data-erase="${esc(u)}">Erase</button></span></div>`).join("")}</div>` : ""}
  <div class="card"><h3>Students</h3>${appr.length ? appr.map((u) => `<div class="srow"><span><b>${esc(users[u].name)}</b> <span class="muted">${esc(users[u].email)}</span></span><span class="ctrl"><button class="btn sm" data-edit-profile="${esc(u)}">${editingProfile === u ? "Close" : "Edit profile"}</button><button class="btn sm danger" data-revoke="${esc(u)}">Remove access</button></span></div>${editingProfile === u ? prof(u) : ""}`).join("") : '<p class="empty">None yet.</p>'}
  <p class="tfoot-note">Removing access stops the student from logging more hours. Their past entries stay. Profile fields can be changed in Settings.</p></div>`;
  $("main").innerHTML = h;
  $("main").onclick = async (ev) => {
    const dc = ev.target.closest("[data-decline]"), er = ev.target.closest("[data-erase]"), a = ev.target.closest("[data-approve-user]"), r = ev.target.closest("[data-revoke]"), ep = ev.target.closest("[data-edit-profile]"), sp = ev.target.closest("[data-save-profile]");
    try {
      if (ep) { editingProfile = editingProfile === ep.dataset.editProfile ? null : ep.dataset.editProfile; render(); return; }
      if (ev.target.closest("[data-close-profile]")) { editingProfile = null; render(); return; }
      if (sp) { const u = sp.dataset.saveProfile, nm = $("pf-name").value.trim().replace(/\s+/g, " ");
        if (!NAME_RE.test(nm)) { toast("Use letters only for the name."); return; }
        if (approvedStudents().some((x) => x !== u && nameOf(x).toLowerCase() === nm.toLowerCase())) { toast("That name is already used. Add a last initial."); return; }
        const capRaw = $("pf-cap").value.trim(), cap = capRaw === "" ? 0 : Number(capRaw);
        if (!Number.isFinite(cap) || cap < 0 || cap > 168) { toast("Weekly limit must be a number from 0 to 168."); return; }
        const info = {}; profileFields.forEach((f) => { const v = $("pf-" + f.key).value.trim(); if (v) info[f.key] = v.slice(0, 120); });
        const noteText = $("pf-notes").value.slice(0, 1000); sp.disabled = true; editingProfile = null;
        await F.setDoc(F.doc(db, "adminNotes", u), { text: noteText }); await F.updateDoc(F.doc(db, "users", u), { name: nm, info, weeklyCap: cap }); toast("Profile saved"); render(); return; }
      if (dc) { await F.updateDoc(F.doc(db, "users", dc.dataset.decline), { approved: false, denied: true }); toast("Request declined"); return; }
      if (er) { const u = er.dataset.erase; if (armed !== "eu" + u) { armed = "eu" + u; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderAccounts(); }, 4000); er.textContent = "Tap again to erase"; return; }
        armed = null; const em0 = (users[u] && users[u].email) || ""; try { await F.setDoc(F.doc(db, "deletions", u), { email: em0, createdAt: F.serverTimestamp() }); } catch (e) {} await F.deleteDoc(F.doc(db, "users", u)); try { await F.deleteDoc(F.doc(db, "adminNotes", u)); } catch (e) {} toast("Erased. The login is removed within about 10 minutes."); return; }
      if (a) { const u = a.dataset.approveUser, inp = $("main").querySelector(`[data-nm="${u}"]`), nm = inp.value.trim().replace(/\s+/g, " ");
        if (!NAME_RE.test(nm)) { toast("Use letters only for the name."); return; }
        if (approvedStudents().some((x) => nameOf(x).toLowerCase() === nm.toLowerCase())) { toast("That name is already used. Add a last initial."); return; }
        await F.updateDoc(F.doc(db, "users", u), { approved: true, denied: false, name: nm }); toast("Approved"); }
      else if (r) { await F.updateDoc(F.doc(db, "users", r.dataset.revoke), { approved: false }); toast("Access removed"); }
    } catch (e) { toast(errMsg(e)); }
  };
}
const saveSettings = (patch) => F.setDoc(F.doc(db, "settings", "main"), Object.assign({ locations, fields, profileFields, core, pfv: 2 }, patch));
function renderSettings() {
  const mv = (kind, i, n) => `<button class="btn sm" data-set="move" data-kind="${kind}" data-i="${i}" data-d="-1" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button><button class="btn sm" data-set="move" data-kind="${kind}" data-i="${i}" data-d="1" aria-label="Move down"${i === n - 1 ? " disabled" : ""}>↓</button>`;
  const TITLE = { date: "Date", start: "Start", end: "End", loc: "Place", place: "Spot", task: "Work done" };
  const reqBox = (id, on) => `<label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" id="${id}"${on ? " checked" : ""}> Required</label>`;
  const coreRow = (k) => { const c = core[k]; return `<div class="srow" style="align-items:flex-end"><span class="ctrl" style="flex:1"><span class="pill soft" style="min-width:74px">${esc(TITLE[k])}</span><label style="flex:1;min-width:160px">Label<input id="cl-${k}" maxlength="60" value="${esc(c.label)}"></label>
    ${"hint" in c ? `<label style="flex:1;min-width:160px">Help text (optional)<input id="ch-${k}" maxlength="150" value="${esc(c.hint)}"></label>` : ""}
    ${c.locked ? '<span class="pill soft">Always required</span>' : reqBox("cr-" + k, c.req)}</span>
    <span class="ctrl"><button class="btn sm" data-set="save-core" data-key="${k}">Save</button>${c.locked ? "" : `<button class="btn sm danger" data-set="rm-core" data-key="${k}">Remove</button>`}</span></div>`; };
  const placesBox = () => `<div style="margin:0 0 14px 12px;padding-left:12px;border-left:2px solid var(--line, #c9c0b6)"><b style="font-size:13px">Choices for "${esc(core.loc.label)}"</b>${locations.map((l, i) => `<div class="srow"><span class="ctrl" style="flex:1"><input id="lc-${i}" maxlength="40" value="${esc(l)}" style="max-width:300px"></span><span class="ctrl"><button class="btn sm" data-set="rename-loc" data-i="${i}">Save name</button>${mv("loc", i, locations.length)}<button class="btn sm danger" data-rm="${esc(l)}">Remove</button></span></div>`).join("")}
    <div class="ctrl" style="margin-top:10px"><input id="new-loc" maxlength="40" placeholder="New place, for example Sorghum field" style="max-width:320px"><button class="btn" data-add-loc>Add</button></div>
    <p class="tfoot-note">Renaming only changes the list. Entries already saved keep the old name.</p></div>`;
  const fieldRow = (f, i) => `<div class="srow" style="align-items:flex-end"><span class="ctrl" style="flex:1"><span class="pill soft" style="min-width:74px">Extra</span><label style="flex:1;min-width:160px">Label<input id="fl-${esc(f.key)}" maxlength="40" value="${esc(f.label)}"></label>
     <label style="flex:1;min-width:160px">Help text (optional)<input id="fh-${esc(f.key)}" maxlength="150" value="${esc(f.hint || "")}"></label>
     <label>Type<select id="ft-${esc(f.key)}"><option value="text"${f.type === "text" ? " selected" : ""}>Text</option><option value="select"${f.type === "select" ? " selected" : ""}>Pick from a list</option><option value="number"${f.type === "number" ? " selected" : ""}>Number</option></select></label>
     <label style="flex:1;min-width:160px">Choices (for a list, comma separated)<input id="fo-${esc(f.key)}" value="${esc((f.options || []).join(", "))}"></label>
     ${reqBox("fr-" + esc(f.key), f.required)}</span>
     <span class="ctrl">${mv("field", i, fields.length)}<button class="btn sm" data-set="save-field" data-key="${esc(f.key)}">Save</button><button class="btn sm danger" data-set="rm-field" data-key="${esc(f.key)}">Remove</button></span></div>`;
  const gone = Object.keys(core).filter((k) => !core[k].on);
  $("main").innerHTML = `<div class="card"><h3>Entry fields</h3>
  ${["date", "start", "end", "loc", "place", "task"].filter((k) => core[k].on).map((k) => coreRow(k) + (k === "loc" ? placesBox() : "")).join("")}
  ${fields.map((f, i) => fieldRow(f, i)).join("")}
  ${gone.length ? `<div class="ctrl" style="margin:12px 0 0">${gone.map((k) => `<button class="btn sm" data-set="restore-core" data-key="${k}">Bring back "${esc(core[k].label)}"</button>`).join("")}</div>` : ""}
  <div class="ctrl" style="margin-top:16px;align-items:flex-end"><label style="min-width:180px">New field name<input id="nf-label" maxlength="40" placeholder="For example Project or trial"></label>
   <label>Type<select id="nf-type"><option value="text">Text</option><option value="select">Pick from a list</option><option value="number">Number</option></select></label>
   <label style="min-width:200px">Choices (for a list)<input id="nf-opts" placeholder="NUE trial, GWAS panel, Other"></label>
   <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" id="nf-req"> Required</label><button class="btn" data-set="add-field">Add field</button></div>
  <p class="tfoot-note">Date, start and end can be renamed but not removed, because hours are worked out from them. Everything else can be renamed, made optional or required, or removed. Up to 10 extra fields. Removing a field hides it, and old entries keep what was typed. Required is checked in the form on the page. Click Save on a row before editing another.</p></div>
  <div class="card"><h3>Student profile fields</h3>${profileFields.map((f, i) => `<div class="srow"><span class="ctrl"><input id="pl-${esc(f.key)}" maxlength="40" value="${esc(f.label)}"></span><span class="ctrl">${mv("pfield", i, profileFields.length)}<button class="btn sm" data-set="save-pfield" data-key="${esc(f.key)}">Save</button><button class="btn sm danger" data-set="rm-pfield" data-key="${esc(f.key)}">Remove</button></span></div>`).join("") || '<p class="empty">None.</p>'}
  <div class="ctrl" style="margin-top:12px"><input id="np-label" maxlength="40" placeholder="New profile field, for example Advisor" style="max-width:320px"><button class="btn" data-set="add-pfield">Add</button></div>
  <p class="tfoot-note">These appear when you edit a student under Accounts. Only you can see and change them.</p></div>
  <div class="card"><h3>Backup</h3><button class="btn primary" data-backup>Download everything (CSV)</button><p class="tfoot-note">Download once a month and keep it with your lab records.</p></div>`;
  $("main").onclick = async (ev) => {
    try {
      if (ev.target.closest("[data-backup]")) { const rs = rows(); downloadCsv("lab-hours-backup-" + todayS + ".csv", buildCsv(rs, "Approved hours (all time)", aggregate(rs, ""), approvedStudents(), "")); return; }
      const rm = ev.target.closest("[data-rm]"); if (rm) { if (locations.length <= 1) { toast("Keep at least one place."); return; } await saveSettings({ locations: locations.filter((x) => x !== rm.dataset.rm) }); toast("Saved"); return; }
      if (ev.target.closest("[data-add-loc]")) { const v = $("new-loc").value.trim().replace(/\s+/g, " ");
        if (v.length < 2 || v.length > 40) { toast("Place names need 2 to 40 characters."); return; }
        if (locations.some((x) => x.toLowerCase() === v.toLowerCase())) { toast("Already in the list."); return; }
        if (locations.length >= 12) { toast("The list is full."); return; }
        await saveSettings({ locations: locations.concat([v]) }); toast("Saved"); return; }
      const st = ev.target.closest("[data-set]"); if (!st) return; const act = st.dataset.set, key = st.dataset.key;
      if (act === "add-field") { const label = $("nf-label").value.trim().replace(/\s+/g, " "), type = $("nf-type").value, opts = $("nf-opts").value.split(",").map((x) => x.trim()).filter(Boolean);
        if (!label) { toast("Type a field name."); return; } if (fields.length >= 10) { toast("The list is full (10 fields)."); return; }
        if (type === "select" && opts.length < 2) { toast("Give at least two choices, separated by commas."); return; }
        await saveSettings({ fields: fields.concat([cleanField({ key: slug(label), label, type, required: $("nf-req").checked, options: opts })]) }); toast("Field added"); return; }
      if (act === "save-field") { const label = $("fl-" + key).value.trim().replace(/\s+/g, " "); if (!label) { toast("Name can't be empty."); return; }
        const type = $("ft-" + key).value, opts = $("fo-" + key).value.split(",").map((x) => x.trim()).filter(Boolean); if (type === "select" && opts.length < 2) { toast("A list needs at least two choices."); return; }
        await saveSettings({ fields: fields.map((f) => f.key === key ? cleanField(Object.assign({}, f, { label, type, hint: $("fh-" + key).value.trim(), required: $("fr-" + key).checked, options: type === "select" ? opts : f.options })) : f) }); toast("Saved"); return; }
      if (act === "save-core") { const c = Object.assign({}, core[key]), label = $("cl-" + key).value.trim().replace(/\s+/g, " "); if (!label) { toast("The label can't be empty."); return; }
        c.label = label; if ($("ch-" + key)) c.hint = $("ch-" + key).value.trim(); if (!c.locked) c.req = $("cr-" + key).checked;
        await saveSettings({ core: Object.assign({}, core, { [key]: c }) }); toast("Saved"); return; }
      if (act === "rm-core") { if (armed !== "rc" + key) { armed = "rc" + key; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderSettings(); }, 4000); st.textContent = "Tap again to remove"; return; }
        armed = null; await saveSettings({ core: Object.assign({}, core, { [key]: Object.assign({}, core[key], { on: false }) }) }); toast("Field removed"); return; }
      if (act === "restore-core") { await saveSettings({ core: Object.assign({}, core, { [key]: Object.assign({}, core[key], { on: true }) }) }); toast("Field is back"); return; }
      if (act === "rename-loc") { const i = +st.dataset.i, v = $("lc-" + i).value.trim().replace(/\s+/g, " ");
        if (v.length < 2 || v.length > 40) { toast("Place names need 2 to 40 characters."); return; }
        if (locations.some((x, j) => j !== i && x.toLowerCase() === v.toLowerCase())) { toast("Already in the list."); return; }
        await saveSettings({ locations: locations.map((x, j) => (j === i ? v : x)) }); toast("Saved"); return; }
      if (act === "move") { const i = +st.dataset.i, d = +st.dataset.d, kind = st.dataset.kind, arr = (kind === "loc" ? locations : kind === "field" ? fields : profileFields).slice();
        if (i + d < 0 || i + d >= arr.length) return; [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
        await saveSettings(kind === "loc" ? { locations: arr } : kind === "field" ? { fields: arr } : { profileFields: arr }); return; }
      if (act === "rm-field") { if (armed !== "rf" + key) { armed = "rf" + key; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderSettings(); }, 4000); st.textContent = "Tap again to remove"; return; }
        armed = null; await saveSettings({ fields: fields.filter((f) => f.key !== key) }); toast("Field removed"); return; }
      if (act === "add-pfield") { const label = $("np-label").value.trim().replace(/\s+/g, " "); if (!label) { toast("Type a field name."); return; } if (profileFields.length >= 12) { toast("The list is full."); return; }
        await saveSettings({ profileFields: profileFields.concat([{ key: slug(label), label }]) }); toast("Field added"); return; }
      if (act === "save-pfield") { const label = $("pl-" + key).value.trim().replace(/\s+/g, " "); if (!label) { toast("Name can't be empty."); return; }
        await saveSettings({ profileFields: profileFields.map((f) => f.key === key ? { key, label } : f) }); toast("Saved"); return; }
      if (act === "rm-pfield") { if (armed !== "rp" + key) { armed = "rp" + key; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderSettings(); }, 4000); st.textContent = "Tap again to remove"; return; }
        armed = null; await saveSettings({ profileFields: profileFields.filter((f) => f.key !== key) }); toast("Field removed"); return; }
    } catch (e) { toast(errMsg(e)); }
  };
}
/* ym: month to apply approved moved hours to ("" = all time); omit to leave moves out */
function aggregate(rs, ym) {
  const A = {}; approvedStudents().forEach((u) => (A[u] = { appr: 0, pend: 0, n: 0, last: "", inn: 0, out: 0 }));
  rs.forEach((r) => { const o = A[r.uid]; if (!o) return; o.appr += apprH(r); o.pend += pendH(r); o.n++; if (r.date > o.last) o.last = r.date; });
  if (ym !== undefined) moves().forEach((t) => { const o = A[t.uid]; if (!o) return; if (!ym || t.toDate.slice(0, 7) === ym) { o.appr += t.hours; o.inn += t.hours; } if (!ym || t.fromDate.slice(0, 7) === ym) { o.appr -= t.hours; o.out += t.hours; } });
  return A;
}
function csvCell(v) { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function buildCsv(rs, label, A, studs, ym) {
  const L = [["Student", "Date", "Start", "End", "Hours logged", "Hours approved", "Status", "Where", "Work done"].concat(fields.map((f) => csvCell(f.label)), ["Email"]).join(",")];
  rs.slice().sort((a, b) => nameOf(a.uid).localeCompare(nameOf(b.uid)) || (a.date + a.start).localeCompare(b.date + b.start)).forEach((r) =>
    L.push([csvCell(nameOf(r.uid)), r.date, r.start, r.end, r.hours, apprH(r), r.status, csvCell(whereOf(r)), csvCell(r.task)].concat(fields.map((f) => csvCell((r.extra || {})[f.key] || "")), [csvCell((users[r.uid] || {}).email)]).join(",")));
  const mv = moves().filter((t) => studs.includes(t.uid) && (!ym || t.toDate.slice(0, 7) === ym || t.fromDate.slice(0, 7) === ym)).sort((a, b) => nameOf(a.uid).localeCompare(nameOf(b.uid)) || a.toDate.localeCompare(b.toDate));
  if (mv.length) { L.push(""); L.push("Moved hours (approved): counted on the paid day, taken off the day worked"); L.push("Student,Hours,Worked on,Paid day off,Talked to supervisor,Note"); mv.forEach((t) => L.push([csvCell(nameOf(t.uid)), t.hours, t.fromDate, t.toDate, t.discussed ? "yes" : "no", csvCell(t.note)].join(","))); }
  L.push(""); L.push("Student," + label); studs.forEach((u) => L.push(csvCell(nameOf(u)) + "," + r2((A[u] || { appr: 0 }).appr)));
  return L.join("\r\n");
}
function downloadCsv(name, data) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: "text/csv" })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

function renderDash() {
  const all = rows(), mrows = all.filter((r) => r.date.slice(0, 7) === month), A = aggregate(mrows, month), studs = approvedStudents();
  const wait = all.filter((r) => r.status === "pending").length, ret = all.filter((r) => r.status === "returned").length, np = pendingUsers().length;
  let h = `<div class="ctrl"><div class="monthnav"><button class="btn" id="m-prev" aria-label="Previous month">‹</button><span class="mlabel">${esc(monthLabel(month))}</span><button class="btn" id="m-next" aria-label="Next month">›</button></div><span class="grow"></span>
   <label style="flex-direction:row;align-items:center;gap:6px">Student<select id="d-student"><option value="all">All students</option>${studs.map((u) => `<option value="${esc(u)}"${fStudent === u ? " selected" : ""}>${esc(nameOf(u))}</option>`).join("")}</select></label>
   <label style="flex-direction:row;align-items:center;gap:6px">Status<select id="d-status">${[["all", "All"], ["pending", "Waiting for approval"], ["returned", "Returned"], ["approved", "Approved"]].map(([k, l]) => `<option value="${k}"${fStatus === k ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>`;
  if (np) h += `<div class="strip attn"><b>${np} account${np > 1 ? "s" : ""} waiting for approval</b><button class="btn" data-go="acc">Open Accounts</button></div>`;
  const tw = toffs().filter((t) => t.status === "pending" && users[t.uid] && users[t.uid].approved).length;
  if (tw) h += `<div class="strip attn"><b>${tw} move request${tw > 1 ? "s" : ""} waiting for approval</b><span class="muted">Shown below</span></div>`;
  h += wait || ret ? `<div class="strip"><div><b>${wait} waiting for your approval</b>${ret ? ` <span class="muted">· ${ret} returned to students</span>` : ""}<div class="muted" style="font-size:12.5px">Across all months. Use the Status filter to see them.</div></div></div>` : '<div class="strip clear"><b>Nothing waiting. Every entry has been approved.</b></div>';
  /* every waiting entry, day by day, grouped by student (all months) */
  const wl = all.filter((r) => r.status === "pending" && users[r.uid] && users[r.uid].approved).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (wl.length) {
    const wg = {}; wl.forEach((r) => (wg[r.uid] = wg[r.uid] || []).push(r));
    h += `<div class="card"><h3>Waiting for your approval</h3>` + Object.keys(wg).sort((x, y) => nameOf(x).localeCompare(nameOf(y))).map((u) => { const L = wg[u], tot = L.reduce((a, r) => a + r.hours, 0);
      return `<div class="srow" style="margin-top:10px"><span><i class="dot" style="--c:${CV(u)}"></i> <b>${esc(nameOf(u))}</b> <span class="muted">${L.length} entr${L.length === 1 ? "y" : "ies"}, ${fh(tot)} h</span></span><button class="btn sm" data-act="approve-student" data-uid="${esc(u)}">Approve all waiting (${L.length} entries, ${fh(tot)} h)</button></div>
      <div class="scroll"><table><thead><tr><th>Day</th><th>Time</th><th class="n">Hours</th><th>Where</th><th>Work done</th><th></th></tr></thead><tbody>${L.map((r) => `<tr><td class="mono" style="white-space:nowrap">${esc(longDate(r.date))}</td><td class="mono" style="white-space:nowrap">${esc(fmtT(r.start))} to ${esc(fmtT(r.end))}</td><td class="n mono"><b>${fh(r.hours)}</b></td><td class="what">${esc(whereOf(r))}</td><td class="what">${esc(r.task)}${extraLine(r) ? `<div class="muted" style="font-size:12.5px">${extraLine(r)}</div>` : ""}</td><td><div class="ctrl"><button class="btn sm" data-act="approve" data-id="${esc(r.id)}">Approve</button><button class="btn sm" data-act="return" data-id="${esc(r.id)}">Return</button></div></td></tr>${returningId === r.id ? `<tr class="sub"><td colspan="6"><div class="retin"><input id="ret-note" maxlength="300" value="${esc(returnNote)}" placeholder="What should the student fix?"><button class="btn sm" data-act="return-send" data-id="${esc(r.id)}">Send back</button><button class="btn sm" data-act="return-cancel">Cancel</button></div></td></tr>` : ""}`).join("")}</tbody></table></div>`; }).join("") + `</div>`;
  }
  h += toffCard();
  h += adminCal(all, studs);
  const pend = {}; all.forEach((r) => { if (r.status === "pending") { const o = pend[r.uid] || (pend[r.uid] = { n: 0, h: 0 }); o.n++; o.h += r.hours; } });
  let totA = 0, totP = 0; studs.forEach((u) => { totA += A[u].appr; totP += A[u].pend; });
  h += `<div class="tiles">${studs.map((u) => { const last = A[u].last || all.filter((r) => r.uid === u).map((r) => r.date).sort().pop() || ""; const ago = last ? dayDiff(todayS, last) : null;
    return `<div class="tile" style="--c:${CV(u)}"><div class="who2"><i class="dot"></i>${esc(nameOf(u))}</div><div class="big">${fh(A[u].appr)}<small>h approved</small></div><div class="sub">${A[u].pend > 0 ? `<span class="pill warn">${fh(A[u].pend)} h waiting</span>` : "<span>Nothing waiting</span>"}<span>${A[u].n} entries</span>${capOf(u) ? `<span>Limit ${fh(capOf(u))} h/week</span>` : ""}${capOf(u) && bankLeft(u) > 0 ? `<span class="pill soft">${fh(bankLeft(u))} h extra banked</span>` : ""}${A[u].inn || A[u].out ? `<span class="pill soft">moved: +${fh(A[u].inn)} in, -${fh(A[u].out)} out</span>` : ""}</div><div class="sub">${last ? "Last log " + esc(shortDate(last)) + (ago === 0 ? " (today)" : " (" + ago + " d ago)") : "No entries yet"}${ago !== null && ago >= 3 ? ` <span class="pill warn">No log for ${ago} days</span>` : ""}</div></div>`; }).join("")}
   <div class="tile total"><div class="who2">All students</div><div class="big">${fh(totA)}<small>h approved</small></div><div class="sub"><span>${fh(totP)} h waiting</span></div></div></div>`;
  /* year table */
  const yr = month.slice(0, 4), curM = +month.slice(5) - 1, Y = {}; studs.forEach((u) => (Y[u] = Array(12).fill(0)));
  all.forEach((r) => { if (r.date.slice(0, 4) === yr && Y[r.uid]) Y[r.uid][+r.date.slice(5, 7) - 1] += apprH(r); });
  moves().forEach((t) => { if (!Y[t.uid]) return; if (t.toDate.slice(0, 4) === yr) Y[t.uid][+t.toDate.slice(5, 7) - 1] += t.hours; if (t.fromDate.slice(0, 4) === yr) Y[t.uid][+t.fromDate.slice(5, 7) - 1] -= t.hours; });
  const colT = Array(12).fill(0);
  h += `<div class="card"><div class="tbar"><h3 style="margin:0">Approved hours in ${esc(yr)}</h3><div class="monthnav"><button class="btn sm" id="y-prev" aria-label="Previous year">‹</button><button class="btn sm" id="y-next" aria-label="Next year">›</button></div></div><div class="scroll"><table class="yt"><thead><tr><th>Student</th>${MON.map((m, i) => `<th class="${i === curM ? "cur" : ""}">${m}</th>`).join("")}<th>Total</th></tr></thead><tbody>
   ${studs.map((u) => { let t = 0; return `<tr><td><i class="dot" style="--c:${CV(u)}"></i> ${esc(nameOf(u))}</td>${Y[u].map((v, i) => { t += v; colT[i] += v; return `<td class="mono ${i === curM ? "cur" : ""}">${v ? fh(v) : ""}</td>`; }).join("")}<td class="mono"><b>${fh(t)}</b></td></tr>`; }).join("")}
   </tbody><tfoot><tr><td>All students</td>${colT.map((v, i) => `<td class="mono ${i === curM ? "cur" : ""}">${v ? fh(v) : ""}</td>`).join("")}<td class="mono">${fh(colT.reduce((a, b) => a + b, 0))}</td></tr></tfoot></table></div></div>`;
  /* entries */
  const wkTot = {}; mrows.forEach((r) => { const k = r.uid + "|" + mondayOf(r.date); wkTot[k] = (wkTot[k] || 0) + r.hours; });
  const dayTot = {}; mrows.forEach((r) => { const k = r.uid + "|" + r.date; dayTot[k] = (dayTot[k] || 0) + r.hours; });
  const fr = mrows.filter((r) => (fStudent === "all" || r.uid === fStudent) && (fStatus === "all" || r.status === fStatus)).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  const todo = fr.filter((r) => r.status === "pending").length;
  h += `<div class="card"><div class="tbar"><h3 style="margin:0">Entries</h3><div class="ctrl"><button class="btn" data-act="add-open">${addOpen ? "Close add form" : "Add entry for a student"}</button>${todo ? `<button class="btn" data-act="approve-all">Approve all waiting (${todo})</button>` : ""}<button class="btn" data-act="csv">Download CSV</button></div></div>`;
  if (addOpen) h += addPanel(studs);
  h += fr.length ? `<div class="scroll"><table><thead><tr><th>Date</th><th>Student</th><th>Time</th><th class="n">Hours</th><th>Where</th><th>Work done</th><th>Status</th><th></th></tr></thead><tbody>${fr.map((r) => {
    const del = `<button class="btn sm danger" data-act="delete" data-id="${esc(r.id)}">Delete</button>`;
    const act = r.status === "approved" ? `<div class="ctrl"><button class="btn sm" data-act="unapprove" data-id="${esc(r.id)}">Undo</button>${del}</div>` : `<div class="ctrl"><button class="btn sm" data-act="approve" data-id="${esc(r.id)}">Approve</button>${r.status === "returned" ? "" : `<button class="btn sm" data-act="return" data-id="${esc(r.id)}">Return</button>`}${del}</div>`;
    let row = `<tr><td class="mono" style="white-space:nowrap">${esc(shortDate(r.date))}${capOf(r.uid) && wkTot[r.uid + "|" + mondayOf(r.date)] > capOf(r.uid) + 0.0001 ? ` <span class="pill bad">Over ${fh(capOf(r.uid))} h weekly limit</span>` : ""}${dayTot[r.uid + "|" + r.date] > 10 ? ` <span class="pill warn">${fh(dayTot[r.uid + "|" + r.date])} h that day</span>` : ""}</td><td style="white-space:nowrap"><i class="dot" style="--c:${CV(r.uid)}"></i> ${esc(nameOf(r.uid))}</td><td class="mono muted" style="white-space:nowrap">${esc(fmtT(r.start))} to ${esc(fmtT(r.end))}</td><td class="n mono">${fh(r.hours)}</td><td class="what">${esc(whereOf(r))}</td><td class="what">${esc(r.task)}${extraLine(r) ? `<div class="muted" style="font-size:12.5px">${extraLine(r)}</div>` : ""}</td><td>${pill(r)}${byPill(r)}${r.note && r.status === "returned" ? `<div class="muted" style="font-size:12px;max-width:180px;overflow-wrap:anywhere">${esc(r.note)}</div>` : ""}</td><td>${act}</td></tr>`;
    if (returningId === r.id) row += `<tr class="sub"><td colspan="8"><div class="retin"><input id="ret-note" maxlength="300" value="${esc(returnNote)}" placeholder="What should the student fix?"><button class="btn sm" data-act="return-send" data-id="${esc(r.id)}">Send back</button><button class="btn sm" data-act="return-cancel">Cancel</button></div></td></tr>`;
    return row; }).join("")}</tbody></table></div>` : '<p class="empty">No entries match. Change the month or the filters above.</p>';
  h += `<p class="tfoot-note">Only approved hours count. Approved entries are locked: students cannot edit or delete them. Hours are always calculated from start and end times.</p></div>`;
  $("main").innerHTML = h;
  $("m-prev").onclick = () => { month = shiftMonth(month, -1); render(); }; $("m-next").onclick = () => { month = shiftMonth(month, 1); render(); };
  $("y-prev").onclick = () => { month = shiftMonth(month, -12); render(); }; $("y-next").onclick = () => { month = shiftMonth(month, 12); render(); };
  $("d-student").onchange = (e) => { fStudent = e.target.value; render(); }; $("d-status").onchange = (e) => { fStatus = e.target.value; render(); };
  $("main").oninput = (e) => { const id = e.target.id; if (id === "ret-note") returnNote = e.target.value; if (id === "dec-note") declNote = e.target.value; const m = { "a-uid": "uid", "a-date": "date", "a-start": "start", "a-end": "end", "a-loc": "loc", "a-place": "place", "a-task": "task" }; if (id.startsWith("ax-")) addForm.extra[id.slice(3)] = e.target.value; else if (m[id]) addForm[m[id]] = e.target.value; else if (id === "a-approve") addForm.approve = e.target.checked; };
  $("main").onchange = (e) => { if (e.target.id === "a-approve") addForm.approve = e.target.checked; };
  $("main").onclick = (ev) => dashClick(ev, fr);
}
function addPanel(studs) {
  if (!studs.length) return '<p class="empty">No approved student yet.</p>';
  const f = addForm; if (!f.uid || !studs.includes(f.uid)) f.uid = studs[0]; if (!f.date) f.date = todayS;
  return `<form class="card" id="add-panel" novalidate style="margin-bottom:12px"><h3 style="margin:0">Add an entry for a student</h3>
   <div class="row2"><label>Student<select id="a-uid">${studs.map((u) => `<option value="${esc(u)}"${u === f.uid ? " selected" : ""}>${esc(nameOf(u))}</option>`).join("")}</select></label><label>Date<input id="a-date" type="date" max="${todayS}" value="${esc(f.date)}"></label></div>
   <div class="row2"><label>Start<input id="a-start" type="time" value="${esc(f.start)}"></label><label>End<input id="a-end" type="time" value="${esc(f.end)}"></label></div>
   ${core.loc.on || core.place.on ? `<div class="row2">${core.loc.on ? `<label>${esc(core.loc.label)}<select id="a-loc"><option value="">Choose…</option>${locations.map((l) => `<option${l === f.loc ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` : ""}${core.place.on ? `<label>${esc(core.place.label)}<input id="a-place" maxlength="80" value="${esc(f.place)}"></label>` : ""}</div>` : ""}
   ${fields.map((x) => fieldHtml(x, "ax-", f.extra)).join("")}
   ${core.task.on ? `<label>${esc(core.task.label)}<textarea id="a-task" maxlength="600">${esc(f.task)}</textarea></label>` : ""}
   <label style="flex-direction:row;align-items:center;gap:8px"><input id="a-approve" type="checkbox"${f.approve ? " checked" : ""}> Approve it now</label>
   <div class="err" role="alert">${esc(addErr)}</div><div class="btnrow"><button class="btn primary" type="button" data-act="add-save">Save entry</button><button class="btn" type="button" data-act="add-save-more">Save and add another time</button></div></form>`;
}
let aView = (() => { try { const v = localStorage.getItem("lh-aview"); if (v === "day" || v === "week" || v === "month") return v; } catch (e) {} return "month"; })(), aDay = todayS;
function adminCal(all, studs) {
  const list = fStudent !== "all" && studs.includes(fStudent) ? [fStudent] : studs, rs = all.filter((r) => list.includes(r.uid));
  const mv = toffs().filter((t) => list.includes(t.uid) && t.status !== "declined");
  const sw = `<div class="vsw" role="group" aria-label="Calendar view">${["day", "week", "month"].map((v) => `<button type="button" class="${aView === v ? "on" : ""}" data-cv="${v}" aria-pressed="${aView === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join("")}</div>`;
  const label = aView === "month" ? parseD(aDay).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : aView === "week" ? shortDate(mondayOf(aDay)) + " to " + shortDate(addDays(mondayOf(aDay), 6)) : longDate(aDay);
  const unit = aView === "month" ? "month" : aView === "week" ? "week" : "day";
  const st = (a) => (a.some((r) => r.status === "returned") ? "bad" : a.some((r) => r.status === "pending") ? "warn" : a.length ? "ok" : "");
  const sum = (a) => r2(a.filter((r) => r.status !== "returned").reduce((x, r) => x + r.hours, 0));
  let h = `<div class="card"><div class="mhead"><h3 style="margin:0">Calendar${list.length === 1 ? " · " + esc(nameOf(list[0])) : ""}</h3>${sw}<div class="ctrl"><button class="btn sm" type="button" data-cnav="-1" aria-label="Previous ${unit}">‹</button><span class="mlabel">${esc(label)}</span><button class="btn sm" type="button" data-cnav="1" aria-label="Next ${unit}">›</button><button class="btn sm" type="button" data-cnav="0">Today</button></div></div>`;
  if (!list.length) return h + '<p class="empty">No approved student yet.</p></div>';
  const legend = `<div class="mleg">${list.map((u) => `<span><i class="dot" style="--c:${CV(u)};background:var(--c)"></i>${esc(nameOf(u))}</span>`).join("")}<span class="muted">Dashed = waiting for approval, red = returned</span></div>`;
  if (aView === "month") {
    const first = aDay.slice(0, 7) + "-01", lead = dowOf(first), dim = new Date(+aDay.slice(0, 4), +aDay.slice(5, 7), 0).getDate();
    h += `<div class="mcal">${DOW.map((x) => `<div class="mdow">${x}</div>`).join("")}`;
    for (let k = 0; k < lead; k++) h += '<div class="mday blank"></div>';
    for (let n = 1; n <= dim; n++) {
      const d = aDay.slice(0, 7) + "-" + String(n).padStart(2, "0"), ds = rs.filter((r) => r.date === d);
      const chips = list.map((u) => { const a = ds.filter((r) => r.uid === u); if (!a.length) return ""; const c = st(a); return `<span class="cc ${c}" style="--c:${CV(u)}" title="${esc(nameOf(u))}">${fh(sum(a))}</span>`; }).join("");
      h += `<button type="button" class="mday${d === todayS ? " today" : ""}" data-cgo="${d}" aria-label="${esc(longDate(d))}"><span class="mn">${n}</span><span class="ccs">${chips}</span></button>`;
    }
    h += `</div>${legend}<div class="wfoot"><span>Month total (not returned) <b class="mono">${fh(sum(rs.filter((r) => r.date.startsWith(aDay.slice(0, 7)))))} h</b></span></div>`;
  } else if (aView === "week") {
    const wk = mondayOf(aDay), days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
    h += `<div class="scroll"><table class="wkt"><thead><tr><th>Student</th>${days.map((d, i) => `<th class="n"><button type="button" class="linkb" data-cgo="${d}">${DOW[i]} ${esc(shortDate(d))}</button></th>`).join("")}<th class="n">Week</th></tr></thead><tbody>${list.map((u) => `<tr><td style="white-space:nowrap"><i class="dot" style="--c:${CV(u)};background:var(--c)"></i> ${esc(nameOf(u))}</td>${days.map((d) => { const a = rs.filter((r) => r.uid === u && r.date === d); return `<td class="n mono wc ${st(a)}">${a.length ? fh(sum(a)) : ""}</td>`; }).join("")}<td class="n mono"><b>${fh(sum(rs.filter((r) => r.uid === u && days.includes(r.date))))}</b>${capOf(u) ? ` <span class="muted">/ ${fh(capOf(u))}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>${legend}`;
  } else {
    const ds = rs.filter((r) => r.date === aDay).sort((a, b) => nameOf(a.uid).localeCompare(nameOf(b.uid)) || a.start.localeCompare(b.start)), mvd = mv.filter((t) => t.toDate === aDay || t.fromDate === aDay);
    h += ds.length ? `<div class="scroll"><table><thead><tr><th>Student</th><th>Time</th><th class="n">Hours</th><th>Where</th><th>Work done</th><th>Status</th><th></th></tr></thead><tbody>${ds.map((r) => `<tr><td style="white-space:nowrap"><i class="dot" style="--c:${CV(r.uid)};background:var(--c)"></i> ${esc(nameOf(r.uid))}</td><td class="mono" style="white-space:nowrap">${esc(fmtT(r.start))} – ${esc(fmtT(r.end))}</td><td class="n mono">${fh(r.hours)}</td><td>${esc([r.loc, r.place].filter(Boolean).join(", "))}</td><td>${esc(r.task || "")}</td><td><span class="pill ${r.status === "approved" ? "ok" : r.status === "returned" ? "bad" : "warn"}">${r.status === "approved" ? "Approved" : r.status === "returned" ? "Returned" : "Waiting"}</span></td><td>${r.status === "pending" ? `<button class="btn sm" data-act="approve" data-id="${esc(r.id)}">Approve</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : '<p class="empty">Nobody logged hours on this day.</p>';
    if (mvd.length) h += `<div style="margin-top:10px">${mvd.map((t) => `<div class="muted"><i class="dot" style="--c:${CV(t.uid)};background:var(--c)"></i> ${esc(nameOf(t.uid))}: ${t.toDate === aDay ? `paid day off, +${fh(t.hours)} h moved from ${esc(shortDate(t.fromDate))}` : `${fh(t.hours)} h moved to ${esc(shortDate(t.toDate))}`} (${t.status === "approved" ? "approved" : "waiting"})</div>`).join("")}</div>`;
    h += `<div class="wfoot"><span>Day total (not returned) <b class="mono">${fh(sum(ds))} h</b></span></div>`;
  }
  return h + "</div>";
}
function toffCard() {
  const all = toffs().filter((t) => users[t.uid] && users[t.uid].approved);
  const pend = all.filter((t) => t.status === "pending").sort((a, b) => a.toDate.localeCompare(b.toDate));
  const up = all.filter((t) => t.status === "approved" && t.toDate >= todayS).sort((a, b) => a.toDate.localeCompare(b.toDate)).slice(0, 20);
  if (!pend.length && !up.length) return "";
  const src = (t) => { const b = weekBank(t.uid).find((x) => x.wk === mondayOf(t.fromDate)); return esc(longDate(t.fromDate)) + (b ? `<div class="muted" style="font-size:12.5px">that week: worked ${fh(b.worked)} h, limit ${fh(capOf(t.uid))} h, extra ${fh(b.extra)} h</div>` : ""); };
  let h = `<div class="card"><h3>Moved extra hours</h3>`;
  if (pend.length) h += `<p class="muted" style="margin:4px 0 8px">The student moves extra hours from a day they worked to a day they will be paid for without working. Payroll hours change only after you approve.</p><div class="scroll"><table><thead><tr><th>Student</th><th>Moved from (worked on)</th><th>To (paid day off)</th><th class="n">Hours</th><th>Talked to you?</th><th>Note</th><th></th></tr></thead><tbody>${pend.map((t) => `<tr><td style="white-space:nowrap"><i class="dot" style="--c:${CV(t.uid)}"></i> ${esc(nameOf(t.uid))}</td><td>${src(t)}</td><td class="mono" style="white-space:nowrap">${esc(longDate(t.toDate))}</td><td class="n mono"><b>${fh(t.hours)}</b></td><td>${t.discussed ? '<span class="pill ok">Yes</span>' : '<span class="pill warn">Not discussed</span>'}${t.dnote ? `<div class="muted" style="font-size:12.5px">${esc(t.dnote)}</div>` : ""}</td><td class="what">${esc(t.note)}</td><td><div class="ctrl"><button class="btn sm" data-act="to-approve" data-id="${esc(t.id)}">Approve</button><button class="btn sm" data-act="to-decline" data-id="${esc(t.id)}">Decline</button></div></td></tr>${declId === t.id ? `<tr class="sub"><td colspan="7"><div class="retin"><input id="dec-note" maxlength="300" value="${esc(declNote)}" placeholder="Reason (optional)"><button class="btn sm" data-act="to-decline-send" data-id="${esc(t.id)}">Decline</button><button class="btn sm" data-act="to-decline-cancel">Cancel</button></div></td></tr>` : ""}`).join("")}</tbody></table></div>`;
  if (up.length) h += `<h4 style="margin:16px 0 6px">Approved, coming up</h4><div class="scroll"><table><thead><tr><th>Student</th><th>Paid day off</th><th class="n">Hours</th><th>Moved from</th><th></th></tr></thead><tbody>${up.map((t) => `<tr><td style="white-space:nowrap"><i class="dot" style="--c:${CV(t.uid)}"></i> ${esc(nameOf(t.uid))}</td><td class="mono" style="white-space:nowrap">${esc(longDate(t.toDate))}</td><td class="n mono">${fh(t.hours)}</td><td>${src(t)}</td><td><button class="btn sm" data-act="to-undo" data-id="${esc(t.id)}">Undo</button></td></tr>`).join("")}</tbody></table></div>`;
  return h + "</div>";
}
async function dashClick(ev, fr) {
  const g = ev.target.closest("[data-go]"); if (g) { go(g.dataset.go); return; }
  const cv = ev.target.closest("[data-cv]"); if (cv) { aView = cv.dataset.cv; try { localStorage.setItem("lh-aview", aView); } catch (e) {} render(); return; }
  const cg = ev.target.closest("[data-cgo]"); if (cg) { aDay = cg.dataset.cgo; aView = "day"; render(); return; }
  const cn = ev.target.closest("[data-cnav]"); if (cn) { const n = Number(cn.dataset.cnav); if (n === 0) aDay = todayS; else if (aView === "month") { const [y, m] = aDay.split("-").map(Number); aDay = fmtDate(new Date(y, m - 1 + n, 1)); } else aDay = addDays(aDay, (aView === "week" ? 7 : 1) * n); render(); return; }
  const b = ev.target.closest("[data-act]"); if (!b) return; const act = b.dataset.act, id = b.dataset.id;
  const rs = rows(), find = () => rs.find((x) => x.id === id);
  try {
    if (act.startsWith("to-")) {
      const T = F.doc(db, "timeoff", id);
      if (act === "to-approve") { b.disabled = true; await F.updateDoc(T, { status: "approved", adminNote: "", decidedAt: F.serverTimestamp() }); toast("Time off approved"); }
      else if (act === "to-decline") { declId = id; declNote = ""; render(); const i = $("dec-note"); if (i) i.focus(); }
      else if (act === "to-decline-cancel") { declId = null; declNote = ""; if (document.activeElement) document.activeElement.blur(); render(); }
      else if (act === "to-decline-send") { b.disabled = true; await F.updateDoc(T, { status: "declined", adminNote: declNote.trim().slice(0, 300), decidedAt: F.serverTimestamp() }); declId = null; declNote = ""; if (document.activeElement) document.activeElement.blur(); toast("Request declined"); render(); }
      else if (act === "to-undo") { b.disabled = true; await F.updateDoc(T, { status: "pending", adminNote: "", decidedAt: F.serverTimestamp() }); toast("Moved back to waiting"); }
      return;
    }
    if (act === "csv") { downloadCsv("lab-hours-" + month + ".csv", buildCsv(fr, "Approved hours in " + month, aggregate(rs.filter((r) => r.date.slice(0, 7) === month), month), approvedStudents(), month)); return; }
    if (act === "add-open") { addOpen = !addOpen; addErr = ""; if (document.activeElement) document.activeElement.blur(); render(); return; }
    if (act === "add-save") { await saveAdded(b); return; }
    if (act === "add-save-more") { await saveAdded(b, true); return; }
    if (act === "approve") { const r = find(); if (!r) return; b.disabled = true; await F.updateDoc(F.doc(db, "entries", id), { status: "approved", approvedHours: r.hours, approvedAt: F.serverTimestamp(), note: "" }); toast("Approved"); }
    else if (act === "delete") {
      if (armed !== "d" + id) { armed = "d" + id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; render(); }, 4000); b.textContent = "Tap again to delete"; return; }
      armed = null; clearTimeout(armTimer); b.disabled = true; await F.deleteDoc(F.doc(db, "entries", id)); toast("Entry deleted"); }
    else if (act === "approve-student") {
      const uidS = b.dataset.uid, list = rs.filter((r) => r.uid === uidS && r.status === "pending"); if (!list.length) return; b.disabled = true;
      for (let i = 0; i < list.length; i += 400) { const wb = F.writeBatch(db); list.slice(i, i + 400).forEach((r) => wb.update(F.doc(db, "entries", r.id), { status: "approved", approvedHours: r.hours, approvedAt: F.serverTimestamp(), note: "" })); await wb.commit(); }
      toast("Approved " + list.length + " entries for " + nameOf(uidS)); }
    else if (act === "unapprove") { b.disabled = true; await F.updateDoc(F.doc(db, "entries", id), { status: "pending", approvedHours: 0 }); toast("Approval removed"); }
    else if (act === "return") { returningId = id; returnNote = ""; render(); const i = $("ret-note"); if (i) i.focus(); }
    else if (act === "return-cancel") { returningId = null; returnNote = ""; if (document.activeElement) document.activeElement.blur(); render(); }
    else if (act === "return-send") { const n = returnNote.trim(); if (n.length < 3) { toast("Write a short note so the student knows what to fix."); return; }
      b.disabled = true; await F.updateDoc(F.doc(db, "entries", id), { status: "returned", note: n.slice(0, 300) }); returningId = null; returnNote = ""; if (document.activeElement) document.activeElement.blur(); toast("Sent back to the student"); render(); }
    else if (act === "approve-all") {
      if (armed !== "all") { armed = "all"; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; render(); }, 4000); b.textContent = "Tap again to approve all"; return; }
      armed = null; clearTimeout(armTimer); b.disabled = true; const todo = fr.filter((r) => r.status === "pending");
      for (const r of todo) await F.updateDoc(F.doc(db, "entries", r.id), { status: "approved", approvedHours: r.hours, approvedAt: F.serverTimestamp(), note: "" });
      toast("Approved " + todo.length + " entries");
    }
  } catch (e) { toast(errMsg(e)); render(); }
}
async function saveAdded(btn, more) {
  const f = addForm, m = f.start && f.end ? toMin(f.end) - toMin(f.start) : 0, place = f.place.trim(), task = f.task.trim(); addErr = "";
  if (!f.uid) addErr = "Choose a student."; else if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) addErr = "Pick the date."; else if (f.date > todayS) addErr = "The date can't be in the future.";
  else if (!f.start || !f.end) addErr = "Enter start and end time."; else if (m <= 0) addErr = "End time must be after start time."; else if (m > 720) addErr = "One entry can't be longer than 12 hours.";
  else if (needsLoc() && !f.loc) addErr = "Choose where it was done."; else if (needsPlace() && place.length < 2) addErr = "Fill in \"" + core.place.label + "\"."; else if (needsTask() && task.length < 2) addErr = "Fill in \"" + core.task.label + "\"."; else if (extraErr(f.extra)) addErr = extraErr(f.extra); else addErr = overlapMsg(f.uid, f.date, f.start, f.end, null);
  if (addErr) { if (document.activeElement) document.activeElement.blur(); render(); return; }
  btn.disabled = true;
  const body = { uid: f.uid, date: f.date, start: f.start, end: f.end, hours: r2(m / 60), loc: core.loc.on ? f.loc : "", place: core.place.on ? place : "", task: core.task.on ? task : "", extra: extraBody(f.extra), status: f.approve ? "approved" : "pending", createdAt: F.serverTimestamp(), addedBy: "owner" };
  if (f.approve) { body.approvedHours = r2(m / 60); body.approvedAt = F.serverTimestamp(); }
  try { await F.addDoc(F.collection(db, "entries"), body); toast(f.approve ? "Entry added and approved" : "Entry added, waiting for approval"); const u = f.uid; if (more) { addForm = { ...f, start: "", end: "" }; addOpen = true; addErr = ""; } else { addForm = { uid: u, date: "", start: "", end: "", loc: "", place: "", task: "", approve: true, extra: {} }; addOpen = false; } if (document.activeElement) document.activeElement.blur(); render(); }
  catch (e) { addErr = errMsg(e); btn.disabled = false; render(); }
}

const goHome = () => { if (!me) return; if (view !== "dash") go("dash"); else window.scrollTo({ top: 0, behavior: "smooth" }); };
$("brand").onclick = goHome; $("brand").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); } };
