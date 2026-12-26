// Original implementation: exact minimum missing natural tiles to a complete form.
// A red joker fills a missing slot. Wait probabilities are conditional, not match odds.
export const RED=27;
export const names=Array.from({length:28},(_,i)=>i===27?'红中':(i%9+1)+['万','筒','条'][Math.floor(i/9)]);
export const defaults=Object.freeze({chi:true,peng:true,kong:true,selfDrawOnly:true,sevenPairs:true,quadAsTwoPairs:true,discardRed:false});
const range=n=>Array.from({length:n},(_,i)=>i);
export function parse(s) {
 let out=[], digits='';for(const c of s.trim().replace(/[\s,，;；]/g,'')){
 if(/[1-9]/.test(c)){digits+=c;continue;}
 if('mps'.includes(c)){if(!digits)throw Error('花色前缺数字');out.push(...Array.from(digits,n=>'mps'.indexOf(c)*9+Number(n)-1));digits='';}
 else if(c==='z'||c==='中'){if(digits&&digits!=='1'&&digits!=='7')throw Error('红中用 z 或 中');out.push(RED);digits='';}
 else throw Error('未知牌符号 '+c);
 }if(digits)throw Error('数字后缺 m/p/s');return out;
}
export function counts(tiles){const a=Array(28).fill(0);for(const t of tiles){if(!Number.isInteger(t)||t<0||t>27)throw Error('无效牌');if(++a[t]>4)throw Error(names[t]+' 超过四张');}return a;}
const forms=Array.from({length:5},()=>[[],[]]);
const set=Array.from({length:5},()=>[new Set(),new Set()]);
const blocks=[...range(9).map(i=>[i,i,i]),...range(7).map(i=>[i,i+1,i+2])];
function gen(a,k,start){
 const add=(p,b)=>{let key=b.join('');if(!set[k][p].has(key)){set[k][p].add(key);forms[k][p].push(Uint8Array.from(b));}};
 add(0,a); for(let i=0;i<9;i++)if(a[i]<=2){a[i]+=2;add(1,a);a[i]-=2;}
 if(k===4)return;
 for(let j=start;j<blocks.length;j++){const b=blocks[j];for(const i of b)a[i]++;if(a.every(n=>n<=4))gen(a,k+1,j);for(const i of b)a[i]--;}
}
gen(Array(9).fill(0),0,0);
const cache=new Map();
function suit(a,cap){
 const key=a.join('')+'|'+cap.join('');if(cache.has(key))return cache.get(key);
 const r=forms.map(f=>f.map(group=>{let min=99;outer:for(const target of group){let m=0;for(let i=0;i<9;i++){if(target[i]>cap[i])continue outer;m+=Math.max(0,target[i]-a[i]);if(m>=min)continue outer;}min=m;if(!m)break;}return min;}));
 if(cache.size>12000)cache.clear();cache.set(key,r);return r;
}
export function shanten(hand, melds=[], rule=defaults){
 const a=counts(hand), used=counts(melds.flat()), j=a[RED], n=4-melds.length;
 if(n<0||hand.length!==3*n+1&&hand.length!==3*n+2)throw Error('手牌张数和副露数量不匹配');
 for(let i=0;i<28;i++)if(a[i]+used[i]>4)throw Error(names[i]+' 手牌与副露合计超过四张');
 let dp=Array.from({length:n+1},()=>[99,99]);dp[0][0]=0;
 for(let s=0;s<3;s++){const c=suit(a.slice(s*9,s*9+9),used.slice(s*9,s*9+9).map(x=>4-x));let next=Array.from({length:n+1},()=>[99,99]);
 for(let k=0;k<=n;k++)for(let p=0;p<=1;p++)for(let k2=0;k+k2<=n;k2++)for(let p2=0;p+p2<=1;p2++)next[k+k2][p+p2]=Math.min(next[k+k2][p+p2],dp[k][p]+c[k2][p2]);
 dp=next;}
 let missing=dp[n][1];
 if(rule.sevenPairs&&!melds.length){let d=Array(8).fill(99);d[0]=0;
 for(let i=0;i<27;i++){let e=Array(8).fill(99);for(let p=0;p<=7;p++)for(let x=0;x<= (rule.quadAsTwoPairs?2:1)&&p+x<=7;x++)e[p+x]=Math.min(e[p+x],d[p]+Math.max(0,2*x-a[i]));d=e;}missing=Math.min(missing,d[7]);}
 return Math.max(-1,missing-j-1);
}
function validateMeld(m,rule){
 if(!Array.isArray(m)||m.length<3||m.length>4||m.includes(RED))throw Error('副露须为非红中三张吃/碰或四张杠');
 const b=[...m].sort((a,b)=>a-b);if(b.every(t=>t===b[0])){if(b.length===4&&!rule.kong||b.length===3&&!rule.peng)throw Error('此规则不支持该副露');return;}
 if(!rule.chi||b.length!==3||Math.floor(b[0]/9)!==Math.floor(b[2]/9)||b[1]!==b[0]+1||b[2]!==b[1]+1)throw Error('副露无效或不允许吃');
}
export function seen(hand,melds,visible){return counts([...hand,...melds.flat(),...visible]);}
export function analyze13(hand,melds=[],visible=[],rule=defaults){
 melds.forEach(m=>validateMeld(m,rule));if(hand.length!==13-3*melds.length)throw Error('需要摸牌前的手牌数');
 const a=seen(hand,melds,visible), sh=shanten(hand,melds,rule), total=a.reduce((s,n)=>s+4-n,0), effective=[];
 for(let i=0;i<28;i++)if(a[i]<4){let after=shanten([...hand,i],melds,rule);if(after<sh)effective.push({tile:i,left:4-a[i],after});}
 const count=effective.reduce((s,x)=>s+x.left,0);
 const p=sh===0&&total?count/total:null;
 const fixedWaitProbability=draws=>{if(p===null)return null;let miss=1;for(let i=0;i<Math.min(draws,total);i++)miss*=Math.max(0,total-count-i)/(total-i);return 1-miss;};
 return {shanten:sh,effective,count,unseen:total,nextSelfDrawWin:p,threeSelfDrawFixedWait:fixedWaitProbability(3)};
}
export function analyze14(hand,melds=[],visible=[],rule=defaults){
 if(hand.length!==14-3*melds.length)throw Error('需要摸牌后的手牌数');
 seen(hand,melds,visible);melds.forEach(m=>validateMeld(m,rule));
 const won=shanten(hand,melds,rule)===-1;
 const choices=[...new Set(hand)].filter(t=>t!==RED||rule.discardRed).map(tile=>{const rest=hand.slice();rest.splice(rest.indexOf(tile),1);return {tile,...analyze13(rest,melds,[...visible,tile],rule)};});
 choices.sort((a,b)=>a.shanten-b.shanten||b.count-a.count||a.tile-b.tile);return {won,choices};
}
export function claims(hand,offered,fromUpstream,melds=[],visible=[],rule=defaults){
 if(!Number.isInteger(offered)||offered<0||offered>RED)throw Error('来牌无效');
 seen([...hand,offered],melds,visible);const pass=analyze13(hand,melds,[...visible,offered],rule), out=[{kind:'pass',tiles:[],...pass}];
 if(offered===RED||melds.length>=4)return out;
 const c=counts(hand);const test=(kind,take)=>{
 const rest=hand.slice();for(const t of take){let i=rest.indexOf(t);if(i<0)return;rest.splice(i,1);}
 const next=[...melds,[offered,...take]];
 if(kind==='kong'){const result=analyze13(rest,next,visible,rule);out.push({kind,tiles:take,...result,replacementDraw:true});}
 else {const best=analyze14(rest,next,visible,rule).choices[0];if(best)out.push({kind,tiles:take,...best});}
 };
 if(rule.peng&&c[offered]>=2)test('peng',[offered,offered]);
 if(rule.kong&&c[offered]>=3)test('kong',[offered,offered,offered]);
 if(rule.chi&&fromUpstream)for(let start=offered-2;start<=offered;start++)if(start>=0&&start+2<27&&Math.floor(start/9)===Math.floor((start+2)/9))test('chi',[start,start+1,start+2].filter(t=>t!==offered));
 return out.sort((a,b)=>a.shanten-b.shanten||b.count-a.count);
}
