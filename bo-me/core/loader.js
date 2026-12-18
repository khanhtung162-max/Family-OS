// [module] core/loader.js — Bộ nạp module. Đọc bo-me/modules.js rồi nạp giao diện (html), css, js của từng module.
// Vì sao nạp bằng fetch + cache:'no-cache': trình duyệt luôn hỏi lại GitHub Pages xem file có đổi không
// (trả 304 nếu chưa đổi, rất nhẹ) => sửa file nào là trang nhận bản mới ngay, KHÔNG cần đánh số ?v= hay sửa bo-me.html.
(function(){
  const BASE = 'bo-me/';
  const loadingEl = document.getElementById('loading');
  const showError = (msg) => {
    if (loadingEl){ loadingEl.style.display = ''; loadingEl.style.color = 'var(--danger)'; loadingEl.textContent = msg; }
    console.error(msg);
  };
  const fetchText = async (path) => {
    const r = await fetch(BASE + path, { cache: 'no-cache' });
    if (!r.ok) throw new Error('không tải được ' + BASE + path + ' (HTTP ' + r.status + ')');
    return r.text();
  };
  // Chạy mã như một <script> thường: khai báo ở cấp cao nhất thành biến toàn cục, y như thẻ <script src>.
  const runScript = (code, name) => {
    const s = document.createElement('script');
    s.textContent = code + '\n//# sourceURL=' + BASE + name;
    document.head.appendChild(s);
    s.remove();
  };

  (async function main(){
    try {
      // 1) Danh sách module
      runScript(await fetchText('modules.js'), 'modules.js');

      // 2) Tải song song mọi file (nhanh), nhưng sẽ chạy tuần tự đúng thứ tự khai báo
      const jobs = [];   // {kind, mod, file, p}
      const add = (kind, mod, file) => jobs.push({ kind, mod, file, path: mod.dir + '/' + file, p: fetchText(mod.dir + '/' + file) });
      BO_ME_MODULES.forEach(m => {
        (m.css || []).forEach(f => add('css', m, f));
        if (m.html) add('html', m, m.html);
        (m.js || []).forEach(f => add('js', m, f));
      });
      const bootJob = { path: BO_ME_BOOT, p: fetchText(BO_ME_BOOT) };
      const texts = await Promise.all(jobs.map(j => j.p));
      const bootCode = await bootJob.p;

      // 3) Giao diện + css
      const app = document.getElementById('app');
      jobs.forEach((j, i) => {
        if (j.kind === 'css'){
          const st = document.createElement('style'); st.setAttribute('data-module', j.mod.id + '/' + j.file); st.textContent = texts[i];
          document.head.appendChild(st);
        }
      });
      jobs.forEach((j, i) => { if (j.kind === 'html') app.insertAdjacentHTML('beforeend', texts[i]); });

      // 4) Nhiều file cũ đăng ký document.addEventListener('DOMContentLoaded', ...). Vì module nạp sau khi trang đã
      //    "load xong", sự kiện đó không còn xảy ra nữa => gom các hàm đó lại và gọi sau khi mọi module đã nạp.
      const pending = [];
      const origAdd = document.addEventListener;
      document.addEventListener = function(type, fn, opts){
        if (type === 'DOMContentLoaded' && typeof fn === 'function') { pending.push(fn); return; }
        return origAdd.call(document, type, fn, opts);
      };
      try {
        jobs.forEach((j, i) => { if (j.kind === 'js') { try { runScript(texts[i], j.path); } catch (e) { console.error(j.path, e); } } });
        runScript(bootCode, BO_ME_BOOT);
      } finally {
        delete document.addEventListener;   // trả lại hàm gốc của trình duyệt
      }
      pending.forEach(fn => { try { fn.call(document, new Event('DOMContentLoaded')); } catch (e) { console.error('DOMContentLoaded handler', e); } });
    } catch (e) {
      showError('Không tải được giao diện: ' + e.message + ' — thử tải lại trang (Ctrl+Shift+R).');
    }
  })();
})();
