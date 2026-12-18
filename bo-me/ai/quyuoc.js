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
let aiCtx = { subject: '', code: '' };

// Tên cột mã bài trong tab Skills (dò theo tên thường gặp, không phụ thuộc thứ tự cột)
function aiSkillsCodeCol(){
  const cols = SKILLS.length ? Object.keys(SKILLS[0]) : [];
  return cols.find(c => /^(lesson code|mã bài|ma bai|mã)$/i.test(c.trim())) || '';
}

function aiCtxRender(){
  const bar = document.getElementById('aiCtxBar');
  if (!bar) return;
  const subjects = [...new Set(LESSONS.map(l => l["Subject"]).filter(Boolean))];
  const lessons = LESSONS.filter(l => l["Subject"] === aiCtx.subject && l["Lesson code"]);
  const info = aiCtx.code ? aiBuildLessonContext() : null;

  bar.innerHTML = `<div class="row">🎯 Bài đang soạn:
      <select onchange="aiCtx.subject=this.value; aiCtx.code=''; aiCtxRender();">
        <option value="">— Môn —</option>
        ${subjects.map(s => `<option ${s===aiCtx.subject?'selected':''}>${escapeHtml(s)}</option>`).join('')}
      </select>
      <select onchange="aiCtx.code=this.value; aiCtxRender();" ${aiCtx.subject ? '' : 'disabled'} style="max-width:420px;">
        <option value="">— Mã bài —</option>
        ${lessons.map(l => `<option value="${escapeHtml(l["Lesson code"])}" ${l["Lesson code"]===aiCtx.code?'selected':''}>${escapeHtml(l["Lesson code"] + ' — ' + (l["Lesson name"]||''))}</option>`).join('')}
      </select>
      ${aiCtx.code ? `<button class="btn small" onclick="aiCtx.code=''; aiCtxRender();">Bỏ</button>` : ''}
    </div>
    <div class="who" style="font-size:11px;">${info
      ? `Gửi kèm mọi tin nhắn: thông tin bài từ Lessons + ${info.lessonSkillCount} dòng Skill của bài + master list ${info.masterCount} Skill môn ${escapeHtml(aiCtx.subject)}.`
      : 'Chọn bài → Gemini tự nhận mã bài, YCCĐ và danh sách Skill từ Sheet, không cần gõ tay.'}</div>`;
}

// Chuyển 1 dòng dữ liệu thành "Cột: giá trị" (bỏ ô trống) — không phụ thuộc tên cột YCCĐ cụ thể
function aiRowToText(row){
  return Object.entries(row).filter(([k,v]) => k && String(v).trim()).map(([k,v]) => `${k}: ${v}`).join(' | ');
}

function aiBuildLessonContext(){
  const lesson = LESSONS.find(l => l["Lesson code"] === aiCtx.code);
  if (!lesson) return null;
  const codeCol = aiSkillsCodeCol();
  const subjectCodes = new Set(LESSONS.filter(l => l["Subject"] === aiCtx.subject).map(l => l["Lesson code"]));

  const lessonSkills = codeCol ? SKILLS.filter(s => s[codeCol] === aiCtx.code) : [];
  const master = [];
  const seen = new Set();
  (codeCol ? SKILLS.filter(s => subjectCodes.has(s[codeCol])) : []).forEach(s => {
    const key = (s["Layer 1"] || '') + '>' + (s["Skill"] || '');
    if (s["Skill"] && !seen.has(key)){ seen.add(key); master.push(s["Layer 1"] ? `${s["Layer 1"]} > ${s["Skill"]}` : s["Skill"]); }
  });

  const text =
    `--- BÀI ĐANG SOẠN (từ tab Lessons) ---\n${aiRowToText(lesson)}\n\n` +
    (lessonSkills.length ? `--- CÁC DÒNG SKILL CỦA BÀI NÀY (từ tab Skills) ---\n${lessonSkills.map(aiRowToText).join('\n')}\n\n` : '') +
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
  if (aiCtx.code){
    const info = aiBuildLessonContext();
    if (info){ text += '=== BỐI CẢNH BÀI ===\n' + info.text; tags.push('🎯 ' + aiCtx.code); }
  }
  return { text, tags };
}

// Xuất CSV UTF-8 kèm BOM — tránh lỗi hiển thị sai dấu tiếng Việt khi mở bằng Excel
function aiExportCSV(){
  if (!aiLastQuizRows.length){ alert('Chưa có câu hỏi nào để xuất — gửi yêu cầu cho Gemini trước.'); return; }

  const headers = ['Bài','Câu hỏi','A','B','C','D','Đáp án đúng','Giải thích','Nguồn','Level','Skill'];
  const csvEscape = v => `"${String(v ?? '').replace(/"/g,'""')}"`;

  const lines = [headers.map(csvEscape).join(',')];
  aiLastQuizRows.forEach(r => {
    lines.push([r.bai, r.cauHoi, r.A, r.B, r.C, r.D, r.dapAnDung, r.giaiThich, r.nguon, r.level, r.skill]
      .map(csvEscape).join(','));
  });

  const csvContent = '﻿' + lines.join('\r\n'); // BOM để Excel đọc đúng dấu tiếng Việt
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `quiz_gemini_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
