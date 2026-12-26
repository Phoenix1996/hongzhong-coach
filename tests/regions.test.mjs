import test from 'node:test';import assert from 'node:assert/strict';import {rectangle,mapDetections,validRegion,remapCropped,cropPixels,inferAutoTable,inferClaimTransition} from '../regions.mjs';
const h=rectangle(.1,.6,.9,.9),d={tile:0,confidence:.95,box:[.2,.7,.25,.8]};
test('区域归属与预期张数门槛',()=>{const regions={hand:h};let x=mapDetections([d],regions,{expectedHand:1});assert.deepEqual(x.completeZones,['hand']);assert.equal(x.zones.hand[0].tile,0);assert.equal(mapDetections([d],regions,{expectedHand:13}).completeZones.length,0)});
test('区域不能重叠，跨边界候选拒绝',()=>{assert.equal(validRegion({hand:h},'river0',rectangle(.2,.7,.4,.8)),false);let x=mapDetections([{...d,box:[.2,.58,.3,.62]}],{hand:h},{expectedHand:1});assert.equal(x.rejected.length,1);assert.equal(x.completeZones.length,0)});
test('四家牌海必须明确覆盖才能生成完整观察',()=>{let x=mapDetections([d],{hand:h},{expectedHand:1,full:true});assert.deepEqual(x.completeZones,['hand']);});

test('近景裁剪推理框回映射到原始帧',()=>{let [d]=remapCropped([{tile:0,confidence:.9,box:[0,0,1,1]}],rectangle(.1,.6,.9,.9));assert.deepEqual(d.box,[.1,.6,.9,.9])});
test('从高分辨率原图裁剪，远端牌区保留原始细节',()=>{let c=cropPixels(4000,3000,rectangle(.4,.1,.6,.2));assert.deepEqual([c.x,c.y,c.width,c.height],[1500,225,1000,450]);assert.deepEqual([c.outW,c.outH],[640,288]);assert.deepEqual(c.normalized,{left:.375,top:.075,right:.625,bottom:.225})});
test('全图压缩尺寸和边缘裁剪不越界',()=>{let c=cropPixels(1280,720);assert.deepEqual([c.outW,c.outH],[640,360]);let b=cropPixels(1280,720,rectangle(0,0,.1,.2));assert.equal(b.x,0);assert.equal(b.y,0);assert.ok(b.width<=1280&&b.height<=720)});

test('混合牌海允许散乱候选且不与四座位牌海同时定义',()=>{const regions={hand:rectangle(.1,.72,.9,.95),riverMix:rectangle(.1,.2,.9,.66),opponentMeld1:rectangle(0,0,.1,.1),opponentMeld2:rectangle(.2,0,.4,.1),opponentMeld3:rectangle(.8,0,1,.1)};let frames=[{tile:1,confidence:.95,box:[.3,.8,.35,.9]},{tile:6,confidence:.94,box:[.6,.3,.66,.4]},{tile:2,confidence:.92,box:[.2,.5,.25,.56]},{tile:6,confidence:.93,box:[.5,.5,.55,.56]}];let out=mapDetections(frames,regions,{full:true,expectedHand:1});assert.ok(out.completeZones.includes('riverMix'));assert.deepEqual(out.zones.riverMix.map(d=>d.tile),[6,2,6]);assert.equal(validRegion(regions,'river0',rectangle(.1,.02,.2,.12)),false);assert.equal(validRegion({river0:rectangle(.1,.05,.2,.15)},'riverMix',rectangle(.4,.3,.9,.7)),false)});

test('自动识别斜向13张近端手牌和散乱公开牌，完全无需手动画框',()=>{const tile=(t,x,y,w=.047,h=.105)=>({tile:t,confidence:.94,box:[x-w/2,y-h/2,x+w/2,y+h/2]});const hand=Array.from({length:13},(_,i)=>tile(i%9,.13+i*.055,.67+i*.007));const others=[tile(19,.23,.36,.033,.055),tile(7,.65,.45,.034,.055),tile(12,.42,.22,.029,.052)];const r=inferAutoTable([...others,...hand].reverse());assert.equal(r.autoStatus,'detected');assert.equal(r.zones.hand.length,13);assert.equal(r.zones.autoPublic.length,3);assert.ok(r.autoRegion);assert.equal(r.autoPublic,true)});
test('自动切换摸牌前后，缺牌和低置信度时不提交',()=>{const row=n=>Array.from({length:n},(_,i)=>({tile:i%9,confidence:.94,box:[.1+i*.054,.67,.145+i*.054,.78]}));assert.equal(inferAutoTable(row(14)).zones.hand.length,14);assert.equal(inferAutoTable(row(12)).autoStatus,'uncertain');let low=row(13);low[5].confidence=.52;assert.equal(inferAutoTable(low).autoStatus,'uncertain');assert.equal(inferAutoTable(row(10),{expectedHand:[10,11],ownMeldCount:1}).autoPublic,false)});
test('两组临近等价手牌候选不能冒猜',()=>{const row=y=>Array.from({length:13},(_,i)=>({tile:i%9,confidence:.94,box:[.1+i*.055,y,.145+i*.055,y+.04]}));const r=inferAutoTable([...row(.69),...row(.74)]);assert.equal(r.autoStatus,'uncertain')});
test('连续快照仅在有明确座位且合法变动时推断吃碰杠',()=>{const d=t=>({tile:t,confidence:.95,box:[0,0,.1,.1]});const before={river0:[d(3)],river1:[],river2:[],river3:[],ownMeld0:[],opponentMeld1:[],opponentMeld2:[],opponentMeld3:[]};const after={...before,river0:[],opponentMeld1:[d(3),d(3),d(3)]};assert.deepEqual(inferClaimTransition(before,after),{kind:'碰',tile:3,from:0,to:1});assert.deepEqual(inferClaimTransition(before,{...after,opponentMeld1:[d(2),d(3),d(4)]}),{kind:'吃',tile:3,from:0,to:1});assert.deepEqual(inferClaimTransition(before,{...after,opponentMeld1:[d(3),d(3),d(3),d(3)]}),{kind:'杠',tile:3,from:0,to:1});assert.equal(inferClaimTransition({riverMix:[d(3)]},after),null);assert.equal(inferClaimTransition(before,{...after,opponentMeld1:[],opponentMeld2:[d(2),d(3),d(4)]}),null)});

test('稍分离的第14张必须依据最近稳定手牌，混合公开牌不能误计入',async()=>{
 const {parse,analyze14}=await import('../engine.mjs');
 const tiles=parse('123456789m111p2s');
 const box=(tile,x,y=.68)=>({tile,confidence:.96,box:[x,y,x+.037,y+.16]});
 const row=tiles.map((t,i)=>box(t,.07+i*.05)),draw=box(27,.77),inLine=box(27,.72);
 const before=inferAutoTable(row);
 assert.equal(before.zones.hand.length,13);
 assert.equal(analyze14(inferAutoTable([...row,inLine]).zones.hand.map(d=>d.tile)).won,true);
 let unknown=inferAutoTable([...row,draw]);
 assert.equal(unknown.drawStatus,'ambiguous');assert.equal(unknown.completeZones.length,0);assert.equal(unknown.zones.autoPublic.length,0);
 let known=inferAutoTable([...row,draw],{previous:before});
 assert.equal(known.zones.hand.length,14);assert.equal(known.zones.autoPublic.length,0);assert.equal(analyze14(known.zones.hand.map(d=>d.tile)).won,true);
 assert.equal(inferAutoTable([...row,draw],{previous:known}).zones.hand.length,14);
 assert.equal(inferAutoTable(row,{previous:known}).zones.hand.length,13);
 const publicTile={...draw,box:[.77,.68,.807,.84]};
 const prevPublic={...before,zones:{...before.zones,autoPublic:[publicTile]}};
 const publicResult=inferAutoTable([...row,publicTile],{previous:prevPublic});
 assert.equal(publicResult.zones.hand.length,13);assert.equal(publicResult.zones.autoPublic.length,1);
 const movedPublic=box(1,.31,.25);
 let ambiguous=inferAutoTable([...row,draw,movedPublic],{previous:before});
 assert.equal(ambiguous.completeZones.length,0);assert.equal(ambiguous.zones.autoPublic.length,1);
 const distant=box(27,.77,.37);
 assert.equal(inferAutoTable([...row,distant],{previous:before}).zones.autoPublic.length,1);
});

test('竖向孤立手牌可转轴找牌列，混桌不随意换座位',()=>{const row=Array.from({length:14},(_,i)=>({tile:i%9,confidence:.94,box:[.43,.03+i*.065,.55,.10+i*.065]}));const falseOther={tile:-1,confidence:.474,box:[.43,.95,.55,.995]};let r=inferAutoTable([...row,falseOther]);assert.equal(r.autoStatus,'detected');assert.equal(r.zones.hand.length,14);assert.equal(r.zones.autoPublic.length,1);assert.ok(r.autoRegion.right-r.autoRegion.left<.2);row[1].confidence=.656;r=inferAutoTable([...row,falseOther]);assert.equal(r.autoStatus,'uncertain');assert.equal(r.zones.hand.length,14);assert.equal(r.completeZones.length,0)});

test('首次自己副露候选须同时满足手牌移除、近端合法组及公开区对应来牌消失',async()=>{
 const {inferFirstOwnMeld}=await import('../regions.mjs');
 const tile=(t,x,y=.8,w=.04,h=.09)=>({tile:t,confidence:.95,box:[x-w/2,y-h/2,x+w/2,y+h/2]});
 const oldTiles=[3,3,0,1,2,4,5,6,7,8,9,10,11],old=oldTiles.map((t,i)=>tile(t,.05+i*.052));
 const hand=oldTiles.slice(2).map((t,i)=>tile(t,.05+i*.052));const river=[tile(3,.45,.4),tile(12,.55,.3)];
 const exposed=[tile(3,.70),tile(3,.748),tile(3,.796)];
 const before={completeZones:['hand'],autoPublic:true,zones:{hand:old,autoPublic:river}};
 const current={completeZones:['hand'],zones:{hand,autoPublic:[river[1],...exposed]}};
 const stableBefore=inferAutoTable([...old,...river]);const afterBoxes=[...hand,river[1],...exposed];
 assert.equal(stableBefore.autoStatus,'detected');
 assert.equal(inferAutoTable(afterBoxes).autoStatus,'uncertain');
 const shorter=inferAutoTable(afterBoxes,{expectedHand:[10,11],ownMeldCount:1});
 assert.equal(shorter.autoStatus,'detected');assert.equal(inferFirstOwnMeld(stableBefore,shorter).kind,'碰');
 const r=inferFirstOwnMeld(before,current);assert.equal(r.kind,'碰');assert.deepEqual(r.tiles,[3,3,3]);assert.equal(r.source,null);assert.deepEqual(r.visible,[river[1]]);
 assert.equal(inferFirstOwnMeld(before,{...current,zones:{hand,autoPublic:[...river,...exposed]}}),null);
 assert.equal(inferFirstOwnMeld(before,{...current,zones:{hand,autoPublic:[river[1],...exposed.map(x=>({...x,box:x.box.map((y,i)=>i%2?y-.4:y)}))]}}),null);
 assert.equal(inferFirstOwnMeld(before,{...current,zones:{hand,autoPublic:[river[1],...exposed.map((x,i)=>i?x:{...x,confidence:.6})]}}),null);
 assert.equal(inferFirstOwnMeld({...before,autoPublic:false},current),null);
});
test('竖向分离摸牌同样需要同方向稳定前情，恢复原图框坐标',async()=>{
 const {parse,analyze14}=await import('../engine.mjs');
 const box=(tile,x,y=.68)=>({tile,confidence:.96,box:[x,y,x+.037,y+.16]});
 const transform=d=>{const [l,t,r,b]=d.box;return {...d,box:[1-b,l,1-t,r]};};
 const horizontal=parse('123456789m111p2s').map((t,i)=>box(t,.07+i*.05));
 const row=horizontal.map(transform),draw=transform(box(27,.77));
 const before=inferAutoTable(row);assert.equal(before.axis,'vertical');assert.equal(before.zones.hand.length,13);
 const uncertain=inferAutoTable([...row,draw]);assert.equal(uncertain.drawStatus,'ambiguous');assert.equal(uncertain.completeZones.length,0);
 const incorrectAxis=inferAutoTable([...row,draw],{previous:inferAutoTable(horizontal)});assert.equal(incorrectAxis.completeZones.length,0);
 const known=inferAutoTable([...row,draw],{previous:before});assert.equal(known.axis,'vertical');assert.equal(known.zones.hand.length,14);assert.equal(known.zones.autoPublic.length,0);
 assert.deepEqual(known.zones.hand.at(-1).box,draw.box);assert.ok(known.autoRegion.right-known.autoRegion.left<.18);
 assert.equal(analyze14(known.zones.hand.map(d=>d.tile)).won,true);assert.equal(inferAutoTable(row,{previous:known}).zones.hand.length,13);
});
