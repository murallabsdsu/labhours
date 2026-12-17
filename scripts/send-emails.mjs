// Usage: node scripts/send-emails.mjs students|admin|requests   (set DRY_RUN=1 to print instead of sending)
import admin from "firebase-admin";
import { cycleRange, hoursOf, adminEmail, studentEmail, newRequests, requestEmail, r2 } from "./lib.mjs";

const mode = process.argv[2];
if (!["students", "admin", "requests"].includes(mode)) { console.error("Mode must be students, admin or requests"); process.exit(1); }
const SITE = process.env.SITE_URL || "https://murallabsdsu.github.io/labhours/";
const DRY = process.env.DRY_RUN === "1";
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const send = async (to, m) => {
  if (DRY) { console.log("DRY RUN to", to, "|", m.subject); return; }
  const r = await fetch(process.env.MAIL_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ secret: process.env.MAIL_WEBHOOK_SECRET, to, subject: m.subject, html: m.html }), redirect: "follow" });
  const t = await r.text();
  if (!r.ok || !t.startsWith("ok")) throw new Error("Mail webhook failed: " + t.slice(0, 200));
  console.log("sent to", to);
};
const cyc = cycleRange(new Date());
const usersSnap = await db.collection("users").get();
const users = {}; usersSnap.forEach((d) => { const x = d.data(); if (x.approved === true && x.name) users[d.id] = { name: x.name, email: x.email }; });
if (mode === "requests") {
  // Erased accounts: the site leaves a note in "deletions"; remove the login itself so the same email can sign up again.
  for (const d of (await db.collection("deletions").get()).docs) {
    if (DRY) { console.log("dry run: would delete the login for", d.data().email || d.id); continue; }
    try { await admin.auth().deleteUser(d.id); console.log("deleted login", d.data().email || d.id); }
    catch (e) { if (e.code !== "auth/user-not-found") { console.error("could not delete login", d.id, e.message); continue; } }
    await d.ref.delete();
  }
  // Email the supervisor once for each new account request, then mark it so it is never emailed twice.
  const fresh = newRequests(usersSnap.docs.map((d) => ({ id: d.id, data: d.data() })));
  if (!fresh.length) { console.log("no new account requests"); process.exit(0); }
  const m = requestEmail(fresh, SITE);
  let sent = 0;
  for (const a of (await db.collection("admins").get()).docs) { try { const u = await admin.auth().getUser(a.id); if (u.email) { await send(u.email, m); sent++; } } catch (e) { console.error("admin", a.id, e.message); } }
  if (sent && !DRY) for (const r of fresh) await db.collection("users").doc(r.id).update({ notifiedAt: admin.firestore.FieldValue.serverTimestamp() });
  console.log(DRY ? "dry run: would mark " + fresh.length + " request(s) as emailed" : "marked " + fresh.length + " request(s) as emailed");
  process.exit(sent ? 0 : 1);
}
const entries = (await db.collection("entries").get()).docs.map((d) => d.data());

if (mode === "admin") {
  const byUid = {};
  entries.forEach((e) => { if (e.status !== "pending" || !users[e.uid]) return; const h = hoursOf(e); if (!h) return; const o = byUid[e.uid] || (byUid[e.uid] = { name: users[e.uid].name, n: 0, hours: 0, items: [] }); o.n++; o.hours += h; o.items.push({ date: e.date, start: e.start, end: e.end, hours: h, where: [e.loc, e.place].filter(Boolean).join(": "), task: e.task || "" }); });
  Object.values(byUid).forEach((o) => o.items.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)));
  const rows = Object.values(byUid).sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ ...r, hours: r2(r.hours) }));
  const toff = (await db.collection("timeoff").where("status", "==", "pending").get()).docs.map((d) => d.data()).filter((t) => users[t.uid]).map((t) => ({ name: users[t.uid].name, hours: Number(t.hours) || 0, toDate: String(t.toDate || ""), fromDate: String(t.fromDate || t.fromWeek || ""), discussed: t.discussed === true })).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.toDate) && /^\d{4}-\d{2}-\d{2}$/.test(t.fromDate)).sort((a, b) => a.toDate.localeCompare(b.toDate));
  const m = adminEmail(rows, cyc, SITE, toff);
  const admins = await db.collection("admins").get();
  for (const a of admins.docs) { try { const u = await admin.auth().getUser(a.id); if (u.email) await send(u.email, m); } catch (e) { console.error("admin", a.id, e.message); } }
} else {
  for (const [uid, u] of Object.entries(users)) {
    if (!u.email) continue;
    const mine = entries.filter((e) => e.uid === uid && e.date >= cyc.start && e.date <= cyc.end);
    const stat = { n: mine.length, hours: mine.reduce((a, e) => a + hoursOf(e), 0), returned: mine.filter((e) => e.status === "returned").length };
    try { await send(u.email, studentEmail(u.name, stat, cyc, SITE)); } catch (e) { console.error("student", u.email, e.message); }
  }
}
