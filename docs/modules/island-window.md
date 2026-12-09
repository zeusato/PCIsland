# Module: Island window (`island`)

> Trạng thái: Đã code đủ đặc tả, chờ test tay (xem Handoff §2) · Phase: P0 (spike), P1 (lõi), P3 (đa màn hình) · Tính năng: F01, F04, F05 · Cập nhật: 2026-12-09

## 1. Mục đích

Sở hữu cửa sổ island: tạo, đặt vị trí, giữ luôn nổi trên cùng, click xuyên ở vùng trong suốt, ẩn hiện theo ngữ cảnh (fullscreen, cửa sổ phóng to, khóa máy) và nhận focus khi cần nhập chữ. Đây là module quyết định cảm giác "không cản đường" (G2).

## 2. Phạm vi

**Trong phạm vi:**
- Cửa sổ `island` (Rust) và máy trạng thái hiển thị `islandMachine` (frontend).
- Visibility policy, cursor poller, hit region, đặt lại topmost.
- Vị trí theo màn hình và DPI (F05).

**Ngoài phạm vi:**
- Chọn nội dung hiển thị: thuộc [activity-hub](activity-hub.md).
- View của từng activity: thuộc thư mục `features/` của từng module.
- Cửa sổ `main`: thuộc [full-window](full-window.md).

## 3. Hành vi & luồng người dùng

1. **Lướt chuột qua:** chuột đi ngang island để tới tab trình duyệt. Island giữ compact vì chuột chưa dừng đủ `hover_delay_ms` (250 ms). Click đi xuyên xuống tab bên dưới.
2. **Hover để xem:** chuột dừng trên pill ≥ 250 ms thì morph sang peek. Chuột rời vùng peek ≥ `collapse_delay_ms` (400 ms) thì thu về compact, trừ khi đang mở một form soạn thảo.
3. **Click:** click pill thì mở peek và ghim lại, peek không tự thu khi rời chuột. Click ra ngoài, nhấn `Esc` hoặc gọi lại phím tắt thì thu về.
4. **Mở cửa sổ đầy đủ:** chỉ qua nút mở app rõ ràng (Mở PCisland); nhấp đúp trên pill không mở main.
5. **Xem phim toàn màn hình:** còn tác vụ thì mặc định giữ minimal; chỉ ẩn hẳn khi cho phép `hide_while_active` hoặc không còn tác vụ. Có Critical (nhắc việc) thì xử lý theo cài đặt `allow_alert_over_fullscreen`.
6. **Cửa sổ phóng to và island rảnh:** island thu thành vạch mảnh. Hover vào vạch thì bung lại compact.
7. **Nhập chữ (ghi chú mới/sửa, thêm ô tick, nhắc việc):** island xin focus; chừng nào editor còn mở thì rời chuột không thu gọn, kể cả ô trống, đã blur hoặc tạm disabled khi lưu. Kiểm tra editor tại thời điểm hết delay để bảo vệ cả form vừa mở khi timer rời chuột đã chạy. Khi lưu/hủy đóng editor, quy tắc hover bình thường áp dụng lại. Input/textarea/contenteditable được nhận diện chung, không cần từng module đăng ký riêng; checkbox, range, nút và trường readonly/hidden không giữ mở.

## 4. Activity

Khi có nhạc, Island compact có nút lấp lánh cạnh phổ âm. Trong player mở rộng, nút **Hiệu ứng** nằm ở đầu Island. Khi rảnh, nút này xuất hiện cạnh ngày giờ trong launcher. Nút là công tắc truy cập được bằng bàn phím, phản ánh trạng thái `visualizer.desktopEffect` từ backend và giữ lựa chọn kiểu hiệu ứng. Bấm công tắc không ghim hoặc thu gọn player.

Module này không khai báo activity. Nó render những gì hub gửi qua `island://state`.

**Máy trạng thái hiển thị (frontend, hàm thuần `islandMachine(state, event)`):**

| Từ | Sự kiện | Đến |
|---|---|---|
| compact | `pointerDwell(≥ hover_delay_ms)` | peek |
| compact | `click` | peek (pinned) |
| peek | `pointerLeave(≥ collapse_delay_ms)`, không pinned và không mở editor | compact |
| peek (pinned) | `clickOutside` / `escape` / `hotkeyToggle` | compact |
| compact, peek | `alertShown` | alert (nhớ trạng thái trước đó) |
| alert | `alertEnded` | trạng thái trước đó |
| bất kỳ | `visibility(hidden)` | hidden (giữ trạng thái để khôi phục) |
| compact, hidden | `visibility(minimal)` từ backend (kể cả có Live) | minimal |
| minimal | `pointerEnter` / `visibility(normal)` | compact |

Alert lớn (Critical) chặn việc thu về compact cho tới khi người dùng xác nhận.

**Peek khi rảnh: launcher.**
- Khi không hiện nút chuyển tác vụ, không chừa hàng điều hướng 28 px: nội dung bắt đầu cách mép trên 16 px. Chiều cao và hit region chỉ cộng hàng điều hướng khi nút thực sự hiện.
- Lưới launcher có chữ ký “by Zeusato” ở góc dưới phải, chữ nghiêng weight 400 màu neon cam cố định; opacity 0.8–1 để dễ đọc. Ánh sáng thay đổi nhẹ hai nhịp trong 6 giây rồi đứng yên; tắt hiệu ứng khi bật giảm chuyển động trong app hoặc hệ thống. Không hiện chữ ký trong panel con.
- Thứ tự lưới: **Nhạc → Ghi chú → Nhắc việc → Pomodoro → Hẹn giờ → Bấm giờ → Kệ file → Mở PCisland**. Kệ file (số mục đang giữ ở tooltip) mở lại các thumbnail để kéo ra.
- Không có activity nào thì peek là **launcher**: hàng ngày giờ + pin, bên dưới là lưới nút theo thứ tự trên.
- Nút do từng module đăng ký vào **quick action registry** của frontend (`src/lib/registry/quickActions.ts`), kèm thứ tự và điều kiện hiện. Module bị tắt thì nút ẩn.
- Mọi ô trong lưới cùng kích thước (lưới 4 cột, hàng đều nhau), chỉ có icon + tên một dòng (dài thì cắt “…”). Không hiện dòng trạng thái dưới tên; trạng thái (ví dụ pha Pomodoro, đang ghi họp) chỉ còn trong màu viền và tooltip.
- Cài đặt › **Nút trên island** bật/tắt từng ô (`island.hiddenActions`). Ô bị tắt chỉ biến khỏi lưới; phím tắt mở panel của nó vẫn chạy. Danh mục cho trang Cài đặt nằm ở `src/lib/registry/launcherCatalog.ts` (cửa sổ chính không nạp đăng ký của island).
- Bấm một nút sẽ mở panel do module cung cấp (`features/<module>/views/QuickPanel.svelte`) ngay trong peek. Ví dụ: chip preset của hẹn giờ.
- Khi đang có activity, peek của activity có nút lưới nhỏ ở góc để chuyển sang launcher.
- Launcher đo chiều cao nội dung bằng ResizeObserver; khi chọn trang nhạc hiện Chạy tiếp/Mở trang gốc thì tự nới island xuống, không ép chooser vào vùng cuộn nhỏ. Player nhạc cũng đo nội dung (tối thiểu 172 px, cao thêm khi có hàng lời bài hát). Danh sách phát cũng đo chiều cao, tối đa 340 px cho các dòng bài rồi mới cuộn. Chiều cao peek tối đa 600 px, trở lại chiều cao cũ khi đóng panel/queue.
- Chạy tiếp/tìm→phát chuyển thẳng sang player đã chọn, tách khỏi thao tác Quay lại của launcher. Trong lúc metadata chưa đến, hiện trạng thái tải và nút Tính năng; không rơi về lưới tính năng khi hub còn idle hoặc timer đang primary.
- Player được giữ mounted khi mở tính năng khác, có nút **Về trình phát nhạc** khi có phiên nhạc. Giữ query/kết quả tìm và queue đang xem; dừng tick tiến trình/focus/đo chiều cao khi panel bị ẩn. Điều hướng không gửi lệnh pause/stop hoặc đóng web player.
- Kéo từ ngoài vào vùng đỉnh 400×64 sẽ mở kệ ưu tiên trước nhạc/alert/minimal. Poller phát `island://drag-hover` khi giữ trái, di chuyển ≥8 px, và cú kéo phải bắt đầu **ngoài** dải 400×64 (kéo tab trình duyệt, thanh tiêu đề cửa sổ phóng to, bôi đen chữ sát mép trên không mở kệ); chỉ native drop có đường dẫn mới thêm file. Khi đã mở, vùng giữ là 400×220, có nhân DPI. Preview không đổi mode/pin, kéo ra trả lại nội dung trước; drop giữ kệ để xem/kéo file ra. Hidden/khóa máy vẫn tuân thủ visibility policy.

## 5. Thiết kế kỹ thuật

**Thành phần (Rust):**

| Thành phần | Vị trí | Vai trò |
|---|---|---|
| `IslandWindow` | `modules/island/window.rs` | Tạo cửa sổ, áp style mở rộng, đặt vị trí, đặt lại topmost |
| `CursorPoller` | `modules/island/poller.rs` | Đọc vị trí chuột theo nhịp thích ứng, bật/tắt `ignore_cursor_events` |
| `HitRegions` | `modules/island/hit.rs` | Lưu các hình chữ nhật tương tác (px vật lý) |
| `VisibilityPolicy` | `modules/island/policy.rs` | **Hàm thuần:** đầu vào → `hidden \| minimal \| normal` |
| `ForegroundWatcher` | `platform/foreground.rs` (trait) | `SetWinEventHook(EVENT_SYSTEM_FOREGROUND)`, thông tin cửa sổ foreground |
| `FullscreenDetector` | `platform/fullscreen.rs` (trait) | `SHQueryUserNotificationState` + so khung cửa sổ với màn hình |
| `MonitorInfo` | `platform/monitor.rs` (trait) | Danh sách màn hình, work area, DPI |

**Tạo cửa sổ:**
- Trang Island giữ cả `html` và `body` trong suốt dù gói phát hành nạp stylesheet dùng chung sau stylesheet Island. Bảng màu tối của các điều khiển bắt đầu ở `body` để WebView2 giữ nền cửa sổ trong suốt tới tận mép.
- Tauri `WebviewWindowBuilder` với các thuộc tính: `transparent(true)`, `decorations(false)`, `shadow(false)`, `resizable(false)`, `skip_taskbar(true)`, `always_on_top(true)`, `visible(false)`, kích thước khởi tạo 480×264 logic. `island_set_hit_regions` nới canvas theo đáy region + 16 px, giới hạn 264–616 px; frontend đợi cập nhật region trước morph, gửi region chính xác sau morph để thu canvas. Poller tính khoảng gần theo region mới (ADR-017).
- Sau khi tạo, platform đặt thêm `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW` qua `SetWindowLongPtrW` rồi `SetWindowPos(HWND_TOPMOST, SWP_NOACTIVATE…)`.

**Đặt vị trí:**

```
x = monitor.left + (monitor.width − window_width) / 2
y = monitor.work_area.top   // equals monitor.top unless the taskbar is docked at the top; offset_y is applied inside the window via CSS
```

- Màn hình đích chọn theo `island.monitor`: `"primary"` | `"cursor"` | `{ "id": <device name> }`.
- Với `"cursor"`, island chuyển màn hình khi chuột *dừng* ở màn hình khác ≥ 1 s. Không chuyển khi chuột chỉ lướt qua.
- Đặt lại vị trí khi nhận `AppEvent::DisplayChanged` hoặc khi DPI đổi.

**Hit region & cursor poller:**
- Frontend gửi `island_set_hit_regions(rects)` (px logic, gốc tọa độ là cửa sổ). Backend nhân scale factor để ra px vật lý.
- Nhịp poller:
  - 16 ms khi chuột trong khung cửa sổ mở rộng thêm 48 px.
  - 100 ms khi ở xa.
  - Dừng khi `hidden` do khóa máy.
- Chuột vào hoặc ra khỏi region thì gọi `set_ignore_cursor_events(false/true)` và phát `island://pointer { inside }`.
- Khi đang kéo thả file (nút trái đang giữ và chuột vào region), poller vẫn tắt ignore để cửa sổ nhận `DragEnter` ([file-shelf](file-shelf.md)).

**Visibility policy:**

| Đầu vào | Nguồn |
|---|---|
| `fullscreen_on_island_monitor` | FullscreenDetector (QUNS_BUSY / QUNS_RUNNING_D3D_FULL_SCREEN / QUNS_PRESENTATION_MODE, hoặc khung foreground == khung màn hình) |
| `maximized_on_island_monitor` | `IsZoomed(foreground)` + cùng màn hình |
| `top_activity_priority` | ActivityHub |
| `user_hidden` | Phím tắt / tray |
| `session_locked` | `AppEvent::SessionLocked` |
| Cài đặt | `hide_in_fullscreen`, `minimal_when_maximized`, `idle_display`, `allow_alert_over_fullscreen` |

**Luật, theo thứ tự ưu tiên:**
1. `session_locked` → `hidden`. `user_hidden` → `minimal` nếu còn activity không phải Idle và `hide_while_active = false`; nếu không thì `hidden`.
2. Fullscreen và `hide_in_fullscreen`:
   - Có Critical và `allow_alert_over_fullscreen ∈ {critical, all}` → `normal` (chỉ hiện alert).
   - Ngược lại, còn activity không phải Idle hoặc alert và `hide_while_active = false` → `minimal`; nếu không thì `hidden`.
3. `idle_display == "hidden"` và không có activity ≥ Ambient → `hidden` (vẫn giữ vùng hover vô hình ở mép trên để gọi ra).
4. Cửa sổ phóng to, `minimal_when_maximized` và activity cao nhất < Live → `minimal`.
5. Còn lại → `normal`.

`island.hide_while_active` mặc định `false` (ADR-014). Công tắc **Cho phép ẩn hẳn khi có tác vụ** trong Cài đặt cho phép hành vi ẩn cũ. Frontend tuân theo minimal từ backend kể cả khi có Live activity; sau khi hover/peek hoặc alert kết thúc phải trở lại minimal.

Ở minimal, vạch 96×4 hiển thị tiến trình của media/countdown/Pomodoro chính nếu có thời lượng. Media compact cũng có thanh tiến trình giữa ảnh bìa và sóng nhạc. Stream không biết thời lượng không hiển thị phần trăm giả.

Peek có hàng điều hướng cao 28 px với nút **Tính năng** khi có activity hoặc player đang được chọn: mở launcher/panel ngay trên island, giữ tác vụ và nhạc chạy; **Quay lại tác vụ** trở về activity chính. Chỉ cộng 28 px khi nút hiện, canvas nới theo nội dung. Launcher không còn chỉ dành cho trạng thái rảnh.

Các loại cửa sổ không bao giờ tính là fullscreen/phóng to: desktop (`Progman`, `WorkerW`), taskbar (`Shell_TrayWnd`), chính các cửa sổ của PCisland.

**Topmost:** đặt lại `HWND_TOPMOST` (không activate) mỗi khi foreground đổi và mỗi 5 s khi `normal` (rẻ, chống app khác chiếm topmost). Nhận thông điệp `TaskbarCreated` (Explorer khởi động lại) thì tạo lại style và vị trí.

**Focus khi nhập chữ:**
- `island_request_focus()`: bỏ `WS_EX_NOACTIVATE`, `SetForegroundWindow` (kèm kỹ thuật `AllowSetForegroundWindow` nếu cần), ghi nhớ HWND foreground trước đó.
- `island_release_focus()`: đặt lại `NOACTIVATE`, trả foreground về HWND cũ nếu nó vẫn còn.

## 6. IPC

| Command | Chữ ký | Ghi chú |
|---|---|---|
| `island_set_hit_regions` | `(rects: Rect[]) → ()` | Tối đa 4 rect |
| `island_request_focus` | `() → ()` | |
| `island_release_focus` | `() → ()` | |
| `island_toggle_hidden` | `() → VisibilityMode` | Cũng gọi từ tray và phím tắt |
| `island_open_main` | `(route?: string) → ()` | Mở/kích hoạt `main` tại route |
| `island_get_state` | `() → IslandSnapshot` | Visibility, monitor, scale |

| Event | Payload |
|---|---|
| `island://visibility` | `{ mode: "hidden" \| "minimal" \| "normal", reason, rev }` |
| `island://pointer` | `{ inside: boolean }` |
| `island://hotkey` | `{ action: "togglePeek" \| "toggleHidden" }` |

## 7. Dữ liệu & cài đặt

Không có bảng DB.

| Khóa | Mặc định | Ghi chú |
|---|---|---|
| `island.monitor` | `"primary"` | `"primary"` · `"cursor"` · `{ id }` |
| `island.style` | `"attached"` | `"attached"` (dính chặt mép trên, kiểu notch) · `"floating"` (nổi, kiểu Dynamic Island) |
| `island.offset_y` | `8` | 0–24; chỉ có tác dụng khi `style = "floating"` |
| `island.idle_display` | `"eyes"` | `"eyes"` · `"clock"` · `"pill"` · `"hidden"` |
| `island.hover_delay_ms` | `250` | 100–800 |
| `island.collapse_delay_ms` | `400` | 150–1500 |
| `island.hide_in_fullscreen` | `true` | |
| `island.minimal_when_maximized` | `true` | |
| `island.allow_alert_over_fullscreen` | `"critical"` | `"never"` · `"critical"` · `"all"` |
| `island.reduce_motion` | `"system"` | `"system"` · `"on"` · `"off"` |
| `island.hidden_actions` | `[]` | ID ô launcher bị tắt; chỉ nhận `[a-z_.]`, tối đa 32, bỏ trùng |

## 8. Phụ thuộc

- **Core:** ActivityHub (đọc ưu tiên cao nhất), EventBus, settings.
- **Platform trait:** `ForegroundWatcher`, `FullscreenDetector`, `MonitorInfo`, `WindowStyler`, `CursorPosition`.
- **Crate:** `tauri`, `windows` (`Win32_UI_WindowsAndMessaging`, `Win32_UI_Shell`, `Win32_Graphics_Gdi`, `Win32_UI_Accessibility`).

## 9. Trường hợp biên & lỗi

| Tình huống | Xử lý |
|---|---|
| Explorer khởi động lại | Bắt `TaskbarCreated` → áp lại style, vị trí, topmost; tray tự tạo lại |
| Đổi độ phân giải / cắm rút màn hình | `DisplayChanged` → chọn lại màn hình, đặt lại vị trí; màn hình đích mất thì về `primary` |
| Kéo cửa sổ qua màn hình khác DPI | Tauri phát scale changed → gửi lại hit region, đặt lại vị trí |
| App khác cũng topmost (Task Manager "Always on top") | Chấp nhận chồng lấn; đặt lại topmost khi foreground đổi |
| Taskbar đặt ở cạnh trên | Đặt island dưới work area (`y = work_area.top`) |
| RDP / màn hình tắt | Khóa phiên → `hidden`, dừng poller |
| Virtual desktop (Win+Tab) | **Yêu cầu bắt buộc** (Q2): island phải hiện trên mọi virtual desktop. Kiểm chứng ở P0.4; nếu tool window không tự theo mọi desktop thì phải tìm cách ghim trước khi qua G0 (rủi ro R10) |
| Win+D (Show desktop) | Kiểm chứng ở P0.4; island phải vẫn hiện |
| Click island khi app khác đang ở chế độ gõ IME tiếng Việt (Unikey) | Không cướp focus nên không ảnh hưởng; kiểm tra thủ công |
| WebView2 crash (process failed) | Tạo lại webview island, log `error`, giữ trạng thái backend |

## 10. Hiệu năng

- Poller: < 0,1% CPU. Không gọi Win32 nếu trạng thái không đổi.
- Không có animation vô hạn khi rảnh. Ngoại lệ duy nhất là chớp mắt thưa (170 ms mỗi 3–7 s), hẹn bằng `setTimeout`. DOM island < 200 node.
- Gửi hit region tối đa 2 lần mỗi lần morph.

## 11. Kiểm thử

**Unit:**
- `VisibilityPolicy`: bảng tất cả tổ hợp đầu vào chính (≥ 20 case).
- `islandMachine`: mọi chuyển trạng thái trong bảng §4, gồm cả trường hợp alert chen ngang peek pinned.
- Chuyển đổi tọa độ logic ↔ vật lý ở 100/125/150/175%.

**Spike A (P0.3), kết quả cần ghi lại:**
- [ ] Morph 60 fps (DevTools Performance), ảnh chụp trace
- [ ] RAM/CPU khi rảnh
- [ ] 5 phút thao tác app bên dưới không mất click nào
- [ ] Click island không làm mất focus của Notepad đang gõ

**Checklist thủ công (trước mỗi bản phát hành):**
- [ ] Trên bản đã đóng gói, đặt Island trên nền có màu dễ nhận biết. Ở cả compact và peek, phần ngoài viên thuốc và bóng phải cho thấy nền bên dưới. Kiểm tra lại trong khi hiệu ứng hình nền đang chạy.
- [ ] Lướt chuột qua island tới tab Chrome: không bung, click trúng tab
- [ ] YouTube fullscreen, game borderless, trình chiếu PowerPoint: island ẩn
- [ ] Nhắc việc đến giờ khi đang fullscreen: đúng theo `allow_alert_over_fullscreen`
- [ ] Cửa sổ phóng to: vạch mảnh; hover vào thì bung
- [ ] Khởi động lại Explorer: island vẫn đúng chỗ, vẫn topmost
- [ ] Đa màn hình + DPI khác nhau; cắm/rút màn hình
- [ ] Virtual desktop; Win+D
- [ ] Ghi chú nhanh: gõ được, `Esc` trả focus về app cũ

## 12. Câu hỏi mở

Không có. Đã chốt: Q1 (đôi mắt khi rảnh), Q2 (luôn hiện, ở màn hình chính, trên mọi virtual desktop), Q3 (dính mép trên).
- Có cần hiệu ứng "gooey" (pill và bong bóng phụ dính nhau khi tách) không? Đề xuất: thử trong P3 nếu còn ngân sách hiệu năng.

## 13. Lịch sử thay đổi

| Ngày | Thay đổi |
|---|---|
| 2026-12-09 | Sửa nền đen 480 × 264 quanh pill trong bản đóng gói. Đối chiếu điểm ảnh trong Edge với nền thử: CSS cũ tô `#0b0b0d`, CSS đã build cho thấy đúng màu nền thử ở cả hai thứ tự nạp và trang chính vẫn giữ màu nền tối. |
| 2026-11-01 | Bỏ hàng điều hướng trống khi rảnh, kéo nội dung lên 28 px; thêm chữ ký neon cam “by Zeusato” ở đáy phải lưới launcher, hiệu ứng hai nhịp và hỗ trợ giảm chuyển động. |
| 2026-10-31 | Tạo đặc tả |
| 2026-12-09 | v0.1.9 thêm công tắc hiệu ứng desktop trực tiếp trên Island compact, player mở rộng và màn hình chính của launcher. |
| 2026-12-09 | Bộ theo dõi cửa sổ foreground phát thêm `PrimaryFullscreen` qua EventBus. Visualizer dùng trạng thái của màn hình chính để nghỉ khi ứng dụng chạy toàn màn hình; ẩn riêng island vẫn cho phép hiển thị hiệu ứng desktop. |
| 2026-10-31 | Tùy chọn màn hình "theo chuột" (dừng 1 s mới chuyển); phát sự kiện ánh nhìn cho đôi mắt; phát `IslandHidden`/`SessionLocked` lên EventBus; giảm tiến trình renderer |
| 2026-11-01 | Thêm hide_while_active mặc định false (ADR-014), progress minimal/compact và launcher từ mọi activity; trở lại minimal sau hover/alert. |
| 2026-11-01 | Launcher cao 220 + hàng điều hướng 28 để xem/tick ghi chú; nút Pomodoro phản ánh trạng thái, toast nằm ngoài nội dung activity để giữ khi activity đổi. |
| 2026-11-01 | Giữ peek khi rời chuột trong mọi form soạn thảo; test tích hợp ghi chú mới/sửa/thêm ô tick và nhắc việc, gồm ô trống, blur, timeout đang chờ và thu gọn lại sau hủy. |
| 2026-11-01 | Giữ panel launcher khi activity đổi; drag mở kệ 3 slot; form giờ nhắc checklist giữ mở; toast Pomodoro chuyển sang Windows. |
| 2026-11-01 | Kéo bắt đầu trong dải mép trên không mở kệ. Mở player từ launcher chỉ có hiệu lực cho một lần peek; thu gọn xong hover lại theo activity. |
| 2026-11-01 | Launcher có mục Video (`video.open`); phím tắt `videoOpen` mở thẳng panel dán link |
| 2026-11-02 | Ô launcher đồng cỡ, tên một dòng, trạng thái chuyển sang tooltip; cài đặt bật/tắt từng ô (`hiddenActions`). |
| 2026-11-02 | Sửa kéo file từ Explorer lên island hiện dấu cấm: drop target của wry nằm ở HWND host trong tiến trình app, còn HWND dưới con trỏ là render widget của tiến trình WebView2 nên OLE không tới được, trong khi wry đã tắt drop gốc của Chromium. Island tắt handler của wry, để Chromium nhận drop; trang gửi `File` qua `chrome.webview.postMessageWithAdditionalObjects`, `platform/webview_drop.rs` đọc đường dẫn thật từ `ICoreWebView2File` (chỉ nhận từ trang của app) rồi phát `island://files-dropped`. Đã thử bằng drag OLE giả lập trên bản debug: effect Copy, file vào kệ. Tauri IPC ghi một dòng console `JSON error` vô hại khi nhận message này. |
| 2026-11-02 | Panel thả file/Kệ file không còn cố định 220 px: đo nội dung và giãn tới tối đa 600 px như các panel khác, nên luôn thấy danh sách (cuộn trong 340 px) và thanh nút Kéo/Copy/ZIP/Dọn kệ. Đã xem trên bản debug với 6 file. |
| 2026-11-03 | Player peek đo chiều cao nội dung thật thay vì cố định 172 px: bài có lời đồng bộ thêm hàng lời (~32 px) làm hàng ⏮▶⏭ bị cắt ở đáy (báo lỗi từ bản v0.1.4). 172 px giờ chỉ là chiều cao tối thiểu. |
