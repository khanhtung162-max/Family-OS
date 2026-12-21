// [module] modules.js — DANH SÁCH MODULE của trang Bố mẹ (bo-me). Đây là nơi DUY NHẤT khai báo module.
//
// Thêm một chức năng mới  = tạo thư mục bo-me/<tên>/ (html + css + js của nó) rồi thêm MỘT khối vào đây.
// Sửa một chức năng       = chỉ sửa file trong thư mục của nó. Không phải sửa bo-me.html, không phải đổi số phiên bản.
//
// Mỗi module:
//   id    tên ngắn; dir = thư mục con trong bo-me/
//   html  (tuỳ chọn) file giao diện (panel) của module, nạp vào #app
//   css   danh sách file CSS;  js  danh sách file JS — nạp ĐÚNG THỨ TỰ liệt kê
//   tab   (tuỳ chọn) tab cấp cao: { key, label, icon }. Panel trong html phải có id="panel-<key>"
//   nha   (tuỳ chọn) các Nhà được thấy tab này. Bỏ trống = tab mặc định của mọi Nhà (như "Kết quả học tập")
//
// Thứ tự module = thứ tự nạp code VÀ thứ tự tab hiển thị. 'core' luôn đứng đầu.
// Là script thường (không phải ES module) vì HTML dùng onclick="..." gọi hàm toàn cục.
const BO_ME_MODULES = [
  { id: 'core', dir: 'core', css: ['base.css'], js: ['core.js', 'shell.js'] },

  { id: 'hoc', dir: 'hoc', html: 'hoc.html', css: ['hoc.css'], js: ['hoc.js'],
    tab: { key: 'ketqua', label: 'Kết quả học tập', icon: '📚' } },

  { id: 'trading', dir: 'trading', html: 'trading.html', css: ['trading.css'],
    js: ['macro.js', 'training.js', 'nhanh-execution.js', 'giaodich.js', 'cambien-nav.js', 'gap-result.js', 'cpyield.js'],
    tab: { key: 'trading', label: 'Trading', icon: '📈' }, nha: ['Tùng - Thư'] },

  { id: 'thu-chi', dir: 'thu-chi', html: 'thu-chi.html', js: ['thu-chi.js'],
    tab: { key: 'thuchi', label: 'Thu chi', icon: '💰' }, nha: ['Tùng - Thư'] },

  { id: 'ai', dir: 'ai', html: 'ai.html', css: ['ai.css'], js: ['chat.js', 'drive.js', 'quyuoc.js', 'kiem.js', 'anh.js'],
    tab: { key: 'assistant', label: 'Trợ lý AI', icon: '🤖' }, nha: ['Tùng - Thư', 'Ngọc Anh'] }
];

// Chạy SAU cùng, khi mọi module đã nạp xong (khởi động app).
const BO_ME_BOOT = 'core/boot.js';
