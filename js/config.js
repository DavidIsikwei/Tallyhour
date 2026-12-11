// config.js – shared by every page: database connection, helpers,
// overtime rules and the attendance table.
// Only the PUBLISHABLE key belongs here. Never paste the secret key.
const SUPABASE_URL = "https://rvsoanpsfasvozrhmhzr.supabase.co";
const SUPABASE_KEY = "sb_publishable_gxtdngXqNWHTkWoP8ptv4Q_V29A7xWn";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(t.h);
  t.h = setTimeout(() => t.classList.remove("on"), 3000);
}

// Every private page calls this first: must be signed in with the right role
async function requireProfile(role) {
  const { data: { session } } = await db.auth.getSession();
  if (!session) { location.href = "login.html"; return null; }
  const { data: p } = await db.from("profiles").select("*").eq("id", session.user.id).single();
  if (!p || (role && p.role !== role)) { location.href = "login.html"; return null; }
  return p;
}
async function signOut() { await db.auth.signOut(); location.href = "login.html"; }

function exportCSV(rows, filename) {
  if (!rows.length) { toast("Nothing to export"); return; }
  const cols = Object.keys(rows[0]);
  const line = (r) => cols.map((c) => '"' + String(r[c] ?? "").replace(/"/g, '""') + '"').join(",");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + [cols.join(","), ...rows.map(line)].join("\n")], { type: "text/csv" }));
  a.download = filename;
  a.click();
}

const timeOf = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const tag = (s) => `<span class="tag ${s === "approved" ? "ok" : s === "pending" ? "am" : "no"}">${esc(s)}</span>`;

// Supabase gives back 1000 rows at a time; this keeps asking until it has them all
async function fetchAll(make) {
  let all = [], from = 0;
  while (true) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw error;
    all = all.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }
  return all;
}

// ---------------------------------------------------------
// OVERTIME RULES – change the numbers here if the company changes them.
// Hours are 24-hour clock. Normal day: 7am to 4pm, break 12 to 1.
// Anyone on site through the break gets that hour as overtime, and
// everything after 4pm is overtime too. From 10pm it is "day and night".
// ---------------------------------------------------------
const PAY_RULES = { start: 7, end: 16, breakStart: 12, breakEnd: 13, nightFrom: 22 };

const overlap = (a, b, c, d) => Math.max(0, (Math.min(b, d) - Math.max(a, c)) / 3600000);

function overtimeOf(s) {
  if (!s.inAt || !s.outAt) return { onSite: 0, regular: 0, ot: 0, night: false };
  const R = PAY_RULES, a = +s.inAt, b = +s.outAt;
  let ot = 0;
  for (let d = new Date(s.inAt.getFullYear(), s.inAt.getMonth(), s.inAt.getDate()); +d <= b; d.setDate(d.getDate() + 1)) {
    const at = (h) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime();
    ot += overlap(a, b, at(R.breakStart), at(R.breakEnd));        // worked through the break
    ot += overlap(a, b, at(R.end), at(24 + R.start));             // after 4pm until 7am next day
  }
  const onSite = (b - a) / 3600000;
  ot = Math.min(ot, onSite);
  const out = s.outAt;
  const night = out.getHours() >= R.nightFrom || out.toDateString() !== s.inAt.toDateString();
  return { onSite, regular: Math.max(0, onSite - ot), ot, night };
}

const fmtHrs = (h) => { const m = Math.round(h * 60); return m ? Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m" : "—"; };

// ---------------------------------------------------------
// Turns the separate "in" and "out" records into one row per visit
// ---------------------------------------------------------
function buildSessions(rows) {
  const sorted = [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const open = {}, out = [];
  const mk = (r, inAt, outAt) => ({
    worker_id: r.worker_id, site_id: r.site_id, name: r.workers?.full_name, staff: r.workers?.staff_number,
    position: r.workers?.position, dept: r.workers?.department, inAt, outAt,
    tk: r.profiles?.full_name
  });
  for (const r of sorted) {
    const t = new Date(r.created_at);
    if (r.kind === "in") {
      if (open[r.worker_id]) out.push(open[r.worker_id]);       // earlier visit was never signed out
      open[r.worker_id] = mk(r, t, null);
    } else if (open[r.worker_id]) {
      const s = open[r.worker_id];
      s.outAt = t; s.tkOut = r.profiles?.full_name;
      out.push(s); delete open[r.worker_id];
    } else out.push(mk(r, null, t));                            // signed out with no sign-in
  }
  Object.values(open).forEach((s) => out.push(s));
  return out.sort((a, b) => (b.inAt || b.outAt) - (a.inAt || a.outAt));
}

// The attendance table used on the admin, HR and timekeeper pages.
// opts.cols = extra columns at the front, opts.tk = show timekeeper column
function sessionTable(list, opts = {}) {
  if (!list.length) return '<div class="empty">No sign-ins or sign-outs for this selection.</div>';
  const cols = opts.cols || [], showTk = opts.tk !== false;
  return `<table><tr>${cols.map((c) => `<th>${c.h}</th>`).join("")}<th>Staff no.</th><th>Worker</th><th>Date</th><th>Sign in</th><th>Sign out</th><th>Hours</th><th>Overtime</th>${showTk ? "<th>Timekeeper</th>" : ""}</tr>${list.map((s) => {
    const p = overtimeOf(s);
    return `<tr>${cols.map((c) => `<td>${c.f(s)}</td>`).join("")}<td>${esc(s.staff)}</td><td>${esc(s.name)}</td><td>${(s.inAt || s.outAt).toLocaleDateString()}</td>
      <td>${s.inAt ? timeOf(s.inAt) : "—"}</td>
      <td>${s.outAt ? timeOf(s.outAt) : '<span class="tag am">Still in</span>'}</td>
      <td>${s.inAt && s.outAt ? fmtHrs(p.onSite) : "—"}</td>
      <td>${p.ot ? fmtHrs(p.ot) + (p.night ? ' <span class="tag no">Day &amp; night</span>' : "") : "—"}</td>
      ${showTk ? `<td>${esc(s.tkOut || s.tk)}</td>` : ""}</tr>`;
  }).join("")}</table>`;
}

// Rows for the Excel/CSV export (payroll friendly: decimal hours)
function csvRows(list, extra = () => ({})) {
  return list.map((s) => {
    const p = overtimeOf(s), d = (s.inAt || s.outAt);
    return {
      ...extra(s), StaffNo: s.staff || "", Name: s.name || "", Position: s.position || "", Department: s.dept || "",
      Date: d.toLocaleDateString(), SignIn: s.inAt ? s.inAt.toLocaleTimeString() : "", SignOut: s.outAt ? s.outAt.toLocaleTimeString() : "",
      TotalHours: s.inAt && s.outAt ? p.onSite.toFixed(2) : "", RegularHours: s.inAt && s.outAt ? p.regular.toFixed(2) : "",
      OvertimeHours: s.inAt && s.outAt ? p.ot.toFixed(2) : "", OvertimeType: p.ot ? (p.night ? "Day and night" : "Overtime") : "",
      Timekeeper: s.tkOut || s.tk || ""
    };
  });
}
const sumOT = (list) => list.reduce((t, s) => t + overtimeOf(s).ot, 0);
