// =========================================================
// hr.js – HR dashboard.
//   Overview  : numbers, admins to approve, projects at a glance
//   Projects  : sites grouped by project; click a site for details
//   Analytics : charts for any dates / project
// =========================================================
let admins = [], workers = [], sess = [], selected = null, charts = {}, repRows = [], ranAnalytics = false;
const openProj = new Set();
const COLORS = ["#2548E8", "#FFB020", "#14935B", "#D6364B", "#7B4DFF", "#00A3C4", "#E36414", "#6B7A99"];

const projOf = (a) => (a.sites?.project || "").trim() || "Unassigned";
const wk = (site) => workers.filter((x) => x.site_id === site);
const sessOf = (site) => sess.filter((s) => s.site_id === site);
const stat = (list) => ({ ins: list.filter((s) => s.inAt).length, now: list.filter((s) => s.inAt && !s.outAt).length });

function groups() {
  const g = {};
  admins.forEach((a) => (g[projOf(a)] ||= []).push(a));
  return Object.entries(g).sort(([x], [y]) => (x === "Unassigned") - (y === "Unassigned") || x.localeCompare(y));
}

// ---- Load today's data ----
async function load() {
  try {
    const [a, w, rows] = await Promise.all([
      db.from("profiles").select("id,full_name,status,created_at,site_id,sites(name,location,project)").eq("role", "admin").order("created_at", { ascending: false }),
      fetchAll(() => db.from("workers").select("id,site_id,full_name,position,phone,status,created_at").order("id")),
      fetchAll(() => db.from("attendance").select("id,site_id,worker_id,kind,created_at,workers(full_name),profiles(full_name)").gte("created_at", startOfToday()).order("created_at").order("id"))
    ]);
    if (a.error) throw a.error;
    admins = a.data; workers = w; sess = buildSessions(rows);
    render();
  } catch (e) { console.error(e); toast("Could not load data. Did you run update2.sql?"); }
}

function render() { renderOverview(); renderGroups(); renderDetail(); fillProjects(); }

// ---- Tab 1: Overview ----
function renderOverview() {
  const approved = admins.filter((a) => a.status === "approved"), pending = admins.filter((a) => a.status === "pending");
  const s = stat(sess);
  $("stats").innerHTML = [["Projects", groups().length], ["Active sites", approved.length], ["Admins waiting", pending.length],
    ["Approved workers", workers.filter((x) => x.status === "approved").length], ["Signed in today", s.ins], ["On site now", s.now]]
    .map(([l, n]) => `<div class="card stat"><span class="mut">${l}</span><b>${n}</b></div>`).join("");

  $("pending").innerHTML = pending.length
    ? `<table><tr><th>Admin</th><th>Project</th><th>Site</th><th>Location</th><th></th></tr>${pending.map((a) => `
        <tr><td>${esc(a.full_name)}</td><td>${esc(projOf(a))}</td><td>${esc(a.sites?.name)}</td><td>${esc(a.sites?.location)}</td>
        <td><button class="btn sm" data-act="approved" data-id="${a.id}">Approve</button> <button class="btn alt sm" data-act="rejected" data-id="${a.id}">Reject</button></td></tr>`).join("")}</table>`
    : `<div class="empty">No admins are waiting.</div>`;

  $("glance").innerHTML = admins.length
    ? `<table><tr><th>Project</th><th>Sites</th><th>Workers</th><th>Signed in today</th><th>On site now</th></tr>${groups().map(([name, list]) => {
        const ids = list.map((a) => a.site_id), ss = stat(sess.filter((x) => ids.includes(x.site_id)));
        return `<tr><td><b>${esc(name)}</b></td><td>${list.length}</td><td>${workers.filter((w) => ids.includes(w.site_id) && w.status === "approved").length}</td><td>${ss.ins}</td><td>${ss.now}</td></tr>`;
      }).join("")}</table>`
    : `<div class="empty">No admins have registered yet.</div>`;
}

// ---- Tab 2: Projects and sites ----
function renderGroups() {
  $("groups").innerHTML = admins.length ? groups().map(([name, list]) => {
    const ids = list.map((a) => a.site_id), ss = stat(sess.filter((x) => ids.includes(x.site_id)));
    return `<details class="proj" data-p="${esc(name)}" ${openProj.has(name) ? "open" : ""}>
      <summary>${esc(name)} <small>${list.length} site${list.length > 1 ? "s" : ""} · ${ss.ins} signed in today · ${ss.now} on site now</small></summary>
      <div class="scroll"><table><tr><th>Site</th><th>Location</th><th>Admin</th><th>Workers</th><th>Signed in</th><th>On site</th><th>Status</th><th></th></tr>${list.map((a) => {
        const st = stat(sessOf(a.site_id));
        return `<tr class="row" data-site="${a.site_id}"><td><b>${esc(a.sites?.name)}</b></td><td>${esc(a.sites?.location)}</td><td>${esc(a.full_name)}</td>
          <td>${wk(a.site_id).filter((x) => x.status === "approved").length}</td><td>${st.ins}</td><td>${st.now}</td><td>${tag(a.status)}</td>
          <td><button class="btn alt sm" data-edit="${a.site_id}">Change project</button></td></tr>`;
      }).join("")}</table></div></details>`;
  }).join("") : `<div class="card empty">No admins have registered yet.</div>`;
}

function renderDetail() {
  const a = admins.find((x) => x.site_id === selected);
  if (!a) { $("detail").innerHTML = ""; return; }
  const ws = wk(a.site_id), list = sessOf(a.site_id);
  $("detail").innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><h2 style="flex:1">${esc(a.sites?.name)} · ${esc(projOf(a))}</h2><button class="btn alt sm" id="expSite">Export today</button></div>
    <p class="mut" style="margin-top:0">Admin: ${esc(a.full_name)}</p>
    <div class="card scroll"><h3 style="margin-bottom:8px">Today’s sign-ins and sign-outs</h3>${sessionTable(list)}</div>
    <h2>Registered workers</h2>
    <div class="card scroll">${ws.length ? `<table><tr><th>Name</th><th>Position</th><th>Phone</th><th>Status</th></tr>${ws.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.phone)}</td><td>${tag(x.status)}</td></tr>`).join("")}</table>` : `<div class="empty">No workers registered yet.</div>`}</div>`;
  $("expSite").onclick = () => exportCSV(sessionRowsForCSV(list), `${a.sites?.name}-today.csv`);
}

// ---- Clicks ----
document.addEventListener("click", async (e) => {
  const tab = e.target.closest("[data-tab]");
  if (tab) return showTab(tab.dataset.tab);
  const b = e.target.closest("[data-act]");
  if (b) {
    const { error } = await db.from("profiles").update({ status: b.dataset.act }).eq("id", b.dataset.id);
    if (error) toast(error.message); else { toast("Admin " + b.dataset.act); load(); }
    return;
  }
  const ed = e.target.closest("[data-edit]");
  if (ed) {
    const a = admins.find((x) => x.site_id === ed.dataset.edit);
    const v = prompt("Project name for " + (a.sites?.name || "this site") + ":", projOf(a) === "Unassigned" ? "" : projOf(a));
    if (v === null) return;
    const { error } = await db.from("sites").update({ project: v.trim() || null }).eq("id", ed.dataset.edit);
    if (error) toast(error.message); else { toast("Project updated"); load(); }
    return;
  }
  const r = e.target.closest("[data-site]");
  if (r) { selected = r.dataset.site; renderDetail(); $("detail").scrollIntoView({ behavior: "smooth" }); }
});
document.addEventListener("toggle", (e) => {                       // remember which projects are open
  if (e.target.matches("details.proj")) e.target.open ? openProj.add(e.target.dataset.p) : openProj.delete(e.target.dataset.p);
}, true);

function showTab(t) {
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
  ["ov", "pr", "an"].forEach((x) => $("t-" + x).classList.toggle("hide", x !== t));
  if (t === "an" && !ranAnalytics) { ranAnalytics = true; runAnalytics(); }
}

$("expSites").onclick = () => exportCSV(admins.map((a) => ({
  Project: projOf(a), Site: a.sites?.name, Location: a.sites?.location, Admin: a.full_name, Status: a.status,
  Workers: wk(a.site_id).filter((x) => x.status === "approved").length, SignedInToday: stat(sessOf(a.site_id)).ins
})), "tallyhour-overview.csv");
$("out").onclick = signOut;

// =========================================================
// Tab 3: Analytics (charts + summary table)
// =========================================================
$("rt").value = new Date().toLocaleDateString("en-CA");
$("rf").value = new Date(Date.now() - 6 * 86400000).toLocaleDateString("en-CA");

function fillProjects() {
  const cur = $("rp").value;
  $("rp").innerHTML = '<option value="">All projects</option>' + groups().map(([n]) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  $("rp").value = cur;
}

function draw(id, type, labels, data, label, multi) {
  charts[id]?.destroy();
  charts[id] = new Chart($(id), {
    type, data: { labels, datasets: [{ label, data, backgroundColor: multi ? COLORS : COLORS[0], borderColor: type === "line" ? COLORS[0] : "#fff", tension: .3, fill: false }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: type === "doughnut" } }, scales: type === "doughnut" ? {} : { y: { beginAtZero: true } } }
  });
}

async function runAnalytics() {
  Chart.defaults.color = "#33415C";
  try {
    const from = new Date($("rf").value + "T00:00:00"), to = new Date($("rt").value + "T23:59:59");
    const want = $("rp").value, list = admins.filter((a) => !want || projOf(a) === want), ids = list.map((a) => a.site_id);
    const rows = (await fetchAll(() => db.from("attendance").select("id,worker_id,site_id,kind,created_at")
      .gte("created_at", from.toISOString()).lte("created_at", to.toISOString()).order("created_at").order("id"))).filter((r) => ids.includes(r.site_id));
    const ss = buildSessions(rows);

    repRows = list.map((a) => {
      const mine = ss.filter((s) => s.site_id === a.site_id), hrs = mine.reduce((t, s) => t + hoursOf(s), 0), ppl = new Set(mine.map((s) => s.worker_id)).size;
      return { Project: projOf(a), Site: a.sites?.name, Admin: a.full_name, SignIns: mine.filter((s) => s.inAt).length, Workers: ppl, Hours: +hrs.toFixed(1), AvgHoursPerWorker: ppl ? +(hrs / ppl).toFixed(1) : 0 };
    });
    $("rep").innerHTML = repRows.length ? `<table><tr><th>Project</th><th>Site</th><th>Admin</th><th>Sign-ins</th><th>Workers</th><th>Hours</th><th>Avg hrs/worker</th></tr>${repRows.map((r) =>
      `<tr><td>${esc(r.Project)}</td><td>${esc(r.Site)}</td><td>${esc(r.Admin)}</td><td>${r.SignIns}</td><td>${r.Workers}</td><td>${r.Hours}</td><td>${r.AvgHoursPerWorker}</td></tr>`).join("")}</table>` : '<div class="empty">No sites for this selection.</div>';

    draw("c1", "bar", repRows.map((r) => r.Site), repRows.map((r) => r.SignIns), "Sign-ins");
    draw("c2", "bar", repRows.map((r) => r.Site), repRows.map((r) => r.Hours), "Hours");

    const days = {}; for (let d = new Date(from); d <= to && Object.keys(days).length < 92; d = new Date(d.getTime() + 86400000)) days[d.toLocaleDateString("en-CA")] = 0;
    ss.filter((s) => s.inAt).forEach((s) => { const k = s.inAt.toLocaleDateString("en-CA"); if (k in days) days[k]++; });
    draw("c3", "line", Object.keys(days), Object.values(days), "Sign-ins");

    const byProj = {}; repRows.forEach((r) => (byProj[r.Project] = (byProj[r.Project] || 0) + r.Hours));
    draw("c4", "doughnut", Object.keys(byProj), Object.values(byProj).map((v) => +v.toFixed(1)), "Hours", true);
  } catch (e) { console.error(e); toast("Could not build the charts"); }
}
$("run").onclick = runAnalytics;
$("expRep").onclick = () => exportCSV(repRows, `analytics-${$("rf").value}-to-${$("rt").value}.csv`);

// ---- Start, and refresh by itself when anything changes ----
(async () => {
  const p = await requireProfile("hr");
  if (!p) return;
  $("who").textContent = p.full_name;
  load();
  let timer;
  db.channel("hr").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(timer); timer = setTimeout(load, 400); }).subscribe();
})();
