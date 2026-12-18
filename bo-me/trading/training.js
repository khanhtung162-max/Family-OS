// [module] trading/training.js — Trading › Training: thời khóa biểu tự học, Market Filter, Tiến độ sách, Mẫu hình, ghi lệnh Demo, Mục lục sách.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 1692–2516. Không đổi nội dung.
// ---- Thời khoá biểu tuần — ĐỌC THẬT từ tab "Thời khóa biểu" (Năm/Học kỳ/Timeline/Tuần/Buổi/Thứ2-CN) ----
// Không còn hardcode nội dung/At Work trong JS — sheet là nguồn duy nhất, app chỉ hiển thị.
// Sửa lịch/At Work/nội dung tuần nào thì sửa thẳng trong sheet "Thời khóa biểu".
const TKB_DAY_COLS = [
  {col:'Thứ 2', label:'T2', jsday:1},
  {col:'Thứ 3', label:'T3', jsday:2},
  {col:'Thứ 4', label:'T4', jsday:3},
  {col:'Thứ 5', label:'T5', jsday:4},
  {col:'Thứ 6', label:'T6', jsday:5},
  {col:'Thứ 7', label:'T7', jsday:6},
  {col:'CN',    label:'CN', jsday:0}
];
const TKB_BUOI_ORDER = ['Sáng','Chiều','Tối'];

let tkbWeeksData = [];       // [{tuan, nam, hocky, timeline, start, end, rows:{Sáng:{...},Chiều:{...},Tối:{...}}}]
let tkbLoadState = 'loading'; // 'loading' | 'ok' | 'error' | 'empty'
let tkbViewWeekKey = null;    // key = tuan (string/number) đang xem

function tkbParseTimeline(timeline, nam){
  // "5/10-11/10" + nam=2026 -> {start:Date, end:Date}
  try {
    const [a,b] = (timeline||'').split('-').map(s=>s.trim());
    const [d1,m1] = a.split('/').map(Number);
    const [d2,m2] = b.split('/').map(Number);
    const y = +nam || new Date().getFullYear();
    const start = new Date(y, m1-1, d1);
    let endYear = y;
    if (m2 < m1) endYear = y + 1; // tuần vắt năm (31/12-6/1)
    const end = new Date(endYear, m2-1, d2, 23,59,59);
    return {start, end};
  } catch(e){ return {start:null, end:null}; }
}

async function tkbLoadData(){
  try {
    const data = await fetchCSV(TKB_SHEET_CSV);
    const byWeek = {};
    const order = [];
    data.forEach(r => {
      const tuan = (r['Tuần']||'').trim();
      const buoi = (r['Buổi']||'').trim();
      if (!tuan || !buoi) return;
      if (!byWeek[tuan]){
        byWeek[tuan] = {
          tuan, nam: r['Năm']||'', hocky: r['Học kỳ']||'', timeline: r['Timeline']||'',
          rows: {}
        };
        order.push(tuan);
      }
      const cells = {};
      TKB_DAY_COLS.forEach(dc => { cells[dc.col] = (r[dc.col]||'').trim(); });
      byWeek[tuan].rows[buoi] = cells;
    });
    tkbWeeksData = order.map(k => {
      const w = byWeek[k];
      const {start,end} = tkbParseTimeline(w.timeline, w.nam);
      return {...w, start, end};
    });
    tkbLoadState = tkbWeeksData.length ? 'ok' : 'empty';
  } catch(e){
    tkbLoadState = 'error';
  }
  renderTKB();
}

function tkbFindCurrentWeekKey(){
  const today = new Date();
  const hit = tkbWeeksData.find(w => w.start && w.end && today >= w.start && today <= w.end);
  if (hit) return hit.tuan;
  // không tuần nào khớp ngày hôm nay (quá khứ/tương lai) — chọn tuần gần nhất đã qua, hoặc tuần đầu tiên
  const past = tkbWeeksData.filter(w => w.start && w.start <= today);
  if (past.length) return past[past.length-1].tuan;
  return tkbWeeksData.length ? tkbWeeksData[0].tuan : null;
}

function tkbCellAction(text){
  if (!text || text === 'At Work' || /^updating$/i.test(text)) return null;
  if (/Intraday/i.test(text)) return "selectTrnTab('intraday')";
  if (/Mẫu hình/i.test(text)) return "selectTrnTab('mauhinh')";
  if (/Market Filter/i.test(text)) return "document.getElementById('trn-mf').scrollIntoView({behavior:'smooth'})";
  if (/Broker live|Review/i.test(text)) return "selectTrdTab('execution')";
  if (/FA |Nến nhật|Backtest|Phản biện AI|Case study/i.test(text)) return "selectTrnTab('sach')";
  return null;
}

function tkbGoToWeek(tuanKey){
  tkbViewWeekKey = tuanKey;
  try { localStorage.setItem('tkbViewWeekKey', String(tuanKey)); } catch(e){}
  renderTKB();
}

function renderTKB(){
  const table = document.getElementById('tkb-table');
  const wksel = document.getElementById('tkb-weeksel');
  if (!table || !wksel) return;

  if (tkbLoadState === 'loading'){ wksel.innerHTML = 'Đang tải thời khoá biểu...'; table.innerHTML = ''; return; }
  if (tkbLoadState === 'error'){ wksel.innerHTML = `Không tải được tab "Thời khóa biểu".`; table.innerHTML = ''; return; }
  if (tkbLoadState === 'empty'){ wksel.innerHTML = `Tab "Thời khóa biểu" chưa có dữ liệu.`; table.innerHTML = ''; return; }

  const curWeekKey = tkbFindCurrentWeekKey();
  if (tkbViewWeekKey === null){
    try { const v = localStorage.getItem('tkbViewWeekKey'); if (v !== null && tkbWeeksData.some(w=>String(w.tuan)===v)) tkbViewWeekKey = v; } catch(e){}
  }
  if (tkbViewWeekKey === null || !tkbWeeksData.some(w=>String(w.tuan)===String(tkbViewWeekKey))) tkbViewWeekKey = curWeekKey;

  const weekOptions = tkbWeeksData.map(w =>
    `<option value="${w.tuan}" ${String(w.tuan)===String(tkbViewWeekKey)?'selected':''}>Tuần ${w.tuan} (${w.timeline})${String(w.tuan)===String(curWeekKey)?' — hiện tại':''}</option>`
  ).join('');
  wksel.innerHTML = `
    <label class="tkb-weeksel-label">Tuần thứ:
      <select onchange="tkbGoToWeek(this.value)">${weekOptions}</select>
    </label>`;

  const w = tkbWeeksData.find(x => String(x.tuan) === String(tkbViewWeekKey));
  const todayJs = new Date().getDay();
  const isCurWeek = String(w.tuan) === String(curWeekKey);

  let html = `<thead><tr><th>Tuần</th><th>Buổi</th>${TKB_DAY_COLS.map(d=>`<th>${d.label}</th>`).join('')}</tr></thead><tbody>`;
  TKB_BUOI_ORDER.forEach((buoi,bi) => {
    const rowCells = w.rows[buoi];
    html += `<tr>`;
    if (bi===0) html += `<td class="wk${isCurWeek?' curwk':''}" rowspan="3">Tuần ${w.tuan}\n(${w.timeline})</td>`;
    html += `<td class="buoi">${buoi}</td>`;
    TKB_DAY_COLS.forEach(dc => {
      const text = rowCells ? (rowCells[dc.col]||'') : '';
      const todayCls = (isCurWeek && dc.jsday===todayJs) ? ' style="outline:2px solid var(--moss);outline-offset:-2px;"' : '';
      if (text === 'At Work'){
        html += `<td${todayCls}><button class="tkb-cell atwork">At Work</button></td>`;
      } else if (!text){
        html += `<td${todayCls}><button class="tkb-cell" disabled>—</button></td>`;
      } else {
        const action = tkbCellAction(text);
        const onclick = action ? `onclick="${action}"` : '';
        const cls = /^updating$/i.test(text) ? 'tkb-cell tkb-cell-updating' : 'tkb-cell';
        html += `<td${todayCls}><button class="${cls}" ${onclick}>${text}</button></td>`;
      }
    });
    html += `</tr>`;
  });
  html += `</tbody>`;
  table.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', tkbLoadData);

// ---- Market Filter — đọc từ sheet Trading journal riêng, hiện trong Training ----
function mfBlockRows(rows, startLabel){
  const startIdx = rows.findIndex(r => (r[0]||'').trim() === startLabel);
  if (startIdx === -1) return [];
  const out = [rows[startIdx]];
  for (let i = startIdx + 1; i < rows.length; i++){
    if ((rows[i][0] || '').trim()) break;
    out.push(rows[i]);
  }
  return out;
}

function parseMFDashboard(rows){
  const mtRow = rows.find(r => (r[0]||'').trim().toUpperCase() === 'PHÂN BỐ THỊ TRƯỜNG');
  const phanbo = mtRow ? { ma50: mtRow[1]||'', pct: mtRow[2]||'', ma200: mtRow[3]||'' } : null;

  const sectors = mfBlockRows(rows, 'SECTOR ROTATION')
    .map(r => ({ nganh: r[1]||'', pct: r[2]||'', ma: r[3]||'' }))
    .filter(s => s.nganh);

  const poolRow = rows.find(r => (r[0]||'').trim().toUpperCase() === 'POOL BREADTH TREND');
  const pool = poolRow ? { total: poolRow[1]||'', top: poolRow[2]||'', note: poolRow[3]||'' } : null;

  const leaderRow = rows.find(r => (r[0]||'').trim().toUpperCase() === 'LEADER CHECK');
  const leader = leaderRow ? { msg1: leaderRow[1]||'', msg2: leaderRow[2]||'' } : null;

  return { phanbo, sectors, pool, leader };
}

function parseMFMarketHealth(rows){
  const headerRow = rows.find(r => (r[1]||'').trim() === 'Tiêu chí');
  const dateCols = headerRow ? headerRow.slice(3).map(x=>(x||'').trim()).filter(Boolean) : [];
  const ma50Row  = rows.find(r => (r[1]||'').trim() === '% mã > MA50');
  const ma200Row = rows.find(r => (r[1]||'').trim() === '% mã > MA200');
  const series = row => dateCols.map((_,i) => parseVNNumber(row ? row[3+i] : '') || 0);
  return {
    dates: dateCols,
    ma50: ma50Row ? series(ma50Row) : [],
    ma200: ma200Row ? series(ma200Row) : []
  };
}

function parseMFRadar(rows){
  const headerIdx = rows.findIndex(r => (r[0]||'').trim() === 'STT');
  if (headerIdx === -1) return { active: [], byNganh: {}, watchlist: [] };
  const active = [], watchlist = [];
  for (let i = headerIdx + 1; i < rows.length; i++){
    const r = rows[i];
    const ma = (r[1]||'').trim();
    if (!ma) continue;
    const ngayRa = (r[6]||'').trim();
    if (ngayRa) continue; // đã rời pool
    const nganh = (r[2]||'').trim();
    const stage = (r[3]||'').trim();
    active.push({ ma, nganh, stage });
    if (stage && stage !== 'Pool') watchlist.push({ ma, nganh, stage });
  }
  const byNganh = {};
  active.forEach(a => { byNganh[a.nganh] = (byNganh[a.nganh]||0) + 1; });
  return { active, byNganh, watchlist };
}

function mfSparklineSVG(values, w, h){
  if (!values.length) return '';
  const min = Math.min(...values), max = Math.max(...values);
  const range = (max - min) || 1;
  const step = w / Math.max(values.length - 1, 1);
  const pts = values.map((v,i) => `${(i*step).toFixed(1)},${(h - ((v-min)/range)*h).toFixed(1)}`).join(' ');
  const last = values[values.length-1];
  const first = values[0];
  const color = last >= first ? 'var(--moss)' : 'var(--danger)';
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;">
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8"/>
  </svg>`;
}

async function loadMF(){
  const el = document.getElementById('trn-mf');
  if (!el) return;
  try {
    const [dashRaw, mhRaw, radarRaw] = await Promise.all([
      fetchCSVRaw(MF_CSV.dashboard),
      fetchCSVRaw(MF_CSV.marketHealth),
      fetchCSVRaw(MF_CSV.radar)
    ]);
    const dash = parseMFDashboard(dashRaw);
    const mh = parseMFMarketHealth(mhRaw);
    const radar = parseMFRadar(radarRaw);
    renderMF(dash, mh, radar);
  } catch(e){
    el.innerHTML = '<div class="why">Không tải được Market Filter — kiểm tra lại quyền chia sẻ sheet Trading journal.</div>';
  }
}

function renderMF(dash, mh, radar){
  const el = document.getElementById('trn-mf');
  if (!el) return;

  const sectorsTop = dash.sectors.slice(0,5).map(s => `
    <div class="trn-mf-sector-chip">${s.nganh}: <b>${s.pct}</b></div>
  `).join('');

  const spark = mfSparklineSVG(mh.ma50, 260, 40);
  const lastMa50 = mh.ma50.length ? mh.ma50[mh.ma50.length-1] : null;
  const lastDate = mh.dates.length ? mh.dates[mh.dates.length-1] : '';

  const watchBadges = radar.watchlist.slice(0,12).map(w => `
    <span class="trn-mf-badge">${w.ma}<span class="stage">${w.stage}</span></span>
  `).join('') || '<span class="why">Chưa có mã nào vượt khỏi Pool (Trigger/SEPA).</span>';

  el.innerHTML = `
    <div class="trn-mf-head">
      <h4>Market Filter — Wyckoff/SEPA</h4>
      <span class="tag">Cập nhật thủ công hàng tuần</span>
    </div>
    <div class="trn-mf-tiles">
      <div class="trn-mf-tile">
        <div class="lbl">Phân bố thị trường</div>
        <div class="v">${dash.phanbo ? dash.phanbo.ma50 : '—'}</div>
        <div class="lbl">${dash.phanbo ? dash.phanbo.pct : ''} · ${dash.phanbo ? dash.phanbo.ma200 : ''}</div>
      </div>
      <div class="trn-mf-tile">
        <div class="lbl">Pool breadth</div>
        <div class="v">${dash.pool ? dash.pool.total : '—'} mã</div>
        <div class="lbl">${dash.pool ? dash.pool.top.replace(/\n/g,' · ') : ''}</div>
      </div>
      <div class="trn-mf-tile">
        <div class="lbl">%mã&gt;MA50 (${lastDate})</div>
        <div class="v">${lastMa50 !== null ? lastMa50.toFixed(2) + '%' : '—'}</div>
        <div class="trn-mf-spark">${spark}</div>
      </div>
    </div>
    <div class="trn-mf-sectors">${sectorsTop}</div>
    ${dash.leader ? `<div class="trn-mf-leader">${dash.leader.msg1}${dash.leader.msg2 ? ' — ' + dash.leader.msg2 : ''}</div>` : ''}
    <div class="lbl" style="font-size:11px;color:var(--muted);margin-bottom:6px;">Mã đang có setup (Trigger/SEPA) — ưu tiên luyện Mẫu hình/Intraday:</div>
    <div class="trn-mf-watchlist">${watchBadges}</div>
  `;
}

// ---- Training — mockup giao diện (chưa nối dữ liệu thật) ----
const TRN_ITEMS = [
  { key:'sach',     label:'Tiến độ' },
  { key:'mauhinh',  label:'Mẫu hình' },
  { key:'intraday', label:'Intraday' },
  { key:'demo',     label:'Demo' }
];
let trnActiveKey = 'sach';

function trnGetProgress(){
  let p;
  try {
    const raw = localStorage.getItem('trnProgressMock');
    p = raw ? JSON.parse(raw) : { sach:0, mauhinh:5, intraday:4, demo:0 };
  } catch(e){ p = { sach:0, mauhinh:5, intraday:4, demo:0 }; }
  // "sach" (Tiến độ) và "mauhinh" (Mẫu hình) là điểm THẬT đọc từ sheet — ghi đè giá trị local nếu đã tải xong.
  if (tienDoCount !== null) p.sach = tienDoCount;
  if (mauHinhCount !== null) p.mauhinh = mauHinhCount;
  return p;
}
function trnSaveProgress(p){
  try { localStorage.setItem('trnProgressMock', JSON.stringify(p)); } catch(e){}
}

// ---- Tiến độ (trước đây "SÁCH") — điểm THẬT = số dòng đã log trong tab "Tiến độ", tối đa 10/10 ----
// Công thức tạm: 1 điểm / 1 dòng log hợp lệ, tối đa 10. Sheet hiện chưa có dữ liệu nên sẽ ra 0/10 —
// đúng thực tế (chưa bắt đầu ghi), không phải lỗi. Đổi công thức (vd theo cột "Đánh giá") khi có dữ liệu thật.
let tienDoCount = null, tienDoState = 'loading'; // null = chưa tải
async function loadTienDo(){
  try {
    const rows = await fetchCSVRaw(TIENDO_CSV);
    const headerIdx = rows.findIndex(r => (r[0]||'').trim() === 'Ngày');
    const data = headerIdx >= 0 ? rowsToObjects(rows, headerIdx) : [];
    const validRows = data.filter(r => Object.values(r).some(v => (v||'').trim()));
    tienDoCount = Math.min(10, validRows.length);
    tienDoState = 'ok';
  } catch(e){
    tienDoCount = 0;
    tienDoState = 'error';
  }
  renderTrnBars();
}

// ---- Form Tiến độ: Kỳ/Sách/Chương lấy theo dropdown từ "Mục lục sách", Năm học tự suy ra ----
let tdSachLoaiMap = {}; // { 'Nison – Nến Nhật': 'TA', 'Fisher – ...': 'FA' } — theo kỳ đang chọn
// Ánh xạ tên sách ở khối Kỳ học (cột Sách TA/Sách FA) sang đúng tên Cuốn ở khối mục lục chương,
// vì 2 khối trong "Mục lục sách" đặt tên theo 2 quy ước khác nhau cho cùng 1 cuốn.
// Thêm dòng mới vào đây mỗi khi bạn thêm 1 cuốn mới mà tên ở 2 khối không giống hệt nhau.
const SACH_TEN_KHOP = {
  'Nison – Nến Nhật': 'Mẫu hình nến nhật',
  'Fisher – Common Stocks and Uncommon Profits': 'CP thường lợi nhuận phi thường'
};
function tdOnKyChange(){
  const kyEl = document.getElementById('tdKyHoc');
  const namEl = document.getElementById('tdNamHoc');
  const sachEl = document.getElementById('tdSach');
  if (!kyEl || !sachEl) return;
  const kyLabel = kyEl.value;
  const row = mucLucKyData.find(r => r['Kỳ'] === kyLabel) || {};

  const yearMatch = (kyLabel||'').match(/\d{4}/);
  if (namEl) namEl.value = yearMatch ? yearMatch[0] : '';

  tdSachLoaiMap = {};
  const opts = [];
  if (row['Sách TA']){ opts.push(row['Sách TA']); tdSachLoaiMap[row['Sách TA']] = 'TA'; }
  if (row['Sách FA']){ opts.push(row['Sách FA']); tdSachLoaiMap[row['Sách FA']] = 'FA'; }
  if (sachEl.tagName === 'SELECT'){
    sachEl.innerHTML = opts.map((s,i) => `<option value="${s}" ${i===0?'selected':''}>${s}</option>`).join('')
      || `<option value="">(Kỳ này chưa có tên sách)</option>`;
    sachEl.onchange = tdOnSachChange;
  }
  tdOnSachChange();
}
function tdOnSachChange(){
  const sachEl = document.getElementById('tdSach');
  const wrap = document.getElementById('tdChuongWrap');
  if (!sachEl || !wrap) return;
  const sachName = (sachEl.value||'').trim();
  // Tên sách ở khối Kỳ học ("Sách TA"/"Sách FA", vd "Nison – Nến Nhật") được đặt theo tên tác giả,
  // còn tên Cuốn ở khối mục lục chương dùng đúng tên sách tiếng Việt (vd "Mẫu hình nến nhật").
  // Đây là 2 cách đặt tên hợp lệ cho cùng 1 cuốn — khớp bằng bảng ánh xạ, KHÔNG bắt sửa lại Sheet.
  const cuonThat = SACH_TEN_KHOP[sachName] || sachName;
  const chapters = mucLucChuongData.filter(r => (r['Cuốn']||'').trim() === cuonThat);
  if (chapters.length){
    // Ghép Chương + Tiêu đề thành 1 giá trị duy nhất — vì nhiều dòng (vd Phần I/II/III của sách FA)
    // dùng chung 1 giá trị "Chương" cho nhiều mục con khác nhau ở cột Tiêu đề.
    const opts = chapters
      .filter(r => (r['Tiêu đề']||'').trim() && (r['Tiêu đề']||'').trim() !== sachName) // bỏ dòng lỗi Tiêu đề trùng tên Cuốn
      .map((r,i) => {
        const chuong = (r['Chương']||'').trim().replace(/:\s*$/,''); // bỏ dấu ":" cuối, vd "PHẦN II:" -> "PHẦN II"
        const tieuDe = (r['Tiêu đề']||'').trim();
        const composite = chuong && tieuDe ? `${chuong} - ${tieuDe}` : (tieuDe || chuong);
        return `<option value="${composite}" ${i===0?'selected':''}>${composite}</option>`;
      }).join('');
    wrap.innerHTML = `<select id="tdChuong">${opts}</select>`;
  } else {
    // Chưa cataloged trong "Mục lục sách" — gõ tay
    wrap.innerHTML = `<input type="text" id="tdChuong" placeholder="Chương/Phần (chưa có trong mục lục, gõ tay)">`;
  }
}

// ---- Ghi 1 dòng tiến độ ngay trong app — Apps Script RIÊNG, gắn thẳng vào file Trading journal ----
// (tách biệt với APPS_SCRIPT_URL/PRICE_UPDATE_URL ở trên — những cái đó ghi vào Trading_record, file khác)
const TRJ_WRITE_URL  = 'https://script.google.com/macros/s/AKfycbyMpQ5dYtOrJaIJNm7QT0sLFzmBoiaLDxLIk5hn3_Okb1bTfu7Yzi3t_MQLiH-umRkxOg/exec';
const TRJ_SECRET_KEY = 'tung-tkb-2026'; // phải khớp đúng SECRET_KEY trong Apps Script — sửa lại nếu bạn đổi khác

function tienDoSaveEntry(){
  const ngay = document.getElementById('tdNgay').value || '';
  const namHoc = document.getElementById('tdNamHoc').value || '';
  const kyHoc = document.getElementById('tdKyHoc').value || '';
  const sach = document.getElementById('tdSach').value || '';
  const chuong = document.getElementById('tdChuong').value || '';
  const ghiChu = document.getElementById('tdGhiChu').value || '';
  const phanBien = document.getElementById('tdPhanBien').value || '';
  const ketLuan = document.getElementById('tdKetLuan').value || '';
  const danhGia = document.getElementById('tdDanhGia').value || '';
  const noteEl = document.getElementById('tdSaveNote');
  const btn = document.getElementById('tdSaveBtn');

  if (!ngay || !sach || !chuong){
    noteEl.style.color = 'var(--danger)';
    noteEl.textContent = 'Thiếu Ngày / Sách đang đọc / Chương-Phần.';
    return;
  }

  btn.disabled = true;
  noteEl.style.color = 'var(--muted)';
  noteEl.textContent = 'Đang lưu...';

  jsonpRequest(TRJ_WRITE_URL, {
    key: TRJ_SECRET_KEY,
    action: 'addTienDo',
    ngay: ngay, namHoc: namHoc, kyHoc: kyHoc, sach: sach, chuong: chuong,
    ghiChu: ghiChu, phanBien: phanBien, ketLuan: ketLuan, danhGia: danhGia
  }, function(err, data){
    btn.disabled = false;
    if (err || !data || !data.success){
      noteEl.style.color = 'var(--danger)';
      noteEl.textContent = 'Lỗi: ' + (err ? err.message : ((data && data.error) || 'không rõ — kiểm tra lại key/deploy.'));
      return;
    }
    noteEl.style.color = 'var(--moss)';
    noteEl.textContent = 'Đã lưu dòng ' + data.row + '.';
    document.getElementById('tdChuong').value = '';
    document.getElementById('tdGhiChu').value = '';
    document.getElementById('tdPhanBien').value = '';
    document.getElementById('tdKetLuan').value = '';
    document.getElementById('tdDanhGia').value = '';
    loadTienDo();
  });
}

// ---- Mẫu hình — cùng công thức: 1 điểm / 1 dòng log trong tab "Mẫu hình biểu đồ", tối đa 10/10 ----
let mauHinhCount = null, mauHinhState = 'loading';
async function loadMauHinh(){
  try {
    const rows = await fetchCSVRaw(MAUHINH_CSV);
    const headerIdx = rows.findIndex(r => (r[0]||'').trim() === 'Ngày');
    const data = headerIdx >= 0 ? rowsToObjects(rows, headerIdx) : [];
    const validRows = data.filter(r => Object.values(r).some(v => (v||'').trim()));
    mauHinhCount = Math.min(10, validRows.length);
    mauHinhState = 'ok';
  } catch(e){
    mauHinhCount = 0;
    mauHinhState = 'error';
  }
  renderTrnBars();
}

function renderTrnBars(){
  const wrap = document.getElementById('trn-bars');
  if (!wrap) return;
  const p = trnGetProgress();
  const gateOk = TRN_ITEMS.filter(it=>it.key!=='demo').every(it => (p[it.key]||0) >= 5);
  wrap.innerHTML = TRN_ITEMS.map(it => {
    const v = p[it.key] || 0;
    const locked = (it.key === 'demo' && !gateOk);
    return `
      <div class="trn-bar-row ${locked?'locked':''}">
        <div class="trn-bar-head">
          <span class="lbl">${it.label}${locked?' 🔒':''}</span>
          <span class="val">${v}/10</span>
        </div>
        <div class="trn-bar-track"><div class="trn-bar-fill" style="width:${v*10}%;"></div></div>
      </div>`;
  }).join('');
  const gateEl = document.getElementById('trn-gate');
  gateEl.classList.toggle('ok', gateOk);
  gateEl.textContent = gateOk ? 'Điều kiện mở Demo đã đạt (cả 4 chỉ số ≥ 5/10)' : 'Điều kiện mở Demo: cả 4 chỉ số ≥ 5/10';
  renderTrnDetail();
}

function selectTrnTab(key){
  document.querySelectorAll('#trn-subtabs .subj-tab').forEach(b => b.classList.toggle('active', b.dataset.trnkey === key));
  const barsEl = document.getElementById('trn-bars');
  const gateEl = document.getElementById('trn-gate');
  const detailEl = document.getElementById('trn-detail');
  const mucLucEl = document.getElementById('trn-mucluc');
  if (key === 'muclucsach'){
    if (barsEl) barsEl.style.display = 'none';
    if (gateEl) gateEl.style.display = 'none';
    if (detailEl) detailEl.style.display = 'none';
    if (mucLucEl) mucLucEl.style.display = '';
    loadMucLucSach();
    return;
  }
  if (barsEl) barsEl.style.display = '';
  if (gateEl) gateEl.style.display = '';
  if (detailEl) detailEl.style.display = '';
  if (mucLucEl) mucLucEl.style.display = 'none';
  trnActiveKey = key;
  renderTrnDetail();
}

// ---- Ghi lệnh Demo (tab Training → "Demo") — ghi vào tab "Demo trading" của Trading journal ----
// Cùng mẫu bảng + cùng thẻ bối cảnh với Execution (tiền thật). Demo KHÔNG bị giới hạn bởi đèn thị trường:
// bối cảnh chỉ được chụp lại để sau này đo hệ có edge ở mọi pha thị trường. Khoá Demo ở tiến độ chỉ hiện nhắc, không chặn ghi.
// Apps Script: Trading journal (TRJ_WRITE_URL), action addDemoTrade + getTradeContext.
let dmLoai = 'Mua';
let dmChk = { w: null, m: null, e: null };
let dmEmo = null;

function dmToday(){
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function renderDemoRec(el, locked){
  el.innerHTML = `
    <h4>Demo</h4>
    ${locked ? '<div class="trn-locked-msg">🔒 Demo đang khoá theo tiến độ (cần Tiến độ/Mẫu hình/Intraday đều ≥ 5/10). Chỉ là nhắc — vẫn ghi được lệnh demo.</div>' : ''}
    <div class="trn-note">Ghi vào tab "Demo trading" (Trading journal), cùng mẫu với In-out. Demo không bị chặn bởi đèn thị trường — bối cảnh chỉ để đo sau này.</div>
    <div class="exec-form-card" style="margin-top:14px;">
      <h3>+ Lệnh demo</h3>
      <div class="exec-toggle-row">
        <button class="exec-toggle-btn on" id="dmToggleMua" onclick="dmSetLoai('Mua')">Mua</button>
        <button class="exec-toggle-btn" id="dmToggleBan" onclick="dmSetLoai('Bán')">Bán</button>
      </div>
      <div class="exec-form-row">
        <div class="exec-form-field"><label>Ngày thực hiện</label><input type="date" id="dmNgay" value="${dmToday()}"></div>
        <div class="exec-form-field"><label>Mã CP</label><input type="text" id="dmMa" placeholder="VD: SSI" style="text-transform:uppercase;" oninput="bctxSchedule('dm')"></div>
      </div>

      <div class="bctx-card" id="dmBctx" style="display:none;"></div>

      <div id="dmChkBlock">
        <div class="exec-chk-row">
          <div class="exec-chk-label">W trend thuận?</div>
          <div class="exec-chk-btns">
            <button class="exec-chk-btn yes" data-dq="w" data-dv="Có" onclick="dmSetChk('w','Có')">Có</button>
            <button class="exec-chk-btn no" data-dq="w" data-dv="Không" onclick="dmSetChk('w','Không')">Không</button>
          </div>
        </div>
        <div class="exec-chk-row">
          <div class="exec-chk-label">D1 MACD crossover + volume xác nhận?</div>
          <div class="exec-chk-btns">
            <button class="exec-chk-btn yes" data-dq="m" data-dv="Có" onclick="dmSetChk('m','Có')">Có</button>
            <button class="exec-chk-btn no" data-dq="m" data-dv="Không" onclick="dmSetChk('m','Không')">Không</button>
          </div>
        </div>
        <div class="exec-chk-row">
          <div class="exec-chk-label">Entry đúng vùng hỗ trợ?</div>
          <div class="exec-chk-btns">
            <button class="exec-chk-btn yes" data-dq="e" data-dv="Có" onclick="dmSetChk('e','Có')">Có</button>
            <button class="exec-chk-btn no" data-dq="e" data-dv="Không" onclick="dmSetChk('e','Không')">Không</button>
          </div>
        </div>
      </div>

      <div class="exec-form-row">
        <div class="exec-form-field"><label id="dmGiaLabel">Giá vào (nghìn đ)</label><input type="number" id="dmGia" step="0.01" placeholder="28.50"></div>
        <div class="exec-form-field"><label>Khối lượng</label><input type="number" id="dmSL" step="1" placeholder="1000"></div>
      </div>

      <div class="exec-emoji-row">
        ${['Tự tin','Bình tĩnh','Lo lắng','FOMO','Hối tiếc'].map(v => `<button class="exec-emoji-btn" data-dv="${v}" onclick="dmSetEmo('${v}')">${v}</button>`).join('')}
      </div>
      <div class="exec-form-row">
        <div class="exec-form-field" style="flex:2;"><label>Note (tuỳ chọn)</label><input type="text" id="dmNote" placeholder="Ghi chú nhanh..."></div>
      </div>

      <button class="exec-btn-save" id="dmSaveBtn" onclick="dmSaveOrder()">Lưu lệnh demo</button>
      <div class="exec-save-note" id="dmSaveNote"></div>
    </div>`;
  // vẽ lại thì áp lại trạng thái đang chọn
  dmSetLoai(dmLoai);
  ['w','m','e'].forEach(q => { if (dmChk[q]) dmSetChk(q, dmChk[q]); });
  if (dmEmo) dmSetEmo(dmEmo);
}

function dmSetLoai(v){
  dmLoai = v;
  const mua = document.getElementById('dmToggleMua'); if (!mua) return;
  mua.classList.toggle('on', v === 'Mua');
  document.getElementById('dmToggleBan').classList.toggle('on', v === 'Bán');
  document.getElementById('dmChkBlock').style.display = (v === 'Mua') ? '' : 'none';
  document.getElementById('dmGiaLabel').textContent = (v === 'Bán') ? 'Giá bán (nghìn đ)' : 'Giá vào (nghìn đ)';
  bctxRefresh('dm');
}

function dmSetChk(q, v){
  dmChk[q] = v;
  document.querySelectorAll('#dmChkBlock .exec-chk-btn[data-dq="' + q + '"]').forEach(b => b.classList.toggle('on', b.dataset.dv === v));
}

function dmSetEmo(v){
  dmEmo = v;
  document.querySelectorAll('#trn-detail .exec-emoji-btn').forEach(b => b.classList.toggle('on', b.dataset.dv === v));
}

function dmSaveOrder(){
  const ma = (document.getElementById('dmMa').value || '').trim().toUpperCase();
  const gia = parseFloat(document.getElementById('dmGia').value) || 0;
  const sl = parseFloat(document.getElementById('dmSL').value) || 0;
  const noteEl = document.getElementById('dmSaveNote');
  const btn = document.getElementById('dmSaveBtn');
  const err = m => { noteEl.style.color = 'var(--danger)'; noteEl.textContent = m; };
  if (!ma) return err('Thiếu Mã CP.');
  if (!gia || !sl) return err('Thiếu Giá / Khối lượng.');
  if (dmLoai === 'Mua' && (dmChk.w === null || dmChk.m === null || dmChk.e === null)) return err('Trả lời đủ 3 câu checklist trước khi lưu.');

  btn.disabled = true;
  noteEl.style.color = 'var(--muted)';
  noteEl.textContent = 'Đang lưu...';
  const ex = bctxExtra('dm');
  jsonpRequest(TRJ_WRITE_URL, {
    key: TRJ_SECRET_KEY,
    action: 'addDemoTrade',
    loaiTaiSan: 'CP',
    ma: ma,
    loaiGiaoDich: dmLoai,
    ngay: document.getElementById('dmNgay').value || '',
    soLuong: sl,
    gia: gia * 1000,
    phi: FEE_BROKER,
    thue: (dmLoai === 'Bán') ? TAX_BAN_CP : 0,
    clWtrend: dmLoai === 'Mua' ? dmChk.w : '',
    clMacdVol: dmLoai === 'Mua' ? dmChk.m : '',
    clEntry: dmLoai === 'Mua' ? dmChk.e : '',
    camXuc: dmEmo || '',
    note: document.getElementById('dmNote').value || '',
    nguonTien: 'Demo',
    nguonMa: ex.nguonMa,
    lyDoThoat: ex.lyDoThoat
  }, function(e, data){
    btn.disabled = false;
    if (e || !data || !data.success){
      return err('Lỗi: ' + (e ? e.message : (data && data.error) || 'không rõ — kiểm tra lại key/deploy Trading journal.'));
    }
    noteEl.style.color = 'var(--moss)';
    noteEl.textContent = 'Đã lưu dòng ' + data.row + ' vào Demo trading.' + bctxSaveWarn(data);
    ['dmMa','dmGia','dmSL','dmNote'].forEach(id => { document.getElementById(id).value = ''; });
    dmChk = { w: null, m: null, e: null }; dmEmo = null;
    document.querySelectorAll('#trn-detail .exec-chk-btn, #trn-detail .exec-emoji-btn').forEach(b => b.classList.remove('on'));
    bctxRefresh('dm');
  });
}

function renderTrnDetail(){
  const el = document.getElementById('trn-detail');
  if (!el) return;
  const p = trnGetProgress();
  const it = TRN_ITEMS.find(x=>x.key===trnActiveKey);
  const gateOk = TRN_ITEMS.filter(x=>x.key!=='demo').every(x => (p[x.key]||0) >= 5);
  if (it.key === 'demo'){ renderDemoRec(el, !gateOk); return; }   // tab Demo = form ghi lệnh demo (khoá chỉ là nhắc, không chặn ghi)
  const v = p[it.key] || 0;

  if (it.key === 'sach'){
    const errNote = tienDoState === 'error' ? `<div class="trn-note" style="color:var(--rose,#c0392b);">Không tải được tab "Tiến độ" — đang hiện 0/10 tạm thời.</div>` : '';
    const today = new Date().toISOString().slice(0,10);

    let kyFieldHtml, sachFieldHtml;
    if (mucLucState === 'loading'){
      kyFieldHtml = `<input type="text" id="tdKyHoc" placeholder="Đang tải danh mục...">`;
      sachFieldHtml = `<input type="text" id="tdSach" placeholder="Đang tải danh mục...">`;
    } else if (mucLucState === 'error' || !mucLucKyData.length){
      kyFieldHtml = `<input type="text" id="tdKyHoc" placeholder="HK2 2026">`;
      sachFieldHtml = `<input type="text" id="tdSach" placeholder="Nison – Nến Nhật">`;
    } else {
      const kyOptions = mucLucKyData.map((r,i) => `<option value="${r['Kỳ']}" ${i===0?'selected':''}>${r['Kỳ']}</option>`).join('');
      kyFieldHtml = `<select id="tdKyHoc" onchange="tdOnKyChange()">${kyOptions}</select>`;
      sachFieldHtml = `<select id="tdSach"></select>`; // điền bằng tdOnKyChange() ngay sau khi render
    }

    el.innerHTML = `
      <h4>${it.label}</h4>
      <div class="trn-counter-row"><span class="num">${v}/10</span></div>
      <div class="trn-note">Điểm thật — đếm số dòng đã ghi trong tab "Tiến độ" (tối đa 10).</div>
      ${errNote}

      <div class="exec-form-card" style="margin-top:14px;">
        <h3>+ Ghi tiến độ đọc sách</h3>
        <div class="exec-form-row">
          <div class="exec-form-field"><label>Ngày</label><input type="date" id="tdNgay" value="${today}"></div>
          <div class="exec-form-field"><label>Năm học</label><input type="text" id="tdNamHoc" readonly></div>
          <div class="exec-form-field"><label>Kỳ học</label>${kyFieldHtml}</div>
        </div>
        <div class="exec-form-row">
          <div class="exec-form-field" style="flex:2;"><label>Sách đang đọc</label>${sachFieldHtml}</div>
          <div class="exec-form-field" style="flex:2;"><label>Chương/Phần</label><div id="tdChuongWrap"><input type="text" id="tdChuong" placeholder="Chương 1"></div></div>
        </div>
        <div class="exec-form-row">
          <div class="exec-form-field" style="flex:1;"><label>Tự ghi chú</label><textarea id="tdGhiChu" rows="2" placeholder="Ý chính rút ra..."></textarea></div>
        </div>
        <div class="exec-form-row">
          <div class="exec-form-field" style="flex:1;"><label>Phản biện AI</label><textarea id="tdPhanBien" rows="2" placeholder="Hỏi Claude phản biện, dán lại tóm tắt..."></textarea></div>
        </div>
        <div class="exec-form-row">
          <div class="exec-form-field" style="flex:2;"><label>Kết luận</label><input type="text" id="tdKetLuan" placeholder="Áp dụng được gì..."></div>
          <div class="exec-form-field"><label>Đánh giá (1-10)</label><input type="number" id="tdDanhGia" min="1" max="10" step="1" placeholder="8"></div>
        </div>
        <button class="exec-btn-save" id="tdSaveBtn" onclick="tienDoSaveEntry()">Lưu dòng tiến độ</button>
        <div class="exec-save-note" id="tdSaveNote"></div>
      </div>
    `;
    if (mucLucState === 'ok' && mucLucKyData.length) tdOnKyChange();
    return;
  }

  if (it.key === 'mauhinh'){
    const errNote = mauHinhState === 'error' ? `<div class="trn-note" style="color:var(--rose,#c0392b);">Không tải được tab "Mẫu hình biểu đồ" — đang hiện 0/10 tạm thời.</div>` : '';
    el.innerHTML = `
      <h4>${it.label}</h4>
      <div class="trn-counter-row"><span class="num">${v}/10</span></div>
      <div class="trn-note">Điểm thật — đếm số dòng đã ghi trong tab "Mẫu hình biểu đồ" (tối đa 10). Ghi thêm dòng mới trực tiếp trong sheet lúc này — form ngay trong app sẽ làm sau, theo đúng thứ tự bạn chọn (Tiến độ trước).</div>
      ${errNote}
    `;
    return;
  }
  el.innerHTML = `
    <h4>${it.label}</h4>
    <div class="trn-counter-row">
      <button onclick="trnAdjust(-1)" ${v<=0?'disabled':''}>−</button>
      <span class="num">${v}/10</span>
      <button onclick="trnAdjust(1)" ${v>=10?'disabled':''}>+</button>
    </div>
    <div class="trn-note">Mockup — tăng/giảm tạm lưu trên thiết bị này. Chưa có dữ liệu thật cho mục này.</div>
  `;
}

function trnAdjust(delta){
  const p = trnGetProgress();
  p[trnActiveKey] = Math.max(0, Math.min(10, (p[trnActiveKey]||0) + delta));
  trnSaveProgress(p);
  renderTrnBars();
}

document.addEventListener('DOMContentLoaded', renderTrnBars);
document.addEventListener('DOMContentLoaded', loadMF);
document.addEventListener('DOMContentLoaded', loadTienDo);
document.addEventListener('DOMContentLoaded', loadMauHinh);
document.addEventListener('DOMContentLoaded', loadMucLucSach);

// ---- Mục lục sách: 1 sheet, 2 khối cạnh nhau ----
// Khối trái (cột A-F, header ở dòng 2): Loại hình/Cuốn/Chương/Tiêu đề/Độ khó/Tuần
// Khối phải (cột I-O, header ở dòng 1): Kỳ/Sách TA/Mẫu hình/Intraday/Demo/Sách FA/Tiêu chuẩn FA
function subTableFromCols(rows, headerRowIdx, colStart, colCount){
  const header = (rows[headerRowIdx]||[]).slice(colStart, colStart+colCount).map(h=>(h||'').trim());
  const data = [];
  for (let i = headerRowIdx+1; i < rows.length; i++){
    const slice = (rows[i]||[]).slice(colStart, colStart+colCount);
    if (slice.every(c => !c || !c.trim())) break; // dừng ở dòng trống đầu tiên trong vùng cột này
    const obj = {};
    header.forEach((h,idx) => obj[h] = (slice[idx]||'').trim());
    data.push(obj);
  }
  return data;
}

let mucLucLoaded = false;
let mucLucKyData = [], mucLucChuongData = [], mucLucState = 'loading'; // dùng chung cho tab Mục lục sách + dropdown form Tiến độ
async function loadMucLucSach(){
  if (mucLucLoaded) return;
  mucLucLoaded = true;
  try {
    const rows = await fetchCSVRaw(MUCLUC_SHEET_CSV);
    mucLucKyData     = subTableFromCols(rows, 0, 8, 7); // I:O
    mucLucChuongData = subTableFromCols(rows, 1, 0, 6); // A:F
    mucLucState = 'ok';
    if (document.getElementById('trn-mucluc-ky')) renderMucLucKy(mucLucKyData);
    if (document.getElementById('trn-mucluc-chuong')) renderMucLucChuong(mucLucChuongData);
  } catch(e){
    mucLucState = 'error';
    const msg = `<div class="why">Không tải được tab "Mục lục sách": ${e.message}</div>`;
    if (document.getElementById('trn-mucluc-ky')) document.getElementById('trn-mucluc-ky').innerHTML = `<div class="trn-mf-head"><h4>Lịch học từng kỳ — Yêu cầu cần đạt</h4></div>${msg}`;
    if (document.getElementById('trn-mucluc-chuong')) document.getElementById('trn-mucluc-chuong').innerHTML = `<div class="trn-mf-head"><h4>Mục lục sách — chi tiết từng chương</h4></div>${msg}`;
  }
  // Mục lục sách tải xong rồi mà đang đứng ở tab Tiến độ thì vẽ lại form để có dropdown thật
  if (trnActiveKey === 'sach') renderTrnDetail();
}

function renderMucLucKy(rows){
  const el = document.getElementById('trn-mucluc-ky');
  if (!rows.length){
    el.innerHTML = `<div class="trn-mf-head"><h4>Lịch học từng kỳ — Yêu cầu cần đạt</h4></div><div class="why">Chưa có dữ liệu.</div>`;
    return;
  }
  const body = rows.map(r => `
    <tr>
      <td><b>${r['Kỳ']||''}</b></td>
      <td>${r['Sách TA']||''}</td>
      <td>${r['Mẫu hình']||''}</td>
      <td>${r['Intraday']||''}</td>
      <td>${r['Demo']||''}</td>
      <td>${r['Sách FA']||''}</td>
      <td style="min-width:260px;">${r['Tiêu chuẩn FA']||''}</td>
    </tr>`).join('');
  el.innerHTML = `
    <div class="trn-mf-head"><h4>Lịch học từng kỳ — Yêu cầu cần đạt</h4></div>
    <div class="tkb-scroll"><table class="tkb-table">
      <thead><tr><th>Kỳ</th><th>Sách TA</th><th>Mẫu hình</th><th>Intraday</th><th>Demo</th><th>Sách FA</th><th>Tiêu chuẩn FA (YCCĐ)</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
}

function renderMucLucChuong(rows){
  const el = document.getElementById('trn-mucluc-chuong');
  if (!rows.length){
    el.innerHTML = `<div class="trn-mf-head"><h4>Mục lục sách — chi tiết từng chương</h4></div><div class="why">Chưa có dữ liệu.</div>`;
    return;
  }
  const body = rows.map(r => `
    <tr>
      <td>${r['Loại hình']||''}</td>
      <td>${r['Cuốn']||''}</td>
      <td>${r['Chương']||''}</td>
      <td>${r['Tiêu đề']||''}</td>
      <td>${r['Tuần']||''}</td>
      <td>${r['Năm']||''}</td>
      <td>${r['Học kỳ']||''}</td>
    </tr>`).join('');
  el.innerHTML = `
    <div class="trn-mf-head"><h4>Mục lục sách — chi tiết từng chương</h4></div>
    <div class="tkb-scroll"><table class="tkb-table">
      <thead><tr><th>Loại hình</th><th>Cuốn</th><th>Chương</th><th>Tiêu đề</th><th>Tuần</th><th>Năm</th><th>Học kỳ</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
}

