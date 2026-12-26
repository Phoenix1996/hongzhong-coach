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
export function setupVision({onTiles}) {
 const $=id=>document.getElementById(id),video=$('camera'),status=$('visionStatus'),canvas=document.createElement('canvas'),gate=new StableHand();
 let stream=null,timer=null,busy=false,epoch=0,confirmed=null;
 const say=s=>status.textContent=s;
 const pause=()=>{epoch++;clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;gate.reset();confirmed=null;$('applyVision').disabled=true;};
 async function frame(source,token,camera){
  if(busy)return;busy=true;
  try{if(!window.HongzhongVision?.detect){say('预览已开启；识别模型尚未装入。');return}
   let w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight;if(!w||!h)return;
   const scale=Math.min(1,640/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
   const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);const result=await window.HongzhongVision.detect(data,{domain:camera?'photo':'screenshot'});
   if(token!==epoch)return;const r=gate.update(result);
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
 $('applyVision').onclick=()=>{if(confirmed){onTiles(confirmed);say('已导入手牌，可点选纠正后分析。')}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});window.addEventListener('pagehide',pause);
}
