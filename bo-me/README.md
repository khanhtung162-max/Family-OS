# bo-me — bản đồ module

`bo-me.html` chỉ còn **khung + đăng nhập**: tiêu đề, thanh tab, và 3 thẻ script (config, auth, `bo-me/core/loader.js`).
Mọi chức năng nằm trong thư mục riêng; danh sách module khai báo ở **`bo-me/modules.js`** (nơi duy nhất).

| Module | Thư mục | File |
|---|---|---|
| Dùng chung | `core/` | `base.css`, `core.js` (cấu hình, đăng nhập từ URL, CSV, loadAll), `shell.js` (dựng tab), `loader.js` (bộ nạp), `boot.js` (khởi động) |
| Học của con | `hoc/` | `hoc.html` (panel), `hoc.css`, `hoc.js` |
| Trading | `trading/` | `trading.html`, `trading.css` + 7 file JS |
| Thu chi | `thu-chi/` | `thu-chi.html`, `thu-chi.js` (chỗ trống) |
| Trợ lý AI | `ai/` | `ai.html`, `ai.css`, `chat.js` (nhiều hãng AI, phiên chat), `drive.js`, `quyuoc.js` |

## Sửa một chức năng
Chỉ sửa file trong thư mục của chức năng đó rồi up lên. **Không cần sửa `bo-me.html`, không cần đổi số phiên bản `?v=`**:
loader tải mỗi file bằng `cache: 'no-cache'` nên trình duyệt luôn hỏi lại GitHub Pages (file không đổi thì trả 304, rất nhẹ).

## Thêm một chức năng mới
1. Tạo thư mục `bo-me/<tên>/` gồm `<tên>.html` (panel có `id="panel-<key>"` và `class="main-panel"`), css, js.
2. Thêm MỘT khối vào `bo-me/modules.js` (xem ghi chú đầu file: `tab`, `nha`, `css`, `js`).
Tab, panel, css, js tự được nạp. Không đụng module khác.

## Quy tắc
- Là script thường (không phải ES module) vì HTML dùng `onclick="..."` gọi hàm toàn cục. Mọi file dùng chung một phạm vi toàn cục.
- Thứ tự module trong `modules.js` = thứ tự nạp code = thứ tự tab. Trong mỗi module, thứ tự file JS là thứ tự liệt kê. `core/boot.js` luôn chạy cuối cùng.
- File cũ đăng ký `document.addEventListener('DOMContentLoaded', ...)`: loader gom các hàm đó và gọi sau khi mọi module đã nạp, nên vẫn chạy như trước.
- Mở trực tiếp file bằng `file://` sẽ không chạy (loader dùng fetch); dùng GitHub Pages hoặc một máy chủ cục bộ.
- Ranh giới trong `trading/` theo đúng thứ tự dòng của file gốc, nên tên file là mô tả gần đúng: ví dụ `loadTrading()` nằm trong `nhanh-execution.js`.
