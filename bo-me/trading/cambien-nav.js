// [module] trading/cambien-nav.js — Trading › Cảm biến NAV core (Core V1): mô hình, hiển thị, tỉ trọng, sức khỏe quỹ, form ghi NAV.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 3700–4534. Không đổi nội dung.
// ======================================================================
// CẢM BIẾN NAV CORE (Core V1)
// ======================================================================
// ======================================================================
// CẢM BIẾN NAV CORE V1 — đỉnh/đáy core, quy tắc B1–B5/C1–C3, chart core vs VNI, tỉ trọng, sức khỏe quỹ
// Nguồn dữ liệu: tab "NAV daily" (NAV 4 quỹ core + quỹ đối chiếu + VNI ghép d-1) và Onhand (số CCQ, vốn).
// Không ghi gì vào sheet. Mọi hằng số "seed" bên dưới là số KHÔNG có trong NAV daily (NAV daily bắt đầu 12/03/2026,
// còn đỉnh sóng là 27/02/2026) — sửa ở đây khi chu kỳ mới bắt đầu.
// ======================================================================
const SNX = {
  FUNDS: ['DCDS', 'VESAF', 'VCBF-BCF', 'VMEEF'],
  LABEL: { 'DCDS': 'DCDS', 'VESAF': 'VESAF', 'VCBF-BCF': 'BCF', 'VMEEF': 'VMEEF' },
  PEERS: ['SSISCA', 'VEOF', 'MAGEF', 'BVFED'],     // quỹ đối chiếu (NAV, quy ước d-1 như 4 quỹ core)
  ETFS: ['FUEVFVND', 'E1VFVN30'],                 // ETF: giá sàn cùng ngày, không theo quy ước d-1
  STOCKS: ['VIC', 'VHM'],                         // cổ phiếu họ Vin: giá sàn cùng ngày như ETF
  SEED: {
    peakDate: '27/02/2026',
    peak: { 'DCDS': 112346, 'VESAF': 37881, 'VCBF-BCF': 47689, 'VMEEF': 18620 },   // NAV từng quỹ tại đỉnh sóng chung 27/02/2026
    vniNavPeak: 75910 / 40.385,   // VNI ghép d-1 của NAV ngày 27/02/2026 (dùng quy đổi VNI về cùng gốc với core tại đỉnh)
    vniWavePeak: 1860.1,          // VNI đỉnh sóng (23/02/2026) để so biên độ giảm — chưa thống nhất với 1.900–1.910 của bạn
    vniWavePeakDate: '23/02/2026'
  },
  // Tỉ trọng mục tiêu trên tổng vốn core, không phụ thuộc thời gian hay giá trị. VinaCapital = VESAF + VMEEF (chia theo tỉ lệ đang giữ)
  TARGET: { 'DCDS': 0.40, 'VCBF-BCF': 0.30, 'VINA': 0.30 },
  // Ngưỡng Core V1 (VN). B1: % giảm từ đỉnh bắt đầu xả tụ; B4, B5, C1, C2: % hồi từ đáy.
  P: { B1: 0.15, B4: 0.05, B5: 0.10, C1: 0.20, C2: 0.35 },
  FLOOR: 0.40,        // sàn tỉ trọng core trong tổng vốn (tụ bù tối đa 60%)
  GAP_LIMIT: 0.08
};

function snxP() { return SNX.P; }
// Tỉ trọng ban đầu của VIC, VHM trong VNI tại dòng đầu của NAV daily (ước lượng, sửa trong ô nhập ở chart). Lưu trong trình duyệt.
function snxVinW() {
  let w = { VIC: 0.15, VHM: 0.08 };
  try { const s = JSON.parse(localStorage.getItem('snxVinW') || 'null'); if (s && s.VIC >= 0 && s.VHM >= 0 && s.VIC + s.VHM < 0.6) w = { VIC: s.VIC, VHM: s.VHM }; } catch (e) {}
  return w;
}
function snxSetVinW(k, v) {
  const x = parseFloat(String(v).replace(',', '.')); if (isNaN(x) || x < 0 || x > 50) return;
  const w = snxVinW(); w[k] = x / 100;
  try { localStorage.setItem('snxVinW', JSON.stringify(w)); } catch (e) {}
  if (typeof snxRefresh === 'function') snxRefresh();
}
function snxPp(x) { return String(+(x * 100).toFixed(1)).replace('.', ',') + '%'; }   // 0.15 → '15%', 0.075 → '7,5%'
function snxFmt(v) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  const s = String(Math.abs(Math.round(v))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '−' : '') + s;
}
function snxF1(v) { return v.toFixed(1).replace('.', ','); }
function snxPc(v) { return (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%'; }
function snxPc2(v) { return (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(2).replace('.', ',') + '%'; }
function snxDate(s) {                      // 'dd/mm/yyyy' → Date (giờ địa phương), sai định dạng → null
  const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}
function snxLab(d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getFullYear()).slice(2); }
function snxLabFull(d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); }
function snxDays(a, b) { return Math.round((b - a) / 86400000); }

// ---- 1. Dựng chuỗi từ các dòng NAV daily (object theo tiêu đề cột) ----
// Chỉ giữ dòng có đủ NAV cả 4 quỹ core; ô trống = chưa có (không phải 0).
// Đọc số có thể ở hai kiểu (1.879,64 kiểu Việt hoặc 1879.64 kiểu Anh) — chọn cách đọc nằm trong khoảng hợp lý.
function snxNumIn(raw, lo, hi) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return NaN;
  const t = String(raw).trim();
  const vn = parseVNNumber(t);
  if (vn >= lo && vn <= hi) return vn;
  const en = parseFloat(t.replace(/,/g, ''));
  if (en >= lo && en <= hi) return en;
  return NaN;
}
const SNX_VNI_RANGE = [300, 5000];

function snxSeries(navRows) {
  // Cột 'VNI đóng cửa' = VNI CÙNG NGÀY với dòng (cùng ETF, cổ phiếu Vin). NAV quỹ mở của dòng ngày d là NAV phiên d−1,
  // nên VNI "ghép" cho quỹ mở = VNI của phiên ghi ở cột 'Phiên VNI ghép (d-1)' (không có thì dòng liền trước).
  const cols = SNX.FUNDS.concat(SNX.PEERS, SNX.ETFS, SNX.STOCKS);
  const rawBy = {}, all = [];
  (navRows || []).forEach(r => {
    const d = snxDate(r['Ngày NAV']); if (!d) return;
    const v = snxNumIn(r['VNI đóng cửa'], SNX_VNI_RANGE[0], SNX_VNI_RANGE[1]);
    rawBy[d.getTime()] = v > 0 ? v : NaN;
    all.push({ d, r });
  });
  all.sort((a, b) => a.d - b.d);
  const prevVni = {}, prevD = {};          // VNI và ngày của dòng liền trước
  all.forEach((o, i) => { prevVni[o.d.getTime()] = i > 0 ? rawBy[all[i - 1].d.getTime()] : NaN; prevD[o.d.getTime()] = i > 0 ? all[i - 1].d : null; });
  // VNI ex-Vin (xấp xỉ): lợi suất ngày VNI trừ phần đóng góp của VIC và VHM theo tỉ trọng chạy theo giá (tỉ trọng ban đầu nhập tay).
  const W0 = snxVinW(); let E = 1, wV = W0.VIC, wH = W0.VHM, pv = NaN, pvic = NaN, pvhm = NaN;
  const exBy = {};
  all.forEach(o => {
    const v = rawBy[o.d.getTime()], vic = parseVNNumber(o.r['VIC']), vhm = parseVNNumber(o.r['VHM']);
    if (v > 0 && pv > 0) {
      const rV = v / pv - 1;
      const rVic = (vic > 0 && pvic > 0) ? vic / pvic - 1 : rV, rVhm = (vhm > 0 && pvhm > 0) ? vhm / pvhm - 1 : rV;
      const den = 1 - wV - wH;
      if (den > 0.2) E *= 1 + (rV - wV * rVic - wH * rVhm) / den; else E *= 1 + rV;
      wV = wV * (1 + rVic) / (1 + rV); wH = wH * (1 + rVhm) / (1 + rV);
      if (!(vic > 0) && pvic > 0) pvic = pvic * (1 + rV); else if (vic > 0) pvic = vic;
      if (!(vhm > 0) && pvhm > 0) pvhm = pvhm * (1 + rV); else if (vhm > 0) pvhm = vhm;
    } else { if (vic > 0) pvic = vic; if (vhm > 0) pvhm = vhm; }
    if (v > 0) pv = v;
    exBy[o.d.getTime()] = E;
  });
  const out = [];
  all.forEach(o => {
    const r = o.r, d = o.d;
    const nav = {}; let ok = true;
    SNX.FUNDS.forEach(f => { const v = parseVNNumber(r[f]); if (!(v > 0)) ok = false; nav[f] = v; });
    if (!ok) return;
    const other = {};
    SNX.PEERS.concat(SNX.ETFS, SNX.STOCKS).forEach(c => { const v = parseVNNumber(r[c]); other[c] = v > 0 ? v : NaN; });
    const pd = snxDate(r['Phiên VNI ghép (d-1)']);
    const okPd = pd && pd < d && (!prevD[d.getTime()] || pd >= prevD[d.getTime()]);   // ngày ghép phải nằm giữa dòng trước và dòng này
    let vniAl = okPd && rawBy[pd.getTime()] > 0 ? rawBy[pd.getTime()] : prevVni[d.getTime()];
    const vr = rawBy[d.getTime()];
    const exAl = okPd && exBy[pd.getTime()] > 0 ? exBy[pd.getTime()] : (prevD[d.getTime()] ? exBy[prevD[d.getTime()].getTime()] : exBy[d.getTime()]);
    out.push({
      d, lab: snxLab(d), nav, other, vni: vniAl > 0 ? vniAl : NaN, vniRaw: vr > 0 ? vr : NaN, ex: exAl > 0 ? exAl : NaN,
      official: String(r['Chính thức (Y)'] || '').trim().toUpperCase() === 'Y'
    });
  });
  return out;
}

// ---- 2. Mô hình cảm biến ----
// Chuỗi core = chỉ số liên kết theo lợi suất ngày, trọng số từng ngày = tỉ trọng THỰC (số CCQ từ lệnh In-out × NAV).
// Mua/bán chỉ đổi trọng số từ phiên kế tiếp, không làm đổi đỉnh/đáy quá khứ. Neo ngày cuối = Σ(tỉ trọng hiện tại × NAV) như cũ.
// Đỉnh/đáy chạy động: vượt đỉnh → đỉnh mới (đáy tính lại từ đó); thủng đáy → đáy mới.
function snxHoldings(inout, onhand, dates) {
  const units = {}, trades = [];
  (inout || []).forEach(r => {
    const f = String(r['Mã'] || '').trim();
    if (SNX.FUNDS.indexOf(f) < 0) return;
    const t = String(r['Loại giao dịch'] || '').trim();
    if (t !== 'Mua' && t !== 'Bán') return;
    const d = snxDate(r['Ngày']); if (!d) return;
    let q = parseVNNumber(r['Số lượng']); if (isNaN(q)) q = parseVNNumber(r['Khối lượng']); if (isNaN(q) || q <= 0) return;
    trades.push({ d, f, q: t === 'Mua' ? q : -q });
  });
  (CCQ_LOTS || []).forEach(l => {
    if (SNX.FUNDS.indexOf(l.ma) < 0 || !(l.sl > 0)) return;
    const d1 = snxDate(l.ngayMua); if (d1) trades.push({ d: d1, f: l.ma, q: l.sl });
    const d2 = snxDate(l.cat); if (d2) trades.push({ d: d2, f: l.ma, q: -l.sl });
  });
  trades.sort((a, b) => a.d - b.d);
  const cur = {}; SNX.FUNDS.forEach(f => { cur[f] = 0; });
  let ti = 0;
  const per = dates.map(d => {
    while (ti < trades.length && trades[ti].d <= d) { cur[trades[ti].f] += trades[ti].q; ti++; }
    return Object.assign({}, cur);
  });
  const onU = {}; let okAll = trades.length > 0;
  SNX.FUNDS.forEach(f => {
    const r = (onhand || []).find(x => x['Mã'] === f);
    onU[f] = r ? (parseVNNumber(r['Số lượng đang giữ']) || 0) : 0;
    const end = cur[f];
    if (Math.abs(end - onU[f]) > Math.max(0.5, onU[f] * 0.005)) okAll = false;
  });
  return { per, onU, ok: okAll, end: Object.assign({}, cur), nTrades: trades.length };
}

function snxModel(navRows, onhand, inout) {
  const S = snxSeries(navRows);
  if (S.length < 2) return null;
  const seedD = snxDate(SNX.SEED.peakDate);
  const RA = S.slice();
  let seedUsed = false;
  if (S[0].d > seedD) {          // NAV daily chưa lùi tới đỉnh sóng 27/02 → chèn 1 dòng seed (tự bỏ khi dữ liệu đã đủ)
    RA.unshift({ d: seedD, lab: snxLab(seedD), nav: Object.assign({}, SNX.SEED.peak), other: {}, vni: SNX.SEED.vniNavPeak, ex: (() => { const f = S.find(r => r.ex > 0 && r.vni > 0); return f ? f.ex * SNX.SEED.vniNavPeak / f.vni : NaN; })(), official: true, seed: true });   // ex tại seed: giả định tỉ trọng Vin không đổi so với dòng đầu
    seedUsed = true;
  }
  const last = RA[RA.length - 1], n = RA.length;

  // số CCQ hiện tại (Onhand) → tỉ trọng hiện tại
  const units = {};
  (onhand || []).forEach(r => { if (SNX.FUNDS.indexOf(r['Mã']) >= 0) units[r['Mã']] = parseVNNumber(r['Số lượng đang giữ']) || 0; });
  const val = {}; let tot = 0;
  SNX.FUNDS.forEach(f => { val[f] = (units[f] || 0) * last.nav[f]; tot += val[f]; });
  const noUnits = !(tot > 0);
  const w = {};
  if (noUnits) { w['DCDS'] = .511; w['VESAF'] = .272; w['VCBF-BCF'] = .143; w['VMEEF'] = .074; }
  else SNX.FUNDS.forEach(f => { w[f] = val[f] / tot; });
  const coreOf = (nav) => SNX.FUNDS.reduce((s, f) => s + w[f] * nav[f], 0);
  const NOW = coreOf(last.nav);

  // số CCQ theo ngày: từ In-out nếu khớp Onhand, không thì dùng số CCQ hiện tại cho cả lịch sử
  const H = snxHoldings(inout, onhand, RA.map(r => r.d));
  const unitSrc = H.ok ? 'inout' : 'onhand';
  const wAt = RA.map((r, k) => {
    let u = unitSrc === 'inout' ? H.per[k] : units;
    let t = SNX.FUNDS.reduce((s, f) => s + (u[f] || 0) * r.nav[f], 0);
    if (!(t > 0)) { u = units; t = SNX.FUNDS.reduce((s, f) => s + (u[f] || 0) * r.nav[f], 0); }
    const o = {}; SNX.FUNDS.forEach(f => { o[f] = t > 0 ? (u[f] || 0) * r.nav[f] / t : w[f]; });
    return o;
  });
  // chỉ số liên kết: lợi suất ngày với trọng số đầu ngày (tỉ trọng của phiên trước)
  const J = [1];
  for (let k = 1; k < n; k++) {
    let r = 0;
    SNX.FUNDS.forEach(f => { r += wAt[k - 1][f] * (RA[k].nav[f] / RA[k - 1].nav[f] - 1); });
    J.push(J[k - 1] * (1 + r));
  }
  const scale = NOW / J[n - 1];
  const C = J.map(v => v * scale);

  // đỉnh/đáy động
  let ip = 0, ib = 0;
  for (let k = 1; k < n; k++) {
    if (C[k] > C[ip]) { ip = k; ib = k; }
    else if (C[k] < C[ib]) ib = k;
  }
  const PEAK = C[ip], BOT = C[ib];
  const peakF = {}, botF = {}, nowF = {};
  SNX.FUNDS.forEach(f => {
    peakF[f] = Math.max(...RA.slice(0, ib + 1).map(r => r.nav[f]));
    botF[f] = Math.min(...RA.slice(ip).map(r => r.nav[f]));
    nowF[f] = last.nav[f];
  });
  const atPeak = ip === n - 1;
  const newPeak = atPeak;

  // cửa sổ vẽ: từ dòng đỉnh (hoặc dòng liền trước nếu đỉnh là phiên cuối) tới nay
  const ws = Math.min(ip, n - 2);
  const R = RA.slice(ws), coreSeries = C.slice(ws);
  const iBot = ib - ws, iPk = ip - ws;

  const P = snxP();
  const B1 = PEAK * (1 - P.B1), B4 = BOT * (1 + P.B4), B5 = BOT * (1 + P.B5), C1 = BOT * (1 + P.C1), C2 = BOT * (1 + P.C2);

  let sV = 0, sM = 0;
  (onhand || []).forEach(r => {
    if (SNX.FUNDS.indexOf(r['Mã']) < 0) return;
    const q = parseVNNumber(r['Số lượng đang giữ']) || 0;
    let von = parseVNNumber(r['Tổng vốn']);
    if (isNaN(von)) von = q * (parseVNNumber(r['Giá vốn bình quân']) || 0);
    sV += von; sM += q * last.nav[r['Mã']];
  });
  const gap = sM > 0 ? sV / sM - 1 : NaN;

  // VNI: quy đổi cùng gốc với core tại ngày đỉnh; so biên độ tại đúng hai ngày đỉnh và đáy của core
  const vniPeak = RA[ip].vni, vniAtBot = RA[ib].vni;
  const k = vniPeak > 0 ? PEAK / vniPeak : 1;
  const vniScaled = R.map(r => (isNaN(r.vni) ? NaN : r.vni * k));
  const vniVals = RA.map(r => r.vni).filter(v => !isNaN(v));
  const vniNow = vniVals.length ? vniVals[vniVals.length - 1] : NaN;
  let vniLow = Infinity, vniLowDate = null;
  RA.slice(ip).forEach(r => { if (r.vni < vniLow) { vniLow = r.vni; vniLowDate = r.d; } });
  const vniDD = vniAtBot / vniPeak - 1, vniUp = vniNow / vniAtBot - 1;
  // VNI ex-Vin quy đổi cùng gốc với core tại ngày đỉnh
  const exPeak = RA[ip].ex, exAtBot = RA[ib].ex;
  const kEx = exPeak > 0 ? PEAK / exPeak : NaN;
  const exScaled = R.map(r => (r.ex > 0 && kEx > 0 ? r.ex * kEx : NaN));
  const exVals = RA.map(r => r.ex).filter(v => v > 0), exNow = exVals.length ? exVals[exVals.length - 1] : NaN;
  const exDD = exAtBot / exPeak - 1, exUp = exNow / exAtBot - 1;

  const ddCore = BOT / PEAK - 1, upCore = NOW / BOT - 1;
  const beta = [{ name: 'Core', dd: ddCore, up: upCore, core: true }].concat(SNX.FUNDS.map(f => ({
    name: SNX.LABEL[f], dd: botF[f] / peakF[f] - 1, up: nowF[f] / botF[f] - 1
  }))).concat(exPeak > 0 ? [{ name: 'VNI ex-Vin (xấp xỉ)', dd: exDD, up: exUp }] : []).map(b => Object.assign(b, { rdd: b.dd / vniDD, rup: b.up / vniUp }));

  return {
    S, R, RA, last, w, wAt, noUnits, units, val, peakF, botF, nowF, PEAK, BOT, NOW, coreSeries, iBot, iPk, newPeak, atPeak, seedUsed, unitSrc, H,
    P, B1, B4, B5, C1, C2, gap, k, vniScaled, exScaled, exDD, exUp, vinW: snxVinW(), vniNow, vniAtBot, vniLow, vniLowDate, vniPeak, vniDD, vniUp, ddCore, upCore, beta,
    fromPeak: NOW / PEAK - 1, fromBot: NOW / BOT - 1, needPeak: PEAK / NOW - 1,
    botDate: RA[ib].d, peakDate: RA[ip].d, nowDate: last.d, coreOf
  };
}

// ---- 3. Hồi quy kiểm tra sức khỏe quỹ (return ngày của quỹ ~ return ngày của VNI) ----
function snxOls(y, x) {
  const n = y.length;
  if (n < 5) return null;
  const mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) ** 2; }
  if (sxx === 0 || syy === 0) return null;
  const b = sxy / sxx, a = my - b * mx;
  let sse = 0; for (let i = 0; i < n; i++) sse += (y[i] - a - b * x[i]) ** 2;
  const sd = Math.sqrt(sse / Math.max(1, n - 2));
  return { n, a, b, corr: sxy / Math.sqrt(sxx * syy), r2: 1 - sse / syy, sd, sdY: Math.sqrt(syy / (n - 1)) };
}

// Trả danh sách đối tượng kiểm tra: mỗi mục {name, kind, pairs:[{i, date, ry, rx}], ...}
function snxHealth(M) {
  if (!M) return null;
  const S = M.S;                     // toàn bộ chuỗi (kể cả trước đỉnh nếu có)
  const items = [];
  const cols = SNX.FUNDS.map(f => ({ key: f, name: SNX.LABEL[f], kind: 'core' }))
    .concat(SNX.PEERS.map(c => ({ key: c, name: c, kind: 'peer' })))
    .concat(SNX.ETFS.map(c => ({ key: c, name: c, kind: 'etf' })))
    .concat(SNX.STOCKS.map(c => ({ key: c, name: c, kind: 'cp' })));
  const getV = (r, c) => (SNX.FUNDS.indexOf(c) >= 0 ? r.nav[c] : r.other[c]);
  cols.forEach(c => {
    const pairs = [];
    for (let i = 1; i < S.length; i++) {
      const y0 = getV(S[i - 1], c.key), y1 = getV(S[i], c.key);
      let x0, x1;
      if (c.kind === 'etf' || c.kind === 'cp') { x0 = S[i - 1].vniRaw; x1 = S[i].vniRaw; }   // giá sàn cùng ngày ↔ VNI cùng ngày của dòng
      else { x0 = S[i - 1].vni; x1 = S[i].vni; }                                           // quỹ mở: NAV phiên d−1 ↔ VNI phiên d−1
      if (!(y0 > 0 && y1 > 0 && x0 > 0 && x1 > 0)) continue;
      pairs.push({ i, d: S[i].d, ry: y1 / y0 - 1, rx: x1 / x0 - 1 });
    }
    const have = S.filter(r => getV(r, c.key) > 0).length;
    const res = { key: c.key, name: c.name, kind: c.kind, have, total: S.length, pairs };
    if (pairs.length >= 10) {
      const fit = snxOls(pairs.map(p => p.ry), pairs.map(p => p.rx));
      if (fit) {
        res.fit = fit;
        pairs.forEach(p => { p.z = (p.ry - fit.a - fit.b * p.rx) / (fit.sd || 1e-9); });
        const rec = pairs.slice(-60);
        const f60 = rec.length >= 20 ? snxOls(rec.map(p => p.ry), rec.map(p => p.rx)) : null;
        res.beta60 = f60 ? f60.b : NaN;
        const r20 = pairs.slice(-20).map(p => p.ry);
        const sd20 = r20.length >= 10 ? Math.sqrt(r20.reduce((s, v) => s + v * v, 0) / r20.length) : NaN;   // căn bình phương trung bình, bỏ trung bình
        res.vol20 = sd20; res.volAll = fit.sdY;
        res.volRatio = sd20 / (Math.sqrt(pairs.reduce((s, p) => s + p.ry * p.ry, 0) / pairs.length));
        const lastP = pairs[pairs.length - 1];
        res.lastP = lastP;
        res.lastIsLatest = lastP.i === S.length - 1;
        res.outliers = pairs.filter(p => Math.abs(p.z) > 3.5 && p.i >= S.length - 30);
        res.recentBad = pairs.filter(p => Math.abs(p.z) > 3.5 && p.i >= S.length - 5);
      }
    }
    // % từ đáy core (28/07) đến nay
    const iB = S.findIndex(r => r.d.getTime() === M.botDate.getTime());
    const vB = iB >= 0 ? getV(S[iB], c.key) : NaN, vN = getV(S[S.length - 1], c.key);
    res.sinceBot = (vB > 0 && vN > 0) ? vN / vB - 1 : NaN;
    items.push(res);
  });
  // VNI cùng kỳ
  const iB = S.findIndex(r => r.d.getTime() === M.botDate.getTime());
  const vniSinceBot = (iB >= 0 && S[iB].vni > 0 && S[S.length - 1].vni > 0) ? S[S.length - 1].vni / S[iB].vni - 1 : NaN;
  const missing = S.slice(-5).filter(r => !r.official).map(r => snxLab(r.d));
  return { items, vniSinceBot, missing };
}

function snxHealthChip(h) {
  if (!h.fit) return { t: h.have < 10 ? 'Thiếu dữ liệu' : 'Chưa tính được', c: 'wait' };
  if (h.recentBad && h.recentBad.length) return { t: 'NAV bất thường: kiểm tra', c: 'fall' };
  if (h.fit.corr < 0.5 && h.kind !== 'etf') return { t: 'Tương quan thấp', c: 'near' };
  if (isFinite(h.beta60) && Math.abs(h.beta60 - h.fit.b) / Math.max(0.05, Math.abs(h.fit.b)) > 0.35) return { t: 'Beta lệch khỏi lịch sử', c: 'near' };
  return { t: 'Bình thường', c: 'past' };
}

// ======================================================================
// CẢM BIẾN NAV — phần hiển thị (dựng HTML từ mô hình snxModel / snxHealth)
// ======================================================================
const SNX_C = { CT: '#2B7A9B', CL: '#D08A00', CA: '#A23B2A', CB: '#1E6B3A', INK: '#1B1F23', MUTE: '#4E5863', LINE: '#DAD8D1', CORE: '#1F4E79', VNI: '#6B7480' };
const SNX_CHIP_BASE = 'padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:normal;display:inline-block;';
const SNX_CHIP = {
  fall: SNX_CHIP_BASE + 'background:#FBE9E7;color:#8F2D1A', near: SNX_CHIP_BASE + 'background:#FFF1D6;color:#7A4B00',
  past: SNX_CHIP_BASE + 'background:#E3F1E8;color:#1E6B3A', manual: SNX_CHIP_BASE + 'background:#ECEFF2;color:#44505C',
  wait: SNX_CHIP_BASE + 'background:#F2F0EA;color:#4E5863'
};
const SNX_CARD = 'background:#FFFFFF;border:1px solid #DAD8D1;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:12px;';
const SNX_MONO = "font-family:'IBM Plex Mono',monospace;";
function snxEsc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function snxCardHead(title, note) {
  return '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:baseline"><h2 style="margin:0;font-size:18px;font-weight:600">' + title + '</h2>'
    + (note ? '<div style="font-size:13px;color:#4E5863">' + note + '</div>' : '') + '</div>';
}

// ---- Trạng thái core (chip đầu trang) ----
function snxState(M) {
  if (M.newPeak) return { t: 'Đỉnh mới: cần reset chu kỳ', k: 'near' };
  if (M.fromPeak > -M.P.B1 && M.BOT > M.B1) return { t: 'Nghỉ', k: 'wait' };
  if (M.fromBot < 0.0005) return { t: 'Đang rơi', k: 'fall' };
  if (M.fromBot < 0.05) return { t: 'Gần đáy', k: 'near' };
  if (M.fromBot < 0.10) return { t: 'Đã qua đáy', k: 'past' };
  return { t: 'Xác nhận hồi', k: 'past' };
}

// ---- Cảnh báo ----
function snxAlerts(M, H, ctx) {
  const a = [];
  const lvls = [['B4 (+' + snxPp(M.P.B4) + ')', M.B4], ['B5 (+' + snxPp(M.P.B5) + ')', M.B5], ['C1 (+' + snxPp(M.P.C1) + ')', M.C1], ['C2 (+' + snxPp(M.P.C2) + ')', M.C2]];
  const reached = lvls.filter(x => M.NOW >= x[1]);
  const next = lvls.find(x => M.NOW < x[1]);
  a.push({ tag: 'Core', text: 'Core ' + snxPc(M.fromBot) + ' từ đáy, ' + snxPc(M.fromPeak) + ' so với đỉnh.'
    + (reached.length ? ' Đã vượt ' + reached.map(x => x[0] + ' tại ' + snxFmt(x[1])).join(', ') + '.' : '')
    + (next ? ' Mốc kế tiếp ' + next[0] + ' tại ' + snxFmt(next[1]) + ' (cần thêm ' + snxF1((next[1] / M.NOW - 1) * 100) + '%).' : '') });
  const up = SNX.FUNDS.map(f => ({ f, u: M.nowF[f] / M.botF[f] - 1 }));
  const over10 = up.filter(x => x.u >= M.P.B5), over5 = up.filter(x => x.u >= M.P.B4 && x.u < M.P.B5), under5 = up.filter(x => x.u < M.P.B4);
  const lab = x => SNX.LABEL[x.f] + ' ' + snxPc(x.u);
  a.push({ tag: 'Từng quỹ', text: [over10.length ? 'Đã qua +' + snxPp(M.P.B5) + ' từ đáy riêng: ' + over10.map(lab).join(', ') + '.' : '',
    over5.length ? 'Qua +' + snxPp(M.P.B4) + ': ' + over5.map(lab).join(', ') + '.' : '',
    under5.length ? 'Chưa tới +' + snxPp(M.P.B4) + ': ' + under5.map(lab).join(', ') + '.' : ''].filter(Boolean).join(' ') });
  // dữ liệu
  const dt = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const stale = snxDays(M.nowDate, today);
  if (stale > 4) dt.push('NAV mới nhất là ngày ' + snxLabFull(M.nowDate) + ', đã ' + stale + ' ngày chưa có NAV mới.');
  if (H && H.missing.length) dt.push('NAV các ngày ' + H.missing.join(', ') + ' chưa đánh dấu chính thức (cột "Chính thức (Y)").');
  if (H) {
    const bad = H.items.filter(h => h.recentBad && h.recentBad.length);
    if (bad.length) dt.push('Phiên gần đây lệch bất thường so với VNI: ' + bad.map(h => h.name + ' (' + h.recentBad.map(p => snxLab(p.d) + ' z=' + p.z.toFixed(1).replace('.', ',')).join('; ') + ')').join(', ') + '. Kiểm tra NAV trước khi hành động.');
  }
  if (M.noUnits) dt.push('Onhand thiếu số CCQ, đang dùng tỉ trọng dự phòng 51,1/27,2/14,3/7,4.');
  a.push({ tag: 'Dữ liệu', text: dt.length ? dt.join(' ') : 'NAV tới ' + snxLabFull(M.nowDate) + ' đã chính thức, không thấy phiên nào lệch bất thường so với VNI.' });
  // lệch tỉ trọng
  const big = SNX.FUNDS.slice().sort((x, y) => M.w[y] - M.w[x])[0];
  const bigUp = M.nowF[big] / M.botF[big] - 1;
  const others = SNX.FUNDS.filter(f => f !== big).map(f => SNX.LABEL[f] + ' ' + snxPc(M.nowF[f] / M.botF[f] - 1)).join(', ');
  const t = snxTargets(M);
  const dev = [['DCDS', M.w['DCDS'], t.DCDS], ['BCF', M.w['VCBF-BCF'], t['VCBF-BCF']], ['VinaCapital', M.w['VESAF'] + M.w['VMEEF'], t.VINA]]
    .map(x => x[0] + ' ' + (x[1] > x[2] ? '+' : '−') + Math.abs((x[1] - x[2]) * 100).toFixed(0) + ' điểm %').join(', ');
  a.push({ tag: 'Lệch tỉ trọng', text: 'Core ' + snxPc(M.fromBot) + ' từ đáy bị ' + SNX.LABEL[big] + ' kéo: chiếm ' + snxF1(M.w[big] * 100) + '% nhưng chỉ ' + snxPc(bigUp) + '; còn lại ' + others + '. So với mục tiêu 40/30/30: ' + dev + '.' });
  return a;
}
function snxTargets(M) {
  const vina = M.w['VESAF'] + M.w['VMEEF'];
  const tgt = { 'DCDS': SNX.TARGET['DCDS'], 'VCBF-BCF': SNX.TARGET['VCBF-BCF'], 'VINA': SNX.TARGET['VINA'] };
  tgt['VESAF'] = SNX.TARGET['VINA'] * (vina > 0 ? M.w['VESAF'] / vina : 0.5);
  tgt['VMEEF'] = SNX.TARGET['VINA'] - tgt['VESAF'];
  return tgt;
}

// ---- Thanh trượt ----
function snxSlider(M) {
  const SPAN = Math.max(M.PEAK - M.BOT, 1), pos = v => (v - M.BOT) / SPAN * 100;
  const pN = pos(M.NOW).toFixed(2);
  const zb = 'position:absolute;top:98px;height:32px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;letter-spacing:0.08em;white-space:nowrap;box-sizing:border-box;';
  const C = SNX_C;
  const sw = c => 'display:inline-block;width:14px;height:10px;border-radius:3px;margin-right:6px;background:' + c;
  const zoneNow = M.NOW <= M.B5 ? 'vùng xả tụ + DCA (app quỹ)' : (M.NOW < M.C1 ? 'vùng DCA (Fmarket)' : 'vùng chốt lãi');
  const gC = (typeof M.gap === 'number' && !isNaN(M.gap)) ? M.gap : NaN;
  const NC = isNaN(gC) ? null : M.NOW * (1 + gC);   // NAV core = mức NAV thực mà tại đó giá trị core = vốn
  const pNC = NC == null ? null : Math.max(0, Math.min(100, pos(NC))).toFixed(2);
  const CNC = '#7A4B00';
  let h = '<div style="position:relative;height:' + (NC == null ? 236 : 312) + 'px;margin:0 48px">';
  h += '<div style="' + zb + 'left:0;border-radius:10px 0 0 10px;background:' + C.CT + ';color:#FFFFFF;width:' + pos(M.B5).toFixed(2) + '%">XẢ TỤ + DCA · app quỹ</div>';
  h += '<div style="' + zb + 'left:' + pos(M.B5).toFixed(2) + '%;width:' + (pos(M.C1) - pos(M.B5)).toFixed(2) + '%;background:#DAD8D1;color:#4E5863">VÙNG DCA · Fmarket</div>';
  h += '<div style="' + zb + 'border-radius:0 10px 10px 0;background:' + C.CL + ';color:#1B1F23;left:' + pos(M.C1).toFixed(2) + '%;width:' + (100 - pos(M.C1)).toFixed(2) + '%">VÙNG CHỐT LÃI</div>';
  const tk = [
    { v: M.BOT, l1: 'Đáy · ' + snxLab(M.botDate), c: C.CB }, { v: M.B4, l1: 'B4 +' + snxPp(M.P.B4), c: C.CB },
    { v: M.B1, l1: 'B1 −' + snxPp(M.P.B1), c: C.CA }, { v: M.B5, l1: 'B5 +' + snxPp(M.P.B5), c: C.CB },
    { v: M.C1, l1: 'C1 +' + snxPp(M.P.C1), c: C.CB }, { v: M.PEAK, l1: 'Đỉnh · ' + snxLab(M.peakDate), c: C.CA }];
  tk.forEach(t => {
    const p = pos(t.v).toFixed(2);
    const top = t.c === C.CA ? 0 : 46;   // dòng trên: mốc theo đỉnh; dòng dưới: mốc theo đáy
    if (t.c === C.CA) h += '<div style="position:absolute;top:36px;left:' + p + '%;width:0;height:62px;border-left:1px dashed ' + t.c + '"></div>';
    h += '<div style="position:absolute;top:' + top + 'px;left:' + p + '%;transform:translateX(-50%);text-align:center;font-size:12px;line-height:1.35;' + SNX_MONO + 'color:' + t.c + ';white-space:nowrap"><div style="font-weight:600">' + t.l1 + '</div><div>' + snxFmt(t.v) + '</div></div>';
    h += '<div style="position:absolute;top:88px;left:' + p + '%;margin-left:-7px;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:10px solid ' + t.c + '"></div>';
  });
  const arrow = (text, left, width, col, headLeft) =>
    '<div style="position:absolute;top:152px;left:' + left + ';width:' + width + ';height:3px;background:' + col + '"></div>'
    + '<div style="position:absolute;top:146px;left:' + headLeft + ';margin-left:-12px;width:0;height:0;border-top:7px solid transparent;border-bottom:7px solid transparent;border-left:12px solid ' + col + '"></div>'
    + '<div style="position:absolute;top:162px;left:' + left + ';width:' + width + ';text-align:center;font-size:13px;font-weight:600;white-space:nowrap;color:' + col + '">' + text + '</div>';
  h += arrow(snxPc(M.fromBot) + ' từ đáy', '0', pN + '%', C.CB, pN + '%');
  h += arrow(snxPc(M.fromPeak) + ' so với đỉnh', pN + '%', (100 - pos(M.NOW)).toFixed(2) + '%', C.CA, '100%');
  h += '<div style="position:absolute;top:142px;left:' + pN + '%;width:2px;height:58px;margin-left:-1px;background:#1B1F23"></div>';
  h += '<div style="position:absolute;top:132px;left:' + pN + '%;margin-left:-7px;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:10px solid #1B1F23"></div>';
  h += '<div style="position:absolute;top:200px;left:' + pN + '%;transform:translateX(-50%);background:#1B1F23;color:#FFFFFF;padding:4px 10px;border-radius:6px;' + SNX_MONO + 'font-size:13px;font-weight:500;white-space:nowrap">NAV thực ' + snxFmt(M.NOW) + '</div>';
  if (NC != null) {
    const wPx = 'width:' + Math.max(0, parseFloat(pNC) - parseFloat(pN)).toFixed(2) + '%';
    h += '<div style="position:absolute;top:132px;left:' + pNC + '%;height:140px;border-left:2px dashed ' + CNC + '"></div>';
    h += '<div style="position:absolute;top:250px;left:' + pN + '%;' + wPx + ';height:0;border-top:2px solid ' + CNC + '"></div>';
    h += '<div style="position:absolute;top:243px;left:' + pN + '%;height:16px;border-left:2px solid ' + CNC + '"></div>';
    h += '<div style="position:absolute;top:258px;left:' + pN + '%;' + wPx + ';text-align:center;font-size:13px;font-weight:600;white-space:nowrap;color:' + CNC + '">cần ' + snxPc2(gC) + ' để hòa vốn (gap)</div>';
    h += '<div style="position:absolute;top:276px;left:' + pNC + '%;transform:translateX(-50%);background:#FFF1D6;color:' + CNC + ';border:1.5px solid ' + CNC + ';padding:4px 10px;border-radius:6px;' + SNX_MONO + 'font-size:13px;font-weight:500;white-space:nowrap">NAV core (hòa vốn) ' + snxFmt(NC) + '</div>';
  }
  h += '</div>';
  const legend = [
    [C.CT, 'Vùng xả tụ + DCA: đáy tới B5 (≤ ' + snxFmt(M.B5) + '). DCA chạy song song, mua trên app quỹ từ 01/11/26 (TCBS dừng mua)'],
    ['#DAD8D1', 'Vùng DCA, mua trên Fmarket: B5 tới C1, hết tụ (' + snxFmt(M.B5) + ' – ' + snxFmt(M.C1) + ')'],
    [C.CL, 'Vùng chốt lãi: từ C1 (≥ ' + snxFmt(M.C1) + '), không mua. Nạp tụ: chuyển đổi sang TP trên app quỹ và Fmarket, tại nơi giữ lô']];
  if (NC != null) legend.push([CNC, 'NAV thực = giá trị thị trường của core hôm nay. NAV core (hòa vốn) = NAV thực × (1 + gap) = mức NAV thực mà tại đó giá trị core bằng vốn; trái mốc này là lỗ, phải mốc này là lãi']);
  return '<div style="' + SNX_CARD.replace('padding:20px', 'padding:20px 28px 16px') + '">'
    + snxCardHead('Vị trí NAV core giữa đáy và đỉnh', 'Thanh trượt từ đáy (min) tới đỉnh (max)') + h
    + '<div style="display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:#1B1F23">' + legend.map(g => '<span><span style="' + sw(g[0]) + '"></span>' + g[1] + '</span>').join('') + '</div>'
    + '<div style="display:flex;flex-direction:column;gap:2px;font-size:12px;color:#4E5863"><div>Cần ' + snxPc(M.needPeak) + ' để về đỉnh. Hiện ở ' + zoneNow + '.</div>'
    + '<div>Các điểm B1–B5, C1–C3 xem theo bảng Quy tắc hành động bên dưới.</div>'
    + '<div>Điểm chốt lãi C2 (+' + snxPp(M.P.C2) + ': ' + snxFmt(M.C2) + ') nằm ngoài thanh, chỉ đạt khi vượt đỉnh cũ. C3 (phân kỳ âm) là tín hiệu bật tay, không có điểm giá trên thanh.</div></div></div>';
}

// ---- Bảng quy tắc ----
function snxRules(M, ctx) {
  const gapTxt = isNaN(M.gap) ? '—' : (M.gap * 100).toFixed(1).replace('.', ',') + '%';
  const gapOk = !isNaN(M.gap) && M.gap < SNX.GAP_LIMIT;
  const b1 = M.BOT <= M.B1;
  const manual = (st) => st;
  const dist = (thr) => 'core ≥ ' + snxFmt(thr) + ' (+' + snxF1((thr / M.NOW - 1) * 100) + '%)';
  const rows = [
    ['B1', 'Core −' + snxPp(M.P.B1) + ' từ đỉnh', 'Bắt đầu xả tụ bù: 70% số dư chia đều 12 tháng, 30% làm van', b1 ? 'Đã kích hoạt (đáy ' + snxPc(M.BOT / M.PEAK - 1) + ', nay ' + snxPc(M.fromPeak) + ')' : 'Chờ: core ≤ ' + snxFmt(M.B1), b1 ? 'fall' : 'wait', b1 && M.NOW < M.B5],
    ['B2', 'Mỗi tháng trong chu kỳ', 'Xả 1/12 phần 70%', b1 ? (M.NOW >= M.B5 ? 'Dừng: B5 đã đạt' : 'Đang chạy') : 'Chưa bắt đầu', b1 && M.NOW < M.B5 ? 'fall' : 'wait', false],
    ['B3', 'Gap core > 8%', 'Xả van 5% mỗi tháng', gapOk ? 'Chưa: gap core ≈ ' + gapTxt : 'Đạt: gap core ≈ ' + gapTxt, gapOk ? 'wait' : 'near', false],
    ['B4', 'Core +' + snxPp(M.P.B4) + ' từ đáy và gap < 8%', 'Xả hết van', (M.NOW >= M.B4 && gapOk) ? 'Đạt: ' + snxFmt(M.NOW) + ' ≥ ' + snxFmt(M.B4) + ' · gap ≈ ' + gapTxt : 'Chờ: ' + dist(M.B4) + ' · gap ≈ ' + gapTxt, (M.NOW >= M.B4 && gapOk) ? 'near' : 'wait', M.NOW >= M.B4 && gapOk && M.NOW < M.B5],
    ['B5', 'Core +' + snxPp(M.P.B5) + ' từ đáy', 'Xả hết tụ còn lại, reset đỉnh và đáy', M.NOW >= M.B5 ? 'Đạt: xả hết tụ, reset đỉnh/đáy (app chưa tự reset)' : 'Kế tiếp: ' + dist(M.B5), M.NOW >= M.B5 ? 'near' : 'wait', M.NOW >= M.B5 && M.NOW < M.C1],
    ['C1', 'Core +' + snxPp(M.P.C1) + ' từ đáy', 'Cắt lời 10% về tụ', M.NOW >= M.C1 ? 'Đạt' : 'Chờ: ' + dist(M.C1), M.NOW >= M.C1 ? 'near' : 'wait', M.NOW >= M.C1 && M.NOW < M.C2],
    ['C2', 'Core +' + snxPp(M.P.C2) + ' từ đáy', 'Cắt lời thêm 20%', M.NOW >= M.C2 ? 'Đạt' : 'Chờ: ' + dist(M.C2), M.NOW >= M.C2 ? 'near' : 'wait', M.NOW >= M.C2],
    ['C3', 'Phân kỳ âm (W/D1)', 'Cắt 30%; gộp 50% nếu trước +' + snxPp(M.P.C2) + '; không cắt nếu trước +' + snxPp(M.P.C1), 'Nhập tay', 'manual', false],
    ['Sàn', 'Tỉ trọng core', 'Không dưới 40%', (M.TU && M.TU.val > 0) ? (M.SUM_VAL / (M.SUM_VAL + M.TU.val) >= 0.4 ? 'Đạt: core ' : 'Dưới sàn: core ') + snxF1(M.SUM_VAL / (M.SUM_VAL + M.TU.val) * 100) + '%' : 'Chưa tính (chưa có quỹ TP trong Onhand)', (M.TU && M.TU.val > 0) ? (M.SUM_VAL / (M.SUM_VAL + M.TU.val) >= 0.4 ? 'near' : 'wait') : 'manual', false]];
  let t = '<table style="width:100%;min-width:760px;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;color:#4E5863;font-size:12px;text-transform:uppercase;letter-spacing:0.04em">'
    + '<th style="padding:8px 10px;border-bottom:1px solid #DAD8D1;width:60px">Mã</th><th style="padding:8px 10px;border-bottom:1px solid #DAD8D1">Điều kiện</th><th style="padding:8px 10px;border-bottom:1px solid #DAD8D1">Hành động</th><th style="padding:8px 10px;border-bottom:1px solid #DAD8D1;width:260px">Hiện tại</th></tr></thead><tbody>';
  rows.forEach(r => {
    t += '<tr style="' + (r[5] ? 'background:#FFF8E6' : '') + '"><td style="padding:10px;border-bottom:1px solid #ECEAE3;' + SNX_MONO + 'font-weight:500">' + r[0] + '</td>'
      + '<td style="padding:10px;border-bottom:1px solid #ECEAE3">' + r[1] + '</td><td style="padding:10px;border-bottom:1px solid #ECEAE3">' + r[2] + '</td>'
      + '<td style="padding:10px;border-bottom:1px solid #ECEAE3"><span style="' + SNX_CHIP[r[4]] + '">' + r[3] + '</span></td></tr>';
  });
  t += '</tbody></table>';
  return '<div style="' + SNX_CARD + '">' + snxCardHead('Quy tắc hành động', 'Tính trên NAV core chung. Dòng nền vàng là mốc vừa đạt.')
    + '<div style="overflow-x:auto">' + t + '</div>'
    + '<div style="font-size:12px;color:#4E5863">Gap core lấy từ Onhand (giá vốn bình quân so với giá trị theo NAV mới nhất). Phân kỳ âm (C3) là ô bật tay. Trạng thái B2–B5 chỉ suy ra từ giá, app chưa có sổ ghi xả tụ nên chưa biết đã xả bao nhiêu.</div></div>';
}

// ---- Chart core vs VNI + thanh ngày ----
function snxExLine(M) {
  if (!M.exScaled || !(M.exScaled.filter(v => !isNaN(v)).length > 1)) return '';
  const w = M.vinW, inp = (k, v) => '<input type="number" step="0.5" min="0" max="50" value="' + (v * 100).toFixed(1) + '" onchange="snxSetVinW(\'' + k + '\', this.value)" style="width:56px;border:1px solid #DAD8D1;border-radius:6px;padding:2px 6px;font:inherit;font-size:13px">';
  const pc = v => (isNaN(v) ? '—' : (v >= 0 ? '+' : '−') + snxF1(Math.abs(v) * 100) + '%');
  return '<div style="display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;font-size:13px;color:#4E5863">'
    + '<span>Từ đỉnh core tới đáy: Core <b style="' + SNX_MONO + 'color:#1B1F23">' + pc(M.ddCore) + '</b> · VNI <b style="' + SNX_MONO + 'color:#1B1F23">' + pc(M.vniDD) + '</b> · VNI ex-Vin <b style="' + SNX_MONO + 'color:#B4560A">' + pc(M.exDD) + '</b></span>'
    + '<span>Từ đáy tới nay: Core <b style="' + SNX_MONO + 'color:#1B1F23">' + pc(M.upCore) + '</b> · VNI <b style="' + SNX_MONO + 'color:#1B1F23">' + pc(M.vniUp) + '</b> · VNI ex-Vin <b style="' + SNX_MONO + 'color:#B4560A">' + pc(M.exUp) + '</b></span>'
    + '<span style="margin-left:auto">Tỉ trọng VIC ' + inp('VIC', w.VIC) + '% · VHM ' + inp('VHM', w.VHM) + '% trong VNI ở dòng đầu NAV daily</span></div>'
    + '<div style="font-size:12px;color:#4E5863">VNI ex-Vin chỉ là xấp xỉ: lấy lợi suất ngày VNI trừ phần đóng góp của VIC và VHM (giá sàn cùng ngày), tỉ trọng chạy theo giá từ mức bạn nhập. Chưa gồm VRE, VPL; muốn chính xác hơn nhập chỉ số ex-Vin thật. Không dùng làm điều kiện B1–C3.</div>';
}

function snxChart(M) {
  // từ dòng đỉnh hiện tại tới nay (đỉnh/đáy động từ chuỗi); dòng seed chỉ có khi NAV daily chưa lùi tới 27/02
  const pts = M.R.map((r, i) => ({ d: r.d, c: M.coreSeries[i], v: M.vniScaled[i], e: M.exScaled ? M.exScaled[i] : NaN, seed: !!r.seed }));
  const n = pts.length;
  const L = 52, Rr = 780, T = 14, B = 290;
  const maxV = Math.max(M.C2, M.PEAK, ...pts.map(p => isNaN(p.v) ? 0 : p.v), ...pts.map(p => isNaN(p.e) ? 0 : p.e));
  const minV = Math.min(M.BOT, ...pts.map(p => p.c), ...pts.map(p => isNaN(p.v) ? 1e12 : p.v), ...pts.map(p => isNaN(p.e) ? 1e12 : p.e));
  const LO = Math.floor((minV - 1500) / 5000) * 5000, HI = Math.ceil((maxV + 1500) / 5000) * 5000;
  const xi = i => L + (Rr - L) * i / (n - 1), yv = v => B - (B - T) * (v - LO) / (HI - LO);
  const path = (get, from) => { let s = '', started = false; for (let i = from; i < n; i++) { const v = get(pts[i]); if (isNaN(v)) continue; s += (started ? 'L' : 'M') + xi(i).toFixed(1) + ' ' + yv(v).toFixed(1) + ' '; started = true; } return s; };
  const s0 = pts[0].seed ? 1 : 0;
  const coreD = path(p => p.c, s0), vniD = path(p => p.v, s0), exD = path(p => p.e, s0);
  const gapCore = !pts[0].seed ? '' : 'M' + xi(0).toFixed(1) + ' ' + yv(pts[0].c).toFixed(1) + ' L' + xi(1).toFixed(1) + ' ' + yv(pts[1].c).toFixed(1);
  const gapVni = (!pts[0].seed || isNaN(pts[1].v)) ? '' : 'M' + xi(0).toFixed(1) + ' ' + yv(pts[0].v).toFixed(1) + ' L' + xi(1).toFixed(1) + ' ' + yv(pts[1].v).toFixed(1);
  let grid = '', ylab = '';
  for (let v = LO + 5000; v < HI; v += 5000) { grid += 'M' + L + ' ' + yv(v).toFixed(1) + ' H' + Rr + ' '; ylab += '<text x="42" y="' + (yv(v) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#4E5863" font-family="IBM Plex Mono, monospace">' + snxFmt(v) + '</text>'; }
  const xt = [0, Math.round((n - 1) / 5), Math.round(2 * (n - 1) / 5), Math.round(3 * (n - 1) / 5), Math.round(4 * (n - 1) / 5), n - 1];
  const xlab = xt.map(i => '<text x="' + xi(i).toFixed(1) + '" y="310" text-anchor="middle" font-size="11" fill="#4E5863" font-family="IBM Plex Mono, monospace">' + snxLab(pts[i].d) + '</text>').join('');
  const lvl = (v, label, c, dash, w) => '<line x1="52" x2="780" y1="' + yv(v).toFixed(1) + '" y2="' + yv(v).toFixed(1) + '" stroke="' + c + '" stroke-width="' + w + '" stroke-dasharray="' + dash + '"></line>'
    + '<text x="786" y="' + (yv(v) + 4).toFixed(1) + '" font-size="11" font-weight="600" fill="' + c + '" font-family="IBM Plex Sans, sans-serif">' + label + '</text>';
  let svg = '<svg viewBox="0 0 900 396" style="width:100%;height:auto;display:block" role="img" aria-label="NAV core chung và VNI quy đổi">';
  svg += '<rect x="52" y="' + T + '" width="728" height="' + (yv(M.PEAK) - T).toFixed(1) + '" fill="#D08A00" fill-opacity="0.12"></rect>';
  svg += '<text x="60" y="' + (T + 18) + '" font-size="12" font-weight="600" fill="#8A5A00" font-family="IBM Plex Sans, sans-serif">VÙNG CHỐT LÃI C2 · C3 (ngoài thanh trượt)</text>';
  svg += '<text x="60" y="' + (yv(M.C2) + 40).toFixed(1) + '" font-size="11" fill="#8A5A00" font-family="IBM Plex Sans, sans-serif">C3: phân kỳ âm, tín hiệu bật tay, không có điểm giá</text>';
  svg += '<path d="' + grid + '" stroke="#E6E4DD" stroke-width="1" fill="none"></path>' + ylab + xlab;
  svg += lvl(M.PEAK, 'Đỉnh: ' + snxFmt(M.PEAK), SNX_C.CA, '6 4', 1.3) + lvl(M.NOW, 'Hiện tại: ' + snxFmt(M.NOW), SNX_C.INK, 'none', 1.4)
    + lvl(M.BOT, 'Đáy: ' + snxFmt(M.BOT), SNX_C.CB, '6 4', 1.3) + lvl(M.C2, 'C2 +' + snxPp(M.P.C2) + ': ' + snxFmt(M.C2), '#8A5A00', '2 3', 1.3);
  svg += '<path d="' + gapVni + '" fill="none" stroke="#B5BBC2" stroke-width="1.2" stroke-dasharray="2 3"></path><path d="' + vniD + '" fill="none" stroke="#6B7480" stroke-width="1.6" stroke-dasharray="5 4"></path>';
  const lastV = pts[n - 1].v;
  if (!isNaN(lastV)) svg += '<text x="786" y="' + (yv(lastV) + 4).toFixed(1) + '" font-size="11" fill="#6B7480" font-family="IBM Plex Sans, sans-serif">VNI quy đổi: ' + snxFmt(lastV) + '</text>';
  svg += '<path d="' + exD + '" fill="none" stroke="#B4560A" stroke-width="1.8" stroke-dasharray="1 3" stroke-linecap="round"></path>';
  const lastE = pts[n - 1].e;
  if (!isNaN(lastE)) svg += '<text x="786" y="' + (yv(lastE) + (Math.abs(yv(lastE) - yv(lastV)) < 12 ? 16 : 4)).toFixed(1) + '" font-size="11" fill="#B4560A" font-family="IBM Plex Sans, sans-serif">VNI ex-Vin: ' + snxFmt(lastE) + '</text>';
  svg += '<path d="' + gapCore + '" fill="none" stroke="#7F9DB8" stroke-width="1.6" stroke-dasharray="2 3"></path><path d="' + coreD + '" fill="none" stroke="#1F4E79" stroke-width="2.4" stroke-linejoin="round"></path>';
  svg += '<circle cx="' + xi(n - 1).toFixed(1) + '" cy="' + yv(M.NOW).toFixed(1) + '" r="5" fill="#1F4E79" stroke="#FFFFFF" stroke-width="2"></circle>';
  const iB = M.iBot;
  const xP = xi(M.iPk), xB = xi(iB), xN = xi(n - 1);
  svg += '<rect x="' + xP.toFixed(1) + '" y="336" width="' + (xB - xP).toFixed(1) + '" height="18" fill="#E8BDB5"></rect><text x="' + ((xP + xB) / 2).toFixed(1) + '" y="349" text-anchor="middle" font-size="10" font-weight="600" fill="#1B1F23" font-family="IBM Plex Sans, sans-serif">' + snxLab(M.peakDate).slice(0,5) + ' → ' + snxLab(M.botDate).slice(0,5) + '</text>';
  svg += '<rect x="' + xB.toFixed(1) + '" y="336" width="' + (xN - xB).toFixed(1) + '" height="18" fill="#A9CDB6"></rect><text x="' + ((xB + xN) / 2).toFixed(1) + '" y="349" text-anchor="middle" font-size="10" font-weight="600" fill="#1B1F23" font-family="IBM Plex Sans, sans-serif">' + snxLab(M.botDate).slice(0,5) + ' → ' + snxLab(M.nowDate).slice(0,5) + '</text>';
  const tri = x => 'M' + (x - 6).toFixed(1) + ' 324 L' + (x + 6).toFixed(1) + ' 324 L' + x.toFixed(1) + ' 334 Z';
  [[xP, SNX_C.CA, 'Đỉnh · ' + snxLab(M.peakDate), xP + 24, 372], [xB, SNX_C.CB, 'Đáy · ' + snxLab(M.botDate), xB, 372], [xN, SNX_C.INK, 'Nay · ' + snxLab(M.nowDate), xN - 40, 387]].forEach(m => {
    svg += '<path d="' + tri(m[0]) + '" fill="' + m[1] + '"></path><text x="' + m[3].toFixed(1) + '" y="' + m[4] + '" text-anchor="middle" font-size="11" font-weight="600" fill="' + m[1] + '" font-family="IBM Plex Mono, monospace">' + m[2] + '</text>';
  });
  svg += '</svg>';
  const dDown = snxDays(M.peakDate, M.botDate), dUp = snxDays(M.botDate, M.nowDate);
  const firstD = M.S[0].d;
  return '<div style="' + SNX_CARD + '">'
    + '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px"><h2 style="margin:0;font-size:18px;font-weight:600">NAV core chung và VNI</h2>'
    + '<div style="display:flex;flex-wrap:wrap;gap:16px;font-size:13px;color:#4E5863"><span><span style="display:inline-block;width:18px;height:3px;background:#1F4E79;vertical-align:middle;margin-right:6px"></span>Core (Σ tỉ trọng × NAV, đồng)</span>'
    + '<span><span style="display:inline-block;width:18px;height:0;border-top:2px dashed #6B7480;vertical-align:middle;margin-right:6px"></span>VNI quy đổi cùng gốc tại đỉnh ' + snxLab(M.peakDate) + '</span>'
    + '<span><span style="display:inline-block;width:18px;height:0;border-top:2px dotted #B4560A;vertical-align:middle;margin-right:6px"></span>VNI ex-Vin (xấp xỉ)</span></div></div>'
    + svg
    + snxExLine(M)
    + '<div style="font-size:12px;color:#4E5863">Core là chỉ số liên kết theo lợi suất ngày, trọng số từng ngày là tỉ trọng thực (số CCQ × NAV), nên mua hoặc bán chỉ đổi trọng số từ phiên sau, không đổi đỉnh/đáy quá khứ; ngày cuối neo bằng Σ tỉ trọng hiện tại × NAV. Đỉnh ' + snxLabFull(M.peakDate) + ' và đáy ' + snxLabFull(M.botDate) + ' tự chạy theo chuỗi: giá vượt đỉnh thì đỉnh chuyển sang ngày mới, thủng đáy thì đáy chuyển sang ngày mới (' + dDown + ' ngày giảm, ' + dUp + ' ngày hồi). VNI nhân hệ số để trùng core tại ngày đỉnh. NAV daily bắt đầu từ ' + snxLabFull(firstD) + (M.seedUsed ? '; chưa lùi tới đỉnh 27/02 nên điểm đầu là hằng số seed và đoạn nối chấm chỉ minh họa. Điền NAV daily lùi về trước 27/02 để bỏ seed.' : '.') + '</div></div>';
}

function snxLog(M) {
  const e = (date, title, note) => '<div style="border:1px solid #E6E4DD;border-radius:8px;padding:12px 14px;display:flex;flex-direction:column;gap:4px"><div style="font-size:12px;color:#4E5863;' + SNX_MONO + '">' + date + '</div><div style="font-size:15px;font-weight:600">' + title + '</div><div style="font-size:13px;color:#4E5863">' + note + '</div></div>';
  return '<div style="' + SNX_CARD + '">' + snxCardHead('Nhật ký đỉnh và đáy (tự ghi)') + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px">'
    + e(snxLabFull(M.peakDate), 'Đỉnh core: ' + snxFmt(M.PEAK), 'Đỉnh động của chuỗi core (tỉ trọng thực). Vượt đỉnh thì chuyển sang ngày mới. Mọi mốc −' + snxPp(M.P.B1) + ' tính từ đây.')
    + e(snxLabFull(M.botDate), 'Đáy core: ' + snxFmt(M.BOT), 'Thấp hơn đỉnh ' + snxF1(Math.abs(M.BOT / M.PEAK - 1) * 100) + '%. Mọi mốc +' + snxPp(M.P.B4) + ', +' + snxPp(M.P.B5) + ', +' + snxPp(M.P.C1) + ', +' + snxPp(M.P.C2) + ' tính từ đây.') + '</div></div>';
}

// ---- Bảng độ lệch & beta so với VNI ----
function snxBeta(M) {
  let t = '<table style="width:100%;min-width:640px;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;color:#4E5863;font-size:12px;text-transform:uppercase;letter-spacing:0.04em">'
    + ['Đối tượng', 'Giảm đỉnh tới đáy', 'Hệ số giảm', 'Hồi từ đáy tới nay', 'Hệ số hồi'].map(h => '<th style="padding:8px 10px;border-bottom:1px solid #DAD8D1">' + h + '</th>').join('') + '</tr></thead><tbody>';
  const td = (v, mono) => '<td style="padding:10px;border-bottom:1px solid #ECEAE3;' + (mono ? SNX_MONO : 'font-weight:600') + '">' + v + '</td>';
  const x = v => v.toFixed(2).replace('.', ',') + '×';
  M.beta.forEach(b => { t += '<tr style="' + (b.core ? 'background:#F4F8FC' : '') + '">' + td(b.name) + td(snxPc(b.dd), 1) + td(x(b.rdd), 1) + td(snxPc(b.up), 1) + td(x(b.rup), 1) + '</tr>'; });
  t += '<tr>' + td('VNI') + td(snxPc(M.vniDD), 1) + td('1,00×', 1) + td(snxPc(M.vniUp), 1) + td('1,00×', 1) + '</tr></tbody></table>';
  return '<div style="' + SNX_CARD + '">' + snxCardHead('Độ lệch và beta so với VNI (từ đỉnh core tới nay)', 'Hệ số = mức giảm hoặc hồi của quỹ / mức của VNI trong cùng khoảng')
    + '<div style="overflow-x:auto">' + t + '</div>'
    + '<div style="font-size:12px;color:#4E5863">VNI so tại đúng hai ngày của core: ngày đỉnh core (' + snxLabFull(M.peakDate) + ' = ' + String(M.vniPeak.toFixed(1)).replace('.', ',') + (M.seedUsed && M.peakDate.getTime() === snxDate(SNX.SEED.peakDate).getTime() ? ', hằng số seed' : '') + ') và ngày đáy core (' + snxLabFull(M.botDate) + ' = ' + String(M.vniAtBot.toFixed(1)).replace('.', ',') + '); hiện ' + String(M.vniNow.toFixed(1)).replace('.', ',')
    + '. Đáy thấp nhất của VNI từ ngày đỉnh là ' + String(M.vniLow.toFixed(1)).replace('.', ',') + ' (' + snxLabFull(M.vniLowDate) + '), thấp hơn ngày đáy core, nên hệ số giảm sẽ nhỏ hơn nếu lấy đáy đó. Hệ số hồi mới ở đoạn đầu của nhịp hồi, chưa ổn định.</div></div>';
}

// ======================================================================
// CẢM BIẾN NAV — tỉ trọng, từng quỹ, sức khỏe quỹ, form ghi NAV, hàm render tổng
// ======================================================================
function snxWeights(M, ipBal) {
  const t = snxTargets(M);
  const segSt = (w, bg, fg) => 'width:' + w + '%;background:' + bg + ';color:' + fg + ';display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;box-sizing:border-box;border-right:2px solid #FFFFFF';
  const cD = '#1F4E79', cB = '#2B7A9B', cV = '#6E8F3E', cM = '#B7C77F';
  const seg = (w, bg, fg, text) => '<div style="' + segSt(w, bg, fg) + '">' + text + '</div>';
  const pc0 = v => (v * 100).toFixed(0) + '%';
  const tgtBar = seg(t['DCDS'] * 100, cD, '#fff', 'DCDS ' + pc0(t['DCDS'])) + seg(t['VCBF-BCF'] * 100, cB, '#fff', 'VCBF-BCF ' + pc0(t['VCBF-BCF']))
    + seg(t['VESAF'] * 100, cV, '#fff', 'VESAF ' + (t['VESAF'] * 100).toFixed(0) + '%') + seg(t['VMEEF'] * 100, cM, '#1B1F23', (t['VMEEF'] * 100).toFixed(0) + '%');
  const actBar = seg(M.w['DCDS'] * 100, cD, '#fff', 'DCDS ' + pc0(M.w['DCDS'])) + seg(M.w['VCBF-BCF'] * 100, cB, '#fff', 'BCF ' + pc0(M.w['VCBF-BCF']))
    + seg(M.w['VESAF'] * 100, cV, '#fff', 'VESAF ' + pc0(M.w['VESAF'])) + seg(M.w['VMEEF'] * 100, cM, '#1B1F23', pc0(M.w['VMEEF']));
  const vinaA = M.w['VESAF'] + M.w['VMEEF'];
  const dv = (name, a, tg) => '<span style="font-weight:600;color:' + (a > tg ? '#8F2D1A' : '#1E6B3A') + '">' + name + ' ' + (a > tg ? '+' : '−') + Math.abs((a - tg) * 100).toFixed(0) + ' điểm %: ' + (a > tg ? 'vượt mục tiêu' : 'thiếu so với mục tiêu') + '</span>';
  const coreV = M.SUM_VAL, hasIp = ipBal > 0, TU = M.TU || { val: 0, rows: [] };
  let capBar = '';
  if (TU.val > 0) {
    const tot = coreV + TU.val, pc = coreV / tot * 100;
    capBar = '<div style="display:flex;flex-direction:column;gap:4px"><div style="font-size:13px;font-weight:600">Core so với tụ bù (quỹ TP) trong tổng vốn</div>'
      + '<div style="position:relative;display:flex;height:44px;border-radius:8px;overflow:hidden">'
      + seg(pc, cD, '#fff', 'Core ' + snxF1(pc) + '%') + seg(100 - pc, '#C9D9E4', '#1B1F23', 'Tụ bù ' + snxF1(100 - pc) + '%')
      + '<div style="position:absolute;top:0;bottom:0;left:40%;width:0;border-left:3px dashed #A23B2A"></div></div>'
      + '<div style="font-size:12px;color:#4E5863">Vạch đỏ nét đứt: sàn core 40%. ' + (pc >= 40 ? 'Core đang trên sàn.' : '<b style="color:#8F2D1A">Core dưới sàn 40%.</b>') + ' Core ' + snxFmt(coreV) + ' đ; tụ bù ' + snxFmt(TU.val) + ' đ = ' + TU.rows.map(r => r.ma + ' ' + snxFmt(r.qty) + ' CCQ × ' + snxFmt(r.nav)).join(' + ') + ' (các dòng Nhóm TP trong Onhand). Ipower ' + (hasIp ? snxFmt(ipBal) : '—') + ' đ là tiền mặt, không tính vào tụ.</div></div>';
  } else if (hasIp) {
    const tot = coreV + ipBal;
    capBar = '<div style="display:flex;flex-direction:column;gap:4px"><div style="font-size:13px;font-weight:600">Core so với tụ bù trong tổng vốn</div>'
      + '<div style="position:relative;display:flex;height:44px;border-radius:8px;overflow:hidden">'
      + seg(coreV / tot * 100, cD, '#fff', 'Core ' + snxF1(coreV / tot * 100) + '%') + seg(ipBal / tot * 100, '#DAD8D1', '#1B1F23', 'Ipower gộp (chưa tách) ' + snxF1(ipBal / tot * 100) + '%')
      + '<div style="position:absolute;top:0;bottom:0;left:40%;width:0;border-left:3px dashed #A23B2A"></div></div>'
      + '<div style="font-size:12px;color:#4E5863">Vạch đỏ nét đứt: sàn core 40% (tụ bù tối đa 60%). Hiện tụ bù = 0%. Ipower ' + snxFmt(ipBal) + ' gộp vốn đầu tư, DCA, swing và sinh hoạt, đổi theo tháng nên chưa đáng tin làm mẫu số tỉ trọng; cần tách phần vốn đầu tư trước khi tính sàn 40%. Core ' + snxFmt(coreV) + '.</div></div>';
  }
  return '<div style="' + SNX_CARD.replace('gap:12px', 'gap:14px') + '">' + snxCardHead('Tỉ trọng mục tiêu và thực tế', 'Mục tiêu 40 : 30 : 30 trên tổng vốn core, không phụ thuộc khung thời gian hay giá trị')
    + '<div style="display:flex;flex-direction:column;gap:4px"><div style="font-size:13px;font-weight:600">Mục tiêu</div><div style="display:flex;height:44px;border-radius:8px;overflow:hidden">' + tgtBar + '</div></div>'
    + '<div style="display:flex;flex-direction:column;gap:4px"><div style="font-size:13px;font-weight:600">Thực tế hiện tại (theo số CCQ × NAV mới nhất)</div><div style="display:flex;height:44px;border-radius:8px;overflow:hidden">' + actBar + '</div></div>'
    + capBar
    + '<div style="display:flex;flex-wrap:wrap;gap:16px;font-size:13px">' + dv('DCDS', M.w['DCDS'], t['DCDS']) + dv('BCF', M.w['VCBF-BCF'], t['VCBF-BCF']) + dv('VinaCapital (VESAF + VMEEF)', vinaA, t['VINA']) + '</div>'
    + '<div style="font-size:12px;color:#4E5863">VinaCapital 30% chia VESAF/VMEEF theo tỉ lệ đang giữ (chưa có tỉ lệ mục tiêu riêng). Không bán gì: chỉ dừng DCA vào quỹ đang vượt và dồn DCA vào quỹ đang thiếu, tỉ trọng tự cân bằng dần. Nền mua: TCBS dừng mua từ tháng 11, các lô TCBS hiện có đóng băng làm nền. Dưới +' + snxPp(M.P.B5) + ' từ đáy mua trên app quỹ, trên +' + snxPp(M.P.B5) + ' mua trên Fmarket.</div></div>';
}

function snxFundCards(M) {
  let cards = '';
  SNX.FUNDS.forEach(f => {
    const a = M.R.map(r => r.nav[f]);
    const peak = M.peakF[f], bot = M.botF[f], now = M.nowF[f];
    const up = now / bot - 1, dd = now / peak - 1;
    const sp = peak - bot, ps = v => (v - bot) / sp * 100, pn = ps(now), pnS = pn.toFixed(2);
    const lo = Math.min(bot * 0.97, Math.min(...a) - 100), hi = Math.max(peak * 1.03, Math.max(...a));
    const gx = i => 4 + 292 * i / (a.length - 1), gy = v => 92 - 84 * (v - lo) / (hi - lo);
    const d = a.map((v, i) => (i ? 'L' : 'M') + gx(i).toFixed(1) + ' ' + gy(v).toFixed(1)).join(' ');
    const cA = SNX_C.CA, cB = SNX_C.CB;
    const tri = (p, c) => '<div style="position:absolute;top:18px;left:' + p.toFixed(2) + '%;margin-left:-5px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid ' + c + '"></div>';
    const st = up >= M.P.B5 ? ['Xác nhận hồi', 'past'] : (up >= M.P.B4 ? ['Đã qua đáy', 'past'] : (up < 0.0005 ? ['Đang rơi', 'fall'] : ['Gần đáy', 'near']));
    const nextTxt = up < M.P.B4 ? 'Còn ' + snxF1(((bot * (1 + M.P.B4)) / now - 1) * 100) + '% tới +' + snxPp(M.P.B4) + ' từ đáy riêng.' : (up < M.P.B5 ? 'Còn ' + snxF1(((bot * (1 + M.P.B5)) / now - 1) * 100) + '% tới +' + snxPp(M.P.B5) + ' từ đáy riêng.' : 'Đã qua +' + snxPp(M.P.B5) + ' từ đáy riêng.');
    const ar = (text, left, width, col, headLeft) => '<div style="position:absolute;top:58px;left:' + left + ';width:' + width + ';height:2px;background:' + col + '"></div>'
      + '<div style="position:absolute;top:54px;left:' + headLeft + ';margin-left:-8px;width:0;height:0;border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:8px solid ' + col + '"></div>'
      + '<div style="position:absolute;top:63px;left:' + left + ';width:' + width + ';text-align:center;font-size:12px;font-weight:600;white-space:nowrap;color:' + col + '">' + text + '</div>';
    cards += '<div style="background:#FFFFFF;border:1px solid #DAD8D1;border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:8px">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="font-weight:600;font-size:16px">' + SNX.LABEL[f] + ' <span style="font-weight:400;font-size:12px;color:#4E5863">tỉ trọng ' + snxF1(M.w[f] * 100) + '%</span></div><span style="' + SNX_CHIP[st[1]] + '">' + st[0] + '</span></div>'
      + '<div style="position:relative;height:108px;margin:0 4px">'
      + '<div style="position:absolute;left:0;top:0;' + SNX_MONO + 'font-size:11px;color:' + cB + ';white-space:nowrap">Đáy ' + snxFmt(bot) + '</div>'
      + '<div style="position:absolute;right:0;top:0;' + SNX_MONO + 'font-size:11px;color:' + cA + ';white-space:nowrap">Đỉnh ' + snxFmt(peak) + '</div>'
      + '<div style="position:absolute;left:0;top:28px;height:14px;border-radius:7px 0 0 7px;background:#A9CDB6;width:' + pnS + '%"></div>'
      + '<div style="position:absolute;top:28px;height:14px;border-radius:0 7px 7px 0;background:#E8BDB5;left:' + pnS + '%;width:' + (100 - pn).toFixed(2) + '%"></div>'
      + tri(0, cB) + tri(ps(bot * (1 + M.P.B4)), cB) + tri(ps(bot * (1 + M.P.B5)), cB) + tri(ps(peak * (1 - M.P.B1)), cA) + tri(100, cA)
      + '<div style="position:absolute;top:50px;left:' + pnS + '%;width:2px;height:30px;margin-left:-1px;background:#1B1F23"></div>'
      + '<div style="position:absolute;top:43px;left:' + pnS + '%;margin-left:-5px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:7px solid #1B1F23"></div>'
      + ar(snxPc(up), '0', pnS + '%', cB, pnS + '%') + ar(snxPc(dd), pnS + '%', (100 - pn).toFixed(2) + '%', cA, '100%')
      + '<div style="position:absolute;top:80px;left:' + pnS + '%;transform:translateX(-50%);background:#1B1F23;color:#FFFFFF;padding:3px 8px;border-radius:6px;font-family:IBM Plex Mono,monospace;font-size:12px;white-space:nowrap">' + snxFmt(now) + '</div></div>'
      + '<svg viewBox="0 0 300 100" preserveAspectRatio="none" style="width:100%;height:64px;display:block" role="img" aria-label="NAV ' + SNX.LABEL[f] + '">'
      + '<line x1="4" x2="296" y1="' + gy(peak).toFixed(1) + '" y2="' + gy(peak).toFixed(1) + '" stroke="#6B7480" stroke-width="1" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"></line>'
      + '<line x1="4" x2="296" y1="' + gy(bot).toFixed(1) + '" y2="' + gy(bot).toFixed(1) + '" stroke="#C2570C" stroke-width="1" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"></line>'
      + '<path d="' + d + '" fill="none" stroke="#1F4E79" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path></svg>'
      + '<div style="' + SNX_MONO + 'font-size:12px;color:#4E5863">Nay ' + snxFmt(now) + ' · Đỉnh ' + snxFmt(peak) + ' · Đáy ' + snxFmt(bot) + '</div>'
      + '<div style="font-size:12px;color:#4E5863">' + nextTxt + '</div></div>';
  });
  return '<div style="display:flex;flex-direction:column;gap:12px">' + snxCardHead('Từng quỹ', 'Mũi tên xanh: % từ đáy. Mũi tên đỏ: % so với đỉnh. Chỉ để theo dõi, hành động theo core.')
    + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px">' + cards + '</div></div>';
}

// ---- Sức khỏe quỹ (hồi quy theo VNI) ----
function snxHealthHtml(M, H) {
  const th = h => '<th style="padding:8px 10px;border-bottom:1px solid #DAD8D1;text-align:right;white-space:nowrap">' + h + '</th>';
  const td = (v, extra) => '<td style="padding:9px 10px;border-bottom:1px solid #ECEAE3;text-align:right;' + SNX_MONO + (extra || '') + '">' + v + '</td>';
  const n2 = v => isNaN(v) ? '—' : v.toFixed(2).replace('.', ',');
  const p2 = v => isNaN(v) ? '—' : (v * 100).toFixed(2).replace('.', ',') + '%';
  let rows = '';
  H.items.forEach(h => {
    const c = snxHealthChip(h);
    const kind = h.kind === 'core' ? 'core' : (h.kind === 'etf' ? 'ETF, giá sàn cùng ngày' : (h.kind === 'cp' ? 'cổ phiếu, giá sàn cùng ngày' : 'quỹ đối chiếu'));
    rows += '<tr' + (h.kind === 'core' ? ' style="background:#F4F8FC"' : '') + '><td style="padding:9px 10px;border-bottom:1px solid #ECEAE3;font-weight:600">' + h.name + '<div style="font-size:11px;font-weight:400;color:#4E5863">' + kind + '</div></td>'
      + td(h.have + '/' + h.total) + (h.fit ? td(n2(h.fit.b)) + td(n2(h.beta60)) + td(n2(h.fit.corr)) + td(n2(h.fit.r2)) + td(p2(h.fit.sd)) + td(isNaN(h.volRatio) ? '—' : n2(h.volRatio) + '×')
        + td(h.lastP ? p2(h.lastP.ry) + ' <span style="color:#4E5863">z ' + n2(h.lastP.z) + '</span>' : '—', Math.abs(h.lastP ? h.lastP.z : 0) > 3.5 ? 'color:#8F2D1A;font-weight:600' : '') : td('—') + td('—') + td('—') + td('—') + td('—') + td('—') + td('—'))
      + td(p2(h.sinceBot)) + '<td style="padding:9px 10px;border-bottom:1px solid #ECEAE3;text-align:right"><span style="' + SNX_CHIP[c.c] + '">' + c.t + '</span></td></tr>';
  });
  const out = [];
  H.items.forEach(h => (h.outliers || []).forEach(p => out.push({ name: h.name, p })));
  out.sort((a, b) => b.p.d - a.p.d);
  const outHtml = out.length
    ? '<div style="font-size:13px"><b>Phiên lệch bất thường (|z| &gt; 3,5, 30 phiên gần nhất):</b> ' + out.map(o => o.name + ' ' + snxLab(o.p.d) + ' (' + p2(o.p.ry) + ', z ' + n2(o.p.z) + ')').join(' · ') + '</div>'
    : '<div style="font-size:13px;color:#4E5863">Không có phiên nào lệch bất thường trong 30 phiên gần nhất.</div>';
  return '<div style="' + SNX_CARD + '">' + snxCardHead('Sức khỏe quỹ: hồi quy theo VNI', 'Return ngày của quỹ ~ return ngày của VNI, từ tab NAV daily')
    + '<div style="overflow-x:auto"><table style="width:100%;min-width:900px;border-collapse:collapse;font-size:13px"><thead><tr style="color:#4E5863;font-size:11px;text-transform:uppercase;letter-spacing:0.03em">'
    + '<th style="padding:8px 10px;border-bottom:1px solid #DAD8D1;text-align:left">Quỹ</th>' + th('Số phiên') + th('Beta') + th('Beta 60 phiên') + th('Tương quan') + th('R²') + th('Sai số ngày') + th('Vol 20 phiên / toàn kỳ') + th('Phiên cuối (return, z)') + th('Từ đáy core') + th('Trạng thái') + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
    + outHtml
    + '<div style="font-size:12px;color:#4E5863">VNI cùng kỳ từ đáy core: ' + p2(H.vniSinceBot) + '. Cột VNI, ETF và cổ phiếu Vin là giá cùng ngày của dòng. NAV quỹ mở ở dòng ngày d là NAV phiên d−1, nên được so với VNI của phiên ghi ở cột "Phiên VNI ghép"; ETF và cổ phiếu so với VNI cùng dòng. z là độ lệch của phiên so với đường hồi quy chia cho sai số; |z| &gt; 3,5 ở 5 phiên gần nhất bị gắn cờ "NAV bất thường" và cảnh báo ở đầu trang. Quỹ đối chiếu, ETF và cổ phiếu Vin (SSISCA, VEOF, MAGEF, BVFED, FUEVFVND, E1VFVN30, VIC, VHM) cần có số liệu trong NAV daily mới hiện; ô trống không bị tính là 0. Kết quả chỉ để rà lỗi nhập NAV và theo dõi quỹ lệch nhịp, không phải tín hiệu hành động.</div></div>';
}

// ---- Form ghi NAV ngày vào tab NAV daily (đặt ở tab Chứng chỉ quỹ, không phải tab Cảm biến) ----
const NAV_FIXED_HEADERS = ['Ngày NAV', 'Phiên VNI ghép (d-1)', 'Chính thức (Y)'];
function navHasCol(ma) {
  const r0 = (NAVDAILY && NAVDAILY[0]) || null;
  return !!(r0 && Object.keys(r0).some(k => k.trim().toUpperCase() === String(ma).trim().toUpperCase()));
}
function navExtraFunds() {
  // quỹ CCQ khác (vd quỹ TP) có cột trong NAV daily, không thuộc 4 quỹ core / quỹ đối chiếu / ETF
  const known = SNX.FUNDS.concat(SNX.PEERS, SNX.ETFS, SNX.STOCKS);
  return (ONHAND || []).filter(r => r['Loại hình'] === 'CCQ' && r['Mã'] && known.indexOf(r['Mã']) < 0 && navHasCol(r['Mã'])).map(r => r['Mã']);
}
function navIsNavFund(ma) { return SNX.FUNDS.indexOf(ma) >= 0 || navExtraFunds().indexOf(ma) >= 0; }
function navStdDay() {
  const t = new Date(Date.now() + 7 * 3600 * 1000);
  while (t.getUTCDay() === 0 || t.getUTCDay() === 6) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
function renderNavForm() {
  const el = document.getElementById('trd-navform-root'); if (!el) return;
  const keepOpen = (document.getElementById('navFormDet') || {}).open;
  const f = (id, label) => '<div class="exec-form-field" style="flex:0 1 150px"><label>' + label + '</label><input type="text" inputmode="decimal" id="' + id + '" placeholder="—" style="text-align:right"></div>';
  const extras = navExtraFunds();
  el.innerHTML = '<details id="navFormDet" class="exec-form-card"' + (keepOpen ? ' open' : '') + '><summary style="cursor:pointer;font-size:15px;font-weight:600">Ghi NAV ngày vào tab NAV daily</summary>'
    + '<div style="font-size:12px;color:var(--muted);margin:8px 0">Đây là nơi duy nhất nhập NAV. Ngày chuẩn là ngày của dòng (cuối tuần chuyển sang thứ 2). Giá quỹ mở là NAV phiên d−1 nhưng ghi cùng dòng ngày chuẩn; ETF và VNI theo giá trong ngày. Ô trống không bị ghi đè.</div>'
    + '<div class="exec-form-row"><div class="exec-form-field"><label>Ngày chuẩn</label><input type="date" id="navNgay" value="' + navStdDay() + '"></div>'
    + f('navDCDS', 'DCDS') + f('navBCF', 'VCBF-BCF') + f('navVMEEF', 'VMEEF') + f('navVESAF', 'VESAF') + '</div>'
    + (extras.length ? '<div class="exec-form-row">' + extras.map((m, i) => f('navX' + i, m + ' (quỹ TP)')).join('') + '</div>' : '')
    + '<div style="font-size:12px;color:var(--muted);margin:6px 0">Quỹ đối chiếu, ETF, VNI (không bắt buộc):</div>'
    + '<div class="exec-form-row">' + f('navSSISCA', 'SSISCA') + f('navVEOF', 'VEOF') + f('navMAGEF', 'MAGEF') + f('navBVFED', 'BVFED') + f('navFUEVFVND', 'FUEVFVND') + f('navE1VFVN30', 'E1VFVN30') + f('navVIC', 'VIC') + f('navVHM', 'VHM') + f('navVNI', 'VNI cùng ngày') + '</div>'
    + '<label style="display:flex;align-items:center;gap:6px;font-size:13px;margin:6px 0"><input type="checkbox" id="navChinhThuc" checked> NAV chính thức (ghi Y)</label>'
    + '<button class="exec-btn-save" id="navSaveBtn" onclick="navSave()">Ghi NAV</button><div class="exec-save-note" id="navSaveNote"></div></details>';
}

// ---- Đọc số dán từ TCBS (kiểu Anh 94,490.5) hoặc gõ tay (94490.5 / 94.490,5): chọn cách đọc sát giá phiên trước ----
function navRef(code, ngayIso) {
  const M = window.SNX_LAST; if (!M || !M.RA) return NaN;
  const lim = ngayIso ? new Date(ngayIso + 'T00:00:00') : null;
  for (let i = M.RA.length - 1; i >= 0; i--) {
    const r = M.RA[i]; if (r.seed) continue;
    if (lim && r.d >= lim) continue;
    let v = NaN;
    if (code === 'VNI') v = r.vniRaw; else if (r.nav && r.nav[code] > 0) v = r.nav[code]; else if (r.other && r.other[code] > 0) v = r.other[code];
    if (v > 0) return v;
  }
  return NaN;
}
function navParse(raw, ref) {
  let s = String(raw || '').replace(/[\s%]/g, ''); if (!s) return { v: '' };
  if (!/^[0-9.,]+$/.test(s)) return { v: '', bad: true };
  const lastD = s.lastIndexOf('.'), lastC = s.lastIndexOf(',');
  const en = parseFloat(s.replace(/,/g, '')), vn = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  let v, note = '';
  if (lastD >= 0 && lastC >= 0) v = lastD > lastC ? en : vn;                    // có cả hai dấu: dấu đứng sau là thập phân
  else if (lastD < 0 && lastC < 0) v = en;
  else if (ref > 0) v = Math.abs(Math.log(en / ref)) <= Math.abs(Math.log(vn / ref)) ? en : vn;   // 1 loại dấu: chọn cách đọc sát giá cũ
  else { const sep = lastD >= 0 ? '.' : ','; const after = s.length - 1 - s.lastIndexOf(sep); v = after === 3 ? en : (sep === '.' ? en : vn); if (after === 3) v = parseFloat(s.replace(/[.,]/g, '')); }
  if (ref > 0 && (v / ref < 0.5 || v / ref > 2)) {                                // lệch thang nghìn
    for (const k of [1000, 0.001, 100, 0.01, 10, 0.1]) if (v * k / ref > 0.7 && v * k / ref < 1.4) { v = v * k; note = '×' + k; break; }
  }
  return { v: isNaN(v) ? '' : v, note };
}
function navSave() {
  const g = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
  const note = document.getElementById('navSaveNote'), btn = document.getElementById('navSaveBtn');
  const ngay = g('navNgay'), warns = [], fixes = [];
  const num = (s, code) => { const ref = navRef(code, ngay); const r = navParse(s, ref); if (r.bad) { warns.push(code + ': ký tự lạ "' + s + '"'); return ''; }
    if (r.v !== '' && r.note) fixes.push(code + ' ' + s + ' → ' + r.v + ' (' + r.note + ')');
    if (r.v !== '' && ref > 0 && Math.abs(r.v / ref - 1) > 0.1) warns.push(code + ': ' + r.v + ' lệch ' + ((r.v / ref - 1) * 100).toFixed(1) + '% so với ' + ref);
    return r.v; };
  const params = {
    key: TRADING_SECRET_KEY, action: 'addNav', ngay: g('navNgay'), chinhThuc: document.getElementById('navChinhThuc').checked ? 'Y' : '',
    dcds: num(g('navDCDS'), 'DCDS'), bcf: num(g('navBCF'), 'VCBF-BCF'), vmeef: num(g('navVMEEF'), 'VMEEF'), vesaf: num(g('navVESAF'), 'VESAF'),
    ssisca: num(g('navSSISCA'), 'SSISCA'), veof: num(g('navVEOF'), 'VEOF'), magef: num(g('navMAGEF'), 'MAGEF'), bvfed: num(g('navBVFED'), 'BVFED'),
    fuevfvnd: num(g('navFUEVFVND'), 'FUEVFVND'), e1vfvn30: num(g('navE1VFVN30'), 'E1VFVN30'), vni: num(g('navVNI'), 'VNI')
  };
  const ex = {};
  navExtraFunds().forEach((m, i) => { const v = num(g('navX' + i), m); if (v !== '') ex[m] = v; });
  ['VIC', 'VHM'].forEach(m => { const v = num(g('nav' + m), m); if (v !== '') ex[m] = v; });
  if (Object.keys(ex).length) params.extra = JSON.stringify(ex);
  if (!params.ngay) { note.style.color = 'var(--danger)'; note.textContent = 'Thiếu ngày.'; return; }
  const any = ['dcds', 'bcf', 'vmeef', 'vesaf', 'ssisca', 'veof', 'magef', 'bvfed', 'fuevfvnd', 'e1vfvn30', 'vni'].some(k => params[k] !== '') || params.extra;
  if (!any) { note.style.color = 'var(--danger)'; note.textContent = 'Chưa nhập giá trị nào.'; return; }
  const sig = JSON.stringify(params);
  if (warns.length && window._navForceSig !== sig) {
    window._navForceSig = sig; note.style.color = 'var(--danger)';
    note.textContent = 'Cảnh báo (chưa ghi): ' + warns.join(' · ') + ' — kiểm tra lại, hoặc bấm Ghi NAV lần nữa để ghi vẫn.'; return;
  }
  btn.disabled = true; note.style.color = 'var(--muted)'; note.textContent = 'Đang ghi...';
  jsonpRequest(TRADING_ADDTRADE_URL, params, function (err, data) {
    btn.disabled = false;
    if (err || !data || !data.success) { note.style.color = 'var(--danger)'; note.textContent = 'Lỗi: ' + (err ? err.message : (data && data.error) || 'không rõ'); return; }
    note.style.color = 'var(--moss)';
    note.textContent = 'Đã ghi dòng ' + data.row + ' · ngày ' + data.ngay + (data.created ? ' (dòng mới, phiên d−1 = ' + data.phien + ')' : '') + ' · ' + Object.keys(data.written || {}).map(k => k + '=' + data.written[k]).join(', ') + (fixes.length ? ' · Tự chỉnh thang: ' + fixes.join('; ') : '');
    if (typeof loadTrading === 'function') loadTrading();
  });
}

// ---- Render tổng ----
function snxRenderAll(navRows, onhand, ipBal, inout) {
  const root = document.getElementById('trd-camben-root');
  if (!root) return;
  const M = snxModel(navRows, onhand, inout);
  if (!M) { root.innerHTML = '<div class="trd-closed">Chưa đủ dữ liệu NAV daily (cần ít nhất 2 phiên có đủ NAV cả 4 quỹ).</div>'; return; }
  window.SNX_LAST = M;
  const tuRows = (onhand || []).filter(r => r['Mã'] && String(r['Nhóm'] || '').trim().toUpperCase() === 'TP').map(r => {
    const qty = parseVNNumber(r['Số lượng đang giữ']) || 0, nav = parseVNNumber(r['Giá hiện tại']) || 0;
    return { ma: r['Mã'], qty, nav, val: qty * nav, von: parseVNNumber(r['Tổng vốn']) || 0 };
  }).filter(r => r.qty > 0.0001 && r.nav > 0);
  M.TU = { rows: tuRows, val: tuRows.reduce((s, r) => s + r.val, 0), von: tuRows.reduce((s, r) => s + r.von, 0) };
  M.SUM_VAL = SNX.FUNDS.reduce((s, f) => s + (M.units[f] || 0) * M.nowF[f], 0);
  const H = snxHealth(M);
  const st = snxState(M);
  const alerts = snxAlerts(M, H);
  const head = '<div style="display:flex;flex-wrap:wrap;gap:12px 24px;align-items:flex-end;justify-content:space-between">'
    + '<div style="display:flex;flex-direction:column;gap:4px"><div style="font-size:13px;color:#4E5863;letter-spacing:0.04em;text-transform:uppercase">Core V1 · DCDS · VESAF · BCF · VMEEF</div><h2 style="margin:0;font-size:26px;font-weight:600">Cảm biến NAV</h2></div>'
    + '<div style="display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center"><span style="font-size:13px;color:#4E5863">NAV ghi đến <b style="color:#1B1F23">' + snxLabFull(M.nowDate) + '</b> (phiên VNI d−1)</span><span style="' + SNX_CHIP[st.k] + 'font-size:14px;padding:6px 14px">' + st.t + '</span></div></div>';
  const alertGrid = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px">' + alerts.map(a =>
    '<div style="background:#FFFFFF;border:1px solid #DAD8D1;border-left:4px solid #C2570C;border-radius:10px;padding:12px 16px;display:flex;flex-direction:column;gap:4px"><div style="font-size:12px;font-weight:600;color:#8A3D05;text-transform:uppercase;letter-spacing:0.04em">' + a.tag + '</div><div style="font-size:14px;line-height:1.45">' + a.text + '</div></div>').join('') + '</div>';
  const alertHtml = '<details style="background:#FFFFFF;border:1px solid #DAD8D1;border-left:4px solid #C2570C;border-radius:10px;padding:10px 16px"><summary style="cursor:pointer;font-size:14px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center"><b style="color:#8A3D05">' + alerts.length + ' cảnh báo</b>' + alerts.map(a => '<span style="font-size:12px;color:#8A3D05;text-transform:uppercase;letter-spacing:0.04em">' + a.tag + '</span>').join('<span style="color:#A9B0B8">·</span>') + '<span style="color:#4E5863;font-size:12px;margin-left:auto">bấm để xem</span></summary><div style="margin-top:12px">' + alertGrid + '</div></details>';
  const bCore = M.beta[0];
  const kv = (l, v, n) => '<span style="display:inline-flex;align-items:baseline;gap:6px;white-space:nowrap"><span style="font-size:12px;color:#4E5863">' + l + '</span><b style="' + SNX_MONO + 'font-size:16px;font-weight:500">' + v + '</b>' + (n ? '<span style="font-size:12px;color:#4E5863">' + n + '</span>' : '') + '</span>';
  const tiles = '<div style="background:#FFFFFF;border:1px solid #DAD8D1;border-radius:10px;padding:10px 16px;display:flex;flex-wrap:wrap;gap:6px 22px;align-items:baseline">'
    + kv('NAV core', snxFmt(M.NOW), snxLab(M.nowDate)) + kv('Đỉnh', snxFmt(M.PEAK), snxLab(M.peakDate)) + kv('Đáy', snxFmt(M.BOT), snxLab(M.botDate))
    + kv('Từ đỉnh', snxPc(M.fromPeak), 'cần ' + snxPc(M.needPeak)) + kv('Từ đáy', snxPc(M.fromBot)) + kv('Giảm / VNI', String(bCore.rdd.toFixed(1)).replace('.', ',') + '×', 'core ' + snxPc(bCore.dd) + ' · VNI ' + snxPc(M.vniDD)) + '</div>';
  const info = '<div style="padding:10px 14px;border:1px dashed #A9B0B8;border-radius:8px;font-size:13px;color:#4E5863;background:#FBFAF7">Giá lấy từ tab NAV daily, số CCQ và vốn lấy từ Onhand. Tỉ trọng theo giá trị hiện tại: '
    + SNX.FUNDS.map(f => SNX.LABEL[f] + ' ' + snxF1(M.w[f] * 100) + '%').join(' · ') + '. Đỉnh ' + snxLabFull(M.peakDate) + ' và đáy ' + snxLabFull(M.botDate) + ' tự tính từ chuỗi core. Số CCQ theo ngày: ' + (M.unitSrc === 'inout' ? 'từ lệnh In-out (khớp Onhand)' : '<b style="color:#8F2D1A">dùng số CCQ hiện tại cho cả lịch sử</b> (' + (M.H.nTrades ? 'lệnh In-out lệch Onhand: ' + SNX.FUNDS.filter(f => Math.abs(M.H.end[f] - M.H.onU[f]) > Math.max(0.5, M.H.onU[f] * 0.005)).map(f => SNX.LABEL[f] + ' ' + snxF1(M.H.end[f]) + ' / ' + snxF1(M.H.onU[f])).join(', ') : 'chưa đọc được lệnh mua của 4 quỹ') + ')') + (M.seedUsed ? '. NAV daily chưa lùi tới 27/02 nên đang dùng hằng số seed làm điểm đầu' : '') + '. Tụ bù = các dòng Nhóm TP trong Onhand. Chưa có sổ lô theo nền tảng hay nút giải ngân.</div>';
  root.innerHTML = '<div style="display:flex;flex-direction:column;gap:20px;font-family:\'IBM Plex Sans\',system-ui,sans-serif;color:#1B1F23">'
    + head + alertHtml + info + tiles + snxSlider(M) + snxRules(M) + snxChart(M) + snxLog(M) + snxBeta(M) + snxWeights(M, ipBal) + snxFundCards(M) + snxHealthHtml(M, H) + '</div>';
  return M;
}

