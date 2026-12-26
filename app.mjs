import {setupVision} from './vision.mjs';
import {names,RED,parse,analyze13,analyze14,claims,defaults,seen} from './engine.mjs';
const el=x=>document.getElementById(x), hand=[];let observedVisible=null;const tile=(n,fn)=>{let b=document.createElement('button');b.className='tile'+(n===RED?' red':'');b.textContent=names[n];b.onclick=fn;return b};
function draw(){el('hand').replaceChildren(...hand.map((n,i)=>{const b=tile(n,()=>{hand.splice(i,1);draw()});b.dataset.tile=String(n);return b}));el('count').textContent=hand.length+' 张';if(el('quickAdviceText'))el('quickAdviceText').textContent='手牌已变化 · 等待分析';if(el('adviceBasis'))el('adviceBasis').textContent='等待分析';}
for(let n=0;n<28;n++)el('palette').append(tile(n,()=>{if(hand.length<14&&hand.filter(t=>t===n).length<4){hand.push(n);draw()}}));
el('offer').append(new Option('无',''));names.forEach((n,i)=>el('offer').append(new Option(n,i)));
el('undo').onclick=()=>{hand.pop();draw()};el('clear').onclick=()=>{hand.length=0;draw()};el('example').onclick=()=>{hand.splice(0,hand.length,...parse('12345789m113p26sz'));draw()};
const pct=p=>p===null?'尚非听牌':(100*p).toFixed(1)+'%';
function card(title,r){let a=document.createElement('article');let b=document.createElement('b');b.textContent=title+' · '+(r.shanten<0?'已胡':r.shanten===0?'听牌':r.shanten+' 向听')+' · 有效 '+r.count+' 张';a.append(b);let p=document.createElement('p');p.textContent=r.effective.map(t=>names[t.tile]+'×'+t.left).join('、')||'无可见有效牌';a.append(p);let q=document.createElement('small');q.textContent='下次自摸：'+pct(r.nextSelfDrawWin)+'；固定等待牌型下3次摸牌：'+pct(r.threeSelfDrawFixedWait);a.append(q);return a}
function clearHighlight(){for(const b of el('hand').children){b.classList.remove('recommended');b.removeAttribute('aria-description');}}
function pauseAdvice(){if(el('quickAdviceText').textContent==='手牌未稳定，暂停建议')return;clearHighlight();el('quickAdviceText').textContent='手牌未稳定，暂停建议';el('adviceBasis').textContent='请保持手牌完整可见';const p=document.createElement('p');p.className='note';p.textContent='等待连续画面确认手牌';el('result').replaceChildren(p);}
function analyze(automatic=false){clearHighlight();let result=el('result'),h=document.createElement('h2');h.textContent='出牌建议';result.replaceChildren(h);el('quickAdviceText').textContent='分析中…';el('adviceBasis').textContent='核对当前手牌';try{
 let visible=[],basis='仅手牌';const melds=el('melds').value.split(/[;；]/).map(s=>s.trim()).filter(Boolean).map(parse),rule={...defaults,chi:el('chi').checked,sevenPairs:el('pairs').checked,quadAsTwoPairs:el('quad').checked,discardRed:el('red').checked};
 const manual=el('visible').value.trim();try{visible=manual?parse(manual):(observedVisible??[]);seen(hand,melds,visible);basis=manual?'手牌 + 手动公开牌':visible.length?'手牌 + '+visible.length+' 张可见牌':'仅手牌';}catch(e){if(!automatic)throw e;visible=[];seen(hand,melds,visible);basis='仅手牌（公开牌待核对）';}
 el('adviceBasis').textContent=basis;
 if(!automatic&&el('offer').value!==''){for(const r of claims(hand,Number(el('offer').value),el('up').checked,melds,visible,rule))result.append(card(({pass:'不操作',chi:'吃',peng:'碰',kong:'杠后补牌'})[r.kind]+(r.tiles.length?' '+r.tiles.map(t=>names[t]).join(' '):'')+(r.tile!==undefined?' 再打'+names[r.tile]:''),r))}
 else if(hand.length===14-3*melds.length){let r=analyze14(hand,melds,visible,rule);if(r.won){let b=document.createElement('b');b.textContent='当前牌型可胡（自摸）';result.append(b)}if(!r.won&&r.choices.length){const best=r.choices[0];for(const b of el('hand').children)if(Number(b.dataset.tile)===best.tile){b.classList.add('recommended');b.setAttribute('aria-description','推荐打出');}}
 for(const [i,c] of r.choices.entries())result.append(card((i===0&&!r.won?'首选打 ':'打 ')+names[c.tile],c));}
 else result.append(card('等待摸牌',analyze13(hand,melds,visible,rule)));}catch(e){let p=document.createElement('p');p.className='err';p.textContent=e.message;result.append(p)}finally{el('quickAdviceText').textContent=result.querySelector('b')?.textContent??result.querySelector('.err')?.textContent??'等待有效手牌'}};
el('analyze').onclick=()=>analyze(false);
draw();
const compact=tiles=>tiles.map(t=>t===RED?'z':(t%9+1)+'mps'[Math.floor(t/9)]).join(' ');

import {zoneNames} from './regions.mjs';
const showKnown=()=>{try{const manual=el('visible').value.trim();el('knownCount').textContent=manual?parse(manual).length+' 张手动公开牌':observedVisible!==null?observedVisible.length+' 张当前可见牌（自动）':'0 张确认公开牌'}catch{el('knownCount').textContent='格式待修正'}};
const miniTile=d=>{const item=document.createElement('span');item.className='tile mini'+(d.tile===RED?' red':'')+(d.confidence<.8||d.tile<0?' uncertain':'');item.textContent=names[d.tile]??'?';item.title=Math.round(d.confidence*100)+'%';return item};
let observationKey='';
function drawObservation(mapped,{inspect=false}={}){
 const rows=el('zoneList');if(!mapped){observedVisible=null;showKnown();rows.replaceChildren();el('candidateHand').hidden=true;el('candidateHand').replaceChildren();observationKey='';el('observedCount').textContent='候选 0';el('observationState').textContent='尚未识别，将自动区分手牌及其他可见牌。';return}
 const entries=Object.entries(mapped.zones).filter(([k])=>Object.hasOwn(zoneNames,k));
 if(mapped.autoStatus&&!mapped.autoPublic&&observedVisible!==null){observedVisible=null;showKnown();el('quickAdviceText').textContent='公开牌识别变化 · 等待分析';}
 const key=JSON.stringify([inspect,mapped.autoStatus,entries.map(([k,ds])=>[k,ds.map(d=>[d.tile,d.confidence>=.8])]),mapped.rejected.length]);
 if(key===observationKey)return;observationKey=key;
 const count=entries.filter(([k])=>k!=='hand').reduce((sum,[,ds])=>sum+ds.length,0);
 el('observedCount').textContent=(mapped.zones.unassigned?'待归属 ':'公开候选 ')+count;
 el('observationState').textContent=inspect?'当前单区近景；候选仅供核对。':mapped.autoStatus==='uncertain'?'尚未可靠区分自己的牌；暂不将其余牌用于计算。':mapped.autoStatus?'自动区分手牌和其他可见牌；稳定高置信牌计入，低置信牌不计入。':'公开候选未计入，确认后才更新。'+(mapped.rejected.length?' 有跨区牌待检查。':'');
 const raw=entries.find(([k])=>k==='hand')?.[1];const handPreview=el('candidateHand');handPreview.hidden=!raw;handPreview.replaceChildren();if(raw){const label=document.createElement('span');label.textContent='候选 '+raw.length+' 张';handPreview.append(label,...[...raw].sort((a,b)=>a.x-b.x).map(miniTile))}rows.replaceChildren(...entries.filter(([k])=>k!=='hand').map(([k,ds])=>{const row=document.createElement('div');row.className='zone-row';const label=document.createElement('span');label.className='zone-label';label.textContent=(k==='hand'?'手牌候选':zoneNames[k])+' '+ds.length;const list=document.createElement('div');list.className='zone-tiles';if(ds.length){const order=k==='hand'?[...ds].sort((a,b)=>a.x-b.x):[...ds].sort((a,b)=>a.tile-b.tile);list.append(...order.map(miniTile));}else{const empty=document.createElement('span');empty.className='zone-empty';empty.textContent='未检测到（不代表无牌）';list.append(empty)}row.append(label,list);return row;}));
}
el('visible').addEventListener('input',showKnown);showKnown();

setupVision({onObservation:drawObservation,onSnapshot:snapshot=>{hand.splice(0,hand.length,...snapshot.hand);if(snapshot.completeTable){observedVisible=null;el('visible').value=compact(snapshot.visible);el('melds').value=snapshot.melds.map(compact).join(';');showKnown()}else if(snapshot.publicObserved){observedVisible=snapshot.visible;showKnown()}else{observedVisible=null;showKnown()}draw()},onAutoAdvice:()=>analyze(true),onAdvicePaused:pauseAdvice});

// Native Android immersive display and orientation controls. Browser builds
// follow device orientation and use the standard Fullscreen API if available.
const display=window.HongzhongDisplay,orientationControl=el('orientationSelect'),fullButton=el('fullscreenToggle');
let fullView=false;
const showFullState=active=>{fullView=active;fullButton.textContent=active?'退出全屏':'全屏';fullButton.setAttribute('aria-pressed',String(active));};
if(display){orientationControl.hidden=false;fullButton.hidden=false;orientationControl.onchange=()=>display.setOrientation(orientationControl.value);fullButton.onclick=()=>{display.setFullscreen(!fullView);showFullState(!fullView);};}
else if(document.fullscreenEnabled&&document.documentElement.requestFullscreen){fullButton.hidden=false;fullButton.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{showFullState(!!document.fullscreenElement);}};document.addEventListener('fullscreenchange',()=>showFullState(!!document.fullscreenElement));}
