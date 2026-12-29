// Tek noktanın mesafelerden kabaca yeri, hangi noktalara ölçmenin iyi olacağı ve NetCAD nokta listesi okuma.
// Kesin koordinat ve hata hesabı ag.js'dedir.
export const SINIR = 0.07;   // m. Kabul sınırı: hata, %95 olasılıkla bu değerin altında kalmalı.
export const EN_AZ = 4;      // kabul için en az mesafe: üçü yeri bulur, dördüncüsü yanlış okumayı yakalar
export const COZUM = 3;      // yeri bulmaya yeten mesafe

// İki okuma arasındaki en büyük fark (m): çelik şerit metre için hata sınırı eşitliği.
export const okumaSiniri = d => 0.005 * Math.sqrt(d) + 0.00015 * d + 0.015;
// Tek mesafenin ortalama hatası (m).
export const ALET = {
  serit: { ad: 'Şerit metre', hata: d => okumaSiniri(d) / 3 },
  lazer: { ad: 'Lazermetre', hata: () => 0.01 }
};
// Bilinen noktanın ortalama hatası (m): hy yatay (iki eksen birlikte), hz kot.
export const KAYNAK = {
  harita: { ad: 'Halihazır haritadan', hy: 0.07, hz: 0.07 },
  olculen: { ad: 'Harita birimi ölçtü', hy: 0.03, hz: 0.04 }
};
export const uzaklik = (p, k) => Math.hypot(p.y - k.y, p.x - k.x);
const topHata = (r, d, alet) => Math.sqrt(ALET[alet].hata(d) ** 2 + r.hy * r.hy / 2);

// Hata elipsinden %95 hata yarıçapı (qy, qx varyans, qb kovaryans)
export function r95(qy, qx, qb) {
  const o = (qy + qx) / 2, f = Math.hypot((qy - qx) / 2, qb), b = Math.sqrt(o + f), k = b > 0 ? Math.sqrt(Math.max(0, o - f)) / b : 0;
  return b * (1.960790 + 0.004071 * k + 0.114276 * k * k + 0.371625 * k ** 3);
}

// Noktanın geometrisinden normal denklemler. ref: [{ y, x, s }]
function normal(ref, p) {
  let a = 0, b = 0, c = 0; const u = [];
  for (const r of ref) {
    const dy = p.y - r.y, dx = p.x - r.x, d = Math.hypot(dy, dx) || 1e-9, i = dy / d, j = dx / d, w = 1 / (r.s * r.s);
    a += w * i * i; b += w * i * j; c += w * j * j; u.push([i, j, w, d]);
  }
  return { a, b, c, D: a * c - b * b, u };
}
const cozulur = n => n.D > 1e-6 * (n.a + n.c) ** 2;

// denetim: her ölçünün diğerleriyle ne kadar denetlendiği (0: hiç, 1: tam)
function hata(n) {
  const qy = n.c / n.D, qx = n.a / n.D, qb = -n.b / n.D;
  return { r95: r95(qy, qx, qb), denetim: n.u.map(([i, j, w]) => 1 - w * (i * i * qy + 2 * i * j * qb + j * j * qx)) };
}

function yinele(ref, p0) {
  let p = { y: p0.y, x: p0.x };
  for (let t = 0; t < 40; t++) {
    const n = normal(ref, p); if (!cozulur(n)) return null;
    let ly = 0, lx = 0; ref.forEach((r, i) => { const [a, b, w, d] = n.u[i], l = r.d - d; ly += w * a * l; lx += w * b * l; });
    let dy = (n.c * ly - n.b * lx) / n.D, dx = (n.a * lx - n.b * ly) / n.D; const h = Math.hypot(dy, dx);
    if (h > 20) { dy *= 20 / h; dx *= 20 / h; }
    p = { y: p.y + dy, x: p.x + dx }; if (h < 1e-5) break;
  }
  p.k = ref.reduce((t, r) => t + ((r.d - uzaklik(p, r)) / r.s) ** 2, 0);
  return isFinite(p.k) ? p : null;
}

// İki çemberin kesişimleri (kesişmiyorsa aradaki en yakın yer)
function kesisim(p, q) {
  const vy = q.y - p.y, vx = q.x - p.x, D = Math.hypot(vy, vx); if (D < 0.05) return [];
  const a = (p.d * p.d - q.d * q.d + D * D) / (2 * D), h = Math.max(0.01, Math.sqrt(Math.max(0, p.d * p.d - a * a))), y = p.y + a * vy / D, x = p.x + a * vx / D;
  return [{ y: y + h * vx / D, x: x - h * vy / D }, { y: y - h * vx / D, x: x + h * vy / D }];
}

// Noktanın kabaca yeri. ref: [{ y, x, d, s }] (s: mesafenin ve bilinen noktanın birlikte hatası), gps: { y, x, hata } | null
// Dönen yerin belirsiz alanı doğruysa hattın iki yanında da uygun yer vardır ve telefon ayıramamıştır.
export function kabaYer(ref, gps = null) {
  if (ref.length < 2) return null;
  const aday = gps ? [gps] : [], cozum = [], ekle = p => { if (p && !cozum.some(c => uzaklik(c, p) < 0.3)) cozum.push(p); };
  const m = Math.min(ref.length, 8); for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) aday.push(...kesisim(ref[i], ref[j]));
  if (ref.length === 2) for (const a of aday.slice(gps ? 1 : 0)) ekle({ ...a, k: ref.reduce((t, r) => t + ((r.d - uzaklik(a, r)) / r.s) ** 2, 0) });
  else for (const a of aday) ekle(yinele(ref, a));
  if (!cozum.length) return null;
  cozum.sort((p, q) => p.k - q.k);
  let p = cozum[0], belirsiz = false;
  const rakip = cozum.find((c, i) => i && c.k - p.k < 11);
  if (rakip) {
    if (gps && uzaklik(rakip, p) > 2.5 * gps.hata) { if (uzaklik(rakip, gps) < uzaklik(p, gps)) p = rakip; } else belirsiz = true;
  }
  const n = normal(ref, p);
  return { y: p.y, x: p.x, belirsiz, zayif: !cozulur(n) || hata(n).r95 > 1 };
}

// ---- Nereye ölçülmeli? (ölçmeden önce geometriden) ----
export function tahmin(noktalar, konum, alet = 'serit') {
  const ref = noktalar.map(p => ({ y: p.y, x: p.x, s: topHata(p, uzaklik(p, konum), alet) })), n = normal(ref, konum);
  if (!cozulur(n)) return { r95: Infinity, enAzDenetim: 0 };
  const h = hata(n); return { r95: h.r95, enAzDenetim: ref.length > 2 ? Math.min(...h.denetim) : 0 };
}
// Metrenin yettiği noktalardan konumu en iyi saran k tanesi. secili: zaten ölçülmüş olanlar
export function onerilenler(bilinen, konum, { alet = 'serit', boy = 50, k = 4, secili = [] } = {}) {
  const a = bilinen.filter(p => !secili.includes(p)).map(p => ({ p, u: uzaklik(p, konum) })).filter(q => q.u >= 1.5 && q.u <= boy).sort((q, r) => q.u - r.u).slice(0, 14).map(q => q.p);
  const gerek = Math.max(1, k - secili.length); if (a.length <= gerek) return a;
  let en = null; const secim = [];
  const dene = bas => {
    if (secim.length === gerek) { const t = tahmin([...secili, ...secim], konum, alet), puan = t.r95 + (t.enAzDenetim < 0.2 ? 0.05 : 0); if (!en || puan < en.puan - 1e-9) en = { puan, secim: [...secim] }; return; }
    for (let i = bas; i <= a.length - (gerek - secim.length); i++) { secim.push(a[i]); dene(i + 1); secim.pop(); }
  };
  dene(0); return en.secim;
}
const YON = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
export const yon = (p, k) => YON[Math.round((Math.atan2(p.y - k.y, p.x - k.x) * 180 / Math.PI + 360) / 45) % 8];

// ---- NetCAD nokta listesi okuma ----
const sayiMi = s => /^[+-]?\d+([.,]\d+)?$/.test(s), sayi = s => parseFloat(s.replace(',', '.'));
export function listeOku(metin) {
  const nokta = [], hatali = []; let ters = false, dilimli = false, no = 0;
  for (const ham of metin.replace(/^\ufeff/, '').split(/\r?\n|\r/)) {
    const s = ham.trim(); if (!s || /^[#;*]/.test(s)) continue;
    let k = /[;\t]/.test(s) ? s.split(/[;\t]+/) : s.split(/\s+/); if (k.length < 2) k = s.split(',');
    k = k.map(q => q.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
    // İlk iki büyük sayı koordinattır; adı sayı olan noktalarda ad atlanmaz
    const buyuk = q => q != null && sayiMi(q) && Math.abs(sayi(q)) >= 100000; let i = k.findIndex((q, j) => buyuk(q) && buyuk(k[j + 1]));
    if (i < 0) { hatali.push(ham); continue; }
    if (i === 0 && buyuk(k[2])) i = 1;
    let y = sayi(k[i]), x = sayi(k[i + 1]); const z = k[i + 2] != null && sayiMi(k[i + 2]) ? sayi(k[i + 2]) : null;
    if (y > 3.5e6 && y < 5e6 && x < 1e6) { [y, x] = [x, y]; ters = true; }
    if (y >= 1e6 && y < 1e8 && y % 1e6 >= 1e5) { y %= 1e6; dilimli = true; }
    if (!(y > 1e5 && y < 9e5 && x > 3.5e6 && x < 5e6)) { hatali.push(ham); continue; }
    no++; nokta.push({ ad: (i > 0 ? k.slice(0, i).join('_') : 'B' + no).slice(0, 24), y, x, z: z != null && z > -500 && z < 6000 && z !== 0 ? z : null });
  }
  return { nokta, hatali, ters, dilimli };
}
