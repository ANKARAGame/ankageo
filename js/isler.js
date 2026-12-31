// Çekim işleri: kurumdan iş alma, çekilecek sokakların seçimi, çekim kaydı, kalite ve ücret
import { T, clamp, hyp, PI, pick, canvas } from './util.js';
import { KAR } from './kis.js';
import { ground, land, district, hit } from './world.js';
import { MAP, E, N, at, proj, nearEdge, edgesNear, startEdge, endOf, startOf, legal, lanes, seams, inMap, altAt } from './harita.js';
import { G } from './sim.js';
import { KURUM, TELEFON, OKUL } from './kurumlar.js';
import { SARI, YESIL, KIRMIZI } from './renk.js';

export const S = { is: null, objective: '', target: null, extra: null, teklif: null, ilk: true, istat: { is: 0, km: 0, pano: 0 } };
const HUCRE = 8, P = () => G.player, r50 = v => Math.round(v / 50) * 50; let ui, mesh, mat, tabela = [], isin, SCC = null;

/* ---------- arabayla gidilip dönülebilen yollar: yön kurallarına göre en büyük bağlantılı bölüm ---------- */
function bagli() {
  if (SCC) return SCC; const n = N.length, ord = [], g = new Uint8Array(n), son = q => q.d > 0 ? q.e.b : q.e.a;
  for (let s = 0; s < n; s++) { if (g[s]) continue; g[s] = 1; const Y = [[s, 0]]; while (Y.length) { const y = Y[Y.length - 1], o = N[y[0]].out; if (y[1] < o.length) { const q = o[y[1]++]; if (!legal(q)) continue; const m = son(q); if (!g[m]) { g[m] = 1; Y.push([m, 0]); } } else { ord.push(y[0]); Y.pop(); } } }
  const c = new Int32Array(n).fill(-1), say = []; for (let k = ord.length - 1, id = 0; k >= 0; k--) { if (c[ord[k]] >= 0) continue; const Y = [ord[k]]; c[ord[k]] = id; let m = 0; while (Y.length) { const u = Y.pop(); m++; for (const q of N[u].out) { if (!legal({ e: q.e, d: -q.d })) continue; const v = son(q); if (c[v] < 0) { c[v] = id; Y.push(v); } } } say[id++] = m; }
  const b = say.indexOf(Math.max(...say)); return SCC = N.map((_, i) => c[i] === b);
}
// çekilebilir yol: servis yolu, tünel, köprü ve kavşak içi parçalar dışında
const uygun = e => (e.cek ??= !!(e.c !== 'service' && !e.k && e.L > 22 && !(e.L < 40 && N[e.a].c >= 0 && N[e.a].c === N[e.b].c) && bagli()[e.a] && bagli()[e.b] && inMap(...e.p[0], 12) && inMap(...e.p[e.p.length - 1], 12) && !altAt(at(e, 1, e.L / 2).x, at(e, 1, e.L / 2).z)));
const pay = e => [Math.min((e.ta || 0) * .8 + 1, e.L * .35), Math.min((e.tb || 0) * .8 + 1, e.L * .35)];
const orta = e => at(e, 1, e.L / 2), boy = e => { const [a, b] = pay(e); return e.L - a - b; };
const ANA = new Set(['primary', 'secondary', 'tertiary']);

/* ---------- iş üretme ---------- */
let rayN = null, yesilN = null;
const rayYakin = (x, z, r) => { rayN ||= MAP.rail.l.flatMap(l => { const a = []; for (let i = 0; i < l.length; i += 3) a.push([l[i], l[i + 2]]); return a; }); return rayN.some(q => Math.abs(q[0] - x) < r && Math.abs(q[1] - z) < r); };
const yesilYakin = (x, z, r) => { yesilN ||= MAP.green.filter(p => { let s = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(s) > 12000; }).flatMap(p => { const a = []; for (let i = 0; i < p.length; i += 2) a.push([p[i], p[i + 1]]); return a; }); return yesilN.some(q => Math.abs(q[0] - x) < r && Math.abs(q[1] - z) < r); };
const eskiSehir = (x, z) => x > 300 && x < 1800 && z > -2250 && z < -700;
/* bir merkezden komşu yollara yayılarak hedef uzunluğa kadar toplar */
function yay(ilk, hedef, sart, cx, cz, rmax) { const sec = new Set(), sira = [ilk], gor = new Set(sira); let L = 0; const uz = e => { const q = orta(e); return hyp(q.x - cx, q.z - cz); }; while (sira.length && L < hedef) { let b = 0; for (let i = 1; i < sira.length; i++) if (uz(sira[i]) < uz(sira[b])) b = i; const e = sira.splice(b, 1)[0]; if (sart(e)) { sec.add(e); L += boy(e); } for (const n of [e.a, e.b]) for (const q of N[n].out) if (!gor.has(q.e) && uz(q.e) < rmax && (uygun(q.e) || q.e.L < 40)) { gor.add(q.e); sira.push(q.e); } } return [[...sec], L]; }
const TANIM = {
  ana: ['Yol envanteri', 'Levha, çizgi ve kaplama durumu için yolun iki yönünü çek.'], mahalle: ['Sokak panoraması', 'Mahallenin sokaklarını 360 derece çek.'], okul: ['Okul çevresi', 'Okul yolu güvenliği için okulun çevresindeki sokakları çek.'],
  ray: ['Demiryolu boyu', 'Hattın çevresindeki yolları nokta bulutu için çek.'], yesil: ['Yeşil alan çevresi', 'Park ve koru kenarındaki yolları çek.'], tarih: ['Tarihi doku', 'Eski Ankara sokaklarını cephe arşivi için çek.'],
};
const AMAC = { aski: 'Rögar ve altyapı haritası için mahallenin sokaklarını çek.', aski2: 'Rögar ve altyapı haritası için mahallenin sokaklarını çek.', dsi: 'Taşkın modeli için sokakların nokta bulutunu çıkar.', tkgm: 'Parsel ve bina cepheleri için sokakları çek.', hgm: 'Sokak haritasını güncellemek için çek.', ptt: 'Adres ve kapı numarası doğrulaması için çek.', ilbank: 'İmar planı altlığı için sokakları çek.', saglik: 'Ambulans yollarını güncellemek için sokakları çek.', valilik: 'Afet planı için sokakları çek.' };
function uret(k, x0, z0, hedef, rmax, kacin) {
  // aday işlerden az dolaştıranı seçilir
  let en = null, enp = 1e9, say = 0; for (let dene = 0; dene < 60; dene++) {
    let tur = k.tur, x, z; const a = Math.random() * 7, r = 180 + Math.random() * (rmax - 180); x = x0 + Math.cos(a) * r; z = z0 + Math.sin(a) * r;
    if (tur === 'okul') { const o = OKUL.filter(q => { const d = hyp(q[0] - x0, q[1] - z0); return d < rmax && d > 90; }); if (o.length && dene < 40) [x, z] = pick(o); else tur = 'mahalle'; }
    if ((tur === 'ray' || tur === 'yesil' || tur === 'tarih') && dene > 34) tur = 'mahalle'; if (!inMap(x, z, 30) || kacin.some(q => hyp(q[0] - x, q[1] - z) < 260)) continue;
    const sart = tur === 'ana' ? e => uygun(e) && ANA.has(e.c) : tur === 'ray' ? e => uygun(e) && rayYakin(orta(e).x, orta(e).z, 130) : tur === 'yesil' ? e => uygun(e) && yesilYakin(orta(e).x, orta(e).z, 70) : tur === 'tarih' ? e => uygun(e) && eskiSehir(orta(e).x, orta(e).z) : uygun;
    let ilk = null, bd = 1e9; for (const e of edgesNear(x, z, 160)) if (sart(e) && (tur !== 'ana' || e.n)) { const d = proj(e, x, z).q; if (d < bd) { bd = d; ilk = e; } } if (!ilk) continue; const m = orta(ilk); if (hyp(m.x - x0, m.z - z0) > rmax + 60) continue;
    let sec, L, ad; if (tur === 'ana') { // adı aynı olan yolun iki yönü birlikte
      const A = E.filter(e => e.n === ilk.n && uygun(e)).map(e => [e, hyp(orta(e).x - m.x, orta(e).z - m.z)]).filter(q => q[1] < 1100).sort((p, q) => p[1] - q[1]); sec = []; L = 0; for (const [e] of A) { if (L >= hedef) break; sec.push(e); L += boy(e); } ad = ilk.n;
    } else { [sec, L] = yay(ilk, hedef, sart, m.x, m.z, 700); ad = district(m.x, m.z); if (!ad) continue; }
    if (L < hedef * .7 || sec.some(e => { const q = orta(e); return hyp(q.x - x0, q.z - z0) > rmax + 500; })) continue; const j = kur({ k: k.id, kurum: k.ad, tur, ad: `${TANIM[tur][0]}: ${ad}`, not: (tur === k.tur || tur === 'mahalle') && AMAC[k.id] || TANIM[tur][1], sec, x: m.x, z: m.z, kat: k.kat, lim: tur === 'ana' ? 70 : 50 }); if (!j || j.uzak > Math.min(3000, rmax * 2.2 + 300)) continue; const p = j.yol / j.L + j.uzak / 1200; if (p < enp) { enp = p; en = j; } if (++say > 6) break;
  } return en;
}
const hucre = e => { const [a, b] = pay(e), n = Math.max(1, Math.round((e.L - a - b) / HUCRE)); return { e, a, n, w: (e.L - a - b) / n, s: new Uint8Array(n), kirli: new Uint8Array(n), son: null }; };
// işin üstünden baştan sona geçer: uzak = ilk sokağa kadar yol, tur = bütün sokakları bitirene kadar gidilen yol
function kur(j) {
  const [b, d0, t0] = yerim(), M = new Map(j.sec.map(e => [e, hucre(e)])), bitti = new Set(); let e = b, d = d0, u = t0, tur = 0, yak = -1, don = 0;
  while (bitti.size < M.size) { const r = ara(e, d, u, M, bitti); if (!r) return null; let s = 0; r.forEach((q, i) => { if (i < r.length - 1 || r.length === 1 && yak >= 0) s += i ? q.e.L : q.d > 0 ? q.e.L - u : u; }); if (yak < 0) yak = s; else tur += r.length > 1 ? s - (r[0].d > 0 ? r[0].e.L - u : u) : 0; don += r.length; const z = r[r.length - 1]; tur += z.e.L; bitti.add(z.e); e = z.e; d = z.d; u = d > 0 ? e.L : 0; if (tur > 25000) return null; }
  j.L = Math.round(j.sec.reduce((s, e) => s + boy(e), 0)); j.uzak = yak; j.yol = tur; j.ucret = r50((300 + j.L * 2.6) * j.kat); j.sure = Math.round((30 + yak / 10 + tur / (j.lim / 3.6 * .7) + don * 1.2) / 10) * 10; return j;
}
/* üç teklif: kısa, orta, uzun. Hepsi bulunulan yerin yakınında, gidiş yolu tek yönlere göre ölçülür */
export function teklifler(k) { const p = P(), r = [], K = []; for (const [h, m] of [[550, 750], [1100, 1300], [2100, 1800]]) { const j = k ? uret(k, p.x, p.z, h, m, K) : uret(TELEFON.filter(t => !r.some(q => q.k === t.id))[Math.random() * (TELEFON.length - r.length) | 0], p.x, p.z, h, m, K); if (j) { r.push(j); K.push([j.x, j.z]); } } return r; }

/* ---------- iş başlatma, kayıt ---------- */
export function basla(j) { bitirTemiz(); S.is = { ...j, t: 0, pano: 0, bul: 0, hasar: 0, yaya: 0, hp: P().car.hp, H: j.sec.map(hucre) }; S.is.n = S.is.H.reduce((s, h) => s + h.n, 0); yolCiz(); G.emit('is'); G.emit('save'); }
export function kaydet() { const j = S.is; if (!j) return null; const { sec, H, M, ...o } = j; return { ...o, v: MAP.v, i: sec.map(e => e.i), s: H.map(h => h.s.join('')), c: H.map(h => h.kirli.join('')) }; }
export function yukle(o) { try { if (!o || o.v !== MAP.v) return; const sec = o.i.map(i => E[i]); if (sec.some(e => !e || !uygun(e))) return; basla({ ...o, sec }); const j = S.is; Object.assign(j, { t: o.t, pano: o.pano, bul: o.bul, hasar: o.hasar, yaya: o.yaya }); j.H.forEach((h, k) => { if (o.s[k].length === h.n) { h.s.set([...o.s[k]].map(Number)); h.kirli.set([...o.c[k]].map(Number)); } }); boya(); } catch { bitirTemiz(); } }
export function birak() { if (!S.is) return; bitirTemiz(); ui.toast('İşi bıraktın'); G.emit('save'); }
function bitirTemiz() { S.is = null; S.extra = null; S.objective = ''; plan = null; if (mesh) { G.scene.remove(mesh); mesh.geometry.dispose(); mesh = null; } }

let bulT = -9, cekT = 0;
function kayit(dt) {
  const j = S.is, c = P().car, v = Math.abs(c.vf) * 3.6, s = Math.sin(c.h), k = Math.cos(c.h); let ustunde = false, yeni = 0, bul = 0; j.t += dt;
  for (const h of j.H) { const e = h.e, b = e.kut ||= e.p.reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [1e9, 1e9, -1e9, -1e9]); if (c.x < b[0] - 14 || c.x > b[2] + 14 || c.z < b[1] - 14 || c.z > b[3] + 14) { h.son = null; continue; }
    const q = proj(e, c.x, c.z); if (q.q > e.w + 1.6 || Math.abs(q.dx * s + q.dz * k) < .55 || Math.abs(c.y - land(c.x, c.z)) > 2.5) { h.son = null; continue; } const u = (q.t - h.a) / h.w, o = h.son != null && Math.abs(h.son - u) < 4 ? h.son : u; h.son = u; if (v < 2) { ustunde = true; continue; }
    const i0 = Math.floor(Math.min(u, o)), i1 = Math.floor(Math.max(u, o)); for (let i = Math.max(0, i0); i <= Math.min(h.n - 1, i1); i++) { ustunde = true; if (h.s[i] === 1) continue; if (v <= j.lim * 1.06) { h.s[i] = 1; yeni++; } else if (!h.s[i]) { h.s[i] = 2; h.kirli[i] = 1; bul++; } } }
  j.ustunde = ustunde; j.hizli = ustunde && v > j.lim * 1.06; if (yeni) { j.pano += yeni; S.istat.km += yeni * HUCRE / 1000; S.istat.pano += yeni; if (G.time - cekT > .35) { cekT = G.time; G.sfx('cek'); } } if (yeni || bul) boya();
  if (bul && G.time - bulT > 9) { bulT = G.time; ui.toast(`Görüntü bulanık: burada en çok ${j.lim} km/sa. Kırmızı yeri yeniden geç.`, 5); }
  j.hasar += Math.max(0, j.hp - c.hp); j.hp = c.hp; let tam = 0; for (const h of j.H) for (const x of h.s) if (x === 1) tam++; j.oran = tam / j.n; j.kalan = j.n - tam; const isik = c.o.userData; const ac = yeni ? 1 : 0; j.isik = Math.max(ac, (j.isik || 0) - dt * 2.5); if (isik.isik) { isik.isik.t.value = (G.time * 2.3) % 1; isik.isik.a.value = Math.min(1, j.isik * 1.4); for (const l of isik.lazer) l.visible = j.isik > .02; }
  if (j.kalan <= Math.floor(j.n * .012)) teslim();
}
function teslim() {
  const j = S.is, kirli = j.H.reduce((s, h) => s + h.kirli.reduce((a, b) => a + b, 0), 0) / j.n, sure = j.sure * (KAR.x ? 1.3 : 1), ek = [], q = (ad, ok, y, d) => ek.push({ ad, ok, d, tl: ok ? r50(j.ucret * y) : 0 });
  q('Net çekim', kirli <= .05, .15, `%${Math.round(100 - kirli * 100)} ilk geçişte net`); q('Zamanında', j.t <= sure, .15, `${dk(j.t)}, hedef ${dk(sure)}`); q('Hasarsız', j.hasar < 3 && !j.yaya, .1, j.yaya ? 'Yayaya çok yaklaştın' : j.hasar < 3 ? 'Araç ve donanım sağlam' : 'Araç hasar aldı');
  const top = j.ucret + ek.reduce((s, e) => s + e.tl, 0); G.money += top; S.istat.is++; S.ilk = false; bitirTemiz(); G.sfx('win'); isikSon(); G.emit('bitti', { j, ek, top }); G.emit('save');
}
const isikSon = () => { for (const l of P().car.o.userData.lazer || []) l.visible = false; };
export const dk = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/* ---------- yolun üstündeki boya: sarı çekilecek, yeşil çekildi, kırmızı bulanık ---------- */
function yolCiz() {
  const Ps = [], V = [], I = []; for (const h of S.is.H) { const e = h.e, W = Math.max(1.6, e.w * .9), m = Math.max(2, Math.ceil(W * 2 / 2.4)); h.v0 = Ps.length / 3; h.vs = [];
    for (let i = 0; i < h.n; i++) { const t0 = h.a + i * h.w, v = V.length / 3; for (let k = 0; k <= 2; k++) { const q = at(e, 1, t0 + h.w * k / 2); for (let a = 0; a <= m; a++) { const o = (a / m * 2 - 1) * W, x = q.x - q.dz * o, z = q.z + q.dx * o; Ps.push(x, land(x, z) + .09, z); V.push(t0 + h.w * k / 2, a / m * 2 - 1, 0); } } h.vs.push([v, (m + 1) * 3]); for (let k = 0; k < 2; k++) for (let a = 0; a < m; a++) { const p = v + k * (m + 1) + a, r = p + m + 1; I.push(p, p + 1, r + 1, p, r + 1, r); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(Ps, 3)); g.setAttribute('d', new T.Float32BufferAttribute(V, 3)); g.setIndex(I);
  mat ||= new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -5, uniforms: { t: { value: 0 }, o: { value: new T.Vector3() }, A: { value: new T.Color(SARI) }, B: { value: new T.Color(YESIL) }, C: { value: new T.Color(KIRMIZI) } }, vertexShader: 'attribute vec3 d;varying vec3 v;varying vec3 w;void main(){v=d;w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 v;varying vec3 w;uniform float t;uniform vec3 o,A,B,C;void main(){float d=distance(w.xz,o.xy),e=abs(v.y),k=v.z;vec3 c=k<.5?A:k<1.5?B:C;float kenar=smoothstep(.9,.94,e);float ser=smoothstep(.42,.5,fract(v.x/5.-e*.5))*smoothstep(.98,.9,fract(v.x/5.-e*.5));vec2 g=fract(w.xz*1.6)-.5;float nok=1.-smoothstep(.1,.2,length(g));
float a=k<.5?.16+.16*ser+.5*kenar:k<1.5?.08+.5*nok*(1.-smoothstep(18.,45.,d))+.4*kenar:.24+.2*ser+.5*kenar;a*=1.-smoothstep(260.,420.,d);gl_FragColor=vec4(c*1.1,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }); mesh = new T.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 1; G.scene.add(mesh); boya();
}
function boya() { if (!mesh) return; const d = mesh.geometry.attributes.d; for (const h of S.is.H) for (let i = 0; i < h.n; i++) { const [v, m] = h.vs[i]; if (d.array[v * 3 + 2] !== h.s[i]) { for (let k = 0; k < m; k++) d.array[(v + k) * 3 + 2] = h.s[i]; d.needsUpdate = true; } } }

/* ---------- yol gösterme: çekilecek en yakın parçaya, oradan sıradakilere ----------
   Yön kurallarına uyan yollarda, yönlü yol parçaları üzerinde en kısa yol aranır. Araç plandan çıkmadıkça yeniden aranmaz. */
let plan = null; const eksik = (h, u0, d) => { if (u0 == null) return h.s.some(x => x !== 1); for (let i = 0; i < h.n; i++) { const m = h.a + (i + .5) * h.w; if (h.s[i] !== 1 && (d > 0 ? m > u0 - h.w * .5 : m < u0 + h.w * .5)) return true; } return false; };
function ara(e0, d0, t0, M, bitti) {
  const A = [{ e: e0, d: d0, c: 0, o: -1, ilk: true }], H = [[0, 0]], gor = new Map(), ekle = (c, i) => { let k = H.length; H.push([c, i]); while (k) { const p = k - 1 >> 1; if (H[p][0] <= c) break; H[k] = H[p]; k = p; } H[k] = [c, i]; }, al = () => { const r = H[0], v = H.pop(), n = H.length; if (n) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= n) break; if (c + 1 < n && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= v[0]) break; H[k] = H[c]; k = c; } H[k] = v; } return r; };
  if (!e0.o) { A.push({ e: e0, d: -d0, c: 90, o: -1, ilk: true }); ekle(90, 1); }
  while (H.length) { const [c, i] = al(), a = A[i], h = M.get(a.e); if (h && !bitti.has(a.e) && eksik(h, a.ilk ? t0 : null, a.d)) { const r = []; for (let k = i; k >= 0; k = A[k].o) r.unshift(A[k]); return r; }
    const kal = a.ilk ? (a.d > 0 ? a.e.L - t0 : t0) : a.e.L; for (const q of endOf(a).out) { const geri = q.e === a.e && q.d === -a.d; if (!legal(q)) continue; const id = q.e.i * 2 + (q.d < 0), nc = c + kal * (a.e.k === -1 ? 1.1 : 1) + (geri ? 80 : 4); if ((gor.get(id) ?? 1e9) <= nc) continue; gor.set(id, nc); A.push({ e: q.e, d: q.d, c: nc, o: i }); ekle(nc, A.length - 1); } }
  return null;
}
// aracın üstünde olduğu yol: köprü ve altgeçitte yükseklik de hesaba katılır
const yerim = () => { const p = P(), b = startEdge(p.x, p.z, p.h, p.car.y, true); return [b.e, b.a >= 0 ? 1 : -1, b.p.t]; };
export function rota() {
  const j = S.is, p = P(); if (!j) return null; const k = [p.x / 5 | 0, p.z / 5 | 0, j.kalan].join(); if (plan && plan.k === k) return plan;
  const M = j.M ||= new Map(j.H.map(h => [h.e, h])); let L = null, n, t;
  if (plan) { const sn = Math.sin(p.h), c = Math.cos(p.h); for (let i = 0; i < Math.min(4, plan.legs.length); i++) { const q = plan.legs[i], r = proj(q.e, p.x, p.z); if (i && plan.legs.slice(0, i).some(q => M.has(q.e) && eksik(M.get(q.e)))) break; if (r.q > q.e.w + 3 || (r.dx * sn + r.dz * c) * q.d < .3 || (q.b - r.t) * q.d < 1) continue; const s = plan.legs.slice(i); s[0] = { ...q, a: r.t }; if (s.reduce((a, q) => a + Math.abs(q.b - q.a), 0) > 200) L = s; break; } }
  if (!L) [n, t] = (([e, d, t]) => [{ e, d }, t])(yerim());
  if (!L) { L = []; const bitti = new Set(); let e = n.e, d = n.d, u = t, uz = 0; for (let z = 0; z < 8 && uz < 450; z++) { const r = ara(e, d, u, M, bitti); if (!r) break; r.forEach((q, i) => { const son = q.d > 0 ? q.e.L : 0; if (!i) { if (!z) { L.push({ e: q.e, d: q.d, a: u, b: son }); uz += Math.abs(son - u); } else if (q.d !== d) { L.push({ e: q.e, d: q.d, a: u, b: son }); } } else { L.push({ e: q.e, d: q.d, a: q.d > 0 ? 0 : q.e.L, b: son }); uz += q.e.L; } }); const s = r[r.length - 1]; bitti.add(s.e); e = s.e; d = s.d; u = d > 0 ? e.L : 0; } }
  return plan = L.length ? { k, legs: L } : null;
}
// çekilecek ilk parçaya kalan yol
function kalanYol() { const r = rota(), M = S.is.M; let s = 0; if (r) for (const q of r.legs) { if (M.has(q.e) && eksik(M.get(q.e))) return [s, q]; s += Math.abs(q.b - q.a); } return [0, null]; }

/* ---------- kurumların önündeki iş noktaları ---------- */
export const YER = [];
export function init(hooks) {
  ui = hooks; bagli(); const g = new T.CylinderGeometry(1, 1, 1, 40, 1, true); g.translate(0, .5, 0); const tx = new T.CanvasTexture(canvas(4, 64, c => { const q = c.createLinearGradient(0, 0, 0, 64); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = q; c.fillRect(0, 0, 4, 64); }));
  for (const k of KURUM) { let b = null; for (const r of [60, 130, 260]) { for (const e of edgesNear(k.x, k.z, r)) { if (e.c === 'service' || e.k || e.L < 25 || !bagli()[e.a] || !bagli()[e.b]) continue; const p = proj(e, k.x, k.z); if (!b || p.q < b.p.q) b = { e, p }; } if (b && b.p.q < r) break; } if (!b) continue; const { e, p } = b, t = clamp(p.t, Math.min(e.L / 2, (e.ta || 0) + 5), Math.max(e.L / 2, e.L - (e.tb || 0) - 5)), c = at(e, 1, t), sd = Math.sign(p.off) || 1, d = e.o || sd > 0 ? 1 : -1, l = lanes(e, d), o = e.o ? (sd > 0 ? l[l.length - 1] : l[0]) : l[0] * d; YER.push({ ...k, bx: k.x, bz: k.z, x: c.x - c.dz * o, z: c.z + c.dx * o, h: Math.atan2(c.dx * d, c.dz * d) }); }
  for (const y of YER) { const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: tx, color: y.renk, transparent: true, opacity: .75, side: T.DoubleSide, depthWrite: false, fog: false })); m.position.set(y.x, land(y.x, y.z), y.z); m.scale.set(3.4, 2.6, 3.4); G.scene.add(m);
    const s = new T.Sprite(new T.SpriteMaterial({ map: levha(y), transparent: true, depthWrite: false, fog: false })); s.position.set(y.x, land(y.x, y.z) + 5.6, y.z); s.renderOrder = 6; G.scene.add(s); y.m = m; y.s = s; }
  G.on('yaya', () => { if (S.is) S.is.yaya++; ui.toast('Yayaya dikkat et', 3); });
}
function levha(y) { const c = canvas(640, 150, (g, w, h) => { g.font = '800 46px Archivo, sans-serif'; const kisa = y.ad.length > 24, A = kisa ? böl(y.ad) : [y.ad]; g.fillStyle = 'rgba(18,22,27,.92)'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 14); g.fill(); g.fillStyle = y.renk; g.fillRect(4, 24, 12, h - 48); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; A.forEach((s, i) => g.fillText(s, w / 2 + 6, h / 2 + (i - (A.length - 1) / 2) * 54, w - 60)); }), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
const böl = s => { const W = s.split(' '); let b = 1, bd = 1e9; for (let i = 1; i < W.length; i++) { const d = Math.abs(W.slice(0, i).join(' ').length - W.slice(i).join(' ').length); if (d < bd) { bd = d; b = i; } } return [W.slice(0, b).join(' '), W.slice(b).join(' ')]; };
export const enYakin = () => YER.reduce((a, y) => { const d = hyp(y.x - P().x, y.z - P().z); return !a || d < a.d ? { y, d } : a; }, null);

// her fizik adımında konum izi
export const gec = () => { if (S.is) kayit(G.dt); };
export function step(dt) {
  const p = P(), c = p.car, bos = !S.is; S.teklif = null; for (const y of YER) { const d = hyp(y.x - p.x, y.z - p.z); y.m.visible = bos && d < 700; y.s.visible = bos && d < 260; if (y.s.visible) { const k = clamp(d / 26, .55, 3); y.s.scale.set(6.4 * k, 1.5 * k, 1); y.s.position.y = y.m.position.y + 4.2 + 1.1 * k; } if (y.m.visible) y.m.scale.y = 2.6 + Math.sin(G.time * 3) * .3; if (bos && d < 7.5 && c.speed < 3 && !c.bozuk) S.teklif = y; }
  if (S.is) { const j = S.is, [m, q] = kalanYol(); S.extra = { label: `Çekilen %${Math.floor(j.oran * 100)}`, v: j.oran }; S.objective = j.ustunde ? `${j.ad}. Sarı yolları çek` : 'Çizgiyi izle, sarı yola git'; S.target = q ? { x: at(q.e, 1, q.a).x, z: at(q.e, 1, q.a).z } : null; S.kalan = j.ustunde || !q ? null : m; mat.uniforms.t.value = G.time; mat.uniforms.o.value.set(p.x, p.z, 0); }
  else { S.extra = null; const b = enYakin(); S.objective = b ? `En yakın iş: ${b.y.ad}` : ''; S.target = b ? b.y : null; S.kalan = b?.d; }
}
