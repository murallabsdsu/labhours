// Pure helpers for the monthly emails (no network, easy to test).
export const CYCLE_END_DAY = 22;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const r2 = (n) => Math.round(n * 100) / 100;
const toMin = (t) => { const p = String(t).split(":").map(Number); return p[0] * 60 + p[1]; };
export function hoursOf(e) {
  if (!e || !/^\d{2}:\d{2}$/.test(e.start || "") || !/^\d{2}:\d{2}$/.test(e.end || "")) return 0;
  const m = toMin(e.end) - toMin(e.start); return m > 0 && m <= 720 ? r2(m / 60) : 0;
}
/** Cycle = the 23rd of the previous month through the 22nd of the month the cycle ends in. */
export function cycleRange(now = new Date()) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
  const endMonth = d <= CYCLE_END_DAY ? m : m + 1;
  const end = new Date(Date.UTC(y, endMonth, CYCLE_END_DAY)), start = new Date(Date.UTC(y, endMonth - 1, CYCLE_END_DAY + 1));
  return { start: ymd(start), end: ymd(end), endLabel: end.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) };
}
const wrap = (title, body, site, btn) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;color:#171614"><div style="border-top:4px solid #ee5935;background:#1b5fb5;color:#fff;padding:10px 14px;font-weight:bold;letter-spacing:.5px">Mural Lab &middot; Lab Hours Log</div><h2 style="margin:16px 0 12px">${esc(title)}</h2>${body}<p style="margin:20px 0"><a href="${esc(site)}" style="background:#524639;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${esc(btn)}</a></p><p style="color:#777;font-size:12px">Sent automatically by the Mural Lab Hours Log, South Dakota State University.</p></div>`;
/** rows: [{name, n, hours, items}] of students with entries waiting; toff: [{name, hours, toDate, fromWeek, discussed}] time-off requests waiting */
export function adminEmail(rows, cyc, site, toff = []) {
  const total = r2(rows.reduce((a, r) => a + r.hours, 0));
  if (!rows.length && !toff.length) return { subject: `Mural Lab | Lab hours: nothing waiting (cycle ending ${cyc.endLabel})`, html: wrap("Nothing waiting for approval", "<p>Every logged entry is already approved.</p>", site, "Open the log") };
  const t12 = (t) => { const [h, m] = String(t).split(":").map(Number); return (h % 12 || 12) + ":" + String(m).padStart(2, "0") + " " + (h < 12 ? "AM" : "PM"); };
  const dl = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const tr = rows.map((r) => `<tr><td colspan="3" style="padding:14px 0 4px;border-bottom:2px solid #1b5fb5"><b>${esc(r.name)}</b> <span style="color:#777">${r.n} entr${r.n === 1 ? "y" : "ies"}, <b>${r2(r.hours)} h</b></span></td></tr>` + (r.items || []).map((i) => `<tr><td style="padding:5px 12px 5px 0;white-space:nowrap;vertical-align:top">${esc(dl(i.date))}<br><span style="color:#777;font-size:12px">${esc(t12(i.start))} to ${esc(t12(i.end))}</span></td><td style="padding:5px 12px;text-align:right;vertical-align:top;white-space:nowrap"><b>${r2(i.hours)} h</b></td><td style="padding:5px 0;vertical-align:top;font-size:13px">${esc(i.where || "")}${i.where && i.task ? " &middot; " : ""}${esc(i.task)}</td></tr>`).join("")).join("");
  const tt = toff.length ? `<h3 style="margin:20px 0 6px">Time-off requests waiting (${toff.length})</h3><ul style="padding-left:18px">${toff.map((t) => `<li style="margin:4px 0"><b>${esc(t.name)}</b>: ${r2(t.hours)} h off on ${esc(dl(t.toDate))}, using extra hours from the week of ${esc(dl(t.fromWeek))}. ${t.discussed ? "Says they talked to you." : "Not discussed."}</li>`).join("")}</ul>` : "";
  const subject = rows.length ? `Mural Lab | Lab hours ready to approve: ${rows.length} student${rows.length > 1 ? "s" : ""}, ${total} h${toff.length ? " + " + toff.length + " time-off request" + (toff.length > 1 ? "s" : "") : ""} (cycle ending ${cyc.endLabel})` : `Mural Lab | ${toff.length} time-off request${toff.length > 1 ? "s" : ""} waiting for approval`;
  return { subject, html: wrap(rows.length ? "Hours are ready for your approval" : "Time off is waiting for your approval", (rows.length ? `<p>These entries are waiting. On the Dashboard, each student has one button: <b>Approve all waiting</b>.</p><table style="border-collapse:collapse;width:100%">${tr}</table>` : "") + tt, site, "Review and approve") };
}
export function studentEmail(name, stat, cyc, site) {
  const ret = stat.returned ? `<p style="color:#9a3a2a"><b>${stat.returned} entr${stat.returned > 1 ? "ies were" : "y was"} returned to you.</b> Please fix and resubmit.</p>` : "";
  return { subject: `Mural Lab | Please update your lab hours by ${cyc.endLabel}`,
    html: wrap(`Hi ${name}, time to update your lab hours`, `<p>The hours cycle ends on <b>${esc(cyc.endLabel)}</b>. So far this cycle you have logged <b>${r2(stat.hours)} h</b> in ${stat.n} entr${stat.n === 1 ? "y" : "ies"}.</p>${ret}<p>Please add any missing days before then so your hours can be approved.</p>`, site, "Open the log") };
}

/** Users waiting for approval that the supervisor has not been emailed about yet. docs: [{id, data}] */
export function newRequests(docs) {
  return docs.filter((d) => d.data && d.data.approved !== true && d.data.denied !== true && !d.data.notifiedAt && !d.data.name && d.data.email)
    .map((d) => ({ id: d.id, name: String(d.data.requestedName || "").slice(0, 40) || "(no name)", email: String(d.data.email).slice(0, 120) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function requestEmail(list, site) {
  const rows = list.map((r) => `<tr><td style="padding:6px 16px 6px 0"><b>${esc(r.name)}</b></td><td style="padding:6px 0">${esc(r.email)}</td></tr>`).join("");
  return { subject: list.length === 1 ? `Mural Lab | Account request waiting: ${list[0].name}` : `Mural Lab | ${list.length} account requests waiting`,
    html: wrap(list.length === 1 ? "Someone asked for an account" : `${list.length} people asked for an account`, `<p>Open the <b>Accounts</b> tab, check that the email address is theirs, type the name to use, and click <b>Approve</b>.</p><table style="border-collapse:collapse">${rows}</table>`, site, "Open the log") };
}
