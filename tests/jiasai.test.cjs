'use strict';
// 加塞瞄准页：题库文件是数组，每道题的抬杆在 0 到 15 度、是打进题、有参考击点和力度；页面读这个文件，离线缓存里有这一页和题库
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics,T=globalThis.FenliTasks,base=path.resolve(__dirname,'..'),P=F.makeParams(false);
const js=JSON.parse(fs.readFileSync(path.join(base,'tasks/jiasai.json'),'utf8'));
assert(Array.isArray(js),'题库要是数组');
// 目标球先碰袋角没进、弹回来才被白球碰到：说碰到袋角，不说被白球撞偏（jiasai-105 参考瞄准偏 0.4°、1.6 m/s）
{ const e=js.find(x=>x.id==='jiasai-105'), p=F.makeParams(false), t=T.fromBank(e,p); p.elevDeg=t.elevation!=null?t.elevation:5;
  const c=t.layout.cue, a=Math.atan2(t.ans.aim.y-c.y,t.ans.aim.x-c.x)+0.4*Math.PI/180, r=F.shootAim(t.layout,{x:Math.cos(a),y:Math.sin(a)},t.ans.tip,1.6,p), m=T.judgeTask(t.task,t.layout,r,p).msg;
  assert(r.recontact,'jiasai-105 这一杆白球应该又碰到目标球'); assert(/碰到袋角/.test(m)&&!/撞偏/.test(m),'先碰袋角再被白球碰到，说法不对：'+m); }
const ids=new Set();
for(const e of js){ assert(!ids.has(e.id),'题号重复 '+e.id); ids.add(e.id);
  const t=T.fromBank(e,P); assert.equal(t.task.type,'pot',e.id+' 要是打进题'); assert(t.ans,e.id+' 没有参考击点和力度');
  assert(t.elevation==null||(t.elevation>=0&&t.elevation<=15),e.id+' 抬杆要在 0 到 15 度');
  assert(['passed','pending','withdrawn'].includes(t.review.status),e.id+' 审查状态'); }
const html=fs.readFileSync(path.join(base,'jiasai.html'),'utf8'),sw=fs.readFileSync(path.join(base,'sw.js'),'utf8');
assert(html.includes("fetch('./tasks/jiasai.json'"),'页面要读 tasks/jiasai.json');
assert(html.includes('<script src="./fenli-physics.js"></script>'),'页面要用公用的物理程序');
for(const a of ["'./jiasai.html'","'./tasks/jiasai.json'"]) assert(sw.includes(a),'离线缓存缺 '+a);
assert(!/Claude|Anthropic/i.test(html),'页面里不出现 Claude 或 Anthropic');
console.log('jiasai PASS: '+js.filter(e=>e.review.status!=='withdrawn').length+' 题（下架 '+js.filter(e=>e.review.status==='withdrawn').length+'）');
// 四页共用的操作：力度条滑开不出杆（提示 pbhint）、矮的横屏文字放右边（.wrap.side）
{ const fs=require('node:fs'); for(const f of ['fenli','chiku','fandai','jiasai']){ const s=fs.readFileSync(__dirname+'/../'+f+'.html','utf8');
  assert.ok(s.includes('id="pbhint"')&&s.includes('barOffNow'), f+' 少了力度条滑开不出杆');
  assert.ok(s.includes('.wrap.side')&&s.includes("classList.toggle('side'"), f+' 少了矮屏横排'); }
  console.log('shared controls PASS'); }
// 吃库、翻袋的“显示路线”：开关在、改了就重算、画的就是出杆用的那次计算；加塞瞄准没有这个开关
{ const fs=require('node:fs');
  for(const f of ['chiku','fandai']){ const s=fs.readFileSync(__dirname+'/../'+f+'.html','utf8');
    assert.ok(s.includes('id="routeBtn"')&&s.includes('const live=S.route&&!S.anim&&!S.stroke;')&&s.includes('if(live&&S.dirty)')&&s.includes('function trail(n)')&&s.includes('S.anim={r:c,frames:c.frames,')&&s.includes('if(S.route&&R.sel)'), f+' 少了显示路线');
    assert.ok(/function play\(replay\)\{ if\(!S\.results\|\|S\.dirty\)compute\(\); const c=S\.results\.sel;/.test(s), f+' 出杆不是用画路线的那次计算'); }
  assert.ok(!fs.readFileSync(__dirname+'/../jiasai.html','utf8').includes('id="routeBtn"'),'加塞瞄准不加显示路线');
  for(const f of ['chiku','fandai']) assert.ok(fs.readFileSync(__dirname+'/../'+f+'.html','utf8').includes('if(S.route&&S.results&&!S.dirty&&S.results.sel){ ctx.globalAlpha=(S.anim||S.stroke)?0.45:1;'), f+' 出杆时和出杆后小图的路线没留着变淡（出杆那一下不能闪）');
  for(const f of ['fenli','jiasai']) assert.ok(!fs.readFileSync(__dirname+'/../'+f+'.html','utf8').includes('i+=2){ const f=S.anim.frames'), f+' 出杆后的实线还在隔帧取点');
  require('../fenli-physics.js'); const F=globalThis.FenliPhysics, p=F.makeParams(false);
  const L={cue:{x:0.6,y:0.4},obj:{x:1.6,y:0.9},others:[]}, same=(a,b)=>a.length===b.length&&a.every((q,i)=>q.x===b[i].x&&q.y===b[i].y);
  for(const [a,tip,v] of [[0.4,{h:0,s:0},2],[0.45,{h:0.3,s:-0.3},3],[1.2,{h:-0.3,s:0.3},1.2],[2.5,{h:0.2,s:0.2},4]]){ const d={x:Math.cos(a),y:Math.sin(a)};
    const r1=F.shootAim(L,d,tip,v,p), r2=F.shootAim(L,d,tip,v,p), f=r1.frames[r1.frames.length-1];
    assert.ok(same(r1.cuePath,r2.cuePath)&&same(r1.objPath,r2.objPath),'同一杆算两次路线不一样');
    const N=r1.frames.length-1, fl=r1.frameLen[N]; assert.ok(r1.frameLen.length===r1.frames.length&&fl[0]===r1.cuePath.length&&fl[1]===r1.objPath.length,'最后一帧的路线点数不对');
    if(!r1.cueIn) assert.ok(Math.abs(f[0]-r1.cueEnd.x)<1e-9&&Math.abs(f[1]-r1.cueEnd.y)<1e-9,'动画终点不在路线终点'); }
  console.log('route toggle PASS'); }
{ // 近看目标球的小窗只在加塞瞄准页；翻袋页不带这些
  const j=fs.readFileSync(__dirname+'/../jiasai.html','utf8'), fd=fs.readFileSync(__dirname+'/../fandai.html','utf8');
  for(const k of ['function zGeo(','function drawZoom(','function breakdown(r,th,tip,v,el)','function solveAimPot(','function cmp3(','id="zc"','drawZoom(ctx,zr.x,zr.y,zr.Z)','cmp3(C);']) assert.ok(j.includes(k),'加塞瞄准少了 '+k);
  for(const k of ['function zGeo(','function drawZoom(','id="zc"']) assert.ok(!fd.includes(k),'翻袋页不该有 '+k);
  { const j=fs.readFileSync(__dirname+'/../jiasai.html','utf8');
  assert.ok(j.includes('白球先碰了库边，这一杆不拆')&&j.includes('if(Math.cos(e)<=0)return null'),'拆开：先碰库不拆、朝袋口那句只算朝袋口那边走的杆');
  assert.ok(j.includes('白球没碰到目标球，没有投掷')&&j.includes('function cueAt(r,g)'),'拆开：没碰到目标球时照样拆偏出和弧线');
  assert.ok(j.includes('function sideBelow()')&&j.includes('n+=60'),'小窗：横屏放台面下面、放大的小地图让开小窗'); }
console.log('close-up window PASS'); }
