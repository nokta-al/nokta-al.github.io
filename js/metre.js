// Metre bölümü: noktaların arası metreyle, kot farkı su hortumuyla ölçülür; GPS noktaları bununla düzeltilir.
// Hesap ag.js'dedir, sıradaki ölçüyü sira.js seçer, burada ekranların işleyişi vardır.
import { SISTEMLER, sistem, projeksiyon, geriProjeksiyon, haritaOlcegi, kot as kotHesapla } from './koordinat.js';
import { SINIR, EN_AZ, KAYNAK, okumaSiniri, uzaklik, onerilenler, yon, listeOku } from './kestirme.js';
import { AG_EN_AZ, serbestCoz, serbestKot, yatayCoz, kotCoz, eklenince, kotEklenince } from './ag.js';
import { siradakiler, saglama, YAKIN, UZAK } from './sira.js';
import { kimlik, yeniProje, yatayMesafe } from './depo.js';
import { duz } from './dosya.js';

const EN_COK = 3000;                 // yüklenebilecek bilinen nokta sayısı
const ONERILEN = 5;                  // bilinen nokta yokken en az nokta sayısı: dördü şekli kurar, beşincisi denetler
const IYI_SAYI = 8;                  // haritadan alınan bilinen noktalarda önerilen en az sayı
const HORTUM_SINIRI = 0.02;          // m, iki hortum okuması arasındaki en büyük fark
const virgul = (v, b) => v.toFixed(b).replace('.', ',').replace('-', '−');
export const cm = v => v >= 1 ? virgul(v, 2) + ' m' : virgul(v * 100, 1) + ' cm';
const kabaCm = v => v >= 1 ? virgul(v, 2) + ' m' : Math.round(v * 100) + ' cm', arti = v => v >= 1 ? `±${Math.round(v)} m` : `±${Math.max(1, Math.round(v * 100))} cm`;
const metreOku = s => { const t = s.trim().replace(',', '.'); return /^\d{1,4}(\.\d{0,4})?$|^\.\d{1,4}$/.test(t) ? parseFloat(t) : NaN; };

// c: app.js'in verdiği ortak işler
export function metreKur(c) {
  const { $, yap, depo, proje, sis, kaydet, tost } = c;
  const ayar = () => depo.ayar;
  let bellek = null, acik = null, olcu = null, hortumu = null;

  /* ---------- Hesap ---------- */
  function hesap() {
    const p = proje(), s = sis();
    if (bellek && bellek.p === p && bellek.s === s && bellek.d === c.degisim()) return bellek;
    const gps = new Map(), gpsKot = new Map(), yer = (n, hata) => n.enlem == null ? null : { ...projeksiyon(n.enlem, n.boylam, s), hata: Math.max(5, hata || 10) }; // telefon hatasını küçük gösterebilir
    for (const n of p.noktalar) { gps.set(n.id, yer(n, n.hata)); const z = kotHesapla(n.h, n.hTur, n.enlem, n.boylam); if (z != null) gpsKot.set(n.id, { z, hata: Math.max(5, n.hHata || 10) }); }
    for (const t of p.yeni) gps.set(t.id, yer(t, t.gpsHata));
    const ort = l => l.length ? l.reduce((t, v) => t + v, 0) / l.length : null, kendi = [...p.noktalar, ...p.yeni];
    const y = ort([...p.bilinen, ...[...gps.values()].filter(Boolean)].map(q => q.y)), z = ort(p.bilinen.filter(b => b.z != null).map(b => b.z)) ?? ort([...gpsKot.values()].map(q => q.z)) ?? 0, olcek = y == null ? 1 : haritaOlcegi(y, s, z);
    const mesafe = p.mesafe.map(m => ({ ...m, d: yatayMesafe(m.d1, m.d2, m.dh) })), hortum = p.hortum.map(h => ({ id: h.id, a: h.a, b: h.b, sa: (h.sa + h.sa2) / 2, sb: (h.sb + h.sb2) / 2 }));
    const olculen = new Set([...p.mesafe, ...p.hortum].flatMap(m => [m.a, m.b])), bil = p.bilinen.length < 3 ? p.bilinen : p.bilinen.filter(b => olculen.has(b.id));
    const eski = new Map((p.cerceve?.nokta ?? []).map(q => [q.id, { ...projeksiyon(q.enlem, q.boylam, s), z: q.z }]));
    // Bilinen nokta yoksa ya da yetmiyorsa serbest ağ; en az 3 bilinen noktaya ölçülmüşse onlara bağlı çözüm
    let yatay = serbestCoz({ dugum: [...kendi.map(n => ({ id: n.id, gps: gps.get(n.id), bilinen: null, eski: eski.get(n.id) ?? null })), ...bil.map(b => ({ id: b.id, gps: null, bilinen: { y: b.y, x: b.x, s: KAYNAK[b.kaynak].hy / Math.SQRT2 }, eski: null }))], mesafe, olcek, yon: p.yon });
    if (p.bilinen.length >= 3) {
      const yeni = new Set(p.yeni), bagli = yatayCoz({ bilinen: p.bilinen, yeni: kendi.filter(n => yeni.has(n) || olculen.has(n.id)).map(n => ({ id: n.id, gps: gps.get(n.id) })), mesafe, olcek });
      const say = k => [...k.nokta.values()].filter(n => !n.sabit && n.r95 != null).length; if (say(bagli) >= say(yatay)) yatay = bagli;
    }
    const serbest = !!yatay.serbest, kot = serbest ? serbestKot({ dugum: [...kendi, ...bil].map(n => ({ id: n.id, gps: gpsKot.get(n.id) ?? null, bilinen: n.kaynak ? n.z : null, eski: eski.get(n.id)?.z ?? null })), hortum }) : kotCoz({ bilinen: p.bilinen, yeni: kendi, hortum });
    return bellek = { p, s, d: c.degisim(), olcek, yatay, kot, gps, mesafe, olculen, bil, serbest, sira: null };
  }
  const bul = id => proje().noktalar.find(q => q.id === id) || proje().yeni.find(q => q.id === id) || proje().bilinen.find(q => q.id === id);
  const bilinenMi = id => proje().bilinen.some(q => q.id === id);
  const benim = (tur, id) => proje()[tur].filter(m => m.a === id || m.b === id), arasi = (tur, a, b) => proje()[tur].find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a));
  const obur = (m, id) => m.a === id ? m.b : m.a;
  // Bu bölümde gösterilen noktalar: bilinen nokta yokken hepsi, varken yalnızca onlara ölçülenler
  const dugumler = () => { const p = proje(), h = hesap(); return [...p.noktalar.filter(n => h.serbest || h.olculen.has(n.id)), ...p.yeni].sort((a, b) => a.zaman - b.zaman); };
  // Noktanın eldeki en iyi yeri
  function yeri(id) {
    const h = hesap(), b = proje().bilinen.find(q => q.id === id), n = h.yatay.nokta.get(id), agda = h.yatay.ag?.sira.has(id); if (b && (!agda || n?.y == null)) return { y: b.y, x: b.x, hata: 0.1, hesapli: !h.serbest };
    if (n?.y != null) return { y: n.y, x: n.x, hata: n.r95 ?? 0.3, hesapli: true };
    const g = hesap().gps.get(id); return g ? { ...g } : null;
  }
  // Serbest ağda sıradaki mesafeler
  function sira() {
    const h = hesap(); if (h.sira) return h.sira;
    const yer = new Map(); for (const n of [...proje().noktalar, ...proje().yeni, ...h.bil]) { const k = yeri(n.id); if (k) yer.set(n.id, k); }
    return h.sira = siradakiler({ yer, mesafe: h.mesafe, sonuc: h.yatay, alet: ayar().alet });
  }
  // Çözülmüş noktalar, dışa aktarma biçiminde
  function noktalar() {
    const h = hesap(), s = h.serbest;
    return [...proje().noktalar, ...proje().yeni].map(t => {
      const n = h.yatay.nokta.get(t.id); if (n?.r95 == null || n.y == null) return null;
      const k = h.kot.nokta.get(t.id), g = geriProjeksiyon(n.y, n.x, h.s);
      return { id: t.id, metre: true, serbest: s, ad: t.ad, kod: t.kod, not: t.not, zaman: t.zaman, y: n.y, x: n.x, z: k?.durum === 'tamam' ? k.z : null, hata: n.r95, yerHata: s ? h.yatay.yerHata : null, hHata: k?.e95 ?? null, kotYerHata: s ? h.kot.yerHata : null, enlem: g.enlem, boylam: g.boylam, n: n.gecerli, dagilim: 0, sure: 0, kabul: n.durum === 'tamam', kotVar: !!k };
    }).filter(Boolean);
  }
  // Çizimin haritadaki yeri ilk gönderişte sabitlenir. Yoksa her yeni nokta GPS ortalamasını değiştirir, sonraki dosya öncekiyle çakışmazdı.
  function sabitle() {
    const p = proje(), h = hesap(), l = noktalar().filter(q => q.kabul); if (!h.serbest || l.length < 4 || h.yatay.dayanak === 'bilinen') return; // yeri bilinen noktalar veriyorsa zaten oynamaz
    p.cerceve = { zaman: p.cerceve?.zaman ?? Date.now(), nokta: l.map(q => ({ id: q.id, enlem: +q.enlem.toFixed(11), boylam: +q.boylam.toFixed(11), z: q.z == null ? null : +q.z.toFixed(4) })) };
    let en = null; for (let i = 0; i < Math.min(l.length, 12); i++) for (let j = i + 1; j < Math.min(l.length, 12); j++) for (let k = j + 1; k < Math.min(l.length, 12); k++) { const [a, b, q] = [l[i], l[j], l[k]], v = (b.y - a.y) * (q.x - a.x) - (b.x - a.x) * (q.y - a.y); if (!en || Math.abs(v) > Math.abs(en.v)) en = { a, b, q, v }; }
    p.yon = { a: en.a.id, b: en.b.id, c: en.q.id, sol: en.v > 0 }; kaydet();
  }

  /* ---------- Durum sözleri ---------- */
  const mYaz = v => v == null ? '' : arti(v);
  function kisaDurum(id) {
    const h = hesap(), n = h.yatay.nokta.get(id), az = h.serbest ? AG_EN_AZ : EN_AZ;
    switch (n?.durum) {
      case 'tamam': return [cm(n.r95), ''];
      case 'yon': return [cm(n.r95), ''];
      case 'asiyor': return [`${cm(n.r95)}, sınırın üstünde`, 'zayif'];
      case 'eksik': case undefined: return [n && n.say >= az ? 'bağlantısı eksik' : `${Math.max(1, az - (n?.say ?? 0))} mesafe daha`, ''];
      case 'uzak': return ['yeri şüpheli', 'zayif'];
      case 'konumsuz': return ['GPS yeri yok', 'zayif'];
      case 'zayif': return h.serbest ? ['bir mesafe daha', ''] : ['başka yönden ölçün', 'zayif'];
      case 'belirsiz': return ['başka yönden ölçün', 'zayif'];
      default: return ['ölçü tutmuyor', 'zayif'];
    }
  }
  const sapmaSozu = (id, kim) => { const h = hesap(), m = benim('mesafe', id).find(q => h.yatay.mesafe.get(q.id)?.supheli), b = h.yatay.mesafe.get(m?.id); return m ? `${kim ? kim + ' ile ' : ''}${bul(obur(m, id)).ad} ${kim ? 'arası' : 'mesafesi'} öbür ölçülerle yaklaşık ${kabaCm(Math.abs(b.sapma ?? 0))} uyuşmuyor. Yeniden ölçün ya da silin.` : 'Mesafelerden biri öbürleriyle uyuşmuyor.'; };
  function durumYaz(t) {
    const h = hesap(), n = h.yatay.nokta.get(t.id); if (h.serbest) return serbestDurum(t, n);
    const o = oneriler(t).filter(q => q.r95)[0], ad = o && o.a.ad;
    if (n.durum === 'tamam') return [cm(n.r95), '7 cm sınırının altında. Nokta NetCAD dosyasına girer.', true];
    if (n.durum === 'asiyor') return [cm(n.r95), !o ? '7 cm sınırının üstünde. Yakında ölçülmemiş bilinen nokta kalmadı; yeni bilinen nokta ekleyin ya da başka noktalar da ölçün, hepsi birlikte hesaplandığı için hata düşer.'
      : o.r95 <= SINIR ? `7 cm sınırının üstünde. ${ad} noktasına da ölçün, ${cm(o.r95)} olur.` : `7 cm sınırının üstünde. ${ad} noktasına da ölçün, ${cm(o.r95)} olur; ardından başka bir noktaya daha.`];
    if (n.durum === 'eksik') { const k = Math.max(1, EN_AZ - n.say); return [`${n.say} / ${EN_AZ}`, n.say ? `Koordinat için ${k} bilinen noktaya daha ölçün.` : `Noktanın çevresine dağılmış ${EN_AZ} bilinen noktaya ölçün.`]; }
    if (n.durum === 'belirsiz') return ['—', 'Ölçtüğünüz noktalar aynı hizada, bu yüzden nokta hattın iki yanında da olabilir. Hattın dışındaki bir noktaya da ölçün.'];
    if (n.durum === 'zayif') return [n.r95 ? cm(n.r95) : '—', 'Ölçülen noktalar aynı doğrultuda kalıyor. Başka yöndeki bir noktaya da ölçün.'];
    if (n.durum === 'uzak') return [cm(n.r95), `Hesaplanan yer, telefonun gösterdiği yerden ${Math.round(n.gpsFark)} m uzakta. Bilinen noktaların adlarını karıştırdıysanız düzeltin. Noktayı başka yerdeyken açtıysanız yerini yeniden alın.`];
    if (n.durum === 'supheli') return ['Ölçü tutmuyor', sapmaSozu(t.id)];
    return ['Ölçü tutmuyor', 'Mesafeler birbiriyle uyuşmuyor, hangisinin yanlış olduğu belli değil. Bir noktaya daha ölçün ya da mesafeleri yenileyin.'];
  }
  function serbestDurum(t, n) {
    const h = hesap();
    switch (n.durum) {
      case 'tamam': return [cm(n.r95), 'Öbür noktalara göre hatası. Nokta NetCAD dosyasına girer.', true];
      case 'yon': return [cm(n.r95), 'Öbür noktalara göre hatası. Dosyaya girmesi için Metre sayfasındaki sağ-sol sorusunu yanıtlayın.'];
      case 'asiyor': return [cm(n.r95), '7 cm sınırının üstünde. Başka bir noktaya daha ölçün.'];
      case 'zayif': return [n.r95 ? cm(n.r95) : `${n.say} / ${AG_EN_AZ}`, h.yatay.ag?.dug.length === 4 ? 'Dört nokta ölçüleri denetlemeye yetmiyor. Beşinci bir nokta alıp buna ve öbürlerine ölçün.' : 'Mesafelerden biri denetlenemiyor. Başka yöndeki bir noktaya da ölçün.'];
      case 'belirsiz': return ['—', 'Ölçtüğünüz noktalar aynı hizada, bu yüzden nokta hattın iki yanında da olabilir. Hattın dışındaki bir noktaya da ölçün.'];
      case 'konumsuz': return ['—', 'Noktaların GPS yeri yok. Noktaları GPS bölümünden alın.'];
      case 'supheli': return ['Ölçü tutmuyor', sapmaSozu(t.id)];
      case 'tutmuyor': return ['Ölçü tutmuyor', 'Mesafelerden biri yanlış, hangisi olduğu belli değil. Bir noktaya daha ölçün ya da mesafeleri yenileyin.'];
      default: return n.say >= AG_EN_AZ ? [`${n.say}`, 'Mesafe tamam, ama ölçtüğünüz noktaların birbirine bağlantısı eksik. Metre sayfasındaki sırayı izleyin.'] : [`${n.say} / ${AG_EN_AZ}`, `En az ${AG_EN_AZ} noktaya ölçülmeli.`];
    }
  }
  const kotKaynagi = () => proje().bilinen.some(b => b.z != null && b.kaynak === 'harita') || !proje().bilinen.length ? 'harita' : 'olculen';
  function kotGerek(k) { let e = k.e95, n = 0; while ((e > SINIR || k.dayanak + n < 2) && n < 20) { e = kotEklenince({ e95: e }, kotKaynagi()); n++; } return n; }
  function kotYaz(t) {
    const h = hesap(), k = h.kot.nokta.get(t.id);
    if (h.serbest) {
      if (!k) return 'Kot yok. Yakındaki bir noktayla yükseklik farkını su hortumuyla ölçün.';
      if (k.durum === 'ayri') return 'Bu noktanın hortum ölçüsü öbürlerine bağlanmıyor. Kotu olan bir noktayla da ölçün.';
      if (k.z == null) return 'Yükseklik farkı ölçüldü, ama noktaların hiçbirinde GPS yüksekliği yok.';
      return `Kot ${virgul(k.z, 3)} m. Öbür noktalara göre hatası ${cm(k.e95)}${k.durum === 'tamam' ? '' : ', 7 cm sınırının üstünde; başka bir noktayla da ölçün'}. ${h.kot.yerHata > 1 ? 'Kotların bütünü birkaç metre kaymış olabilir.' : ''}`.trim();
    }
    if (!k) return benim('hortum', t.id).length ? 'Kot yok. Bağladığınız noktaların hiçbirinin kotu bilinmiyor.' : 'Kot yok. Kotu bilinen bir noktadan su hortumuyla taşıyın.';
    const z = `Kot ${virgul(k.z, 3)} m, hata ${cm(k.e95)}. `;
    if (k.durum === 'tamam') return z + 'Dosyaya girer.';
    if (k.durum === 'tutmuyor') return z + 'Bağlanan iki kot birbirini tutmuyor. Bir bilinen kot daha bağlayın.';
    const n = kotGerek(k); return z + (k.dayanak < 2 ? 'Tek bilinen kota bağlı olduğu için denetlenemiyor. ' : '7 cm sınırının üstünde. ') + `Hortumla ${n} bilinen kot daha bağlayın; bağlantı herhangi bir noktadan olabilir.`;
  }

  /* ---------- Hangi noktaya ölçmeli? ---------- */
  function oneriler(t, kac = 3) {
    const h = hesap(), yer = yeri(t.id);
    if (h.serbest) return sira().satir.filter(q => (q.a === t.id || q.b === t.id) && !q.tekrar).slice(0, kac).map(q => { const i = obur(q, t.id), k = yeri(i); return { a: { id: i, ad: bul(i).ad }, u: q.u, r95: q.r95, yon: yer && k ? yon(k, yer) : '' }; });
    if (!yer) return [];
    const var_ = new Set(benim('mesafe', t.id).map(m => obur(m, t.id))), p = proje(), alet = ayar().alet, n = h.yatay.nokta.get(t.id);
    const hepsi = [...p.bilinen.filter(b => !h.yatay.nokta.get(b.id)?.kotu).map(b => ({ id: b.id, ad: b.ad, y: b.y, x: b.x, hy: KAYNAK[b.kaynak].hy })),
      ...dugumler().filter(q => q !== t && h.yatay.nokta.get(q.id).durum === 'tamam').map(q => { const n = h.yatay.nokta.get(q.id); return { id: q.id, ad: q.ad, y: n.y, x: n.x, hy: n.r95 / 1.73 }; })];
    const icinde = m => hepsi.filter(a => !var_.has(a.id) && uzaklik(a, yer) <= m), gerek = n.r95 != null ? 1 : Math.max(1, EN_AZ - var_.size);
    const boy = icinde(YAKIN).length < gerek ? UZAK : YAKIN; let aday = icinde(boy); const bil = aday.filter(a => bilinenMi(a.id));
    if (n.r95 == null && bil.length + var_.size >= EN_AZ) aday = bil; // yeter sayıda bilinen nokta varsa önce onlar
    if (n.r95 != null) return aday.map(a => ({ a, ...eklenince(h.yatay, t.id, a, alet) })).filter(q => q.u >= 1.5).sort((q, r) => q.r95 - r.r95).slice(0, kac).map(q => ({ ...q, yon: yon(q.a, yer) }));
    const secili = hepsi.filter(a => var_.has(a.id));
    return onerilenler([...aday, ...secili], yer, { alet, boy, k: Math.max(EN_AZ, secili.length + 1), secili }).map(a => ({ a, u: uzaklik(a, yer), yon: yon(a, yer) })).sort((q, r) => q.u - r.u);
  }
  // Serbest ağda kotu olmayan noktalar: en yakın kotlu noktaya bağlanır
  function kotSirasi() {
    const h = hesap(), l = [...dugumler(), ...h.bil].filter(n => h.yatay.ag?.sira.has(n.id)).map(n => ({ n, k: yeri(n.id) })), var_ = l.filter(q => h.kot.nokta.get(q.n.id)?.z != null), yok = l.filter(q => !var_.includes(q)), satir = [];
    for (const q of yok) { const en = (var_.length ? var_ : yok).filter(r => r !== q).map(r => ({ a: r.n.id, b: q.n.id, u: uzaklik(r.k, q.k) })).sort((p, r) => p.u - r.u)[0]; if (en && !satir.some(s => s.a === en.b && s.b === en.a)) satir.push(en); }
    satir.sort((p, q) => p.u - q.u); return { satir: var_.length ? satir : satir.slice(0, 1), var: var_.length, yok: yok.length };
  }
  // Telefon bilinen noktalardan çok uzaktaysa projenin dilimi yanlış olabilir
  function dilimBak(liste) {
    const o = c.okuma(); if (!o || !liste.length) return null;
    const uz = id => { const k = projeksiyon(o.enlem, o.boylam, id); return liste.reduce((t, p) => Math.min(t, uzaklik(p, k)), Infinity); };
    const simdi = uz(sis()); if (simdi < 3000) return null;
    const en = SISTEMLER.map(s => ({ s, u: uz(s.id) })).sort((a, b) => a.u - b.u)[0];
    return { uzak: simdi, oneri: en.u < 3000 ? en.s : null };
  }

  /* ---------- Bölümün ana sayfası ---------- */
  // Serbest ağın genel durumu ve sıradaki iş
  function genel() {
    const p = proje(), h = hesap(), s = sira(), ag = h.yatay.ag, kendi = dugumler(), n = kendi.length, D = t => h.yatay.nokta.get(t.id), ilk = s.satir[0];
    const al = ['Nokta al', () => c.sekmeAc('olc')], olc = ilk && [`${bul(ilk.a).ad} ile ${bul(ilk.b).ad} arasını ${ilk.tekrar ? 'yeniden ölç' : 'ölç'}`, () => mesafeAc(ilk.a, ilk.b, ilk.tekrar)];
    // Yanlış okunmuş olabilecek mesafeler önce yenilenir; yeniden ölçülüp aynı çıkan listeden düşer
    const im = ilk?.tekrar && arasi('mesafe', ilk.a, ilk.b), iq = im && h.yatay.suphe.find(z => z.sapma?.has(im.id));
    if (iq) {
      const l = p.mesafe.filter(z => iq.sapma.has(z.id) && !z.teyit), u = iq.sapma.get(im.id);
      return { bas: 'Ölçü tutmuyor', soz: l.length > 1 ? `${ve(l.map(ikiAd))} mesafelerinden biri yanlış. Sırayla yeniden ölçün.` : `${bul(ilk.a).ad} ile ${bul(ilk.b).ad} arası öbür ölçülerle${u ? ` yaklaşık ${kabaCm(Math.abs(u))}` : ''} uyuşmuyor.`, dugme: olc };
    }
    if (h.yatay.hepsiSupheli || s.neden === 'tutmuyor') return { bas: 'Ölçü tutmuyor', soz: 'Bu noktaların arasındaki mesafelerden biri yanlış, hangisi olduğu belli değil. Sırayla yeniden ölçün.', dugme: olc || al };
    if (!ag) {
      if (n < 4) return { bas: `${n} / ${ONERILEN}`, soz: `En az ${ONERILEN} nokta alın. Aralarını ölçmeye şimdiden başlayabilirsiniz.`, dugme: al, hepsi: true };
      if (!olc) return { bas: 'Noktalar uzak', soz: `Birbirine ${UZAK} m’den yakın dört nokta yok. Araya nokta alın.`, dugme: al };
      const k = s.satir.filter(q => !q.tekrar).length; return { bas: `${Math.max(0, 6 - k)} / 6`, soz: 'Başlangıç için dört noktanın arasındaki altı mesafe gerekir. Sırayla ölçün.', dugme: olc };
    }
    const kotu = kendi.find(t => D(t).durum === 'tutmuyor'), dis = kendi.filter(t => D(t).r95 == null), ust = kendi.filter(t => ['asiyor', 'zayif'].includes(D(t).durum) && D(t).r95 != null);
    const sup = kendi.find(t => D(t).durum === 'supheli');
    if (sup) return { bas: 'Ölçü tutmuyor', soz: `${sup.ad} noktasının mesafelerinden biri yanlış, ama yeniden ölçünce hepsi aynı çıktı. Bir noktaya daha ölçün.`, dugme: olc && [ilk.a, ilk.b].includes(sup.id) ? olc : ['Noktayı aç', () => ac(sup.id)] };
    if (kotu) return { bas: 'Ölçü tutmuyor', soz: `${kotu.ad} noktasının mesafelerinden biri yanlış. ${olc ? 'Bir noktaya daha ölçün, program yanlış olanı bulsun.' : 'Mesafelerini yeniden ölçün.'}`, dugme: olc || ['Noktayı aç', () => ac(kotu.id)] };
    if (dis.length) return { bas: `${n - dis.length} / ${n}`, soz: olc ? 'nokta tamam. Kalanları da sırayla ölçün.' : `nokta tamam. ${dis.slice(0, 3).map(t => t.ad).join(', ')} öbür noktalara ${UZAK} m’den uzak; araya bir nokta daha alın.`, dugme: olc || al };
    if (ust.length) {
      const e = Math.max(...ust.map(t => D(t).r95));
      if (olc) return { bas: cm(e), soz: ust.some(t => D(t).durum === 'asiyor') ? 'En büyük hata 7 cm sınırının üstünde. Bir mesafe daha ölçün.' : 'Ölçülerden biri denetlenemiyor. Bir mesafe daha ölçün.', dugme: olc };
      return { bas: cm(e), soz: n === 4 ? 'Dört nokta ölçüleri denetlemeye yetmiyor. Beşinci bir nokta alın.' : 'Noktalar dar ve uzun bir şeritte kalıyor. Şeridin dışından da, örneğin yolun karşısından, bir iki nokta alın.', dugme: al };
    }
    if (ilk?.denetim) return { bas: cm(Math.max(...kendi.map(t => D(t).r95))), iyi: true, soz: 'Hata sınırın altında. Mesafelerden biri az denetleniyor, yanlış okunmuşsa belli olmaz. Bir mesafe daha ölçün.', dugme: olc };
    const bek = h.bil.filter(b => !ag.sira.has(b.id)); if (bek.length && olc && bek.some(b => [ilk.a, ilk.b].includes(b.id))) return { bas: `${h.bil.length - bek.length} / ${h.bil.length}`, soz: `bilinen nokta ölçüldü. ${h.bil.length > 1 ? 'İkisi de ölçülünce' : 'Ölçülünce'} çizim gerçek yerine oturur.`, dugme: olc };
    const e = Math.max(...kendi.map(t => D(t).r95)), yer = h.yatay.dayanak === 'bilinen' ? 'Çizim bilinen noktalara oturdu.' : 'Çizimin bütünü haritada birkaç metre kaymış olabilir.';
    if (h.yatay.soru) return { bas: cm(e), soz: 'Ölçüler tamam. Dosya için yukarıdaki sağ-sol sorusunu yanıtlayın.', dugme: null };
    const sg = saglama({ sonuc: h.yatay, mesafe: h.mesafe, alet: ayar().alet }), k = kotSirasi().satir[0];
    if (k) return { bas: cm(e), iyi: true, soz: `${n} noktanın birbirine göre en büyük hatası. Sırada kotlar var. Kot istemiyorsanız Gönder bölümüne geçin.`, dugme: [`${bul(k.a).ad} ile ${bul(k.b).ad} kot farkını ölç`, () => hortumAc(k.a, k.b)], kot: true, saglama: sg };
    return { bas: cm(e), iyi: true, soz: `${n} noktanın birbirine göre en büyük hatası. ${yer}`, dugme: ['NetCAD’e gönder', () => c.sekmeAc('gonder')], saglama: sg };
  }
  const aralik = q => { const a = yeri(q.a), b = yeri(q.b); return a && b ? `yaklaşık ${Math.round(q.u)} m, ${yon(b, a)}` : ''; }, ikiAd = q => `${bul(q.a).ad} – ${bul(q.b).ad}`, ve = l => l.length > 3 ? `${l.slice(0, 3).join(', ')} ve ${l.length - 3} başka ara` : l.length > 1 ? `${l.slice(0, -1).join(', ')} ve ${l.at(-1)}` : l[0];

  function goster() {
    const p = proje(), bos = !p.noktalar.length && !p.yeni.length && !p.bilinen.length;
    $('mBos').hidden = !bos; $('mDolu').hidden = bos; $('mGiris').hidden = !bos;
    if (bos) return;
    const h = hesap(), f = h.serbest, haber = [], s = h.yatay.soru;
    if (f && s) { const yanit = sol => () => { p.yon = { a: s.a, b: s.b, c: s.c, sol }; kaydet(); c.yenile(); }; haber.push([`${bul(s.a).ad} noktasının üstünde durup ${bul(s.b).ad} noktasına bakın. ${bul(s.c).ad} hangi yanınızda kalıyor?`, ['Solda', yanit(true)], ['Sağda', yanit(false)]]); }
    const d = p.bilinen.length ? dilimBak(p.bilinen) : null;
    if (d) haber.push([d.oneri ? `Bilinen noktalar ${d.oneri.kisa} dilimine uyuyor, proje ise ${sistem(sis()).kisa}.` : `Telefon, bilinen noktalardan ${d.uzak >= 10000 ? Math.round(d.uzak / 1000) : virgul(d.uzak / 1000, 1)} km uzakta. Alanda değilseniz sorun yok.`, d.oneri && [`${d.oneri.kisa} yap`, () => { p.sistem = d.oneri.id; kaydet(); c.yenile(); }]]);
    if (!f && p.bilinen.filter(b => b.kaynak === 'olculen').length < 4 && p.bilinen.length < IYI_SAYI) haber.push([`${p.bilinen.length} bilinen nokta var. 7 cm’nin altına inmek için haritadan en az ${IYI_SAYI} nokta yükleyin.`, ['Ekle', yukleAc]]);
    if (!f && p.cerceve) haber.push(['Noktalar artık bilinen noktalara göre hesaplanıyor. Daha önce NetCAD’e gönderdiklerinizi yeniden gönderin.', ['Tamam', () => { p.cerceve = null; kaydet(); c.yenile(); }]]);
    if (f) { // bilinen noktalar serbest ağa katılmışsa
      const k = h.bil.filter(b => h.yatay.ag?.sira.has(b.id));
      if (k.length >= 2 && h.yatay.dayanak === 'eski') haber.push(['Bilinen noktalar da ölçüldü. Çizim gerçek yerine oturtulabilir; NetCAD’e yeniden göndermeniz gerekir.', ['Oturt', yeriCoz]]);
      if (k.length === 2) { const [a, b] = k.map(q => h.yatay.D.get(q.id)), u = uzaklik(a, b) - uzaklik(k[0], k[1]); if (Math.abs(u) > 0.25) haber.push([`${k[0].ad} ile ${k[1].ad} arası haritayla ${kabaCm(Math.abs(u))} uyuşmuyor. Koordinatlarını kontrol edin.`, ['Aç', () => ac(k[0].id)]]); }
    }
    for (const q of h.yatay.suphe) if (q.tur === 'mesafe' && f && q.teyit && !q.rakip.length) { const m = p.mesafe.find(z => z.id === q.id); haber.push([`${bul(m.a).ad} ile ${bul(m.b).ad} arası yeniden ölçülünce aynı çıktı, ama öbür ölçülerle ${kabaCm(Math.abs(q.fark))} uyuşmuyor. Hesaba katılmıyor.`, ['Aç', () => mesafeAc(m.a, m.b)]]); }
    for (const q of h.yatay.suphe) if (q.tur === 'bilinen') haber.push([`${bul(q.id).ad} haritadaki yerini tutmuyor (yaklaşık ${kabaCm(q.fark)}). Hesaba katılmıyor.`, ['Aç', () => ac(q.id)]]);
    for (const q of h.kot.suphe) { const m = q.tur === 'hortum' && p.hortum.find(z => z.id === q.id); haber.push(m ? [`${bul(m.a).ad} ile ${bul(m.b).ad} arasındaki hortum ölçüsü tutmuyor (yaklaşık ${kabaCm(Math.abs(q.fark))}).`, ['Aç', () => hortumAc(m.a, m.b)]] : [`${bul(q.id).ad} noktasının kotu öbürlerini tutmuyor (yaklaşık ${kabaCm(Math.abs(q.fark))}). Hesaba katılmıyor.`, ['Aç', () => ac(q.id)]]); }
    $('mHaber').replaceChildren(...haber.map(([yazi, ...dugme]) => yap('li', {}, yap('span', { textContent: yazi }), ...dugme.filter(Boolean).map(([ad, is]) => { const b = yap('button', { type: 'button', textContent: ad }); b.onclick = is; return b; }))));

    $('mGenel').hidden = $('mSiraAlan').hidden = $('mKotGenel').hidden = !f; let dugme = ['Yeni nokta', yeniNokta];
    if (f) {
      const g = genel(), l = sira().satir.slice(g.hepsi ? 0 : 1, 5), k = kotSirasi(); dugme = g.dugme;
      $('mGenelBas').textContent = g.bas; $('mGenelBas').className = 'sonuc' + (/\d/.test(g.bas) ? ' sayi' : ''); $('mGenelSoz').textContent = g.soz; $('mGenel').classList.toggle('iyi', !!g.iyi);
      const s = g.saglama; $('mSiraAlan').hidden = !l.length && !s; $('mSiraBas').textContent = s ? 'Sağlama' : 'Sonraki mesafeler'; $('mSiraSoz').hidden = !s; $('mSira').replaceChildren(...s ? [satir(ikiAd(s), `${virgul(s.u / h.olcek, 2)} m çıkmalı`, 'Ölç', 'git', () => mesafeAc(s.a, s.b))] : l.map(q => satir(ikiAd(q), aralik(q), q.tekrar ? 'Yenile' : 'Ölç', 'git', () => mesafeAc(q.a, q.b, q.tekrar))));
      $('mKotGenel').hidden = !h.yatay.ag || h.yatay.hepsiSupheli; const e = Math.max(0, ...[...h.kot.nokta.values()].map(q => q.e95 ?? 0));
      $('mKotGenelSoz').textContent = !k.var ? 'Noktalar arasındaki yükseklik farkını su hortumuyla ölçün. Ölçülmeyen noktanın kotu dosyada 0 yazar.' : k.yok ? `${k.yok} noktanın kotu yok. Sıradakini yanındaki kotlu noktayla ölçün.` : `Bütün noktaların kotu var. Birbirine göre en büyük hata ${cm(e)}.${h.kot.yerHata > 1 ? ' Kotların bütünü birkaç metre kaymış olabilir.' : ''}`;
      $('mKotSira').replaceChildren(...k.satir.slice(g.kot ? 1 : 0, 3).map(q => satir(ikiAd(q), aralik(q), 'Ölç', 'git', () => hortumAc(q.a, q.b))));
    }
    $('mYeni').hidden = !dugme; if (dugme) { $('mYeni').textContent = dugme[0]; $('mYeni').onclick = dugme[1]; }
    const l = dugumler().reverse(); $('mListeBas').hidden = !f || !l.length;
    $('mListe').replaceChildren(...l.map(t => { const [yazi, sinif] = kisaDurum(t.id), k = h.kot.nokta.get(t.id); return satir(t.ad, [t.kod, k?.durum === 'tamam' ? `kot ${virgul(k.z, 2)}` : 'kot yok'].filter(Boolean).join(', '), yazi, sinif, () => ac(t.id)); }));
    $('mIlk').hidden = f || l.length > 0; $('mBilinen').textContent = p.bilinen.length ? `Bilinen noktalar (${p.bilinen.length})` : 'Bilinen nokta ekle';
    $('mCerceve').hidden = !(f && p.cerceve && h.yatay.dayanak === 'eski');
  }
  function yeriCoz() {
    const p = proje(), e = { cerceve: p.cerceve, yon: p.yon }; p.cerceve = null; kaydet(); c.yenile();
    tost('Çizimin yeri yeniden hesaplandı. NetCAD’e bütün noktaları yeniden gönderin.', 'Geri al', () => { Object.assign(p, e); kaydet(); c.yenile(); });
  }
  $('mYerCoz').onclick = yeriCoz;
  $('mBasla').onclick = () => c.sekmeAc('olc');
  function satir(ad, alt, sag, sinif, is) {
    const b = yap('button', { type: 'button' }, yap('span', { className: 'a' }, yap('b', { textContent: ad }), alt ? yap('small', { textContent: alt }) : ''), yap('span', { className: 'h ' + (sinif || ''), textContent: sag }));
    b.onclick = is; return yap('li', {}, b);
  }

  /* ---------- Kroki ---------- */
  function kroki() {
    const p = proje(), h = hesap(), kul = new Set(p.mesafe.flatMap(m => [m.a, m.b])), o = c.okuma(), ben = o && o.hata < 1000 ? { ...projeksiyon(o.enlem, o.boylam, sis()), hata: o.hata } : null;
    const bil = p.bilinen.map(b => { const kotu = !!h.yatay.nokta.get(b.id)?.kotu, k = yeri(b.id); return { id: b.id, ad: b.ad, y: k.y, x: k.x, hata: 0, tur: 'bilinen', dolu: kul.has(b.id) && !kotu, uyari: kotu }; });
    const yeni = dugumler().map(t => { const k = yeri(t.id), d = h.yatay.nokta.get(t.id)?.durum; return k && { id: t.id, ad: t.ad, y: k.y, x: k.x, hata: 0, tur: 'metre', dolu: d === 'tamam' || d === 'yon', uyari: ['supheli', 'tutmuyor', 'uzak'].includes(d) }; }).filter(Boolean);
    const yer = new Map([...bil, ...yeni].map(q => [q.id, q])), ilk = h.serbest ? sira().satir[0] : null;
    const cizgiler = [...(ilk && !ilk.tekrar ? [{ a: ilk.a, b: ilk.b, sirada: true }] : []), ...p.mesafe].map(m => ({ p: yer.get(m.a), q: yer.get(m.b), sirada: m.sirada, supheli: h.yatay.mesafe.get(m.id)?.supheli })).filter(k => k.p && k.q);
    // İlk görünüm: üzerinde çalışılan yer
    const is = [...yeni, ...bil.filter(b => kul.has(b.id))], ort = is.length ? { y: is.reduce((t, q) => t + q.y, 0) / is.length, x: is.reduce((t, q) => t + q.x, 0) / is.length } : ben && bil.some(b => uzaklik(b, ben) < 300) ? ben : null;
    const sigdir = ort ? [...is, ...bil.filter(b => !kul.has(b.id)).map(b => ({ b, u: uzaklik(b, ort) })).filter(q => q.u < 150).sort((q, r) => q.u - r.u).slice(0, 10).map(q => q.b)] : bil;
    return { noktalar: [...bil, ...yeni], cizgiler, ben, sigdir };
  }

  /* ---------- Yeni nokta ve nokta sayfası ---------- */
  function yeniNokta() {
    const o = c.okuma(), t = { id: kimlik(), ad: c.siradaki(proje().yeni, 'M'), kod: ayar().kod, not: '', enlem: null, boylam: null, gpsHata: null, zaman: Date.now() };
    if (o && o.hata <= 100) Object.assign(t, { enlem: +o.enlem.toFixed(8), boylam: +o.boylam.toFixed(8), gpsHata: +o.hata.toFixed(1) });
    proje().yeni.push(t); kaydet(); ac(t.id, true);
  }
  function ac(id, bos = false) {
    const n = bul(id); if (!n) return;
    acik = { id, bos, ad: n.ad }; c.sec(id);
    $('mAd').value = n.ad; $('mUyari').hidden = true; $('mNot').value = n.not ?? ''; $('mKaynak').value = n.kaynak ?? 'harita';
    $('mSil').className = 'sil'; doldur(); if (!$('d-metre').open) $('d-metre').showModal(); $('d-metre').scrollTop = 0;
    if (!bilinenMi(id)) c.kodDugmeleri($('mKodlar'), n.kod, k => { n.kod = k; if (acik) acik.bos = false; kaydet(); c.yenile(); });
  }
  function doldur() {
    if (!acik) return; const id = acik.id, n = bul(id), b = bilinenMi(id), h = hesap(), f = h.serbest, yy = h.yatay.nokta.get(id) ?? { durum: 'eksik', say: 0 };
    $('mBas').textContent = n.ad; for (const [e, g] of [['mDurum', !b], ['mYeniAlan', !b], ['mKaynakAlan', b], ['mKotAlan', !b || f]]) $(e).hidden = !g;
    if (!b) { const [bas, soz, iyi] = durumYaz(n); $('mSonuc').textContent = bas; $('mSonuc').className = 'sonuc' + (/\d/.test(bas) ? ' sayi' : ''); $('mSoz').textContent = soz; $('mDurum').classList.toggle('iyi', !!iyi); }

    const ms = benim('mesafe', id);
    $('mMesafeler').replaceChildren(...ms.map(m => {
      const q = obur(m, id), bi = h.yatay.mesafe.get(m.id), d = yatayMesafe(m.d1, m.d2, m.dh); let alt = '', sinif = '';
      if (bi?.supheli) { alt = bi.sapma != null ? `${kabaCm(Math.abs(bi.sapma))} uyuşmuyor, yeniden ölçün` : 'uyuşmuyor olabilir'; sinif = 'zayif'; }
      else if (b && bilinenMi(q)) { const f = d * h.olcek - uzaklik(n, bul(q)); alt = `haritayla fark ${cm(Math.abs(f))}`; if (Math.abs(f) > 0.25) sinif = 'zayif'; }
      else if (bi?.fark != null && (f || ms.length >= EN_AZ)) alt = `hesapla fark ${cm(Math.abs(bi.fark))}`;
      return satir(bul(q).ad, alt, virgul(d, 3) + ' m', sinif, () => mesafeAc(id, q));
    }));
    const gerek = !b && ['eksik', 'asiyor', 'belirsiz', 'zayif', 'tutmuyor'].includes(yy.durum), on = gerek ? oneriler(n) : [], yer = b || yeri(id);
    $('mMesBas').textContent = b ? 'Bu noktadan mesafeler' : 'Mesafeler'; $('mBaska').textContent = b && !f ? 'Başka bir bilinen noktaya ölç' : on.length ? 'Listeden başka nokta seç' : gerek || b ? 'Listeden nokta seç' : 'Bir mesafe daha ekle';
    $('mOneriSoz').hidden = b ? f || ms.length > 0 : !gerek || (f && !on.length); $('mOneriSoz').textContent = b ? 'Haritayı sınamak için iki bilinen nokta arasını ölçün. Fark 10 cm’yi aşıyorsa noktalardan birini kullanmayın.'
      : f ? 'Programın önerdiği mesafeler:' : !yer ? 'Yakın noktaların önerilmesi için noktanın üstünde durup yerini alın.' : !on.length ? `${UZAK} m içinde ölçülmemiş bilinen nokta yok.` : yy.r95 != null ? 'Sıradaki için öneriler. Sağdaki sayı, ölçünce inmesi beklenen hatadır.' : 'Çevreyi en iyi saran noktalar. Birine dokunup mesafeyi yazın.';
    $('mOneriler').replaceChildren(...on.map(o => satir(o.a.ad, `yaklaşık ${Math.round(o.u)} m, ${o.yon}`, o.r95 ? cm(o.r95) : 'Ölç', 'git', () => mesafeAc(id, o.a.id))));
    const uzak = !b && !f && yy.durum === 'uzak'; $('mBurada').hidden = b || (!uzak && (!gerek || !!yer)); $('mBurada').textContent = c.okuma() ? 'Noktanın üstündeyim, yerini al' : 'Konumu aç'; $('mYoksay').hidden = !uzak;

    const k = h.kot.nokta.get(id);
    if (!b || f) {
      $('mKotSoz').textContent = kotYaz(n);
      $('mHortumlar').replaceChildren(...benim('hortum', id).map(m => { const q = obur(m, id), u = ((m.sa + m.sa2) - (m.sb + m.sb2)) / 2 * (m.a === id ? -1 : 1), s = h.kot.atla.has(m.id); return satir(bul(q).ad, s ? 'tutmuyor, yeniden ölçün' : `${n.ad} ${Math.abs(u) < 0.0005 ? 'aynı kotta' : u > 0 ? 'daha yüksek' : 'daha alçak'}`, virgul(Math.abs(u), 3) + ' m', s ? 'zayif' : '', () => hortumAc(q, id)); }));
    }
    const g = !b && yy.y != null ? geriProjeksiyon(yy.y, yy.x, sis()) : null, kz = k?.z != null ? c.uzun(k.z, 3) : 'yok';
    const tablo = b ? [['Y (sağa)', c.uzun(n.y, 3)], ['X (yukarı)', c.uzun(n.x, 3)], ['Z (kot)', n.z == null ? 'yok' : c.uzun(n.z, 3)]]
      : yy.r95 != null && g ? [['Y (sağa)', c.uzun(yy.y, 3)], ['X (yukarı)', c.uzun(yy.x, 3)], ['Z (kot)', kz], [f ? 'Öbür noktalara göre hata' : 'Yatay hata', cm(yy.r95)], ...(f ? [['Çizimin haritadaki hatası', mYaz(h.yatay.yerHata)]] : []), ['Kot hatası', k?.e95 != null ? cm(k.e95) : '—'], ...(yy.gpsFark != null ? [['GPS’in gösterdiği yerden farkı', cm(yy.gpsFark)]] : []), ['Enlem, boylam', `${g.enlem.toFixed(7)}, ${g.boylam.toFixed(7)}`]]
      : n.hata ? [['GPS’in tahmini hatası', arti(n.hata)]] : [];
    $('mTablo').replaceChildren(...tablo.flatMap(([a, d]) => [yap('dt', { textContent: a }), yap('dd', { textContent: d })])); $('mTablo').hidden = !tablo.length;
    if (!$('mSil').classList.contains('emin')) $('mSil').textContent = 'Noktayı sil';
  }
  const tazele = () => { doldur(); c.yenile(); };
  $('mBurada').onclick = () => { const o = c.okuma(), t = bul(acik.id); if (!o) { c.konumAc(); $('mBurada').textContent = 'Konum bekleniyor, birazdan yeniden dokunun'; return; } Object.assign(t, { enlem: +o.enlem.toFixed(8), boylam: +o.boylam.toFixed(8), gpsHata: +o.hata.toFixed(1) }); kaydet(); tazele(); };
  $('mYoksay').onclick = () => { Object.assign(bul(acik.id), { enlem: null, boylam: null, gpsHata: null }); kaydet(); tazele(); };
  $('mAd').oninput = () => {
    const ad = $('mAd').value.trim(), hata = !duz(ad) ? 'En az bir harf ya da rakam yazın.' : c.adVar(ad, acik.id) ? 'Bu ad başka bir noktada var.' : '';
    $('mUyari').textContent = hata; $('mUyari').hidden = !hata; if (!hata) { bul(acik.id).ad = ad; acik.bos = false; $('mBas').textContent = ad; kaydet(); c.yenile(); }
  };
  $('mNot').oninput = () => { bul(acik.id).not = $('mNot').value; acik.bos = false; kaydet(); };
  $('mKaynak').onchange = () => { bul(acik.id).kaynak = $('mKaynak').value; kaydet(); tazele(); };
  // Noktayı ölçüleriyle birlikte siler; geri() hepsini yerine koyar
  function sil(id) {
    const p = proje(), tur = ['noktalar', 'yeni', 'bilinen'].find(t => p[t].some(q => q.id === id)), i = p[tur].findIndex(q => q.id === id), n = p[tur][i], ms = benim('mesafe', id), hs = benim('hortum', id);
    p[tur].splice(i, 1); p.mesafe = p.mesafe.filter(m => !ms.includes(m)); p.hortum = p.hortum.filter(m => !hs.includes(m)); kaydet();
    return { n, say: ms.length + hs.length, geri: () => { p[tur].splice(i, 0, n); p.mesafe.push(...ms); p.hortum.push(...hs); kaydet(); c.yenile(); } };
  }
  const olcuSayisi = id => benim('mesafe', id).length + benim('hortum', id).length;
  $('mSil').onclick = () => {
    const n = bul(acik.id), say = olcuSayisi(n.id);
    if (say && !$('mSil').classList.contains('emin')) { $('mSil').classList.add('emin'); $('mSil').textContent = `“${n.ad}” ve ${say} ölçüsü silinsin mi? Silmek için yeniden dokunun.`; return; }
    acik.bos = false; const s = sil(n.id); $('d-metre').close(); tost(`${n.ad} silindi`, 'Geri al', s.geri);
  };
  $('d-metre').addEventListener('close', () => { // hiçbir şey girilmeden kapatılan yeni nokta listede kalmaz
    const a = acik; acik = null; c.sec(null);
    if (a?.bos && bul(a.id) && !olcuSayisi(a.id)) sil(a.id);
    c.yenile(); if ($('d-bilinen').open) bilinenListe();
  });

  /* ---------- Nokta seçimi ---------- */
  function secimAc(baslik, id, liste, is) {
    const yer = yeri(id), a = liste.map(q => { const k = yeri(q.id), u = yer && k && uzaklik(yer, k); return { q, u, alt: [u ? `yaklaşık ${Math.round(u)} m, ${yon(k, yer)}` : '', q.ek].filter(Boolean).join(', ') }; }).sort((x, y) => yer ? (x.u ?? 1e9) - (y.u ?? 1e9) : x.q.ad.localeCompare(y.q.ad, 'tr', { numeric: true }));
    $('cBas').textContent = baslik; $('cAra').value = ''; $('cAraAlan').hidden = a.length < 9;
    const yaz = () => { const f = duz($('cAra').value).toUpperCase(), u = a.filter(x => duz(x.q.ad).toUpperCase().includes(f)); $('cListe').replaceChildren(...u.slice(0, 60).map(x => satir(x.q.ad, x.alt, '', '', () => { $('d-sec').close(); is(x.q.id); }))); $('cYok').hidden = u.length > 0; };
    $('cAra').oninput = yaz; yaz(); $('d-sec').showModal(); $('d-sec').scrollTop = 0;
  }
  $('mBaska').onclick = () => {
    const id = acik.id, f = hesap().serbest, b = bilinenMi(id) && !f, var_ = new Set(benim('mesafe', id).map(m => obur(m, id))), p = proje();
    secimAc(`${bul(id).ad} noktasından nereye?`, id, [...p.bilinen, ...(b ? [] : [...p.noktalar, ...p.yeni])].filter(q => q.id !== id && !var_.has(q.id)).map(q => ({ id: q.id, ad: q.ad, ek: bilinenMi(q.id) === f ? (f ? 'bilinen nokta' : 'yeni nokta') : '' })), q => mesafeAc(id, q));
  };
  $('mHortum').onclick = () => {
    const id = acik.id, var_ = new Set(benim('hortum', id).map(m => obur(m, id))), p = proje(), k = hesap().kot.nokta;
    secimAc('Hortumun öbür ucu nerede?', id, [...p.bilinen, ...p.noktalar, ...p.yeni].filter(q => q.id !== id && !var_.has(q.id)).map(q => { const z = q.z ?? k.get(q.id)?.z; return { id: q.id, ad: q.ad, ek: z != null ? `kot ${virgul(z, 2)}` : 'kotu yok' }; }), q => hortumAc(q, id));
  };

  /* ---------- Mesafe girişi ---------- */
  const uyar = (yer, yazi) => { $(yer).textContent = yazi || ''; $(yer).hidden = !yazi; };
  function mesafeAc(a, b, yeniden = false) {
    const m = arasi('mesafe', a, b), k = yeri(a), l = yeri(b), u = k && l ? uzaklik(k, l) / hesap().olcek : null, tekrar = !!m && (yeniden || !!hesap().yatay.mesafe.get(m.id)?.supheli); // şüpheli mesafe boş kutuyla açılır, yeniden ölçülür
    const yakin = !!(k?.hesapli && l?.hesapli && Math.max(k.hata, l.hata) < 1), payi = k => k?.hesapli && hesap().serbest ? Math.hypot(k.hata, hesap().yatay.yerHata ?? 5) : k?.hata ?? 0;
    olcu = { a, b, m, tekrar, u: m ? null : u, pay: yakin ? Math.max(0.2, 3 * Math.hypot(k.hata, l.hata)) : 1.4 * Math.hypot(payi(k), payi(l)), hesapli: yakin, onay: null }; // aynı alanda alınan iki GPS noktası birbirine göre daha az yanılır
    $('sBas').textContent = `${bul(a).ad} ile ${bul(b).ad} arası`; $('sBeklenen').hidden = m ? !tekrar : u == null; $('sBeklenen').textContent = m ? `Önceki ölçü ${virgul(yatayMesafe(m.d1, m.d2, m.dh), 3)} m. Metreyi yeniden gerin, iki kez okuyun.` : u == null ? '' : olcu.hesapli ? `Hesaba göre ${virgul(u, 1)} m çıkmalı.` : `Telefona göre yaklaşık ${Math.round(u)} m.`;
    $('s1').value = m && !tekrar ? virgul(m.d1, 3) : ''; $('s2').value = m && !tekrar ? virgul(m.d2, 3) : ''; $('sEgim').checked = !!m?.dh; $('sKot').value = m?.dh ? virgul(m.dh, 3) : ''; $('sKotAlan').hidden = !m?.dh;
    for (const r of document.querySelectorAll('[name="alet"]')) r.checked = r.value === (m?.alet ?? ayar().alet);
    uyar('sUyari'); $('sKaydet').textContent = 'Kaydet'; $('sSil').hidden = !m; $('d-mesafe').showModal(); $('d-mesafe').scrollTop = 0; if (!m || tekrar) $('s1').focus();
  }
  $('sEgim').onchange = () => { $('sKotAlan').hidden = !$('sEgim').checked; };
  for (const e of ['s1', 's2', 'sKot']) $(e).oninput = () => { olcu.onay = null; uyar('sUyari'); $('sKaydet').textContent = 'Kaydet'; };
  $('mesafeForm').onsubmit = e => {
    e.preventDefault(); const d1 = metreOku($('s1').value), d2 = metreOku($('s2').value), dh = $('sEgim').checked ? metreOku($('sKot').value) : 0, alet = document.querySelector('[name="alet"]:checked').value;
    if (isNaN(d1)) { uyar('sUyari', 'İlk okumayı metre olarak yazın, örnek: 18,43'); return $('s1').focus(); }
    if (isNaN(d2)) { uyar('sUyari', 'İkinci okumayı da yazın. Yanlış okuma böyle yakalanır.'); return $('s2').focus(); }
    if (Math.max(d1, d2) > 150) return uyar('sUyari', 'Bu mesafe çok uzun. Santimetre yazdıysanız metreye çevirin: 1843 cm yerine 18,43.');
    if (Math.min(d1, d2) < 0.3) return uyar('sUyari', 'Mesafe en az 30 cm olmalı.');
    const f = Math.abs(d1 - d2), sinir = okumaSiniri(Math.max(d1, d2));
    if (f > sinir) return uyar('sUyari', `İki okuma arasında ${cm(f)} fark var, bu uzunlukta en çok ${cm(sinir)} olabilir. İkisini de yeniden ölçün.`);
    if (isNaN(dh) || dh >= Math.min(d1, d2)) { uyar('sUyari', 'İki uç arasındaki yükseklik farkını metre olarak yazın, örnek: 0,85'); return $('sKot').focus(); }
    const d = yatayMesafe(d1, d2, dh);
    if (olcu.u != null && !olcu.onay && Math.abs(d - olcu.u) > olcu.pay) { olcu.onay = true; $('sKaydet').textContent = 'Doğru, kaydet'; return uyar('sUyari', `${olcu.hesapli ? 'Hesaba' : 'Telefona'} göre ${virgul(olcu.u, olcu.hesapli ? 2 : 0)} m olmalıydı, siz ${virgul(d, 2)} m yazdınız. Doğru noktaya mı ölçtünüz?`); }
    const p = proje(), once = olcu.m && yatayMesafe(olcu.m.d1, olcu.m.d2, olcu.m.dh), ayni = olcu.m && Math.abs(d - once) <= okumaSiniri(d); // yeniden ölçülen mesafe aynı çıktıysa yanlış başka yerdedir
    const yeni = { id: olcu.m?.id ?? kimlik(), a: olcu.a, b: olcu.b, d1, d2, dh, alet, teyit: !olcu.m || !ayni ? 0 : olcu.m.teyit + (olcu.tekrar ? 1 : 0), zaman: Date.now() };
    if (olcu.m) p.mesafe[p.mesafe.indexOf(olcu.m)] = yeni; else p.mesafe.push(yeni);
    ayar().alet = alet; kaydet(); $('d-mesafe').close(); tazele(); if (!$('d-metre').open) $('k-metre').scrollTop = 0;
    if (!olcu.tekrar) return; const h = hesap(), fark = `önceki ${virgul(once, 2)} m, şimdi ${virgul(d, 2)} m.`, tek = h.yatay.suphe.some(q => q.id === yeni.id && !q.rakip?.length);
    tost(!ayni ? (h.yatay.mesafe.get(yeni.id)?.supheli ? `Yine uyuşmuyor: ${fark}` : `Düzeldi: ${fark}`) : !h.serbest ? 'Aynı çıktı. Bu mesafeyi silip başka bir noktaya ölçün.' : tek ? 'Aynı çıktı, öbür ölçülere yine uymuyor. Hesaba katılmadı.' : 'Aynı çıktı. Yanlış olan başka bir mesafe.');
  };
  $('sSil').onclick = () => { const p = proje(); p.mesafe.splice(p.mesafe.indexOf(olcu.m), 1); kaydet(); $('d-mesafe').close(); tazele(); };

  /* ---------- Hortum girişi ---------- */
  const HORTUM_YERI = ['ha1', 'hb1', 'ha2', 'hb2'];
  function hortumAc(a, b) {
    const m = arasi('hortum', a, b); if (m) { a = m.a; b = m.b; }
    hortumu = { a, b, m }; $('hBas').textContent = 'Su hortumu'; $('hA').textContent = bul(a).ad; $('hB').textContent = bul(b).ad;
    HORTUM_YERI.forEach((e, i) => { $(e).value = m ? virgul([m.sa, m.sb, m.sa2, m.sb2][i], 3) : ''; $(e).setAttribute('aria-label', `${i < 2 ? '1' : '2'}. okuma, ${bul(i % 2 ? b : a).ad}`); });
    uyar('hUyari'); $('hSil').hidden = !m; $('d-hortum').showModal(); $('d-hortum').scrollTop = 0; if (!m) $('ha1').focus();
  }
  for (const e of HORTUM_YERI) $(e).oninput = () => uyar('hUyari');
  $('hortumForm').onsubmit = e => {
    e.preventDefault(); const [sa, sb, sa2, sb2] = HORTUM_YERI.map(q => metreOku($(q).value)), bos = [sa, sb, sa2, sb2].findIndex(isNaN);
    if (bos >= 0) { uyar('hUyari', bos < 2 ? 'Yerden suya kadar yüksekliği metre olarak yazın, örnek: 1,245' : 'İkinci okumayı da yazın. Yanlış okuma böyle yakalanır.'); return $(HORTUM_YERI[bos]).focus(); }
    if (Math.max(sa, sb, sa2, sb2) > 6) return uyar('hUyari', 'Yükseklik 6 m’den fazla olamaz. Santimetre yazdıysanız metreye çevirin: 124,5 cm yerine 1,245.');
    const f = Math.abs((sa - sb) - (sa2 - sb2)); if (f > HORTUM_SINIRI) return uyar('hUyari', `İki okumanın kot farkı ${cm(f)} ayrı çıkıyor, en çok ${cm(HORTUM_SINIRI)} olabilir. Suyun durulmasını bekleyip yeniden okuyun.`);
    const p = proje(), yeni = { id: hortumu.m?.id ?? kimlik(), a: hortumu.a, b: hortumu.b, sa, sb, sa2, sb2, zaman: Date.now() };
    if (hortumu.m) p.hortum[p.hortum.indexOf(hortumu.m)] = yeni; else p.hortum.push(yeni);
    kaydet(); $('d-hortum').close(); tazele();
  };
  $('hSil').onclick = () => { const p = proje(); p.hortum.splice(p.hortum.indexOf(hortumu.m), 1); kaydet(); $('d-hortum').close(); tazele(); };

  /* ---------- Bilinen noktalar ---------- */
  function bilinenListe() {
    const p = proje(), h = hesap(), f = duz($('bAra').value).toUpperCase(), u = p.bilinen.filter(b => duz(b.ad).toUpperCase().includes(f));
    $('bAraAlan').hidden = p.bilinen.length < 9; $('bSil').hidden = !p.bilinen.length; $('bSil').className = 'sil'; $('bSil').textContent = 'Bilinen noktaların hepsini sil';
    $('bListe').replaceChildren(...u.slice(0, 100).map(b => { const n = h.yatay.nokta.get(b.id), z = h.kot.kotu.has(b.id); return satir(b.ad, `${b.kaynak === 'olculen' ? 'ölçüldü' : 'haritadan'}, ${b.z == null ? 'kotu yok' : 'kot ' + virgul(b.z, 2)}`, n?.kotu ? 'yeri tutmuyor' : z ? 'kotu tutmuyor' : n?.say ? `${n.say} mesafe` : '', n?.kotu || z ? 'zayif' : '', () => ac(b.id)); }));
    $('bFazla').hidden = u.length <= 100; $('bFazla').textContent = `${u.length - 100} nokta daha var, adıyla arayın.`;
  }
  $('mBilinen').onclick = () => { if (!proje().bilinen.length) return yukleAc(); $('bAra').value = ''; bilinenListe(); $('d-bilinen').showModal(); $('d-bilinen').scrollTop = 0; };
  $('bAra').oninput = bilinenListe;
  $('bSil').onclick = () => {
    const p = proje(); if (!$('bSil').classList.contains('emin')) { $('bSil').classList.add('emin'); $('bSil').textContent = `${p.bilinen.length} bilinen nokta${p.mesafe.length + p.hortum.length ? ` ve ${p.mesafe.length + p.hortum.length} ölçü` : ''} silinsin mi? Silmek için yeniden dokunun.`; return; }
    const y = { bilinen: p.bilinen, mesafe: p.mesafe, hortum: p.hortum }; Object.assign(p, { bilinen: [], mesafe: [], hortum: [] }); kaydet(); $('d-bilinen').close(); c.yenile();
    tost('Bilinen noktalar silindi', 'Geri al', () => { Object.assign(p, y); kaydet(); c.yenile(); });
  };

  let okunan = null;
  const kaynakSoz = () => { $('yKaynakSoz').textContent = document.querySelector('[name="kaynak"]:checked').value === 'olculen' ? 'Bu noktalar ±3 cm hatalı sayılır. İki tanesi çizimi yerine oturtur; 4 tane varsa noktaları doğrudan onlara ölçebilirsiniz.' : `Bu noktalar ±7 cm hatalı sayılır. İki tanesi çizimi yerine oturtur. Noktaları doğrudan onlara ölçecekseniz en az ${IYI_SAYI} tane yükleyin.`; };
  function listeBak(yazi = $('yYazi').value) {
    okunan = yazi.trim() ? listeOku(yazi) : null; const n = okunan?.nokta.length ?? 0, d = n ? dilimBak(okunan.nokta) : null;
    const soz = !okunan ? [] : [n ? `${n} nokta okundu.` : 'Koordinat bulunamadı. Her satırda ad, Y, X ve Z olmalı.', n > EN_COK ? `En çok ${EN_COK} nokta yüklenebilir. NetCAD’de yalnızca çalışacağınız alanın noktalarını seçin.` : '',
      okunan.hatali.length && n ? `${okunan.hatali.length} satır okunamadı, ilki: “${okunan.hatali[0].trim().slice(0, 40)}”.` : '', okunan.ters ? 'X ve Y ters sırada yazılmış, düzeltildi.' : '', okunan.dilimli ? 'Y’nin başındaki dilim numarası çıkarıldı.' : '',
      d?.oneri && !proje().bilinen.length ? `Koordinatlar ${d.oneri.kisa} dilimine uyuyor; proje ${d.oneri.kisa} yapılacak.` : ''];
    $('ySonuc').textContent = soz.filter(Boolean).join(' '); $('ySonuc').hidden = !okunan; $('yEkle').disabled = !n || n > EN_COK; $('yEkle').textContent = n ? `${n} noktayı ekle` : 'Ekle';
    if (okunan) okunan.dilim = d?.oneri && !proje().bilinen.length ? d.oneri.id : null;
  }
  function yukleAc() { $('yYazi').value = ''; listeBak(); kaynakSoz(); $('d-yukle').showModal(); $('d-yukle').scrollTop = 0; }
  $('mYukle').onclick = $('bEkle').onclick = yukleAc; $('yYazi').oninput = () => listeBak(); for (const r of document.querySelectorAll('[name="kaynak"]')) r.onchange = kaynakSoz;
  $('yDosyaAc').onclick = () => $('yDosya').click();
  $('yDosya').onchange = async () => {
    const f = $('yDosya').files[0]; $('yDosya').value = ''; if (!f) return;
    if (f.size > 4e6) { $('ySonuc').hidden = false; $('ySonuc').textContent = 'Dosya çok büyük. NetCAD’den yalnızca noktaları NCN ya da TXT olarak alın.'; return; }
    const b = await f.arrayBuffer(); let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1254').decode(b); }
    if (s.includes('\0')) { okunan = null; $('yYazi').value = ''; $('yEkle').disabled = true; $('ySonuc').hidden = false; $('ySonuc').textContent = `“${f.name}” yazı dosyası değil. NetCAD’den noktaları NCN ya da TXT olarak alın.`; return; }
    // Uzun liste metin kutusuna yazılmaz, telefonu yavaşlatır
    const uzun = s.length > 20000; $('yYazi').value = uzun ? '' : s; listeBak(s); if (uzun) $('ySonuc').textContent = `“${f.name}”: ${$('ySonuc').textContent}`;
  };
  $('yEkle').onclick = () => {
    const p = proje(), kaynak = document.querySelector('[name="kaynak"]:checked').value, k = a => duz(a).toUpperCase(), var_ = new Map(p.bilinen.map(b => [k(b.ad), b])), dolu = new Set([...p.noktalar, ...p.yeni].map(n => k(n.ad))); let yeni = 0, degisen = 0; const bu = new Set();
    if (okunan.dilim) p.sistem = okunan.dilim; else if (!p.sistem) p.sistem = sis();
    for (const n of okunan.nokta) {
      let ad = n.ad, i = 2; while (bu.has(k(ad)) || dolu.has(k(ad))) ad = `${n.ad.slice(0, 20)}_${i++}`; bu.add(k(ad));
      const v = var_.get(k(ad)); if (v) { Object.assign(v, { y: n.y, x: n.x, z: n.z, kaynak }); degisen++; } else { p.bilinen.push({ id: kimlik(), ad, y: n.y, x: n.x, z: n.z, kaynak }); yeni++; }
    }
    kaydet(); $('d-yukle').close(); if ($('d-bilinen').open) bilinenListe(); c.sigdir(); c.yenile();
    tost([yeni ? `${yeni} bilinen nokta eklendi` : '', degisen ? `${degisen} nokta güncellendi` : ''].filter(Boolean).join(', '));
  };
  // Proje dilimi değişince bilinen noktalar yeni dilime çevrilir
  function dilimDegisti(eski, yeni) { for (const b of proje().bilinen) { const g = geriProjeksiyon(b.y, b.x, eski), q = projeksiyon(g.enlem, g.boylam, yeni); b.y = q.y; b.x = q.x; } }

  for (const b of document.querySelectorAll('[data-nasil]')) b.onclick = () => { $('d-nasil').showModal(); $('d-nasil').scrollTop = 0; };

  /* ---------- Örnek proje ---------- */
  $('mOrnek').onclick = () => {
    const o = c.okuma(), s = proje().sistem || 'tm36', G = o ? projeksiyon(o.enlem, o.boylam, s) : { y: 581520, x: 4160760 }, p = yeniProje('Örnek', s), an = Date.now();
    // [ad, kod, gerçek yer, kot, GPS sapması]
    const N = [['N1', 'Köşe', -13.2, 9.1, .42, 2.1, -1.4], ['N2', 'Direk', 11.4, 11.8, 1.05, 3.4, .8], ['N3', 'Rögar', 14.1, -7.6, .31, .9, -2.2], ['N4', 'Köşe', -9.3, -11.2, .18, 2.8, 1.5], ['N5', 'Ağaç', -2.9, 4.6, .66, 1.2, -.6], ['N6', 'Ağaç', -21.5, -1.8, .25, 3.9, -1.9]];
    N.forEach(([ad, kod, y, x, z, hy, hx], i) => { const g = geriProjeksiyon(G.y + y + hy, G.x + x + hx, s); p.noktalar.push({ id: 'on' + i, ad, kod, not: '', enlem: g.enlem, boylam: g.boylam, h: 571 + z + hx, hTur: 'deniz', hata: 4.9, hHata: 7.5, n: 30, dagilim: .8, sure: 30, zaman: an - 9e5 + i * 6e4, daginik: false }); });
    const olcek = haritaOlcegi(G.y, s, 571); let no = 0;
    const m = (i, j, h, kaba = 0) => { const d = Math.hypot(N[i][2] - N[j][2], N[i][3] - N[j][3]) / olcek + h + kaba; p.mesafe.push({ id: 'om' + no++, a: 'on' + i, b: 'on' + j, d1: +d.toFixed(3), d2: +(d + .006).toFixed(3), dh: 0, alet: 'serit', teyit: 0, zaman: an }); };
    m(0, 1, .009); m(1, 2, -.011); m(2, 3, .006); m(3, 0, -.008); m(0, 2, .012); m(1, 3, -.005); m(4, 0, .004); m(4, 1, -.007); m(4, 2, .008); m(4, 3, .005, .5); m(5, 0, .006); m(5, 3, -.004);
    const h = (i, j, e) => p.hortum.push({ id: 'oh' + no++, a: 'on' + i, b: 'on' + j, sa: 1.2, sb: +(1.2 - (N[j][4] - N[i][4]) + e).toFixed(3), sa2: 1.215, sb2: +(1.215 - (N[j][4] - N[i][4]) + e + .003).toFixed(3), zaman: an }); h(0, 1, .004); h(1, 2, -.005); h(2, 3, .003);
    depo.veri.projeler.push(p); depo.veri.aktif = p.id; kaydet(); c.projeDegisti(); tost('Örnek proje açıldı. N5’te yanlış okunan bir mesafe var.');
  };

  function konumGeldi() { goster(); if (acik && !$('mBurada').hidden) $('mBurada').textContent = 'Noktanın üstündeyim, yerini al'; }

  function konumYok() { if (acik && !$('mBurada').hidden) $('mBurada').textContent = 'Konum izni kapalı, listeden seçin'; }

  return { konumYok, noktalar, goster, kroki, ac, dilimDegisti, kisaDurum, konumGeldi, sabitle, sil, olcuSayisi, get serbest() { return hesap().serbest; } };
}
