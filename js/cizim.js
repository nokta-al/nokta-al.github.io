// Mavi paftanın çizimleri: ölçüm hedefi ve kroki. Her şey ölçekli çizilir.
const BEYAZ = a => `rgba(255,255,255,${a})`, SARI = '#ffcf33';
const YAZI = (px, kalin = 600) => `${kalin} ${px}px -apple-system, BlinkMacSystemFont, "SF Pro Text", Roboto, "Helvetica Neue", Arial, sans-serif`;
const GUZEL = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
export const mesafe = m => m >= 1000 ? `${m / 1000} km` : `${m} m`;

export function tuval(c) {
  const o = Math.min(window.devicePixelRatio || 1, 3), w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * o) || c.height !== Math.round(h * o)) { c.width = Math.round(w * o); c.height = Math.round(h * o); }
  const x = c.getContext('2d'); x.setTransform(o, 0, 0, o, 0, 0); x.clearRect(0, 0, w, h);
  return { x, w, h };
}
const cizgi = (x, a, b, c, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
const daire = (x, a, b, r) => { x.beginPath(); x.arc(a, b, r, 0, 2 * Math.PI); };

// Hatanın rahat sığacağı alan yarıçapı (m)
export const hedefOlcek = hata => GUZEL.find(g => g >= 5 && g >= hata * 1.3) ?? 50000;

// d: { ust, alt, olcek, hata, noktalar:[{d,k,al}], olcum }
export function hedefCiz(c, d) {
  const { x, w, h } = tuval(c);
  const yuk = h - d.ust, cx = w * (w > 520 ? 0.5 : 0.6), cy = d.ust + yuk / 2;
  const R = Math.max(40, Math.min(yuk / 2 - 14, w - cx - 14)), s = R / d.olcek;

  x.lineWidth = 1; x.strokeStyle = BEYAZ(.2);
  cizgi(x, 0, cy, w, cy); cizgi(x, cx, d.ust, cx, h);
  const adim = d.olcek <= 5 ? 1 : d.olcek / (/^1/.test(d.olcek) ? 5 : 4);
  for (let r = adim; r < d.olcek - 1e-6; r += adim) { x.strokeStyle = BEYAZ(.22); daire(x, cx, cy, r * s); x.stroke(); }
  x.strokeStyle = BEYAZ(.55); daire(x, cx, cy, R); x.stroke();

  if (d.hata != null) {
    const r = Math.min(d.hata * s, R * 1.02);
    daire(x, cx, cy, r); x.fillStyle = BEYAZ(.13); x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#fff'; x.stroke();
    const n = d.noktalar.length;
    d.noktalar.forEach((p, i) => {
      const a = cx + p.d * s, b = cy - p.k * s;
      if (Math.hypot(a - cx, b - cy) > R) return;
      daire(x, a, b, i === n - 1 ? 4.5 : 2.6);
      if (p.al === false) { x.lineWidth = 1.2; x.strokeStyle = BEYAZ(.8); x.stroke(); }
      else { x.fillStyle = i === n - 1 ? '#fff' : BEYAZ(d.olcum ? .75 : .2 + .5 * (i + 1) / n); x.fill(); }
    });
    if (d.olcum) { x.lineWidth = 2; x.strokeStyle = '#fff'; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cizgi(x, cx + p * 9, cy + q * 9, cx + p * 20, cy + q * 20); }
  }
  // Dış halkanın gerçek uzunluğu
  const t = mesafe(d.olcek), a = -Math.PI / 4, tx = cx + Math.cos(a) * R, ty = cy + Math.sin(a) * R;
  x.font = YAZI(13); const tw = x.measureText(t).width;
  x.fillStyle = d.zemin; x.fillRect(tx - tw / 2 - 5, ty - 10, tw + 10, 20);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, tx, ty + .5);
}

// ---- Kroki ----
export function krokiSigdir(w, h, ust, alt, noktalar) {
  if (!noktalar.length) return null;
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const p of noktalar) { const r = Math.min(p.hata || 0, 50); y0 = Math.min(y0, p.y - r); y1 = Math.max(y1, p.y + r); x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r); }
  const sag = Math.min(70, 20 + 8 * Math.max(...noktalar.map(p => (p.ad ?? '').length))); // en sağdaki noktanın adı da sığsın
  const gen = Math.max(y1 - y0, 12), yuk = Math.max(x1 - x0, 12), W = w - 24 - sag, H = h - ust - alt;
  const s = Math.min(W / gen, H / yuk);
  return { s, y: (y0 + y1) / 2, x: (x0 + x1) / 2, ox: 24 + W / 2, oy: ust + H / 2 };
}

// g: görünüm {s,y,x,ox,oy}; d: { ust, noktalar, cizgiler, ben:{y,x,hata}|null, secili:id }
// Nokta türü: 'bilinen' üçgen, 'metre' halka ya da dolu daire, türsüz olan GPS noktasıdır. dolu: hesaba giren ya da kabul edilen
export function krokiCiz(c, g, d) {
  const { x, w, h } = tuval(c);
  if (!g) return [];
  const X = y => g.ox + (y - g.y) * g.s, Y = v => g.oy - (v - g.x) * g.s;

  x.save(); x.beginPath(); x.rect(0, d.ust, w, h - d.ust); x.clip(); // başlığın üstüne taşmasın
  // Izgara
  const iz = GUZEL.find(v => v * g.s >= 56) ?? 100000;
  x.lineWidth = 1; x.strokeStyle = BEYAZ(.13);
  for (let v = Math.ceil((g.y - g.ox / g.s) / iz) * iz; X(v) <= w; v += iz) cizgi(x, X(v), d.ust, X(v), h);
  for (let v = Math.ceil((g.x - (h - g.oy) / g.s) / iz) * iz; Y(v) >= d.ust; v += iz) cizgi(x, 0, Y(v), w, Y(v));

  // Metreyle ölçülen mesafeler
  for (const k of d.cizgiler ?? []) { x.setLineDash(k.supheli ? [7, 5] : k.sirada ? [2, 6] : []); x.lineCap = k.sirada ? 'round' : 'butt'; x.lineWidth = k.supheli ? 2.5 : k.sirada ? 3 : 1.5; x.strokeStyle = k.supheli ? SARI : k.sirada ? '#fff' : BEYAZ(.6); cizgi(x, X(k.p.y), Y(k.p.x), X(k.q.y), Y(k.q.x)); }
  x.setLineDash([]); x.lineCap = 'butt';

  // Hata daireleri
  x.lineWidth = 1; x.strokeStyle = BEYAZ(.4); x.fillStyle = BEYAZ(.05);
  for (const p of d.noktalar) if (p.hata > 0 && !(p.tur && p.hata * g.s < 5)) { daire(x, X(p.y), Y(p.x), Math.max(p.hata * g.s, 1)); x.fill(); x.stroke(); }

  if (d.ben) { const a = X(d.ben.y), b = Y(d.ben.x); if (d.ben.hata) { x.lineWidth = 1; x.strokeStyle = BEYAZ(.5); x.setLineDash([3, 4]); daire(x, a, b, d.ben.hata * g.s); x.stroke(); x.setLineDash([]); } x.lineWidth = 2; x.strokeStyle = '#fff'; cizgi(x, a - 7, b, a + 7, b); cizgi(x, a, b - 7, a, b + 7); }

  // Noktalar ve çakışmayan adlar
  const dolu = [], yer = [];
  x.textBaseline = 'middle'; x.textAlign = 'left'; x.font = YAZI(13);
  for (const p of [...d.noktalar].reverse()) {
    const a = X(p.y), b = Y(p.x), sec = p.id === d.secili;
    if (a < -20 || a > w + 20 || b < d.ust - 20 || b > h + 20) continue;
    yer.push({ id: p.id, a, b });
    const r = (sec ? 7 : 4) + (p.tur ? 1.5 : 0), renk = p.uyari ? SARI : '#fff';
    if (p.tur === 'bilinen') { x.beginPath(); x.moveTo(a, b - r * 1.25); x.lineTo(a + r * 1.1, b + r * .7); x.lineTo(a - r * 1.1, b + r * .7); x.closePath(); } else daire(x, a, b, r);
    x.fillStyle = p.tur && !p.dolu ? d.zemin : renk; x.fill();
    if (sec) { x.lineWidth = 3; x.strokeStyle = '#d9251c'; x.stroke(); } else if (p.tur && !p.dolu) { x.lineWidth = 1.8; x.strokeStyle = renk; x.stroke(); }
    const tw = x.measureText(p.ad).width, k = [a + 9, b - 9, a + 9 + tw, b + 9];
    if (!sec && (k[2] > w - 4 || dolu.some(q => k[0] < q[2] && k[2] > q[0] && k[1] < q[3] && k[3] > q[1]))) continue;
    dolu.push(k); x.fillStyle = renk; x.fillText(p.ad, a + 9, b + .5);
  }

  x.restore();

  // Jalon ölçek çubuğu
  const m = [...GUZEL].reverse().find(v => v * g.s <= Math.min(130, w * .36)) ?? 1, L = m * g.s, bx = 16, by = h - 18;
  x.fillStyle = '#fff'; x.fillRect(bx - 1.5, by - 1.5, L + 3, 9);
  for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#fff' : '#d9251c'; x.fillRect(bx + L * i / 4, by, L / 4, 6); }
  x.fillStyle = '#fff'; x.font = YAZI(13); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillText(mesafe(m), bx, by - 7);

  // Kuzey
  const kx = w - 26, ky = d.ust + 14;
  x.fillStyle = '#fff'; x.beginPath(); x.moveTo(kx, ky); x.lineTo(kx + 7, ky + 20); x.lineTo(kx, ky + 15); x.lineTo(kx - 7, ky + 20); x.closePath(); x.fill();
  x.textAlign = 'center'; x.fillText('K', kx, ky + 36);
  return yer;
}
