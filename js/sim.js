// Oyun simülasyonu: araç fiziği, trafik, yayalar, çekim aracı
import { T, clamp, lerp, damp, angDiff, hyp, PI, pick, smooth } from './util.js';
import { KAR } from './kis.js';
import { SEA, altta, world, hit, blocked, ground, land, surface, knock, lightState } from './world.js';
import { at, proj, edgesNear, pedNear, edgeAt, onDeck, inMap, endOf, startOf, legal, turnOf, pickRandom, pickToward, lanes, cls, slope, MAP } from './harita.js';
export { pickRandom, pickToward };
import { smash, fix, hinge, stepLoose, gone, setHooks } from './hasar.js';
import { tutamak, kaskTak, kaskCikar, PEG } from './moto.js';
import { SEAT, zemin, SPEC, PAINT, carModel, human, pose } from './models.js';
import { ready } from './insan.js';

export const G = {
  cars: [], peds: [], money: 0, night: 0, time: 0, dt: 0, shake: 0, traffic: 18, crowd: 26, ev: {}, noSpawn: false,
  on(k, f) { (this.ev[k] ||= []).push(f); }, emit(k, ...a) { for (const f of this.ev[k] || []) f(...a); }, sfx() { },
};
const rnd = (a, b) => a + Math.random() * (b - a);

/* ================= parçacıklar ve fren izi ================= */
const PN = 360, parts = Array.from({ length: PN }, () => ({ l: 0 })); let pi = 0, pg, skid, si = 0; const SN = 500;
export function puff(x, y, z, o = {}) { const p = parts[pi = (pi + 1) % PN]; Object.assign(p, { x, y, z, vx: rnd(-1, 1) * (o.s ?? .6), vy: (o.up ?? 1) * rnd(.6, 1.3), vz: rnd(-1, 1) * (o.s ?? .6), l: o.l ?? 1, L: o.l ?? 1, r: o.r ?? 1, gr: o.gr ?? 1.6, c: o.c || [.6, .6, .6], a: o.a ?? .5, g: o.g || 0 }); }
export const sparks = (x, y, z, n = 8) => { for (let i = 0; i < n; i++) puff(x, y, z, { s: 5, up: 3, l: .45, r: .16, gr: 0, c: [1, .75, .3], a: 1, g: 14 }); };
function initFx(scene) {
  pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array(PN * 3), 3)); pg.setAttribute('rgba', new T.BufferAttribute(new Float32Array(PN * 4), 4)); pg.setAttribute('sz', new T.BufferAttribute(new Float32Array(PN), 1));
  const m = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: world.glow }, k: { value: 600 } }, vertexShader: 'attribute vec4 rgba;attribute float sz;varying vec4 c;uniform float k;void main(){c=rgba;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(sz*k/max(-p.z,.1),400.);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec4 c;uniform sampler2D map;void main(){float a=texture2D(map,gl_PointCoord).a;gl_FragColor=vec4(c.rgb,c.a*a);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 5; scene.add(m); G.points = m;
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(SN * 12), 3)); const ix = []; for (let i = 0; i < SN; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(ix); skid = new T.Mesh(g, new T.MeshBasicMaterial({ color: '#141416', transparent: true, opacity: .42, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); skid.frustumCulled = false; scene.add(skid);
}
function fxStep(dt) {
  const P = pg.attributes.position.array, C = pg.attributes.rgba.array, S = pg.attributes.sz.array;
  for (let i = 0; i < PN; i++) { const p = parts[i]; if (p.l <= 0) { S[i] = 0; C[i * 4 + 3] = 0; continue; } p.l -= dt; p.vy -= p.g * dt; const d = Math.exp(-1.4 * dt); p.vx *= d; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.gr * dt; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; C[i * 4] = p.c[0]; C[i * 4 + 1] = p.c[1]; C[i * 4 + 2] = p.c[2]; C[i * 4 + 3] = p.a * clamp(p.l / p.L * 1.5); S[i] = p.r; }
  for (const k in pg.attributes) pg.attributes[k].needsUpdate = true;
}
function skidQuad(x0, z0, x1, z1, y) { const a = skid.geometry.attributes.position, l = hyp(x1 - x0, z1 - z0); if (l < .02 || l > 3) return; const nx = -(z1 - z0) / l * .11, nz = (x1 - x0) / l * .11, k = si * 4; y += .03; a.setXYZ(k, x0 + nx, y, z0 + nz); a.setXYZ(k + 1, x0 - nx, y, z0 - nz); a.setXYZ(k + 2, x1 - nx, y, z1 - nz); a.setXYZ(k + 3, x1 + nx, y, z1 + nz); a.needsUpdate = true; si = (si + 1) % SN; }

/* ================= araç ================= */
export class Car {
  constructor(type, x, z, h, color, y) {
    this.type = type; this.s = SPEC[type]; this.x = x; this.z = z; this.h = h; this.y = ground(x, z, y); this.vx = this.vz = this.vy = this.av = 0; this.thr = this.steer = this.st = 0; this.hb = false; this.hp = 100; this.driver = null; this.wrot = 0; this.pitch = this.roll = 0; this.air = false; this.stuck = 0; this.rev = 0; this.sink = 0; this.vf = 0; this.t = 0;
    this.color = color || (type === 'taxi' ? '#ffc21a' : type === 'dolmus' ? '#dfe5ea' : type === 'otobus' ? pick(['#c0161d', '#c0161d', '#1d5fa8']) : type === 'police' ? '#f3f5f7' : pick(PAINT)); this.o = carModel(type, this.color, world.glow); this.o.rotation.order = 'YXZ'; G.scene.add(this.o); G.cars.push(this); this.sync(0);
  }
  get speed() { return hyp(this.vx, this.vz); }
  // oyuncunun aracı yolda kalır, trafikteki araç durur; patlama yok. Motosiklet itilir ama devrilmez, sürücüsü düşmez
  damage(d) {
    const P = G.player, me = P?.car === this; if (this.bozuk || d <= 0 || this.s.iki) return; this.hp = Math.max(me ? 0 : 5, this.hp - d * (me ? .3 : 1));
    if (me && this.hp <= 0) { this.bozuk = true; G.emit('bozuldu'); } else if (!me && this.hp <= 5) { this.bozuk = true; this.driver = null; this.unseat(); }
  }
  step(dt) {
    this.t += dt; const sp = this.s; let s = Math.sin(this.h), c = Math.cos(this.h), vf = this.vx * s + this.vz * c, vr = -this.vx * c + this.vz * s; const v0 = vf, on = !this.bozuk && !this.sink && this.driver;
    const moving = Math.abs(vf) + Math.abs(vr) + Math.abs(this.av) > .05 || this.air; if (!on && !moving && !this.sink) { this.vf = 0; this.sync(dt); return; }
    const surf = surface(this.x, this.z, this.y), soft = surf === 'kum' ? .62 : 1, buz = KAR.x && !altta(this.x, this.z, this.y) ? 1 : 0; // buz: karlı yol; lastik az tutar, fren uzar, tünel kuru
    if (!this.air) {
      let thr = on ? this.thr : 0; const hb = this.hb || !this.driver;
      if (thr > 0) vf += (vf < -.5 ? buz ? 10 : 20 : sp.acc * (buz ? .75 : 1) * Math.max(0, 1 - Math.pow(Math.max(0, vf) / (sp.vmax * (soft < 1 ? .55 : 1)), 1.6))) * thr * dt; else if (thr < 0) vf += (vf > .6 ? buz ? -10.5 : -21 : -sp.acc * .6 * Math.max(0, 1 + vf / 11)) * -thr * dt;
      vf *= Math.exp(-(.06 + (soft < 1 ? .35 : 0) + (thr ? 0 : .28)) * dt); if (hb) vf = vf > 0 ? Math.max(0, vf - (buz ? 5 : 8) * dt) : Math.min(0, vf + (buz ? 5 : 8) * dt); if (!on && Math.abs(vf) < .25) vf = 0;
      vr *= Math.exp(-(hb && this.driver ? buz ? .9 : 1.5 : buz ? sp.grip * .42 : sp.grip) * soft * dt); const k = clamp(Math.abs(vf) / sp.vmax * 1.25); this.st = damp(this.st, on ? this.steer : 0, 9, dt); let sa = this.st * lerp(.62, .085, Math.sqrt(k)) * (hb ? 1.7 : 1); if (sp.iki) sa = clamp(sa, -1, 1) * Math.min(1, Math.atan((buz ? 13 : hb ? 28 : 20) * sp.wb / (vf * vf + 1)) / (Math.abs(sa) + .001)); this.sa = sa;
      this.h -= vf / sp.wb * Math.tan(sa) * dt; this.h += this.av * dt; this.av *= Math.exp(-4 * dt);
    } else this.h += this.av * dt;
    this.vx = s * vf - c * vr; this.vz = c * vf + s * vr; this.vf = vf; this.vr = vr;
    const ox = this.x, oz = this.z; this.x += this.vx * dt; this.z += this.vz * dt;
    // dikey
    const g = ground(this.x, this.z, this.y), py = this.y, water = g < -1.7;
    if (g - this.y > .75 && !water) { // yüksek basamak duvar sayılır: boş yöne bakıp yanından kayar, yalnız karşıdan gelen hız çarpar
      let nx = 0, nz = 0; for (let i = 0; i < 8; i++) { const a = i * PI / 4, e = Math.sin(a), f = Math.cos(a); if (ground(ox + e * .9, oz + f * .9, py) - py < .75) { nx += e; nz += f; } } const l = hyp(nx, nz); if (l < .1) { nx = -s * Math.sign(vf || 1); nz = -c * Math.sign(vf || 1); } else { nx /= l; nz /= l; }
      const v = this.vx * nx + this.vz * nz; this.x = ox; this.z = oz; if (v < 0) { this.vx -= nx * v * 1.25; this.vz -= nz * v * 1.25; if (v < -4) this.crash(-v); } const x = ox + this.vx * dt + nx * .02, z = oz + this.vz * dt + nz * .02; if (ground(x, z, py) - py < .75) { this.x = x; this.z = z; this.y = ground(x, z, py); } }
    else if (this.sink || (water && this.y < SEA + .4)) { if (!this.sink) { this.sink = .01; for (let i = 0; i < 20; i++) puff(this.x + rnd(-1, 1), SEA + .2, this.z + rnd(-1, 1), { s: 3, up: 4, l: .8, r: .8, c: [.85, .95, 1], a: .7, g: 9 }); G.sfx('splash', this); } this.sink += dt; this.vx *= Math.exp(-2 * dt); this.vz *= Math.exp(-2 * dt); this.y = Math.max(-5.5, this.y - dt * (this.sink < 1.2 ? .5 : 1.3)); this.hp = Math.min(this.hp, 1); this.air = false; }
    else if (this.y > g + .12 || (this.air && this.vy > 0)) { this.air = true; this.vy -= 17 * dt; this.y += this.vy * dt; if (this.y <= g && !water) { const f = -this.vy; this.y = g; this.air = false; this.vy = 0; if (f > 5) { this.damage((f - 5) * 2.2); G.sfx('land', this); if (this === G.player.car) G.shake = Math.max(G.shake, .25); } } }
    else { this.vy = clamp((g - py) / Math.max(dt, .001), -8, 9); if (g > py + .12 && Math.abs(vf) < 25 && g - py < .2) this.vy = 0; this.y = g; this.air = false; }
    // engeller
    s = Math.sin(this.h); c = Math.cos(this.h); const e = sp.L - sp.w;
    for (const f of e > 2 ? [e, e / 2, 0, -e / 2, -e] : [e, 0, -e]) { const px = this.x + s * f, pz = this.z + c * f, k = hit(px, pz, sp.w, this.y); if (!k) continue; const v = this.vx * k.nx + this.vz * k.nz; if (k.o.prop && this.speed > 4) { knock(k.o, this.vx, this.vz); this.vx *= .86; this.vz *= .86; sparks(px, this.y + .5, pz, 5); this.damage(2); G.sfx('hit', this, .5); continue; } this.x += k.nx * k.d; this.z += k.nz * k.d; if (v < 0) { this.vx -= k.nx * v * 1.25; this.vz -= k.nz * v * 1.25; const tx = s * f, tz = c * f; this.av += clamp((tz * -k.nx * v - tx * -k.nz * v) * .16, -3, 3); this.vx *= .985; this.vz *= .985; if (v < -3) this.crash(-v, px - k.nx * sp.w, pz - k.nz * sp.w); } }
    // iz
    const slip = Math.abs(vr), sk = !this.air && surf !== 'kum' && (slip > 3.2 || (this.hb && Math.abs(vf) > 5)); this.slip = sk ? Math.min(1, slip / 9 + .25) * (buz ? .3 : 1) : 0;
    if (sk) { const ar = sp.iki ? .68 : 1.3; for (const q of sp.iki ? [0] : [-1, 1]) { const rx = this.x - s * ar - c * q * .75, rz = this.z - c * ar + s * q * .75, L = q < 0 ? 'k0' : 'k1'; if (this[L]) skidQuad(this[L][0], this[L][1], rx, rz, this.y); this[L] = [rx, rz]; if (Math.random() < dt * 22) puff(rx, this.y + .2, rz, buz ? { l: .7, r: .5, a: .4, c: [.93, .95, .98] } : { l: .8, r: .7, a: .28, c: [.75, .75, .78] }); } } else this.k0 = this.k1 = null;
    if (surf === 'kum' && Math.abs(vf) > 7 && Math.random() < dt * 25) puff(this.x - s * 1.6, this.y + .2, this.z - c * 1.6, { l: .9, r: .9, a: .35, c: buz ? [.93, .95, .98] : [.85, .72, .5] });
    const acc = (vf - v0) / Math.max(dt, .004); this.pitch = damp(this.pitch, sp.iki ? clamp(-acc * .008, -.16, .09) : clamp(-acc * .0045, -.06, .06), 7, dt); this.roll = damp(this.roll, clamp(-(this.sa || 0) * vf * .02, -.075, .075), 7, dt); this.wrot += vf / sp.wr * dt; this.sync(dt);
  }
  crash(v, px = this.x + Math.sin(this.h) * this.s.L, pz = this.z + Math.cos(this.h) * this.s.L) { smash(this, v, px, pz); this.damage(Math.max(0, v - 4) * 1.5); if (v > 4) { sparks(px, this.y + .6, pz, Math.min(16, v | 0)); G.sfx('hit', this, clamp(v / 18)); } if (this === G.player.car) { G.shake = Math.max(G.shake, clamp(v / 30, 0, .7)); } }
  // iki tekerde duruş: virajda içe yatar, sürücüsüzken ayaklığa yaslanır
  denge(dt) {
    const o = this.o, u = o.userData, q = .7, s = Math.sin(this.h), c = Math.cos(this.h); let tp = clamp(-this.vy * .035, -.35, .35); if (!this.air) { const a = ground(this.x + s * q, this.z + c * q, this.y), b = ground(this.x - s * q, this.z - c * q, this.y); tp = Math.abs(a - b) < 1 ? -Math.atan2(a - b, q * 2) : 0; }
    const bos = !this.driver, sa = this.sa || 0, yas = bos ? -.17 : this.air ? 0 : clamp(Math.atan(this.vf * this.vf * Math.tan(sa) / this.s.wb / 20), -.85, .85) - .05 * clamp(1 - Math.abs(this.vf) / 2);
    this.lean = damp(this.lean ?? yas, yas, 8, dt); this.tilt = damp(this.tilt || 0, this.sink ? .35 : tp, 9, dt); this.gid = damp(this.gid || 0, bos ? .45 : -sa * lerp(.9, .5, clamp(Math.abs(this.vf) / 12)), 12, dt);
    o.position.set(this.x, this.y, this.z); o.rotation.set(this.tilt, this.h, 0); u.body.position.y = Math.abs(Math.sin(this.pitch)) * .7; u.body.rotation.set(this.pitch, 0, this.lean); u.catal.rotation.y = this.gid; for (const w of u.wheels) w.children[0].rotation.x = this.wrot; u.ayak.visible = bos;
  }
  sync(dt) {
    const o = this.o, u = o.userData; if (this.s.iki) this.denge(dt); else { const s = Math.sin(this.h), c = Math.cos(this.h); let tp = 0; if (!this.air) { const a = ground(this.x + s * 1.3, this.z + c * 1.3, this.y), b = ground(this.x - s * 1.3, this.z - c * 1.3, this.y); if (Math.abs(a - b) < 1.6) tp = -Math.atan2(a - b, 2.6); const e = onDeck(this.x, this.z, this.y) ? [0, 1, 0] : slope(this.x, this.z); this.lean = damp(this.lean || 0, Math.asin(clamp((-e[0] * c + e[2] * s), -.3, .3)), 6, dt); } else if (this.air) tp = clamp(-this.vy * .035, -.35, .35);
    this.tilt = damp(this.tilt || 0, this.sink ? .35 : tp, 9, dt); o.position.set(this.x, this.y, this.z); o.rotation.set(this.tilt, this.h, this.lean || 0); u.body.rotation.set(this.pitch, 0, this.roll); u.wheels.forEach((w, i) => { w.rotation.set(0, i < 2 ? -(this.sa || 0) : 0, 0); w.children[0].rotation.x = this.wrot; }); }
    const lit = this.driver && !this.bozuk && !this.sink, nt = G.night > .35; u.U.uHead.value = lit && nt ? 1 : 0; u.U.uTail.value = lit && (this.thr < 0 || this.hb) ? 5 : lit && nt ? 1.1 : .04; u.beam.visible = !!(lit && nt);
  }
  // direksiyondaki kişi: yalnız yakındayken çizilir
  sit(dt) {
    const u = this.o.userData, P = G.player, me = P?.car === this, C = G.cam.position, d = hyp(this.x - C.x, this.z - C.z), want = (this.o.visible = me || d > (this.s.L > 4 ? 0 : 2.3) || C.y > this.y + 2.6, u.setLod(me || d < 22 ? 0 : d < 60 ? 1 : 2), true) && (me || this.driver && this.driver !== 'player' && d < (this.s.iki ? 125 : 62)); if (this.sat && (!want || (me ? this.sat !== P.o : this.sat === P.o))) this.unseat(); if (!want) return;
    if (!this.sat) { const o = this.sat = me ? P.o : human(this.type === 'police' ? 'polis' : this.face ||= undefined), q = o.userData, k = o.scale.x, S = SEAT[this.type]; o.visible = true; if (this.s.iki) { u.body.add(o); o.rotation.set(0, 0, 0); o.position.set(0, S[0] - q.rig.hip * k, S[1]); q.gnd = null; q.gz = 0; q.moto = { gl: new T.Vector3(), gr: new T.Vector3(), p: [PEG[0] / k, (PEG[1] - S[0]) / k, (PEG[2] - S[1]) / k], y: -S[0] / k, dur: 0, e: 0, a: 0 }; kaskTak(o); this.tut(0); pose(o, 1, 0, 'motor'); } else { q.wheel = [.32 / k, .5 / k, .185 / k]; q.kat = (S[0] - zemin(this.type)) / k; u.body.add(o); o.rotation.set(0, 0, 0); o.position.set(.37, S[0] - q.rig.hip * k, S[1]); o.userData.gnd = null; pose(o, 1, 0, 'drive'); } }
    const q = this.sat.userData; q.setLod(d < 9 ? 0 : d < 24 ? 1 : 2); if (this.s.iki) { if (d > 45) return; this.tut(dt); q.shake = clamp(this.speed / 40); return pose(this.sat, dt, 0, 'motor'); } q.steer = damp(q.steer || 0, clamp(-(this.sa || 0) * -2.6, -1.5, 1.5), 12, dt); u.sr.rotation.z = q.steer; if (d > 34 && !me) return; q.gas = this.thr; q.shake = clamp(this.speed / 40); if (me) { q.gz = clamp(angDiff(G.yaw - this.h), -1, 1) * .45; } pose(this.sat, dt, this.vf * .0, 'drive');
  }
  tut(dt) { const o = this.sat, k = o.scale.x, S = SEAT.motor, m = o.userData.moto; for (const [s, v] of [[1, m.gl], [-1, m.gr]]) { tutamak(s, this.gid || 0, v); v.y -= S[0]; v.z -= S[1]; v.divideScalar(k); } const v = Math.abs(this.vf); m.dur = damp(m.dur, v < 1.6 && !this.air ? 1 : 0, 9, dt); m.e = damp(m.e, clamp((v - 10) / 30), 3, dt); m.a = this.gid || 0; }
  unseat() { const o = this.sat; if (!o) return; this.sat = null; o.removeFromParent(); kaskCikar(o); if (o === G.player.o) { o.userData.gz = undefined; G.scene.add(o); o.userData.lh = null; } else o.userData.dispose(); }
  // yapay zekâ sürüşü
  driveTo(tx, tz, v, dt) {
    if (this.rev > 0) { this.rev -= dt; this.thr = -.8; this.steer = -this.rs; this.hb = false; return; }
    const d = angDiff(Math.atan2(tx - this.x, tz - this.z) - this.h); this.steer = clamp(-d * 2.1, -1, 1); const e = v - this.vf; this.thr = clamp(e * .55, -1, 1); if (v < .3 && this.vf < 1) { this.thr = 0; this.hb = true; } else this.hb = false;
    if (v > 2 && Math.abs(this.vf) < .8) { this.stuck += dt; if (this.stuck > 1.6) { this.stuck = 0; this.rev = 1.1; this.rs = this.steer || pick([-1, 1]); } } else this.stuck = Math.max(0, this.stuck - dt * 2);
  }
  remove() { this.unseat(); gone(this); G.scene.remove(this.o); this.gone = true; const i = G.cars.indexOf(this); if (i >= 0) G.cars.splice(i, 1); const u = this.o.userData; u.paint.material.dispose(); u.cam.material.dispose(); u.beam.geometry.dispose(); if (this.spot) this.spot.car = null; }
}
function carPairs() {
  const A = G.cars; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
    const a = A[i], b = A[j], dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > (a.s.L + b.s.L + .9) ** 2 || Math.abs(a.y - b.y) > 1.5) continue; let best = null; const sa = Math.sin(a.h), ca = Math.cos(a.h), sb = Math.sin(b.h), cb = Math.cos(b.h), ea = a.s.L - a.s.w, eb = b.s.L - b.s.w, R = a.s.w + b.s.w;
    for (const f of ea > 2 ? [ea, ea / 2, 0, -ea / 2, -ea] : [ea, 0, -ea]) for (const g of eb > 2 ? [eb, eb / 2, 0, -eb / 2, -eb] : [eb, 0, -eb]) { const x = b.x + sb * g - a.x - sa * f, z = b.z + cb * g - a.z - ca * f, l = hyp(x, z); if (l < R && (!best || R - l > best.d)) best = { d: R - l, nx: x / (l || 1), nz: z / (l || 1), f, g }; }
    if (!best) continue; const { nx, nz, d, f, g } = best, ma = a.s.mass, mb = b.s.mass, M = ma + mb; a.x -= nx * d * mb / M; a.z -= nz * d * mb / M; b.x += nx * d * ma / M; b.z += nz * d * ma / M; const v = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (v >= 0) continue;
    const pa = a.vx * nx + a.vz * nz, pb = -(b.vx * nx + b.vz * nz), J = -v * 1.25 * ma * mb / M; a.vx -= J * nx / ma; a.vz -= J * nz / ma; b.vx += J * nx / mb; b.vz += J * nz / mb; a.av += clamp((ca * f * -nx - sa * f * -nz) * J * .22, -2.5, 2.5); b.av += clamp((cb * g * nx - sb * g * nz) * J * .22, -2.5, 2.5);
    const im = -v; if (im > 2.5) { const px = a.x + sa * f + nx * a.s.w, pz = a.z + ca * f + nz * a.s.w, P = G.player.car; smash(a, im * (mb > ma * 2 ? 1.25 : 1), px, pz); smash(b, im * (ma > mb * 2 ? 1.25 : 1), px, pz); sparks(px, a.y + .7, pz, Math.min(12, im | 0)); G.sfx('hit', a, clamp(im / 16)); const k = Math.max(0, im - 3) * 1.9; a.damage(k); b.damage(k); if (a === P || b === P) { const o = a === P ? b : a; G.shake = Math.max(G.shake, clamp(im / 28, 0, .6)); if (o.driver === 'npc') { o.panic = 0; o.wait = im > 7 ? 5 : 2; } G.emit('carpti', im); } }
  }
}

/* ================= yol ağı ================= */
export function navDrive(c, o, dt, depth = 0) {
  const kis = KAR.x, corner = o.corner * (kis ? .8 : 1);
  let n = c.nav ||= edgeAt(c.x, c.z, c.h); n.nx ||= o.pick(n); const L = n.e.L, p = proj(n.e, c.x, c.z), t = n.d > 0 ? p.t : L - p.t, m = endOf(n), S = startOf(n), rem = L - t, tr = n.d > 0 ? n.e.tb : n.e.ta, turn = turnOf(n, n.nx), at_ = Math.abs(turn), uturn = at_ > 2.6;
  if (rem < Math.min(L * .5, uturn ? 1.5 : at_ > .5 ? Math.max(1.5, tr * (turn > 0 ? .75 : .35)) : 2) && depth < 3) { c.nav = { e: n.nx.e, d: n.nx.d }; o.onNode?.(m); return navDrive(c, o, dt, depth + 1); }
  if (p.q > 24) { c.nav = null; if (depth < 3) return navDrive(c, o, dt, 3); }
  // şerit: tek yönde birkaç şerit, iki yönde sağ taraf
  const ln = q => { const l = lanes(q.e, q.d); if (q.e.o && q.d < 0) return 0; if (l.length < 2) return o.lane != null && !q.e.o ? Math.min(l[0], o.lane) : l[0]; c.lk ??= Math.random(); return l[Math.min(l.length - 1, c.lk * l.length | 0)]; };
  let v = Math.min(o.speed * (kis ? .88 : 1), o.cap ? 99 : n.e.v * 1.15), lane = ln(n); if (at_ > .35) v = Math.min(v, Math.sqrt(corner * corner * (at_ > 1 ? 1 : 1.9) + 2 * (kis ? 4 : 6) * Math.max(0, rem - Math.max(6, tr))));
  if (o.lights && m.lit && S.c !== m.c) { const X = MAP.ax[m.c], q = at(n.e, n.d, L - 1), st = lightState(m.c % 2, X && Math.abs(q.dx * X[0] + q.dz * X[1]) < .7 ? 1 : 0), d = rem - tr - 6.4; if (st !== 2 && d > -1.5 && (st === 0 || d > 7)) v = Math.min(v, Math.sqrt(Math.max(0, 2 * (kis ? 3.4 : 5) * (d - .6)))); }
  if (o.avoid) v = Math.min(v, o.avoid(c));
  // ilerideki nokta: kenar bitiyorsa sonraki kenara taşar
  const la = 5 + Math.abs(c.vf) * .42; let q, off = lane, u = t + la; if (u > L) { u = Math.min(u - L, n.nx.e.L); q = at(n.nx.e, n.nx.d, Math.max(u, uturn ? 4 : 0)); off = ln(n.nx); } else q = at(n.e, n.d, u);
  const tx = q.x - q.dz * off, tz = q.z + q.dx * off, a = Math.abs(angDiff(Math.atan2(tx - c.x, tz - c.z) - c.h)); if (a > .5) v = Math.min(v, Math.max(3.5, corner * (a > 1 ? .6 : 1))); c.driveTo(tx, tz, v, dt);
}
function ahead(c) { // önündeki engele göre güvenli hız
  const s = Math.sin(c.h), k = Math.cos(c.h), reach = 5 + Math.abs(c.vf) * (KAR.x ? 1.7 : 1.1), fren = KAR.x ? 3.4 : 5.5; let v = 99; const P = G.player;
  const xl = c.s.L - 2.25, test = (x, z, w, vel, soft, ex = 0, y = c.y) => { if (Math.abs(y - c.y) > 3) return; const dx = x - c.x, dz = z - c.z, f0 = dx * s + dz * k, f = f0 > 0 ? Math.max(.1, f0 - xl - ex) : f0, l = Math.abs(-dx * k + dz * s); if (f > 0 && f < reach + 4 && l < w) { v = Math.min(v, Math.sqrt(2 * fren * Math.max(0, f - 5.6)) + vel); if (f < 9 && soft) c.blockP = true; } };
  c.blockP = false; for (const o of G.cars) if (o !== c && !(o.driver && Math.cos(o.h - c.h) < -.6 && Math.abs((o.x - c.x) * -k + (o.z - c.z) * s) > 1.3) && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 40) { const same = Math.cos(o.h - c.h), par = !o.driver && Math.abs(o.vf) < .2; test(o.x, o.z, par ? 1.5 : 1.9, Math.max(0, o.vf * same) * .85, o === P.car, (o.s.L - 2.25) * Math.abs(same), o.y); }
  for (const o of G.peds) test(o.x, o.z, 1.7, 0, false, 0, o.y); return v;
}
// uzun süre önü kapalı kalan araba birkaç saniye engeli yok sayıp sıyrılır; oyuncunun üstüne sürmez
function sikis(c, dt) { c.idle = Math.abs(c.vf) < .5 ? (c.idle || 0) + dt : 0; if (c.idle > 15 && !c.blockP) { c.gec = 4; c.idle = 0; } c.gec = Math.max(0, (c.gec || 0) - dt); return c.gec > 0; }
function trafficAI(c, dt) {
  if (c.panic > 0) c.panic -= dt; if (c.wait > 0 && !(c.panic > 0)) { c.wait -= dt; c.thr = 0; c.hb = true; return; } const p = c.panic > 0; c.nerve = c.nerve || rnd(9, 13.5);
  const ig = sikis(c, dt);
  navDrive(c, { speed: p ? 21 : c.nerve, corner: p ? 9 : 5.5, lights: !p && !ig, avoid: p || ig ? null : ahead, pick: pickRandom }, dt); if (c.blockP && c.idle > 1.5 && Math.random() < dt * .7) G.sfx('horn', c);
}

/* ================= insanlar ================= */
class Actor {
  constructor(outfit, x, z, y) { this.o = human(outfit); this.o.rotation.order = 'YXZ'; this.x = x; this.z = z; this.y = ground(x, z, y); this.h = rnd(-PI, PI); this.v = 0; G.scene.add(this.o); }
  // park etmiş ya da yavaş arabaların içinden geçilmez
  offCars() { for (const c of G.cars) { if (Math.abs(c.x - this.x) + Math.abs(c.z - this.z) > c.s.L + c.s.w + 2 || Math.abs(c.y - this.y) > 1.6) continue; const s = Math.sin(c.h), k = Math.cos(c.h), dx = this.x - c.x, dz = this.z - c.z, f = clamp(dx * s + dz * k, -c.s.L + .8, c.s.L - .8), ex = dx - s * f, ez = dz - k * f, l = hyp(ex, ez) || .01, R = c.s.w + .32; if (l < R) { this.x += ex / l * (R - l); this.z += ez / l * (R - l); this.bump = { nx: ex / l, nz: ez / l }; } } }
  move(dx, dz, sp, dt, face) { const u = this.o.userData; this.v = damp(this.v, sp, sp > this.v ? 7 : 11, dt); if (this.v < .04) this.v = 0; if (face != null) { this.h += angDiff(face - this.h) * (1 - Math.exp(-20 * dt)); if (sp > 0) { const l = hyp(dx, dz) || 1; this.wx = damp(this.wx ?? dx / l, dx / l, 12, dt); this.wz = damp(this.wz ?? dz / l, dz / l, 12, dt); } const s = Math.sin(this.h), c = Math.cos(this.h), wx = this.wx ?? s, wz = this.wz ?? c; this.x += wx * this.v * dt; this.z += wz * this.v * dt; u.dir = [wx * c - wz * s, wx * s + wz * c]; } else { if (sp > 0) this.h += angDiff(Math.atan2(dx, dz) - this.h) * (1 - Math.exp(-10 * dt)); this.x += Math.sin(this.h) * this.v * dt; this.z += Math.cos(this.h) * this.v * dt; u.dir = null; this.wx = Math.sin(this.h); this.wz = Math.cos(this.h); } const k = hit(this.x, this.z, .32, this.y); if (k) { this.x += k.nx * k.d; this.z += k.nz * k.d; this.bump = k; } else this.bump = null; this.offCars(); }
  tick(dt, kind) {
    const ud = this.o.userData; if (dt > 0) { ud.turn = damp(ud.turn || 0, clamp(angDiff(this.h - (this.lh ?? this.h)) / dt, -8, 8), 10, dt); this.lh = this.h; } ud.air = Math.min(1, Math.max(0, this.y - ground(this.x, this.z, this.y)) * 2);
    const g = Math.max(ground(this.x, this.z, this.y), SEA - .9);
    this.y = g; const C = G.cam.position, D = hyp(this.x - C.x, this.z - C.z); ud.setLod(D < 13 ? 0 : D < 34 ? 1 : 2);
    this.o.position.set(this.x, this.y, this.z); this.o.rotation.set(0, this.h, 0);
    // uzaktakiler daha seyrek canlandırılır
    this.sk = (this.sk || 0) + dt; this.fr = (this.fr ?? (Math.random() * 4 | 0)) + 1; if (dt > 0 && D > 30 && this.fr % (D > 55 ? 3 : 2)) return;
    if (D < 16) { ud.gnd = this.gnd ||= (a, b) => { const s = Math.sin(this.h), c = Math.cos(this.h); return Math.max(ground(this.x + c * a + s * b, this.z - s * a + c * b, this.y), SEA - .9) - this.y; }; } else ud.gnd = null;
    pose(this.o, this.sk, this.v, kind); this.sk = 0;
  }
  remove() { G.scene.remove(this.o); this.o.userData.dispose(); this.gone = true; const i = G.peds.indexOf(this); if (i >= 0) G.peds.splice(i, 1); }
}
class Ped extends Actor {
  constructor(x, z, outfit) { super(outfit, x, z); G.peds.push(this); this.walk = rnd(1.1, 1.7); this.flee = 0; this.tgt = null; }
  // kaldırımda kenar boyunca, köşede hep sağa/sola aynı yöne dönerek yürür; yaya caddesinde boydan boya gider
  aim() { const n = this.n, e = n.e, L = e.L; let end = L; if (!e.ped) end = L - (n.d > 0 ? e.tb : e.ta) * .55; const t = Math.min(end, n.t + 7), q = at(e, n.d, t), o = n.off * n.s; this.last = t >= end - .1; n.t = t; this.tgt = [q.x - q.dz * o, q.z + q.dx * o]; }
  turnBack() { const n = this.n; n.t = Math.max(0, n.e.L - n.t); n.d = -n.d; n.s = -n.s; }
  next() {
    const n = this.n; if (n.e.ped) { this.turnBack(); return this.aim(); } const m = endOf(n); let b = null, bs = 9; for (const q of m.out) { if (q.e === n.e && q.d === -n.d || q.e.k) continue; let a = turnOf(n, q) * n.s; a = -a; if (a < -PI + .2) a += 2 * PI; if (a < bs) { bs = a; b = q; } }
    if (b) { const off = b.e.w + 1.5 + Math.random() * .7, t0 = (b.d > 0 ? b.e.ta : b.e.tb) + 3, q = at(b.e, b.d, Math.min(b.e.L * .5, t0 + 4)), x = q.x - q.dz * off * n.s, z = q.z + q.dx * off * n.s; if (cls(x, z) !== 0 && !hit(x, z, .3)) { this.n = { e: b.e, d: b.d, s: n.s, off, t: Math.max(0, t0 - 6) }; return this.aim(); } } this.turnBack(); this.aim();
  }
  // yaklaşan araçtan yana çekilir
  run(dt) { this.flee -= dt; const f = this.from, a = Math.atan2(this.x - f.x, this.z - f.z) + (this.fa || 0); this.move(Math.sin(a), Math.cos(a), 5, dt); if (this.flee <= 0) { this.fa = 0; this.tgt = null; } }
  step(dt) {
    if (this.flee > 0) this.run(dt);
    else {
      if (!this.tgt) { let b = null; for (const e of [...edgesNear(this.x, this.z, 25), ...pedNear(this.x, this.z, 25)]) { if (e.k) continue; const p = proj(e, this.x, this.z), q = p.q - (e.ped ? 3 : 0); if (!b || q < b.q) b = { q, e, p }; } if (!b) { this.remove(); return; } let d = Math.random() < .5 ? 1 : -1; const sd = Math.sign(b.p.off) || 1; this.n = { e: b.e, d, s: sd * d, off: b.e.ped ? Math.min(3, Math.abs(b.p.off)) : b.e.w + 1.5 + Math.random() * .7, t: d > 0 ? b.p.t : b.e.L - b.p.t }; this.aim(); }
      const dx = this.tgt[0] - this.x, dz = this.tgt[1] - this.z, d = hyp(dx, dz); if (d < .9) { this.st = 0; if (this.last) this.next(); else this.aim(); } let ax = dx / (d || 1), az = dz / (d || 1); if (this.bump) { this.st = (this.st || 0) + dt; const s = (-this.bump.nz * ax + this.bump.nx * az) >= 0 ? 1 : -1; ax += -this.bump.nz * s * 1.6; az += this.bump.nx * s * 1.6; if (this.st > 2.5) { this.st = 0; this.turnBack(); this.aim(); } } this.move(ax, az, this.walk, dt);
      for (const c of G.cars) if (c.driver && Math.abs(c.vf) > 6) { const dx = this.x - c.x, dz = this.z - c.z, f = dx * Math.sin(c.h) + dz * Math.cos(c.h); if (f > 0 && f < 13 && Math.abs(-dx * Math.cos(c.h) + dz * Math.sin(c.h)) < 1.6) { this.flee = 2; this.from = c; this.fa = pick([-1.2, 1.2]); break; } } }
    this.tick(dt);
  }
}
/* banklarda ve kafe masalarında oturanlar */
export const SITS = []; let sitT = 0;
function sitters(dt) {
  const P = G.player, C = G.cam.position; for (let i = SITS.length - 1; i >= 0; i--) { const q = SITS[i], d = hyp(q.s[0] - C.x, q.s[1] - C.z); if (d > 62) { drop1(i); continue; } q.o.userData.setLod(d < 11 ? 0 : d < 26 ? 1 : 2); q.k += dt; if (q.k > (d < 14 ? 0 : d < 35 ? .1 : .4)) { const u = q.o.userData, a = angDiff(Math.atan2(P.x - q.s[0], P.z - q.s[1]) - q.s[2]); u.gz = damp(u.gz || 0, d < 9 && Math.abs(a) < 1.4 ? a * .7 : Math.sin(G.time * .3 + i) * .4, 3, q.k); pose(q.o, q.k, 0, 'sit'); q.k = 0; } }
  sitT -= dt; if (sitT > 0 || !world.seats) return; sitT = G.boot ? 0 : .5; const n = G.sitMax ?? 16; if (SITS.length >= n) return;
  const A = world.seats.filter(s => Math.abs(s[0] - C.x) < 48 && Math.abs(s[1] - C.z) < 48 && !SITS.some(q => q.s === s)); let ns = G.boot ? 16 : 3; for (let k = 0; k < 40 && ns && A.length && SITS.length < n; k++) { const s = pick(A), d = hyp(s[0] - C.x, s[1] - C.z); if (d > 46 || SITS.some(q => q.s === s) || !G.boot && d < 22 && visible(s[0], s[1])) continue; sitOn(s); ns--; }
}
function sitOn(s) { const o = human(), u = o.userData, k = o.scale.x; o.position.set(s[0], ground(s[0], s[1]) + s[3] - (u.rig.hip - .1) * k, s[1]); o.rotation.y = s[2]; u.wheel = [.03, .33, .11]; u.gnd = null; G.scene.add(o); pose(o, 1, 0, 'sit'); SITS.push({ o, s, k: 0 }); }
function drop1(i) { const q = SITS[i]; G.scene.remove(q.o); q.o.userData.dispose(); SITS.splice(i, 1); }
/* yayalar yaklaşan araçtan kaçar, çarpılmaz: yolun üstündeki yana itilir */
let yayaT = -9;
function kacin(dt) {
  for (const c of G.cars) {
    const v = Math.abs(c.vf); if (v < 2) continue; const yon = Math.sign(c.vf), s = Math.sin(c.h) * yon, k = Math.cos(c.h) * yon, on = c.s.L + 1 + v * .4, en = c.s.w + .5;
    for (const p of G.peds) { const dx = p.x - c.x, dz = p.z - c.z, f = dx * s + dz * k, l = -dx * k + dz * s; if (f < -c.s.L - .3 || f > on || Math.abs(l) > en || Math.abs(p.y - c.y) > 2) continue; const q = Math.sign(l) || 1, yakin = f < c.s.L + .5, m = yakin ? en - Math.abs(l) + .05 : Math.min(en - Math.abs(l) + .05, 7 * dt); p.x -= k * q * m; p.z += s * q * m; p.h = Math.atan2(-k * q, s * q); p.flee = 1.2; p.from = c; p.fa = 0; if (yakin && c === G.player.car && v > 6 && G.time - yayaT > 3) { yayaT = G.time; G.emit('yaya'); } }
  }
}

/* ================= doğurma ================= */
const camDir = new T.Vector3();
function visible(x, z) { const dx = x - G.cam.position.x, dz = z - G.cam.position.z, d = hyp(dx, dz); return (dx * camDir.x + dz * camDir.z) / d > .45; }
function spawnEdge(r0, r1) {
  const P = G.player, A = edgesNear(P.x, P.z, r1).filter(e => e.L > 26); if (!A.length) return null;
  for (let k = 0; k < 30; k++) { const e = pick(A); if (e.c === 'service' || e.k || Math.random() > e.w / 6.4) continue; const d = e.o || Math.random() < .5 ? 1 : -1, t = rnd(.15, .8) * e.L, q = at(e, d, t), l = lanes(e, d), lk = Math.random(), o = l[Math.min(l.length - 1, lk * l.length | 0)], x = q.x - q.dz * o, z = q.z + q.dx * o, D = hyp(x - P.x, z - P.z); if (D < r0 || D > r1 || !inMap(x, z, 6) || (D < 120 && visible(x, z) && !blocked(G.cam.position.x, G.cam.position.z, x, z)) || G.cars.some(c => hyp(c.x - x, c.z - z) < 11) || hit(x, z, 1)) continue; return { x, z, h: Math.atan2(q.dx, q.dz), nav: { e, d }, lk }; } return null; }
const MIX = ['motor', 'motor', 'sedan', 'sedan', 'klasik', 'klasik', 'taxi', 'sport', 'pickup', 'van', 'sedan', 'klasik', 'van', 'police'];
let spT = 0;
function spawner(dt) {
  spT -= dt; if (spT > 0) return; spT = .25; const P = G.player; G.cam.getWorldDirection(camDir); let tr = 0;
  for (const c of [...G.cars]) { const d = hyp(c.x - P.x, c.z - P.z); if (c.keep || c === P.car) continue; if (c.driver === 'npc') tr++; const lim = c.spot ? 150 : 190; if (d > lim || ((c.bozuk || c.sink > 5) && d > 60 && !visible(c.x, c.z))) c.remove(); }
  if (!G.noSpawn) for (let k = 0; k < 2 && tr < G.traffic; k++) { const e = spawnEdge(G.boot ? 25 : 60, 165); if (!e) break; const c = new Car(e.nav.e.w > 5 && e.nav.e.L > 45 && Math.random() < .3 ? (Math.random() < .42 && G.cars.filter(c => c.type === 'otobus').length < 3 ? 'otobus' : 'dolmus') : pick(ready('polis') ? MIX : MIX.slice(0, -1)), e.x, e.z, e.h); c.driver = 'npc'; c.nav = e.nav; c.lk = e.lk; c.vx = Math.sin(e.h) * 8; c.vz = Math.cos(e.h) * 8; tr++; }
  for (const s of world.parking) { if (s.car || s.used) continue; const d = hyp(s.x - P.x, s.z - P.z); if (d < 125 && (d > 60 || G.boot) && G.cars.length < 46 && (!s.oto || G.cars.filter(c => c.spot?.oto).length < 12) && !G.cars.some(c => hyp(c.x - s.x, c.z - s.z) < (s.oto ? 2.4 : 6))) { s.type ||= s.t || pick(MIX.slice(0, 13)); s.color ||= pick(PAINT); const c = new Car(s.type, s.x, s.z, s.h, s.type === 'taxi' || s.t ? null : s.color); c.spot = s; s.car = c; } }
  for (const p of [...G.peds]) if (!p.stay) { const d = hyp(p.x - P.x, p.z - P.z); if (d > 95) p.remove(); }
  for (let k = 0; k < 8 && G.peds.length < G.crowd; k++) { const a = Math.random() * 7, r = rnd(G.boot ? 8 : 38, 85), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; const yp = pedNear(x, z, 16), A = yp.length && Math.random() < .75 ? yp : edgesNear(x, z, 26); if (!A.length) continue; const e = pick(A); if (!e.ped && (e.c === 'service' || e.L < 24 || e.k)) continue; const q0 = proj(e, x, z), q = at(e, 1, clamp(q0.t, 6, e.L - 6)), o = e.ped ? rnd(-2.6, 2.6) : (Math.random() < .5 ? -1 : 1) * (e.w + 1.8), px = q.x - q.dz * o, pz = q.z + q.dx * o; if (!inMap(px, pz, 4) || cls(px, pz) === 0 || hit(px, pz, .5) || (!G.boot && visible(px, pz) && hyp(px - P.x, pz - P.z) < 60 && !blocked(G.cam.position.x, G.cam.position.z, px, pz))) continue; new Ped(px, pz); }
}

/* ================= oyuncu: hep direksiyonda ================= */
export class Player {
  constructor(x, z, h) { this.o = human('surucu'); this.o.rotation.order = 'YXZ'; const c = this.car = new Car('ankageo', x, z, h, '#3a3d41'); c.driver = 'player'; c.keep = true; this.x = x; this.z = z; this.h = h; this.y = c.y; }
  step(dt, I) { const c = this.car; c.thr = I.thr; c.steer = I.steer; c.hb = !!I.jump; this.x = c.x; this.z = c.z; this.y = c.y; this.h = c.h; }
  // aracı bir yere koyar
  koy(x, z, h) { const c = this.car; c.x = this.x = x; c.z = this.z = z; c.h = this.h = h; c.y = this.y = ground(x, z); c.vx = c.vz = c.vy = c.av = c.vf = 0; c.air = false; c.sink = 0; c.k0 = c.k1 = null; for (const o of [...G.cars]) if (o !== c && hyp(o.x - x, o.z - z) < 8) o.remove(); c.sync(0); }
  onar() { const c = this.car; c.hp = 100; c.bozuk = false; fix(c); }
}

/* ================= döngü ================= */
export function init(scene, cam) { G.scene = scene; G.cam = cam; initFx(scene); setHooks({ puff, sfx: (...a) => G.sfx(...a) }); }
export function boot() { G.boot = true; for (let i = 0; i < 16; i++) { spT = 0; spawner(1); } G.boot = false; }
// yayalar birbirinin içinden geçmez: karşılaşınca sağa kayarak yol verirler
function aralik() { const A = G.peds; for (let i = 0; i < A.length; i++) { const p = A[i]; if (p.down > 0) continue; for (let j = i + 1; j < A.length; j++) { const q = A[j], x = q.x - p.x, z = q.z - p.z; if (x > .5 || x < -.5 || z > .5 || z < -.5 || q.down > 0 || Math.abs(p.y - q.y) > 1) continue; const l = hyp(x, z) || .01; if (l >= .5) continue; const d = (.5 - l) * .5, nx = x / l, nz = z / l, m = (o, s) => { if (o.stay) return; o.x += s * (nx * d - nz * d * .6); o.z += s * (nz * d + nx * d * .6); }; m(p, -1); m(q, 1); } } }
export function step(dt, I) {
  G.time += dt; G.dt = dt; spawner(dt); G.player.step(dt, I);
  for (const c of [...G.cars]) { if (c.driver === 'npc' && !c.ai) trafficAI(c, dt); if (c.hp < 35 && !c.sink && Math.random() < dt * 9) puff(c.x + Math.sin(c.h) * 1.4, c.y + .9, c.z + Math.cos(c.h) * 1.4, { l: 1.6, r: .6, up: 1.6, a: .35, c: [.6, .6, .6] }); c.step(dt); c.sit(dt); if (c.dmg) hinge(c, dt, c.o.visible && c.o.userData.near); }
  carPairs(); stepLoose(dt, G.player); { const P = G.player, c = P.car; P.x = c.x; P.z = c.z; P.y = c.y; P.h = c.h; c.o.position.x = c.x; c.o.position.z = c.z; } for (const p of [...G.peds]) p.step(dt); aralik(); kacin(dt); sitters(dt); fxStep(dt); G.shake = Math.max(0, G.shake - dt * 1.6);
}
