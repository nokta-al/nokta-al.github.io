// Bütün mesafeleri ve hortum ölçülerini birlikte çözer (ağ dengelemesi, en küçük kareler). İki yolu vardır:
// serbestCoz: bilinen nokta yoktur. Noktaların biçimi aralarındaki mesafelerden bulunur, haritadaki yeri GPS verir.
// yatayCoz: en az 3 bilinen nokta vardır. Onlar da hatalı sayılır: yerleri, hatalarının izin verdiği kadar oynayabilir.
import { SINIR, EN_AZ, COZUM, ALET, KAYNAK, kabaYer, uzaklik, r95 } from './kestirme.js';

const SUPHE = Math.log(0.002);  // bir ölçünün rastlantıyla bu kadar sapma olasılığı bunun altındaysa ölçü şüphelidir
const ON_SERBEST = 4;           // az ölçüde, varsayılan hatalara verilen ağırlık (serbestlik derecesi)
export const HORTUM_HATASI = 0.01; // m, bir hortum ölçüsünün ortalama hatası
export const AG_EN_AZ = 3;      // serbest ağda bir nokta için en az mesafe: ikisi yeri bulur, üçüncüsü denetler
const METRE_OLCEGI = 0.0005;    // şerit metrenin boy hatası: bütün mesafeleri birlikte büyütür ya da küçültür, ölçülerden görünmez
const GPS_ARASI = 3.5;          // m, aynı alanda alınan iki GPS noktasının birbirine göre hatası (eksen başına, geniş tutuldu)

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

/* ---- Serbest ağ: bilinen nokta istemeyen çözüm ----
   dugum: [{ id, gps: { y, x, hata } | null, bilinen: { y, x, s } | null, eski: { y, x } | null }]
     bilinen: koordinatı bilinen nokta (en çok 2 tane beklenir), eski: daha önce dosyaya yazılmış yeri; çizim oraya oturtulur
   mesafe: [{ id, a, b, d, alet, teyit }], yon: { a, b, c, sol } kullanıcının yanıtı: a'dan b'ye bakınca c solda mı?
     teyit: şüphe üzerine yeniden ölçülüp aynı çıkma sayısı. Böyle bir mesafe, başka suçlanabilecek ölçü varken suçlanmaz. */
export function serbestCoz({ dugum, mesafe, olcek = 1, yon = null }) {
  const D = new Map(dugum.map(q => [q.id, { ...q, y: 0, x: 0 }]));
  const hepsi = mesafe.filter(m => D.has(m.a) && D.has(m.b) && m.a !== m.b && m.d > 0).map(m => ({ id: m.id, a: D.get(m.a), b: D.get(m.b), d: m.d * olcek, s: ALET[m.alet].hata(m.d), serit: m.alet !== 'lazer', teyit: m.teyit ?? 0 }));
  const atla = new Set(), birak = new Set(), ikili = new Set(), suphe = []; let ag = null, fd = 1, hepsiSupheli = false;

  for (let tur = 0; tur < 40; tur++) {
    ag = kur(); if (!ag) break;
    const kotu = sapan(ag); if (!kotu) break;
    if (ag.serbest < 1.5) { hepsiSupheli = true; suphe.push({ tur: 'ag', id: null, fark: kotu.sapma }); break; } // dört noktalı ağda hangisinin yanlış olduğu anlaşılmaz
    const say = ag.say, l = suclular(ag); if (!l) { ag = kur(); break; }
    const k = l.find(s => !s.o.teyit) ?? l[0], uc = [k.o.a, k.o.b].sort((p, q) => say.get(p.id) - say.get(q.id))[0];
    if (say.get(uc.id) > AG_EN_AZ) { atla.add(k.o.id); if (l.length > 1) for (const s of l) ikili.add(s.o.id); suphe.push({ tur: 'mesafe', id: k.o.id, fark: k.sapma, rakip: l.filter(s => s !== k).map(s => s.o.id), sapma: new Map(l.map(s => [s.o.id, s.sapma])), teyit: k.o.teyit }); }
    else { birak.add(uc.id); suphe.push({ tur: 'nokta', id: uc.id, fark: k.sapma }); }
  }
  for (let i = 0; ag && !hepsiSupheli && i < 4; i++) { const f = Math.sqrt(Math.max(1, carpan2(fd * fd * ag.k2, ag.serbest))); if (Math.abs(f - fd) < 0.01) break; fd = f; ag = kur(); }

  // haric verilirse o mesafe olmadan çözer, yalnızca uyumu (k2) ve mesafenin olması gereken boyunu döndürür.
  // yer verilirse şekli baştan kurmaz, verilen yerlerden başlar (yalnızca suçlu ararken; aynadaki görüntüye düşebilir)
  function kur(haric = null, yer = null) {
    const olc = hepsi.filter(o => o !== haric && !atla.has(o.id) && !birak.has(o.a.id) && !birak.has(o.b.id)), komsu = new Map();
    for (const o of olc) for (const [p, q] of [[o.a, o.b], [o.b, o.a]]) { if (!komsu.has(p.id)) komsu.set(p.id, new Map()); komsu.get(p.id).set(q.id, o); }
    // 1) Çekirdek üçgen: üç kenarı da ölçülmüş, basık olmayan. En çok noktayı toplayan seçilir.
    const ucgen = [];
    for (const o of olc) for (const [i, p] of komsu.get(o.a.id)) {
      const q = komsu.get(o.b.id).get(i); if (!q || !(o.a.id < o.b.id ? o.b.id < i : o.a.id < i)) continue;
      const a = o.d, b = p.d, c = q.d, s = (a + b + c) / 2, alan = Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c))), yuk = 2 * alan / Math.max(a, b, c);
      if (yuk > 0.5 && yuk > 0.06 * Math.max(a, b, c)) ucgen.push({ a: o.a, b: o.b, c: D.get(i), ab: a, ac: b, bc: c, yuk });
    }
    ucgen.sort((p, q) => q.yuk - p.yuk);
    let en = yer;
    if (!yer) for (const u of ucgen.slice(0, 16)) { const k = buyut(u, komsu); if (!en || k.size > en.size) en = k; if (en.size === komsu.size) break; }
    if (!en || en.size < 4) return null;
    // 2) Birlikte çözüm. Bütünün kayması ve dönmesi sıfır tutulur (iç zorlama), böylece hata noktaların birbirine göre hatasıdır.
    const dug = [...en.keys()].map(i => D.get(i)), kul = olc.filter(o => en.has(o.a.id) && en.has(o.b.id)), m = dug.length, n = 2 * m, sira = new Map(dug.map((q, i) => [q.id, 2 * i]));
    for (const q of dug) { const k = en.get(q.id); q.y = k.y; q.x = k.x; }
    const say = new Map(); for (const o of kul) for (const q of [o.a, o.b]) say.set(q.id, (say.get(q.id) || 0) + 1);
    let L, T, c;
    for (let t = 0; t < 25; t++) {
      const N = new Float64Array(n * n), b = new Float64Array(n); mesafeEkle(N, b, n, kul, sira, fd);
      T = icZorlama(dug); c = 0; for (let i = 0; i < n; i++) c += N[i * n + i] / n;
      for (const k of T) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) N[i * n + j] += c * k[i] * k[j];
      L = N; if (!ayristir(L, n)) return null;
      const dx = yerineKoy(L, n, b); let eb = 0;
      for (const q of dug) { const i = sira.get(q.id), h = Math.hypot(dx[i], dx[i + 1]), k = h > 5 ? 5 / h : 1; q.y += dx[i] * k; q.x += dx[i + 1] * k; eb = Math.max(eb, h); }
      if (eb < 1e-6) break;
    }
    if (haric) return { k2: kul.reduce((t, o) => t + ((o.d - uzaklik(o.a, o.b)) / (o.s * fd)) ** 2, 0), serbest: kul.length - n + 3, boy: en.has(haric.a.id) && en.has(haric.b.id) ? uzaklik(haric.a, haric.b) : null };
    const Q = tersi(L, n); for (const k of T) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Q[i * n + j] -= k[i] * k[j] / c;
    const g = (i, j) => Q[i * n + j], z = denetle(kul, sira, g, fd);
    return { olc: kul, dug, sira, n, Q, g, say, k2: z.k2, serbest: z.serbest, fm: 1, fd };
  }
  // Çekirdekten başlayıp yerleşmiş en az 3 noktaya ölçülmüş noktaları ekler
  function buyut(u, komsu) {
    const cy = (u.ab ** 2 + u.ac ** 2 - u.bc ** 2) / (2 * u.ab), yer = new Map([[u.a.id, { y: 0, x: 0 }], [u.b.id, { y: u.ab, x: 0 }], [u.c.id, { y: cy, x: Math.sqrt(Math.max(0, u.ac ** 2 - cy ** 2)) }]]);
    let denendi = new Set();
    for (;;) {
      let en = null;
      for (const [i, k] of komsu) { if (yer.has(i) || denendi.has(i)) continue; const r = [...k].filter(([j]) => yer.has(j)); if (r.length >= AG_EN_AZ && (!en || r.length > en.r.length)) en = { i, r }; }
      if (!en) return yer;
      const k = kabaYer(en.r.map(([j, o]) => ({ ...yer.get(j), d: o.d, s: Math.hypot(o.s, 0.02) })));
      if (!k || k.belirsiz || k.zayif) { D.get(en.i).belirsiz = !!k?.belirsiz; D.get(en.i).zayif = !!k?.zayif; denendi.add(en.i); continue; }
      yer.set(en.i, { y: k.y, x: k.x }); D.get(en.i).belirsiz = D.get(en.i).zayif = false; denendi = new Set();
    }
  }
  // Öbür ölçülerin dağılımına göre belirgin sapan bir mesafe var mı?
  function ln(kare, k2, serbest) { return lnP1(Math.sqrt(Math.max(0, kare) / Math.max(1, carpan2(Math.max(0, k2), Math.max(0, serbest))))); }
  function sapan(a) { let en = null; for (const o of a.olc) { const p = ln(o.t * o.t, a.k2 - o.t * o.t, a.serbest - 1); if (!en || p < en.p) en = { p, o }; } return en && (en.p < SUPHE || a.k2 > 25 * a.serbest) ? en.o : null; }
  // Yanlış ölçü hangisi? En çok sapanlar tek tek çıkarılıp ağ yeniden çözülür; çıkınca gerisi uyuşan suçludur.
  // Birden çoğu uyuşturuyorsa (örneğin nokta iki noktanın tam arasındaysa) hepsi döner, en uygunu başta.
  function suclular(a) {
    const l = [...a.olc].sort((p, q) => q.t - p.t).slice(0, 12).map(o => ({ o, sapma: o.sapma })), yer = new Map(a.dug.map(q => [q.id, { y: q.y, x: q.x }]));
    for (const s of l) {
      const puan = z => z.k2 + 3 * Math.max(0, a.serbest - 1 - z.serbest), [z = { k2: 0, serbest: 0, boy: null }] = [kur(s.o), kur(s.o, yer)].filter(Boolean).sort((p, q) => puan(p) - puan(q));
      s.k2 = z.k2; s.serbest = z.serbest; s.puan = puan(z); if (z.boy != null) s.sapma = s.o.d - z.boy;
    }
    l.sort((p, q) => p.puan - q.puan); const en = l[0]; if (!(ln(a.k2 - en.puan, en.k2, en.serbest) < SUPHE)) return null;
    const pay = 16 * Math.max(1, carpan2(en.k2, en.serbest)); return l.filter(s => s.puan <= en.puan + pay);
  }

  /* 3) Haritaya oturtma */
  const yerle = ag ? oturt(ag.dug, yon) : null, nokta = new Map(), supMesafe = new Set([...atla, ...ikili]);
  if (hepsiSupheli) for (const o of ag.olc) supMesafe.add(o.id);
  const ort = ag && { y: ag.dug.reduce((t, q) => t + q.y, 0) / ag.dug.length, x: ag.dug.reduce((t, q) => t + q.x, 0) / ag.dug.length }, serit = ag?.olc.some(o => o.serit);
  for (const q of D.values()) {
    const benim = hepsi.filter(o => o.a === q || o.b === q), i = ag?.sira.get(q.id), s = { sabit: !!q.bilinen, say: benim.length, y: null, x: null, r95: null, denetim: 0, gecerli: i == null ? 0 : ag.say.get(q.id) };
    if (i != null) {
      s.denetim = Math.min(...ag.olc.filter(o => o.a === q || o.b === q).map(o => o.r));
      s.r95 = Math.hypot(r95(ag.g(i, i), ag.g(i + 1, i + 1), ag.g(i, i + 1)), 1.96 * (serit ? METRE_OLCEGI : METRE_OLCEGI / 5) * uzaklik(q, ort));
      if (yerle) { const k = yerle.cevir(q); s.y = k.y; s.x = k.x; s.gpsFark = q.gps ? uzaklik(k, q.gps) : null; }
    }
    const sup = benim.some(o => ikili.has(o.id) || (atla.has(o.id) && !o.teyit && (o.a === q || s.gecerli < AG_EN_AZ))); // iki kez aynı çıkan tek suçlu hesaba katılmaz, ama noktayı da bağlamaz
    s.durum = birak.has(q.id) || (hepsiSupheli && i != null) ? 'tutmuyor' : sup ? 'supheli' : i == null ? (s.say >= AG_EN_AZ && q.belirsiz ? 'belirsiz' : s.say >= AG_EN_AZ && q.zayif ? 'zayif' : 'eksik')
      : !yerle ? 'konumsuz' : s.denetim < 0.03 ? 'zayif' : s.r95 > SINIR ? 'asiyor' : yerle.soru ? 'yon' : 'tamam';
    if (birak.has(q.id)) for (const o of benim) supMesafe.add(o.id);
    nokta.set(q.id, s);
  }
  const olcuBilgi = new Map(); for (const o of hepsi) olcuBilgi.set(o.id, { fark: ag?.olc.includes(o) ? o.v : null, sapma: suphe.find(q => q.sapma?.has(o.id))?.sapma.get(o.id) ?? null, supheli: supMesafe.has(o.id) });
  return { serbest: true, nokta, mesafe: olcuBilgi, suphe, ag, D, yerHata: yerle?.hata ?? null, soru: yerle?.soru ?? null, dayanak: yerle?.dayanak ?? null, hepsiSupheli };
}

const icZorlama = dug => { // kayma (2) ve dönme (1) yönleri, birim boyda
  const m = dug.length, oy = dug.reduce((t, q) => t + q.y, 0) / m, ox = dug.reduce((t, q) => t + q.x, 0) / m, r = Math.sqrt(dug.reduce((t, q) => t + (q.y - oy) ** 2 + (q.x - ox) ** 2, 0)), k = [0, 1, 2].map(() => new Float64Array(2 * m));
  dug.forEach((q, i) => { k[0][2 * i] = k[1][2 * i + 1] = 1 / Math.sqrt(m); k[2][2 * i] = (q.x - ox) / r; k[2][2 * i + 1] = -(q.y - oy) / r; }); return k;
};
function mesafeEkle(N, b, n, olc, sira, fd) {
  for (const o of olc) {
    const u = uzaklik(o.a, o.b) || 1e-9, e = (o.a.y - o.b.y) / u, f = (o.a.x - o.b.x) / u, w = 1 / (o.s * o.s * fd * fd), l = w * (o.d - u), i = sira.get(o.a.id), j = sira.get(o.b.id), k = [i, i + 1, j, j + 1], c = [e, f, -e, -f];
    for (let p = 0; p < 4; p++) { b[k[p]] += c[p] * l; for (let q = 0; q < 4; q++) N[k[p] * n + k[q]] += w * c[p] * c[q]; }
  }
}
// Her mesafenin düzeltmesi (v), denetim payı (r), ölçünlü sapması (t) ve kendi hatasının tahmini (sapma)
function denetle(olc, sira, g, fd) {
  let k2 = 0, serbest = 0;
  for (const o of olc) {
    const u = uzaklik(o.a, o.b) || 1e-9, e = (o.a.y - o.b.y) / u, f = (o.a.x - o.b.x) / u, i = sira.get(o.a.id), j = sira.get(o.b.id), k = [i, i + 1, j, j + 1], c = [e, f, -e, -f], s = o.s * fd; let q = 0;
    for (let p = 0; p < 4; p++) for (let r = 0; r < 4; r++) q += c[p] * c[r] * g(k[p], k[r]);
    o.v = o.d - u; o.r = Math.max(0, 1 - q / (s * s)); o.t = o.r > 1e-3 ? Math.abs(o.v) / (s * Math.sqrt(o.r)) : 0; o.sapma = o.r > 1e-3 ? o.v / o.r : o.v; k2 += (o.v / s) ** 2; serbest += o.r;
  }
  return { k2, serbest };
}

// Biçimi bozmadan (yalnızca kaydırma, döndürme ve gerekiyorsa ayna) eldeki yerlere oturtur. y doğu, x kuzey.
function oturt(dug, yon) {
  const sonra = (p, s, k) => ({ y: k.ty + k.c * s * p.y - k.d * p.x, x: k.tx + k.d * s * p.y + k.c * p.x });
  const coz = (l, hedef, s) => {
    const W = l.length, o = { y: 0, x: 0, Y: 0, X: 0 }; for (const q of l) { const h = hedef(q); o.y += s * q.y / W; o.x += q.x / W; o.Y += h.y / W; o.X += h.x / W; }
    let a = 0, b = 0; for (const q of l) { const h = hedef(q), y = s * q.y - o.y, x = q.x - o.x, Y = h.y - o.Y, X = h.x - o.X; a += y * Y + x * X; b += y * X - x * Y; }
    const r = Math.hypot(a, b) || 1, k = { c: a / r, d: b / r }; k.ty = o.Y - k.c * o.y + k.d * o.x; k.tx = o.X - k.d * o.y - k.c * o.x;
    k.kare = l.reduce((t, q) => t + uzaklik(sonra(q, s, k), hedef(q)) ** 2, 0); return k;
  };
  const sol = (a, b, c) => (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) > 0, bul = i => dug.find(q => q.id === i);
  const eski = dug.filter(q => q.eski), bil = dug.filter(q => q.bilinen), gps = dug.filter(q => q.gps), yer = eski.length >= 2 ? eski : bil.length >= 2 ? bil : gps;
  if (yer.length < 2) return null;
  const hedef = eski.length >= 2 ? q => q.eski : bil.length >= 2 ? q => q.bilinen : q => q.gps;
  // Ayna: mesafeler bir biçimle onun aynadaki görüntüsünü ayırt edemez; önce kullanıcının yanıtı, yoksa eldeki yerler karar verir
  let s = 1, soru = null;
  if (yon && bul(yon.a) && bul(yon.b) && bul(yon.c)) s = sol(bul(yon.a), bul(yon.b), bul(yon.c)) === yon.sol ? 1 : -1;
  else {
    const l = eski.length >= 3 ? eski : gps, h = eski.length >= 3 ? q => q.eski : q => q.gps, olcu = eski.length >= 3 ? 0.1 : GPS_ARASI;
    const k1 = l.length >= 3 ? coz(l, h, 1).kare : 0, k2 = l.length >= 3 ? coz(l, h, -1).kare : 0; if (k2 < k1) s = -1;
    if (Math.abs(k1 - k2) / (2 * olcu * olcu) < 7) { // kanıt zayıf: kullanıcıya sorulur
      let en = null; for (let i = 0; i < dug.length; i++) for (let j = 0; j < dug.length; j++) for (let k = 0; k < dug.length; k++) if (i !== j && j !== k && i < k) { const [a, b, c] = [dug[i], dug[j], dug[k]], u = uzaklik(a, b), yuk = Math.abs((b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y)) / Math.max(u, uzaklik(a, c), uzaklik(b, c)); if (!en || yuk > en.yuk) en = { a: a.id, b: b.id, c: c.id, yuk }; }
      soru = en;
    }
  }
  let l = yer, k = coz(l, hedef, s);
  if (yer === gps) for (let t = 0; t < 3 && l.length > 4; t++) { // tek tük sapıtan GPS okuması bütün çizimi kaydırmasın
    const f = l.map(q => uzaklik(sonra(q, s, k), q.gps)), o = [...f].sort((a, b) => a - b)[f.length >> 1], yeni = l.filter((q, i) => f[i] <= Math.max(8, 3 * o)); if (yeni.length === l.length || yeni.length < 4) break; l = yeni; k = coz(l, hedef, s);
  }
  if (yer === gps && bil.length === 1) { const p = sonra(bil[0], s, k); k.ty += bil[0].bilinen.y - p.y; k.tx += bil[0].bilinen.x - p.x; } // yönü GPS, yeri bilinen nokta verir
  // Bütünün haritadaki hatası: yer hatası ve dönme hatasının en uzak noktadaki payı
  const ob = l.map(q => sonra(q, s, k)), oy = ob.reduce((t, q) => t + q.y, 0) / ob.length, ox = ob.reduce((t, q) => t + q.x, 0) / ob.length, r2 = ob.reduce((t, q) => t + (q.y - oy) ** 2 + (q.x - ox) ** 2, 0), uzak = Math.max(...dug.map(q => uzaklik(sonra(q, s, k), { y: oy, x: ox })));
  const h = yer === bil ? 2.45 * Math.hypot(bil[0].bilinen.s / Math.sqrt(bil.length), bil[0].bilinen.s / Math.sqrt(r2) * uzak)
    : Math.hypot(bil.length === 1 ? 0.1 : Math.sqrt(l.reduce((t, q) => t + (q.gps?.hata ?? 5) ** 2, 0) / l.length), GPS_ARASI / Math.sqrt(r2) * uzak);
  return { cevir: q => sonra(q, s, k), hata: h, soru, dayanak: yer === eski ? 'eski' : yer === bil ? 'bilinen' : bil.length ? 'bilinen1' : 'gps' };
}

// Çözülmüş iki nokta arası: uzunluğu, koordinatlara etkisi (k: sıra, c: katsayı) ve hesaptan gelen değişkesi (q)
function ara({ ag, D }, a, b) {
  const p = D.get(a), r = D.get(b), u = uzaklik(p, r) || 1e-9, i = ag.sira.get(a), j = ag.sira.get(b), e = (p.y - r.y) / u, f = (p.x - r.x) / u, z = { a, b, u, k: [i, i + 1, j, j + 1], c: [e, f, -e, -f] }; z.q = ortak(ag, z, z); return z;
}
const ortak = (ag, p, r) => { let t = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) t += p.c[i] * r.c[j] * ag.g(p.k[i], r.k[j]); return t; };
/* Ölçülmemiş aralardan (cift: [[a, b]]) hangisi ölçülürse en zayıf denetlenen mesafenin denetimi en çok artar?
   Denetimi esik'in altında olan mesafelere en zayıfından başlayarak bakar; en az 0,04 artıran bulunmazsa null döner. */
export function denetimArtir(sonuc, cift, alet = 'serit', esik = 1) {
  const { ag } = sonuc, aday = cift.map(([a, b]) => ara(sonuc, a, b)); for (const z of aday) z.w = (ALET[alet].hata(z.u) * ag.fd) ** 2 + z.q;
  for (const o of [...ag.olc].sort((p, q) => p.r - q.r).slice(0, 12)) {
    if (o.r >= esik) return null; const m = ara(sonuc, o.a.id, o.b.id), s2 = (o.s * ag.fd) ** 2; let en = null;
    for (const z of aday) { const r = o.r + ortak(ag, m, z) ** 2 / (s2 * z.w); if (!en || r > en.r + 1e-9) en = { a: z.a, b: z.b, u: z.u, r, once: o.r }; }
    if (en && en.r >= o.r + 0.04) return en;
  }
  return null;
}

// Ölçmeden önce: bu noktalar arasında bu mesafeler ölçülürse en büyük hata ne olur? nokta: [{ id, y, x }], cift: [[id, id]]
export function agTahmin(nokta, cift, alet = 'serit') {
  const dug = nokta.map(q => ({ ...q })), n = 2 * dug.length, sira = new Map(dug.map((q, i) => [q.id, 2 * i])), bul = new Map(dug.map(q => [q.id, q])), olc = cift.map(([a, b]) => { const p = bul.get(a), q = bul.get(b), d = uzaklik(p, q); return { a: p, b: q, d, s: ALET[alet].hata(d) }; });
  const N = new Float64Array(n * n); mesafeEkle(N, new Float64Array(n), n, olc, sira, 1); const T = icZorlama(dug); let c = 0; for (let i = 0; i < n; i++) c += N[i * n + i] / n;
  for (const k of T) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) N[i * n + j] += c * k[i] * k[j];
  if (!ayristir(N, n)) return { r95: Infinity, denetim: 0 };
  const Q = tersi(N, n); for (const k of T) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Q[i * n + j] -= k[i] * k[j] / c;
  denetle(olc, sira, (i, j) => Q[i * n + j], 1);
  return { r95: Math.max(...dug.map((q, k) => r95(Math.max(0, Q[2 * k * n + 2 * k]), Math.max(0, Q[(2 * k + 1) * n + 2 * k + 1]), Q[2 * k * n + 2 * k + 1]))), denetim: Math.min(...olc.map(o => o.r)) };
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

/* ---- Serbest kot: bilinen kot yokken. Kot farkları hortumdan, bütünün yüksekliği GPS'ten gelir ----
   dugum: [{ id, gps: { z, hata } | null, bilinen: z | null, eski: z | null }] */
export function serbestKot({ dugum, hortum }) {
  const D = new Map(dugum.map(q => [q.id, q])), olc = hortum.filter(h => D.has(h.a) && D.has(h.b) && h.a !== h.b).map(h => ({ id: h.id, a: h.a, b: h.b, f: h.sa - h.sb }));
  const atla = new Set(), suphe = [], nokta = new Map(), w = 1 / HORTUM_HATASI ** 2; let yerHata = null;
  for (let tur = 0; tur < 20; tur++) {
    const kul = olc.filter(o => !atla.has(o.id)), grup = new Map(), bul = i => { while (grup.get(i) !== i) i = grup.get(i); return i; };
    for (const o of kul) { for (const i of [o.a, o.b]) if (!grup.has(i)) grup.set(i, i); grup.set(bul(o.a), bul(o.b)); }
    const kume = new Map(); for (const i of grup.keys()) { const k = bul(i); if (!kume.has(k)) kume.set(k, []); kume.get(k).push(i); }
    if (!kume.size) break;
    const eskiSay = l => l.filter(i => D.get(i).eski != null).length, [uye, ...kalan] = [...kume.values()].sort((p, q) => eskiSay(q) - eskiSay(p) || q.length - p.length);
    const n = uye.length, sira = new Map(uye.map((i, k) => [i, k])), ic = kul.filter(o => sira.has(o.a)), N = new Float64Array(n * n).fill(w / n), b = new Float64Array(n);
    for (const o of ic) { const i = sira.get(o.a), j = sira.get(o.b); N[i * n + i] += w; N[j * n + j] += w; N[i * n + j] -= w; N[j * n + i] -= w; b[i] -= w * o.f; b[j] += w * o.f; }
    if (!ayristir(N, n)) break;
    const z = yerineKoy(N, n, b), Q = tersi(N, n).map(v => v - 1 / (w * n)); let k2 = 0, en = null;
    for (const o of ic) { const i = sira.get(o.a), j = sira.get(o.b), v = o.f - (z[j] - z[i]), c = HORTUM_HATASI ** 2 - (Q[i * n + i] + Q[j * n + j] - 2 * Q[i * n + j]); k2 += w * v * v; if (c > 1e-8) { const p = lnP1(Math.abs(v) / Math.sqrt(c)); if (p < SUPHE && (!en || p < en.p)) en = { p, id: o.id, fark: v * HORTUM_HATASI ** 2 / c }; } }
    if (en) { atla.add(en.id); suphe.push({ tur: 'hortum', id: en.id, fark: en.fark }); continue; }
    const buyut = Math.sqrt(Math.max(1, carpan2(k2, ic.length - n + 1))), sec = f => uye.filter(i => f(D.get(i)) != null), ort = (l, f) => l.reduce((t, i) => t + f(D.get(i)) - z[sira.get(i)], 0) / l.length;
    const e = sec(q => q.eski), k = sec(q => q.bilinen), g = sec(q => q.gps), fark = e.length ? ort(e, q => q.eski) : k.length ? ort(k, q => q.bilinen) : g.length ? ort(g, q => q.gps.z) : null;
    yerHata = k.length ? 0.1 : g.length ? Math.sqrt(g.reduce((t, i) => t + D.get(i).gps.hata ** 2, 0) / g.length) : null;
    for (const i of uye) { const j = sira.get(i), e95 = 1.96 * Math.sqrt(Math.max(0, Q[j * n + j])) * buyut; nokta.set(i, { z: fark == null ? null : z[j] + fark, e95, dayanak: n, durum: fark == null ? 'kotsuz' : e95 > SINIR ? 'asiyor' : 'tamam' }); }
    for (const l of kalan) for (const i of l) nokta.set(i, { z: null, e95: null, dayanak: l.length, durum: 'ayri' });
    break;
  }
  return { serbest: true, nokta, suphe, kotu: new Set(), atla, yerHata };
}
