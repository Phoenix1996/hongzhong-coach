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
  const fail=()=>{this.key='';this.streak=0;this.applied='';return {status:'uncertain'}};
  const {zones={},completeZones=[]}=frame??{};
  const rivers=completeZones.includes('riverMix')?['riverMix']:['river0','river1','river2','river3'];
  const required=['hand',...rivers,'opponentMelds','ownMelds'];
  if(!completeZones.includes('hand')||!Array.isArray(zones.hand))return fail();
  const full=required.every(k=>completeZones.includes(k)&&Array.isArray(zones[k]));
  function list(ds, threshold, sorted=false){
   if(!Array.isArray(ds)||ds.some(d=>!Number.isInteger(d.tile)||d.tile<0||d.tile>27||!Number.isFinite(d.confidence)||d.confidence<threshold))return null;
   const copy=[...ds];if(sorted)copy.sort((a,b)=>a.x-b.x);return copy.map(d=>d.tile);
  }
  const hand=list(zones.hand,this.minConfidence,true);if(!hand||!hand.length||hand.length>14)return fail();
  let visible=null,melds=null;
  if(full){
    const groups=[...rivers,'opponentMelds'].map(k=>list(zones[k],this.minConfidence));
    const own=zones.ownMelds.map(g=>list(g,this.minConfidence,true));
    if(groups.some(g=>g===null)||own.some(g=>g===null||![3,4].includes(g.length)))return fail();
    visible=groups.flat().sort((a,b)=>a-b);melds=own;
  }
  const publicObserved=!full&&frame.autoPublic===true;
  if(publicObserved){if(!Array.isArray(zones.autoPublic))return fail();const reliable=zones.autoPublic.filter(d=>Number.isInteger(d.tile)&&d.tile>=0&&d.tile<=27&&Number.isFinite(d.confidence)&&d.confidence>=this.minConfidence);const candidate=list(reliable,this.minConfidence);visible=candidate.sort((a,b)=>a-b);}
  const all=[...hand,...(visible??[]),...(melds??[]).flat()];
  if(all.some(t=>all.filter(x=>x===t).length>4))return fail();
  const snapshot={hand,visible,melds,completeTable:full,...(publicObserved?{publicObserved:true}:{})};
  const key=JSON.stringify(snapshot);this.streak=key===this.key?this.streak+1:1;this.key=key;
  if(this.streak<this.frames)return {status:'stabilizing',snapshot};
  if(key===this.applied)return {status:'unchanged',snapshot};this.applied=key;return {status:'stable',snapshot};
 }
}
// Public-recognition instability never blocks a stable concealed hand.
// Manual full-table snapshots still require explicit confirmation.
export class AutomaticAdvice {
 constructor(){this.reset()}
 reset(){this.key=''}
 update(table,hand,enabled=true){
  if(!enabled){this.reset();return {status:'disabled'}}
  const ready=x=>x&&(x.status==='stable'||x.status==='unchanged')&&x.snapshot;
  const selected=ready(table)&&table.snapshot.publicObserved?table.snapshot:ready(hand)?hand.snapshot:null;
  if(!selected){this.reset();return {status:'waiting'}}
  const key=JSON.stringify(selected);
  if(this.key===key)return {status:'unchanged',snapshot:selected};
  this.key=key;return {status:'update',snapshot:selected};
 }
}
import {nativeVision} from './native-vision.mjs';
import {rectangle,validRegion,mapDetections,zoneNames,remapCropped,cropPixels,inferAutoTable,inferClaimTransition,inferFirstOwnMeld} from './regions.mjs';
import {names} from './engine.mjs';
export function setupVision({onTiles,onSnapshot,onObservation,onAutoAdvice,onAdvicePaused}) {
 const $=id=>document.getElementById(id),video=$('camera'),photo=$('photoPreview'),status=$('visionStatus'),canvas=document.createElement('canvas'),stage=$('visionStage'),overlay=$('regionOverlay'),ctx=overlay.getContext('2d');
 for(const [k,v] of Object.entries(zoneNames))if(!['autoPublic','unassigned'].includes(k))$('regionSelect').append(new Option(v,k));
 const native=nativeVision(),model=()=>native??window.HongzhongVision;
 const tableGate=new StableTable(),handGate=new StableTable(),adviceGate=new AutomaticAdvice();
 let stream=null,timer=null,busy=false,epoch=0,confirmed=null,source=null,regions={},boxes=[],drag=null,mode='photo',manualEdited=null,frozen=false,revision=0,queued=null,autoRegion=null,previousRouted=null,lastClaim=null,previousAuto=null,previousAutoAt=0,previousClosed=null,previousClosedAt=0,meldCandidateKey="",meldCandidateFrames=0;
 const say=s=>status.textContent=s;
 const ready=()=>!!model()?.detect&&(typeof model().available!=='function'||model().available());
 const expected=()=>($('baseHand').value==='auto'?[13,14]:[Number($('baseHand').value)]).map(n=>n-3*Number($('ownCount').value));
 function resetDecision(){revision++;queued=null;tableGate.reset();handGate.reset();adviceGate.reset();autoRegion=null;previousRouted=null;lastClaim=null;previousAuto=null;previousAutoAt=0;previousClosed=null;previousClosedAt=0;meldCandidateKey='';meldCandidateFrames=0;$('claimEvent').textContent='未确认吃碰杠；混合牌海无法直接归属座位。';confirmed=null;manualEdited=null;$('applyVision').disabled=true;$('candidateEditor').replaceChildren();}
 const pause=()=>{document.body.classList.remove('live');$('cameraState').textContent='待开启';onObservation?.(null);epoch++;queued=null;frozen=false;clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;source=null;boxes=[];resetDecision();paint();};
 function mediaRect(){
  const b=stage.getBoundingClientRect(),w=source?.videoWidth||source?.naturalWidth,h=source?.videoHeight||source?.naturalHeight;
  if(!w||!h||!b.width||!b.height)return null;
  const scale=Math.min(b.width/w,b.height/h);return {x:(b.width-w*scale)/2,y:(b.height-h*scale)/2,w:w*scale,h:h*scale,b};
 }
 function point(e){const r=mediaRect();if(!r)return null;const x=(e.clientX-r.b.left-r.x)/r.w,y=(e.clientY-r.b.top-r.y)/r.h;return {x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};}
 function paint(){
  const r=mediaRect(),b=stage.getBoundingClientRect();overlay.width=Math.max(1,Math.round(b.width));overlay.height=Math.max(1,Math.round(b.height));if(!r)return;
  const draw=(a,color,title)=>{const x=r.x+a.left*r.w,y=r.y+a.top*r.h,w=(a.right-a.left)*r.w,h=(a.bottom-a.top)*r.h;ctx.strokeStyle=color;ctx.lineWidth=2;ctx.strokeRect(x,y,w,h);ctx.fillStyle=color;ctx.font='12px sans-serif';if(w>=ctx.measureText(title).width+4||title==='自动手牌')ctx.fillText(title,x+2,Math.max(y+11,11));};
  if(autoRegion&&!regions.hand)draw(autoRegion,'#4de7f7','自动手牌');
  for(const [key,val] of Object.entries(regions))draw(val,'#ffdf42',zoneNames[key]);
  for(const d of boxes){if(!d.box)continue;const [left,top,right,bottom]=d.box;draw({left,top,right,bottom},d.tile>=0&&d.confidence>=.8?'#8bffab':'#ff756b',(names[d.tile]??'?'));}
  if(drag?.end){try{draw(rectangle(drag.start.x,drag.start.y,drag.end.x,drag.end.y),'#4de7f7','划定中')}catch{}}
 }
 overlay.onpointerdown=e=>{const p=point(e);if(!p)return;overlay.setPointerCapture(e.pointerId);drag={start:p,end:p};};
 overlay.onpointermove=e=>{if(!drag)return;drag.end=point(e);paint();};
 overlay.onpointerup=e=>{if(!drag)return;const p=point(e),start=drag.start;drag=null;if(!p)return;try{const r=rectangle(start.x,start.y,p.x,p.y),key=$('regionSelect').value;if(!validRegion(regions,key,r))throw Error('牌区重叠，请重新划定');regions[key]=r;resetDecision();onObservation?.(null);say(zoneNames[key]+'已划定');paint();if(source===photo||frozen)scanStill();}catch(e){say(e.message);paint();}};
 overlay.onpointercancel=()=>{drag=null;paint()};
 $('clearRegions').onclick=()=>{regions={};boxes=[];resetDecision();onObservation?.(null);paint();say('已恢复自动判断；可在识别不准时手动画框。');};
 $('expectedControls').onchange=()=>{resetDecision();if(source===photo||frozen)scanStill();};
 function decide(snapshot){if(onSnapshot)onSnapshot(snapshot);else onTiles(snapshot.hand);}
 function showReview(mapped){
  const candidate=mapped.zones?.hand??[];if(!expected().includes(candidate.length))return;
  manualEdited=candidate.sort((a,b)=>a.x-b.x).map(d=>d.tile>=0?d.tile:-1);
  const editor=$('candidateEditor');editor.replaceChildren();
  candidate.forEach((d,i)=>{const s=document.createElement('select');s.append(new Option('? 待确认','-1'));names.forEach((n,t)=>s.append(new Option(n,t)));s.value=String(manualEdited[i]);s.title='第'+(i+1)+'张 '+Math.round(d.confidence*100)+'%';if(d.confidence<.8||d.tile<0)s.className='uncertain';s.onchange=()=>{manualEdited[i]=Number(s.value);};editor.append(s);});
  const b=document.createElement('button');b.textContent='确认这些手牌（不覆盖牌海）';b.onclick=()=>{if(!manualEdited||manualEdited.some(t=>t<0)||manualEdited.some(t=>manualEdited.filter(x=>x===t).length>4)){say('请修正未知牌或超过 4 张的牌');return}decide({hand:manualEdited.slice(),visible:null,melds:null,completeTable:false});say('手动确认已导入，可点击分析');};editor.append(b);
 }
 async function frame(image,token,camera,kind='normal'){
  if(token!==epoch||!source||drag||(frozen&&kind==='normal'&&camera))return;
  if(busy){if(!camera||kind!=='normal')queued={image,token,camera,kind};return}busy=true;const current=revision;
  const stale=()=>token!==epoch||current!==revision||!!drag;
  try{
   if(!ready()){say('预览已开启；请在 Android 端导入指定 ONNX 模型。');return}
   let w=image.videoWidth||image.naturalWidth,h=image.videoHeight||image.naturalHeight;if(!w||!h)return;
   const zone=kind==='inspect'?$('regionSelect').value:'hand';
   const publicRegions=Object.keys(regions).some(k=>k!=='hand');
   const target=kind==='inspect'?(regions[zone]??(zone==='hand'?autoRegion:null)):regions.hand&&!publicRegions&&$('cropHand').checked?regions.hand:null;
   const crop=cropPixels(w,h,target);canvas.width=crop.outW;canvas.height=crop.outH;
   const cv=canvas.getContext('2d');cv.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,crop.outW,crop.outH);
   const detected=await model().detect(cv.getImageData(0,0,crop.outW,crop.outH),{domain:mode});
   if(stale())return;boxes=remapCropped(Array.isArray(detected)?detected:[],crop.normalized);paint();
   if(kind==='inspect'){const mapped=target?mapDetections(boxes,{[zone]:target},{expectedHand:expected()}):inferAutoTable(boxes,{expectedHand:expected()});onObservation?.(mapped,{inspect:true});say(zoneNames[zone]+'近景候选 '+boxes.length+' 张，仅供核对，不改动手牌或牌海');return}
   const ownCount=Number($('ownCount').value);const mapped=regions.hand?mapDetections(boxes,regions,{full:$('fullTable').checked,ownMeldCount:ownCount,expectedHand:expected()}):inferAutoTable(boxes,{expectedHand:expected(),ownMeldCount:ownCount,previous:camera&&Date.now()-previousAutoAt<=10000?previousAuto:null});
   autoRegion=mapped.autoRegion??null;paint();onObservation?.(mapped);
   // A shortened hand alone is not sufficient to classify an exposed group.
   // Compare with a stable pre-claim observation before proposing a match.
   if(camera&&!regions.hand&&ownCount===0){
    if(!mapped.zones.hand&&previousClosed&&Date.now()-previousClosedAt<=12000&&$('baseHand').value==='auto'){
     const short=inferAutoTable(boxes,{expectedHand:[10,11],ownMeldCount:1});
     const claim=inferFirstOwnMeld(previousClosed,short,{chi:$('chi').checked});
     const key=claim?JSON.stringify([claim.kind,claim.tiles,claim.hand.map(d=>d.tile)]):'';
     meldCandidateFrames=key&&key===meldCandidateKey?meldCandidateFrames+1:key?1:0;meldCandidateKey=key;
     if(claim&&meldCandidateFrames>=3){$('claimEvent').textContent='候选：自己的'+claim.kind+' '+claim.tiles.map(t=>names[t]).join(' ')+'（连续画面支持，来源座位不明；请核对副露）';}
     else $('claimEvent').textContent='手牌暂未稳定；不能仅凭牌数推定吃碰杠。';
    } else {meldCandidateFrames=0;meldCandidateKey='';$('claimEvent').textContent='未确认吃碰杠；混合牌海无法直接归属座位。';}
   }
   if(!regions.hand&&!mapped.zones.hand){tableGate.reset();handGate.reset();adviceGate.reset();if(camera&&$('autoVision').checked)onAdvicePaused?.();confirmed=null;$('applyVision').disabled=true;say('暂未确定近端手牌；请将自己的牌放在画面下方，必要时手动画框。');return}
   const outcome=tableGate.update(mapped),snapshot=outcome.snapshot;if(camera&&!regions.hand&&snapshot?.publicObserved&&(outcome.status==='stable'||outcome.status==='unchanged')){previousAuto=mapped;previousAutoAt=Date.now();if(ownCount===0&&snapshot.hand.length===13){previousClosed=mapped;previousClosedAt=previousAutoAt;}}const handOnly=handGate.update({zones:{hand:mapped.zones.hand},completeZones:mapped.completeZones.includes('hand')?['hand']:[]});
   if(camera){const advice=adviceGate.update(outcome,handOnly,$('autoVision').checked);
    if(advice.status==='update'){decide(advice.snapshot);if(onAutoAdvice)onAutoAdvice();else $('analyze').click();}
    else if(advice.status==='waiting')onAdvicePaused?.();
   }
   if(camera&&outcome.status==='stable'&&snapshot.completeTable){const routed={...mapped.zones};if(ownCount===0)routed.ownMeld0=[];const event=inferClaimTransition(previousRouted,routed);previousRouted=Object.fromEntries(Object.entries(routed).filter(([k,v])=>Array.isArray(v)&&v.every(d=>d?.tile!==undefined)).map(([k,v])=>[k,v.map(d=>({...d}))]));if(event){lastClaim=event;const seat=['自己','下家','对家','上家'];$('claimEvent').textContent='候选：'+seat[event.to]+event.kind+seat[event.from]+'的'+names[event.tile]+'（按稳定画面推断，请核对）';}}
   if(outcome.status==='uncertain'){const usable=handOnly.status==='stable'||handOnly.status==='unchanged';confirmed=usable?handOnly.snapshot:null;$('applyVision').disabled=!usable;say(mapped.drawStatus==='ambiguous'?'侧边牌可能是刚摸到的牌；暂不算入牌海，也不猜当前回合。':usable?'公开牌候选不稳定，仍可确认手牌。':'手牌数量不符、遮挡或低置信度；暂停自动更新。');if(!camera&&mapped.drawStatus!=='ambiguous')showReview(mapped);return}
   if(outcome.status==='stable'||(!camera&&snapshot)){
    confirmed=snapshot;$('applyVision').disabled=false;say((mapped.autoStatus?'自动判断':'稳定识别')+'手牌 '+snapshot.hand.length+' 张'+(snapshot.publicObserved?'，其他可见牌 '+snapshot.visible.length+' 张':snapshot.completeTable?'，公开牌 '+snapshot.visible.length+' 张':'（公开牌待确认）')+'。');
    if(camera&&$('autoVision').checked){say(snapshot.publicObserved?'自动手牌及当前可见牌已更新；不推断未拍到的牌。':snapshot.completeTable?'手牌建议已更新；公开牌仍须确认。':'已更新手牌建议；公开牌候选待确认。')}
    if(!camera)showReview(mapped);
   } else if(outcome.status==='stabilizing'){confirmed=null;$('applyVision').disabled=true;say('等待连续画面一致…');}
  }catch(e){if(!stale()){adviceGate.reset();if(camera&&$('autoVision').checked)onAdvicePaused?.();confirmed=null;$('applyVision').disabled=true;say('识别失败，请调整角度或手动输入。')}}finally{busy=false;if(queued){const q=queued;queued=null;frame(q.image,q.token,q.camera,q.kind)}}
 }
 function scanStill(kind='normal'){if(source)frame(source,epoch,false,kind)}
 function switchSource(s,newMode){source=s;mode=newMode;regions={};boxes=[];stage.hidden=false;resetDecision();paint();}
 $('startCamera').onclick=async()=>{pause();photo.hidden=true;let token=epoch;try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器无相机接口');
  let s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  if(token!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;video.srcObject=s;video.hidden=false;document.body.classList.add('live');$('cameraState').textContent='识别中';switchSource(video,'photo');await video.play();say('摄像头预览中，自动寻找近端手牌和其他可见牌。');paint();timer=setInterval(()=>frame(video,token,true),250);
 }catch(e){say('无法开启摄像头：'+e.message)}};
 $('stopCamera').onclick=()=>{pause();photo.hidden=true;stage.hidden=true;say('摄像头已停止。')};
 $('photoInput').onchange=async e=>{pause();let f=e.target.files?.[0];if(!f)return;if(!f.type.startsWith('image/')||f.size>20*1024*1024){say('请选择小于20MB的图片。');return}
  const token=epoch,u=URL.createObjectURL(f);try{photo.src=u;photo.hidden=false;await photo.decode();if(token!==epoch)return;switchSource(photo,$('imageDomain').value);await frame(photo,token,false);}catch{say('无法读取图片。')}finally{URL.revokeObjectURL(u)}
 };
 $('freezeReview').onclick=()=>{if(!source){say('请先开启摄像头或导入图片');return}frozen=true;if(source===video){video.pause();$('cameraState').textContent='已冻结'}resetDecision();scanStill();say('冻结当前画面，重新识别后可手动纠正。');};
 $('resumeVision').onclick=async()=>{if(!source)return;frozen=false;resetDecision();boxes=[];paint();if(source===video){try{await video.play();$('cameraState').textContent='识别中';say('继续相机识别。')}catch{say('无法继续，请重新打开相机。')}}else scanStill();};
 $('inspectRegion').onclick=()=>{if(!source||!(regions[$('regionSelect').value]??($('regionSelect').value==='hand'?autoRegion:null))){say('未确定近景区域，请先等待自动识别或手动画框。');return}frozen=true;if(source===video){video.pause();$('cameraState').textContent='近景核对'}const saved=autoRegion;resetDecision();autoRegion=saved;scanStill('inspect');};
 $('applyVision').onclick=()=>{if(confirmed){decide(confirmed);$('analyze').click();say('已导入并分析，可随时点选纠正。')}};
 if(native){const refresh=()=>{const ok=native.available();$('modelPanel').classList.toggle('ready',ok);$('modelBadge').textContent=ok?'已就绪':'未就绪';$('downloadModel').disabled=ok||native.loading();};$('downloadModel').hidden=false;$('importModel').onclick=()=>native.importModel();$('downloadModel').onclick=()=>{native.downloadModel();$('downloadModel').disabled=true;};window.__hongzhongModelStatus=msg=>{$('modelStatus').textContent=msg;$('importModel').hidden=!/失败/.test(msg);refresh();if(native.available())say('模型就绪，选择摄像头或图片。');};refresh();if(native.available())say('模型就绪，选择摄像头或图片。');}
 window.addEventListener('resize',paint);document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();photo.hidden=true;stage.hidden=true}});window.addEventListener('pagehide',pause);
}
