import { SISTEMLER, sistem, onerilenSistem, projeksiyon, dilimDisi, kot } from './koordinat.js';
import { Olcum, fark } from './olcum.js';
import * as dosya from './dosya.js';
import { depo, kimlik, yeniProje, noktaSayisi } from './depo.js';
import { Konum, IOS, ANDROID, YUKSEKLIK_TURU } from './konum.js';
import { hedefCiz, hedefOlcek, krokiCiz, krokiSigdir } from './cizim.js';
import { metreKur, cm } from './metre.js';

export const SURUM = '3.0';
const EN_AZ = 3;                       // bir nokta için gereken en az okuma
const $ = id => document.getElementById(id);
const app = $('app'), cizim = $('cizim');
const yap = (etiket, ozellik = {}, ...cocuk) => { const e = Object.assign(document.createElement(etiket), ozellik); e.append(...cocuk); return e; };

let okuma = null, okumaAni = 0, iz = [], olcum = null, sekme = 'olc', engelTuru = null, olcek = 10, gorunum = null, elle = false, yerler = [], secili = null, degisim = 0, gonderTur = null, metreAni = -1e9;

/* ---------- Sayı yazımı ---------- */
const kisa = (v, b = 1) => v == null ? '—' : v.toFixed(b).replace('.', ',');
const grupla = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
const uzun = (v, b = 2) => { if (v == null) return '—'; const [t, o] = Math.abs(v).toFixed(b).split('.'); return (v < 0 ? '−' : '') + grupla(t) + ',' + o; };
function sayi(el, v) {
  if (v == null) { el.textContent = '—'; return; }
  const [t, o] = uzun(v).split(',');
  el.replaceChildren(t, yap('i', { textContent: ',' + o }));
}
const hataYaz = h => h >= 1000 ? `±${kisa(h / 1000, h >= 10000 ? 0 : 1)} km` : `±${kisa(h, h >= 100 ? 0 : 1)} m`;

/* ---------- Proje ---------- */
const proje = () => depo.proje;
const sis = () => proje().sistem || 'tm36';
const hesapla = (n, s = sis()) => ({ ...n, ...projeksiyon(n.enlem, n.boylam, s), z: kot(n.h, n.hTur, n.enlem, n.boylam) });
const sirayla = l => l.sort((a, b) => a.zaman - b.zaman);
// Bütün noktalar: metreyle çözülenler düzeltilmiş yeriyle, öbürleri GPS yeriyle
const hepsi = () => { const m = metre.noktalar(), var_ = new Set(m.map(p => p.id)); return sirayla([...proje().noktalar.filter(n => !var_.has(n.id)).map(n => hesapla(n)), ...m]); };
function kaydet() { degisim++; if (!depo.kaydet()) tost('Telefonda yer kalmadı. Noktaları Gönder bölümünden dışarı alın.'); }

const adliler = () => [...proje().noktalar, ...proje().yeni, ...proje().bilinen];
function siradaki(liste, on) { // listedeki son adın devamı
  const adlar = new Set(adliler().map(n => dosya.duz(n.ad).toUpperCase())); let no = 0, en = 1;
  for (let i = liste.length - 1; i >= 0; i--) { const m = liste[i].ad.match(/^(.*?)(\d{1,9})$/); if (m) { on = m[1]; no = +m[2]; en = m[2].length; break; } }
  let ad; do { no++; ad = on + String(no).padStart(en, '0'); } while (adlar.has(dosya.duz(ad).toUpperCase()));
  return ad;
}
const sonrakiAd = () => siradaki(proje().noktalar, 'N');
const adVar = (ad, haric) => adliler().some(n => n.id !== haric && dosya.duz(n.ad).toUpperCase() === dosya.duz(ad).toUpperCase());

/* ---------- Bildirim ---------- */
let tostSaat;
function tost(yazi, dugme, is) {
  $('tostYazi').textContent = yazi;
  $('tostDugme').hidden = !dugme; $('tostDugme').textContent = dugme || ''; $('tostDugme').onclick = () => { $('tost').hidden = true; is?.(); };
  $('tost').hidden = false; clearTimeout(tostSaat); tostSaat = setTimeout(() => { $('tost').hidden = true; }, dugme ? 8000 : 5000);
}

/* ---------- Konum ---------- */
const konum = new Konum({
  okuma(r) {
    okuma = r; okumaAni = performance.now(); iz.push(r); if (iz.length > 30) iz.shift();
    if (!proje().sistem) { proje().sistem = onerilenSistem(r.boylam); kaydet(); basliklar(); }
    if (olcum) olcum.motor.ekle(r); else engel(r.hata >= 1000 ? 'kaba' : null);
    if (sekme === 'metre' && performance.now() - metreAni > 5000) { metreAni = performance.now(); metre.konumGeldi(); } // yakınlık ve dilim uyarıları güncellensin
    olcGoster();
  },
  hata(tur) { if (tur !== 'bekle' || !okuma) { if (tur === 'red' && engelTuru !== 'red' && sekme === 'metre') tost('Konum izni kapalı. Nasıl açılacağı GPS bölümünde yazar.', 'Göster', () => sekmeAc('olc')); engel(tur); } if (tur === 'red') metre.konumYok(); if (tur === 'red' && olcum) olcBirak(); }
});

const AYAR_YOLU = 'Ayarlar > Gizlilik ve Güvenlik > Konum Servisleri';
const ENGEL = {
  basla: ['Konumu açın', ['Nokta alabilmek için telefonun konumuna izin verin. Noktalar yalnızca bu telefonda saklanır.'], 'Konumu aç'],
  bekle: ['Konum bekleniyor', ['Açık havada birkaç saniye sürer. Kapalı alanda telefon konum veremeyebilir.'], null],
  red: ['Konum izni kapalı', IOS
    ? ['iPhone’da şu yolu izleyin:', [`${AYAR_YOLU} bölümünü açın.`, '“Safari Web Siteleri” satırında “Uygulamayı Kullanırken”i seçin.', '“Kesin Konum”u açın, sonra programı kapatıp yeniden açın.']]
    : ['Tarayıcının site ayarlarından bu sayfa için konum iznini açın, sonra tekrar deneyin.'], 'Tekrar dene'],
  kaba: ['Konum çok kaba geliyor', IOS
    ? ['Hata 1 km’den büyük, bu haliyle nokta alınamaz. Açık havada birkaç saniyede düzelmezse Kesin Konum kapalıdır:', [`${AYAR_YOLU} > “Safari Web Siteleri”ni açın.`, '“Kesin Konum”u açın, sonra buraya dönün.']]
    : ['Hata 1 km’den büyük, bu haliyle nokta alınamaz. Açık havada birkaç saniyede düzelmezse tarayıcının konum izninde “Tam konum”u seçin.'], null],
  yok: ['Konum alınamıyor', ['Bu tarayıcı konum vermiyor. Sayfayı telefonda, Safari ya da Chrome ile açın.'], null]
};
function engel(tur) {
  if (tur === engelTuru) return;
  engelTuru = tur; $('engel').hidden = !tur;
  if (tur) {
    const [bas, yazi, dugme] = ENGEL[tur];
    $('engelBas').textContent = bas;
    $('engelYazi').replaceChildren(...yazi.map(y => Array.isArray(y) ? yap('ol', {}, ...y.map(t => yap('li', { textContent: t }))) : yap('p', { textContent: y })));
    $('engelDugme').hidden = !dugme; $('engelDugme').textContent = dugme || '';
  }
  olcGoster();
}
const konumAc = () => { depo.ayar.konumAcik = true; kaydet(); engel('bekle'); konum.basla(); };
$('engelDugme').onclick = $('mKonum').onclick = konumAc;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (konum.acik) konum.birak(); }
  else if (konum.acik) { okumaAni = performance.now(); konum.basla(); if (olcum) uyanik(true); }
});

/* ---------- Ölç ekranı ---------- */
const eskiMi = () => okuma && performance.now() - okumaAni > 10000, krokiMi = () => sekme === 'noktalar' || sekme === 'metre';
function olcGoster() {
  if (sekme !== 'olc') { if (krokiMi()) ciz(); return; }
  const s = olcum ? olcum.motor.sonuc() : null;
  const g = s || (olcum || engelTuru === 'kaba' ? null : okuma), eski = !olcum && eskiMi();
  app.classList.toggle('eski', !!eski);

  const k = g ? hesapla({ ...g, hTur: YUKSEKLIK_TURU }) : null;
  sayi($('vY'), k?.y); sayi($('vX'), k?.x); sayi($('vZ'), k?.z);
  $('vZh').textContent = g?.hHata && k.z != null ? hataYaz(g.hHata) : '';

  const h = g?.hata;
  $('hata').textContent = h == null ? '—' : hataYaz(h);
  const [soz, oneri] = h == null ? (olcum ? ['tahmini hata', 'Okuma bekleniyor.'] : ['', ''])
    : eski ? ['tahmini hata', 'Konum kesildi, bekleniyor.']
    : olcum ? ['tahmini hata', 'Telefonun bildirdiği değer.']
    : h <= 5 ? ['tahmini hata, iyi', 'Nokta alabilirsiniz.'] : h <= 10 ? ['tahmini hata, orta', 'Bekleyin, düşebilir.'] : ['tahmini hata, zayıf', 'Açık alana çıkıp bekleyin.'];
  $('hataSoz').textContent = soz; $('oneri').textContent = oneri;

  const al = $('al'), hazir = !!okuma && !eski && !engelTuru;
  al.disabled = !hazir; al.textContent = hazir ? 'Nokta al' : engelTuru === 'basla' ? 'Önce konumu açın' : engelTuru && engelTuru !== 'bekle' ? 'Konum yok' : 'Konum bekleniyor';

  if (olcum) {
    $('oN').textContent = s ? s.n : 0;
    $('oD').textContent = s && s.n > 1 ? kisa(s.dagilim) + ' m' : '—';
    const kalan = Math.max(0, Math.ceil((olcum.sure - olcum.gecen) / 1000));
    $('oK').textContent = kalan + ' sn'; const p = Math.min(1, olcum.gecen / olcum.sure);
    $('jalon').style.setProperty('--p', p); $('jalon').setAttribute('aria-valuenow', Math.round(p * 100));
    $('simdi').disabled = !s || s.n < EN_AZ;
    $('olcAd').textContent = kalan === 0 && (!s || s.n < EN_AZ) ? 'Okuma az geldi, biraz daha bekleniyor.' : `${olcum.ad} ölçülüyor. Telefonu noktanın üstünde sabit tutun.`;
  }
  ciz(s);
}

function ciz(s = olcum?.motor.sonuc()) {
  const ust = $('ust').offsetHeight;
  if (sekme === 'olc') {
    if (engelTuru) return;
    const g = s || okuma, dizi = olcum ? olcum.motor.okumalar : iz;
    olcek = g ? hedefOlcek(g.hata) : 10;
    hedefCiz(cizim, { ust, olcek, zemin: getComputedStyle($('pafta')).backgroundColor, hata: g ? g.hata : null, olcum: !!olcum, noktalar: g ? dizi.map((r, i) => ({ ...fark(g, r), al: s ? s.alinan[i] : true })) : [] });
  } else if (krokiMi()) {
    const k = sekme === 'metre' ? metre.kroki() : { noktalar: hepsi().map(p => p.metre ? { ...p, tur: 'metre', dolu: p.kabul } : p), ben: okuma && !eskiMi() && okuma.hata < 1000 ? projeksiyon(okuma.enlem, okuma.boylam, sis()) : null };
    if (!elle || !gorunum) gorunum = krokiSigdir(cizim.clientWidth, cizim.clientHeight, ust + 26, 44, k.sigdir ?? k.noktalar);
    yerler = krokiCiz(cizim, gorunum, { ...k, ust, secili, zemin: getComputedStyle($('pafta')).backgroundColor });
    $('sigdir').hidden = !elle || !gorunum; $('mKonum').hidden = sekme !== 'metre' || !proje().bilinen.length || konum.acik;
  }
}

/* ---------- Ölçüm ---------- */
$('olcForm').onsubmit = e => {
  e.preventDefault(); $('ad').blur();
  if (olcum || $('al').disabled) return;
  const ad = $('ad').value.trim() || sonrakiAd();
  if (!dosya.duz(ad)) { tost('Nokta adında en az bir harf ya da rakam olmalı.'); return; }
  if (adVar(ad)) { tost(`${ad} adı bu projede var.`, sonrakiAd() + ' yap', () => { $('ad').value = sonrakiAd(); }); return; }
  olcum = { motor: new Olcum(), ad, kod: depo.ayar.kod, sure: depo.ayar.sure * 1000, gecen: 0, onceki: performance.now() };
  $('tost').hidden = true; app.classList.add('olcum'); sesHazirla(); uyanik(true);
  olcum.saat = setInterval(olcSaat, 250); olcGoster();
};
function olcSaat() {
  const t = performance.now(), dt = t - olcum.onceki; olcum.onceki = t;
  if (document.hidden) return;
  olcum.gecen += Math.min(dt, 1000); // ekran kapalıyken geçen süre sayılmaz
  konum.iste();
  const s = olcum.motor.sonuc(), yeter = s && s.n >= EN_AZ;
  if (olcum.gecen >= olcum.sure && yeter) return olcKaydet();
  if (olcum.gecen >= olcum.sure + 20000) { olcBirak(); tost('Yeterli okuma gelmedi. Açık havada yeniden deneyin.'); return; }
  olcGoster();
}
function olcBirak() { clearInterval(olcum.saat); olcum = null; app.classList.remove('olcum'); $('jalon').style.removeProperty('--p'); $('jalon').removeAttribute('aria-valuenow'); uyanik(false); olcGoster(); }
function olcKaydet() {
  const s = olcum.motor.sonuc(), yu = (v, b) => v == null ? null : +v.toFixed(b);
  const n = { id: kimlik(), ad: olcum.ad, kod: olcum.kod, not: '', enlem: yu(s.enlem, 10), boylam: yu(s.boylam, 10), h: yu(s.h, 3), hTur: YUKSEKLIK_TURU, hata: yu(s.hata, 2), hHata: yu(s.hHata, 2), n: s.n, dagilim: yu(s.dagilim, 2), sure: Math.round(olcum.gecen / 1000), zaman: Date.now(), daginik: s.daginik };
  proje().noktalar.push(n); kaydet(); bip();
  const disi = dilimDisi(n.boylam, sis());
  olcBirak(); $('ad').value = sonrakiAd(); sekmeSayisi();
  tost(disi ? `${n.ad} kaydedildi, ama ${sistem(sis()).kisa} diliminin dışında. Proje ayarına bakın.` : n.daginik ? `${n.ad} kaydedildi, okumalar dağınık (${kisa(n.dagilim)} m). Yeniden almanız iyi olur.` : `${n.ad} kaydedildi, ${hataYaz(n.hata)}${proje().noktalar.length === 5 && !proje().mesafe.length ? '. Şimdi Metre bölümünde aralarını ölçün.' : ''}`,
    'Geri al', () => { const d = proje().noktalar, i = d.findIndex(q => q.id === n.id); if (i >= 0) d.splice(i, 1); kaydet(); $('ad').value = n.ad; sekmeSayisi(); hepsiniGoster(); });
}
$('vazgec').onclick = () => { if (olcum) olcBirak(); };
$('simdi').onclick = () => { if (olcum && olcum.motor.sonuc()?.n >= EN_AZ) olcKaydet(); };

let ses, kilit;
function sesHazirla() { if (!depo.ayar.ses) return; try { ses ??= new (window.AudioContext || window.webkitAudioContext)(); ses.resume(); } catch { /* ses yok */ } }
function bip() {
  navigator.vibrate?.(120);
  if (!depo.ayar.ses || !ses) return;
  try { for (const [t, f] of [[0, 740], [.16, 988]]) { const o = ses.createOscillator(), g = ses.createGain(), b = ses.currentTime + t; o.frequency.value = f; g.gain.setValueAtTime(.0001, b); g.gain.exponentialRampToValueAtTime(.35, b + .02); g.gain.exponentialRampToValueAtTime(.0001, b + .15); o.connect(g).connect(ses.destination); o.start(b); o.stop(b + .16); } } catch { /* ses yok */ }
}
async function uyanik(ac) { try { if (ac) kilit = await navigator.wakeLock?.request('screen'); else { const k = kilit; kilit = null; await k?.release(); } } catch { /* desteklenmiyor */ } }

/* ---------- Kod seçimi ---------- */
function kodDugmeleri(yer, secim, degisti) {
  const kodlar = ['', ...depo.ayar.kodlar]; if (secim && !kodlar.includes(secim)) kodlar.splice(1, 0, secim);
  yer.replaceChildren(...kodlar.map(k => {
    const b = yap('button', { type: 'button', textContent: k || 'Kodsuz' });
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === secim);
    b.onclick = () => { for (const q of yer.children) q.setAttribute('aria-checked', q === b); degisti(k); };
    return b;
  }));
  const s = yer.querySelector('[aria-checked="true"]'); if (s) yer.scrollLeft = Math.max(0, s.offsetLeft - yer.offsetLeft - 60);
}
const taze = () => okuma && !eskiMi() && !engelTuru ? okuma : null;
const olcKodlari = () => kodDugmeleri($('kodlar'), depo.ayar.kod, k => { depo.ayar.kod = k; kaydet(); });

/* ---------- Sekmeler ---------- */
function sekmeAc(s) {
  if (olcum) return;
  sekme = s; app.dataset.sekme = s; secili = null; elle = false;
  for (const ad of ['olc', 'metre', 'noktalar', 'gonder']) $('k-' + ad).hidden = ad !== s;
  for (const b of document.querySelectorAll('.sekme button')) b.dataset.sekme === s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if ($('tostDugme').textContent === 'Göster') $('tost').hidden = true;
  $('onizle').hidden = s !== 'gonder'; $('mGiris').hidden = true; if (!krokiMi()) $('sigdir').hidden = true; if (s !== 'metre') $('mKonum').hidden = true;
  hepsiniGoster();
}
for (const b of document.querySelectorAll('.sekme button')) b.onclick = () => sekmeAc(b.dataset.sekme);
$('ilkNokta').onclick = () => sekmeAc('olc');

function basliklar() { $('projeAd').textContent = proje().ad; $('dilim').textContent = proje().sistem ? sistem(sis()).kisa : ''; $('projeAc').setAttribute('aria-label', `Proje: ${proje().ad}. Projeler ve ayarlar`); }
function sekmeSayisi() { const n = hepsi().length; document.querySelector('.sekme [data-sekme="noktalar"]').lastChild.textContent = n ? `Noktalar (${n})` : 'Noktalar'; }
function hepsiniGoster() {
  basliklar(); sekmeSayisi();
  if (sekme === 'olc') olcGoster();
  if (sekme === 'metre') { metre.goster(); ciz(); }
  if (sekme === 'noktalar') { liste(); ciz(); }
  if (sekme === 'gonder') gonderGoster();
}

/* ---------- Noktalar ---------- */
function liste() {
  const n = hepsi().reverse(); $('bos').hidden = n.length > 0;
  $('liste').replaceChildren(...n.map(p => {
    const b = yap('button', { type: 'button' },
      yap('span', { className: 'a' }, yap('b', { textContent: p.ad }), p.kod ? yap('small', { textContent: p.kod }) : ''),
      p.metre ? yap('span', { className: 'h ' + metre.kisaDurum(p.id)[1], textContent: metre.kisaDurum(p.id)[0] }) : yap('span', { className: 'h' + (p.daginik || p.hata > 10 ? ' zayif' : ''), textContent: hataYaz(p.hata) }),
      yap('span', { className: 'k' }, yap('span', { textContent: uzun(p.y) }), yap('span', { textContent: uzun(p.x) }), yap('span', { textContent: uzun(p.z) })));
    b.onclick = () => sayfaAc(p.id); return yap('li', {}, b);
  }));
}

// Ölçüsü olan nokta Metre sayfasıyla, yalnızca GPS'le alınmış nokta kendi sayfasıyla açılır
const sayfaAc = id => sekme === 'metre' || metre.olcuSayisi(id) || !proje().noktalar.some(n => n.id === id) ? metre.ac(id) : noktaAc(id);
let acikNokta = null;
function noktaAc(id) {
  const n = proje().noktalar.find(q => q.id === id); if (!n) return;
  acikNokta = n; secili = id; const p = hesapla(n);
  $('nBas').textContent = n.ad; $('nAd').value = n.ad; $('nNot').value = n.not; $('nUyari').hidden = true;
  const sat = [['Y (sağa)', uzun(p.y)], ['X (yukarı)', uzun(p.x)], ['Z (kot)', p.z == null ? 'alınamadı' : uzun(p.z)], ['Tahmini yatay hata', hataYaz(n.hata)], ['Tahmini kot hatası', n.hHata == null ? '—' : hataYaz(n.hHata)], ['Okumaların dağılımı', kisa(n.dagilim, 2) + ' m' + (n.daginik ? ', dağınık' : '')], ['Okuma ve süre', `${n.n} okuma, ${n.sure} sn`], ['Alındığı zaman', `${dosya.tarih(n.zaman)} ${dosya.saat(n.zaman)}`], ['Enlem, boylam', `${n.enlem.toFixed(6)}, ${n.boylam.toFixed(6)}`]];
  $('nTablo').replaceChildren(...sat.flatMap(([a, b]) => [yap('dt', { textContent: a }), yap('dd', { textContent: b })]));
  $('nHarita').href = IOS ? `https://maps.apple.com/?ll=${n.enlem},${n.boylam}&q=${encodeURIComponent(n.ad)}&t=k` : `https://www.google.com/maps/search/?api=1&query=${n.enlem},${n.boylam}`;
  $('nKopya').textContent = 'Koordinatı kopyala'; $('nSil').className = 'sil'; $('nSil').textContent = 'Noktayı sil';
  ciz(); $('d-nokta').showModal(); $('d-nokta').scrollTop = 0;
  kodDugmeleri($('nKodlar'), n.kod, k => { n.kod = k; kaydet(); hepsiniGoster(); });
}
$('nAd').oninput = () => {
  const ad = $('nAd').value.trim(), hata = !dosya.duz(ad) ? 'En az bir harf ya da rakam yazın.' : adVar(ad, acikNokta.id) ? 'Bu ad başka bir noktada var.' : '';
  $('nUyari').textContent = hata; $('nUyari').hidden = !hata;
  if (!hata) { acikNokta.ad = ad; $('nBas').textContent = ad; kaydet(); }
};
$('nNot').oninput = () => { acikNokta.not = $('nNot').value; kaydet(); };
$('nKopya').onclick = async () => { const p = hesapla(acikNokta); try { await navigator.clipboard.writeText([p.y, p.x, p.z ?? 0].map(v => v.toFixed(3)).join(' ')); $('nKopya').textContent = 'Kopyalandı'; } catch { $('nKopya').textContent = 'Kopyalanamadı'; } };
$('nSil').onclick = () => {
  const n = acikNokta; if (!n) return;
  const s = metre.sil(n.id); $('d-nokta').close(); tost(`${n.ad} silindi`, 'Geri al', s.geri);
};
$('d-nokta').addEventListener('close', () => { secili = null; acikNokta = null; $('ad').value = sonrakiAd(); hepsiniGoster(); });

/* Kroki: tek parmakla kaydır, iki parmakla yakınlaştır, noktaya dokununca aç */
const parmak = new Map(); let bas = null;
const yerel = e => { const r = cizim.getBoundingClientRect(); return { a: e.clientX - r.left, b: e.clientY - r.top }; };
function yakinlastir(a, b, k) { const g = gorunum, y = g.y + (a - g.ox) / g.s, x = g.x - (b - g.oy) / g.s, s = Math.min(200, Math.max(.0005, g.s * k)); gorunum = { s, y, x, ox: a, oy: b }; elle = true; }
cizim.addEventListener('pointerdown', e => { if (!krokiMi() || !gorunum) return; cizim.setPointerCapture(e.pointerId); parmak.set(e.pointerId, yerel(e)); bas = parmak.size === 1 ? { ...yerel(e), t: performance.now() } : null; });
cizim.addEventListener('pointermove', e => {
  const o = parmak.get(e.pointerId); if (!o || !gorunum) return; const n = yerel(e);
  if (parmak.size === 1) { if (bas && Math.hypot(n.a - bas.a, n.b - bas.b) < 6) return; bas = null; gorunum = { ...gorunum, ox: gorunum.ox + n.a - o.a, oy: gorunum.oy + n.b - o.b }; elle = true; }
  else if (parmak.size === 2) { const d = [...parmak.entries()].find(([k]) => k !== e.pointerId)[1], u0 = Math.hypot(o.a - d.a, o.b - d.b), u1 = Math.hypot(n.a - d.a, n.b - d.b); gorunum = { ...gorunum, ox: gorunum.ox + (n.a - o.a) / 2, oy: gorunum.oy + (n.b - o.b) / 2 }; if (u0 > 10) yakinlastir((n.a + d.a) / 2, (n.b + d.b) / 2, u1 / u0); }
  parmak.set(e.pointerId, n); ciz();
});
const birak = e => {
  parmak.delete(e.pointerId);
  if (e.type === 'pointerup' && bas && krokiMi()) { const y = yerler.map(p => ({ id: p.id, u: Math.hypot(p.a - bas.a, p.b - bas.b) })).sort((p, q) => p.u - q.u)[0]; if (y && y.u < 26) sayfaAc(y.id); }
  bas = null;
};
cizim.addEventListener('pointerup', birak); cizim.addEventListener('pointercancel', birak);
cizim.addEventListener('wheel', e => { if (!krokiMi() || !gorunum) return; e.preventDefault(); const n = yerel(e); yakinlastir(n.a, n.b, Math.exp(-e.deltaY / 400)); ciz(); }, { passive: false });
$('sigdir').onclick = () => { elle = false; ciz(); };

/* ---------- Gönder ---------- */
// Metreyle ölçülenlerden yalnızca hatası 7 cm'nin altında olanlar dosyaya girer
function gidecek() {
  const m = metre.noktalar().filter(p => p.kabul), g = proje().noktalar.map(n => hesapla(n)), tur = gonderTur ?? (m.length || !g.length ? 'metre' : 'gps'), k = new Set(m.map(p => p.id));
  return { tur, ikisi: m.length > 0 && g.length > 0, n: sirayla(tur === 'metre' ? m : tur === 'gps' ? g : [...m, ...g.filter(p => !k.has(p.id))]) };
}
function gonderGoster() {
  const { tur, ikisi, n } = gidecek(), mt = n.filter(p => p.metre), gp = n.filter(p => !p.metre);
  $('gTur').hidden = !ikisi; for (const r of document.querySelectorAll('[name="gtur"]')) r.checked = r.value === tur;
  const gecti = new Set(metre.noktalar().filter(p => p.kabul).map(p => p.id)), serbest = metre.serbest;
  const red = tur === 'gps' ? [] : [...proje().yeni, ...proje().noktalar.filter(t => serbest ? tur === 'metre' : metre.olcuSayisi(t.id) && tur === 'metre')].filter(t => !gecti.has(t.id)).map(t => t.ad);
  $('gRed').hidden = !red.length; $('gRed').textContent = `Ölçüsü tamamlanmadığı ya da hatası 7 cm’nin altına inmediği için dosyaya girmeyenler: ${red.slice(0, 8).join(', ')}${red.length > 8 ? ` ve ${red.length - 8} nokta daha` : ''}.`;
  $('onizleAd').textContent = n.length ? dosya.dosyaAdi(proje().ad, 'ncn') : 'Gönderilecek nokta yok';
  $('onizleYazi').textContent = n.length ? dosya.ncn(n) : 'Önce GPS ya da Metre bölümünden nokta alın.';
  for (const b of document.querySelectorAll('[data-dosya]')) b.disabled = !n.length;
  $('daire').checked = depo.ayar.daire;
  const s = sistem(sis());
  $('gSistem').textContent = `NetCAD’de projeksiyonu ${s.ad} seçin. Dosyada sıra Y (sağa), X (yukarı), Z (kot).`;
  const ara = (d, yaz) => { const a = Math.min(...d.map(p => p.hata)), b = Math.max(...d.map(p => p.hata)); return yaz(a) === yaz(b) ? yaz(a) : `${yaz(a)} ile ${yaz(b)} arasında`; };
  const sm = mt.filter(p => p.serbest), km = sm.filter(p => p.z != null);
  $('gHata').textContent = [!mt.length ? '' : !sm.length ? `Metreyle ölçülen ${mt.length} noktanın hatası ${ara(mt, cm)}. Bilinen noktalara göredir, resmî ölçü yerine geçmez.`
    : `Metreyle ölçülen ${sm.length} noktanın birbirine göre hatası ${ara(sm, cm)}. ${km.length ? `Kotların birbirine göre hatası en çok ${cm(Math.max(...km.map(p => p.hHata)))}. ` : ''}${sm[0].yerHata < 1 ? 'Çizim bilinen noktalara oturdu.' : `Çizimin bütünü haritada birkaç metre kaymış olabilir (telefonun tahmini ${hataYaz(sm[0].yerHata)}).`} Parsel sınırı ve resmî işlerde kullanmayın.`,
    gp.length ? `GPS ile alınan ${gp.length} noktanın tahmini hatası ${ara(gp, hataYaz)}. Bunlar ön çalışma içindir; uygulama projesi, metraj ve aplikasyonda kullanmayın.` : ''].filter(Boolean).join(' ');
  $('gYer').hidden = !sm.length;
  const kotsuz = n.filter(p => p.z == null).length; $('gKot').hidden = !kotsuz; $('gKot').textContent = `${kotsuz} noktanın kotu yok${mt.some(p => p.z == null && p.kotVar) ? ' ya da kot hatası 7 cm’nin üstünde' : ''}; NCN dosyasında 0 yazar.`;
}
for (const r of document.querySelectorAll('[name="gtur"]')) r.onchange = () => { gonderTur = r.value; gonderGoster(); };
$('daire').onchange = () => { depo.ayar.daire = $('daire').checked; kaydet(); };

const TUR = { ncn: 'application/octet-stream', dxf: 'application/octet-stream', csv: 'text/csv', kml: 'application/vnd.google-earth.kml+xml', json: 'application/json' };
function dosyaYap(tur) {
  const p = proje(), { n, tur: secim } = gidecek(); if (secim !== 'gps') metre.sabitle();
  const icerik = tur === 'ncn' ? dosya.ncn(n) : tur === 'dxf' ? dosya.dxf(n, { hataDairesi: depo.ayar.daire }) : tur === 'csv' ? dosya.csv(n) : dosya.kml(n, p.ad);
  return new File([icerik], dosya.dosyaAdi(p.ad, tur), { type: TUR[tur] });
}
function indir(f) {
  const a = yap('a', { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); tost(`${f.name} indirildi`);
}
// iPhone'da paylaşım menüsü açılır. Android'de Chrome NCN ve DXF paylaşımına izin vermez; dosya indirilir.
async function gonder(f) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  indir(f);
}
for (const b of document.querySelectorAll('[data-dosya]')) b.onclick = () => gonder(dosyaYap(b.dataset.dosya));

/* ---------- Projeler ve ayarlar ---------- */
function projeDegisti() { elle = false; gorunum = null; gonderTur = null; metreAni = -1e9; $('k-metre').scrollTop = 0; $('ad').value = sonrakiAd(); hepsiniGoster(); }
function projeSayfasi() {
  const p = proje();
  $('projeler').replaceChildren(...depo.veri.projeler.map(q => {
    const b = yap('button', { type: 'button' }, yap('b', { textContent: q.ad }), yap('small', { textContent: `${noktaSayisi(q)} nokta` }));
    b.setAttribute('aria-pressed', q === p); b.onclick = () => { depo.veri.aktif = q.id; if (!q.sistem && okuma) q.sistem = onerilenSistem(okuma.boylam); kaydet(); projeDegisti(); projeSayfasi(); };
    return yap('li', {}, b);
  }));
  $('pAd').value = p.ad;
  $('pSistem').replaceChildren(...SISTEMLER.map(s => yap('option', { value: s.id, textContent: s.ad }))); $('pSistem').value = sis();
  const on = okuma || p.noktalar[0];
  $('pIpucu').textContent = on ? `Bulunduğunuz yer için uygun dilim: ${sistem(onerilenSistem(on.boylam)).ad}. NetCAD projenizle aynı olmalı.` : 'NetCAD projenizdeki projeksiyonla aynı olmalı.';
  $('pSil').className = 'sil'; $('pSil').textContent = 'Projeyi sil'; $('ses').checked = depo.ayar.ses;
  $('kodDuzen').replaceChildren(...depo.ayar.kodlar.map(k => { const b = yap('button', { type: 'button', textContent: k }); b.setAttribute('aria-label', `${k} kodunu listeden kaldır`); b.onclick = () => { depo.ayar.kodlar = depo.ayar.kodlar.filter(q => q !== k); if (depo.ayar.kod === k) depo.ayar.kod = ''; kaydet(); projeSayfasi(); olcKodlari(); }; return yap('li', {}, b); }));
  $('pHakkinda').textContent = `Sürüm ${SURUM}. Noktalar yalnızca bu telefonda durur, hiçbir yere gönderilmez. Programı telefondan silerseniz noktalar da silinir; önce yedek alın. Kot (Z), ${YUKSEKLIK_TURU === 'deniz' ? 'iPhone’un verdiği deniz seviyesinden yüksekliktir (EGM2008).' : 'telefonun elipsoit yüksekliğinden EGM96 jeoidiyle hesaplanır.'} Yerel nivelman kotundan farklı olabilir.`;
}
$('projeAc').onclick = () => { if (!olcum) { projeSayfasi(); $('d-proje').showModal(); $('d-proje').scrollTop = 0; } };
$('pYeni').onclick = () => {
  let i = depo.veri.projeler.length + 1; while (depo.veri.projeler.some(p => p.ad === `Proje ${i}`)) i++;
  const p = yeniProje(`Proje ${i}`, okuma ? onerilenSistem(okuma.boylam) : null); depo.veri.projeler.push(p); depo.veri.aktif = p.id; kaydet();
  projeDegisti(); projeSayfasi(); $('pAd').focus(); $('pAd').select();
};
$('pAd').oninput = () => { const ad = $('pAd').value.trim(); if (ad) { proje().ad = ad; kaydet(); basliklar(); const b = $('projeler').querySelector('[aria-pressed="true"] b'); if (b) b.textContent = ad; } };
$('pSistem').onchange = () => { metre.dilimDegisti(sis(), $('pSistem').value); proje().sistem = $('pSistem').value; kaydet(); elle = false; hepsiniGoster(); };
$('pSil').onclick = () => {
  const p = proje();
  if (!$('pSil').classList.contains('emin')) { $('pSil').classList.add('emin'); $('pSil').textContent = `“${p.ad}”${noktaSayisi(p) ? ` ve içindeki ${noktaSayisi(p)} nokta` : ''} silinsin mi? Silmek için yeniden dokunun.`; return; }
  const i = depo.veri.projeler.indexOf(p); depo.veri.projeler.splice(i, 1); if (!depo.veri.projeler.length) depo.veri.projeler.push(yeniProje('Proje 1', okuma ? onerilenSistem(okuma.boylam) : null));
  depo.veri.aktif = depo.veri.projeler[0].id; kaydet(); $('d-proje').close(); projeDegisti();
  tost(`${p.ad} silindi`, 'Geri al', () => { depo.veri.projeler.splice(i, 0, p); depo.veri.aktif = p.id; kaydet(); projeDegisti(); });
};
$('kodForm').onsubmit = e => { e.preventDefault(); const k = $('kodYeni').value.trim(); if (k && !depo.ayar.kodlar.includes(k)) { depo.ayar.kodlar.push(k); kaydet(); olcKodlari(); } $('kodYeni').value = ''; projeSayfasi(); };
$('ses').onchange = () => { depo.ayar.ses = $('ses').checked; kaydet(); };
$('yedekAl').onclick = () => gonder(new File([JSON.stringify({ program: 'nokta-al', surum: 1, tarih: new Date().toISOString(), projeler: depo.veri.projeler })], dosya.dosyaAdi('nokta-al-yedek', 'json'), { type: TUR.json }));
$('yedekYukle').onclick = () => $('yedekDosya').click();
$('yedekDosya').onchange = async () => {
  const f = $('yedekDosya').files[0]; $('yedekDosya').value = ''; if (!f) return;
  let y; try { y = JSON.parse(await f.text()); } catch { y = null; }
  $('d-proje').close();
  if (!Array.isArray(y?.projeler)) { tost('Bu dosya bir Nokta Al yedeği değil.'); return; }
  const r = depo.birlestir(y); kaydet(); $('ad').value = sonrakiAd(); hepsiniGoster(); tost(r.nokta || r.proje ? `${r.nokta} nokta geri yüklendi` : 'Yedekteki noktaların hepsi zaten var.');
};
for (const d of document.querySelectorAll('dialog')) { d.querySelector('[data-kapat]').onclick = () => d.close(); if (!('kal' in d.dataset)) d.addEventListener('click', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close(); } }); }

/* ---------- Kurulum ve internetsiz çalışma ---------- */
const kurulu = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let kurIstegi = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); kurIstegi = e; $('kur').hidden = false; if (ANDROID && !depo.ayar.kurmadan) { depo.ayar.kurmadan = true; kaydet(); tost('Telefona yükleyin, internetsiz de açılır.', 'Yükle', kur); } });
async function kur() { if (!kurIstegi) return; kurIstegi.prompt(); await kurIstegi.userChoice; kurIstegi = null; $('kur').hidden = true; }
$('kur').onclick = kur;
$('kurmadan').onclick = () => { depo.ayar.kurmadan = true; kaydet(); $('kurulum').hidden = true; };

if ('serviceWorker' in navigator) {
  const ilk = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => {
    const bak = w => w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) tost('Programın yeni sürümü hazır.', 'Yenile', () => w.postMessage('gec')); });
    bak(r.installing); r.addEventListener('updatefound', () => bak(r.installing));
  }).catch(() => { /* internetsiz çalışma kapalı kalır */ });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!ilk && !olcum) location.reload(); });
}
navigator.storage?.persist?.().catch(() => {});

/* ---------- Metre bölümü ---------- */
const metre = metreKur({ $, yap, depo, proje, sis, kaydet, tost, uzun, adVar, siradaki, kodDugmeleri, konumAc, projeDegisti, sekmeAc, okuma: taze, degisim: () => degisim, yenile: hepsiniGoster, sec: id => { secili = id; ciz(); }, sigdir: () => { elle = false; } });

/* ---------- Başlangıç ---------- */
depo.yukle();
for (const r of document.querySelectorAll('[name="sure"]')) { r.checked = +r.value === depo.ayar.sure; r.onchange = () => { depo.ayar.sure = +r.value; kaydet(); }; }
olcKodlari(); $('ad').value = sonrakiAd();
new ResizeObserver(() => ciz()).observe($('pafta'));
document.fonts?.ready.then(() => ciz());
setInterval(() => { if (!olcum && !document.hidden) olcGoster(); }, 2000);
sekmeAc(proje().bilinen.length || proje().mesafe.length ? 'metre' : 'olc');
if (IOS && !kurulu && !depo.ayar.kurmadan) $('kurulum').hidden = false;
if (depo.ayar.konumAcik) { engel('bekle'); konum.basla(); } else engel('basla');
if (!depo.ayar.yeni3) { depo.ayar.yeni3 = true; kaydet(); if (sekme === 'olc' && $('kurulum').hidden) tost('Yeni: kimseden koordinat almadan metreyle düzeltme.', 'Göster', () => sekmeAc('metre')); }
