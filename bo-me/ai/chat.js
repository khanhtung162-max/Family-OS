// [module] ai/chat.js — Trợ lý AI › chat với AI: nhiều nhà cung cấp (AI_PROVIDERS: Gemini, Claude, GPT, DeepSeek), gọi API (aiCallOnce/WithRetry), phiên chat, lưu hội thoại, bảng quiz.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 5672–6065. Không đổi nội dung.
// ============================================================
// 8. TRỢ LÝ AI — chat trực tiếp với Gemini (structured output JSON) để soạn quiz mới
//    Nguyên tắc: KHÔNG tự động kiểm tra tỷ lệ/nội dung, KHÔNG nhét bộ quy tắc vào prompt hệ thống —
//    người thao tác tự đọc, tự đối chiếu, giống cách bắt lỗi với Claude.
//    API key: dán mỗi lần dùng, không lưu (biến JS, mất khi đóng/tải lại tab), gọi thẳng
//    từ trình duyệt tới Gemini, không qua server trung gian nào của Family OS.
// ============================================================
// Model mặc định: Gemini 4 Hydrogen (đổi từ "gemini-3.5-flash-lite" ngày 18/12/2026). Đổi nhà cung cấp/model ở ô chọn đầu cột "Đầu vào".
// CHỈ Gemini đã được thử với API thật. Claude/GPT/DeepSeek viết theo tài liệu chính thức nhưng CHƯA thử với key thật (xem AI_PROVIDERS).
// Hạn mức free của Hydrogen KHÁC các bản Flash cũ — xem số thật của tài khoản tại aistudio.google.com/rate-limit.
// Muốn quay lại bản cũ (500 request/ngày): đổi thành "gemini-3.5-flash-lite" VÀ chọn "Mặc định model (không gửi)" ở ô Mức suy nghĩ.
const GEMINI_MODEL = "gemini-4-hydrogen";
// Mức suy nghĩ chọn ở ô "Mức suy nghĩ" (id aiThinkingSel): LOW | MEDIUM | HIGH | XHIGH, hoặc rỗng = KHÔNG gửi (model tự chạy mức mặc định,
// theo bảng của Google Cloud là HIGH). KHÔNG dùng MINIMAL / thinkingBudget (API trả lỗi 400).
// Hydrogen BỎ QUA temperature / top_p / top_k nên app không gửi các tham số này.
const GEMINI_THINKING_LEVEL_DEFAULT = "HIGH";   // mức chọn sẵn khi chưa có lựa chọn đã lưu, hoặc khi ô chọn không có trong trang
const AI_THINKING_STORAGE_KEY = 'familyos_ai_thinking_level';
const AI_CHAT_BUILD = '21/12/2026 · ảnh minh hoạ quiz (cắt từ trang PDF → Drive)';   // đổi chuỗi này mỗi lần sửa chat.js
let aiThinkingLower = true;  // MẶC ĐỊNH gửi chữ thường ("high"): API Gemini hiện từ chối chữ HOA ở lần gọi đầu (báo 400). Tự đổi sang chữ HOA nếu chữ thường bị từ chối
let aiThinkingCaseTried = 0;  // số lần đã đổi cách viết trong lỗi hiện tại (tối đa 1)
// Lựa chọn hiện tại trên ô chọn (null = không gửi).
function aiThinkingChoice(){
  if (aiProviderId() !== 'gemini') return null;   // mức suy nghĩ chỉ áp dụng cho Gemini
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
  const ver = document.createElement('span');
  ver.style.cssText = 'font-size:11px;color:var(--muted);margin-left:6px;';
  ver.textContent = 'chat.js ' + AI_CHAT_BUILD;   // nhìn nhãn này để biết trang đang chạy bản chat.js nào
  label.appendChild(ver);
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

// ============================================================
// NHIỀU NHÀ CUNG CẤP AI — ô chọn "Nhà cung cấp / Model" ở đầu cột "Đầu vào".
// Mỗi nhà cung cấp có 1 "bộ nối" gồm: request() dựng yêu cầu theo đúng tài liệu của hãng, và toGemini() đổi câu trả lời
// về dạng chung (giống Gemini) để phần còn lại của app (bảng quiz, dòng đo, xuất CSV) không phải đổi.
// QUAN TRỌNG:
//  - CHỈ Gemini đã chạy thật. Claude / GPT / DeepSeek: tested:false = viết theo tài liệu chính thức, CHƯA thử với key thật.
//  - App gọi API thẳng từ trình duyệt (không có máy chủ trung gian). Hãng nào chặn kiểu gọi này (lỗi CORS) thì sẽ báo "Failed to fetch".
//  - Key KHÔNG được lưu. Đổi nhà cung cấp thì ô key tự xoá để không gửi nhầm key của hãng này sang hãng khác.
// Thêm hãng mới: thêm 1 mục vào AI_PROVIDERS (label, short, company, host, keyLabel, models, files, timeouts, request, toGemini).
// ============================================================
const AI_PROVIDER_STORAGE_KEY = 'familyos_ai_provider';
const AI_MODEL_STORAGE_PREFIX = 'familyos_ai_model_';
const AI_CUSTOM_MODEL = '__custom__';

// Đổi schema kiểu Gemini (type: "OBJECT") sang JSON Schema chuẩn (type: "object") cho Claude / GPT / DeepSeek.
function aiSchemaToJson(x){
  if (Array.isArray(x)) return x.map(aiSchemaToJson);
  if (x && typeof x === 'object'){
    const o = {};
    for (const [k, v] of Object.entries(x)) o[k] = (k === 'type' && typeof v === 'string') ? v.toLowerCase() : aiSchemaToJson(v);
    return o;
  }
  return x;
}
// contents dạng Gemini [{role:'user'|'model', parts:[{text}|{inline_data:{mime_type,data}}]}] -> messages kiểu OpenAI (GPT, DeepSeek)
function aiToChatMessages(contents, allowFiles){
  let n = 0;
  return contents.map(c => {
    if (c.role === 'model') return { role: 'assistant', content: c.parts.map(p => p.text || '').join('') };
    const parts = c.parts.map(p => p.inline_data
      ? { type: 'file', file: { filename: 'tai-lieu-' + (++n) + '.pdf', file_data: 'data:' + p.inline_data.mime_type + ';base64,' + p.inline_data.data } }
      : { type: 'text', text: p.text || '' });
    return { role: 'user', content: allowFiles ? parts : parts.map(p => p.text || '').join('') };
  });
}
function aiFromChatCompletions(d){
  const ch = (d && d.choices && d.choices[0]) || {};
  const msg = ch.message || {};
  const text = typeof msg.content === 'string' ? msg.content : (Array.isArray(msg.content) ? msg.content.map(p => (p && p.text) || '').join('') : '');
  const fr = ch.finish_reason;
  const finish = (!fr || fr === 'stop' || fr === 'tool_calls') ? 'STOP' : (fr === 'length' ? 'MAX_TOKENS' : String(fr).toUpperCase());
  const u = (d && d.usage) || {};
  const reason = u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens;
  const hasR = typeof reason === 'number' && reason > 0;
  return {
    candidates: [{ content: { parts: text ? [{ text }] : [] }, finishReason: finish }],
    usageMetadata: {
      promptTokenCount: u.prompt_tokens,
      thoughtsTokenCount: hasR ? reason : undefined,
      candidatesTokenCount: typeof u.completion_tokens === 'number' ? u.completion_tokens - (hasR ? reason : 0) : undefined
    }
  };
}

// Bộ nối dùng chung cho các hãng theo chuẩn "OpenAI chat/completions" (xAI, Qwen, Kimi, OpenRouter).
// Ép JSON bằng json_object + schema đặt trong system (cách ổn định nhất giữa các hãng, như DeepSeek).
function aiOpenAICompat(cfg){
  return Object.assign({
    tested: false, files: false, timeoutFile: 150000, timeoutText: 90000,
    request(apiKey, model, contents, level, schema = AI_QUIZ_SCHEMA){
      const sys = 'Chỉ trả về DUY NHẤT một đối tượng JSON hợp lệ (json), không thêm chữ nào ngoài JSON, đúng schema sau:\n' + JSON.stringify(aiSchemaToJson(schema));
      return {
        url: cfg.url,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
        body: { model, messages: [{ role: 'system', content: sys }, ...aiToChatMessages(contents, !!cfg.files)], response_format: { type: 'json_object' } }
      };
    },
    toGemini: aiFromChatCompletions
  }, cfg);
}

const AI_PROVIDERS = {
  gemini: {
    label: 'Google Gemini', short: 'Gemini', company: 'Google', host: 'generativelanguage.googleapis.com', tested: true,
    keyLabel: 'Gemini API key', keyPlaceholder: 'AIzaSy...',
    models: [GEMINI_MODEL, 'gemini-3.5-flash-lite'],
    files: true, timeoutFile: 180000, timeoutText: 45000,
    request(apiKey, model, contents, level, schema = AI_QUIZ_SCHEMA){
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        headers: { 'Content-Type': 'application/json' },
        body: { contents, generationConfig: { responseMimeType: "application/json", responseSchema: schema, ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}) } }
      };
    },
    toGemini: d => d
  },
  anthropic: {
    label: 'Anthropic Claude', short: 'Claude', company: 'Anthropic', host: 'api.anthropic.com', tested: false,
    keyLabel: 'Anthropic (Claude) API key', keyPlaceholder: 'sk-ant-...',
    models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'],
    files: true, timeoutFile: 150000, timeoutText: 90000,
    request(apiKey, model, contents, level, schema = AI_QUIZ_SCHEMA){
      const messages = contents.map(c => ({
        role: c.role === 'model' ? 'assistant' : 'user',
        content: c.parts.map(p => p.inline_data
          ? { type: 'document', source: { type: 'base64', media_type: p.inline_data.mime_type, data: p.inline_data.data } }
          : { type: 'text', text: p.text || '' })
      }));
      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'   // bắt buộc khi gọi thẳng từ trình duyệt
        },
        body: {
          model, max_tokens: 16000, messages,
          // Ép Claude trả đúng schema qua "tool" bắt buộc (cách ổn định nhất để có JSON có cấu trúc)
          tools: [{ name: schema === AI_QUIZ_SCHEMA ? 'ghi_cau_hoi' : 'ghi_ket_qua', description: 'Ghi kết quả đúng theo schema.', input_schema: aiSchemaToJson(schema) }],
          tool_choice: { type: 'tool', name: schema === AI_QUIZ_SCHEMA ? 'ghi_cau_hoi' : 'ghi_ket_qua' }
        }
      };
    },
    toGemini(d){
      const blocks = Array.isArray(d && d.content) ? d.content : [];
      const tool = blocks.find(b => b && b.type === 'tool_use');
      const text = tool ? JSON.stringify(tool.input || {}) : blocks.filter(b => b && b.type === 'text').map(b => b.text).join('');
      const sr = d && d.stop_reason;
      const finish = (!sr || sr === 'end_turn' || sr === 'tool_use' || sr === 'stop_sequence') ? 'STOP' : (sr === 'max_tokens' ? 'MAX_TOKENS' : String(sr).toUpperCase());
      const u = (d && d.usage) || {};
      const inTok = [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens].filter(x => typeof x === 'number');
      return {
        candidates: [{ content: { parts: text ? [{ text }] : [] }, finishReason: finish }],
        usageMetadata: { promptTokenCount: inTok.length ? inTok.reduce((a, b) => a + b, 0) : undefined, candidatesTokenCount: u.output_tokens }
      };
    }
  },
  openai: {
    label: 'OpenAI GPT', short: 'GPT', company: 'OpenAI', host: 'api.openai.com', tested: false,
    keyLabel: 'OpenAI API key', keyPlaceholder: 'sk-...',
    models: ['gpt-4.1'],
    files: true, timeoutFile: 150000, timeoutText: 90000,
    request(apiKey, model, contents, level, schema = AI_QUIZ_SCHEMA){
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
        body: {
          model, messages: aiToChatMessages(contents, true),
          response_format: { type: 'json_schema', json_schema: { name: schema === AI_QUIZ_SCHEMA ? 'quiz' : 'ketqua', schema: aiSchemaToJson(schema), strict: false } }
        }
      };
    },
    toGemini: aiFromChatCompletions
  },
  deepseek: {
    label: 'DeepSeek', short: 'DeepSeek', company: 'DeepSeek', host: 'api.deepseek.com', tested: false,
    keyLabel: 'DeepSeek API key', keyPlaceholder: 'sk-...',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    files: false,   // API chat của DeepSeek chỉ nhận chữ: KHÔNG gửi được PDF đính kèm (SGK dạng ảnh quét cũng không đọc được)
    timeoutFile: 90000, timeoutText: 90000,
    request(apiKey, model, contents, level, schema = AI_QUIZ_SCHEMA){
      const sys = 'Chỉ trả về DUY NHẤT một đối tượng JSON hợp lệ (json), không thêm chữ nào ngoài JSON, đúng schema sau:\n' + JSON.stringify(aiSchemaToJson(schema));
      return {
        url: 'https://api.deepseek.com/chat/completions',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
        body: { model, messages: [{ role: 'system', content: sys }, ...aiToChatMessages(contents, false)], response_format: { type: 'json_object' } }
      };
    },
    toGemini: aiFromChatCompletions
  },
  xai: aiOpenAICompat({
    label: 'xAI Grok', short: 'Grok', company: 'xAI', host: 'api.x.ai',
    url: 'https://api.x.ai/v1/chat/completions',
    keyLabel: 'xAI (Grok) API key', keyPlaceholder: 'xai-...',
    models: ['grok-4.7', 'grok-4.6'],
    files: true   // chưa rõ API chat của xAI có nhận PDF dạng "file" hay không — thử, nếu lỗi sẽ hiện thông báo
  }),
  qwen: aiOpenAICompat({
    label: 'Alibaba Qwen', short: 'Qwen', company: 'Alibaba Cloud', host: 'dashscope-intl.aliyuncs.com',
    url: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',   // key khu vực Singapore (quốc tế)
    keyLabel: 'Qwen (Alibaba Model Studio) API key', keyPlaceholder: 'sk-...',
    models: ['qwen3.7-plus', 'qwen3.7-max'],
    files: false  // chế độ tương thích OpenAI không có đường gửi PDF trực tiếp
  }),
  kimi: aiOpenAICompat({
    label: 'Moonshot Kimi', short: 'Kimi', company: 'Moonshot', host: 'api.moonshot.ai',
    url: 'https://api.moonshot.ai/v1/chat/completions',
    keyLabel: 'Kimi (Moonshot) API key', keyPlaceholder: 'sk-...',
    models: ['kimi-k3'],
    files: false  // Kimi đọc file qua API upload riêng, bộ nối này chưa làm
  }),
  openrouter: aiOpenAICompat({
    label: 'OpenRouter (nhiều model, 1 key)', short: 'OpenRouter', company: 'OpenRouter', host: 'openrouter.ai',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    keyLabel: 'OpenRouter API key', keyPlaceholder: 'sk-or-...',
    models: ['x-ai/grok-4.7', 'moonshotai/kimi-k3', 'qwen/qwen3.7-plus', 'anthropic/claude-sonnet-5.5', 'google/gemini-3.5-flash-lite'],
    files: true   // OpenRouter nhận PDF (file base64) và tự xử lý nếu model không đọc được PDF
  })
};

function aiProviderId(){
  const el = document.getElementById('aiProviderSel');
  return (el && AI_PROVIDERS[el.value]) ? el.value : 'gemini';
}
function aiProv(){ return AI_PROVIDERS[aiProviderId()]; }
function aiModelNow(){
  const prov = aiProv();
  const el = document.getElementById('aiModelSel');
  if (!el) return prov.models[0];
  if (el.value === AI_CUSTOM_MODEL){
    const c = document.getElementById('aiModelCustom');
    return (c && c.value.trim()) || '';
  }
  return el.value || prov.models[0];
}
function aiStoreGet(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
function aiStoreSet(k, v){ try { localStorage.setItem(k, v); } catch(e){} }

// ---------- Tải danh sách model theo key (không tốn lượt soạn: chỉ liệt kê, không sinh nội dung) ----------
// Danh sách chỉ nằm trong bộ nhớ trang (không lưu, không kèm key). Chưa tải được thì dùng danh sách có sẵn trong AI_PROVIDERS.
const aiModelListCache = {};
// Hạn mức GÓI FREE chép tay từ trang rate limits của AI Studio (ảnh Tùng gửi 20/12/2026). API không trả các số này.
// [tên đã chuẩn hoá (chữ thường, bỏ "gemini"), RPM, RPD, TPM]. Số 0 = không free → ẩn khỏi ô chọn.
// Đổi model/hạn mức thì sửa bảng này (hoặc đưa danh sách mới cho Claude cập nhật). Model KHÔNG có trong bảng vẫn hiện, ở nhóm "chưa kiểm hạn mức".
const AI_QUOTA_SEED = {
  gemini: { asOf: '20/12/2026', rows: [
    ['3.5 flash lite', 15, 500, 250000], ['3.1 flash lite', 15, 500, 250000],
    ['3.8 flash', 5, 20, 250000], ['3.6 flash', 5, 20, 250000], ['3 flash', 5, 20, 250000],
    ['4 hydrogen', 5, 20, 250000], ['helium', 5, 20, 250000], ['2.5 flash lite', 10, 20, 250000],
    ['gemma 4 26b', 30, 14400, 16000], ['gemma 4 31b', 30, 14400, 16000],   // TPM 16K: 1 lượt có PDF (~13–40K token) vượt trần → ẩn
    ['4 neon', 0, 0, 0], ['4 carbon', 0, 0, 0], ['3.1 pro', 0, 0, 0], ['2 flash', 0, 0, 0], ['2 flash lite', 0, 0, 0]
  ] }
};
const AI_MIN_TPM_FOR_PDF = 50000;
// "gemini-3.8-flash-preview-05-20" -> "3.8 flash"; "models/gemini-4-hydrogen" -> "4 hydrogen"
function aiModelKey(id){
  return String(id).toLowerCase().replace(/^models\//, '')
    .replace(/-(preview(-[\w-]*)?|latest|it|\d{3}|\d{2}-\d{2}(-\d{2})?)$/, '')
    .replace(/[-_\s]+/g, ' ').replace(/^gemini /, '').trim();
}
function aiQuotaOf(pid, id){
  const seed = AI_QUOTA_SEED[pid]; if (!seed) return null;
  const k = aiModelKey(id), r = seed.rows.find(x => x[0] === k);
  return r ? { rpm: r[1], rpd: r[2], tpm: r[3] } : null;
}
// Các mục của ô chọn model: [{ value, label, disabled }]. Dùng chung cho ô soạn và ô Duyệt lần 2.
function aiModelOptions(pid){
  const l = aiModelListCache[pid];
  const ids = (l && l.length) ? l : AI_PROVIDERS[pid].models;
  const good = [], unknown = [];
  ids.forEach(id => {
    const q = aiQuotaOf(pid, id);
    if (!q) { unknown.push({ value: id, label: id }); return; }
    if (q.rpm <= 0 || q.rpd <= 0 || q.tpm < AI_MIN_TPM_FOR_PDF) return;   // không free hoặc không đủ cho lô có PDF → ẩn
    good.push({ value: id, label: id + ' · ' + q.rpd.toLocaleString('en-US') + ' lượt/ngày · ' + q.rpm + '/phút', rpd: q.rpd, rpm: q.rpm });
  });
  good.sort((a, b) => b.rpd - a.rpd || b.rpm - a.rpm || b.value.localeCompare(a.value, undefined, { numeric: true }));
  const out = good.slice();
  if (unknown.length && good.length) out.push({ value: '', label: '── chưa kiểm hạn mức (có thể không free) ──', disabled: true });
  return out.concat(unknown);
}
function aiModelsFor(pid){ return aiModelOptions(pid).filter(o => !o.disabled).map(o => o.value); }
function aiFillSelect(sel, cus, pid, wanted){
  const opts = aiModelOptions(pid), ids = opts.filter(o => !o.disabled).map(o => o.value);
  sel.innerHTML = '';
  opts.forEach(m => { const o = document.createElement('option'); o.value = m.value; o.textContent = m.label; if (m.disabled) o.disabled = true; sel.appendChild(o); });
  const oc = document.createElement('option'); oc.value = AI_CUSTOM_MODEL; oc.textContent = 'Khác… (gõ mã model)'; sel.appendChild(oc);
  const def = ids.includes(AI_PROVIDERS[pid].models[0]) ? AI_PROVIDERS[pid].models[0] : ids[0];
  if (wanted && ids.includes(wanted)) { sel.value = wanted; if (cus) cus.value = ''; }
  else if (wanted) { sel.value = AI_CUSTOM_MODEL; if (cus) cus.value = wanted; }
  else { sel.value = def || AI_CUSTOM_MODEL; if (cus) cus.value = ''; }
}
// Loại các model không dùng để soạn chữ (đọc/nghe/vẽ/nhúng...). Nếu loại hết thì giữ nguyên danh sách.
const AI_NON_TEXT_MODEL_RE = /tts|image|imagen|embed|aqa|live|audio|transcribe|robotics|veo|lyria|banana|genie|decision|whisper|moderation|dall-e|realtime|davinci|babbage|omni-moderation/i;
function aiPickTextModels(ids){
  const uniq = [...new Set(ids.filter(x => typeof x === 'string' && x))];
  const kept = uniq.filter(x => !AI_NON_TEXT_MODEL_RE.test(x));
  return (kept.length ? kept : uniq).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));   // bản mới (số lớn) lên đầu
}
async function aiFetchJson(url, headers){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  let res;
  try { res = await fetch(url, { headers: headers || {}, signal: ctl.signal }); }
  catch(e){ clearTimeout(t); const err = new Error('network'); err.kind = 'network'; throw err; }
  clearTimeout(t);
  if (!res.ok){ const err = new Error('http'); err.kind = 'http'; err.status = res.status; throw err; }
  try { return await res.json(); } catch(e){ const err = new Error('json'); err.kind = 'json'; throw err; }
}
const AI_MODEL_LISTERS = {
  async gemini(key){
    let ids = [], tok = '';
    for (let i = 0; i < 6; i++){
      const d = await aiFetchJson('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000' + (tok ? '&pageToken=' + encodeURIComponent(tok) : '') + '&key=' + encodeURIComponent(key));
      (d.models || []).forEach(m => {
        const methods = m.supportedGenerationMethods;
        if (!Array.isArray(methods) || methods.includes('generateContent')) ids.push(String(m.name || '').replace(/^models\//, ''));
      });
      tok = d.nextPageToken || ''; if (!tok) break;
    }
    return ids;
  },
  async anthropic(key){
    const d = await aiFetchJson('https://api.anthropic.com/v1/models?limit=1000', { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });
    return (d.data || []).map(m => m.id);
  }
};
// Các hãng theo chuẩn OpenAI: GET <gốc>/models, đầu Authorization: Bearer
[['openai', 'https://api.openai.com/v1/models'], ['deepseek', 'https://api.deepseek.com/models'], ['xai', 'https://api.x.ai/v1/models'],
 ['qwen', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models'], ['kimi', 'https://api.moonshot.ai/v1/models'],
 ['openrouter', 'https://openrouter.ai/api/v1/models']].forEach(([pid, url]) => {
  AI_MODEL_LISTERS[pid] = async key => {
    const d = await aiFetchJson(url, { 'Authorization': 'Bearer ' + key });
    return (d.data || []).map(m => m.id);
  };
});
async function aiListModels(pid, key){
  const lister = AI_MODEL_LISTERS[pid];
  if (!lister) throw Object.assign(new Error('unsupported'), { kind: 'unsupported' });
  const ids = aiPickTextModels(await lister(key));
  if (!ids.length) throw Object.assign(new Error('empty'), { kind: 'empty' });
  return ids;
}
function aiListErrorText(e){
  if (e && e.kind === 'http'){
    if ([400, 401, 403].includes(e.status)) return 'Key không đúng hoặc không có quyền xem danh sách model (HTTP ' + e.status + '). Kiểm tra lại key.';
    if (e.status === 429) return 'Hãng báo quá nhiều yêu cầu (HTTP 429), chờ một lúc rồi bấm ra khỏi ô key để thử lại.';
    return 'Hãng trả lỗi HTTP ' + e.status + ' khi lấy danh sách model.';
  }
  if (e && e.kind === 'empty') return 'Hãng trả danh sách rỗng — gõ mã model ở ô "Khác…".';
  return 'Không tải được danh sách model (mạng, hoặc hãng chặn gọi từ trình duyệt). Dùng danh sách có sẵn hoặc gõ mã ở ô "Khác…".';
}
// Gắn việc tải danh sách vào 1 ô key. slot: { keyId, provId(), refill(pid), note(text, isErr) }
const aiModelLoadState = {};
function aiBindModelLoader(name, slot){
  const keyEl = document.getElementById(slot.keyId);
  if (!keyEl || keyEl.dataset.modelLoader) return;
  keyEl.dataset.modelLoader = '1';
  let timer = null, seq = 0;
  const run = async () => {
    const key = keyEl.value.trim(), pid = slot.provId();
    if (key.length < 20) return;   // chưa dán đủ key
    const sig = pid + ':' + key.length + ':' + key.slice(-6);
    if (aiModelLoadState[name] === sig) return;   // đã tải đúng key này rồi
    const my = ++seq;
    slot.note('Đang tải danh sách model…', false);
    try {
      const ids = await aiListModels(pid, key);
      if (my !== seq || slot.provId() !== pid) return;   // người dùng đã đổi hãng / dán key khác trong lúc chờ
      aiModelListCache[pid] = ids; aiModelLoadState[name] = sig;
      slot.refill(pid);
      slot.note('Đã tải ' + ids.length + ' model từ ' + AI_PROVIDERS[pid].short + (AI_QUOTA_SEED[pid] ? ' (hạn mức ghi ngày ' + AI_QUOTA_SEED[pid].asOf + ')' : ' — chưa biết model nào miễn phí'), false);
    } catch(e){
      if (my !== seq) return;
      aiModelLoadState[name] = '';
      slot.note(aiListErrorText(e), true);
    }
  };
  keyEl.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 700); });
  keyEl.addEventListener('change', () => { clearTimeout(timer); run(); });
}

function aiMountProviderBar(){
  if (document.getElementById('aiProviderSel')) return;
  const keybar = document.querySelector('#panel-assistant .ai-keybar');
  if (!keybar) return;
  const st = 'font-size:12px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--paper);max-width:100%;font-family:inherit;';
  const bar = document.createElement('div');
  bar.id = 'aiProviderBar';
  bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;';
  const pSel = document.createElement('select'); pSel.id = 'aiProviderSel'; pSel.style.cssText = st; pSel.title = 'Nhà cung cấp AI';
  Object.entries(AI_PROVIDERS).forEach(([id, p]) => {
    const o = document.createElement('option'); o.value = id; o.textContent = p.label + (p.tested ? '' : ' (chưa thử thật)'); pSel.appendChild(o);
  });
  const mSel = document.createElement('select'); mSel.id = 'aiModelSel'; mSel.style.cssText = st; mSel.title = 'Model';
  const mCus = document.createElement('input'); mCus.id = 'aiModelCustom'; mCus.type = 'text'; mCus.placeholder = 'gõ mã model'; mCus.style.cssText = st + 'width:170px;display:none;';
  pSel.addEventListener('change', aiOnProviderChange);
  mSel.addEventListener('change', aiOnModelChange);
  mCus.addEventListener('input', aiOnModelChange);
  const mNote = document.createElement('span'); mNote.id = 'aiModelNote'; mNote.style.cssText = 'flex-basis:100%;max-width:100%;font-size:12px;color:var(--muted,#7a7468);display:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
  bar.appendChild(pSel); bar.appendChild(mSel); bar.appendChild(mCus); bar.appendChild(mNote);
  keybar.insertBefore(bar, keybar.firstChild);
  aiBindModelLoader('main', {
    keyId: 'aiApiKey', provId: aiProviderId,
    refill: pid => { const keep = aiModelNow(); aiFillModelSel(pid, keep); aiRefreshProviderUI(); },
    note: (t, isErr) => { mNote.textContent = t; mNote.title = t; mNote.style.display = t ? '' : 'none'; mNote.style.color = isErr ? 'var(--danger,#b3261e)' : ''; }
  });
}
function aiFillModelSel(pid, wanted){
  const mSel = document.getElementById('aiModelSel'), mCus = document.getElementById('aiModelCustom');
  if (!mSel) return;
  aiFillSelect(mSel, mCus, pid, wanted);
}
function aiRefreshProviderUI(){
  const prov = aiProv(), isG = prov === AI_PROVIDERS.gemini;
  const mSel = document.getElementById('aiModelSel'), mCus = document.getElementById('aiModelCustom');
  if (mCus && mSel) mCus.style.display = (mSel.value === AI_CUSTOM_MODEL) ? '' : 'none';
  const lab = document.querySelector('#panel-assistant .ai-keybar label[for="aiApiKey"]');
  if (lab){
    if (!lab.dataset.orig) lab.dataset.orig = lab.textContent;
    lab.textContent = isG ? lab.dataset.orig : prov.keyLabel + ' (dán mỗi lần dùng — không được lưu lại, mất khi đóng tab)';
  }
  const key = document.getElementById('aiApiKey');
  if (key){ if (!key.dataset.orig) key.dataset.orig = key.placeholder; key.placeholder = isG ? key.dataset.orig : prov.keyPlaceholder; }
  const note = document.querySelector('#panel-assistant .ai-keybar .note');
  if (note){
    if (!note.dataset.orig) note.dataset.orig = note.textContent;
    note.textContent = isG ? note.dataset.orig
      : 'Key chỉ được gửi thẳng tới ' + prov.host + ' từ chính trình duyệt này, không qua máy chủ nào của Family OS. Đổi nhà cung cấp thì ô key tự xoá để key không bị gửi nhầm sang hãng khác. '
        + (prov.tested ? '' : 'Bộ nối này viết theo tài liệu của hãng nhưng CHƯA thử với key thật — nếu lỗi, chụp lỗi báo Tùng. ')
        + (prov.files ? '' : 'Hãng này không nhận file PDF đính kèm.');
  }
  const ts = document.getElementById('aiThinkingSel');   // mức suy nghĩ chỉ dành cho Gemini
  if (ts){ const w = ts.closest('label') || ts; w.style.display = isG ? (w.tagName === 'LABEL' ? 'flex' : '') : 'none'; }
}
function aiInitProviderBar(){
  aiMountProviderBar();
  const pSel = document.getElementById('aiProviderSel');
  if (!pSel) return;
  const savedP = aiStoreGet(AI_PROVIDER_STORAGE_KEY);
  if (savedP && AI_PROVIDERS[savedP]) pSel.value = savedP;
  aiFillModelSel(pSel.value, aiStoreGet(AI_MODEL_STORAGE_PREFIX + pSel.value));
  aiRefreshProviderUI();
}
function aiOnProviderChange(){
  const pSel = document.getElementById('aiProviderSel');
  const key = document.getElementById('aiApiKey');
  if (key) key.value = '';   // xoá key: tránh gửi nhầm key của hãng này sang hãng khác
  aiModelLoadState.main = '';
  const mn = document.getElementById('aiModelNote'); if (mn){ mn.textContent = ''; mn.style.display = 'none'; }
  aiStoreSet(AI_PROVIDER_STORAGE_KEY, pSel.value);
  aiFillModelSel(pSel.value, aiStoreGet(AI_MODEL_STORAGE_PREFIX + pSel.value));
  aiRefreshProviderUI();
}
function aiOnModelChange(){
  const m = aiModelNow();
  if (m) aiStoreSet(AI_MODEL_STORAGE_PREFIX + aiProviderId(), m);
  aiRefreshProviderUI();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aiInitProviderBar);
else aiInitProviderBar();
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
          skill:      { type: "STRING" },
          tuDuyLapLuan:   { type: "INTEGER", description: "Bằng Level (1/2/3) — mọi câu đều gắn" },
          moHinhHoa:      { type: "INTEGER", description: "1 nếu khớp bảng nhãn trong quy ước, không khớp thì bỏ trống" },
          phanBien:       { type: "INTEGER", description: "Luôn bỏ trống ở giai đoạn này" },
          giaoTiep:       { type: "INTEGER", description: "1 nếu khớp bảng nhãn trong quy ước, không khớp thì bỏ trống" },
          giaiQuyetVanDe: { type: "INTEGER", description: "1 nếu khớp bảng nhãn trong quy ước, không khớp thì bỏ trống" },
          hinh: {
            type: "OBJECT",
            description: "CHỈ điền khi câu hỏi cần nhìn một hình có thật trong trang PDF đính kèm; câu không cần hình thì bỏ trống cả trường này",
            properties: {
              tep:   { type: "INTEGER", description: "Số thứ tự PDF đính kèm chứa hình (theo danh sách (1), (2)... ở đầu yêu cầu)" },
              trang: { type: "INTEGER", description: "Số thứ tự trang TRONG phần đính kèm đó (trang đầu của phần đính kèm = 1)" },
              khung: { type: "ARRAY", items: { type: "INTEGER" }, description: "[ymin, xmin, ymax, xmax] thang 0-1000 của đúng vùng hình cần dùng" },
              moTa:  { type: "STRING", description: "Mô tả ngắn hình (vd: 'bốn biển báo ở Luyện tập 2')" }
            }
          }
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

function aiNangLucText(r){
  const t = [];
  if (r.tuDuyLapLuan != null && r.tuDuyLapLuan !== '') t.push('TD' + r.tuDuyLapLuan);
  if (r.moHinhHoa) t.push('MH'); if (r.phanBien) t.push('PB'); if (r.giaoTiep) t.push('GT'); if (r.giaiQuyetVanDe) t.push('GQ');
  return t.join(' ');
}

function aiRenderQuizTable(rows){
  if (!rows || !rows.length) return '<div class="empty-note">Không có câu hỏi nào trong phản hồi.</div>';
  const head = `<tr><th>Bài</th><th>Câu hỏi</th><th>A</th><th>B</th><th>C</th><th>D</th><th>Đáp án</th><th>Nguồn</th><th>Level</th><th>Skill</th><th>Năng lực</th><th>Hình</th><th>Kiểm 2</th></tr>`;
  const body = rows.map(r => `<tr>
    <td>${escapeHtml(r.bai||'')}</td><td>${escapeHtml(r.cauHoi||'')}</td>
    <td>${escapeHtml(r.A||'')}</td><td>${escapeHtml(r.B||'')}</td><td>${escapeHtml(r.C||'')}</td><td>${escapeHtml(r.D||'')}</td>
    <td>${escapeHtml(r.dapAnDung||'')}</td><td>${escapeHtml(r.nguon||'')}</td><td>${escapeHtml(String(r.level||''))}</td><td>${escapeHtml(r.skill||'')}</td><td>${escapeHtml(aiNangLucText(r))}</td><td>${typeof aiAnhCellHtml === 'function' ? aiAnhCellHtml(r) : ''}</td>${typeof aiCheckCellHtml === 'function' ? aiCheckCellHtml(r) : '<td></td>'}
  </tr>`).join('');
  return `<table class="ai-quiz-table">${head}${body}</table>`;
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Dịch nhanh các lỗi thường gặp (Gemini/Claude/GPT/DeepSeek) sang tiếng Việt cho người không rành tiếng Anh.
// Lỗi lạ/hiếm gặp: vẫn hiện nguyên văn tiếng Anh kèm gợi ý chung, không tự bịa cách dịch để tránh giấu mất thông tin quan trọng.
function aiTranslateError(rawMsg){
  const m = String(rawMsg || '');
  const low = m.toLowerCase();

  const who = aiProv().short;
  if (low.includes('high demand') || low.includes('overloaded') || low.includes('unavailable')) {
    return { vi: who + ' đang quá tải tạm thời (nhiều người dùng cùng lúc). Đợi khoảng 1-2 phút rồi gửi lại — không phải lỗi do key hay do app.', raw: m };
  }
  if (low.includes('api key not valid') || low.includes('api_key_invalid') || low.includes('invalid api key') || low.includes('incorrect api key') || low.includes('invalid x-api-key') || low.includes('authentication')) {
    return { vi: 'API key không hợp lệ — kiểm tra lại đã dán đúng, đủ, không thừa/thiếu ký tự khi copy chưa.', raw: m };
  }
  if (low.includes('credit balance') || low.includes('insufficient balance') || low.includes('insufficient_quota') || low.includes('billing details')) {
    return { vi: 'Tài khoản API của hãng này chưa có số dư/credit (API trả phí khác với gói chat miễn phí). Nạp tiền hoặc kiểm tra gói API rồi thử lại.', raw: m };
  }
  if (low.includes('quota') || low.includes('resource_exhausted') || low.includes('rate limit') || low.includes('429')) {
    return { vi: 'Đã dùng hết hạn mức miễn phí cho phút/ngày này. Đợi một chút (thường vài phút) rồi thử lại.', raw: m };
  }
  if (low.includes('not found') || low.includes('not_found') || low.includes('does not exist') || low.includes('not available') || low.includes('no longer available')) {
    return { vi: 'Mã model không tồn tại, đã ngừng hỗ trợ, hoặc tài khoản này chưa được dùng model đó. Kiểm tra lại ô Model (chọn "Khác…" thì gõ đúng mã lấy từ trang của hãng).', raw: m };
  }
  if (low.includes('permission') || low.includes('403')) {
    return { vi: 'Tài khoản/key này chưa có quyền dùng tính năng đang gọi. Báo cho Tùng kiểm tra lại.', raw: m };
  }
  if (low.includes('safety') || low.includes('blocked')) {
    return { vi: who + ' từ chối trả lời vì bộ lọc an toàn (nội dung yêu cầu có thể bị hiểu nhầm là nhạy cảm). Thử diễn đạt lại yêu cầu rõ ràng, cụ thể hơn.', raw: m };
  }
  return { vi: null, raw: m };
}

function aiFormatErrorHtml(rawMsg){
  const t = aiTranslateError(rawMsg);
  if (t.vi){
    return `<b>${escapeHtml(t.vi)}</b><div style="font-size:11px;color:var(--muted);margin-top:6px;">(Nguyên văn: ${escapeHtml(t.raw)})</div>`;
  }
  return `<b>${aiProv().short} báo lỗi (chưa nhận diện được, báo Tùng xem giúp):</b><div style="margin-top:4px;">${escapeHtml(t.raw)}</div>`;
}

// Enter = gửi, Shift+Enter = xuống dòng (giữ đúng thói quen chat quen thuộc, không phá khả năng gõ nhiều dòng)
function aiHandleKeydown(event){
  if (event.key === 'Enter' && !event.shiftKey){
    event.preventDefault();
    aiSend();
  }
}

// Lượt gửi đang chạy (để hiện đồng hồ chờ và cho phép bấm "Dừng"). null = không có lượt nào đang chạy.
// Báo cho model biết mỗi PDF đính kèm là trang nào của file GỐC, và quy tắc ghi nguồn: tên file + số trang đếm trong file gốc (không phải số in ở chân trang)
function aiPdfNote(pdfs){
  return `[PDF đính kèm theo thứ tự: ${pdfs.map((a, i) => a.meta
      ? `(${i + 1}) "${a.meta.fileName}" — chỉ gồm trang ${a.meta.from}–${a.meta.to} của file gốc; trang đầu tiên của phần đính kèm là trang ${a.meta.from} của file gốc`
      : `(${i + 1}) ${a.label}`).join('; ')}]\n`
    + `[QUY TẮC GHI NGUỒN: ghi "<tên file> tr.<số>" — số trang là SỐ THỨ TỰ trang trong FILE GỐC (đếm từ trang đầu file PDF), tính theo cách đánh dấu ở trên. KHÔNG dùng số in ở chân trang sách, KHÔNG dùng số đếm trong phần đính kèm.]\n\n`;
}
let aiRun = null;
function aiStop(){ if (aiRun){ aiRun.cancelled = true; aiRun.ctl.abort(); } }

// Gọi AI 1 lần (theo nhà cung cấp + model đang chọn), có timeout riêng. Trả về { ok, status, data, ms } hoặc ném lỗi (mạng/timeout).
// data luôn ở dạng Gemini (candidates/usageMetadata) nếu ok; nếu lỗi thì data.error.message.
async function aiCallOnce(apiKey, contents, thinkingLevel, prov, model, schema){
  const controller = new AbortController();
  // Có PDF đính kèm thì AI đọc lâu hơn -> thời gian chờ dài hơn (Gemini: 180 giây có PDF / 45 giây không PDF, như trước)
  const hasFile = contents.some(c => c.parts.some(p => p.inline_data));
  const limitMs = hasFile ? prov.timeoutFile : prov.timeoutText;
  const timeoutId = setTimeout(() => controller.abort(), limitMs);
  const t0 = performance.now();
  if (aiRun){
    aiRun.phase = 'call'; aiRun.callStart = Date.now(); aiRun.limitMs = limitMs;
    if (aiRun.cancelled) controller.abort(); else aiRun.ctl.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    const req = prov.request(apiKey, model, contents, thinkingLevel, schema);
    const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: controller.signal });
    const raw = await res.text();
    let data;
    try { data = JSON.parse(raw); } catch(e){ data = { error: { message: (raw || '').slice(0, 300) || ('HTTP ' + res.status) } }; }
    if (res.ok) data = prov.toGemini(data);
    else if (prov !== AI_PROVIDERS.gemini && data && data.error && typeof data.error.message === 'string'){
      // Claude/GPT/DeepSeek ghi loại lỗi ở trường riêng (type/code) -> nối vào để nhận diện và để người xem thấy nguyên văn
      const t = data.error.type || data.error.code;
      if (t && typeof t === 'string' && !data.error.message.includes(t)) data.error.message += ' [' + t + ']';
    }
    return { ok: res.ok, status: res.status, data, ms: performance.now() - t0 };
  } finally {
    clearTimeout(timeoutId);
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Tự động thử lại khi gặp lỗi quá tải (503/UNAVAILABLE hoặc "high demand") — KHÔNG thử lại các lỗi khác
// (sai key, hết quota, bị chặn an toàn...) vì thử lại không giúp ích gì trong các trường hợp đó.
// Thời gian nghỉ tăng dần: 3s → 6s → 12s (exponential backoff), tối đa 3 lần thử lại.
async function aiCallWithRetry(apiKey, contents, onRetryNotice, prov = aiProv(), model = aiModelNow(), schema){
  const delays = [3000, 6000, 12000];
  let lastResult = null;

  for (let attempt = 0; attempt <= delays.length; attempt++){
    if (aiRun){ aiRun.attempt = attempt + 1; aiRun.total = delays.length + 1; }
    lastResult = await aiCallOnce(apiKey, contents, aiThinkingLevelNow(), prov, model, schema);
    if (lastResult.ok){ aiThinkingCaseTried = 0; return lastResult; }

    const msg = (lastResult.data && lastResult.data.error && lastResult.data.error.message) || '';
    if (lastResult.status === 400 && /thinking/i.test(msg) && aiThinkingChoice() && aiThinkingCaseTried < 1){
      aiThinkingCaseTried++;
      aiThinkingLower = !aiThinkingLower;   // thử đúng 1 lần với cách viết còn lại, rồi nhớ cách đã chạy được
      console.warn('[Gemini] API không nhận thinkingLevel — đổi sang ' + (aiThinkingLower ? 'chữ thường' : 'chữ HOA') + ' và thử lại:', msg);
      attempt--; continue;
    }
    const isOverload = lastResult.status === 503 || lastResult.status === 529 || /high demand|overloaded|unavailable/i.test(msg);
    if (!isOverload || attempt === delays.length) return lastResult; // lỗi khác, hoặc đã hết lượt thử lại

    const waitSec = delays[attempt] / 1000;
    if (onRetryNotice) onRetryNotice(attempt + 1, delays.length, waitSec);
    if (aiRun){ aiRun.phase = 'wait'; aiRun.waitUntil = Date.now() + delays[attempt]; }
    const until = Date.now() + delays[attempt];
    while (Date.now() < until){
      if (aiRun && aiRun.cancelled){ const e = new Error('cancelled'); e.name = 'AbortError'; throw e; }
      await sleep(200);
    }
  }
  return lastResult;
}

// ---- Chuỗi model dự phòng (Gemini free): model trên hết lượt NGÀY thì tự xuống model dưới ----
// Thứ tự theo kết quả chấm chất lượng 20/12/2026 (Helium > 3.8 Flash > 3.6 Flash). Đổi thứ tự = sửa bảng này.
// Chỉ chuyển xuống DƯỚI model đang chọn (chọn 3.8 Flash thì chỉ còn 3.6 Flash dự phòng). Model không nằm trong bảng: không dự phòng.
const AI_FALLBACK = { gemini: ['gemini-helium', 'gemini-3.8-flash', 'gemini-3.6-flash'] };
const aiExhausted = {};   // { 'gemini|gemini-helium': 'YYYY-MM-DD theo giờ Pacific' } — chỉ nhớ trong tab đang mở
function aiPtDay(){
  try { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); }
  catch(e){ return new Date().toISOString().slice(0, 10); }
}
// 'day' = hết lượt ngày, 'minute' = hết lượt phút, 'unknown' = 429 không rõ loại, '' = không phải lỗi hạn mức
function aiQuotaKind(res){
  if (!res || res.ok || res.status !== 429) return '';
  let raw = '';
  try { raw = JSON.stringify((res.data && res.data.error) || {}); } catch(e){}
  if (/PerDay/i.test(raw)) return 'day';
  if (/PerMinute/i.test(raw)) return 'minute';
  return 'unknown';
}
function aiChainFrom(pid, model){
  const chain = AI_FALLBACK[pid], i = chain ? chain.indexOf(model) : -1;
  if (i < 0) return [model];
  const rest = chain.slice(i).filter(m => aiExhausted[pid + '|' + m] !== aiPtDay());
  return rest.length ? rest : [model];
}
// Gọi model đang chọn; hết lượt NGÀY (hoặc 429 không rõ loại) thì thử model kế tiếp trong chuỗi. Hết lượt PHÚT thì KHÔNG chuyển.
// Trả về kết quả của lần gọi cuối + model đã dùng (model) + danh sách lần chuyển (switches).
async function aiCallWithFallback(apiKey, contents, prov, pid, model, schema){
  const chain = aiChainFrom(pid, model), switches = [];
  if (chain[0] !== model) switches.push({ from: model, to: chain[0], why: 'day' });   // đã biết hết lượt hôm nay, khỏi gọi
  let res = null, used = chain[0];
  for (let i = 0; i < chain.length; i++){
    used = chain[i];
    if (aiRun) aiRun.note = switches.length ? 'đang dùng ' + aiModelKey(used) : '';
    res = await aiCallWithRetry(apiKey, contents, null, prov, used, schema);
    const kind = aiQuotaKind(res);
    if (kind === 'day') aiExhausted[pid + '|' + used] = aiPtDay();
    const missing = i > 0 && !res.ok && res.status === 404;   // model dự phòng không có với key này -> bỏ qua
    if (res.ok || i === chain.length - 1 || !(kind === 'day' || kind === 'unknown' || missing)) break;
    switches.push({ from: used, to: chain[i + 1], why: kind === 'day' ? 'day' : missing ? 'missing' : 'unknown' });
  }
  res.model = used; res.switches = switches;
  return res;
}
function aiSwitchNoteHtml(switches){
  if (!switches || !switches.length) return '';
  const why = { day: 'đã hết lượt hôm nay', missing: 'không dùng được với key này', unknown: 'báo hết hạn mức' };
  return `<div style="font-size:12px;margin-bottom:8px;color:var(--muted);">⚠ ` + switches.map(s =>
    escapeHtml(aiModelKey(s.from) + ' ' + why[s.why] + ' → đã chuyển sang ' + aiModelKey(s.to))).join('; ') + `. Cột "Model soạn" trong CSV ghi model đã dùng.</div>`;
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
function aiMetaHtml(finish, usage, level, ms, model, pid){
  pid = (pid && AI_PROVIDERS[pid]) ? pid : 'gemini'; model = model || GEMINI_MODEL;
  const parts = [pid === 'gemini'
    ? model + ' · suy nghĩ ' + (level ? String(level).toUpperCase() : 'mặc định (không gửi)')
    : AI_PROVIDERS[pid].short + ' · ' + model];
  if (typeof ms === 'number') parts.push((ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' giây');
  const t = aiFmtNum(usage.thoughtsTokenCount), c = aiFmtNum(usage.candidatesTokenCount), p = aiFmtNum(usage.promptTokenCount);
  if (t !== null) parts.push(t + ' token suy nghĩ');
  if (c !== null) parts.push(c + ' token trả lời');
  if (p !== null) parts.push(p + ' token đầu vào');
  if (finish && finish !== 'STOP') parts.push('⚠ kết thúc: ' + finish);
  return `<div style="font-size:11px;color:var(--muted);margin-top:8px;">${escapeHtml(parts.join(' · '))}</div>`;
}
function aiFinishHint(finish){
  if (finish === 'MAX_TOKENS') return ' <i>' + aiProv().short + ' dùng hết giới hạn token (cả phần suy nghĩ lẫn câu trả lời) nên bị cắt giữa chừng — thử lại, hoặc yêu cầu ít câu hơn mỗi lượt.</i>';
  return '';
}

async function aiSend(){
  if (aiRun) return;   // đang có một lượt chạy — phím Enter không được gửi chồng
  const keyEl = document.getElementById('aiApiKey');
  const inputEl = document.getElementById('aiInput');
  const apiKey = keyEl.value.trim();
  const userText = inputEl.value.trim();

  const prov = aiProv(), pidAtSend = aiProviderId(), modelAtSend = aiModelNow();   // chốt nhà cung cấp + model lúc bấm Gửi
  if (!apiKey){ alert("Cần dán " + prov.keyLabel + " trước."); keyEl.focus(); return; }
  if (!modelAtSend){ alert("Chưa có mã model — chọn model trong danh sách, hoặc chọn \"Khác…\" rồi gõ mã model."); return; }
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
  if (pdfs.length && !prov.files){
    alert(prov.label + ' chưa nhận được file PDF đính kèm (API chỉ nhận chữ). Bỏ PDF đính kèm, hoặc chọn nhà cung cấp khác (Gemini, Claude, GPT).');
    return;
  }
  const ctx = aiBuildContext(); // quy ước (Google Doc) + bài đang soạn (Lessons/Skills) — chữ thuần, rẻ
  const attachLabel = [ ...ctx.tags, ...attachList.map(a => (a.kind === 'pdf' ? '📕 ' : '📄 ') + a.label) ].join(' · ');

  aiAppendMsg('user', aiAttachTagHtml(attachLabel) + escapeHtml(userText));
  aiPushTurn({ role: 'user', userText, attachLabel });
  inputEl.value = '';
  const btn = document.getElementById('aiSendBtn');
  const thinkingEl = aiAppendMsg('model', '<i>Đang chờ ' + prov.short + ' phản hồi...</i>');
  aiRun = { ctl: new AbortController(), cancelled: false, phase: 'call', attempt: 1, total: 4, callStart: Date.now(), start: Date.now(), limitMs: 0, waitUntil: 0 };
  btn.disabled = false; btn.textContent = 'Dừng'; btn.onclick = aiStop;
  const tick = () => {
    if (!aiRun) return;
    const total = Math.round((Date.now() - aiRun.start) / 1000);
    if (aiRun.phase === 'wait'){
      const left = Math.max(0, Math.ceil((aiRun.waitUntil - Date.now()) / 1000));
      thinkingEl.innerHTML = `<i>${prov.short} đang quá tải — thử lại lần ${aiRun.attempt + 1}/${aiRun.total} sau ${left} giây... (đã chờ ${total} giây)</i>`;
    } else {
      const sec = Math.round((Date.now() - aiRun.callStart) / 1000), lim = Math.round(aiRun.limitMs / 1000);
      thinkingEl.innerHTML = `<i>Đang chờ ${prov.short} phản hồi... ${sec} giây${lim ? ' (tối đa ' + lim + ')' : ''}${aiRun.attempt > 1 ? ' · lần thử ' + aiRun.attempt + '/' + aiRun.total : ''}${aiRun.note ? ' · ' + aiRun.note : ''}</i>`
        + (sec >= 60 ? `<div style="font-size:11.5px;color:var(--muted);margin-top:4px;">Chờ lâu bất thường — ${prov.company} có thể đang nghẽn. Bấm "Dừng" để huỷ rồi thử lại sau, hoặc đổi model.</div>` : '');
    }
  };
  tick();
  const tickTimer = setInterval(tick, 1000);

  // Gửi kèm toàn bộ lịch sử hội thoại trước đó (của phiên đang mở) để giữ ngữ cảnh nhiều lượt, giống chat thông thường
  // PDF đính kèm được gửi lại ở lượt MỚI NHẤT mỗi lần (lịch sử cũ chỉ giữ chữ) — Gemini luôn thấy tài liệu
  // ngay cạnh câu hỏi. Mỗi lần gửi đều tính token cho số trang đính kèm -> càng ít trang càng đỡ tốn quota.
  // Bối cảnh (quy ước + bài đang soạn) cũng chỉ gửi ở lượt mới nhất -> luôn là bản mới nhất, không lặp trong lịch sử.
  const hasDocs = pdfs.length || texts.length;
  const textForModel = ctx.text
    + texts.map(a => `=== TÀI LIỆU: ${a.label} ===\n${a.text}\n\n`).join('')
    + (pdfs.length ? aiPdfNote(pdfs) + (typeof aiAnhPromptNote === 'function' ? aiAnhPromptNote() : '') : '')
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
    const callRes = await aiCallWithFallback(apiKey, contents, prov, pidAtSend, modelAtSend);
    const { ok, status, data, ms } = callRes;
    const modelUsed = callRes.model || modelAtSend;   // model thật sự trả lời (có thể khác model đã chọn nếu chuỗi dự phòng đã chuyển)
    const swHtml = aiSwitchNoteHtml(callRes.switches);
    clearInterval(tickTimer);

    if (!ok){
      const msg = (data && data.error && data.error.message) || `Lỗi HTTP ${status}`;
      thinkingEl.className = 'ai-msg error';
      thinkingEl.innerHTML = swHtml + (aiQuotaKind(callRes) === 'day'
        ? `<b>${escapeHtml(aiModelKey(modelUsed))} đã hết lượt hôm nay${callRes.switches.length ? ', các model dự phòng cũng vậy' : ''}.</b> Hạn mức miễn phí đặt lại lúc nửa đêm giờ Pacific (khoảng 14–15 giờ, giờ Việt Nam). Chọn model khác trong danh sách, hoặc quay lại sau mốc đó.<div style="font-size:11px;color:var(--muted);margin-top:6px;">(Nguyên văn: ${escapeHtml(msg)})</div>`
        : aiFormatErrorHtml(msg));
      aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
      return;
    }

    const cand0 = data.candidates?.[0];
    const finish = cand0?.finishReason || '';
    const usage = data.usageMetadata || {};
    // Ghép mọi đoạn chữ của câu trả lời, bỏ phần "suy nghĩ" (thought) nếu có.
    const rawText = (cand0?.content?.parts || []).filter(p => p && p.text && !p.thought).map(p => p.text).join('');
    const metaHtml = aiMetaHtml(finish, usage, levelAtSend, ms, modelUsed, pidAtSend);
    console.info('[' + prov.short + ']', modelUsed, 'thinking=' + (levelAtSend || 'mặc định'), Math.round(ms) + 'ms', 'finishReason=' + finish, usage);
    if (!rawText){
      thinkingEl.className = 'ai-msg error';
      thinkingEl.innerHTML = swHtml + `<b>Không nhận được nội dung trả lời.</b>${aiFinishHint(finish)} Có thể bị chặn bởi bộ lọc an toàn hoặc hết quota. Xem console (F12) để biết chi tiết.`;
      aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
      console.log(prov.short + ' raw response:', data);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch(e){
      thinkingEl.className = 'ai-msg error';
      thinkingEl.innerHTML = swHtml + `<b>${prov.short} trả về JSON không hợp lệ.</b>${aiFinishHint(finish)} Thử gửi lại yêu cầu, hoặc diễn đạt lại rõ ràng hơn.`;
      aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
      console.log('Raw text không parse được:', rawText);
      return;
    }

    aiHistory.push({ role: 'user', text: userText });
    aiHistory.push({ role: 'model', text: rawText });

    aiLastQuizRows = Array.isArray(parsed.cauHoi) ? parsed.cauHoi : [];
    if (typeof aiAnhPrepareRows === 'function') aiAnhPrepareRows(aiLastQuizRows, pdfs);   // gắn mã cho từng câu + nhớ PDF nguồn của hình (nếu có)

    thinkingEl.innerHTML = `
      ${swHtml}
      ${parsed.ghiChu ? `<div style="margin-bottom:8px;">${escapeHtml(parsed.ghiChu)}</div>` : ''}
      <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">${aiLastQuizRows.length} câu — tự đối chiếu tỷ lệ nguồn/Level/năng lực trước khi dùng.</div>
      ${aiRenderQuizTable(aiLastQuizRows)}
      ${metaHtml}
    `;
    aiPushTurn({ role: 'model', rawText, ghiChu: parsed.ghiChu || '', rows: aiLastQuizRows, model: modelUsed, pid: pidAtSend, at: Date.now() });

  } catch(err){
    thinkingEl.className = 'ai-msg error';
    if (err.name === 'AbortError' && aiRun && aiRun.cancelled){
      thinkingEl.className = 'ai-msg';
      thinkingEl.innerHTML = `<b>Đã dừng theo yêu cầu</b> sau ${Math.round((Date.now() - aiRun.start) / 1000)} giây. Có thể gửi lại ngay, hoặc đổi model rồi gửi.`;
    } else if (err.name === 'AbortError'){
      thinkingEl.innerHTML = `<b>Chờ quá lâu (${(pdfs.length ? prov.timeoutFile : prov.timeoutText) / 1000} giây) không thấy ${prov.short} trả lời — đã huỷ.</b> Có thể do mạng đang chặn kết nối tới ${prov.company} (hay gặp ở mạng công ty/trường học), hoặc yêu cầu quá nhiều câu cùng lúc. Thử lại với mạng khác hoặc yêu cầu ít câu hơn.`;
    } else {
      thinkingEl.innerHTML = `<b>Không kết nối được tới ${prov.short}.</b> Kiểm tra lại mạng internet, hoặc thử lại sau ít phút.${prov.tested ? '' : ' Nếu mạng vẫn ổn và key đúng mà vẫn báo "Failed to fetch" thì có thể hãng này chặn gọi thẳng từ trình duyệt (lỗi CORS) — khi đó cần máy chủ trung gian, báo Tùng.'}<div style="font-size:11px;color:var(--muted);margin-top:6px;">(Nguyên văn: ${escapeHtml(err.message)})</div>`;
    }
    aiPushTurn({ role: 'model', rawText: '', errorHtml: thinkingEl.innerHTML });
  } finally {
    clearInterval(tickTimer);
    aiRun = null;
    btn.disabled = false; btn.textContent = 'Gửi'; btn.onclick = () => aiSend();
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
