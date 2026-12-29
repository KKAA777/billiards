'use strict';
// 加塞瞄准用的抬杆和三档球杆：弧线的方向和大小、偏出跟速度无关、滚起来不再弯、最少要抬多高、能进的瞄准范围
const assert=require('node:assert/strict');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics;
const P=(el,sq)=>{ const p=F.makeParams(false); if(el!=null)p.elevDeg=el; if(sq!=null)p.squirtDeg=sq; return p; };
const run=(el,sq,tip,v)=>F.simulate({cue:{x:0.15,y:0.635},obj:null,others:[]},{dir:{x:1,y:0},speed:v,tip},P(el,sq),{record:true});
// 打到对面库以前最后一段的方向（度，正数往左）
function finalAng(r){ const k=r.cuePath.findIndex(q=>q.x>2.4), pts=r.cuePath.slice(0,k).filter(q=>q.x>1.9), a=pts[0], b=pts[pts.length-1]; return Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI; }
const formula=(el,sq,t)=>{ const e=el*Math.PI/180, q=(t.s/0.5)*sq*Math.PI/180; return (t.s*Math.sin(e)-q)/(Math.cos(e)+t.h)*180/Math.PI; };
// 三页用的默认值：杆放平、偏出 2.5°
{ const p=F.makeParams(false); assert.equal(p.elevDeg,undefined); assert.equal(p.squirtDeg,2.5); assert.deepEqual(F.CUE_SQUIRT,{low:1.8,normal:2.5,high:3.5}); }
// 弯完以后的方向 = (侧塞 × sin 抬杆 − 偏出弧度) ÷ (cos 抬杆 + 高低)，和球速无关
for(const [el,sq,t,v] of [[0,2.5,{h:0,s:0.35},2],[5,2.5,{h:0,s:0.5},2],[5,2.5,{h:0,s:0.35},1],[8,2.5,{h:0.35,s:0.35},2],[8,2.5,{h:0,s:0.35},2],[8,2.5,{h:-0.35,s:0.35},1.5],[5,1.8,{h:0,s:0.35},2],[5,3.5,{h:0.2,s:-0.4},3],[10,2.5,{h:0,s:-0.3},2.5]]){
  const a=finalAng(run(el,sq,t,v)), f=formula(el,sq,t); assert(Math.abs(a-f)<0.06,el+'° '+JSON.stringify(t)+' '+v+'：程序 '+a.toFixed(3)+'，公式 '+f.toFixed(3)); }
// 审查算的几个数：抬 8° 侧塞 0.35，高 0.35 约 0.78°，不高不低约 1.05°，低 0.35 约 1.6°；抬 5° 偏出 2.5° 约为 0
assert(Math.abs(formula(8,2.5,{h:0.35,s:0.35})-0.78)<0.02&&Math.abs(formula(8,2.5,{h:0,s:0.35})-1.05)<0.02&&Math.abs(formula(8,2.5,{h:-0.35,s:0.35})-1.63)<0.02);
// 同样的塞和抬杆，最终方向和速度无关，慢球更早弯完（在 0.5 米处已经离原线更远）
{ const t={h:0,s:0.35}, lat=(r,x)=>{ const q=r.cuePath.find(q=>q.x>=x); return q.y-0.635; };
  const slow=run(8,2.5,t,1), fast=run(8,2.5,t,3);
  assert(Math.abs(finalAng(slow)-finalAng(fast))<0.08,'最终方向跟速度有关了');
  assert(lat(slow,0.65)>lat(fast,0.65),'慢球没有更早弯'); }
// 杆放平时没有弧线：偏出的方向从头到尾不变
{ const r=run(0,2.5,{h:0,s:0.4},2), a=Math.atan2(r.cuePath[5].y-0.635,r.cuePath[5].x-0.15), b=finalAng(r)*Math.PI/180; assert(Math.abs(a-b)<1e-3,'放平也弯了'); }
// 滚起来以后不再弯：最后两段方向一样
{ const r=run(8,2.5,{h:0,s:0.5},1.5), k=r.cuePath.findIndex(q=>q.x>2.4), pts=r.cuePath.slice(0,k);
  const seg=(i,j)=>Math.atan2(pts[j].y-pts[i].y,pts[j].x-pts[i].x); const n=pts.length; assert(Math.abs(seg(n-40,n-20)-seg(n-20,n-1))<2e-4,'滚起来还在弯'); }
// 偏出跟速度无关：杆放平时 1 m/s 和 5 m/s 的方向一样
assert(Math.abs(finalAng(run(0,2.5,{h:0,s:0.4},1))-finalAng(run(0,2.5,{h:0,s:0.4},5)))<1e-3);
// 低杆比高杆弯得多
assert(Math.abs(finalAng(run(8,0,{h:-0.3,s:0.3},2)))>Math.abs(finalAng(run(8,0,{h:0.3,s:0.3},2))));
// 最少要抬多高：台中间离后面库边 1 米，中杆约 1.5～2 度；离库超过杆长才放平就行；贴库打不到；离库 20 厘米、后面 40 厘米有球要抬几度；后面贴着球打不到
{ const p=F.makeParams(false), R=p.R, t={h:0,s:0};
  { const m=F.minElevation({cue:{x:1,y:0.6},obj:{x:1.6,y:0.6},others:[]},{x:1,y:0},t,p); assert(m>=1.5&&m<=2,'离后面库边 1 米：'+m); }
  assert.equal(F.minElevation({cue:{x:1.6,y:0.6},obj:{x:2.2,y:0.6},others:[]},{x:1,y:0},t,p),0);
  assert.equal(F.minElevation({cue:{x:1,y:R},obj:{x:1,y:0.6},others:[]},{x:0,y:1},t,p),Infinity);
  const a=F.minElevation({cue:{x:1,y:R+0.2},obj:{x:1,y:0.6},others:[]},{x:0,y:1},t,p); assert(a>2&&a<12,'离库 20 厘米：'+a);
  const b=F.minElevation({cue:{x:1,y:0.6},obj:{x:1.6,y:0.6},others:[{x:0.6,y:0.6}]},{x:1,y:0},t,p); assert(b>2&&b<12,'后面 40 厘米有球：'+b);
  assert.equal(F.minElevation({cue:{x:1,y:0.6},obj:{x:1.6,y:0.6},others:[{x:1-2*R-0.001,y:0.6}]},{x:1,y:0},t,p),Infinity);
  // 高杆比低杆好打（皮头碰球的点更高）
  assert(F.minElevation({cue:{x:1,y:R+0.08},obj:{x:1,y:0.6},others:[]},{x:0,y:1},{h:0.3,s:0},p)<=F.minElevation({cue:{x:1,y:R+0.08},obj:{x:1,y:0.6},others:[]},{x:0,y:1},{h:-0.3,s:0},p)); }
// 能进的瞄准范围：直球中杆，中间就是正对着打；加塞后按当时的球杆现算，三档球杆的瞄准不一样
{ const L={cue:{x:0.8,y:0.4},obj:{x:1.6,y:0.4},others:[]}, pk=F.pockets(F.makeParams(false)), id=2;
  const k=pk[id], g=Math.atan2(k.aim.y-L.obj.y,k.aim.x-L.obj.x), gh={x:L.obj.x-Math.cos(g)*2*0.028575,y:L.obj.y-Math.sin(g)*2*0.028575}, c=Math.atan2(gh.y-L.cue.y,gh.x-L.cue.x);
  const w0=F.potWindow(L,id,{h:0,s:0},2,P(5,2.5),c); assert(w0&&Math.abs(w0.mid-c)*180/Math.PI<0.3,'中杆的瞄准范围不在正中');
  const mids=[1.8,2.5,3.5].map(sq=>{ const w=F.potWindow(L,id,{h:0,s:0.35},2,P(0,sq),c); assert(w,'偏出 '+sq+'° 找不到能进的瞄准'); return w.mid*180/Math.PI; });
  assert(mids[0]<mids[1]&&mids[1]<mids[2]||mids[0]>mids[1]&&mids[1]>mids[2],'三档球杆的瞄准没有按大小排开：'+mids.map(x=>x.toFixed(3))); }
console.log('Elevation PASS: swerve formula, speed independence, no curve when level or rolling, min elevation, pot window for three cues');
// 题库的 elevation 字段：写了就带到题目上，不写是 null（加塞瞄准页按 5 度）
{ const T=globalThis.FenliTasks, P0=F.makeParams(false), base={id:'jiasai-x',title:'t',cue:{x:2,y:2},object:{x:4,y:2.5},pocket:3,goal:{type:'pot'},reference:{tip:{h:0,s:0.35},speed:2}};
  assert.equal(T.fromBank(Object.assign({elevation:8},base),P0).elevation,8);
  assert.equal(T.fromBank(base,P0).elevation,null); }
// 快扫法 scanWindow（0.06° 粗扫、能进的点左右补到 0.02°）和 potWindow（每 0.02° 全扫）结果一样
{ const p0=F.makeParams(false), pk=F.pockets(p0);
  for(const [L,id,tip,v,el,sq] of [[{cue:{x:0.8,y:0.4},obj:{x:1.6,y:0.4},others:[]},2,{h:0,s:0.35},2,5,2.5],[{cue:{x:0.5,y:0.9},obj:{x:1.4,y:0.7},others:[]},2,{h:-0.2,s:-0.3},3,8,3.5],[{cue:{x:1.9,y:0.3},obj:{x:1.0,y:0.6},others:[]},5,{h:0.2,s:0.4},1.5,3,1.8]]){
    const p=Object.assign({},p0,{elevDeg:el,squirtDeg:sq}), k=pk[id], g=Math.atan2(k.aim.y-L.obj.y,k.aim.x-L.obj.x), gh={x:L.obj.x-Math.cos(g)*2*p0.R,y:L.obj.y-Math.sin(g)*2*p0.R}, c=Math.atan2(gh.y-L.cue.y,gh.x-L.cue.x);
    const A=F.potWindow(L,id,tip,v,p,c,4,0.02), B=F.scanWindow(F.potOk(L,id,tip,v,p),c,4,0.02,3);
    assert((!A&&!B)||(A&&B&&Math.abs(A.lo-B.lo)<1e-9&&Math.abs(A.hi-B.hi)<1e-9),'快扫法和全扫不一样'); } }
console.log('scanWindow PASS');
// 杆往后正对袋口：那里没有胶边，按袋后木边算，比对着库边抬得少；离得远时一样
{ const p=F.makeParams(false), t0={h:0,s:0}, at=(x,d)=>F.minElevation({cue:{x,y:p.R+d},obj:null,others:[]},{x:0,y:1},t0,p,60);
  assert.ok(at(p.W/2,0.05)<at(p.W/3,0.05)-2, '中袋口后面应比库边抬得少');
  assert.equal(at(p.W/2,0.5),at(p.W/3,0.5));
  console.log('pocket elevation PASS'); }
