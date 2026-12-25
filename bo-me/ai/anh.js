// [module] ai/anh.js — Ảnh minh hoạ cho câu quiz.
// Luồng: AI soạn câu + báo "hinh" (trang + khung toạ độ) -> app cắt đúng vùng đó từ trang PDF đã đính kèm
//        -> NGƯỜI xem, chỉnh khung nếu lệch, bấm Nhận -> app ghi ảnh vào thư mục "Ảnh quiz" trên Drive (bằng chính tài khoản Google đang đăng nhập)
//        -> đặt "ai có link đều xem được" -> link ghi vào cột "Link ảnh" của câu (và vào CSV khi xuất).
// Ghi chú: PDF nguồn chỉ nằm trong bộ nhớ tab (không lưu localStorage). Tải lại trang thì mất -> phải đính kèm lại trang rồi soạn lại câu cần hình.
// Cần: familyos-auth.js (FOAuth.pickDriveFolder / uploadDriveFile / shareAnyoneWithLink), thư viện pdf.js (tự nạp từ CDN khi cần).

// Thư mục lưu được nhớ THEO MÔN-LỚP (đoạn thứ 2 của mã bài: HK1-TO6-... → TO6, HK1-AN6-... → AN6): mỗi môn hỏi 1 lần,
// soạn môn nào tự ghi đúng thư mục của môn đó, không thể ghi nhầm sang môn khác vì quên đổi.
const AI_ANH_FOLDERS_KEY = 'familyos_ai_anh_folders';      // { "TO6": {id,name}, "AN6": {...} }
const AI_NGUON_FOLDERS_KEY = 'familyos_ai_nguon_folders';
function aiAnhSubjOf(code){ return String(code || '').split('-')[1] || '_'; }
function aiAnhFmap(key){ try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch(e){ return {}; } }
function aiAnhFget(key, subj){ return aiAnhFmap(key)[subj] || null; }
function aiAnhFset(key, subj, f){ const m = aiAnhFmap(key); if (f) m[subj] = f; else delete m[subj]; try { localStorage.setItem(key, JSON.stringify(m)); } catch(e){} }
function aiAnhFolderLabel(row){
  const sj = aiAnhSubjOf(row && row.bai), f = aiAnhFget(AI_ANH_FOLDERS_KEY, sj);
  return f ? '📁 Ảnh <b>' + escapeHtml(sj) + '</b> ghi vào: <b>' + escapeHtml(f.name) + '</b>'
           : '⚠ Chưa chọn thư mục ảnh cho <b>' + escapeHtml(sj) + '</b> — bấm Lưu sẽ hỏi (chỉ 1 lần cho ' + escapeHtml(sj) + ')';
}
const aiAnhSources = {};          // id file đính kèm -> base64 PDF (chỉ trong bộ nhớ tab)
const aiAnhOffsets = {};          // id file đính kèm -> số trang cần cộng thêm khi đọc trang từ file đã chọn lại
const aiAnhDocs = new Map();      // id file đính kèm -> tài liệu pdf.js đã mở
let aiAnhState = null;            // trạng thái hộp cắt ảnh đang mở


// ---------- Lưu PDF nguồn vào IndexedDB để tải lại trang không mất ----------
function aiAnhIdb(){
  return new Promise((res, rej) => {
    try {
      const rq = indexedDB.open('familyos_ai_anh', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('pdf');
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    } catch(e){ rej(e); }
  });
}
async function aiAnhIdbPut(id, b64, off){
  try {
    const db = await aiAnhIdb();
    await new Promise((res, rej) => {
      const tx = db.transaction('pdf', 'readwrite'), os = tx.objectStore('pdf');
      os.put({ b64, off: off || 0, t: Date.now() }, id);
      // dọn mục cũ hơn 14 ngày
      const cur = os.openCursor();
      cur.onsuccess = () => { const c = cur.result; if (!c) return; if (c.value && Date.now() - (c.value.t || 0) > 14 * 864e5) c.delete(); c.continue(); };
      tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
    db.close();
    const back = await aiAnhIdbGet(id);
    if (!back || !back.b64){ console.warn('[ảnh quiz] Ghi PDF vào IndexedDB xong nhưng đọc lại không thấy:', id); return false; }
    return true;
  } catch(e){ console.warn('[ảnh quiz] KHÔNG lưu được PDF nguồn vào IndexedDB (tải lại trang sẽ mất PDF):', e && e.message || e); return false; }
}
async function aiAnhIdbGet(id){
  try {
    const db = await aiAnhIdb();
    const v = await new Promise((res, rej) => { const rq = db.transaction('pdf').objectStore('pdf').get(id); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
    db.close();
    return v || null;
  } catch(e){ return null; }
}
// Bảo đảm PDF nguồn của một đính kèm đã có trong bộ nhớ (lấy từ IndexedDB nếu tab vừa tải lại)
async function aiAnhEnsureSource(attId){
  if (!attId) return false;
  if (aiAnhSources[attId]) return true;
  const v = await aiAnhIdbGet(attId);
  if (v && v.b64){ aiAnhSources[attId] = v.b64; aiAnhOffsets[attId] = v.off || 0; return true; }
  return false;
}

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
  try { aiAnhNoteSources(rows, pdfs); } catch(e){ console.warn('[ảnh quiz] không ghi nhận được file nguồn:', e); }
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
        // att.id chỉ là số đếm 1,2,3... và quay về 1 mỗi lần tải lại trang -> dùng khoá riêng, duy nhất theo từng lần đính kèm
        if (!att.anhKey) att.anhKey = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '_' + att.id;
        const key = att.anhKey;
        aiAnhSources[key] = att.base64;
        aiAnhOffsets[key] = 0;
        if (!att.anhSaved){ att.anhSaved = true; aiAnhIdbPut(key, att.base64, 0).then(ok => { if (!ok) att.anhSaved = false; }); }
        r.anhAttId = key;
        r.anhAttLabel = att.label;
        r.anhAttPages = att.meta ? (att.meta.to - att.meta.from + 1) : 0;
      }
    }
  });
}

// Mọi PDF đính kèm của lượt soạn = file nguồn để duyệt lần 2 (kể cả câu không có hình)
function aiAnhNoteSources(rows, pdfs){
  const list = [];
  (pdfs || []).forEach(att => {
    if (!att || !att.base64) return;
    if (!att.anhKey) att.anhKey = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '_' + att.id;
    aiAnhSources[att.anhKey] = att.base64; aiAnhOffsets[att.anhKey] = aiAnhOffsets[att.anhKey] || 0;
    if (!att.anhSaved){ att.anhSaved = true; aiAnhIdbPut(att.anhKey, att.base64, 0).then(ok => { if (!ok) att.anhSaved = false; }); }
    list.push({ key: att.anhKey, label: att.label || ('PDF ' + att.id) });
  });
  (rows || []).forEach(r => { r.nguonPdf = list.map(x => ({ key: x.key, label: x.label })); });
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

// ---------- Hộp cắt ảnh: xem từng ảnh, tiến/lùi, kéo chuột để cắt ----------
function aiAnhSiblingIds(id){
  const session = aiGetCurrentSession();
  if (!session) return [id];
  for (const t of session.turns){
    if (t.role === 'model' && Array.isArray(t.rows) && t.rows.some(x => x.anhId === id)){
      return t.rows.filter(r => r.anhId && (aiAnhHinhOk(r) || r.linkAnh)).map(r => r.anhId);
    }
  }
  return [id];
}

async function aiAnhOpen(id){
  const r = aiAnhRowById(id);
  if (!r) return;
  const list = aiAnhSiblingIds(id);
  await aiAnhShow(id, list);
}

async function aiAnhShow(id, list){
  const r = aiAnhRowById(id);
  if (!r) return;
  const h = r.hinh || {};
  aiAnhState = {
    id, row: r, list, idx: Math.max(0, list.indexOf(id)), attId: r.anhAttId,
    page: Math.max(1, Number(h.trang) || 1),
    box: (h.khung || [0, 0, 1000, 1000]).map(n => Math.max(0, Math.min(1000, Math.round(Number(n)) || 0))),
    pageCanvas: null, crop: null, busy: '', err: '', pages: r.anhAttPages || 0, redo: false, drag: null
  };
  if (!(await aiAnhEnsureSource(r.anhAttId))){
    aiAnhState.err = 'Không còn file PDF nguồn của câu này (lô soạn trước khi app biết lưu PDF). Câu soạn từ nay về sau sẽ cắt được dù tải lại trang.';
    aiAnhRender();
    return;
  }
  aiAnhState.busy = 'Đang đọc trang PDF...';
  aiAnhRender();
  await aiAnhLoadPage();
}


function aiAnhAbortBusy(){   // thoát trạng thái chờ nếu bị kẹt (cửa sổ Google không hiện, mạng treo...)
  const st = aiAnhState; if (!st) return;
  st.busy = ''; st.abort = (st.abort || 0) + 1; aiAnhPicking = false; aiAnhRender();
}

async function aiAnhGoto(delta){
  const st = aiAnhState; if (!st || st.busy) return;
  const i = st.idx + delta;
  if (i < 0 || i >= st.list.length) return;
  await aiAnhShow(st.list[i], st.list);
}

async function aiAnhRenderPage(attId, pageNo){
  await aiAnhLoadPdfjs();
  let doc = aiAnhDocs.get(attId);
  if (!doc){
    doc = await pdfjsLib.getDocument({ data: aiAnhB64ToBytes(aiAnhSources[attId]) }).promise;
    aiAnhDocs.set(attId, doc);
  }
  const real = pageNo + (aiAnhOffsets[attId] || 0);
  if (pageNo < 1 || real < 1 || real > doc.numPages) throw new Error(`Trang ${pageNo} không có — file này chỉ có ${doc.numPages} trang (đang cộng thêm ${aiAnhOffsets[attId] || 0}).`);
  const page = await doc.getPage(real);
  const vp = page.getViewport({ scale: 2.5 });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  return { canvas: c, pages: doc.numPages };
}

async function aiAnhLoadPage(){
  const st = aiAnhState; if (!st) return;
  const idAtStart = st.id;
  st.err = ''; st.busy = 'Đang đọc trang PDF...'; aiAnhRender();
  try {
    const res = await aiAnhRenderPage(st.attId, st.page);
    if (aiAnhState !== st || st.id !== idAtStart) return;   // đã chuyển sang ảnh khác
    st.pages = (aiAnhOffsets[st.attId] && st.row.anhAttPages) ? st.row.anhAttPages : res.pages;
    st.pageCanvas = res.canvas;
  } catch(e){
    st.pageCanvas = null; st.err = e.message || String(e);
  }
  st.busy = '';
  aiAnhRecrop();
  aiAnhRender();
}

// Cắt vùng khung (thang 0-1000: ymin,xmin,ymax,xmax) từ canvas trang.
function aiAnhCropCanvas(pageCanvas, box){
  const [y0, x0, y1, x1] = box.map(n => Math.max(0, Math.min(1000, Number(n) || 0)));
  if (!(y1 > y0 && x1 > x0)) throw new Error('Khung không hợp lệ: ymax phải lớn hơn ymin, xmax phải lớn hơn xmin.');
  const W = pageCanvas.width, H = pageCanvas.height, pad = 8;
  const sx = Math.max(0, Math.floor(x0 / 1000 * W) - pad), sy = Math.max(0, Math.floor(y0 / 1000 * H) - pad);
  const ex = Math.min(W, Math.ceil(x1 / 1000 * W) + pad),  ey = Math.min(H, Math.ceil(y1 / 1000 * H) + pad);
  const c = document.createElement('canvas');
  c.width = ex - sx; c.height = ey - sy;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(pageCanvas, sx, sy, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

function aiAnhRecrop(){
  const st = aiAnhState; if (!st) return;
  st.crop = null;
  if (!st.pageCanvas) return;
  try { st.crop = aiAnhCropCanvas(st.pageCanvas, st.box); }
  catch(e){ /* khung chưa hợp lệ: không có ảnh xem trước */ }
}

function aiAnhSetBox(i, v){
  const st = aiAnhState; if (!st || aiAnhLocked(st)) return;
  st.box[Number(i)] = Math.max(0, Math.min(1000, Math.round(Number(v)) || 0));
  st.err = ''; aiAnhMarkEdited(st); aiAnhRecrop(); aiAnhRender();
}
async function aiAnhSetPage(v){
  const st = aiAnhState; if (!st || aiAnhLocked(st)) return;
  st.page = Math.max(1, Math.round(Number(v)) || 1);
  aiAnhMarkEdited(st);
  await aiAnhLoadPage();
}

function aiAnhClose(){ aiAnhState = null; aiAnhRender(); try { aiAnhLogFlush(); } catch(e){} }

// ----- vẽ -----
const AI_ANH_HANDLES = ['nw','n','ne','e','se','s','sw','w'];
function aiAnhHandlePos(box, k){   // trả [x,y] thang 0-1000 của tay nắm
  const [y0, x0, y1, x1] = box, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return { nw:[x0,y0], n:[mx,y0], ne:[x1,y0], e:[x1,my], se:[x1,y1], s:[mx,y1], sw:[x0,y1], w:[x0,my] }[k];
}
function aiAnhPaintPage(){
  const st = aiAnhState; if (!st || !st.disp || !st.dispBase) return;
  const ctx = st.disp.getContext('2d');
  ctx.drawImage(st.dispBase, 0, 0);
  const [y0, x0, y1, x1] = st.box.map(Number);
  if (x1 > x0 && y1 > y0){
    const W = st.disp.width, H = st.disp.height;
    ctx.fillStyle = 'rgba(229,57,53,.10)';
    ctx.fillRect(x0 / 1000 * W, y0 / 1000 * H, (x1 - x0) / 1000 * W, (y1 - y0) / 1000 * H);
    ctx.strokeStyle = '#e53935'; ctx.lineWidth = 2;
    ctx.strokeRect(x0 / 1000 * W, y0 / 1000 * H, (x1 - x0) / 1000 * W, (y1 - y0) / 1000 * H);
    AI_ANH_HANDLES.forEach(k => {
      const [hx, hy] = aiAnhHandlePos([y0, x0, y1, x1], k);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#e53935'; ctx.lineWidth = 2;
      ctx.fillRect(hx / 1000 * W - 5, hy / 1000 * H - 5, 10, 10);
      ctx.strokeRect(hx / 1000 * W - 5, hy / 1000 * H - 5, 10, 10);
    });
  }
}
function aiAnhPaintCrop(){
  const st = aiAnhState; const cb = document.getElementById('aiAnhCropBox'); if (!st || !cb) return;
  cb.innerHTML = '';
  if (!st.crop){ cb.innerHTML = '<i style="font-size:12px;color:#999;">(khung chưa hợp lệ)</i>'; return; }
  const show = document.createElement('canvas');
  const sc = Math.min(1, 400 / st.crop.width);
  show.width = Math.round(st.crop.width * sc); show.height = Math.round(st.crop.height * sc);
  show.getContext('2d').drawImage(st.crop, 0, 0, show.width, show.height);
  show.style.maxWidth = '100%';
  cb.appendChild(show);
}
function aiAnhSyncInputs(){
  const st = aiAnhState; if (!st) return;
  st.box.forEach((v, i) => { const el = document.getElementById('aiAnhIn' + i); if (el) el.value = v; });
}

// ----- khung đỏ: kéo để di chuyển, kéo tay nắm để to/nhỏ, kéo ra ngoài khung để vẽ khung mới -----
function aiAnhPointer(e){
  const st = aiAnhState; const rect = st.disp.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1000, (e.clientX - rect.left) / rect.width * 1000)),
    y: Math.max(0, Math.min(1000, (e.clientY - rect.top) / rect.height * 1000)),
    rect
  };
}
function aiAnhHit(e){   // 'nw'|...|'move'|'new'
  const st = aiAnhState, p = aiAnhPointer(e), [y0, x0, y1, x1] = st.box;
  const rx = 9 / p.rect.width * 1000, ry = 9 / p.rect.height * 1000;
  for (const k of AI_ANH_HANDLES){
    const [hx, hy] = aiAnhHandlePos(st.box, k);
    if (Math.abs(p.x - hx) <= rx && Math.abs(p.y - hy) <= ry) return k;
  }
  if (x1 > x0 && y1 > y0 && p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) return 'move';
  return 'new';
}
const AI_ANH_CURSOR = { nw:'nwse-resize', se:'nwse-resize', ne:'nesw-resize', sw:'nesw-resize', n:'ns-resize', s:'ns-resize', e:'ew-resize', w:'ew-resize', move:'move', new:'crosshair' };
function aiAnhLocked(st){ return !!st.row.linkAnh && !st.redo; }   // ảnh đã lưu: khoá khung, tránh lưu trùng
function aiAnhMarkEdited(st){ /* khung chỉ sửa được khi ảnh chưa lưu hoặc đã bấm 'cắt lại' */ }
function aiAnhAttachDrag(disp){
  disp.style.touchAction = 'none'; disp.style.cursor = 'crosshair';
  const MIN = 12;
  disp.addEventListener('pointerdown', e => {
    const st = aiAnhState; if (!st || st.busy || aiAnhLocked(st)) return;
    const p = aiAnhPointer(e), mode = aiAnhHit(e);
    st.drag = { mode, x0: p.x, y0: p.y, moved: false, start: st.box.slice() };
    try { disp.setPointerCapture(e.pointerId); } catch(_){}
    e.preventDefault();
  });
  disp.addEventListener('pointermove', e => {
    const st = aiAnhState; if (!st) return;
    if (!st.drag){ disp.style.cursor = aiAnhLocked(st) ? 'not-allowed' : AI_ANH_CURSOR[aiAnhHit(e)]; return; }
    const p = aiAnhPointer(e), d = st.drag, dx = p.x - d.x0, dy = p.y - d.y0;
    if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true;
    if (!d.moved) return;
    let [y0, x0, y1, x1] = d.start;
    if (d.mode === 'new'){
      y0 = Math.min(d.y0, p.y); x0 = Math.min(d.x0, p.x); y1 = Math.max(d.y0, p.y); x1 = Math.max(d.x0, p.x);
    } else if (d.mode === 'move'){
      const w = x1 - x0, h = y1 - y0;
      x0 = Math.max(0, Math.min(1000 - w, x0 + dx)); y0 = Math.max(0, Math.min(1000 - h, y0 + dy)); x1 = x0 + w; y1 = y0 + h;
    } else {
      if (d.mode.includes('w')) x0 = Math.max(0, Math.min(x1 - MIN, x0 + dx));
      if (d.mode.includes('e')) x1 = Math.min(1000, Math.max(x0 + MIN, x1 + dx));
      if (d.mode.includes('n')) y0 = Math.max(0, Math.min(y1 - MIN, y0 + dy));
      if (d.mode.includes('s')) y1 = Math.min(1000, Math.max(y0 + MIN, y1 + dy));
    }
    st.box = [y0, x0, y1, x1].map(n => Math.round(n));
    st.err = '';
    aiAnhRecrop(); aiAnhPaintPage(); aiAnhPaintCrop(); aiAnhSyncInputs();
  });
  const end = () => {
    const st = aiAnhState; if (!st || !st.drag) return;
    const moved = st.drag.moved; st.drag = null;
    if (moved){ aiAnhMarkEdited(st); aiAnhRender(); }
  };
  disp.addEventListener('pointerup', end);
  disp.addEventListener('pointercancel', end);
}

// phím ← → để chuyển ảnh (không bắt khi đang gõ vào ô nhập)
document.addEventListener('keydown', e => {
  if (!aiAnhState || aiAnhState.busy) return;
  const t = e.target && e.target.tagName;
  if (t === 'INPUT' || t === 'TEXTAREA') return;
  if (e.key === 'ArrowLeft'){ aiAnhGoto(-1); e.preventDefault(); }
  else if (e.key === 'ArrowRight'){ aiAnhGoto(1); e.preventDefault(); }
});

function aiAnhRender(){
  const st = aiAnhState;
  let modal = document.getElementById('aiAnhModal');
  if (!st){ if (modal) modal.remove(); return; }
  if (!modal){
    modal = document.createElement('div');
    modal.id = 'aiAnhModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:10px;';
    document.body.appendChild(modal);
  }
  modal.style.zIndex = aiAnhPicking ? '1000' : '9999';   // hộp Google Picker có z-index ~1202: hạ hộp ảnh xuống dưới nó, vẫn nhìn thấy nút 'dừng chờ'
  const written = !!st.row.linkAnh && !st.redo;
  const n = st.list.length;
  const arrow = (dir, disabled) => `<button onclick="aiAnhGoto(${dir})" ${disabled ? 'disabled' : ''} title="${dir < 0 ? 'Ảnh trước (phím ←)' : 'Ảnh sau (phím →)'}" style="flex:none;width:46px;height:46px;border-radius:50%;border:1px solid #bbb;background:${disabled ? '#eee' : '#fff'};color:${disabled ? '#bbb' : '#222'};font-size:24px;line-height:1;cursor:${disabled ? 'default' : 'pointer'};box-shadow:0 1px 4px rgba(0,0,0,.2);">${dir < 0 ? '‹' : '›'}</button>`;
  const inp = (k, label, v) => `<label style="font-size:12px;">${label} <input id="aiAnhIn${k}" type="number" min="0" max="1000" value="${v}" style="width:60px;" onchange="aiAnhSetBox('${k}', this.value)"></label>`;
  modal.innerHTML = `
    <div style="background:var(--paper-raised,#fff);color:var(--ink,#222);border-radius:12px;max-width:1000px;width:100%;max-height:96vh;overflow:auto;box-shadow:0 10px 40px rgba(0,0,0,.3);display:flex;flex-direction:column;">
      <div style="padding:12px 16px 0;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:4px;">
          <b>Ảnh ${st.idx + 1}/${n}${st.row.linkAnh ? ' ✅' : ''}</b> <span style="color:var(--muted,#777);">· ${escapeHtml(st.row.bai || '')}</span>
          <span style="flex:1;"></span>
          <button class="btn small" onclick="aiAnhClose()">Đóng</button>
        </div>
        <div style="font-size:13px;margin-bottom:4px;">${escapeHtml(st.row.cauHoi || '')}</div>
        ${st.row.hinh && st.row.hinh.moTa ? `<div style="font-size:12px;color:var(--muted,#777);">AI mô tả hình: ${escapeHtml(st.row.hinh.moTa)} · nguồn: ${escapeHtml(st.row.anhAttLabel || '')}</div>` : ''}
        ${st.err ? `<div class="err" style="color:#b00020;margin:6px 0;">${escapeHtml(st.err)}</div>` : ''}
        ${st.logWarn ? `<div style="margin:6px 0;color:#b26a00;font-size:12px;">${escapeHtml(st.logWarn)}</div>` : ''}
        ${st.busy ? `<div style="margin:6px 0;"><i>${escapeHtml(st.busy)}</i> <a href="#" onclick="aiAnhAbortBusy();return false;" style="font-size:12px;">dừng chờ</a></div>` : ''}
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:8px 12px;">
        ${arrow(-1, st.idx <= 0 || !!st.busy)}
        <div style="flex:1;display:flex;gap:14px;flex-wrap:wrap;min-width:0;">
          <div style="flex:1.3;min-width:260px;"><div style="font-size:12px;color:var(--muted,#777);margin-bottom:2px;">Cả trang — <b>kéo khung đỏ</b> để di chuyển · kéo <b>ô vuông ở góc/cạnh</b> để to nhỏ · kéo ra ngoài khung để vẽ khung mới</div><div id="aiAnhPageBox"></div></div>
          <div style="flex:1;min-width:230px;"><div style="font-size:12px;color:var(--muted,#777);margin-bottom:2px;">Ảnh sẽ ghi vào Drive</div><div id="aiAnhCropBox" style="background:#fff;border:1px solid #ccc;min-height:60px;padding:4px;"></div></div>
        </div>
        ${arrow(1, st.idx >= n - 1 || !!st.busy)}
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;padding:0 16px 8px;align-items:center;">
        <label style="font-size:12px;">Trang <input type="number" min="1" max="${st.pages || 99}" value="${st.page}" style="width:52px;" onchange="aiAnhSetPage(this.value)"> / ${st.pages || '?'}</label>
        ${inp(0, 'ymin', st.box[0])}${inp(1, 'xmin', st.box[1])}${inp(2, 'ymax', st.box[2])}${inp(3, 'xmax', st.box[3])}
      </div>
      <div style="position:sticky;bottom:0;background:var(--paper-raised,#fff);border-top:1px solid #ddd;padding:10px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
        ${written
          ? `<span>✅ Đã lưu 1 lần — <a href="${escapeHtml(st.row.linkAnh)}" target="_blank" rel="noopener">mở ảnh</a></span>
             <a href="#" style="font-size:12px;" onclick="aiAnhUnlock();return false;">cắt lại ảnh này</a>
             <a href="#" style="font-size:12px;" onclick="aiAnhRemoveLink();return false;">bỏ link</a>`
          : `<button class="btn" style="font-size:15px;padding:8px 16px;" onclick="aiAnhAccept()" ${(!st.crop || st.busy) ? 'disabled' : ''}>💾 Lưu ảnh này vào Drive</button>
             <span style="font-size:12px;color:var(--muted,#777);">${aiAnhFolderLabel(st.row)} · mỗi ảnh lưu 1 lần, lưu xong nút này tự ẩn.
               <a href="#" onclick="aiAnhPickFolder();return false;">${aiAnhFget(AI_ANH_FOLDERS_KEY, aiAnhSubjOf(st.row.bai)) ? 'đổi thư mục' : 'chọn trước'}</a></span>`}
      </div>
    </div>`;
  const pb = document.getElementById('aiAnhPageBox');
  st.disp = null; st.dispBase = null;
  if (st.pageCanvas && pb){
    const base = document.createElement('canvas');
    const w = Math.min(520, st.pageCanvas.width), sc = w / st.pageCanvas.width;
    base.width = w; base.height = Math.round(st.pageCanvas.height * sc);
    base.getContext('2d').drawImage(st.pageCanvas, 0, 0, base.width, base.height);
    const disp = document.createElement('canvas');
    disp.width = base.width; disp.height = base.height;
    disp.style.cssText = 'max-width:100%;border:1px solid #ccc;';
    st.disp = disp; st.dispBase = base;
    aiAnhPaintPage();
    aiAnhAttachDrag(disp);
    pb.appendChild(disp);
  }
  aiAnhPaintCrop();
}


// Hộp chọn thư mục của Google (z-index ~1202) nằm dưới hộp ảnh (9999) nên bị che mất: hạ hộp ảnh xuống 1000 trong lúc chọn.
let aiAnhPicking = false;
async function aiAnhPickFolderVisible(subj){
  aiAnhPicking = true; aiAnhRender();
  try { return await FOAuth.pickDriveFolder({ title: 'Chọn thư mục lưu ẢNH của ' + subj + ' (chỉ hỏi 1 lần cho ' + subj + ')' }); }
  finally { aiAnhPicking = false; aiAnhRender(); }
}

async function aiAnhPickFolder(){
  const st = aiAnhState;
  try {
    if (!window.FOAuth || !FOAuth.getSession()) throw new Error('Cần đăng nhập Google ở thanh Drive phía trên trước.');
    const sj = aiAnhSubjOf(st && st.row && st.row.bai);
    const f = await aiAnhPickFolderVisible(sj);
    if (f) aiAnhFset(AI_ANH_FOLDERS_KEY, sj, f);
  } catch(e){ if (st) st.err = e.message || String(e); }
  aiAnhRender();
}

function aiAnhHash(s){
  let h = 5381; s = String(s || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).slice(-5);
}
function aiAnhFileName(r){
  const code = String(r.bai || 'cau').replace(/^HK\d+-[A-Z0-9]+-/i, '');
  const slug = (typeof aiSlug === 'function') ? aiSlug(code) : code.replace(/[^A-Za-z0-9._-]+/g, '_');
  return (slug || 'cau') + '_' + aiAnhHash(r.cauHoi) + '.png';
}


// ---------- Lưu KHÔNG ghi đè + nhật ký nối dài ----------
// Quy tắc: mỗi lần lưu tạo file MỚI; trùng tên thì thêm hậu tố giờ, bản cũ giữ nguyên (người kiểm duyệt báo file nào xoá sau).
// Nhật ký: mỗi lần lưu tạo thêm 1 file _lich_su_anh_<giờ>.csv = toàn bộ dòng cũ + 1 dòng mới (file cũ giữ nguyên). Chỉ cần giữ 1–2 file mới nhất.
let aiAnhLogChain = Promise.resolve();
function aiAnhStamp(){
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
async function aiAnhSha(blob){
  const buf = await blob.arrayBuffer();
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function aiAnhUploadNew(folderId, name, blob){
  // 1) Chống trùng theo NỘI DUNG: đã có file cùng mã băm trong thư mục thì dùng lại, không tải lên nữa
  let sha = '';
  try { sha = await aiAnhSha(blob); } catch(e){ console.warn('[ảnh quiz] không tính được mã băm:', e); }
  if (sha){
    try {
      const same = await FOAuth.listDriveFolder(folderId, { sha, max: 1 });
      if (same.length) return { file: { id: same[0].id }, name: same[0].name, dupIds: [], reused: true };
    } catch(e){ console.warn('[ảnh quiz] không kiểm được trùng nội dung:', e && e.message || e); }
  }
  // 2) Trùng TÊN nhưng khác nội dung: không ghi đè, thêm hậu tố giờ
  let dup = [];
  try { dup = await FOAuth.listDriveFolder(folderId, { nameEquals: name, max: 5 }); } catch(e){ console.warn('[ảnh quiz] không kiểm được trùng tên:', e && e.message || e); }
  let finalName = name;
  if (dup.length){ const i = name.lastIndexOf('.'); finalName = (i > 0 ? name.slice(0, i) : name) + '_' + aiAnhStamp() + (i > 0 ? name.slice(i) : ''); }
  const file = await FOAuth.uploadDriveFile(folderId, finalName, blob, sha ? { sha } : null);
  return { file, name: finalName, dupIds: dup.map(d => d.id), reused: false };
}
function aiAnhDupNote(up){ return up.reused ? 'DÙNG LẠI file cũ (cùng nội dung)' : up.dupIds.join(' '); }
const AI_LOG_HEAD = ['Thời gian', 'Loại', 'Mã bài', 'Câu hỏi (đầu)', 'Tên file', 'File ID', 'Link', 'Trang trong đoạn PDF', 'Khung ymin,xmin,ymax,xmax', 'Trùng tên - ID bản cũ', 'Tài khoản'];
function aiAnhCsvCell(v){ v = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v;   // chặn công thức khi mở bằng Excel/Sheets
  return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
// Nhật ký được GOM: mỗi lần lưu chỉ thêm dòng vào hàng chờ (lưu cả trong trình duyệt); hàng chờ được ghi thành MỘT file khi
// bạn bấm Đóng hộp ảnh, sau 30 giây không thao tác, hoặc bấm "ghi ngay". Đóng tab đột ngột thì lần mở sau ghi bù.
const AI_LOGQ_KEY = 'familyos_ai_logq';
let aiAnhLogTimer = null;
function aiAnhLogQ(){ try { return JSON.parse(localStorage.getItem(AI_LOGQ_KEY) || '[]'); } catch(e){ return []; } }
function aiAnhLogQSet(q){ try { localStorage.setItem(AI_LOGQ_KEY, JSON.stringify(q)); } catch(e){} }
function aiAnhLogAppend(folderId, cells){
  const q = aiAnhLogQ(); q.push({ uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), who: aiAnhWho(), folderId, cells }); aiAnhLogQSet(q);
  clearTimeout(aiAnhLogTimer); aiAnhLogTimer = setTimeout(() => { aiAnhLogFlush(); }, 30000);
  return Promise.resolve();
}
function aiAnhLogFlush(){
  clearTimeout(aiAnhLogTimer);
  const job = aiAnhLogChain.then(async () => {
    if (!window.FOAuth || !FOAuth.getSession()) return;      // chưa đăng nhập: giữ hàng chờ, ghi bù lần sau
    const me = aiAnhWho();
    const mine = aiAnhLogQ().filter(it => !it.who || it.who === me);   // chỉ ghi mục của tài khoản đang đăng nhập (thư mục của tài khoản khác sẽ lỗi quyền)
    if (!mine.length) return;
    const byFolder = new Map();
    mine.forEach(it => { if (!byFolder.has(it.folderId)) byFolder.set(it.folderId, []); byFolder.get(it.folderId).push(it); });
    for (const [folderId, items] of byFolder){
      let text = '';
      const prev = await FOAuth.listDriveFolder(folderId, { prop: { key: 'kind', value: 'log' }, newestFirst: true, max: 1 });
      if (prev.length){
        const buf = await FOAuth.downloadDriveFile(prev[0].id);
        text = new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '').replace(/\s+$/, '');
      }
      if (!text) text = AI_LOG_HEAD.map(aiAnhCsvCell).join(',');
      items.forEach(it => { text += '\r\n' + it.cells.map(aiAnhCsvCell).join(','); });
      const blob = new Blob(['\uFEFF' + text + '\r\n'], { type: 'text/csv' });
      await FOAuth.uploadDriveFile(folderId, '_lich_su_anh_' + aiAnhStamp() + '.csv', blob, { kind: 'log' });
      // Gỡ khỏi hàng chờ đúng những mục vừa ghi (đọc lại hàng chờ hiện tại: các mục thêm vào trong lúc đang ghi vẫn còn)
      const done = new Set(items.map(it => it.uid));
      aiAnhLogQSet(aiAnhLogQ().filter(it => !done.has(it.uid)));
    }
  });
  aiAnhLogChain = job.catch(() => {});
  job.catch(e => { console.warn('[ảnh quiz] chưa ghi được nhật ký (còn trong hàng chờ):', e); aiNguonErr = 'Chưa ghi được nhật ký (' + (e.message || e) + ') — giữ trong hàng chờ, sẽ ghi bù.'; aiAnhRefreshBars(); });
  return job;
}
function aiAnhWho(){ try { const s = FOAuth.getSession(); return (s && (s.email || s.user || '')) || ''; } catch(e){ return ''; } }

async function aiAnhAccept(){
  const st = aiAnhState; if (!st || !st.crop || st.busy || aiAnhLocked(st)) return;
  const row = st.row, abort0 = st.abort || 0;
  st.err = ''; st.busy = 'Đang ghi ảnh vào Drive...'; aiAnhRender();
  try {
    if (!window.FOAuth || !FOAuth.getSession()) throw new Error('Phiên Google đã hết hạn hoặc chưa đăng nhập — đăng nhập ở thanh Drive phía trên rồi bấm lại.');
    const subj = aiAnhSubjOf(row.bai);
    let folder = aiAnhFget(AI_ANH_FOLDERS_KEY, subj);
    if (!folder){
      st.busy = 'Đang chờ bạn chọn thư mục trong cửa sổ Google...'; aiAnhRender();
      const f = await aiAnhPickFolderVisible(subj);
      if (!f){ st.busy = ''; if (aiAnhState === st) aiAnhRender(); return; }
      if ((st.abort || 0) !== abort0) return;   // bạn đã bấm 'dừng chờ'
      st.busy = 'Đang ghi ảnh vào Drive...';   // huỷ chọn: chưa lưu gì
      folder = f; aiAnhFset(AI_ANH_FOLDERS_KEY, subj, f);
    }
    const blob = await new Promise(res => st.crop.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Không tạo được file ảnh.');
    const up = await aiAnhUploadNew(folder.id, aiAnhFileName(row), blob);
    const file = up.file;
    await FOAuth.shareAnyoneWithLink(file.id);
    row.linkAnh = `https://drive.google.com/file/d/${file.id}/view`;
    aiSaveToStorage();
    try {
      await aiAnhLogAppend(folder.id, [new Date().toLocaleString('vi-VN'), 'ảnh', row.bai || '', String(row.cauHoi || '').replace(/\s+/g, ' ').slice(0, 60),
        up.name, file.id, row.linkAnh, st.page, st.box.join(','), aiAnhDupNote(up), aiAnhWho()]);
    } catch(le){ console.warn('[ảnh quiz] ảnh đã lưu nhưng chưa ghi được nhật ký:', le); st.logWarn = 'Ảnh đã lưu, nhưng chưa ghi được nhật ký: ' + (le.message || le); }
    st.busy = ''; st.redo = false;
    if (aiAnhState === st) aiAnhRender();   // nút Nhận tự ẩn, hiện "Đã ghi"
    try { aiRenderSessionChat(aiGetCurrentSession()); } catch(e){}
  } catch(e){
    st.busy = ''; st.err = e.message || String(e);
    if (/\b(403|404)\b|not found|không tìm thấy|permission|quyền/i.test(st.err)){
      aiAnhFset(AI_ANH_FOLDERS_KEY, aiAnhSubjOf(row.bai), null);
      st.err += ' — Thư mục đã nhớ không dùng được, bấm Lưu lần nữa để chọn lại.';
    }
    if (aiAnhState === st) aiAnhRender();
  }
}

function aiAnhUnlock(){ const st = aiAnhState; if (!st) return; st.redo = true; aiAnhRender(); }

function aiAnhRemoveLink(){
  const st = aiAnhState; if (!st) return;
  if (!confirm('Bỏ link ảnh khỏi câu này? (File ảnh đã ghi trong Drive vẫn còn, app không tự xoá.)')) return;
  delete st.row.linkAnh;
  st.redo = false;
  aiSaveToStorage();
  aiAnhRender();
  try { aiRenderSessionChat(aiGetCurrentSession()); } catch(e){}
}

// Thanh phía trên bảng câu hỏi: mở trình xem ảnh (bọc hàm vẽ bảng của chat.js, không cần sửa chat.js)
let aiNguonBusy = '';

function aiAnhNguonList(rows){      // các file nguồn khác nhau của lô + đã lưu chưa
  const m = new Map();
  (rows || []).forEach(r => (r && r.nguonPdf || []).forEach(x => { if (!m.has(x.key)) m.set(x.key, { key: x.key, label: x.label, rows: [] }); m.get(x.key).rows.push(r); }));
  return [...m.values()].map(x => ({ ...x, link: (x.rows.find(r => r.nguonLinks && r.nguonLinks[x.key]) || { nguonLinks: {} }).nguonLinks[x.key] || '' }));
}
function aiAnhNguonName(item){
  // Công thức tên: NGUON_<Bài, ví dụ HK1-TO6-C4-B20>_<tên sách> - trang <từ> - <đến>.pdf  (mỗi lô chỉ có 1 Bài nên tên luôn xác định)
  const bais = [...new Set(item.rows.map(r => (typeof aiBaiOf === 'function' ? aiBaiOf(r.bai) : String(r.bai || ''))).filter(Boolean))];
  const code = (bais.length === 1 ? bais[0] : (bais.slice(0, 2).join('+') || 'lo'));
  const lab = String(item.label || 'nguon').replace(/\.pdf/ig, '').replace(/\s*[—–]\s*/g, ' - ').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return ('NGUON_' + code + '_' + lab).slice(0, 120) + '.pdf';
}
function aiAnhB64ToBlob(b64){
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: 'application/pdf' });
}
async function aiAnhSaveSources(){
  if (aiNguonBusy) return;
  const session = aiGetCurrentSession(); if (!session) return;
  const rows = []; session.turns.forEach(t => (t.rows || []).forEach(r => rows.push(r)));
  const todo = aiAnhNguonList(rows).filter(x => !x.link);
  if (!todo.length) return;
  aiNguonErr = ''; aiNguonBusy = 'Đang chuẩn bị...'; aiAnhRefreshBars();
  try {
    if (!window.FOAuth || !FOAuth.getSession()) throw new Error('Phiên Google đã hết hạn hoặc chưa đăng nhập — đăng nhập ở thanh Drive phía trên rồi bấm lại.');
    for (const x of todo){
      const sj = aiAnhSubjOf(x.rows[0] && x.rows[0].bai);
      let nf = aiAnhFget(AI_NGUON_FOLDERS_KEY, sj);
      if (!nf){
        aiNguonBusy = 'Đang chờ bạn chọn thư mục cho ' + sj + ' trong cửa sổ Google...'; aiAnhRefreshBars();
        const f = await FOAuth.pickDriveFolder({ title: 'Chọn thư mục lưu FILE NGUỒN đã cắt của ' + sj + ' (chỉ hỏi 1 lần cho ' + sj + ')' });
        if (!f){ aiNguonBusy = ''; aiAnhRefreshBars(); return; }
        nf = f; aiAnhFset(AI_NGUON_FOLDERS_KEY, sj, f);
      }
      aiNguonBusy = 'Đang ghi: ' + aiAnhNguonName(x); aiAnhRefreshBars();
      if (!(await aiAnhEnsureSource(x.key))) throw new Error('Không còn bản PDF "' + x.label + '" trong trình duyệt (lô soạn trước khi app biết lưu PDF).');
      const up = await aiAnhUploadNew(nf.id, aiAnhNguonName(x), aiAnhB64ToBlob(aiAnhSources[x.key]));
      const file = up.file;
      const url = 'https://drive.google.com/file/d/' + file.id + '/view';   // KHÔNG chia sẻ công khai: sách có bản quyền, chỉ chủ Drive xem
      x.rows.forEach(r => { r.nguonLinks = r.nguonLinks || {}; r.nguonLinks[x.key] = url; });
      aiSaveToStorage();
      try {
        await aiAnhLogAppend(nf.id, [new Date().toLocaleString('vi-VN'), 'nguồn', [...new Set(x.rows.map(r => r.bai).filter(Boolean))].join(' + '), x.label,
          up.name, file.id, url, '', '', aiAnhDupNote(up), aiAnhWho()]);
      } catch(le){ console.warn('[ảnh quiz] file nguồn đã lưu nhưng chưa ghi được nhật ký:', le); aiNguonErr = 'File nguồn đã lưu, nhưng chưa ghi được nhật ký: ' + (le.message || le); }
    }
    aiNguonBusy = '';
    try { aiAnhLogFlush(); } catch(_){}
  } catch(e){
    aiNguonBusy = '';
    const m = e.message || String(e);
    if (/\b(403|404)\b|not found|permission|quyền/i.test(m)){ (todo || []).forEach(x => aiAnhFset(AI_NGUON_FOLDERS_KEY, aiAnhSubjOf(x.rows[0] && x.rows[0].bai), null)); aiNguonErr = m + ' — thư mục đã nhớ không dùng được, bấm Lưu lần nữa để chọn lại.'; }
    else aiNguonErr = m;
  }
  aiAnhRefreshBars();
}
let aiNguonErr = '';
function aiAnhRefreshBars(){ try { aiRenderSessionChat(aiGetCurrentSession()); } catch(e){} }
function aiAnhNguonResetFolder(sj){ aiAnhFset(AI_NGUON_FOLDERS_KEY, sj, null); aiAnhRefreshBars(); }

function aiAnhBarHtml(rows){
  const box = 'margin:6px 0;padding:8px 10px;border:1px dashed var(--line,#bbb);border-radius:8px;font-size:13px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;';
  let html = '';
  const all = (rows || []).filter(r => r && (aiAnhHinhOk(r) || r.linkAnh));
  if (all.length){
    const done = all.filter(r => r.linkAnh).length;
    const first = all.find(r => !r.linkAnh) || all[0];
    html += `<div style="${box}">
    <span>🖼 ${all.length} câu có hình · đã ghi: ${done} · còn lại: ${all.length - done}</span>
    <button class="btn" onclick="aiAnhOpen('${first.anhId}')">🖼 Cắt ảnh — xem từng ảnh</button>
  </div>`;
  }
  const pend = aiAnhLogQ().length;
  if (pend) html += `<div style="${box}"><span>📝 ${pend} dòng nhật ký chờ ghi lên Drive</span><a href="#" onclick="aiAnhLogFlush();return false;" style="font-size:12px;">ghi ngay</a></div>`;
  const src = aiAnhNguonList(rows);
  if (src.length){
    const left = src.filter(x => !x.link);
    const subjs = [...new Set(left.map(x => aiAnhSubjOf(x.rows[0] && x.rows[0].bai)))];
    html += `<div style="${box}">
    <span>📎 File nguồn đã cắt (để duyệt lần 2): ${src.length - left.length}/${src.length} đã lưu Drive</span>
    ${left.length ? `<button class="btn" ${aiNguonBusy ? 'disabled' : ''} onclick="aiAnhSaveSources()">📎 Lưu ${left.length} file nguồn lên Drive</button>
      ${subjs.map(sj => { const f = aiAnhFget(AI_NGUON_FOLDERS_KEY, sj); return f ? `<span style="font-size:12px;">📁 <b>${escapeHtml(sj)}</b> → ${escapeHtml(f.name)} <a href="#" onclick="aiAnhNguonResetFolder('${escapeHtml(sj)}');return false;">đổi</a></span>` : `<span style="font-size:12px;">⚠ <b>${escapeHtml(sj)}</b>: chưa chọn thư mục — bấm Lưu sẽ hỏi (1 lần)</span>`; }).join(' ')}` : '<span>✅ xong</span>'}
    ${src.filter(x => x.link).map(x => `<a href="${x.link}" target="_blank" rel="noopener" style="font-size:12px;">${escapeHtml(x.label)}</a>`).join(' · ')}
    ${aiNguonBusy ? `<i>${escapeHtml(aiNguonBusy)}</i>` : ''}
    ${aiNguonErr ? `<span style="color:#b00020;">${escapeHtml(aiNguonErr)}</span>` : ''}
  </div>`;
  }
  return html;
}
(function(){
  if (typeof aiRenderQuizTable !== 'function' || aiRenderQuizTable.__anhWrapped) return;
  const orig = aiRenderQuizTable;
  const wrapped = function(rows){ return aiAnhBarHtml(rows) + orig(rows); };
  wrapped.__anhWrapped = true;
  aiRenderQuizTable = wrapped;
})();

// Ghi bù nhật ký còn trong hàng chờ từ lần dùng trước (ví dụ đóng tab đột ngột)
setTimeout(() => { try { if (aiAnhLogQ().length && window.FOAuth && FOAuth.getSession && FOAuth.getSession()) aiAnhLogFlush(); } catch(e){} }, 8000);
