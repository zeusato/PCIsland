# Module: Lời bài hát & visualizer (`lyrics`, `visualizer`)

> Trạng thái: v0.1.9 có bốn hiệu ứng dâng từ taskbar theo âm thanh thật và công tắc trên Island. Kiểm thử ở §B10. Phase P3 · Tính năng F14, F15 · Cập nhật 2026-12-09.

Hai module nhỏ cùng "tiêu thụ" `NowPlaying` và không phụ thuộc vào nhau, nên dùng chung một tài liệu.

---

## A. Lời bài hát (`lyrics`)

### A1. Mục đích

Hiện lời bài hát chạy theo nhạc: dòng hiện tại trên peek, toàn bộ lời cuộn theo trong `main › Nhạc`.

### A2. Phạm vi

**Trong phạm vi:**
- Tìm lời theo thứ tự: file `.lrc` cạnh file nhạc → lời nhúng trong tag (USLT/SYLT) → LRCLIB.
- Đồng bộ theo vị trí phát; chỉnh lệch thời gian cho từng bài.

**Ngoài phạm vi:**
- Dịch lời, karaoke từng chữ, gửi lời lên LRCLIB.

### A3. Hành vi

1. Bài mới bắt đầu → tìm lời ở nền. Có lời đồng bộ thì peek hiện dòng hiện tại (cam) và dòng kế (xám).
2. Chỉ có lời thường (không timestamp) → chỉ hiện trong `main`, không hiện trên peek.
3. Lệch thời gian → trong `main` có nút ±0,5 s; giá trị được lưu cho bài đó.

### A4. Activity

Không tạo activity riêng. Lời được gửi qua event, view `Peek` của media hiện thêm một hàng lời khi `lyrics` bật và có dữ liệu.

### A5. Thiết kế kỹ thuật

- Nghe `AppEvent::NowPlayingChanged`. Khóa bài = `normalize(artist) | normalize(title) | round(duration_s)`.
- **LRCLIB:**
  - Gọi `GET https://lrclib.net/api/get?track_name=&artist_name=&album_name=&duration=`.
  - 404 thì thử `GET /api/search?q=` và chọn kết quả có `duration` lệch ≤ 2 s.
  - Header `User-Agent: PCisland/<ver> (+repo url)`; timeout 5 s.
- Cache trong `lyrics_cache`, kể cả kết quả "không có lời" (TTL 7 ngày) để không gọi lại.
- Parser LRC (`shared/lrc`): `[mm:ss.xx]` (nhiều timestamp một dòng), `[offset:]`, bỏ qua thẻ meta.
- Gửi `lyrics://current { trackKey, lines: [{ timeMs, text }], synced, offsetMs }` một lần mỗi bài. Frontend tự tìm dòng hiện tại bằng vị trí nội suy, nên **không gửi theo từng dòng**.

### A6. IPC

| Command | Chữ ký |
|---|---|
| `lyrics_get_current` | `() → LyricsDto?` |
| `lyrics_set_offset` | `(trackKey: string, offsetMs: i32) → ()` |
| `lyrics_retry` | `() → ()` |

| Event | Payload |
|---|---|
| `lyrics://current` | `LyricsDto?` |

### A7. Dữ liệu & cài đặt

**Bảng:** `lyrics_cache (track_key PRIMARY KEY, source, synced, content, offset_ms, fetched_at)`

| Khóa | Mặc định |
|---|---|
| `lyrics.enabled` | `true` |
| `lyrics.online_enabled` | `true` (tắt thì chỉ dùng `.lrc`/tag) |
| `lyrics.show_on_peek` | `true` |

### A8. Trường hợp biên

| Tình huống | Xử lý |
|---|---|
| Bài tiếng Việt ít có trên LRCLIB | Chấp nhận; hiện "Chưa có lời" chỉ trong `main` |
| Tên bài có "(Official MV)", "[Lyrics]"… (nguồn web) | Chuẩn hóa: bỏ ngoặc và hậu tố phổ biến trước khi tìm |
| Nguồn không có duration | Dùng `search`, chọn kết quả đầu nếu khớp tên chính xác |
| Không mạng | Dùng cache; không có thì im lặng |

### A9. Kiểm thử

**Unit:** parser LRC (nhiều timestamp, offset, dòng trống); chuẩn hóa tên bài (≥ 20 case gồm tiếng Việt và tên YouTube); chọn kết quả search.

**Thủ công:** 10 bài quốc tế + 10 bài Việt, ghi tỉ lệ tìm thấy.

---

## B. Visualizer (`visualizer`)

### B1. Mục đích

Sóng nhạc trên island và bốn hiệu ứng từ taskbar dùng chung phổ âm thanh thật. Trang **Nhạc** có công tắc bật hiệu ứng và mục **Kiểu hiệu ứng**. Mặc định tắt, mẫu chọn ban đầu là **Ánh sáng dâng từ taskbar**.

### B2. Phạm vi

**Trong phạm vi:**
- Thu âm toàn hệ thống bằng WASAPI loopback, FFT, chia dải, làm mượt.
- Gửi phổ tới island và cửa sổ desktop theo nhu cầu riêng của từng nơi. Chế độ mô phỏng của island chỉ áp dụng cho các thanh trên island.

**Ngoài phạm vi:**
- Thu âm riêng theo tiến trình (process loopback): backlog P4.
- Ghi âm.

### B3. Hành vi

- Media hub báo nguồn đang phát (nhạc trên máy, web player hoặc nguồn Windows). Island nhận phổ khi đang hiện và đặt chế độ thật. Desktop có công tắc riêng, tiếp tục hoạt động khi người dùng ẩn riêng island.
- Cửa sổ desktop dùng vùng làm việc màn hình chính. Lớp trong suốt nằm phía sau icon, nhường chuột và bàn phím cho Explorer. Khi tạm dừng, khóa máy hoặc mở toàn màn hình trên màn hình chính, app thu hồi lớp hiệu ứng.
- Bốn kiểu bắt đầu ở mép dưới vùng làm việc, ngay trên taskbar khi taskbar nằm dưới màn hình.
  - **Ánh sáng dâng từ taskbar** vẽ những nếp sáng cong có biên mờ. Quầng âm trầm, sắc độ của giai điệu, ánh lóe khi có tiếng gõ và hạt âm cao đi lên theo lịch sử phổ. Màu của các nếp được pha theo cường độ tại vùng giao nhau.
  - **Gợn sóng** phát các cung sáng mảnh. Tiếng gõ sinh gợn mới ngay khi nhịp lên. Một nốt ngân tiếp tục tạo gợn thưa.
  - **Bụi sao** thả hạt có đuôi mảnh hướng lên. Dải cao tăng mật độ hạt, âm trầm và trung điều khiển kích thước và sắc độ. Hạt xa nhỏ và tan dần.
  - **Phổ màu** vẽ 61 cột nội suy từ 16 dải trầm tới cao. Thân thuôn có vai tròn và trong dần về chân cột. Viên ở đỉnh bám theo khi âm nhạc thay đổi nhẹ. Nếu cột tụt nhanh, viên rơi có gia tốc cho đến khi chạm lại thân hoặc được nhịp mới đón. Chế độ giảm chuyển động dùng cột thấp và ẩn viên rơi.
- Nếp sáng, gợn và hạt cũ giảm độ sáng theo dải tần đã phát ra chúng. Khi đổi nốt, phần của nốt cũ tan nhanh ngay cả khi nốt mới vẫn lớn. Mẫu đang chọn dùng các lần tăng năng lượng thực để phát nhấn. Khi nhiều nhấn liên tiếp có khoảng cách tương tự, tốc độ đi lên thích ứng theo nhịp đó.
- Công tắc hình lấp lánh trên Island và công tắc trong trang Nhạc cùng cập nhật `visualizer.desktopEffect`. Bật lại sẽ tiếp tục kiểu đang chọn.
- Im lặng > 2 s thì thanh hạ dần về mức nghỉ, không giật.
- `visualizer.mode`:
  - `real`: âm thanh thật.
  - `fake`: sóng ngẫu nhiên mềm theo nhịp, không thu âm.
  - `off`: icon tĩnh.

### B4. Activity

Không tạo activity. View `Compact`/`Peek` của media nhận khung hình qua `Channel`.

### B5. Thiết kế kỹ thuật

- **Capture:** WASAPI loopback ở shared mode trên thiết bị phát mặc định. Windows chuyển đổi định dạng sang mono float 48 kHz. Khung âm thanh được chia sẻ cho các nơi đang cần phổ.
- **Phân tích:** cửa sổ Hann 1.024 mẫu dịch từng bước 512 mẫu và được thêm số 0 để tính FFT 2.048 điểm. Phân tích liên tục trên cùng luồng PCM, rồi gộp thành 16 dải log 60 Hz–12 kHz.
- **Đáp ứng:** các thanh trên Island dùng thang −60 dB với attack 0,6 / decay 0,15. Lớp desktop dùng cả mức âm tuyệt đối trên thang −72 dB và phần tăng so với nền gần nhất của từng dải. Giữa hai lần gửi, backend giữ đỉnh riêng từng dải để tiếng gõ ngắn vẫn đến được canvas.
- **Gửi:** mặc định 30 khung/giây qua Channel, mỗi khung gồm 16 mức 0–255. Island co giãn các thanh. Desktop vẽ mẫu đang chọn trên một canvas 2D trong suốt và giảm chuyển động theo cài đặt. Đổi mẫu xóa khung và đuôi chuyển động của mẫu trước. Khi thiết bị ngừng gửi mẫu, các mức giảm về 0.
- Đổi thiết bị mặc định (`AudioDevices`) thì khởi động lại capture.
- **Bật/tắt theo điều kiện** (§B3): dừng hẳn capture khi không cần để CPU về 0.

### B6. IPC

| Command | Chữ ký |
|---|---|
| `visualizer_subscribe` | `(channel: Channel<Frame>) → ()`. Backend xác định nơi nhận qua nhãn cửa sổ gọi. |

### B7. Dữ liệu & cài đặt

| Khóa | Mặc định |
|---|---|
| `visualizer.mode` | `"real"` |
| `visualizer.fps` | `30` (15–60) |
| `visualizer.desktopEffect` | `false` |
| `visualizer.desktopPreset` | `"taskbar"`, `"ripples"`, `"stardust"` hoặc `"bars"`. Giá trị mặc định là `"taskbar"`. Khi mở cài đặt v0.1.7, mẫu đã bỏ tự về mặc định và giữ trạng thái công tắc. |

### B8. Trường hợp biên

| Tình huống | Xử lý |
|---|---|
| Thiết bị không cho loopback (một số driver) | Ghi cảnh báo, ngừng gửi khung thật. Desktop hết sáng; chế độ mô phỏng trên island có thể dùng riêng. |
| Âm thanh từ app khác (thông báo, game) cũng làm nhảy sóng | Chấp nhận (thu toàn hệ thống); process loopback để P4 |
| Thiết bị exclusive mode | Dừng capture khi lỗi, thử lại khi đổi thiết bị hoặc bắt đầu phiên phát mới. |

### B9. Hiệu năng

Mục tiêu của bộ phân tích vẫn là CPU dưới 1% khi chạy. Hai cửa sổ chia sẻ một luồng capture. Desktop giới hạn tốc độ vẽ, giảm độ phân giải cho vật liệu nặng, kết thúc vòng vẽ sau khi đuôi sáng tan và thu hồi WebView khi dừng phát. Chưa có số đo CPU/GPU cho từng mẫu ở 4K.

### B10. Kiểm thử

Trên bản cài Windows v0.1.9, đã bật/tắt hiệu ứng từ Island thu gọn, trình phát mở rộng, launcher lúc rảnh và trang Nhạc. Trạng thái đồng bộ, kiểu Phổ màu được giữ qua các lần bật/tắt và WAV tiếp tục phát. Cả bốn kiểu đã tạo hình trên canvas desktop. Khi cột phổ hạ nhanh, ảnh canvas ghi được các viên đỉnh đã tách. Đổi giữa hai nốt 328 Hz và 1.875 Hz có cùng mức âm làm phân bố sáng thay đổi ở ba kiểu còn lại. Tạm dừng đã đóng lớp hiệu ứng.

Với mẫu Ánh sáng dâng từ taskbar, hai WAV 72 và 144 BPM có cùng nốt đánh dấu và cùng biên độ đỉnh. Đo thời gian nếp sáng đi qua sáu độ cao trong canvas thật, lấy trung vị của ba lần xuất hiện nốt ở mỗi nhịp. Nếp sáng đi được 30,3% chiều cao vùng làm việc mỗi giây ở 72 BPM và 62,7% ở 144 BPM, nhanh gấp 2,07 lần trong phép thử này.

Trên cùng nền hợp âm, bốn tiếng nhấn dài 10 ms làm dải đo ở 30 FPS tăng từ 98 lên 181–183. Khi đổi 375 Hz sang 4.500 Hz ở cùng biên độ, mẫu phổ desktop mới đưa dải cũ về 0 ở khung gửi thứ hai. Trong phép thử riêng với bộ vẽ, đổi giữa hai nốt có mức bằng nhau làm vùng đuôi cũ của cả ba mẫu tan trong khoảng 102 ms. Với cùng nốt thử sau chuỗi nhịp 72 và 144 BPM, đầu nếp sáng đi được lần lượt 14 và 25 px sau 167 ms trên canvas cao 180 px. Đây là số đo từ phổ và canvas, chưa tính độ trễ của loa hoặc tai nghe.

Trên bản cài v0.1.8 đã phát WAV qua thiết bị thật. Trang Nhạc có đúng bốn lựa chọn, cả bốn vẽ lên canvas khi đổi kiểu trong lúc phát và lớp desktop đóng khi tạm dừng. Ảnh canvas Phổ màu có đủ 61 cột và các vùng màu ấm, ngọc, tím. Ở mẫu Ánh sáng dâng từ taskbar, ảnh desktop do Windows ghép giữ nguyên 288/288 điểm phía trên và đổi màu 158/216 điểm phía dưới. Ba kiểu còn lại đã kiểm tra ở canvas trong WebView thật; cửa sổ tiền cảnh che các điểm đối chứng khi đo desktop.

2026-12-09 · Đã phát hai âm kiểm thử qua thiết bị Windows mặc định. Tại hai dải đang đo, phổ WASAPI lần lượt đạt (189, 0) khi phát âm thấp, (6, 0) sau khoảng nghỉ và (0, 161) khi phát âm cao trên thang 0–255. Đã kiểm tra cửa sổ con nằm dưới icon Explorer, không nhận input và lấy được ảnh nền thu nhỏ trên màn hình chính. Trên Chromium, cả tám mẫu của bản production có pixel trong suốt và vùng sáng khi cấp khung phổ thử.

**Unit:** chia dải log; làm mượt; lượng tử. Đầu vào là sóng sin tổng hợp ở các tần số đã biết.

Trên bản Windows 0.1.7 đã cài, trình phát local phát tệp WAV thử qua WASAPI. Cả tám mẫu tạo pixel sáng trên WebView gắn với Explorer (vùng làm việc 1920 × 1152); tạm dừng đã đóng cửa sổ. Mẫu taskbar chạm hàng cuối của lưới đo alpha 96 × 54 và vẫn trong suốt. Điểm đo trên màn hình vật lý bị các cửa sổ khác che, nên phép thử này xác nhận nội dung canvas và vị trí cửa sổ, còn đối chiếu màu hình nền bằng mắt dành cho nghiệm thu trực tiếp.

**Thủ công:**
- [ ] Đo CPU khi chạy và khi dừng
- [ ] Đổi thiết bị âm thanh khi đang chạy
- [ ] Island ẩn (fullscreen) thì capture dừng

---

## Câu hỏi mở (chung)

Không có.

## Lịch sử thay đổi

| Ngày | Thay đổi |
|---|---|
| 2026-10-31 | Tạo đặc tả |
| 2026-12-09 | F15 bổ sung tám lớp phủ desktop dùng phổ thật, hiển thị trên màn hình chính; mẫu mặc định phát sáng từ taskbar lên trên. |
| 2026-12-09 | v0.1.8 thu gọn thành bốn kiểu từ taskbar, làm mềm nếp sáng và bỏ lệnh lấy ảnh nền. |
| 2026-12-09 | v0.1.9 giữ nhịp ngắn ở đầu vào, làm hiệu ứng giảm theo dải âm vừa tắt, điều chỉnh tốc độ đi lên theo nhịp thật, thêm viên đỉnh rơi cho Phổ màu và công tắc trên Island. |
| 2026-10-31 | Lời từ file `.lrc` cạnh bài hát (ưu tiên hơn LRCLIB); chỉnh lệch ±0,5 s ngay trên peek, nhớ theo bài; visualizer thật qua WASAPI loopback (16 dải, chỉ chạy khi có nhạc và island đang hiện) |
