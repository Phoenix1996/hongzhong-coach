const u=window.HongzhongUpdates;
if(u){
 const el=document.getElementById('updatePanel');el.hidden=false;
 document.getElementById('autoUpdate').checked=u.autoCheck();
 document.getElementById('autoUpdate').onchange=e=>u.setAutoCheck(e.target.checked);
 document.getElementById('checkUpdate').onclick=()=>u.checkUpdates();
 document.getElementById('installUpdate').onclick=()=>u.installDownloaded();
}
