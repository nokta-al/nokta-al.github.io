// Metre bölümü: bilinen noktalara mesafe ve su hortumuyla kot. Hesap ag.js'dedir, burada ekranların işleyişi vardır.
import { SISTEMLER, sistem, projeksiyon, geriProjeksiyon, haritaOlcegi } from './koordinat.js';
import { SINIR, EN_AZ, ALET, KAYNAK, okumaSiniri, uzaklik, onerilenler, yon, listeOku } from './kestirme.js';
import { yatayCoz, kotCoz, eklenince, kotEklenince } from './ag.js';
import { kimlik, yeniProje, yatayMesafe } from './depo.js';
import { duz } from './dosya.js';

const EN_COK = 3000;                 // yüklenebilecek bilinen nokta sayısı
const YAKIN = 30, UZAK = 50;          // m, öneriler önce kısa metrenin yettiği noktalardan seçilir
const IYI_SAYI = 8;                  // haritadan alınan noktalarda önerilen en az sayı
const HORTUM_SINIRI = 0.02;          // m, iki hortum okuması arasındaki en büyük fark
const virgul = (v, b) => v.toFixed(b).replace('.', ',').replace('-', '−');
export const cm = v => v >= 1 ? virgul(v, 2) + ' m' : virgul(v * 100, 1) + ' cm';
const kabaCm = v => v >= 1 ? virgul(v, 2) + ' m' : Math.round(v * 100) + ' cm';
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
    const b = p.bilinen, z = b.filter(q => q.z != null);
    const olcek = b.length ? haritaOlcegi(b.reduce((t, q) => t + q.y, 0) / b.length, s, z.length ? z.reduce((t, q) => t + q.z, 0) / z.length : 0) : 1;
    const yeni = p.yeni.map(t => ({ id: t.id, gps: t.enlem == null ? null : { ...projeksiyon(t.enlem, t.boylam, s), hata: Math.max(5, t.gpsHata ?? 10) } })); // telefon hatasını küçük gösterebilir
    const yatay = yatayCoz({ bilinen: b, yeni, mesafe: p.mesafe.map(m => ({ ...m, d: yatayMesafe(m.d1, m.d2, m.dh) })), olcek });
    const kot = kotCoz({ bilinen: b, yeni: p.yeni, hortum: p.hortum.map(h => ({ id: h.id, a: h.a, b: h.b, sa: (h.sa + h.sa2) / 2, sb: (h.sb + h.sb2) / 2 })) });
    return bellek = { p, s, d: c.degisim(), olcek, yatay, kot, gps: new Map(yeni.map(t => [t.id, t.gps])) };
  }
  const bul = id => proje().bilinen.find(q => q.id === id) || proje().yeni.find(q => q.id === id);
  const bilinenMi = id => proje().bilinen.some(q => q.id === id);
  const benim = (tur, id) => proje()[tur].filter(m => m.a === id || m.b === id);
  const obur = (m, id) => m.a === id ? m.b : m.a;
  // Noktanın eldeki en iyi yeri
  function yeri(id) {
    const b = proje().bilinen.find(q => q.id === id); if (b) return { y: b.y, x: b.x, hata: 0.1 };
    const n = hesap().yatay.nokta.get(id); if (n?.y != null) return { y: n.y, x: n.x, hata: n.r95 ?? 0.3, hesapli: true };
    const g = hesap().gps.get(id); return g ? { ...g } : null;
  }
  // Çözülmüş noktalar, dışa aktarma biçiminde
  function noktalar() {
    const h = hesap();
    return proje().yeni.map(t => {
      const n = h.yatay.nokta.get(t.id); if (n?.r95 == null) return null;
      const k = h.kot.nokta.get(t.id), g = geriProjeksiyon(n.y, n.x, h.s);
      return { id: t.id, metre: true, ad: t.ad, kod: t.kod, not: t.not, zaman: t.zaman, y: n.y, x: n.x, z: k?.durum === 'tamam' ? k.z : null, hata: n.r95, hHata: k ? k.e95 : null, enlem: g.enlem, boylam: g.boylam, n: n.gecerli, dagilim: 0, sure: 0, kabul: n.durum === 'tamam', kotVar: !!k };
    }).filter(Boolean);
  }

  /* ---------- Durum sözleri ---------- */
  function kisaDurum(id) {
    const n = hesap().yatay.nokta.get(id);
    switch (n.durum) {
      case 'tamam': return [cm(n.r95), ''];
      case 'asiyor': return [`${cm(n.r95)}, sınırın üstünde`, 'zayif'];
      case 'eksik': return [`${Math.max(1, EN_AZ - n.say)} mesafe daha`, ''];
      case 'uzak': return ['yeri şüpheli', 'zayif'];
      case 'belirsiz': case 'zayif': return ['başka yönden ölçün', 'zayif'];
      default: return ['ölçü tutmuyor', 'zayif'];
    }
  }
  function durumYaz(t) {
    const h = hesap(), n = h.yatay.nokta.get(t.id), o = oneriler(t).filter(q => q.r95)[0], ad = o && o.a.ad;
    if (n.durum === 'tamam') return [cm(n.r95), '7 cm sınırının altında. Nokta NetCAD dosyasına girer.', true];
    if (n.durum === 'asiyor') return [cm(n.r95), !o ? '7 cm sınırının üstünde. Yakında ölçülmemiş bilinen nokta kalmadı; yeni bilinen nokta ekleyin ya da başka noktalar da ölçün, hepsi birlikte hesaplandığı için hata düşer.'
      : o.r95 <= SINIR ? `7 cm sınırının üstünde. ${ad} noktasına da ölçün, ${cm(o.r95)} olur.` : `7 cm sınırının üstünde. ${ad} noktasına da ölçün, ${cm(o.r95)} olur; ardından başka bir noktaya daha.`];
    if (n.durum === 'eksik') { const k = Math.max(1, EN_AZ - n.say); return [`${n.say} / ${EN_AZ}`, n.say ? `Koordinat için ${k} bilinen noktaya daha ölçün.` : `Noktanın çevresine dağılmış ${EN_AZ} bilinen noktaya ölçün.`]; }
    if (n.durum === 'belirsiz') return ['—', 'Ölçtüğünüz noktalar aynı hizada, bu yüzden nokta hattın iki yanında da olabilir. Hattın dışındaki bir noktaya da ölçün.'];
    if (n.durum === 'zayif') return [n.r95 ? cm(n.r95) : '—', 'Ölçülen noktalar aynı doğrultuda kalıyor. Başka yöndeki bir noktaya da ölçün.'];
    if (n.durum === 'uzak') return [cm(n.r95), `Hesaplanan yer, telefonun gösterdiği yerden ${Math.round(n.gpsFark)} m uzakta. Bilinen noktaların adlarını karıştırdıysanız düzeltin. Noktayı başka yerdeyken açtıysanız yerini yeniden alın.`];
    if (n.durum === 'supheli') { const m = benim('mesafe', t.id).find(q => h.yatay.mesafe.get(q.id)?.supheli), b = h.yatay.mesafe.get(m?.id); return ['Ölçü tutmuyor', m ? `${bul(obur(m, t.id)).ad} mesafesi öbürleriyle yaklaşık ${kabaCm(Math.abs(b.sapma ?? 0))} uyuşmuyor. Yeniden ölçün ya da silin.` : 'Mesafelerden biri öbürleriyle uyuşmuyor.']; }
    return ['Ölçü tutmuyor', 'Mesafeler birbiriyle uyuşmuyor, hangisinin yanlış olduğu belli değil. Bir noktaya daha ölçün ya da mesafeleri yenileyin.'];
  }
  const kotKaynagi = () => proje().bilinen.some(b => b.z != null && b.kaynak === 'harita') || !proje().bilinen.length ? 'harita' : 'olculen';
  function kotGerek(k) { let e = k.e95, n = 0; while ((e > SINIR || k.dayanak + n < 2) && n < 20) { e = kotEklenince({ e95: e }, kotKaynagi()); n++; } return n; }
  function kotYaz(t) {
    const k = hesap().kot.nokta.get(t.id); if (!k) return benim('hortum', t.id).length ? 'Kot yok. Bağladığınız noktaların hiçbirinin kotu bilinmiyor.' : 'Kot yok. Kotu bilinen bir noktadan su hortumuyla taşıyın.';
    const z = `Kot ${virgul(k.z, 3)} m, hata ${cm(k.e95)}. `;
    if (k.durum === 'tamam') return z + 'Dosyaya girer.';
    if (k.durum === 'tutmuyor') return z + 'Bağlanan iki kot birbirini tutmuyor. Bir bilinen kot daha bağlayın.';
    const n = kotGerek(k); return z + (k.dayanak < 2 ? 'Tek bilinen kota bağlı olduğu için denetlenemiyor. ' : '7 cm sınırının üstünde. ') + `Hortumla ${n} bilinen kot daha bağlayın; bağlantı herhangi bir noktadan olabilir.`;
  }

  /* ---------- Hangi noktaya ölçmeli? ---------- */
  function oneriler(t, kac = 3) {
    const h = hesap(), yer = yeri(t.id); if (!yer) return [];
    const var_ = new Set(benim('mesafe', t.id).map(m => obur(m, t.id))), p = proje(), alet = ayar().alet, n = h.yatay.nokta.get(t.id);
    const hepsi = [...p.bilinen.filter(b => !h.yatay.nokta.get(b.id)?.kotu).map(b => ({ id: b.id, ad: b.ad, y: b.y, x: b.x, hy: KAYNAK[b.kaynak].hy })),
      ...p.yeni.filter(q => q !== t && h.yatay.nokta.get(q.id).durum === 'tamam').map(q => { const n = h.yatay.nokta.get(q.id); return { id: q.id, ad: q.ad, y: n.y, x: n.x, hy: n.r95 / 1.73 }; })];
    const icinde = m => hepsi.filter(a => !var_.has(a.id) && uzaklik(a, yer) <= m), gerek = n.r95 != null ? 1 : Math.max(1, EN_AZ - var_.size);
    const boy = icinde(YAKIN).length < gerek ? UZAK : YAKIN; let aday = icinde(boy); const bil = aday.filter(a => bilinenMi(a.id));
    if (n.r95 == null && bil.length + var_.size >= EN_AZ) aday = bil; // yeter sayıda bilinen nokta varsa önce onlar
    if (n.r95 != null) return aday.map(a => ({ a, ...eklenince(h.yatay, t.id, a, alet) })).filter(q => q.u >= 1.5).sort((q, r) => q.r95 - r.r95).slice(0, kac).map(q => ({ ...q, yon: yon(q.a, yer) }));
    const secili = hepsi.filter(a => var_.has(a.id));
    return onerilenler([...aday, ...secili], yer, { alet, boy, k: Math.max(EN_AZ, secili.length + 1), secili }).map(a => ({ a, u: uzaklik(a, yer), yon: yon(a, yer) })).sort((q, r) => q.u - r.u);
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
  function goster() {
    const p = proje(), h = hesap(), dolu = p.bilinen.length > 0;
    $('mBos').hidden = dolu; $('mDolu').hidden = !dolu; $('mGiris').hidden = dolu;
    if (!dolu) return;
    const haber = [];
    const d = dilimBak(p.bilinen);
    if (d) haber.push([d.oneri ? `Bilinen noktalar ${d.oneri.kisa} dilimine uyuyor, proje ise ${sistem(sis()).kisa}.` : `Telefon, bilinen noktalardan ${d.uzak >= 10000 ? Math.round(d.uzak / 1000) : virgul(d.uzak / 1000, 1)} km uzakta. Alanda değilseniz sorun yok.`, d.oneri ? `${d.oneri.kisa} yap` : null, () => { p.sistem = d.oneri.id; kaydet(); c.yenile(); }]);
    const olculen = p.bilinen.filter(b => b.kaynak === 'olculen').length;
    if (olculen < 4 && p.bilinen.length < IYI_SAYI) haber.push([`${p.bilinen.length} bilinen nokta var. 7 cm’nin altına inmek için haritadan en az ${IYI_SAYI} nokta yükleyin.`, 'Ekle', yukleAc]);
    for (const s of h.yatay.suphe) if (s.tur === 'bilinen') haber.push([`${bul(s.id).ad} haritadaki yerini tutmuyor (yaklaşık ${kabaCm(s.fark)}). Hesaba katılmıyor.`, 'Aç', () => ac(s.id)]);
    for (const s of h.kot.suphe) haber.push(s.tur === 'kot' ? [`${bul(s.id).ad} noktasının kotu öbürlerini tutmuyor (yaklaşık ${kabaCm(Math.abs(s.fark))}). Hesaba katılmıyor.`, 'Aç', () => ac(s.id)] : [(() => { const m = p.hortum.find(q => q.id === s.id); return `${bul(m.a).ad} ile ${bul(m.b).ad} arasındaki hortum ölçüsü tutmuyor (yaklaşık ${kabaCm(Math.abs(s.fark))}).`; })(), 'Aç', () => { const m = p.hortum.find(q => q.id === s.id); hortumAc(m.a, m.b); }]);
    $('mHaber').replaceChildren(...haber.map(([yazi, dugme, is]) => { const li = yap('li', {}, yap('span', { textContent: yazi })); if (dugme) { const b = yap('button', { type: 'button', textContent: dugme }); b.onclick = is; li.append(b); } return li; }));
    $('mListe').replaceChildren(...[...p.yeni].reverse().map(t => {
      const [yazi, sinif] = kisaDurum(t.id), k = h.kot.nokta.get(t.id);
      return satir(t.ad, [t.kod, k?.durum === 'tamam' ? `kot ${virgul(k.z, 2)}` : 'kot yok'].filter(Boolean).join(', '), yazi, sinif, () => ac(t.id));
    }));
    $('mIlk').hidden = p.yeni.length > 0;
    $('mBilinen').textContent = `Bilinen noktalar (${p.bilinen.length})`;
  }
  function satir(ad, alt, sag, sinif, is) {
    const b = yap('button', { type: 'button' }, yap('span', { className: 'a' }, yap('b', { textContent: ad }), alt ? yap('small', { textContent: alt }) : ''), yap('span', { className: 'h ' + (sinif || ''), textContent: sag }));
    b.onclick = is; return yap('li', {}, b);
  }

  /* ---------- Kroki ---------- */
  function kroki() {
    const p = proje(), h = hesap(), kul = new Set(p.mesafe.flatMap(m => [m.a, m.b])), o = c.okuma(), ben = o && o.hata < 1000 ? { ...projeksiyon(o.enlem, o.boylam, sis()), hata: o.hata } : null;
    const bil = p.bilinen.map(b => { const kotu = !!h.yatay.nokta.get(b.id)?.kotu; return { id: b.id, ad: b.ad, y: b.y, x: b.x, hata: 0, tur: 'bilinen', dolu: kul.has(b.id) && !kotu, uyari: kotu }; });
    const yeni = p.yeni.map(t => { const k = yeri(t.id), d = h.yatay.nokta.get(t.id).durum; return k && { id: t.id, ad: t.ad, y: k.y, x: k.x, hata: 0, tur: 'metre', dolu: d === 'tamam', uyari: ['supheli', 'tutmuyor', 'uzak'].includes(d) }; }).filter(Boolean);
    const yer = new Map([...bil, ...yeni].map(q => [q.id, q]));
    const cizgiler = p.mesafe.map(m => ({ p: yer.get(m.a), q: yer.get(m.b), supheli: h.yatay.mesafe.get(m.id)?.supheli })).filter(k => k.p && k.q);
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
    if (!acik) return; const id = acik.id, n = bul(id), b = bilinenMi(id), h = hesap(), yy = h.yatay.nokta.get(id);
    $('mBas').textContent = n.ad; for (const [e, g] of [['mDurum', !b], ['mYeniAlan', !b], ['mKaynakAlan', b], ['mKotAlan', !b]]) $(e).hidden = !g;
    if (!b) { const [bas, soz, iyi] = durumYaz(n); $('mSonuc').textContent = bas; $('mSonuc').className = 'sonuc' + (/\d/.test(bas) ? ' sayi' : ''); $('mSoz').textContent = soz; $('mDurum').classList.toggle('iyi', !!iyi); }

    const ms = benim('mesafe', id);
    $('mMesafeler').replaceChildren(...ms.map(m => {
      const q = obur(m, id), bi = h.yatay.mesafe.get(m.id), d = yatayMesafe(m.d1, m.d2, m.dh); let alt = '', sinif = '';
      if (bi?.supheli) { alt = bi.sapma != null ? `${kabaCm(Math.abs(bi.sapma))} uyuşmuyor, yeniden ölçün` : 'uyuşmuyor olabilir'; sinif = 'zayif'; }
      else if (b && bilinenMi(q)) { const f = d * h.olcek - uzaklik(n, bul(q)); alt = `haritayla fark ${cm(Math.abs(f))}`; if (Math.abs(f) > 0.25) sinif = 'zayif'; }
      else if (bi?.fark != null && ms.length >= EN_AZ) alt = `hesapla fark ${cm(Math.abs(bi.fark))}`;
      return satir(bul(q).ad, alt, virgul(d, 3) + ' m', sinif, () => mesafeAc(id, q));
    }));
    const gerek = !b && ['eksik', 'asiyor', 'belirsiz', 'zayif', 'tutmuyor'].includes(yy.durum), on = gerek ? oneriler(n) : [], yer = b || yeri(id);
    $('mMesBas').textContent = b ? 'Bu noktadan mesafeler' : 'Mesafeler'; $('mBaska').textContent = b ? 'Başka bir bilinen noktaya ölç' : on.length ? 'Listeden başka nokta seç' : gerek ? 'Listeden nokta seç' : 'Bir mesafe daha ekle';
    $('mOneriSoz').hidden = b ? ms.length > 0 : !gerek; $('mOneriSoz').textContent = b ? 'Haritayı sınamak için iki bilinen nokta arasını ölçün. Fark 10 cm’yi aşıyorsa noktalardan birini kullanmayın.'
      : !yer ? 'Yakın noktaların önerilmesi için noktanın üstünde durup yerini alın.' : !on.length ? `${UZAK} m içinde ölçülmemiş bilinen nokta yok.` : yy.r95 != null ? 'Sıradaki için öneriler. Sağdaki sayı, ölçünce inmesi beklenen hatadır.' : 'Çevreyi en iyi saran noktalar. Birine dokunup mesafeyi yazın.';
    $('mOneriler').replaceChildren(...on.map(o => satir(o.a.ad, `yaklaşık ${Math.round(o.u)} m, ${o.yon}`, o.r95 ? cm(o.r95) : 'Ölç', 'git', () => mesafeAc(id, o.a.id))));
    const uzak = !b && yy.durum === 'uzak'; $('mBurada').hidden = !uzak && (!gerek || !!yer); $('mBurada').textContent = c.okuma() ? 'Noktanın üstündeyim, yerini al' : 'Konumu aç'; $('mYoksay').hidden = !uzak;

    if (!b) {
      $('mKotSoz').textContent = kotYaz(n);
      $('mHortumlar').replaceChildren(...benim('hortum', id).map(m => { const q = obur(m, id), f = ((m.sa + m.sa2) - (m.sb + m.sb2)) / 2 * (m.a === id ? -1 : 1), s = h.kot.atla.has(m.id); return satir(bul(q).ad, s ? 'tutmuyor, yeniden ölçün' : `${bul(id).ad} ${Math.abs(f) < 0.0005 ? 'aynı kotta' : f > 0 ? 'daha yüksek' : 'daha alçak'}`, virgul(Math.abs(f), 3) + ' m', s ? 'zayif' : '', () => hortumAc(q, id)); }));
    }
    const g = !b && yy.y != null ? geriProjeksiyon(yy.y, yy.x, sis()) : null, k = h.kot.nokta.get(id);
    const tablo = b ? [['Y (sağa)', c.uzun(n.y, 3)], ['X (yukarı)', c.uzun(n.x, 3)], ['Z (kot)', n.z == null ? 'yok' : c.uzun(n.z, 3)]]
      : yy.r95 != null ? [['Y (sağa)', c.uzun(yy.y, 3)], ['X (yukarı)', c.uzun(yy.x, 3)], ['Z (kot)', k ? c.uzun(k.z, 3) : 'yok'], ['Yatay hata', cm(yy.r95)], ['Kot hatası', k ? cm(k.e95) : '—'], ['Enlem, boylam', `${g.enlem.toFixed(7)}, ${g.boylam.toFixed(7)}`]] : [];
    $('mTablo').replaceChildren(...tablo.flatMap(([a, d]) => [yap('dt', { textContent: a }), yap('dd', { textContent: d })])); $('mTablo').hidden = !tablo.length;
    if (!$('mSil').classList.contains('emin')) $('mSil').textContent = 'Noktayı sil';
  }
  const tazele = () => { doldur(); c.yenile(); };
  $('mYeni').onclick = yeniNokta;
  $('mBurada').onclick = () => { const o = c.okuma(), t = bul(acik.id); if (!o) { c.konumAc(); $('mBurada').textContent = 'Konum bekleniyor, birazdan yeniden dokunun'; return; } Object.assign(t, { enlem: +o.enlem.toFixed(8), boylam: +o.boylam.toFixed(8), gpsHata: +o.hata.toFixed(1) }); kaydet(); tazele(); };
  $('mYoksay').onclick = () => { Object.assign(bul(acik.id), { enlem: null, boylam: null, gpsHata: null }); kaydet(); tazele(); };
  $('mAd').oninput = () => {
    const ad = $('mAd').value.trim(), hata = !duz(ad) ? 'En az bir harf ya da rakam yazın.' : c.adVar(ad, acik.id) ? 'Bu ad başka bir noktada var.' : '';
    $('mUyari').textContent = hata; $('mUyari').hidden = !hata; if (!hata) { bul(acik.id).ad = ad; acik.bos = false; $('mBas').textContent = ad; kaydet(); c.yenile(); }
  };
  $('mNot').oninput = () => { bul(acik.id).not = $('mNot').value; acik.bos = false; kaydet(); };
  $('mKaynak').onchange = () => { bul(acik.id).kaynak = $('mKaynak').value; kaydet(); tazele(); };
  function sil(id) {
    const p = proje(), tur = bilinenMi(id) ? 'bilinen' : 'yeni', i = p[tur].findIndex(q => q.id === id), n = p[tur][i], ms = benim('mesafe', id), hs = benim('hortum', id);
    p[tur].splice(i, 1); p.mesafe = p.mesafe.filter(m => !ms.includes(m)); p.hortum = p.hortum.filter(m => !hs.includes(m)); kaydet();
    return { n, say: ms.length + hs.length, geri: () => { p[tur].splice(i, 0, n); p.mesafe.push(...ms); p.hortum.push(...hs); kaydet(); c.yenile(); } };
  }
  $('mSil').onclick = () => {
    const n = bul(acik.id), say = benim('mesafe', n.id).length + benim('hortum', n.id).length;
    if (say && !$('mSil').classList.contains('emin')) { $('mSil').classList.add('emin'); $('mSil').textContent = `“${n.ad}” ve ${say} ölçüsü silinsin mi? Silmek için yeniden dokunun.`; return; }
    acik.bos = false; const s = sil(n.id); $('d-metre').close(); tost(`${n.ad} silindi`, 'Geri al', s.geri);
  };
  $('d-metre').addEventListener('close', () => { // hiçbir şey girilmeden kapatılan yeni nokta listede kalmaz
    const a = acik; acik = null; c.sec(null);
    if (a?.bos && bul(a.id) && !benim('mesafe', a.id).length && !benim('hortum', a.id).length) { sil(a.id); }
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
    const id = acik.id, b = bilinenMi(id), var_ = new Set(benim('mesafe', id).map(m => obur(m, id))), p = proje();
    secimAc(`${bul(id).ad} noktasından nereye?`, id, [...p.bilinen, ...(b ? [] : p.yeni)].filter(q => q.id !== id && !var_.has(q.id)).map(q => ({ id: q.id, ad: q.ad, ek: bilinenMi(q.id) ? '' : 'yeni nokta' })), q => mesafeAc(id, q));
  };
  $('mHortum').onclick = () => {
    const id = acik.id, var_ = new Set(benim('hortum', id).map(m => obur(m, id))), p = proje(), k = hesap().kot.nokta;
    secimAc('Hortumun öbür ucu nerede?', id, [...p.bilinen, ...p.yeni].filter(q => q.id !== id && !var_.has(q.id)).map(q => { const z = q.z ?? k.get(q.id)?.z; return { id: q.id, ad: q.ad, ek: z != null ? `kot ${virgul(z, 2)}` : 'kotu yok' }; }), q => hortumAc(q, id));
  };

  /* ---------- Mesafe girişi ---------- */
  const uyar = (yer, yazi) => { $(yer).textContent = yazi || ''; $(yer).hidden = !yazi; };
  function mesafeAc(a, b) {
    const m = proje().mesafe.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a)), k = yeri(a), l = yeri(b), u = k && l ? uzaklik(k, l) / hesap().olcek : null;
    olcu = { a, b, m, u: m ? null : u, pay: Math.max(0.2, 3 * Math.hypot(k?.hata ?? 0, l?.hata ?? 0)), hesapli: !!(k && l && Math.max(k.hata, l.hata) < 1), onay: null };
    $('sBas').textContent = `${bul(a).ad} ile ${bul(b).ad} arası`; $('sBeklenen').hidden = !!m || u == null; $('sBeklenen').textContent = u == null ? '' : olcu.hesapli ? `Hesaba göre ${virgul(u, 1)} m çıkmalı.` : `Telefona göre yaklaşık ${Math.round(u)} m.`;
    $('s1').value = m ? virgul(m.d1, 3) : ''; $('s2').value = m ? virgul(m.d2, 3) : ''; $('sEgim').checked = !!m?.dh; $('sKot').value = m?.dh ? virgul(m.dh, 3) : ''; $('sKotAlan').hidden = !m?.dh;
    for (const r of document.querySelectorAll('[name="alet"]')) r.checked = r.value === (m?.alet ?? ayar().alet);
    uyar('sUyari'); $('sKaydet').textContent = 'Kaydet'; $('sSil').hidden = !m; $('d-mesafe').showModal(); $('d-mesafe').scrollTop = 0; if (!m) $('s1').focus();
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
    const p = proje(), yeni = { id: olcu.m?.id ?? kimlik(), a: olcu.a, b: olcu.b, d1, d2, dh, alet, zaman: Date.now() };
    if (olcu.m) p.mesafe[p.mesafe.indexOf(olcu.m)] = yeni; else p.mesafe.push(yeni);
    ayar().alet = alet; kaydet(); $('d-mesafe').close(); tazele();
  };
  $('sSil').onclick = () => { const p = proje(); p.mesafe.splice(p.mesafe.indexOf(olcu.m), 1); kaydet(); $('d-mesafe').close(); tazele(); };

  /* ---------- Hortum girişi ---------- */
  const HORTUM_YERI = ['ha1', 'hb1', 'ha2', 'hb2'];
  function hortumAc(a, b) {
    const m = proje().hortum.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a)); if (m) { a = m.a; b = m.b; }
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
  $('mBilinen').onclick = () => { $('bAra').value = ''; bilinenListe(); $('d-bilinen').showModal(); $('d-bilinen').scrollTop = 0; };
  $('bAra').oninput = bilinenListe;
  $('bSil').onclick = () => {
    const p = proje(); if (!$('bSil').classList.contains('emin')) { $('bSil').classList.add('emin'); $('bSil').textContent = `${p.bilinen.length} bilinen nokta${p.mesafe.length + p.hortum.length ? ` ve ${p.mesafe.length + p.hortum.length} ölçü` : ''} silinsin mi? Silmek için yeniden dokunun.`; return; }
    const y = { bilinen: p.bilinen, mesafe: p.mesafe, hortum: p.hortum }; Object.assign(p, { bilinen: [], mesafe: [], hortum: [] }); kaydet(); $('d-bilinen').close(); c.yenile();
    tost('Bilinen noktalar silindi', 'Geri al', () => { Object.assign(p, y); kaydet(); c.yenile(); });
  };

  let okunan = null;
  const kaynakSoz = () => { $('yKaynakSoz').textContent = document.querySelector('[name="kaynak"]:checked').value === 'olculen' ? 'Bu noktalar ±3 cm hatalı sayılır. Her yeni noktadan 4 mesafe genelde yeter.' : `Bu noktalar ±7 cm hatalı sayılır. En az ${IYI_SAYI} tane yükleyin; her yeni noktadan 5–7 mesafe gerekir.`; };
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
    const o = c.okuma(), s = proje().sistem || 'tm36', G = o ? projeksiyon(o.enlem, o.boylam, s) : { y: 581520, x: 4160760 }, p = yeniProje('Örnek', s);
    const B = [['BINA1', -18.42, 12.31, 1.12], ['BINA2', -14.05, -15.77, .64], ['DIREK1', 6.38, 19.24, 1.35], ['DIREK2', 21.16, 8.53, .92], ['ROGAR1', 17.71, -14.26, .31], ['ROGAR2', 2.24, -20.48, .18], ['DUVAR1', -24.63, -1.95, .97]];
    const sapma = [[.011, -.008], [-.012, .009], [.006, .013], [-.009, -.011], [.014, .003], [-.005, -.012], [.007, .008]];
    B.forEach(([ad, y, x, z], i) => p.bilinen.push({ id: 'ob' + i, ad, y: +(G.y + y + sapma[i][0]).toFixed(3), x: +(G.x + x + sapma[i][1]).toFixed(3), z: +(568 + z).toFixed(2), kaynak: 'olculen' }));
    const olcek = haritaOlcegi(G.y, s, 568), M = [['M1', 'Ağaç', -3.2, 2.4, .85], ['M2', 'Bordür', 9.15, -3.9, .55], ['M3', 'Direk', -9.6, -6.1, .7]];
    M.forEach(([ad, kod, y, x], i) => { const g = geriProjeksiyon(G.y + y + 1.8, G.x + x - 1.3, s); p.yeni.push({ id: 'oy' + i, ad, kod, not: '', enlem: g.enlem, boylam: g.boylam, gpsHata: 5, zaman: Date.now() - 6e5 + i * 6e4 }); });
    let no = 0; const m = (i, j, h, kaba = 0) => { const d = Math.hypot(M[i][2] - B[j][1], M[i][3] - B[j][2]) / olcek + h + kaba; p.mesafe.push({ id: 'om' + no++, a: 'oy' + i, b: 'ob' + j, d1: +d.toFixed(3), d2: +(d + .006).toFixed(3), dh: 0, alet: 'serit', zaman: Date.now() }); };
    m(0, 0, .009); m(0, 2, -.012); m(0, 4, .007); m(0, 1, -.004); m(1, 3, .006); m(1, 4, -.009); m(1, 5, .004); m(1, 2, .008, .5); m(2, 6, .005); m(2, 1, -.006);
    const h = (j, i, e) => p.hortum.push({ id: 'oh' + no++, a: 'ob' + j, b: 'oy' + i, sa: 1.2, sb: +(1.2 - (M[i][4] - B[j][3]) + e).toFixed(3), sa2: 1.215, sb2: +(1.215 - (M[i][4] - B[j][3]) + e + .003).toFixed(3), zaman: Date.now() }); h(0, 0, .004); h(5, 0, -.006);
    depo.veri.projeler.push(p); depo.veri.aktif = p.id; kaydet(); c.projeDegisti(); tost('Örnek proje açıldı. M2’de yanlış okunan bir mesafe var, bulun.');
  };

  function konumGeldi() { goster(); if (acik && !$('mBurada').hidden) $('mBurada').textContent = 'Noktanın üstündeyim, yerini al'; }

  function konumYok() { if (acik && !$('mBurada').hidden) $('mBurada').textContent = 'Konum izni kapalı, listeden seçin'; }

  return { konumYok, noktalar, goster, kroki, ac, dilimDegisti, kisaDurum, konumGeldi };
}
