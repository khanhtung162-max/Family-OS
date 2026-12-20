// [module] ai/kiem.js — Trợ lý AI › thẻ duyệt từng câu, "Kiểm bước đầu" (máy kiểm cơ học), "Kiểm lượt 2" (AI giải mù lại).
// NGUYÊN TẮC: mọi thứ ở đây CHỈ BÁO / GẮN CỜ — không tự sửa câu, không tự xoá câu, không tự đổi đáp án.
// Người lớn vẫn là người duyệt cuối (quy ước mục 4: "Việc tự rà không thay cho bước người lớn duyệt").

// ---------- Khoá nhận diện 1 câu: câu hỏi + 4 đáp án + đáp án đúng. Phiên bản sửa của cùng 1 câu (đổi đáp án/giải) có khoá riêng,
// nên kết quả kiểm của bản cũ và bản mới không đè lên nhau (app không còn tự gộp câu trùng chữ). ----------
function aiDjb(s){
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'q' + (h >>> 0).toString(36) + '_' + s.length;
}
function aiQHash(r){
  return aiDjb([aiNormQ(r && r.cauHoi), aiNormQ(r && r.A), aiNormQ(r && r.B), aiNormQ(r && r.C), aiNormQ(r && r.D), String((r && r.dapAnDung) || '').trim()].join('\u0001'));
}
function aiQHashLegacy(r){ return aiDjb(aiNormQ(r && r.cauHoi)); }   // khoá cũ (chỉ theo câu hỏi) — còn đọc được kết quả kiểm đã lưu từ trước

function aiSessionChecks(create){
  const s = aiGetCurrentSession();
  if (!s) return {};
  if (create && !s.checks) s.checks = {};
  return s.checks || {};
}

// Ô "Kiểm 2" ở cuối mỗi dòng bảng câu hỏi: — (chưa kiểm) | ✓ | ℹ n | ⚠ n (rê chuột để đọc lý do). Chỉ hiển thị, không bấm sửa được.
function aiCheckCellHtml(r){
  const all = aiSessionChecks(), c = all[aiQHash(r)] || all[aiQHashLegacy(r)];
  let cell = '<span class="who">—</span>';
  if (c){
    const hard = c.hard || [], soft = c.soft || [];
    const tip = escapeHtml(hard.concat(soft).join('\n') + (c.model ? '\n[' + c.model + ']' : ''));
    if (hard.length) cell = `<span title="${tip}" style="color:var(--danger);cursor:help;">⚠ ${hard.length}</span>`;
    else if (soft.length) cell = `<span title="${tip}" style="cursor:help;">ℹ ${soft.length}</span>`;
    else cell = `<span title="${tip}" style="color:var(--moss, #2e7d32);cursor:help;">✓</span>`;
  }
  return `<td>${cell}</td>`;
}

// ---------- Kiểm bước đầu (máy kiểm, không dùng AI, không tốn quota) ----------
const AI_BOOK_RE = /(SGK|SBT|SGV|VBT|giáo án)/i;
function aiBookOf(text){
  const m = String(text || '').match(AI_BOOK_RE);
  if (!m) return '';
  const b = m[1].toUpperCase();
  return b === 'GIÁO ÁN' ? 'SGV' : b;   // quy ước: giáo án tính vào phần SGV
}
// "SGK tr.12" / "SBT tr.8–9" / "SBT Toán 6.pdf tr.36, bài 3.20" (quy ước lần 7: thêm số bài/ví dụ/mục sau số trang) / "AI (dựa SGK tr.12)" / "SGK tr.12 (soạn lại)" / "... không rõ trang"
const AI_NGUON_ITEM_RE = /^(AI \(dựa (SGK|SBT|SGV)[^()]*? tr\.\d+([–-]\d+)?\)|(SGK|SBT|SGV|Giáo án)( [^,;]*?)? tr\.\d+([–-]\d+)?(, [^;]+?)?( \(soạn lại\))?|(SGK|SBT|SGV|Giáo án)[^,;]*không rõ trang)$/;
function aiNguonItems(s){ return String(s || '').split(/\s*;\s*|\s*,\s*(?=(?:AI|SGK|SBT|SGV|Giáo án))/).map(x => x.trim()).filter(Boolean); }
function aiNguonPages(s){
  const out = [];
  String(s || '').replace(/(SGK|SBT|SGV|giáo án)[^;,]*?tr\.\s*(\d+)(?:\s*[–-]\s*(\d+))?/gi, (_, b, a, z) => {
    const book = aiBookOf(b);
    out.push([book, +a]); if (z) out.push([book, +z]);
    return '';
  });
  return out;
}
function aiTokens(s){ return new Set(String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1)); }
function aiJaccard(a, b){
  let inter = 0; a.forEach(x => { if (b.has(x)) inter++; });
  const uni = a.size + b.size - inter;
  return uni ? inter / uni : 0;
}
function aiGroupOf(code){ return String(code || '').trim().replace(/\.\d+$/, ''); }
function aiPct(x, n){ return n ? Math.round(100 * x / n) + '%' : '0%'; }

// items: danh sách { r } đã sắp xếp (thứ tự = STT khi xuất). Trả về { lines:[{ok,text}], flags:[{n,text}] }.
function aiMechanicalCheck(items){
  const lines = [], flags = [];
  const n = items.length;
  const rows = items.map(it => it.r);
  const flag = (i, text) => flags.push({ n: i + 1, text });
  const sumLine = (ok, text) => lines.push({ ok, text });

  // Phân bố đáp án
  const dist = { A: 0, B: 0, C: 0, D: 0 };
  rows.forEach(r => { const k = String(r.dapAnDung || '').trim().toUpperCase(); if (dist[k] !== undefined) dist[k]++; });
  const dmax = Math.max(...Object.values(dist)), dmin = Math.min(...Object.values(dist));
  const distTxt = `A ${dist.A} · B ${dist.B} · C ${dist.C} · D ${dist.D}`;
  if (n >= 8 && (dmax / n > 0.4 || dmin / n < 0.1)) sumLine(false, `Phân bố đáp án đúng lệch: ${distTxt} (quy ước: đều giữa A, B, C, D).`);
  else sumLine(true, `Phân bố đáp án đúng: ${distTxt}.`);

  // Đáp án đúng luôn dài nhất?
  let longest = 0;
  rows.forEach(r => {
    const opt = { A: r.A, B: r.B, C: r.C, D: r.D }, k = String(r.dapAnDung || '').trim().toUpperCase();
    if (!opt[k]) return;
    const len = String(opt[k]).length;
    if (['A','B','C','D'].filter(x => x !== k).every(x => String(opt[x] || '').length < len)) longest++;
  });
  if (n >= 8 && longest / n > 0.5) sumLine(false, `Đáp án đúng là phương án dài nhất ở ${longest}/${n} câu — học sinh đoán được theo độ dài.`);
  else sumLine(true, `Đáp án đúng là phương án dài nhất ở ${longest}/${n} câu.`);

  // Theo từng bài (gộp các mục B1.1, B1.2... thành 1 bài)
  const groups = new Map();
  items.forEach((it, i) => { const g = aiGroupOf(it.r.bai) || '(thiếu mã bài)'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); });
  const codeCol = (typeof aiSkillsCodeCol === 'function') ? aiSkillsCodeCol() : '';
  groups.forEach((idxs, g) => {
    const gn = idxs.length, rs = idxs.map(i => rows[i]);
    // Level
    const lv = { 1: 0, 2: 0, 3: 0 }; rs.forEach(r => { if (lv[Number(r.level)] !== undefined) lv[Number(r.level)]++; });
    const lvTxt = `Lv1 ${lv[1]} · Lv2 ${lv[2]} · Lv3 ${lv[3]}`;
    const lvBad = gn >= 8 && ([1,2,3].some(k => lv[k] / gn < 0.2 - 1e-9) || [1,2,3].some(k => lv[k] / gn > 0.4 + 1e-9));
    sumLine(!lvBad, `${g}: Level ${lvTxt} (đích 30/40/30%, mỗi Level 20–40%).`);
    // Nguồn
    const bk = { SGK: 0, SBT: 0, SGV: 0, khác: 0 };
    rs.forEach(r => { const b = aiBookOf(r.nguon); bk[b || 'khác']++; });
    const bkTxt = `SGK ${bk.SGK} · SBT ${bk.SBT} · SGV ${bk.SGV}${bk['khác'] ? ' · khác ' + bk['khác'] : ''}`;
    const tgt = { SGK: 0.4, SBT: 0.3, SGV: 0.3 };
    const bkBad = gn >= 8 && (['SGK','SBT','SGV'].some(k => Math.abs(bk[k] / gn - tgt[k]) > 0.15) || bk['khác'] > 0);
    sumLine(!bkBad, `${g}: Nguồn ${bkTxt} (đích 40/30/30%).`);
    // Skill
    const sk = new Map(); rs.forEach(r => { const k = String(r.skill || '').trim(); sk.set(k, (sk.get(k) || 0) + 1); });
    const skTxt = [...sk.entries()].map(([k, v]) => `${k || '(trống)'} ${v}`).join(' · ');
    let need = 10, missing = [];
    if (codeCol && typeof SKILLS !== 'undefined'){
      const codes = new Set(idxs.map(i => String(rows[i].bai || '').trim()));
      const expected = new Set(SKILLS.filter(s => [...codes].some(c => s[codeCol] === c) || aiGroupOf(s[codeCol]) === g).map(s => String(s['Skill'] || '').trim()).filter(Boolean));
      if (expected.size){ need = Math.max(10, 5 * expected.size); missing = [...expected].filter(k => (sk.get(k) || 0) < 5); }
    }
    const skBad = gn < need || missing.length > 0;
    sumLine(!skBad, `${g}: ${gn} câu (tối thiểu ${need}); theo Skill: ${skTxt}${missing.length ? ` — Skill dưới 5 câu hoặc thiếu: ${missing.join(', ')}` : ''}.`);
  });

  // Theo từng câu
  const attach = (typeof aiAttachments !== 'undefined' ? aiAttachments : []).filter(a => a.kind === 'pdf' && a.meta && a.meta.from);
  const ranges = {};
  attach.forEach(a => { const b = aiBookOf(a.meta.fileName); if (b){ (ranges[b] = ranges[b] || []).push([a.meta.from, a.meta.to]); } });
  const ctxCodes = (typeof aiCtx !== 'undefined' && aiCtx.codes) ? aiCtx.codes : [];
  const tok = rows.map(r => aiTokens(r.cauHoi));
  rows.forEach((r, i) => {
    const lv = Number(r.level);
    if (!(r.bai || '').trim()) flag(i, 'Thiếu Mã bài');
    else if (ctxCodes.length && !ctxCodes.includes(String(r.bai).trim())) flag(i, `Mã bài ${r.bai} không nằm trong các bài đang chọn ở thanh 🎯`);
    if (![1,2,3].includes(lv)) flag(i, `Level "${r.level ?? ''}" không phải 1/2/3`);
    if (!/^[ABCD]$/.test(String(r.dapAnDung || '').trim())) flag(i, `Đáp án đúng "${r.dapAnDung ?? ''}" không phải A/B/C/D`);
    if (!(r.skill || '').trim()) flag(i, 'Thiếu Skill');
    else if (codeCol && typeof SKILLS !== 'undefined' && (r.bai || '').trim()){
      const own = SKILLS.filter(s => s[codeCol] === String(r.bai).trim()).map(s => String(s['Skill'] || '').trim());
      if (own.length && !own.includes(String(r.skill).trim())) flag(i, `Skill "${r.skill}" không có trong dòng SKILL của mã ${r.bai}`);
    }
    if (r.tuDuyLapLuan == null || r.tuDuyLapLuan === '') flag(i, 'Thiếu TuDuyLapLuan (quy ước: bằng Level)');
    else if (Number(r.tuDuyLapLuan) !== lv) flag(i, `TuDuyLapLuan ${r.tuDuyLapLuan} khác Level ${r.level}`);
    if (r.phanBien != null && r.phanBien !== '') flag(i, 'PhanBien phải để trống ở giai đoạn này');
    const opts = [r.A, r.B, r.C, r.D].map(x => aiNormQ(x));
    if (new Set(opts).size < 4) flag(i, 'Có hai phương án trùng nhau');
    if (opts.some(x => /tất cả (các )?(đáp án|phương án|đều)|cả [a-d] và [a-d]|không có đáp án nào/.test(x))) flag(i, 'Dùng phương án kiểu "Tất cả đều đúng / Cả A và B"');
    // Nguồn: định dạng + trang
    const ng = String(r.nguon || '').trim();
    if (!ng) flag(i, 'Thiếu Nguồn');
    else {
      const its = aiNguonItems(ng);
      if (!its.length || !its.every(x => AI_NGUON_ITEM_RE.test(x))) flag(i, `Nguồn "${ng}" sai định dạng (đúng: "SGK tr.12", "AI (dựa SGK tr.12)", "... (soạn lại)", hoặc "không rõ trang")`);
      aiNguonPages(ng).forEach(([b, p]) => {
        const rg = ranges[b];
        if (rg && !rg.some(([a, z]) => p >= a && p <= z)) flag(i, `Nguồn ghi ${b} tr.${p} nhưng ${b} chỉ đính kèm trang PDF ${rg.map(x => x[0] + '–' + x[1]).join(', ')} — có thể ghi số trang IN thay vì số trang PDF`);
      });
    }
    // Trùng ý
    for (let j = i + 1; j < rows.length; j++){
      if (aiJaccard(tok[i], tok[j]) >= 0.75) flag(i, `Gần như trùng câu ${j + 1}`);
    }
  });
  return { lines, flags };
}

// ---------- AI duyệt riêng: nhà cung cấp / model / key độc lập với AI đang soạn ----------
const AI_P2_PROV_KEY = 'familyos_ai_p2_provider', AI_P2_MODEL_PREFIX = 'familyos_ai_p2_model_';
function aiP2ProvId(){ const el = document.getElementById('aiP2Prov'); return (el && AI_PROVIDERS[el.value]) ? el.value : 'gemini'; }
function aiP2Prov(){ return AI_PROVIDERS[aiP2ProvId()]; }
function aiP2ModelNow(){
  const el = document.getElementById('aiP2Model'), prov = aiP2Prov();
  if (!el) return prov.models[0];
  if (el.value === AI_CUSTOM_MODEL){ const c = document.getElementById('aiP2Custom'); return (c && c.value.trim()) || ''; }
  return el.value || prov.models[0];
}
function aiP2FillModels(pid, wanted){
  const prov = AI_PROVIDERS[pid], m = document.getElementById('aiP2Model'), cus = document.getElementById('aiP2Custom');
  aiFillSelect(m, cus, pid, wanted);
  cus.style.display = (m.value === AI_CUSTOM_MODEL) ? '' : 'none';
  document.getElementById('aiP2Key').placeholder = prov.keyLabel + ' (dán mỗi lần, không lưu)';
}
function aiP2Init(){
  const ps = document.getElementById('aiP2Prov');
  if (!ps || ps.options.length) return;
  Object.entries(AI_PROVIDERS).forEach(([id, p]) => { const o = document.createElement('option'); o.value = id; o.textContent = p.label + (p.tested ? '' : ' (chưa thử thật)'); ps.appendChild(o); });
  const saved = aiStoreGet(AI_P2_PROV_KEY); if (saved && AI_PROVIDERS[saved]) ps.value = saved;
  aiP2FillModels(ps.value, aiStoreGet(AI_P2_MODEL_PREFIX + ps.value));
  aiBindModelLoader('p2', {
    keyId: 'aiP2Key', provId: aiP2ProvId,
    refill: pid => { const keep = aiP2ModelNow(); aiP2FillModels(pid, keep); },
    note: (t, isErr) => { const st = document.getElementById('aiCheckPanel'); if (st){ st.textContent = t; st.title = t; st.style.color = isErr ? 'var(--danger,#b3261e)' : ''; } }
  });
  ps.addEventListener('change', () => {
    aiModelLoadState.p2 = '';
    document.getElementById('aiP2Key').value = '';   // xoá key: tránh gửi nhầm key hãng này sang hãng khác
    aiStoreSet(AI_P2_PROV_KEY, ps.value);
    aiP2FillModels(ps.value, aiStoreGet(AI_P2_MODEL_PREFIX + ps.value));
  });
  const onModel = () => {
    const m = aiP2ModelNow(); if (m) aiStoreSet(AI_P2_MODEL_PREFIX + aiP2ProvId(), m);
    document.getElementById('aiP2Custom').style.display = (document.getElementById('aiP2Model').value === AI_CUSTOM_MODEL) ? '' : 'none';
  };
  document.getElementById('aiP2Model').addEventListener('change', onModel);
  document.getElementById('aiP2Custom').addEventListener('input', onModel);
  aiP2Render();
}
// Danh sách mã bài của phiên hiện tại (tick = sẽ kiểm); giữ nguyên lựa chọn đang có khi vẽ lại
function aiP2Render(){
  const box = document.getElementById('aiP2Codes');
  if (!box) return;
  const prev = new Map([...box.querySelectorAll('.aiP2Code')].map(el => [el.value, el.checked]));
  const { items } = aiCollectSessionRows();
  const cnt = new Map(); items.forEach(it => { const c = (it.r.bai || '').trim() || '(thiếu mã bài)'; cnt.set(c, (cnt.get(c) || 0) + 1); });
  if (!cnt.size){ box.innerHTML = '<span class="who">Chưa có câu nào trong phiên này.</span>'; return; }
  box.innerHTML = [...cnt.entries()].map(([c, n]) => `<label><input type="checkbox" class="aiP2Code" value="${escapeHtml(c)}" ${prev.has(c) ? (prev.get(c) ? 'checked' : '') : 'checked'}> ${escapeHtml(c)} <span class="who">(${n} câu)</span></label>`).join('');
}
if (typeof aiRenderSessionChat === 'function'){
  const _origRender = aiRenderSessionChat;
  aiRenderSessionChat = function(session){ const r = _origRender(session); try { aiP2Render(); } catch(e){} return r; };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aiP2Init); else aiP2Init();

// Kết quả chi tiết hiện thành 1 tin trong khung chat (không chiếm chỗ ở khung chính); hàng Duyệt lần 2 chỉ có 1 dòng trạng thái.
function aiP2Out(title, body){
  const st = document.getElementById('aiCheckPanel');
  if (st){ st.textContent = String(title).replace(/<[^>]+>/g, '').slice(0, 140); st.style.color = ''; st.title = ''; }
  return aiAppendMsg('model', aiCheckPanelHtml(title, body));
}
function aiCheckPanelHtml(title, body){
  return `<div class="who"><b>${title}</b></div>${body}`;
}

function aiRunMechanicalCheck(){
  const items = aiChosenItems('aiP2Code');
  const panel = document.getElementById('aiCheckPanel');
  if (!items.length){ alert('Chưa có câu nào để kiểm (tick mã bài ở khung Duyệt lần 2).'); return; }
  const { lines, flags } = aiMechanicalCheck(items);
  const bad = lines.filter(l => !l.ok).length;
  aiP2Out(`Kiểm bước đầu — ${items.length} câu (máy kiểm, không sửa gì): ${bad ? bad + ' mục lệch · ' : ''}${flags.length} cờ ở từng câu`,
    `<div>${lines.map(l => `<div style="${l.ok ? '' : 'color:var(--danger);'}">${l.ok ? '✓' : '⚠'} ${escapeHtml(l.text)}</div>`).join('')}</div>` +
    (flags.length ? `<div class="who" style="margin-top:6px;">Cờ ở từng câu (STT như trong CSV):</div><div style="max-height:200px;overflow-y:auto;">${flags.slice(0, 80).map(f => `<div>Câu ${f.n}: ${escapeHtml(f.text)}</div>`).join('')}${flags.length > 80 ? `<div class="who">… và ${flags.length - 80} cờ nữa</div>` : ''}</div>`
      : '<div class="who">Không có cờ ở từng câu.</div>') +
    `<div class="who" style="margin-top:6px;">Máy không kiểm được: câu có đúng nội dung sách hay không, độ khó Level thật, đáp án đúng thật — đó là việc của "Kiểm lượt 2" và người duyệt.</div>`);
}

// ---------- Kiểm lượt 2: AI giải MÙ lại từng câu (không thấy đáp án), so với đáp án người soạn ----------
const AI_CHECK_SCHEMA = {
  type: "OBJECT",
  properties: {
    ketQua: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          stt:            { type: "INTEGER", description: "Số thứ tự câu, đúng như trong danh sách đã gửi" },
          dapAnChon:      { type: "STRING",  description: "A, B, C hoặc D; hoặc KHÔNG XÁC ĐỊNH" },
          coTrongNguon:   { type: "BOOLEAN", description: "Nội dung câu có trong tài liệu đính kèm" },
          trangThamChieu: { type: "STRING",  description: "Tên tài liệu + trang PDF nơi thấy nội dung, hoặc không rõ" },
          levelDeXuat:    { type: "INTEGER", description: "1, 2 hoặc 3 theo bảng Level trong quy ước" },
          vanDe:          { type: "STRING",  description: "Vấn đề của câu (mơ hồ, 2 đáp án đúng, nhiễu vô lý, trùng ý, sai nguồn); để trống nếu ổn" }
        },
        required: ["stt", "dapAnChon", "coTrongNguon"]
      }
    }
  },
  required: ["ketQua"]
};

const AI_PASS2_INSTRUCTION =
  'Bạn là người GIẢI ĐỀ ĐỘC LẬP, KHÔNG phải người soạn câu hỏi. Bạn không biết đáp án do người soạn chọn và không được đoán nó.\n' +
  'Chỉ dựa vào tài liệu đính kèm (SGK/SBT/SGV, các trang đã cắt) và quy ước ở trên. Với TỪNG câu trong danh sách:\n' +
  '1) dapAnChon: tự giải rồi chọn đúng MỘT đáp án A/B/C/D. Nếu không xác định được từ nguồn, hoặc có hai đáp án cùng đúng, hoặc không đáp án nào đúng thì ghi "KHÔNG XÁC ĐỊNH" và nêu lý do ở vanDe.\n' +
  '2) coTrongNguon: nội dung câu có trong tài liệu đính kèm hay không (true/false).\n' +
  '3) trangThamChieu: tên file + số trang trong FILE GỐC, theo cách đánh dấu ở phần mô tả PDF đính kèm (ví dụ "SGK Toán 6.pdf tr.7"; không dùng số in ở chân trang). Không thấy thì ghi "không rõ" — tuyệt đối không bịa số trang.\n' +
  '4) levelDeXuat: 1, 2 hoặc 3 theo bảng Level của môn trong quy ước.\n' +
  '5) vanDe: nêu ngắn gọn nếu câu mơ hồ, có phương án nhiễu vô lý, trùng ý với câu khác, diễn đạt dễ hiểu nhầm hoặc sai so với nguồn; để trống nếu câu ổn.\n' +
  'KHÔNG sửa hay viết lại câu. Chỉ trả JSON đúng schema, mỗi câu một mục, stt đúng số thứ tự đã gửi.';

function aiPass2Text(items, ctxText, texts){
  const qs = items.map((it, i) => {
    const r = it.r;
    return `${i + 1}. [Mã bài: ${r.bai || '?'}]\n${r.cauHoi}\nA. ${r.A}\nB. ${r.B}\nC. ${r.C}\nD. ${r.D}`;
  }).join('\n\n');
  const pdfs = (typeof aiAttachments !== 'undefined' ? aiAttachments : []).filter(a => a.kind === 'pdf');
  return ctxText + texts.map(a => `=== TÀI LIỆU: ${a.label} ===\n${a.text}\n\n`).join('') + (pdfs.length ? aiPdfNote(pdfs) : '')
    + `=== YÊU CẦU ===\n${AI_PASS2_INSTRUCTION}\n\n=== DANH SÁCH ${items.length} CÂU (không kèm đáp án) ===\n${qs}`;
}

// Biến kết quả JSON của AI thành cờ cho từng câu. Chỉ gắn cờ, không đụng vào dữ liệu câu.
function aiPass2Flags(res, it){
  const r = it.r, hard = [], soft = [];
  const pick = String(res.dapAnChon || '').trim().toUpperCase();
  const mine = String(r.dapAnDung || '').trim().toUpperCase();
  if (!/^[ABCD]$/.test(pick)) hard.push('AI 2 không xác định được đáp án' + (res.vanDe ? ': ' + res.vanDe : ''));
  else if (pick !== mine) hard.push(`Đáp án AI 2 chọn ${pick}, người soạn ghi ${mine || '?'}`);
  if (res.coTrongNguon === false) hard.push('AI 2 không thấy nội dung câu trong tài liệu đính kèm');
  const lvd = Number(res.levelDeXuat), lv = Number(r.level);
  if ([1,2,3].includes(lvd) && [1,2,3].includes(lv) && Math.abs(lvd - lv) >= 1) soft.push(`AI 2 đề xuất Level ${lvd}, người soạn gắn Level ${lv}`);
  const vd = String(res.vanDe || '').trim();
  if (vd && !/^(không|ổn|ok|none|-)/i.test(vd) && !hard.some(h => h.includes(vd))) soft.push('AI 2: ' + vd);
  if (res.trangThamChieu && !/không rõ/i.test(res.trangThamChieu)){
    soft.push('Trang AI 2 thấy: ' + res.trangThamChieu);
    // Đối chiếu ngược: trang AI 2 tự tìm ra phải khớp trang ghi ở cột Nguồn của câu (lệch quá 1 trang = cờ)
    const p2 = (String(res.trangThamChieu).match(/tr\.?\s*(\d+)/i) || String(res.trangThamChieu).match(/(\d+)\s*$/) || [])[1];
    const mine = aiNguonPages(r.nguon).map(x => x[1]);
    if (p2 && mine.length && !mine.some(m => Math.abs(m - Number(p2)) <= 1)) hard.push(`Trang AI 2 tìm thấy (${p2}) lệch cột Nguồn (${mine.join(', ')})`);
  }
  return { hard, soft, pick, ref: res.trangThamChieu || '' };
}

async function aiPass2(){
  if (aiRun){ alert('Đang có một lượt chạy — đợi xong hoặc bấm Dừng.'); return; }
  const items = aiChosenItems('aiP2Code');
  if (!items.length){ alert('Chưa có câu nào để kiểm (tick mã bài ở khung Duyệt lần 2).'); return; }
  const keyEl = document.getElementById('aiP2Key');
  const apiKey = keyEl.value.trim();
  const prov = aiP2Prov(), pidAtSend = aiP2ProvId(), modelAtSend = aiP2ModelNow();
  if (!apiKey){ alert('Cần dán ' + prov.keyLabel + ' trước.'); keyEl.focus(); return; }
  if (!modelAtSend){ alert('Chưa có mã model.'); return; }
  const attachList = aiAttachments.slice();
  const pdfs = attachList.filter(a => a.kind === 'pdf'), texts = attachList.filter(a => a.kind === 'text');
  if (!attachList.length && !confirm('Chưa đính kèm tài liệu nào — AI 2 sẽ giải không có sách, kết quả "có trong nguồn" sẽ không đáng tin. Vẫn kiểm?')) return;
  if (pdfs.length && !prov.files){ alert(prov.label + ' chưa nhận được file PDF đính kèm. Bỏ PDF hoặc chọn nhà cung cấp khác (Gemini, Claude, GPT).'); return; }
  const drafted = [...new Set(items.map(it => it.model).filter(Boolean))];
  if (!confirm(`Kiểm lượt 2 bằng ${prov.short} / ${modelAtSend}: gửi ${items.length} câu (không kèm đáp án) + ${attachList.length} tài liệu đính kèm — tốn quota ngang một lượt soạn.` +
      (drafted.includes(modelAtSend) ? `\n\nLưu ý: model này cũng chính là model đã soạn các câu — nên chọn model khác để kiểm cho khách quan.` : '') + '\n\nTiếp tục?')) return;

  const ctx = aiBuildContext();
  const contents = [{ role: 'user', parts: [
    ...pdfs.map(a => ({ inline_data: { mime_type: 'application/pdf', data: a.base64 } })),
    { text: aiPass2Text(items, ctx.text, texts) }
  ] }];

  const panel = document.getElementById('aiCheckPanel');
  const btn = document.getElementById('aiP2Run');
  aiRun = { ctl: new AbortController(), cancelled: false, phase: 'call', attempt: 1, total: 4, callStart: Date.now(), start: Date.now(), limitMs: 0, waitUntil: 0 };
  btn.textContent = '⏹ Dừng'; btn.onclick = aiStop;
  const tick = () => {
    if (!aiRun) return;
    const sec = Math.round((Date.now() - aiRun.callStart) / 1000);
    panel.textContent = `Đang chờ ${prov.short} / ${modelAtSend}... ${sec} giây${aiRun.limitMs ? ' (tối đa ' + Math.round(aiRun.limitMs / 1000) + ')' : ''}${aiRun.phase === 'wait' ? ' · đang chờ thử lại do quá tải' : ''}. Bấm Dừng để huỷ.`;
  };
  tick();
  const timer = setInterval(tick, 1000);
  try {
    const { ok, status, data } = await aiCallWithRetry(apiKey, contents, null, prov, modelAtSend, AI_CHECK_SCHEMA);
    clearInterval(timer);
    if (!ok){
      const msg = (data && data.error && data.error.message) || `Lỗi HTTP ${status}`;
      aiP2Out('Kiểm lượt 2 — không chạy được', `<div class="err">${aiFormatErrorHtml(msg)}</div>`);
      return;
    }
    const cand = data.candidates && data.candidates[0];
    const rawText = ((cand && cand.content && cand.content.parts) || []).filter(p => p && p.text && !p.thought).map(p => p.text).join('');
    let parsed;
    try { parsed = JSON.parse(rawText); } catch(e){ aiP2Out('Kiểm lượt 2 — JSON không hợp lệ', '<div class="err">AI trả về JSON không đọc được. Thử chạy lại.</div>'); return; }
    const list = Array.isArray(parsed.ketQua) ? parsed.ketQua : [];
    const checks = aiSessionChecks(true), at = Date.now();
    let covered = 0;
    items.forEach((it, i) => {
      const res = list.find(x => Number(x.stt) === i + 1);
      if (!res) return;
      covered++;
      const f = aiPass2Flags(res, it);
      checks[aiQHash(it.r)] = { hard: f.hard, soft: f.soft, pick: f.pick, model: modelAtSend, pid: pidAtSend, at };
    });
    aiSaveToStorage();
    const missingN = items.length - covered;
    const hardN = items.filter(it => (checks[aiQHash(it.r)] || {}).hard && checks[aiQHash(it.r)].hard.length).length;
    const rows = items.map((it, i) => ({ i, c: checks[aiQHash(it.r)] })).filter(x => x.c && (x.c.hard.length || x.c.soft.length));
    { const session = aiGetCurrentSession(); if (session) aiRenderSessionChat(session); }   // vẽ lại bảng (cột Kiểm 2) TRƯỚC, rồi mới thêm tin kết quả
    aiP2Out(`Kiểm lượt 2 xong — ${prov.short} / ${escapeHtml(modelAtSend)} — ${covered}/${items.length} câu có kết quả, ${hardN} câu bị gắn cờ ⚠ (chỉ báo, không có gì bị sửa)`,
      (missingN ? `<div class="err">AI 2 bỏ sót ${missingN} câu — chạy lại để kiểm đủ.</div>` : '') +
      (rows.length ? `<div style="max-height:240px;overflow-y:auto;">${rows.map(x => `<div style="margin-bottom:4px;"><b>Câu ${x.i + 1}</b> (${escapeHtml(items[x.i].r.bai || '')}): ${x.c.hard.map(t => `<span style="color:var(--danger);">⚠ ${escapeHtml(t)}</span>`).concat(x.c.soft.map(t => `ℹ ${escapeHtml(t)}`)).join(' · ')}</div>`).join('')}</div>`
        : '<div>AI 2 không gắn cờ câu nào.</div>') +
      `<div class="who" style="margin-top:6px;">Cột "Kiểm 2" trong bảng đã cập nhật. AI 2 cũng có thể sai: câu bị gắn cờ cần người đọc lại với sách, câu không cờ vẫn cần người duyệt.</div>`);
  } catch(err){
    clearInterval(timer);
    if (err.name === 'AbortError') aiP2Out('Kiểm lượt 2', '<div>Đã dừng (hoặc quá thời gian chờ).</div>');
    else aiP2Out('Kiểm lượt 2 — lỗi kết nối', `<div class="err">${escapeHtml(err.message)}</div>`);
  } finally {
    clearInterval(timer);
    aiRun = null;
    btn.disabled = false; btn.textContent = '🧪 Chạy duyệt lần 2'; btn.onclick = aiPass2;
  }
}
