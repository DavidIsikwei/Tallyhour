// =========================================================
// admin.js – admin dashboard for ONE site: share links, approve
// timekeepers and workers, watch sign-ins and sign-outs live.
// =========================================================
let me, site, workers = [], att = [], tks = [];

async function load() {
  try {
    const [w, t, k] = await Promise.all([
      db.from("workers").select("id,full_name,position,phone,status,created_at").eq("site_id", me.site_id).order("created_at", { ascending: false }),
      db.from("attendance").select("id,kind,created_at,workers(full_name),profiles(full_name)").eq("site_id", me.site_id).gte("created_at", startOfToday()).order("created_at", { ascending: false }),
      db.from("profiles").select("id,full_name,status").eq("site_id", me.site_id).eq("role", "timekeeper")
    ]);
    if (w.error || t.error || k.error) throw (w.error || t.error || k.error);
    workers = w.data; att = t.data; tks = k.data; render();
  } catch (e) { console.error(e); toast("Could not load data"); }
}

const actions = (table, id, status) => status === "pending"
  ? `<button class="btn sm" data-t="${table}" data-act="approved" data-id="${id}">Approve</button> <button class="btn alt sm" data-t="${table}" data-act="rejected" data-id="${id}">Reject</button>`
  : status === "approved" ? `<button class="btn alt sm" data-t="${table}" data-act="rejected" data-id="${id}">Disable</button>`
  : `<button class="btn alt sm" data-t="${table}" data-act="approved" data-id="${id}">Enable</button>`;

function render() {
  const ok = workers.filter((x) => x.status === "approved"), wait = workers.filter((x) => x.status === "pending");
  $("stats").innerHTML = [["Approved workers", ok.length], ["Waiting approval", wait.length], ["Sign-ins today", att.filter((x) => x.kind === "in").length], ["Timekeepers", tks.filter((x) => x.status === "approved").length]]
    .map(([l, n]) => `<div class="card stat"><span class="mut">${l}</span><b>${n}</b></div>`).join("");

  $("tks").innerHTML = tks.length
    ? `<table><tr><th>Name</th><th>Status</th><th></th></tr>${tks.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${tag(x.status)}</td><td>${actions("profiles", x.id, x.status)}</td></tr>`).join("")}</table>`
    : `<div class="empty">No timekeepers yet. Send them the timekeeper sign-up link.</div>`;

  $("pending").innerHTML = wait.length
    ? `<table><tr><th>Name</th><th>Position</th><th>Phone</th><th></th></tr>${wait.map((x) => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.position)}</td><td>${esc(x.phone)}</td><td>${actions("workers", x.id, "pending")}</td></tr>`).join("")}</table>`
    : `<div class="empty">No one is waiting.</div>`;

  $("log").innerHTML = att.length
    ? `<table><tr><th>Time</th><th>Worker</th><th>Action</th><th>Timekeeper</th></tr>${att.map((r) => `<tr><td>${timeOf(r.created_at)}</td><td>${esc(r.workers?.full_name)}</td><td>${r.kind === "in" ? "Signed in" : "Signed out"}</td><td>${esc(r.profiles?.full_name)}</td></tr>`).join("")}</table>`
    : `<div class="empty">No activity yet today.</div>`;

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
$("expLog").onclick = () => exportCSV(att.map((r) => ({ Time: new Date(r.created_at).toLocaleString(), Worker: r.workers?.full_name, Action: r.kind, Timekeeper: r.profiles?.full_name })), "today-signins.csv");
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
