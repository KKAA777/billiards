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
  muS: 0.20,                 // 球与台泥滑动摩擦系数（典型 0.2，范围 0.15–0.4）
  muR: 0.010,                // 滚动阻力系数（范围 0.005–0.015）
  spinDecay: 10,             // 侧旋（绕竖直轴）衰减 rad/s²（范围 5–15）
  eBall: 0.95,               // 球与球恢复系数（范围 0.92–0.98）
  throwA: 9.951e-3, throwB: 0.108, throwC: 1.088, // 球间摩擦 μ = a + b·e^(−c·滑速)
  eRail: 0.75,               // 库边恢复系数（范围 0.6–0.9，取中间）
  muRail: 0.14,              // 球与库边摩擦系数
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
// 力度：中力固定 1.34 m/s（3 mph，Dr. Dave 实测"中等力度"2–4 mph 的中间值），与球型和距离无关；
// 小力 0.67 m/s（"慢速"1–2 mph 的中间），大力 2.55 m/s（"快速"4–7 mph 的中间）。
const SPEED = { small: 0.67, medium: 1.34, large: 2.55, min: 0.40, max: 4.5 };
function mediumSpeed() { return { v: SPEED.medium, capped: false, raw: SPEED.medium }; }
function powerSpeeds() { return { small: SPEED.small, medium: SPEED.medium, large: SPEED.large, capped: false, raw: SPEED.medium }; }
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
function ballState(x, y) { return { x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, pocket: -1, rails: 0 }; }

function strike(b, dir, speed, tip, p) {
  // 侧塞造成白球偏移（squirt）：左塞往右偏
  const sq = (tip.s / 0.5) * p.squirtDeg * Math.PI / 180;
  const c = Math.cos(-sq), s = Math.sin(-sq);
  const dx = dir.x * c - dir.y * s, dy = dir.x * s + dir.y * c;
  b.vx = dx * speed; b.vy = dy * speed;
  const k = 2.5 * speed / p.R;          // ω = 5 v b / (2R²)
  b.wx = -dir.y * k * tip.h; b.wy = dir.x * k * tip.h; // 高杆前旋、低杆回旋（沿球杆方向）
  b.wz = -k * tip.s;                   // 左塞 = 俯视顺时针
}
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
function railHit(b, n, p) {
  // n：指向库边的法向；接触点取球的赤道
  const R = p.R, vn = b.vx * n.x + b.vy * n.y;
  if (vn <= 0) return;
  const tx = -n.y, ty = n.x;
  const ut = b.vx * tx + b.vy * ty + R * b.wz;
  const Jn = (1 + p.eRail) * vn;
  const Jt = -Math.sign(ut) * Math.min(p.muRail * Jn, Math.abs(ut) / 3.5);
  b.vx += -Jn * n.x + Jt * tx; b.vy += -Jn * n.y + Jt * ty;
  b.wz += 2.5 * Jt / R;
  b.rails++;
}
function walls(b, p, pks) {
  const R = p.R, d = p.cornerMouth / Math.SQRT2, hs = p.sideMouth / 2;
  const inCornerX = b.x < d || b.x > p.W - d, inCornerY = b.y < d || b.y > p.H - d;
  const inSide = Math.abs(b.x - p.W / 2) < hs;
  if (b.y < R) {
    if (inCornerX || inSide) return pocketIt(b, pks);
    b.y = 2 * R - b.y; railHit(b, { x: 0, y: -1 }, p);
  } else if (b.y > p.H - R) {
    if (inCornerX || inSide) return pocketIt(b, pks);
    b.y = 2 * (p.H - R) - b.y; railHit(b, { x: 0, y: 1 }, p);
  }
  if (b.x < R) {
    if (inCornerY) return pocketIt(b, pks);
    b.x = 2 * R - b.x; railHit(b, { x: -1, y: 0 }, p);
  } else if (b.x > p.W - R) {
    if (inCornerY) return pocketIt(b, pks);
    b.x = 2 * (p.W - R) - b.x; railHit(b, { x: 1, y: 0 }, p);
  }
  return false;
}
function pocketIt(b, pks) {
  let best = 0, bd = Infinity;
  for (const k of pks) { const dd = hyp(b.x - k.x, b.y - k.y); if (dd < bd) { bd = dd; best = k.id; } }
  b.on = false; b.pocket = best; b.vx = b.vy = 0; return true;
}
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
// 核心模拟。opts: {untilImpact, record, tMax}
function simulate(layout, shot, p, opts) {
  opts = opts || {};
  const pks = pockets(p), dt = 0.0005;
  const cb = ballState(layout.cue.x, layout.cue.y), ob = ballState(layout.obj.x, layout.obj.y);
  strike(cb, shot.dir, shot.speed, shot.tip, p);
  const tMax = opts.tMax || (p.muS === 0 ? 3.0 : 25);
  const cuePath = [{ x: cb.x, y: cb.y }], objPath = [{ x: ob.x, y: ob.y }], frames = [];
  let t = 0, impact = null, lastRec = 0, lastFrame = -1, rollAt = null;
  const rec = opts.record;
  for (let i = 0; t < tMax; i++) {
    t += dt;
    let moving = false;
    for (const b of [cb, ob]) {
      if (!b.on) continue;
      if (hyp(b.vx, b.vy) < 1e-3 && hyp(b.vx - p.R * b.wy, b.vy + p.R * b.wx) < 1e-3) { b.vx = b.vy = 0; b.wx = b.wy = 0; continue; }
      moving = true;
      clothStep(b, p, dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      walls(b, p, pks);
    }
    if (cb.on && ob.on) {
      const dx = ob.x - cb.x, dy = ob.y - cb.y, d = hyp(dx, dy);
      if (d < 2 * p.R) {
        // 退回到刚接触的位置
        const rvx = cb.vx - ob.vx, rvy = cb.vy - ob.vy;
        const a = rvx * rvx + rvy * rvy, bq = -2 * (dx * -rvx + dy * -rvy) * -1, c = d * d - 4 * p.R * p.R;
        // 求 τ≥0 使 |(dx,dy)+τ(rvx,rvy)| = 2R（向后退 τ）
        const B2 = 2 * (dx * rvx + dy * rvy), disc = B2 * B2 - 4 * a * c;
        let tau = a > 0 && disc >= 0 ? (-B2 + Math.sqrt(disc)) / (2 * a) : 0;
        if (!(tau >= 0 && tau < dt * 2)) tau = 0;
        cb.x -= cb.vx * tau; cb.y -= cb.vy * tau; ob.x -= ob.vx * tau; ob.y -= ob.vy * tau;
        const hit = collide(cb, ob, p);
        if (hit && !impact) {
          impact = { x: cb.x, y: cb.y, t, objDir: Math.atan2(ob.vy, ob.vx), obj: { x: ob.x, y: ob.y }, n: { x: hit.nx, y: hit.ny }, cueV: { x: cb.vx, y: cb.vy }, rails: cb.rails };
          if (rec) { cuePath.push({ x: cb.x, y: cb.y, mark: 'impact' }); }
          if (opts.untilImpact) return { impact };
        }
        cb.x += cb.vx * tau; cb.y += cb.vy * tau; ob.x += ob.vx * tau; ob.y += ob.vy * tau;
      }
    }
    if (rec) {
      if (impact && !rollAt && cb.on) {
        const u = hyp(cb.vx - p.R * cb.wy, cb.vy + p.R * cb.wx);
        if (u < 1e-3 && hyp(cb.vx, cb.vy) > 0.01) rollAt = { x: cb.x, y: cb.y };
      }
      if (t - lastRec >= 0.004) {
        lastRec = t;
        if (cb.on) cuePath.push({ x: cb.x, y: cb.y });
        if (ob.on) objPath.push({ x: ob.x, y: ob.y });
      }
      const fi = Math.floor(t * 60);
      if (fi !== lastFrame) { lastFrame = fi; frames.push([cb.on ? cb.x : NaN, cb.on ? cb.y : NaN, ob.on ? ob.x : NaN, ob.on ? ob.y : NaN]); }
    }
    if (!moving) break;
    if (opts.untilImpact && t > 6) break;
  }
  if (rec) { if (cb.on) cuePath.push({ x: cb.x, y: cb.y }); if (ob.on) objPath.push({ x: ob.x, y: ob.y }); }
  return {
    impact, cuePath, objPath, frames, rollAt,
    cueEnd: { x: cb.x, y: cb.y }, cueIn: !cb.on, cuePocket: cb.pocket, objIn: !ob.on, objPocket: ob.pocket,
    cueRails: cb.rails, stopped: t < tMax, time: t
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
const POWERS = [{ k: 'small', name: '小力' }, { k: 'medium', name: '中力' }, { k: 'large', name: '大力' }];
const SIDES = [{ k: 1, name: '左塞' }, { k: 0, name: '不加塞' }, { k: -1, name: '右塞' }];
// tip 可以是 {h, s}（单位 R）或标准杆位编号 height/side
function shoot(layout, pocket, tip, speed, p) {
  const aim = solveAim(layout, pocket, speed, tip, p);
  const r = simulate(layout, { dir: aim.dir, speed, tip }, p, { record: true });
  r.aim = aim; r.speed = speed; r.tip = tip;
  return r;
}
function clampTip(h, s, p) { const m = hyp(h, s); return m > p.tipMax ? { h: h * p.tipMax / m, s: s * p.tipMax / m } : { h, s }; }
root.FenliPhysics = { BASE, makeParams, pockets, tipOffset, mediumSpeed, powerSpeeds, stunTip, SPEED, simulate, ghostDir, cutAngle, solveAim, shoot, clampTip, HEIGHTS, POWERS, SIDES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
