// [module] trading/giaodich.js — Trading › form Vào lệnh, thẻ bối cảnh lệnh, Giao dịch CCQ (mua/bán/đang xử lý), Result: renderResult, renderVonPhanBo.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 3101–3699. Không đổi nội dung.
// ======================================================================
// FORM "VÀO LỆNH" (Execution — CP) + "+ GIAO DỊCH" (Quỹ mở — CCQ/ETF)
// Cả hai gọi action=addTrade trong Apps Script v3 (trading-stock-updater-v3.md),
// deploy CHUNG project với PRICE_UPDATE_URL ở trên (dùng lại URL + key đó).
// ======================================================================
const TRADING_ADDTRADE_URL = PRICE_UPDATE_URL;
const TRADING_SECRET_KEY   = PRICE_SECRET_KEY;

// Phí/thuế mặc định — đúng theo dữ liệu thật trong sheet
const FEE_BROKER = 0.0015; // 0.15% phí broker mua/bán CP
const TAX_BAN_CP  = 0.0010; // 0.10% thuế bán CP
const TAX_YIELD_TIEN = 0.05; // 5% thuế cổ tức tiền mặt

// Gọi Apps Script qua JSONP (script tag) — tránh lỗi CORS của fetch() thẳng
function jsonpRequest(url, params, callback){
  window.__jsonpSeq = (window.__jsonpSeq || 0) + 1;
  const cbName = 'jsonp_cb_' + Date.now() + '_' + window.__jsonpSeq;
  params.callback = cbName;
  const qs = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  window[cbName] = function(data){
    callback(null, data);
    delete window[cbName];
    script.remove();
  };
  const script = document.createElement('script');
  script.src = url + '?' + qs;
  script.onerror = function(){ callback(new Error('Lỗi kết nối')); delete window[cbName]; script.remove(); };
  document.body.appendChild(script);
}

// ---- Thẻ bối cảnh lệnh (Mua/Bán CP) — gọi action=getContext của Apps Script Trading record ----
// CHỈ để tham khảo lúc quyết định, KHÔNG chặn lưu. Không tải được -> thẻ báo lỗi, lưu lệnh vẫn chạy như cũ.
// Cần Apps Script Trading record đã deploy bản có getContext (nếu chưa, thẻ báo "chưa có bối cảnh").
// Bối cảnh thật được Apps Script tự CHỤP vào sheet khi addTrade; app chỉ gửi thêm nguonMa (mua ngoài Pool) và lyDoThoat (bán).
// nh/exec = tiền thật (Trading record, action getContext); dm = Demo (Trading journal, action getTradeContext)
const BCTX = {
  nh:   { card: 'nhBctx',   ma: 'nhMa',   side: () => nhLoai,   isCP: () => nhAsset === 'CP',
          url: () => TRADING_ADDTRADE_URL, key: () => TRADING_SECRET_KEY, action: 'getContext' },
  exec: { card: 'execBctx', ma: 'execMa', side: () => execLoai, isCP: () => true,
          url: () => TRADING_ADDTRADE_URL, key: () => TRADING_SECRET_KEY, action: 'getContext' },
  dm:   { card: 'dmBctx',   ma: 'dmMa',   side: () => dmLoai,   isCP: () => true,
          url: () => TRJ_WRITE_URL, key: () => TRJ_SECRET_KEY, action: 'getTradeContext' }
};
const BCTX_REASONS_DEFAULT = ['SL cứng', 'TP', 'Luận điểm sai', 'Đổi sang mã/ngành khác', 'Khác'];
let bctxSeq = 0;
const bctxTimer = {};
const bctxSeqOf = {};

function bctxEsc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function bctxWanted(p){
  const cfg = BCTX[p];
  const maEl = document.getElementById(cfg.ma);
  const ma = maEl ? (maEl.value || '').trim().toUpperCase() : '';
  const side = cfg.side();
  return (ma && cfg.isCP() && (side === 'Mua' || side === 'Bán')) ? { ma, side } : null;
}

// khi chưa có mã: Mua/Bán CP -> hiện dòng gợi ý (để biết thẻ đang hoạt động); loại khác -> ẩn
function bctxIdle(p, card){
  const cfg = BCTX[p], side = cfg.side();
  if (cfg.isCP() && (side === 'Mua' || side === 'Bán')){
    card.style.display = '';
    card.innerHTML = '<div class="bctx-note">Bối cảnh lệnh: nhập Mã để xem MA50, MA200, ngành, Phase TT và trạng thái Pool.</div>';
  } else { card.style.display = 'none'; card.innerHTML = ''; }
}

// gõ mã: xoá thẻ cũ ngay (tránh gửi nhầm nguồn/lý do của mã trước), đợi 0.5s rồi tải
function bctxSchedule(p){
  const card = document.getElementById(BCTX[p].card); if (!card) return;
  clearTimeout(bctxTimer[p]);
  bctxSeqOf[p] = ++bctxSeq;
  const w = bctxWanted(p);
  if (!w){ bctxIdle(p, card); return; }
  card.style.display = ''; card.innerHTML = '<div class="bctx-note">…</div>';
  bctxTimer[p] = setTimeout(() => bctxRefresh(p), 500);
}

function bctxRefresh(p){
  const cfg = BCTX[p], card = document.getElementById(cfg.card); if (!card) return;
  clearTimeout(bctxTimer[p]);
  const w = bctxWanted(p);
  const mySeq = bctxSeqOf[p] = ++bctxSeq;
  if (!w){ bctxIdle(p, card); return; }
  card.style.display = '';
  card.innerHTML = '<div class="bctx-note">Đang tải bối cảnh ' + bctxEsc(w.ma) + '…</div>';
  jsonpRequest(cfg.url(), { key: cfg.key(), action: cfg.action, ma: w.ma, side: w.side }, function(err, data){
    if (bctxSeqOf[p] !== mySeq) return;               // đã đổi mã/loại trong lúc chờ
    if (err || !data || !data.success || data.ma50 === undefined){
      const why = err ? err.message : (data && data.error) || 'Apps Script chưa có action bối cảnh';
      card.innerHTML = '<div class="bctx-note">Chưa có bối cảnh (' + bctxEsc(why) + '). Vẫn lưu lệnh bình thường.</div>';
      return;
    }
    card.innerHTML = bctxHtml(p, data, w.side);
  });
}

function bctxHtml(p, d, side){
  let h = '<div class="bctx-chips">'
    + '<span><small>MA50</small>' + bctxEsc(String(d.ma50).replace(/^MA50:\s*/, '')) + '</span>'
    + '<span><small>MA200</small>' + bctxEsc(String(d.ma200).replace(/^MA200:\s*/, '')) + '</span>'
    + '<span><small>Ngành</small>' + bctxEsc(d.rs) + '</span>'
    + '<span><small>Phase TT</small>' + bctxEsc(d.phase) + '</span></div>';
  h += '<div class="bctx-line">Pool: ' + (d.inPool ? '<b>' + bctxEsc(d.pool) + '</b>' : '<span class="bctx-warn">' + bctxEsc(d.pool) + '</span>') + '</div>';
  if (side === 'Mua'){
    if (d.needSource){
      h += '<input type="text" id="' + p + 'BctxSrc" placeholder="Mã ngoài Pool — vào lệnh theo nguồn nào? (watchlist / tin / quét tay…)">';
    }
  } else {
    if (d.noOpenPosition){
      h += '<div class="bctx-line bctx-warn">Chưa thấy vị thế đang mở của mã này — kiểm tra lại Mã.</div>';
    } else if (d.entryDate){
      h += '<div class="bctx-line">Vị thế từ <b>' + bctxEsc(d.entryDate) + '</b>'
        + (d.days != null ? ' (' + d.days + ' ngày)' : '')
        + ' · lúc vào: ' + bctxEsc(d.entryMa50 || '(không có snapshot)') + ' | ' + bctxEsc(d.entryRs || '?') + '</div>';
    }
    const rs = (d.reasons && d.reasons.length) ? d.reasons : BCTX_REASONS_DEFAULT;
    h += '<select id="' + p + 'BctxReason"><option value="">Lý do thoát… (chọn)</option>'
      + rs.map(r => '<option value="' + bctxEsc(r) + '">' + bctxEsc(r) + '</option>').join('') + '</select>';
  }
  h += '<div class="bctx-line bctx-note">Chỉ để tham khảo, không chặn lưu. Bối cảnh được chụp tự động vào sheet khi lưu.</div>';
  return h;
}

// nguồn mã / lý do thoát để gửi kèm addTrade (trống nếu thẻ không hiện)
document.addEventListener('DOMContentLoaded', () => { bctxRefresh('nh'); bctxRefresh('exec'); });  // form Demo tự làm mới khi được vẽ

function bctxExtra(p){
  const g = id => { const el = document.getElementById(id); return el ? (el.value || '').trim() : ''; };
  return { nguonMa: g(p + 'BctxSrc'), lyDoThoat: g(p + 'BctxReason') };
}

// nhắc nhẹ sau khi lưu (không chặn)
function bctxSaveWarn(data){
  const c = data && data.ctx; if (!c) return '';
  if (c.error) return ' (Chưa chụp được bối cảnh: ' + c.error + ')';
  let s = '';
  if (c.warnSource) s += ' ⚠ Mã ngoài Pool, chưa ghi nguồn.';
  if (c.warnReason) s += ' ⚠ Chưa ghi lý do thoát.';
  return s;
}

// ---- Execution (CP) — checklist 3 câu (chỉ áp dụng khi Mua) + vào lệnh Mua/Bán ----
let execChk = { w: null, m: null, e: null };
let execEmo = null;
let execLoai = 'Mua';

function execSetLoai(v){
  execLoai = v;
  document.getElementById('execToggleMua').classList.toggle('on', v === 'Mua');
  document.getElementById('execToggleBan').classList.toggle('on', v === 'Bán');
  document.getElementById('execToggleYTien').classList.toggle('on', v === 'Yield tiền');
  document.getElementById('execToggleYCp').classList.toggle('on', v === 'Yield CP');

  const isYield = (v === 'Yield tiền' || v === 'Yield CP');
  document.getElementById('execChkBlock').style.display = (v === 'Mua') ? '' : 'none';
  document.getElementById('execTradeRow').style.display = isYield ? 'none' : '';
  document.getElementById('execYieldRow').style.display = isYield ? '' : 'none';
  document.getElementById('execVonRow').style.display = isYield ? 'none' : '';
  document.getElementById('execEmojiRow').style.display = isYield ? 'none' : '';

  if (v === 'Yield tiền') document.getElementById('execYieldLabel').textContent = 'Tỉ lệ cổ tức tiền (% mệnh giá)';
  if (v === 'Yield CP') document.getElementById('execYieldLabel').textContent = 'Tỉ lệ cổ tức CP (%)';

  document.getElementById('execGiaLabel').textContent = (v === 'Bán') ? 'Giá bán (nghìn đ)' : 'Giá vào (nghìn đ)';
  document.getElementById('execVonLabel').textContent = (v === 'Bán')
    ? 'Tiền nhận (đã trừ phí 0.15% + thuế 0.10%)'
    : 'Vốn (đã gồm phí 0.15%)';
  execUpdatePreview();
  bctxRefresh('exec');
}

function execSetChk(q, v){
  execChk[q] = v;
  document.querySelectorAll('.exec-chk-btn[data-q="'+q+'"]').forEach(b=>{
    b.classList.toggle('on', b.dataset.v === v);
  });
  execUpdateScore();
}

function execUpdateScore(){
  const vals = Object.values(execChk);
  const answered = vals.filter(v => v !== null).length;
  const yesCount = vals.filter(v => v === 'Có').length;
  const pill = document.getElementById('execResultPill');
  const label = document.getElementById('execScoreLabel');
  if (!pill) return;
  document.getElementById('execScoreNum').textContent = yesCount + '/3';
  if (answered < 3){
    pill.classList.add('fail');
    label.textContent = 'Chưa trả lời hết ' + (3 - answered) + ' câu';
  } else if (yesCount >= 2){
    pill.classList.remove('fail');
    label.textContent = 'Đủ điều kiện vào lệnh';
  } else {
    pill.classList.add('fail');
    label.textContent = 'Không đủ điều kiện — cân nhắc bỏ qua';
  }
}

function execSetEmo(v){
  execEmo = v;
  document.querySelectorAll('.exec-emoji-btn').forEach(b=>{
    b.classList.toggle('on', b.dataset.v === v);
  });
}

function execUpdatePreview(){
  const giaEl = document.getElementById('execGia'), slEl = document.getElementById('execSL');
  if (!giaEl || !slEl) return;
  const gia = parseFloat(giaEl.value) || 0;
  const sl  = parseFloat(slEl.value) || 0;
  const von = (execLoai === 'Bán')
    ? gia * 1000 * sl * (1 - FEE_BROKER - TAX_BAN_CP)
    : gia * 1000 * sl * (1 + FEE_BROKER);
  document.getElementById('execVonPreview').textContent =
    von ? Math.round(von).toLocaleString('vi-VN') + ' đ' : '—';
}
document.addEventListener('DOMContentLoaded', ()=>{
  ['execGia','execSL'].forEach(id=>{
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', execUpdatePreview);
  });
  const dEl = document.getElementById('execNgay');
  if (dEl) dEl.value = new Date().toISOString().slice(0,10);
});

function execSaveOrder(){
  const ma  = (document.getElementById('execMa').value || '').trim().toUpperCase();
  const isYield = (execLoai === 'Yield tiền' || execLoai === 'Yield CP');
  const gia = parseFloat(document.getElementById('execGia').value) || 0;
  const sl  = parseFloat(document.getElementById('execSL').value) || 0;
  const tiLeYield = (parseFloat(document.getElementById('execTiLeYield').value) || 0) / 100; // nhập %, gửi dạng thập phân (VD 20% -> 0.2)
  const ngay = document.getElementById('execNgay').value || '';
  const note = document.getElementById('execNote').value || '';
  const noteEl = document.getElementById('execSaveNote');
  const btn = document.getElementById('execSaveBtn');

  if (!ma){
    noteEl.textContent = 'Thiếu Mã CP.';
    noteEl.style.color = 'var(--danger)';
    return;
  }
  if (isYield && !tiLeYield){
    noteEl.textContent = 'Thiếu Tỉ lệ cổ tức.';
    noteEl.style.color = 'var(--danger)';
    return;
  }
  if (!isYield && (!gia || !sl)){
    noteEl.textContent = 'Thiếu Giá / Khối lượng.';
    noteEl.style.color = 'var(--danger)';
    return;
  }
  if (execLoai === 'Mua' && (execChk.w === null || execChk.m === null || execChk.e === null)){
    noteEl.textContent = 'Trả lời đủ 3 câu checklist trước khi lưu.';
    noteEl.style.color = 'var(--danger)';
    return;
  }

  btn.disabled = true;
  noteEl.style.color = 'var(--muted)';
  noteEl.textContent = 'Đang lưu...';

  const giaThuc = gia * 1000; // input nhập dạng "28.50" (nghìn đ) -> đổi ra đồng

  jsonpRequest(TRADING_ADDTRADE_URL, {
    key: TRADING_SECRET_KEY,
    action: 'addTrade',
    loaiTaiSan: 'CP',
    ma: ma,
    loaiGiaoDich: execLoai,
    ngay: ngay,
    soLuong: sl,
    gia: giaThuc,
    phi: FEE_BROKER,
    thue: (execLoai === 'Bán') ? TAX_BAN_CP : (execLoai === 'Yield tiền' ? TAX_YIELD_TIEN : 0),
    tiLeYield: tiLeYield,
    clWtrend: execLoai === 'Mua' ? execChk.w : '',
    clMacdVol: execLoai === 'Mua' ? execChk.m : '',
    clEntry: execLoai === 'Mua' ? execChk.e : '',
    camXuc: execEmo || '',
    note: note,
    nguonTien: 'Ipower',
    nguonMa: bctxExtra('exec').nguonMa,
    lyDoThoat: bctxExtra('exec').lyDoThoat
  }, function(err, data){
    btn.disabled = false;
    if (err || !data || !data.success){
      noteEl.style.color = 'var(--danger)';
      noteEl.textContent = 'Lỗi: ' + (err ? err.message : (data && data.error) || 'không rõ');
      return;
    }
    noteEl.style.color = 'var(--moss)';
    noteEl.textContent = 'Đã lưu dòng ' + data.row + (data.ipowerRow ? ' + tự nối Ipower dòng ' + data.ipowerRow : '') + '.' + bctxSaveWarn(data) + ' Đang tải lại...';
    document.getElementById('execMa').value = '';
    document.getElementById('execGia').value = '';
    document.getElementById('execSL').value = '';
    document.getElementById('execTiLeYield').value = '';
    document.getElementById('execNote').value = '';
    document.getElementById('execNgay').value = new Date().toISOString().slice(0,10);
    execChk = { w: null, m: null, e: null };
    execEmo = null;
    bctxRefresh('exec');
    document.querySelectorAll('.exec-chk-btn').forEach(b=>b.classList.remove('on'));
    document.querySelectorAll('.exec-emoji-btn').forEach(b=>b.classList.remove('on'));
    execUpdateScore();
    execUpdatePreview();
    if (typeof loadTrading === 'function') loadTrading();
  });
}

// ---- CCQ: ghi vào tab CCQ qua Apps Script (ccqBuy / ccqSell / ccqPending / ccqConfirm / ccqSummary) ----
let CCQ_LOTS = [];
let cqTabNow = 'mua', cqModeNow = 'ban', cqPrevTimer = null;
const cq$ = id => document.getElementById(id);
const cqNum = id => { const v = parseFloat(cq$(id).value); return isNaN(v) ? 0 : v; };
const cqVnd = n => Math.round(n || 0).toLocaleString('vi-VN');
const cqToday = () => new Date().toISOString().slice(0, 10);
const cqDmy = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
function cqCall(action, params, cb){
  jsonpRequest(TRADING_ADDTRADE_URL, Object.assign({ key: TRADING_SECRET_KEY, action: action }, params), function(err, data){
    if (err || !data || !data.success) cb(new Error(err ? err.message : (data && data.error) || 'không rõ'), data);
    else cb(null, data);
  });
}
// đọc tab CCQ (CSV thô, cột A..N theo vị trí; dòng sheet = chỉ số + 1)
function cqParseLots(raw){
  const out = [];
  (raw || []).forEach((r, i) => {
    if (i === 0 || !String(r[0] || '').trim()) return;
    const pct = s => { const v = parseVNNumber(s); return isNaN(v) ? 0 : v / 100; };
    const n = s => { const v = parseVNNumber(s); return isNaN(v) ? 0 : v; };
    out.push({ row: i + 1, ma: String(r[0]).trim().toUpperCase(), nen: String(r[1] || '').trim(), ngayMua: String(r[2] || '').trim(),
      sl: n(r[3]), gia: n(r[4]), cat: String(r[5] || '').trim(), giaCat: n(r[6]), xong: String(r[7] || '').trim(),
      dich: String(r[8] || '').trim(), phi: pct(r[10]), thue: pct(r[11]), ghiChu: String(r[13] || '').trim() });
  });
  return out;
}
function cqNextBiz(d, n){ const x = new Date(d); let k = n || 1; while (k > 0){ x.setDate(x.getDate() + 1); if (x.getDay() !== 0 && x.getDay() !== 6) k--; } return x; }
const cqIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function cqInit(){
  ['cqMuaNgay', 'cqBanNgay'].forEach(id => { const e = cq$(id); if (e && !e.value) e.value = cqToday(); });
  ['cqMuaTien', 'cqMuaNgay'].forEach(id => cq$(id) && cq$(id).addEventListener('input', cqMuaPrev));
  ['cqBanNgay', 'cqBanNen', 'cqBanMa', 'cqBanSl', 'cqBanNav', 'cqBanDich', 'cqBanPhi'].forEach(id => cq$(id) && cq$(id).addEventListener('input', cqBanPrevSoon));
  cqMuaPrev(); cqRefresh();
}
function cqFillLists(){
  const nen = {}, quy = {};
  ['TCBS', 'Fmarket'].forEach(x => nen[x] = 1);
  CCQ_LOTS.forEach(l => { if (l.nen) nen[l.nen] = 1; quy[l.ma] = 1; });
  (ONHAND || []).forEach(r => { if (r['Loại hình'] === 'CCQ' && r['Mã']) quy[r['Mã']] = 1; });
  cq$('cq-dl-nen').innerHTML = Object.keys(nen).map(x => '<option value="' + x + '">').join('');
  cq$('cq-dl-quy').innerHTML = Object.keys(quy).sort().map(x => '<option value="' + x + '">').join('');
}
function cqTab(t){
  cqTabNow = t;
  document.querySelectorAll('#cq-tabs .exec-toggle-btn').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  ['mua', 'ban', 'cho', 'cd'].forEach(x => cq$('cq-p-' + x).style.display = (x === t) ? '' : 'none');
  if (t === 'cho') cqLoadPending();
}
function cqMode(m){
  cqModeNow = m;
  cq$('cqModeBan').classList.toggle('on', m === 'ban');
  cq$('cqModeCD').classList.toggle('on', m === 'chuyen');
  cq$('cq-ban-mua').style.display = (m === 'chuyen') ? '' : 'none';
  cqBanPrevSoon();
}
// ---------- MUA ----------
function cqMuaPrev(){
  const tien = cqNum('cqMuaTien'), ngayV = cq$('cqMuaNgay').value;
  const d = ngayV ? new Date(ngayV) : new Date(), ve = cqNextBiz(d, 1);
  cq$('cq-mua-prev').innerHTML = '<div class="cq-cap">XEM TRƯỚC · LỆNH MUA</div>'
    + '<div class="cq-r"><span>Ipower bị trừ</span><b>' + (tien ? cqVnd(tien) + ' đ · ngày ' + cqDmy(d) : '—') + '</b></div>'
    + '<div class="cq-r"><span>CCQ về dự kiến (d+1)</span><b>' + cqDmy(ve) + '</b></div>'
    + '<div class="cq-r"><span>NAV mua và CCQ nhận</span><b>biết khi CCQ về, điền ở Đang xử lý</b></div>'
    + '<div class="cq-r"><span>Ngày bắt đầu đếm</span><b>ngày CCQ về</b></div>';
}
function cqMuaSave(){
  const note = cq$('cqMuaNote'), ma = cq$('cqMuaMa').value.trim().toUpperCase(), nen = cq$('cqMuaNen').value.trim(), tien = cqNum('cqMuaTien');
  const bad = m => { note.style.color = 'var(--danger)'; note.textContent = m; };
  if (!ma) return bad('Thiếu quỹ.');
  if (!nen) return bad('Thiếu nền tảng.');
  if (!(tien > 0)) return bad('Thiếu số tiền mua.');
  note.style.color = 'var(--muted)'; note.textContent = 'Đang lưu...';
  cqCall('ccqBuy', { ngay: cq$('cqMuaNgay').value, ma: ma, nenTang: nen, soTien: tien, nguon: cq$('cqMuaNguon').value, note: cq$('cqMuaNote').value }, function(err, d){
    if (err) return bad('Lỗi: ' + err.message);
    note.style.color = 'var(--moss)';
    note.textContent = 'Đã ghi lệnh mua (dòng ' + d.row + '), CCQ về dự kiến ' + d.veDuKien.split('-').reverse().join('/') + '.' + (d.ipowerRow ? ' Ipower dòng ' + d.ipowerRow + ' đã trừ.' : '') + ' Đang tải lại...';
    ['cqMuaTien', 'cqMuaNote'].forEach(id => { cq$(id).value = ''; });
    cqMuaPrev(); cqReloadAll();
  });
}
// ---------- BÁN / CHUYỂN ĐỔI ----------
function cqBanParams(preview){
  const p = { ngay: cq$('cqBanNgay').value, ma: cq$('cqBanMa').value.trim().toUpperCase(), nenTang: cq$('cqBanNen').value.trim(), soLuong: cqNum('cqBanSl'), giaCat: cqNum('cqBanNav'),
    loai: cqModeNow, note: cq$('cqBanNote').value };
  const phi = cq$('cqBanPhi').value; if (phi !== '') p.phi = (parseFloat(phi) || 0) / 100;
  if (cqModeNow === 'chuyen') {
    p.quyMucTieu = cq$('cqBanDich').value.trim().toUpperCase();
  }
  if (preview) p.preview = '1';
  return p;
}
function cqBanPrevSoon(){ clearTimeout(cqPrevTimer); cqPrevTimer = setTimeout(cqBanPrev, 450); }
function cqBanPrev(){
  const box = cq$('cq-ban-prev'), p = cqBanParams(true);
  if (!p.ma || !p.nenTang || !(p.soLuong > 0) || !(p.giaCat > 0)) { box.innerHTML = '<div class="cq-cap">XEM TRƯỚC · FIFO THEO NỀN TẢNG</div><div class="cq-r"><span>Nhập quỹ, nền tảng, số CCQ và NAV bán để xem trước.</span></div>'; return; }
  box.innerHTML = '<div class="cq-cap">XEM TRƯỚC · FIFO THEO NỀN TẢNG</div><div class="cq-r"><span>Đang tính...</span></div>';
  cqCall('ccqSell', p, function(err, d){
    if (err && !(d && d.plan)) { box.innerHTML = '<div class="cq-cap">XEM TRƯỚC</div><div class="cq-warn">' + err.message + '</div>'; return; }
    const v = d.plan, chuyen = cqModeNow === 'chuyen';
    box.innerHTML = '<div class="cq-cap">XEM TRƯỚC · FIFO THEO NỀN TẢNG</div>'
      + (err ? '<div class="cq-warn">' + err.message + '</div>' : '')
      + '<div class="cq-r"><span>' + (v.chuyenHet ? (chuyen ? 'Chuyển hết' : 'Bán hết') : (chuyen ? 'Chuyển' : 'Bán')) + '</span><b>' + v.soLo + ' lô</b></div>'
      + '<div class="cq-r"><span>Lô giữ ngắn nhất</span><b>' + v.thangToiThieu + ' tháng</b></div>'
      + '<div class="cq-r"><span>Lô lẻ</span><b>' + (v.loLe ? v.loLe + ' lô (tách dòng, giữ ngày mua và giá vốn)' : 'không có') + '</b></div>'
      + '<div class="cq-r" style="border-top:1px dashed var(--line);padding-top:8px;"><span>Giá trị bán</span><span>' + cqVnd(v.gross) + '</span></div>'
      + '<div class="cq-r"><span>' + (chuyen ? 'Phí chuyển đổi' : 'Phí bán') + (v.coBieuPhi ? ' (tra biểu theo thời gian giữ)' : ' (chưa có trong biểu, tính 0)') + '</span><span>− ' + cqVnd(v.phi) + '</span></div>'
      + '<div class="cq-r"><span>Thuế 0,1% (giữ dưới 24 tháng)</span><span>− ' + cqVnd(v.thue) + '</span></div>'
      + '<div class="cq-r"><b>' + (chuyen ? 'Tiền sang mua' : 'Tiền về Ipower (dự kiến)') + '</b><b>' + cqVnd(v.tong) + '</b></div>'
      + '<div class="cq-r"><span>Lãi/lỗ so với giá vốn</span><span>' + cqVnd(v.laiLo) + '</span></div>'
      + (chuyen ? '<div class="cq-r"><span>Lô mới ' + (p.quyMucTieu || '') + '</span><span>tạo khi CCQ về: xác nhận ở Đang xử lý</span></div>' : '<div class="cq-r"><span>Ipower</span><span>ghi Nạp khi xác nhận tiền về</span></div>');
  });
}
function cqBanSave(){
  const note = cq$('cqBanNote2'), p = cqBanParams(false);
  const bad = m => { note.style.color = 'var(--danger)'; note.textContent = m; };
  if (!p.ma || !p.nenTang) return bad('Thiếu quỹ hoặc nền tảng.');
  if (!(p.soLuong > 0) || !(p.giaCat > 0)) return bad('Thiếu số CCQ hoặc NAV bán.');
  if (cqModeNow === 'chuyen' && !p.quyMucTieu) return bad('Thiếu quỹ mục tiêu.');
  note.style.color = 'var(--muted)'; note.textContent = 'Đang lưu...';
  cqCall('ccqSell', p, function(err, d){
    if (err) return bad('Lỗi: ' + err.message);
    note.style.color = 'var(--moss)';
    note.textContent = 'Đã lưu ' + d.rows.length + ' lô. Lệnh nằm ở Đang xử lý. Đang tải lại...';
    ['cqBanSl', 'cqBanNav', 'cqBanPhi', 'cqBanNote'].forEach(id => { cq$(id).value = ''; });
    cqBanPrev(); cqReloadAll();
  });
}
// ---------- ĐANG XỬ LÝ ----------
let CQ_PENDING = [];
function cqLoadPending(){
  cq$('cq-cho-list').innerHTML = '<div class="why" style="text-align:left;max-width:none;">Đang tải...</div>';
  cqCall('ccqPending', {}, function(err, d){
    if (err) { cq$('cq-cho-list').innerHTML = '<div class="cq-warn">' + err.message + '</div>'; return; }
    CQ_PENDING = d.items || [];
    cqRenderPending();
  });
}
function cqRenderPending(){
  const tab = cq$('cq-tab-cho'); tab.textContent = 'Đang xử lý' + (CQ_PENDING.length ? ' · ' + CQ_PENDING.length : '');
  if (!CQ_PENDING.length) { cq$('cq-cho-list').innerHTML = '<div class="why" style="text-align:left;max-width:none;">Không có lệnh nào đang chờ.</div>'; return; }
  cq$('cq-cho-list').innerHTML = CQ_PENDING.map((it, i) => {
    const ban = it.loai === 'Bán về Ipower', mua = it.loai === 'Mua';
    const tieu = mua ? 'Mua ' + it.ma : (ban ? 'Bán ' + it.ma + ' → Ipower' : it.ma + ' → ' + it.dich);
    const late = it.soNgayCho >= 5;
    const tag = '<span class="cq-tag' + (late ? ' late' : '') + '">Đã chờ ' + it.soNgayCho + ' ngày</span>';
    const f = ban
      ? '<div class="exec-form-field"><label>Số tiền về</label><input type="number" id="cqCho' + i + 'T" value="' + it.tien + '"></div>'
      : '<div class="exec-form-field"><label>Số tiền</label><input type="text" value="' + cqVnd(it.tien) + '" readonly></div><div class="exec-form-field"><label>NAV mua (cuối ngày CCQ về)</label><input type="number" id="cqCho' + i + 'N2" step="0.01" oninput="cqChoTinh(' + i + ',\'n\')"></div><div class="exec-form-field"><label>CCQ nhận (tự tính)</label><input type="number" id="cqCho' + i + 'S" step="0.01" oninput="cqChoTinh(' + i + ',\'s\')"></div>';
    return '<div class="cq-card2' + (late ? ' late' : '') + '"><div class="cq-r"><b>' + tieu + '</b>' + tag + '</div>'
      + '<div class="why" style="text-align:left;max-width:none;margin-bottom:8px;">' + it.nen + ' · ' + (mua ? 'khớp ngày ' : 'lệnh ngày ') + it.ngay + (mua ? ' · Ipower đã trừ' : '') + '</div>'
      + '<div class="exec-form-row">' + f + '<div class="exec-form-field"><label>Ngày về' + (mua ? ' (dự kiến d+1)' : '') + '</label><input type="date" id="cqCho' + i + 'D" value="' + (mua && it.veDuKien ? it.veDuKien : '') + '"></div></div>'
      + '<button class="exec-btn-save" onclick="cqConfirm(' + i + ')">Xác nhận</button><div class="exec-save-note" id="cqCho' + i + 'N"></div></div>';
  }).join('');
}
function cqChoTinh(i, tu){   // NAV <-> CCQ nhận: tiền = NAV × CCQ
  const t = CQ_PENDING[i].tien, nEl = cq$('cqCho' + i + 'N2'), sEl = cq$('cqCho' + i + 'S');
  if (tu === 'n') { const n = parseFloat(nEl.value) || 0; sEl.value = (n > 0 && t > 0) ? (t / n).toFixed(2) : ''; }
  else { const s2 = parseFloat(sEl.value) || 0; nEl.value = (s2 > 0 && t > 0) ? (t / s2).toFixed(2) : ''; }
}
function cqConfirm(i){
  const it = CQ_PENDING[i], note = cq$('cqCho' + i + 'N'), d = cq$('cqCho' + i + 'D').value;
  const bad = m => { note.style.color = 'var(--danger)'; note.textContent = m; };
  if (!d) return bad('Thiếu ngày về.');
  const p = { rows: it.rows.join(','), ngayVe: d };
  if (it.loai === 'Bán về Ipower') { const t = cqNum('cqCho' + i + 'T'); if (!(t > 0)) return bad('Thiếu số tiền về.'); p.soTien = t; }
  else {
    const n = cqNum('cqCho' + i + 'N2'), s = cqNum('cqCho' + i + 'S');
    if (!(n > 0) && !(s > 0)) return bad('Thiếu NAV mua (hoặc CCQ nhận).');
    if (n > 0) p.navMua = n;
    if (s > 0 && !(n > 0)) p.soCCQNhan = s;
  }
  note.style.color = 'var(--muted)'; note.textContent = 'Đang lưu...';
  cqCall('ccqConfirm', p, function(err, r){
    if (err) return bad('Lỗi: ' + err.message);
    note.style.color = 'var(--moss)';
    note.textContent = r.ipowerRow ? 'Đã ghi Ipower dòng ' + r.ipowerRow + '.' : (r.nav ? 'Đã hoàn tất lô, NAV mua ' + cqVnd(r.nav) + '. Ngày về là ngày bắt đầu đếm.' : 'Đã tạo lô. Ngày về là ngày bắt đầu đếm.');
    cqLoadPending(); cqReloadAll();
  });
}
// ---------- TỔNG HỢP ----------
function cqRefresh(){
  cqCall('ccqSummary', {}, function(err, d){
    const el = cq$('cq-summary');
    if (err) { el.innerHTML = ''; return; }
    const names = Object.keys(d.nenTang || {});
    if (!names.length) { el.innerHTML = ''; return; }
    let tong = 0, chuyen = 0, ip = 0, mua = 0;
    const cards = names.map(n => {
      const e = d.nenTang[n], q = e.quy; let gt = 0, cd = 0;
      let gv = 0, lo = 0, mx = 0;
      const rows = Object.keys(q).map(m => { gt += q[m].giaTri; gv += q[m].giaVon || 0; lo += q[m].soLo || 0; mx = Math.max(mx, q[m].lauNhatThang || 0); cd += q[m].choChuyenDoi; ip += q[m].choIpower; mua += q[m].choMua; chuyen += q[m].choChuyenDoi;
        return '<div class="cq-g4"><span>' + m + '</span><span class="num">' + cqVnd(q[m].giaVon || 0) + '</span><span class="num">' + cqVnd(q[m].giaTri) + '</span><span class="num">' + (q[m].soLo ? (q[m].lauNhatThang > 0 ? q[m].lauNhatThang + ' tháng' : q[m].lauNhatNgay + ' ngày') : '—') + '</span><span class="num">' + (q[m].soLo || 0) + '</span><span class="num">' + cqVnd(q[m].choChuyenDoi) + '</span></div>'; }).join('');
      tong += gt;
      return '<div class="exec-form-card"><div class="cq-r"><b>' + n + '</b><span class="why">' + e.soLo + ' lô mở</span></div>'
        + '<div class="cq-g4 head"><span>Quỹ</span><span class="num">Giá vốn</span><span class="num">Giá trị</span><span class="num">Giữ lâu nhất</span><span class="num">Số lô mở</span><span class="num">Chờ chuyển đổi</span></div>' + rows
        + '<div class="cq-g4" style="border-top:1px solid var(--line);padding-top:8px;font-weight:600;"><span>Cộng</span><span class="num">' + cqVnd(gv) + '</span><span class="num">' + cqVnd(gt) + '</span><span class="num">' + (mx > 0 ? mx + ' tháng' : '—') + '</span><span class="num">' + lo + '</span><span class="num">' + cqVnd(cd) + '</span></div></div>';
    }).join('');
    el.innerHTML = '<div class="exec-form-card"><h3>Tổng hợp CCQ · tất cả nền tảng</h3>'
      + '<div class="cq-r"><span>Giá trị đang giữ</span><b>' + cqVnd(tong) + ' đ</b></div>'
      + '<div class="cq-r"><span>Tiền chờ chuyển đổi</span><b>' + cqVnd(chuyen) + ' đ</b></div>'
      + '<div class="cq-r"><span>Tiền bán chờ về Ipower</span><b>' + cqVnd(ip) + ' đ</b></div>'
      + (mua ? '<div class="cq-r"><span>Tiền mua chờ CCQ về</span><b>' + cqVnd(mua) + ' đ</b></div>' : '') + '</div>' + cards;
  });
}
function cqReloadAll(){ if (typeof loadTrading === 'function') loadTrading(); cqRefresh(); }
document.addEventListener('DOMContentLoaded', function(){ if (cq$('cq-card')) cqInit(); });

// Result — lãi/lỗ đã tất toán (từ In-out, dòng "Bán") + cổ tức thực nhận sau thuế (từ dòng "Yield tiền")
function renderResult(){
  const sellsCcq = CCQ_LOTS.filter(l => l.cat).map(l => ({ 'Ngày': l.cat, 'Mã': l.ma, 'Lãi/lỗ': String(Math.round(l.sl * (l.giaCat * (1 - l.phi - l.thue) - l.gia))).replace('.', ',') }));
  const sells = INOUT.filter(r => r['Loại giao dịch'] === 'Bán').concat(sellsCcq);
  const yields = INOUT.filter(r => r['Loại giao dịch'] === 'Yield tiền');

  let tongLaiLoTatToan = 0;
  sells.forEach(r => tongLaiLoTatToan += parseVNNumber(r['Lãi/lỗ']) || 0);

  let tongCoTuc = 0;
  yields.forEach(r => {
    const vonGocGiam = Math.abs(parseVNNumber(r['Vốn gốc giảm']) || 0);
    const thue = parseVNNumber(r['Thuế']) || 0; // dạng %, VD 5 nghĩa là 5%
    tongCoTuc += vonGocGiam * (1 - thue / 100);
  });

  document.getElementById('trd-result-summary').innerHTML = `
    <div class="trd-card">
      <div class="label">Lãi/lỗ đã tất toán</div>
      <div class="value ${tongLaiLoTatToan >= 0 ? 'gain' : 'loss'}">${fmtVND(tongLaiLoTatToan)}</div>
      <div class="sub">${sells.length} lệnh bán</div>
    </div>
    <div class="trd-card">
      <div class="label">Cổ tức thực nhận (ước, sau thuế)</div>
      <div class="value gain">${fmtVND(tongCoTuc)}</div>
      <div class="sub">${yields.length} đợt chia</div>
    </div>
  `;

  const rows = sells.slice().sort((a, b) => parseTradingDate(b['Ngày']) - parseTradingDate(a['Ngày']));
  document.getElementById('trd-result-table').innerHTML = rows.length ? `
    <div class="trd-row head" style="grid-template-columns:1fr 1fr 1fr;"><div>Ngày</div><div>Mã</div><div>Lãi/lỗ</div></div>
    ${rows.map(r => {
      const ll = parseVNNumber(r['Lãi/lỗ']) || 0;
      return `
        <div class="trd-row" style="grid-template-columns:1fr 1fr 1fr;">
          <div class="num" style="text-align:left;">${r['Ngày']}</div>
          <div class="ma">${r['Mã']}</div>
          <div class="num ${ll >= 0 ? 'gain' : 'loss'}"><b>${fmtVND(ll)}</b></div>
        </div>`;
    }).join('')}
  ` : `<div class="trd-closed">Chưa có lệnh bán nào.</div>`;
}

// Vị trí vốn — stacked bar ngang, phân bổ Tổng vốn hiện tại theo Loại hình (CP/CCQ/ETF/Cash)
const VONPB_COLOR = { 'CP': '#7a8f6f', 'CCQ': '#c9a24b', 'ETF': '#b97a5a', 'Cash': '#9a958c' };
function renderVonPhanBo(){
  const el = document.getElementById('trd-vonphanbo');
  if (!el) return;

  const byLoai = {};
  ONHAND.forEach(r => {
    const loai = r['Loại hình'];
    if (!loai) return;
    const von = parseVNNumber(r['Tổng vốn']) || 0;
    if (!von) return;
    byLoai[loai] = (byLoai[loai] || 0) + von;
  });

  const tong = Object.values(byLoai).reduce((s, v) => s + v, 0);
  if (!tong){ el.innerHTML = `<div class="trd-closed">Chưa có dữ liệu vốn.</div>`; return; }

  const order = ['CP', 'CCQ', 'ETF', 'Cash'];
  const loaiList = order.filter(k => byLoai[k]).concat(Object.keys(byLoai).filter(k => !order.includes(k)));

  el.innerHTML = `
    <div class="vonpb-bar">
      ${loaiList.map(k => {
        const pct = byLoai[k] / tong * 100;
        const color = VONPB_COLOR[k] || '#a0a0a0';
        return `<div class="vonpb-seg" style="width:${pct}%;background:${color};" title="${k}: ${fmtVND(byLoai[k])}">${pct >= 8 ? pct.toFixed(0) + '%' : ''}</div>`;
      }).join('')}
    </div>
    <div class="vonpb-legend">
      ${loaiList.map(k => `<span><span class="dot" style="background:${VONPB_COLOR[k] || '#a0a0a0'};"></span>${k}: <b style="color:var(--ink);">${fmtVND(byLoai[k])}</b> (${(byLoai[k]/tong*100).toFixed(1)}%)</span>`).join('')}
    </div>
  `;
}


