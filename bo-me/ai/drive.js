// [module] ai/drive.js — Trợ lý AI › tài liệu từ Google Drive: đăng nhập, chọn PDF/Doc/Sheet, cắt trang, đính kèm.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 6066–6375. Không đổi nội dung.
// ============================================================
// 8b. TÀI LIỆU TỪ GOOGLE DRIVE cho Trợ lý AI
//     Đăng nhập Google (familyos-auth.js) -> kiểm tra email có trong bảng Nhà này + là Bố/Mẹ
//     -> chọn tài liệu bằng hộp chọn của Google, đính kèm được NHIỀU tài liệu cùng lúc (vd SGK + SBT + SGV):
//        • PDF          -> cắt đúng các trang của bài -> gửi dạng file
//        • Google Doc   -> chuyển sang chữ thuần -> gửi dạng chữ (nhẹ, rẻ quota)
//        • Google Sheet -> xuất .xlsx (đủ mọi tab) -> chọn tab, lọc theo mã bài -> gửi dạng bảng chữ
//     Tài liệu chỉ nằm trong bộ nhớ tab: không lưu localStorage, không gửi đi đâu ngoài Gemini.
// ============================================================
// Giới hạn 1 lần gửi Gemini (file gửi kèm trực tiếp) ~20 MB SAU khi mã hoá base64 (phình thêm ~1/3)
// -> tổng PDF thô tối đa ~14 MB cho an toàn.
const AI_ATTACH_MAX_BYTES = 14 * 1024 * 1024;
const AI_ATTACH_WARN_PAGES = 30;       // quá số trang này thì hỏi lại — mỗi lượt gửi đều tính token cho từng trang
const AI_TEXT_MAX_CHARS = 150000;      // tổng chữ của Doc/Sheet đính kèm (~ vài chục nghìn token mỗi lượt gửi)
const MIME_PDF = 'application/pdf';
const MIME_GDOC = 'application/vnd.google-apps.document';
const MIME_GSHEET = 'application/vnd.google-apps.spreadsheet';
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// aiAttachments: [{ id, kind:'pdf'|'text', label, base64?, sizeBytes?, text? }]
let aiAttachments = [];
let aiAttachSeq = 0;
// aiDrive.file: tài liệu vừa chọn, đang chờ người dùng chọn trang (PDF) hoặc chọn tab (Sheet)
let aiDrive = { role: null, roleError: '', file: null, pdfDoc: null, pageCount: 0, sheets: null, busy: '', error: '' };

function aiAttachTotals(){
  return {
    pdfBytes: aiAttachments.filter(a => a.kind === 'pdf').reduce((t,a) => t + a.sizeBytes, 0),
    textChars: aiAttachments.filter(a => a.kind === 'text').reduce((t,a) => t + a.text.length, 0)
  };
}
function aiAddAttachment(item){
  item.id = ++aiAttachSeq;
  aiAttachments.push(item);
  aiDrive.file = null; aiDrive.pdfDoc = null; aiDrive.pageCount = 0; aiDrive.sheets = null; // xong, dọn khu chọn
}
function aiRemoveAttachment(id){
  aiAttachments = aiAttachments.filter(a => a.id !== id);
  aiDriveRender();
}

function aiAttachTagHtml(label){
  return label ? `<div class="ai-attach-tag">${escapeHtml(label)}</div><br>` : '';
}

function aiDriveRender(){
  const bar = document.getElementById('aiDriveBar');
  if (!bar) return;
  if (!window.FOAuth){ bar.innerHTML = '<div class="who">📁 Không tải được familyos-auth.js — tính năng Drive tạm tắt.</div>'; return; }
  const s = FOAuth.getSession();
  let html = '';

  if (!FOAuth.isConfigured()){
    bar.innerHTML = `<div class="who">📁 Tài liệu từ Google Drive: <b>chưa cấu hình</b> (cần điền CLIENT_ID / API key / Project number trong familyos-config.js).</div>`;
    return;
  }

  if (!s){
    html += `<div class="row"><button class="btn small" onclick="aiDriveSignIn()" ${aiDrive.busy ? 'disabled' : ''}>🔑 Đăng nhập Google để lấy tài liệu từ Drive</button>
             <span class="who">Dùng đúng email đã khai báo cho Nhà ${escapeHtml(currentNha || '')}.</span></div>`;
  } else {
    const het = new Date(s.expiresAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const roleTxt = aiDrive.role ? ` · <b>${escapeHtml(aiDrive.role)}</b>` : (aiDrive.roleError ? '' : ' · đang kiểm tra quyền...');
    html += `<div class="row"><span class="who">Google: <b>${escapeHtml(s.name || s.email)}</b> (${escapeHtml(s.email)})${roleTxt} · phiên hết hạn lúc ${het}</span>
             <button class="btn small" onclick="aiDriveSignOut()">Đăng xuất</button></div>`;

    if (aiDrive.roleError){
      html += `<div class="err">${escapeHtml(aiDrive.roleError)}</div>`;
    } else if (aiDrive.role){
      html += `<div class="row"><button class="btn small" onclick="aiRulesPick()" ${aiDrive.busy ? 'disabled' : ''}>📋 ${aiRules ? 'Đổi' : 'Chọn'} file Quy ước (Google Doc)</button>
               ${aiRules ? `<span class="who">Quy ước: <b>${escapeHtml(aiRules.name)}</b> (${aiRules.text.length.toLocaleString('vi-VN')} ký tự) — gửi kèm mọi tin nhắn</span>
               <button class="btn small" onclick="aiRulesClear()">Bỏ</button>` : `<span class="who">Nên chọn trước khi soạn — để Gemini nắm khung chung.</span>`}</div>`;
      html += `<div class="row"><button class="btn small" onclick="aiDrivePick()" ${aiDrive.busy ? 'disabled' : ''}>📄 Chọn tài liệu (PDF / Google Doc / Google Sheet)</button>`;
      if (aiDrive.file){
        html += `<span class="who"><b>${escapeHtml(aiDrive.file.name)}</b>${aiDrive.pageCount ? ` — ${aiDrive.pageCount} trang` : ''}
                 ${aiDrive.file.url ? ` · <a href="${escapeHtml(aiDrive.file.url)}" target="_blank" rel="noopener">mở xem</a>` : ''}
                 <button class="btn small" onclick="aiDrive.file=null;aiDrive.pdfDoc=null;aiDrive.sheets=null;aiDriveRender();">Huỷ chọn</button></span>`;
      }
      html += `</div>`;

      // PDF: chọn khoảng trang
      if (aiDrive.file && aiDrive.pageCount){
        html += `<div class="row">Từ trang <input type="number" id="aiPageFrom" min="1" max="${aiDrive.pageCount}" value="${aiDrive.from || 1}">
                 đến <input type="number" id="aiPageTo" min="1" max="${aiDrive.pageCount}" value="${aiDrive.to || Math.min(aiDrive.pageCount, 5)}">
                 <button class="btn small" onclick="aiDriveAttach()" ${aiDrive.busy ? 'disabled' : ''}>📎 Đính kèm các trang này</button></div>
                 <div class="who" style="font-size:11px;">Số trang tính theo file PDF (ô số trang của trình xem PDF), có thể lệch với số in trên sách. Chỉ lấy đúng trang của bài đang soạn — mỗi lượt gửi đều tính quota cho từng trang.</div>`;
      }

      // Sheet: chọn tab + lọc theo mã bài
      if (aiDrive.file && aiDrive.sheets){
        html += `<div class="who">Chọn tab cần gửi kèm:</div><div class="row">` +
          aiDrive.sheets.map((sh, i) => `<label style="white-space:nowrap;"><input type="checkbox" class="aiSheetTab" value="${i}" ${sh.rows.length > 1 ? '' : 'disabled'}>
             ${escapeHtml(sh.name)} <span class="who">(${Math.max(sh.rows.length - 1, 0)} dòng)</span></label>`).join(' ') + `</div>`;
        html += `<div class="row"><label><input type="checkbox" id="aiSheetFilter" ${aiCtx.codes.length ? 'checked' : 'disabled'}>
                   Chỉ lấy dòng tiêu đề + các dòng có chứa mã bài đang soạn${aiCtx.codes.length ? `: <b>${escapeHtml(aiCtx.codes.join(', '))}</b>` : ' (chưa chọn bài ở thanh 🎯)'}</label>
                 <button class="btn small" onclick="aiSheetAttach()" ${aiDrive.busy ? 'disabled' : ''}>📎 Đính kèm các tab đã chọn</button></div>`;
      }
    }
  }

  if (aiAttachments.length){
    const t = aiAttachTotals();
    html += `<div class="attached"><div class="who" style="margin-bottom:4px;">📎 Đang đính kèm — gửi kèm mọi tin nhắn tiếp theo
               (PDF ${(t.pdfBytes/1024/1024).toFixed(1)}/${AI_ATTACH_MAX_BYTES/1024/1024} MB · chữ ${t.textChars.toLocaleString('vi-VN')}/${AI_TEXT_MAX_CHARS.toLocaleString('vi-VN')} ký tự):</div>` +
      aiAttachments.map(a => `<div class="row">${a.kind === 'pdf' ? '📕' : '📄'} <b>${escapeHtml(a.label)}</b>
         <span class="who">${a.kind === 'pdf' ? (a.sizeBytes/1024/1024).toFixed(1) + ' MB' : a.text.length.toLocaleString('vi-VN') + ' ký tự'}</span>
         <button class="btn small" onclick="aiRemoveAttachment(${a.id})">Bỏ</button></div>`).join('') + `</div>`;
  }
  if (aiDrive.busy) html += `<div class="who"><i>${escapeHtml(aiDrive.busy)}</i></div>`;
  if (aiDrive.error) html += `<div class="err">${escapeHtml(aiDrive.error)}</div>`;
  bar.innerHTML = html;

  // Phiên Google còn hạn (khôi phục sau khi tải lại trang) mà chưa kiểm tra quyền -> kiểm tra ngay
  if (s && !aiDrive.role && !aiDrive.roleError && !aiDrive.checking) aiDriveCheckRole();
}

async function aiDriveCheckRole(){
  aiDrive.checking = true;
  try {
    const res = await FOAuth.checkRole(currentNha);
    if (!res || !res.success){
      aiDrive.roleError = `Email ${FOAuth.getSession()?.email || ''} không có trong danh sách của Nhà ${currentNha}. Đăng xuất rồi đăng nhập bằng đúng email đã khai báo (hoặc nhờ Tùng thêm email vào Sheet).`;
    } else if (res.vaiTro !== 'Bố' && res.vaiTro !== 'Mẹ'){
      aiDrive.roleError = `Tài khoản này là "${res.vaiTro}" — chỉ Bố/Mẹ được dùng tài liệu Drive cho Trợ lý AI.`;
    } else {
      aiDrive.role = res.vaiTro + (res.ten ? ' ' + res.ten : '');
    }
  } catch(err){
    aiDrive.roleError = 'Không kiểm tra được quyền (lỗi kết nối Apps Script): ' + err.message;
  } finally {
    aiDrive.checking = false;
    aiDriveRender();
  }
}

async function aiDriveSignIn(){
  aiDrive.error = ''; aiDrive.busy = 'Đang mở hộp đăng nhập Google...'; aiDriveRender();
  try {
    await FOAuth.signIn();
    aiDrive.role = null; aiDrive.roleError = '';
  } catch(err){
    aiDrive.error = err.message;
  } finally {
    aiDrive.busy = ''; aiDriveRender();
  }
}

function aiDriveSignOut(){
  FOAuth.signOut();
  aiDrive = { role: null, roleError: '', file: null, pdfDoc: null, pageCount: 0, sheets: null, busy: '', error: '' };
  aiAttachments = []; aiRules = null; // tài liệu lấy bằng tài khoản cũ -> bỏ luôn cho sạch
  aiDriveRender();
}

// pdf-lib: thư viện cắt trang PDF ngay trong trình duyệt. Chỉ nạp khi cần, có nguồn dự phòng.
async function aiLoadPdfLib(){
  if (window.PDFLib) return window.PDFLib;
  const sources = [
    'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js'
  ];
  for (const src of sources){
    try { await FOAuth.loadScript(src); if (window.PDFLib) return window.PDFLib; } catch(e){ /* thử nguồn tiếp theo */ }
  }
  throw new Error('Không tải được thư viện xử lý PDF (pdf-lib) — kiểm tra mạng.');
}

async function aiDrivePick(){
  aiDrive.error = '';
  try {
    const file = await FOAuth.pickDriveFile({ title: 'Chọn tài liệu: PDF, Google Doc hoặc Google Sheet', mimeTypes: [MIME_PDF, MIME_GDOC, MIME_GSHEET] });
    if (!file) return; // bấm Huỷ
    aiDrive.file = file; aiDrive.pdfDoc = null; aiDrive.pageCount = 0; aiDrive.sheets = null; aiDrive.from = aiDrive.to = null;

    if (file.mimeType === MIME_GDOC){
      // Google Doc: đọc thành chữ rồi đính kèm luôn — không cần chọn gì thêm
      aiDrive.busy = `Đang đọc "${file.name}"...`; aiDriveRender();
      const text = (await FOAuth.exportGoogleDocText(file.id)).trim();
      if (!text) throw new Error('File trống.');
      aiCheckTextRoom(text.length);
      aiAddAttachment({ kind: 'text', label: file.name, text });

    } else if (file.mimeType === MIME_GSHEET){
      // Google Sheet: xuất .xlsx (đủ mọi tab) -> đọc bằng SheetJS -> cho chọn tab
      aiDrive.busy = `Đang đọc "${file.name}" (tất cả các tab)...`; aiDriveRender();
      const [XLSX, buf] = await Promise.all([ aiLoadSheetJs(), FOAuth.exportDriveFile(file.id, MIME_XLSX) ]);
      const wb = XLSX.read(buf, { type: 'array' });
      aiDrive.sheets = wb.SheetNames.map(name => ({
        name,
        rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false, blankrows: false })
      }));

    } else {
      // PDF: tải về, chờ chọn khoảng trang
      const mb = file.sizeBytes ? ` (${(file.sizeBytes/1024/1024).toFixed(0)} MB)` : '';
      aiDrive.busy = `Đang tải "${file.name}"${mb} từ Drive về trình duyệt... file SGK lớn có thể mất 1-2 phút.`;
      aiDriveRender();
      const [PDFLib, buf] = await Promise.all([ aiLoadPdfLib(), FOAuth.downloadDriveFile(file.id) ]);
      aiDrive.busy = 'Đang đọc cấu trúc PDF...'; aiDriveRender();
      aiDrive.pdfDoc = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: true });
      aiDrive.pageCount = aiDrive.pdfDoc.getPageCount();
    }
  } catch(err){
    aiDrive.error = 'Không mở được file: ' + err.message;
    aiDrive.file = null; aiDrive.pdfDoc = null; aiDrive.sheets = null;
  } finally {
    aiDrive.busy = ''; aiDriveRender();
  }
}

// SheetJS: đọc file .xlsx ngay trong trình duyệt. Chỉ nạp khi cần, có nguồn dự phòng.
async function aiLoadSheetJs(){
  if (window.XLSX) return window.XLSX;
  const sources = [
    'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  ];
  for (const src of sources){
    try { await FOAuth.loadScript(src); if (window.XLSX) return window.XLSX; } catch(e){ /* thử nguồn tiếp theo */ }
  }
  throw new Error('Không tải được thư viện đọc bảng tính (SheetJS) — kiểm tra mạng.');
}

function aiCheckTextRoom(addChars){
  const used = aiAttachTotals().textChars;
  if (used + addChars > AI_TEXT_MAX_CHARS){
    throw new Error(`Tổng chữ đính kèm sẽ là ${(used + addChars).toLocaleString('vi-VN')} ký tự, vượt ${AI_TEXT_MAX_CHARS.toLocaleString('vi-VN')}. Bỏ bớt tài liệu, hoặc với Sheet thì tích "chỉ lấy dòng có mã bài".`);
  }
}

// Bảng -> chữ: mỗi dòng 1 hàng, các ô cách nhau bằng " | " (bỏ cột trống ở cuối)
function aiRowsToText(rows){
  return rows.map(r => r.map(c => String(c).replace(/\s*\n\s*/g, ' ').trim()).join(' | ').replace(/( \| )+$/, '')).join('\n');
}

function aiSheetAttach(){
  aiDrive.error = '';
  try {
    const picked = [...document.querySelectorAll('.aiSheetTab:checked')].map(el => aiDrive.sheets[+el.value]);
    if (!picked.length) throw new Error('Chưa tích tab nào.');
    const filterCode = document.getElementById('aiSheetFilter')?.checked ? aiCtx.codes.slice() : [];

    const parts = picked.map(sh => {
      let rows = sh.rows;
      if (filterCode.length){
        rows = [rows[0], ...rows.slice(1).filter(r => r.some(c => filterCode.some(code => aiCellHasCode(c, code))))];
      }
      return { name: sh.name, rows };
    });
    const empty = parts.filter(p => p.rows.length <= 1).map(p => p.name);
    if (empty.length === parts.length) throw new Error(`Không tab nào có dòng chứa mã ${filterCode.join(', ')}. Bỏ tích lọc, hoặc kiểm tra lại mã bài.`);

    const text = parts.filter(p => p.rows.length > 1)
      .map(p => `--- Tab "${p.name}" (${p.rows.length - 1} dòng${filterCode.length ? `, lọc theo ${filterCode.join(', ')}` : ''}) ---\n${aiRowsToText(p.rows)}`).join('\n\n');
    aiCheckTextRoom(text.length);
    const tabNames = parts.filter(p => p.rows.length > 1).map(p => p.name).join(', ');
    aiAddAttachment({ kind: 'text', label: `${aiDrive.file.name} [${tabNames}]${filterCode.length ? ' · ' + filterCode.join('+') : ''}`, text });
    if (empty.length) aiDrive.error = `Lưu ý: tab ${empty.join(', ')} không có dòng nào chứa ${filterCode.join(', ')} nên không được gửi kèm.`;
  } catch(err){
    aiDrive.error = 'Không đính kèm được: ' + err.message;
  } finally {
    aiDriveRender();
  }
}

function aiBytesToBase64(bytes){
  let bin = '';
  const CHUNK = 0x8000; // cắt khúc để không tràn stack với file vài MB
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

async function aiDriveAttach(){
  aiDrive.error = '';
  const from = parseInt(document.getElementById('aiPageFrom').value, 10);
  const to   = parseInt(document.getElementById('aiPageTo').value, 10);
  const n = aiDrive.pageCount;
  if (!(from >= 1 && to >= from && to <= n)){
    aiDrive.error = `Khoảng trang không hợp lệ — phải từ 1 đến ${n}, và "từ" ≤ "đến".`; aiDriveRender(); return;
  }
  aiDrive.from = from; aiDrive.to = to; // giữ lại số đã nhập khi thanh vẽ lại
  const count = to - from + 1;
  if (count > AI_ATTACH_WARN_PAGES &&
      !confirm(`Đính kèm ${count} trang? Mỗi tin nhắn gửi đi đều tính quota cho toàn bộ ${count} trang này. Nên chỉ lấy đúng trang của 1 bài.`)) return;

  aiDrive.busy = `Đang cắt trang ${from}–${to}...`; aiDriveRender();
  try {
    const PDFLib = await aiLoadPdfLib();
    const out = await PDFLib.PDFDocument.create();
    const indices = Array.from({ length: count }, (_, i) => from - 1 + i);
    const pages = await out.copyPages(aiDrive.pdfDoc, indices);
    pages.forEach(p => out.addPage(p));
    const bytes = await out.save();
    const used = aiAttachTotals().pdfBytes;
    if (used + bytes.length > AI_ATTACH_MAX_BYTES){
      throw new Error(`Phần cắt ra nặng ${(bytes.length/1024/1024).toFixed(1)} MB; cộng với PDF đang đính kèm (${(used/1024/1024).toFixed(1)} MB) sẽ vượt giới hạn ${AI_ATTACH_MAX_BYTES/1024/1024} MB — chọn ít trang hơn, bỏ bớt PDF, hoặc dùng bản Google Doc của tài liệu này.`);
    }
    aiAddAttachment({
      kind: 'pdf',
      label: `${aiDrive.file.name} — trang ${from}–${to}`,
      base64: aiBytesToBase64(bytes),
      sizeBytes: bytes.length
    });
  } catch(err){
    aiDrive.error = 'Không cắt được trang: ' + err.message;
  } finally {
    aiDrive.busy = ''; aiDriveRender();
  }
}

