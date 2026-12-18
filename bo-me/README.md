# bo-me — bản đồ module

`bo-me.html` giờ chỉ còn khung HTML (các panel) + danh sách file CSS/JS. Code nằm trong thư mục này.
Tách nguyên văn từ bản 10/12/2026 (commit 4a9adbb); không đổi hành vi.

| Module | Thư mục | Nội dung |
|---|---|---|
| Dùng chung | `core/` | `base.css`, `core.js` (cấu hình, đăng nhập từ URL, CSV, loadAll), `shell.js` (tab cấp cao), `boot.js` (khởi động) |
| Học của con | `hoc/` | `hoc.css`, `hoc.js` |
| Trading | `trading/` | `trading.css` + 7 file JS: macro, training, nhanh-execution, giaodich, cambien-nav, gap-result, cpyield |
| Thu chi | `thu-chi/` | `thu-chi.js` (chỗ trống, chờ Bước 7) |
| Trợ lý AI | `ai/` | `ai.css`, `chat.js` (gọi Gemini, phiên chat), `drive.js` (Google Drive), `quyuoc.js` (quy ước, bài đang soạn, xuất CSV) |

## Quy tắc
- Là script thường (không phải ES module) vì HTML dùng `onclick="..."` gọi hàm toàn cục. Mọi file dùng chung một phạm vi toàn cục.
- Thứ tự thẻ `<script>` trong `bo-me.html` là thứ tự cũ của file gốc; đừng đảo. `core/boot.js` luôn cuối cùng.
- Khi cập nhật file, tăng `?v=` trong `bo-me.html` (hiện `v=1`) để trình duyệt không nạp lẫn bản cũ.
- Ranh giới trong `trading/` theo đúng thứ tự dòng của file gốc, nên tên file là mô tả gần đúng: ví dụ `loadTrading()` nằm trong `nhanh-execution.js`.
