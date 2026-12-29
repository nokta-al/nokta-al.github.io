# Nokta Al

Telefonla arazi noktası alan, NetCAD için dosya veren uygulama. iPhone (Safari) önceliklidir, Android'de (Chrome) de çalışır.
Sunucusu yoktur: noktalar yalnızca telefonda durur, hiçbir yere gönderilmez.

İki yöntemi vardır:

- **GPS:** Telefonun konumu. Açık havada yaklaşık ±5 m. Ön çalışma içindir; uygulama projesi, metraj ve aplikasyonda kullanılmaz.
- **Metre:** Koordinatı bilinen noktalara şerit metre ya da lazermetreyle ölçülen mesafeler, kot için su hortumu. Program bütün ölçüleri birlikte dengeler, her noktanın hatasını hesaplar ve hatası 7 cm'yi aşan noktayı dosyaya koymaz.

## Metre bölümünün hesabı

- Bilinmeyenler: yeni noktalar ve bilinen noktaların kendisi. Bilinen noktanın koordinatı da ölçü sayılır: haritadan alınan ±7 cm, harita biriminin ölçtüğü ±3 cm.
- Tek mesafenin ortalama hatası: şerit metrede `(0,005√S + 0,00015S + 0,015) / 3` m, lazermetrede 1 cm. İki okuma arasındaki fark parantez içindeki sınırı aşarsa ölçü kabul edilmez.
- Ekrandaki hata, %95 hata yarıçapıdır. Ölçüler birbirini beklenenden kötü tutarsa büyütülür, hiçbir zaman varsayılanın altına indirilmez.
- Kabul için en az 4 mesafe gerekir. Öbürlerini tutmayan mesafe ya da bilinen nokta hesaptan çıkarılır ve kullanıcıya söylenir.
- Hata, bilinen noktalara göredir. Hepsinin birlikte kayması ölçülerden anlaşılamaz.

| Dosya | İçerik |
|---|---|
| `index.html`, `app.css` | Ekranlar ve görünüm |
| `js/app.js` | Ekranların işleyişi |
| `js/metre.js` | Metre bölümünün ekranları |
| `js/ag.js` | Mesafe ve hortum ölçülerinin dengelenmesi, hata hesabı, yanlış ölçü bulma |
| `js/kestirme.js` | Noktanın kabaca yeri, hangi noktalara ölçüleceği, NCN okuma, sınırlar |
| `js/konum.js` | Telefonun konum servisi (iPhone ve Android farkları) |
| `js/olcum.js` | GPS noktasının çok sayıda okumadan ortalaması, hata hesabı |
| `js/koordinat.js` | Enlem/boylam ile Y, X arasında dönüşüm (ITRF96, 3 ve 6 derece) ve kot |
| `js/jeoit-tr.js` | Android için jeoit tablosu (EGM96) |
| `js/dosya.js` | NCN, DXF, CSV, KML yazımı |
| `js/cizim.js` | Ölçüm hedefi ve kroki çizimi |
| `js/depo.js` | Telefondaki kayıt ve yedek |
| `sw.js` | İnternetsiz çalışma |

**Bir dosyayı değiştirince** `sw.js` içindeki `SURUM` değerini de artırın (örnek: `nokta-al-2.0.1`). Yoksa telefonlar eski kopyayı açmaya devam eder. Yeni dosya eklerseniz `DOSYALAR` listesine de yazın.

Yazı tipi: B612 (SIL Open Font License, `font/LICENSE-B612.txt`).
