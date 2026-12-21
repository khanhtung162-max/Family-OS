// [module] ai/anh.js — Ảnh minh hoạ cho câu quiz.
// Luồng: AI soạn câu + báo "hinh" (trang + khung toạ độ) -> app cắt đúng vùng đó từ trang PDF đã đính kèm
//        -> NGƯỜI xem, chỉnh khung nếu lệch, bấm Nhận -> app ghi ảnh vào thư mục "Ảnh quiz" trên Drive (bằng chính tài khoản Google đang đăng nhập)
//        -> đặt "ai có link đều xem được" -> link ghi vào cột "Link ảnh" của câu (và vào CSV khi xuất).
// Ghi chú: PDF nguồn chỉ nằm trong bộ nhớ tab (không lưu localStorage). Tải lại trang thì mất -> phải đính kèm lại trang rồi soạn lại câu cần hình.
// Cần: familyos-auth.js (FOAuth.pickDriveFolder / uploadDriveFile / shareAnyoneWithLink), thư viện pdf.js (tự nạp từ CDN khi cần).

const AI_ANH_FOLDER_KEY = 'familyos_ai_anh_folder';
let aiAnhFolder = (function(){ try { return JSON.parse(localStorage.getItem(AI_ANH_FOLDER_KEY) || 'null'); } catch(e){ return null; } })();
const aiAnhSources = {};          // id file đính kèm -> base64 PDF (chỉ trong bộ nhớ tab)
const aiAnhDocs = new Map();      // id file đính kèm -> tài liệu pdf.js đã mở
let aiAnhState = null;            // trạng thái hộp cắt ảnh đang mở

// ---------- Lời nhắc thêm cho AI (gửi kèm khi có PDF đính kèm) ----------
function aiAnhPromptNote(){
  return '[HÌNH MINH HOẠ — ngoại lệ cho quy tắc "câu cần hình thì không soạn": nếu một câu CẦN nhìn hình CÓ THẬT trong trang PDF đính kèm '
    + '(hình vẽ, biểu tượng, biển báo, chữ cái in sẵn, bảng...) thì VẪN soạn câu đó và điền 4 trường hinh*: '
    + 'hinhTep = số thứ tự PDF đính kèm ở danh sách trên; hinhTrang = số thứ tự trang TRONG phần đính kèm đó (trang đầu của phần đính kèm = 1); '
    + 'hinhKhung = chuỗi "ymin,xmin,ymax,xmax" thang 0-1000 ôm đúng vùng hình cần dùng (ví dụ "680,149,741,611"); hinhMoTa = mô tả ngắn. '
    + 'CHỈ khoanh phần hình — không lấy chữ đề bài, lời giải, hay chú thích làm lộ đáp án. '
    + 'Nội dung "cauHoi" vẫn phải tự đủ nghĩa (nhắc "quan sát hình"). Câu không cần hình thì bỏ trống cả 4 trường hinh*. Không bịa hình không có trong trang.]\n\n';
}

// Gọi sau khi AI trả lời: gắn mã cho từng câu, nhớ PDF nguồn của hình (theo số thứ tự "tep" AI báo).
function aiAnhPrepareRows(rows, pdfs){
  (rows || []).forEach((r, i) => {
    if (!r.anhId) r.anhId = 'a' + Date.now().toString(36) + i;
    // AI trả 4 trường phẳng hinhTep/hinhTrang/hinhKhung/hinhMoTa (schema phẳng, tránh lỗi 503) -> gom lại thành r.hinh
    if (!r.hinh && Number(r.hinhTrang) >= 1 && r.hinhKhung){
      const k = String(r.hinhKhung).match(/-?\d+(?:\.\d+)?/g);
      if (k && k.length === 4) r.hinh = { tep: Number(r.hinhTep) || 1, trang: Number(r.hinhTrang), khung: k.map(Number), moTa: r.hinhMoTa || '' };
    }
    if (aiAnhHinhOk(r)){
      const n = Number(r.hinh.tep) || 1;
      const att = pdfs && pdfs[n - 1];
      if (att && att.base64){
        aiAnhSources[att.id] = att.base64;
        r.anhAttId = att.id;
        r.anhAttLabel = att.label;
        r.anhAttPages = att.meta ? (att.meta.to - att.meta.from + 1) : 0;
      }
    }
  });
}

function aiAnhHinhOk(r){
  const h = r && r.hinh;
  return !!(h && Array.isArray(h.khung) && h.khung.length === 4 && h.khung.every(n => Number.isFinite(Number(n))) && Number(h.trang) >= 1);
}

function aiAnhRowById(id){
  const session = aiGetCurrentSession();
  if (!session) return null;
  for (const t of session.turns){
    if (t.role === 'model' && Array.isArray(t.rows)){
      const r = t.rows.find(x => x.anhId === id);
      if (r) return r;
    }
  }
  return null;
}

// Ô "Hình" trong bảng câu hỏi
function aiAnhCellHtml(r){
  if (!r) return '';
  if (r.linkAnh){
    return `<a href="${escapeHtml(r.linkAnh)}" target="_blank" rel="noopener">🖼 đã có</a> <button class="btn small" onclick="aiAnhOpen('${r.anhId}')">Cắt lại</button>`;
  }
  if (aiAnhHinhOk(r)){
    return `<button class="btn small" title="${escapeHtml((r.hinh && r.hinh.moTa) || '')}" onclick="aiAnhOpen('${r.anhId}')">🖼 Cắt ảnh</button>`
      + (r.hinh && r.hinh.moTa ? `<div style="font-size:11px;color:var(--muted);">${escapeHtml(r.hinh.moTa)}</div>` : '');
  }
  return '';
}

// ---------- pdf.js ----------
function aiAnhLoadScript(src){
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Không tải được ' + src));
    document.head.appendChild(s);
  });
}
async function aiAnhLoadPdfjs(){
  if (window.pdfjsLib) return;
  const sets = [
    ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'],
    ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js']
  ];
  for (const [lib, worker] of sets){
    try {
      await aiAnhLoadScript(lib);
      if (window.pdfjsLib){ pdfjsLib.GlobalWorkerOptions.workerSrc = worker; return; }
    } catch(e){ /* thử nguồn tiếp theo */ }
  }
  throw new Error('Không tải được thư viện đọc PDF (pdf.js). Kiểm tra mạng rồi thử lại.');
}
function aiAnhB64ToBytes(b64){
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------- Hộp cắt ảnh ----------
async function aiAnhOpen(id){
  const r = aiAnhRowById(id);
  if (!r) return;
  if (!r.anhAttId || !aiAnhSources[r.anhAttId]){
    alert('Phần PDF đã đính kèm lúc soạn câu này không còn trong bộ nhớ tab (đã tải lại trang?). Đính kèm lại đúng trang rồi nhờ AI soạn lại câu này; hoặc cắt ảnh bằng tay.');
    return;
  }
  const h = r.hinh || {};
  aiAnhState = {
    id, row: r, attId: r.anhAttId,
    page: Math.max(1, Number(h.trang) || 1),
    box: (h.khung || [0, 0, 1000, 1000]).map(n => Math.max(0, Math.min(1000, Math.round(Number(n)) || 0))),
    pageCanvas: null, crop: null, busy: 'Đang đọc trang PDF...', err: '', pages: r.anhAttPages || 0
  };
  aiAnhRender();
  await aiAnhLoadPage();
}

async function aiAnhLoadPage(){
  const st = aiAnhState; if (!st) return;
  st.err = ''; st.busy = 'Đang đọc trang PDF...'; aiAnhRender();
  try {
    await aiAnhLoadPdfjs();
    let doc = aiAnhDocs.get(st.attId);
    if (!doc){
      doc = await pdfjsLib.getDocument({ data: aiAnhB64ToBytes(aiAnhSources[st.attId]) }).promise;
      aiAnhDocs.set(st.attId, doc);
    }
    st.pages = doc.numPages;
    if (st.page < 1 || st.page > doc.numPages) throw new Error(`Trang ${st.page} không có — phần đính kèm này chỉ có ${doc.numPages} trang.`);
    const page = await doc.getPage(st.page);
    const vp = page.getViewport({ scale: 2.5 });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    st.pageCanvas = c;
  } catch(e){
    st.pageCanvas = null; st.err = e.message || String(e);
  }
  st.busy = '';
  aiAnhRecrop();
  aiAnhRender();
}

function aiAnhRecrop(){
  const st = aiAnhState; if (!st) return;
  st.crop = null;
  if (!st.pageCanvas) return;
  const [y0, x0, y1, x1] = st.box.map(n => Math.max(0, Math.min(1000, Number(n) || 0)));
  if (!(y1 > y0 && x1 > x0)){ st.err = 'Khung không hợp lệ: ymax phải lớn hơn ymin, xmax phải lớn hơn xmin.'; return; }
  const W = st.pageCanvas.width, H = st.pageCanvas.height, pad = 8;
  const sx = Math.max(0, Math.floor(x0 / 1000 * W) - pad), sy = Math.max(0, Math.floor(y0 / 1000 * H) - pad);
  const ex = Math.min(W, Math.ceil(x1 / 1000 * W) + pad),  ey = Math.min(H, Math.ceil(y1 / 1000 * H) + pad);
  const c = document.createElement('canvas');
  c.width = ex - sx; c.height = ey - sy;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(st.pageCanvas, sx, sy, c.width, c.height, 0, 0, c.width, c.height);
  st.crop = c;
}

function aiAnhRender(){
  const st = aiAnhState;
  let modal = document.getElementById('aiAnhModal');
  if (!st){ if (modal) modal.remove(); return; }
  if (!modal){
    modal = document.createElement('div');
    modal.id = 'aiAnhModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;';
    document.body.appendChild(modal);
  }
  const inp = (k, label, v, mx) => `<label style="font-size:12px;">${label} <input type="number" min="0" max="${mx}" value="${v}" style="width:70px;" onchange="aiAnhSetBox('${k}', this.value)"></label>`;
  modal.innerHTML = `
    <div style="background:var(--paper-raised,#fff);color:var(--ink,#222);border-radius:12px;max-width:880px;width:100%;max-height:94vh;overflow:auto;padding:16px;box-shadow:0 10px 40px rgba(0,0,0,.3);">
      <div style="font-weight:700;margin-bottom:6px;">Ảnh cho câu: ${escapeHtml(st.row.bai || '')}</div>
      <div style="font-size:13px;margin-bottom:8px;">${escapeHtml(st.row.cauHoi || '')}</div>
      ${st.row.hinh && st.row.hinh.moTa ? `<div style="font-size:12px;color:var(--muted,#777);margin-bottom:8px;">AI mô tả hình: ${escapeHtml(st.row.hinh.moTa)} · nguồn: ${escapeHtml(st.row.anhAttLabel || '')}</div>` : ''}
      ${st.err ? `<div class="err" style="color:#b00020;margin:6px 0;">${escapeHtml(st.err)}</div>` : ''}
      ${st.busy ? `<div style="margin:6px 0;"><i>${escapeHtml(st.busy)}</i></div>` : ''}
      <div style="display:flex;gap:14px;flex-wrap:wrap;">
        <div style="flex:1;min-width:260px;"><div style="font-size:12px;color:var(--muted,#777);">Cả trang (khung đỏ = vùng AI chọn)</div><div id="aiAnhPageBox"></div></div>
        <div style="flex:1;min-width:260px;"><div style="font-size:12px;color:var(--muted,#777);">Ảnh sẽ ghi vào Drive</div><div id="aiAnhCropBox" style="background:#fff;border:1px solid #ccc;min-height:60px;padding:4px;"></div></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:10px 0;align-items:center;">
        <label style="font-size:12px;">Trang <input type="number" min="1" max="${st.pages || 99}" value="${st.page}" style="width:60px;" onchange="aiAnhSetPage(this.value)"> / ${st.pages || '?'}</label>
        ${inp('0', 'ymin', st.box[0], 1000)}${inp('1', 'xmin', st.box[1], 1000)}${inp('2', 'ymax', st.box[2], 1000)}${inp('3', 'xmax', st.box[3], 1000)}
        <span style="font-size:11px;color:var(--muted,#777);">(thang 0–1000; ymin/xmin = góc trên trái)</span>
      </div>
      <div style="font-size:12px;margin-bottom:8px;">Thư mục ghi ảnh: <b>${aiAnhFolder ? escapeHtml(aiAnhFolder.name) : '(chưa chọn — sẽ hỏi khi bấm Nhận)'}</b>
        <button class="btn small" onclick="aiAnhPickFolder()">Chọn / đổi thư mục</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" onclick="aiAnhAccept()" ${(!st.crop || st.busy) ? 'disabled' : ''}>✅ Nhận ảnh này &amp; ghi vào Drive</button>
        ${st.row.linkAnh ? `<button class="btn small" onclick="aiAnhRemoveLink()">Bỏ link ảnh của câu này</button>` : ''}
        <button class="btn small" onclick="aiAnhClose()">Đóng</button>
      </div>
      <div style="font-size:11.5px;color:var(--muted,#777);margin-top:8px;">Kiểm tra: ảnh có đủ nhãn a), b)..., có bị cắt cụt, và KHÔNG lộ đáp án. Câu hỏi vẫn phải đúng nghĩa khi người học nhìn ảnh này.</div>
    </div>`;
  const pb = document.getElementById('aiAnhPageBox'), cb = document.getElementById('aiAnhCropBox');
  if (st.pageCanvas && pb){
    const disp = document.createElement('canvas');
    const w = Math.min(420, st.pageCanvas.width), sc = w / st.pageCanvas.width;
    disp.width = w; disp.height = Math.round(st.pageCanvas.height * sc);
    const ctx = disp.getContext('2d');
    ctx.drawImage(st.pageCanvas, 0, 0, disp.width, disp.height);
    const [y0, x0, y1, x1] = st.box.map(Number);
    ctx.strokeStyle = '#e53935'; ctx.lineWidth = 2;
    ctx.strokeRect(x0 / 1000 * disp.width, y0 / 1000 * disp.height, (x1 - x0) / 1000 * disp.width, (y1 - y0) / 1000 * disp.height);
    disp.style.cssText = 'max-width:100%;border:1px solid #ccc;';
    pb.appendChild(disp);
  }
  if (st.crop && cb){
    const show = document.createElement('canvas');
    const sc = Math.min(1, 400 / st.crop.width);
    show.width = Math.round(st.crop.width * sc); show.height = Math.round(st.crop.height * sc);
    show.getContext('2d').drawImage(st.crop, 0, 0, show.width, show.height);
    show.style.maxWidth = '100%';
    cb.appendChild(show);
  }
}

function aiAnhSetBox(i, v){
  const st = aiAnhState; if (!st) return;
  st.box[Number(i)] = Math.max(0, Math.min(1000, Math.round(Number(v)) || 0));
  st.err = ''; aiAnhRecrop(); aiAnhRender();
}
async function aiAnhSetPage(v){
  const st = aiAnhState; if (!st) return;
  st.page = Math.max(1, Math.round(Number(v)) || 1);
  await aiAnhLoadPage();
}
function aiAnhClose(){ aiAnhState = null; aiAnhRender(); }

async function aiAnhPickFolder(){
  const st = aiAnhState;
  try {
    if (!window.FOAuth || !FOAuth.getSession()) throw new Error('Cần đăng nhập Google ở thanh Drive phía trên trước.');
    const f = await FOAuth.pickDriveFolder({ title: 'Chọn thư mục "Ảnh quiz"' });
    if (f){ aiAnhFolder = f; try { localStorage.setItem(AI_ANH_FOLDER_KEY, JSON.stringify(f)); } catch(e){} }
  } catch(e){ if (st) st.err = e.message || String(e); }
  aiAnhRender();
}

function aiAnhHash(s){
  let h = 5381; s = String(s || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).slice(0, 5);
}
function aiAnhFileName(r){
  const code = String(r.bai || 'cau').replace(/^HK\d+-[A-Z0-9]+-/i, '');
  const slug = (typeof aiSlug === 'function') ? aiSlug(code) : code.replace(/[^A-Za-z0-9._-]+/g, '_');
  return (slug || 'cau') + '_' + aiAnhHash(r.cauHoi) + '.png';
}

async function aiAnhAccept(){
  const st = aiAnhState; if (!st || !st.crop) return;
  st.err = ''; st.busy = 'Đang ghi ảnh vào Drive...'; aiAnhRender();
  try {
    if (!window.FOAuth || !FOAuth.getSession()) throw new Error('Phiên Google đã hết hạn hoặc chưa đăng nhập — đăng nhập ở thanh Drive phía trên rồi bấm lại.');
    if (!aiAnhFolder){
      const f = await FOAuth.pickDriveFolder({ title: 'Chọn thư mục "Ảnh quiz"' });
      if (!f){ st.busy = ''; aiAnhRender(); return; }
      aiAnhFolder = f; try { localStorage.setItem(AI_ANH_FOLDER_KEY, JSON.stringify(f)); } catch(e){}
    }
    const blob = await new Promise(res => st.crop.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Không tạo được file ảnh.');
    const file = await FOAuth.uploadDriveFile(aiAnhFolder.id, aiAnhFileName(st.row), blob);
    await FOAuth.shareAnyoneWithLink(file.id);
    st.row.linkAnh = `https://drive.google.com/file/d/${file.id}/view`;
    aiSaveToStorage();
    aiAnhState = null; aiAnhRender();
    aiRenderSessionChat(aiGetCurrentSession());
  } catch(e){
    st.busy = ''; st.err = e.message || String(e);
    aiAnhRender();
  }
}

function aiAnhRemoveLink(){
  const st = aiAnhState; if (!st) return;
  if (!confirm('Bỏ link ảnh khỏi câu này? (File ảnh đã ghi trong Drive vẫn còn, app không tự xoá.)')) return;
  delete st.row.linkAnh;
  aiSaveToStorage();
  aiAnhState = null; aiAnhRender();
  aiRenderSessionChat(aiGetCurrentSession());
}
