// Projeler ve noktalar yalnızca bu telefonda, tarayıcının kendi deposunda tutulur.
const ANAHTAR = 'noktaal.v1';
export const kimlik = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const AYAR = { alet: 'serit', yeni3: false, sure: 30, ses: true, kod: '', kodlar: ['Ağaç', 'Çalı', 'Bordür', 'Rögar', 'Vana', 'Direk', 'Köşe'], daire: false, konumAcik: false, kurmadan: false };

// noktalar: telefonun GPS'iyle alınanlar. bilinen: koordinatı bilinen noktalar (varsa), yeni: yalnızca bilinen noktalara ölçülerek bulunanlar.
// mesafe ve hortum: herhangi iki nokta arasındaki ölçüler (teyit: yeniden ölçülüp aynı çıkma sayısı). yon: 'solda mı sağda mı' sorusunun yanıtı. cerceve: ilk gönderişte sabitlenen yerler
export const yeniProje = (ad, sistem = null) => ({ id: kimlik(), ad, sistem, olusturma: Date.now(), noktalar: [], bilinen: [], yeni: [], mesafe: [], hortum: [], yon: null, cerceve: null });
export const noktaSayisi = p => p.noktalar.length + p.yeni.length;
// İki okumanın ortalaması; metre eğimliyse iki uç arasındaki kot farkıyla (dh) yataya çevrilir
export const yatayMesafe = (d1, d2, dh) => { const d = (d1 + d2) / 2; return dh ? Math.sqrt(Math.max(0, d * d - dh * dh)) : d; };

// Dosyadan ya da depodan gelen noktayı denetler; bozuk kayıt null döner.
export function noktaDenetle(n) {
  const s = v => typeof v === 'number' && isFinite(v);
  if (!n || !s(n.enlem) || !s(n.boylam) || Math.abs(n.enlem) > 90 || Math.abs(n.boylam) > 180 || typeof n.ad !== 'string') return null;
  return {
    id: typeof n.id === 'string' ? n.id : kimlik(), ad: n.ad.slice(0, 24), kod: String(n.kod ?? '').slice(0, 24), not: String(n.not ?? '').slice(0, 300),
    enlem: n.enlem, boylam: n.boylam, h: s(n.h) ? n.h : null, hTur: n.hTur === 'elipsoit' ? 'elipsoit' : 'deniz',
    hata: s(n.hata) ? n.hata : 0, hHata: s(n.hHata) ? n.hHata : null, n: s(n.n) ? n.n : 1, dagilim: s(n.dagilim) ? n.dagilim : 0, sure: s(n.sure) ? n.sure : 0,
    zaman: s(n.zaman) ? n.zaman : Date.now(), daginik: !!n.daginik
  };
}
const say = v => typeof v === 'number' && isFinite(v), metin = (v, n) => String(v ?? '').slice(0, n), kim = v => typeof v.id === 'string' ? v.id : kimlik();
const bilinenDenetle = b => !b || !say(b.y) || !say(b.x) || typeof b.ad !== 'string' ? null : { id: kim(b), ad: b.ad.slice(0, 24), y: b.y, x: b.x, z: say(b.z) ? b.z : null, kaynak: b.kaynak === 'olculen' ? 'olculen' : 'harita' };
const yeniDenetle = t => {
  if (!t || typeof t.ad !== 'string') return null; const k = say(t.enlem) && say(t.boylam) && Math.abs(t.enlem) <= 90 && Math.abs(t.boylam) <= 180;
  return { id: kim(t), ad: t.ad.slice(0, 24), kod: metin(t.kod, 24), not: metin(t.not, 300), enlem: k ? t.enlem : null, boylam: k ? t.boylam : null, gpsHata: k && say(t.gpsHata) ? t.gpsHata : null, zaman: say(t.zaman) ? t.zaman : Date.now() };
};
const mesafeDenetle = m => !m || !(m.d1 > 0) || !(m.d2 > 0) || !say(m.d1) || !say(m.d2) ? null : { id: kim(m), a: metin(m.a, 40), b: metin(m.b, 40), d1: m.d1, d2: m.d2, dh: say(m.dh) ? m.dh : 0, alet: m.alet === 'lazer' ? 'lazer' : 'serit', teyit: say(m.teyit) ? m.teyit : 0, zaman: say(m.zaman) ? m.zaman : Date.now() };
const hortumDenetle = h => !h || ![h.sa, h.sb, h.sa2, h.sb2].every(say) ? null : { id: kim(h), a: metin(h.a, 40), b: metin(h.b, 40), sa: h.sa, sb: h.sb, sa2: h.sa2, sb2: h.sb2, zaman: say(h.zaman) ? h.zaman : Date.now() };
const dizi = (v, denetle) => Array.isArray(v) ? v.map(denetle).filter(Boolean) : [];
const uclar = p => { const v = new Set([...p.bilinen, ...p.yeni, ...p.noktalar].map(q => q.id)), tam = m => m.a !== m.b && v.has(m.a) && v.has(m.b); p.mesafe = p.mesafe.filter(tam); p.hortum = p.hortum.filter(tam); return p; };

const yonDenetle = y => y && [y.a, y.b, y.c].every(v => typeof v === 'string') ? { a: y.a, b: y.b, c: y.c, sol: !!y.sol } : null;
const cerceveDenetle = c => {
  const n = dizi(c?.nokta, q => q && typeof q.id === 'string' && say(q.enlem) && say(q.boylam) ? { id: q.id, enlem: q.enlem, boylam: q.boylam, z: say(q.z) ? q.z : null } : null);
  return n.length >= 2 ? { zaman: say(c.zaman) ? c.zaman : Date.now(), nokta: n } : null;
};

export function projeDenetle(p) {
  if (!p || typeof p.ad !== 'string' || !Array.isArray(p.noktalar)) return null;
  return uclar({
    id: kim(p), ad: p.ad.slice(0, 40) || 'Proje', sistem: /^(tm|utm)\d\d$/.test(p.sistem) ? p.sistem : null, olusturma: +p.olusturma || Date.now(),
    noktalar: dizi(p.noktalar, noktaDenetle), bilinen: dizi(p.bilinen, bilinenDenetle), yeni: dizi(p.yeni, yeniDenetle), mesafe: dizi(p.mesafe, mesafeDenetle), hortum: dizi(p.hortum, hortumDenetle), yon: yonDenetle(p.yon), cerceve: cerceveDenetle(p.cerceve)
  });
}

export const depo = {
  veri: { surum: 1, aktif: null, ayar: { ...AYAR }, projeler: [] },

  yukle() {
    let ham = null;
    try { ham = localStorage.getItem(ANAHTAR); } catch { /* depo kapalı */ }
    if (ham) {
      try {
        const v = JSON.parse(ham);
        this.veri = { surum: 1, aktif: v.aktif, ayar: { ...AYAR, ...v.ayar }, projeler: v.projeler.map(projeDenetle).filter(Boolean) };
      } catch { try { localStorage.setItem(ANAHTAR + '.bozuk', ham); } catch { /* yer yok */ } }
    }
    if (!this.veri.projeler.length) this.veri.projeler.push(yeniProje('Proje 1'));
    if (!this.proje) this.veri.aktif = this.veri.projeler[0].id;
  },

  kaydet() {
    try { localStorage.setItem(ANAHTAR, JSON.stringify(this.veri)); return true; } catch { return false; }
  },

  get proje() { return this.veri.projeler.find(p => p.id === this.veri.aktif); },
  get ayar() { return this.veri.ayar; },

  // Yedekteki projeleri ekler; aynı proje varsa yalnızca eksik nokta ve ölçüleri tamamlar.
  birlestir(yedek) {
    let proje = 0, nokta = 0;
    for (const p of (yedek?.projeler ?? []).map(projeDenetle).filter(Boolean)) {
      const v = this.veri.projeler.find(q => q.id === p.id);
      if (!v) { this.veri.projeler.push(p); proje++; nokta += noktaSayisi(p); continue; }
      let ek = 0; const once = noktaSayisi(v);
      for (const tur of ['noktalar', 'bilinen', 'yeni', 'mesafe', 'hortum']) {
        const var_ = new Set(v[tur].map(n => n.id)), eksik = p[tur].filter(n => !var_.has(n.id)); v[tur].push(...eksik); ek += eksik.length;
        if (tur !== 'bilinen') v[tur].sort((a, b) => a.zaman - b.zaman);
      }
      v.yon ??= p.yon; v.cerceve ??= p.cerceve; uclar(v); nokta += noktaSayisi(v) - once; if (ek) proje++;
    }
    return { proje, nokta };
  }
};
