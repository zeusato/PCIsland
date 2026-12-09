# Lịch sử phát hành

## 0.1.9 · 2026-12-09

- Bắt các tiếng gõ ngắn giữa hai khung hình. Ánh sáng, Gợn sóng và Bụi sao nhạt theo đúng dải tần vừa giảm. Tốc độ đi lên theo khoảng cách giữa các nhịp thực tế.
- Phổ màu có thân cột thuôn, trong dần về chân. Khi cột tụt nhanh, viên sáng ở đỉnh tách ra, rơi có gia tốc và được cột đón lại ở nhịp sau.
- Có thể bật hoặc tắt hiệu ứng ngay trên Island bằng nút hình lấp lánh. Trạng thái đồng bộ với trang Nhạc và giữ kiểu hiệu ứng đang chọn.

[Ghi chú phát hành và hướng dẫn nâng cấp](docs/releases/v0.1.9.md).

## 0.1.8 · 2026-12-09

- Sửa khung đen 480 × 264 phía sau Island trong bản đóng gói. Vùng quanh viên thuốc hiển thị lại nội dung bên dưới.
- Làm lại ánh sáng dâng từ taskbar. Các dải cong có mép mờ, hòa màu ở vùng giao nhau và chuyển động liên tục giữa các mẫu âm thanh.
- Trang Nhạc còn bốn kiểu từ taskbar. Ba kiểu mới là Gợn sóng, Bụi sao và Phổ màu với cột phổ trầm–cao cùng vạch giữ đỉnh. Bảy kiểu hình nền cũ tự chuyển về Ánh sáng dâng từ taskbar khi nâng cấp.

## 0.1.7 · 2026-12-09

- Trang Nhạc có tám hiệu ứng trên hình nền màn hình chính. Mẫu mặc định phát ánh sáng từ taskbar lên trên. Các mẫu dùng phổ âm trầm, dải giai điệu, tiếng gõ và âm cao của âm thanh đang phát. Công tắc hiệu ứng mặc định tắt.

## 0.1.6 · 2026-11-03

- Trình phát YouTube ưu tiên tiếng Việt nếu có, cho đổi ngôn ngữ trong khi xem và giữ lựa chọn khi đổi chất lượng.
- Menu chất lượng có cả 1440p và 2160p nếu nguồn cung cấp. Giới hạn trong Cài đặt áp dụng cho chế độ Tự động.
- PCisland tự tải bản cập nhật, xác minh SHA-256 và cài khi thoát. Có thể chọn **Cài và mở lại** để cập nhật ngay.
- Chép lời cuộc họp dùng khóa Groq của từng người dùng từ biến môi trường Windows `GROQ_API_KEY`.

[Ghi chú nâng cấp](docs/releases/v0.1.6.md).

## 0.1.5 · 2026-11-03

- Sửa: trình phát nhạc trên island bị cắt hàng ⏮ ▶ ⏭ khi bài có lời bài hát đồng bộ. Island giờ đo chiều cao nội dung thật của trình phát (tối thiểu như cũ).
- Sửa: Cài đặt hiện key thô cho phím tắt đánh dấu cuộc họp.

[Chi tiết, tải và giới hạn](docs/releases/v0.1.5.md).

## 0.1.4 · 2026-11-02

- Trang **Pomodoro** riêng trong cửa sổ chính: phiên hiện tại, thống kê, thiết lập và nhạc tập trung.
- Trang **Dọn dẹp** riêng trong cửa sổ chính, bố cục hai cột, chung tiến trình với island.
- Nút Pomodoro trên island mở panel: điều khiển phiên và tải/bật gói nhạc tập trung ngay trên island.
- Cài đặt gọn hơn: thiết lập Pomodoro, nhạc tập trung và dọn dẹp chuyển sang trang riêng; hộp chào lần đầu trỏ đúng trang.

[Chi tiết, tải và giới hạn](docs/releases/v0.1.4.md).

## 0.1.3 · 2026-11-02

- Nhạc tập trung cho Pomodoro: tải theo yêu cầu từ repo `zeusato/pcisland-sounds` (3 gói, 20 bài), kiểm SHA-256, phát xáo theo pha làm việc/nghỉ.
- Hộp chào lần đầu hỏi tải thư viện YouTube (yt-dlp) và gói nhạc; không tải gì khi chưa đồng ý.
- Spotify/SoundCloud: danh sách phát, tìm kiếm SoundCloud, repeat theo nút của trang.
- Nút chia sẻ trong trình phát: chép link bài đang phát vào clipboard.
- Nút island đều kích thước, tên một dòng; Cài đặt cho ẩn/hiện từng nút.
- Dọn dẹp: Thùng rác, cache Windows Update (UAC), đóng app nền ngốn RAM; tiến trình giữ khi rời và quay lại island.
- Sửa: kéo file vào island bị dấu cấm, kệ file khi thả bị cắt mất nút; note desktop không đóng được, ô tick lệch khi đổi cỡ chữ.

[Chi tiết, tải và giới hạn](docs/releases/v0.1.3.md).

## 0.1.2 · 2026-11-01

- Kệ file không còn trần 3: chọn/kéo/copy nhiều file thực, ZIP nền có hủy, đổi một ảnh PNG/JPEG sang PNG/JPEG/WebP.
- Ghim note ra desktop, topmost, cỡ chữ 12–40, countdown, sửa/xóa/đóng; giữ draft và chống ghi đè sửa đổi từ cửa sổ khác.
- Ghi họp mic/system bằng Opus, đánh dấu lùi 15 giây, clip nền, timeline/notes, nghe lại và ZIP; transcript Groq tiếng Việt tùy chọn.
- Dropdown cuộc họp gọn trong island, có cuộn và tên thiết bị dài; mở note desktop async để tránh deadlock WebView2.
- Gom các thay đổi sau 0.1.1: video nổi, maintenance, sửa tìm→phát, kệ file luôn truy cập được, giữ player khi dùng tính năng khác.
- Cập nhật đặc tả, ADR, hướng dẫn build/dọn cache và giới hạn nghiệm thu.

[Chi tiết, tải và giới hạn](docs/releases/v0.1.2.md).

## 0.1.1 · 2026-11-01

Island mở rộng theo nội dung, phiên nhạc/repeat, tìm kiếm nhạc, nhắc giờ từng dòng note. [Release notes](docs/releases/v0.1.1.md).

## 0.1.0 · 2026-10-31

Bản phát hành đầu: island, media, timer/Pomodoro, notes, kệ file; NSIS và portable. [GitHub release](https://github.com/zeusato/PCIsland/releases/tag/v0.1.0).
