# STREET GRUDGE v3 — Director's Cut

You and your rival start the day on opposite sides of town. Find each other — across three floors, or in the open city — before the **Grudge Meter** hits `0%` and you forget why you were mad.

**[Play Street Grudge](https://deswear.github.io/street-grudge/)** in the browser, or open the [event booth version](https://deswear.github.io/street-grudge/?mode=booth&lang=en&seed=ROOFTOP). Nothing to install. After the first load it also runs offline.

![Side-view fight in Street Grudge](assets/screenshot.png)

Satirical 2D arcade fighting & city-search game blending **Classic 2-Screen Side-View Street Fighter** action with a **Top-Down Open-World** city brawl. No instant arena spawns.

## Çalıştırma & Başlatıcılar / How to Play & Launchers

Hiçbir sunucu, derleme veya kurulum gerekmez (**%100 çevrimdışı**):

- **Modüler Sürüm:** `index.html` dosyasına çift tıklayıp herhangi bir modern tarayıcıda (Chrome, Edge, Firefox) açın.
- **Tek Dosya (Portable) Sürüm:** `street-grudge-tek-dosya.html` — tüm CSS ve `src/*.js` modülleri tek bir çevrimdışı HTML dosyasına gömülüdür. Dövüşçü ve arena görselleri için yanında `assets/` klasörü durmalıdır.
- **Masaüstü Tek-Tık Başlatıcılar (Desktop Launchers):**
  - **Windows:** `OYUNU_BASLAT.bat`
  - **macOS:** `OYUNU_BASLAT.command`
  - **Web Kısayolu:** `Street_Grudge_Oyna.url`

### Telefon kumanda (prototip) / Phones as controllers (prototype)

`TELEFONLA_OYNA.bat` oyunu bu bilgisayarda açar, telefon ekrandaki kodu okutur ve kumanda olur. İlk telefon P1, ikincisi P2. Node.js ve internet gerekir. Klavye ve gamepad aynen çalışır.

- **İnternetli / with internet:** `node phone/relay.js --internet --open`. The phone page is reached through a Cloudflare quick tunnel, so the Windows firewall and the router do not matter. No account. On Windows the first run downloads Cloudflare's `cloudflared` into `phone/.cache/` and checks its SHA-256; elsewhere install `cloudflared` first. Only the controller page and button presses go through it. When phone and computer can reach each other directly, button presses skip Cloudflare.
- **İnternetsiz / offline:** `node phone/relay.js --open`. Same Wi-Fi, nothing downloaded. Windows must allow Node.js through its firewall.
- **Yayındaki site / published site:** the title screen has a PLAY WITH PHONES button, nothing to install. `phone/rooms.js` is the small public server that brings the game and the phones together (`node phone/rooms.js`, no packages). Phone and computer then talk directly when their networks allow it, otherwise through that server. It stores nothing: rooms live in memory and close five minutes after they fall out of use. `node phone/preview.js` tries this route before publishing. Without the server the button says so and the game plays as before.

## Oyun Modları / Game Modes (v3 Director's Cut)

1. **Street Fighter: 2 Ekran Yan Görünüm (1P → vs AI ←)** *(Varsayılan)* — Sol ekranda 1. Oyuncu batıdan sağa (`→`), sağ ekranda AI rakip doğudan sola (`←`) ilerler. İki dövüşçü aynı katta karşılaştığı an bölünmüş ekran parçalanır ve klasik tek ekran 2D Street Fighter arenasına birleşir!
2. **🏆 Arcade Turnuva / Arcade Ladder (5 Rakip + Boss `AMİR TARIK`, `mode: 'arcade'`)** — Yan görünüm (`SideFighterEngine`) üzerinde **6 aşamalı turnuva merdiveni**: Tur `1/6`..`5/6` boyunca artan hız ve güç çarpanıyla (`0.95x` → `1.12x`) 5 farklı sokak rakibiyle karşılaşın (`+750 × Tur` geçme bonusu), skoru koruyarak ilerleyin ve **Final `6/6`** aşamasında Büyük Boss **AMİR TARIK "MÜHÜR"**'ü nakavt ederek `+5.000` Şampiyonluk Bonusu ile **🏆 Arcade Turnuva Şampiyonu** unvanını kazanın!
3. **Street Fighter: 2 Ekran Yan Görünüm (2P Yerel)** — Aynı klavyede 2 oyunculu yerel yan görünüm kovalamaca ve birleşen arcade kapışması.
4. **Açık Dünya Top-Down (1P vs 6 AI FSM Rakip)** — Downtown & Uptown açık şehir haritasında 6 benzersiz yapay zeka rakibi, Metro Ekspres hattı ve Segway'li Güvenlik Şefi (Mall Cop).

## v3 Director's Cut Özellikleri / Features

- **3 Katlı Şehir (3 Interconnected Vertical Floors — `src/sidefighter.js`):**
  - **Kat 0:** Metro Tüneli (`Subway Tunnel`)
  - **Kat 1:** Ana Cadde (`Main Street`)
  - **Kat 2:** Çatı İzleme Partisi (`Rooftop Watch Party`): dev ekran, turnuva tablosu ve seyirci. Her tur altın saatten geceye ilerler; tamamı `src/rooftop.js` içinde kodla çizilir.
  - Parlayan merdiven ve asansörlerde `[W]` / `[↑]` ile kat değiştirip rakibin önünü kesin.
- **5 Oynanabilir Dövüşçü (5 Playable Fighters):**
  - **KEREM "HADOU-KAHVE"** — Dengeli Karateci • Ateş Topu (`Kin Hadou-Dalgası` / `Petty Hadou-Blast`)
  - **DEMİR "BÜRO TANKI"** — Ağır Dövüşçü (+HP) • Şok Dalgası (`Asfalt Depremi` / `Asphalt Slam`)
  - **ZEYNEP "METRO RÜZGARI"** — Ultra Hızlı • Kasırga Tekmesi (`Metro Kasırgası` / `Subway Cyclone`)
  - **KADİR "KALDIRIM KRALI"** — Agresif • 3'lü Alev Yayılımı (`Üçlü Kin Alevi` / `Triple Petty Flame`)
  - **SELİN "TESPİT ŞİMŞEĞİ"** — Şimşek Atılım • Yıldırım Ok + +%8 Öfke (`Tespit Şimşeği` / `Audit Lightning`)
- **Aktif Yangın Musluğu Gayzeri (Hydrant Air-Juggle Geyser) & Seri Boss Baskını (`AMİR TARIK`):**
  - Kırılan yangın muslukları `12 sn` boyunca yüksek basınçlı su gayzeri fışkırtır; yanından geçen dövüşçüyü havaya fırlatarak (`Air Juggle`) havada kombo fırsatı yaratır ve ıslanan çorap öfkesiyle `+%10` Grudge verir!
  - 1P modunda üst üste her **2 galibiyet serisinde (`Win Streak`)** gizli bölüm sonu rakibi **AMİR TARIK "MÜHÜR"** (`175 HP`, 3'lü mühür dalgası, `+2.000` Boss nakavt ödülü) sahneye iner.
- **Kusursuz Parry (`[L]`) & Ultra Süper (`[U]`):**
  - Tam darbe anında blok (`[L]`) zamanlayarak **Perfect Parry** yapın ve karşı saldırı penceresi açın.
  - **SUPER %100** dolduğunda `[U]` ile sinematik **Ultra Super** bitirici hareketini patlatın.
- **Öfke / Sakinleşme Barı (Grudge Meter):** Yürüdükçe öfke azalır. `%70+` iken `+%35` hasar ve özel hareketler açıktır. `%0`'a inerse karakter neden sinirlendiğini unutur ve dövüş iptal olur!
- **6 Eşsiz Top-Down Rakip & AI FSM:** `DailyRoutine_Wander`, `Searching`, `Aggro_Combat`, `CalmedDown` durum makinesi, sokak silahları fırlatma (`[C]`), kırılabilir yangın muslukları/çöp kutuları, espresso/taco takviyeleri ve Segway'li Mall Cop.
- **Uyarlanabilir Chiptune BGM & Web Audio SFX:** Harici ses dosyası gerektirmeyen prosedürel müzik/efekt motoru, TR/EN dil değiştirici, mobil dokunmatik kontroller, **Esc ile duraklatma / pause**, ve katı `file://`/özel pencere/iframe ortamlarında hatasız çalışan korumalı `localStorage` katmanı.

## Modüler Dosya Yapısı / Architecture

- `index.html` — Oyun arayüzü, HUD iskeleti ve sıkı CSP başlıkları
- `styles.css` — %100 çevrimdışı çizgi-roman / retro arcade stilleri
- `street-grudge-tek-dosya.html` — `styles.css` ve tüm `src/*.js` modülleriyle birebir senkronize tek dosya çevrimdışı paket
- `src/security.js` — Güvenli `localStorage` yardımcıları (`getSafeStorage`, `safeGetItem`/`safeSetItem`/`safeRemoveItem`, `readBoundedInt`/`writeBoundedInt`), XSS/CSP metin ve renk doğrulama
- `src/config.js` — Sabitler, TR/EN dil paketi, oynanabilir dövüşçüler ve 6 rakip profili
- `src/audio.js` — Prosedürel Web Audio API ses efektleri ve uyarlanabilir chiptune BGM
- `src/world.js` — Downtown/Uptown harita düzeni, binalar, metro, asansör, çarpışma fiziği
- `src/fighters.js` — Dövüşçü sınıfı, öfke çarpanı, parry/süper ve saldırı mekanikleri
- `src/renderer.js` — Cel-shaded çizgi roman 2D renderer, 3D paralaks çatılar, split-screen ve minimap
- `src/rooftop.js` — Çatı izleme partisi arenası: gökyüzü, seyirci, dev ekran
- `src/sidefighter.js` — v3 Yan görünüm 2 ekran Street Fighter arama motoru, 3 katlı sahne, merdiven/asansör ve arena birleşimi
- `src/game.js` — Birleşik oyun döngüsü (`sf1p`, `arcade`, `sf2p`, `topdown`), girdi yönetimi, AI FSM, korumalı skor kaydı ve HUD senkronizasyonu
- `OYUNU_BASLAT.bat` / `OYUNU_BASLAT.command` / `Street_Grudge_Oyna.url` — Masaüstü ve web başlatıcılar

## Doğrulama & Testler / Verification & Tests

```bash
for f in src/*.js; do node --check "$f"; done
node --test tests/security.test.js tests/gameplay-fixes.test.mjs tests/smoke.test.mjs
```
