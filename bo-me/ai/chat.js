// [module] ai/chat.js — Trợ lý AI › chat với Gemini: GEMINI_MODEL, gọi API (aiCallGeminiOnce/WithRetry), phiên chat, lưu hội thoại, bảng quiz.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 5672–6065. Không đổi nội dung.
// ============================================================
// 8. TRỢ LÝ AI — chat trực tiếp với Gemini (structured output JSON) để soạn quiz mới
//    Nguyên tắc: KHÔNG tự động kiểm tra tỷ lệ/nội dung, KHÔNG nhét bộ quy tắc vào prompt hệ thống —
//    người thao tác tự đọc, tự đối chiếu, giống cách bắt lỗi với Claude.
//    API key: dán mỗi lần dùng, không lưu (biến JS, mất khi đóng/tải lại tab), gọi thẳng
//    từ trình duyệt tới Gemini, không qua server trung gian nào của Family OS.
// ============================================================
// Model: Gemini 4 Hydrogen (đổi từ "gemini-3.5-flash-lite" ngày 18/12/2026).
// Hạn mức free của Hydrogen KHÁC các bản Flash cũ — xem số thật của tài khoản tại aistudio.google.com/rate-limit.
// Muốn quay lại bản cũ (500 request/ngày): đổi thành "gemini-3.5-flash-lite" VÀ chọn "Mặc định model (không gửi)" ở ô Mức suy nghĩ.
const GEMINI_MODEL = "gemini-4-hydrogen";
// Mức suy nghĩ chọn ở ô "Mức suy nghĩ" (id aiThinkingSel): LOW | MEDIUM | HIGH | XHIGH, hoặc rỗng = KHÔNG gửi (model tự chạy mức mặc định,
// theo bảng của Google Cloud là HIGH). KHÔNG dùng MINIMAL / thinkingBudget (API trả lỗi 400).
// Hydrogen BỎ QUA temperature / top_p / top_k nên app không gửi các tham số này.
const GEMINI_THINKING_LEVEL_DEFAULT = "HIGH";   // mức chọn sẵn khi chưa có lựa chọn đã lưu, hoặc khi ô chọn không có trong trang
const AI_THINKING_STORAGE_KEY = 'familyos_ai_thinking_level';
let aiThinkingLower = false; // tự chuyển true nếu API chỉ nhận chữ thường ("high") thay vì chữ HOA ("HIGH")
// Lựa chọn hiện tại trên ô chọn (null = không gửi).
function aiThinkingChoice(){
  const el = document.getElementById('aiThinkingSel');
  const v = el ? el.value : GEMINI_THINKING_LEVEL_DEFAULT;
  return v || null;
}
function aiThinkingLevelNow(){
  const v = aiThinkingChoice();
  if (!v) return null;
  return aiThinkingLower ? v.toLowerCase() : v;
}
// Ô chọn do chat.js tự chèn vào hàng .ai-actions của panel AI (không cần sửa bo-me.html).
// Nếu bo-me.html đã có sẵn ô id="aiThinkingSel" thì dùng ô đó, không chèn thêm.
function aiMountThinkingSel(){
  if (document.getElementById('aiThinkingSel')) return;
  const row = document.querySelector('#panel-assistant .ai-actions');
  if (!row) return;
  const label = document.createElement('label');
  label.style.cssText = 'font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;';
  label.appendChild(document.createTextNode('Mức suy nghĩ '));
  const sel = document.createElement('select');
  sel.id = 'aiThinkingSel';
  sel.style.cssText = 'font-size:12px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--paper);';
  [['', 'Mặc định model (không gửi)'], ['LOW','LOW'], ['MEDIUM','MEDIUM'], ['HIGH','HIGH'], ['XHIGH','XHIGH']].forEach(([v, t]) => {
    const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o);
  });
  sel.value = GEMINI_THINKING_LEVEL_DEFAULT;
  label.appendChild(sel);
  row.insertBefore(label, row.firstChild);
}
// Khôi phục lựa chọn đã lưu (chỉ là tiện ích nhỏ cho từng người dùng, không lưu gì nhạy cảm).
function aiInitThinkingSel(){
  aiMountThinkingSel();
  const el = document.getElementById('aiThinkingSel');
  if (!el) return;
  let saved = null;
  try { saved = localStorage.getItem(AI_THINKING_STORAGE_KEY); } catch(e){}
  if (saved !== null && [...el.options].some(o => o.value === saved)) el.value = saved;
  el.addEventListener('change', aiOnThinkingChange);
}
function aiOnThinkingChange(){
  const el = document.getElementById('aiThinkingSel');
  if (!el) return;
  try { localStorage.setItem(AI_THINKING_STORAGE_KEY, el.value); } catch(e){}
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aiInitThinkingSel);
else aiInitThinkingSel();
const AI_STORAGE_KEY = 'familyos_ai_sessions_' + (getAuthParamsFromUrl().nha || 'unknown');
const AI_MAX_TURNS_PER_SESSION = 50; // 1 lượt = 1 tin (user hoặc model). Đủ 50 thì tự mở phiên mới.

// aiSessions: [{ id, createdAt, turns: [{role, userText?, ghiChu?, rows?, errorHtml?, rawText?}] }]
// Mỗi Nhà có 1 danh sách phiên riêng, lưu trong localStorage — KHÔNG bao giờ lưu API key.
let aiSessions = [];
let aiCurrentSessionId = null;
let aiHistory = [];      // lịch sử gửi cho Gemini CỦA PHIÊN ĐANG MỞ: [{role:'user'|'model', text}]
let aiLastQuizRows = []; // câu hỏi JSON của lượt trả lời gần nhất, để xuất CSV

function aiGetCurrentSession(){
  return aiSessions.find(s => s.id === aiCurrentSessionId);
}

function aiSaveToStorage(){
  try {
    localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(aiSessions));
  } catch(e){ console.warn('Không lưu được hội thoại AI vào trình duyệt:', e); }
}

function aiFormatSessionLabel(session, index){
  const d = new Date(session.createdAt);
  const ngayGio = isNaN(d) ? '' : d.toLocaleString('vi-VN', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
  return { title: `Phiên ${index + 1}`, meta: `${ngayGio} · ${session.turns.length} tin` };
}

function aiRenderSessionList(){
  const el = document.getElementById('aiSessionList');
  el.innerHTML = aiSessions.map((s, i) => {
    const { title, meta } = aiFormatSessionLabel(s, i);
    return `<div class="ai-session-item ${s.id === aiCurrentSessionId ? 'active' : ''}" onclick="aiSwitchSession('${s.id}')">
      <div>${title}</div>
      <div class="meta">${meta}</div>
    </div>`;
  }).reverse().join(''); // phiên mới nhất lên đầu danh sách
}

// Render lại toàn bộ khung chat từ dữ liệu 1 phiên (dùng khi chuyển phiên hoặc lúc tải trang)
function aiRenderSessionChat(session){
  document.getElementById('aiChat').innerHTML = '';
  aiHistory = [];
  session.turns.forEach(t => {
    if (t.role === 'user'){
      aiHistory.push({ role: 'user', text: t.userText });
      aiAppendMsg('user', aiAttachTagHtml(t.attachLabel) + escapeHtml(t.userText));
    } else if (t.role === 'model'){
      aiHistory.push({ role: 'model', text: t.rawText || '' });
      const div = aiAppendMsg('model', '');
      div.innerHTML = t.errorHtml || `
        ${t.ghiChu ? `<div style="margin-bottom:8px;">${escapeHtml(t.ghiChu)}</div>` : ''}
        <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">${(t.rows||[]).length} câu — tự đối chiếu tỷ lệ nguồn/Level/năng lực trước khi dùng.</div>
        ${aiRenderQuizTable(t.rows||[])}
      `;
      if (t.errorHtml) div.className = 'ai-msg error';
      if (t.rows && t.rows.length) aiLastQuizRows = t.rows;
    }
  });
  if (session.turns.length){
    const note = document.createElement('div');
    note.style.cssText = 'font-size:11.5px;color:var(--muted);text-align:center;margin-bottom:4px;';
    note.textContent = 'API key vẫn cần dán lại để gửi tiếp trong phiên này.';
    document.getElementById('aiChat').prepend(note);
  }
}

function aiSwitchSession(sessionId){
  aiCurrentSessionId = sessionId;
  aiLastQuizRows = [];
  aiRenderSessionChat(aiGetCurrentSession());
  aiRenderSessionList();
}

function aiNewSession(){
  const session = { id: 'sess_' + Date.now(), createdAt: Date.now(), turns: [] };
  aiSessions.push(session);
  aiCurrentSessionId = session.id;
  aiSaveToStorage();
  aiSwitchSession(session.id);
}

function aiLoadFromStorage(){
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    aiSessions = raw ? (JSON.parse(raw) || []) : [];
  } catch(e){
    console.warn('Không đọc được hội thoại AI đã lưu:', e);
    aiSessions = [];
  }
  if (!aiSessions.length){
    aiNewSession(); // luôn có ít nhất 1 phiên để bắt đầu chat ngay
  } else {
    aiCurrentSessionId = aiSessions[aiSessions.length - 1].id; // mở phiên gần nhất
    aiRenderSessionChat(aiGetCurrentSession());
    aiRenderSessionList();
  }
}

// Schema ép Gemini trả JSON có cấu trúc cố định — dễ tách dữ liệu, không phải tự parse văn xuôi
const AI_QUIZ_SCHEMA = {
  type: "OBJECT",
  properties: {
    ghiChu: { type: "STRING", description: "Ghi chú ngắn gọn của Gemini về lượt soạn này (vd tỷ lệ đã dùng), có thể để trống" },
    cauHoi: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          bai:        { type: "STRING" },
          cauHoi:     { type: "STRING" },
          A:          { type: "STRING" },
          B:          { type: "STRING" },
          C:          { type: "STRING" },
          D:          { type: "STRING" },
          dapAnDung:  { type: "STRING" },
          giaiThich:  { type: "STRING" },
          nguon:      { type: "STRING" },
          level:      { type: "INTEGER" },
          skill:      { type: "STRING" }
        },
        required: ["cauHoi","A","B","C","D","dapAnDung","level"]
      }
    }
  },
  required: ["cauHoi"]
};

function aiAppendMsg(role, contentHtml){
  const el = document.getElementById('aiChat');
  const div = document.createElement('div');
  div.className = 'ai-msg ' + role;
  div.innerHTML = contentHtml;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
  return div;
}

function aiRenderQuizTable(rows){
  if (!rows || !rows.length) return '<div class="empty-note">Không có câu hỏi nào trong phản hồi.</div>';
  const head = `<tr><th>Bài</th><th>Câu hỏi</th><th>A</th><th>B</th><th>C</th><th>D</th><th>Đáp án</th><th>Nguồn</th><th>Level</th><th>Skill</th></tr>`;
  const body = rows.map(r => `<tr>
    <td>${escapeHtml(r.bai||'')}</td><td>${escapeHtml(r.cauHoi||'')}</td>
    <td>${escapeHtml(r.A||'')}</td><td>${escapeHtml(r.B||'')}</td><td>${escapeHtml(r.C||'')}</td><td>${escapeHtml(r.D||'')}</td>
    <td>${escapeHtml(r.dapAnDung||'')}</td><td>${escapeHtml(r.nguon||'')}</td><td>${escapeHtml(String(r.level||''))}</td><td>${escapeHtml(r.skill||'')}</td>
  </tr>`).join('');
  return `<table class="ai-quiz-table">${head}${body}</table>`;
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Dịch nhanh các lỗi Gemini thường gặp sang tiếng Việt cho người không rành tiếng Anh.
// Lỗi lạ/hiếm gặp: vẫn hiện nguyên văn tiếng Anh kèm gợi ý chung, không tự bịa cách dịch để tránh giấu mất thông tin quan trọng.
function aiTranslateError(rawMsg){
  const m = String(rawMsg || '');
  const low = m.toLowerCase();

  if (low.includes('high demand') || low.includes('overloaded') || low.includes('unavailable')) {
    return { vi: 'Gemini đang quá tải tạm thời (nhiều người dùng cùng lúc). Đợi khoảng 1-2 phút rồi gửi lại — không phải lỗi do key hay do app.', raw: m };
  }
  if (low.includes('api key not valid') || low.includes('api_key_invalid') || low.includes('invalid api key')) {
    return { vi: 'API key không hợp lệ — kiểm tra lại đã dán đúng, đủ, không thừa/thiếu ký tự khi copy chưa.', raw: m };
  }
  if (low.includes('quota') || low.includes('resource_exhausted') || low.includes('rate limit') || low.includes('429')) {
    return { vi: 'Đã dùng hết hạn mức miễn phí cho phút/ngày này. Đợi một chút (thường vài phút) rồi thử lại.', raw: m };
  }
  if (low.includes('not found') || low.includes('not available') || low.includes('no longer available')) {
    return { vi: 'Model AI đang gọi không còn được hỗ trợ nữa (Google thỉnh thoảng đổi tên model). Báo cho Tùng để cập nhật lại code.', raw: m };
  }
  if (low.includes('permission') || low.includes('403')) {
    return { vi: 'Tài khoản/key này chưa có quyền dùng tính năng đang gọi. Báo cho Tùng kiểm tra lại.', raw: m };
  }
  if (low.includes('safety') || low.includes('blocked')) {
    return { vi: 'Gemini từ chối trả lời vì bộ lọc an toàn (nội dung yêu cầu có thể bị hiểu nhầm là nhạy cảm). Thử diễn đạt lại yêu cầu rõ ràng, cụ thể hơn.', raw: m };
  }
  return { vi: null, raw: m };
}

function aiFormatErrorHtml(rawMsg){
  const t = aiTranslateError(rawMsg);
  if (t.vi){
    return `<b>${escapeHtml(t.vi)}</b><div style="font-size:11px;color:var(--muted);margin-top:6px;">(Nguyên văn Gemini: ${escapeHtml(t.raw)})</div>`;
  }
  return `<b>Gemini báo lỗi (chưa nhận diện được, báo Tùng xem giúp):</b><div style="margin-top:4px;">${escapeHtml(t.raw)}</div>`;
}

// Enter = gửi, Shift+Enter = xuống dòng (giữ đúng thói quen chat quen thuộc, không phá khả năng gõ nhiều dòng)
function aiHandleKeydown(event){
  if (event.key === 'Enter' && !event.shiftKey){
    event.preventDefault();
    aiSend();
  }
}

// Gọi Gemini 1 lần, có timeout riêng. Trả về { ok, status, data } hoặc ném lỗi (mạng/timeout).
async function aiCallGeminiOnce(apiKey, contents, thinkingLevel = aiThinkingLevelNow()){
  const controller = new AbortController();
  // Có PDF đính kèm thì Gemini đọc lâu hơn -> nới thời gian chờ lên 90 giây
  const hasFile = contents.some(c => c.parts.some(p => p.inline_data));
  const timeoutId = setTimeout(() => controller.abort(), hasFile ? 90000 : 45000);
  const t0 = performance.now();
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: AI_QUIZ_SCHEMA,
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {})
          }
        }),
        signal: controller.signal
      }
    );
    const data = await res.json();
    return { ok: res.ok, status: res.status, data, ms: performance.now() - t0 };
  } finally {
    clearTimeout(timeoutId);
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Tự động thử lại khi gặp lỗi quá tải (503/UNAVAILABLE hoặc "high demand") — KHÔNG thử lại các lỗi khác
// (sai key, hết quota, bị chặn an toàn...) vì thử lại không giúp ích gì trong các trường hợp đó.
// Thời gian nghỉ tăng dần: 3s → 6s → 12s (exponential backoff), tối đa 3 lần thử lại.
async function aiCallGeminiWithRetry(apiKey, contents, onRetryNotice){
  const delays = [3000, 6000, 12000];
  let lastResult = null;

  for (let attempt = 0; attempt <= delays.length; attempt++){
    lastResult = await aiCallGeminiOnce(apiKey, contents, aiThinkingLevelNow());
    if (lastResult.ok) return lastResult;

    const msg = (lastResult.data && lastResult.data.error && lastResult.data.error.message) || '';
    if (lastResult.status === 400 && /thinking/i.test(msg) && aiThinkingChoice() && !aiThinkingLower){
      aiThinkingLower = true;   // thử đúng 1 lần với chữ thường, rồi nhớ cách viết đã chạy được
      console.warn('[Gemini] API không nhận thinkingLevel viết HOA — thử lại bằng chữ thường:', msg);
      attempt--; continue;
    }
    const isOverload = lastResult.status === 503 || /high demand|overloaded|unavailable/i.test(msg);
    if (!isOverload || attempt === delays.length) return lastResult; // lỗi khác, hoặc đã hết lượt thử lại

    const waitSec = delays[attempt] / 1000;
    if (onRetryNotice) onRetryNotice(attempt + 1, delays.length, waitSec);
    await sleep(delays[attempt]);
  }
  return lastResult;
}

// Thêm 1 lượt vào phiên đang mở, lưu lại, và tự mở phiên mới nếu vừa chạm ngưỡng AI_MAX_TURNS_PER_SESSION
function aiPushTurn(turn){
  const session = aiGetCurrentSession();
  if (!session) return;
  session.turns.push(turn);
  aiSaveToStorage();
  aiRenderSessionList();

  if (session.turns.length >= AI_MAX_TURNS_PER_SESSION){
    const note = document.createElement('div');
    note.style.cssText = 'font-size:11.5px;color:var(--muted);text-align:center;margin:6px 0;';
    note.textContent = `Phiên này đã đủ ${AI_MAX_TURNS_PER_SESSION} tin — bấm "+ Phiên chat mới" ở bên trái để tiếp tục.`;
    document.getElementById('aiChat').appendChild(note);
  }
}

// ---- Thông tin lượt gọi Gemini (model, mức suy nghĩ, token) hiện dưới bảng quiz — để đối chiếu mức suy nghĩ thật ----
function aiFmtNum(n){ return (typeof n === 'number') ? n.toLocaleString('vi-VN') : null; }
function aiMetaHtml(finish, usage, level, ms){
  const parts = [GEMINI_MODEL + ' · suy nghĩ ' + (level ? String(level).toUpperCase() : 'mặc định (không gửi)')];
  if (typeof ms === 'number') parts.push((ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' giây');
  const t = aiFmtNum(usage.thoughtsTokenCount), c = aiFmtNum(usage.candidatesTokenCount), p = aiFmtNum(usage.promptTokenCount);
  if (t !== null) parts.push(t + ' token suy nghĩ');
  if (c !== null) parts.push(c + ' token trả lời');
  if (p !== null) parts.push(p + ' token đầu vào');
  if (finish && finish !== 'STOP') parts.push('⚠ kết thúc: ' + finish);
  return `<div style="font-size:11px;color:var(--muted);margin-top:8px;">${escapeHtml(parts.join(' · '))}</div>`;
}
function aiFinishHint(finish){
  if (finish === 'MAX_TOKENS') return ' <i>Gemini dùng hết giới hạn token (cả phần suy nghĩ lẫn câu trả lời) nên bị cắt giữa chừng — thử lại, hoặc yêu cầu ít câu hơn mỗi lượt.</i>';
  return '';
}

async function aiSend(){
  const keyEl = document.getElementById('aiApiKey');
  const inputEl = document.getElementById('aiInput');
  const apiKey = keyEl.value.trim();
  const userText = inputEl.value.trim();

  if (!apiKey){ alert("Cần dán Gemini API key trước."); keyEl.focus(); return; }
  if (!userText){ return; }

  const session = aiGetCurrentSession();
  if (session && session.turns.length >= AI_MAX_TURNS_PER_SESSION){
    alert(`Phiên này đã đủ ${AI_MAX_TURNS_PER_SESSION} tin. Bấm "+ Phiên chat mới" ở bên trái để tiếp tục.`);
    return;
  }

  // Tài liệu Drive đang đính kèm (nếu có) — chỉ giữ trong bộ nhớ tab, KHÔNG lưu vào localStorage (quá nặng)
  const attachList = aiAttachments.slice();
  const pdfs = attachList.filter(a => a.kind === 'pdf');
  const texts = attachList.filter(a => a.kind === 'text');
  const ctx = aiBuildContext(); // quy ước (Google Doc) + bài đang soạn (Lessons/Skills) — chữ thuần, rẻ
  const attachLabel = [ ...ctx.tags, ...attachList.map(a => (a.kind === 'pdf' ? '📕 ' : '📄 ') + a.label) ].join(' · ');

  aiAppendMsg('user', aiAttachTagHtml(attachLabel) + escapeHtml(userText));
  aiPushTurn({ role: 'user', userText, attachLabel });
  inputEl.value = '';
  const btn = document.getElementById('aiSendBtn');
  btn.disabled = true; btn.textContent = 'Đang gửi...';

  const thinkingEl = aiAppendMsg('model', '<i>Đang chờ Gemini phản hồi...</i>');

  // Gửi kèm toàn bộ lịch sử hội thoại trước đó (của phiên đang mở) để giữ ngữ cảnh nhiều lượt, giống chat thông thường
  // PDF đính kèm được gửi lại ở lượt MỚI NHẤT mỗi lần (lịch sử cũ chỉ giữ chữ) — Gemini luôn thấy tài liệu
  // ngay cạnh câu hỏi. Mỗi lần gửi đều tính token cho số trang đính kèm -> càng ít trang càng đỡ tốn quota.
  // Bối cảnh (quy ước + bài đang soạn) cũng chỉ gửi ở lượt mới nhất -> luôn là bản mới nhất, không lặp trong lịch sử.
  const hasDocs = pdfs.length || texts.length;
  const textForModel = ctx.text
    + texts.map(a => `=== TÀI LIỆU: ${a.label} ===\n${a.text}\n\n`).join('')
    + (pdfs.length ? `[PDF đính kèm theo thứ tự: ${pdfs.map((a, i) => `(${i + 1}) ${a.label}`).join('; ')}]\n\n` : '')
    + (hasDocs ? '[Câu hỏi lấy từ tài liệu nào phải ghi rõ tên tài liệu + trang/mục ở cột nguồn; không bịa nội dung không có trong tài liệu.]\n\n' : '')
    + (ctx.text || hasDocs ? '=== YÊU CẦU ===\n' : '') + userText;
  const currentParts = [
    ...pdfs.map(a => ({ inline_data: { mime_type: 'application/pdf', data: a.base64 } })),
    { text: textForModel }
  ];
  const contents = [
    ...aiHistory.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: currentParts }
  ];

  try {
    const levelAtSend = aiThinkingChoice();   // mức đang chọn lúc bấm Gửi (đổi ô chọn trong lúc chờ không làm sai dòng đo)
    const { ok, status, data, ms } = await aiCallGeminiWithRetry(apiKey, contents, (soLan, tongSoLan, giay) => {
      thinkingEl.innerHTML = `<i>Gemini đang quá tải — tự động thử lại lần ${soLan}/${tongSoLan} sau ${giay} giây...</i>`;
    });

    if (!ok){
      const msg = (data && data.error && data.error.message) || `Lỗi HTTP ${status}`;
      thinkingEl.className = 'ai-msg error';
      thinkingEl.innerHTML = aiFormatErrorHtml(msg);
      aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
      return;
    }

    const cand0 = data.candidates?.[0];
    const finish = cand0?.finishReason || '';
    const usage = data.usageMetadata || {};
    // Ghép mọi đoạn chữ của câu trả lời, bỏ phần "suy nghĩ" (thought) nếu có.
    const rawText = (cand0?.content?.parts || []).filter(p => p && p.text && !p.thought).map(p => p.text).join('');
    const metaHtml = aiMetaHtml(finish, usage, levelAtSend, ms);
    console.info('[Gemini]', GEMINI_MODEL, 'thinking=' + (levelAtSend || 'mặc định'), Math.round(ms) + 'ms', 'finishReason=' + finish, usage);
    if (!rawText){
      thinkingEl.className = 'ai-msg error';
      thinkingEl.innerHTML = `<b>Không nhận được nội dung trả lời.</b>${aiFinishHint(finish)} Có thể bị chặn bởi bộ lọc an toàn hoặc hết quota. Xem console (F12) để biết chi tiết.`;
      aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
      console.log('Gemini raw response:', data);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch(e){
      thinkingEl.className = 'ai-msg error';
      thinkingEl.innerHTML = `<b>Gemini trả về JSON không hợp lệ.</b>${aiFinishHint(finish)} Thử gửi lại yêu cầu, hoặc diễn đạt lại rõ ràng hơn.`;
      aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
      console.log('Raw text không parse được:', rawText);
      return;
    }

    aiHistory.push({ role: 'user', text: userText });
    aiHistory.push({ role: 'model', text: rawText });

    aiLastQuizRows = Array.isArray(parsed.cauHoi) ? parsed.cauHoi : [];

    thinkingEl.innerHTML = `
      ${parsed.ghiChu ? `<div style="margin-bottom:8px;">${escapeHtml(parsed.ghiChu)}</div>` : ''}
      <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">${aiLastQuizRows.length} câu — tự đối chiếu tỷ lệ nguồn/Level/năng lực trước khi dùng.</div>
      ${aiRenderQuizTable(aiLastQuizRows)}
      ${metaHtml}
    `;
    aiPushTurn({ role: 'model', rawText, ghiChu: parsed.ghiChu || '', rows: aiLastQuizRows });

  } catch(err){
    thinkingEl.className = 'ai-msg error';
    if (err.name === 'AbortError'){
      thinkingEl.innerHTML = `<b>Chờ quá lâu (${pdfs.length ? 90 : 45} giây) không thấy Gemini trả lời — đã huỷ.</b> Có thể do mạng đang chặn kết nối tới Google (hay gặp ở mạng công ty/trường học), hoặc yêu cầu quá nhiều câu cùng lúc. Thử lại với mạng khác hoặc yêu cầu ít câu hơn.`;
    } else {
      thinkingEl.innerHTML = `<b>Không kết nối được tới Gemini.</b> Kiểm tra lại mạng internet, hoặc thử lại sau ít phút.<div style="font-size:11px;color:var(--muted);margin-top:6px;">(Nguyên văn: ${escapeHtml(err.message)})</div>`;
    }
    aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
  } finally {
    btn.disabled = false; btn.textContent = 'Gửi';
  }
}

function aiClearChat(){
  if (!confirm('Xoá toàn bộ nội dung phiên chat đang mở? (Không xoá được câu hỏi đã Xuất CSV — file đó đã nằm trên máy bạn. Các phiên khác trong danh sách bên trái không bị ảnh hưởng)')) return;
  const session = aiGetCurrentSession();
  if (session){
    session.turns = [];
    aiSaveToStorage();
  }
  aiLastQuizRows = [];
  aiSwitchSession(aiCurrentSessionId);
}
