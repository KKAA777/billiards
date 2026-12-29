'use strict';
// 翻袋页的回归测试：进袋判定、没进时说差多远偏哪边、题库每题的参考打法
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics,T=globalThis.FenliTasks,p=F.makeParams(false);
const bank=JSON.parse(fs.readFileSync(path.join(__dirname,'..','tasks','fandai.json'),'utf8'));
assert(bank.length>0,'题库是空的');
const shootAt=(t,deg,k=1)=>{ const c=t.layout.cue,a=t.ans.aim,th=Math.atan2(a.y-c.y,a.x-c.x)+deg*Math.PI/180; return F.shootAim(t.layout,{x:Math.cos(th),y:Math.sin(th)},t.ans.tip,t.ans.v*k,p); };
for(const e of bank){ const t=T.fromBank(e,p);
  assert.equal(t.task.type,'pot'); assert.equal(t.task.pocket,e.pocket); assert.equal(t.task.bankRails,e.bankRails||0);
  // 参考打法在力度 ±5%、击点偏 1.4 毫米时都进
  const v=T.verifyTask(t,p); assert(v.ok,e.id+' 没过检查：'+JSON.stringify(v.why));
  const r0=shootAt(t,0), j0=T.judgeTask(t.task,t.layout,r0,p); assert(j0.ok,e.id+' 参考打法没进：'+j0.msg);
  assert(r0.objRails>=(e.bankRails||0),e.id+' 没吃够库');
  // 瞄偏 1.5° 一定不进，而且说出离袋口多远
  for(const dg of [-1.5,1.5]){ const j=T.judgeTask(t.task,t.layout,shootAt(t,dg),p); assert(!j.ok,e.id+' 偏 '+dg+'° 还进了');
    assert(/厘米|进了|没碰到/.test(j.msg),e.id+' 没说差多少：'+j.msg); }
  // 中袋题：往两边偏，说出的方向相反（偏向两头不同的角袋）
  if(F.pockets(p)[e.pocket].kind==='side'){ const a=T.judgeTask(t.task,t.layout,shootAt(t,-0.6),p).msg, b=T.judgeTask(t.task,t.layout,shootAt(t,0.6),p).msg;
    const side=m=>(m.match(/往(.)(下|上)角袋/)||[])[1]; if(/往/.test(a)&&/往/.test(b)&&!/停在/.test(a+b)) assert.notEqual(side(a),side(b),e.id+' 两边偏说成同一边：'+a+' / '+b); }
  // 力度只有一半：说力度不够或停在哪
  const jw=T.judgeTask(t.task,t.layout,shootAt(t,0,0.5),p); if(!jw.ok) assert(/停在|力度不够|厘米/.test(jw.msg),e.id+' 轻打的说法：'+jw.msg);
}
// 角袋题：偏到长库一边和短库一边要说得出来
{ const e=bank.find(x=>x.id==='fandai-105'); if(e){ const t=T.fromBank(e,p);
  const a=T.judgeTask(t.task,t.layout,shootAt(t,-0.6),p).msg, b=T.judgeTask(t.task,t.layout,shootAt(t,0.6),p).msg;
  assert(/长库/.test(a)&&/短库/.test(b),'角袋两边：'+a+' / '+b); } }
// 进错袋、没吃库直接进
{ const L={cue:{x:1.0,y:0.3},obj:{x:1.27,y:0.3},others:[]}, task={type:'pot',pocket:4,bankRails:1};
  const r=F.shootAim(L,{x:1,y:0},{h:0,s:0},1.5,p); const j=T.judgeTask(task,L,r,p);
  assert(!j.ok); assert(/进了右下角袋|没碰到库|厘米/.test(j.msg),j.msg);
  const L2={cue:{x:1.27,y:0.9},obj:{x:1.27,y:1.1},others:[]}, r2=F.shootAim(L2,{x:0,y:1},{h:0,s:0},1.5,p), j2=T.judgeTask({type:'pot',pocket:4,bankRails:1},L2,r2,p);
  assert(!j2.ok&&/没吃库就直接进了/.test(j2.msg),'直接进中袋：'+j2.msg); }
console.log('Bank page PASS: '+bank.length+' tasks, miss distance and side, wrong pocket, no-bank pot');
