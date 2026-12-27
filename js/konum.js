// Telefonun konum servisini dinler. iPhone'da ekran kapanıp açılınca ya da okuma kesilince dinlemeyi yeniden başlatır.
export const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const ANDROID = /Android/.test(navigator.userAgent);
// iPhone yüksekliği deniz seviyesine göre verir (CLLocation.altitude, EGM2008). Android elipsoide göre verir.
export const YUKSEKLIK_TURU = IOS || /^Mac/.test(navigator.platform) ? 'deniz' : 'elipsoit';

const SECENEK = { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 };

export class Konum {
  constructor({ okuma, hata }) { this.okuma = okuma; this.hata = hata; this.acik = false; this.id = null; this.geldi = false; this.gecikme = Infinity; }

  basla() {
    if (!('geolocation' in navigator)) { this.hata('yok'); return; }
    this.birak();
    this.acik = true;
    this.son = performance.now();
    this.dinle();
    this.bekci = setInterval(() => {
      if (this.geldi && performance.now() - this.son > 12000) { this.son = performance.now(); navigator.geolocation.clearWatch(this.id); this.dinle(); }
    }, 3000);
  }

  dinle() { this.id = navigator.geolocation.watchPosition(p => this.al(p), e => this.sorun(e), SECENEK); }

  // Okuma seyrekleşirse bir tane iste
  iste() { if (this.acik && performance.now() - this.son > 3000 && !this.istek) { this.istek = true; const bit = () => { this.istek = false; }; navigator.geolocation.getCurrentPosition(p => { bit(); this.al(p); }, bit, { ...SECENEK, timeout: 8000 }); } }

  birak() { if (this.id != null) navigator.geolocation.clearWatch(this.id); clearInterval(this.bekci); this.id = null; }
  dur() { this.birak(); this.acik = false; }

  al(p) {
    const c = p.coords;
    if (!isFinite(c.latitude) || !isFinite(c.longitude) || !(c.accuracy >= 0)) return;
    // Önbellekten gelen eski konumu atla. Telefon saati kayık olabilir; bu yüzden en küçük gecikmeye göre bakılır.
    const g = Date.now() - p.timestamp;
    this.gecikme = Math.min(this.gecikme, g);
    if (g - this.gecikme > 10000) return;
    this.son = performance.now(); this.geldi = true;
    const v = typeof c.altitude === 'number' && isFinite(c.altitude) && !(c.altitudeAccuracy < 0);
    this.okuma({ enlem: c.latitude, boylam: c.longitude, hata: Math.max(c.accuracy, 0.01), h: v ? c.altitude : null, hHata: v && c.altitudeAccuracy > 0 ? c.altitudeAccuracy : null, zaman: p.timestamp });
  }

  sorun(e) {
    if (e.code === 1) { this.birak(); this.hata('red'); }
    else this.hata('bekle');
  }
}
