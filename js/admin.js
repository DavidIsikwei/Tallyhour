// admin.js – the admin's dashboard for one project: share links, approve
// timekeepers and workers, see sign-ins, sign-outs and overtime (live).
let me, site, workers = [], sessions = [], tks = [], drillKind = null;
$("day").value = new Date().toLocaleDateString("en-CA");

async function load() {
  try {
    const d0 = new Date($("day").value + "T00:00:00"), d1 = new Date(d0.getTime() + 86400000);
    const [w, rows, k] = await Promise.all([
      db.from("workers").select("id,full_name,staff_number,position,department,phone,status,created_at").eq("site_id", me.site_id).order("full_name"),
      fetchAll(() => db.from("attendance").select("id,site_id,worker_id,kind,created_at,workers(full_name,staff_number,position,department),profiles(full_name)").eq("site_id", me.site_id)
        .gte("created_at", new Date(d0.getTime() - 86400000).toISOString()).lt("created_at", d1.toISOString()).order("created_at").order("id")),
      db.from("profiles").select("id,full_name,staff_number,position,phone,status").eq("site_id", me.site_id).eq("role", "timekeeper")
    ]);
    if (w.error || k.error) throw (w.error || k.error);
    workers = w.data; tks = k.data;
    const inDay = (t) => t && t >= d0 && t < d1;        // the day before is loaded for night shifts
    sessions = buildSessions(rows).filter((s) => inDay(s.inAt) || inDay(s.outAt));
    render();
  } catch (e) { console.error(e); toast("Could not load data. Did you run the latest SQL update?"); }
}

const actions = (table, id, status) => status === "pending"
  ? `<button class="btn sm" data-t="${table}" data-act="approved" data-id="${id}">Approve</button> <button class="btn alt sm" data-t="${table}" data-act="rejected" data-id="${id}">Reject</button>`
  : status === "approved" ? `<button class="btn alt sm" data-t="${table}" data-act="rejected" data-id="${id}">Disable</button>`
  : `<button class="btn alt sm" data-t="${table}" data-act="approved" data-id="${id}">Enable</button>`;

const workerTable = (list, withActions) => list.length
  ? `<table><tr><th>Staff no.</th><th>Name</th><th>Position</th><th>Department</th><th>Phone</th>${withActions ? "<th></th>" : "<th>Status</th>"}</tr>${list.map((x) => `
      <tr><td>${esc(x.staff_number)}</td><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.department)}</td><td>${esc(x.phone)}</td>
      <td>${withActions ? actions("workers", x.id, x.status) : tag(x.status)}</td></tr>`).join("")}</table>`
  : '<div class="empty">Nobody here yet.</div>';

const tkTable = () => tks.length
  ? `<table><tr><th>Staff no.</th><th>Name</th><th>Position</th><th>Phone</th><th>Status</th><th></th></tr>${tks.map((x) => `
      <tr><td>${esc(x.staff_number)}</td><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.phone)}</td><td>${tag(x.status)}</td><td>${actions("profiles", x.id, x.status)}</td></tr>`).join("")}</table>`
  : '<div class="empty">No timekeepers yet. Send them the timekeeper sign-up link.</div>';

function render() {
  const ok = workers.filter((x) => x.status === "approved"), wait = workers.filter((x) => x.status === "pending");
  const stats = [
    ["workers", "Approved workers", ok.length], ["pending", "Waiting approval", wait.length],
    ["in", "Signed in", sessions.filter((s) => s.inAt).length], ["out", "Signed out", sessions.filter((s) => s.outAt).length],
    ["now", "On site now", sessions.filter((s) => s.inAt && !s.outAt).length], ["ot", "Overtime hours", +sumOT(sessions).toFixed(1)],
    ["tk", "Timekeepers", tks.filter((x) => x.status === "approved").length]
  ];
  $("stats").innerHTML = stats.map(([k, l, n]) => `<button class="card stat" data-drill="${k}"><span class="mut">${l}</span><b>${n}</b><span class="more">View ›</span></button>`).join("");
  $("tks").innerHTML = tkTable();
  $("pending").innerHTML = wait.length ? workerTable(wait, true) : '<div class="empty">No one is waiting.</div>';
  $("log").innerHTML = sessionTable(sessions);
  renderDrill();
}

function renderDrill() {
  const box = $("drill");
  if (!drillKind) { box.classList.add("hide"); return; }
  const ok = workers.filter((x) => x.status === "approved");
  const views = {
    workers: ["All approved workers", workerTable(ok, true)],
    pending: ["Workers waiting for approval", workerTable(workers.filter((x) => x.status === "pending"), true)],
    in: ["Signed in", sessionTable(sessions.filter((s) => s.inAt))],
    out: ["Signed out", sessionTable(sessions.filter((s) => s.outAt))],
    now: ["On site now", sessionTable(sessions.filter((s) => s.inAt && !s.outAt))],
    ot: ["Workers with overtime", sessionTable(sessions.filter((s) => overtimeOf(s).ot > 0))],
    tk: ["Timekeepers", tkTable()]
  };
  const [title, html] = views[drillKind];
  box.innerHTML = `<div style="display:flex;align-items:center;gap:12px"><h3 style="flex:1;font-size:20px">${title}</h3><button class="btn alt sm" id="closeDrill">Close</button></div><div class="scroll" style="margin-top:8px">${html}</div>`;
  box.classList.remove("hide");
}

document.addEventListener("click", async (e) => {
  const d = e.target.closest("[data-drill]");
  if (d) { drillKind = d.dataset.drill; renderDrill(); $("drill").scrollIntoView({ behavior: "smooth", block: "nearest" }); return; }
  if (e.target.id === "closeDrill") { drillKind = null; renderDrill(); return; }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { error } = await db.from(b.dataset.t).update({ status: b.dataset.act }).eq("id", b.dataset.id);
  if (error) toast(error.message); else { toast("Updated"); load(); }
});

const copyFrom = (id) => () => { $(id).select(); navigator.clipboard?.writeText($(id).value); toast("Link copied"); };
$("copy").onclick = copyFrom("link");
$("copy2").onclick = copyFrom("tklink");
$("day").onchange = load;
$("expLog").onclick = () => exportCSV(csvRows(sessions), `attendance-${$("day").value}.csv`);
$("out").onclick = signOut;

(async () => {
  me = await requireProfile("admin");
  if (!me) return;
  $("who").textContent = me.full_name;
  const { data: s } = await db.from("sites").select("*").eq("id", me.site_id).single();
  site = s; $("site").textContent = s?.project || s?.name || "Tallyhour";
  $("sub").textContent = "Work site: " + (s?.name || "");
  if (me.status !== "approved") {
    $("waiting").classList.remove("hide");
    $("waiting").innerHTML = me.status === "pending"
      ? "<h2>Waiting for HR approval</h2><p class='mut'>Refresh this page once you’re approved.</p>"
      : "<h2>Registration not approved</h2><p class='mut'>Please contact HR.</p>";
    return;
  }
  $("main").classList.remove("hide");
  $("link").value = new URL("register.html?code=" + s.register_code, location.href).href;
  $("tklink").value = new URL("login.html?code=" + s.register_code, location.href).href;
  load();
  let timer;
  db.channel("admin").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(timer); timer = setTimeout(load, 400); }).subscribe();
})();
