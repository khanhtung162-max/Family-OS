// [module] hoc/hoc.js — Học của con (tab Kết quả học tập): chọn con, lọc quiz, cảnh báo, tổng quan, kỹ năng theo Level, cảm xúc, sáng tạo, hành vi, bài đã học gần đây, báo lỗi.
// [module] Tách nguyên văn từ bo-me.html (commit 4a9adbb, 10/12/2026), dòng 5040–5669. Không đổi nội dung.

function renderKidPicker(kids){
  const el = document.getElementById('kidpicker');
  el.innerHTML = kids.map(k =>
    `<div class="kidpill ${k===currentKid?'active':''}" onclick="selectKid('${k}')">${k}</div>`
  ).join('');
}
function selectKid(k){ currentKid = k; renderKidPicker([...new Set(PROGRESS.map(r=>r["Tên con"]))]); renderAll(); }

function buildMarkedTimeMap(rows){
  const map = {};
  rows.filter(r => r["Trạng thái"] === "Đã học").forEach(r => {
    const t = parseVNDate(r["Ngày giờ"]);
    if (isNaN(t)) return;
    if (!map[r["Mã bài"]] || t > map[r["Mã bài"]]) map[r["Mã bài"]] = t;
  });
  return map;
}

// Chỉ giữ lại các dòng "Trả lời câu hỏi" xảy ra SAU lần bấm "Đã học" gần nhất của đúng mã bài đó
// — loại bỏ kết quả từ lúc con thử nghiệm/mò mẫm trước khi học thật
function filterQuizByMarkedTime(rows){
  const markMap = buildMarkedTimeMap(rows);
  return rows.filter(r => {
    if (r["Trạng thái"] !== "Trả lời câu hỏi") return true;
    const markTime = markMap[r["Mã bài"]];
    if (!markTime) return false;
    const t = parseVNDate(r["Ngày giờ"]);
    if (isNaN(t)) return false;
    return t >= markTime;
  });
}

function renderAll(){
  const rows = PROGRESS.filter(r => r["Tên con"] === currentKid);
  const qualifiedRows = filterQuizByMarkedTime(rows);
  renderWarnings(rows);
  renderOverview(rows);
  renderSubjectTabsAndSkills(qualifiedRows);
  renderMood(rows);
  renderCreative(qualifiedRows);
  renderBehavior(qualifiedRows);
  renderRecentLog(rows);
  renderBaoLoi();
}

// ============================================================
// 0. CẢNH BÁO BẤT THƯỜNG — 4 quy tắc, tự quét mỗi lần mở trang
// ============================================================
function renderWarnings(rows){
  const warnings = [
    ...detectSkippedLessons(rows),
    ...detectNoStudyDays(rows),
    ...detectRepeatedToggle(rows),
    ...detectBulkMarking(rows),
    ...detectSkippedQuiz(rows)
  ];

  const el = document.getElementById('warnings-block');
  if (!warnings.length){ el.innerHTML = ''; return; }

  el.innerHTML = `
    <div class="warn-summary" onclick="this.classList.toggle('open'); document.getElementById('warn-detail').classList.toggle('open');">
      <span>⚠️ ${warnings.length} cảnh báo bất thường cần xem</span>
      <span class="caret">▸</span>
    </div>
    <div class="warn-list" id="warn-detail">
      ${warnings.map(w => `
        <div class="warn-card">
          <b>${w.label}</b>
          ${w.text}
        </div>
      `).join('')}
    </div>
  `;
}

// Quy tắc 1: học nhảy cóc — mã bài "Đã học" mà bài liền trước (cùng Subject, theo đúng thứ tự Lessons) chưa từng học
function detectSkippedLessons(rows){
  const latestStatus = {};
  rows
    .filter(r => r["Trạng thái"] === "Đã học" || r["Trạng thái"] === "Bỏ đánh dấu")
    .sort((a,b) => parseVNDate(a["Ngày giờ"]) - parseVNDate(b["Ngày giờ"]))
    .forEach(r => { latestStatus[r["Mã bài"]] = r["Trạng thái"]; });

  const bySubject = {};
  LESSONS.forEach(l => {
    if (!l["Lesson name"] || l["Lesson name"] === "Mục lục") return;
    const subj = l["Subject"];
    if (!bySubject[subj]) bySubject[subj] = [];
    bySubject[subj].push(l["Lesson code"]);
  });

  const out = [];
  Object.values(bySubject).forEach(codes => {
    for (let i = 1; i < codes.length; i++){
      const cur = codes[i], prev = codes[i-1];
      if (latestStatus[cur] === "Đã học" && latestStatus[prev] !== "Đã học"){
        out.push({
          label: "Học nhảy cóc",
          text: `Đã đánh dấu "${cur}" nhưng chưa học "${prev}" trước đó.`
        });
      }
    }
  });
  return out;
}

// Quy tắc 2: >3 ngày liên tiếp không học — tính RIÊNG theo từng môn
function detectNoStudyDays(rows){
  const subjects = [...new Set(LESSONS.map(l => l["Subject"]).filter(Boolean))];
  const out = [];
  const today = new Date();

  subjects.forEach(subj => {
    const codesInSubj = new Set(LESSONS.filter(l => l["Subject"] === subj).map(l => l["Lesson code"]));
    const activityDates = rows
      .filter(r => codesInSubj.has(r["Mã bài"]) && (r["Trạng thái"] === "Đã học" || r["Trạng thái"] === "Trả lời câu hỏi"))
      .map(r => parseVNDate(r["Ngày giờ"]))
      .filter(d => !isNaN(d));

    if (!activityDates.length) return; // chưa từng học môn này — không phải "ngừng học"

    const lastDate = new Date(Math.max(...activityDates));
    const daysSince = Math.floor((today - lastDate) / 86400000);
    if (daysSince > 3){
      out.push({
        label: "Nhiều ngày không học",
        text: `Chưa học môn ${subj} đã ${daysSince} ngày (lần gần nhất: ${lastDate.toLocaleDateString('vi-VN')}).`
      });
    }
  });
  return out;
}

// Quy tắc 3: ≥3 lần đổi trạng thái (Đã học ⇄ Bỏ đánh dấu) cùng 1 mã bài trong 1 giờ
function detectRepeatedToggle(rows){
  const byLesson = {};
  rows
    .filter(r => r["Trạng thái"] === "Đã học" || r["Trạng thái"] === "Bỏ đánh dấu")
    .forEach(r => {
      const t = parseVNDate(r["Ngày giờ"]);
      if (isNaN(t)) return;
      if (!byLesson[r["Mã bài"]]) byLesson[r["Mã bài"]] = [];
      byLesson[r["Mã bài"]].push(t);
    });

  const out = [];
  Object.keys(byLesson).forEach(maBai => {
    const times = byLesson[maBai].sort((a,b) => a - b);
    for (let i = 0; i + 2 < times.length; i++){
      const spanHours = (times[i+2] - times[i]) / 3600000;
      if (spanHours <= 1){
        out.push({
          label: "Thao tác lặp lại",
          text: `Bài "${maBai}" bị đổi trạng thái liên tục nhiều lần trong vòng 1 giờ.`
        });
        break; // 1 cảnh báo/mã bài là đủ, không lặp lại nhiều dòng cho cùng 1 bài
      }
    }
  });
  return out;
}

// Quy tắc 4: >3 mã bài khác nhau được đánh dấu "Đã học" trong vòng 1 giờ
function detectBulkMarking(rows){
  const marks = rows
    .filter(r => r["Trạng thái"] === "Đã học")
    .map(r => ({ maBai: r["Mã bài"], t: parseVNDate(r["Ngày giờ"]) }))
    .filter(r => !isNaN(r.t))
    .sort((a,b) => a.t - b.t);

  for (let i = 0; i < marks.length; i++){
    const windowEnd = new Date(marks[i].t.getTime() + 3600000);
    const distinctInWindow = new Set(
      marks.filter(m => m.t >= marks[i].t && m.t <= windowEnd).map(m => m.maBai)
    );
    if (distinctInWindow.size > 3){
      return [{
        label: "Đánh dấu hàng loạt",
        text: `${distinctInWindow.size} bài khác nhau được đánh dấu "Đã học" chỉ trong vòng 1 giờ (bắt đầu từ ${marks[i].t.toLocaleString('vi-VN')}).`
      }];
    }
  }
  return [];
}

// Quy tắc 5: đã đánh dấu "Đã học" (trạng thái gần nhất) nhưng chưa từng làm quiz, sau >3 ngày
function detectSkippedQuiz(rows){
  // trạng thái gần nhất mỗi mã bài (giống logic quy tắc 1)
  const statusRows = rows
    .filter(r => r["Trạng thái"] === "Đã học" || r["Trạng thái"] === "Bỏ đánh dấu")
    .map(r => ({ maBai: r["Mã bài"], trangThai: r["Trạng thái"], t: parseVNDate(r["Ngày giờ"]) }))
    .filter(r => !isNaN(r.t))
    .sort((a,b) => a.t - b.t);

  const latestByLesson = {};
  statusRows.forEach(r => { latestByLesson[r.maBai] = r; });

  const quizzedLessons = new Set(
    rows.filter(r => r["Trạng thái"] === "Trả lời câu hỏi").map(r => r["Mã bài"])
  );

  const now = new Date();
  const out = [];
  Object.values(latestByLesson).forEach(r => {
    if (r.trangThai !== "Đã học") return;
    if (quizzedLessons.has(r.maBai)) return;
    const daysSince = (now - r.t) / 86400000;
    if (daysSince > 3){
      out.push({
        label: "Chưa làm quiz",
        text: `Đã đánh dấu "${r.maBai}" là đã học từ ${Math.floor(daysSince)} ngày trước, nhưng chưa làm quiz nào cho bài này.`
      });
    }
  });
  return out;
}

// ============================================================
// 1. TỔNG QUAN
// ============================================================
function renderOverview(rows){
  const learned = new Set(rows.filter(r => r["Trạng thái"] === "Đã học").map(r => r["Mã bài"]));
  const dates = rows.map(r => parseVNDate(r["Ngày giờ"])).filter(d => !isNaN(d));
  const lastDate = dates.length ? new Date(Math.max(...dates)) : null;

  const daysSince = lastDate ? Math.floor((new Date() - lastDate) / 86400000) : null;
  const warn = daysSince !== null && daysSince >= 3;

  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const answered7d = rows.filter(r => r["Dạng"] && parseVNDate(r["Ngày giờ"]) >= weekAgo).length;

  const streak = computeStreak(rows);

  document.getElementById('overview').innerHTML = `
    <div class="ov-card">
      <div class="label">Bài đã đánh dấu "Đã học"</div>
      <div class="value">${learned.size}</div>
      <div class="sub">Tính theo mã bài duy nhất</div>
    </div>
    <div class="ov-card ${warn?'warn':''}">
      <div class="label">Học gần nhất</div>
      <div class="value">${lastDate ? formatRelativeDay(lastDate) : 'Chưa có dữ liệu'}</div>
      <div class="sub">${lastDate ? lastDate.toLocaleString('vi-VN') : ''}</div>
    </div>
    <div class="ov-card">
      <div class="label">Câu đã trả lời (7 ngày)</div>
      <div class="value">${answered7d}</div>
      <div class="sub">${answered7d < 15 ? 'Còn ít, các số bên dưới có thể chưa ổn định' : 'Đủ để đọc xu hướng tuần này'}</div>
    </div>
    <div class="ov-card">
      <div class="label">Chuỗi ngày học liên tục</div>
      <div class="value">🔥 ${streak}</div>
      <div class="sub">${streak === 0 ? 'Chưa có chuỗi ngày nào' : 'Khác với "học gần nhất" — đo độ đều đặn'}</div>
    </div>
  `;
}
function computeStreak(rows){
  const days = new Set(
    rows
      .filter(r => r["Trạng thái"] === "Đã học" || r["Trạng thái"] === "Trả lời câu hỏi")
      .map(r => parseVNDate(r["Ngày giờ"]))
      .filter(d => !isNaN(d))
      .map(toDateKey)
  );
  let streak = 0;
  let cursor = new Date();
  if (!days.has(toDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(toDateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
function formatRelativeDay(d){
  const days = Math.floor((new Date() - d) / 86400000);
  if (days === 0) return "Hôm nay";
  if (days === 1) return "Hôm qua";
  return days + " ngày trước";
}

// ============================================================
// 2. SKILL BREAKDOWN theo môn, Level 1/2/3 (chỉ tính Dạng=Cơ bản, có Level)
// ============================================================
function renderSubjectTabsAndSkills(rows){
  const subjects = [...new Set(rows.map(r => subjectOf(r["Mã bài"])).filter(s => s !== "Khác"))];
  if (!subjects.length){ subjects.push("Toán"); }
  if (!currentSubject || !subjects.includes(currentSubject)) currentSubject = subjects[0];

  document.getElementById('subject-tabs').innerHTML = subjects.map(s =>
    `<div class="subj-tab ${s===currentSubject?'active':''}" onclick="selectSubject('${s}', event)">${s}</div>`
  ).join('');

  renderSkillTable(rows, currentSubject);
}
function selectSubject(s){ currentSubject = s; renderAll(); }

function renderSkillTable(rows, subject){
  const cb = rows.filter(r =>
    r["Dạng"] === "Cơ bản" && r["Skill/Năng lực"] && r["Level"] &&
    subjectOf(r["Mã bài"]) === subject
  );

  if (!cb.length){
    document.getElementById('skill-table').innerHTML =
      `<div class="empty-note">Chưa có đủ dữ liệu quiz Cơ bản cho môn ${subject} của con này.</div>`;
    return;
  }

  // Layer 2 (Skill cụ thể) — như cũ
  const bySkill = {};
  cb.forEach(r => {
    const sk = r["Skill/Năng lực"];
    const lv = r["Level"];
    if (!bySkill[sk]) bySkill[sk] = {1:{d:0,t:0},2:{d:0,t:0},3:{d:0,t:0}};
    if (!bySkill[sk][lv]) return;
    bySkill[sk][lv].t++;
    if (r["Đúng/Sai"] === "Đúng") bySkill[sk][lv].d++;
  });

  // Tra cứu Layer 1 cho từng Skill (Layer 2), từ tab Skills — cột "Layer 1" do phụ huynh tự điền
  const skillToLayer1 = {};
  SKILLS.forEach(s => {
    if (s["Skill"] && s["Layer 1"] && !skillToLayer1[s["Skill"]]) {
      skillToLayer1[s["Skill"]] = s["Layer 1"];
    }
  });

  // Gom Layer 2 vào đúng nhóm Layer 1 (giữ thứ tự xuất hiện đầu tiên)
  const layer1Order = [];
  const byLayer1 = {};
  Object.keys(bySkill).forEach(sk => {
    const l1 = skillToLayer1[sk] || sk; // chưa map thì tự thành nhóm riêng mang tên chính nó
    if (!byLayer1[l1]) { byLayer1[l1] = []; layer1Order.push(l1); }
    byLayer1[l1].push(sk);
  });

  let html = `<div class="skill-row head">
    <div>Skill</div><div>Lv1 · Nhận biết</div><div>Lv2 · Hiểu &amp; áp dụng</div><div>Lv3 · Chuyển hoá</div><div></div>
  </div>`;

  layer1Order.forEach((l1, gi) => {
    const childSkills = byLayer1[l1];
    const groupId = `l2grp-${subject}-${gi}`.replace(/\s+/g, '_');

    // Cộng gộp d/t theo từng Level cho cả nhóm Layer 1
    const agg = {1:{d:0,t:0},2:{d:0,t:0},3:{d:0,t:0}};
    childSkills.forEach(sk => {
      [1,2,3].forEach(l => { agg[l].d += bySkill[sk][l].d; agg[l].t += bySkill[sk][l].t; });
    });

    if (childSkills.length === 1) {
      // Chỉ có 1 Skill con — không cần xổ xuống, hiện thẳng luôn
      html += `<div class="skill-row">
        <div class="skill-name">${childSkills[0]}</div>
        ${[1,2,3].map(l => lvCell(agg[l])).join('')}
        <div></div>
      </div>`;
      return;
    }

    html += `<div class="skill-row l1" onclick="document.getElementById('${groupId}').classList.toggle('open'); this.classList.toggle('open');">
      <div class="skill-name"><span class="caret">▸</span>${l1}</div>
      ${[1,2,3].map(l => lvCell(agg[l])).join('')}
      <div></div>
    </div>
    <div class="l2-wrap" id="${groupId}">
      ${childSkills.map(sk => `
        <div class="skill-row l2">
          <div class="skill-name">${sk}</div>
          ${[1,2,3].map(l => lvCell(bySkill[sk][l])).join('')}
          <div></div>
        </div>`).join('')}
    </div>`;
  });

  document.getElementById('skill-table').innerHTML = html;
}
function lvCell(v){
  if (!v || v.t === 0) return `<div class="lvl-cell"><div class="bar-track"></div><span class="lvl-pct">— chưa có</span></div>`;
  const pct = Math.round((v.d / v.t) * 100);
  return `<div class="lvl-cell">
    <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
    <span class="lvl-pct">${pct}% (${v.d}/${v.t})</span>
  </div>`;
}

// ============================================================
// 3. CẢM XÚC — 7 ngày gần nhất
// ============================================================
function renderMood(rows){
  const moods = rows.filter(r => r["Trạng thái"] === "Mood" && r["Mood"]);

  const days = [];
  for (let i = 6; i >= 0; i--){
    const d = new Date(); d.setDate(d.getDate() - i);
    days.push({ key: toDateKey(d), dow: ["CN","T2","T3","T4","T5","T6","T7"][d.getDay()] });
  }

  const fixedSubjects = ['Toán', 'Ngữ văn', 'Tiếng Anh'];
  // Lấy môn "thêm" từ ĐÚNG dữ liệu Progress của con đang xem — không lấy từ toàn bộ Lessons (tránh lẫn Lớp 4/Lớp 6)
  const subjectsInData = [...new Set(rows.map(r => subjectOf(r["Mã bài"])).filter(s => s !== 'Khác'))];
  const extraSubjects = subjectsInData.filter(s => !fixedSubjects.includes(s));
  const subjectsToShow = [...fixedSubjects, ...extraSubjects];

  const worstOrder = ['😣', '😕', '🙂', '😄']; // đầu mảng = xấu nhất, ưu tiên hiện trước nếu trong ngày có nhiều mood

  function worstMoodFor(subject, dayKey){
    const matches = moods.filter(m =>
      subjectOf(m["Mã bài"]) === subject && toDateKey(parseVNDate(m["Ngày giờ"])) === dayKey
    );
    if (!matches.length) return null;
    for (const emo of worstOrder){
      if (matches.some(m => m["Mood"] === emo)) return emo;
    }
    return matches[matches.length - 1]["Mood"];
  }

  const headRow = `<div class="mood-grid-row head">
    <div class="mood-grid-label"></div>
    ${days.map(d => `<div class="mood-grid-cell">${d.dow}</div>`).join('')}
  </div>`;

  let hardCount = 0;
  const bodyRows = subjectsToShow.map((subj, idx) => {
    const cells = days.map(d => {
      const emo = worstMoodFor(subj, d.key);
      if (emo === '😣' || emo === '😕') hardCount++;
      return `<div class="mood-grid-cell ${emo ? '' : 'none'}">${emo || '–'}</div>`;
    }).join('');
    const rowClass = idx >= 3 ? 'extra-row' : '';
    return `<div class="mood-grid-row ${rowClass}"><div class="mood-grid-label">${subj}</div>${cells}</div>`;
  }).join('');

  const moreBtn = extraSubjects.length
    ? `<button class="mood-more-btn" onclick="this.parentElement.querySelectorAll('.extra-row').forEach(r=>r.classList.toggle('show')); this.textContent = this.textContent.includes('▾') ? this.textContent.replace('Xem thêm','Thu gọn').replace('▾','▴') : 'Xem thêm ${extraSubjects.length} môn ▾';">Xem thêm ${extraSubjects.length} môn ▾</button>`
    : '';

  let flag = '';
  if (hardCount >= 2){
    flag = `<div class="mood-flag">Có ${hardCount} lượt con chọn biểu tượng "khó/mệt" trong tuần qua — đáng để hỏi han con xem đang vướng ở đâu.</div>`;
  }

  document.getElementById('mood-card').innerHTML = `
    <div class="mood-grid">${headRow}${bodyRows}</div>
    ${moreBtn}
    ${flag}
  `;
}

// ============================================================
// 4. SÁNG TẠO — % đúng Level 3, ngưỡng tối thiểu 20 câu, theo tháng
// ============================================================
function renderCreative(rows){
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lv3 = rows.filter(r => r["Level"] === "3" && parseVNDate(r["Ngày giờ"]) >= monthStart);

  if (lv3.length < 20){
    document.getElementById('creative-block').innerHTML = `
      <div class="creative-locked">
        Chưa đủ dữ liệu để hiển thị — con mới làm <b>${lv3.length}/20</b> câu Level 3 cần thiết trong tháng này.
        Chỉ số sẽ xuất hiện khi đạt đủ ngưỡng.
      </div>`;
    return;
  }

  const correct = lv3.filter(r => r["Đúng/Sai"] === "Đúng").length;
  const pct = Math.round((correct / lv3.length) * 100);

  document.getElementById('creative-block').innerHTML = `
    <div class="creative-card">
      <div class="creative-ring" style="background:conic-gradient(var(--gold) 0% ${pct}%, #e9dcb8 ${pct}% 100%);">
        <span>${pct}%</span>
      </div>
      <div class="creative-text">
        <h3>Dựa trên ${lv3.length} câu Level 3 trong tháng này</h3>
        <p>Đúng ${correct}/${lv3.length} câu — đây là proxy tạm thời, xem theo xu hướng tháng qua tháng, không phải điểm đánh giá tuyệt đối.</p>
      </div>
    </div>`;
}

// ============================================================
// 5. HÀNH VI — tỷ lệ xem giải thích + câu sai gần đây
// ============================================================
function renderBehavior(rows){
  const wrongRows = rows.filter(r => r["Đúng/Sai"] === "Sai");
  const wrongCount = wrongRows.length;
  const explainedCount = wrongRows.filter(r => r["Xem giải thích"] === "Có").length;

  if (wrongCount === 0){
    document.getElementById('explain-rate').innerHTML = `
      <div class="big">—</div>
      <div class="lbl">Chưa có câu sai nào để đối chiếu</div>`;
  } else {
    const rate = Math.round((explainedCount / wrongCount) * 100);
    document.getElementById('explain-rate').innerHTML = `
      <div class="big">${rate}%</div>
      <div class="lbl">bấm "Xem giải thích" sau khi trả lời sai (${explainedCount}/${wrongCount} câu)</div>`;
  }

  const wrong = rows.filter(r => r["Đúng/Sai"] === "Sai")
    .sort((a,b) => parseVNDate(b["Ngày giờ"]) - parseVNDate(a["Ngày giờ"]))
    .slice(0, 6);

  if (!wrong.length){
    document.getElementById('recent-wrong').innerHTML = `<div class="lbl">Sai gần đây</div><div class="empty-note">Chưa có câu nào ghi nhận sai.</div>`;
    return;
  }

  document.getElementById('recent-wrong').innerHTML = `
    <div class="lbl">Sai gần đây</div>
    ${wrong.map(r => `
      <div class="wrong-item">
        <span>${r["Skill/Năng lực"] || r["Mã bài"]}</span>
        <span class="code">${r["Mã bài"]}</span>
      </div>`).join('')}
  `;
}

// ============================================================
// 6. BÀI ĐÃ HỌC GẦN ĐÂY — hoàn tác trong 24h
// ============================================================
function renderRecentLog(rows){
  const learned = rows.filter(r => r["Trạng thái"] === "Đã học")
    .sort((a,b) => parseVNDate(b["Ngày giờ"]) - parseVNDate(a["Ngày giờ"]))
    .slice(0, 8);

  if (!learned.length){
    document.getElementById('recent-log').innerHTML = `<div class="empty-note">Chưa có dữ liệu.</div>`;
    return;
  }

  document.getElementById('recent-log').innerHTML = learned.map(r => {
    const t = parseVNDate(r["Ngày giờ"]);
    return `<div class="log-item">
      <div>
        <div>${r["Mã bài"]}</div>
        <div class="time">${t.toLocaleString('vi-VN')}</div>
      </div>
      <button class="btn small danger" onclick="undoEntry('${r["Tên con"]}','${r["Mã bài"]}','${r["Ngày giờ"]}', this)">Xoá</button>
    </div>`;
  }).join('');
}

async function undoEntry(tenCon, maBai, ngayGio, btnEl){
  btnEl.disabled = true; btnEl.textContent = "Đang xoá...";
  try {
    const res = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({ action: "undo", nha: currentNha, tenCon, maBai, ngayGio })
    });
    const data = await res.json();
    if (data.success){
      loadAll(); // tải lại toàn bộ để phản ánh đúng dữ liệu mới
    } else {
      alert(data.error === 'qua_han' ? data.message : "Không xoá được — thử lại hoặc dùng Báo lỗi.");
      btnEl.disabled = false; btnEl.textContent = "Xoá (bấm nhầm)";
    }
  } catch(err){
    alert("Lỗi kết nối: " + err.message);
    btnEl.disabled = false; btnEl.textContent = "Xoá (bấm nhầm)";
  }
}

// ============================================================
// 7. BÁO LỖI
// ============================================================
function renderBaoLoi(){
  const mine = BAOLOI.filter(r => r["Tên con"] === currentKid);
  if (!mine.length){
    document.getElementById('baoloi-list').innerHTML = `<div class="empty-note">Chưa có báo lỗi nào.</div>`;
    return;
  }
  document.getElementById('baoloi-list').innerHTML = mine
    .sort((a,b) => parseVNDate(b["Ngày giờ"]) - parseVNDate(a["Ngày giờ"]))
    .map(r => `
      <div class="baoloi-item">
        <div>${r["Mô tả"]} <span class="badge ${r["Trạng thái"]==='Đã xử lý'?'done':''}">${r["Trạng thái"] || "Chưa xử lý"}</span></div>
        <div class="meta">${r["Loại lỗi"]} · ${r["Mã bài liên quan"]} · ${r["Ngày giờ"]}</div>
      </div>`).join('');
}

// Báo lỗi từ Bố/Mẹ — dùng chung cho MỌI tab (Kết quả học tập / Trading / Thu chi / tab tương lai),
// không bắt buộc gắn với 1 con cụ thể vì lỗi có thể phát sinh ở chức năng riêng của Nhà (VD Trading).
async function openReportForm(){
  const extraTabs = EXTRA_TABS_BY_NHA[currentNha] || [];
  const allTabs = [TAB_KETQUA, ...extraTabs];

  let khuVuc = TAB_KETQUA.label;
  if (allTabs.length > 1){
    const list = allTabs.map((t, i) => `${i+1}. ${t.label}`).join('\n');
    const pick = prompt(`Lỗi thuộc khu vực nào?\n${list}\n\nNhập số:`, "1");
    const idx = parseInt(pick, 10) - 1;
    khuVuc = allTabs[idx] ? allTabs[idx].label : TAB_KETQUA.label;
  }

  const loaiLoi = prompt("Loại lỗi (VD: nhảy bài, sai điểm, lỗi hiển thị, khác):");
  if (!loaiLoi) return;

  let tenCon = "";
  if (khuVuc === TAB_KETQUA.label){
    tenCon = prompt(`Báo lỗi cho con nào? (để trống nếu không liên quan riêng 1 con)`, currentKid || "") || "";
  }

  const maBai = khuVuc === TAB_KETQUA.label
    ? (prompt("Mã bài liên quan (nếu có, để trống nếu không rõ):") || "")
    : "";

  const moTa = prompt("Mô tả chi tiết:");
  if (!moTa) return;

  try {
    await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "baoLoi", nha: currentNha,
        tenCon, maBai, loaiLoi,
        moTa: `[${khuVuc}] ${moTa}`,
        nguoiBao: currentVaiTro || "Bố/Mẹ"
      })
    });
    alert("Đã ghi lại báo lỗi.");
    loadAll();
  } catch(err){
    alert("Lỗi kết nối: " + err.message);
  }
}

