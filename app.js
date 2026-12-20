"use strict";
/* ================= 進捗（ブラウザに保存） ================= */
var STORAGE_KEY = "python-workbook-progress-v1";
var progress = { items: {} };
function saveProgress(){
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (err) {}
}
function loadProgress(){
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { items: {} };
    return sanitizeProgress(JSON.parse(raw));
  } catch (err) { return { items: {} }; }
}
var notice = "";
var resetArmed = false;

function itemOf(key){ return progress.items[key] || { completed:false, attempts:0, correctCount:0 }; }
function isDone(key){ return itemOf(key).completed; }
function recordAttempt(key, correct){
  var item = itemOf(key);
  item.attempts += 1;
  if (correct){ item.correctCount += 1; item.completed = true; }
  progress.items[key] = item;
  saveProgress();
}
function allStepIds(){
  var ids = [];
  PROJECTS.forEach(function(p){ p.steps.forEach(function(s){ ids.push(s.id); }); });
  return ids;
}
function stats(){
  var drillsDone = DRILLS.filter(function(d){ return isDone(d.id); }).length;
  var stepsDone = allStepIds().filter(isDone).length;
  var xp = drillsDone * 10 + stepsDone * 20;
  var attempts = 0, correct = 0;
  Object.keys(progress.items).forEach(function(k){
    attempts += progress.items[k].attempts || 0;
    correct += progress.items[k].correctCount || 0;
  });
  return {
    drillsDone: drillsDone, stepsDone: stepsDone,
    total: DRILLS.length + allStepIds().length,
    totalDone: drillsDone + stepsDone,
    xp: xp, level: Math.floor(xp / 100) + 1,
    attempts: attempts,
    accuracy: attempts === 0 ? null : Math.round(correct / attempts * 100)
  };
}
function sanitizeProgress(value){
  var clean = { items: {} };
  if (!value || typeof value !== "object" || !value.items || typeof value.items !== "object") return clean;
  var known = {};
  DRILLS.forEach(function(d){ known[d.id] = true; });
  allStepIds().forEach(function(id){ known[id] = true; });
  Object.keys(value.items).forEach(function(key){
    if (!known[key]) return;
    var item = value.items[key];
    if (!item || typeof item !== "object") return;
    var a = Number(item.attempts), c = Number(item.correctCount);
    clean.items[key] = {
      completed: item.completed === true,
      attempts: isFinite(a) && a > 0 ? Math.floor(a) : 0,
      correctCount: isFinite(c) && c > 0 ? Math.floor(c) : 0
    };
  });
  return clean;
}

/* ================= ユーティリティ ================= */
function esc(v){
  return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
var TYPE_LABEL = { choice:"選択問題", fill:"穴埋め問題", output:"出力予測" };
var KEYWORDS = {};
["def","class","if","elif","else","for","while","in","return","break","continue",
 "import","from","and","or","not","True","False","None","pass","as","with","lambda"
].forEach(function(w){ KEYWORDS[w] = true; });

function highlightCode(code){
  var pattern = /(#[^\n]*)|(f?"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(____)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_][A-Za-z0-9_]*)/g;
  var html = "", last = 0, m;
  while ((m = pattern.exec(code)) !== null){
    html += esc(code.slice(last, m.index));
    if (m[1]) html += '<span class="tok-com">' + esc(m[1]) + "</span>";
    else if (m[2]) html += '<span class="tok-str">' + esc(m[2]) + "</span>";
    else if (m[3]) html += '<span class="tok-blank">____</span>';
    else if (m[4]) html += '<span class="tok-num">' + esc(m[4]) + "</span>";
    else if (m[5] && KEYWORDS[m[5]]) html += '<span class="tok-kw">' + esc(m[5]) + "</span>";
    else html += esc(m[0]);
    last = m.index + m[0].length;
  }
  html += esc(code.slice(last));
  return html;
}
function codeBlock(code){ return '<pre class="code">' + highlightCode(code) + "</pre>"; }
function categoryById(id){ return CATEGORIES.filter(function(c){ return c.id === id; })[0]; }
function drillById(id){ return DRILLS.filter(function(d){ return d.id === id; })[0]; }
function projectById(id){ return PROJECTS.filter(function(p){ return p.id === id; })[0]; }
function drillsOf(catId){ return DRILLS.filter(function(d){ return d.categoryId === catId; }); }
function projectDoneCount(p){ return p.steps.filter(function(s){ return isDone(s.id); }).length; }

/* おすすめの学習順：ドリルとプロジェクトを交互に */
function continueTarget(){
  var seq = [];
  function addDrills(cat){ drillsOf(cat).forEach(function(d){ seq.push({ kind:"drill", id:d.id, label:d.title }); }); }
  function addProject(pid){
    var p = projectById(pid);
    p.steps.forEach(function(s){ seq.push({ kind:"step", id:s.id, projectId:pid, label:p.title + "「" + s.title + "」" }); });
  }
  addDrills("basics"); addDrills("condition"); addProject("p-guess");
  addDrills("loop"); addProject("p-todo");
  addDrills("func"); addProject("p-calc");
  addDrills("collection"); addProject("p-grade");
  addDrills("class");
  for (var i = 0; i < seq.length; i++){ if (!isDone(seq[i].id)) return seq[i]; }
  return null;
}

/* ================= 画面の状態 ================= */
var view = { name:"home" };
var quiz = null; /* {selected, feedback, hint, fillValue} */

function openQuiz(){ quiz = { selected:null, feedback:null, hint:false, fillValue:"" }; }
function go(next, keepScroll){
  view = next;
  render();
  if (!keepScroll) window.scrollTo(0, 0);
}

function tabsHtml(active){
  var tabs = [["home","ホーム"],["drills","ドリル"],["projects","プロジェクト"],["progress","進捗"]];
  return '<nav class="tabs" role="tablist">' + tabs.map(function(t){
    return '<button type="button" class="tab" role="tab" aria-selected="' + (active === t[0]) +
      '" data-action="tab" data-tab="' + t[0] + '">' + t[1] + "</button>";
  }).join("") + "</nav>";
}
function barHtml(done, total){
  var pct = total === 0 ? 0 : Math.round(done / total * 100);
  return '<div class="bar"><div class="bar-fill' + (done === total ? " full" : "") +
    '" style="width:' + pct + '%"></div></div>';
}
function categoryCard(c){
  var list = drillsOf(c.id);
  var done = list.filter(function(d){ return isDone(d.id); }).length;
  return '<button type="button" class="card" data-action="category" data-id="' + c.id + '">' +
    '<div class="card-top"><span class="symbol">' + esc(c.symbol) + "</span>" +
    '<span><span class="card-title">' + esc(c.name) + '</span>' +
    '<span class="card-desc" style="display:block">' + esc(c.description) + "</span></span></div>" +
    barHtml(done, list.length) +
    '<div class="card-meta"><span>' + done + " / " + list.length + '問</span>' +
    (done === list.length ? '<span class="done-badge">クリア！</span>' : "<span>ドリルへ →</span>") +
    "</div></button>";
}
function projectCard(p){
  var done = projectDoneCount(p);
  var dots = p.steps.map(function(s){
    return '<span class="dot' + (isDone(s.id) ? " done" : "") + '"></span>';
  }).join("");
  return '<button type="button" class="card project-card" data-action="project" data-id="' + p.id + '">' +
    '<div class="card-top"><span class="symbol">' + esc(p.symbol) + "</span>" +
    '<span><span class="card-title">' + esc(p.title) + '</span>' +
    '<span class="card-desc" style="display:block">' + esc(p.description) + "</span></span></div>" +
    '<div class="step-dots">' + dots + "</div>" +
    '<div class="card-meta"><span>' + done + " / " + p.steps.length + 'ステップ</span>' +
    (done === p.steps.length ? '<span class="done-badge">完成！</span>' : "<span>作る →</span>") +
    "</div></button>";
}

function homeHtml(){
  var s = stats();
  var pct = Math.round(s.totalDone / s.total * 100);
  var circ = 2 * Math.PI * 40;
  var offset = circ * (1 - s.totalDone / s.total);
  var target = continueTarget();
  var html = tabsHtml("home");
  html += '<section class="hero"><div class="hero-row">' +
    '<div class="ring"><svg viewBox="0 0 92 92" aria-hidden="true">' +
    '<circle cx="46" cy="46" r="40" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="9"/>' +
    '<circle cx="46" cy="46" r="40" fill="none" stroke="#f2c230" stroke-width="9" stroke-linecap="round" ' +
    'stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/></svg>' +
    '<div class="ring-center"><span class="ring-pct">' + pct + '%</span><span class="ring-label">全体の進捗</span></div></div>' +
    '<div><div class="hero-lv">Lv.' + s.level + " ・ " + s.xp + ' XP</div>' +
    "<h1>Pythonをはじめよう</h1>" +
    '<p class="hero-sub">ドリルで覚えて、プロジェクトで実際にツールを完成させる一体型の勉強ツールです。</p></div></div>' +
    '<div class="hero-stats">' +
    '<span class="stat-chip">ドリル <b>' + s.drillsDone + "</b> / " + DRILLS.length + "問</span>" +
    '<span class="stat-chip">プロジェクト <b>' + s.stepsDone + "</b> / " + allStepIds().length + "ステップ</span>" +
    '<span class="stat-chip">正答率 <b>' + (s.accuracy === null ? "—" : s.accuracy + "%") + "</b></span></div>";
  if (target){
    html += '<button type="button" class="continue-btn" data-action="continue">' +
      (s.totalDone === 0 ? "はじめる：" : "つづきから：") + esc(target.label) + "</button>";
  } else {
    html += '<div class="complete-banner" style="margin-top:16px"><div class="big">全クリア！おめでとう</div>' +
      "<p>ドリルもプロジェクトも全部終わりました。完成コードを見直したり、改造して遊んでみよう。</p></div>";
  }
  html += '<p class="session-note">進捗はこのブラウザに自動で保存されます。別の端末へ移したいときは「進捗」タブから書き出してね。</p></section>';

  html += '<section class="section"><div class="section-head"><h2>言語ドリル</h2>' +
    '<span class="dim small">全' + DRILLS.length + '問・6カテゴリ</span></div><div class="grid">' +
    CATEGORIES.map(categoryCard).join("") + "</div></section>";

  html += '<section class="section"><div class="section-head"><h2>プロジェクト型ドリル</h2>' +
    '<span class="dim small">各5ステップで完成</span></div>' +
    PROJECTS.map(projectCard).join("") + "</section>";
  return html;
}

function drillsHtml(){
  return tabsHtml("drills") +
    '<div class="section-head"><h2>言語ドリル</h2><span class="dim small">カテゴリを選んでね</span></div>' +
    '<div class="grid">' + CATEGORIES.map(categoryCard).join("") + "</div>";
}
function categoryHtml(catId){
  var c = categoryById(catId);
  var list = drillsOf(catId);
  var done = list.filter(function(d){ return isDone(d.id); }).length;
  var html = tabsHtml("drills") +
    '<button type="button" class="back-btn" data-action="tab" data-tab="drills">← ドリル一覧</button>' +
    '<div class="section-head"><h2>' + esc(c.name) + '</h2><span class="dim small">' + done + " / " + list.length + "問クリア</span></div>" +
    '<p class="dim" style="margin-bottom:16px">' + esc(c.description) + "</p>";
  html += list.map(function(d, i){
    return '<button type="button" class="drill-row" data-action="drill" data-id="' + d.id + '">' +
      '<span class="drill-num">' + (i + 1) + "</span>" +
      '<span class="grow"><span class="drill-title">' + esc(d.title) + "</span></span>" +
      '<span class="type-chip">' + TYPE_LABEL[d.type] + "</span>" +
      '<span class="check-mark">' + (isDone(d.id) ? "✓" : "") + "</span></button>";
  }).join("");
  return html;
}
function projectsHtml(){
  return tabsHtml("projects") +
    '<div class="section-head"><h2>プロジェクト型ドリル</h2><span class="dim small">解くたびにコードが組み上がる</span></div>' +
    PROJECTS.map(projectCard).join("");
}
function projectHtml(pid){
  var p = projectById(pid);
  var done = projectDoneCount(p);
  var html = tabsHtml("projects") +
    '<button type="button" class="back-btn" data-action="tab" data-tab="projects">← プロジェクト一覧</button>' +
    '<div class="section-head"><h2>' + esc(p.title) + '</h2><span class="dim small">' + done + " / " + p.steps.length + "ステップ</span></div>" +
    '<div class="goal-box"><p>' + esc(p.goal) + "</p></div>";
  html += p.steps.map(function(s, i){
    return '<button type="button" class="drill-row" data-action="step" data-project="' + p.id + '" data-index="' + i + '">' +
      '<span class="drill-num">Step ' + (i + 1) + "</span>" +
      '<span class="grow"><span class="drill-title">' + esc(s.title) + "</span></span>" +
      '<span class="type-chip">' + TYPE_LABEL[s.type] + "</span>" +
      '<span class="check-mark">' + (isDone(s.id) ? "✓" : "") + "</span></button>";
  }).join("");
  if (done === p.steps.length){
    html += '<div class="complete-banner"><div class="big">完成！</div><p>下のコードをコピーして、自分のPythonで実行してみよう。</p></div>' +
      builtCodeHtml(p.steps[p.steps.length - 1].built, "完成コード", p.id + "-final");
  } else if (done > 0){
    var lastBuilt = null;
    p.steps.forEach(function(s){ if (isDone(s.id)) lastBuilt = s.built; });
    if (lastBuilt) html += builtCodeHtml(lastBuilt, "ここまでのコード", p.id + "-sofar");
  }
  return html;
}
function builtCodeHtml(code, label, copyId){
  return '<div class="built-head"><h2 style="font-size:16px">' + esc(label) + "</h2>" +
    '<button type="button" class="copy-btn" data-action="copy" data-copy-id="' + esc(copyId) + '">コードをコピー</button></div>' +
    codeBlock(code);
}
var copyRegistry = {};
function registerCopy(id, code){ copyRegistry[id] = code; return id; }

/* ---- クイズ共通 ---- */
function quizCardHtml(q, crumb){
  var locked = quiz.feedback === "ok";
  var html = '<div class="quiz-card"><span class="crumb">' + esc(crumb) + "</span> " +
    '<span class="type-chip">' + TYPE_LABEL[q.type] + "</span>" +
    '<p class="quiz-prompt">' + esc(q.prompt) + "</p>" + codeBlock(q.code);
  if (q.type === "fill"){
    html += '<form id="fill-form"><div class="fill-row">' +
      '<input class="fill-input" id="fill-input" type="text" autocomplete="off" autocapitalize="off" ' +
      'autocorrect="off" spellcheck="false" placeholder="空欄に入るものを入力" aria-label="答えを入力" ' +
      'value="' + esc(quiz.fillValue) + '"' + (locked ? " disabled" : "") + ">" +
      '<button type="submit" class="btn"' + (locked ? " disabled" : "") + ">答え合わせ</button></div></form>";
  } else {
    var letters = ["A","B","C","D"];
    html += '<div class="choices">' + q.choices.map(function(choice, i){
      var cls = "choice";
      if (quiz.feedback && i === q.answerIndex) cls += " correct";
      else if (quiz.feedback === "ng" && quiz.selected === i) cls += " wrong";
      else if (quiz.selected === i) cls += " selected";
      return '<button type="button" class="' + cls + '" data-action="choice" data-index="' + i + '"' +
        (locked ? " disabled" : "") + '><span class="choice-label">' + letters[i] + "</span>" + esc(choice) + "</button>";
    }).join("") + "</div>" +
    '<div class="quiz-actions"><button type="button" class="btn" data-action="check"' +
    (quiz.selected === null || locked ? " disabled" : "") + ">答え合わせ</button></div>";
  }
  if (quiz.hint && !locked){
    html += '<div class="hint-box">ヒント：' + esc(q.hint) + "</div>";
  }
  if (quiz.feedback === "ok"){
    html += '<div class="feedback ok"><div class="fb-head">正解！</div><p>' + esc(q.explanation) + "</p></div>";
  } else if (quiz.feedback === "ng"){
    html += '<div class="feedback ng"><div class="fb-head">おしい、もう一度考えてみよう</div>' +
      "<p>ヒントを見ても大丈夫。答えを変えて、もう一度答え合わせしてね。</p></div>";
  }
  html += '<div class="quiz-actions">';
  if (!locked){
    html += '<button type="button" class="btn btn-ghost" data-action="hint">' +
      (quiz.hint ? "ヒントを隠す" : "ヒントを見る") + "</button>";
  }
  html += '<span data-next-slot></span></div></div>';
  return html;
}
function drillHtml(drillId){
  var d = drillById(drillId);
  var c = categoryById(d.categoryId);
  var list = drillsOf(d.categoryId);
  var idx = list.indexOf(d);
  var html = tabsHtml("drills") +
    '<button type="button" class="back-btn" data-action="category" data-id="' + c.id + '">← ' + esc(c.name) + "の一覧</button>";
  html += quizCardHtml(d, c.name + " ・ " + (idx + 1) + " / " + list.length + "問目「" + d.title + "」");
  if (quiz.feedback === "ok"){
    var nextBtn;
    if (idx + 1 < list.length){
      nextBtn = '<button type="button" class="btn btn-yellow" data-action="drill" data-id="' + list[idx + 1].id + '">次の問題へ →</button>';
    } else {
      nextBtn = '<button type="button" class="btn btn-yellow" data-action="category" data-id="' + c.id + '">カテゴリをクリア！一覧へ</button>';
    }
    html = html.replace('<span data-next-slot></span>', nextBtn);
  }
  return html;
}
function stepHtml(pid, index){
  var p = projectById(pid);
  var s = p.steps[index];
  var html = tabsHtml("projects") +
    '<button type="button" class="back-btn" data-action="project" data-id="' + p.id + '">← ' + esc(p.title) + "</button>";
  html += quizCardHtml(s, p.title + " ・ Step " + (index + 1) + " / " + p.steps.length + "「" + s.title + "」");
  if (quiz.feedback === "ok"){
    var isLast = index + 1 >= p.steps.length;
    var nextBtn = isLast
      ? '<button type="button" class="btn btn-yellow" data-action="project" data-id="' + p.id + '">完成コードを見る</button>'
      : '<button type="button" class="btn btn-yellow" data-action="step" data-project="' + p.id + '" data-index="' + (index + 1) + '">次のステップへ →</button>';
    html = html.replace('<span data-next-slot></span>', nextBtn);
    if (isLast){
      html += '<div class="complete-banner"><div class="big">' + esc(p.title) + '、完成！</div>' +
        "<p>下のコードをコピーして、自分のPythonで実行してみよう。</p></div>";
    }
    html += builtCodeHtml(s.built, isLast ? "完成コード" : "組み上がったコード", registerCopy(s.id, s.built));
  } else if (index > 0){
    var prev = p.steps[index - 1];
    html += builtCodeHtml(prev.built, "ここまでのコード", registerCopy(prev.id, prev.built));
  }
  return html;
}
function progressHtml(){
  var s = stats();
  var html = tabsHtml("progress") + '<h2 style="margin-bottom:12px">進捗</h2>';
  if (notice) html += '<div class="hint-box" style="margin:0 0 12px">' + esc(notice) + "</div>";
  html += '<div class="panel"><h2>全体</h2>' +
    '<div class="progress-row"><span>レベル</span><b>Lv.' + s.level + "（" + s.xp + " XP）</b></div>" +
    '<div class="progress-row"><span>ドリル</span><b>' + s.drillsDone + " / " + DRILLS.length + "問</b></div>" +
    '<div class="progress-row"><span>プロジェクト</span><b>' + s.stepsDone + " / " + allStepIds().length + "ステップ</b></div>" +
    '<div class="progress-row"><span>正答率</span><b>' + (s.accuracy === null ? "まだ回答なし" : s.accuracy + "%（" + s.attempts + "回回答）") + "</b></div></div>";
  html += '<div class="panel"><h2>カテゴリ別</h2>' + CATEGORIES.map(function(c){
    var list = drillsOf(c.id);
    var done = list.filter(function(d){ return isDone(d.id); }).length;
    return '<div class="progress-row"><span>' + esc(c.name) + "</span><b>" + done + " / " + list.length + "問</b></div>";
  }).join("") + PROJECTS.map(function(p){
    return '<div class="progress-row"><span>' + esc(p.title) + "</span><b>" + projectDoneCount(p) + " / " + p.steps.length + "ステップ</b></div>";
  }).join("") + "</div>";
  html += '<div class="panel"><h2>進捗の書き出し・読み込み</h2>' +
    '<p class="dim" style="margin-bottom:14px">進捗はこのブラウザに自動で保存されます。別の端末やブラウザへ移したいときは、ファイルに書き出して読み込んでください。</p>' +
    '<div class="quiz-actions" style="margin-top:0">' +
    '<button type="button" class="btn" data-action="export">進捗を書き出す</button>' +
    '<button type="button" class="btn btn-ghost" data-action="import">進捗を読み込む</button>' +
    '<input type="file" id="import-file" accept="application/json,.json" hidden>' +
    "</div></div>";
  html += '<div class="panel"><h2>リセット</h2>' +
    '<p class="dim" style="margin-bottom:14px">クリア記録と正答率をすべて消して、最初からやり直します。</p>' +
    (resetArmed
      ? '<div class="quiz-actions" style="margin-top:0"><button type="button" class="btn" data-action="reset-confirm">本当にリセットする</button>' +
        '<button type="button" class="btn btn-ghost" data-action="reset-cancel">やめる</button></div>'
      : '<button type="button" class="btn btn-ghost danger" data-action="reset">進捗をリセット</button>') +
    "</div>";
  return html;
}

/* ================= 描画と操作 ================= */
var app = document.getElementById("app");
function render(){
  /* 完成コードのコピー用に登録しておく */
  PROJECTS.forEach(function(p){
    registerCopy(p.id + "-final", p.steps[p.steps.length - 1].built);
    var lastBuilt = null;
    p.steps.forEach(function(s){ if (isDone(s.id)) lastBuilt = s.built; });
    if (lastBuilt) registerCopy(p.id + "-sofar", lastBuilt);
  });
  var html;
  if (view.name === "home") html = homeHtml();
  else if (view.name === "drills") html = drillsHtml();
  else if (view.name === "category") html = categoryHtml(view.id);
  else if (view.name === "drill") html = drillHtml(view.id);
  else if (view.name === "projects") html = projectsHtml();
  else if (view.name === "project") html = projectHtml(view.id);
  else if (view.name === "step") html = stepHtml(view.projectId, view.index);
  else html = progressHtml();
  app.innerHTML = html;
  var input = document.getElementById("fill-input");
  if (input && quiz && quiz.feedback === "ng") input.focus();
}
function currentQuestion(){
  if (view.name === "drill") return drillById(view.id);
  if (view.name === "step") return projectById(view.projectId).steps[view.index];
  return null;
}
function normalizeAnswer(v){
  return String(v).trim()
    .replace(/[！-～]/g, function(ch){ return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
    .replace(/\s+/g, "");
}
function checkAnswer(){
  var q = currentQuestion();
  if (!q || quiz.feedback === "ok") return;
  var correct;
  if (q.type === "fill"){
    var input = document.getElementById("fill-input");
    quiz.fillValue = input ? input.value : "";
    var given = normalizeAnswer(quiz.fillValue);
    if (!given) return;
    correct = q.answers.some(function(a){ return normalizeAnswer(a) === given; });
  } else {
    if (quiz.selected === null) return;
    correct = quiz.selected === q.answerIndex;
  }
  recordAttempt(q.id, correct);
  quiz.feedback = correct ? "ok" : "ng";
  render();
}
function copyText(text, btn){
  function done(){ if (btn){ var old = btn.textContent; btn.textContent = "コピーしたよ"; setTimeout(function(){ btn.textContent = old; }, 1600); } }
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done, function(){ fallback(); });
  } else fallback();
  function fallback(){
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta); done();
  }
}

app.addEventListener("click", function(e){
  var btn = e.target.closest("[data-action]");
  if (!btn) return;
  var action = btn.getAttribute("data-action");
  if (action === "tab"){
    var tab = btn.getAttribute("data-tab");
    notice = ""; resetArmed = false;
    go({ name: tab });
  } else if (action === "category"){
    go({ name:"category", id: btn.getAttribute("data-id") });
  } else if (action === "drill"){
    openQuiz();
    go({ name:"drill", id: btn.getAttribute("data-id") });
  } else if (action === "project"){
    go({ name:"project", id: btn.getAttribute("data-id") });
  } else if (action === "step"){
    openQuiz();
    go({ name:"step", projectId: btn.getAttribute("data-project"), index: Number(btn.getAttribute("data-index")) });
  } else if (action === "continue"){
    var target = continueTarget();
    if (!target) return;
    openQuiz();
    if (target.kind === "drill") go({ name:"drill", id: target.id });
    else {
      var p = projectById(target.projectId);
      var idx = 0;
      p.steps.forEach(function(s, i){ if (s.id === target.id) idx = i; });
      go({ name:"step", projectId: target.projectId, index: idx });
    }
  } else if (action === "choice"){
    if (quiz.feedback === "ok") return;
    quiz.selected = Number(btn.getAttribute("data-index"));
    if (quiz.feedback === "ng") quiz.feedback = null;
    render();
  } else if (action === "check"){
    checkAnswer();
  } else if (action === "hint"){
    quiz.hint = !quiz.hint;
    render();
  } else if (action === "copy"){
    var code = copyRegistry[btn.getAttribute("data-copy-id")];
    if (code) copyText(code, btn);
  } else if (action === "export"){
    var blob = new Blob([JSON.stringify({ app:"python-study-tool", version:1, progress:progress }, null, 2)], { type:"application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "python-study-progress.json";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
    notice = "進捗を書き出したよ。次回「進捗を読み込む」で続きから再開できるよ。";
    render();
  } else if (action === "import"){
    var fileInput = document.getElementById("import-file");
    if (fileInput) fileInput.click();
  } else if (action === "reset"){
    resetArmed = true; render();
  } else if (action === "reset-cancel"){
    resetArmed = false; render();
  } else if (action === "reset-confirm"){
    progress = { items: {} };
    saveProgress();
    resetArmed = false;
    notice = "進捗をリセットしたよ。";
    render();
  }
});
app.addEventListener("submit", function(e){
  e.preventDefault();
  checkAnswer();
});
app.addEventListener("change", function(e){
  if (e.target.id !== "import-file") return;
  var file = e.target.files && e.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(){
    try {
      var data = JSON.parse(String(reader.result));
      progress = sanitizeProgress(data.progress || data);
      saveProgress();
      notice = "進捗を読み込んだよ。続きから頑張ろう。";
    } catch (err) {
      notice = "読み込めなかったよ。書き出したJSONファイルを選んでね。";
    }
    render();
  };
  reader.readAsText(file);
});

progress = loadProgress();
render();
