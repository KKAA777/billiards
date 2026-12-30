'use strict';
// 翻袋页的回归测试：进袋判定、没进时说差多远偏哪边、题库每题的参考打法
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics,T=globalThis.FenliTasks,p=F.makeParams(false);
const bank=JSON.parse(fs.readFileSync(path.join(__dirname,'..','tasks','fandai.json'),'utf8'));
assert(bank.length>0,'题库是空的');
// 下架的题（审查状态 withdrawn）编号保留不再用，页面不列出来，也不再检查打法
const live=bank.filter(e=>e.review.status!=='withdrawn');
for(const e of bank) assert(['passed','pending','withdrawn'].includes(e.review.status),e.id+' 审查状态');
const shootAt=(t,deg,k=1)=>{ const c=t.layout.cue,a=t.ans.aim,th=Math.atan2(a.y-c.y,a.x-c.x)+deg*Math.PI/180; return F.shootAim(t.layout,{x:Math.cos(th),y:Math.sin(th)},t.ans.tip,t.ans.v*k,p); };
for(const e of live){ const t=T.fromBank(e,p);
  assert.equal(t.task.type,'pot'); assert.equal(t.task.pocket,e.pocket); assert.equal(t.task.bankRails,e.bankRails||0);
  // 参考打法在力度 ±5%、击点偏 1.4 毫米时都进
  const v=T.verifyTask(t,p); assert(v.ok,e.id+' 没过检查：'+JSON.stringify(v.why));
  const r0=shootAt(t,0), j0=T.judgeTask(t.task,t.layout,r0,p); assert(j0.ok,e.id+' 参考打法没进：'+j0.msg);
  assert(r0.objRails>=(e.bankRails||0),e.id+' 没吃够库');
  // 瞄偏 1.5° 一定不进，而且说出离袋口多远
  for(const dg of [-1.5,1.5]){ const j=T.judgeTask(t.task,t.layout,shootAt(t,dg),p); assert(!j.ok,e.id+' 偏 '+dg+'° 还进了');
    assert(/厘米|进了|没碰到|又碰到了目标球/.test(j.msg),e.id+' 没说差多少：'+j.msg); }
  // 中袋题：往两边偏，说出的方向相反（偏向两头不同的角袋）
  if(F.pockets(p)[e.pocket].kind==='side'){ const a=T.judgeTask(t.task,t.layout,shootAt(t,-0.6),p).msg, b=T.judgeTask(t.task,t.layout,shootAt(t,0.6),p).msg;
    const side=m=>(m.match(/往(.)(下|上)角袋/)||[])[1]; if(/往/.test(a)&&!/又碰/.test(a+b)&&/往/.test(b)&&!/停在/.test(a+b)) assert.notEqual(side(a),side(b),e.id+' 两边偏说成同一边：'+a+' / '+b); }
  // 力度只有一半：说力度不够或停在哪
  const jw=T.judgeTask(t.task,t.layout,shootAt(t,0,0.5),p); if(!jw.ok) assert(/停在|力度不够|厘米/.test(jw.msg),e.id+' 轻打的说法：'+jw.msg);
}
// 碰到袋角没进：偏到哪一边按第一次碰到的袋角说，不能被弹开以后的路线带反。
// fandai-101 往同一边一格一格转，四次说的边必须一样；两边转说的边要相反；说“碰到袋角”就一定真的碰了目标袋的袋角
{ const t=T.fromBank(bank.find(x=>x.id==='fandai-101'),p), sideOf=m=>(m.match(/往(.)(下|上)角袋/)||[])[1];
  const L=[],Rr=[];
  for(const dg of [0.15,0.20,0.25,0.30]){ for(const [sg,arr] of [[1,L],[-1,Rr]]){ const r=shootAt(t,sg*dg), j=T.judgeTask(t.task,t.layout,r,p);
    if(j.ok) continue; assert(/碰到袋角/.test(j.msg),'fandai-101 偏 '+(sg*dg)+'° 应该碰到袋角：'+j.msg); arr.push(sideOf(j.msg)); } }
  assert(L.length>=3&&Rr.length>=3,'fandai-101 往两边转都要有碰袋角没进的'); assert.equal(new Set(L).size,1,'往一边转说的边不一样：'+L); assert.equal(new Set(Rr).size,1,'往另一边转说的边不一样：'+Rr);
  assert.notEqual(L[0],Rr[0],'两边转说成同一边');
  let said=0; for(let i=-60;i<=60;i++){ const r=shootAt(t,i*0.02), j=T.judgeTask(t.task,t.layout,r,p);
    if(/碰到袋角/.test(j.msg)){ said++; assert((r.objJawHits||[]).some(q=>q.pocket===t.task.pocket&&q.rails===1),'没碰袋角却说碰到了：'+j.msg); } }
  assert(said>4,'扫一遍应该有好几杆碰到袋角'); }
// 角袋题：偏到长库一边和短库一边要说得出来
{ const e=bank.find(x=>x.id==='fandai-105'); if(e){ const t=T.fromBank(e,p);
  const a=T.judgeTask(t.task,t.layout,shootAt(t,-0.6),p).msg, b=T.judgeTask(t.task,t.layout,shootAt(t,0.6),p).msg;
  assert(/长库/.test(a)&&/短库/.test(b),'角袋两边：'+a+' / '+b); } }
// 审查的例子：fandai-110 往右偏 1 度先撞在左短库离袋口约 55 厘米；fandai-101 偏 0.4、0.6、1 度是二次碰
{ const t=T.fromBank(bank.find(x=>x.id==='fandai-110'),p), m=T.judgeTask(t.task,t.layout,shootAt(t,-1),p).msg, n=+((m.match(/约 (\d+) 厘米/)||[])[1]);
  assert(/先撞在左短库/.test(m)&&n>=45&&n<=65,'fandai-110 右偏 1 度：'+m);
  const t1=T.fromBank(bank.find(x=>x.id==='fandai-101'),p);
  for(const dg of [0.4,0.6,1]){ const sgn=[-1,1].map(s=>T.judgeTask(t1.task,t1.layout,shootAt(t1,s*dg),p).msg); assert(sgn.some(x=>/白球又碰到了目标球，把它撞偏了/.test(x)),'fandai-101 偏 '+dg+' 度：'+sgn.join(' / ')); } }
// 进错袋、没吃库直接进
{ const L={cue:{x:1.0,y:0.3},obj:{x:1.27,y:0.3},others:[]}, task={type:'pot',pocket:4,bankRails:1};
  const r=F.shootAim(L,{x:1,y:0},{h:0,s:0},1.5,p); const j=T.judgeTask(task,L,r,p);
  assert(!j.ok); assert(/进了右下角袋|没碰到库|厘米/.test(j.msg),j.msg);
  const L2={cue:{x:1.27,y:0.9},obj:{x:1.27,y:1.1},others:[]}, r2=F.shootAim(L2,{x:0,y:1},{h:0,s:0},1.5,p), j2=T.judgeTask({type:'pot',pocket:4,bankRails:1},L2,r2,p);
  assert(!j2.ok&&/没吃库就直接进了/.test(j2.msg),'直接进中袋：'+j2.msg); }
// 袋口改成袋角圆弧以后，留下的三题参考打法都是干净地吃 1 库进袋（110 不再擦短库）
for(const id of ['fandai-101','fandai-105','fandai-110']){ const t=T.fromBank(bank.find(x=>x.id===id),p), j=T.judgeTask(t.task,t.layout,shootAt(t,0),p); assert(j.ok&&/吃 1 库进了/.test(j.msg)&&!/擦/.test(j.msg),id+'：'+j.msg); }
// 随机球位：算成擦袋口的碰库都在离袋口中心 10 厘米以内，而且是组成那个袋口的库
{ let seed=11; const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647, PK=F.pockets(p); let g=0,n=0;
  for(let i=0;i<6000&&n<500;i++){ const pt=()=>({x:0.1+rnd()*2.34,y:0.1+rnd()*1.07}), cue=pt(), obj=pt(); if(Math.hypot(cue.x-obj.x,cue.y-obj.y)<0.1)continue;
    const th=Math.atan2(obj.y-cue.y,obj.x-cue.x)+(rnd()-0.5)*1.5, r=F.shootAim({cue,obj,others:[]},{x:Math.cos(th),y:Math.sin(th)},{h:0,s:0},0.8+rnd()*3,p);
    if(!r.objIn||!r.objRails)continue; n++; const pr=T.potRails(r,p); if(!pr.graze)continue; g++; const k=PK[r.objPocket], l=r.objRailHits[r.objRailHits.length-1];
    assert(Math.hypot(l.x-k.aim.x,l.y-k.aim.y)<0.10); assert.equal(pr.rails,r.objRails-1); }
  assert(n>5,'随机进袋 '+n+' 次');
  // 袋口改成袋角圆弧以后，擦着库进袋变少了，随机球位里不一定碰得到：用一个固定的擦袋口例子补上
  { const obj={x:0.3,y:0.0436}, a=4.5*Math.PI/180, d={x:-Math.cos(a),y:-Math.sin(a)}, cue={x:obj.x-0.3*d.x,y:obj.y-0.3*d.y};
    for(const v of [1.0,1.5,2.0]){ const r=F.shootAim({cue,obj,others:[]},d,{h:0,s:0},v,p), pr=T.potRails(r,p); assert(r.objIn&&r.objPocket===0&&pr.graze&&pr.rails===0,'贴库进角袋 '+v+'：'+JSON.stringify(pr)); g++; } }
  assert(g>0,'随机进袋 '+n+' 次，擦袋口 '+g+' 次'); }
// 挡路的球：白球或目标球碰到它就算没做到，进袋也不算，并说是哪颗球碰到的
{ const t=T.fromBank(bank.find(x=>x.id==='fandai-105'),p), r0=shootAt(t,0), op=r0.objPath, mid=op[Math.floor(op.length*0.75)];
  const L={...t.layout,others:[{x:mid.x,y:mid.y}]}, task={...t.task,roles:['block']}, c=t.layout.cue, a=t.ans.aim, th=Math.atan2(a.y-c.y,a.x-c.x);
  const r=F.shootAim(L,{x:Math.cos(th),y:Math.sin(th)},t.ans.tip,t.ans.v,p), j=T.judgeTask(task,L,r,p); assert(!j.ok&&/目标球碰到了挡路的球/.test(j.msg),'目标球碰挡球：'+j.msg);
  const task2={...t.task,roles:['free']}; const j2=T.judgeTask(task2,L,r,p); assert(!/挡路/.test(j2.msg),'普通的球不该说挡路：'+j2.msg);
  const cp=r0.cuePath, cm=cp[Math.floor(cp.length*0.6)], L3={...t.layout,others:[{x:cm.x,y:cm.y}]}, r3=F.shootAim(L3,{x:Math.cos(th),y:Math.sin(th)},t.ans.tip,t.ans.v,p), j3=T.judgeTask({...t.task,roles:['block']},L3,r3,p);
  assert(!j3.ok&&/白球(先)?碰到了挡路的球/.test(j3.msg),'白球碰挡球：'+j3.msg+(r3.objIn?'（目标球进了）':'')); }
// 老师（翻袋）：fandai-101 的摆位 1 库能找到、每一行照着打都按那一行的库翻进、容错从高到低排；2 库找不到，但给出最接近的一杆，而且那一杆真的没翻进
{ const PK=F.pockets(p), L={cue:{x:1.67005,y:0.555625},obj:{x:1.5875,y:0.9525},others:[]}, run=n=>{ const J=T.bankTeachStart(L,PK[1],n,p); while(!J.step(1e6)); return J.out; };
  const o1=run(1); assert(o1.ok.length>=4,'1 库应该找到好几种：'+o1.ok.length);
  for(let i=0;i<o1.ok.length;i++){ const x=o1.ok[i], r=F.shootAim(L,{x:Math.cos(x.th),y:Math.sin(x.th)},x.tip,x.v,p);
    assert(T.bankOk(L,PK[1],x.R,r,p),'第 '+(i+1)+' 行照着打没按 1 库翻进'); assert.equal(x.R.length,1); assert.deepEqual(T.objReadings(r,p).slice(0,1).map(q=>q.rail),x.reads.map(q=>q.rail));
    assert(x.v<=T.BANK_VMAX); if(i) assert(o1.ok[i-1].pass>=x.pass,'容错没从高到低排'); }
  const o2=run(2); assert.equal(o2.ok.length,0); assert(o2.near&&o2.near.msg,'没给最接近的一杆');
  const n=o2.near, r=F.shootAim(L,{x:Math.cos(n.th),y:Math.sin(n.th)},n.tip,n.v,p); assert(!T.bankOk(L,PK[1],(r.objRailHits||[]).slice(0,2).map(h=>h.rail),r,p),'最接近的一杆其实能翻进'); }
// 老师（翻袋）：力度范围是瞄准不动、只换力度还能翻进的一段——范围两头和中间每 0.1 m/s 照同一个瞄准打都要进
// 审查找出的漏找例子：中杆时白球会再碰目标球，只用中杆扫路线会说没找到；低杆约 2.5 m/s 翻上长库能进
{ const PK=F.pockets(p), L={cue:{x:1.6176,y:0.1248},obj:{x:1.4113,y:0.9871},others:[]}, J=T.bankTeachStart(L,PK[1],1,p); while(!J.step(1e6));
  assert(J.out.ok.length>=1,'漏找：这个 1 库翻下中袋的摆位应该找得到');
  for(const x of J.out.ok){ assert(x.vMin<=x.v+1e-9&&x.v<=x.vMax+1e-9,'力度不在自己的范围里');
    for(let v=x.vMin;v<=x.vMax+1e-9;v+=0.1){ const r=F.shootAim(L,{x:Math.cos(x.th),y:Math.sin(x.th)},x.tip,v,p); assert(T.bankOk(L,PK[1],x.R,r,p),'瞄准不动打 '+v.toFixed(2)+' m/s 没翻进（范围 '+x.vMin+'–'+x.vMax+'）'); } } }
console.log('Bank page PASS: '+live.length+' tasks ('+(bank.length-live.length)+' withdrawn), miss distance and side, wrong pocket, no-bank pot');
