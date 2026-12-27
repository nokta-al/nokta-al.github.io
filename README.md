# Nokta Al

Telefonla arazi noktası alan, NetCAD için dosya veren uygulama. iPhone (Safari) önceliklidir, Android'de (Chrome) de çalışır.
Sunucusu yoktur: noktalar yalnızca telefonda durur, hiçbir yere gönderilmez.

Hassasiyet telefonun GPS'i kadardır (açık havada yaklaşık ±5 m). Ön çalışma içindir; uygulama projesi, metraj ve aplikasyonda kullanılmaz.

| Dosya | İçerik |
|---|---|
| `index.html`, `app.css` | Ekranlar ve görünüm |
| `js/app.js` | Ekranların işleyişi |
| `js/konum.js` | Telefonun konum servisi (iPhone ve Android farkları) |
| `js/olcum.js` | Bir noktanın çok sayıda okumadan ortalaması, hata hesabı |
| `js/koordinat.js` | Enlem/boylam -> Y, X (ITRF96, 3 ve 6 derece) ve kot |
| `js/jeoit-tr.js` | Android için jeoit tablosu (EGM96) |
| `js/dosya.js` | NCN, DXF, CSV, KML yazımı |
| `js/cizim.js` | Ölçüm hedefi ve kroki çizimi |
| `js/depo.js` | Telefondaki kayıt ve yedek |
| `sw.js` | İnternetsiz çalışma |

**Bir dosyayı değiştirince** `sw.js` içindeki `SURUM` değerini de artırın (örnek: `nokta-al-1.0.1`). Yoksa telefonlar eski kopyayı açmaya devam eder.

Yazı tipi: B612 (SIL Open Font License, `font/LICENSE-B612.txt`).
