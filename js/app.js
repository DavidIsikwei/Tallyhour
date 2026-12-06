// =========================================================
// TALLYHOUR APP – app.js
// Demo logic only: nothing is saved yet (backend comes in step 2).
// - Login screen + role choice (Worker / Admin)
// - Side menu / bottom tabs
// - Clock in/out, breaks, notes, leave request, approvals
// =========================================================

(function(){
var $=function(i){return document.getElementById(i)},pad=function(n){return String(n).padStart(2,"0")};
var role="Worker",inAt=null,brk=false;
var tabs={Worker:[["clock","Clock"],["ts","Timesheet"],["lv","Time off"]],Admin:[["db","Dashboard"],["ap","Approvals"],["pp","People"],["rp","Reports"]]};
function toast(m){var t=$("toast");t.textContent=m;t.classList.add("on");clearTimeout(t.h);t.h=setTimeout(function(){t.classList.remove("on")},2200)}
$("r1").onclick=function(){role="Worker";$("r1").setAttribute("aria-pressed",true);$("r2").setAttribute("aria-pressed",false)};
$("r2").onclick=function(){role="Admin";$("r2").setAttribute("aria-pressed",true);$("r1").setAttribute("aria-pressed",false)};
function show(id){
  document.querySelectorAll(".view").forEach(function(v){v.classList.toggle("on",v.id==="v-"+id)});
  document.querySelectorAll("#nav .nv").forEach(function(b){b.toggleAttribute("aria-current",b.dataset.v===id);if(b.dataset.v===id)b.setAttribute("aria-current","page")});
}
$("go").onclick=function(){
  if(!$("em").value.trim()){toast("Enter your email to continue");$("em").focus();return}
  $("login").classList.add("hide");$("app").classList.remove("hide");
  var n=$("nav");n.innerHTML='<div class="lg">Tallyhour</div>';
  tabs[role].forEach(function(t){var b=document.createElement("button");b.className="nv";b.dataset.v=t[0];b.textContent=t[1];b.onclick=function(){show(t[0])};n.appendChild(b)});
  var o=document.createElement("button");o.className="btn alt out";o.textContent="Sign out";o.onclick=function(){location.reload()};n.appendChild(o);
  show(tabs[role][0][0]);
};
function tick(){var d=new Date();$("tm").textContent=pad(d.getHours())+":"+pad(d.getMinutes())+":"+pad(d.getSeconds());
 $("dt").textContent=d.toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"});
 if(inAt&&!brk){var s=Math.floor((d-inAt)/1000);$("st").textContent="Working: "+pad(Math.floor(s/3600))+":"+pad(Math.floor(s/60)%60)+":"+pad(s%60)}}
setInterval(tick,1000);tick();
$("pn").onclick=function(){var p=$("pn");
  if(!inAt){inAt=new Date();p.textContent="Clock out";p.classList.add("on");$("bk").disabled=false;toast("Clocked in on "+$("pj").value)}
  else{inAt=null;brk=false;p.textContent="Clock in";p.classList.remove("on");$("bk").disabled=true;$("bk").textContent="Start break";$("st").textContent="You’re clocked out.";toast("Clocked out")}};
$("bk").onclick=function(){brk=!brk;$("bk").textContent=brk?"End break":"Start break";$("st").textContent=brk?"On break. Timer paused.":"Back at work.";toast(brk?"Break started":"Break ended")};
$("nt").onclick=function(){toast("Note saved")};
$("lr").onclick=function(){if(!$("ld").value||!$("le").value){toast("Choose both dates");return}toast("Leave request sent")};
document.querySelectorAll("[data-t]").forEach(function(b){b.onclick=function(){toast(b.dataset.t)}});
document.querySelectorAll("#apt .btn").forEach(function(b){b.onclick=function(){b.replaceWith(Object.assign(document.createElement("span"),{className:"tag ok",textContent:"Approved"}));toast("Timesheet approved")}});
})();
