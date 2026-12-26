import test from 'node:test';import assert from 'node:assert/strict';import {StableHand,StableTable} from '../vision.mjs';
const frames=[{tile:1,x:10,confidence:.96},{tile:27,x:0,confidence:.91}];
test('三帧连续稳定才采纳，重复不再触发',()=>{const s=new StableHand();assert.equal(s.update(frames).status,'stabilizing');assert.equal(s.update(frames).status,'stabilizing');assert.deepEqual(s.update(frames),{status:'stable',tiles:[27,1]});assert.equal(s.update(frames).status,'unchanged')});
test('低置信度和超过四张不采纳',()=>{const s=new StableHand({frames:1});assert.equal(s.update([{tile:1,x:0,confidence:.1}]).status,'uncertain');assert.equal(s.update(Array.from({length:5},(_,i)=>({tile:1,x:i,confidence:1}))).status,'uncertain')});
test('画面变化重新等待',()=>{const s=new StableHand();s.update(frames);s.update(frames);assert.equal(s.update([{tile:2,x:0,confidence:.9}]).status,'stabilizing')});

test('完整牌桌快照覆盖而非重复累计',()=>{const s=new StableTable({frames:1});let f={completeZones:['hand','river0','river1','river2','river3','opponentMelds','ownMelds'],zones:{hand:frames,river0:[{tile:1,x:0,confidence:.99}],river1:[],river2:[],river3:[],opponentMelds:[],ownMelds:[]}};let a=s.update(f);assert.equal(a.snapshot.visible.length,1);assert.equal(s.update(f).status,'unchanged');f.zones.river0.push({tile:2,x:1,confidence:.99});assert.deepEqual(s.update(f).snapshot.visible,[1,2])});
test('部分覆盖不清空原有牌海',()=>{let a=new StableTable({frames:1}).update({completeZones:['hand'],zones:{hand:frames}});assert.equal(a.snapshot.completeTable,false);assert.equal(a.snapshot.visible,null)});
test('混合乱序弃牌作为公开快照，不重复累加或假定座位',()=>{const gate=new StableTable({frames:1});const hand=[{tile:1,x:.1,confidence:.9}],riverMix=[{tile:6,x:.6,confidence:.9},{tile:3,x:.3,confidence:.9},{tile:6,x:.2,confidence:.9}];let f={completeZones:['hand','riverMix','opponentMelds','ownMelds'],zones:{hand,riverMix,opponentMelds:[],ownMelds:[]}};assert.deepEqual(gate.update(f).snapshot.visible,[3,6,6]);f.zones.riverMix.reverse();assert.equal(gate.update(f).status,'unchanged')});

test('自动公开牌只作为当前可见快照，不标记完整牌桌且不累积',()=>{const gate=new StableTable({frames:1});const f={autoPublic:true,completeZones:['hand'],zones:{hand:frames,autoPublic:[{tile:8,x:.5,confidence:.9},{tile:4,x:.4,confidence:.91}]}};let a=gate.update(f);assert.equal(a.snapshot.completeTable,false);assert.equal(a.snapshot.publicObserved,true);assert.deepEqual(a.snapshot.visible,[4,8]);assert.equal(gate.update(f).status,'unchanged');f.zones.autoPublic=[{tile:8,x:.5,confidence:.9}];assert.deepEqual(gate.update(f).snapshot.visible,[8]);f.zones.autoPublic=[{tile:8,x:.5,confidence:.5}];assert.deepEqual(gate.update(f).snapshot.visible,[]);f.zones.autoPublic=[{tile:8,x:.5,confidence:.95},{tile:9,x:.6,confidence:.5}];assert.deepEqual(gate.update(f).snapshot.visible,[8])});


test('稳定手牌立即自动分析，公开区变化时回退并去重',async()=>{
 const {AutomaticAdvice}=await import('../vision.mjs'),advisor=new AutomaticAdvice(),handGate=new StableTable(),tableGate=new StableTable();
 const hand=Array.from({length:14},(_,i)=>({tile:i%9,x:.04+i*.065,confidence:.95}));
 const mapped={autoPublic:true,completeZones:['hand'],zones:{hand,autoPublic:[{tile:0,x:.5,confidence:.95}]}};
 const evalFrame=()=>advisor.update(tableGate.update(mapped),handGate.update({zones:{hand:mapped.zones.hand},completeZones:mapped.completeZones}));
 assert.equal(evalFrame().status,'waiting');mapped.zones.autoPublic=[{tile:10,x:.5,confidence:.95}];
 assert.equal(evalFrame().status,'waiting');mapped.zones.autoPublic=[{tile:11,x:.5,confidence:.95}];
 let out=evalFrame();assert.equal(out.status,'update');assert.equal(out.snapshot.visible,null);assert.equal(out.snapshot.hand.length,14);
 assert.equal(evalFrame().status,'unchanged');out=evalFrame();assert.equal(out.status,'update');assert.deepEqual(out.snapshot.visible,[11]);
 mapped.zones.autoPublic=[{tile:12,x:.5,confidence:.95}];out=evalFrame();assert.equal(out.status,'update');assert.equal(out.snapshot.visible,null);
 mapped.completeZones=[];assert.equal(evalFrame().status,'waiting');
 mapped.completeZones=['hand'];assert.equal(evalFrame().status,'waiting');assert.equal(evalFrame().status,'waiting');assert.equal(evalFrame().status,'update');
});

test('连续13→分离14→打出后13 的自动建议不会把摸牌计成公开牌',async()=>{
 const {AutomaticAdvice}=await import('../vision.mjs'),{inferAutoTable}=await import('../regions.mjs'),{parse,analyze14}=await import('../engine.mjs');
 const advisor=new AutomaticAdvice(),handGate=new StableTable(),tableGate=new StableTable();
 const row=parse('123456789m111p2s').map((tile,i)=>({tile,confidence:.96,box:[.07+i*.05,.68,.107+i*.05,.84]}));
 const draw={tile:27,confidence:.96,box:[.77,.68,.807,.84]};
 let previous=null;
 function frame(detections){
  const mapped=inferAutoTable(detections,{previous}),table=tableGate.update(mapped),hand=handGate.update({zones:{hand:mapped.zones.hand},completeZones:mapped.completeZones});
  if(table.snapshot?.publicObserved&&['stable','unchanged'].includes(table.status))previous=mapped;
  return advisor.update(table,hand);
 }
 assert.equal(frame(row).status,'waiting');assert.equal(frame(row).status,'waiting');assert.equal(frame(row).snapshot.hand.length,13);
 assert.equal(frame([...row,draw]).status,'waiting');assert.equal(frame([...row,draw]).status,'waiting');
 const win=frame([...row,draw]);assert.equal(win.status,'update');assert.equal(win.snapshot.hand.length,14);assert.deepEqual(win.snapshot.visible,[]);assert.equal(analyze14(win.snapshot.hand).won,true);
 assert.equal(frame([...row,draw]).status,'unchanged');
 assert.equal(frame(row).status,'waiting');frame(row);assert.equal(frame(row).snapshot.hand.length,13);
 assert.equal(frame(row.slice(0,12)).status,'waiting');
});
