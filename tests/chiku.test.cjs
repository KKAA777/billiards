'use strict';
// 吃库页的回归测试：颗星读数、Corner-5 算法、先吃库再碰球的判定、题库每题的参考打法
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics,T=globalThis.FenliTasks,p=F.makeParams(false),D=T.DIAMOND,BW=T.BW;
const near=(a,b,e,m)=>assert(Math.abs(a-b)<=e,m+'：'+a+' 应接近 '+b);
// 1. 球杆指向：从台中直指上长库，读在颗星线上；斜着指向角落时读最先碰到的那条颗星线
{ const a=T.aimReading({x:4*D,y:2*D},{x:0,y:1},p); assert.equal(a.rail,2); near(a.at,4,1e-9,'正对中袋'); near(a.y,p.H+BW,1e-9,'颗星线在库外 BW');
  const b=T.aimReading({x:4*D,y:2*D},{x:Math.SQRT1_2,y:Math.SQRT1_2},p); assert.equal(b.rail,2); near(b.at,4+(2+BW/D)/1,1e-9,'45 度'); }
// 2. 吃库读数：直着打下长库，来球路线延长到颗星线上，读数等于出发点的 x
{ const cue={x:3*D,y:2*D}, r=F.shootAim({cue,obj:null,others:[]},{x:0,y:-1},{h:0,s:0},1.5,p), rd=T.railReadings(r,p);
  assert(rd.length>=1&&rd[0].rail===0,'第一库应是下长库'); near(rd[0].at,3,0.02,'直打读数'); assert(!rd[0].byContact); }
// 随机打 300 杆，读数都在库边的范围里（太斜时改读碰库点）
{ let seed=11; const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let i=0;i<300;i++){ const cue={x:.1+rnd()*(p.W-.2),y:.1+rnd()*(p.H-.2)}, a=rnd()*2*Math.PI, r=F.shootAim({cue,obj:null,others:[]},{x:Math.cos(a),y:Math.sin(a)},F.clampTip(rnd()*.8-.4,rnd()*.8-.4,p),.5+rnd()*5,p);
    assert(r.cuePath.every(q=>isFinite(q.x)&&isFinite(q.y)),'轨迹有坏点');
    for(const q of T.railReadings(r,p)) assert(q.at>=-0.06&&q.at<=(q.rail%2?4.06:8.06),'读数超出库边：'+JSON.stringify(q)); } }
// 3. Corner-5：白球在下长库角上（C=5），球杆指向上长库第 2 颗星（从右数）→ 第三库 3；读数和书上的数一致
// 白球放在角上颗星点（C=5）和瞄准点的连线上
const onLine=(F0,k)=>{ const A={x:0,y:-BW}, B={x:(8-F0)*D,y:p.H+BW}, L=Math.hypot(B.x-A.x,B.y-A.y), u={x:(B.x-A.x)/L,y:(B.y-A.y)/L}; return {cue:{x:A.x+u.x*k,y:A.y+u.y*k},dir:u}; };
{ const {cue,dir}=onLine(2,0.3), c5=T.corner5(cue,dir,p);
  assert(c5,'应能算'); assert.equal(c5.first,2); assert.equal(c5.third,0); near(c5.F,2,1e-6,'F'); near(c5.C,5,1e-6,'C'); near(c5.T,c5.C-c5.F,1e-9,'T=C−F');
  // 先打短库的线路不适用
  assert.equal(T.corner5({x:1,y:.6},{x:1,y:0},p),null,'直指短库不该算'); }
// 照公式的打法（顺塞约 0.35R、约 2 m/s、略高于中心）：F=2、3 时第三库和公式相差不到 0.3 颗星
for(const F0 of [2,3]){ const {cue,dir}=onLine(F0,0.3);
  const c5=T.corner5(cue,dir,p), r=F.shootAim({cue,obj:null,others:[]},dir,F.clampTip(0.1,-0.35,p),2,p), rd=T.railReadings(r,p);
  assert(rd.length>=3&&rd[0].rail===2&&rd[1].rail===1&&rd[2].rail===0,'应是 上长库→右短库→下长库：'+rd.map(q=>q.rail));
  near(8-rd[2].at,c5.T,0.3,'F='+F0+' 第三库'); }
// 4. 判定：没吃库直接碰到、吃够库数碰到、先碰到挡路球
{ const L={cue:{x:1,y:.6},obj:{x:1.6,y:.6},others:[{x:1.3,y:.6}]}, task={type:'hit',railsMin:1,roles:['block']};
  const fk=(fh,ct,rails)=>({impact:fh&&fh.ball===1,firstHit:fh,cueTouched:ct,cuePath:[{x:1,y:.6}],cueIn:false,cueRails:rails});
  assert(!T.judgeTask(task,L,fk({ball:1,rails:0},[1],0),p).ok,'没吃库不算');
  assert(/没吃库/.test(T.judgeTask(task,L,fk({ball:1,rails:0},[1],0),p).msg));
  assert(T.judgeTask(task,L,fk({ball:1,rails:1},[1],1),p).ok,'吃一库碰到应算');
  assert(!T.judgeTask({...task,railsMin:2},L,fk({ball:1,rails:1},[1],1),p).ok,'要两库只吃一库不算');
  assert(!T.judgeTask(task,L,fk({ball:2,rails:1},[2],1),p).ok,'先碰挡路球不算'); }
// 5. 题库：每题的参考打法在力度 ±5%、击点偏 1.4 毫米时都做到
{ const bank=JSON.parse(fs.readFileSync(path.join(__dirname,'..','tasks','chiku.json'),'utf8'));
  assert(bank.length>0,'题库是空的');
  for(const e of bank){ const t=T.fromBank(e,p); assert.equal(t.task.type,'hit'); const v=T.verifyTask(t,p); assert(v.ok,e.id+' 没过检查：'+(v.msg||JSON.stringify(v))); } }
console.log('Cushion page PASS: diamond readings, Corner-5, rails-first judging, problem bank');
