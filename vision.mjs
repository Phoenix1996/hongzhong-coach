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
import {nativeVision} from './native-vision.mjs';
import {rectangle,validRegion,mapDetections,zoneNames,remapCropped} from './regions.mjs';
import {names} from './engine.mjs';
export function setupVision({onTiles,onSnapshot}) {
 const $=id=>document.getElementById(id),video=$('camera'),photo=$('photoPreview'),status=$('visionStatus'),canvas=document.createElement('canvas'),stage=$('visionStage'),overlay=$('regionOverlay'),ctx=overlay.getContext('2d');
 for(const [k,v] of Object.entries(zoneNames))$('regionSelect').append(new Option(v,k));
 const native=nativeVision(),model=()=>native??window.HongzhongVision;
 const tableGate=new StableTable();
 let stream=null,timer=null,busy=false,epoch=0,confirmed=null,source=null,regions={},boxes=[],drag=null,mode='photo',manualEdited=null,frozen=false;
 const say=s=>status.textContent=s;
 const ready=()=>!!model()?.detect&&(typeof model().available!=='function'||model().available());
 const expected=()=>Number($('baseHand').value)-3*Number($('ownCount').value);
 function resetDecision(){tableGate.reset();confirmed=null;manualEdited=null;$('applyVision').disabled=true;$('candidateEditor').replaceChildren();}
 const pause=()=>{epoch++;frozen=false;clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;source=null;boxes=[];resetDecision();paint();};
 function mediaRect(){
  const b=stage.getBoundingClientRect(),w=source?.videoWidth||source?.naturalWidth,h=source?.videoHeight||source?.naturalHeight;
  if(!w||!h||!b.width||!b.height)return null;
  const scale=Math.min(b.width/w,b.height/h);return {x:(b.width-w*scale)/2,y:(b.height-h*scale)/2,w:w*scale,h:h*scale,b};
 }
 function point(e){const r=mediaRect();if(!r)return null;const x=(e.clientX-r.b.left-r.x)/r.w,y=(e.clientY-r.b.top-r.y)/r.h;return {x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};}
 function paint(){
  const r=mediaRect(),b=stage.getBoundingClientRect();overlay.width=Math.max(1,Math.round(b.width));overlay.height=Math.max(1,Math.round(b.height));if(!r)return;
  const draw=(a,color,title)=>{const x=r.x+a.left*r.w,y=r.y+a.top*r.h,w=(a.right-a.left)*r.w,h=(a.bottom-a.top)*r.h;ctx.strokeStyle=color;ctx.lineWidth=2;ctx.strokeRect(x,y,w,h);ctx.fillStyle=color;ctx.font='12px sans-serif';ctx.fillText(title,x+3,Math.max(y+12,12));};
  for(const [key,val] of Object.entries(regions))draw(val,'#ffdf42',zoneNames[key]);
  for(const d of boxes){if(!d.box)continue;const [left,top,right,bottom]=d.box;draw({left,top,right,bottom},d.tile>=0&&d.confidence>=.8?'#8bffab':'#ff756b',(names[d.tile]??'?')+' '+Math.round(d.confidence*100)+'%');}
  if(drag?.end){try{draw(rectangle(drag.start.x,drag.start.y,drag.end.x,drag.end.y),'#4de7f7','划定中')}catch{}}
 }
 overlay.onpointerdown=e=>{const p=point(e);if(!p)return;overlay.setPointerCapture(e.pointerId);drag={start:p,end:p};};
 overlay.onpointermove=e=>{if(!drag)return;drag.end=point(e);paint();};
 overlay.onpointerup=e=>{if(!drag)return;const p=point(e),start=drag.start;drag=null;if(!p)return;try{const r=rectangle(start.x,start.y,p.x,p.y),key=$('regionSelect').value;if(!validRegion(regions,key,r))throw Error('牌区重叠，请重新划定');regions[key]=r;resetDecision();say(zoneNames[key]+'已划定');paint();if(source===photo)frame(photo,epoch,false);}catch(e){say(e.message);paint();}};
 overlay.onpointercancel=()=>{drag=null;paint()};
 $('clearRegions').onclick=()=>{regions={};boxes=[];resetDecision();paint();say('已清空牌区，请重新划手牌区域');};
 $('expectedControls').onchange=()=>{resetDecision();if(source===photo)frame(photo,epoch,false);};
 function decide(snapshot){if(onSnapshot)onSnapshot(snapshot);else onTiles(snapshot.hand);}
 function showReview(mapped){
  const candidate=mapped.zones?.hand??[];if(candidate.length!==expected())return;
  manualEdited=candidate.sort((a,b)=>a.x-b.x).map(d=>d.tile>=0?d.tile:-1);
  const editor=$('candidateEditor');editor.replaceChildren();
  candidate.forEach((d,i)=>{const s=document.createElement('select');s.append(new Option('? 待确认','-1'));names.forEach((n,t)=>s.append(new Option(n,t)));s.value=String(manualEdited[i]);s.title='第'+(i+1)+'张 '+Math.round(d.confidence*100)+'%';if(d.confidence<.8||d.tile<0)s.className='uncertain';s.onchange=()=>{manualEdited[i]=Number(s.value);};editor.append(s);});
  const b=document.createElement('button');b.textContent='确认这些手牌（不覆盖牌海）';b.onclick=()=>{if(!manualEdited||manualEdited.some(t=>t<0)||manualEdited.some(t=>manualEdited.filter(x=>x===t).length>4)){say('请修正未知牌或超过 4 张的牌');return}decide({hand:manualEdited.slice(),visible:null,melds:null,completeTable:false});say('手动确认已导入，可点击分析');};editor.append(b);
 }
 async function frame(image,token,camera){
  if(busy||drag||frozen||token!==epoch||!source)return;busy=true;
  try{
   if(!ready()){say('预览已开启；请在 Android 端导入指定 ONNX 模型。');return}
   let w=image.videoWidth||image.naturalWidth,h=image.videoHeight||image.naturalHeight;if(!w||!h)return;
   const scale=Math.min(1,640/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
   let result;
   if(regions.hand&&!$('fullTable').checked&&$('cropHand').checked){
    const r=regions.hand,pad=.025;const crop=rectangle(r.left-pad,r.top-pad,r.right+pad,r.bottom+pad);
    const x=Math.floor(crop.left*canvas.width),y=Math.floor(crop.top*canvas.height),w=Math.max(1,Math.min(canvas.width-x,Math.ceil((crop.right-crop.left)*canvas.width))),h=Math.max(1,Math.min(canvas.height-y,Math.ceil((crop.bottom-crop.top)*canvas.height)));
    const exact={left:x/canvas.width,top:y/canvas.height,right:(x+w)/canvas.width,bottom:(y+h)/canvas.height};const image=canvas.getContext('2d').getImageData(x,y,w,h);
    result=remapCropped(await model().detect(image,{domain:mode}),exact);
   }else{
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);result=await model().detect(data,{domain:mode});
   }
   if(token!==epoch)return;boxes=Array.isArray(result)?result:[];paint();
   if(!regions.hand){say('已经显示候选牌框，请先划定手牌区域');return}
   const mapped=mapDetections(boxes,regions,{full:$('fullTable').checked,ownMeldCount:Number($('ownCount').value),expectedHand:expected()});
   const outcome=tableGate.update(mapped),snapshot=outcome.snapshot;
   if(outcome.status==='uncertain'){confirmed=null;$('applyVision').disabled=true;say('手牌数量不符、遮挡或低置信度；暂停自动更新。');if(!camera)showReview(mapped);return}
   if(outcome.status==='stable'||(!camera&&snapshot)){
    confirmed=snapshot;$('applyVision').disabled=false;say('稳定识别 '+snapshot.hand.length+' 张'+(snapshot.completeTable?'，公开牌 '+snapshot.visible.length+' 张':'（牌海未完整覆盖）')+'。请检查后确认。');
    if(camera&&$('autoVision').checked){decide(snapshot);$('analyze').click();say('已更新本地练习建议，请留意遮挡与误识。')}
    if(!camera)showReview(mapped);
   } else if(outcome.status==='stabilizing'){confirmed=null;$('applyVision').disabled=true;say('等待连续画面一致…');}
  }catch(e){if(token===epoch){confirmed=null;$('applyVision').disabled=true;say('识别失败，请调整角度或手动输入。')}}finally{busy=false}
 }
 function switchSource(s,newMode){source=s;mode=newMode;regions={};boxes=[];stage.hidden=false;resetDecision();paint();}
 $('startCamera').onclick=async()=>{pause();photo.hidden=true;let token=epoch;try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器无相机接口');
  let s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  if(token!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;video.srcObject=s;video.hidden=false;switchSource(video,'photo');await video.play();say('摄像头预览中；不录像、不上传。划定手牌区域开始识别。');paint();timer=setInterval(()=>frame(video,token,true),250);
 }catch(e){say('无法开启摄像头：'+e.message)}};
 $('stopCamera').onclick=()=>{pause();photo.hidden=true;stage.hidden=true;say('摄像头已停止。')};
 $('photoInput').onchange=async e=>{pause();let f=e.target.files?.[0];if(!f)return;if(!f.type.startsWith('image/')||f.size>20*1024*1024){say('请选择小于20MB的图片。');return}
  const token=epoch,u=URL.createObjectURL(f);try{photo.src=u;photo.hidden=false;await photo.decode();switchSource(photo,$('imageDomain').value);await frame(photo,token,false);}catch{say('无法读取图片。')}finally{URL.revokeObjectURL(u)}
 };
 $('freezeReview').onclick=()=>{if(!source){say('请先开启摄像头或导入图片');return}frozen=true;const mapped=mapDetections(boxes,regions,{expectedHand:expected()});showReview(mapped);say('冻结当前候选，手动纠正后确认；不会改动牌海。');};
 $('applyVision').onclick=()=>{if(confirmed){decide(confirmed);$('analyze').click();say('已导入并分析，可随时点选纠正。')}};
 if(native){$('importModel').hidden=false;$('importModel').onclick=()=>native.importModel();window.__hongzhongModelStatus=msg=>say(msg);if(native.available())say('模型就绪，选择摄像头或图片。');}
 window.addEventListener('resize',paint);document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();photo.hidden=true;stage.hidden=true}});window.addEventListener('pagehide',pause);
}
