// Çekim aracının üst donanımı: tavan rayları, 360 derece kamera direği, iki lazer tarayıcı, uydu antenleri, kablo ve ankageo yazıları
import { T, Geo, mat4, PI, tex } from './util.js';
import { kar } from './kis.js';

export const TURUNCU = '#ff5a1f';
/* ankageo yazısı: köşeli tek kalınlıkta çizgiler; harf kutusu 0..1 */
const HARF = { a: [[[0, 0], [.8, 0], [.8, 1], [0, 1], [0, .5], [.8, .5]]], n: [[[0, 1], [0, 0], [.8, 0], [.8, 1]]], k: [[[0, 0], [0, 1]], [[.8, 0], [.62, 0], [.12, .5], [.62, 1], [.8, 1]]], G: [[[.85, 0], [0, 0], [0, 1], [.85, 1], [.85, .5], [.42, .5]]], e: [[[.8, 1], [0, 1], [0, 0], [.8, 0], [.8, .5], [0, .5]]], o: [[[0, 0], [.85, 0], [.85, 1], [0, 1], [0, 0], [.4, 0]]] };
export function yazi(g, x, y, w, h, renk = TURUNCU, egim = .12) {
  const A = [...'ankaGeo'], ar = .34, top = A.reduce((s, c) => s + (/[Go]/.test(c) ? .85 : .8), 0) + ar * 6, lw = h * .2, sx = (w - lw - egim * h) / top, sy = h - lw; let u = 0; g.save(); g.lineWidth = lw; g.strokeStyle = renk; g.lineJoin = 'round'; g.lineCap = 'butt';
  for (const c of A) { for (const L of HARF[c]) { g.beginPath(); L.forEach(([a, b], i) => { const Y = y + lw / 2 + b * sy, X = x + lw / 2 + (u + a) * sx + (1 - b) * egim * h; g[i ? 'lineTo' : 'moveTo'](X, Y); }); g.stroke(); } u += (/[Go]/.test(c) ? .85 : .8) + ar; } g.restore();
}
const S = {}; const logo = (renk, zemin) => S[renk + zemin] ||= kar(new T.MeshStandardMaterial({ roughness: .45, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: T.DoubleSide, map: tex(1024, 224, (g, w, h) => { if (zemin) { g.fillStyle = zemin; g.fillRect(0, 0, w, h); } yazi(g, 40, 38, w - 80, h - 76, renk); }, { repeat: false }) }), 1);
const plaka = () => S.plaka ||= kar(new T.MeshStandardMaterial({ roughness: .4, polygonOffset: true, polygonOffsetFactor: -2, map: tex(512, 112, (g, w, h) => { g.fillStyle = '#f2f2ef'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b46a8'; g.fillRect(0, 0, 50, h); g.fillStyle = '#fff'; g.font = '800 30px Archivo, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('TR', 25, 94); g.fillStyle = '#111'; g.font = '800 88px Archivo, Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('00 GEO 360', 282, 60, 430); }, { repeat: false }) }), 1);

// gövdenin üstüne oturan yazı: ızgara noktaları ağa ışın atılarak yapıştırılır
function yapistir(mesh, o, d, u, v, w, h, nx, ny) {
  const R = new T.Raycaster(), P = [], N = [], U = [], I = [], D = new T.Vector3(...d), q = new T.Vector3(); let son = null;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = (i / nx - .5) * w, b = (j / ny - .5) * h; q.set(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b); R.set(q.clone().addScaledVector(D, -3), D); const k = R.intersectObject(mesh)[0]; if (k) son = k.distance; q.addScaledVector(D, (son ?? 3) - 3 - .007); P.push(q.x, q.y, q.z); N.push(-d[0], -d[1], -d[2]); U.push(i / nx, j / ny); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; I.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

function donanim() {
  const g = new Geo(), AL = '#b9bec2', KO = '#15171a', GR = '#3b4046', C = (r0, r1, h, n = 16) => new T.CylinderGeometry(r1, r0, h, n), ray = 1.86, z0 = -1.5;
  // alüminyum raylar ve ayaklar
  for (const q of [-1, 1]) { g.cbox(q * .56, ray, -.68, .045, .045, 2.42, AL); g.cbox(q * .56, ray + .024, -.68, .014, .004, 2.42, '#5d6266'); g.cbox(q * .584, ray, -.68, .003, .012, 2.42, '#5d6266'); for (const z of [.42, -.62, -1.72]) g.cbox(q * .56, ray - .075, z, .06, .12, .1, KO); }
  for (const z of [-1.12, -1.86]) { g.cbox(0, ray + .045, z, 1.56, .045, .045, AL); g.cbox(0, ray + .045, z - .024, 1.56, .012, .003, '#5d6266'); } g.cbox(0, ray + .03, z0, .62, .02, .7, '#2a2d31');
  // gövde kutusu, direk
  const tb = ray + .04; g.loft([[z0 - .23, tb, tb + .22, .23, .21], [z0 + .1, tb, tb + .25, .23, .21], [z0 + .24, tb, tb + .12, .23, .21]], GR); g.cbox(0, tb + .1, z0 - .245, .28, .05, .03, '#8d9398'); g.cbox(0, tb + .12, z0 + .22, .2, .04, .06, '#8d9398');
  const dy = tb + .25; g.add(C(.085, .06, .1), mat4(0, dy + .04, z0), KO); g.add(C(.048, .044, .62), mat4(0, dy + .33, z0), '#23272b'); for (const a of [0, PI / 2]) g.add(new T.BoxGeometry(.2, .12, .02), mat4(0, dy + .05, z0, 0, a, 0), KO);
  // 360 derece kamera başlığı: altı mercek
  const ky = dy + .76; g.add(C(.105, .105, .17, 6), mat4(0, ky, z0, 0, PI / 6, 0), '#1a1c1f'); g.add(C(.05, .1, .06), mat4(0, ky - .11, z0), '#1a1c1f'); g.add(C(.1, .06, .05), mat4(0, ky + .11, z0), '#1a1c1f'); g.add(C(.115, .115, .018, 24), mat4(0, ky + .16, z0), '#141618'); g.add(C(.03, .03, .04), mat4(0, ky + .14, z0), '#141618');
  for (let k = 0; k < 6; k++) { const m = new T.Matrix4().makeTranslation(0, ky, z0).multiply(new T.Matrix4().makeRotationY(k * PI / 3)), e = (a, z, c) => g.add(a, m.clone().multiply(mat4(0, 0, z, PI / 2)), c); e(C(.082, .088, .05, 22), .115, '#101214'); e(C(.074, .074, .012, 22), .143, '#33383d'); e(C(.052, .052, .014, 20), .148, '#0a0c0f'); e(C(.03, .03, .016, 16), .15, '#27506e'); }
  // uydu antenleri
  for (const [x, z] of [[-.56, .42], [.56, -.52]]) { g.add(C(.012, .012, .12, 8), mat4(x, ray + .08, z), '#9aa0a4'); g.add(C(.03, .088, .035, 24), mat4(x, ray + .15, z), '#d9d3b8'); g.add(C(.09, .082, .022, 24), mat4(x, ray + .178, z), '#ece6cd'); }
  // lazer tarayıcılar: gümüş gövde, mavi kapak, siyah döner başlık
  const tar = []; for (const q of [-1, 1]) {
    const ek = new T.Vector3(q * .52, .5, -.69).normalize(), sag = new T.Vector3(0, 1, 0).cross(ek).normalize(), ust = ek.clone().cross(sag), m = new T.Matrix4().makeBasis(sag, ust, ek).setPosition(q * .66, ray + .27, -1.72), B = (w, h, l, x, y, z, c) => g.add(new T.BoxGeometry(w, h, l), m.clone().multiply(mat4(x, y, z)), c);
    B(.235, .13, .36, 0, -.055, 0, '#b3b8bc'); B(.24, .085, .37, 0, .05, -.005, '#1261c9'); B(.2, .02, .32, 0, .1, -.01, '#1c74e6'); for (let k = -5; k <= 5; k++) B(.006, .12, .012, k * .02, -.055, .184, '#8b9195'); B(.05, .05, .012, 0, -.03, -.186, '#22262a');
    const u = m.clone().multiply(mat4(.03, .055, .225, PI / 2)); g.add(C(.05, .05, .1, 20), u, '#0d0f11'); g.add(C(.052, .052, .012, 20), m.clone().multiply(mat4(.03, .055, .19, PI / 2)), '#33383d'); g.add(C(.044, .044, .02, 20), m.clone().multiply(mat4(.03, .055, .255, PI / 2)), '#3a1218');
    for (const s of [-1, 1]) { g.add(new T.BoxGeometry(.012, .1, .3), m.clone().multiply(mat4(s * .11, -.15, -.02)), '#a4a9ad'); g.add(new T.BoxGeometry(.02, .2, .03), mat4(q * .66 + s * .1, ray + .1, -1.68, .5), '#8f959a'); } g.cbox(q * .66, ray + .065, -1.68, .3, .02, .34, '#7e8488'); tar.push(m.clone().multiply(mat4(.03, .055, .23)));
  }
  // körüklü kablo ve tekerlek sayacı
  const cv = new T.CatmullRomCurve3([[.2, 1.93, -1.6], [.5, 1.94, -1.58], [.8, 1.9, -1.62], [.965, 1.72, -1.68], [.96, 1.5, -1.72], [.82, 1.38, -1.76]].map(p => new T.Vector3(...p))); g.add(new T.TubeGeometry(cv, 40, .03, 10), mat4(), '#0c0d0f'); for (let k = 1; k < 46; k++) { const p = cv.getPointAt(k / 46), t = cv.getTangentAt(k / 46), e = new T.TorusGeometry(.031, .005, 5, 12), m = new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), t)).setPosition(p); g.add(e, m, '#191b1e'); }
  g.cbox(.925, .33, -1.24, .07, .08, .09, '#23262a'); g.cbox(.925, .52, -1.24, .018, .32, .035, '#c3c7ca'); g.cbox(.9, .7, -1.24, .03, .07, .05, '#c3c7ca');
  return { g: g.build(), tar };
}
let D = null;
export function donat(u, body, govde, wheelMat) {
  D ||= (() => { const m = new T.Mesh(govde, new T.MeshBasicMaterial({ side: T.DoubleSide })); m.updateMatrixWorld(); const y = (...a) => yapistir(m, ...a), d = donanim(); return { ...d, sol: y([0, .8, .42], [-1, 0, 0], [0, 0, -1], [0, 1, 0], .86, .19, 12, 6), sag: y([0, .8, .42], [1, 0, 0], [0, 0, 1], [0, 1, 0], .86, .19, 12, 6), kaput: y([0, 0, 1.62], [0, -1, 0], [1, 0, 0], [0, 0, -1], .74, .19, 10, 5), tavan: y([0, 0, .36], [0, -1, 0], [1, 0, 0], [0, 0, -1], .92, .2, 10, 5), arka: y([-.18, .925, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], .78, .17, 10, 5) }; })();
  const ek = (g, m, golge) => { const x = new T.Mesh(g, m); x.castShadow = !!golge; x.receiveShadow = true; body.add(x); return x; }, duz = (w, h, p, r, m) => { const x = ek(new T.PlaneGeometry(w, h), m); x.position.set(...p); x.rotation.set(...r); x.rotation.order = 'YXZ'; return x; };
  ek(D.g, wheelMat, true); u.decal = [ek(D.sol, logo(TURUNCU, '')), ek(D.sag, logo(TURUNCU, ''))]; u.yazilar = { 1: ek(D.kaput, logo(TURUNCU, '#17191c')) }; ek(D.tavan, logo(TURUNCU, '#17191c')); u.yazilar[6] = ek(D.arka, logo(TURUNCU, '#17191c'));
  const ak = logo('#c9ced2', ''); for (const q of [-1, 1]) { duz(.42, .075, [q * .0495, 2.47, -1.5], [0, q * PI / 2, q * PI / 2], ak); duz(.2, .045, [q * .232, 1.97, -1.5], [0, q * PI / 2, 0], ak); }
  duz(.52, .112, [0, .46, 2.096], [0, 0, 0], plaka()); duz(.52, .112, [0, .66, -2.096], [0, PI, 0], plaka());
  // tarama ışığı: her tarayıcının ekseni çevresinde dönen düzlem
  S.isik ||= new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, a: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float t,a;void main(){float r=length(v),w=atan(v.y,v.x)/6.2831853,k=fract(w-t),f=pow(k,14.);gl_FragColor=vec4(vec3(.15,1.,.55)*a*(.05+f*.55)*(1.-smoothstep(2.,11.,r))*smoothstep(.06,.4,r),1.);}' });
  u.isik = S.isik.uniforms; u.lazer = D.tar.map(m => { const x = new T.Mesh(S.daire ||= new T.CircleGeometry(11, 48), S.isik); x.applyMatrix4(m); x.renderOrder = 4; x.visible = false; body.add(x); return x; });
}
