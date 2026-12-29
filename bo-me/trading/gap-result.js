// [module] trading/gap-result.js — Trading › GAP chuyển đổi CCQ, NAV daily → Onhand, GAP, Result: dòng tiền, hiệu suất, danh mục quỹ.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 4535–5014. Không đổi nội dung.
// ======================================================================
// GAP · Giả định chuyển đổi CCQ (cắt chốt lãi / xả tụ) — chỉ nằm trong bộ nhớ
// ======================================================================
let CONV = { mode: 'cut', pct: '10', amt: '', s0: '', navMode: 'now', alloc: 'target' };
function convSet(k, v){ CONV[k] = v; if (k === 'mode') CONV.amt = ''; renderGap(); }
function convPreset(kind){
  const s0 = convS0(), van = s0 * 0.3;
  const m = { B2: s0 * 0.7 / 12, B3: van * 0.05, B4: van, ALL: s0 };
  CONV.amt = String(Math.round(m[kind] || 0)); renderGap();
}
function convS0(){ const v = parseVNNumber(CONV.s0); if (v > 0) return v; const M = window.SNX_LAST; return (M && M.TU) ? M.TU.val : 0; }
function convTargets(rows){
  const t = {};
  const vs = (rows.find(r => r.ma === 'VESAF') || {}).val || 0, vm = (rows.find(r => r.ma === 'VMEEF') || {}).val || 0;
  const sh = (vs + vm) > 0 ? vs / (vs + vm) : 0.5;
  t['DCDS'] = SNX.TARGET['DCDS']; t['VCBF-BCF'] = SNX.TARGET['VCBF-BCF'];
  t['VESAF'] = SNX.TARGET.VINA * sh; t['VMEEF'] = SNX.TARGET.VINA * (1 - sh);
  return t;
}
function convCalc(){
  const M = window.SNX_LAST; if (!M) return null;
  const funds = gapFunds().filter(f => SNX.FUNDS.indexOf(f.ma) >= 0);
  if (!funds.length) return null;
  const k = CONV.navMode === 'c1' ? M.C1 / M.NOW : CONV.navMode === 'c2' ? M.C2 / M.NOW : 1;
  const rows = funds.map(f => { const nv = f.nav * k; return { ma: f.ma, qty: f.qty, von: f.von, nav: nv, cost: f.von / f.qty, val: f.qty * nv }; });
  const V = rows.reduce((s, r) => s + r.val, 0);
  const t = convTargets(rows);
  const cut = CONV.mode === 'cut';
  let X = cut ? V * ((parseVNNumber(CONV.pct) || 0) / 100) : (parseVNNumber(CONV.amt) || 0);
  if (cut && CONV.pct === '') X = 0;
  let mv = rows.map(() => 0);
  if (X > 0) {
    if (CONV.alloc === 'prorata') mv = rows.map(r => cut ? X * r.val / V : X * t[r.ma]);
    else if (cut) {
      mv = rows.map(r => Math.max(0, r.val - t[r.ma] * (V - X)));
      let s = mv.reduce((a, b) => a + b, 0);
      if (s > X) mv = mv.map(x => x * X / s);
      else if (s < X) { const rest = rows.map((r, i) => r.val - mv[i]), rs = rest.reduce((a, b) => a + b, 0); mv = mv.map((x, i) => x + (X - s) * rest[i] / rs); }
    } else {
      mv = rows.map(r => Math.max(0, t[r.ma] * (V + X) - r.val));
      let s = mv.reduce((a, b) => a + b, 0);
      if (s > X) mv = mv.map(x => x * X / s);
      else if (s < X) mv = mv.map((x, i) => x + (X - s) * t[rows[i].ma]);
    }
  }
  const out = rows.map((r, i) => {
    let u = Math.round(mv[i] / r.nav * 10) / 10;
    if (cut) u = Math.min(u, r.qty);
    const money = u * r.nav;
    const q2 = cut ? r.qty - u : r.qty + u;
    const v2 = cut ? r.von - u * r.cost : r.von + money;
    return Object.assign({}, r, { u, money, q2, v2, val2: q2 * r.nav, gap: r.von / r.val - 1, gap2: q2 > 0 ? v2 / (q2 * r.nav) - 1 : NaN, pnl: cut ? u * (r.nav - r.cost) : 0, t: t[r.ma] });
  });
  const V2 = out.reduce((s, r) => s + r.val2, 0);
  out.forEach(r => { r.w = r.val / V; r.w2 = V2 > 0 ? r.val2 / V2 : 0; });
  const von1 = out.reduce((s, r) => s + r.von, 0), von2 = out.reduce((s, r) => s + r.v2, 0);
  const fromBot = M.NOW * k / M.BOT - 1;
  return { out, V, V2, X, cut, k, fromBot, g1: von1 / V - 1, g2: von2 / V2 - 1, pnl: out.reduce((s, r) => s + r.pnl, 0), money: out.reduce((s, r) => s + r.money, 0) };
}
function convHtml(){
  const C = convCalc();
  const btn = (k, v, l, on) => '<button class="gap-btn' + (on ? '' : ' ghost') + '" style="' + (on ? 'background:var(--moss);color:#fff;' : '') + '" onclick="convSet(\'' + k + '\',\'' + v + '\')">' + l + '</button>';
  let h = '<h3 class="gap-h">Giả định chuyển đổi CCQ</h3><div class="gap-sim-head" style="flex-wrap:wrap;gap:8px">'
    + btn('mode', 'cut', 'Cắt chốt lãi (CCQ → TP)', CONV.mode === 'cut') + btn('mode', 'buy', 'Xả tụ (TP → CCQ)', CONV.mode === 'buy')
    + '<span style="width:12px"></span>' + btn('navMode', 'now', 'NAV hiện tại', CONV.navMode === 'now') + btn('navMode', 'c1', 'NAV tại C1 (+' + snxPp(snxP().C1) + ')', CONV.navMode === 'c1') + btn('navMode', 'c2', 'NAV tại C2 (+' + snxPp(snxP().C2) + ')', CONV.navMode === 'c2')
    + '<span style="width:12px"></span>' + btn('alloc', 'target', 'Hướng về 40/30/30', CONV.alloc === 'target') + btn('alloc', 'prorata', 'Theo tỉ lệ', CONV.alloc === 'prorata') + '</div>';
  h += '<div class="gap-sim-head" style="flex-wrap:wrap;gap:8px">';
  if (CONV.mode === 'cut') {
    h += '<label>Cắt % giá trị core: <input type="text" inputmode="decimal" value="' + CONV.pct + '" onchange="convSet(\'pct\',this.value)" style="width:60px;"></label>'
      + ['10', '20', '30', '50'].map(p => '<button class="gap-btn ghost" onclick="convSet(\'pct\',\'' + p + '\')">' + p + '%</button>').join('') + '<span class="sm">C1 10% · C2 20% · C3 30% (50% gộp)</span>';
  } else {
    h += '<label>Tụ S0 (đ, để trống = tụ hiện có trong Onhand): <input type="text" inputmode="numeric" value="' + (CONV.s0 ? (parseVNNumber(CONV.s0) || 0).toLocaleString('vi-VN') : '') + '" placeholder="' + Math.round(convS0()).toLocaleString('vi-VN') + ' (tụ hiện có)" onchange="convSet(\'s0\',this.value)" style="width:110px;"></label>'
      + ['B2', 'B3', 'B4', 'ALL'].map(p => '<button class="gap-btn ghost" onclick="convPreset(\'' + p + '\')">' + ({ B2: 'B2 · S0×70%÷12', B3: 'B3 · 5% van', B4: 'B4 · toàn van', ALL: 'B5 · toàn S0' })[p] + '</button>').join('')
      + '<label>Số tiền xả (đ): <input type="text" inputmode="numeric" value="' + (CONV.amt ? (parseVNNumber(CONV.amt) || 0).toLocaleString('vi-VN') : '') + '" placeholder="0" onchange="convSet(\'amt\',this.value)" style="width:110px;"></label>';
  }
  h += '</div>';
  if (!C) return h + '<div class="gap-note">Chưa có dữ liệu cảm biến (NAV daily) để tính.</div>';
  if (C.X <= 0) return h + '<div class="gap-note">Nhập ' + (C.cut ? '% cắt' : 'số tiền xả') + ' để xem số CCQ cần chuyển.</div>';
  const pp = x => (x * 100).toFixed(1).replace('.', ',') + '%';
  h += '<div class="trd-table"><div style="overflow-x:auto;"><table class="gap-tbl"><thead><tr><th>Quỹ</th><th>CCQ đang giữ</th><th>NAV giả định</th><th>Tỉ trọng nay → sau</th><th>Mục tiêu</th><th>' + (C.cut ? 'CCQ cần bán/chuyển' : 'CCQ cần mua') + '</th><th>Giá trị (đ)</th>' + (C.cut ? '<th>Lãi ước tính</th>' : '') + '<th>Gap nay → sau</th></tr></thead><tbody>'
    + C.out.map(r => '<tr><td><b>' + r.ma + '</b></td><td>' + fmtNum(r.qty) + '</td><td>' + fmtNum(r.nav) + '</td><td>' + pp(r.w) + ' → <b>' + pp(r.w2) + '</b></td><td>' + pp(r.t) + '</td><td><b>' + (r.u ? r.u.toFixed(1).replace('.', ',') : '—') + '</b></td><td>' + (r.money ? fmtVND(r.money) : '—') + '</td>'
      + (C.cut ? '<td style="color:' + (r.pnl >= 0 ? '#1e8e5a' : '#c0392b') + ';">' + (r.u ? fmtVND(r.pnl) : '—') + '</td>' : '')
      + '<td>' + gapPct(r.gap) + ' → <b style="color:' + gapCol(r.gap2) + ';">' + gapPct(r.gap2) + '</b></td></tr>').join('')
    + '<tr class="gap-core"><td><b>CORE</b></td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td><b>' + fmtVND(C.money) + '</b></td>' + (C.cut ? '<td><b>' + fmtVND(C.pnl) + '</b></td>' : '') + '<td>' + gapPct(C.g1) + ' → <b style="color:' + gapCol(C.g2) + ';">' + gapPct(C.g2) + '</b></td></tr></tbody></table></div></div>';
  const where = C.cut ? 'Cắt tại nền tảng đang giữ lô: TCBS bán trực tiếp; Fmarket hoặc app quỹ chuyển đổi sang quỹ trái phiếu.'
    : (C.fromBot < snxP().B5 ? 'Core dưới +' + snxPp(snxP().B5) + ' từ đáy: mua trên app quỹ (DC, VinaCapital, VCBF).' : 'Core trên +' + snxPp(snxP().B5) + ' từ đáy: mua trên Fmarket.');
  h += '<div class="gap-note">' + where + ' Tính trên giá trị core ' + fmtVND(C.V) + ' (NAV ' + (CONV.navMode === 'now' ? 'hiện tại' : 'nhân hệ số ' + C.k.toFixed(3).replace('.', ',') + ' đồng loạt cho cả 4 quỹ, chỉ là ước lượng') + '). Mục tiêu VESAF/VMEEF chia 30% theo tỉ lệ đang giữ. Lãi ước tính theo giá vốn bình quân, chưa trừ phí/thuế. Giá vốn bình quân giữ nguyên khi bán; khi mua, giá vốn mới = (vốn + tiền) ÷ (CCQ + tiền/NAV). Làm tròn 0,1 CCQ. Chỉ nằm trong bộ nhớ, không ghi vào Sheet.</div>';
  return h;
}

// ---- Hai nút cập nhật giá: (1) giá CP trong phiên + VIC/VHM/ETF/VNI, (2) NAV mọi quỹ trong NAV daily ----
function navRefreshSummary_(d) {
  const kv = o => Object.keys(o || {}).map(k => k + '=' + fmtNum(o[k])).join(', ');
  const parts = [];
  if (d.daGhi && Object.keys(d.daGhi).length) parts.push('Đã ghi ' + d.ngay + ': ' + kv(d.daGhi));
  if (d.suaLoi && d.suaLoi.length) parts.push('Đã sửa ô sai: ' + d.suaLoi.join('; '));
  if (d.chuaMoi && d.chuaMoi.length) parts.push('Chưa có NAV mới: ' + d.chuaMoi.join(', '));
  if (d.giuNguyen && d.giuNguyen.length) parts.push('Không đổi: ' + d.giuNguyen.join(', '));
  if (d.thieu && d.thieu.length) parts.push('Không có dữ liệu: ' + d.thieu.join(', '));
  if (d.proxy) parts.unshift(d.proxy);
  if (d.navDaily) parts.unshift('NAV daily: ' + d.navDaily);
  if (!parts.length) parts.push('Không có gì để ghi');
  return { text: parts.join(' · '), warn: (d.canhBao || []).join(' · ') };
}
function navRefreshRun_(action, btnId, noteId, label, extra) {
  const btn = document.getElementById(btnId), note = document.getElementById(noteId);
  if (btn) btn.disabled = true;
  note.style.color = 'var(--muted)'; note.textContent = '⏳ ' + label + '...';
  const prm = Object.assign({ key: TRADING_SECRET_KEY, action: action }, extra || {});
  jsonpRequest(TRADING_ADDTRADE_URL, prm, function (err, d) {
    if (btn) btn.disabled = false;
    if (err || !d || d.success === false) { note.style.color = 'var(--danger)'; note.textContent = 'Lỗi: ' + (err ? err.message : (d && (d.error || d.loi)) || 'không rõ'); return; }
    if (d.ngay === undefined) { note.style.color = 'var(--danger)'; note.textContent = 'Apps Script đang chạy bản CŨ (không có lệnh ' + action + '). Phản hồi nhận được: ' + JSON.stringify(d).slice(0, 160) + ' — cần Deploy → Manage deployments → Edit → New version.'; return; }
    const s = navRefreshSummary_(d);
    note.style.color = s.warn ? 'var(--danger)' : 'var(--moss)';
    note.textContent = '✅ ' + new Date().toLocaleTimeString('vi-VN') + ' — ' + s.text + (s.warn ? ' · ⚠ ' + s.warn : '');
    if (typeof loadTrading === 'function') loadTrading();
  });
}
function triggerStocksRefresh(ngay) { navRefreshRun_('refreshStocks', 'btn-update-price', 'price-update-status', ngay ? 'Đang ghi bù giá chốt phiên ' + ngay : 'Đang lấy giá cổ phiếu, VIC, VHM, ETF, VNI', ngay ? { ngay: ngay } : null); }
function triggerFundNav() { navRefreshRun_('refreshFunds', 'btn-fund-nav', 'price-update-status', 'Đang lấy NAV các quỹ từ fmarket'); }
// NAV 1 quỹ theo khoảng ngày (backfill): mã quỹ nhập tay; từ ngày = ô "Phiên trước", đến ngày = ô "Phiên hiện tại". Apps Script chỉ điền ô trống.
function triggerFundBackfill() {
  const note = document.getElementById('price-update-status');
  const quy = (document.getElementById('fund-backfill-code').value || '').trim().toUpperCase();
  const tu = document.getElementById('price-date-prev').value, den = document.getElementById('price-date-curr').value;
  const loi = m => { note.style.color = 'var(--danger)'; note.textContent = m; };
  if (!quy || !tu || !den) return loi('Nhập mã quỹ, ô "Phiên trước" (từ ngày) và ô "Phiên hiện tại" (đến ngày).');
  if (tu > den) return loi('Từ ngày phải trước hoặc bằng đến ngày.');
  navRefreshRun_('backfillFund', 'btn-fund-backfill', 'price-update-status', 'Đang lấy NAV ' + quy + ' từ ' + tu + ' đến ' + den, { quy: quy, tuNgay: tu, denNgay: den });
}


// ======================================================================
// NAV DAILY → Onhand: giá CCQ core lấy từ NAV daily (dòng có đủ NAV mới nhất của từng quỹ)
// ======================================================================
function navToVN(n, dec){
  const s = Math.abs(n).toFixed(dec).split('.');
  s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-' : '') + s.join(',');
}
function navLatestByFund(){
  const out = {};
  (NAVDAILY || []).forEach(r => {
    const d = snxDate(r['Ngày NAV']); if (!d) return;
    SNX.FUNDS.concat(navExtraFunds()).forEach(f => {
      const v = parseVNNumber(r[f]);
      if (v > 0 && (!out[f] || d >= out[f].d)) out[f] = { d, v, date: r['Ngày NAV'] };
    });
  });
  return out;
}
function navApplyToOnhand(){
  const L = navLatestByFund();
  let delta = 0;
  ONHAND.forEach(r => {
    const ma = r['Mã'];
    if (!L[ma]) return;
    const qty = parseVNNumber(r['Số lượng đang giữ']) || 0;
    const von = parseVNNumber(r['Tổng vốn']) || 0;
    const oldLL = parseVNNumber(r['Lãi/lỗ trên giá']) || 0;
    const val = qty * L[ma].v, ll = qty > 0.0001 ? val - von : 0;
    r['Giá hiện tại'] = navToVN(L[ma].v, 2);
    if ('Giá trị hiện tại' in r) r['Giá trị hiện tại'] = navToVN(val, 0);
    r['Lãi/lỗ trên giá'] = navToVN(ll, 0);
    r['_navNgay'] = L[ma].date;
    delta += ll - oldLL;
  });
  ONHAND_BANNER.laiLoTrenGia += delta;
}
function snxRefresh(){
  const ip = IPOWER.length ? (parseVNNumber(IPOWER[IPOWER.length - 1]['Số dư lũy kế']) || 0) : 0;
  try { snxRenderAll(NAVDAILY, ONHAND, ip, INOUT); }
  catch (e) { const el = document.getElementById('trd-camben-root'); if (el) el.innerHTML = '<div class="trd-closed">Lỗi cảm biến NAV: ' + e.message + '</div>'; }
}

// ======================================================================
// GAP — khoảng cách giữa NAV hiện tại (đường 0%) và NAV DCA (giá vốn bình quân)
// gap = giá vốn ÷ NAV − 1  → % NAV cần tăng để hòa vốn. Core: Σ vốn ÷ Σ(CCQ×NAV) − 1.
// Giả định mua chỉ nằm trong bộ nhớ — F5 là mất. Không ghi gì vào sheet.
// ======================================================================
let GAP_CASH = 40000000;
let GAP_SCEN = [];           // [{ name, inp: { [ma]: { amt: '', nav: '' } } }]
let GAP_SCEN_SEQ = 0;

function gapFunds(){
  return ONHAND.filter(r => r['Mã'] && String(r['Nhóm'] || '').trim().toUpperCase() === 'CORE').map(r => {
    const qty = parseVNNumber(r['Số lượng đang giữ']) || 0;
    const nav = parseVNNumber(r['Giá hiện tại']) || 0;
    let von = parseVNNumber(r['Tổng vốn']);
    if (isNaN(von)) von = qty * (parseVNNumber(r['Giá vốn bình quân']) || 0);
    return { ma: r['Mã'], qty, nav, von, muctieu: parseVNNumber(r['Mục tiêu 2026']) };
  }).filter(f => f.qty > 0 && f.nav > 0);
}
function gapCalc(funds, scen){
  // trả về từng quỹ + core sau khi áp kịch bản (scen=null → hiện tại)
  let sV = 0, sM = 0, tien = 0;
  const per = funds.map(f => {
    let q = f.qty, v = f.von, add = 0;
    if (scen){
      const i = scen.inp[f.ma] || {};
      add = parseVNNumber(i.amt) || 0;
      const nb = parseVNNumber(i.nav) || f.nav;
      if (add > 0){ q += add / nb; v += add; }
    }
    sV += v; sM += q * f.nav; tien += add;
    return { ma: f.ma, add, qty: q, von: v, val: q * f.nav, cost: v / q, gap: v / (q * f.nav) - 1 };
  });
  return { per, core: { von: sV, val: sM, gap: sV / sM - 1 }, tien };
}
function gapPL(g){ return 1 / (1 + g) - 1; }   // lãi/lỗ tạm tính = giá trị / vốn − 1
function gapPct(x){ return (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%'; }
function gapCol(x){ return x > 0.0005 ? '#c0392b' : (x < -0.0005 ? '#1e8e5a' : '#8a8f98'); }

function gapAddScenario(){
  GAP_SCEN_SEQ++;
  GAP_SCEN.push({ name: String.fromCharCode(64 + Math.min(GAP_SCEN_SEQ, 26)), inp: {} });
  renderGap();
}
function gapRemoveScenario(idx){ GAP_SCEN.splice(idx, 1); renderGap(); }
function gapClear(){ GAP_SCEN = []; GAP_SCEN_SEQ = 0; renderGap(); }
function gapSetCash(v){ const n = parseVNNumber(v); GAP_CASH = isNaN(n) ? 0 : n; renderGap(); }
function gapSetInp(si, ma, key, v){
  const s = GAP_SCEN[si]; if (!s) return;
  (s.inp[ma] = s.inp[ma] || { amt: '', nav: '' })[key] = v;
  renderGap();
}

function renderGap(){
  const el = document.getElementById('trd-gap-root');
  if (!el) return;
  const funds = gapFunds();
  if (!funds.length){ el.innerHTML = '<div class="trd-closed">Chưa có quỹ nhóm CORE trong On-hand.</div>'; return; }
  const base = gapCalc(funds, null);
  const scs = GAP_SCEN.map(s => gapCalc(funds, s));

  // ---- Biểu đồ: đường 0% = NAV hiện tại; thanh = vị trí giá vốn so với NAV
  const rows = base.per.map(p => ({ ma: p.ma, gap: p.gap, sc: scs.map(c => c.per.find(x => x.ma === p.ma).gap) }))
    .concat([{ ma: 'CORE', gap: base.core.gap, sc: scs.map(c => c.core.gap), core: true }]);
  let mx = 0.05;
  rows.forEach(r => [r.gap].concat(r.sc).forEach(g => { mx = Math.max(mx, Math.abs(gapPL(g))); }));
  mx *= 1.15;
  const pos = g => 50 + (gapPL(g) / mx) * 50;   // g = gap (biến điều khiển); trục vẽ lãi/lỗ: lỗ bên trái, lãi bên phải
  const tick = [-mx, -mx/2, 0, mx/2, mx];
  const chart = `
    <div class="gap-chart">
      <div class="gap-axis">${tick.map(t => `<span style="left:${50 + (t / mx) * 50}%">${t === 0 ? 'Hòa vốn' : gapPct(t)}</span>`).join('')}</div>
      ${rows.map(r => `
        <div class="gap-row${r.core ? ' core' : ''}">
          <div class="gap-name">${r.ma}</div>
          <div class="gap-track">
            <div class="gap-zero"></div>
            <div class="gap-bar" style="left:${Math.min(50, pos(r.gap))}%;width:${Math.abs(pos(r.gap) - 50)}%;background:${gapCol(r.gap)};"></div>
            ${r.sc.map((g, i) => `<div class="gap-mk" title="Kịch bản ${GAP_SCEN[i].name}: lãi/lỗ ${gapPct(gapPL(g))} · gap ${gapPct(g)}" style="left:${pos(g)}%;"><i>${GAP_SCEN[i].name}</i></div>`).join('')}
          </div>
          <div class="gap-val" style="color:${gapCol(r.gap)};">${gapPct(gapPL(r.gap))}<div class="sm" style="font-weight:400;">gap ${gapPct(r.gap)}</div></div>
        </div>`).join('')}
      <div class="gap-note">Đường giữa = hòa vốn (giá trị = vốn). Thanh đỏ bên trái = đang lỗ; thanh xanh bên phải = đang lãi. Số lớn = lãi/lỗ = giá trị ÷ vốn − 1; số nhỏ = gap = vốn ÷ giá trị − 1 (% NAV cần tăng để hòa vốn, biến dùng cho các ngưỡng 8%/10%). Chữ cái = vị trí sau kịch bản mua.</div>
    </div>`;

  // ---- Bảng hiện tại
  const tbl = `
    <div class="trd-table"><div style="overflow-x:auto;"><table class="gap-tbl">
      <thead><tr><th>Quỹ</th><th>CCQ</th><th>Giá vốn BQ</th><th>NAV</th><th>Vốn</th><th>Giá trị</th><th>Lãi/lỗ</th><th>Gap (cần tăng)</th><th>Mục tiêu 2026</th><th>Còn thiếu</th></tr></thead>
      <tbody>
      ${base.per.map((p, i) => { const f = funds[i]; const thieu = isNaN(f.muctieu) ? NaN : f.muctieu - p.val;
        return `<tr><td><b>${p.ma}</b></td><td>${fmtNum(p.qty)}</td><td>${fmtNum(p.cost)}</td><td>${fmtNum(f.nav)}</td><td>${fmtVND(p.von)}</td><td>${fmtVND(p.val)}</td>
        <td style="color:${gapCol(p.gap)};font-weight:700;">${gapPct(gapPL(p.gap))}</td><td style="color:${gapCol(p.gap)};font-weight:700;">${gapPct(p.gap)}</td><td>${isNaN(f.muctieu) ? '—' : fmtVND(f.muctieu)}</td><td>${isNaN(thieu) ? '—' : (thieu > 0 ? fmtVND(thieu) : 'đủ')}</td></tr>`; }).join('')}
      <tr class="gap-core"><td><b>CORE</b></td><td>—</td><td>—</td><td>—</td><td>${fmtVND(base.core.von)}</td><td>${fmtVND(base.core.val)}</td>
        <td style="color:${gapCol(base.core.gap)};font-weight:700;">${gapPct(gapPL(base.core.gap))}</td><td style="color:${gapCol(base.core.gap)};font-weight:700;">${gapPct(base.core.gap)}</td><td>—</td><td>—</td></tr>
      </tbody></table></div></div>`;

  // ---- Mô phỏng
  const used = scs.map(c => c.tien);
  const sim = `
    <div class="gap-sim-head">
      <label>Vốn chờ (iPower): <input type="text" value="${GAP_CASH.toLocaleString('vi-VN')}" onchange="gapSetCash(this.value)" style="width:120px;"></label>
      <button class="gap-btn" onclick="gapAddScenario()">+ Kịch bản</button>
      <button class="gap-btn ghost" onclick="gapClear()" ${GAP_SCEN.length ? '' : 'disabled'}>Xóa giả định</button>
    </div>
    ${GAP_SCEN.length ? `
    <div class="trd-table"><div style="overflow-x:auto;"><table class="gap-tbl gap-sim">
      <thead><tr><th>Quỹ</th><th>Gap hiện tại</th>
        ${GAP_SCEN.map((s, i) => `<th colspan="2">Kịch bản ${s.name} <button class="gap-x" title="Bỏ kịch bản" onclick="gapRemoveScenario(${i})">−</button></th>`).join('')}</tr>
        <tr class="sub"><th></th><th></th>${GAP_SCEN.map(() => '<th>Mua (đ) · NAV mua</th><th>Gap sau · Giá vốn mới</th>').join('')}</tr></thead>
      <tbody>
      ${funds.map((f, fi) => `<tr><td><b>${f.ma}</b><div class="sm">NAV ${fmtNum(f.nav)}</div></td><td style="color:${gapCol(base.per[fi].gap)};">${gapPct(base.per[fi].gap)}</td>
        ${GAP_SCEN.map((s, si) => { const i = s.inp[f.ma] || {}; const r = scs[si].per[fi];
          return `<td><input type="text" inputmode="numeric" placeholder="0" value="${i.amt || ''}" onchange="gapSetInp(${si},'${f.ma}','amt',this.value)" style="width:92px;">
                  <input type="text" inputmode="numeric" placeholder="${fmtNum(f.nav)}" value="${i.nav || ''}" onchange="gapSetInp(${si},'${f.ma}','nav',this.value)" style="width:72px;"></td>
                  <td><b style="color:${gapCol(r.gap)};">${gapPct(r.gap)}</b><div class="sm">${fmtNum(r.cost)}</div></td>`; }).join('')}</tr>`).join('')}
      <tr class="gap-core"><td><b>CORE</b></td><td style="color:${gapCol(base.core.gap)};">${gapPct(base.core.gap)}</td>
        ${scs.map(c => `<td><b>${fmtVND(c.tien)}</b></td><td><b style="color:${gapCol(c.core.gap)};">${gapPct(c.core.gap)}</b><div class="sm">${(c.core.gap - base.core.gap) * 100 >= 0 ? '+' : ''}${((c.core.gap - base.core.gap) * 100).toFixed(2)} điểm</div></td>`).join('')}</tr>
      <tr><td>Vốn chờ còn lại</td><td></td>${used.map(u => { const left = GAP_CASH - u; return `<td colspan="2" style="color:${left < 0 ? '#c0392b' : 'inherit'};">${fmtVND(left)}${left < 0 ? ' (vượt)' : ''}</td>`; }).join('')}</tr>
      </tbody></table></div></div>
    <div class="gap-note">Nhập số tiền mua cho từng quỹ (không phải %). Ô NAV mua để trống = NAV hiện tại. Giá vốn mới = (vốn + tiền) ÷ (CCQ + tiền/NAV mua). Gap luôn tính theo NAV hiện tại. Giả định chỉ nằm trong bộ nhớ, tải lại trang là mất; không ghi vào Sheet.</div>`
    : '<div class="gap-note">Bấm “+ Kịch bản” để thử mua nhiều quỹ cùng lúc và xem gap thay đổi.</div>'}`;

  el.innerHTML = chart + tbl + `<h3 class="gap-h">Mô phỏng mua</h3>` + sim + convHtml();
}

// Dòng tiền — line chart SVG đơn giản, vẽ Số dư lũy kế (Ipower) qua các dòng gần nhất
function renderDongTien(){
  const el = document.getElementById('trd-dongtien-chart');
  if (!el) return;
  if (!IPOWER.length){ el.innerHTML = ''; return; }

  const N = 30;
  const rows = IPOWER.slice(-N);
  const vals = rows.map(r => parseVNNumber(r['Số dư lũy kế']) || 0);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.1 || max * 0.1 || 1;
  const yMin = min - pad, yMax = max + pad;

  const W = 600, H = 160, ML = 4, MR = 4, MT = 8, MB = 8;
  const plotW = W - ML - MR, plotH = H - MT - MB;
  const stepX = vals.length > 1 ? plotW / (vals.length - 1) : 0;
  const yToSvg = v => MT + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;

  const points = vals.map((v, i) => `${(ML + i * stepX).toFixed(1)},${yToSvg(v).toFixed(1)}`).join(' ');
  const areaPoints = `${ML},${MT + plotH} ${points} ${ML + (vals.length - 1) * stepX},${MT + plotH}`;

  const last = vals[vals.length - 1];
  const first = vals[0];
  const tangGiam = last - first;

  el.innerHTML = `
    <div class="dt-chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <polyline points="${areaPoints}" fill="var(--moss-soft)" stroke="none" />
        <polyline points="${points}" fill="none" stroke="var(--moss)" stroke-width="2" />
      </svg>
      <div class="dt-chart-caption">
        ${rows.length} giao dịch gần nhất · Số dư hiện tại <b style="color:var(--ink);">${fmtVND(last)}</b>
        · ${tangGiam >= 0 ? 'tăng' : 'giảm'} <span class="${tangGiam >= 0 ? 'gain' : 'loss'}">${fmtVND(Math.abs(tangGiam))}</span> so với đầu chuỗi
      </div>
    </div>
  `;
}

// Hiệu suất thực thi — đối chiếu Lãi/lỗ của từng lệnh Bán với checklist 3 câu của lần Mua gần nhất
// cùng mã trước ngày bán (chỉ CP có checklist; CCQ/ETF không có nên tự rơi vào "Không rõ").
function buildHieuSuat(){
  const sells = INOUT.filter(r => r['Loại giao dịch'] === 'Bán');
  const buys  = INOUT.filter(r => r['Loại giao dịch'] === 'Mua' && r['Checklist 3 câu']);

  const buckets = {};
  sells.forEach(r => {
    const ma = r['Mã'];
    const dSell = parseTradingDate(r['Ngày']);
    const ll = parseVNNumber(r['Lãi/lỗ']) || 0;

    let best = null, bestDate = -Infinity;
    buys.forEach(b => {
      if (b['Mã'] !== ma) return;
      const dBuy = parseTradingDate(b['Ngày']);
      if (dBuy <= dSell && dBuy > bestDate) { bestDate = dBuy; best = b; }
    });
    const score = best ? best['Checklist 3 câu'] : 'Không rõ';

    if (!buckets[score]) buckets[score] = { count: 0, win: 0, tongLai: 0, tongLo: 0 };
    buckets[score].count++;
    if (ll >= 0) { buckets[score].win++; buckets[score].tongLai += ll; }
    else { buckets[score].tongLo += ll; }
  });
  return buckets;
}

function renderHieuSuat(){
  const buckets = buildHieuSuat();
  const scores = Object.keys(buckets);
  const elS = document.getElementById('trd-hieusuat-summary');
  const elT = document.getElementById('trd-hieusuat-table');
  if (!elS || !elT) return;

  if (!scores.length){
    elS.innerHTML = '';
    elT.innerHTML = `<div class="trd-closed">Chưa có lệnh bán nào để thống kê.</div>`;
    return;
  }

  let tongLenh = 0, tongWin = 0, tongLai = 0, tongLo = 0;
  scores.forEach(s => {
    const b = buckets[s];
    tongLenh += b.count; tongWin += b.win; tongLai += b.tongLai; tongLo += b.tongLo;
  });
  const winRate = tongLenh ? (tongWin / tongLenh * 100) : 0;
  const soLoseLenh = tongLenh - tongWin;
  const avgWin = tongWin ? (tongLai / tongWin) : 0;
  const avgLoss = soLoseLenh ? (tongLo / soLoseLenh) : 0; // âm
  const rr = avgLoss !== 0 ? (avgWin / Math.abs(avgLoss)) : NaN;

  elS.innerHTML = `
    <div class="trd-card">
      <div class="label">Tỉ lệ thắng</div>
      <div class="value ${winRate >= 50 ? 'gain' : 'loss'}">${winRate.toFixed(0)}%</div>
      <div class="sub">${tongWin}/${tongLenh} lệnh bán</div>
    </div>
    <div class="trd-card">
      <div class="label">Lãi TB / lệnh thắng</div>
      <div class="value gain">${fmtVND(avgWin)}</div>
    </div>
    <div class="trd-card">
      <div class="label">Lỗ TB / lệnh thua</div>
      <div class="value loss">${fmtVND(avgLoss)}</div>
    </div>
    <div class="trd-card">
      <div class="label">R:R trung bình</div>
      <div class="value">${isNaN(rr) ? '—' : rr.toFixed(2) + ':1'}</div>
    </div>
  `;

  // Sắp xếp: 3/3, 2/3, 1/3, 0/3, rồi "Không rõ"
  const order = { '3/3': 0, '2/3': 1, '1/3': 2, '0/3': 3, 'Không rõ': 4 };
  const sortedScores = scores.sort((a, b) => (order[a] ?? 9) - (order[b] ?? 9));

  elT.innerHTML = `
    <div class="trd-row head" style="grid-template-columns:1fr .8fr .8fr 1fr 1fr;"><div>Checklist</div><div>Số lệnh</div><div>Tỉ lệ thắng</div><div>Tổng lãi</div><div>Tổng lỗ</div></div>
    ${sortedScores.map(s => {
      const b = buckets[s];
      const wr = b.count ? (b.win / b.count * 100) : 0;
      return `
        <div class="trd-row" style="grid-template-columns:1fr .8fr .8fr 1fr 1fr;">
          <div class="ma">${s}</div>
          <div class="num">${b.count}</div>
          <div class="num ${wr >= 50 ? 'gain' : 'loss'}">${wr.toFixed(0)}%</div>
          <div class="num gain">${fmtVND(b.tongLai)}</div>
          <div class="num loss">${fmtVND(b.tongLo)}</div>
        </div>`;
    }).join('')}
  `;
}

function renderDanhMucQuy(){
  const keys = Object.keys(DMQ_SUMMARY);
  // Fund cards — click để lọc danh mục CP của quỹ đó
  document.getElementById('trd-dmq-cards').innerHTML = keys.map(k => {
    const s = DMQ_SUMMARY[k];
    const proxy = s.proxy;
    const hasNav = !isNaN(s.hienTai) && s.hienTai !== 0;
    const isActive = selectedFund === k;
    return `
      <div class="trd-card${isActive ? ' trd-active' : ''}" style="cursor:pointer;" onclick="selectFund('${k}')">
        <div class="label">${k}</div>
        <div class="value ${isNaN(proxy) ? '' : (proxy >= 0 ? 'gain' : 'loss')}">${isNaN(proxy) ? '—' : (proxy >= 0 ? '+' : '') + proxy.toFixed(2) + '%'}</div>
        <div class="sub">${hasNav ? fmtNum(s.hienTai) + ' → ' + fmtNum(s.kyVong) : 'Tap để xem danh mục'}</div>
      </div>`;
  }).join('');

  // Update toggle label
  const toggleLabel = document.getElementById('trd-dmq-toggle-label');
  if (toggleLabel) {
    toggleLabel.textContent = selectedFund
      ? `Danh mục ${selectedFund} (${countFundRows(selectedFund)} mã)`
      : 'Xem % thay đổi giá theo từng mã';
  }

  // Filter rows by selected fund
  let rows = DANHMUCQUY.filter(r => r['Mã CP']);
  if (selectedFund) {
    rows = rows.filter(r => {
      const v = r[selectedFund];
      return v && String(v).trim() !== '' && String(v).trim() !== '0';
    });
  }

  const filterHint = selectedFund
    ? `<div class="fund-filter-hint">Đang lọc: <b>${selectedFund}</b> &nbsp;·&nbsp; <a onclick="selectFund('${selectedFund}');return false;">bỏ lọc</a></div>`
    : '';

  document.getElementById('trd-dmq-detail').innerHTML = filterHint + rows.map(r => {
    const pct = parseVNNumber(r['% thay đổi giá']);
    // Badge cho các quỹ giữ mã này (chỉ hiện khi chưa lọc)
    const fundBadges = !selectedFund
      ? keys.filter(k => { const v = r[k]; return v && String(v).trim() !== '' && String(v).trim() !== '0'; })
            .map(k => `<span class="fund-badge">${k}</span>`).join('')
      : '';
    return `
      <div class="trd-dmq-row">
        <div><b>${r['Mã CP']}</b>${fundBadges}</div>
        <div class="${isNaN(pct) ? '' : (pct >= 0 ? 'gain' : 'loss')}">${isNaN(pct) ? '—' : (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%'}</div>
        <div class="meta">${r['Ngày cập nhật'] || ''} ${r['Giờ cập nhật'] || ''}</div>
      </div>`;
  }).join('') || `<div style="font-size:12.5px;color:var(--muted);padding:10px 0;">Chưa có dữ liệu cho quỹ này.</div>`;
}

function countFundRows(fund){
  return DANHMUCQUY.filter(r => r['Mã CP'] && r[fund] && String(r[fund]).trim() !== '' && String(r[fund]).trim() !== '0').length;
}

