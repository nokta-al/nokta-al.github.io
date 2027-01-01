// Serbest ağda sırada hangi mesafe var? Az ölçüyle hatayı sınırın altına indiren sırayı verir.
import { onerilenler, uzaklik } from './kestirme.js';
import { AG_EN_AZ, agTahmin, denetimArtir, eklenince } from './ag.js';
export const YAKIN = 30, UZAK = 50; // m: önce kısa metrenin yettiği aralıklar
const IYI_DENETIM = 0.1;            // her mesafenin öbürlerince denetlenme payı için hedef; altında kalan nokta yine kabul edilir
const anahtar = (a, b) => a < b ? a + '|' + b : b + '|' + a;

/* yer: Map(id -> { y, x }) eldeki yerler (çözülmüşse çözümden, değilse GPS'ten), mesafe: [{ id, a, b, d, zaman }], sonuc: serbestCoz'un sonucu
   Dönen: { satir: [{ a, b, u, r95, tekrar }], neden } neden: 'nokta' (4 nokta yok), 'uzak' (aralar metrenin boyunu aşıyor),
     'tutmuyor' (ölçüler bir araya gelmiyor), 'genis' (alan dar, ölçecek yer kalmadı), null */
export function siradakiler({ yer, mesafe, sonuc, alet = 'serit' }) {
  const var_ = new Map(mesafe.map(m => [anahtar(m.a, m.b), m])), olculdu = (a, b) => var_.has(anahtar(a, b)), ara = (a, b) => uzaklik(yer.get(a), yer.get(b));
  const satir = [], ekle = (a, b, ek = {}) => { if (!satir.some(s => anahtar(s.a, s.b) === anahtar(a, b))) satir.push({ a, b, u: yer.has(a) && yer.has(b) ? ara(a, b) : null, ...ek }); };
  const eskiden = l => l.sort((p, q) => (p.teyit ?? 0) - (q.teyit ?? 0) || (p.zaman ?? 0) - (q.zaman ?? 0)).forEach(m => ekle(m.a, m.b, { tekrar: true })), ag = sonuc.ag;

  // 1) Tutmayan ölçüler yenilenir
  if (sonuc.hepsiSupheli) { eskiden(mesafe.filter(m => sonuc.mesafe.get(m.id)?.supheli)); return { satir, neden: null }; }
  for (const s of sonuc.suphe) if (s.tur === 'mesafe') { const l = [s.id, ...s.rakip].map(i => mesafe.find(m => m.id === i)); l.filter(m => m && !m.teyit).forEach(m => ekle(m.a, m.b, { tekrar: true })); } // en şüpheli önce; yeniden ölçülüp aynı çıkan listeden düşer
  const id = [...yer.keys()], olculmemis = () => { const l = id.filter(i => ag.sira.has(i)), c = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (!olculdu(l[i], l[j]) && ara(l[i], l[j]) >= 1.5 && ara(l[i], l[j]) <= UZAK) c.push([l[i], l[j]]); return c; };
  if (id.length < 2) return { satir, neden: 'nokta' };

  // 2) Çekirdek: aralarındaki 6 mesafenin hepsi ölçülecek dört nokta
  if (!ag) {
    const eksik = l => { for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (!olculdu(l[i], l[j])) ekle(l[i], l[j]); };
    if (id.length < 4) { eksik(id); satir.sort((p, q) => p.u - q.u); return { satir: satir.filter(s => s.u <= UZAK), neden: 'nokta' }; }
    // Denenecek en çok 12 nokta: önce ölçülmeye başlananlar, sonra yakınında çok nokta olanlar
    const kapali = new Set(sonuc.suphe.filter(s => s.tur === 'mesafe' && s.teyit && !s.rakip.length).map(s => mesafe.find(m => m.id === s.id)).map(m => anahtar(m.a, m.b))); // iki kez aynı çıkan ama tutmayan mesafeyle şekil kurulmaz
    const sayi = i => mesafe.filter(m => m.a === i || m.b === i).length, yakin = i => Math.min(8, id.filter(j => j !== i && ara(i, j) <= UZAK).length);
    const aday = id.map((i, k) => ({ i, k, n: sayi(i), y: yakin(i) })).sort((p, q) => q.n - p.n || q.y - p.y || p.k - q.k).slice(0, 12).map(q => q.i); let en = null;
    for (let a = 0; a < aday.length; a++) for (let b = a + 1; b < aday.length; b++) for (let c = b + 1; c < aday.length; c++) for (let d = c + 1; d < aday.length; d++) {
      const l = [aday[a], aday[b], aday[c], aday[d]], cift = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) cift.push([l[i], l[j]]);
      const u = cift.map(([p, q]) => ara(p, q)); if (Math.max(...u) > UZAK || Math.min(...u) < 1 || cift.some(([p, q]) => kapali.has(anahtar(p, q)))) continue;
      const t = agTahmin(l.map(i => ({ id: i, ...yer.get(i) })), cift, alet), puan = 100 * Math.min(t.r95, 1) + (t.denetim < 0.05 ? 3 : 0) + u.filter(v => v > YAKIN).length - 5 * cift.filter(([p, q]) => olculdu(p, q)).length;
      if (!en || puan < en.puan) en = { puan, l };
    }
    if (!en) return { satir, neden: 'uzak' };
    // Altısı da ölçülmüş ama şekil kapanmıyorsa içlerinde büyük bir yanlış var: GPS'e en uymayandan başlanır
    if (en.l.every((p, i) => en.l.every((q, j) => i >= j || olculdu(p, q)))) { const ic = mesafe.filter(m => en.l.includes(m.a) && en.l.includes(m.b)), f = m => Math.abs(m.d - ara(m.a, m.b)) - 1e3 * (m.teyit ?? 0); ic.sort((p, q) => f(q) - f(p)).forEach(m => ekle(m.a, m.b, { tekrar: true })); return { satir, neden: 'tutmuyor' }; }
    eksik(en.l); const yeni = satir.filter(s => !s.tekrar).sort((p, q) => p.u - q.u); return { satir: [...satir.filter(s => s.tekrar), ...yeni], neden: null };
  }

  // 3) Ağa girmemiş noktalar: ağdaki en az 3 noktaya. Başlanmış olan önce biter.
  const agda = id.filter(i => ag.sira.has(i)), dis = []; let neden = null;
  for (const t of id) {
    if (ag.sira.has(t)) continue;
    const secili = agda.filter(i => olculdu(t, i)).map(i => ({ id: i, ...yer.get(i), hy: 0.02 })), ic = m => agda.filter(i => !olculdu(t, i) && ara(t, i) <= m), gerek = Math.max(1, AG_EN_AZ - secili.length), boy = ic(YAKIN).length < gerek ? UZAK : YAKIN;
    const aday = ic(boy).map(i => ({ id: i, ...yer.get(i), hy: 0.02 })); if (aday.length < gerek) { neden = 'uzak'; }
    if (!aday.length && secili.length >= AG_EN_AZ) { eskiden(mesafe.filter(m => (m.a === t || m.b === t) && sonuc.mesafe.get(m.id)?.supheli)); continue; }
    if (aday.length) dis.push({ t, kalan: gerek, l: onerilenler([...aday, ...secili], yer.get(t), { alet, boy, k: secili.length + gerek, secili }) });
  }
  for (const q of dis.sort((p, r) => p.kalan - r.kalan)) for (const r of q.l.sort((a, b) => uzaklik(a, yer.get(q.t)) - uzaklik(b, yer.get(q.t)))) ekle(q.t, r.id);

  // 4) Hatası sınırın üstünde ya da denetimi zayıf kalan noktalar: hatayı en çok düşüren mesafe
  let en = null;
  for (const t of agda) {
    const d = sonuc.nokta.get(t).durum; if (!['asiyor', 'zayif'].includes(d) && !(d === 'supheli' && !satir.some(s => s.tekrar && (s.a === t || s.b === t)))) continue;
    for (const i of agda) if (i !== t && !olculdu(t, i) && ara(t, i) <= UZAK && ara(t, i) >= 1.5) { const e = eklenince(sonuc, t, { id: i }, alet); if (e && (!en || e.r95 < en.r95)) en = { t, i, r95: e.r95 }; }
  }
  // 5) Hata sınırın altında, ama içlerinden biri yanlış okunmuş olsa belli olmayacak: en zayıf denetlenen mesafeyi denetleyen ara
  if (!en && !satir.length) { const z = denetimArtir(sonuc, olculmemis(), alet, IYI_DENETIM); if (z) { ekle(z.a, z.b, { denetim: true }); return { satir, neden }; } }
  if (en) ekle(en.t, en.i, { r95: en.r95 }); else if (!satir.length && agda.some(t => ['asiyor', 'zayif'].includes(sonuc.nokta.get(t).durum))) neden = 'genis';
  return { satir, neden };
}

// Her şey tamamken sağlama için ölçülecek ara: önce metrenin kolay yettikleri
export function saglama({ sonuc, mesafe, alet = 'serit' }) {
  const ag = sonuc.ag; if (!ag) return null; const var_ = new Set(mesafe.map(m => anahtar(m.a, m.b))), id = [...ag.sira.keys()], cift = [];
  for (let i = 0; i < id.length; i++) for (let j = i + 1; j < id.length; j++) { const u = uzaklik(sonuc.D.get(id[i]), sonuc.D.get(id[j])); if (!var_.has(anahtar(id[i], id[j])) && u >= 3 && u <= UZAK) cift.push([id[i], id[j], u]); }
  // Telefonun gösterdiği yerden en çok ayrılan nokta bu sağlamaya girsin
  const f = i => sonuc.nokta.get(i).gpsFark ?? 0, uzak = id.reduce((e, i) => f(i) > f(e) ? i : e, id[0]), ayri = f(uzak) > 7 ? cift.filter(c => c.includes(uzak)) : [];
  for (const l of [ayri.filter(c => c[2] <= YAKIN), ayri, cift.filter(c => c[2] <= YAKIN), cift]) { const z = l.length && denetimArtir(sonuc, l, alet); if (z) return z; }
  return null;
}
