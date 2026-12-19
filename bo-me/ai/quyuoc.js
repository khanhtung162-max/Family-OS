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

function aiCtxSetSubject(v){ aiCtx = { subject: v, chapter: '', codes: [] }; aiCtxRender(); }
function aiCtxSetChapter(v){ aiCtx.chapter = v; aiCtx.codes = []; aiCtxRender(); }
function aiCtxToggle(code, on){
  const i = aiCtx.codes.indexOf(code);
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
function aiCtxClear(){ aiCtx.codes = []; aiCtxRender(); }
function aiCtxSelectAll(){
  aiCtx.codes = LESSONS.filter(l => l["Subject"] === aiCtx.subject && l["Lesson code"] && aiChapterOf(l["Lesson code"]) === aiCtx.chapter).map(l => l["Lesson code"]);
  aiCtxRender();
}

function aiCtxRender(){
  const bar = document.getElementById('aiCtxBar');
  if (!bar) return;
  const subjects = [...new Set(LESSONS.map(l => l["Subject"]).filter(Boolean))];
  const inSubject = LESSONS.filter(l => l["Subject"] === aiCtx.subject && l["Lesson code"]);
  const chapters = [...new Set(inSubject.map(l => aiChapterOf(l["Lesson code"])).filter(Boolean))];
  const lessons = inSubject.filter(l => aiChapterOf(l["Lesson code"]) === aiCtx.chapter);
  const nameOf = c => (LESSONS.find(l => l["Lesson code"] === c) || {})["Lesson name"] || '';
  const info = aiCtx.codes.length ? aiBuildLessonContext() : null;

  bar.innerHTML = `<div class="row">🎯 Bài đang soạn:
      <select onchange="aiCtxSetSubject(this.value)">
        <option value="">— Môn —</option>
        ${subjects.map(s => `<option ${s===aiCtx.subject?'selected':''}>${escapeHtml(s)}</option>`).join('')}
      </select>
      <select onchange="aiCtxSetChapter(this.value)" ${aiCtx.subject ? '' : 'disabled'}>
        <option value="">— Chương —</option>
        ${chapters.map(c => `<option ${c===aiCtx.chapter?'selected':''}>${escapeHtml(c)}</option>`).join('')}
      </select>
      ${aiCtx.chapter ? `<button class="btn small" onclick="aiCtxSelectAll()">Tích cả chương</button>` : ''}
      ${aiCtx.codes.length ? `<button class="btn small" onclick="aiCtxClear()">Bỏ hết</button>` : ''}
    </div>
    ${aiCtx.chapter ? `<div class="row" style="align-items:flex-start;">
      <div style="display:flex;flex-direction:column;gap:2px;max-height:150px;overflow-y:auto;border:1px solid var(--line);border-radius:6px;padding:6px 8px;background:var(--paper-raised);">
        ${lessons.map(l => { const c = l["Lesson code"]; return `<label style="white-space:nowrap;"><input type="checkbox" ${aiCtx.codes.includes(c)?'checked':''} onchange="aiCtxToggle(this.dataset.c, this.checked)" data-c="${escapeHtml(c)}"> ${escapeHtml(c + ' — ' + (l["Lesson name"]||''))}</label>`; }).join('')}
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
      : 'Chọn môn → chương → tích các mã bài cần soạn cùng một lượt; Gemini tự nhận mã bài, YCCĐ và danh sách Skill từ Sheet, không cần gõ tay.'}</div>`;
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

function aiNormQ(s){ return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

// Gom câu của CẢ PHIÊN đang mở. Cùng nội dung câu hỏi thì lấy bản mới nhất (lượt sửa lại thay lượt cũ).
function aiCollectSessionRows(){
  const session = aiGetCurrentSession();
  const turns = session ? session.turns : [];
  const map = new Map(); let dup = 0;
  turns.forEach(t => {
    if (t.role !== 'model' || !Array.isArray(t.rows)) return;
    t.rows.forEach(r => {
      const k = aiNormQ(r.cauHoi);
      if (!k) return;
      if (map.has(k)) dup++;
      map.set(k, { r, model: t.model || '', pid: t.pid || '' });
    });
  });
  return { items: [...map.values()], dup };
}

// Các câu đang được tick ở hộp xuất (chưa mở hộp = tất cả), đã sắp theo thứ tự mã bài ở thanh 🎯 — thứ tự này cũng là STT trong CSV.
function aiChosenItems(){
  const { items } = aiCollectSessionRows();
  const boxes = [...document.querySelectorAll('.aiExpCode')];
  const picked = boxes.length ? new Set(boxes.filter(el => el.checked).map(el => el.value)) : null;
  const onlyOk = !!(document.getElementById('aiExpOnlyOk') || {}).checked;
  const codeOf = it => (it.r.bai || '').trim() || '(thiếu mã bài)';
  const rank = c => { const i = aiCtx.codes.indexOf(c); return i === -1 ? 999 : i; };
  return items.filter(it => (!picked || picked.has(codeOf(it))) && (!onlyOk || aiReviewOf(it.r) === 'dat'))
    .map((it, idx) => ({ it, idx }))
    .sort((a, b) => rank(codeOf(a.it)) - rank(codeOf(b.it)) || a.idx - b.idx).map(x => x.it);
}

// Hộp chọn: tick Mã bài nào thì xuất mã đó
function aiExportOpen(){
  const { items, dup } = aiCollectSessionRows();
  const panel = document.getElementById('aiExportPanel');
  if (!items.length){ alert('Chưa có câu hỏi nào trong phiên này để xuất — gửi yêu cầu cho AI trước.'); return; }
  const byCode = new Map();
  items.forEach(it => { const c = (it.r.bai || '').trim() || '(thiếu mã bài)'; byCode.set(c, (byCode.get(c) || 0) + 1); });
  const order = aiCtx.codes.filter(c => byCode.has(c)).concat([...byCode.keys()].filter(c => !aiCtx.codes.includes(c)));
  const rv = { dat: 0, sua: 0, chua: 0 };
  items.forEach(it => { const v = aiReviewOf(it.r); rv[v === 'dat' ? 'dat' : v === 'sua' ? 'sua' : 'chua']++; });
  panel.style.display = 'block';
  panel.innerHTML = `<div class="who"><b>Xuất CSV 18 cột</b> — cả phiên này (${items.length} câu${dup ? `, đã gộp ${dup} câu trùng nội dung, lấy bản mới nhất` : ''}). Tick Mã bài cần xuất:</div>
    <div class="row">${order.map(c => `<label style="white-space:nowrap;"><input type="checkbox" class="aiExpCode" value="${escapeHtml(c)}" checked> ${escapeHtml(c)} <span class="who">(${byCode.get(c)} câu)</span></label>`).join(' ')}</div>
    <div class="who">Thẻ duyệt: ✓ đạt ${rv.dat} · ✎ sửa ${rv.sua} · chưa duyệt ${rv.chua} (đặt thẻ ở cột "Duyệt" trong bảng câu hỏi).
      <label style="white-space:nowrap;"><input type="checkbox" id="aiExpOnlyOk"> chỉ xuất câu ✓ đạt</label></div>
    <div class="who">Quy ước: <b>${escapeHtml(aiRules ? aiRules.name : 'chưa đính kèm file quy ước')}</b> — ghi vào tên file CSV (CSV phải giữ đúng 18 cột nên không thêm cột).</div>
    <div class="row"><button class="btn small" onclick="aiRunMechanicalCheck()">🔎 Kiểm bước đầu (máy kiểm, miễn phí)</button>
      <button class="btn small" onclick="aiPass2()">🧪 Kiểm lượt 2 (AI giải mù lại)</button>
      <button class="btn small" onclick="aiExportCSV()">⬇ Tải CSV</button><button class="btn small" onclick="document.getElementById('aiExportPanel').style.display='none'">Đóng</button></div>`;
}

function aiSlug(s){
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g,'d').replace(/Đ/g,'D')
    .replace(/[^A-Za-z0-9._ -]+/g, ' ').trim().replace(/\s+/g, '_').slice(0, 60);
}

// Xuất CSV UTF-8 kèm BOM — tránh lỗi hiển thị sai dấu tiếng Việt khi mở bằng Excel
function aiExportCSV(){
  const picked = new Set([...document.querySelectorAll('.aiExpCode:checked')].map(el => el.value));
  if (!picked.size){ alert('Chưa tick Mã bài nào.'); return; }
  // Thứ tự: theo thứ tự mã bài đang chọn ở thanh 🎯, mã khác theo thứ tự xuất hiện
  const chosen = aiChosenItems();
  if (!chosen.length){ alert('Không có câu nào để xuất (kiểm lại ô "chỉ xuất câu ✓ đạt").'); return; }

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
  if (warn.length && !confirm(`Có ${warn.length} điểm cần xem lại (app chỉ báo, không tự sửa):\n\n- ` + warn.slice(0, 15).join('\n- ') + (warn.length > 15 ? `\n... và ${warn.length - 15} điểm nữa` : '') + '\n\nVẫn tải CSV?')) return;

  const csvEscape = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const tag = v => (v == null || v === '' ? '' : v);
  const lines = [AI_CSV_HEADERS.map(csvEscape).join(',')];
  chosen.forEach((it, i) => {
    const r = it.r;
    lines.push([i + 1, r.bai, r.skill, r.level, r.cauHoi, '', r.A, r.B, r.C, r.D, r.dapAnDung, r.giaiThich, r.nguon,
      tag(r.tuDuyLapLuan), tag(r.moHinhHoa), tag(r.phanBien), tag(r.giaoTiep), tag(r.giaiQuyetVanDe)].map(csvEscape).join(','));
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
}
