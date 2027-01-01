# Ankageo

360 derece kameralı çekim aracıyla Ankara’nın gerçek sokaklarını tarayan, tarayıcıda oynanan ücretsiz bir 3D sürüş oyunu.

Kurumlardan çekim işi al, haritada sarı görünen yolların üstünden geç, işi teslim et, paranı kazan. Çok hızlı geçersen görüntü bulanıklaşır ve o yeri yeniden çekmen gerekir. Net, zamanında ve hasarsız teslim prim getirir.

**Oyna:** https://ankageo.angaracity.com/

Kurulum gerekmez. Bilgisayarda klavye ve fareyle, telefonda dokunmatik düğmelerle oynanır: yalnız o an gereken düğmeler görünür, iş almak için ekrandaki öneriye dokunursun, çubuğu ileri itmek de gaz verir. Oyun yavaş çalışırsa duraklatma ekranından grafik ayarını düşür. Aynı ekrandaki Mevsim ayarı kışı açar.

## Tuşlar

| Tuş | İş |
| --- | --- |
| W A S D | Sür |
| Fare | Etrafa bak |
| Boşluk | El freni |
| E | Kurumun önünde iş al |
| T | Telefonla iş al |
| F | Aracı onar |
| H, R, C | Korna, radyo, kamera |
| M | Harita, duraklat |
| Haritada tıklama | İşaret koy ya da kaldır |
| Haritada beyaz ok | Elinde iş yokken o semte ışınlan |

## Kendi bilgisayarında çalıştırma

Derleme adımı yok. Dosyalar bir web sunucusundan açılmalı, `index.html` çift tıklanınca çalışmaz:

```
python3 -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` adresini aç.

## Kodun lisansı

Oyunun kendi kodu (`js/`, `index.html`, `style.css`) [PolyForm Noncommercial License 1.0.0](LICENSE.md) ile paylaşılır. Ticari olmayan amaçlarla kullanabilir, değiştirebilir ve paylaşabilirsin; satamazsın.

Required Notice: Copyright 2026 ANKARAGame (https://github.com/ANKARAGame/ankageo)

Bu lisans harita verisini, insan modellerini, dokuları, yazı tipini ve three.js’i kapsamaz. Onlar aşağıdaki kendi lisanslarında kalır.

## Kaynaklar ve lisanslar

Oyunda kullanılan açık kaynakların tam listesi ve şartları [LISANSLAR.txt](LISANSLAR.txt) dosyasında ve oyunun içindeki "Kaynaklar ve lisanslar" ekranında.

- Harita verisi © [OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright) ve [Overture Maps Foundation](https://overturemaps.org). `harita/` klasöründeki türetilmiş harita [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) ile paylaşılır.
- Ağaçların yerleri ve boyları: Meta ve World Resources Institute, [High Resolution Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forests/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- 3D motoru: [three.js](https://threejs.org), MIT lisansı ([metni](vendor/LICENSE-three.txt)).
- İnsan modelleri ([MakeHuman](http://www.makehumancommunity.org) ve topluluğu) ile [Poly Haven](https://polyhaven.com/license) dokuları: CC0 1.0.

Kurum adları yalnız haritada yer göstermek için kullanıldı, bu kurumların oyunla bir bağı yoktur. İşler ve ücretler kurgudur.
