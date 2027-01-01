// Giriş noktası: sahne, kamera, denetimler, menü
import { ortmeKur, ORT } from './ortme.js';
import { T, clamp, lerp, damp, angDiff, hyp, PI, pick, loadImages } from './util.js';
import { makeGrass } from './cim.js';
import * as W from './world.js';
import { loadMap, inMap, altAt, nearEdge, at, lanes } from './harita.js';
import { loadHumans } from './insan.js';
import * as Sim from './sim.js';
import * as M from './isler.js';
import * as A from './audio.js';
import * as H from './hud.js';
import * as Y from './yol.js';
import { makePost } from './post.js';
import { golgeOnbellek, hafifGolge } from './golge.js';
import { hafifIsik, keskinKur } from './hafif.js';
import { KAR, makeYagis } from './kis.js';
import { makeIsin, inisYeri, YERLER } from './isin.js';
const { G } = Sim, S = M.S, $ = i => document.getElementById(i), KEY = 'ankageo-1', touch = matchMedia('(pointer:coarse)').matches;
const ACILIS_INISI = true; // oyun başlarken kamera tepeden sıçrayarak iner; false yapılınca oyun doğrudan başlar
let isin, uzakta = false, derlenen = 0, zayif = false, golge, post, probe, grass, yagis, level = 1, manualQ = false, renderer, scene, cam, sky, hour = 15.6, dayT = 0, fixH = null, state = 'load', yaw = -PI / 2, pitch = .16, idle = 9, camD = 6.4, zoom = 0, t0 = 0, endT = 0, qual = 1, saved = null, locked = false, noLock = false;
const K = new Set(), I = { thr: 0, steer: 0, jump: false }, tc = { x: 0, y: 0, thr: 0, hb: false };
try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { }
function save() { try { const P = G.player; localStorage.setItem(KEY, JSON.stringify({ money: G.money, istat: S.istat, ilk: S.ilk, is: M.kaydet(), x: P.x, z: P.z, h: P.h, hp: P.car.hp, radio: A.radio.i, mute: A.muted, gfx: manualQ ? level : null, kis: KAR.x, isaret: Y.yol.hedef && [Y.yol.hedef.x, Y.yol.hedef.z] })); } catch { } }
// verilen yere en yakın yolun sağ şeridi
function serit(x, z, h) { const { e, p } = nearEdge(x, z), c = at(e, 1, Math.min(Math.max(p.t, 6), Math.max(6, e.L - 6))), d = e.o ? 1 : h == null ? 1 : Math.sin(h) * c.dx + Math.cos(h) * c.dz < 0 ? -1 : 1, l = lanes(e, d), o = l[l.length - 1] * d; return [c.x - c.dz * o, c.z + c.dx * o, Math.atan2(c.dx * d, c.dz * d)]; }
const bar = (p, t) => { $('loadb').style.width = p + '%'; $('loadt').textContent = t; return new Promise(r => setTimeout(r, 30)); };

// inmeyen dosyayı artan aralıklarla yeniden ister
const inat = async (f, n = 2) => { for (let k = 0; ; k++) { try { return await f(); } catch (e) { if (k >= n) throw e; await new Promise(r => setTimeout(r, Math.min(15000, 900 * 2 ** k))); } } };
// açılışta görünmeyen kişiler menü açıldıktan sonra arkadan iner; geldikçe yayalara, sürücülere ve polis arabalarına katılır
async function gerisi() {
  for (const k of ['m2', 'f3', 'polis', 'f4', 'm3', 'm5', 'f5', 'm4', 'f2']) try { await inat(() => loadHumans([k]), 12); } catch { /* bu kişi olmadan sürer */ }
  if (state === 'menu') { for (const p of [...G.peds]) if (!p.stay) p.remove(); Sim.boot(); }
}
// işlemcinin içindeki ekran kartları: oyun Düşük ayarda ve daha sade gölge kenarlarıyla başlar
const zayifKart = gl => { const x = gl.getExtension('WEBGL_debug_renderer_info'), ad = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); return /Intel(?!.*Arc)|Radeon(\(TM\))? (Graphics|Vega \d+ Graphics|R[2-7] Graphics)|SwiftShader|Basic Render|llvmpipe/i.test(ad); };
/* malzemenin programı arka planda derlenir, bitene kadar malzeme çizilmez. Beklenmeden çizilirse zayıf kartta tek bir program
   ekran kartı sürecini, yani bütün sekmeleri 3-4 saniye durdurabiliyor */
const cizilir = o => o.isMesh || o.isPoints || o.isLine || o.isSprite, bilinen = new WeakSet(), bakilan = new WeakSet();
const derle = o => renderer.compileAsync(o, cam, scene);
function yeniler() {
  for (const c of scene.children) { if (bakilan.has(c)) continue; bakilan.add(c); c.traverse(o => { if (!cizilir(o)) return; const M = [].concat(o.material).filter(m => m.visible && !bilinen.has(m)); if (!M.length) return; for (const m of M) { bilinen.add(m); m.visible = false; } derlenen++; derle(o).finally(() => { derlenen--; for (const m of M) m.visible = true; }); }); }
}
/* ekran kartı ısınması: malzemeler birer birer çizilir, her adımda kartın bitirmesi beklenir. Hepsi ilk karede birden derlenip yüklenince
   tarayıcının bütün sekmeleri birkaç saniye donuyordu */
async function isit() {
  const gl = renderer.getContext(), bas = performance.now(), L = [], tek = new Map(), al = o => { if (!cizilir(o)) return; const k = [].concat(o.material).map(m => m.id) + '|' + !!o.isInstancedMesh + !!o.isSkinnedMesh + !!o.castShadow; if (!tek.has(k)) tek.set(k, o); }; scene.traverseVisible(o => { if (cizilir(o)) L.push(o); al(o); }); scene.traverse(al); // önce görünenler, sonra birazdan görünecek olanlar
  const bekle = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), son = performance.now() + 2000; gl.flush(); do await new Promise(r => setTimeout(r, 8)); while (f && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() < son); if (f) gl.deleteSync(f); };
  for (const o of L) o.visible = false; let i = 0; renderer.setScissor(0, 0, 16, 16); renderer.setScissorTest(true); // yalnız derleme ve yükleme gerek, ekranı doldurmak değil
  try { draw(); await bekle(); const D = [...tek.values()], hazir = []; let k = 0, sure = true; const isci = async () => { while (sure && k < D.length) { const o = D[k++]; await derle(o); hazir.push(o); $('loadb').style.width = 94 + hazir.length / D.length * 3 + '%'; } };
    await Promise.race([Promise.all(Array.from({ length: 6 }, isci)), new Promise(r => setTimeout(r, 8000))]); sure = false; // yetişmeyenler oyun açıkken hazır oldukça belirir
    for (const o of [...hazir]) { if (performance.now() - bas > 12000) break; for (const m of [].concat(o.material)) bilinen.add(m); const c = o.frustumCulled, ust = []; for (let p = o; p; p = p.parent) if (!p.visible) { ust.push(p); p.visible = true; } o.frustumCulled = false; draw(); o.frustumCulled = c; for (const p of ust) p.visible = false; $('loadb').style.width = 97 + ++i / hazir.length * 2 + '%'; await bekle(); } } finally { renderer.setScissorTest(false); for (const o of L) o.visible = true; golge.sifirla(); }
  isindi = true; ort = ortmeKur(renderer, scene); draw(); await bekle();
}
async function boot() {
  const yazi = Promise.race([Promise.all([document.fonts.load('900 40px Archivo', 'ŞĞİ'), document.fonts.load('500 16px Archivo', 'ŞĞİ')]), new Promise(r => setTimeout(r, 2500))]).catch(() => { });
  await bar(6, 'Sahne kuruluyor');
  try { renderer = new T.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' }); } catch { $('loadt').textContent = 'Bu tarayıcıda WebGL açılamadı. Donanım hızlandırmayı aç ya da başka bir tarayıcı dene.'; return; }
  zayif = zayifKart(renderer.getContext()); if (zayif) { hafifGolge(); hafifIsik(); renderer.capabilities.getMaxAnisotropy = () => 4; }
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.14; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  scene = new T.Scene(); cam = new T.PerspectiveCamera(60, 1, .25, 2600);
  // dokular, ilk görünen kişiler ve harita birlikte iner; telefonda dokuların yarı boyu yeter
  const pay = [0, 0, 0], ilerle = (i, f) => { pay[i] = f; $('loadb').style.width = 6 + pay[0] * 14 + pay[1] * 22 + pay[2] * 16 + '%'; $('loadt').textContent = 'Ankara yükleniyor'; };
  try { await Promise.all([loadImages(['asfalt', 'asfalt_n', 'siva', 'beton', 'cim', 'cim_n', 'kabuk', 'kabuk_n', 'bulut'], f => ilerle(0, f), touch ? k => `tex/k/${k}.${k === 'bulut' ? 'jpg' : 'webp'}` : undefined), ...['surucu', 'm1', 'f1'].map((k, i, A) => inat(() => loadHumans([k])).then(() => ilerle(1, pay[1] + 1 / A.length))), inat(() => loadMap()).then(() => ilerle(2, 1)), yazi]); } catch { $('loadt').textContent = 'Dosyalar yüklenemedi. Bağlantını kontrol edip sayfayı yenile.'; return; }
  await bar(60, 'Cepheler ve malzemeler hazırlanıyor'); await W.build(scene); W.world.cam = cam; await bar(66, 'Güneş açılıyor'); sky = W.makeSky(scene, renderer); golge = golgeOnbellek(renderer, scene, sky.sun, () => W.golgeS); post = makePost(renderer); yagis = makeYagis(scene); for (const o of scene.children) o.layers.enable(1); probe = W.makeProbe(scene, renderer); if (touch || zayif) level = 0; mevsim(saved?.kis ? 1 : 0); applyQ();
  Sim.init(scene, cam); HOME = serit(511, 508, -.15); G.player = new Sim.Player(...HOME);
  M.init({ toast: H.toast }); await bar(68, 'Harita çiziliyor'); H.init(YERLER, isinla, isinEngel); Y.init(scene, m => H.toast(m, 4)); events(); resize(); await W.world.hazirla(HOME[0], HOME[1], 210, p => { $('loadb').style.width = 70 + Math.max(0, p) * 20 + '%'; $('loadt').textContent = p < 0 ? 'Bağlantı koptu, yeniden deneniyor' : 'Kızılay inşa ediliyor'; }); G.player.koy(...HOME); menuKam(); W.world.uzak.hepsi(cam.position.x, cam.position.z, cam.far); await bar(92, 'Trafik salınıyor'); Sim.boot(); sky.update(hour, 0, cam.position); await bar(94, 'Ekran kartı hazırlanıyor'); await isit(); isinKur(); await bar(100, 'Hazır');
  A.setMute(!!saved?.mute); $('load').hidden = true; $('menu').hidden = false; if (saved?.istat?.is || saved?.is || saved?.money) { $('play').textContent = 'Devam et'; $('fresh').hidden = false; } state = 'menu'; $('play').focus(); requestAnimationFrame(loop); gerisi();
}
// verilen yerin çevresini kurup bekler; bu sırada ekranda bilgi durur
async function yolla(x, z) { state = 'bekle'; $('semt').hidden = false; const t = $('semtt'); t.textContent = 'Semt hazırlanıyor'; await W.world.hazirla(x, z, 200, p => { t.textContent = p < 0 ? 'Bağlantı koptu, yeniden deneniyor' : `Semt hazırlanıyor: %${Math.round(p * 100)}`; }); $('semt').hidden = true; }
// menünün arkası: çekim aracının çevresinde yavaşça dönen kamera
function menuKam() { const P = G.player, a = P.h + 2.45 + t0 * .07, dar = innerWidth < innerHeight, r = dar ? 8.6 : 6.6, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r, yan = dar ? 0 : 1.9; cam.position.set(x, Math.max(W.land(x, z) + .5, P.y + 1.9 + Math.sin(t0 * .11) * .5), z); cam.lookAt(P.x + Math.cos(a) * -yan, P.y + (dar ? 2.3 : 1.45), P.z + Math.sin(a) * yan); cam.fov = 50; cam.updateProjectionMatrix(); }
/* ---------- ışınlanma ---------- */
let menuden = false;
function isinKur() {
  const hizli = () => { const q = QL[level]; sky.sun.shadow.camera.far = q.sf; cam.far = q.view; scene.fog.density = q.fog * (KAR.x ? 1.3 : 1); W.world.farD = q.far; renderer.toneMappingExposure = 1.14; };
  isin = makeIsin({ cam, derlenen: () => derlenen, ses: () => G.sfx('swing'), yazi: t => { $('semt').hidden = !t; if (t) $('semtt').textContent = t; },
    // h: kameranın yüksekliği. Tepeden bakarken sis incelir, gölge yere kadar uzanır; uzak görünümde yalnız 3. katman (sade şehir) çizilir
    gorunum(h, uzak, yay) { if (yay) { scene.fog.density = Math.min(QL[level].fog * (KAR.x ? 1.3 : 1), .2 / h); if (!uzakta) return; } uzakta = !!uzak; W.world.uzak.tam(uzakta); renderer.shadowMap.autoUpdate = !uzakta; cam.layers.set(uzakta ? 3 : 0); golge.sifirla(); if (h === null) return hizli(); W.world.farD = Math.max(QL[level].far, 480); scene.fog.density = Math.min(QL[level].fog, .2 / h); renderer.toneMappingExposure = uzakta ? .74 : 1.14; if (!uzakta) sky.sun.shadow.camera.far = h + 30; },
    oyuncu: dt => camera(dt), uzaklik: () => QL[level].view, hedef(v) { const P = G.player, c = P.car; v.set(P.x, c.y + 1.5, P.z); },
    // ekrandaki son görüntü üstte kalıp erir, altında yeni görünüm çizilir
    ert() { draw(); const e = $('ert'), c = renderer.domElement; e.width = c.width; e.height = c.height; e.getContext('2d').drawImage(c, 0, 0); e.getAnimations().forEach(a => a.cancel()); e.hidden = false; e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: 'ease-in-out' }).onfinish = () => { e.hidden = true; e.width = e.height = 1; }; },
    isit() { renderer.setScissor(0, 0, 16, 16); renderer.setScissorTest(true); try { draw(); } finally { renderer.setScissorTest(false); } } });
}
const isinEngel = () => S.is ? 'Önce elindeki işi bitir' : G.player.car.bozuk || G.player.car.sink ? 'Şu an ışınlanamazsın' : '';
function isinla(y) {
  const P = G.player, c = P.car; if (isinEngel() || state !== 'pause') return; pause(false); birak(); K.clear(); c.vx = c.vz = c.av = 0; state = 'isin'; $('hud').hidden = $('touch').hidden = true;
  isin.basla({ ad: y.ad, cik: { x: P.x, z: P.z, h: yaw }, in: inisYeri(y, true), yer: () => inisYeri(y, true),
    tasi(q) { P.koy(q.x, q.z, q.h); c.pitch = c.roll = 0; yaw = q.h; pitch = .16; idle = 9; camB = null; Sim.boot(); for (const o of [...G.cars]) if (o !== c && hyp(o.x - q.x, o.z - q.z) < 11) o.remove(); Sim.step(.02, NOI); },
    bitti() { state = 'play'; camera(0); $('hud').hidden = false; $('touch').hidden = !touch; lock(); H.toast(y.ad, 4); save(); } });
}
let basladi = false;
// ziyaret sayacı olayı; sayaç yüklenmediyse sessizce geçilir
const say = (yol, ad) => { try { window.goatcounter?.count?.({ path: 'ankageo-' + yol, title: ad, event: true }); } catch { /* oyun sürer */ } };
// bu tarayıcıda ilk kez oynayan: yalnız "sayıldı" işareti tutulur, kimlik üretilmez. Sayaç yüklenmediyse ya da işaret saklanamıyorsa sayılmaz
const yeniOyuncu = () => { try { const k = 'ankageo-sayildi'; if (!window.goatcounter?.count || localStorage.getItem(k)) return; localStorage.setItem(k, '1'); if (localStorage.getItem(k)) say('yeni-oyuncu', 'Ankageo: yeni oyuncu'); } catch { /* oyun sürer */ } };
// oynama süresi: Oyna'dan sonra, duraklatılmamış ve sekme öndeyken geçen süre; her eşik bir kez bildirilir
let oynanan = 0; const ESIK = [1, 5, 15, 30, 60, 120], sureSay = s => { if (!basladi || state === 'pause' || state === 'bekle' || document.hidden) return; oynanan += Math.min(s, 1); if (oynanan >= ESIK[0] * 60) { const d = ESIK.shift(); say(d + 'dk', `Ankageo: ${d} dakika oynadı`); } };
async function begin(cont) {
  if (basladi) return; basladi = true; say('oyna', 'Ankageo: Oyna’ya bastı'); yeniOyuncu(); A.start();
  const P = G.player; M.birak(); $('toast').hidden = true; if (cont && saved) { G.money = saved.money || 0; Object.assign(S.istat, saved.istat || {}); S.ilk = saved.ilk !== false; A.radio.i = saved.radio || 0; A.setMute(!!saved.mute); if (saved.gfx != null) { level = saved.gfx; manualQ = true; applyQ(); } if (saved.isaret && inMap(...saved.isaret)) Y.yol.hedef = { x: saved.isaret[0], z: saved.isaret[1] };
    if (saved.x != null && inMap(saved.x, saved.z, 3)) { await yolla(saved.x, saved.z); P.koy(...serit(saved.x, saved.z, saved.h)); P.car.hp = clamp(saved.hp || 100, 20, 100); Sim.boot(); } if (saved.is) M.yukle(saved.is); }
  else { G.money = 0; P.koy(...HOME); P.onar(); }
  $('mute').textContent = A.muted ? 'Sesi aç' : 'Sesi kapat'; $('menu').hidden = true; yaw = P.h; pitch = .16; idle = 9; lock();
  for (const o of [...G.cars]) { const x = o.x - P.x, z = o.z - P.z, b = -(x * Math.sin(P.h) + z * Math.cos(P.h)); if (b > 0 && b < 45 && Math.abs(x * Math.cos(P.h) - z * Math.sin(P.h)) < 2.5) o.remove(); } // menü açıkken aracın arkasında biriken kuyruk kalkar
  if (ACILIS_INISI && !matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(r => { state = 'isin'; menuden = true; isin.basla({ ad: 'Ankara', in: { x: P.x, z: P.z, h: yaw }, bitti() { state = 'play'; menuden = false; camera(0); r(); } }); });
  state = 'play'; $('hud').hidden = false; $('touch').hidden = !touch; H.toast(S.is ? 'Yarım kalan işin seni bekliyor.' : S.ilk ? 'Renkli ışığın içinde durup iş al. En yakın kurum mini haritada görünüyor.' : 'Tekrar hoş geldin. Yeni iş için bir kuruma git ya da telefonu kullan.', 8);
}
function pause(v) { if (v && state === 'play') { state = 'pause'; birak(); $('pause').hidden = false; $('giveup').hidden = !S.is; $('istat').textContent = `${S.istat.is} iş, ${S.istat.km.toFixed(1).replace('.', ',')} km çekim, ${S.istat.pano.toLocaleString('tr-TR')} panorama`; showQ(); fitMap(); H.acBig(); save(); document.exitPointerLock?.(); } else if (!v && state === 'pause') { state = 'play'; $('pause').hidden = true; A.start(); lock(); } }
function fitMap() { const c = $('bigmap'), r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio); if (r.width) { c.width = r.width * d; c.height = r.height * d; } }
function lock() { if (touch || locked) return; try { const p = $('c').requestPointerLock?.(); p?.catch?.(() => { noLock = true; }); } catch { noLock = true; } }
// grafik kademeleri: gölge haritası ve menzili, ayrıntı uzaklıkları, sis, çözünürlük (en çok, çarpan), trafik, yaya, oturan
const QL = [
  { n: 'Düşük', d: 'En akıcı oyun. Çözünürlük düşük, gölgeler yalnız yakında, uzak sisli, sokaklar tenha.', sm: 1024, sf: 42, lod: 40, far: 300, tile: 220, ince: 90, view: 560, fog: .0036, px: [1, .75], car: 9, ped: 13, sit: 5 },
  { n: 'Orta', d: 'Dengeli. Net görüntü, bütün gölgeler ve uzaktaki mahalleler var.', sm: 1536, sf: 170, lod: 62, far: 480, tile: 280, ince: 150, view: 1100, fog: .0017, px: [1.5, 1], car: 18, ped: 26, sit: 16 },
  { n: 'Yüksek', d: 'En güzel görüntü. Uzak tepeler, arabalarda canlı yansıma, sallanan çimen, ışık huzmeleri, duvardan duvara seken ışık, yumuşak gölgeler ve daha kalabalık sokaklar. Güçlü ekran kartı ister.', sm: 3072, sf: 270, lod: 150, far: 1200, tile: 480, ince: 400, view: 2600, fog: .00098, px: [2, 1], car: 26, ped: 42, sit: 26 }], fpsA = [0, 0, 0];
function applyQ() {
  const q = QL[level], s = sky.sun.shadow, w = W.world, k = touch ? .6 : 1; if (s.mapSize.x !== q.sm) { s.mapSize.set(q.sm, q.sm); s.map?.dispose(); s.map = null; } s.camera.far = q.sf; s.radius = zayif && level > 1 ? .8 : 1.6; w.lodD = q.lod; w.farD = q.far; w.tileR = q.tile; w.inceD = q.ince; w.inceSh = level > 1; sky.sade(level === 0); golge.sifirla();
  w.kademe(); cam.far = q.view; if (scene.fog) scene.fog.density = q.fog * (KAR.x ? 1.3 : 1); G.traffic = Math.round(q.car * k); G.crowd = Math.round(q.ped * k); G.sitMax = Math.round(q.sit * k); qual = 1; sureK = 0; kareler.length = 0; resize(); showQ();
}
// yaz ya da kış: kar bütün malzemelerde tek uniformla açılır, gök, ışık ve ağaç dalları değişir
function mevsim(v) { KAR.x = v; document.body.classList.toggle('kis', !!v); W.world.kisAgac(v); sky.kis(v); golge?.sifirla(); if (scene.fog) scene.fog.density = QL[level].fog * (v ? 1.3 : 1); }
function showQ() { document.querySelectorAll('#mevsim button').forEach((b, i) => b.setAttribute('aria-pressed', i === KAR.x)); document.querySelectorAll('#gfx button').forEach((b, i) => b.setAttribute('aria-pressed', i === level)); $('gfxd').textContent = QL[level].d; $('gfxf').textContent = fpsA[level] ? `Bu ayarda ölçülen akıcılık: saniyede ${Math.round(fpsA[level])} kare` : 'Akıcılığı görmek için bu ayarla biraz oyna'; if (state === 'pause') { W.world.update(G.time, 0, sky.night); sky.update(hour, G.time, sky.sky.position); draw(); const c = $('gfxp'); c.getContext('2d').drawImage(renderer.domElement, 0, 0, c.width, c.height); } }
/* Düşük ve Orta: sahne kenar yumuşatmalı ara hedefe çizilip ekrana kopyalanır. Tuvalin kendisi yumuşatılmaz:
   Yüksek'in kendi hedefi zaten yumuşatılmış, ikinci kez yumuşatmak boşa giderdi. isXRRenderTarget: renkler ekrana çizilir gibi işlensin */
let duz = null, keskin = null;
function duzCiz() {
  const w = renderer.domElement.width, h = renderer.domElement.height, gl = renderer.getContext(); if (!duz) { duz = new T.WebGLRenderTarget(w, h, { samples: 4, resolveDepthBuffer: false }); duz.isXRRenderTarget = true; duz.texture.colorSpace = T.SRGBColorSpace; duz.texture.internalFormat = 'RGBA8'; } duz.setSize(w, h); duz.scissorTest = renderer.getScissorTest(); if (duz.scissorTest) renderer.getScissor(duz.scissor);
  renderer.setRenderTarget(duz); renderer.render(scene, cam); renderer.setRenderTarget(null);
  if (zayif && renderer.getPixelRatio() < devicePixelRatio - .02 && !duz.scissorTest) { keskin ||= keskinKur(renderer); return keskin(duz.texture, level ? .12 : .17); }
  const f = renderer.properties.get(duz).__webglFramebuffer; renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, f); gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
}
let isindi = false, ort = null; function draw() { if (isindi) yeniler(); const F = G.player.car; const c = cam.position; yagis(cam, G.time, level, renderer.domElement.height, !!KAR.x && !W.altta(c.x, c.z, c.y)); if (level === 2) grass ||= makeGrass(renderer, scene); probe(tmpV.set(F.x, F.y + 1.1, F.z), level === 2); grass?.(F, cam, W.world.wind.value, level === 2 && !KAR.x && !uzakta); if (!uzakta) ort?.(cam); if (level < 2) { duzCiz(); } else post.render(scene, cam, { ao: level === 2, shafts: !KAR.x, exp: renderer.toneMappingExposure, sun: sky.dir, night: sky.night, time: G.time }); }
// zayıf kartta Orta ekranın kendi noktasıyla, Düşük onun yüzde 72'siyle çizilir; aradaki yumuşama keskinleştirmeyle kapanır
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, (zayif && level === 1 ? 1 : QL[level].px[0]) * (touch && !level ? 1.6 : 1)) * (zayif && !level ? .72 : QL[level].px[1]) * qual); renderer.setSize(w, h, false); post.size(renderer.domElement.width, renderer.domElement.height); cam.aspect = w / h; cam.updateProjectionMatrix(); if (G.points) G.points.material.uniforms.k.value = renderer.domElement.height * .9; if (state === 'pause') { fitMap(); H.drawBig(); } }

function act(code) {
  if (state !== 'play') return; if (code === 'KeyE' && S.teklif && !S.is) panel(S.teklif); if (code === 'KeyT') { if (S.is) H.toast('Önce elindeki işi bitir'); else if (G.player.car.speed > 3) H.toast('Telefona bakmak için dur'); else panel(null); } if (code === 'KeyF') onar(); if (code === 'KeyH') A.honk(); if (code === 'KeyC') zoom = (zoom + 1) % 3; if (code === 'KeyR') A.radio.i = (A.radio.i + 1) % 4;
}
let HOME = [0, 0, 0], isler = [];
const bedel = () => Math.round((100 - G.player.car.hp) * 6 / 10) * 10;
function onar() { const c = G.player.car, b = bedel(); if (c.hp > 95 || c.bozuk) return; if (c.speed > 1) return H.toast('Onarım için dur'); if (G.money < b) return H.toast(`Onarım ${H.lira(b)}, paran yetmiyor`); G.money -= b; G.player.onar(); G.sfx('spray'); H.toast(`Araç onarıldı: −${H.lira(b)}`); save(); }
const el = (t, c, m) => { const e = document.createElement(t); if (c) e.className = c; if (m != null) e.textContent = m; return e; }, mt = v => v > 950 ? (v / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(v / 10) * 10 + ' m';
// iş seçme ekranı: kurumun önünde ya da telefonda
function panel(k) {
  state = 'isler'; birak(); K.clear(); document.exitPointerLock?.(); isler = M.teklifler(k); $('isb').textContent = k ? k.ad : 'Telefonla iş'; $('isn').textContent = !isler.length ? 'Yakında çekilecek yol kalmadı, başka bir kurumu dene.' : k ? 'Bir iş seç. Hepsi buraya yakın.' : 'Bu kurumların binası haritada yok, işi telefonla veriyorlar. Ücret kurumdan alınan işe göre biraz düşük.';
  $('isl').replaceChildren(...isler.map((j, i) => { const b = el('button', 'is'), c = el('canvas'); c.width = 460; c.height = 260; const y = el('div'); y.append(el('strong', '', j.ad)); if (!k) y.append(el('span', 'kr', j.kurum)); y.append(el('span', 'nt', j.not), el('span', 'dt', `${mt(j.L)} yol, ${mt(j.uzak)} uzakta, en çok ${j.lim} km/sa`), el('b', '', H.lira(j.ucret))); b.append(c, y); b.onclick = () => sec(i); H.onizle(c, j); return b; })); $('isler').hidden = false; $('isl').firstChild?.focus({ preventScroll: true });
}
function sec(i) { const j = isler[i]; if (!j) return; panelKapat(); Y.yol.hedef = null; M.basla(j); H.banner(j.ad, `${j.kurum}, ${H.lira(j.ucret)}`, 'go'); G.sfx('go'); if (S.ilk) H.toast(`Mavi çizgiyi izle. Sarı yolların üstünden ${j.lim} km/sa altında geç, geçtiğin yer yeşile döner.`, 11); }
function panelKapat() { $('isler').hidden = true; state = 'play'; lock(); }
function sonuc({ j, ek, top }) { say('is-tamamlandi', 'Ankageo: iş tamamlandı'); state = 'sonuc'; birak(); K.clear(); document.exitPointerLock?.(); $('soa').textContent = j.ad; $('sok').textContent = `${j.kurum} teslim aldı: ${mt(j.L)} yol, ${j.pano.toLocaleString('tr-TR')} panorama.`; const L = [['İş ücreti', '', H.lira(j.ucret), true], ...ek.map(e => [e.ad, e.d, e.ok ? '+' + H.lira(e.tl) : 'prim yok', e.ok])]; $('sol').replaceChildren(...L.map(([a, d, t, ok]) => { const r = el('div', ok ? '' : 'yok'), n = el('span', '', a); if (d) n.append(el('small', '', d)); r.append(n, el('b', '', t)); return r; })); $('sot').textContent = H.lira(top); $('sonuc').hidden = false; $('sox').focus(); }
function sonucKapat() { $('sonuc').hidden = true; state = 'play'; lock(); }
// üstte açılan pencereler: lisanslar ve tuşlar
let acik = null, acan = null;
function pencere(id, b) { if (acik) $(acik).hidden = true; acik = id; if (id) { acan = b; $(id).hidden = false; $(id).scrollTop = 0; $(id).querySelector('.big').focus(); } else acan?.focus(); }
function events() {
  addEventListener('resize', resize); const game = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Tab']);
  addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (acik) { if (e.code === 'Escape') pencere(null); return; } if (state === 'play' && game.has(e.code)) e.preventDefault(); if (e.repeat) return; if (state === 'isler') { if (e.code === 'Escape') panelKapat(); else if (/^Digit[1-3]$/.test(e.code)) sec(e.code[5] - 1); return; } if (state === 'sonuc') { if (e.code === 'Escape') sonucKapat(); return; } if (e.code === 'KeyP' || e.code === 'KeyM' || e.code === 'Escape') { pause(state === 'play'); return; } if (state === 'pause') { if (e.key === '+' || e.key === '=') H.zoom(1.6); if (e.key === '-') H.zoom(1 / 1.6); } if (state !== 'play') return; K.add(e.code); act(e.code); });
  addEventListener('keyup', e => K.delete(e.code)); addEventListener('blur', () => { K.clear(); pause(true); }); document.addEventListener('visibilitychange', () => { A.sus(document.hidden); if (document.hidden) pause(true); });
  // tarayıcı sesi ilk dokunuştan önce açtırmaz
  for (const n of ['pointerup', 'keyup']) addEventListener(n, () => { if (state !== 'play') A.start(); });
  document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === $('c'); if (locked && !l && state === 'play') pause(true); locked = l; if (l) noLock = false; }); document.addEventListener('pointerlockerror', () => { noLock = true; });
  const c = $('c'); c.addEventListener('mousedown', e => { if (state !== 'play') return; if (!locked && !noLock) lock(); }); $('isx').onclick = panelKapat; $('sox').onclick = sonucKapat; addEventListener('mousemove', e => { if (state !== 'play' || touch || !(locked || noLock)) return; look(e.movementX * .0024, e.movementY * .0021); }); c.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('wheel', e => { if (state === 'play') camD = clamp(camD + Math.sign(e.deltaY) * .5, 4.2, 12); }, { passive: true });
  $('play').onclick = () => begin(!!saved); $('fresh').onclick = () => { saved = null; begin(false); }; $('resume').onclick = () => pause(false); $('giveup').onclick = () => { M.birak(); pause(false); }; $('cek').onclick = () => { ogrendi('cek'); const P = G.player; if (P.car.speed > 2) { pause(false); return H.toast('Önce dur, sonra aracı yola çek'); } P.koy(...serit(P.x, P.z, P.h)); yaw = P.h; pause(false); H.toast('Araç en yakın yola çekildi'); }; $('mute').onclick = e => { A.setMute(!A.muted); e.target.textContent = A.muted ? 'Sesi aç' : 'Sesi kapat'; save(); }; document.querySelectorAll('#gfx button').forEach((b, i) => b.onclick = () => { level = i; manualQ = true; applyQ(); save(); }); document.querySelectorAll('#mevsim button').forEach((b, i) => b.onclick = () => { mevsim(i); showQ(); save(); }); for (const b of document.querySelectorAll('.lis')) b.onclick = () => pencere('lisans', b); $('tusb').onclick = () => pencere('tuslar', $('tusb')); $('tusl').append(document.querySelector('#menu .keys').cloneNode(true)); for (const i of ['lisx', 'tusx']) $(i).onclick = () => pencere(null);
  // dokunmatik
  const j = $('joy'), kn = $('knob'); let jid = null; const jm = e => { const r = j.getBoundingClientRect(), dx = (e.clientX - r.left - r.width / 2) / (r.width / 2), dy = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, hyp(dx, dy)); tc.x = dx / l; tc.y = dy / l; kn.style.transform = `translate(${tc.x * 36}px,${tc.y * 36}px)`; }; j.addEventListener('pointerdown', e => { jid = e.pointerId; j.setPointerCapture(jid); jm(e); }); j.addEventListener('pointermove', e => { if (e.pointerId === jid) jm(e); }); for (const n of ['pointerup', 'pointercancel']) j.addEventListener(n, () => { jid = null; tc.x = tc.y = 0; kn.style.transform = ''; });
  let lid = null, lx, ly; c.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; lid = e.pointerId; lx = e.clientX; ly = e.clientY; }); c.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; look((e.clientX - lx) * .006, (e.clientY - ly) * .005); if (state === 'play' && hyp(e.clientX - lx, e.clientY - ly) > 3) ogrendi('bak'); lx = e.clientX; ly = e.clientY; }); c.addEventListener('pointerup', () => { lid = null; });
  for (const [id, dn, up] of [['tgas', () => tc.thr = 1, () => tc.thr = 0], ['tbrk', () => tc.thr = -1, () => tc.thr = 0], ['thb', () => tc.hb = true, () => tc.hb = false], ['hint', () => touch && act(oneri)], ['tpause', () => pause(true)], ['mini', () => pause(true)], ['ttel', () => act('KeyT')], ['tfix', () => act('KeyF')], ['thorn', () => act('KeyH')]]) { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); dn(); }); if (up) for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, up); b.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); } // parmak kalkınca oluşan tıklama yeni açılan ekrandaki düğmeye gitmesin
  G.on('save', save); G.on('bitti', sonuc); G.on('bozuldu', () => { birak(); state = 'over'; endT = 3.5; $('over').hidden = false; });
}
// telefon düğmeleri: yalnız o an işe yarayanlar görünür. İş alma ve onarım, ekrandaki öneriye dokununca olur
let dk = '', oneri = ''; const birak = () => { tc.thr = 0; tc.hb = false; };
function dugmeler() { const c = G.player.car, k = [!S.is, !!S.teklif && c.speed < 1 && c.hp < 90 && !c.bozuk].join(); if (k === dk) return; dk = k; $('ttel').hidden = !!S.is; $('tfix').hidden = !k.endsWith('true'); }
// kısa ipuçları: yalnız kendiliğinden anlaşılmayanlar, gerektiği anda ve bir kez; oyuncu zaten yaptıysa hiç çıkmaz
const IPK = 'ankageo-ipucu', gordu = new Set(); try { for (const k of JSON.parse(localStorage.getItem(IPK)) || []) gordu.add(k); } catch { /* ipuçları yeniden çıkar */ }
let gezT = 0, takT = 0; const ogrendi = k => { if (gordu.has(k)) return; gordu.add(k); try { localStorage.setItem(IPK, JSON.stringify([...gordu])); } catch { /* oyun sürer */ } };
const ipucu = (k, t) => { if (gordu.has(k) || !$('toast').hidden) return; ogrendi(k); H.toast(t, 6); };
function ipuclari(dt) {
  const c = G.player.car; if (c.bozuk) return; takT = I.thr && c.speed < .6 ? takT + dt : 0; if (takT > 3) ipucu('cek', `Sıkıştıysan ${touch ? '“Harita” düğmesine dokun' : 'M’ye bas'}, “Aracı yola çek”i seç.`);
  if (c.hp < 50 && c.speed > 2) ipucu('onar', touch ? 'Araç hasarlı. Onarmak için dur, çıkan düğmeye dokun.' : 'Araç hasarlı. Onarmak için dur ve F’ye bas.');
  if (touch && (gezT += dt) > 9) ipucu('bak', 'Etrafa bakmak için ekranın boş yerinde parmağını kaydır.');
}
function look(x, y) { yaw -= x; pitch = clamp(pitch + y, -.75, 1.2); idle = 0; }
async function cekici() { // araç yolda kaldı: çekici en yakın yola bırakır, onarılır, iş sürer
  const P = G.player, b = Math.min(600, Math.round(G.money * .15 / 10) * 10); G.money -= b; P.onar(); P.koy(...serit(P.x, P.z, P.h)); if (S.is) { S.is.hasar += 100; S.is.hp = 100; } yaw = P.h; pitch = .16; if (!W.world.hazir(P.x, P.z)) await yolla(P.x, P.z); state = 'play'; $('over').hidden = true; H.toast(`Araç onarıldı: −${H.lira(b)}` + (S.is ? '. İşine kaldığın yerden devam et.' : ''), 6); save();
}
function input() {
  const k = c => K.has(c) ? 1 : 0; I.thr = clamp((k('KeyW') || k('ArrowUp')) - (k('KeyS') || k('ArrowDown')) + (tc.thr || (Math.abs(tc.y) > .6 && Math.abs(tc.y) > Math.abs(tc.x) * 1.3 ? -Math.sign(tc.y) : 0)), -1, 1); I.steer = clamp((k('KeyD') || k('ArrowRight')) - (k('KeyA') || k('ArrowLeft')) + Math.sign(tc.x) * tc.x * tc.x, -1, 1); I.jump = !!k('Space') || tc.hb; G.yaw = yaw; G.pitch = pitch;
}
function camera(dt) {
  const P = G.player, c = P.car, v = c.speed; idle += dt; const D = [1, 1.5, .74][zoom]; if (idle > 1.1 && v > 2) { const want = c.vf < -2 ? c.h + PI : Math.atan2(c.vx, c.vz); yaw += angDiff(want - yaw) * (1 - Math.exp(-3.2 * dt)); pitch = damp(pitch, .2, 2, dt); }
  let d = (camD + 1.2 + v * .045) * D; const ty = c.y + 1.75; cam.fov = damp(cam.fov, 60 + clamp(v / 50) * 17, 4, dt); cam.updateProjectionMatrix();
  const s = Math.sin(yaw), k = Math.cos(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), tx = P.x, tz = P.z, f = W.blocked(tx, tz, tx - s * cp * (d + .5), tz - k * cp * (d + .5), ty + sp * d * .5); { const w = f ? Math.max(.9, d * f - .5) : d; camB = camB == null ? w : w < camB ? damp(camB, w, 16, dt) : Math.min(w, damp(camB, w, 3.5, dt)); d = Math.min(d, camB); }
  let x = tx - s * cp * d, z = tz - k * cp * d; { const h = W.hit(x, z, .5, ty + sp * d); if (h && !h.o.c) { x += h.nx * h.d; z += h.nz * h.d; } } const un = altAt(x, z), dip = un && P.y < W.land(x, z) - .8, g = dip ? un.y + .35 : W.ground(x, z, P.y + 1) + .35; let y = Math.max(g, ty + sp * d); if (dip && un.c) y = Math.min(y, W.land(x, z) - 1.35); cam.position.set(x, y, z); const q = G.shake * G.shake * .7; cam.position.x += (Math.random() - .5) * q; cam.position.y += (Math.random() - .5) * q; cam.lookAt(x + s * 40 * cp, Math.min(y, ty + sp * d) - sp * 40 + 1.2, z + k * 40 * cp);
}
let camB = null; let last = 0, hudT = 0, sv = 0;
function hint() { const c = G.player.car, key = (k, t) => { oneri = 'Key' + k; return touch ? t : `${k}  ${t}`; }; oneri = ''; if (state !== 'play') return ''; if (S.teklif) return key('E', `İş al: ${S.teklif.ad}`); if (c.speed < 1 && c.hp < 90 && !c.bozuk) return key('F', `Aracı onar: ${H.lira(bedel())}`); if (!touch && !S.is && c.speed < 1 && !S.ilk) return key('T', 'Telefonla iş al'); return ''; }
function frame(dt) {
  if (state === 'menu') { t0 += dt; menuKam(); Sim.step(dt, NOI); }
  else if (state === 'isin') { const yer = !uzakta; if (!isin.step(dt) && state === 'isin') { if (menuden) { t0 += dt; menuKam(); } else camera(dt); } if (yer && !uzakta) Sim.step(dt, NOI); H.step(dt, ''); }
  else if (state === 'play' && !W.world.hazir(G.player.x, G.player.z)) { yolla(G.player.x, G.player.z).then(() => { state = 'play'; }); return; }
  else if (state === 'play' || state === 'over') { input(); dayT += dt; const sub = Math.ceil(dt / .024); for (let i = 0; i < sub; i++) { Sim.step(dt / sub, state === 'play' ? I : NOI); if (S.is) M.gec(); } G.dt = dt; M.step(dt); Y.step(); camera(dt); if (state === 'over') { endT -= dt; if (endT < 0 && state === 'over') { state = 'bekle'; cekici(); } } H.step(dt, hint()); if (touch) dugmeler(); if (state === 'play') ipuclari(dt); hudT += dt; if (hudT > .05) { hudT = 0; H.drawMini(yaw); } sv += dt; if (sv > 15) { sv = 0; save(); } }
  W.tickLights(dt); G.night = sky.night; hour = fixH ?? 13 + 2.7 * Math.sin(1.25 + dayT * .0045); W.world.update(G.time, dt, sky.night); { const F = [{ x: G.player.x, z: G.player.z, r: 9 }]; for (const c of G.cars) if (Math.abs(c.vf) > 1) F.push({ x: c.x, z: c.z, r: 6 }); W.world.birds?.(dt, G.time, G.player, F); } sky.update(hour, G.time, state === 'menu' || state === 'isin' ? cam.position : new T.Vector3(G.player.x + Math.sin(yaw) * 28, G.player.y, G.player.z + Math.cos(yaw) * 28));
  A.step(dt, state === 'isin' ? 'play' : state);
}
const tmpV = new T.Vector3(); const NOI = { thr: 0, steer: 0 };
/* Akıcılık denetimi: son iki saniyenin ortanca kare süresine bakar, bu yüzden tek tük duraklama (parça yüklenmesi, sekme değişimi) ayarı düşürmez.
   Hızlı ekranlarda hedef 70 kare, 60 Hz ekranda 60. Önce çözünürlük biraz, çok yavaşsa kademe iner */
const kareler = []; let sureK = 0, enKisa = 1, denendi = false; // sureK: son değişiklikten beri geçen süre
function denetle(raw) {
  if (raw > .2) return; sureK += raw; if (sureK < 2) { kareler.length = 0; return; } kareler.push(raw); if (kareler.length < 30 || kareler.reduce((a, b) => a + b, 0) < 2) return;
  kareler.sort((a, b) => a - b); const m = kareler[kareler.length >> 1]; enKisa = Math.min(enKisa, kareler[kareler.length >> 3]); fpsA[level] = kareler.length / kareler.reduce((a, b) => a + b, 0); kareler.length = 0;
  const hizli = enKisa < .0125, agir = hizli ? .0156 : .0185, olc = v => { qual = v; sureK = 0; resize(); };
  if (m > .027 && !manualQ && level > 0) { level--; applyQ(); } else if (m > agir && qual > (m > .027 ? manualQ ? .75 : .55 : .8) && !(manualQ && level === 2)) { denendi ||= qual < 1; olc(Math.max(.55, qual - .1)); }
  else if (m < (hizli ? .0095 : .0172) && qual < 1 && !touch && !denendi && sureK > 15) { denendi = true; olc(Math.min(1, qual + .1)); }
}
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; sureSay(raw); if (state === 'pause' || state === 'isler' || state === 'sonuc' || state === 'bekle' || window.__manual) { if (state !== 'play') A.step(raw, state); return; } const dt = clamp(raw, .001, .06); frame(dt); draw();
  if (state !== 'isin') denetle(raw); else sureK = 0;
}
window.__game = { ORT, isinla, YERLER, get isin() { return isin; }, get uzakta() { return uzakta; }, G, S, M, W, Sim, H, Y, get cam() { return cam; }, set hour(v) { fixH = v; }, get hour() { return hour; }, set yaw(v) { yaw = v; idle = 0; }, set pitch(v) { pitch = v; }, get state() { return state; }, get golge() { return golge; }, get zayif() { return zayif; }, get qual() { return qual; }, frame, draw, set level(v) { level = v; applyQ(); }, info: () => renderer.info.render, I, K, act, panel, sec, serit };
boot();
