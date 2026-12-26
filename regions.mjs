// Coordinates are normalized to the displayed image, not the entire viewport.
// A tile box must belong to exactly one complete region; never count on two sides.
export const zoneNames={hand:'手牌',river0:'自己牌海',river1:'下家牌海',river2:'对家牌海',river3:'上家牌海',riverMix:'混合牌海',autoPublic:'其他可见牌',unassigned:'归属待确认',opponentMeld1:'下家副露',opponentMeld2:'对家副露',opponentMeld3:'上家副露',ownMeld0:'自己副露1',ownMeld1:'自己副露2',ownMeld2:'自己副露3',ownMeld3:'自己副露4'};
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
 if(regions.hand&&(Array.isArray(expectedHand)?expectedHand:[expectedHand]).includes(zones.hand.length)&&!rejected.some(d=>intersect(regions.hand,{left:d.box[0],top:d.box[1],right:d.box[2],bottom:d.box[3]})>0))completeZones.push('hand');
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


const median=xs=>{const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2};
function normalizedBox(d,i){
 if(!Array.isArray(d.box)||d.box.length!==4||!d.box.every(Number.isFinite))return null;
 const [l,t,r,b]=d.box;if(r<=l||b<=t||l<-.05||t<-.05||r>1.05||b>1.05||!Number.isFinite(d.confidence)||d.confidence<.4)return null;
 return {d:{...d,x:(l+r)/2},i,x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t,area:(r-l)*(b-t)};
}
// Coherent nearest row from geometry, not a learned ownership classifier.
function inferRowTable(detections,{expectedHand=[13,14],ownMeldCount=0}={}){
 const counts=Array.isArray(expectedHand)?expectedHand:[expectedHand],p=detections.map(normalizedBox).filter(Boolean).slice(0,160);
 const rows=new Map();
 for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
  const a=p[i],b=p[j],dx=b.x-a.x;if(Math.abs(dx)<.12)continue;
  const slope=(b.y-a.y)/dx;if(Math.abs(slope)>.60)continue;
  const typicalH=(a.h+b.h)/2,typicalW=(a.w+b.w)/2;
  const near=p.filter(q=>Math.abs(q.y-(a.y+slope*(q.x-a.x)))<=Math.max(.009,.26*typicalH)&&q.w>=typicalW*.48&&q.w<=typicalW*2&&q.h>=typicalH*.48&&q.h<=typicalH*2).sort((x,y)=>x.x-y.x);
  const groups=[];let run=[];
  for(const q of near){if(run.length&&q.x-run.at(-1).x>2.6*typicalW){groups.push(run);run=[]}run.push(q)}if(run.length)groups.push(run);
  for(const g of groups){
   if(!counts.includes(g.length)||g.length<4||g.at(-1).x-g[0].x<.23)continue;
   const mw=median(g.map(q=>q.w)),mh=median(g.map(q=>q.h)),gaps=g.slice(1).map((q,k)=>q.x-g[k].x);
   if(gaps.some(gap=>gap<.28*mw||gap>2.5*mw)||g.some(q=>q.w<mw*.5||q.w>mw*1.9||q.h<mh*.5||q.h>mh*1.9))continue;
   const ids=g.map(q=>q.i).sort((x,y)=>x-y),chosen=new Set(ids),others=p.filter(q=>!chosen.has(q.i));
   const y=median(g.map(q=>q.y)),size=median(g.map(q=>q.area));
   if(others.length){
    if(others.length>=4&&y<.52)continue;
    const upper=others.filter(q=>q.y<y-.035),nextToOrBelow=others.filter(q=>q.y>=y-.035);
    if(nextToOrBelow.length>=Math.max(4,Math.ceil(g.length*.5)))continue; const similar=others.filter(q=>Math.abs(q.y-(a.y+slope*(q.x-a.x)))<mh*2.2&&q.area>=size*.65&&q.area<=size*1.55&&q.x>=g[0].x-mw&&q.x<=g.at(-1).x+mw);if(similar.length>=Math.max(4,Math.ceil(g.length*.55)))continue;
    if(upper.length>=3&&size<median(upper.map(q=>q.area))*.75)continue;
   }
   const alignment=median(g.map(q=>Math.abs(q.y-(a.y+slope*(q.x-a.x)))))/Math.max(.001,mh);
   const confidence=g.reduce((sum,q)=>sum+q.d.confidence,0)/g.length;
   const score=2.1*y+.55*confidence+.10*g.length-1.3*alignment+Math.min(.55,Math.sqrt(size)*6);
   const key=ids.join(',');if(!rows.has(key)||rows.get(key).score<score)rows.set(key,{g,ids,score});
  }
 }
 const candidates=[...rows.values()].sort((a,b)=>b.score-a.score),top=candidates[0];
 const unassigned={zones:{unassigned:p.map(q=>q.d)},completeZones:[],rejected:[],autoStatus:'uncertain',autoRegion:null,autoPublic:false};
 if(!top)return unassigned;
 const competitor=candidates.find(q=>q.ids.filter(id=>top.ids.includes(id)).length/Math.min(q.ids.length,top.ids.length)<.8);
 if(competitor&&top.score-competitor.score<.35)return unassigned;
 const selected=new Set(top.ids),hand=top.g.map(q=>q.d),other=p.filter(q=>!selected.has(q.i)).map(q=>q.d);
 let autoRegion;
 try{autoRegion=rectangle(Math.min(...hand.map(d=>d.box[0]))-.007,Math.min(...hand.map(d=>d.box[1]))-.007,Math.max(...hand.map(d=>d.box[2]))+.007,Math.max(...hand.map(d=>d.box[3]))+.007)}catch{return unassigned}
 const valid=hand.every(d=>Number.isInteger(d.tile)&&d.tile>=0&&d.tile<28&&d.confidence>=.8)&&hand.every(d=>hand.filter(q=>q.tile===d.tile).length<=4);
 return {zones:{hand,autoPublic:other},completeZones:valid?['hand']:[],rejected:[],autoStatus:valid?'detected':'uncertain',autoRegion,autoPublic:valid&&ownMeldCount===0};
}
// A tile slightly apart from a complete concealed row may be the fresh draw.
// It is never added to public counts while ownership is ambiguous. Promote
// only with a recent stable hand at the same position and stable public context.
export function inferAutoTable(detections,options={}){
 const result=inferRowTable(detections,options),row=result.zones.hand,others=result.zones.autoPublic;
 const wanted=Array.isArray(options.expectedHand)?options.expectedHand:[options.expectedHand??13,options.expectedHand??14];
 if(result.autoStatus!=='detected'||!row||!others||row.length!==Math.min(...wanted)||!wanted.includes(row.length+1))return result;
 const points=row.map(normalizedBox).sort((a,b)=>a.x-b.x),first=points[0],last=points.at(-1);
 if(!first||!last||last.x-first.x<.15)return result;
 const mw=median(points.map(q=>q.w)),mh=median(points.map(q=>q.h)),slope=(last.y-first.y)/(last.x-first.x);
 const near=others.map(normalizedBox).filter(q=>q&&q.w>=mw*.65&&q.w<=mw*1.5&&q.h>=mh*.65&&q.h<=mh*1.5&&Math.abs(q.y-first.y-slope*(q.x-first.x))<=mh*.23&&((q.x<first.x&&first.x-q.x<=mw*4.5)||(q.x>last.x&&q.x-last.x<=mw*4.5)));
 if(!near.length)return result;
 const previous=options.previous,oldHand=previous?.zones?.hand??[],oldPublic=previous?.zones?.autoPublic??[];
 const same=(a,b)=>a.tile===b.tile&&a.confidence>=.8&&b.confidence>=.8&&Array.isArray(a.box)&&Array.isArray(b.box)&&Math.abs((a.box[0]+a.box[2]-b.box[0]-b.box[2])/2)<=mw*.55&&Math.abs((a.box[1]+a.box[3]-b.box[1]-b.box[3])/2)<=mh*.30;
 const matchSet=(a,b)=>{if(a.length!==b.length)return false;const remaining=[...b];return a.every(d=>{const i=remaining.findIndex(q=>same(d,q));if(i<0)return false;remaining.splice(i,1);return true;});};
 const priorTrusted=previous?.completeZones?.includes('hand')&&previous.autoPublic===true;
 if(priorTrusted&&near.every(q=>oldPublic.some(d=>same(q.d,d))))return result;
 if(near.length===1&&priorTrusted){
  const candidate=near[0],d=candidate.d,remaining=others.filter((_,i)=>i!==candidate.i);
  const combined=[...row,d].sort((a,b)=>a.x-b.x);
  const sameOldRow=matchSet(row,oldHand),sameOldFull=matchSet(combined,oldHand);
  const knownPublic=oldPublic.some(q=>same(d,q));
  if(Number.isInteger(d.tile)&&d.tile>=0&&d.tile<28&&d.confidence>=.8&&!knownPublic&&(sameOldRow||sameOldFull)&&matchSet(remaining,oldPublic)&&combined.every(t=>combined.filter(v=>v.tile===t.tile).length<=4)){
   const box=rectangle(Math.min(...combined.map(t=>t.box[0]))-.007,Math.min(...combined.map(t=>t.box[1]))-.007,Math.max(...combined.map(t=>t.box[2]))+.007,Math.max(...combined.map(t=>t.box[3]))+.007);
   return {...result,zones:{hand:combined,autoPublic:remaining},completeZones:['hand'],autoRegion:box,drawStatus:'isolated'};
  }
 }
 const ids=new Set(near.map(q=>q.i));return {...result,zones:{hand:row,autoPublic:others.filter((_,i)=>!ids.has(i)),unassigned:near.map(q=>q.d)},completeZones:[],autoStatus:'uncertain',autoPublic:false,drawStatus:'ambiguous'};
}
function multisetDelta(before,after){
 const a=before.map(d=>d.tile),b=after.map(d=>d.tile);
 const remove=(x,y)=>{const k=[...y];return x.filter(t=>{const index=k.indexOf(t);if(index<0)return true;k.splice(index,1);return false})};
 return {added:remove(b,a),removed:remove(a,b)};
}
// Only propose claims when one routed river loses precisely one tile and one
// routed exposed set gains a legal group. Mixed rivers cannot name the discarder.
export function inferClaimTransition(previous,current){
 const seat=['river0','river1','river2','river3'],meldKeys=['ownMeld0','opponentMeld1','opponentMeld2','opponentMeld3'];
 const all=[...seat,...meldKeys];
 if(!previous||!current||!all.every(k=>Array.isArray(previous[k])&&Array.isArray(current[k])))return null;
 if(all.some(k=>[...previous[k],...current[k]].some(d=>!Number.isInteger(d.tile)||d.tile<0||d.tile>27||d.confidence<.8)))return null;
 const rivers=seat.map(k=>multisetDelta(previous[k],current[k])),melds=meldKeys.map(k=>multisetDelta(previous[k],current[k]));
 const lost=rivers.map((d,i)=>({d,i})).filter(x=>x.d.removed.length||x.d.added.length),gained=melds.map((d,i)=>({d,i})).filter(x=>x.d.removed.length||x.d.added.length);
 if(lost.length!==1||gained.length!==1)return null;
 const {d:river,i:from}=lost[0],{d:meld,i:to}=gained[0];
 if(from===to||river.removed.length!==1||river.added.length||meld.removed.length||![3,4].includes(meld.added.length)||!meld.added.includes(river.removed[0]))return null;
 const t=[...meld.added].sort((a,b)=>a-b);let kind=null;
 if(t.every(x=>x===t[0]))kind=t.length===4?'杠':'碰';
 else if(t.length===3&&t[0]<27&&Math.floor(t[0]/9)===Math.floor(t[2]/9)&&t[1]===t[0]+1&&t[2]===t[1]+1&&(from+1)%4===to)kind='吃';
 return kind?{kind,tile:river.removed[0],from,to}:null;
}
