// =========================================================
// config.js – connects every page to your Supabase database.
// Only the PUBLISHABLE key goes here. Never paste the secret key.
// =========================================================
const SUPABASE_URL = "https://rvsoanpsfasvozrhmhzr.supabase.co";
const SUPABASE_KEY = "sb_publishable_gxtdngXqNWHTkWoP8ptv4Q_V29A7xWn";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (id) => document.getElementById(id);

// Makes text safe before it is placed inside HTML
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Small message at the bottom of the screen
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(t.h);
  t.h = setTimeout(() => t.classList.remove("on"), 2500);
}

// Run on every private page: must be logged in with the right role
async function requireProfile(role) {
  const { data: { session } } = await db.auth.getSession();
  if (!session) { location.href = "login.html"; return null; }
  const { data: p } = await db.from("profiles").select("*").eq("id", session.user.id).single();
  if (!p || (role && p.role !== role)) { location.href = "login.html"; return null; }
  return p;
}

async function signOut() { await db.auth.signOut(); location.href = "login.html"; }

// Download rows as a CSV file (opens in Excel)
function exportCSV(rows, filename) {
  if (!rows.length) { toast("Nothing to export"); return; }
  const cols = Object.keys(rows[0]);
  const line = (r) => cols.map((c) => '"' + String(r[c] ?? "").replace(/"/g, '""') + '"').join(",");
  const csv = [cols.join(","), ...rows.map(line)].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = filename;
  a.click();
}

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const tag = (s) => `<span class="tag ${s === "approved" ? "ok" : s === "pending" ? "am" : "no"}">${esc(s)}</span>`;

// Supabase returns max 1000 rows per request – this keeps fetching until done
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
// Turns separate "in" and "out" records into one row per visit:
// Worker | Sign in | Sign out | Hours
// ---------------------------------------------------------
function buildSessions(rows) {
  const sorted = [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const open = {}, out = [];
  const mk = (r, inAt, outAt) => ({ worker_id: r.worker_id, site_id: r.site_id, name: r.workers?.full_name, inAt, outAt, tkIn: inAt ? r.profiles?.full_name : null, tkOut: outAt ? r.profiles?.full_name : null });
  for (const r of sorted) {
    const t = new Date(r.created_at);
    if (r.kind === "in") {
      if (open[r.worker_id]) out.push(open[r.worker_id]);            // earlier visit never signed out
      open[r.worker_id] = mk(r, t, null);
    } else if (open[r.worker_id]) {
      const s = open[r.worker_id]; s.outAt = t; s.tkOut = r.profiles?.full_name; out.push(s); delete open[r.worker_id];
    } else out.push(mk(r, null, t));                                  // sign-out with no sign-in
  }
  Object.values(open).forEach((s) => out.push(s));
  return out.sort((a, b) => (b.inAt || b.outAt) - (a.inAt || a.outAt));
}
const hoursOf = (s) => (s.inAt && s.outAt ? (s.outAt - s.inAt) / 3600000 : 0);
const fmtHrs = (h) => { const m = Math.round(h * 60); return h ? Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m" : "—"; };

function sessionTable(list, showTk = true) {
  if (!list.length) return '<div class="empty">No activity for this day.</div>';
  return `<table><tr><th>Worker</th><th>Date</th><th>Sign in</th><th>Sign out</th><th>Hours</th>${showTk ? "<th>Timekeeper</th>" : ""}</tr>${list.map((s) => `
    <tr><td>${esc(s.name)}</td><td>${(s.inAt || s.outAt).toLocaleDateString()}</td>
    <td>${s.inAt ? timeOf(s.inAt) : "—"}</td>
    <td>${s.outAt ? timeOf(s.outAt) : '<span class="tag am">Still in</span>'}</td>
    <td>${s.inAt && s.outAt ? fmtHrs(hoursOf(s)) : "—"}</td>${showTk ? `<td>${esc(s.tkOut || s.tkIn)}</td>` : ""}</tr>`).join("")}</table>`;
}
const sessionRowsForCSV = (list) => list.map((s) => ({
  Worker: s.name, Date: (s.inAt || s.outAt).toLocaleDateString(), SignIn: s.inAt ? s.inAt.toLocaleTimeString() : "",
  SignOut: s.outAt ? s.outAt.toLocaleTimeString() : "", Hours: s.inAt && s.outAt ? hoursOf(s).toFixed(2) : "", Timekeeper: s.tkOut || s.tkIn || ""
}));
