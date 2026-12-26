// Stable-frame aggregation. All recognition results stay local.
export class StableHand {
 constructor({frames=3,minConfidence=.80,maxTiles=14}={}){this.frames=frames;this.threshold=minConfidence;this.maxTiles=maxTiles;this.reset()}
 reset(){this.lastKey='';this.streak=0;this.accepted=''}
 update(detections){
   const sorted=[...detections].sort((a,b)=>a.x-b.x);
   if(!sorted.length||sorted.length>this.maxTiles||sorted.some(d=>!Number.isInteger(d.tile)||d.tile<0||d.tile>27||!Number.isFinite(d.confidence)||d.confidence<this.threshold)){this.lastKey='';this.streak=0;return {status:'uncertain'}}
   const tiles=sorted.map(d=>d.tile);if(tiles.some(t=>tiles.filter(x=>x===t).length>4)){this.lastKey='';this.streak=0;return {status:'uncertain'}}
   const key=tiles.join(',');this.streak=key===this.lastKey?this.streak+1:1;this.lastKey=key;
   if(this.streak<this.frames)return {status:'stabilizing',tiles};
   if(key===this.accepted)return {status:'unchanged',tiles};this.accepted=key;return {status:'stable',tiles};
 }
}
// Complete table observations replace, never accumulate, river detections.
// Incomplete coverage is hand-only; existing manually entered public tiles are retained.
export class StableTable {
 constructor({frames=3,minConfidence=.8}={}){this.frames=frames;this.minConfidence=minConfidence;this.reset()}
 reset(){this.key='';this.streak=0;this.applied=''}
 update(frame){
  const fail=()=>{this.key='';this.streak=0;return {status:'uncertain'}};
  const {zones={},completeZones=[]}=frame??{};
  const required=['hand','river0','river1','river2','river3','opponentMelds','ownMelds'];
  if(!completeZones.includes('hand')||!Array.isArray(zones.hand))return fail();
  const full=required.every(k=>completeZones.includes(k)&&Array.isArray(zones[k]));
  function list(ds, threshold, sorted=false){
   if(!Array.isArray(ds)||ds.some(d=>!Number.isInteger(d.tile)||d.tile<0||d.tile>27||!Number.isFinite(d.confidence)||d.confidence<threshold))return null;
   const copy=[...ds];if(sorted)copy.sort((a,b)=>a.x-b.x);return copy.map(d=>d.tile);
  }
  const hand=list(zones.hand,this.minConfidence,true);if(!hand||!hand.length||hand.length>14)return fail();
  let visible=null,melds=null;
  if(full){
    const groups=['river0','river1','river2','river3','opponentMelds'].map(k=>list(zones[k],this.minConfidence));
    const own=zones.ownMelds.map(g=>list(g,this.minConfidence,true));
    if(groups.some(g=>g===null)||own.some(g=>g===null||![3,4].includes(g.length)))return fail();
    visible=groups.flat().sort((a,b)=>a-b);melds=own;
  }
  const all=[...hand,...(visible??[]),...(melds??[]).flat()];
  if(all.some(t=>all.filter(x=>x===t).length>4))return fail();
  const snapshot={hand,visible,melds,completeTable:full};
  const key=JSON.stringify(snapshot);this.streak=key===this.key?this.streak+1:1;this.key=key;
  if(this.streak<this.frames)return {status:'stabilizing',snapshot};
  if(key===this.applied)return {status:'unchanged',snapshot};this.applied=key;return {status:'stable',snapshot};
 }
}
export function setupVision({onTiles,onSnapshot}) {
 const $=id=>document.getElementById(id),video=$('camera'),status=$('visionStatus'),canvas=document.createElement('canvas'),gate=new StableHand(),tableGate=new StableTable();
 let stream=null,timer=null,busy=false,epoch=0,confirmed=null;
 const say=s=>status.textContent=s;
 const pause=()=>{epoch++;clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;gate.reset();tableGate.reset();confirmed=null;$('applyVision').disabled=true;};
 async function frame(source,token,camera){
  if(busy)return;busy=true;
  try{if(!window.HongzhongVision?.detect){say('预览已开启；识别模型尚未装入。');return}
   let w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight;if(!w||!h)return;
   const scale=Math.min(1,640/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
   const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);const result=await window.HongzhongVision.detect(data,{domain:camera?'photo':'screenshot'});
   if(token!==epoch)return;const r=Array.isArray(result)?gate.update(result):tableGate.update(result);
   if(r.status==='uncertain'){confirmed=null;$('applyVision').disabled=true;say('画面不稳定或有低置信度牌，请调整角度。');return}
   if(r.status==='stable'||(!camera&&r.tiles)){confirmed=r.tiles;$('applyVision').disabled=false;say('检测到 '+r.tiles.length+' 张，确认后用于分析。')}
   else if(r.status==='stabilizing'){confirmed=null;$('applyVision').disabled=true;say('正在等待连续画面一致…')}
  }catch(e){if(token===epoch)say('识别失败，请手动输入。')}finally{busy=false}
 }
 $('startCamera').onclick=async()=>{pause();let token=epoch;try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器无相机接口');
   let s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
   if(token!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;video.srcObject=s;video.hidden=false;await video.play();say('摄像头预览中；不录像、不上传。');timer=setInterval(()=>frame(video,token,true),180)
 }catch(e){say('无法开启摄像头：'+e.message)}};
 $('stopCamera').onclick=()=>{pause();say('摄像头已停止。')};
 $('photoInput').onchange=async e=>{pause();let f=e.target.files?.[0];if(!f)return;if(!f.type.startsWith('image/')||f.size>20*1024*1024){say('请选择小于20MB的图片。');return}
  const token=epoch,u=URL.createObjectURL(f),img=$('photoPreview');
  try{img.src=u;img.hidden=false;await img.decode();await frame(img,token,false)}catch{say('无法读取图片。')}finally{URL.revokeObjectURL(u)}
 };
 $('applyVision').onclick=()=>{if(confirmed){if(onSnapshot)onSnapshot(confirmed);else onTiles(confirmed.hand);say('已导入识别结果，可点选纠正后分析。')}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});window.addEventListener('pagehide',pause);
}
