// [module] ai/quyuoc.js — Trợ lý AI › file Quy ước soạn quiz (Google Doc), chọn bài đang soạn, ngữ cảnh gửi Gemini, xuất CSV.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 6376–6493. Không đổi nội dung.
// ---------- Lớp 2: file Quy ước soạn quiz (Google Doc) — Tùng sửa Doc là mọi người dùng bản mới ----------
const AI_RULES_MAX_CHARS = 40000; // ~10 nghìn token; quy ước "khung cơ bản" nên ngắn hơn nhiều
let aiRules = null; // { name, text }

async function aiRulesPick(){
  aiDrive.error = '';
  try {
    const file = await FOAuth.pickDriveFile({ title: 'Chọn file Quy ước soạn quiz (Google Doc)', mimeTypes: ['application/vnd.google-apps.document'] });
    if (!file) return;
    aiDrive.busy = `Đang đọc "${file.name}"...`; aiDriveRender();
    const text = (await FOAuth.exportGoogleDocText(file.id)).trim();
    if (!text) throw new Error('File trống.');
    if (text.length > AI_RULES_MAX_CHARS) throw new Error(`File dài ${text.length.toLocaleString('vi-VN')} ký tự, vượt ${AI_RULES_MAX_CHARS.toLocaleString('vi-VN')} — quy ước nên giữ ở mức khung cơ bản, rút gọn lại.`);
    aiRules = { name: file.name, text };
  } catch(err){
    aiDrive.error = 'Không đọc được file quy ước: ' + err.message;
  } finally {
    aiDrive.busy = ''; aiDriveRender();
  }
}
function aiRulesClear(){ aiRules = null; aiDriveRender(); }

// ---------- Lớp 1: bài đang soạn — lấy từ Lessons + Skills (app đã tải sẵn lúc mở trang) ----------
// Chọn nhiều Mã bài một lượt: cùng 1 Môn, cùng 1 chương (đoạn thứ 3 của mã: C1, U1, B1...), thứ tự = thứ tự đã tích.
let aiCtx = { subject: '', chapter: '', codes: [] };
const AI_CTX_MAX_QUESTIONS = 100; // trần số câu cho 1 lô (nhắc trong thanh chọn bài; app không tự đếm trước)

// Tên cột mã bài trong tab Skills (dò theo tên thường gặp, không phụ thuộc thứ tự cột)
function aiSkillsCodeCol(){
  const cols = SKILLS.length ? Object.keys(SKILLS[0]) : [];
  return cols.find(c => /^(lesson code|mã bài|ma bai|mã)$/i.test(c.trim())) || '';
}

// Chương của 1 mã bài: HK1-TO6-C1-B1.1 → C1 · HK1-AN6-U1-CL2 → U1 · HK1-NV6-B1-Đ1 → B1
function aiChapterOf(code){ return String(code || '').split('-')[2] || ''; }

// "Bài" của 1 mã bài (đơn vị khoá khi chọn mã bài) = phần mã tính đến đoạn B<số> hoặc U<số> đầu tiên, bỏ đuôi .số:
//   HK1-TO6-C4-B20.3 → HK1-TO6-C4-B20 · HK1-TV4-C1-B1-Đ → HK1-TV4-C1-B1 · HK1-NV6-B1-Đ1 → HK1-NV6-B1 · HK1-AN6-U1-CL2 → HK1-AN6-U1
// Mã không có đoạn B/U (mục lục ML, mã cấp chương C1, RV1, ONHK1, LTC...) → tự thành một nhóm riêng, không chọn chung với bài khác.
function aiBaiOf(code){
  const parts = String(code || '').split('-');
  for (let i = 2; i < parts.length; i++){
    if (/^[BU]\d+(\.\d+)?$/i.test(parts[i])) return parts.slice(0, i).concat(parts[i].replace(/\.\d+$/, '')).join('-');
  }
  return String(code || '');
}

// Khoá của 1 lô = Bài, một quy tắc chung cho MỌI môn (không có ngoại lệ theo môn).
function aiLockKeyOf(code){ return aiBaiOf(code); }

// Ô có chứa đúng mã bài (U1 khác U10, B1.1 khác B1.10)
function aiCellHasCode(cell, code){
  const s = String(cell), c = String(code);
  let i = s.indexOf(c);
  while (i !== -1){
    const next = s.charAt(i + c.length);
    const prev = i > 0 ? s.charAt(i - 1) : '';
    const nextOk = !next || !(/[0-9A-Za-zÀ-ỹ_]/.test(next) || (next === '.' && /\d/.test(s.charAt(i + c.length + 1))));
    const prevOk = !prev || !/[0-9A-Za-zÀ-ỹ_-]/.test(prev);
    if (nextOk && prevOk) return true;
    i = s.indexOf(c, i + 1);
  }
  return false;
}

// Nhảy từ màn quiz của con sang Trợ lý AI (?lesson=<mã bài>): chọn sẵn môn và mã bài đó
function aiCtxFromUrl(){
  const code = new URLSearchParams(window.location.search).get('lesson');
  if (!code) return;
  const l = LESSONS.find(x => x["Lesson code"] === code);
  if (!l) return;
  aiCtx = { subject: l["Subject"], chapter: '', codes: [code] };
  aiCtxRender();
}
function aiCtxSetSubject(v){ aiCtx = { subject: v, chapter: '', codes: [] }; aiCtxRender(); }
function aiCtxSetChapter(v){ aiCtx.chapter = v; aiCtx.codes = []; aiCtxRender(); }
function aiCtxToggle(code, on){
  const i = aiCtx.codes.indexOf(code);
  aiCtx.warn = '';
  if (on && i === -1 && aiCtx.codes.length && aiLockKeyOf(code) !== aiLockKeyOf(aiCtx.codes[0])){
    aiCtx.warn = 'Một lô chỉ chọn các mã bài thuộc CÙNG 1 Bài (' + aiLockKeyOf(aiCtx.codes[0]) + '). Soạn xong lô này, bấm "Bỏ hết" rồi chọn Bài tiếp theo.';
    aiCtxRender(); return;
  }
  if (on && i === -1) aiCtx.codes.push(code);
  if (!on && i !== -1) aiCtx.codes.splice(i, 1);
  aiCtxRender();
}
function aiCtxMove(code, d){
  const i = aiCtx.codes.indexOf(code), j = i + d;
  if (i === -1 || j < 0 || j >= aiCtx.codes.length) return;
  [aiCtx.codes[i], aiCtx.codes[j]] = [aiCtx.codes[j], aiCtx.codes[i]];
  aiCtxRender();
}
function aiCtxClear(){ aiCtx.codes = []; aiCtx.warn = ''; aiCtxRender(); }
function aiCtxSelectAll(){      // chọn cả Bài (cùng Bài với mã đang chọn); không còn chọn cả chương
  const key = aiCtx.codes.length ? aiLockKeyOf(aiCtx.codes[0]) : '';
  if (!key) return;
  aiCtx.codes = LESSONS.filter(l => l["Subject"] === aiCtx.subject && l["Lesson code"] && aiLockKeyOf(l["Lesson code"]) === key).map(l => l["Lesson code"]);
  aiCtxRender();
}

function aiCtxRender(){
  const bar = document.getElementById('aiCtxBar');
  if (!bar) return;
  const subjects = [...new Set(LESSONS.map(l => l["Subject"]).filter(Boolean))];
  const inSubject = LESSONS.filter(l => l["Subject"] === aiCtx.subject && l["Lesson code"]);
  const lessons = inSubject;   // cả môn: chương đã nằm trong mã bài nên không cần ô chọn chương
  const nameOf = c => (LESSONS.find(l => l["Lesson code"] === c) || {})["Lesson name"] || '';
  const info = aiCtx.codes.length ? aiBuildLessonContext() : null;
  // Vẽ lại cả thanh sẽ làm danh sách cuộn về đầu: nhớ vị trí cuộn rồi trả lại sau khi vẽ
  const oldList = document.getElementById('aiCtxList');
  const keepList = oldList ? oldList.scrollTop : 0, keepBar = bar.scrollTop;

  bar.innerHTML = `<div class="row">🎯 Bài đang soạn:
      <select onchange="aiCtxSetSubject(this.value)">
        <option value="">— Môn —</option>
        ${subjects.map(s => `<option ${s===aiCtx.subject?'selected':''}>${escapeHtml(s)}</option>`).join('')}
      </select>
      ${aiCtx.codes.length ? `<button class="btn small" onclick="aiCtxClear()">Bỏ hết</button> <button class="btn small" onclick="aiCtxSelectAll()" title="Chọn mọi mã bài của Bài đang chọn">Chọn cả ${escapeHtml(aiLockKeyOf(aiCtx.codes[0]).split('-').slice(2).join('-'))}</button>` : ''}
      ${aiCtx.warn ? `<span style="color:#b00020;font-size:12px;">${escapeHtml(aiCtx.warn)}</span>` : ''}
    </div>
    ${aiCtx.subject ? `<div class="row" style="align-items:flex-start;">
      <div id="aiCtxList" style="display:flex;flex-direction:column;gap:2px;max-height:200px;overflow-y:auto;border:1px solid var(--line);border-radius:6px;padding:6px 8px;background:var(--paper-raised);">
        ${lessons.map(l => { const c = l["Lesson code"]; const locked = aiCtx.codes.length && aiLockKeyOf(c) !== aiLockKeyOf(aiCtx.codes[0]); return `<label style="white-space:nowrap;${locked ? 'opacity:.4;' : ''}"><input type="checkbox" ${aiCtx.codes.includes(c)?'checked':''} ${(aiCtx.codes.length && aiLockKeyOf(c) !== aiLockKeyOf(aiCtx.codes[0])) ? 'disabled' : ''} onchange="aiCtxToggle(this.dataset.c, this.checked)" data-c="${escapeHtml(c)}"> ${escapeHtml(c + ' — ' + (l["Lesson name"]||''))}</label>`; }).join('')}
      </div>
      ${aiCtx.codes.length ? `<div style="display:flex;flex-direction:column;gap:3px;">
        <div class="who">Thứ tự gửi (↑ ↓ để đổi):</div>
        ${aiCtx.codes.map((c, i) => `<div class="attached" style="display:flex;gap:6px;align-items:center;">
          <b>${i+1}.</b> <span>${escapeHtml(c)}</span><span class="who">${escapeHtml(nameOf(c))}</span>
          <button class="btn small" ${i===0?'disabled':''} onclick="aiCtxMove(this.dataset.c,-1)" data-c="${escapeHtml(c)}">↑</button>
          <button class="btn small" ${i===aiCtx.codes.length-1?'disabled':''} onclick="aiCtxMove(this.dataset.c,1)" data-c="${escapeHtml(c)}">↓</button>
          <button class="btn small" onclick="aiCtxToggle(this.dataset.c,false)" data-c="${escapeHtml(c)}">✕</button></div>`).join('')}
      </div>` : ''}
    </div>` : ''}
    <div class="who" style="font-size:11px;">${info
      ? `Gửi kèm mọi tin nhắn: ${aiCtx.codes.length} mã bài từ Lessons + ${info.lessonSkillCount} dòng Skill của các bài + master list ${info.masterCount} Skill môn ${escapeHtml(aiCtx.subject)}. Một lô tối đa ${AI_CTX_MAX_QUESTIONS} câu — số câu tính theo quy ước (mỗi skill ≥ 5 câu, cả bài ≥ 10 câu), chọn ít mã bài lại nếu vượt.`
      : 'Chọn môn → tích các mã bài cần soạn cùng một lượt; Gemini tự nhận mã bài, YCCĐ và danh sách Skill từ Sheet, không cần gõ tay.'}</div>`;
  const nl = document.getElementById('aiCtxList');
  if (nl) nl.scrollTop = keepList;
  bar.scrollTop = keepBar;
}

// Chuyển 1 dòng dữ liệu thành "Cột: giá trị" (bỏ ô trống) — không phụ thuộc tên cột YCCĐ cụ thể
function aiRowToText(row){
  return Object.entries(row).filter(([k,v]) => k && String(v).trim()).map(([k,v]) => `${k}: ${v}`).join(' | ');
}

function aiBuildLessonContext(){
  const codes = aiCtx.codes.slice();
  const lessons = codes.map(c => LESSONS.find(l => l["Lesson code"] === c)).filter(Boolean);
  if (!lessons.length) return null;
  const codeCol = aiSkillsCodeCol();
  const subjectCodes = new Set(LESSONS.filter(l => l["Subject"] === aiCtx.subject).map(l => l["Lesson code"]));

  const lessonSkills = codeCol ? codes.flatMap(c => SKILLS.filter(s => s[codeCol] === c)) : [];
  const master = [];
  const seen = new Set();
  (codeCol ? SKILLS.filter(s => subjectCodes.has(s[codeCol])) : []).forEach(s => {
    const key = (s["Layer 1"] || '') + '>' + (s["Skill"] || '');
    if (s["Skill"] && !seen.has(key)){ seen.add(key); master.push(s["Layer 1"] ? `${s["Layer 1"]} > ${s["Skill"]}` : s["Skill"]); }
  });

  const text =
    `--- CÁC BÀI ĐANG SOẠN, theo thứ tự (từ tab Lessons) — ${codes.length} mã bài: ${codes.join(', ')} ---\n${lessons.map(aiRowToText).join('\n')}\n\n` +
    (lessonSkills.length ? `--- CÁC DÒNG SKILL CỦA CÁC BÀI NÀY (từ tab Skills) ---\n${lessonSkills.map(aiRowToText).join('\n')}\n\n` : '') +
    (master.length ? `--- MASTER LIST SKILL MÔN ${aiCtx.subject} (Layer 1 > Skill) — chỉ dùng Skill trong danh sách này; cần Skill mới thì đề xuất trong ghiChu, không tự tạo ---\n${master.join('\n')}\n\n` : '');
  return { text, lessonSkillCount: lessonSkills.length, masterCount: master.length };
}

// Gộp bối cảnh gửi kèm lượt hiện tại: { text, tags }
function aiBuildContext(){
  let text = '', tags = [];
  if (aiRules){
    text += `=== QUY ƯỚC SOẠN QUIZ (file "${aiRules.name}") — khung cơ bản, chi tiết sẽ thảo luận thêm trong hội thoại ===\n${aiRules.text}\n\n`;
    tags.push('📋 ' + aiRules.name);
  }
  if (aiCtx.codes.length){
    const info = aiBuildLessonContext();
    if (info){ text += '=== BỐI CẢNH BÀI ===\n' + info.text; tags.push('🎯 ' + aiCtx.codes.join(' + ')); }
  }
  return { text, tags };
}

// ---------- Xuất CSV: đúng 18 cột của tab QUIZ (theo quy ước mục 4) ----------
const AI_CSV_HEADERS = ['STT','Mã bài','Skill','Level','Câu hỏi','Link ảnh','Đáp án A','Đáp án B','Đáp án C','Đáp án D','Đáp án đúng','Giải thích','Nguồn','TuDuyLapLuan','MoHinhHoa','PhanBien','GiaoTiep','GiaiQuyetVanDe'];
// Cột thêm SAU 18 cột chuẩn: thông tin app đang giữ cho từng câu (để tra ngược model, lượt soạn, kết quả kiểm).
const AI_CSV_EXTRA_HEADERS = ['Model soạn','Nhà cung cấp','Lượt (tin số trong phiên)','Thời điểm soạn','Cờ kiểm cơ học','Kiểm 2: đáp án AI chọn','Kiểm 2: cờ cứng','Kiểm 2: cờ mềm','Kiểm 2: model duyệt'];

function aiNormQ(s){ return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

// Gom câu của CẢ PHIÊN đang mở, GIỮ NGUYÊN mọi câu (không tự gộp, không tự bỏ). Câu trùng chữ y hệt chỉ được đếm trong `dup`
// và liệt kê ở `dupPairs` ([số thứ tự câu sau, số thứ tự câu đầu], đếm từ 1) để NGƯỜI quyết định giữ bản nào.
function aiCollectSessionRows(){
  const session = aiGetCurrentSession();
  const turns = session ? session.turns : [];
  const items = []; const first = new Map(); const dupPairs = [];
  turns.forEach((t, ti) => {
    if (t.role !== 'model' || !Array.isArray(t.rows)) return;
    t.rows.forEach(r => {
      const k = aiNormQ(r.cauHoi);
      if (!k) return;
      items.push({ r, model: t.model || '', pid: t.pid || '', turn: ti + 1, at: t.at || 0 });
      if (first.has(k)) dupPairs.push([items.length, first.get(k)]); else first.set(k, items.length);
    });
  });
  return { items, dup: dupPairs.length, dupPairs };
}

// Các câu đang được tick ở hộp xuất (chưa mở hộp = tất cả), đã sắp theo thứ tự mã bài ở thanh 🎯 — thứ tự này cũng là STT trong CSV.
function aiChosenItems(cls){
  cls = cls || 'aiExpCode';
  const { items } = aiCollectSessionRows();
  const boxes = [...document.querySelectorAll('.' + cls)];
  const picked = boxes.length ? new Set(boxes.filter(el => el.checked).map(el => el.value)) : null;
  const codeOf = it => (it.r.bai || '').trim() || '(thiếu mã bài)';
  const rank = c => { const i = aiCtx.codes.indexOf(c); return i === -1 ? 999 : i; };
  return items.filter(it => (!picked || picked.has(codeOf(it))))
    .map((it, idx) => ({ it, idx }))
    .sort((a, b) => rank(codeOf(a.it)) - rank(codeOf(b.it)) || a.idx - b.idx).map(x => x.it);
}

// Bấm "Xuất CSV 18 cột…" = xuất TOÀN BỘ câu của phiên (không chọn từng mã bài: bỏ mã nào là thiếu quiz).
function aiExportOpen(){
  const panel = document.getElementById('aiExportPanel');
  if (panel){ panel.style.display = 'none'; panel.innerHTML = ''; }   // hộp xuất cũ không còn dùng (từng làm chật khung)
  if (!aiCollectSessionRows().items.length){ alert('Chưa có câu hỏi nào trong phiên này để xuất — gửi yêu cầu cho AI trước.'); return; }
  aiExportCSV();
}

function aiSlug(s){
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g,'d').replace(/Đ/g,'D')
    .replace(/[^A-Za-z0-9._ -]+/g, ' ').trim().replace(/\s+/g, '_').slice(0, 60);
}

// Xuất CSV UTF-8 kèm BOM — tránh lỗi hiển thị sai dấu tiếng Việt khi mở bằng Excel
function aiExportCSV(){
  // Thứ tự: theo thứ tự mã bài đang chọn ở thanh 🎯, mã khác theo thứ tự xuất hiện
  const chosen = aiChosenItems();
  if (!chosen.length){ alert('Không có câu nào để xuất.'); return; }

  // Kiểm cơ học trước khi tải (chỉ báo, không tự sửa)
  const warn = [];
  chosen.forEach((it, i) => {
    const r = it.r, n = i + 1, lv = Number(r.level);
    if (!(r.bai || '').trim()) warn.push(`Câu ${n}: thiếu Mã bài`);
    if (![1,2,3].includes(lv)) warn.push(`Câu ${n}: Level "${r.level ?? ''}" không phải 1/2/3`);
    if (!/^[ABCD]$/.test(String(r.dapAnDung || '').trim())) warn.push(`Câu ${n}: Đáp án đúng "${r.dapAnDung ?? ''}" không phải A/B/C/D`);
    if (!(r.skill || '').trim()) warn.push(`Câu ${n}: thiếu Skill`);
    if (r.tuDuyLapLuan == null || r.tuDuyLapLuan === '') warn.push(`Câu ${n}: thiếu TuDuyLapLuan (quy ước: bằng Level)`);
    else if (Number(r.tuDuyLapLuan) !== lv) warn.push(`Câu ${n}: TuDuyLapLuan ${r.tuDuyLapLuan} khác Level ${r.level}`);
    if (r.phanBien != null && r.phanBien !== '') warn.push(`Câu ${n}: PhanBien phải để trống ở giai đoạn này`);
  });
  // Câu trùng chữ y hệt: KHÔNG tự gộp — báo STT để người quyết định giữ bản nào (xoá dòng thừa sau khi xuất)
  const seenQ = new Map(), dupMsgs = [];
  chosen.forEach((it, i) => { const k = aiNormQ(it.r.cauHoi); if (seenQ.has(k)) dupMsgs.push(`Câu ${i + 1} trùng chữ y hệt câu ${seenQ.get(k)} (cả hai đều được xuất)`); else seenQ.set(k, i + 1); });
  dupMsgs.forEach(m => warn.push(m));
  if (warn.length && !confirm(`Có ${warn.length} điểm cần xem lại (app chỉ báo, không tự sửa):\n\n- ` + warn.slice(0, 15).join('\n- ') + (warn.length > 15 ? `\n... và ${warn.length - 15} điểm nữa` : '') + '\n\nVẫn tải CSV?')) return;

  try {
    const csvEscape = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
    const tag = v => (v == null || v === '' ? '' : v);
    // Cờ kiểm cơ học theo từng câu (STT = thứ tự trong file này) + kết quả Kiểm 2 đã lưu của phiên
    const mech = new Map();
    if (typeof aiMechanicalCheck === 'function'){
      try { aiMechanicalCheck(chosen).flags.forEach(f => mech.set(f.n, (mech.get(f.n) ? mech.get(f.n) + ' | ' : '') + f.text)); } catch(e){}
    }
    const checks = (typeof aiSessionChecks === 'function') ? aiSessionChecks() : {};
    const fmtAt = ms => { if (!ms) return ''; const d = new Date(ms), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`; };
    const lines = [AI_CSV_HEADERS.concat(AI_CSV_EXTRA_HEADERS).map(csvEscape).join(',')];
    chosen.forEach((it, i) => {
      const r = it.r;
      const c = (typeof aiQHash === 'function') ? (checks[aiQHash(r)] || (typeof aiQHashLegacy === 'function' ? checks[aiQHashLegacy(r)] : null)) : null;   // chịu được kiem.js bản cũ
      const prov = AI_PROVIDERS[it.pid];
      lines.push([i + 1, r.bai, r.skill, r.level, r.cauHoi, r.linkAnh || '', r.A, r.B, r.C, r.D, r.dapAnDung, r.giaiThich, r.nguon,
        tag(r.tuDuyLapLuan), tag(r.moHinhHoa), tag(r.phanBien), tag(r.giaoTiep), tag(r.giaiQuyetVanDe),
        it.model, prov ? prov.short : it.pid, it.turn || '', fmtAt(it.at), mech.get(i + 1) || '',
        c ? c.pick || '' : '', c ? (c.hard || []).join(' | ') : '', c ? (c.soft || []).join(' | ') : '', c ? c.model || '' : ''].map(csvEscape).join(','));
    });

    const csvContent = '﻿' + lines.join('\r\n'); // BOM để Excel đọc đúng dấu tiếng Việt
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const codes = [...new Set(chosen.map(it => (it.r.bai || '').trim() || 'thieu_ma_bai'))];
    const models = [...new Set(chosen.map(it => it.model).filter(Boolean))];
    const parts = ['quiz', codes.length === 1 ? aiSlug(codes[0]) : aiSlug(codes[0]) + '_va_' + (codes.length - 1) + '_bai',
      new Date().toISOString().slice(0,10), models.length ? aiSlug(models.join('+')) : '', aiRules ? 'QU_' + aiSlug(aiRules.name) : 'chua_co_quy_uoc'].filter(Boolean);
    const a = document.createElement('a');
    a.href = url;
    a.download = parts.join('__') + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    const st = document.getElementById('aiCheckPanel');   // báo kết quả ở dòng trạng thái nhỏ dưới hàng Duyệt lần 2
    if (st){
      st.textContent = `Đã tải CSV: ${chosen.length} câu, ${codes.length} mã bài` + (dupMsgs.length ? ` · ${dupMsgs.length} câu trùng chữ y hệt chưa gộp` : '');
      st.title = st.textContent; st.style.color = '';
    }
  } catch(e){
    const msg = 'Không xuất được CSV: ' + (e && e.message ? e.message : e);
    const st0 = document.getElementById('aiCheckPanel');
    if (st0){ st0.textContent = msg; st0.title = msg; st0.style.color = 'var(--danger,#b3261e)'; }
    alert(msg + '\n\nChụp màn hình thông báo này gửi Claude (thường do các file trong bo-me/ai chưa cùng một bản).');
    return;
  }
}
