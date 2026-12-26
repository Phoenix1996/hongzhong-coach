import test from 'node:test';import assert from 'node:assert/strict';import {parse,shanten,analyze13,analyze14,claims,defaults,RED} from '../engine.mjs';
test('普通胡牌和赖子胡牌',()=>{assert.equal(shanten(parse('123456789m111p22s')),-1);assert.equal(shanten(parse('123456789m11p22sz')),-1)});
test('听牌、余牌、精确单次概率',()=>{let r=analyze13(parse('123456789m111p2s'));assert.equal(r.shanten,0);assert.ok(r.effective.some(t=>t.tile===19&&t.left===3));assert.ok(r.effective.some(t=>t.tile===RED));assert.equal(r.nextSelfDrawWin,r.count/r.unseen);assert.ok(r.threeSelfDrawFixedWait>=r.nextSelfDrawWin)});
test('已知弃牌减少有效张',()=>{let h=parse('123456789m111p2s');let a=analyze13(h),b=analyze13(h,[],parse('22s'));assert.equal(a.count-b.count,2)});
test('摸后推荐不打红中',()=>{let r=analyze14(parse('123456789m11p23sz'));assert.ok(r.choices.length);assert.ok(!r.choices.some(x=>x.tile===RED));assert.ok(r.choices.every((x,i,a)=>i===0||x.shanten>=a[i-1].shanten))});
test('七对可配置',()=>{let h=parse('11335577m2244p88s');assert.equal(shanten(h),-1);assert.ok(shanten(h,[],{...defaults,sevenPairs:false})>=0)});
test('上家可以吃，其他家不能吃',()=>{let h=parse('12456789m1122p3s');let a=claims(h,2,true),b=claims(h,2,false);assert.ok(a.some(x=>x.kind==='chi'));assert.ok(!b.some(x=>x.kind==='chi'))});
test('碰和杠合法，杠需要补牌',()=>{let h=parse('111234567m23p45s');let a=claims(h,0,false);assert.ok(a.some(x=>x.kind==='peng'));assert.ok(a.find(x=>x.kind==='kong').replacementDraw)});
test('副露及计数校验',()=>{let r=analyze13(parse('456789m111p2s'),[parse('123m')]);assert.equal(r.shanten,0);assert.throws(()=>analyze13(parse('1111123456789m')),/超过四张/);assert.throws(()=>analyze13(parse('123m')),/手牌数/)});
