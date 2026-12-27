// Projeler ve noktalar yalnızca bu telefonda, tarayıcının kendi deposunda tutulur.
const ANAHTAR = 'noktaal.v1';
export const kimlik = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const AYAR = { sure: 30, ses: true, kod: '', kodlar: ['Ağaç', 'Çalı', 'Bordür', 'Rögar', 'Vana', 'Direk', 'Köşe'], daire: false, konumAcik: false, kurmadan: false };

export const yeniProje = (ad, sistem = null) => ({ id: kimlik(), ad, sistem, olusturma: Date.now(), noktalar: [] });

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
export function projeDenetle(p) {
  if (!p || typeof p.ad !== 'string' || !Array.isArray(p.noktalar)) return null;
  return { id: typeof p.id === 'string' ? p.id : kimlik(), ad: p.ad.slice(0, 40) || 'Proje', sistem: /^(tm|utm)\d\d$/.test(p.sistem) ? p.sistem : null, olusturma: +p.olusturma || Date.now(), noktalar: p.noktalar.map(noktaDenetle).filter(Boolean) };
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

  // Yedekteki projeleri ekler; aynı proje varsa yalnızca eksik noktaları tamamlar.
  birlestir(yedek) {
    let proje = 0, nokta = 0;
    for (const p of (yedek?.projeler ?? []).map(projeDenetle).filter(Boolean)) {
      const v = this.veri.projeler.find(q => q.id === p.id);
      if (!v) { this.veri.projeler.push(p); proje++; nokta += p.noktalar.length; continue; }
      const var_ = new Set(v.noktalar.map(n => n.id)), eksik = p.noktalar.filter(n => !var_.has(n.id));
      v.noktalar.push(...eksik); v.noktalar.sort((a, b) => a.zaman - b.zaman);
      nokta += eksik.length; if (eksik.length) proje++;
    }
    return { proje, nokta };
  }
};
