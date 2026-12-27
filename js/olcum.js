// Bir noktanın çok sayıda okumadan ortalamasını çıkarır.
// Okuma: { enlem, boylam, hata, h, hHata, zaman }  (hata: telefonun bildirdiği yatay hata, m)
const RAD = Math.PI / 180;
const medyan = d => { const s = [...d].sort((p, q) => p - q), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

// İki konum arasındaki küçük farkı metreye çevirir (doğu, kuzey).
export function fark(o, r) {
  const s = Math.sin(o.enlem * RAD), w = 1 - 0.00669438 * s * s;
  return {
    d: (r.boylam - o.boylam) * RAD * 6378137 / Math.sqrt(w) * Math.cos(o.enlem * RAD),
    k: (r.enlem - o.enlem) * RAD * 6378137 * (1 - 0.00669438) / (w * Math.sqrt(w))
  };
}

export class Olcum {
  constructor() { this.okumalar = []; }

  ekle(r) {
    const son = this.okumalar[this.okumalar.length - 1];
    if (son && son.zaman === r.zaman) return false;
    this.okumalar.push(r);
    return true;
  }

  sonuc() {
    const o = this.okumalar;
    if (!o.length) return null;
    const ilk = o[0], p = o.map(r => fark(ilk, r));
    // Sapan okumaları ayıkla: ortancadan çok uzak ya da telefonun kendisinin de zayıf dediği okumalar
    const md = medyan(p.map(q => q.d)), mk = medyan(p.map(q => q.k)), mh = medyan(o.map(r => r.hata));
    const uz = p.map(q => Math.hypot(q.d - md, q.k - mk));
    const sinir = Math.max(3 * 1.4826 * medyan(uz), 2);
    let al = o.map((r, i) => uz[i] <= sinir && r.hata <= 2 * mh);
    if (al.filter(Boolean).length < Math.min(3, o.length)) al = o.map(() => true);

    const sec = o.filter((_, i) => al[i]);
    let tw = 0, en = 0, bo = 0;
    for (const r of sec) { const w = 1 / Math.max(r.hata, 0.01) ** 2; tw += w; en += w * r.enlem; bo += w * r.boylam; }
    const s = { enlem: en / tw, boylam: bo / tw, n: sec.length, toplam: o.length, alinan: al };
    s.dagilim = Math.sqrt(sec.reduce((t, r) => { const q = fark(s, r); return t + q.d * q.d + q.k * q.k; }, 0) / sec.length);
    // Ortalama almak telefonun ortak kaymasını gidermez; bu yüzden hata hiçbir zaman telefonun bildirdiğinin altına indirilmez.
    s.hata = Math.max(medyan(sec.map(r => r.hata)), s.dagilim);

    const z = sec.filter(r => r.h != null && isFinite(r.h));
    s.h = null; s.hHata = null;
    if (z.length) {
      let wz = 0, h = 0;
      for (const r of z) { const w = 1 / Math.max(r.hHata || 10, 0.01) ** 2; wz += w; h += w * r.h; }
      s.h = h / wz;
      const sap = Math.sqrt(z.reduce((t, r) => t + (r.h - s.h) ** 2, 0) / z.length);
      const bild = z.filter(r => r.hHata > 0).map(r => r.hHata);
      s.hHata = bild.length ? Math.max(medyan(bild), sap) : null;
    }
    s.daginik = s.dagilim > Math.max(4, medyan(sec.map(r => r.hata)));
    return s;
  }
}
