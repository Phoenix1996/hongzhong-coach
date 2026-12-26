import test from 'node:test';import assert from 'node:assert/strict';import {StableHand} from '../vision.mjs';
const frames=[{tile:1,x:10,confidence:.96},{tile:27,x:0,confidence:.91}];
test('三帧连续稳定才采纳，重复不再触发',()=>{const s=new StableHand();assert.equal(s.update(frames).status,'stabilizing');assert.equal(s.update(frames).status,'stabilizing');assert.deepEqual(s.update(frames),{status:'stable',tiles:[27,1]});assert.equal(s.update(frames).status,'unchanged')});
test('低置信度和超过四张不采纳',()=>{const s=new StableHand({frames:1});assert.equal(s.update([{tile:1,x:0,confidence:.1}]).status,'uncertain');assert.equal(s.update(Array.from({length:5},(_,i)=>({tile:1,x:i,confidence:1}))).status,'uncertain')});
test('画面变化重新等待',()=>{const s=new StableHand();s.update(frames);s.update(frames);assert.equal(s.update([{tile:2,x:0,confidence:.9}]).status,'stabilizing')});
