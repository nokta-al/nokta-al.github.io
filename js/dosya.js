// Dışa aktarma: NetCAD (NCN), DXF, Excel (CSV), Google Earth (KML).
// Noktalar { ad, kod, y, x, z, hata, hHata, enlem, boylam, n, dagilim, sure, zaman, not, metre } biçiminde gelir. z yoksa null.
// metre: doğruysa nokta metreyle ölçülmüştür, değilse telefonun GPS'iyle. Bilinen nokta yoksa (serbest) hata noktaların
// birbirine göre hatasıdır; yerHata çizimin bütününün haritadaki hatasıdır.
const TR = { ğ: 'g', Ğ: 'G', ş: 's', Ş: 'S', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ü: 'u', Ü: 'U', ç: 'c', Ç: 'C', â: 'a', Â: 'A', î: 'i', Î: 'I', û: 'u', Û: 'U' };

// NetCAD ve CAD programları Türkçe harfleri sürüme göre bozabildiği için adlar düz harfe çevrilir, boşluk alt çizgi olur.
export const duz = s => String(s ?? '').replace(/[^\x00-\x7f]/g, c => TR[c] ?? '').trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_.\-+]/g, '');
const SON = '\r\n';

export function ncn(noktalar) {
  const g = Math.max(4, ...noktalar.map(p => (duz(p.ad) || 'N').length));
  return noktalar.map(p => [
    (duz(p.ad) || 'N').padEnd(g), p.y.toFixed(3).padStart(11), p.x.toFixed(3).padStart(12), (p.z ?? 0).toFixed(3).padStart(9)
  ].join(' ') + SON).join('');
}

export const tabaka = (kod, metre) => { const k = duz(kod).toUpperCase(), on = metre ? 'METRE' : 'NOKTA'; return k ? on + '_' + k : on; };

export function dxf(noktalar, { hataDairesi = false, yazi = 1 } = {}) {
  const c = [], w = (k, v) => c.push(String(k), String(v)), s = v => v.toFixed(3);
  const kodlar = [...new Set(noktalar.map(p => tabaka(p.kod, p.metre)))].sort();
  const RENK = [5, 3, 1, 6, 4, 30, 200, 94, 8];
  const katman = [['0', 7], ...kodlar.map((k, i) => [k, RENK[i % RENK.length]]), ['NOKTA_ADI', 7], ['NOKTA_KOTU', 8]];
  if (hataDairesi) katman.push(['HATA_DAIRESI', 9]);
  const ys = noktalar.map(p => p.y), xs = noktalar.map(p => p.x), zs = noktalar.map(p => p.z ?? 0);

  w(0, 'SECTION'); w(2, 'HEADER');
  w(9, '$ACADVER'); w(1, 'AC1009');
  w(9, '$INSBASE'); w(10, '0.0'); w(20, '0.0'); w(30, '0.0');
  w(9, '$EXTMIN'); w(10, s(Math.min(...ys))); w(20, s(Math.min(...xs))); w(30, s(Math.min(...zs)));
  w(9, '$EXTMAX'); w(10, s(Math.max(...ys))); w(20, s(Math.max(...xs))); w(30, s(Math.max(...zs)));
  w(9, '$PDMODE'); w(70, 34);
  w(9, '$PDSIZE'); w(40, '0.6');
  w(0, 'ENDSEC');

  w(0, 'SECTION'); w(2, 'TABLES');
  w(0, 'TABLE'); w(2, 'LTYPE'); w(70, 1);
  w(0, 'LTYPE'); w(2, 'CONTINUOUS'); w(70, 0); w(3, 'Solid line'); w(72, 65); w(73, 0); w(40, '0.0');
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'LAYER'); w(70, katman.length);
  for (const [ad, renk] of katman) { w(0, 'LAYER'); w(2, ad); w(70, 0); w(62, renk); w(6, 'CONTINUOUS'); }
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'STYLE'); w(70, 1);
  w(0, 'STYLE'); w(2, 'STANDARD'); w(70, 0); w(40, '0.0'); w(41, '1.0'); w(50, '0.0'); w(71, 0); w(42, '1.0'); w(3, 'txt'); w(4, '');
  w(0, 'ENDTAB');
  w(0, 'ENDSEC');

  w(0, 'SECTION'); w(2, 'BLOCKS'); w(0, 'ENDSEC');

  w(0, 'SECTION'); w(2, 'ENTITIES');
  const metin = (k, y, x, z, boy, t) => { w(0, 'TEXT'); w(8, k); w(10, s(y)); w(20, s(x)); w(30, s(z)); w(40, s(boy)); w(1, t); };
  for (const p of noktalar) {
    const z = p.z ?? 0;
    w(0, 'POINT'); w(8, tabaka(p.kod, p.metre)); w(10, s(p.y)); w(20, s(p.x)); w(30, s(z));
    metin('NOKTA_ADI', p.y + 0.6 * yazi, p.x + 0.2 * yazi, z, yazi, duz(p.ad) || 'N');
    if (p.z != null) metin('NOKTA_KOTU', p.y + 0.6 * yazi, p.x - 1.1 * yazi, z, 0.8 * yazi, p.z.toFixed(2));
    if (hataDairesi) { w(0, 'CIRCLE'); w(8, 'HATA_DAIRESI'); w(10, s(p.y)); w(20, s(p.x)); w(30, s(z)); w(40, s(Math.max(p.hata, 0.001))); }
  }
  w(0, 'ENDSEC'); w(0, 'EOF');
  return c.join(SON) + SON;
}

const iki = v => String(v).padStart(2, '0');
export const tarih = z => { const d = new Date(z); return `${iki(d.getDate())}.${iki(d.getMonth() + 1)}.${d.getFullYear()}`; };
export const saat = z => { const d = new Date(z); return `${iki(d.getHours())}:${iki(d.getMinutes())}`; };

export function csv(noktalar) {
  const v = (n, b) => n == null ? '' : n.toFixed(b).replace('.', ',');
  // Hücre içindeki ayraçlar tırnaklanır; =, +, -, @ ile başlayan yazı Excel'de formül sayılmasın diye başına ' konur.
  const y = t => { let s = String(t ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const bas = ['Nokta', 'Kod', 'Yöntem', 'Y (sağa)', 'X (yukarı)', 'Z (kot)', 'Yatay hata (± m)', 'Kot hatası (± m)', 'Haritadaki yer hatası (± m)', 'Enlem', 'Boylam', 'Okuma ya da mesafe sayısı', 'Dağılım (m)', 'Süre (sn)', 'Tarih', 'Saat', 'Not'];
  const sat = noktalar.map(p => [y(p.ad), y(p.kod), p.metre ? 'Metre' : 'GPS', v(p.y, 3), v(p.x, 3), v(p.z, 3), v(p.hata, p.metre ? 3 : 1), v(p.z == null ? null : p.hHata, p.metre ? 3 : 1), v(p.metre ? p.yerHata : p.hata, 1), v(p.enlem, 8), v(p.boylam, 8), p.n, p.metre ? '' : v(p.dagilim, 2), p.metre ? '' : p.sure, tarih(p.zaman), saat(p.zaman), y(p.not)].join(';'));
  return '\ufeff' + [bas.join(';'), ...sat].join(SON) + SON;
}

export function kml(noktalar, baslik) {
  const h = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const n = (v, b) => v == null ? '-' : v.toFixed(b).replace('.', ',');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${h(baslik)}</name>\n` +
    noktalar.map(p => `<Placemark><name>${h(p.ad)}</name><description>${h([p.kod, `Y ${n(p.y, 2)}`, `X ${n(p.x, 2)}`, `Z ${n(p.z, 2)}`, p.metre ? `metreyle ölçüldü, ${p.serbest ? 'öbür noktalara göre ' : ''}hata ${n(p.hata * 100, 1)} cm${p.yerHata ? `, haritadaki yeri ±${n(p.yerHata, 1)} m` : ''}` : `tahmini hata ±${n(p.hata, 1)} m`, p.not].filter(Boolean).join('\n'))}</description><Point><coordinates>${p.boylam.toFixed(8)},${p.enlem.toFixed(8)},0</coordinates></Point></Placemark>`).join('\n') +
    '\n</Document></kml>\n';
}

export function dosyaAdi(proje, uzanti, z = Date.now()) {
  const d = new Date(z);
  return `${duz(proje).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'proje'}_${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}.${uzanti}`;
}
