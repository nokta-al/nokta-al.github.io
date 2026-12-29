// Bütün mesafeleri ve hortum ölçülerini birlikte çözer (ağ dengelemesi, en küçük kareler).
// Bilinen noktalar da hatalı sayılır: haritadaki yerleri, hatalarının izin verdiği kadar oynayabilir.
import { SINIR, EN_AZ, COZUM, ALET, KAYNAK, kabaYer, uzaklik, r95 } from './kestirme.js';

const SUPHE = Math.log(0.002);  // bir ölçünün rastlantıyla bu kadar sapma olasılığı bunun altındaysa ölçü şüphelidir
const ON_SERBEST = 4;           // az ölçüde, varsayılan hatalara verilen ağırlık (serbestlik derecesi)
export const HORTUM_HATASI = 0.01; // m, bir hortum ölçüsünün ortalama hatası

// Tamamlayıcı hata işlevi (kesirli hata en çok 1,2e-7)
function erfc(x) {
  const z = Math.abs(x), t = 1 / (1 + z / 2);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}

// İki yönlü sınamada olasılığın logaritması; çok büyük sapmalar da birbiriyle karşılaştırılabilsin diye
const lnP1 = t => { const z = t / Math.SQRT2; return z < 5 ? Math.log(erfc(z)) : -z * z - Math.log(z * 1.7724538509); };
const lnP2 = t => -t / 2;
// Ölçülerin gerçek dağılımından hata çarpanı (kare): az ölçüde 1'e yakın kalır
const carpan2 = (k2, serbest) => (ON_SERBEST + k2) / (ON_SERBEST + serbest);

/* Simetrik artı tanımlı dizey (n x n, satır satır) */
function ayristir(A, n) {
  for (let j = 0; j < n; j++) {
    let s = A[j * n + j]; for (let k = 0; k < j; k++) s -= A[j * n + k] ** 2;
    if (!(s > 1e-9)) return false;
    const l = Math.sqrt(s); A[j * n + j] = l;
    for (let i = j + 1; i < n; i++) { let t = A[i * n + j]; for (let k = 0; k < j; k++) t -= A[i * n + k] * A[j * n + k]; A[i * n + j] = t / l; }
  }
  return true;
}
function yerineKoy(L, n, b) {
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) { let t = x[i]; for (let k = 0; k < i; k++) t -= L[i * n + k] * x[k]; x[i] = t / L[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let t = x[i]; for (let k = i + 1; k < n; k++) t -= L[k * n + i] * x[k]; x[i] = t / L[i * n + i]; }
  return x;
}
function tersi(L, n) {
  const T = new Float64Array(n * n), Q = new Float64Array(n * n);
  for (let j = 0; j < n; j++) { T[j * n + j] = 1 / L[j * n + j]; for (let i = j + 1; i < n; i++) { let t = 0; for (let k = j; k < i; k++) t -= L[i * n + k] * T[k * n + j]; T[i * n + j] = t / L[i * n + i]; } }
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let t = 0; for (let k = i; k < n; k++) t += T[k * n + i] * T[k * n + j]; Q[i * n + j] = Q[j * n + i] = t; }
  return Q;
}

/* ---- Yatay konum ----
   bilinen: [{ id, y, x, kaynak }], yeni: [{ id, gps: { y, x, hata } | null }]
   mesafe: [{ id, a, b, d, alet }]  d: arazide ölçülen yatay mesafe (m), olcek: haritaya indirgeme */
export function yatayCoz({ bilinen, yeni, mesafe, olcek = 1 }) {
  const D = new Map();
  for (const b of bilinen) D.set(b.id, { id: b.id, sabit: true, y0: b.y, x0: b.x, y: b.y, x: b.x, s: KAYNAK[b.kaynak].hy / Math.SQRT2 });
  for (const t of yeni) D.set(t.id, { id: t.id, sabit: false, gps: t.gps || null });
  const hepsi = mesafe.filter(m => D.has(m.a) && D.has(m.b) && m.a !== m.b && m.d > 0).map(m => ({ id: m.id, a: D.get(m.a), b: D.get(m.b), d: m.d * olcek, s: ALET[m.alet].hata(m.d) }));
  const atla = new Set(), kotu = new Set(), birak = new Set(), suphe = [];
  let ag = null, fm = 1, fd = 1; // haritanın ve mesafelerin gerçek hatasının varsayılana oranı

  for (let tur = 0; tur < 40; tur++) {
    ag = kur();
    if (!ag) break;
    const k = enKotu(ag); if (!k) break;
    if (k.dugum) { kotu.add(k.dugum.id); suphe.push({ tur: 'bilinen', id: k.dugum.id, fark: k.dugum.kayma }); continue; }
    // Üç mesafeli noktada hangisinin yanlış olduğu ayırt edilemez; nokta bütünüyle dışarıda bırakılır.
    const uc = [k.olcu.a, k.olcu.b].filter(t => !t.sabit && ag.say.get(t.id) <= COZUM);
    if (uc.length) for (const t of uc) birak.add(t.id); else atla.add(k.olcu.id);
    suphe.push({ tur: uc.length ? 'nokta' : 'mesafe', id: uc.length ? uc[0].id : k.olcu.id, fark: k.olcu.sapma });
  }
  // Ölçüler birbirini beklenenden kötü tutuyorsa hatayı ona göre büyüt (harita ve mesafe ayrı ayrı)
  for (let i = 0; ag && i < 4; i++) {
    const m = Math.sqrt(Math.max(1, carpan2(fm * fm * ag.k2m, ag.rm))), d = Math.sqrt(Math.max(1, carpan2(fd * fd * ag.k2d, ag.rd)));
    if (Math.abs(m - fm) + Math.abs(d - fd) < 0.01) break;
    fm = m; fd = d; ag = kur();
  }

  function kur() {
    const olc = hepsi.filter(o => !atla.has(o.id) && !kotu.has(o.a.id) && !kotu.has(o.b.id) && !birak.has(o.a.id) && !birak.has(o.b.id));
    const komsu = new Map(); for (const o of olc) for (const [p, q] of [[o.a, o.b], [o.b, o.a]]) { if (!komsu.has(p.id)) komsu.set(p.id, []); komsu.get(p.id).push({ q, o }); }
    // 1) Yeni noktaların kabaca yeri: çok ölçülenden başlanır, yerleşen nokta sonrakine dayanak olur
    const yer = new Set(bilinen.filter(b => !kotu.has(b.id)).map(b => b.id));
    for (const b of D.values()) { if (b.sabit) { b.y = b.y0; b.x = b.x0; } else b.belirsiz = b.zayif = false; }
    let denendi = new Set();
    for (;;) {
      let en = null;
      for (const t of D.values()) {
        if (t.sabit || yer.has(t.id) || denendi.has(t.id) || birak.has(t.id)) continue;
        const r = (komsu.get(t.id) || []).filter(k => yer.has(k.q.id)); if (r.length >= COZUM && (!en || r.length > en.r.length)) en = { t, r };
      }
      if (!en) break;
      const k = kabaYer(en.r.map(({ q, o }) => ({ y: q.y, x: q.x, d: o.d, s: Math.hypot(o.s, q.sabit ? q.s : 0.04) })), en.t.gps);
      if (!k || k.belirsiz || k.zayif) { en.t.belirsiz = !!k?.belirsiz; en.t.zayif = !!k?.zayif; denendi.add(en.t.id); continue; }
      en.t.y = k.y; en.t.x = k.x; en.t.belirsiz = en.t.zayif = false; yer.add(en.t.id); denendi = new Set();
    }
    // 2) Hepsinin birlikte çözümü
    const kul = olc.filter(o => yer.has(o.a.id) && yer.has(o.b.id)); if (!kul.length) return null;
    const dug = [...new Set(kul.flatMap(o => [o.a, o.b]))], sira = new Map(dug.map((d, i) => [d.id, 2 * i])), n = 2 * dug.length;
    const say = new Map(); for (const o of kul) for (const t of [o.a, o.b]) say.set(t.id, (say.get(t.id) || 0) + 1);
    let L = null;
    for (let t = 0; t < 25; t++) {
      const N = new Float64Array(n * n), b = new Float64Array(n);
      for (const d of dug) if (d.sabit) { const i = sira.get(d.id), w = 1 / (d.s * d.s * fm * fm); N[i * n + i] += w; N[(i + 1) * n + i + 1] += w; b[i] += w * (d.y0 - d.y); b[i + 1] += w * (d.x0 - d.x); }
      for (const o of kul) {
        const u = uzaklik(o.a, o.b) || 1e-9, e = (o.a.y - o.b.y) / u, f = (o.a.x - o.b.x) / u, w = 1 / (o.s * o.s * fd * fd), l = w * (o.d - u), i = sira.get(o.a.id), j = sira.get(o.b.id);
        const k = [i, i + 1, j, j + 1], c = [e, f, -e, -f];
        for (let p = 0; p < 4; p++) { b[k[p]] += c[p] * l; for (let q = 0; q < 4; q++) N[k[p] * n + k[q]] += w * c[p] * c[q]; }
      }
      L = N; if (!ayristir(L, n)) return null;
      const dx = yerineKoy(L, n, b); let en = 0;
      for (const d of dug) { const i = sira.get(d.id), h = Math.hypot(dx[i], dx[i + 1]), k = h > 10 ? 10 / h : 1; d.y += dx[i] * k; d.x += dx[i + 1] * k; en = Math.max(en, h); }
      if (en < 1e-6) break;
    }
    const Q = tersi(L, n), g = (i, j) => Q[i * n + j];
    // 3) Düzeltmeler ve denetim payları
    let k2d = 0, rd = 0, k2m = 0, rm = 0;
    for (const o of kul) {
      const u = uzaklik(o.a, o.b) || 1e-9, e = (o.a.y - o.b.y) / u, f = (o.a.x - o.b.x) / u, i = sira.get(o.a.id), j = sira.get(o.b.id), k = [i, i + 1, j, j + 1], c = [e, f, -e, -f];
      let q = 0; for (let p = 0; p < 4; p++) for (let r = 0; r < 4; r++) q += c[p] * c[r] * g(k[p], k[r]);
      const s = o.s * fd; o.v = o.d - u; o.r = Math.max(0, 1 - q / (s * s)); o.t = o.r > 1e-3 ? Math.abs(o.v) / (s * Math.sqrt(o.r)) : 0; o.sapma = o.r > 1e-3 ? o.v / o.r : o.v;
      k2d += (o.v / s) ** 2; rd += o.r;
    }
    for (const d of dug) if (d.sabit) {
      const i = sira.get(d.id), w = (d.s * fm) ** 2, a = w - g(i, i), c = w - g(i + 1, i + 1), b = -g(i, i + 1), vy = d.y - d.y0, vx = d.x - d.x0, det = a * c - b * b;
      // Yalnızca denetlenen yönlerde sına (tek mesafe, noktayı tek yönde denetler)
      const iz = a + c, kok = Math.sqrt(Math.max(0, iz * iz / 4 - det)), l1 = iz / 2 + kok, l2 = iz / 2 - kok;
      let ex = b, ey = l1 - a; if (Math.hypot(ex, ey) < 1e-15) { ex = a >= c ? 1 : 0; ey = a >= c ? 0 : 1; } const h = Math.hypot(ex, ey); ex /= h; ey /= h;
      const t1 = vy * ex + vx * ey, t2 = -vy * ey + vx * ex;
      d.t = (l1 > 1e-4 * w ? t1 * t1 / l1 : 0) + (l2 > 1e-4 * w ? t2 * t2 / l2 : 0); d.say = say.get(d.id);
      // Düzeltme, kaymanın yalnızca hesaba yansıyan payıdır; denetim payına bölünce kaymanın kendisi bulunur
      d.kayma = Math.hypot(l1 > 0.02 * w ? t1 * w / l1 : 0, l2 > 0.02 * w ? t2 * w / l2 : 0);
      k2m += (vy * vy + vx * vx) / w; rm += Math.max(0, 2 - (g(i, i) + g(i + 1, i + 1)) / w);
    }
    return { olc: kul, dug, sira, n, Q, g, say, k2d, rd, k2m, rm, k2: k2d + k2m, serbest: rd + rm, fm, fd };
  }

  function enKotu(a) {
    // Sapma, öbür ölçülerin gösterdiği genel dağılıma göre değerlendirilir
    let en = null; const s = (t2, r) => t2 / Math.max(1, carpan2(Math.max(0, a.k2 - t2), Math.max(0, a.serbest - r)));
    for (const o of a.olc) { const p = lnP1(Math.sqrt(s(o.t * o.t, 1))); if (p < SUPHE && (!en || p < en.p)) en = { p, olcu: o }; }
    for (const d of a.dug) if (d.sabit && d.say > 1) { const p = lnP2(s(d.t, 2)); if (p < SUPHE && (!en || p < en.p)) en = { p, dugum: d }; }
    return en;
  }

  /* Sonuç */
  const nokta = new Map(), supMesafe = new Set(atla);
  for (const t of D.values()) {
    const benim = hepsi.filter(o => o.a === t || o.b === t), i = ag?.sira.get(t.id);
    if (t.sabit) { nokta.set(t.id, { sabit: true, say: benim.length, kotu: kotu.has(t.id), dy: i == null ? 0 : t.y - t.y0, dx: i == null ? 0 : t.x - t.x0 }); continue; }
    const s = { sabit: false, say: benim.length, y: null, x: null, r95: null, denetim: 0 };
    if (i != null) {
      s.y = t.y; s.x = t.x; s.r95 = r95(ag.g(i, i), ag.g(i + 1, i + 1), ag.g(i, i + 1));
      // Noktanın kendi mesafeleri birbirini ne kadar denetliyor?
      s.denetim = yerelDenetim(t, ag.olc.filter(o => o.a === t || o.b === t));
    } else {
      const r = benim.filter(o => { const q = o.a === t ? o.b : o.a; return q.y != null && !kotu.has(q.id); });
      const k = r.length >= 2 ? kabaYer(r.map(o => { const q = o.a === t ? o.b : o.a; return { y: q.y, x: q.x, d: o.d, s: Math.hypot(o.s, q.sabit ? q.s : 0.04) }; }), t.gps) : null;
      if (k && !k.belirsiz) { s.y = k.y; s.x = k.x; }
    }
    s.gecerli = benim.filter(o => ag?.olc.includes(o)).length;
    // Şüpheli mesafe, ölçüldüğü noktayı bağlar; öbür uçtaki nokta kendi mesafeleriyle yetiniyorsa etkilenmez
    const sup = benim.filter(o => atla.has(o.id) && ((o.a.sabit ? o.b : o.a) === t || s.gecerli < EN_AZ)); s.gpsFark = t.gps && s.y != null ? uzaklik(s, t.gps) : null;
    s.durum = birak.has(t.id) ? 'tutmuyor' : sup.length ? 'supheli' : i == null ? (t.belirsiz ? 'belirsiz' : t.zayif ? 'zayif' : 'eksik')
      : s.gpsFark > Math.max(15, 3 * t.gps?.hata) ? 'uzak' : s.gecerli < EN_AZ ? 'eksik' : s.denetim < 0.1 ? 'zayif' : s.r95 > SINIR ? 'asiyor' : 'tamam';
    if (birak.has(t.id)) for (const o of benim) supMesafe.add(o.id);
    nokta.set(t.id, s);
  }
  const olcuBilgi = new Map(); for (const o of hepsi) olcuBilgi.set(o.id, { fark: ag?.olc.includes(o) ? o.v : null, sapma: suphe.find(q => q.id === o.id)?.fark ?? null, supheli: supMesafe.has(o.id) });
  return { nokta, mesafe: olcuBilgi, suphe, ag, D };
}

function yerelDenetim(t, olc) {
  if (olc.length < COZUM) return 0;
  const u = olc.map(o => { const q = o.a === t ? o.b : o.a, d = uzaklik(t, q) || 1e-9; return [(t.y - q.y) / d, (t.x - q.x) / d, 1 / (o.s * o.s + (q.sabit ? q.s * q.s : 0.0016))]; });
  let a = 0, b = 0, c = 0; for (const [i, j, w] of u) { a += w * i * i; b += w * i * j; c += w * j * j; }
  const det = a * c - b * b; if (det <= 0) return 0;
  return Math.min(...u.map(([i, j, w]) => 1 - w * (i * i * c - 2 * i * j * b + j * j * a) / det));
}

// Çözülmüş noktaya bir mesafe daha eklenirse hata kaça iner? aday: { id, y, x, hy } (hy: bilinen noktanın hatası)
export function eklenince(sonuc, id, aday, alet = 'serit') {
  const { ag, D } = sonuc, t = D.get(id), i = ag?.sira.get(id); if (i == null) return null;
  const j = ag.sira.get(aday.id), q = j == null ? aday : D.get(aday.id), u = uzaklik(t, q); if (u < 0.5) return null;
  const e = (t.y - q.y) / u, f = (t.x - q.x) / u, s = ALET[alet].hata(u) * ag.fd, g = ag.g;
  let gy = g(i, i) * e + g(i, i + 1) * f, gx = g(i, i + 1) * e + g(i + 1, i + 1) * f, w = s * s + e * gy + f * gx;
  if (j == null) w += aday.hy * aday.hy / 2 * ag.fm ** 2;
  else {
    const cy = g(i, j) * e + g(i, j + 1) * f, cx = g(i + 1, j) * e + g(i + 1, j + 1) * f;
    w += e * (g(j, j) * e + g(j, j + 1) * f) + f * (g(j, j + 1) * e + g(j + 1, j + 1) * f) - 2 * (e * cy + f * cx); gy -= cy; gx -= cx;
  }
  return { u, r95: r95(g(i, i) - gy * gy / w, g(i + 1, i + 1) - gx * gx / w, g(i, i + 1) - gy * gx / w) };
}

/* ---- Kot (su hortumu) ----
   bilinen: [{ id, z, kaynak }] z yoksa null, hortum: [{ id, a, b, sa, sb }] sa, sb: iki uçta yerden suya yükseklik */
export function kotCoz({ bilinen, yeni, hortum }) {
  const kot = new Map(bilinen.filter(b => b.z != null).map(b => [b.id, { z: b.z, s: KAYNAK[b.kaynak].hz }])), var_ = new Set([...bilinen, ...yeni].map(p => p.id));
  const olc = hortum.filter(h => var_.has(h.a) && var_.has(h.b) && h.a !== h.b).map(h => ({ id: h.id, a: h.a, b: h.b, f: h.sa - h.sb }));
  const atla = new Set(), kotu = new Set(), suphe = [], sonuc = new Map();
  let bagli = [];
  for (let tur = 0; tur < 20; tur++) {
    const kul = olc.filter(o => !atla.has(o.id)), grup = new Map(), bul = i => { while (grup.get(i) !== i) i = grup.get(i); return i; };
    for (const o of kul) { for (const i of [o.a, o.b]) if (!grup.has(i)) grup.set(i, i); grup.set(bul(o.a), bul(o.b)); }
    const kume = new Map(); for (const i of grup.keys()) { const k = bul(i); if (!kume.has(k)) kume.set(k, []); kume.get(k).push(i); }
    bagli = []; let en = null;
    for (const uye of kume.values()) {
      const dayanak = uye.filter(i => kot.has(i) && !kotu.has(i)); if (!dayanak.length) continue;
      const sira = new Map(uye.map((i, k) => [i, k])), n = uye.length, N = new Float64Array(n * n), b = new Float64Array(n), z0 = kot.get(dayanak[0]).z, w = 1 / HORTUM_HATASI ** 2;
      for (const i of dayanak) { const k = sira.get(i), q = kot.get(i), p = 1 / q.s ** 2; N[k * n + k] += p; b[k] += p * (q.z - z0); }
      const ic = kul.filter(o => sira.has(o.a)); for (const o of ic) { const i = sira.get(o.a), j = sira.get(o.b); N[i * n + i] += w; N[j * n + j] += w; N[i * n + j] -= w; N[j * n + i] -= w; b[i] -= w * o.f; b[j] += w * o.f; }
      const L = N; if (!ayristir(L, n)) continue;
      const z = yerineKoy(L, n, b), Q = tersi(L, n); let k2 = 0;
      for (const i of dayanak) { const k = sira.get(i), q = kot.get(i), v = z[k] + z0 - q.z, c = q.s ** 2 - Q[k * n + k]; k2 += (v / q.s) ** 2; const t = c > 1e-7 ? Math.abs(v) / Math.sqrt(c) : 0, p = lnP1(t); if (p < SUPHE && dayanak.length > 2 && (!en || p < en.p)) en = { p, tur: 'kot', id: i, fark: -v * q.s ** 2 / c }; }
      for (const o of ic) { const i = sira.get(o.a), j = sira.get(o.b), v = o.f - (z[j] - z[i]), c = HORTUM_HATASI ** 2 - (Q[i * n + i] + Q[j * n + j] - 2 * Q[i * n + j]); k2 += (v / HORTUM_HATASI) ** 2; const t = c > 1e-8 ? Math.abs(v) / Math.sqrt(c) : 0, p = lnP1(t); if (p < SUPHE && (!en || p < en.p - 0.7)) en = { p, tur: 'hortum', id: o.id, fark: v * HORTUM_HATASI ** 2 / c }; }
      bagli.push({ uye, dayanak, sira, z, z0, Q, n, buyut: Math.sqrt(Math.max(1, carpan2(k2, dayanak.length + ic.length - n))), tutmuyor: k2 > 9.5 && dayanak.length === 2 && dayanak.length + ic.length - n === 1 });
    }
    if (!en) break;
    suphe.push({ tur: en.tur, id: en.id, fark: en.fark }); (en.tur === 'kot' ? kotu : atla).add(en.id);
  }
  for (const b of bagli) for (const i of b.uye) {
    const k = b.sira.get(i), e95 = 1.96 * Math.sqrt(b.Q[k * b.n + k]) * b.buyut, n = b.dayanak.length;
    sonuc.set(i, { z: b.z[k] + b.z0, e95, dayanak: n, durum: b.tutmuyor ? 'tutmuyor' : n < 2 ? 'denetimsiz' : e95 > SINIR ? 'asiyor' : 'tamam' });
  }
  return { nokta: sonuc, suphe, kotu, atla };
}
// Aynı kümeye bir bilinen kot daha bağlanırsa kot hatası kaça iner?
export const kotEklenince = (r, kaynak) => { const p = (r.e95 / 1.96) ** 2, q = KAYNAK[kaynak].hz ** 2 + 2 * HORTUM_HATASI ** 2; return 1.96 * Math.sqrt(p * q / (p + q)); };
