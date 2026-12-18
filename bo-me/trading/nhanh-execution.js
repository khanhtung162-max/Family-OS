// [module] trading/nhanh-execution.js — Trading › Chế độ Nhanh, loadTrading() (tải dữ liệu Trading), cập nhật giá, nạp/rút Ipower, Execution (vị thế CP / Quỹ mở).
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 2517–3100. Không đổi nội dung.
// ---- Chế độ Nhanh — form nhập lệnh tối giản cho mobile ----
let nhAsset = 'CP';
let nhLoai = 'Mua';
let nhChk = { w: null, m: null, e: null };
let nhPrevTabKey = 'training';

function toggleNhanhMode(){
  const main = document.querySelector('#trd-content .trd-main');
  const isOn = document.getElementById('trd-panel-nhanh').classList.contains('active');
  if (isOn){
    document.getElementById('trd-panel-nhanh').classList.remove('active');
    selectTrdTab(nhPrevTabKey);
    document.getElementById('trdNhanhToggleBtn').innerHTML = '<span class="ic">📱</span>Chế độ Nhanh';
  } else {
    const activeTab = document.querySelector('#trd-subtabs .trd-nav-item.active');
    nhPrevTabKey = activeTab ? activeTab.dataset.trdkey : 'training';
    main.classList.remove('trd-mode-tong');
    document.getElementById('trdModeToggleBtn').innerHTML = '<span class="ic">⊞</span>Chế độ Tổng hợp';
    document.querySelectorAll('.trd-subpanel').forEach(p => p.classList.remove('active'));
    document.getElementById('trd-panel-nhanh').classList.add('active');
    document.getElementById('trdNhanhToggleBtn').innerHTML = '<span class="ic">✕</span>Thoát Nhanh';
    const moneyBox = document.getElementById('trd-money-widgets');
    if (moneyBox) moneyBox.style.display = 'none';
    nhanhRenderIpower();
    nhanhRenderRecent();
    const dEl = document.getElementById('nhNgay');
    if (dEl && !dEl.value) dEl.value = new Date().toISOString().slice(0,10);
  }
}

function nhanhSetAsset(v){
  nhAsset = v;
  document.getElementById('nhAssetCP').classList.toggle('on', v === 'CP');
  document.getElementById('nhAssetCCQ').classList.toggle('on', v === 'CCQ');
  document.getElementById('nhToggleYCp').style.display = (v === 'CP') ? '' : 'none';
  document.getElementById('nhLoaiHinhRow').style.display = (v === 'CCQ' && nhLoai !== 'Yield tiền') ? '' : 'none';
  document.getElementById('nhGiaLabel').textContent = (v === 'CP') ? 'Giá (nghìn đ)' : 'Giá NAV';
  if (v === 'CCQ' && nhLoai === 'Yield CP') nhanhSetLoai('Mua');
  else nhanhSetLoai(nhLoai);
}

function nhanhSetLoai(v){
  nhLoai = v;
  const isYield = (v === 'Yield tiền' || v === 'Yield CP');
  document.getElementById('nhToggleMua').classList.toggle('on', v === 'Mua');
  document.getElementById('nhToggleBan').classList.toggle('on', v === 'Bán');
  document.getElementById('nhToggleYTien').classList.toggle('on', v === 'Yield tiền');
  document.getElementById('nhToggleYCp').classList.toggle('on', v === 'Yield CP');
  document.getElementById('nhChkBlock').style.display = (nhAsset === 'CP' && v === 'Mua') ? '' : 'none';
  document.getElementById('nhTradeRow').style.display = isYield ? 'none' : '';
  document.getElementById('nhYieldRow').style.display = isYield ? '' : 'none';
  document.getElementById('nhPhiBanRow').style.display = (nhAsset === 'CCQ' && v === 'Bán') ? '' : 'none';
  document.getElementById('nhLoaiHinhRow').style.display = (nhAsset === 'CCQ' && v !== 'Yield tiền') ? '' : 'none';
  nhanhUpdatePreview();
  bctxRefresh('nh');
}

function nhanhSetChk(k){
  nhChk[k] = !nhChk[k] ? true : null;
  document.querySelectorAll('.nh-chk-btn').forEach(b=>{
    b.classList.toggle('on', !!nhChk[b.dataset.k]);
  });
}

function nhanhUpdatePreview(){
  const gia = parseFloat(document.getElementById('nhGia').value) || 0;
  const sl  = parseFloat(document.getElementById('nhSL').value) || 0;
  const phiBan = (parseFloat(document.getElementById('nhPhiBan').value) || 0) / 100;
  const el = document.getElementById('nhPreview');
  if (!gia || !sl){ el.textContent = '—'; return; }
  let tien;
  if (nhAsset === 'CP'){
    tien = gia * 1000 * sl;
  } else {
    tien = gia * sl * (nhLoai === 'Bán' ? (1 - phiBan) : 1);
  }
  el.textContent = 'Giá trị: ' + Math.round(tien).toLocaleString('vi-VN') + ' đ';
}

function nhanhRenderIpower(){
  const el = document.getElementById('trdNhanhIpower');
  if (!el) return;
  if (!IPOWER || !IPOWER.length){ el.textContent = 'Chưa có dữ liệu Ipower.'; return; }
  const last = IPOWER[IPOWER.length - 1] || {};
  const soDu = parseVNNumber(last['Số dư lũy kế']) || 0;
  el.innerHTML = 'Số dư Ipower: <b>' + soDu.toLocaleString('vi-VN') + ' đ</b>';
}

function nhanhRenderRecent(){
  const el = document.getElementById('nhRecentList');
  if (!el) return;
  if (!INOUT || !INOUT.length){ el.innerHTML = '<div class="why">Chưa có dữ liệu.</div>'; return; }
  const rows = INOUT.filter(r => r['Mã']).slice(-5).reverse();
  if (!rows.length){ el.innerHTML = '<div class="why">Chưa có giao dịch.</div>'; return; }
  el.innerHTML = rows.map(r => `
    <div class="trd-nhanh-recent-item">
      <span class="ma">${r['Mã']}</span>
      <span class="tag">${r['Loại giao dịch'] || ''}</span>
      <span>${r['Ngày'] || ''}</span>
    </div>
  `).join('');
}

function nhanhSaveOrder(){
  const ma = (document.getElementById('nhMa').value || '').trim().toUpperCase();
  const isYield = (nhLoai === 'Yield tiền' || nhLoai === 'Yield CP');
  const gia = parseFloat(document.getElementById('nhGia').value) || 0;
  const sl  = parseFloat(document.getElementById('nhSL').value) || 0;
  const tiLeYield = (parseFloat(document.getElementById('nhTiLeYield').value) || 0) / 100;
  const phiBan = (parseFloat(document.getElementById('nhPhiBan').value) || 0) / 100;
  const ngay = document.getElementById('nhNgay').value || '';
  const loaiHinh = document.getElementById('nhLoaiHinh') ? document.getElementById('nhLoaiHinh').value : 'ETF';
  const noteEl = document.getElementById('nhSaveNote');
  const btn = document.getElementById('nhSaveBtn');

  if (!ma){ noteEl.style.color = 'var(--danger)'; noteEl.textContent = 'Thiếu Mã.'; return; }
  if (isYield && !tiLeYield){ noteEl.style.color = 'var(--danger)'; noteEl.textContent = 'Thiếu Tỉ lệ cổ tức.'; return; }
  if (!isYield && (!gia || !sl)){ noteEl.style.color = 'var(--danger)'; noteEl.textContent = 'Thiếu Giá / Khối lượng.'; return; }
  if (nhAsset === 'CP' && nhLoai === 'Mua' && (nhChk.w === null || nhChk.m === null || nhChk.e === null)){
    noteEl.style.color = 'var(--danger)'; noteEl.textContent = 'Trả lời đủ 3 câu checklist trước khi lưu.'; return;
  }

  btn.disabled = true;
  noteEl.style.color = 'var(--muted)';
  noteEl.textContent = 'Đang lưu...';

  const params = (nhAsset === 'CP') ? {
    key: TRADING_SECRET_KEY,
    action: 'addTrade',
    loaiTaiSan: 'CP',
    ma: ma,
    loaiGiaoDich: nhLoai,
    ngay: ngay,
    soLuong: sl,
    gia: gia * 1000,
    phi: FEE_BROKER,
    thue: (nhLoai === 'Bán') ? TAX_BAN_CP : (nhLoai === 'Yield tiền' ? TAX_YIELD_TIEN : 0),
    tiLeYield: tiLeYield,
    clWtrend: nhLoai === 'Mua' ? nhChk.w : '',
    clMacdVol: nhLoai === 'Mua' ? nhChk.m : '',
    clEntry: nhLoai === 'Mua' ? nhChk.e : '',
    camXuc: '',
    note: '',
    nguonTien: 'Ipower',
    nguonMa: bctxExtra('nh').nguonMa,
    lyDoThoat: bctxExtra('nh').lyDoThoat
  } : {
    key: TRADING_SECRET_KEY,
    action: 'addTrade',
    loaiTaiSan: loaiHinh,
    ma: ma,
    loaiGiaoDich: nhLoai,
    ngay: ngay,
    soLuong: sl,
    gia: gia,
    phi: (nhLoai === 'Bán') ? phiBan : 0,
    thue: 0,
    tiLeYield: tiLeYield,
    clWtrend: '',
    clMacdVol: '',
    clEntry: '',
    camXuc: '',
    note: '',
    nguonTien: 'Ipower'
  };

  jsonpRequest(TRADING_ADDTRADE_URL, params, function(err, data){
    btn.disabled = false;
    if (err || !data || !data.success){
      noteEl.style.color = 'var(--danger)';
      noteEl.textContent = 'Lỗi: ' + (err ? err.message : (data && data.error) || 'không rõ');
      return;
    }
    noteEl.style.color = 'var(--moss)';
    noteEl.textContent = 'Đã lưu dòng ' + data.row + (data.ipowerRow ? ' + tự nối Ipower dòng ' + data.ipowerRow : '') + '.' + bctxSaveWarn(data);
    document.getElementById('nhMa').value = '';
    document.getElementById('nhGia').value = '';
    document.getElementById('nhSL').value = '';
    document.getElementById('nhTiLeYield').value = '';
    nhChk = { w: null, m: null, e: null };
    document.querySelectorAll('.nh-chk-btn').forEach(b=>b.classList.remove('on'));
    nhanhUpdatePreview();
    bctxRefresh('nh');
    if (typeof loadTrading === 'function') loadTrading().then(()=>{ nhanhRenderIpower(); nhanhRenderRecent(); }).catch(()=>{});
  });
}

async function loadTrading(){
  const hasTradingTab = (EXTRA_TABS_BY_NHA[currentNha] || []).some(t => t.key === 'trading');
  const csvSet = TRADING_CSV_BY_NHA[currentNha];
  if (!hasTradingTab || !csvSet) return;

  const content = document.getElementById('trd-content');
  try {
    const [onhandRaw, dmqRaw, inoutRows, ipowerRows, navRows, ccqRaw] = await Promise.all([
      fetchCSVRaw(csvSet.onhand),
      fetchCSVRaw(csvSet.danhMucQuy),
      fetchCSV(csvSet.inout),
      fetchCSV(csvSet.ipower),
      csvSet.navDaily ? fetchCSV(csvSet.navDaily).catch(() => []) : Promise.resolve([]),
      csvSet.ccq ? fetchCSVRaw(csvSet.ccq).catch(() => []) : Promise.resolve([])
    ]);
    CCQ_LOTS = cqParseLots(ccqRaw);
    NAVDAILY = navRows || [];

    // Onhand: dòng 0 là banner gộp ô ("On-hand stock" + 3 số tổng), header thật ở dòng 1
    // Col F=5: Tổng vốn, G=6: Lãi/lỗ trên giá, H=7: Lãi/lỗ tất toán, I=8: Tổng vốn gốc
    const bannerRow = onhandRaw[0] || [];
    ONHAND_BANNER = {
      tongVon:      parseVNNumber(bannerRow[5]) || 0,
      laiLoTrenGia: parseVNNumber(bannerRow[6]) || 0,
      laiLoTatToan: parseVNNumber(bannerRow[7]) || 0,
      tongVonGoc:   parseVNNumber(bannerRow[8]) || 0
    };
    ONHAND = rowsToObjects(onhandRaw, 1);
    navApplyToOnhand();   // giá CCQ core lấy từ NAV daily, không đọc cột giá Onhand
    INOUT = inoutRows;
    IPOWER = ipowerRows;
    if (typeof cqFillLists === 'function' && document.getElementById('cq-dl-quy')) cqFillLists();

    // Danh mục quỹ: dòng 0-2 là NAV proxy / NAV hiện tại / NAV kỳ vọng, header thật ở dòng 3
    const fundHeader = dmqRaw[3] || [];
    const fundKeys = fundHeader.slice(1, 6).filter(Boolean); // DCDS, VCBF-BCF, VMEEF, VESAF, FUEVFVND
    DMQ_SUMMARY = {};
    fundKeys.forEach((k, i) => {
      DMQ_SUMMARY[k] = {
        proxy:   parseVNNumber(dmqRaw[0][i + 1]),
        hienTai: parseVNNumber(dmqRaw[1][i + 1]),
        kyVong:  parseVNNumber(dmqRaw[2][i + 1])
      };
    });
    DANHMUCQUY = rowsToObjects(dmqRaw, 3);

    renderIpowerBanner();
    ipUpdatePreview();
    renderExecution();
    renderExecViaQuy();
    renderDanhMucQuy();
    renderQuyMoPositions();
    renderNavForm();
    renderResult();
    renderHieuSuat();
    renderVonPhanBo();
    renderDongTien();
    renderGap();
    snxRefresh();
  } catch (err){
    content.innerHTML = `
      <div class="placeholder-block">
        <div class="icon">⚠️</div>
        <h3>Không tải được dữ liệu Trading</h3>
        <p>Kiểm tra lại quyền chia sẻ sheet "Trading record" (cần "Anyone with the link"). Lỗi: ${err.message}</p>
      </div>`;
  }
}

// ---- Cập nhật giá từ Apps Script Web App ----
const PRICE_UPDATE_URL = 'https://script.google.com/macros/s/AKfycbzvCya7oJiy69VsGo0u9LGrDV1Ur9ikO9u-x0BSx96ro3fI0WMganfNLpHHKv1nsq5SqA/exec';
const PRICE_SECRET_KEY = 'tungfamilyos2026';

async function triggerPriceUpdate(){
  const btn = document.getElementById('btn-update-price');
  const icon = document.getElementById('btn-price-icon');
  const status = document.getElementById('price-update-status');
  const datePrev = document.getElementById('price-date-prev').value;
  const dateCurr = document.getElementById('price-date-curr').value;
  const isHistorical = datePrev && dateCurr;

  let url = PRICE_UPDATE_URL + '?key=' + PRICE_SECRET_KEY;
  if(datePrev) url += '&prev=' + datePrev;
  if(dateCurr) url += '&curr=' + dateCurr;

  // Mở tab mới để chạy Apps Script (tránh CORS)
  const mode = isHistorical ? '(lịch sử)' : '(realtime)';
  if (!isHistorical) { triggerStocksRefresh(dateCurr && !datePrev ? dateCurr : ''); return; }
  window.open(url, '_blank');

  btn.disabled = true;
  icon.textContent = '⏳';
  status.textContent = '⏳ Tab mới đã mở — chờ kết quả JSON rồi đóng tab. Đang chờ reload...';
  status.style.color = 'var(--muted)';

  // Chờ Apps Script xử lý
  const waitSec = isHistorical ? 45 : 12;
  await new Promise(r => setTimeout(r, waitSec * 1000));

  status.textContent = '🔄 Đang tải lại dữ liệu...';
  await loadTrading();
  status.textContent = '✅ Đã cập nhật ' + mode + ' lúc ' + new Date().toLocaleTimeString('vi-VN');
  status.style.color = 'var(--gain, #16a34a)';

  icon.textContent = '⟳';
  btn.disabled = false;
}

// ---- Form "+ Nạp/Rút tiền" (Ipower) ----
let ipLoai = 'Nạp';

function ipSetLoai(v){
  ipLoai = v;
  document.getElementById('ipToggleNap').classList.toggle('on', v === 'Nạp');
  document.getElementById('ipToggleRut').classList.toggle('on', v === 'Rút');
  ipUpdatePreview();
}

function ipUpdatePreview(){
  const soTienEl = document.getElementById('ipSoTien');
  if (!soTienEl) return;
  const soTien = Math.abs(parseFloat(soTienEl.value) || 0);
  const soDuHienTai = IPOWER.length ? (parseVNNumber(IPOWER[IPOWER.length - 1]['Số dư lũy kế']) || 0) : 0;
  const soDuMoi = soDuHienTai + (ipLoai === 'Rút' ? -soTien : soTien);
  document.getElementById('ipSoDuPreview').textContent = fmtVND(soDuMoi);
}
document.addEventListener('DOMContentLoaded', ()=>{
  const el = document.getElementById('ipSoTien');
  if (el) el.addEventListener('input', ipUpdatePreview);
  const dEl = document.getElementById('ipNgay');
  if (dEl) dEl.value = new Date().toISOString().slice(0,10);
});

function ipSaveOrder(){
  const ngay = document.getElementById('ipNgay').value || '';
  const mucDich = document.getElementById('ipMucDich').value || 'Trade';
  const noiDung = document.getElementById('ipNoiDung').value || '';
  const soTien = Math.abs(parseFloat(document.getElementById('ipSoTien').value) || 0);
  const noteEl = document.getElementById('ipSaveNote');
  const btn = document.getElementById('ipSaveBtn');

  if (!soTien){
    noteEl.textContent = 'Thiếu Số tiền.';
    noteEl.style.color = 'var(--danger)';
    return;
  }

  btn.disabled = true;
  noteEl.style.color = 'var(--muted)';
  noteEl.textContent = 'Đang lưu...';

  jsonpRequest(TRADING_ADDTRADE_URL, {
    key: TRADING_SECRET_KEY,
    action: 'addIpower',
    ngay: ngay,
    loai: ipLoai,
    mucDich: mucDich,
    noiDung: noiDung,
    soTien: soTien
  }, function(err, data){
    btn.disabled = false;
    if (err || !data || !data.success){
      noteEl.style.color = 'var(--danger)';
      noteEl.textContent = 'Lỗi: ' + (err ? err.message : (data && data.error) || 'không rõ');
      return;
    }
    noteEl.style.color = 'var(--moss)';
    noteEl.textContent = 'Đã lưu dòng ' + data.row + '. Số dư mới: ' + fmtVND(data.soDu);
    document.getElementById('ipNoiDung').value = '';
    document.getElementById('ipSoTien').value = '';
    document.getElementById('ipNgay').value = new Date().toISOString().slice(0,10);
    ipUpdatePreview();
    if (typeof loadTrading === 'function') loadTrading();
  });
}

// Banner Vốn khả dụng (Ipower) — nằm ngoài 4 sub-tab vì không thuộc riêng Execution hay Quỹ mở
function renderIpowerBanner(){
  const el = document.getElementById('trd-ipower-summary');
  if (!IPOWER.length){ el.innerHTML = ''; return; }
  const last = IPOWER[IPOWER.length - 1];
  const soDu = parseVNNumber(last['Số dư lũy kế']);

  // Vốn gốc thực sự = Tổng vốn hiện tại + |lỗ trên giá| + |lỗ tất toán| (từ Onhand banner row)
  const tongVonGoc = ONHAND_BANNER.tongVonGoc
    || (ONHAND_BANNER.tongVon - ONHAND_BANNER.laiLoTrenGia - ONHAND_BANNER.laiLoTatToan);
  const laiLoChua = ONHAND_BANNER.laiLoTrenGia;  // âm = đang lỗ
  const laiLoThuc = ONHAND_BANNER.laiLoTatToan;  // âm = đã lỗ

  const clsChua = laiLoChua >= 0 ? 'gain' : 'loss';
  const clsThuc = laiLoThuc >= 0 ? 'gain' : 'loss';
  const signChua = laiLoChua >= 0 ? '+' : '';
  const signThuc = laiLoThuc >= 0 ? '+' : '';

  el.innerHTML = `
    <div class="trd-card">
      <div class="label">Vốn khả dụng (Ipower)</div>
      <div class="value">${fmtVND(soDu)}</div>
      <div class="sub">Cập nhật ${last['Ngày'] || ''}</div>
    </div>
    <div class="trd-card">
      <div class="label">Tổng vốn gốc đã đầu tư</div>
      <div class="value">${fmtVND(tongVonGoc)}</div>
      <div class="sub">= Giá trị thị trường + lỗ tích lũy</div>
    </div>
    <div class="trd-card">
      <div class="label">Tổng vốn hiện tại</div>
      <div class="value">${fmtVND(ONHAND_BANNER.tongVon)}</div>
    </div>
    <div class="trd-card">
      <div class="label">Lãi/lỗ chưa bán</div>
      <div class="value ${clsChua}">${signChua}${fmtVND(laiLoChua)}</div>
    </div>
    <div class="trd-card">
      <div class="label">Lãi/lỗ đã tất toán</div>
      <div class="value ${clsThuc}">${signThuc}${fmtVND(laiLoThuc)}</div>
    </div>
  `;
}

// Dùng chung cho Execution (CP) và Quỹ mở (CCQ/ETF) — cùng cấu trúc cột trong Onhand
// coTucByMa: { 'SSI': 475000, 'DPM': 427500, ... }
function renderPositionGroup(rows, elIds, coTucByMa, viaQuyByMa){
  coTucByMa = coTucByMa || {};
  const showTong = !!viaQuyByMa; // chỉ bật cột "Tổng giá trị DM" khi được truyền map (dùng cho tab CP lẻ)
  const cols5 = '1.3fr .5fr 1.1fr 1fr .85fr';
  const cols6 = '1.15fr .45fr 1fr .9fr .75fr 1.1fr';
  const gridStyle = showTong ? ` style="grid-template-columns:${cols6};"` : '';
  const open = rows.filter(r => (parseVNNumber(r['Số lượng đang giữ']) || 0) > 0.0001);
  const closed = rows.filter(r =>
    !((parseVNNumber(r['Số lượng đang giữ']) || 0) > 0.0001) &&
    (parseVNNumber(r['Lãi/lỗ tất toán']) || 0) !== 0
  );

  let tongVon = 0, laiLoTrenGia = 0, laiLoTatToan = 0, tongCoTuc = 0;
  rows.forEach(r => {
    tongVon      += parseVNNumber(r['Tổng vốn']) || 0;
    laiLoTrenGia += parseVNNumber(r['Lãi/lỗ trên giá']) || 0;
    laiLoTatToan += parseVNNumber(r['Lãi/lỗ tất toán']) || 0;
    tongCoTuc    += coTucByMa[r['Mã']] || 0;
  });
  const totalReturn = laiLoTrenGia + laiLoTatToan + tongCoTuc;
  const hasCoTuc = tongCoTuc > 0;

  document.getElementById(elIds.summary).innerHTML = `
    <div class="trd-card">
      <div class="label">Tổng vốn đang có</div>
      <div class="value">${fmtVND(tongVon)}</div>
    </div>
    <div class="trd-card">
      <div class="label">Lãi/lỗ trên giá</div>
      <div class="value ${laiLoTrenGia >= 0 ? 'gain' : 'loss'}">${fmtVND(laiLoTrenGia)}</div>
    </div>
    <div class="trd-card">
      <div class="label">Lãi/lỗ đã tất toán</div>
      <div class="value ${laiLoTatToan >= 0 ? 'gain' : 'loss'}">${fmtVND(laiLoTatToan)}</div>
    </div>
    ${hasCoTuc ? `
    <div class="trd-card">
      <div class="label">Cổ tức nhận được</div>
      <div class="value gain">${fmtVND(tongCoTuc)}</div>
    </div>
    <div class="trd-card">
      <div class="label">Total Return</div>
      <div class="value ${totalReturn >= 0 ? 'gain' : 'loss'}">${totalReturn >= 0 ? '+' : ''}${fmtVND(totalReturn)}</div>
    </div>` : ''}
  `;

  document.getElementById(elIds.table).innerHTML = open.length ? `
    <div class="trd-row head"${gridStyle}><div>Mã</div><div>SL</div><div>Giá vốn → hiện tại</div><div>Lãi/lỗ trên giá</div><div>Cổ tức</div>${showTong ? '<div>Tổng giá trị DM</div>' : ''}</div>
    ${open.map(r => {
      const sl  = parseVNNumber(r['Số lượng đang giữ']);
      const gv  = parseVNNumber(r['Giá vốn bình quân']);
      const gh  = parseVNNumber(r['Giá hiện tại']);
      const ll  = parseVNNumber(r['Lãi/lỗ trên giá']) || 0;
      const ct  = coTucByMa[r['Mã']] || 0;
      const mau = gv * sl;
      const pct = mau ? (ll / mau * 100) : 0;
      const giaTriTrucTiep = sl * gh;
      const giaTriGianTiep = showTong ? (viaQuyByMa[r['Mã']] || 0) : 0;
      const tongGiaTri = giaTriTrucTiep + giaTriGianTiep;
      const safeId = String(r['Mã']).replace(/[^A-Za-z0-9]/g, '_');
      return `
        <div class="trd-row"${gridStyle}>
          <div><div class="ma">${r['Mã']}</div><div class="loai-sub">${r['Loại hình'] || ''}</div></div>
          <div class="num">${fmtNum(sl)}</div>
          <div class="priceflow-edit">
            <span>${fmtNum(gv)} →</span>
            ${(typeof navIsNavFund === 'function' && navIsNavFund(r['Mã']))
              ? `<b class="num" title="Giá từ tab NAV daily — nhập ở form Ghi NAV ngày">${fmtNum(gh)}</b><span style="font-size:10px;color:var(--muted);">NAV ${(r['_navNgay'] || '').slice(0, 5)}</span>`
              : `<input type="number" class="gia-edit-input" id="gia-${safeId}" value="${isNaN(gh) ? '' : gh}" step="1">
            <button class="gia-edit-btn" id="giabtn-${safeId}" onclick="updateGiaHienTai('${r['Mã']}','gia-${safeId}','giabtn-${safeId}')">↻</button>`}
          </div>
          <div class="num ${ll >= 0 ? 'gain' : 'loss'}"><b>${fmtVND(ll)}</b><br><span style="font-size:11px;">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span></div>
          <div class="num ${ct > 0 ? 'gain' : ''}" style="color:${ct > 0 ? '' : 'var(--muted)'}"><b>${ct > 0 ? fmtVND(ct) : '—'}</b></div>
          ${showTong ? `<div class="num"><b>${fmtVND(tongGiaTri)}</b>${giaTriGianTiep > 0 ? `<br><span style="font-size:10.5px;color:var(--muted);">lẻ ${fmtNum(giaTriTrucTiep/1000)}k + quỹ ${fmtNum(giaTriGianTiep/1000)}k</span>` : ''}</div>` : ''}
        </div>`;
    }).join('')}
  ` : `<div class="trd-closed">Không có vị thế đang mở.</div>`;

  document.getElementById(elIds.closed).innerHTML = closed.length ? `
    <div class="trd-closed">
      <b>Đã tất toán:</b> ${closed.map(r => {
        const v = parseVNNumber(r['Lãi/lỗ tất toán']) || 0;
        return `${r['Mã']} ${v >= 0 ? '+' : ''}${fmtVND(v)}`;
      }).join(' · ')}
    </div>` : '';
}

// Giá trị nắm giữ gián tiếp theo mã CP, tính từ cột "Tổng vốn nắm giữ trên CP" trong DANHMUCQUY/Fund stock list
function buildViaQuyByMa(){
  const map = {};
  DANHMUCQUY.filter(r => r['Mã CP']).forEach(r => {
    const gt = parseVNNumber(r['Tổng vốn nắm giữ trên CP']);
    if (!isNaN(gt) && gt !== 0) map[r['Mã CP']] = gt;
  });
  return map;
}

// Sửa "Giá hiện tại" thủ công ngay trong bảng vị thế (CP lẻ hoặc CCQ/ETF) — ghi thẳng vào Onhand!E
function updateGiaHienTai(ma, inputId, btnId){
  const inputEl = document.getElementById(inputId);
  const btnEl = document.getElementById(btnId);
  const gia = parseFloat(inputEl.value);
  if (!gia || gia <= 0) return;

  btnEl.disabled = true;
  btnEl.textContent = '…';

  jsonpRequest(TRADING_ADDTRADE_URL, {
    key: TRADING_SECRET_KEY,
    action: 'updatePrice',
    ma: ma,
    gia: gia
  }, function(err, data){
    btnEl.disabled = false;
    btnEl.textContent = '↻';
    if (err || !data || !data.success){
      alert('Lỗi cập nhật giá ' + ma + ': ' + (err ? err.message : (data && data.error) || 'không rõ'));
      return;
    }
    if (typeof loadTrading === 'function') loadTrading();
  });
}

function renderExecution(){
  const coTucByMa = buildCoTucByMa();
  const viaQuyByMa = buildViaQuyByMa();
  const rows = ONHAND.filter(r => r['Mã'] && r['Loại hình'] === 'CP');
  renderPositionGroup(rows, { summary: 'trd-exec-summary', table: 'trd-exec-table', closed: 'trd-exec-closed' }, coTucByMa, viaQuyByMa);
}

// Giá trị CP nắm giữ gián tiếp qua quỹ — lấy thẳng cột đã tính sẵn trong sheet "Fund stock list"
// (cùng nguồn dữ liệu DANHMUCQUY, cột "Tỉ lệ CP nắm giữ" / "Tổng vốn nắm giữ trên CP" / "Ngành")
function renderExecViaQuy(){
  const el = document.getElementById('trd-exec-viaquy-table');
  if (!el) return;
  let rows = DANHMUCQUY
    .filter(r => r['Mã CP'] && r['Tổng vốn nắm giữ trên CP'])
    .map(r => ({
      ma: r['Mã CP'],
      nganh: r['Ngành'] || '',
      tiLe: parseVNNumber(r['Tỉ lệ CP nắm giữ']),
      gt: parseVNNumber(r['Tổng vốn nắm giữ trên CP'])
    }))
    .filter(r => !isNaN(r.gt) && r.gt !== 0)
    .sort((a, b) => b.gt - a.gt);

  if (!rows.length){
    el.innerHTML = `<div class="trd-closed">Chưa có dữ liệu.</div>`;
    return;
  }

  const tong = rows.reduce((s, r) => s + r.gt, 0);

  el.innerHTML = `
    <div class="trd-row head" style="grid-template-columns:1fr 1.2fr 1fr 1.2fr;"><div>Mã</div><div>Ngành</div><div>Tỉ lệ</div><div>Giá trị</div></div>
    ${rows.map(r => `
      <div class="trd-row" style="grid-template-columns:1fr 1.2fr 1fr 1.2fr;">
        <div class="ma">${r.ma}</div>
        <div style="text-align:left;font-size:12px;color:var(--muted);">${r.nganh}</div>
        <div class="num">${isNaN(r.tiLe) ? '—' : r.tiLe.toFixed(2) + '%'}</div>
        <div class="num"><b>${fmtVND(r.gt)}</b></div>
      </div>`).join('')}
    <div class="trd-row" style="grid-template-columns:1fr 1.2fr 1fr 1.2fr;border-top:1px solid var(--line);">
      <div class="ma">Tổng</div><div></div><div></div>
      <div class="num"><b>${fmtVND(tong)}</b></div>
    </div>
  `;
}

function renderQuyMoPositions(){
  // Quỹ mở không trả cổ tức tiền mặt (lãi đã tính vào NAV), truyền map rỗng
  const rows = ONHAND.filter(r => r['Mã'] && (r['Loại hình'] === 'CCQ' || r['Loại hình'] === 'ETF'));
  renderPositionGroup(rows, { summary: 'trd-quymo-summary', table: 'trd-quymo-table', closed: 'trd-quymo-closed' }, {});
}

