import {setupVision} from './vision.mjs';
import {names,RED,parse,analyze13,analyze14,claims,defaults} from './engine.mjs';
const el=x=>document.getElementById(x), hand=[];const tile=(n,fn)=>{let b=document.createElement('button');b.className='tile'+(n===RED?' red':'');b.textContent=names[n];b.onclick=fn;return b};
function draw(){el('hand').replaceChildren(...hand.map((n,i)=>tile(n,()=>{hand.splice(i,1);draw()})));el('count').textContent=hand.length+' 张';}
for(let n=0;n<28;n++)el('palette').append(tile(n,()=>{if(hand.length<14&&hand.filter(t=>t===n).length<4){hand.push(n);draw()}}));
el('offer').append(new Option('无',''));names.forEach((n,i)=>el('offer').append(new Option(n,i)));
el('undo').onclick=()=>{hand.pop();draw()};el('clear').onclick=()=>{hand.length=0;draw()};el('example').onclick=()=>{hand.splice(0,hand.length,...parse('12345789m113p26sz'));draw()};
const pct=p=>p===null?'尚非听牌':(100*p).toFixed(1)+'%';
function card(title,r){let a=document.createElement('article');let b=document.createElement('b');b.textContent=title+' · '+(r.shanten<0?'已胡':r.shanten===0?'听牌':r.shanten+' 向听')+' · 有效 '+r.count+' 张';a.append(b);let p=document.createElement('p');p.textContent=r.effective.map(t=>names[t.tile]+'×'+t.left).join('、')||'无可见有效牌';a.append(p);let q=document.createElement('small');q.textContent='下次自摸：'+pct(r.nextSelfDrawWin)+'；固定等待牌型下3次摸牌：'+pct(r.threeSelfDrawFixedWait);a.append(q);return a}
el('analyze').onclick=()=>{let result=el('result'),h=document.createElement('h2');h.textContent='训练建议';result.replaceChildren(h);try{
 const visible=parse(el('visible').value),melds=el('melds').value.split(/[;；]/).map(s=>s.trim()).filter(Boolean).map(parse),rule={...defaults,chi:el('chi').checked,sevenPairs:el('pairs').checked,quadAsTwoPairs:el('quad').checked,discardRed:el('red').checked};
 if(el('offer').value!==''){for(const r of claims(hand,Number(el('offer').value),el('up').checked,melds,visible,rule))result.append(card(({pass:'不操作',chi:'吃',peng:'碰',kong:'杠后补牌'})[r.kind]+(r.tiles.length?' '+r.tiles.map(t=>names[t]).join(' '):'')+(r.tile!==undefined?' 再打'+names[r.tile]:''),r))}
 else if(hand.length===14-3*melds.length){let r=analyze14(hand,melds,visible,rule);if(r.won){let b=document.createElement('b');b.textContent='当前牌型可胡（自摸）';result.append(b)}for(const c of r.choices)result.append(card('打 '+names[c.tile],c));}
 else result.append(card('当前牌型',analyze13(hand,melds,visible,rule)));}catch(e){let p=document.createElement('p');p.className='err';p.textContent=e.message;result.append(p)}};
draw();
const compact=tiles=>tiles.map(t=>t===RED?'z':(t%9+1)+'mps'[Math.floor(t/9)]).join(' ');
setupVision({onSnapshot:snapshot=>{hand.splice(0,hand.length,...snapshot.hand);if(snapshot.completeTable){el('visible').value=compact(snapshot.visible);el('melds').value=snapshot.melds.map(compact).join(';')}draw()}});