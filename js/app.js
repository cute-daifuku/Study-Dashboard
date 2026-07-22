const CATEGORIES = [
  {key:'公法系', part:'第一部', subjects:['憲法','行政法']},
  {key:'刑事系', part:'第二部', subjects:['刑法','刑事訴訟法']},
  {key:'民事系', part:'第三部', subjects:['民法','会社法','民訴法']},
];
const ALL_SUBJECTS = CATEGORIES.flatMap(c=>c.subjects);
const TIME_SLOTS = ['朝','通勤中','昼','帰宅中','夜'];
const SLOT_COLOR = {'朝':'var(--indigo)','通勤中':'var(--indigo-soft)','昼':'var(--moss)','帰宅中':'var(--gold)','夜':'var(--vermillion)'};
const DAILY_GOAL = 3;

function zeroSlots(){ const o={}; TIME_SLOTS.forEach(s=>o[s]=0); return o; }

function defaultData(){
  const subjects = {};
  CATEGORIES.forEach(c=>c.subjects.forEach(s=>{
    subjects[s] = {category:c.key, tanto:{maru:0,sankaku:0,batsu:0}, kiso:{lap1:0, lap2:0}};
  }));
  return {subjects, logs:[], reviewList:[], completedTasks:{}};
}

let data = null;
let view = 'dashboard'; // 'dashboard' | 'stats' | 'calendar'
let activeChips = new Set();
let draftSlots = zeroSlots();
let currentUser = null;
let authMode = 'signin'; // 'signin' | 'signup'
const today = new Date();
let calYear = today.getFullYear();
let calMonth = today.getMonth(); // 0-11

async function loadData(){
  const { data: row, error } = await supabaseClient
    .from('study_data')
    .select('data')
    .eq('user_id', currentUser.id)
    .maybeSingle();
  if(error){ console.error('load failed', error); return defaultData(); }
  if(row && row.data && row.data.subjects){
    const d = row.data;
    d.logs.forEach(l=>{ if(!l.timeSlots) l.timeSlots = zeroSlots(); });
    if(!d.reviewList) d.reviewList = [];
    if(!d.completedTasks) d.completedTasks = {};
    return d;
  }
  const fresh = defaultData();
  await supabaseClient.from('study_data').insert({ user_id: currentUser.id, data: fresh });
  return fresh;
}
async function saveData(){
  const { error } = await supabaseClient
    .from('study_data')
    .upsert({ user_id: currentUser.id, data, updated_at: new Date().toISOString() });
  if(error) console.error('storage save failed', error);
}

function fmtDate(d){
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), dd=String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${dd}`;
}
function todayStr(){ return fmtDate(new Date()); }

function calcStreak(){
  const dates = new Set(data.logs.map(l=>l.date));
  let cursor = new Date();
  if(!dates.has(fmtDate(cursor))) cursor.setDate(cursor.getDate()-1);
  let streak=0;
  while(dates.has(fmtDate(cursor))){ streak++; cursor.setDate(cursor.getDate()-1); }
  return streak;
}

function categoryRate(catKey){
  const subs = ALL_SUBJECTS.filter(s=>data.subjects[s].category===catKey);
  let maru=0, total=0;
  subs.forEach(s=>{ const t = data.subjects[s].tanto; maru += t.maru; total += t.maru+t.sankaku+t.batsu; });
  return total===0 ? 0 : Math.round(maru/total*100);
}
function subjectRate(s){
  const t = data.subjects[s].tanto;
  const total = t.maru+t.sankaku+t.batsu;
  return total===0 ? '—' : Math.round(t.maru/total*100)+'%';
}
function logTotal(l){ return TIME_SLOTS.reduce((sum,s)=>sum+(l.timeSlots[s]||0),0); }

function stackBarHTML(slots, totalForScale){
  const total = totalForScale || TIME_SLOTS.reduce((a,s)=>a+slots[s],0) || 1;
  return `<div class="stack-bar">${TIME_SLOTS.map(s=>{
    const pct = slots[s]/total*100;
    return pct>0 ? `<div class="stack-seg" style="width:${pct}%;background:${SLOT_COLOR[s]}"></div>` : '';
  }).join('')}</div>`;
}
function slotLegendHTML(){
  return `<div class="slot-legend">${TIME_SLOTS.map(s=>`<span><span class="sw" style="background:${SLOT_COLOR[s]}"></span>${s}</span>`).join('')}</div>`;
}

/* ---- ISO-ish week grouping (Monday start) ---- */
function weekStart(dateStr){
  const d = new Date(dateStr+'T00:00:00');
  const day = (d.getDay()+6)%7;
  d.setDate(d.getDate()-day);
  return fmtDate(d);
}
function weekLabel(startStr){
  const s = new Date(startStr+'T00:00:00');
  const e = new Date(s); e.setDate(e.getDate()+6);
  return `${s.getMonth()+1}/${s.getDate()} 〜 ${e.getMonth()+1}/${e.getDate()}`;
}
function monthKey(dateStr){ return dateStr.slice(0,7); }
function monthLabel(key){ const [y,m]=key.split('-'); return `${y}年${Number(m)}月`; }

function groupLogs(keyFn, labelFn){
  const map = {};
  data.logs.forEach(l=>{
    const k = keyFn(l.date);
    if(!map[k]) map[k] = {key:k, label:labelFn(k), slots:zeroSlots(), days:0, goalDays:0};
    const g = map[k];
    TIME_SLOTS.forEach(s=>{ g.slots[s]+=(l.timeSlots[s]||0); });
    g.days++;
    if(logTotal(l)>=DAILY_GOAL) g.goalDays++;
  });
  return Object.values(map).sort((a,b)=>b.key.localeCompare(a.key));
}

function renderTabs(){
  document.getElementById('tabs').innerHTML = `
    <div class="tab ${view==='dashboard'?'active':''}" data-view="dashboard">進捗ファイル</div>
    <div class="tab ${view==='calendar'?'active':''}" data-view="calendar">カレンダー</div>
    <div class="tab ${view==='stats'?'active':''}" data-view="stats">集計ページ</div>
    <div class="tab-spacer"></div>
    <div class="tab-user">${currentUser.email}<button id="logoutBtn" class="reset-link" type="button">ログアウト</button></div>
  `;
  document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click', ()=>{ view=t.dataset.view; render(); }));
  document.getElementById('logoutBtn').addEventListener('click', async ()=>{ await supabaseClient.auth.signOut(); });
}

function render(){
  if(!currentUser){
    document.getElementById('tabs').innerHTML = '';
    renderAuth();
    return;
  }
  renderTabs();
  if(view==='dashboard') renderDashboard();
  else if(view==='calendar') renderCalendar();
  else renderStats();
}

function renderAuth(message, errorMsg){
  const app = document.getElementById('app');
  const isSignin = authMode==='signin';
  app.innerHTML = `
    <div class="cover">
      <div>
        <div class="case-no">FILE No. 予備-2027 / 認証</div>
        <h1>進捗ファイル｜予備試験対策</h1>
        <div class="sub">${isSignin ? 'ログイン' : '新規登録'}</div>
      </div>
    </div>
    <div class="log-box auth-box">
      <div class="section-head" style="margin-top:0;"><span class="part">認証</span><h2>${isSignin ? 'ログイン' : '新規登録'}</h2></div>
      ${errorMsg ? `<div class="auth-error">${errorMsg.replace(/</g,'&lt;')}</div>` : ''}
      ${message ? `<div class="auth-message">${message.replace(/</g,'&lt;')}</div>` : ''}
      <div class="row"><span class="label">メール</span><input type="email" id="authEmail" class="memo-input" style="width:240px;" autocomplete="email"></div>
      <div class="row"><span class="label">パスワード</span><input type="password" id="authPassword" class="memo-input" style="width:240px;" autocomplete="${isSignin?'current-password':'new-password'}"></div>
      <div><button class="log-submit" id="authSubmit">${isSignin ? 'ログイン' : '登録する'}</button></div>
      <div class="auth-toggle">
        ${isSignin
          ? 'アカウントをお持ちでないですか？ <button type="button" id="authToggle" class="reset-link">新規登録はこちら</button>'
          : 'すでにアカウントをお持ちですか？ <button type="button" id="authToggle" class="reset-link">ログインはこちら</button>'}
      </div>
    </div>
  `;
  document.getElementById('authToggle').addEventListener('click', ()=>{
    authMode = isSignin ? 'signup' : 'signin';
    renderAuth();
  });
  const submit = async ()=>{
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    if(!email || !password){ renderAuth(null, 'メールとパスワードを入力してください'); return; }
    document.getElementById('authSubmit').disabled = true;
    try{
      if(authMode==='signin'){
        const { error } = await supabaseClient.auth.signInWithPassword({email, password});
        if(error) throw error;
      } else {
        const { error } = await supabaseClient.auth.signUp({email, password});
        if(error) throw error;
        renderAuth('確認メールを送信しました。メール内のリンクを開いてからログインしてください。');
        return;
      }
    }catch(e){
      renderAuth(null, e.message);
    }
  };
  document.getElementById('authSubmit').addEventListener('click', submit);
  document.getElementById('authPassword').addEventListener('keydown', (e)=>{ if(e.key==='Enter') submit(); });
}

function renderCalendar(){
  const app = document.getElementById('app');
  const first = new Date(calYear, calMonth, 1);
  const firstWeekday = first.getDay(); // 0=Sun
  const daysInMonth = new Date(calYear, calMonth+1, 0).getDate();
  const todayKey = todayStr();

  const cells = [];
  for(let i=0;i<firstWeekday;i++) cells.push(null);
  for(let d=1; d<=daysInMonth; d++) cells.push(d);
  while(cells.length % 7 !== 0) cells.push(null);

  const dowLabels = ['日','月','火','水','木','金','土'];

  app.innerHTML = `
    <div class="cover">
      <div>
        <div class="case-no">FILE No. 予備-2027 / 学習カレンダー</div>
        <h1>進捗ファイル｜予備試験対策</h1>
        <div class="sub">月間スケジュール</div>
      </div>
    </div>

    <div class="cal-nav">
      <button type="button" id="calPrev">← 前月</button>
      <span class="cal-title">${calYear}年 ${calMonth+1}月</span>
      <button type="button" id="calNext">翌月 →</button>
    </div>
    <div class="cal-grid">
      ${dowLabels.map((l,i)=>`<div class="cal-dow ${i===0?'sun':''}${i===6?'sat':''}">${l}</div>`).join('')}
      ${cells.map(d=>{
        if(d===null) return `<div class="cal-cell empty"></div>`;
        const key = `${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const tasks = CALENDAR_TASKS[key] || [];
        const isToday = key===todayKey;
        return `<div class="cal-cell ${isToday?'today':''}">
          <div class="cal-daynum">${d}</div>
          ${tasks.map(t=>`<span class="cal-task">${t.text.replace(/</g,'&lt;')}</span>`).join('')}
        </div>`;
      }).join('')}
    </div>
  `;

  document.getElementById('calPrev').addEventListener('click', ()=>{
    calMonth--; if(calMonth<0){ calMonth=11; calYear--; }
    render();
  });
  document.getElementById('calNext').addEventListener('click', ()=>{
    calMonth++; if(calMonth>11){ calMonth=0; calYear++; }
    render();
  });
}

function renderDashboard(){
  const streak = calcStreak();
  const app = document.getElementById('app');
  const todayEntry = data.logs.find(l=>l.date===todayStr());
  if(todayEntry) draftSlots = {...todayEntry.timeSlots};
  const draftTotal = TIME_SLOTS.reduce((a,s)=>a+(Number(draftSlots[s])||0),0);
  const todayTasks = CALENDAR_TASKS[todayStr()] || [];
  const completedToday = data.completedTasks[todayStr()] || [];

  app.innerHTML = `
    <div class="cover">
      <div>
        <div class="case-no">FILE No. 予備-2027 / 短答・論文対策</div>
        <h1>進捗ファイル｜予備試験対策</h1>
        <div class="sub">7科目 総合進捗管理</div>
      </div>
      <div class="stamp-wrap">
        <div class="stamp" id="stamp"><div class="n">${streak}</div><div class="lbl">継続日</div></div>
        <div class="stamp-caption">連続学習日数</div>
      </div>
    </div>

    <div class="summary">
      ${CATEGORIES.map(c=>{
        const rate = categoryRate(c.key);
        const weak = c.key==='民事系';
        return `<div class="sum-card ${weak?'weak':''}">
          <div class="name">${c.key} 短答正答率</div>
          <div class="sum-bar-track"><div class="sum-bar-fill" style="width:${rate}%"></div></div>
          <div class="pct">${rate}%</div>
        </div>`;
      }).join('')}
    </div>

    ${CATEGORIES.map(c=>`
      <div class="section-head"><span class="part">${c.part}</span><h2>${c.key}</h2></div>
      ${c.subjects.map(s=>renderSubject(s)).join('')}
    `).join('')}

    <div class="section-head"><span class="part">要復習</span><h2>×から積み上げたリスト</h2></div>
    <div class="review-box">
      ${data.reviewList.length===0 ? '<div class="review-empty">×を記録するとここに復習項目が並びます。</div>' :
        data.reviewList.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item=>`
          <div class="review-item">
            <span class="rv-date">${item.date}</span>
            <span class="rv-subject">${item.subject}</span>
            <span class="rv-note">${item.note ? item.note.replace(/</g,'&lt;') : '（メモなし）'}</span>
            <button class="review-done" data-review-id="${item.id}">復習済み</button>
          </div>
        `).join('')
      }
    </div>

    <div class="log-box">
      <div class="section-head" style="margin-top:0;"><span class="part">記録</span><h2>今日の学習ログ</h2></div>

      ${todayTasks.length>0 ? `
      <div class="row" style="margin-top:4px;"><span class="label">今日のタスク</span></div>
      <div class="todo-list" id="todoList">
        ${todayTasks.map((t,i)=>`
          <label class="todo-item">
            <input type="checkbox" data-todo-idx="${i}" ${completedToday.includes(i)?'checked':''}>
            <span>${t.text.replace(/</g,'&lt;')}</span>
          </label>
        `).join('')}
      </div>
      ` : ''}

      <div class="row" style="margin-top:4px;"><span class="label">勉強した科目</span></div>
      <div class="chips" id="chips">
        ${ALL_SUBJECTS.map(s=>`<div class="chip ${activeChips.has(s)?'active':''}" data-subject="${s}">${s}</div>`).join('')}
      </div>

      <div class="row"><span class="label">時間帯別 学習時間（時間）</span></div>
      ${slotLegendHTML()}
      <div class="slot-grid">
        ${TIME_SLOTS.map(s=>`
          <div class="slot-cell">
            <label>${s}</label>
            <input type="number" min="0" step="0.25" data-slot="${s}" value="${draftSlots[s]}">
          </div>
        `).join('')}
      </div>
      <div class="goal-line">
        <span>合計</span>
        <span class="goal-val" id="draftTotal">${draftTotal.toFixed(2)}h / 目標${DAILY_GOAL}h</span>
        <div class="goal-bar-track">
          <div class="goal-bar-fill ${draftTotal>=DAILY_GOAL?'met':''}" id="goalFill" style="width:${Math.min(draftTotal/DAILY_GOAL*100,100)}%"></div>
          <div class="goal-bar-mark" style="left:100%"></div>
        </div>
      </div>

      <textarea id="note" placeholder="メモ（任意）：やった範囲、気づきなど">${todayEntry?todayEntry.note||'':''}</textarea>
      <div><button class="log-submit" id="submitLog">今日の学習を記録する</button></div>

      <table class="ledger">
        <thead><tr><th>日付</th><th>科目</th><th>時間</th><th>メモ</th></tr></thead>
        <tbody>
          ${data.logs.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12).map(l=>{
            const total = logTotal(l);
            const met = total>=DAILY_GOAL;
            return `<tr>
              <td class="date">${l.date}</td>
              <td>${l.subjects.map(s=>`<span class="tag">${s}</span>`).join('')}</td>
              <td>
                <span class="hours-badge ${met?'met':''}">${total.toFixed(2)}h${met?' ✓':''}</span>
                ${stackBarHTML(l.timeSlots)}
              </td>
              <td>${l.note ? l.note.replace(/</g,'&lt;') : ''}</td>
            </tr>`;
          }).join('') || '<tr><td colspan="4" style="color:var(--ink-soft);">まだ記録がありません。今日の分を記録してみましょう。</td></tr>'}
        </tbody>
      </table>
    </div>

    <div class="footer-actions"><button class="reset-link" id="resetBtn">データをリセット</button></div>
  `;

  app.querySelectorAll('[data-todo-idx]').forEach(cb=>{
    cb.addEventListener('change', ()=>{
      const idx = Number(cb.dataset.todoIdx);
      const key = todayStr();
      const list = data.completedTasks[key] || (data.completedTasks[key] = []);
      if(cb.checked){
        if(!list.includes(idx)) list.push(idx);
        const task = todayTasks[idx];
        if(task && task.subject && ALL_SUBJECTS.includes(task.subject)){
          activeChips.add(task.subject);
        }
      } else {
        data.completedTasks[key] = list.filter(i=>i!==idx);
      }
      saveData(); render();
    });
  });
  app.querySelectorAll('[data-mark]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const s = btn.dataset.subject, m = btn.dataset.mark, delta = Number(btn.dataset.delta);
      const cur = data.subjects[s].tanto[m];
      data.subjects[s].tanto[m] = Math.max(0, cur+delta);
      if(m==='batsu' && delta>0){
        const memoInput = document.getElementById(`memo-${s}`);
        const note = memoInput ? memoInput.value.trim() : '';
        data.reviewList.push({id: Date.now()+'-'+Math.random().toString(36).slice(2,7), date: todayStr(), subject: s, note});
        if(memoInput) memoInput.value = '';
      }
      saveData(); render();
    });
  });
  app.querySelectorAll('[data-review-id]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      data.reviewList = data.reviewList.filter(r=>r.id!==btn.dataset.reviewId);
      saveData(); render();
    });
  });
  app.querySelectorAll('[data-lap]').forEach(slider=>{
    slider.addEventListener('input', (e)=>{
      const s = slider.dataset.subject, lap = slider.dataset.lap;
      data.subjects[s].kiso[lap] = Number(e.target.value);
      slider.parentElement.querySelector('.pct-val').textContent = e.target.value+'%';
    });
    slider.addEventListener('change', saveData);
  });
  app.querySelectorAll('.chip').forEach(chip=>{
    chip.addEventListener('click', ()=>{
      const s = chip.dataset.subject;
      activeChips.has(s) ? activeChips.delete(s) : activeChips.add(s);
      chip.classList.toggle('active');
    });
  });
  app.querySelectorAll('[data-slot]').forEach(inp=>{
    inp.addEventListener('input', ()=>{
      draftSlots[inp.dataset.slot] = Number(inp.value)||0;
      const total = TIME_SLOTS.reduce((a,s)=>a+(Number(draftSlots[s])||0),0);
      document.getElementById('draftTotal').textContent = `${total.toFixed(2)}h / 目標${DAILY_GOAL}h`;
      const fill = document.getElementById('goalFill');
      fill.style.width = Math.min(total/DAILY_GOAL*100,100)+'%';
      fill.classList.toggle('met', total>=DAILY_GOAL);
    });
  });
  document.getElementById('submitLog').addEventListener('click', async ()=>{
    if(activeChips.size===0 && TIME_SLOTS.every(s=>!draftSlots[s])){
      alert('科目を選ぶか、学習時間を入力してください'); return;
    }
    const note = document.getElementById('note').value.trim();
    const today = todayStr();
    let entry = data.logs.find(l=>l.date===today);
    const slotsToSave = {...draftSlots};
    if(entry){
      activeChips.forEach(s=>{ if(!entry.subjects.includes(s)) entry.subjects.push(s); });
      entry.timeSlots = slotsToSave;
      if(note) entry.note = note;
    } else {
      data.logs.push({date:today, subjects:[...activeChips], note, timeSlots:slotsToSave});
    }
    activeChips = new Set();
    await saveData();
    render();
    const stamp = document.getElementById('stamp');
    stamp.classList.add('pulse');
    setTimeout(()=>stamp.classList.remove('pulse'), 350);
  });
  document.getElementById('resetBtn').addEventListener('click', async ()=>{
    if(confirm('全ての記録を削除します。よろしいですか？')){
      data = defaultData();
      draftSlots = zeroSlots();
      await saveData();
      render();
    }
  });
}

function renderSubject(s){
  const d = data.subjects[s];
  return `
    <div class="subject">
      <div class="subject-top"><h3>${s}</h3><span class="rate">短答正答率 ${subjectRate(s)}</span></div>
      <div class="row">
        <span class="label">短答(合セレ)</span>
        <div class="marks">
          <div class="mark-group">
            <span class="mark-sym maru">◯</span>
            <button class="step-btn" data-subject="${s}" data-mark="maru" data-delta="-1" ${d.tanto.maru===0?'disabled':''}>−</button>
            <span class="mark-count">${d.tanto.maru}</span>
            <button class="step-btn" data-subject="${s}" data-mark="maru" data-delta="1">＋</button>
          </div>
          <div class="mark-group">
            <span class="mark-sym">△</span>
            <button class="step-btn" data-subject="${s}" data-mark="sankaku" data-delta="-1" ${d.tanto.sankaku===0?'disabled':''}>−</button>
            <span class="mark-count">${d.tanto.sankaku}</span>
            <button class="step-btn" data-subject="${s}" data-mark="sankaku" data-delta="1">＋</button>
          </div>
          <div class="mark-group">
            <span class="mark-sym batsu">×</span>
            <button class="step-btn" data-subject="${s}" data-mark="batsu" data-delta="-1" ${d.tanto.batsu===0?'disabled':''}>−</button>
            <span class="mark-count">${d.tanto.batsu}</span>
            <button class="step-btn" data-subject="${s}" data-mark="batsu" data-delta="1">＋</button>
            <input type="text" class="memo-input" id="memo-${s}" placeholder="どこを間違えた？(任意)">
          </div>
        </div>
      </div>
      <div class="row">
        <span class="label">基礎問 1周目</span>
        <input type="range" min="0" max="100" value="${d.kiso.lap1}" data-subject="${s}" data-lap="lap1">
        <span class="pct-val">${d.kiso.lap1}%</span>
      </div>
      <div class="row">
        <span class="label">基礎問 2周目</span>
        <input type="range" min="0" max="100" value="${d.kiso.lap2}" data-subject="${s}" data-lap="lap2">
        <span class="pct-val">${d.kiso.lap2}%</span>
      </div>
    </div>
  `;
}

function dailyChartHTML(daysCount){
  const days = [];
  const cursor = new Date();
  for(let i=daysCount-1;i>=0;i--){
    const d = new Date(cursor); d.setDate(d.getDate()-i);
    const ds = fmtDate(d);
    const entry = data.logs.find(l=>l.date===ds);
    const slots = entry ? entry.timeSlots : zeroSlots();
    const total = TIME_SLOTS.reduce((a,s)=>a+(slots[s]||0),0);
    days.push({date:ds, label:`${d.getMonth()+1}/${d.getDate()}`, slots, total});
  }
  const maxVal = Math.max(DAILY_GOAL*1.3, ...days.map(d=>d.total));
  const chartH = 150;
  const goalTop = chartH - (DAILY_GOAL/maxVal*chartH);
  return `
    <div class="chart-box">
      ${slotLegendHTML()}
      <div class="daily-chart" style="height:${chartH+14}px;">
        <div class="chart-goal-line" style="top:${goalTop+14}px;"></div>
        <div class="chart-goal-tag" style="top:${goalTop+14-9}px;">目標${DAILY_GOAL}h</div>
        ${days.map(d=>`
          <div class="chart-col">
            <div class="chart-total-lbl">${d.total>0?d.total.toFixed(1):''}</div>
            <div class="chart-bar" style="height:${d.total/maxVal*chartH}px;">
              ${TIME_SLOTS.map(s=>{
                const h = (d.slots[s]||0)/maxVal*chartH;
                return h>0 ? `<div class="chart-seg" style="height:${h}px;background:${SLOT_COLOR[s]}"></div>` : '';
              }).join('')}
            </div>
          </div>
        `).join('')}
      </div>
      <div class="chart-dates">
        ${days.map(d=>`<div class="chart-date-lbl">${d.label}</div>`).join('')}
      </div>
    </div>
  `;
}

function renderStats(){
  const app = document.getElementById('app');
  const weeks = groupLogs(d=>weekStart(d), weekLabel);
  const months = groupLogs(monthKey, monthLabel);

  function tableRows(groups){
    if(groups.length===0) return `<tr><td colspan="4" class="empty-note">まだ記録がありません。</td></tr>`;
    const maxTotal = Math.max(...groups.map(g=>TIME_SLOTS.reduce((a,s)=>a+g.slots[s],0)), 1);
    return groups.map(g=>{
      const total = TIME_SLOTS.reduce((a,s)=>a+g.slots[s],0);
      return `<tr>
        <td class="period">${g.label}</td>
        <td class="bar-cell">${stackBarHTML(g.slots, maxTotal)}<span class="hours-badge" style="display:block;margin-top:4px;">${total.toFixed(2)}h</span></td>
        <td>${g.goalDays} / ${g.days} 日 達成</td>
        <td>${(total/Math.max(g.days,1)).toFixed(2)}h/日</td>
      </tr>`;
    }).join('');
  }

  app.innerHTML = `
    <div class="cover">
      <div>
        <div class="case-no">FILE No. 予備-2027 / 集計</div>
        <h1>集計ページ</h1>
        <div class="sub">週次・月次の学習時間サマリー（目標 ${DAILY_GOAL}h/日）</div>
      </div>
    </div>
    <div class="section-head" style="margin-top:16px;"><span class="part">日次</span><h2>日ごとの比較（直近14日）</h2></div>
    ${dailyChartHTML(14)}

    <div class="section-head"><span class="part">週次</span><h2>週ごとの集計</h2></div>
    <table class="stats-table">
      <thead><tr><th>週</th><th>時間帯別内訳</th><th>目標達成</th><th>1日平均</th></tr></thead>
      <tbody>${tableRows(weeks)}</tbody>
    </table>

    <div class="section-head"><span class="part">月次</span><h2>月ごとの集計</h2></div>
    <table class="stats-table">
      <thead><tr><th>月</th><th>時間帯別内訳</th><th>目標達成</th><th>1日平均</th></tr></thead>
      <tbody>${tableRows(months)}</tbody>
    </table>
  `;
}

supabaseClient.auth.onAuthStateChange((event, session) => {
  if(session){
    currentUser = session.user;
    loadData().then(d=>{ data = d; render(); });
  } else {
    currentUser = null;
    data = null;
    activeChips = new Set();
    draftSlots = zeroSlots();
    render();
  }
});
