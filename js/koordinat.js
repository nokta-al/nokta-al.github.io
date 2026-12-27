// Koordinat dönüşümü: enlem/boylam -> Y (sağa), X (yukarı).
// GRS80 elipsoidi, Transversal Mercator, 6. dereceden Krüger serisi (Karney 2011).
import { JEOIT } from './jeoit-tr.js';

const a = 6378137, f = 1 / 298.257222101;
const n = f / (2 - f), e = Math.sqrt(f * (2 - f));
const n2 = n * n, n3 = n2 * n, n4 = n3 * n, n5 = n4 * n, n6 = n5 * n;
const A = a / (1 + n) * (1 + n2 / 4 + n4 / 64 + n6 / 256);
const ALFA = [
  n / 2 - 2 / 3 * n2 + 5 / 16 * n3 + 41 / 180 * n4 - 127 / 288 * n5 + 7891 / 37800 * n6,
  13 / 48 * n2 - 3 / 5 * n3 + 557 / 1440 * n4 + 281 / 630 * n5 - 1983433 / 1935360 * n6,
  61 / 240 * n3 - 103 / 140 * n4 + 15061 / 26880 * n5 + 167603 / 181440 * n6,
  49561 / 161280 * n4 - 179 / 168 * n5 + 6601661 / 7257600 * n6,
  34729 / 80640 * n5 - 3418889 / 1995840 * n6,
  212378941 / 319334400 * n6
];
const RAD = Math.PI / 180;

export function tm(enlem, boylam, dom, k0) {
  const t = Math.tan(enlem * RAD), dl = (boylam - dom) * RAD;
  const kok = Math.sqrt(1 + t * t);
  const s = Math.sinh(e * Math.atanh(e * t / kok));
  const t1 = t * Math.sqrt(1 + s * s) - s * kok;
  const xi1 = Math.atan2(t1, Math.cos(dl));
  const eta1 = Math.asinh(Math.sin(dl) / Math.sqrt(t1 * t1 + Math.cos(dl) ** 2));
  let xi = xi1, eta = eta1;
  for (let j = 1; j <= 6; j++) {
    xi += ALFA[j - 1] * Math.sin(2 * j * xi1) * Math.cosh(2 * j * eta1);
    eta += ALFA[j - 1] * Math.cos(2 * j * xi1) * Math.sinh(2 * j * eta1);
  }
  return { y: 500000 + k0 * A * eta, x: k0 * A * xi };
}

// Türkiye'de kullanılan dilimler. 3 derece: ölçek 1, 6 derece (UTM): ölçek 0,9996.
export const SISTEMLER = [
  ...[27, 30, 33, 36, 39, 42, 45].map(d => ({ id: 'tm' + d, ad: `ITRF96, 3 derece, DOM ${d}`, kisa: `DOM ${d}`, dom: d, k0: 1, genis: 1.5 })),
  ...[27, 33, 39, 45].map((d, i) => ({ id: 'utm' + (35 + i), ad: `ITRF96, 6 derece, dilim ${35 + i} (DOM ${d})`, kisa: `6° dilim ${35 + i}`, dom: d, k0: 0.9996, genis: 3 }))
];
export const sistem = id => SISTEMLER.find(s => s.id === id) || SISTEMLER[3];

export function onerilenSistem(boylam) {
  const d = Math.min(45, Math.max(27, Math.round(boylam / 3) * 3));
  return 'tm' + d;
}
export const projeksiyon = (enlem, boylam, id) => { const s = sistem(id); return tm(enlem, boylam, s.dom, s.k0); };

// Seçilen dilimin dışında mı? (dilim kenarında 0,3 derecelik pay bırakılır)
export const dilimDisi = (boylam, id) => { const s = sistem(id); return Math.abs(boylam - s.dom) > s.genis + 0.3; };

// EGM96 jeoit yüksekliği (m). Türkiye çevresi dışında null.
export function jeoit(enlem, boylam) {
  const g = JEOIT, i = (enlem - g.lat0) / g.adim, j = (boylam - g.lon0) / g.adim;
  if (!(i >= 0 && j >= 0 && i <= g.ny - 1 && j <= g.nx - 1)) return null;
  const i0 = Math.min(Math.floor(i), g.ny - 2), j0 = Math.min(Math.floor(j), g.nx - 2), u = i - i0, v = j - j0;
  const c = (r, s) => g.cm[r * g.nx + s];
  return ((1 - u) * ((1 - v) * c(i0, j0) + v * c(i0, j0 + 1)) + u * ((1 - v) * c(i0 + 1, j0) + v * c(i0 + 1, j0 + 1))) / 100;
}

// Telefonun verdiği yüksekliği kota (deniz seviyesinden yükseklik) çevirir.
// tur 'deniz': iPhone zaten deniz seviyesine göre verir. tur 'elipsoit': Android, jeoit düşülür.
export function kot(yukseklik, tur, enlem, boylam) {
  if (yukseklik == null || !isFinite(yukseklik)) return null;
  if (tur === 'deniz') return yukseklik;
  const N = jeoit(enlem, boylam);
  return N == null ? null : yukseklik - N;
}
