// =========================================================
// hr.js – HR dashboard: sees every admin/site, approves admins,
// opens a site to see its workers and today's sign-ins.
// =========================================================
let admins = [], workers = [], att = [], selected = null;

// ---- Load everything from the database ----
async function load() {
  const [a, w, t] = await Promise.all([
    db.from("profiles").select("id,full_name,status,created_at,site_id,sites(name,location)").eq("role", "admin").order("created_at", { ascending: false }),
    db.from("workers").select("id,site_id,full_name,position,phone,status,created_at"),
    db.from("attendance").select("id,site_id,kind,created_at,workers(full_name),profiles(full_name)").gte("created_at", startOfToday()).order("created_at", { ascending: false })
  ]);
  if (a.error || w.error || t.error) { toast("Could not load data"); console.error(a.error, w.error, t.error); return; }
  admins = a.data; workers = w.data; att = t.data;
  render();
}

// ---- Draw the page ----
const workersOf = (site) => workers.filter((x) => x.site_id === site);
const attOf = (site) => att.filter((x) => x.site_id === site);

function render() {
  const approved = admins.filter((a) => a.status === "approved");
  const pending = admins.filter((a) => a.status === "pending");

  $("stats").innerHTML = [
    ["Active sites", approved.length],
    ["Admins waiting", pending.length],
    ["Approved workers", workers.filter((x) => x.status === "approved").length],
    ["Sign-ins today", att.filter((x) => x.kind === "in").length]
  ].map(([l, n]) => `<div class="card stat"><span class="mut">${l}</span><b>${n}</b></div>`).join("");

  $("pending").innerHTML = pending.length
    ? `<table><tr><th>Admin</th><th>Site</th><th>Location</th><th></th></tr>${pending.map((a) => `
        <tr><td>${esc(a.full_name)}</td><td>${esc(a.sites?.name)}</td><td>${esc(a.sites?.location)}</td>
        <td><button class="btn sm" data-act="approved" data-id="${a.id}">Approve</button>
            <button class="btn alt sm" data-act="rejected" data-id="${a.id}">Reject</button></td></tr>`).join("")}</table>`
    : `<div class="empty">No admins are waiting.</div>`;

  $("sites").innerHTML = admins.length
    ? `<table><tr><th>Site</th><th>Admin</th><th>Workers</th><th>Sign-ins today</th><th>Status</th></tr>${admins.map((a) => `
        <tr class="row" data-site="${a.site_id}"><td>${esc(a.sites?.name)}</td><td>${esc(a.full_name)}</td>
        <td>${workersOf(a.site_id).filter((x) => x.status === "approved").length}</td>
        <td>${attOf(a.site_id).filter((x) => x.kind === "in").length}</td><td>${tag(a.status)}</td></tr>`).join("")}</table>`
    : `<div class="empty">No admins have registered yet.</div>`;

  renderDetail();
}

function renderDetail() {
  const a = admins.find((x) => x.site_id === selected);
  if (!a) { $("detail").innerHTML = ""; return; }
  const ws = workersOf(a.site_id), log = attOf(a.site_id);
  $("detail").innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><h2 style="flex:1">${esc(a.sites?.name)} – ${esc(a.full_name)}</h2>
      <button class="btn alt sm" id="expSite">Export today’s sign-ins</button></div>
    <div class="card scroll"><h3 style="margin-bottom:8px">Today’s sign-ins and sign-outs</h3>
      ${log.length ? `<table><tr><th>Time</th><th>Worker</th><th>Action</th><th>Timekeeper</th></tr>${log.map((r) => `
        <tr><td>${timeOf(r.created_at)}</td><td>${esc(r.workers?.full_name)}</td><td>${r.kind === "in" ? "Signed in" : "Signed out"}</td><td>${esc(r.profiles?.full_name)}</td></tr>`).join("")}</table>`
        : `<div class="empty">No activity yet today.</div>`}</div>
    <h2>Registered workers</h2>
    <div class="card scroll">${ws.length ? `<table><tr><th>Name</th><th>Position</th><th>Phone</th><th>Status</th></tr>${ws.map((x) => `
        <tr><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.phone)}</td><td>${tag(x.status)}</td></tr>`).join("")}</table>`
        : `<div class="empty">No workers registered yet.</div>`}</div>`;
  $("expSite").onclick = () => exportCSV(log.map((r) => ({ Time: new Date(r.created_at).toLocaleString(), Worker: r.workers?.full_name, Action: r.kind, Timekeeper: r.profiles?.full_name })), `${a.sites?.name}-today.csv`);
}

// ---- Clicks: approve/reject, open a site ----
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (b) {
    const { error } = await db.from("profiles").update({ status: b.dataset.act }).eq("id", b.dataset.id);
    if (error) toast(error.message); else { toast("Admin " + b.dataset.act); load(); }
    return;
  }
  const r = e.target.closest("[data-site]");
  if (r) { selected = r.dataset.site; renderDetail(); $("detail").scrollIntoView({ behavior: "smooth" }); }
});

$("expSites").onclick = () => exportCSV(admins.map((a) => ({
  Site: a.sites?.name, Location: a.sites?.location, Admin: a.full_name, Status: a.status,
  Workers: workersOf(a.site_id).filter((x) => x.status === "approved").length,
  SignInsToday: attOf(a.site_id).filter((x) => x.kind === "in").length
})), "tallyhour-overview.csv");

$("out").onclick = signOut;

// ---- Start, and refresh by itself when anything changes ----
(async () => {
  const p = await requireProfile("hr");
  if (!p) return;
  $("who").textContent = p.full_name;
  load();
  let timer;
  db.channel("hr").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(timer); timer = setTimeout(load, 400); }).subscribe();
})();

// =========================================================
// REPORTS – sign-ins, different workers and hours worked per site
// Hours = time between each sign-in and the next sign-out (same day)
// =========================================================
let repRows = [];
const dayStr = (d) => d.toISOString().slice(0, 10);
$("rt").value = dayStr(new Date());
$("rf").value = dayStr(new Date(Date.now() - 6 * 86400000));

$("run").onclick = async () => {
  $("rep").innerHTML = '<div class="empty">Loading…</div>';
  try {
    const rows = await fetchAll(() => db.from("attendance").select("worker_id,site_id,kind,created_at")
      .gte("created_at", new Date($("rf").value + "T00:00:00").toISOString())
      .lte("created_at", new Date($("rt").value + "T23:59:59").toISOString())
      .order("created_at").order("id"));
    const per = {}, open = {};
    rows.forEach((r) => {
      const s = (per[r.site_id] ||= { ins: 0, ms: 0, ppl: new Set() });
      const day = r.created_at.slice(0, 10) + r.worker_id, t = new Date(r.created_at).getTime();
      if (r.kind === "in") { s.ins++; s.ppl.add(r.worker_id); open[day] = t; }
      else if (open[day]) { s.ms += t - open[day]; delete open[day]; }
    });
    repRows = admins.map((a) => {
      const s = per[a.site_id] || { ins: 0, ms: 0, ppl: new Set() };
      const hrs = s.ms / 3600000;
      return { Site: a.sites?.name, Admin: a.full_name, SignIns: s.ins, Workers: s.ppl.size, Hours: hrs.toFixed(1), AvgHoursPerWorker: s.ppl.size ? (hrs / s.ppl.size).toFixed(1) : "0.0" };
    });
    const max = Math.max(1, ...repRows.map((r) => +r.Hours));
    $("rep").innerHTML = repRows.length ? `<table><tr><th>Site</th><th>Admin</th><th>Sign-ins</th><th>Workers</th><th>Hours</th><th>Avg hrs/worker</th><th style="width:22%"></th></tr>${repRows.map((r) => `
      <tr><td>${esc(r.Site)}</td><td>${esc(r.Admin)}</td><td>${r.SignIns}</td><td>${r.Workers}</td><td>${r.Hours}</td><td>${r.AvgHoursPerWorker}</td>
      <td><div class="bar" style="width:${(+r.Hours / max) * 100}%"></div></td></tr>`).join("")}</table>` : '<div class="empty">No sites yet.</div>';
  } catch (e) { console.error(e); $("rep").innerHTML = '<div class="empty">Could not load the report.</div>'; }
};
$("expRep").onclick = () => exportCSV(repRows, `report-${$("rf").value}-to-${$("rt").value}.csv`);
