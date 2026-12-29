'use strict';
// 加塞瞄准页：题库文件是数组，每道题的抬杆在 0 到 15 度、是打进题、有参考击点和力度；页面读这个文件，离线缓存里有这一页和题库
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../fenli-physics.js');
const F=globalThis.FenliPhysics,T=globalThis.FenliTasks,base=path.resolve(__dirname,'..'),P=F.makeParams(false);
const js=JSON.parse(fs.readFileSync(path.join(base,'tasks/jiasai.json'),'utf8'));
assert(Array.isArray(js),'题库要是数组');
const ids=new Set();
for(const e of js){ assert(!ids.has(e.id),'题号重复 '+e.id); ids.add(e.id);
  const t=T.fromBank(e,P); assert.equal(t.task.type,'pot',e.id+' 要是打进题'); assert(t.ans,e.id+' 没有参考击点和力度');
  assert(t.elevation==null||(t.elevation>=0&&t.elevation<=15),e.id+' 抬杆要在 0 到 15 度');
  assert(['passed','pending'].includes(t.review.status),e.id+' 审查状态'); }
const html=fs.readFileSync(path.join(base,'jiasai.html'),'utf8'),sw=fs.readFileSync(path.join(base,'sw.js'),'utf8');
assert(html.includes("fetch('./tasks/jiasai.json'"),'页面要读 tasks/jiasai.json');
assert(html.includes('<script src="./fenli-physics.js"></script>'),'页面要用公用的物理程序');
for(const a of ["'./jiasai.html'","'./tasks/jiasai.json'"]) assert(sw.includes(a),'离线缓存缺 '+a);
assert(!/Claude|Anthropic/i.test(html),'页面里不出现 Claude 或 Anthropic');
console.log('jiasai PASS: '+js.length+' 题');
// 四页共用的操作：力度条滑开不出杆（提示 pbhint）、矮的横屏文字放右边（.wrap.side）
{ const fs=require('node:fs'); for(const f of ['fenli','chiku','fandai','jiasai']){ const s=fs.readFileSync(__dirname+'/../'+f+'.html','utf8');
  assert.ok(s.includes('id="pbhint"')&&s.includes('barOffNow'), f+' 少了力度条滑开不出杆');
  assert.ok(s.includes('.wrap.side')&&s.includes("classList.toggle('side'"), f+' 少了矮屏横排'); }
  console.log('shared controls PASS'); }
