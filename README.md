<div align="center">

# Trạm Gia Đình *(Family Hub)*

### Biến Samsung Smart TV Tizen 5.5 thành Khung tranh sống động, Launcher chính & Trợ lý AI quản gia của cả nhà
### Turn your Samsung Tizen 5.5 TV into a Living Ambient Gallery, Primary Launcher & AI Family Butler

<p>
  <img src="https://img.shields.io/badge/version-2.3.0-facc15?style=for-the-badge" alt="Version 2.3.0" />
  <img src="https://img.shields.io/badge/Tizen-5.5%2B-1428A0?style=for-the-badge&logo=samsung" alt="Tizen 5.5+" />
  <img src="https://img.shields.io/badge/Node.js-v4.4.3%20Zero--Deps-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js v4.4.3 Zero-Deps" />
  <img src="https://img.shields.io/badge/Chromium-69%20Pure%20ES5-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chromium 69 ES5" />
  <img src="https://img.shields.io/badge/AI-Gemini%20%2B%20Gemma%204%20%2B%20Free%20TTS-8E75B2?style=for-the-badge" alt="Gemini + Gemma 4 + Free TTS" />
  <img src="https://img.shields.io/badge/UI%20Language-Ti%E1%BA%BFng%20Vi%E1%BB%87t-da251d?style=for-the-badge" alt="Vietnamese UI" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" />
</p>

**[🇻🇳 Tiếng Việt](#-tiếng-việt)** &nbsp;•&nbsp; **[🇬🇧 English](#-english)** &nbsp;•&nbsp; **[📦 Tải bản `.wgt` / Releases](../../releases/latest)** &nbsp;•&nbsp; **[🙏 Ghi công *Nhà Mình*](https://github.com/meocong/prj-tv-samsung)**

</div>

---

> **TL;DR:** Zero `npm` dependencies. Zero root required. One `.wgt` package (~80 KB) running natively on a 2020 Samsung TV (**Tizen 5.5 / Node.js v4.4.3 / Chromium 69**). Ambient photos on the surface, a smart Vietnamese AI butler with **7-model Free Tier fallback rotation + free unlimited Vietnamese TTS** underneath, a 2-button kid-friendly remote UX, a primary launcher watchdog, and a zero-install phone web remote over LAN.

```mermaid
flowchart LR
  Phone["📱 Phone Web UI\n(PIN + Voice Keyboard)"] -- "HTTP LAN :8855" --> Svc["⚙️ Node.js v4.4.3 Service\n(Zero npm deps + CA Roots)"]
  TV["📺 TV WebView\n(Chromium 69 ES5)"] -- "Poll 2.5s / API" --> Svc
  TV -- "Direct HTTPS\n(Fresh CAs, No CORS)" --> Feeds["🖼️ Bing / Open-Meteo\nPNJ Gold / VCB / RSS"]
  Svc -- "REST :8001\n(Watchdog)" --> Tizen["🖥️ Samsung Tizen OS\n(Apps & YouTube Timer)"]
  Svc -- "7-Model Cascade\n+ Cooldowns" --> Gemini["✨ Gemini / Gemma 4\n+ 2× Gemini TTS"]
  Svc -- "Fallback MP3\n(MD5 Cache)" --> GTTS["🔊 Free Unlimited TTS\n(vi-VN)"]
  Svc -- "Bundled CA Roots" --> Tavily["🌐 Tavily Search\n(12h Cache + Daily Cap)"]
```

---

## 🇻🇳 Tiếng Việt

### Tại sao dự án này ra đời?
Smart TV phòng khách thường ồn ào, đầy quảng cáo và thụ động. **Trạm Gia Đình** lật ngược trải nghiệm đó: bình thường chỉ là **khung tranh phong cảnh Bing hoặc ảnh gia đình**, gọn gàng góc dưới với đồng hồ, thời tiết, Âm lịch Việt Nam và giá vàng/tỷ giá. Ẩn phía sau nút **OK** là một **trợ lý AI quản gia** biết nhắc lịch đi học, nhắc học bài 20 phút, dự báo cách mặc đồ ngày mai, kể chuyện dài nhiều phần cho bé, và tra cứu tin mới — tất cả gói gọn trong **1 ứng dụng duy nhất** không cần root TV và **vẫn chạy trơn tru ngay cả khi hết quota Free Tier**.

### Tính năng nổi bật

- **Khung tranh sống động & HUD tối giản**
  - Trình chiếu kết hợp **ảnh phong cảnh Bing mỗi ngày** và **ảnh gia đình tải hàng loạt** từ điện thoại (tối đa **50 ảnh**, tự nén Full HD JPEG ngay trên máy).
  - Góc dưới hiển thị: giờ, nhiệt độ hiện tại, **Âm lịch Việt Nam (GMT+7)**, dòng **Giá vàng SJC (PNJ) & USD (Vietcombank)** cố định dễ đọc, và ticker xoay chậm 20s cho lịch sắp tới / ngày giỗ-sinh nhật Âm-Dương / tin mới VnExpress.
  - Chế độ ngủ đêm **Eco** tự động (màn đen dịu + dịch chuyển đồng hồ mỗi 90s chống lưu ảnh màn hình).

- **3 Nhân vật Trợ lý AI SVG có biểu cảm** *(chạm là đổi & lưu ngay)*
  - 🐰 **Bác Thỏ Quản Gia** (`rabbit`) — ấm áp, hóm hỉnh, thông thái.
  - 🦉 **Cô Cú Mèo Thông Thái** (`owl`) — dịu dàng, uyên bác, mê kể chuyện khoa học & thiên nhiên.
  - 🤖 **Chú Robot Bông** (`robot`) — vui nhộn, tếu táo, mê vũ trụ & khám phá.
  - Mỗi nhân vật có SVG riêng `160×155` với 6 biểu cảm (`sleepy`, `thinking`, `happy`, `playful`, `story`, `remind`) + hoạt ảnh khi nói (tối ưu cho Chromium 69).

- **Thiết kế cho One Remote & trẻ nhỏ**
  - Vì Samsung One Remote đời mới **không cho app sideload lấy micro**, hội thoại trên TV dùng **2 nút màu siêu to `◀ Trái` / `▶ Phải`** thay vì menu phức tạp — có tùy chọn **tự đọc to 2 lựa chọn** cho bé chưa biết đọc nhiều chữ.
  - **Chuông báo êm dịu** (file WAV `44.1kHz` phát tuần tự qua `/api/chime.wav` hỗ trợ HTTP `206 Range`) vang lên trước khi nói để không làm cả nhà giật mình khi đến giờ nhắc.
  - **Tự động quay về khung tranh** (hoặc màn ngủ đêm Eco) sau **3 phút** không thao tác sau khi đọc xong.
  - Kể chuyện dài 7–10 câu có trí nhớ nối tiếp nhiều phần (`activeStory`), tự cuộn chữ mượt khi đọc.

- **Quay vòng model thông minh 3 tầng (Free-Tier-First, không gián đoạn)**
  - **Suy nghĩ (7 model Free Tier):** tự động trượt xuống model nhẹ hơn khi gặp HTTP `429`/quota/`503`:
    `gemini-helium` → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemma-4-31b-it` → `gemma-4-26b-a4b-it` (tự động retry Gemma 4 ở chế độ JSON thuần + lọc thought channel), cuối cùng mới về câu trả lời offline.
  - **Giọng nói (2 model Gemini TTS + giọng miễn phí không giới hạn):**
    1. Xoay vòng giữa `gemini-3.8-flash-lite-tts` và `gemini-3.8-flash-tts` (2 hạn mức ngày Free Tier độc lập), cache `.wav` theo MD5 + sửa header RIFF/data + retry không kèm `speech_metadata`.
    2. Khi cả 2 model Gemini TTS hết hạn mức / tạm nghỉ (hoặc chưa nhập key): tự chuyển sang **giọng đọc tiếng Việt miễn phí (`gtts_free`)**, cắt câu `<= 170` ký tự, nối MP3 sạch ID3, cache `.mp3` và phục vụ HTTP `206 Range`.
    3. Nếu mất mạng hoàn toàn: thử fallback `window.speechSynthesis` (`vi-VN`) trên TV trước khi hiện phụ đề tĩnh.
  - **Cooldown thông minh:** tự đọc thời gian chờ từ lỗi Google (vd: `retry in 8h29m40s`) để bỏ qua tức thì model hết limit, tự reset khi đổi API Key mới hoặc bấm nút **Đặt lại xoay vòng** trên điện thoại.
  - **Tavily Web Search** kèm bộ chứng chỉ gốc nhúng sẵn (`service/ca_roots.js`) cho Node `v4.4.3`, cache **12 giờ** + **trần quota mỗi ngày**.

- **Launcher chính & Quản lý thời gian xem YouTube**
  - Ngăn kéo ứng dụng ẩn sau nút `▼`: danh sách app TV, video YouTube chọn lọc theo kênh RSS (không cần YouTube API Key), nguồn vào TV/AV/HDMI và cài đặt nhanh.
  - Watchdog nền giám sát qua REST `127.0.0.1:8001`: thoát app là tự về Trạm Gia Đình, tự mở khi bật TV (`on-boot="true"` với chứng chỉ Partner của Apps2Samsung), tự đóng app chạy ẩn giải phóng RAM, và **giới hạn phút xem YouTube** cho bé (tự kéo về khi hết giờ).

- **Web điều khiển trên điện thoại (không cần cài app)**
  - Bấm `▲` trên TV để hiện **mã QR ngoại tuyến** (`js/qr.js`) và **mã PIN 6 số ngẫu nhiên mỗi phiên**.
  - Truy cập `http://<IP-TV>:8855`:
    1. **Trợ lý & Loa TV:** Dùng micro trên bàn phím điện thoại để hỏi AI, đọc nguyên văn qua loa TV, xem hội thoại gần đây.
    2. **Lịch & Bé Lavi:** Thêm / **Sửa trực tiếp** / **Bật-Tắt nhanh** / Xóa lịch nhắc (tự lưu ngay), ngày giỗ Âm-Dương, giới hạn YouTube.
    3. **Tranh & TV:** Tải nhiều ảnh gia đình cùng lúc, chọn chế độ ảnh nền, giờ ngủ đêm Eco, tọa độ thời tiết, bật/tắt Launcher chính.
    4. **AI & Quota:** Nhập API key, chọn model suy nghĩ & **model TTS**, công tắc **tự quay vòng model & giọng miễn phí**, đổi 3 nhân vật tức thì, **🔊 Thử giọng trên TV**, **Kiểm tra kết nối (Gemini | TTS | Tavily)**, **bảng Chẩn đoán giọng nói, Cooldown & TV** kèm nút **Đặt lại xoay vòng**, sao lưu/khôi phục JSON.

### Thử thách kỹ thuật trên Tizen 5.5
Đã kiểm thử thực tế trên **Samsung Smart TV `UA43TU8500KXXV` (43", Tizen 5.5)**:
- Service nền chạy **Node.js `v4.4.3` (từ năm 2016)**: toàn bộ code service viết thuần ES5, **0 npm dependency**, dùng `new Buffer()`, `mkdirpSync()` thủ công, `setTimeout` + `req.abort()`, nhúng chứng chỉ gốc hiện đại (`Amazon Root CA 1`, `ISRG Root X1/X2`, `GlobalSign R3`).
- WebView TV chạy **Chromium `69.0.3497.106`**: JS thuần ES5 (không `let`/`const`/`?.`/`??`/`=>`), CSS không dùng `gap`, `backdrop-filter`, `inset`, `aspect-ratio`.
- Dữ liệu bền vững lưu tại `/opt/usr/home/owner/apps_rw/FmHubV2001/data`.
- Feed công khai (Bing, Open-Meteo, PNJ, VCB, RSS) được tải trực tiếp từ WebView Chromium 69 vì trên Tizen không bị CORS và có sẵn kho chứng chỉ TLS mới.

### Cấu trúc mã nguồn

```text
├── build.py                  # Sinh ca_roots.js, icon.png, kiểm tra ES5/Node4.4/CSS & đóng gói .wgt
├── test_v2.js                # Bộ kiểm thử tự động (quay vòng model, cooldown, gtts_free MP3, Range 206, TLS)
└── app/
    ├── config.xml            # Khai báo Tizen 5.5 & service on-boot (package FmHubV2001)
    ├── version.json          # Thông tin phiên bản & changelog
    ├── index.html            # Giao diện TV 1920x1080 (Ambient, Butler, Drawer, QR, Eco)
    ├── css/style.css         # CSS tương thích Chromium 69
    ├── js/
    │   ├── app.js            # Điều phối TV, One Remote, chuông WAV tuần tự, auto-return 3p, speechSynthesis fallback
    │   ├── rabbit.js         # Renderer SVG 3 nhân vật × 6 biểu cảm
    │   ├── feeds.js          # Bing, Open-Meteo, PNJ Gold, VCB USD XML, VnExpress & YouTube RSS
    │   ├── lunar.js          # Chuyển đổi Dương ↔ Âm lịch Việt Nam ngoại tuyến
    │   ├── qr.js             # Sinh mã QR ngoại tuyến lên canvas
    │   └── apps_catalog.js   # Danh mục app TV Việt Nam (kế thừa từ Nhà Mình, MIT)
    └── service/
        ├── service.js        # HTTP server cổng 8855, lịch nhắc, tạo chuông WAV, phát WAV/MP3 Range 206
        ├── store.js          # Lưu trữ bền vững, di trú tính cách, cache WAV/MP3/Tavily, backup JSON
        ├── ai.js             # 7-model Brain cascade, 2-model TTS, cooldown tracker, gtts_free & Tavily
        ├── watcher.js        # Watchdog Launcher chính (kế thừa & mở rộng từ Nhà Mình, MIT)
        ├── setup.html        # Giao diện web điều khiển từ điện thoại (4 tab)
        └── ca_roots.js       # Chứng chỉ gốc TLS tự sinh bởi build.py cho Node.js v4.4.3
```

### Tự build, kiểm thử & cài đặt lên TV

```bash
# 1. Yêu cầu: Python 3 + Node.js (không cần npm install)
python3 build.py
# -> Kiểm tra ES5/Node 4.4.3/CSS và xuất file dist/TramGiaDinh_v2.3.0.wgt

# 2. Chạy kiểm thử tự động
node test_v2.js
```

**Cài đặt lên Samsung TV (không cần root):**
1. Tải file `TramGiaDinh_v2.3.0.wgt` từ mục **[Releases](../../releases/latest)** (hoặc tự build bằng `build.py`).
2. Bật Developer Mode trên TV và sideload `.wgt` qua **Apps2Samsung** (tự ký Partner cert để chạy `on-boot="true"`).
3. Nếu **cập nhật đè** từ bản trước: giữ tùy chọn ***"Install under a new package id"*** ở trạng thái **TẮT** để giữ nguyên API key, lịch nhắc và toàn bộ ảnh gia đình.
4. Trên TV bấm **`▲`** để quét mã QR, nhập PIN 6 số, vào Tab **AI & Quota** nhập Gemini API Key (và Tavily API Key nếu muốn tra cứu web).

### Tác giả, Ghi công & Trách nhiệm pháp lý

| Vai trò | Người thực hiện | Đóng góp |
|---|---|---|
| **Chủ dự án / Ý tưởng / Pháp lý / Tài trợ API** | **[@tuansun](https://github.com/tuansun)** | Đề xuất ý tưởng, thiết kế trải nghiệm gia đình, kiểm thử thực tế trên Samsung `UA43TU8500KXXV`, **chịu trách nhiệm pháp lý** về dự án và **chi trả chi phí API** (Google AI Studio / Gemini & Tavily). |
| **Kỹ sư AI viết code & xây dựng** | **Antigravity** *(Google DeepMind)* | Thiết kế kiến trúc hybrid Tizen, viết toàn bộ mã nguồn ứng dụng & dịch vụ nền, xử lý tương thích Node.js `v4.4.3` / Chromium 69, viết bộ build & kiểm thử tự động. |

#### 🙏 Các phần kế thừa & lấy cảm hứng từ *Nhà Mình* ([`meocong/prj-tv-samsung`](https://github.com/meocong/prj-tv-samsung))
Dự án này vô cùng trân trọng và biết ơn tác giả **Nguyễn Trọng Hoàng Việt** với dự án mã nguồn mở [*Nhà Mình* (`meocong/prj-tv-samsung`, giấy phép MIT)](https://github.com/meocong/prj-tv-samsung). Ba thành phần cốt lõi được kế thừa / mô phỏng trực tiếp từ *Nhà Mình*:
1. **Cơ chế Watchdog Launcher chính** ([`app/service/watcher.js`](app/service/watcher.js)) — xây dựng dựa trên `app/service/watch.js` của *Nhà Mình* (polling REST `127.0.0.1:8001`, tự quay về khi thoát/ẩn app, mở lại khi TV khởi động lạnh hoặc thức dậy từ standby, cơ chế `selfDebug`, tự đóng app ẩn giải phóng RAM); sau đó mở rộng thêm bộ đếm giới hạn xem YouTube và lệnh kéo về cưỡng bức (`hardBreak`) theo lịch.
2. **Danh mục ứng dụng Samsung TV Việt Nam** ([`app/js/apps_catalog.js`](app/js/apps_catalog.js)) — tập hợp App ID / Store ID chuẩn cho YouTube, TizenTube, Netflix, FPT Play, VTVgo, VieON, TV360, Spotify, Prime Video, K+, Zing MP3, Galaxy Play, Internet, SmartThings, TizenBrew.
3. **Kinh nghiệm đóng gói & tích hợp Tizen 5.5** — cấu hình `<tizen:service on-boot="true">` trong [`app/config.xml`](app/config.xml), quy trình sideload Partner cert qua Apps2Samsung, cách lọc `getAppsInfo()` và chuyển nguồn `VIDEOSOURCE` (TV/AV/HDMI).

### Lưu ý sử dụng & Giấy phép
- Ứng dụng hiện hỗ trợ **giao diện và giọng đọc tiếng Việt (`vi-VN`)**.
- API key của người dùng được lưu cục bộ trên TV (`apps_rw`), không hardcode trong mã nguồn và không được xuất ra khi tải bản sao lưu JSON.
- Phát hành theo giấy phép **[MIT](LICENSE)** — giữ nguyên bản quyền của cả `tuansun` và `Nguyễn Trọng Hoàng Việt` (*prj-tv-samsung*). Dự án không liên kết với Samsung Electronics, Google, PNJ, Vietcombank hay VnExpress.

---

## 🇬🇧 English

> **Language note:** The TV/phone interface, AI prompts, and text-to-speech personas currently ship in **Vietnamese (`vi-VN`)**. However, the Tizen 5.5 architecture, zero-dependency Node.js `v4.4.3` service, Chromium 69 UI patterns, Free-Tier model rotation engine, and Python build script are cleanly decoupled and straightforward to fork and localize into any language.

### Why I Built This
Living-room Smart TVs are usually noisy, ad-heavy, and passive. **Trạm Gia Đình *(Family Hub)*** turns a 2020 **Samsung Smart TV (Tizen 5.5)** into a calm **living ambient gallery** (daily Bing wallpapers + family photos) with a minimal bottom HUD (clock, weather, Vietnamese Lunar Calendar, SJC Gold & USD rates, upcoming reminders/news). Press **OK** on the Samsung One Remote and an **animated AI Family Butler** steps out to remind kids when it's study time, tell multi-part bedtime stories, answer questions with web search, and read replies aloud — all inside **one self-contained `.wgt` app**, zero root required, and **resilient to Free Tier rate limits**.

### Key Highlights

- **Ambient Gallery & Minimal 10-Foot HUD**
  - Blends **Bing Image of the Day** with **batch-uploaded family photos** from a phone (up to **50 photos**, client-side resized to Full HD JPEG).
  - Compact bottom HUD with clock, local weather + tomorrow's outfit hints, offline Vietnamese Lunar Calendar (GMT+7), persistent **SJC Gold (PNJ) & USD (Vietcombank)** ticker, and a slow 20s ticker for upcoming schedules, anniversaries, and RSS news.
  - Built-in **Eco night mode** with gentle pixel-shifting every 90s to prevent burn-in.

- **3 Selectable Animated SVG Butler Characters** *(instant tap-to-switch & sync)*
  - 🐰 **Bác Thỏ Quản Gia** (`rabbit`) — warm, witty butler rabbit.
  - 🦉 **Cô Cú Mèo Thông Thái** (`owl`) — gentle, knowledgeable storytelling owl.
  - 🤖 **Chú Robot Bông** (`robot`) — playful space-loving robot buddy.
  - Custom `160×155` SVGs with 6 moods (`sleepy`, `thinking`, `happy`, `playful`, `story`, `remind`) and lightweight talking animations built for Chromium 69.

- **Kid-Friendly One Remote UX (No Mic Access Required)**
  - Modern Samsung One Remotes don't expose microphone streams to sideloaded web apps. On TV, users reply with **2 giant color-coded D-Pad buttons (`◀ Left` / `▶ Right`)** with optional **read-aloud choices** for young kids.
  - Plays a soothing **44.1kHz WAV pre-speech chime** sequentially over `/api/chime.wav` (HTTP `206 Range`) before speaking so scheduled reminders never startle the room.
  - **Auto-returns to Ambient (or Eco)** after **3 minutes** of inactivity once speech ends.
  - Multi-part storytelling (7–10 sentences per turn with `activeStory` continuity) and auto-scrolling captions.

- **3-Layer Free-Tier-First Model Rotation & Unlimited Voice Fallback**
  - **7-Model Brain Cascade:** automatically rotates down when hitting HTTP `429`/quota/`503`:
    `gemini-helium` → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemma-4-31b-it` → `gemma-4-26b-a4b-it` (with automatic plain-JSON retry & thought-channel stripping for Gemma 4), plus offline scripted replies if completely unreachable.
  - **Voice Rotation + Free Unlimited Fallback:**
    1. Rotates between `gemini-3.8-flash-lite-tts` and `gemini-3.8-flash-tts` (separate Free Tier daily RPD buckets) with MD5 WAV caching, RIFF/data header auto-repair, and plain-input retry fallback.
    2. When Gemini TTS limits are exhausted (or no key is configured), seamlessly falls back to **free unlimited Vietnamese TTS (`gtts_free`)**, chunked at `<= 170` chars, ID3-stripped, concatenated & cached as `.mp3`, and served with HTTP `206 Range`.
    3. Final TV-side `window.speechSynthesis` (`vi-VN`) fallback when fully offline.
  - **Smart Cooldown Tracker:** parses Google's `retry in XhYmZs` error messages to skip exhausted models instantly, auto-resets when updating the API key or via the phone's **Reset Rotation** button.
  - Optional **Tavily Web Search** with bundled modern root CAs (`service/ca_roots.js`) for Node `v4.4.3`, **12h query cache**, and configurable **daily quota caps**.

- **Primary Launcher Watchdog & Kid YouTube Timer**
  - Hidden launcher drawer (`▼`): TV apps, curated YouTube videos via RSS (no YouTube API key required), TV/AV/HDMI input switching, and quick controls.
  - Background watchdog polling `127.0.0.1:8001`: returns home when apps exit/hide, auto-launches on cold boot/wake (`on-boot="true"` via Apps2Samsung Partner cert), closes idle background apps to free RAM, and enforces a **YouTube time limit** with hard pull-back.

- **Zero-Install Phone Companion Web App**
  - Press **`▲`** on TV for an **offline QR code** (`js/qr.js`) and a random **6-digit session PIN**.
  - Open `http://<TV-IP>:8855` on any phone on the same Wi-Fi to use the phone keyboard mic as voice input, manage schedules (full add/edit/toggle/delete), upload photos in batches, switch characters live, pick Brain & TTS models, toggle auto-fallback, trigger **Test Voice on TV**, inspect live **TV audio, cooldown & AI diagnostics**, reset cooldowns, check API connectivity (`Gemini | TTS | Tavily`), and export/import JSON backups.

### Real-Hardware Tizen 5.5 Engineering
Tested directly on a **Samsung `UA43TU8500KXXV` (43", Tizen 5.5)**:
- **Node.js `v4.4.3` background service (2016 runtime):** pure ES5, **zero npm dependencies**, `new Buffer()`, custom `mkdirpSync()`, manual `setTimeout` + `req.abort()`, and embedded root CAs (`Amazon Root CA 1`, `ISRG Root X1/X2`, `GlobalSign R3`).
- **Chromium `69.0.3497.106` frontend:** pure ES5 (no `let`/`const`/`?.`/`??`/`=>`), legacy-safe CSS (no `gap`, `backdrop-filter`, `inset`, `aspect-ratio`).
- **Persistent storage:** `/opt/usr/home/owner/apps_rw/FmHubV2001/data`.
- Public feeds (Bing, Open-Meteo, PNJ, VCB, RSS) run straight from the TV WebView (no CORS on Tizen, modern TLS CA bundle).

### Build, Test & Sideload

```bash
# Requires only Python 3 and Node.js (zero npm install)
python3 build.py     # Generates ca_roots.js & icon.png, runs ES5/Node4.4/CSS checks, builds dist/TramGiaDinh_v2.3.0.wgt
node test_v2.js      # Automated suite: rotation, cooldowns, gtts_free MP3, Range 206, migrations, Tavily TLS
```

Sideload `dist/TramGiaDinh_v2.3.0.wgt` (or download from **[Releases](../../releases/latest)**) using **Apps2Samsung** in Developer Mode (Partner cert enables `on-boot="true"`). When upgrading in place, keep ***"Install under a new package id"*** **OFF** so API keys, schedules, and uploaded photos remain intact.

### Authors, Attribution & Legal Responsibility

| Role | Contributor | Responsibilities |
|---|---|---|
| **Creator / Vision / Legal / API Sponsor** | **[@tuansun](https://github.com/tuansun)** | Product concept & family UX vision, real-TV hardware testing (`UA43TU8500KXXV`), **legal responsibility**, and **funding API costs** (Gemini & Tavily). |
| **AI Software Engineer** | **Antigravity** *(Google DeepMind)* | Architecture, full implementation, Tizen 5.5 / Node.js `v4.4.3` / Chromium 69 compatibility engineering, build tooling, and automated test suite. |

#### 🙏 Upstream Credits — *Nhà Mình* ([`meocong/prj-tv-samsung`](https://github.com/meocong/prj-tv-samsung))
Huge thanks to **Nguyễn Trọng Hoàng Việt** for open-sourcing [*Nhà Mình* (`meocong/prj-tv-samsung`, MIT License)](https://github.com/meocong/prj-tv-samsung). The following parts are directly modeled on or reused from that repository:
1. **Primary Launcher Watchdog** ([`app/service/watcher.js`](app/service/watcher.js)) — modeled on `watch.js` (`127.0.0.1:8001` REST polling, auto-return home on exit/hide, cold-boot & wake recovery, `selfDebug`, idle background app cleanup), extended with YouTube time-limit and scheduled `hardBreak` pull-back.
2. **Vietnamese Samsung TV App Catalog** ([`app/js/apps_catalog.js`](app/js/apps_catalog.js)) — curated App IDs / Store IDs for YouTube, TizenTube, Netflix, FPT Play, VTVgo, VieON, TV360, Spotify, Prime Video, K+, Zing MP3, Galaxy Play, Internet, SmartThings, and TizenBrew.
3. **Tizen 5.5 Packaging & Sideload Patterns** — `<tizen:service on-boot="true">` setup in [`app/config.xml`](app/config.xml), Apps2Samsung Partner-cert workflow, `getAppsInfo()` filtering, and `VIDEOSOURCE` input switching.

### License & Disclaimer
Released under the **[MIT License](LICENSE)**, preserving copyrights for both `tuansun` and `Nguyễn Trọng Hoàng Việt` (*prj-tv-samsung*). API keys are stored strictly on-device (`apps_rw`), masked in the UI, and omitted from JSON backups. Not affiliated with Samsung Electronics, Google, PNJ, Vietcombank, or VnExpress.
