// hr.js – HR dashboard.
//  Overview    : numbers, admins to approve, today by project
//  Projects    : project cards -> admins in charge, workers, attendance
//  Attendance  : any dates, with overtime, exported for payroll
//  Analytics   : charts
let admins = [], workers = [], todaySess = [], selProj = null, selAdmin = null, projSess = [], attList = [], repRows = [], charts = {}, ranAn = false;
const COLORS = ["#2548E8", "#FFB020", "#14935B", "#D6364B", "#7B4DFF", "#00A3C4", "#E36414", "#6B7A99"];
const dayStr = (d) => d.toLocaleDateString("en-CA");

const projOf = (a) => (a.sites?.project || "").trim() || "Unassigned";
const adminOfSite = (id) => admins.find((a) => a.site_id === id);
const info = (id) => { const a = adminOfSite(id); return { project: a ? projOf(a) : "", admin: a?.full_name || "", site: a?.sites?.name || "" }; };
const hrCols = [{ h: "Project", f: (s) => esc(info(s.site_id).project) }, { h: "Admin", f: (s) => esc(info(s.site_id).admin) }];
const hrExtra = (s) => ({ Project: info(s.site_id).project, Admin: info(s.site_id).admin, WorkSite: info(s.site_id).site });

function groups() {
  const g = {};
  admins.forEach((a) => (g[projOf(a)] ||= []).push(a));
  return Object.entries(g).sort(([x], [y]) => (x === "Unassigned") - (y === "Unassigned") || x.localeCompare(y));
}
const idsOf = (list) => list.map((a) => a.site_id);
const live = (list) => list.filter((s) => s.inAt && !s.outAt).length;

// all attendance between two dates, as visits, for the chosen sites
async function getSessions(from, to, ids) {
  const rows = await fetchAll(() => {
    let q = db.from("attendance").select("id,site_id,worker_id,kind,created_at,workers(full_name,staff_number,position,department),profiles(full_name)")
      .gte("created_at", new Date(from.getTime() - 86400000).toISOString()).lt("created_at", to.toISOString());
    if (ids) q = q.in("site_id", ids);
    return q.order("created_at").order("id");
  });
  const inR = (t) => t && t >= from && t < to;
  return buildSessions(rows).filter((s) => inR(s.inAt) || inR(s.outAt));
}

async function load() {
  try {
    const t0 = new Date(startOfToday()), t1 = new Date(t0.getTime() + 86400000);
    const [a, w, ts] = await Promise.all([
      db.from("profiles").select("id,full_name,staff_number,position,phone,status,created_at,site_id,sites(name,project)").eq("role", "admin").order("created_at", { ascending: false }),
      fetchAll(() => db.from("workers").select("id,site_id,full_name,staff_number,position,department,phone,status").order("full_name")),
      getSessions(t0, t1)
    ]);
    if (a.error) throw a.error;
    admins = a.data; workers = w; todaySess = ts;
    renderOverview(); renderCards(); fillSelects();
    if (selProj) { await loadProjectDay(); renderProject(); }
  } catch (e) { console.error(e); toast("Could not load data. Did you run the latest SQL update?"); }
}

// ---------------- Overview ----------------
function renderOverview() {
  const approved = admins.filter((a) => a.status === "approved"), pending = admins.filter((a) => a.status === "pending");
  $("stats").innerHTML = [["pr", "Projects", groups().length], ["pr", "Admins in charge", approved.length], ["ov", "Admins waiting", pending.length],
    ["at", "Approved workers", workers.filter((x) => x.status === "approved").length], ["at", "Signed in today", todaySess.filter((s) => s.inAt).length],
    ["at", "Signed out today", todaySess.filter((s) => s.outAt).length], ["at", "On site now", live(todaySess)], ["at", "Overtime hours today", +sumOT(todaySess).toFixed(1)]]
    .map(([go, l, n]) => `<button class="card stat" data-go="${go}"><span class="mut">${l}</span><b>${n}</b><span class="more">View ›</span></button>`).join("");

  $("pending").innerHTML = pending.length
    ? `<table><tr><th>Staff no.</th><th>Admin</th><th>Phone</th><th>Project</th><th>Work site</th><th></th></tr>${pending.map((a) => `
        <tr><td>${esc(a.staff_number)}</td><td>${esc(a.full_name)}</td><td>${esc(a.phone)}</td><td>${esc(projOf(a))}</td><td>${esc(a.sites?.name)}</td>
        <td><button class="btn sm" data-act="approved" data-id="${a.id}">Approve</button> <button class="btn alt sm" data-act="rejected" data-id="${a.id}">Reject</button></td></tr>`).join("")}</table>`
    : '<div class="empty">No admins are waiting.</div>';

  $("glance").innerHTML = admins.length
    ? `<table><tr><th>Project</th><th>Admins</th><th>Workers</th><th>Signed in</th><th>Signed out</th><th>On site</th><th>Overtime</th></tr>${groups().map(([name, list]) => {
        const ids = idsOf(list), ss = todaySess.filter((s) => ids.includes(s.site_id));
        return `<tr><td><button class="linkbtn" data-proj="${esc(name)}">${esc(name)} ›</button></td><td>${list.length}</td>
          <td>${workers.filter((w) => ids.includes(w.site_id) && w.status === "approved").length}</td><td>${ss.filter((s) => s.inAt).length}</td>
          <td>${ss.filter((s) => s.outAt).length}</td><td>${live(ss)}</td><td>${fmtHrs(sumOT(ss))}</td></tr>`;
      }).join("")}</table>`
    : '<div class="empty">No admins have registered yet.</div>';
}

// ---------------- Projects ----------------
function renderCards() {
  $("cards").innerHTML = admins.length ? groups().map(([name, list]) => {
    const ids = idsOf(list), ss = todaySess.filter((s) => ids.includes(s.site_id));
    return `<button class="pcard" data-proj="${esc(name)}">
      <h3>${esc(name)}</h3><div class="sub">${list.length} admin${list.length > 1 ? "s" : ""} in charge</div>
      <div class="nums"><div><b>${workers.filter((w) => ids.includes(w.site_id) && w.status === "approved").length}</b><span>Workers</span></div>
        <div><b>${ss.filter((s) => s.inAt).length}</b><span>Signed in today</span></div>
        <div><b>${live(ss)}</b><span>On site now</span></div><div><b>${fmtHrs(sumOT(ss))}</b><span>Overtime today</span></div></div>
      <span class="go">View project ›</span></button>`;
  }).join("") : '<div class="card empty">No admins have registered yet.</div>';
}

async function loadProjectDay() {
  const list = admins.filter((a) => projOf(a) === selProj), d0 = new Date($("pday")?.value ? $("pday").value + "T00:00:00" : startOfToday());
  projSess = await getSessions(d0, new Date(d0.getTime() + 86400000), idsOf(list));
}

function renderProject() {
  $("plist").classList.toggle("hide", !!selProj); $("pview").classList.toggle("hide", !selProj);
  if (!selProj) return;
  const list = admins.filter((a) => projOf(a) === selProj), chosen = selAdmin ? list.filter((a) => a.id === selAdmin) : list, ids = idsOf(chosen);
  const ss = projSess.filter((s) => ids.includes(s.site_id)), ws = workers.filter((w) => ids.includes(w.site_id));
  const day = $("pday")?.value || dayStr(new Date()), one = selAdmin ? list.find((a) => a.id === selAdmin) : null;
  $("pview").innerHTML = `
    <button class="back" data-back="1">‹ Back to all projects</button>
    <h2 style="margin-top:0">${esc(selProj)}</h2>
    <p class="mut" style="margin-top:0">Admins in charge of this project. Tap one to see only their workers.</p>
    <div class="chips"><button class="chip" data-admin="" aria-pressed="${!selAdmin}"><b>All admins</b><span>${list.length} in charge</span></button>
      ${list.map((a) => `<button class="chip" data-admin="${a.id}" aria-pressed="${selAdmin === a.id}"><b>${esc(a.full_name)}</b><span>Work site: ${esc(a.sites?.name)}${a.status !== "approved" ? " · " + esc(a.status) : ""}</span></button>`).join("")}</div>
    ${one ? `<div class="card" style="margin-top:12px"><b>${esc(one.full_name)}</b> · Staff no. ${esc(one.staff_number)} · ${esc(one.position)} · ${esc(one.phone)}
      <div class="qbtn" style="margin-top:10px"><button class="btn alt sm" data-edit="${one.site_id}">Move to another project</button></div></div>` : ""}
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><h2 style="flex:1">Sign-ins and sign-outs</h2>
      <input id="pday" type="date" value="${day}" style="width:auto"><button class="btn alt sm" id="pexp">Export for payroll</button></div>
    <div class="sum"><div><b>${ss.filter((s) => s.inAt).length}</b><span>Signed in</span></div><div><b>${ss.filter((s) => s.outAt).length}</b><span>Signed out</span></div>
      <div><b>${live(ss)}</b><span>On site now</span></div><div><b>${fmtHrs(sumOT(ss))}</b><span>Overtime</span></div></div>
    <div class="card scroll">${sessionTable(ss, { cols: [hrCols[1]] })}</div>
    <h2>Workers (${ws.length})</h2>
    <div class="card scroll">${ws.length ? `<table><tr><th>Staff no.</th><th>Name</th><th>Position</th><th>Department</th><th>Phone</th><th>Admin</th><th>Status</th></tr>${ws.map((x) => `
      <tr><td>${esc(x.staff_number)}</td><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.department)}</td><td>${esc(x.phone)}</td><td>${esc(info(x.site_id).admin)}</td><td>${tag(x.status)}</td></tr>`).join("")}</table>` : '<div class="empty">No workers registered yet.</div>'}</div>`;
  $("pday").onchange = async () => { await loadProjectDay(); renderProject(); };
  $("pexp").onclick = () => exportCSV(csvRows(ss, hrExtra), `${selProj}-${$("pday").value}.csv`);
}

// ---------------- Attendance and payroll ----------------
function fillSelects() {
  const names = groups().map(([n]) => n), opt = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
  ["ap", "rp"].forEach((id) => { const cur = $(id).value; $(id).innerHTML = opt("", "All projects") + names.map((n) => opt(n, n)).join(""); $(id).value = names.includes(cur) ? cur : ""; });
  fillAdmins();
}
function fillAdmins() {
  const p = $("ap").value, cur = $("aa").value;
  const list = admins.filter((a) => !p || projOf(a) === p);
  $("aa").innerHTML = '<option value="">All admins</option>' + list.map((a) => `<option value="${a.id}">${esc(a.full_name)} (${esc(a.sites?.name)})</option>`).join("");
  $("aa").value = list.some((a) => a.id === cur) ? cur : "";
}
$("ap").onchange = fillAdmins;

function setRange(kind) {
  const n = new Date(); let f, t = n;
  if (kind === "week") f = new Date(n.getTime() - 6 * 86400000);
  else if (kind === "month") f = new Date(n.getFullYear(), n.getMonth(), 1);
  else { f = new Date(n.getFullYear(), n.getMonth() - 1, 1); t = new Date(n.getFullYear(), n.getMonth(), 0); }
  $("af").value = dayStr(f); $("atd").value = dayStr(t);
}
setRange("week");
$("rt").value = dayStr(new Date()); $("rf").value = dayStr(new Date(Date.now() - 6 * 86400000));

$("arun").onclick = async () => {
  $("atable").innerHTML = '<div class="empty">Loading…</div>';
  try {
    const p = $("ap").value, a = $("aa").value;
    const list = admins.filter((x) => (!p || projOf(x) === p) && (!a || x.id === a));
    const from = new Date($("af").value + "T00:00:00"), to = new Date(new Date($("atd").value + "T00:00:00").getTime() + 86400000);
    attList = await getSessions(from, to, idsOf(list));
    const done = attList.filter((s) => s.inAt && s.outAt), tot = done.reduce((t, s) => t + overtimeOf(s).onSite, 0), ot = sumOT(done);
    $("asum").innerHTML = [[new Set(attList.map((s) => s.worker_id)).size, "Workers"], [attList.filter((s) => s.inAt).length, "Sign-ins"], [attList.filter((s) => s.outAt).length, "Sign-outs"],
      [fmtHrs(tot - ot), "Regular hours"], [fmtHrs(ot), "Overtime hours"], [done.filter((s) => overtimeOf(s).night).length, "Day and night visits"]]
      .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join("");
    $("atable").innerHTML = sessionTable(attList.slice(0, 300), { cols: hrCols }) + (attList.length > 300 ? `<p class="mut">Showing the latest 300 of ${attList.length}. The export has all of them.</p>` : "");
  } catch (e) { console.error(e); $("atable").innerHTML = '<div class="empty">Could not load attendance.</div>'; }
};
$("aexp").onclick = () => exportCSV(csvRows(attList, hrExtra), `payroll-${$("af").value}-to-${$("atd").value}.csv`);

// ---------------- Analytics ----------------
function draw(id, type, labels, datasets, stack) {
  charts[id]?.destroy();
  charts[id] = new Chart($(id), { type, data: { labels, datasets }, options: { responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: datasets.length > 1 || type === "doughnut" } },
    scales: type === "doughnut" ? {} : { x: { stacked: !!stack }, y: { beginAtZero: true, stacked: !!stack } } } });
}
const ds = (label, data, color, line) => ({ label, data, backgroundColor: color, borderColor: line ? color : "#fff", tension: 0.3 });

async function runAnalytics() {
  Chart.defaults.color = "#33415C";
  try {
    const from = new Date($("rf").value + "T00:00:00"), to = new Date(new Date($("rt").value + "T00:00:00").getTime() + 86400000);
    const want = $("rp").value, list = admins.filter((a) => !want || projOf(a) === want);
    const ss = await getSessions(from, to, idsOf(list));
    repRows = list.map((a) => {
      const mine = ss.filter((s) => s.site_id === a.site_id && s.inAt && s.outAt), ot = sumOT(mine), tot = mine.reduce((t, s) => t + overtimeOf(s).onSite, 0);
      return { Project: projOf(a), Admin: a.full_name, WorkSite: a.sites?.name, SignIns: ss.filter((s) => s.site_id === a.site_id && s.inAt).length,
        Workers: new Set(ss.filter((s) => s.site_id === a.site_id).map((s) => s.worker_id)).size, RegularHours: +(tot - ot).toFixed(1), OvertimeHours: +ot.toFixed(1), TotalHours: +tot.toFixed(1) };
    });
    $("rep").innerHTML = repRows.length ? `<table><tr><th>Project</th><th>Admin</th><th>Work site</th><th>Sign-ins</th><th>Workers</th><th>Regular hrs</th><th>Overtime hrs</th><th>Total hrs</th></tr>${repRows.map((r) =>
      `<tr><td>${esc(r.Project)}</td><td>${esc(r.Admin)}</td><td>${esc(r.WorkSite)}</td><td>${r.SignIns}</td><td>${r.Workers}</td><td>${r.RegularHours}</td><td>${r.OvertimeHours}</td><td>${r.TotalHours}</td></tr>`).join("")}</table>` : '<div class="empty">Nothing to show.</div>';

    const byP = {}; repRows.forEach((r) => { const p = (byP[r.Project] ||= { ins: 0, reg: 0, ot: 0 }); p.ins += r.SignIns; p.reg += r.RegularHours; p.ot += r.OvertimeHours; });
    const names = Object.keys(byP), r1 = (v) => +v.toFixed(1);
    draw("c1", "bar", names, [ds("Sign-ins", names.map((n) => byP[n].ins), COLORS[0])]);
    draw("c2", "bar", names, [ds("Regular hours", names.map((n) => r1(byP[n].reg)), COLORS[0]), ds("Overtime hours", names.map((n) => r1(byP[n].ot)), COLORS[1])], true);
    const days = {};
    for (let d = new Date(from); d < to && Object.keys(days).length < 92; d = new Date(d.getTime() + 86400000)) days[dayStr(d)] = 0;
    ss.filter((s) => s.inAt).forEach((s) => { const k = dayStr(s.inAt); if (k in days) days[k]++; });
    draw("c3", "line", Object.keys(days), [ds("Sign-ins", Object.values(days), COLORS[0], true)]);
    draw("c4", "doughnut", names, [{ data: names.map((n) => r1(byP[n].ot)), backgroundColor: COLORS }]);
  } catch (e) { console.error(e); toast("Could not build the charts"); }
}
$("run").onclick = runAnalytics;
$("expRep").onclick = () => exportCSV(repRows, `analytics-${$("rf").value}-to-${$("rt").value}.csv`);

// ---------------- Clicks ----------------
function showTab(t) {
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
  ["ov", "pr", "at", "an"].forEach((x) => $("t-" + x).classList.toggle("hide", x !== t));
  if (t === "pr" && !selProj) renderProject();
  if (t === "an" && !ranAn) { ranAn = true; runAnalytics(); }
  window.scrollTo({ top: 0 });
}

document.addEventListener("click", async (e) => {
  const q = (s) => e.target.closest(s);
  if (q("[data-tab]")) return showTab(q("[data-tab]").dataset.tab);
  if (q("[data-go]")) return showTab(q("[data-go]").dataset.go);
  if (q("[data-range]")) { setRange(q("[data-range]").dataset.range); return $("arun").click(); }
  if (q("[data-proj]")) { selProj = q("[data-proj]").dataset.proj; selAdmin = null; showTab("pr"); await loadProjectDay(); renderProject(); return; }
  if (q("[data-back]")) { selProj = null; selAdmin = null; renderProject(); return; }
  if (q("[data-admin]") || q("[data-admin='']")) { selAdmin = q("[data-admin]").dataset.admin || null; return renderProject(); }
  const act = q("[data-act]");
  if (act) {
    const { error } = await db.from("profiles").update({ status: act.dataset.act }).eq("id", act.dataset.id);
    if (error) toast(error.message); else { toast("Admin " + act.dataset.act); load(); }
    return;
  }
  const ed = q("[data-edit]");
  if (ed) {
    const a = adminOfSite(ed.dataset.edit), v = prompt("Move " + a.full_name + " to which project? Type the project name:", projOf(a) === "Unassigned" ? "" : projOf(a));
    if (v === null || !v.trim()) return;
    const { error } = await db.from("sites").update({ project: v.trim() }).eq("id", ed.dataset.edit);
    if (error) toast(error.message); else { toast("Moved to " + v.trim()); selProj = v.trim(); load(); }
  }
});
$("out").onclick = signOut;

(async () => {
  const p = await requireProfile("hr");
  if (!p) return;
  $("who").textContent = p.full_name;
  load();
  let timer;
  db.channel("hr").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(timer); timer = setTimeout(load, 500); }).subscribe();
})();
