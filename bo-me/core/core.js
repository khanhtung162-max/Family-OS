// [module] core/core.js — Cấu hình nguồn dữ liệu, đọc tham số đăng nhập từ URL, CSV parser, loadAll() — dùng chung cho mọi module.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 1132–1397. Không đổi nội dung.
// ============================================================
// CẤU HÌNH — nguồn dữ liệu chung (Giáo trình) + theo Nhà (Tiến độ học)
// ============================================================
const LESSONS_CSV  = "https://docs.google.com/spreadsheets/d/1d_glKGEHJ25gkwr8AP4OuJPozLJMKwBYPzeOxUu6w00/export?format=csv&gid=1899295567";
const SKILLS_CSV    = "https://docs.google.com/spreadsheets/d/1d_glKGEHJ25gkwr8AP4OuJPozLJMKwBYPzeOxUu6w00/export?format=csv&gid=963482137";
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbx9Ntbdp0l2x2g2zfo6UF2tuh6ls-lri26Yf7MoWhNpu3lJecxVHX-LHkNbrYY6jMnA/exec";

// Progress + BaoLoi: đọc đúng Sheet Tiến độ học riêng theo Nhà
const PROGRESS_CSV_BY_NHA = {
  'Tùng - Thư': { progress: "https://docs.google.com/spreadsheets/d/1PNbX_MNks1Ww7BPkgU5JbQNjNTSnPLhATxRStuziCl0/export?format=csv&gid=1514932059",
                  baoloi:   "https://docs.google.com/spreadsheets/d/1PNbX_MNks1Ww7BPkgU5JbQNjNTSnPLhATxRStuziCl0/export?format=csv&gid=0" },
  'Ngọc Anh':   { progress: "https://docs.google.com/spreadsheets/d/1BnBNkdewKYNDvlSm5KDDJY-OfiBMfuNG5BwUspvBn9A/export?format=csv&gid=1721888103",
                  baoloi:   "https://docs.google.com/spreadsheets/d/1BnBNkdewKYNDvlSm5KDDJY-OfiBMfuNG5BwUspvBn9A/export?format=csv&gid=0" }
};

// Trading: đọc sheet "Trading record" — chỉ Nhà có tab 'trading' trong EXTRA_TABS_BY_NHA mới cần.
// Lưu ý cấu trúc: tab Onhand có 1 dòng banner gộp ô ở trên header thật (dòng 0), tab Danh mục quỹ có 3 dòng
// tổng hợp NAV proxy/NAV hiện tại/NAV kỳ vọng trước header thật (dòng 0-2) — xử lý riêng trong loadTrading().
const TRADING_CSV_BY_NHA = {
  'Tùng - Thư': {
    inout:      "https://docs.google.com/spreadsheets/d/1UgSEDDlMipp4a2T5bKD66tvx0AwlfNMOST34LlKF2ck/export?format=csv&gid=0",
    ipower:     "https://docs.google.com/spreadsheets/d/1UgSEDDlMipp4a2T5bKD66tvx0AwlfNMOST34LlKF2ck/export?format=csv&gid=885075156",
    danhMucQuy: "https://docs.google.com/spreadsheets/d/1UgSEDDlMipp4a2T5bKD66tvx0AwlfNMOST34LlKF2ck/export?format=csv&gid=1531559558",
    onhand:     "https://docs.google.com/spreadsheets/d/1UgSEDDlMipp4a2T5bKD66tvx0AwlfNMOST34LlKF2ck/export?format=csv&gid=1531442378",
    navDaily:   "https://docs.google.com/spreadsheets/d/1UgSEDDlMipp4a2T5bKD66tvx0AwlfNMOST34LlKF2ck/export?format=csv&gid=2100291625",
    ccq:        "https://docs.google.com/spreadsheets/d/1UgSEDDlMipp4a2T5bKD66tvx0AwlfNMOST34LlKF2ck/export?format=csv&gid=610279804"
  }
};
const MF_CSV = {
  dashboard:    "https://docs.google.com/spreadsheets/d/1Plih0CjiCJyOQNj6f7VfPa7vOn0Xh9cZOuGSu-aMGXg/export?format=csv&gid=21351424",
  marketHealth: "https://docs.google.com/spreadsheets/d/1Plih0CjiCJyOQNj6f7VfPa7vOn0Xh9cZOuGSu-aMGXg/export?format=csv&gid=1666509811",
  radar:        "https://docs.google.com/spreadsheets/d/1Plih0CjiCJyOQNj6f7VfPa7vOn0Xh9cZOuGSu-aMGXg/export?format=csv&gid=1364613675"
};

// Đọc trực tiếp các tab trong Trading journal (nguồn duy nhất, ghi tay trong Sheet, app chỉ hiển thị).
// Dùng gviz theo TÊN sheet (không cần gid) vì các tab này không có gid cố định sẵn trong code.
// Cấu trúc đã chốt (10/2026): "Thời khóa biểu" = lịch tuần thật (Năm/Học kỳ/Timeline/Tuần/Buổi/Thứ2-CN);
// "Mục lục sách" = 2 khối cạnh nhau: trái (A-F) = mục lục chương, phải (I-O) = roadmap theo Kỳ + YCCĐ;
// "Tiến độ" = log đọc sách/ghi chú (trước đây tên "SÁCH").
const TRJ_FILE_ID = "1Plih0CjiCJyOQNj6f7VfPa7vOn0Xh9cZOuGSu-aMGXg";
function trjSheetCsvUrl(sheetName){
  return `https://docs.google.com/spreadsheets/d/${TRJ_FILE_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
}
const TKB_SHEET_CSV     = trjSheetCsvUrl('Thời khóa biểu');
const MUCLUC_SHEET_CSV  = trjSheetCsvUrl('Mục lục sách');
const TIENDO_CSV        = trjSheetCsvUrl('Tiến độ');
const MAUHINH_CSV       = trjSheetCsvUrl('Mẫu hình biểu đồ');
let ONHAND = [], DANHMUCQUY = [], DMQ_SUMMARY = {}, INOUT = [], IPOWER = [], NAVDAILY = [];
let ONHAND_BANNER = { tongVon: 0, laiLoTrenGia: 0, laiLoTatToan: 0, tongVonGoc: 0 };
let selectedFund = null;

// Cổ tức thực nhận theo từng mã CP (từ INOUT, dòng "Yield tiền")
function buildCoTucByMa(){
  const map = {};
  INOUT.filter(r => r['Loại giao dịch'] === 'Yield tiền').forEach(r => {
    const ma = (r['Mã'] || '').trim();
    if (!ma) return;
    const v = parseVNNumber(r['Lãi/lỗ']) || 0;
    map[ma] = (map[ma] || 0) + v;
  });
  return map;
}

// Click vào fund card → lọc danh mục CP của quỹ đó
function selectFund(k){
  selectedFund = (selectedFund === k) ? null : k;
  renderDanhMucQuy();
  // Auto-mở detail khi chọn quỹ
  if (selectedFund) {
    const detail = document.getElementById('trd-dmq-detail');
    const toggle = document.getElementById('trd-dmq-toggle');
    if (detail) detail.classList.add('open');
    if (toggle) toggle.classList.add('open');
  }
}

// ==== Tab cấp cao: dựng từ bo-me/modules.js (mỗi module tự khai báo tab và Nhà được thấy nó) ====
// 'ketqua' luôn có mặt mặc định cho mọi Nhà (module không khai báo 'nha'); các tab còn lại chỉ hiện cho Nhà có tên trong 'nha'.
const TAB_KETQUA = BO_ME_MODULES.map(m => m.tab).find(t => t && t.key === 'ketqua');
const EXTRA_TABS_BY_NHA = (function(){
  const out = {};
  BO_ME_MODULES.forEach(m => {
    if (!m.tab || m.tab.key === 'ketqua' || !m.nha) return;
    m.nha.forEach(n => { (out[n] = out[n] || []).push(m.tab); });
  });
  return out;
})();

// Mapping tiền tố mã bài -> môn học (mở rộng thêm khi có Bài mới)
const SUBJECT_PREFIX = {
  "HK1-TO6": "Toán", "HK1-TO4": "Toán",
  "HK1-NV6": "Ngữ văn",
  "HK1-AN6": "Tiếng Anh", "HK1-AN4": "Tiếng Anh"
};
function subjectOf(maBai){
  for (const prefix in SUBJECT_PREFIX){
    if (maBai && maBai.startsWith(prefix)) return SUBJECT_PREFIX[prefix];
  }
  return "Khác";
}

function parseVNDate(str){
  if (!str) return new Date(NaN);
  const m = String(str).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2}):(\d{2})$/);
  if (!m) return new Date(NaN);
  const [d, mo, y, h, mi, s] = m.slice(1).map(Number);
  return new Date(y, mo - 1, d, h, mi, s);
}

function toDateKey(d){
  if (isNaN(d)) return '';
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}

let PROGRESS = [], SKILLS = [], BAOLOI = [], LESSONS = [];
let currentKid = null;
let currentSubject = null;
let currentNha = null, currentVaiTro = null, currentTen = null;

// ============================================================
// AUTH — đọc tham số từ URL, do index.html chuyển hướng sang kèm theo
// ============================================================
function getAuthParamsFromUrl(){
  const params = new URLSearchParams(window.location.search);
  return {
    nha: params.get('nha'),
    vaiTro: params.get('vaiTro'),
    ten: params.get('ten')
  };
}

// ============================================================
// CSV PARSER (xử lý đúng dấu phẩy trong ô có ngoặc kép)
// ============================================================
function parseCSV(text){
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++){
    const c = text[i], next = text[i+1];
    if (inQuotes){
      if (c === '"' && next === '"'){ field += '"'; i++; }
      else if (c === '"'){ inQuotes = false; }
      else { field += c; }
    } else {
      if (c === '"'){ inQuotes = true; }
      else if (c === ','){ row.push(field); field = ""; }
      else if (c === '\n'){ row.push(field); rows.push(row); row = []; field = ""; }
      else if (c === '\r'){ /* skip */ }
      else { field += c; }
    }
  }
  if (field.length || row.length){ row.push(field); rows.push(row); }
  const header = rows.shift().map(h => h.trim());
  return rows.filter(r => r.length > 1 || r[0] !== "").map(r => {
    const obj = {};
    header.forEach((h, idx) => obj[h] = (r[idx] || "").trim());
    return obj;
  });
}

async function fetchCSV(url){
  const res = await fetch(url);
  const text = await res.text();
  return parseCSV(text);
}

// ============================================================
// CSV THÔ (raw rows) — dùng cho sheet có dòng tổng hợp/banner nằm TRƯỚC header thật
// (VD tab Onhand, Danh mục quỹ của Trading record) — parseCSV() thường không dùng được
// vì nó luôn coi dòng đầu tiên là header.
// ============================================================
function parseCSVRaw(text){
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++){
    const c = text[i], next = text[i+1];
    if (inQuotes){
      if (c === '"' && next === '"'){ field += '"'; i++; }
      else if (c === '"'){ inQuotes = false; }
      else { field += c; }
    } else {
      if (c === '"'){ inQuotes = true; }
      else if (c === ','){ row.push(field); field = ""; }
      else if (c === '\n'){ row.push(field); rows.push(row); row = []; field = ""; }
      else if (c === '\r'){ /* skip */ }
      else { field += c; }
    }
  }
  if (field.length || row.length){ row.push(field); rows.push(row); }
  return rows;
}
async function fetchCSVRaw(url){
  const res = await fetch(url);
  const text = await res.text();
  return parseCSVRaw(text);
}
// Biến 1 dải rows thô thành mảng object, lấy header ở đúng vị trí headerRowIdx (0-based)
function rowsToObjects(rows, headerRowIdx){
  const header = (rows[headerRowIdx] || []).map(h => h.trim());
  return rows.slice(headerRowIdx + 1)
    .filter(r => r.some(c => c !== ""))
    .map(r => {
      const obj = {};
      header.forEach((h, idx) => obj[h] = (r[idx] || "").trim());
      return obj;
    });
}
// Số kiểu VN trong sheet: dấu chấm ngăn nghìn, dấu phẩy là thập phân, có thể kèm "%"
// VD "19.999.217" -> 19999217 · "192,3" -> 192.3 · "-0,42%" -> -0.42
function parseVNNumber(str){
  if (str === undefined || str === null) return NaN;
  str = String(str).trim();
  if (!str) return NaN;
  const clean = str.replace(/%/g, '').replace(/\./g, '').replace(',', '.');
  return parseFloat(clean);
}
function fmtVND(n){ if (isNaN(n)) return '—'; return Math.round(n).toLocaleString('vi-VN') + ' đ'; }
function fmtNum(n){ if (isNaN(n)) return '—'; return n.toLocaleString('vi-VN', { maximumFractionDigits: 1 }); }

// ============================================================
// LOAD DATA
// ============================================================
async function loadAll(){
  const auth = getAuthParamsFromUrl();
  if (!auth.nha || !PROGRESS_CSV_BY_NHA[auth.nha]) {
    document.getElementById('loading').style.display = 'none';
    const errEl = document.getElementById('authError');
    errEl.style.display = 'block';
    errEl.innerHTML = 'Không xác định được Nhà đang đăng nhập.<br>Vui lòng quay lại và đăng nhập lại từ đầu.<br><br><a href="index.html">← Về màn hình chính</a>';
    return;
  }
  currentNha = auth.nha;
  currentVaiTro = auth.vaiTro;
  currentTen = auth.ten;

  const csvSet = PROGRESS_CSV_BY_NHA[currentNha];

  try {
    [PROGRESS, SKILLS, BAOLOI, LESSONS] = await Promise.all([
      fetchCSV(csvSet.progress), fetchCSV(SKILLS_CSV), fetchCSV(csvSet.baoloi), fetchCSV(LESSONS_CSV)
    ]);
  } catch (err){
    document.getElementById('loading').textContent = "Không tải được dữ liệu — kiểm tra lại quyền chia sẻ Sheet. (" + err.message + ")";
    return;
  }

  const kids = [...new Set(PROGRESS.map(r => r["Tên con"]).filter(Boolean))];
  currentKid = kids[0];
  renderKidPicker(kids);
  renderMainTabs();
  renderAll();

  document.getElementById('loading').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  document.getElementById('updated-at').textContent =
    "Nhà " + currentNha + " · Cập nhật lúc " + new Date().toLocaleString('vi-VN');

  aiCtxRender();      // thanh chọn bài đang soạn của Trợ lý AI
  if (typeof aiCtxFromUrl === 'function') aiCtxFromUrl();   // nhảy từ màn quiz của con: chọn sẵn bài (?lesson=<mã bài>)
  aiDriveRender();    // thanh Google Drive của Trợ lý AI
  aiLoadFromStorage(); // khôi phục hội thoại Trợ lý AI đã lưu trước đó cho đúng Nhà này (nếu có)

  loadTrading();      // độc lập với Progress — không chặn màn hình chính nếu lỗi/chậm
}

