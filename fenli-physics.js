// 分离角练习：二维台球物理（白球 + 目标球 + 中式八球球台）
// 坐标：x 沿长边 0..W，y 沿短边 0..H（单位 m、s、rad）。角速度 w = (wx, wy, wz)，z 朝上。
(function (root) {
'use strict';
const G = 9.81;
// 参数（出处见页面“参数与出处”）
const BASE = {
  W: 2.54, H: 1.27,          // 中式八球台内沿 2540×1270 mm
  R: 0.028575,               // 球直径 57.15 mm
  cornerMouth: 0.085,        // 底袋口宽（近似值，未查到权威出处）
  sideMouth: 0.090,          // 中袋口宽（近似值，未查到权威出处）
  jawR: 0.025,               // 袋角圆弧半径：中式台和斯诺克台一样，库边鼻子到袋口处是一段圆弧；这个半径没查到出处，25 mm 是估计
  muS: 0.20,                 // 球与台泥滑动摩擦系数（典型 0.2，范围 0.15–0.4）
  muR: 0.010,                // 滚动阻力系数（范围 0.005–0.015）
  spinDecay: 10,             // 侧旋（绕竖直轴）衰减 rad/s²（范围 5–15）
  eBall: 0.95,               // 球与球恢复系数（范围 0.92–0.98）
  throwA: 9.951e-3, throwB: 0.108, throwC: 1.088, // 球间摩擦 μ = a + b·e^(−c·滑速)
  eRail: 0.90,               // 库边恢复系数（Dr. Dave 范围 0.6–0.9）。取 0.90 时，滚动的球直着吃库，
                             // 重新滚起来后保留约 53% 的速度（Dr. Dave：损失约一半；AZBilliards 球友实测保留 52%、55%）
  eRailV0: 2.5, eRailDrop: 0.02, eRailMin: 0.5, // 垂直撞库速度超过 2.5 m/s 时，恢复系数每多 1 m/s 降 0.02，最低 0.5：按论坛上职业开球跑 4–5.5 个台长的说法拟合，不是实测
  modelVn: 2.5,              // Mathavan 模型作者给的适用范围：垂直撞库速度 2.5 m/s 以内
  muRail: 0.25,               // 库边摩擦：按公开的加塞颗星数拟合（Dr. Dave 横台 1/3、2/3、满塞约 1、2、3 颗星；PoolDawg 三颗星法则），不是实测值
  cushionH: 0.0363,          // 库边鼻子（接触点）离台面高度：球直径的 63.5%（WPA 标准 62.5–64.5%）
  squirtDeg: 2.5,            // 打 0.5R 侧塞时白球偏移角（常见杆 1–3°）
  hHigh: 0.45, hSide: 0.35, tipMax: 0.5, // 杆位：高/低杆 0.45R，左右塞 0.35R，合计不超过 0.5R
  stunRoll: 0.20             // 旧定义（已不用）：中杆击到目标球时前旋不超过自然滚动的 20%
};
const hyp = Math.hypot;
function makeParams(zeroCloth) {
  const p = Object.assign({}, BASE);
  if (zeroCloth) { p.muS = 0; p.muR = 0; p.spinDecay = 0; }
  return p;
}
function pockets(p) {
  const d = p.cornerMouth / Math.SQRT2;
  return [
    { id: 0, kind: 'corner', x: 0, y: 0, aim: { x: d / 2, y: d / 2 } },
    { id: 1, kind: 'side', x: p.W / 2, y: 0, aim: { x: p.W / 2, y: 0 } },
    { id: 2, kind: 'corner', x: p.W, y: 0, aim: { x: p.W - d / 2, y: d / 2 } },
    { id: 3, kind: 'corner', x: p.W, y: p.H, aim: { x: p.W - d / 2, y: p.H - d / 2 } },
    { id: 4, kind: 'side', x: p.W / 2, y: p.H, aim: { x: p.W / 2, y: p.H } },
    { id: 5, kind: 'corner', x: 0, y: p.H, aim: { x: d / 2, y: p.H - d / 2 } }
  ];
}
// 杆位：height +1 高 / 0 中 / -1 低；side +1 左 / 0 / -1 右
function tipOffset(p, height, side) {
  let h = height * p.hHigh, s = side * p.hSide;
  const m = hyp(h, s);
  if (m > p.tipMax) { h *= p.tipMax / m; s *= p.tipMax / m; }
  return { h, s };
}
// 力度：一根连续的力度条，数值是白球出杆后的速度（球速，不是杆速）。
// 天花板 6.0 m/s：高手大力杆速约 4.5 m/s（Kornfeind 等 2015，见 Pan 等 2020 引用），打中杆时球速约为杆速的 1.33 倍
// （杆重约 0.54 kg、球 0.17 kg、杆头恢复系数约 0.75 时 (1+e)·M/(M+m) ≈ 1.33），约 6 m/s；开球 11–13 m/s 是绝对上限，不在练习范围。
// 分区（Dr. Dave 常见球速表 ?p=2486）：小力 0.9 以下，中力 0.9–3.2，大力 3.2 以上；条的正中是 2.0 m/s，最低 0.3 m/s。
// 力度条位置 u∈[−1,1] 和速度换算：上半段 2.0×3^u，下半段 2.0×(2.0/0.3)^u（两段各自按比例均匀）。
const SPEED = { min: 0.30, mid: 2.0, max: 6.0, zoneLow: 0.9, zoneHigh: 3.2 };
const LN_UP = Math.log(SPEED.max / SPEED.mid), LN_DN = Math.log(SPEED.mid / SPEED.min);
function speedOfU(u) { u = Math.max(-1, Math.min(1, u)); return SPEED.mid * Math.exp(u * (u >= 0 ? LN_UP : LN_DN)); }
function uOfSpeed(v) { const r = Math.log(Math.max(SPEED.min, Math.min(SPEED.max, v)) / SPEED.mid); return r / (r >= 0 ? LN_UP : LN_DN); }
function zoneOf(v) { return v < SPEED.zoneLow ? '小力' : v < SPEED.zoneHigh ? '中力' : '大力'; }
// 定杆点：中杆线上的击球高度（单位 R，负数是低杆），让白球滑到目标球那一刻正好不转。
// 滑动阶段只受台泥摩擦：v = v0 − μg·t，Rω = 2.5·v0·h + 2.5·μg·t；ω 归零时走过的距离等于 dist，
// 解得 h = −1 + √(1 − 2·dist·μ·g / v0²)。reach=false 表示这个力度最低杆也定不住（或超出防呲杆圈）。
function stunTip(dist, v0, p) {
  const mu = p.muS;
  if (mu === 0) return { h: 0, reach: true };
  const q = 2 * dist * mu * G / (v0 * v0);
  if (q >= 1) return { h: -p.tipMax, reach: false };
  const h = -1 + Math.sqrt(1 - q);
  return h < -p.tipMax ? { h: -p.tipMax, reach: false } : { h, reach: true };
}
function ballState(x, y) { return { x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, pocket: -1, rails: 0, log: null, maxVn: 0 }; }

function strike(b, dir, speed, tip, p) {
  // 侧塞造成白球偏移（squirt）：左塞往右偏
  const sq = (tip.s / 0.5) * p.squirtDeg * Math.PI / 180;
  const c = Math.cos(-sq), s = Math.sin(-sq);
  const dx = dir.x * c - dir.y * s, dy = dir.x * s + dir.y * c;
  b.vx = dx * speed; b.vy = dy * speed;
  const k = 2.5 * speed / p.R;          // ω = 5 v b / (2R²)
  const el = (p.elevDeg || 0) * Math.PI / 180;
  if (!el) {                            // 杆放平（分离角、吃库、翻袋三页都是这样）：和原来完全一样
    b.wx = -dir.y * k * tip.h; b.wy = dir.x * k * tip.h; // 高杆前旋、低杆回旋（沿球杆方向）
    b.wz = -k * tip.s;                   // 左塞 = 俯视顺时针
    return;
  }
  // 杆抬高 el：冲量沿球杆，方向 c = cos(el)·d − sin(el)·z（向前并向下）；向下的部分被台面挡住，球速 speed 是水平速度，
  // 所以冲量/质量 = speed / cos(el)。击点 s、h 按垂直于球杆量：s 沿水平的左向 L = z × d，h 沿 u = sin(el)·d + cos(el)·z。
  // ω = 5/(2R) · (冲量/质量) · (s·L + h·u) × c，算出来是 k·[ −s·z − s·tan(el)·d + h/cos(el)·L ]。
  // 多出来的 −s·tan(el)·d 是绕前进方向的转动，白球滑动时台泥摩擦把它变成横向的力，白球走弧线（swerve），滚起来后不再弯。
  // 弯完以后的方向和原瞄线的夹角 = (s·sin(el) − 偏移弧度) / (cos(el) + h)（以球半径为 1，正数是塞的一侧）。
  const t = Math.tan(el), hc = tip.h / Math.cos(el);
  b.wx = -dir.y * k * hc - dir.x * k * tip.s * t;
  b.wy = dir.x * k * hc - dir.y * k * tip.s * t;
  b.wz = -k * tip.s;
}
// 这个摆法、这个击点最少要把杆抬多高（度）：杆身要越过白球后面的库边和挡在后面的球。
// 杆当作一根锥形的棍：皮头附近半径约 6.5 毫米，往后每 1 米粗约 12 毫米（最粗按 15 毫米）。库边胶顶按 40 毫米、木边按 44 毫米。这几个数都是估计值，没有查到出处。
// 返回 0 表示放平就打得到；超过 maxDeg（默认 15°）返回 Infinity，页面写“这个击点打不到”。
const CUE = { tipR: 0.0065, taper: 0.012, maxR: 0.015, railTop: 0.044, cushTop: 0.040, len: 1.47, pocketBack: 0.06 };
function minElevation(layout, dir, tip, p, maxDeg) {
  maxDeg = maxDeg == null ? 15 : maxDeg;
  const R = p.R, c0 = layout.cue, back = { x: -dir.x, y: -dir.y };
  const clear = deg => {
    const el = deg * Math.PI / 180, ce = Math.cos(el), se = Math.sin(el);
    const sh = Math.max(0, 1 - tip.s * tip.s - tip.h * tip.h), rr = Math.sqrt(sh);
    const zc = R + R * tip.h * ce + R * rr * se;               // 皮头碰球的点离台面多高
    const off = R * rr * ce - R * tip.h * se;                  // 这一点在球心后面多远（水平）
    const lat = R * tip.s;                                     // 这一点偏到左边多少
    const lowAt = x => zc + x * Math.tan(el) - Math.min(CUE.maxR, CUE.tipR + CUE.taper * x) / ce; // 杆身下沿在后面 x 处的高度
    // 库边：沿着往后的方向找到碰到哪条库边鼻子的线
    let xr = Infinity;
    const P0 = { x: c0.x + back.x * off - dir.y * lat, y: c0.y + back.y * off + dir.x * lat }; // 杆的中线从这一点往后
    if (back.x > 1e-9) xr = Math.min(xr, (p.W - P0.x) / back.x); if (back.x < -1e-9) xr = Math.min(xr, (0 - P0.x) / back.x);
    if (back.y > 1e-9) xr = Math.min(xr, (p.H - P0.y) / back.y); if (back.y < -1e-9) xr = Math.min(xr, (0 - P0.y) / back.y);
    // 杆身从后面的库边上面过：手架放在库边上还是台面上都一样，库边比球心高。库边离皮头超过杆长（约 1.47 米）时杆尾到不了库边，才不用管
    // 库边：鼻子那里按库边胶顶约 40 毫米，往后 5 厘米的木边按 44 毫米
    // 杆往后正对袋口时，那里没有胶边，杆要越过的是袋洞后面的木边：按离库边线 6 厘米、44 毫米高估算（没有查到出处）。
    // 不这样算，白球离袋口 20 厘米以内时会多抬 1 度以上（贴着袋口时中杆多约 20 度）
    // 库边鼻子在袋角圆弧的切点断开（和球碰袋角用的是同一套尺寸）
    const hx = P0.x + back.x * xr, hy = P0.y + back.y * xr, ec = 1e-6, PG = pocketGeo(p);
    const atPocket = isFinite(xr) && (
      ((hy < ec || hy > p.H - ec) && Math.abs(hx - p.W / 2) < PG.hs) ||
      ((hx < ec || hx > p.W - ec) && (hy < PG.e || hy > p.H - PG.e)) ||
      ((hy < ec || hy > p.H - ec) && (hx < PG.e || hx > p.W - PG.e)));
    if (xr < CUE.len) {
      if (atPocket) { if (lowAt(Math.max(0, xr) + CUE.pocketBack) < CUE.railTop) return false; }
      else if (lowAt(Math.max(0, xr)) < CUE.cushTop || lowAt(Math.max(0, xr) + 0.05) < CUE.railTop) return false;
    }
    // 后面的球：杆的中线离球心的距离要不小于（球半径 + 杆的半径）
    const all = [layout.obj, ...(layout.others || [])].filter(Boolean);
    for (const o of all) {
      const rx = o.x - P0.x, ry = o.y - P0.y, along = rx * back.x + ry * back.y;
      if (along <= 0) continue;
      const side = Math.abs(rx * back.y - ry * back.x), cr = Math.min(CUE.maxR, CUE.tipR + CUE.taper * along);
      if (side >= R + cr) continue;
      const top = R + Math.sqrt((R + cr) * (R + cr) - side * side); // 杆的中线在那一处要高过这个高度
      if (zc + along * Math.tan(el) < top + 1e-4) return false;
    }
    return true;
  };
  if (clear(0)) return 0;
  for (let d = 0.5; d <= maxDeg + 1e-9; d += 0.5) if (clear(d)) return d;
  return Infinity;
}
// 能进的瞄准范围：在 center 两边按 stepDeg 扫，找出让目标球进 pocket 的连续一段（白球不先碰别的球、不落袋）。
// 返回 { lo, hi, mid, width }（弧度，mid 是中间），找不到返回 null。参考打法的瞄准按当时的球杆现算，不存固定瞄点。
function potWindow(layout, pocketId, tip, speed, p, center, spanDeg, stepDeg) {
  spanDeg = spanDeg || 3; stepDeg = stepDeg || 0.02;
  const ok = th => { const r = simulate(layout, { dir: { x: Math.cos(th), y: Math.sin(th) }, speed, tip }, p);
    return !!(r.impact && (!r.firstHit || r.firstHit.ball === 1) && r.objIn && r.objPocket === pocketId && !r.cueIn); };
  const st = stepDeg * Math.PI / 180, n = Math.round(spanDeg / stepDeg);
  let best = null, cur = null;
  for (let i = -n; i <= n; i++) { const th = center + i * st;
    if (ok(th)) { if (!cur) cur = { lo: th, hi: th }; else cur.hi = th; }
    else if (cur) { if (!best || cur.hi - cur.lo > best.hi - best.lo || (Math.abs((cur.lo + cur.hi) / 2 - center) < Math.abs((best.lo + best.hi) / 2 - center) && cur.hi - cur.lo >= best.hi - best.lo)) best = cur; cur = null; } }
  if (cur && (!best || cur.hi - cur.lo > best.hi - best.lo)) best = cur;
  return best ? { lo: best.lo, hi: best.hi, mid: (best.lo + best.hi) / 2, width: best.hi - best.lo + st } : null;
}
// 快一点的扫法，结果和每 stepDeg 扫一遍一样（只会漏掉比 coarse×stepDeg 还窄、正好落在两个粗扫点之间的范围）：
// 先每 coarse 格扫一遍（默认 3 格，即 0.06°）；每个能进的粗扫点，左右各 coarse−1 格逐格补扫，范围的两头和中间就都是逐格算的；
// 粗扫一个都没有时再逐格扫全部。ok(th) 返回能不能进。做成生成器：每算一杆停一下，页面可以分段算、不挡画面。
// 返回和 potWindow 一样的 { lo, hi, mid, width } 或 null。
function* scanWindowGen(ok, center, spanDeg, stepDeg, coarse) {
  spanDeg = spanDeg || 3; stepDeg = stepDeg || 0.02; coarse = coarse || 3;
  const st = stepDeg * Math.PI / 180, n = Math.round(spanDeg / stepDeg), res = new Map();
  const at = i => center + i * st;
  for (let i = -n; i <= n; i++) if (((i % coarse) + coarse) % coarse === 0) { res.set(i, ok(at(i))); yield; }
  const hits = [...res.keys()].filter(i => res.get(i));
  if (hits.length) { for (const c of hits) for (let i = c - coarse + 1; i <= c + coarse - 1; i++) if (i >= -n && i <= n && !res.has(i)) { res.set(i, ok(at(i))); yield; } }
  else for (let i = -n; i <= n; i++) if (!res.has(i)) { res.set(i, ok(at(i))); yield; }
  let best = null, cur = null;
  for (let i = -n; i <= n; i++) { const th = at(i);
    if (res.get(i) === true) { if (!cur) cur = { lo: th, hi: th }; else cur.hi = th; }
    else if (cur) { if (!best || cur.hi - cur.lo > best.hi - best.lo || (Math.abs((cur.lo + cur.hi) / 2 - center) < Math.abs((best.lo + best.hi) / 2 - center) && cur.hi - cur.lo >= best.hi - best.lo)) best = cur; cur = null; } }
  if (cur && (!best || cur.hi - cur.lo > best.hi - best.lo)) best = cur;
  return best ? { lo: best.lo, hi: best.hi, mid: (best.lo + best.hi) / 2, width: best.hi - best.lo + st } : null;
}
function scanWindow(ok, center, spanDeg, stepDeg, coarse) { const g = scanWindowGen(ok, center, spanDeg, stepDeg, coarse); let s; do s = g.next(); while (!s.done); return s.value; }
// potWindow 判能不能进的条件，单独拿出来给 scanWindow 用
function potOk(layout, pocketId, tip, speed, p) { return th => { const r = simulate(layout, { dir: { x: Math.cos(th), y: Math.sin(th) }, speed, tip }, p);
  return !!(r.impact && (!r.firstHit || r.firstHit.ball === 1) && r.objIn && r.objPocket === pocketId && !r.cueIn); }; }
// 加塞瞄准的球杆三档：打 0.5R 侧塞时白球偏出的角度（度）
const CUE_SQUIRT = { low: 1.8, normal: 2.5, high: 3.5 };
function clothStep(b, p, dt) {
  const R = p.R, ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u = hyp(ux, uy);
  if (u > 1e-4) {
    let dvx, dvy;
    const a = p.muS * G * dt;
    if (p.muS === 0) { dvx = dvy = 0; }
    else if (3.5 * a >= u) { dvx = -ux / 3.5; dvy = -uy / 3.5; }
    else { dvx = -ux / u * a; dvy = -uy / u * a; }
    b.vx += dvx; b.vy += dvy; b.wx += 2.5 * dvy / R; b.wy -= 2.5 * dvx / R;
  } else {
    const sp = hyp(b.vx, b.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp - p.muR * G * dt), f = ns / sp;
      b.vx *= f; b.vy *= f;
    }
    b.wy = b.vx / R; b.wx = -b.vy / R;
  }
  const dz = p.spinDecay * dt;
  b.wz = Math.abs(b.wz) <= dz ? 0 : b.wz - Math.sign(b.wz) * dz;
}
// 库边碰撞：Mathavan, Jackson & Parkin 2010（A theoretical analysis of billiard ball dynamics under cushion impacts,
// Proc. IMechE Part C 224:1863–1873, DOI 10.1243/09544062JMES1964）。接触点在库边鼻子（比球心高 cushionH − R），
// 同时算库边接触点和台面接触点的摩擦；按冲量分步积分：压缩阶段到球垂直库边的速度为 0，
// 回弹阶段做的功 = e² × 压缩阶段的功。只算水平面（不算跳起）。n：指向库边（离开台面）的法向。
function railHit(b, n, p) {
  const R = p.R, ax = n.y, ay = -n.x; // 库边坐标：y 沿 n 指向库边，x 沿库边
  let vy = b.vx * n.x + b.vy * n.y;
  if (vy <= 0) return;
  let vx = b.vx * ax + b.vy * ay;
  let ox = b.wx * ax + b.wy * ay, oy = b.wx * n.x + b.wy * n.y, oz = b.wz;
  const sn = Math.max(-1, Math.min(1, p.cushionH / R - 1)), cs = Math.sqrt(1 - sn * sn);
  const muS = p.muS, muW = p.muRail, f = 5 / (2 * R);
  const step = dP => {
    const xI = vx + oy * R * sn - oz * R * cs, yI = -vy * sn + ox * R; // 库边接触点滑动
    const xC = vx - oy * R, yC = vy + ox * R;                          // 台面接触点滑动
    const aI = Math.atan2(yI, xI), aC = Math.atan2(yC, xC);
    const cI = Math.cos(aI), sI = Math.sin(aI), cC = Math.cos(aC), sC = Math.sin(aC);
    const q = muS * (sn + muW * sI * cs);
    vx -= (muW * cI + q * cC) * dP;
    vy -= (cs - muW * sn * sI + q * sC) * dP;
    ox += -f * (muW * sI + q * sC) * dP;
    oy += -f * (muW * cI * sn - q * cC) * dP;
    oz += f * (muW * cI * cs) * dP;
  };
  // 压缩：每步冲量 ΔP（质量取 1），直到垂直库边的速度为 0
  const N = 300, dP = vy / N; let W = 0, guard = 0;
  while (vy > 0 && guard++ < 20 * N) { W += dP * vy * cs; step(dP); }
  // 回弹：库边做的功达到 e² × 压缩阶段的功为止
  const vn0 = b.vx * n.x + b.vy * n.y, eEff = vn0 > p.eRailV0 ? Math.max(p.eRailMin, p.eRail - p.eRailDrop * (vn0 - p.eRailV0)) : p.eRail;
  b.lastVn = vn0; if (vn0 > (b.maxVn || 0)) b.maxVn = vn0;
  const target = eEff * eEff * W; let Wr = 0; guard = 0;
  while (Wr < target && guard++ < 20 * N) {
    const dW = dP * Math.abs(vy) * cs;
    if (Wr + dW >= target) { if (Math.abs(vy) > 1e-9) step((target - Wr) / (Math.abs(vy) * cs)); break; }
    step(dP); Wr += dW;
  }
  b.vx = vx * ax + vy * n.x; b.vy = vx * ay + vy * n.y;
  b.wx = ox * ax + oy * n.x; b.wy = ox * ay + oy * n.y; b.wz = oz;
  b.rails++;
}
// 袋口：每个袋两个袋角，袋角是一段半径 jawR 的圆弧，和库边鼻子线相切（圆心在鼻子线外 jawR 处）。
// 袋口宽（cornerMouth、sideMouth）按两段圆弧之间最近的距离算（斯诺克台的量法）。
// 球碰到袋角，按库边模型反弹（法向取球心到圆心），不算吃库；球心越过两个圆心的连线（袋口最窄处）才算掉进去。
function pocketGeo(p) {
  if (p._pg) return p._pg;
  const r = p.jawR, e = (p.cornerMouth + 2 * r) / Math.SQRT2 - r, hs = p.sideMouth / 2 + r, list = [];
  for (const k of pockets(p)) {
    if (k.kind === 'corner') { const sx = k.x > 0 ? -1 : 1, sy = k.y > 0 ? -1 : 1, c1 = { x: k.x + sx * e, y: k.y - sy * r }, c2 = { x: k.x - sx * r, y: k.y + sy * e };
      list.push({ id: k.id, m: { x: (c1.x + c2.x) / 2, y: (c1.y + c2.y) / 2 }, a: { x: -sx / Math.SQRT2, y: -sy / Math.SQRT2 }, jaws: [c1, c2] }); }
    else { const sy = k.y > 0 ? -1 : 1;
      list.push({ id: k.id, m: { x: k.x, y: k.y - sy * r }, a: { x: 0, y: -sy }, jaws: [{ x: k.x + hs, y: k.y - sy * r }, { x: k.x - hs, y: k.y - sy * r }] }); } }
  const g = { e, hs, list };
  Object.defineProperty(p, '_pg', { value: g, enumerable: false }); return g;
}
// 库边编号：0 = y=0 一侧，1 = x=W 一侧，2 = y=H 一侧，3 = x=0 一侧
function walls(b, p, pks, t) {
  const R = p.R, PG = pocketGeo(p), d = PG.e, hs = PG.hs;
  const inCornerX = b.x < d || b.x > p.W - d, inCornerY = b.y < d || b.y > p.H - d;
  const inSide = Math.abs(b.x - p.W / 2) < hs;
  const hit = (rail, n) => { const r0 = b.rails; railHit(b, n, p); if (b.log && b.rails > r0) b.log.push({ rail, x: b.x, y: b.y, t: t || 0, vn: b.lastVn }); };
  // 袋口附近：先查袋角，再看掉没掉进去。六个袋都在上下长库上，离两条长库都超过 0.16 米就不用查
  if (b.y < 0.16 || b.y > p.H - 0.16) for (const g of PG.list) {
    if (hyp(b.x - g.m.x, b.y - g.m.y) > 0.16) continue;
    const rr = R + p.jawR;
    for (let j = 0; j < g.jaws.length; j++) {
      const c = g.jaws[j], dd = hyp(b.x - c.x, b.y - c.y);
      if (dd < rr && dd > 1e-9) { const n = { x: (c.x - b.x) / dd, y: (c.y - b.y) / dd };
        // 记下碰袋角（哪个袋、哪一边、碰到时球心在哪、之前吃了几库）；碰袋角不算吃库
        if (b.jawLog && b.vx * n.x + b.vy * n.y > 0) b.jawLog.push({ pocket: g.id, jaw: j, x: c.x - n.x * rr, y: c.y - n.y * rr, t: t || 0, rails: b.rails });
        b.x = c.x - n.x * rr; b.y = c.y - n.y * rr; const r0 = b.rails; railHit(b, n, p); b.rails = r0; }
    }
    if ((b.x - g.m.x) * g.a.x + (b.y - g.m.y) * g.a.y > 0) return pocketIt(b, g.id);
  }
  if (b.y < R) {
    if (!(inCornerX || inSide)) { b.y = 2 * R - b.y; hit(0, { x: 0, y: -1 }); }
  } else if (b.y > p.H - R) {
    if (!(inCornerX || inSide)) { b.y = 2 * (p.H - R) - b.y; hit(2, { x: 0, y: 1 }); }
  }
  if (b.x < R) {
    if (!inCornerY) { b.x = 2 * R - b.x; hit(3, { x: -1, y: 0 }); }
  } else if (b.x > p.W - R) {
    if (!inCornerY) { b.x = 2 * (p.W - R) - b.x; hit(1, { x: 1, y: 0 }); }
  }
  // 万一球心跑出台面很远（不该发生），按掉进最近的袋算
  if (b.x < -0.1 || b.x > p.W + 0.1 || b.y < -0.1 || b.y > p.H + 0.1) { let best = 0, bd = Infinity; for (const k of pks) { const q = hyp(b.x - k.x, b.y - k.y); if (q < bd) { bd = q; best = k.id; } } return pocketIt(b, best); }
  return false;
}
function pocketIt(b, id) { b.on = false; b.pocket = id; b.vx = b.vy = 0; return true; }
function collide(A, B, p) {
  const R = p.R;
  let nx = B.x - A.x, ny = B.y - A.y; const dist = hyp(nx, ny); nx /= dist; ny /= dist;
  const vn = (A.vx - B.vx) * nx + (A.vy - B.vy) * ny;
  if (vn <= 0) return null;
  const Jn = (1 + p.eBall) / 2 * vn;
  // 接触点相对滑动（三维，含高低杆造成的竖直方向）
  const uAx = A.vx - R * A.wz * ny, uAy = A.vy + R * A.wz * nx, uAz = R * (A.wx * ny - A.wy * nx);
  const uBx = B.vx + R * B.wz * ny, uBy = B.vy - R * B.wz * nx, uBz = -R * (B.wx * ny - B.wy * nx);
  let sx = uAx - uBx, sy = uAy - uBy, sz = uAz - uBz;
  const sn = sx * nx + sy * ny; sx -= sn * nx; sy -= sn * ny;
  const s = hyp(sx, sy, sz);
  let Jt = 0;
  if (s > 1e-6) {
    const mu = p.throwA + p.throwB * Math.exp(-p.throwC * s);
    Jt = Math.min(mu * Jn, s / 7);
    const ex = sx / s, ey = sy / s, ez = sz / s;
    A.vx -= Jt * ex; A.vy -= Jt * ey; B.vx += Jt * ex; B.vy += Jt * ey;
    // Δω = 2.5/R · n × (−Jt ŝ)，两球相同
    const cx = ny * ez, cy = -nx * ez, cz = nx * ey - ny * ex;
    const f = -2.5 * Jt / R;
    A.wx += f * cx; A.wy += f * cy; A.wz += f * cz;
    B.wx += f * cx; B.wy += f * cy; B.wz += f * cz;
  }
  A.vx -= Jn * nx; A.vy -= Jn * ny; B.vx += Jn * nx; B.vy += Jn * ny;
  return { x: A.x, y: A.y, nx, ny };
}
// 核心模拟。layout: {cue, obj?, others?:[{x,y}]}；opts: {untilImpact, untilFirstHit, record, tMax, maxRails}
// impact = 白球第一次碰到 obj；firstHit = 白球第一次碰到的球（1 = obj，2.. = others）
function simulate(layout, shot, p, opts) {
  opts = opts || {};
  const pks = pockets(p), dt = 0.0005;
  const cb = ballState(layout.cue.x, layout.cue.y), ob = layout.obj ? ballState(layout.obj.x, layout.obj.y) : null;
  const balls = [cb]; if (ob) balls.push(ob); else balls.push(null);
  for (const o of (layout.others || [])) balls.push(ballState(o.x, o.y));
  const rec = opts.record;
  for (const b of balls) if (b) { b.log = rec ? [] : null; b.jawLog = rec ? [] : null; }
  strike(cb, shot.dir, shot.speed, shot.tip, p);
  const tMax = opts.tMax || (p.muS === 0 ? 3.0 : 25);
  const cuePath = [{ x: cb.x, y: cb.y }], objPath = ob ? [{ x: ob.x, y: ob.y }] : [], otherPaths = balls.slice(2).map(b => [{ x: b.x, y: b.y }]), frames = [], frameLen = []; // frameLen[i]：第 i 帧时每条路线已有几个点，画出杆后的实线用
  let t = 0, impact = null, recontact = null, firstHit = null, lastRec = 0, lastFrame = -1, rollAt = null;
  const cueTouched = new Set(), objTouched = new Set();
  const live = balls.map((b, i) => b ? i : -1).filter(i => i >= 0);
  for (let i = 0; t < tMax; i++) {
    t += dt;
    let moving = false;
    for (const k of live) {
      const b = balls[k];
      if (!b.on) continue;
      if (hyp(b.vx, b.vy) < 1e-3 && hyp(b.vx - p.R * b.wy, b.vy + p.R * b.wx) < 1e-3) { b.vx = b.vy = 0; b.wx = b.wy = 0; continue; }
      moving = true;
      clothStep(b, p, dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      walls(b, p, pks, t);
      if (rec && b === cb && cb.log.length && cb.log[cb.log.length - 1].k == null) cb.log[cb.log.length - 1].k = cuePath.length; // 白球碰库时路线上已经记了几个点（这些点都在碰库以前）
    }
    for (let ia = 0; ia < live.length; ia++) for (let ib = ia + 1; ib < live.length; ib++) {
      const A = balls[live[ia]], B = balls[live[ib]];
      if (!A.on || !B.on) continue;
      const dx = B.x - A.x, dy = B.y - A.y, d = hyp(dx, dy);
      if (d >= 2 * p.R) continue;
      // 退回到刚接触的位置：求 τ≥0 使 |(dx,dy) + τ(rvx,rvy)| = 2R
      const rvx = A.vx - B.vx, rvy = A.vy - B.vy, a = rvx * rvx + rvy * rvy, c = d * d - 4 * p.R * p.R;
      const B2 = 2 * (dx * rvx + dy * rvy), disc = B2 * B2 - 4 * a * c;
      let tau = a > 0 && disc >= 0 ? (-B2 + Math.sqrt(disc)) / (2 * a) : 0;
      if (!(tau >= 0 && tau < dt * 2)) tau = 0;
      A.x -= A.vx * tau; A.y -= A.vy * tau; B.x -= B.vx * tau; B.y -= B.vy * tau;
      const hit = collide(A, B, p);
      if (hit && A === cb && impact && live[ib] >= 2) cueTouched.add(live[ib]);
      if (hit && A === ob && live[ib] >= 2) objTouched.add(live[ib]);
      if (hit && A === cb) {
        if (!firstHit) {
          firstHit = { ball: live[ib], x: cb.x, y: cb.y, t, rails: cb.rails };
          if (opts.untilFirstHit) return { firstHit, cueRailHits: cb.log };
        }
        // 白球第二次碰到目标球（二次碰）：记下第一次，和那时目标球已经吃了几库
        if (B === ob && impact && !recontact && t - impact.t > 0.02) recontact = { x: cb.x, y: cb.y, t, objRails: ob.rails, obj: { x: ob.x, y: ob.y } };
        if (B === ob && !impact) {
          impact = { x: cb.x, y: cb.y, t, objDir: Math.atan2(ob.vy, ob.vx), obj: { x: ob.x, y: ob.y }, n: { x: hit.nx, y: hit.ny }, cueV: { x: cb.vx, y: cb.vy }, rails: cb.rails };
          if (rec) { cuePath.push({ x: cb.x, y: cb.y, mark: 'impact' }); }
          if (opts.untilImpact) return { impact };
        }
      }
      A.x += A.vx * tau; A.y += A.vy * tau; B.x += B.vx * tau; B.y += B.vy * tau;
    }
    if (rec) {
      if (impact && !rollAt && cb.on) {
        const u = hyp(cb.vx - p.R * cb.wy, cb.vy + p.R * cb.wx);
        if (u < 1e-3 && hyp(cb.vx, cb.vy) > 0.01) rollAt = { x: cb.x, y: cb.y };
      }
      if (t - lastRec >= 0.004) {
        lastRec = t;
        if (cb.on) cuePath.push({ x: cb.x, y: cb.y });
        if (ob && ob.on) objPath.push({ x: ob.x, y: ob.y });
        for (let k = 2; k < balls.length; k++) if (balls[k].on) otherPaths[k - 2].push({ x: balls[k].x, y: balls[k].y });
      }
      const fi = Math.floor(t * 60);
      if (fi !== lastFrame) { lastFrame = fi; const f = [];
        for (const b of balls) { if (b && b.on) f.push(b.x, b.y); else f.push(NaN, NaN); }
        frames.push(f); frameLen.push([cuePath.length, objPath.length, ...otherPaths.map(a => a.length)]); }
    }
    if (!moving) break;
    if ((opts.untilImpact || opts.untilFirstHit) && t > 6) break;
    if (opts.maxRails && cb.rails > opts.maxRails && !firstHit) break;
    // 只看目标球怎么走时（老师找翻袋瞄准）：目标球落袋、停下或吃的库超过 objStop 就不往下算
    if (opts.objAlone && impact && cb.on && t - impact.t > 0.02) { cb.on = false; cb.vx = cb.vy = 0; if (cb.wx !== undefined) cb.wx = cb.wy = cb.wz = 0; }
    if (opts.objStop && impact && ob && (!ob.on || ob.rails > opts.objStop || (ob.vx === 0 && ob.vy === 0))) break;
  }
  if (opts.untilFirstHit) return { firstHit: null, cueRailHits: cb.log };
  if (rec) { const f = []; for (const b of balls) { if (b && b.on) f.push(b.x, b.y); else f.push(NaN, NaN); } frames.push(f); // 最后一帧：球停下或落袋后的样子
    if (cb.on) cuePath.push({ x: cb.x, y: cb.y }); if (ob && ob.on) objPath.push({ x: ob.x, y: ob.y });
    for (let k = 2; k < balls.length; k++) if (balls[k].on) otherPaths[k - 2].push({ x: balls[k].x, y: balls[k].y });
    frameLen.push([cuePath.length, objPath.length, ...otherPaths.map(a => a.length)]); }
  return {
    impact, recontact, firstHit, cuePath, objPath, otherPaths, frames, frameLen, rollAt,
    cueEnd: { x: cb.x, y: cb.y }, cueIn: !cb.on, cuePocket: cb.pocket,
    objIn: ob ? !ob.on : false, objPocket: ob ? ob.pocket : -1, objEnd: ob ? { x: ob.x, y: ob.y } : null,
    cueRails: cb.rails, objRails: ob ? ob.rails : 0, cueRailHits: cb.log, objRailHits: ob ? ob.log : null, objJawHits: ob ? ob.jawLog : null,
    othersEnd: balls.slice(2).map(b => ({ x: b.x, y: b.y, in: !b.on })), cueTouched: [...cueTouched], objTouched: [...objTouched],
    cueMaxVn: cb.maxVn || 0, objMaxVn: ob ? ob.maxVn || 0 : 0, maxVn: Math.max(...balls.filter(Boolean).map(q => q.maxVn || 0)),
    stopped: t < tMax, time: t
  };
}
function ghostDir(layout, pocket, p) {
  const ox = layout.obj.x, oy = layout.obj.y;
  const tx = pocket.aim.x - ox, ty = pocket.aim.y - oy, tl = hyp(tx, ty);
  const gx = ox - tx / tl * 2 * p.R, gy = oy - ty / tl * 2 * p.R;
  const dx = gx - layout.cue.x, dy = gy - layout.cue.y, dl = hyp(dx, dy);
  return { dir: { x: dx / dl, y: dy / dl }, ghost: { x: gx, y: gy }, dist: dl, line: { x: tx / tl, y: ty / tl } };
}
function cutAngle(layout, pocket, p) {
  const g = ghostDir(layout, pocket, p);
  const c = g.dir.x * g.line.x + g.dir.y * g.line.y;
  return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
}
// 自动补偿瞄准：让目标球离开方向正对袋口（抵消偏移、投掷）
function solveAim(layout, pocket, speed, tip, p) {
  const g = ghostDir(layout, pocket, p);
  const base = Math.atan2(g.dir.y, g.dir.x);
  function err(th) {
    const r = simulate(layout, { dir: { x: Math.cos(th), y: Math.sin(th) }, speed, tip }, p, { untilImpact: true });
    if (!r.impact || r.impact.rails > 0) return null;
    const want = Math.atan2(pocket.aim.y - r.impact.obj.y, pocket.aim.x - r.impact.obj.x);
    let e = r.impact.objDir - want; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    return e;
  }
  // 先在 ±5° 内找到误差变号的区间，再二分求解（避免薄切时打空导致发散）
  const step = 0.2 * Math.PI / 180, cache = new Map();
  const E = th => { const k = th.toFixed(9); if (!cache.has(k)) cache.set(k, err(th)); return cache.get(k); };
  let lo = null, hi = null;
  const e0 = E(base);
  if (e0 !== null && Math.abs(e0) < 1e-5) return { dir: g.dir, ok: true, adjustDeg: 0 };
  for (let i = 1; i <= 25 && lo === null; i++) {
    for (const sg of [1, -1]) {
      const a = base + sg * (i - 1) * step, b = base + sg * i * step, ea = E(a), eb = E(b);
      if (ea !== null && eb !== null && Math.sign(ea) !== Math.sign(eb) && Math.abs(ea) + Math.abs(eb) < 1) { lo = a; hi = b; break; }
    }
  }
  if (lo === null) return { dir: g.dir, ok: false, adjustDeg: 0 };
  let elo = E(lo);
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2, em = E(mid);
    if (em === null) break;
    if (Math.sign(em) === Math.sign(elo)) { lo = mid; elo = em; } else hi = mid;
  }
  const th = (lo + hi) / 2, ef = E(th);
  return { dir: { x: Math.cos(th), y: Math.sin(th) }, ok: ef !== null && Math.abs(ef) < 0.002, adjustDeg: (th - base) * 180 / Math.PI };
}
const HEIGHTS = [{ k: 1, name: '高杆' }, { k: 0, name: '中杆' }, { k: -1, name: '低杆' }];
const SIDES = [{ k: 1, name: '左塞' }, { k: 0, name: '不加塞' }, { k: -1, name: '右塞' }];
// tip 可以是 {h, s}（单位 R）或标准杆位编号 height/side
function shoot(layout, pocket, tip, speed, p) {
  const aim = solveAim(layout, pocket, speed, tip, p);
  const r = simulate(layout, { dir: aim.dir, speed, tip }, p, { record: true });
  r.aim = aim; r.speed = speed; r.tip = tip;
  return r;
}
function clampTip(h, s, p) { const m = hyp(h, s); return m > p.tipMax ? { h: h * p.tipMax / m, s: s * p.tipMax / m } : { h, s }; }
// ---------- 练习题：停到位、走到位、K 球（分离角、吃库等页面共用） ----------
// 区域：{kind:'circle',x,y,r} 圈；{kind:'rect',x0,y0,x1,y1} 方块；{kind:'half',ax,ay,nx,ny} 一条线后面的一片（(p−a)·n ≥ 0 算在里面）
function regionOut(g, q) {
  if (g.kind === 'circle') return Math.max(0, hyp(q.x - g.x, q.y - g.y) - g.r);
  if (g.kind === 'rect') { const dx = Math.max(g.x0 - q.x, 0, q.x - g.x1), dy = Math.max(g.y0 - q.y, 0, q.y - g.y1); return hyp(dx, dy); }
  return Math.max(0, -((q.x - g.ax) * g.nx + (q.y - g.ay) * g.ny));
}
function regionCenter(g, p) {
  if (g.kind === 'circle') return { x: g.x, y: g.y };
  if (g.kind === 'rect') return { x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2 };
  return { x: g.ax + g.nx * 0.3, y: g.ay + g.ny * 0.3 };
}
// 画图用的多边形（台面坐标）；half 返回球台被这条线切下的一块，另给 line 两个端点
function regionPoly(g, p) {
  if (g.kind === 'circle') { const pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI; pts.push({ x: g.x + g.r * Math.cos(a), y: g.y + g.r * Math.sin(a) }); } return { pts }; }
  if (g.kind === 'rect') return { pts: [{ x: g.x0, y: g.y0 }, { x: g.x1, y: g.y0 }, { x: g.x1, y: g.y1 }, { x: g.x0, y: g.y1 }] };
  const box = [{ x: 0, y: 0 }, { x: p.W, y: 0 }, { x: p.W, y: p.H }, { x: 0, y: p.H }], f = q => (q.x - g.ax) * g.nx + (q.y - g.ay) * g.ny, pts = [], line = [];
  for (let i = 0; i < 4; i++) { const A = box[i], B = box[(i + 1) % 4], fa = f(A), fb = f(B);
    if (fa >= 0) pts.push(A);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb), X = { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t }; pts.push(X); line.push(X); } }
  return { pts, line };
}
const afterImpact = r => { const i = r.cuePath.findIndex(q => q.mark === 'impact'); return i < 0 ? [] : r.cuePath.slice(i); };
const cm = d => Math.max(1, Math.round(d * 100)) + ' 厘米';
// 方向：从白球走的方向看，点 v 在左边还是右边
function sideWord(t, v) { return t.x * v.y - t.y * v.x > 0 ? '左' : '右'; }
function nearestOnPath(pts, test) { let best = Infinity, k = -1; for (let i = 0; i < pts.length; i++) { const d = test(pts[i]); if (d < best) { best = d; k = i; } } return { d: best, k }; }
function travelDir(pts, k) { const a = pts[Math.max(0, k - 3)], b = pts[Math.min(pts.length - 1, Math.max(k, 3))]; const L = hyp(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; }
// 吃库题：白球先吃库（至少 railsMin 库），再碰到目标球；挡路的球碰不得；白球落袋算没做到
function judgeHit(task, layout, r, p) {
  const all = layout.others || [], roles = task.roles || all.map(() => 'free'), need = task.railsMin || 1, o = layout.obj, pts = r.cuePath;
  if (r.firstHit && r.firstHit.ball >= 2) return { ok: false, msg: roles[r.firstHit.ball - 2] === 'block' ? '白球碰到了挡路的球' : '白球先碰到了别的球' };
  if (!r.firstHit) {
    if (r.cueIn) return { ok: false, msg: '白球落进了' + POCKET_NAME[r.cuePocket] + '，没碰到目标球' };
    const n = nearestOnPath(pts, q => hyp(q.x - o.x, q.y - o.y)), t = travelDir(pts, n.k);
    return { ok: false, msg: '白球没碰到目标球，离球最近还差约 ' + cm(n.d - 2 * p.R) + '，球在路线' + sideWord(t, { x: o.x - pts[n.k].x, y: o.y - pts[n.k].y }) + '边' };
  }
  const k = r.firstHit.rails;
  if (k < need) return { ok: false, msg: k === 0 ? '白球没吃库就直接碰到了目标球' : '白球只吃了 ' + k + ' 库就碰到了目标球，要吃 ' + need + ' 库' };
  const touched = new Set(r.cueTouched || []);
  if (roles.some((ro, i) => ro === 'block' && touched.has(i + 2))) return { ok: false, msg: '碰到目标球以后，白球又碰到了挡路的球' };
  if (r.cueIn) return { ok: false, msg: '碰到了目标球，但白球最后落袋了' };
  return { ok: true, msg: '白球吃 ' + k + ' 库碰到了目标球' };
}
// 翻袋题：目标球要先吃够 bankRails 库，再进指定的袋。没进时说离袋口多远、从袋口哪一边过去
// （左右按出杆前站在白球后面看：画面上的左右），好分清是思路错了还是只差一点
const POCKET_NAME = ['左下角袋', '下中袋', '右下角袋', '右上角袋', '上中袋', '左上角袋'];
function objReadings(r, p) {
  // 目标球每次碰库的点，按正对的颗星读（翻袋习惯看碰库点）
  return (r.objRailHits || []).map(h => ({ rail: h.rail, at: (h.rail === 0 || h.rail === 2 ? h.x : h.y) / DIAMOND, x: h.x, y: h.y }));
}
// 目标球进袋前最后一次碰库，离进的那个袋口中心不到约 10 厘米、而且是组成这个袋口的库：
// 这是擦到袋口边的库，不算吃库数。道理：库边在袋角圆弧的切点断开，角袋这一点沿库边离角点约 7 厘米，球碰库的点离它不到一个球半径（约 2.9 厘米）时，
// 擦的是袋角旁边那一小段库，沿库算约 10 厘米。这是这个程序的约定，不是查到的规则；随机球位里这类碰库的距离是连续的，没有明显的分界
const MOUTH_GRAZE = 0.10;
function potRails(r, p) {
  const n = r.objRails || 0, hits = r.objRailHits || [];
  if (!r.objIn || !hits.length) return { rails: n, graze: false };
  const k = pockets(p)[r.objPocket], l = hits[hits.length - 1];
  const adj = k.kind === 'side' ? l.rail === (k.y > 0 ? 2 : 0) : l.rail === (k.y > 0 ? 2 : 0) || l.rail === (k.x > 0 ? 1 : 3);
  const graze = adj && hyp(l.x - k.aim.x, l.y - k.aim.y) < MOUTH_GRAZE;
  return { rails: graze ? n - 1 : n, graze };
}
function potWord(r, p) { const g = potRails(r, p); return (g.rails ? '目标球吃 ' + g.rails + ' 库' + (g.graze ? '，进袋前擦到袋口边的库，' : '') : g.graze ? '目标球擦到袋口边的库，' : '目标球') + '进了' + POCKET_NAME[r.objPocket]; }
function judgePot(task, layout, r, p) {
  const pks = pockets(p), k = pks[task.pocket], need = task.bankRails || 0, d = r.dir || { x: 1, y: 0 };
  // 挡路的球（role 为 block）：白球或目标球碰到它就算没做到，并说是哪颗球碰到的
  const roles = task.roles || [], blk = roles.map((ro, i) => ro === 'block' ? i + 2 : -1).filter(i => i >= 0);
  const bname = b => blk.length > 1 ? '挡路的第 ' + (blk.indexOf(b) + 1) + ' 颗球' : '挡路的球';
  if (r.firstHit && r.firstHit.ball !== 1) return { ok: false, msg: blk.includes(r.firstHit.ball) ? '白球先碰到了' + bname(r.firstHit.ball) : '白球先碰到了别的球' };
  if (!r.impact) return { ok: false, msg: '白球没碰到目标球' };
  const bc = blk.find(b => (r.cueTouched || []).includes(b)), bo = blk.find(b => (r.objTouched || []).includes(b));
  if (bo != null) return { ok: false, msg: '目标球碰到了' + bname(bo) + (r.objIn ? '，进袋也不算' : '') };
  if (bc != null) return { ok: false, msg: '白球碰到了' + bname(bc) + (r.objIn ? '，目标球进袋也不算' : '') };
  const hits = r.objRailHits || [], into = r.objIn ? r.objPocket : -1;
  const pr = potRails(r, p);
  if (into === task.pocket && pr.rails >= need) return r.cueIn ? { ok: false, msg: '目标球进了，但白球也落袋了' } : { ok: true, msg: need ? potWord(r, p) : '目标球进了' };
  if (into === task.pocket) return { ok: false, msg: pr.rails ? '目标球只吃了 ' + pr.rails + ' 库就进了' + POCKET_NAME[into] + '，要的是 ' + need + ' 库' : '目标球没吃库就直接进了' + POCKET_NAME[into] + '，这题要翻进去' };
  if (into >= 0) return { ok: false, msg: '目标球进了' + POCKET_NAME[into] + '，不是' + POCKET_NAME[task.pocket] };
  // 没进：从吃够库以后的路线里找离袋口最近的一点
  const pts = r.objPath || [];
  if (need && hits.length < need) {
    if (!hits.length) return { ok: false, msg: '目标球没碰到库' + (r.objEnd ? '，停在离' + POCKET_NAME[task.pocket] + '约 ' + cm(hyp(r.objEnd.x - k.aim.x, r.objEnd.y - k.aim.y)) : '') };
  }
  // 白球又碰到了目标球：在目标球走完要吃的库、到袋口以前碰的，就是被撞偏的
  // 吃够库以后、下一次碰库以前第一次碰到目标袋的袋角（碰袋角不算吃库）。目标球先碰袋角没进、弹回来才被白球碰到，按碰袋角说，不算被白球撞偏
  const jw = (r.objJawHits || []).find(j => j.pocket === task.pocket && j.rails === need);
  if (r.recontact && r.recontact.objRails <= need && !(jw && jw.t < r.recontact.t)) return { ok: false, msg: '白球又碰到了目标球，把它撞偏了', recontact: true };
  const idxOf = h => { let bd = Infinity, at = 0; pts.forEach((q, j) => { const dd = hyp(q.x - h.x, q.y - h.y); if (dd < bd) { bd = dd; at = j; } }); return at; };
  const h = need ? hits[need - 1] : null;
  const from = h ? idxOf(h) : 0;
  // 距离只量到下一次碰库为止：目标球先撞到别的库，就说撞在哪条库、离袋口多远
  const nx = hits[need], to = nx ? idxOf(nx) + 1 : pts.length;
  const after = pts.slice(from, Math.max(from + 1, to)); if (!after.length) return { ok: false, msg: '目标球没进' };
  const n = nearestOnPath(after, q => hyp(q.x - k.aim.x, q.y - k.aim.y)), q = after[n.k], dist = n.d;
  // 偏哪边：按球台说，不按画面左右（角袋常在站位身后，画面左右会说反）
  // 中袋：偏向哪一头的角袋；角袋：偏到长库那边还是短库那边
  const RN = ['下长库', '右短库', '上长库', '左短库'], ox = q.x - k.aim.x, oy = q.y - k.aim.y, t = travelDir(after, n.k);
  let side;
  if (k.kind === 'side') side = POCKET_NAME[task.pocket] + '往' + POCKET_NAME[k.y > 0 ? (ox < 0 ? 5 : 3) : (ox < 0 ? 0 : 2)] + '那一边';
  else { const longR = k.y > 0 ? 2 : 0, shortR = k.x > 0 ? 1 : 3, rx = Math.abs(q.x - k.x), ry = Math.abs(q.y - k.y);
    // 吃够库以后先撞到袋口旁边哪条库，就是偏到了哪边；没撞到就看离袋口最近时靠哪条库
    const nb = hits.slice(need).find(h => (h.rail === longR || h.rail === shortR) && hyp(h.x - k.x, h.y - k.y) < 2 * DIAMOND);
    side = POCKET_NAME[task.pocket] + '旁边的' + RN[nb ? nb.rail : rx > ry ? longR : shortR] + '那一边'; }
  const toward = (-ox * t.x - oy * t.y) / (hyp(ox, oy) || 1);
  // 吃够库以后、下一次碰库以前碰到了目标袋的袋角：偏的方向就是碰到的那个袋角，距离按碰到那一刻量
  // （不能用离袋口最近的点：球被袋角弹开以后，最近点常常跑到对面）
  if (jw) {
    let js;
    if (k.kind === 'side') js = POCKET_NAME[task.pocket] + '往' + POCKET_NAME[k.y > 0 ? (jw.jaw === 0 ? 3 : 5) : (jw.jaw === 0 ? 2 : 0)] + '那一边';
    else js = POCKET_NAME[task.pocket] + '旁边的' + RN[jw.jaw === 0 ? (k.y > 0 ? 2 : 0) : (k.x > 0 ? 1 : 3)] + '那一边';
    return { ok: false, msg: '目标球到了袋口，碰到袋角没进，偏到了' + js + '，碰袋角时离袋口中心约 ' + cm(hyp(jw.x - k.aim.x, jw.y - k.aim.y)), jaw: jw };
  }
  if (nx && n.k >= after.length - 3) {
    // 离袋口最近的地方就是下一次碰库的地方：球还没到袋口就先撞到了库
    if (k.kind === 'side') side = POCKET_NAME[task.pocket] + '往' + POCKET_NAME[k.y > 0 ? (nx.x < k.x ? 5 : 3) : (nx.x < k.x ? 0 : 2)] + '那一边';
    else { const longR = k.y > 0 ? 2 : 0, shortR = k.x > 0 ? 1 : 3; if (nx.rail === longR || nx.rail === shortR) side = POCKET_NAME[task.pocket] + '旁边的' + RN[nx.rail] + '那一边'; }
    return { ok: false, msg: '目标球偏到了' + side + '，先撞在' + RN[nx.rail] + '离' + POCKET_NAME[task.pocket] + '约 ' + cm(hyp(nx.x - k.aim.x, nx.y - k.aim.y)) + '的地方' };
  }
  if (n.k >= after.length - 3 && dist > 0.03) return { ok: false, msg: toward > 0.7 ? '目标球力度不够，停在离' + POCKET_NAME[task.pocket] + '约 ' + cm(dist) + '的地方'
    : '目标球停在离' + POCKET_NAME[task.pocket] + '约 ' + cm(dist) + '的地方，走的方向也偏到了' + side };
  return { ok: false, msg: '目标球偏到了' + side + '，离袋口中心约 ' + cm(dist) };
}
// 自己瞄准的一杆：dir 是球杆方向（加塞的偏移照样算）
function shootAim(layout, dir, tip, speed, p, opts) {
  const r = simulate(layout, { dir, speed, tip }, p, Object.assign({ record: true }, opts || {}));
  r.speed = speed; r.tip = tip; r.dir = dir;
  return r;
}
// 颗星线：颗星画在库面上，离库边鼻子约 BW 米（台面外侧）
const BW = 0.11;
// 白球每次吃库的位置，照颗星的读法：把来球的路线延长到颗星线上读数（不是读接触点）
// 返回 [{rail, at}]，rail 0 下长库、1 右短库、2 上长库、3 左短库；at 是从左（长库）或从下（短库）数的颗星数
function railReadings(r, p) {
  const pts = r.cuePath, out = [], d = DIAMOND;
  for (const h of (r.cueRailHits || [])) {
    let k = 0, bd = Infinity; pts.forEach((q, j) => { const dd = hyp(q.x - h.x, q.y - h.y); if (dd < bd) { bd = dd; k = j; } });
    const pv = pts.slice(0, k).reverse().find(q => hyp(q.x - h.x, q.y - h.y) > 0.04); if (!pv) continue;
    const ux = h.x - pv.x, uy = h.y - pv.y;
    let at;
    if (h.rail === 0 || h.rail === 2) { const ty = h.rail === 0 ? -BW : p.H + BW; if (Math.abs(uy) < 1e-9) continue; at = (h.x + ux * (ty - h.y) / uy) / d; }
    else { const tx = h.rail === 3 ? -BW : p.W + BW; if (Math.abs(ux) < 1e-9) continue; at = (h.y + uy * (tx - h.x) / ux) / d; }
    // 贴着库边很斜地进角：延长线会越过角袋到台外，这时改读碰库点（正对着的颗星），并标出来
    const Lr = (h.rail === 0 || h.rail === 2 ? p.W : p.H) / d, byContact = !(at >= -0.05 && at <= Lr + 0.05);
    if (byContact) at = (h.rail === 0 || h.rail === 2 ? h.x : h.y) / d;
    out.push({ rail: h.rail, at, x: h.x, y: h.y, byContact });
  }
  return out;
}
// 球杆方向延长到颗星线上的点：{rail, at, x, y}
function aimReading(from, dir, p) {
  let best = null;
  const cand = [[0, null, -BW], [2, null, p.H + BW], [3, -BW, null], [1, p.W + BW, null]];
  for (const [rail, X, Y] of cand) {
    let t; if (Y !== null) { if (Math.abs(dir.y) < 1e-12) continue; t = (Y - from.y) / dir.y; } else { if (Math.abs(dir.x) < 1e-12) continue; t = (X - from.x) / dir.x; }
    if (t <= 0) continue; const x = from.x + dir.x * t, y = from.y + dir.y * t;
    if (x < -BW - 1e-9 || x > p.W + BW + 1e-9 || y < -BW - 1e-9 || y > p.H + BW + 1e-9) continue;
    if (!best || t < best.t) best = { rail, t, x, y, at: (rail === 0 || rail === 2 ? x : y) / DIAMOND };
  }
  return best;
}
// Corner-5 三库算法（长库 → 短库 → 长库）：出发数 C − 第一库 F = 第三库 T
// C：把球杆线往后延长到这一边长库的颗星线，离“和出杆方向相反的那头”的角每一颗星减 0.5（角上是 5，中袋是 3）
// F：第一库在对面长库，从出杆方向那头的角数；T：第三库回到这一边长库，也从出杆方向那头的角数
// 只在 C 在 3–5、F 在 0–5 时给出，别的摆法这个算法不管
function corner5(cue, dir, p) {
  const d = DIAMOND, f = aimReading(cue, dir, p);
  if (!f || Math.abs(dir.x) < 1e-6 || Math.abs(dir.y) < 1e-6 || !(f.rail === 0 || f.rail === 2)) return null;
  // 往后延长到这一边长库的颗星线（两条颗星线在角上相交，角上的出发点也算）
  const by = f.rail === 2 ? -BW : p.H + BW, tb = (by - cue.y) / -dir.y, b = { x: cue.x - dir.x * tb, y: by };
  if (!(tb > 0) || b.x < -BW - 0.04 || b.x > p.W + BW + 0.04) return null;
  const toRight = dir.x > 0, L = p.W / d;
  const back = Math.max(0, toRight ? b.x / d : L - b.x / d);      // 出发点离反方向那头的角袋有几颗星（角上算 0）
  // 先把 C、F 取一位小数再相减，屏幕上写的三个数才对得上（不会出现 4.9 − 2.9 = 1.9）
  const r1 = v => Math.round(v * 10) / 10;
  const C = r1(5 - back / 2), F = r1(toRight ? L - f.x / d : f.x / d), T = r1(C - F);
  if (C < 3 - 1e-9 || C > 5 + 1e-9 || F < -1e-9 || F > 5 + 1e-9) return null;
  const third = f.rail === 2 ? 0 : 2, tx = toRight ? (L - T) * d : T * d;
  return { C, F, T, toRight, first: f.rail, third, from: { x: b.x, y: b.y }, to: { x: f.x, y: f.y },
    tPt: { x: tx, y: third === 0 ? -BW : p.H + BW }, read: v => toRight ? L - v : v };
}
// 第一次碰库的进、出角度：和库边垂线的夹角（0° 是垂直撞库），取碰库点前后各约 4 厘米的走向
function railAngles(r) {
  const h = (r.cueRailHits || [])[0], pts = r.cuePath || [];
  if (!h || pts.length < 3) return null;
  const k = nearestOnPath(pts, q => hyp(q.x - h.x, q.y - h.y)).k, horiz = h.rail === 0 || h.rail === 2;
  const walk = (dir) => { let i = k, s = 0; while (i + dir >= 0 && i + dir < pts.length && s < 0.04) { s += hyp(pts[i + dir].x - pts[i].x, pts[i + dir].y - pts[i].y); i += dir; } return s > 0.01 ? pts[i] : null; };
  const a = walk(-1), b = walk(1);
  if (!a || !b) return null;
  const ang = (u, v) => { const along = Math.abs(horiz ? v.x - u.x : v.y - u.y), across = Math.abs(horiz ? v.y - u.y : v.x - u.x); return Math.atan2(along, across) * 180 / Math.PI; };
  return { rail: h.rail, inDeg: ang(a, h), outDeg: ang(h, b) };
}
// 判断一杆有没有完成题目；msg 说清差在哪
function judgeTask(task, layout, r, p) {
  if (task.type === 'hit') return judgeHit(task, layout, r, p);
  if (task.type === 'pot' && task.pocket != null && r.dir) return judgePot(task, layout, r, p);
  if (!r.impact) return { ok: false, msg: '白球没碰到目标球' };
  if (r.firstHit && r.firstHit.ball !== 1) return { ok: false, msg: '白球先碰到了别的球' };
  if (r.cueIn) return { ok: false, msg: '白球落袋了' };
  if (!r.objIn) return { ok: false, msg: '目标球没进' };
  // 挡路的球：白球或目标球碰到就算没做到（所有题型都查）
  const touched = new Set(r.cueTouched || []), objT = new Set(r.objTouched || []), all = layout.others || [], roles = task.roles || all.map(() => task.type === 'kick' ? 'kick' : 'free');
  if (roles.some((ro, i) => ro === 'block' && touched.has(i + 2))) return { ok: false, msg: '白球碰到了挡路的球' };
  if (roles.some((ro, i) => ro === 'block' && objT.has(i + 2))) return { ok: false, msg: '目标球碰到了挡路的球' };
  const pts = afterImpact(r);
  if (task.type === 'stop') {
    const g = task.region, out = regionOut(g, r.cueEnd);
    if (out <= 0) return { ok: true, msg: '白球停在区域里' };
    const n = nearestOnPath(pts, q => regionOut(g, q));
    if (n.d <= 0) { let last = 0; for (let i = 0; i < pts.length; i++) if (regionOut(g, pts[i]) <= 0) last = i; let L = 0; for (let i = last + 1; i < pts.length; i++) L += hyp(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      return { ok: false, msg: '白球路线经过了区域，但没停住，多走了约 ' + cm(L) }; }
    if (g.kind === 'half') return { ok: false, msg: '白球没停过线，还差约 ' + cm(out) };
    if (n.k >= pts.length - 2) return { ok: false, msg: '白球停早了，离区域还差约 ' + cm(out) };
    // 离区域最近的点就是碰球的地方：碰完以后越走越远，说左右没有意义
    if (n.k <= 2) return { ok: false, msg: '白球走的方向离区域越来越远，碰球时离区域约 ' + cm(n.d) };
    const c = regionCenter(g, p), t = travelDir(pts, n.k);
    return { ok: false, msg: '白球路线偏了，离区域最近还差约 ' + cm(n.d) + '，区域在路线' + sideWord(t, { x: c.x - pts[n.k].x, y: c.y - pts[n.k].y }) + '边' };
  }
  if (task.type === 'touch') {
    // 圈、方块、线都可以：路线上有一点进了区域就算
    const g = task.region, n = nearestOnPath(pts, q => regionOut(g, q)), nm = g.kind === 'circle' ? '圈' : g.kind === 'rect' ? '方块' : '线';
    if (n.d <= 0) return { ok: true, msg: g.kind === 'half' ? '白球过了线' : '白球经过了' + nm };
    const c = regionCenter(g, p), t = travelDir(pts, n.k);
    if (g.kind === 'half') return { ok: false, msg: '白球没过线，还差约 ' + cm(n.d) };
    if (n.k <= 2) return { ok: false, msg: '白球走的方向离' + nm + '越来越远，碰球时离' + nm + '约 ' + cm(n.d) };
    return { ok: false, msg: '白球路线离' + nm + '最近还差约 ' + cm(n.d) + '，' + nm + '在路线' + sideWord(t, { x: c.x - pts[n.k].x, y: c.y - pts[n.k].y }) + '边' };
  }
  if (task.type === 'pot') return { ok: true, msg: '目标球进了' };
  // K 球：每个要 K 的球都离开原位一个球径以上（落袋也算），并且白球至少亲自碰到其中一颗；其余的被别的球撞开也算
  const idx = roles.map((ro, i) => ro === 'kick' ? i : -1).filter(i => i >= 0), others = idx.map(i => all[i]);
  const tk = idx.map(i => touched.has(i + 2));
  const moved = idx.map((k, i) => { const e = r.othersEnd[k]; return e.in ? Infinity : hyp(e.x - others[i].x, e.y - others[i].y); });
  const away = moved.map(m => m > 2 * p.R), many = others.length > 1;
  if (!tk.some(Boolean)) {
    let best = { d: Infinity, k: 0, o: others[0] }; for (const o of others) { const n = nearestOnPath(pts, q => hyp(q.x - o.x, q.y - o.y)); if (n.d < best.d) best = { d: n.d, k: n.k, o }; }
    if (best.k <= 2) return { ok: false, msg: '白球没碰到库边的球，白球走的方向离球越来越远' };
    const t = travelDir(pts, best.k);
    return { ok: false, msg: '白球没碰到库边的球，离球最近还差约 ' + cm(best.d - 2 * p.R) + '，球在路线' + sideWord(t, { x: best.o.x - pts[best.k].x, y: best.o.y - pts[best.k].y }) + '边' };
  }
  if (away.every(Boolean)) return { ok: true, msg: many ? '球都 K 开了' : '球 K 开了' };
  const i = away.findIndex(x => !x);
  if (!many) return { ok: false, msg: 'K 到了，但球只动了约 ' + cm(moved[i]) + '，要离开原位一个球径以上才算 K 开' };
  return { ok: false, msg: '有一颗球只动了约 ' + cm(moved[i]) + '，每颗都要离开原位一个球径以上才算 K 开' };
}
const K = [0.95, 1, 1.05];
const TIP_ERR = 0.0014; // 击点误差 1.4 毫米
const NEXT_CUT = 60;     // 下一颗球能接受的最大切角（度）
// 入库检查用的几种打法：力度 ±5%，击点上下左右各偏 1.4 毫米
function variants(tip, v, p) {
  const e = TIP_ERR / p.R, out = K.map(k => ({ tip, v: v * k }));
  for (const [dh, ds] of [[e, 0], [-e, 0], [0, e], [0, -e]]) out.push({ tip: clampTip(tip.h + dh, tip.s + ds, p), v });
  return out;
}
// 题库（见 题库/格式.md）：颗星或米 → 程序里用的题目
const DIAMOND = 0.3175;
function fromBank(e, p) {
  const u = e.units === 'm' ? 1 : DIAMOND, pt = q => q && ({ x: q.x * u, y: q.y * u }), g = e.goal || {}, rg = g.region;
  let region = null;
  if (rg && rg.kind === 'circle') region = { kind: 'circle', x: rg.x * u, y: rg.y * u, r: rg.r * u };
  else if (rg && rg.kind === 'rect') region = { kind: 'rect', x0: Math.min(rg.x0, rg.x1) * u, y0: Math.min(rg.y0, rg.y1) * u, x1: Math.max(rg.x0, rg.x1) * u, y1: Math.max(rg.y0, rg.y1) * u };
  else if (rg && rg.kind === 'half') { const sg = rg.side === '-' ? -1 : 1; region = rg.axis === 'y' ? { kind: 'half', ax: 0, ay: rg.at * u, nx: 0, ny: sg } : { kind: 'half', ax: rg.at * u, ay: 0, nx: sg, ny: 0 }; }
  const others = (e.others || []).map(pt), roles = (e.others || []).map(o => o.role || 'free');
  const ref = e.reference;
  return { id: e.id, title: e.title, source: e.source, level: e.level || 3, note: e.note || '', review: e.review || { status: 'pending' }, elevation: e.elevation == null ? null : +e.elevation,
    task: { type: g.type, region, roles, text: e.title, railsMin: g.railsMin || 1, pocket: e.pocket, bankRails: e.bankRails || 0 }, layout: { cue: pt(e.cue), obj: pt(e.object), others },
    pocket: e.pocket, next: e.next ? { x: e.next.x * u, y: e.next.y * u, pocket: e.next.pocket } : null,
    ans: ref && ref.tip && ref.speed ? { tip: clampTip(ref.tip.h || 0, ref.tip.s || 0, p), v: ref.speed, text: ref.text || '', aim: ref.aim ? pt(ref.aim) : null } : null };
}
// 检查一道题：参考打法在力度 ±5%、击点偏 1.4 毫米时都要做到，撞库不超过模型范围，球不重叠、不在袋口
function verifyTask(t, p) {
  const pks = pockets(p), L = t.layout, balls = [L.cue, L.obj, ...(L.others || [])], why = [];
  for (const b of balls) { if (!b || b.x < p.R || b.x > p.W - p.R || b.y < p.R || b.y > p.H - p.R) why.push('有球不在台面上'); else if (pks.some(k => hyp(k.x - b.x, k.y - b.y) < 0.09)) why.push('有球在袋口里'); }
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) if (balls[i] && balls[j] && hyp(balls[i].x - balls[j].x, balls[i].y - balls[j].y) < 2 * p.R + 0.005) why.push('有两颗球离得不到 5 毫米');
  if (!t.ans) why.push('没有参考打法');
  if (why.length) return { ok: false, why: [...new Set(why)] };
  const pk = pks[t.pocket];
  const aimDir = t.ans.aim ? (() => { const dx = t.ans.aim.x - L.cue.x, dy = t.ans.aim.y - L.cue.y, m = hyp(dx, dy); return { x: dx / m, y: dy / m }; })() : null;
  if (!aimDir && !pk) return { ok: false, why: ['没有袋，也没有瞄准点'] };
  for (const o of variants(t.ans.tip, t.ans.v, p)) { const r = aimDir ? shootAim(L, aimDir, o.tip, o.v, p) : shoot(L, pk, o.tip, o.v, p), j = judgeTask(t.task, L, r, p);
    if (r.maxVn > p.modelVn) return { ok: false, why: ['撞库太快，超出模型范围'] };
    if (!j.ok) return { ok: false, why: ['力度 ' + o.v.toFixed(2) + ' m/s、击点 (' + o.tip.h.toFixed(2) + ',' + o.tip.s.toFixed(2) + ') 时没做到：' + j.msg] };
    // 带下一颗球的停区题：白球停下的地方打下一颗进所写的袋，切角不超过 NEXT_CUT 度
    if (t.next && t.task.type === 'stop' && pks[t.next.pocket]) { const c = cutAngle({ cue: r.cueEnd, obj: t.next }, pks[t.next.pocket], p);
      if (!(c <= NEXT_CUT)) return { ok: false, why: ['力度 ' + o.v.toFixed(2) + ' m/s、击点 (' + o.tip.h.toFixed(2) + ',' + o.tip.s.toFixed(2) + ') 时白球停的地方，下一颗进 ' + t.next.pocket + ' 号袋要切 ' + Math.round(c) + ' 度'] }; } }
  return { ok: true, why: [] };
}
// ---------- 老师：给一个区域，找出让目标球进袋、白球停进区域的打法，按思路（高中低杆、左右塞、白球吃哪几库）分组 ----------
// 网格：击点高低 −0.45…0.45R（隔 0.15）、左右 0、±0.175、±0.35R（合起来不超过 0.5R），力度 0.3 m/s 起每格 ×1.158（共 21 格）；
// 先粗查，再在做到和差 10 厘米以内的点周围按细格（高低隔 0.05、力度每格 ×1.05）往外找；每一杆都自动补偿瞄准，让目标球进这个袋。
// 用法：const T = teachStart(layout, pocket, region, p)；反复调 T.step(毫秒) 直到返回 true；结果在 T.out。进度 T.progress（0–1）
function teachStart(layout, pocket, region, p) {
  const g = ghostDir(layout, pocket, p), base = Math.atan2(g.dir.y, g.dir.x), SIDE = [-0.35, -0.175, 0, 0.175, 0.35], NV = 62;
  const memo = new Map(), lastTh = new Map(), dirOf = th => ({ x: Math.cos(th), y: Math.sin(th) });
  function aimErr(th, v, tip) { const r = simulate(layout, { dir: dirOf(th), speed: v, tip }, p, { untilImpact: true });
    if (!r.impact || r.impact.rails > 0) return null; const want = Math.atan2(pocket.aim.y - r.impact.obj.y, pocket.aim.x - r.impact.obj.x);
    let e = r.impact.objDir - want; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; return e; }
  // 割线法补偿瞄准（和 solveAim 结果差不到 0.01°，快约 6 倍）；从同一击点上一个力度的瞄准方向开始找
  function aim(v, tip, th0) { let a = th0, ea = aimErr(a, v, tip); if (ea === null) return null; if (Math.abs(ea) < 5e-4) return a;
    let b = a - Math.sign(ea) * 5e-4, eb = aimErr(b, v, tip);
    for (let i = 0; i < 8; i++) { if (eb === null) return null; if (Math.abs(eb) < 5e-4) return b; const c = b - eb * (b - a) / (eb - ea); a = b; ea = eb; b = Math.max(a - 0.01, Math.min(a + 0.01, c)); eb = aimErr(b, v, tip); }
    return eb !== null && Math.abs(eb) < 0.002 ? b : null; }
  const potted = r => !!(r.impact && (!r.firstHit || r.firstHit.ball === 1) && r.objIn && r.objPocket === pocket.id && !r.cueIn && r.maxVn <= p.modelVn);
  function run(tip, v, th0) { const th = aim(v, tip, th0); if (th == null) return null; const r = simulate(layout, { dir: dirOf(th), speed: v, tip }, p, {}); r.th = th; return r; }
  const objOk = r => !!(r.impact && (!r.firstHit || r.firstHit.ball === 1) && r.objIn && r.objPocket === pocket.id);
  // 一个格点：ih 是击点高低（h = −0.5 + ih × 0.05，细查不加塞时 ih 可以是半格），is 是左右塞档，iv 是力度档
  function evalAt(key, lk, h, s, ih, is, iv) { if (memo.has(key)) return memo.get(key); let res;
    if (hyp(h, s) > p.tipMax + 1e-9) res = { bad: true };
    else { const v = 0.3 * Math.pow(1.05, iv), tip = { h, s }, r = run(tip, v, lastTh.has(lk) ? lastTh.get(lk) : base);
      if (!r) res = { ok: false, d: Infinity };
      else { lastTh.set(lk, r.th); const pot = potted(r), d = pot ? regionOut(region, r.cueEnd) : Infinity; res = { ok: pot && d <= 0, pot, ob: objOk(r), d, th: r.th, tip, v, ih, is, iv }; } }
    memo.set(key, res); return res; }
  const evalPt = (ih, is, iv) => evalAt(ih + ',' + is + ',' + iv, ih + ',' + is, -0.5 + ih * 0.05, SIDE[is], ih, is, iv);
  const evalFine = (f, iv) => evalAt('f' + f + ',' + iv, 'f' + f, -0.5 + f * 0.025, 0, f / 2, 2, iv);
  const coarse = []; for (const ih of [1, 4, 7, 10, 13, 16, 19]) for (let is = 0; is < 5; is++) for (let iv = 0; iv < NV; iv += 3) if (hyp(-0.5 + ih * 0.05, SIDE[is]) <= p.tipMax + 1e-9) coarse.push([ih, is, iv]);
  const T = { progress: 0, out: null };
  const q = [], seen = new Set();
  const wide = (ih, is, iv, R) => { for (let a = ih - R; a <= ih + R; a++) for (let b = is - 1; b <= is + 1; b++) for (let c = iv - R; c <= iv + R; c++) { if (a < 0 || a > 20 || b < 0 || b > 4 || c < 0 || c >= NV) continue; const k = a + ',' + b + ',' + c; if (!seen.has(k)) { seen.add(k); q.push([a, b, c]); } } };
  const railsOf = (tip, v, th) => { const z = simulate(layout, { dir: dirOf(th), speed: v, tip }, p, { record: true }); return z.impact ? (z.cueRailHits || []).filter(e => e.t > z.impact.t).map(e => e.rail) : []; };
  // 整个求解写成一个生成器，每算一杆让出一次，T.step(毫秒) 按时间片推进，哪一段都不会让画面停住
  function* work() {
    for (let ci = 0; ci < coarse.length; ci++) { const [a, b, c] = coarse[ci], r = evalPt(a, b, c); if (r.ok || r.d < 0.10) wide(a, b, c, 2); T.progress = 0.5 * (ci + 1) / coarse.length; yield; }
    while (q.length) { const [a, b, c] = q.pop(), r = evalPt(a, b, c); if (r.ok) wide(a, b, c, 1); T.progress = 0.5 + 0.2 * seen.size / (seen.size + q.length + 1); yield; }
    // 做到的打法都要加塞时，不加塞再按细格（高低每 0.025 个半径）查一遍：在做到的打法和差一点的打法附近找
    let okNow = [...memo.values()].filter(r => r.ok);
    if (okNow.length && !okNow.some(r => !r.bad && r.tip.s === 0)) {
      const fq = [], fs = new Set(), add = (f, iv) => { if (f < 0 || f > 40 || iv < 0 || iv >= NV) return; const k = f + ',' + iv; if (!fs.has(k)) { fs.add(k); fq.push([f, iv]); } };
      for (const r of memo.values()) if (!r.bad && (r.ok || r.d < 0.05)) for (let f = Math.round(r.ih * 2) - 4; f <= Math.round(r.ih * 2) + 4; f++) for (let iv = r.iv - 3; iv <= r.iv + 3; iv++) add(f, iv);
      while (fq.length) { const [f, iv] = fq.pop(), r = evalFine(f, iv); if (r.ok) { add(f - 1, iv); add(f + 1, iv); add(f, iv - 1); add(f, iv + 1); } T.progress = 0.7 + 0.05 * fs.size / (fs.size + fq.length + 1); yield; }
      okNow = [...memo.values()].filter(r => r.ok); }
    // 做到的打法按思路分组：高中低杆、左右塞、碰完目标球以后白球依次吃的库
    const gm = new Map(); for (let i = 0; i < okNow.length; i++) { const r = okNow[i], rails = railsOf(r.tip, r.v, r.th), key = teachHeight(r.tip.h) + '|' + Math.sign(Math.round(r.tip.s * 100)) + '|' + rails.join('');
      if (!gm.has(key)) gm.set(key, { key, rails, list: [] }); gm.get(key).list.push(r); T.progress = 0.75 + 0.1 * (i + 1) / okNow.length; yield; }
    const groups = [...gm.values()];
    // 每组挑邻居最多的几杆，查力度 ±5%、击点偏 1.4 毫米的 7 种打法有几种还做得到，取最稳的一杆当代表
    for (let gi = 0; gi < groups.length; gi++) { const G = groups[gi], L = G.list;
      const cand = L.map(r => [L.filter(o => Math.abs(o.ih - r.ih) <= 2 && Math.abs(o.is - r.is) <= 1 && Math.abs(o.iv - r.iv) <= 2).length, r]).sort((x, y) => y[0] - x[0]).slice(0, 3);
      for (const [, r] of cand) { let pass = 0; for (const o of variants(r.tip, r.v, p)) { const z = run(o.tip, o.v, r.th); if (z && potted(z) && regionOut(region, z.cueEnd) <= 0) pass++; yield; }
        if (!G.best || pass > G.pass) { G.best = r; G.pass = pass; } if (pass === 7) break; }
      // 力度范围：同一个击点下，和代表那一杆连着的一段（中间有到不了的就断开）
      const ivs = new Set(L.filter(o => o.ih === G.best.ih && o.is === G.best.is).map(o => o.iv)); let lo = G.best.iv, hi = G.best.iv; while (ivs.has(lo - 1)) lo--; while (ivs.has(hi + 1)) hi++;
      // 范围两头再按页面出杆时的瞄准（shoot）一档一档打：进球、停进区域才算，到不了的那档就断开
      const okAt = iv => { const z = shoot(layout, pocket, G.best.tip, 0.3 * Math.pow(1.05, iv), p); return potted(z) && regionOut(region, z.cueEnd) <= 0; };
      { let a = G.best.iv; while (a > lo && okAt(a - 1)) { a--; yield; } let b = G.best.iv; while (b < hi && okAt(b + 1)) { b++; yield; } lo = a; hi = b; }
      G.vMin = 0.3 * Math.pow(1.05, lo); G.vMax = 0.3 * Math.pow(1.05, hi);
      // 代表那一杆再用页面出杆时的瞄准（solveAim）打一遍：要进球、停进区域、吃的库一样，才列出来
      { const z = shoot(layout, pocket, G.best.tip, G.best.v, p); G.real = potted(z) && regionOut(region, z.cueEnd) <= 0 && (z.cueRailHits || []).filter(e => e.t > z.impact.t).map(e => e.rail).join('') === G.rails.join(''); }
      T.progress = 0.85 + 0.15 * (gi + 1) / groups.length; yield; }
    const ok = groups.filter(G => G.real).sort((x, y) => y.pass - x.pass || y.list.length - x.list.length).map(G => ({ tip: G.best.tip, v: G.best.v, rails: G.rails, pass: G.pass, n: G.list.length, vMin: G.vMin, vMax: G.vMax }));
    let near = null; if (!ok.length) for (const r of memo.values()) if (r.pot && !r.ok && (!near || r.d < near.d)) near = r;
    T.out = { ok, near: near && { tip: near.tip, v: near.v, d: near.d, rails: railsOf(near.tip, near.v, near.th) }, anyPot: [...memo.values()].some(r => r.pot), objPot: [...memo.values()].some(r => r.ob), sims: memo.size };
    T.progress = 1; }
  T.step = stepper(work());
  return T; }
// 老师的求解写成生成器，每算一杆让出一次；step(毫秒) 按时间片推进，算完返回 true
function stepper(gen) { const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  return function (ms) { const t0 = now(); while (now() - t0 < ms) if (gen.next().done) return true; return false; }; }
// ---------- 翻袋老师：摆好白球、目标球，选好袋，找出把目标球翻进这个袋的常规打法（目标球吃 1 到 3 库，力度不超过 BANK_VMAX） ----------
// 先用中杆、中力偏大把瞄准从目标球左边薄切扫到右边薄切（按厚薄每 2 度一杆），看目标球依次吃哪几条库、吃完以后离袋口偏左还是偏右，
// 偏的方向变号的地方就是一条能翻进的路线；再对每条路线，在击点（高中低杆 × 不加塞、少许左右塞、左右塞）和力度格子上，
// 用割线法找让目标球吃完这几库以后正对袋口走的瞄准方向，打一杆看进没进。能进的按“路线、杆法高中低、塞左右无”分组，
// 每组挑邻居最多的几杆查容错（力度差 5%、击点偏 1.4 毫米的 7 种），最稳的当代表。白球停哪不管，但白球落袋不算。
const BANK_VMAX = 4.5, BANK_V = [0.8, 0.95, 1.15, 1.4, 1.7, 2.05, 2.5, 3.0, 3.6, 4.5], BANK_H = [-0.3, 0, 0.3], BANK_S = [-0.35, -0.175, 0, 0.175, 0.35];
// 目标球按路线 R（依次碰的库）吃完以后，离袋口中心的有向距离：路线上离袋口最近的一点，按目标球走的方向看袋口在左（正）还是右（负）；
// 只量到下一次碰库或碰袋角为止（给了 out 时 out.d 是那一点离袋口中心的直线距离）。碰的库和 R 对不上返回 null
function bankMiss(r, R, pk, out) {
  const h = r.objRailHits || []; if (!r.impact || h.length < R.length) return null; for (let i = 0; i < R.length; i++) if (h[i].rail !== R[i]) return null;
  const pts = r.objPath || []; if (!pts.length) return null;
  const idx = q => { let b = Infinity, k = 0; for (let j = 0; j < pts.length; j++) { const d = hyp(pts[j].x - q.x, pts[j].y - q.y); if (d < b) { b = d; k = j; } } return k; };
  const from = idx(h[R.length - 1]), nx = h[R.length], jw = (r.objJawHits || []).find(j => j.rails === R.length);
  let to = nx ? idx(nx) + 1 : pts.length; if (jw) to = Math.min(to, idx(jw) + 1); if (to <= from) return null;
  let bd = Infinity, bk = from; for (let j = from; j < to; j++) { const d = hyp(pts[j].x - pk.aim.x, pts[j].y - pk.aim.y); if (d < bd) { bd = d; bk = j; } }
  const a = pts[Math.max(from, bk - 2)], b = pts[Math.min(to - 1, bk + 2)]; let tx = b.x - a.x, ty = b.y - a.y; const m = hyp(tx, ty); if (!(m > 0)) return null; tx /= m; ty /= m;
  const q = pts[bk]; if (out) out.d = bd; return tx * (pk.aim.y - q.y) - ty * (pk.aim.x - q.x); }
// 一杆算不算按路线翻进：目标球进这个袋、吃的库数（擦袋口边的不算）正好是路线的库数、碰的库和路线一样，白球没落袋，没超出模型范围
function bankOk(layout, pk, R, r, p) {
  if (!r || r.maxVn > p.modelVn || r.cueIn) return false;
  if (!judgePot({ type: 'pot', pocket: pk.id, bankRails: R.length }, layout, r, p).ok || potRails(r, p).rails !== R.length) return false;
  const h = r.objRailHits || []; for (let i = 0; i < R.length; i++) if (!h[i] || h[i].rail !== R[i]) return false; return true; }
// 用法同 teachStart：const T = bankTeachStart(layout, pocket, N, p)（N 是要目标球吃几库：1、2 或 3）；反复调 T.step(毫秒)；结果在 T.out
function bankTeachStart(layout, pk, NR, p) {
  const T = { progress: 0, out: null }, c = layout.cue, o = layout.obj, D = hyp(o.x - c.x, o.y - c.y), b0 = Math.atan2(o.y - c.y, o.x - c.x);
  let alone = false; const run = (th, v, tip, stop) => simulate(layout, { dir: { x: Math.cos(th), y: Math.sin(th) }, speed: v, tip }, p, stop ? { record: true, objStop: stop, objAlone: alone } : { record: true });
  // 最接近的一杆：吃对了库以后离袋口中心最近（直线距离）的那一杆
  let near = null; const seeNear = (r, R, th, v, tip) => { const o = {}, e = bankMiss(r, R, pk, o); if (e != null && (!near || o.d < near.d)) near = { d: o.d, R, th, v, tip }; };
  // 割线法：从 th0 起找 bankMiss 为 0 的瞄准方向；给了 th1、e0、e1 就从这两点起
  function solve(R, v, tip, th0, e0, th1, e1) {
    const go = th => { const r = run(th, v, tip, R.length + 1); seeNear(r, R, th, v, tip); return { r, e: bankMiss(r, R, pk) }; };
    let x0 = th0, z0 = null; if (e0 == null) { z0 = go(x0); e0 = z0.e; } if (e0 == null) return null; if (Math.abs(e0) < 0.002 && z0) return { th: x0, r: z0.r };
    let x1 = th1 != null ? th1 : x0 - Math.sign(e0) * 2e-4, z1 = null; if (e1 == null) { z1 = go(x1); e1 = z1.e; }
    for (let i = 0; i < 8; i++) { if (e1 == null) return null; if (Math.abs(e1) < 0.002) return { th: x1, r: z1 ? z1.r : go(x1).r };
      let x2 = x1 - e1 * (x1 - x0) / (e1 - e0); if (!isFinite(x2)) return null; x2 = Math.max(x1 - 0.02, Math.min(x1 + 0.02, x2)); x0 = x1; e0 = e1; x1 = x2; z1 = go(x1); e1 = z1.e; }
    return null; }
  function* work() {
    // 1. 扫路线：吃 1 库用 3 m/s，2 库 3.6 m/s，3 库 4.5 m/s（库多路长，力小了走不到）
    const V0 = NR === 1 ? 3.0 : NR === 2 ? 3.6 : 4.5;
    const routes = []; for (const al of [false, true]) { alone = al; const scan = []; for (let ph = -80; ph <= 80; ph += 2) { const th = b0 + Math.asin(Math.min(1, 2 * p.R * Math.sin(ph * Math.PI / 180) / D)), r = run(th, V0, { h: 0, s: 0 }, NR + 1), rails = (r.objRailHits || []).map(x => x.rail);
      scan.push({ th, r, rails }); if (rails.length >= NR) seeNear(r, rails.slice(0, NR), th, V0, { h: 0, s: 0 }); T.progress = 0.075 * ((al ? 1 : 0) + scan.length / 81); yield; }
    for (let i = 0; i + 1 < scan.length; i++) for (const N of [NR]) { const A = scan[i], B = scan[i + 1]; if (A.rails.length < N || B.rails.length < N) continue;
      const R = A.rails.slice(0, N); if (R.join('') !== B.rails.slice(0, N).join('')) continue; const ea = bankMiss(A.r, R, pk), eb = bankMiss(B.r, R, pk);
      if (ea == null || eb == null || Math.sign(ea) === Math.sign(eb) || Math.abs(ea) > 0.3 || Math.abs(eb) > 0.3) continue;
      const s0 = solve(R, V0, { h: 0, s: 0 }, A.th, ea, B.th, eb); if (!s0 || routes.some(q => q.R.join('') === R.join('') && Math.abs(q.th - s0.th) < 0.02)) continue; routes.push({ R, th: s0.th }); }
    // 旁边一杆的路线不一样、找不到变号的地方时：离袋口不到 5 厘米的扫描杆也从那里找一次
    for (const A of scan) { if (A.rails.length < NR) continue; const R = A.rails.slice(0, NR), e = bankMiss(A.r, R, pk); if (e == null || Math.abs(e) > 0.1) continue;
      if (routes.some(q => q.R.join('') === R.join('') && Math.abs(q.th - A.th) < 0.03)) continue; const s0 = solve(R, V0, { h: 0, s: 0 }, A.th); yield;
      if (s0 && !routes.some(q => q.R.join('') === R.join('') && Math.abs(q.th - s0.th) < 0.02)) routes.push({ R, th: s0.th }); }
    }
    // 2. 每条路线在击点、力度格子上找瞄准、打一杆
    alone = false; const okPts = [], NT = routes.length * BANK_H.length * BANK_S.length || 1, start = BANK_V.indexOf(V0); let done = 0;
    for (let ri = 0; ri < routes.length; ri++) { const rt = routes[ri];
      for (let ih = 0; ih < BANK_H.length; ih++) for (let is = 0; is < BANK_S.length; is++) { const tip = { h: BANK_H[ih], s: BANK_S[is] };
        if (hyp(tip.h, tip.s) > p.tipMax + 1e-9) { done++; continue; }
        // 从扫路线的力度往上、再往下，每一档从相邻一档找到的瞄准开始找
        for (const dir of [1, -1]) { let last = rt.th; for (let iv = dir > 0 ? start : start - 1; iv >= 0 && iv < BANK_V.length; iv += dir) { const v = BANK_V[iv], s = solve(rt.R, v, tip, last); yield;
          if (!s) continue; last = s.th; if (bankOk(layout, pk, rt.R, s.r, p)) okPts.push({ ri, ih, is, iv, th: s.th, tip, v }); } }
        done++; T.progress = 0.15 + 0.6 * done / NT; } }
    // 3. 分组：路线、高中低杆、左右塞；每组挑邻居最多的 3 杆查容错，最稳的当代表
    const gm = new Map(); for (const q of okPts) { const k = q.ri + '|' + teachHeight(q.tip.h) + '|' + Math.sign(q.tip.s); if (!gm.has(k)) gm.set(k, []); gm.get(k).push(q); }
    const groups = [...gm.values()], rows = [];
    for (let gi = 0; gi < groups.length; gi++) { const L = groups[gi]; let best = null, bp = -1, bestR = null;
      const cand = L.map(q => [L.filter(z => Math.abs(z.ih - q.ih) <= 1 && Math.abs(z.is - q.is) <= 1 && Math.abs(z.iv - q.iv) <= 1).length, q]).sort((x, y) => y[0] - x[0]).slice(0, 3);
      for (const [, q] of cand) { const R = routes[q.ri].R, rr = run(q.th, q.v, q.tip); if (!bankOk(layout, pk, R, rr, p)) { yield; continue; }
        let pass = 0; for (const z of variants(q.tip, q.v, p)) { if (bankOk(layout, pk, R, run(q.th, z.v, z.tip), p)) pass++; yield; }
        if (pass > bp) { bp = pass; best = q; bestR = rr; } if (pass === 7) break; }
      if (best) { const R = routes[best.ri].R, okv = v => bankOk(layout, pk, R, run(best.th, v, best.tip), p);
        // 力度范围：瞄准不动、击点不变，只换力度（每次差 5%）还能翻进的一段；写出来时两头往里取到 0.1 m/s
        let lo = best.v, hi = best.v, v = best.v / 1.05; while (v >= BANK_V[0] - 1e-9 && okv(v)) { lo = v; v /= 1.05; yield; } v = best.v * 1.05; while (v <= BANK_VMAX + 1e-9 && okv(v)) { hi = v; v *= 1.05; yield; }
        // reads：目标球每次碰库的点（正对的颗星），只取路线上的那几库
        rows.push({ R: routes[best.ri].R, th: best.th, tip: best.tip, v: best.v, pass: bp, n: L.length, vMin: Math.ceil(lo * 10 - 1e-9) / 10, vMax: Math.floor(hi * 10 + 1e-9) / 10, reads: objReadings(bestR, p).slice(0, routes[best.ri].R.length) }); }
      T.progress = 0.75 + 0.25 * (gi + 1) / groups.length; }
    rows.sort((x, y) => y.pass - x.pass || x.R.length - y.R.length || y.n - x.n);
    let nr = null; if (!rows.length && near) { const r = run(near.th, near.v, near.tip); const j = judgePot({ type: 'pot', pocket: pk.id, bankRails: near.R.length }, layout, r, p);
      nr = { th: near.th, v: near.v, tip: near.tip, R: near.R, msg: j.ok && r.maxVn > p.modelVn ? '撞库太快，超出模型范围' : j.ok && potRails(r, p).rails !== near.R.length ? potWord(r, p) : j.msg, ok: j.ok }; }
    T.out = { ok: rows, near: nr, routes: routes.map(q => q.R), sims: null }; T.progress = 1; }
  T.step = stepper(work());
  return T; }
function teachHeight(h) { return h > 0.15 ? 1 : h < -0.15 ? -1 : 0; }
// 库的叫法：站在白球后面朝出杆方向看（d 是出杆方向），这条库在前面、后面、左手边还是右手边，长库还是短库
function railName(rail, d) { const n = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }][rail], f = n.x * d.x + n.y * d.y, l = n.x * -d.y + n.y * d.x;
  return (Math.abs(f) >= Math.abs(l) ? (f > 0 ? '前面' : '身后') : (l > 0 ? '左手边' : '右手边')) + '的' + (rail % 2 ? '短库' : '长库'); }
root.FenliTasks = { regionOut, regionPoly, judgeTask, railAngles, variants, fromBank, verifyTask, DIAMOND, BW, railReadings, aimReading, corner5, judgePot, potRails, potWord, objReadings, POCKET_NAME, teachStart, teachHeight, railName, bankTeachStart, bankMiss, bankOk, BANK_VMAX };
root.FenliPhysics = { BASE, CUE, pocketGeo, CUE_SQUIRT, minElevation, potWindow, scanWindowGen, scanWindow, potOk, makeParams, pockets, tipOffset, railHit, stunTip, SPEED, speedOfU, uOfSpeed, zoneOf, simulate, ghostDir, cutAngle, solveAim, shoot, shootAim, clampTip, HEIGHTS, SIDES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
