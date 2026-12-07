// =========================================================
// admin.js – admin dashboard for ONE site: share links, approve
// timekeepers and workers, see who signed in and out (live).
// =========================================================
let me, site, workers = [], sessions = [], tks = [];
$("day").value = new Date().toLocaleDateString("en-CA");          // today, as YYYY-MM-DD

async function load() {
  try {
    const d0 = new Date($("day").value + "T00:00:00"), d1 = new Date(d0.getTime() + 86400000);
    const [w, rows, k] = await Promise.all([
      db.from("workers").select("id,full_name,position,phone,status,created_at").eq("site_id", me.site_id).order("created_at", { ascending: false }),
      fetchAll(() => db.from("attendance").select("id,site_id,worker_id,kind,created_at,workers(full_name),profiles(full_name)").eq("site_id", me.site_id)
        .gte("created_at", new Date(d0.getTime() - 86400000).toISOString()).lt("created_at", d1.toISOString()).order("created_at").order("id")),
      db.from("profiles").select("id,full_name,status").eq("site_id", me.site_id).eq("role", "timekeeper")
    ]);
    if (w.error || k.error) throw (w.error || k.error);
    workers = w.data; tks = k.data;
    // keep visits that start or end on the chosen day (the day before is loaded for night shifts)
    const inDay = (t) => t && t >= d0 && t < d1;
    sessions = buildSessions(rows).filter((s) => inDay(s.inAt) || inDay(s.outAt));
    render();
  } catch (e) { console.error(e); toast("Could not load data"); }
}

const actions = (table, id, status) => status === "pending"
  ? `<button class="btn sm" data-t="${table}" data-act="approved" data-id="${id}">Approve</button> <button class="btn alt sm" data-t="${table}" data-act="rejected" data-id="${id}">Reject</button>`
  : status === "approved" ? `<button class="btn alt sm" data-t="${table}" data-act="rejected" data-id="${id}">Disable</button>`
  : `<button class="btn alt sm" data-t="${table}" data-act="approved" data-id="${id}">Enable</button>`;

function render() {
  const ok = workers.filter((x) => x.status === "approved"), wait = workers.filter((x) => x.status === "pending");
  $("stats").innerHTML = [["Approved workers", ok.length], ["Waiting approval", wait.length],
    ["Signed in (this day)", sessions.filter((s) => s.inAt).length], ["Signed out (this day)", sessions.filter((s) => s.outAt).length],
    ["On site now", sessions.filter((s) => s.inAt && !s.outAt).length], ["Timekeepers", tks.filter((x) => x.status === "approved").length]]
    .map(([l, n]) => `<div class="card stat"><span class="mut">${l}</span><b>${n}</b></div>`).join("");

  $("tks").innerHTML = tks.length
    ? `<table><tr><th>Name</th><th>Status</th><th></th></tr>${tks.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${tag(x.status)}</td><td>${actions("profiles", x.id, x.status)}</td></tr>`).join("")}</table>`
    : `<div class="empty">No timekeepers yet. Send them the timekeeper sign-up link.</div>`;

  $("pending").innerHTML = wait.length
    ? `<table><tr><th>Name</th><th>Position</th><th>Phone</th><th></th></tr>${wait.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.phone)}</td><td>${actions("workers", x.id, "pending")}</td></tr>`).join("")}</table>`
    : `<div class="empty">No one is waiting.</div>`;

  $("log").innerHTML = sessionTable(sessions);

  $("workers").innerHTML = ok.length
    ? `<table><tr><th>Name</th><th>Position</th><th>Phone</th><th></th></tr>${ok.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.phone)}</td><td>${actions("workers", x.id, "approved")}</td></tr>`).join("")}</table>`
    : `<div class="empty">No approved workers yet.</div>`;
}

document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { error } = await db.from(b.dataset.t).update({ status: b.dataset.act }).eq("id", b.dataset.id);
  if (error) toast(error.message); else { toast("Updated"); load(); }
});

const copyFrom = (id) => () => { $(id).select(); navigator.clipboard?.writeText($(id).value); toast("Link copied"); };
$("copy").onclick = copyFrom("link");
$("copy2").onclick = copyFrom("tklink");
$("day").onchange = load;
$("expLog").onclick = () => exportCSV(sessionRowsForCSV(sessions), `attendance-${$("day").value}.csv`);
$("out").onclick = signOut;

(async () => {
  me = await requireProfile("admin");
  if (!me) return;
  $("who").textContent = me.full_name;
  const { data: s } = await db.from("sites").select("*").eq("id", me.site_id).single();
  site = s; $("site").textContent = s?.name || "Tallyhour";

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
