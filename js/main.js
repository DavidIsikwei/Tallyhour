// =========================================================
// TALLYHOUR – main.js
// 1) Live clock + clock in/out demo
// 2) Feature tabs
// 3) Pricing toggle (monthly / yearly)
// =========================================================

(function(){
  var $=function(i){return document.getElementById(i)};
  var pad=function(n){return String(n).padStart(2,"0")};
  var inAt=null,onBreak=false;
  function tick(){
    var d=new Date();
    $("now").textContent=pad(d.getHours())+":"+pad(d.getMinutes())+":"+pad(d.getSeconds());
    $("date").textContent=d.toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"});
    if(inAt&&!onBreak){var s=Math.floor((d-inAt)/1000);$("state").textContent="Working for "+pad(Math.floor(s/3600))+":"+pad(Math.floor(s/60)%60)+":"+pad(s%60)}
  }
  setInterval(tick,1000);tick();
  var p=$("punch"),b=$("brk");
  p.onclick=function(){
    if(!inAt){inAt=new Date();p.textContent="Clock out";p.classList.add("on");b.disabled=false;
      var t=pad(inAt.getHours())+":"+pad(inAt.getMinutes());
      var li=document.createElement("li");li.id="me";
      li.innerHTML='<span class="av">YO</span>You<span class="st"><span class="dot in"></span>In since '+t+'</span>';
      $("team").prepend(li);tick();
    }else{
      var s=Math.floor((new Date()-inAt)/60000);
      inAt=null;onBreak=false;p.textContent="Clock in";p.classList.remove("on");b.disabled=true;b.textContent="Start break";
      $("state").textContent="Clocked out. You logged "+s+" min this session.";
      var me=$("me");if(me)me.remove();
    }
  };
  b.onclick=function(){
    onBreak=!onBreak;b.textContent=onBreak?"End break":"Start break";
    if(onBreak)$("state").textContent="On break. Your timer is paused.";
    var me=$("me");if(me)me.querySelector(".st").innerHTML=onBreak?'<span class="dot br"></span>On break':'<span class="dot in"></span>Back at work';
  };
  $("note").onclick=function(){$("state").textContent="Note saved: “Delivery arrived at gate 2.”"};
  var tabs=document.querySelectorAll(".tab");
  tabs.forEach(function(t){t.onclick=function(){
    tabs.forEach(function(x){x.setAttribute("aria-selected",x===t)});
    document.querySelectorAll(".panel").forEach(function(pn,i){pn.hidden=(i!=t.dataset.p)});
  }});
  function bill(y){
    $("mo").setAttribute("aria-pressed",!y);$("yr").setAttribute("aria-pressed",y);
    document.querySelectorAll(".p").forEach(function(e){e.textContent="$"+(y?e.dataset.y:e.dataset.m)});
  }
  $("mo").onclick=function(){bill(false)};$("yr").onclick=function(){bill(true)};
})();
