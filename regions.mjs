// Coordinates are normalized to the displayed image, not the entire viewport.
// A tile box must belong to exactly one complete region; never count on two sides.
export const zoneNames={hand:'手牌',river0:'自己牌海',river1:'下家牌海',river2:'对家牌海',river3:'上家牌海',riverMix:'混合牌海',opponentMeld1:'下家副露',opponentMeld2:'对家副露',opponentMeld3:'上家副露',ownMeld0:'自己副露1',ownMeld1:'自己副露2',ownMeld2:'自己副露3',ownMeld3:'自己副露4'};
export function rectangle(x1,y1,x2,y2){const c=n=>Math.max(0,Math.min(1,n));const r={left:c(Math.min(x1,x2)),top:c(Math.min(y1,y2)),right:c(Math.max(x1,x2)),bottom:c(Math.max(y1,y2))};if(r.right-r.left<.015||r.bottom-r.top<.015)throw Error('区域太小');return r}
function intersect(a,b){return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))}
export function validRegion(regions,zone,r){return Object.entries(regions).every(([name,old])=>name===zone||((zone==='riverMix'&&/^river[0-3]$/.test(name))||(name==='riverMix'&&/^river[0-3]$/.test(zone))?false:intersect(old,r)<.000001))}
export function mapDetections(detections,regions,{full=false,ownMeldCount=0,expectedHand=13}={}){
 const zones={},completeZones=[],rejected=[];
 for(const key of Object.keys(regions))zones[key]=[];
 for(const d of detections){
  if(!Array.isArray(d.box)||d.box.length!==4||d.box.some(x=>!Number.isFinite(x)))continue;
  const [x1,y1,x2,y2]=d.box;const rect={left:x1,top:y1,right:x2,bottom:y2};const area=(x2-x1)*(y2-y1);if(area<=0)continue;
  const hits=Object.entries(regions).map(([key,r])=>[key,intersect(r,rect)/area]).filter(([,overlap])=>overlap>.15);
  if(hits.length!==1||hits[0][1]<.72){if(hits.length)rejected.push(d);continue}
  zones[hits[0][0]].push({...d,x:(x1+x2)/2});
 }
 if(regions.hand&&zones.hand.length===expectedHand&&!rejected.some(d=>intersect(regions.hand,{left:d.box[0],top:d.box[1],right:d.box[2],bottom:d.box[3]})>0))completeZones.push('hand');
 const rivers=regions.riverMix?['riverMix']:['river0','river1','river2','river3'];
 const required=[...rivers,'opponentMeld1','opponentMeld2','opponentMeld3',...Array.from({length:ownMeldCount},(_,i)=>'ownMeld'+i)];
 if(full&&required.every(k=>regions[k])&&!rejected.length){
  completeZones.push(...rivers);
  zones.opponentMelds=[1,2,3].flatMap(i=>zones['opponentMeld'+i]);completeZones.push('opponentMelds');
  zones.ownMelds=Array.from({length:ownMeldCount},(_,i)=>zones['ownMeld'+i]);completeZones.push('ownMelds');
 }
 return {zones,completeZones,rejected};
}
export function remapCropped(detections,crop){
 const w=crop.right-crop.left,h=crop.bottom-crop.top;
 return detections.map(d=>{const [x1,y1,x2,y2]=d.box;const box=[crop.left+x1*w,crop.top+y1*h,crop.left+x2*w,crop.top+y2*h];return {...d,box,x:(box[0]+box[2])/2}});
}
/** Crop from the original frame, before any downsampling; cap bridge dimensions. */
export function cropPixels(width,height,region=null){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Invalid image dimensions');
 const r=region?rectangle(region.left-.025,region.top-.025,region.right+.025,region.bottom+.025):{left:0,top:0,right:1,bottom:1};
 const x=Math.max(0,Math.floor(r.left*width)),y=Math.max(0,Math.floor(r.top*height));
 const right=Math.min(width,Math.ceil(r.right*width)),bottom=Math.min(height,Math.ceil(r.bottom*height));
 const w=Math.max(1,right-x),h=Math.max(1,bottom-y),scale=Math.min(1,640/Math.max(w,h));
 return {x,y,width:w,height:h,outW:Math.max(1,Math.round(w*scale)),outH:Math.max(1,Math.round(h*scale)),normalized:{left:x/width,top:y/height,right:(x+w)/width,bottom:(y+h)/height}};
}
