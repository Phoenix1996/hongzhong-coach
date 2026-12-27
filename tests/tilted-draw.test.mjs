import test from 'node:test';
import assert from 'node:assert/strict';
import {inferAutoTable} from '../regions.mjs';
import {StableTable,AutomaticAdvice} from '../vision.mjs';
import {parse,analyze14} from '../engine.mjs';
const box=(tile,x,y=.68)=>({tile,confidence:.96,box:[x,y,x+.037,y+.16]});
const row=parse('123456789m111p2s').map((t,i)=>box(t,.07+i*.05));
const rotate=d=>{const [l,t,r,b]=d.box;return {...d,box:[1-b,l,1-t,r]};};
function rig(transform=d=>d){
 const advisor=new AutomaticAdvice(),handGate=new StableTable(),tableGate=new StableTable();
 let previous=null;
 return detections=>{
  const mapped=inferAutoTable(detections.map(transform),{previous});
  const table=tableGate.update(mapped),hand=handGate.update({zones:{hand:mapped.zones.hand},completeZones:mapped.completeZones});
  if(table.snapshot?.publicObserved&&['stable','unchanged'].includes(table.status))previous=mapped;
  return {mapped,advice:advisor.update(table,hand)};
 };
}
test('tilted separated draw near threshold pauses advice instead of becoming public',()=>{
 for(const orient of [d=>d,rotate]){
  for(const draw of [box(27,.77,.718),box(27,.77,.720),box(27,.84,.68)]){
   const frame=rig(orient);for(let i=0;i<3;i++)frame(row);
   for(let i=0;i<3;i++){
    const {mapped,advice}=frame([...row,draw]);
    assert.equal(mapped.drawStatus,'ambiguous');
    assert.equal(mapped.zones.autoPublic.length,0);
    assert.equal(mapped.zones.unassigned.length,1);
    assert.equal(advice.status,'waiting');
   }
   const strict=box(27,.77,.716);
   for(let i=0;i<2;i++)assert.equal(frame([...row,strict]).advice.status,'waiting');
   const {advice}=frame([...row,strict]);
   assert.equal(advice.snapshot.hand.length,14);
   assert.deepEqual(advice.snapshot.visible,[]);
   assert.equal(analyze14(advice.snapshot.hand).won,true);
  }
 }
});
test('known public tile remains public; camera shifts never promote a new uncertain tile',()=>{
 const known=box(12,.84,.68),prior=inferAutoTable(row);
 const past={...prior,zones:{...prior.zones,autoPublic:[known]}};
 const observed=inferAutoTable([...row,known],{previous:past});
 assert.equal(observed.zones.autoPublic.length,1);
 assert.equal(observed.zones.hand.length,13);
 const draw=box(27,.77,.718);
 const mixed=inferAutoTable([...row,known,draw],{previous:past});
 assert.equal(mixed.drawStatus,'ambiguous');
 assert.deepEqual(mixed.zones.autoPublic.map(d=>d.tile),[12]);
 assert.deepEqual(mixed.zones.unassigned.map(d=>d.tile),[27]);
 const shift=d=>({...d,box:d.box.map((v,i)=>i%2?v-.055:v)});
 const shifted=inferAutoTable([...row.map(shift),shift(box(27,.77,.716))],{previous:prior});
 assert.equal(shifted.drawStatus,'ambiguous');
 assert.equal(shifted.completeZones.length,0);
});
