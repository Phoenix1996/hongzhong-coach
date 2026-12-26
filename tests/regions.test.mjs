import test from 'node:test';import assert from 'node:assert/strict';import {rectangle,mapDetections,validRegion,remapCropped} from '../regions.mjs';
const h=rectangle(.1,.6,.9,.9),d={tile:0,confidence:.95,box:[.2,.7,.25,.8]};
test('区域归属与预期张数门槛',()=>{const regions={hand:h};let x=mapDetections([d],regions,{expectedHand:1});assert.deepEqual(x.completeZones,['hand']);assert.equal(x.zones.hand[0].tile,0);assert.equal(mapDetections([d],regions,{expectedHand:13}).completeZones.length,0)});
test('区域不能重叠，跨边界候选拒绝',()=>{assert.equal(validRegion({hand:h},'river0',rectangle(.2,.7,.4,.8)),false);let x=mapDetections([{...d,box:[.2,.58,.3,.62]}],{hand:h},{expectedHand:1});assert.equal(x.rejected.length,1);assert.equal(x.completeZones.length,0)});
test('四家牌海必须明确覆盖才能生成完整观察',()=>{let x=mapDetections([d],{hand:h},{expectedHand:1,full:true});assert.deepEqual(x.completeZones,['hand']);});

test('近景裁剪推理框回映射到原始帧',()=>{let [d]=remapCropped([{tile:0,confidence:.9,box:[0,0,1,1]}],rectangle(.1,.6,.9,.9));assert.deepEqual(d.box,[.1,.6,.9,.9])});