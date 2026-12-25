// [module] core/shell.js — Khung chung: dựng tab cấp cao theo EXTRA_TABS_BY_NHA (renderMainTabs, selectMainTab).
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 5015–5039. Không đổi nội dung.
// ============================================================
// TAB CẤP CAO NHẤT — dựng theo cấu hình EXTRA_TABS_BY_NHA
// ============================================================
function renderMainTabs(){
  const extraTabs = EXTRA_TABS_BY_NHA[currentNha] || [];
  let allTabs = [TAB_KETQUA, ...extraTabs];

  // Chế độ "chỉ một tab" (?only=assistant): dùng khi nhảy từ màn quiz của con sang Trợ lý AI — ẩn thanh tab, chọn con, nút báo lỗi
  const only = new URLSearchParams(window.location.search).get('only');
  const onlyTab = only ? allTabs.find(t => t.key === only) : null;
  if (onlyTab){
    allTabs = [onlyTab];
    const hide = e => { if (e) e.style.display = 'none'; };
    hide(document.getElementById('mainTabs')); hide(document.getElementById('kidpicker')); hide(document.querySelector('.top .btn.danger'));
  }

  const el = document.getElementById('mainTabs');
  el.innerHTML = allTabs.map((t, i) =>
    `<button class="main-tab ${i===0?'active':''}" onclick="selectMainTab('${t.key}')">${t.icon} ${t.label}</button>`
  ).join('');

  selectMainTab(allTabs[0].key);
}

function selectMainTab(key){
  document.querySelectorAll('.main-tab').forEach(b => {
    b.classList.toggle('active', b.textContent.trim().includes(
      (EXTRA_TABS_BY_NHA[currentNha] || []).concat([TAB_KETQUA]).find(t => t.key === key)?.label || ''
    ));
  });
  document.querySelectorAll('.main-panel').forEach(p => p.classList.remove('active'));
  const panel = document.getElementById('panel-' + key);
  if (panel) panel.classList.add('active');
}
