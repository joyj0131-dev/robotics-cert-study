const STORE = "robot-cbt-study-v1";
const defaults = () => ({schema: 1, exam: "embedded", theme: "light", font: 16,
  attempts: [], completed: {}, bookmarks: {}, active: {}, history: []});
let storageWarning = false;
function readState() {
  try {
    const value = JSON.parse(localStorage.getItem(STORE));
    if (validState(value)) return {...defaults(), ...value};
  } catch {}
  return defaults();
}
function validState(value) {
  return !!value && value.schema === 1 && typeof value.exam === "string" &&
    Array.isArray(value.attempts) && Array.isArray(value.history) &&
    value.completed && typeof value.completed === "object" &&
    value.bookmarks && typeof value.bookmarks === "object" &&
    value.active && typeof value.active === "object";
}
let state = readState();
let catalog, exam, questionMap = new Map();
let route = {page: "home", arg: ""};
let theoryFilter = "all", search = "", chosenSet = "random", practiceUnit = "all", practiceCount = "10", practiceOrder = "random";
let reviewFilter = "wrong", resultFilter = "all", toastTimer;
const navItems = [
  ["home", "⌂", "홈"], ["theory", "▤", "이론 학습"], ["practice", "✓", "문제 연습"],
  ["exam", "◷", "CBT 모의고사"], ["review", "☆", "오답·북마크"], ["history", "▥", "학습 기록"], ["settings", "⚙", "설정"]
];
const shortNav = {home: "홈", theory: "이론", practice: "퀴즈", exam: "CBT", review: "오답노트"};
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct = (a,b) => b ? Math.round(100*a/b) : 0;
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const keyFor = (ex, id) => ex + "/" + id;
const stamp = () => new Date().toISOString();
const makeId = () => globalThis.crypto?.randomUUID?.() || Date.now()+"-"+Math.random().toString(36).slice(2);
const fmtDate = (d) => new Intl.DateTimeFormat("ko-KR",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(d));
const fmtTime = (secs) => [Math.floor(secs/3600),Math.floor(secs%3600/60),secs%60].map(n=>String(n).padStart(2,"0")).join(":");
const unitKey = (subject, unit) => subject + "/" + unit;
const lessonKey = (q) => q.subject + "/" + q.item;
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); }
  catch {
    if (!storageWarning) { storageWarning=true; toast("기기 저장공간을 사용할 수 없습니다. 기록을 백업해 주세요."); }
  }
}
function toast(message) {
  $("toast").textContent=message; $("toast").hidden=false; clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$("toast").hidden=true,3500);
}
function shuffle(values) {
  const r=[...values];
  for(let i=r.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[r[i],r[j]]=[r[j],r[i]];}
  return r;
}
function getExam(id=state.exam) { return catalog.exams.find(e=>e.id===id) || catalog.exams[0]; }
function selectExam(id) {
  exam=getExam(id); state.exam=exam.id;
  questionMap=new Map(exam.questions.map(q=>[q.id,q]));
  theoryFilter="all"; search=""; practiceUnit="all"; chosenSet="random"; save();
}
function qOf(id, ex=exam) { return ex===exam ? questionMap.get(id) : ex.questions.find(q=>q.id===id); }
function subjectName(id,ex=exam) { return ex.subjects.find(s=>s.id===id)?.name || id; }
function unitName(subject,unit,ex=exam) {return ex.subjects.find(s=>s.id===subject)?.units.find(u=>u.id===unit)?.name || unit;}
function currentLesson(id) { return exam.lessons.find(l=>l.id===id); }
function practiceQuestions() {return exam.questions.filter(q=>q.kind==="practice");}
function latestAttempts(ex=exam) {
  const latest=new Map();
  for(const a of state.attempts) if(a.exam===ex.id) {
    const q=qOf(a.qid,ex);
    if(q && q.version===a.version) latest.set(a.qid,a);
  }
  return latest;
}
function learned(id) {return !!state.completed[keyFor(exam.id,id)];}
function bookmarked(id) {return !!state.bookmarks[keyFor(exam.id,id)];}
function examStats() {
  const latest=latestAttempts();
  const practice=practiceQuestions();
  const attempted=practice.filter(q=>latest.has(q.id)).length;
  const correct=[...latest.values()].filter(a=>a.correct).length;
  return {learned:exam.lessons.filter(l=>learned(l.id)).length, attempted, total:practice.length,
    correct, totalAttempts:latest.size, wrong:[...latest.values()].filter(a=>!a.correct).length};
}
function parseRoute() {
  const raw=location.hash.slice(1)||"home";
  const [page,...tail]=raw.split("/");
  try { route={page,arg:decodeURIComponent(tail.join("/"))}; } catch {route={page:"home",arg:""};}
}
function go(page,arg="") {
  const target="#"+page+(arg?"/"+encodeURIComponent(arg):"");
  if(location.hash===target){parseRoute();render();return;}
  location.hash=target;
}
function pageHead(title, description="", tail="") {
  return '<div class="page-head"><div><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':"")+'</div>'+tail+'</div>';
}
function button(label, action, attrs={}, cls="primary") {
  return '<button class="'+cls+'" data-action="'+esc(action)+'" '+Object.entries(attrs).map(([k,v])=>'data-'+k+'="'+esc(v)+'"').join(" ")+'>'+esc(label)+'</button>';
}
function disabledButton(label) {return '<button class="secondary" disabled>'+esc(label)+'</button>';}
function progressBar(a,b) {return '<div class="progress-track" role="progressbar" aria-valuenow="'+pct(a,b)+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+pct(a,b)+'%"></span></div>';}
function empty(title,desc,action="") {return '<div class="empty"><strong>'+esc(title)+'</strong><p>'+esc(desc)+'</p>'+action+'</div>';}
function notice(text,info=false) {return '<div class="notice'+(info?' info':'')+'">'+esc(text)+'</div>';}
function pill(label,type="") {return '<span class="pill '+type+'">'+esc(label)+'</span>';}
function activeNav() {
  if(["lesson","unit"].includes(route.page))return "theory";
  if(route.page==="quiz")return state.active[exam.id]?.mode==="exam"?"exam":"practice";
  if(["result","result-question"].includes(route.page))return "history";
  return route.page;
}
function navMarkup(items,mobile=false) {
  return items.map(([id,icon,label])=>'<button class="nav-button '+(activeNav()===id?"active":"")+'" data-action="navigate" data-page="'+id+'" '+(activeNav()===id?'aria-current="page"':'')+'><span class="nav-icon" aria-hidden="true">'+icon+'</span><span>'+esc(mobile?shortNav[id]:label)+'</span></button>').join("");
}
function renderShell() {
  $("course-nav").innerHTML=catalog.exams.map(e=>'<button class="course-button '+(e.id===exam.id?"active":"")+'" data-action="course" data-exam="'+e.id+'"><span class="course-initial">'+esc(e.short.slice(0,1))+'</span><span>'+esc(e.name)+'</span></button>').join("");
  $("mobile-course").innerHTML=catalog.exams.map(e=>'<option value="'+e.id+'" '+(e.id===exam.id?"selected":"")+'>'+esc(e.name)+'</option>').join("");
  $("desktop-nav").innerHTML=navMarkup(navItems);
  $("mobile-nav").innerHTML=navMarkup(navItems.slice(0,5),true);
  $("breadcrumb").textContent=navItems.find(([id])=>id===activeNav())?.[2]||"학습";
  document.documentElement.dataset.theme=state.theme==="dark"?"dark":"light";
  document.documentElement.style.setProperty("--font-size",clamp(Number(state.font)||16,14,20)+"px");
  $("theme-toggle").textContent=state.theme==="dark"?"☾":"☼";
  $("connection").textContent=navigator.onLine?"기기 내 학습 기록":"오프라인 모드";
}
function stat(label,value, hint) {return '<div class="stat-card"><div class="stat-label">'+esc(label)+'</div><div class="stat-value">'+value+'</div><div class="stat-hint">'+esc(hint)+'</div></div>';}
function renderHome() {
  const s=examStats(), progress=pct(s.learned,exam.lessons.length), session=state.active[exam.id];
  const next=exam.lessons.find(l=>!learned(l.id));
  const heroButton=session?button("이어서 풀기 →","resume"):next?button("이론 학습 시작 →","lesson",{id:next.id}):button("이론 다시 보기","navigate",{page:"theory"});
  const units=exam.subjects.flatMap(sub=>sub.units.map(u=>({...u,subject:sub.id})));
  const unitRows=units.map(u=>{
    const lessons=exam.lessons.filter(l=>l.subject===u.subject&&l.unit===u.id);
    const done=lessons.filter(l=>learned(l.id)).length;
    return '<button class="unit-row" data-action="unit" data-id="'+unitKey(u.subject,u.id)+'"><span class="unit-symbol">'+esc(u.id.slice(1))+'</span><span><strong>'+esc(u.name)+'</strong><small>'+esc(subjectName(u.subject))+' · '+lessons.length+'개 이론</small></span><span class="row-progress">'+progressBar(done,lessons.length)+'<small>'+done+'/'+lessons.length+'</small></span></button>';
  }).join("");
  const allCount=exam.questions.length;
  return pageHead(exam.name,"Field Engineer 준비 · "+exam.criteria+" 적용 출제기준",pill("필기 학습"))+
    '<section class="hero"><div><div class="eyebrow">나의 학습 진도</div><h2>'+esc(session?"진행 중인 학습":next?"다음 이론 · "+next.title:"이론 학습 완료")+'</h2><p>'+esc(session?"진행 중인 "+(session.mode==="exam"?"모의고사":"퀴즈")+"가 있습니다.":next?unitName(next.subject,next.unit):"모든 등록 이론을 학습했습니다.")+'</p><div class="hero-actions">'+heroButton+(allCount?button("퀴즈 풀기","navigate",{page:"practice"},"secondary"):"")+'</div></div><div class="hero-visual"><div class="hero-ring" style="--progress:'+progress+'%"><div class="hero-ring-inner"><strong>'+progress+'%</strong><span>이론 학습</span></div></div></div></section>'+
    '<div class="stats-grid">'+stat("이론 학습",s.learned+'<small> / '+exam.lessons.length+'</small>',"세세항목 완료")+stat("단원 문제",s.attempted+'<small> / '+s.total+'</small>',"풀어 본 연습문제")+stat("최근 정답률",s.totalAttempts?pct(s.correct,s.totalAttempts)+"%":"—",s.totalAttempts?s.totalAttempts+"문항 최근 풀이":"풀이 후 집계")+stat("복습할 오답",s.wrong+'<small> 문항</small>',"다시 풀어 익히기")+'</div>'+
    '<div class="dashboard-grid"><section class="panel"><div class="panel-title"><h2>단원별 학습</h2>'+button("전체 이론 →","navigate",{page:"theory"},"ghost-button")+'</div>'+unitRows+'</section><section class="panel"><div class="panel-title"><h2>바로 시작</h2></div>'+
    quick("▤","이론 학습","검증된 핵심 개념과 출처","theory")+
    quick("✓","단원별 퀴즈",allCount?"원하는 범위에서 연습":"문제은행 준비 중","practice")+
    quick("◷","CBT 모의고사",exam.questionCount+"문항 · "+exam.minutes+"분","exam")+
    quick("☆","오답·북마크",s.wrong+"개 오답 복습","review")+quick("▥","학습 기록","과목별 진도와 시험 결과","history")+
    '<div class="status-note">'+(exam.excludedQuestions?notice("검증·출처 보강 대기 "+exam.excludedQuestions+"문항은 출제에서 제외했습니다. 현재 이용 가능 "+allCount+"문항."):allCount?notice("검토된 자체 제작 "+allCount+"문항을 이용할 수 있습니다.",true):notice("검증된 이론을 먼저 학습할 수 있습니다. 문제은행이 추가되면 퀴즈를 이용할 수 있습니다."))+
    (exam.heldLessons.length?notice("출제 범위 보류 "+exam.heldLessons.length+"개 세세항목은 학습 자료에서 제외했습니다."):"")+'</div></section></div>';
}
function quick(symbol,title,desc,page) {
  return '<button class="quick-item" data-action="navigate" data-page="'+page+'"><span class="quick-symbol">'+symbol+'</span><span><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></span><span class="arrow">›</span></button>';
}
function renderTheory() {
  const term=search.trim().toLocaleLowerCase("ko");
  let html=pageHead("이론 학습","공식 세세항목별로 검토한 개념과 공식");
  html+='<div class="filter-row">'+[["all","전체 과목"],...exam.subjects.map(s=>[s.id,s.name])].map(([id,name])=>button(name,"theory-filter",{id},"chip "+(theoryFilter===id?"active":""))).join("")+
    '<input class="search-box" id="theory-search" placeholder="개념·단원 검색" aria-label="이론 검색" value="'+esc(search)+'">'+button("검색","search",{},"secondary")+'</div>';
  if(term) {
    const found=exam.lessons.filter(l=>(theoryFilter==="all"||l.subject===theoryFilter)&&[l.title,l.teaching,l.body,unitName(l.subject,l.unit)].join(" ").toLocaleLowerCase("ko").includes(term));
    return html+'<div class="section-head"><h2>검색 결과</h2><p>'+found.length+'개</p></div>'+(found.length?'<div class="lesson-list">'+found.map(lessonRow).join("")+'</div>':empty("검색 결과가 없습니다.","다른 검색어를 입력해 보세요."));
  }
  for(const s of exam.subjects.filter(s=>theoryFilter==="all"||s.id===theoryFilter)){
    html+='<div class="subject-heading">'+esc(s.name)+'</div><div class="unit-grid">';
    for(const u of s.units){
      const lessons=exam.lessons.filter(l=>l.subject===s.id&&l.unit===u.id), done=lessons.filter(l=>learned(l.id)).length;
      const questions=practiceQuestions().filter(q=>q.subject===s.id&&q.unit===u.id).length;
      html+='<button class="unit-card" data-action="unit" data-id="'+unitKey(s.id,u.id)+'"><div class="unit-card-top"><span class="unit-symbol" style="width:34px">'+u.id.slice(1)+'</span>'+pill(done===lessons.length?"완료":lessons.length+"개 이론",done===lessons.length?"green":"")+'</div><div class="unit-card-title">'+esc(u.name)+'</div><p>연습문제 '+questions+'개</p>'+progressBar(done,lessons.length)+'<p>'+done+' / '+lessons.length+' 학습 완료</p></button>';
    }
    html+='</div>';
  }
  return html;
}
function lessonRow(l) {
  const count=practiceQuestions().filter(q=>lessonKey(q)===l.id).length;
  return '<button class="lesson-card" data-action="lesson" data-id="'+esc(l.id)+'"><span><strong>'+esc(l.title)+'</strong><small>'+esc(unitName(l.subject,l.unit))+' · 연습문제 '+count+'개</small></span><span class="lesson-check '+(learned(l.id)?"done":"")+'">'+(learned(l.id)?"✓":"›")+'</span></button>';
}
function renderUnit(id) {
  const [subject,unit]=id.split("/");
  const lessons=exam.lessons.filter(l=>l.subject===subject&&l.unit===unit);
  if(!lessons.length)return empty("단원을 찾을 수 없습니다.","다른 단원을 선택하세요.");
  const count=practiceQuestions().filter(q=>q.subject===subject&&q.unit===unit).length;
  return '<button class="back-link" data-action="navigate" data-page="theory">← 전체 이론</button>'+
    pageHead(unitName(subject,unit),subjectName(subject)+" · "+lessons.length+"개 세세항목",count?button("이 단원 문제 풀기","unit-practice",{id}):"")+
    '<section class="panel"><div class="panel-title"><h2>학습 순서</h2><small>'+lessons.filter(l=>learned(l.id)).length+'/'+lessons.length+' 완료</small></div><div class="lesson-list">'+lessons.map(lessonRow).join("")+'</div></section>';
}
function inline(text) {
  return esc(text).replace(/\`([^\`]+)\`/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>");
}
function markdown(text) {
  const lines=text.split("\n"), out=[];
  let i=0;
  const tableCells = line=>line.trim().replace(/^\||\|$/g,"").split("|").map(v=>v.trim());
  const special = line=>/^(\s*$|\s*[-*]\s+|\s*\d+\.\s+|#{1,6}\s+|\s*\`\`\`|\s*\|)/.test(line);
  while(i<lines.length) {
    const line=lines[i];
    if(!line.trim()){i++;continue;}
    if(line.trim().startsWith("\`\`\`")){
      const language=line.trim().slice(3).trim();
      const block=[];i++;
      while(i<lines.length&&!lines[i].trim().startsWith("\`\`\`"))block.push(lines[i++]);
      i++;
      if(language==="flow"){
        out.push('<div class="learning-diagram" role="img" aria-label="'+esc(block.join(" "))+'">'+block.map(row=>'<div class="flow-row">'+row.split(" → ").map(step=>'<span class="flow-node">'+esc(step)+'</span>').join('<span class="flow-arrow" aria-hidden="true">→</span>')+'</div>').join("")+'</div>');
      }else out.push("<pre><code>"+esc(block.join("\n"))+"</code></pre>");
      continue;
    }
    if(line.trim().startsWith("|")&&i+1<lines.length&&/^\s*\|[\s|:-]+\|\s*$/.test(lines[i+1])){
      const head=tableCells(line);i+=2;const body=[];
      while(i<lines.length&&lines[i].trim().startsWith("|"))body.push(tableCells(lines[i++]));
      out.push('<div class="table-wrap"><table><thead><tr>'+head.map(c=>"<th>"+inline(c)+"</th>").join("")+'</tr></thead><tbody>'+body.map(r=>"<tr>"+r.map(c=>"<td>"+inline(c)+"</td>").join("")+"</tr>").join("")+'</tbody></table></div>');continue;
    }
    if(/^\s*[-*]\s+/.test(line)||/^\s*\d+\.\s+/.test(line)){
      const ordered=/^\s*\d+\.\s+/.test(line), match=ordered?/^\s*\d+\.\s+/:/^\s*[-*]\s+/;
      const list=[];while(i<lines.length&&match.test(lines[i])) list.push("<li>"+inline(lines[i++].replace(match,""))+"</li>");
      const tag=ordered?"ol":"ul";out.push("<"+tag+">"+list.join("")+"</"+tag+">");continue;
    }
    if(/^#{1,6}\s+/.test(line)){out.push("<h3>"+inline(line.replace(/^#+\s+/,""))+"</h3>");i++;continue;}
    const p=[line];i++;while(i<lines.length&&!special(lines[i]))p.push(lines[i++]);
    out.push("<p>"+p.map(inline).join("<br>")+"</p>");
  }
  return out.join("");
}
function sourceList(ids) {
  const unique=[...new Set(ids)];
  if(!unique.length)return '<p class="stat-hint">세부 출처는 연구 자료에 기록되어 있습니다.</p>';
  return '<ul class="source-list">'+unique.map(id=>{
    const s=catalog.sources[id];
    if(!s)return '<li>'+esc(id)+'</li>';
    const link=/^https?:\/\//i.test(s.url)?'<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+'</a>':'<strong>'+esc(s.name)+'</strong>';
    return '<li>'+link+'<p>'+esc(id+" · "+s.publisher)+'</p><p>'+esc(s.location)+'</p></li>';
  }).join("")+'</ul>';
}
function workedExample(id, number) {
  const q=qOf(id);
  if(!q)return "";
  const correct=q.options.find(o=>o.id===q.answer_id);
  const choices=q.options.map(o=>'<li>'+inline(o.text)+'</li>').join("");
  const solution=q.solution.length>1?'<ol>'+q.solution.map(step=>'<li>'+inline(step)+'</li>').join("")+'</ol>':'<p>'+inline(q.solution[0]||"")+'</p>';
  return '<section class="worked-example"><div class="example-label">예제 '+number+' · '+esc(q.concept)+'</div><div class="example-question prose">'+markdown(q.question)+'</div><ol class="example-choices">'+choices+'</ol><details class="example-explanation"><summary>정답과 풀이 보기</summary><div class="example-answer"><strong>정답 '+(q.options.indexOf(correct)+1)+'번</strong> '+esc(correct.text)+'</div><div class="example-solution prose"><h4>왜 이 답이 되는가?</h4>'+solution+(correct.reason!==q.solution[0]?'<p>'+inline(correct.reason)+'</p>':"")+'</div><details><summary>다른 보기와 비교</summary><ul class="comparison-list">'+q.options.filter(o=>!o.correct).map(o=>'<li><strong>'+esc(o.text)+'</strong><p>'+inline(o.reason)+'</p></li>').join("")+'</ul></details></details></section>';
}
function lessonVisuals(visuals) {
  if(!visuals?.length)return "";
  return '<section class="lesson-visual-section"><h2>그림으로 이해하기</h2><p class="stat-hint">학습용 자체 제작 도해 · 그림을 누르면 확대할 수 있습니다.</p>'+
    visuals.map(v=>'<figure class="lesson-visual"><a class="visual-image-link" href="'+esc(v.src)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(v.title+" 확대")+'"><img src="'+esc(v.src)+'" alt="'+esc(v.title+" — "+v.description)+'" width="720" height="396" loading="lazy" decoding="async"></a><figcaption><strong>'+esc(v.title)+'</strong><p>'+esc(v.description)+'</p><details><summary>도해 출처 · '+esc(v.verification)+'</summary>'+sourceList(v.sources)+'</details></figcaption></figure>').join("")+'</section>';
}
function teachingContent(l) {
  if(!l.teaching)return '<div class="notice">학습 교재 정리 중입니다. 검증된 기초 설명은 아래에서 읽을 수 있습니다.</div><div class="prose">'+markdown(l.body)+'</div>';
  const examples=(l.exampleIds||[]).map((id,i)=>workedExample(id,i+1)).join("");
  const refs=[...new Set([...l.sources,...(l.exampleIds||[]).flatMap(id=>(qOf(id)?.basis||[]).filter(s=>catalog.sources[s]))])];
  const reviewStart=l.teaching.indexOf("\n### 흔한 실수\n");
  const lessonText=reviewStart<0?l.teaching:l.teaching.slice(0,reviewStart);
  const recap=reviewStart<0?"":l.teaching.slice(reviewStart);
  return '<div class="prose teaching-prose">'+markdown(lessonText)+'</div>'+lessonVisuals(l.visuals)+(examples?'<div class="lesson-example-section"><h2>풀이로 이해하기</h2>'+examples+'</div>':"")+(recap?'<section class="prose teaching-prose lesson-recap">'+markdown(recap)+'</section>':"")+'<details class="research-details"><summary>근거 자료 및 적용 조건</summary><div class="prose">'+markdown(l.body)+'</div>'+sourceList(refs)+'</details>';
}
function renderLesson(id) {
  const l=currentLesson(id);if(!l)return empty("이론을 찾을 수 없습니다.","단원 목록에서 다시 선택하세요.");
  const siblings=exam.lessons.filter(x=>x.subject===l.subject&&x.unit===l.unit), index=siblings.findIndex(x=>x.id===id);
  const count=practiceQuestions().filter(q=>lessonKey(q)===id).length;
  return '<button class="back-link" data-action="unit" data-id="'+unitKey(l.subject,l.unit)+'">← '+esc(unitName(l.subject,l.unit))+'</button>'+
    pageHead(l.title,subjectName(l.subject)+" · "+unitName(l.subject,l.unit),pill(learned(id)?"학습 완료":"학습 이론",learned(id)?"green":""))+
    '<div class="lesson-layout"><article class="panel lesson-content"><div class="eyebrow">공식 세세항목 '+esc(l.item)+'</div>'+teachingContent(l)+'<div class="lesson-actions">'+button(learned(id)?"완료 표시 해제":"학습 완료 ✓","mark-lesson",{id},"secondary")+(count?button("이 개념 퀴즈 ("+count+") →","lesson-practice",{id}):"")+'</div><div class="lesson-actions" style="margin-top:18px">'+(index>0?button("← 이전 개념","lesson",{id:siblings[index-1].id},"secondary"):'<span></span>')+(index+1<siblings.length?button("다음 개념 →","lesson",{id:siblings[index+1].id},"secondary"):"")+'</div></article><aside class="lesson-sidebar"><section class="panel"><div class="panel-title"><h3>'+esc(unitName(l.subject,l.unit))+'</h3><small>'+ (index+1)+'/'+siblings.length+'</small></div>'+siblings.map(x=>'<button class="lesson-link '+(x.id===id?"active":"")+'" data-action="lesson" data-id="'+esc(x.id)+'">'+(learned(x.id)?"✓ ":"")+esc(x.title)+'</button>').join("")+'</section></aside></div>';
}
function renderPractice() {
  const list=practiceQuestions();
  if(!list.length)return pageHead("단원별 퀴즈","등록된 자체 제작 문제로 연습합니다.")+empty("문제은행 준비 중","검증된 문제은행이 추가되면 이곳에서 풀 수 있습니다.",button("이론 학습","navigate",{page:"theory"}));
  if(practiceUnit!=="all"&&!list.some(q=>unitKey(q.subject,q.unit)===practiceUnit))practiceUnit="all";
  const pool=list.filter(q=>practiceUnit==="all"||unitKey(q.subject,q.unit)===practiceUnit);
  const options=exam.subjects.map(s=>'<optgroup label="'+esc(s.name)+'">'+s.units.map(u=>{
    const k=unitKey(s.id,u.id), n=list.filter(q=>unitKey(q.subject,q.unit)===k).length;
    return '<option value="'+k+'" '+(k===practiceUnit?"selected":"")+' '+(!n?"disabled":"")+'>'+esc(u.name)+" ("+n+")"+'</option>';
  }).join("")+'</optgroup>').join("");
  return pageHead("단원별 퀴즈","문제를 풀면 바로 정답과 보기별 해설을 확인할 수 있습니다.")+
    (state.active[exam.id]?'<div class="notice info" style="margin-bottom:16px">진행 중인 학습이 있습니다. '+button("이어서 풀기","resume",{},"ghost-button")+'</div>':"")+
    '<div class="form-grid"><section class="panel"><div class="panel-title"><h2>연습 범위 선택</h2></div><div class="field"><label for="practice-unit">단원</label><select id="practice-unit"><option value="all">전체 단원 ('+list.length+')</option>'+options+'</select></div><div class="field"><label for="practice-count">문제 수</label><select id="practice-count">'+["10","20","30","50","all"].map(n=>'<option value="'+n+'" '+(n===practiceCount?"selected":"")+'>'+(n==="all"?"전체":n+"문항")+'</option>').join("")+'</select></div><div class="field"><label for="practice-order">문제 순서</label><select id="practice-order"><option value="random" '+(practiceOrder==="random"?"selected":"")+'>무작위</option><option value="sequential" '+(practiceOrder==="sequential"?"selected":"")+'>단원 순서</option></select></div><div class="form-actions">'+button("퀴즈 시작 →","start-practice")+'<span class="stat-hint">'+Math.min(practiceCount==="all"?pool.length:Number(practiceCount),pool.length)+'문항 · 시간 제한 없음</span></div></section><section class="panel"><div class="panel-title"><h2>맞춤 복습</h2></div>'+quick("☆","오답 다시 풀기",examStats().wrong+"문항 복습하기","review")+quick("▤","이론 먼저 읽기","공식 세세항목별 개념 학습","theory")+'<div class="status-note">'+notice("각 문항은 자체 제작입니다. 현재 검토 완료 범위의 문제만 제공하며 보기 순서는 매번 섞입니다.",true)+'</div></section></div>';
}
function balancedPool(ex=exam, pool=ex.questions) {
  const count=ex.questionCount/ex.subjects.length;
  if(!Number.isInteger(count)||!ex.subjects.length)return null;
  const groups=ex.subjects.map(s=>pool.filter(q=>q.subject===s.id));
  return groups.every(g=>g.length>=count)?groups:null;
}
function renderExam() {
  const available=!!balancedPool(), full=exam.sets.filter(s=>s.available===exam.questionCount&&s.total===exam.questionCount);
  if(chosenSet!=="random"&&!full.some(s=>String(s.id)===chosenSet))chosenSet="random";
  let sets='<button class="set-card '+(chosenSet==="random"?"selected":"")+'" data-action="exam-set" data-id="random" '+(!available?"disabled":"")+'><strong>무작위 모의고사</strong><small>검토된 문제에서 과목별 출제</small></button>';
  sets+=exam.sets.map(s=>'<button class="set-card '+(chosenSet===String(s.id)?"selected":"")+'" data-action="exam-set" data-id="'+s.id+'" '+(!full.includes(s)?"disabled":"")+'><strong>예상문제 '+s.id+'회</strong><small>'+s.available+'/'+s.total+' 검토 완료'+(!full.includes(s)?" · 보강 대기":"")+'</small></button>').join("");
  return pageHead("CBT 모의고사","실제 필기 시험 규칙에 맞춰 자체 제작 문제를 풉니다.")+
    (state.active[exam.id]?'<div class="notice info" style="margin-bottom:16px">진행 중인 학습이 있습니다. '+button("이어서 풀기","resume",{},"ghost-button")+'</div>':"")+
    '<div class="form-grid"><section class="panel"><div class="panel-title"><h2>응시할 시험</h2></div><div class="set-grid">'+sets+'</div><div class="form-actions">'+(available?button("시험 시작 →","start-exam"):disabledButton("문제은행 준비 중"))+'</div>'+(available?"":'<div class="status-note">'+notice("과목별 필요 문항 수를 충족한 검증 문제은행이 아직 없습니다.")+'</div>')+'</section><section class="panel"><div class="panel-title"><h2>시험 안내</h2>'+pill("필기")+'</div><div class="settings-row"><span>전체 문제 수</span><strong>'+exam.questionCount+'문항</strong></div><div class="settings-row"><span>제한 시간</span><strong>'+exam.minutes+'분</strong></div><div class="settings-row"><span>합격 기준</span><strong>'+exam.passScore+'점 이상</strong></div>'+(exam.subjectMin!==null?'<div class="settings-row"><span>과목별 과락</span><strong>'+exam.subjectMin+'점 미만</strong></div>':"")+'<div class="settings-row"><span>응시 과목</span><strong>'+exam.subjects.length+'과목</strong></div><div class="status-note">'+notice("제출 또는 시간 만료 후 채점됩니다. 응시 중에는 남은 시간과 미응답 문항을 확인할 수 있습니다.",true)+'</div></section></div>';
}
function startSession(mode, questions, label) {
  if(!questions.length){toast("선택한 범위에 이용 가능한 문항이 없습니다.");return;}
  if(state.active[exam.id]&&!confirm("진행 중인 학습을 종료하고 새 문제를 시작할까요?"))return;
  state.active[exam.id]={id:makeId(),mode,label,exam:exam.id,started:Date.now(),
    deadline:mode==="exam"?Date.now()+exam.minutes*60*1000:null,index:0,
    queue:questions.map(q=>({id:q.id,version:q.version,options:shuffle(q.options.map(o=>o.id))})),
    answers:{}, graded:{}, flags:{}};
  save();go("quiz");
}
function startPractice(pool,label,count=practiceCount) {
  const ordered=practiceOrder==="random"?shuffle(pool):[...pool];
  startSession("practice",ordered.slice(0,count==="all"?ordered.length:Math.min(Number(count),ordered.length)),label);
}
function startExam() {
  const n=exam.questionCount/exam.subjects.length;
  let pool=chosenSet==="random"?exam.questions:exam.questions.filter(q=>q.kind==="predicted"&&String(q.set)===chosenSet);
  const groups=balancedPool(exam,pool);
  if(!groups){toast("과목별 검토 문항 수가 부족합니다.");return;}
  const selected=groups.flatMap(g=>(chosenSet==="random"?shuffle(g):g.sort((a,b)=>a.no-b.no)).slice(0,n));
  startSession("exam",selected,chosenSet==="random"?"무작위 모의고사":"예상문제 "+chosenSet+"회");
}
function sessionValid(s, ex=exam) {
  return s && Array.isArray(s.queue) && s.queue.length>0 && s.queue.every(entry=>{
    const q=qOf(entry.id,ex);
    return q && q.version===entry.version && entry.options.length===q.options.length &&
      new Set(entry.options).size===q.options.length && entry.options.every(id=>q.options.some(o=>o.id===id));
  });
}
function activeSession() {return state.active[exam.id];}
function recordAttempt(s,q,choice) {
  if(s.graded[q.id])return;
  const selected=q.options.find(o=>o.id===choice);
  const answer=q.options.find(o=>o.id===q.answer_id);
  const correct=choice===q.answer_id;
  state.attempts.push({exam:s.exam,qid:q.id,version:q.version,session:s.id,mode:s.mode,
    selected:choice||null,selectedText:selected?.text||"",answerText:answer?.text||"",correct,at:stamp()});
  s.graded[q.id]=true;
}
function questionText(text) { return markdown(String(text)); }
function choiceMarkup(q, entry, selection, reveal, locked=false) {
  return '<div class="option-list" role="group" aria-label="보기">'+entry.options.map((id,index)=>{
    const o=q.options.find(x=>x.id===id);
    const selected=selection===id, correct=reveal&&id===q.answer_id, wrong=reveal&&selected&&!correct;
    const classes=["option",selected?"selected":"",correct?"correct":"",wrong?"wrong":""].filter(Boolean).join(" ");
    return '<button class="'+classes+'" data-action="choose" data-id="'+esc(id)+'" aria-pressed="'+selected+'" '+(locked?"disabled":"")+'><span class="option-number">'+(index+1)+'</span><span class="option-text">'+esc(o.text)+'</span>'+(correct?'<span class="option-label">정답</span>':wrong?'<span class="option-label">선택</span>':"")+'</button>';
  }).join("")+'</div>';
}
function feedback(q,entry,selection) {
  const correct=selection===q.answer_id, answer=q.options.find(o=>o.id===q.answer_id);
  return '<section class="feedback" id="answer-feedback"><div class="feedback-title '+(correct?"":"wrong")+'"><strong>'+ (correct?"✓ 정답입니다":selection?"다시 확인해 보세요":"미응답")+'</strong>'+pill("정답 "+(entry.options.indexOf(q.answer_id)+1)+"번", "green")+'</div><p><strong>정답</strong> '+esc(answer.text)+'</p>'+(selection&&selection!==q.answer_id?'<p><strong>선택한 보기</strong> '+esc(q.options.find(o=>o.id===selection)?.text)+'</p>':"")+
    '<h4>풀이</h4>'+ (q.solution.length>1?'<ol>'+q.solution.map(s=>'<li>'+inline(s)+'</li>').join("")+'</ol>':'<p>'+inline(q.solution[0]||"")+'</p>')+
    '<h4>보기별 이유</h4><div class="reason-list">'+entry.options.map((id,i)=>{
      const o=q.options.find(o=>o.id===id);return '<div class="reason '+(o.correct?"correct":selection===id?"wrong":"")+'"><span>'+(i+1)+'번 '+(o.correct?"정답":"오답")+'</span><p>'+inline(o.reason)+'</p></div>';
    }).join("")+'</div><h4>핵심 개념</h4><p>'+esc(q.concept)+'</p><div class="feedback-links">'+button("관련 이론 읽기 →","lesson",{id:lessonKey(q)},"secondary")+button("유사 문제 연습","similar",{id:q.id},"secondary")+'</div><details><summary>출처 및 검증 기록</summary><p class="stat-hint">'+esc(q.id)+" · 버전 "+q.version+'</p><p class="stat-hint">'+esc(q.verification)+'</p>'+sourceList(q.basis)+'</details></section>';
}
function mapMarkup(s) {
  return '<div class="map-grid">'+s.queue.map((entry,i)=>{
    const a=s.answers[entry.id], q=qOf(entry.id);
    const classes=["map-cell",a?"answered":"",i===s.index?"current":"",s.flags[entry.id]?"flagged":"",s.graded[entry.id]&&a!==q.answer_id?"wrong":""].filter(Boolean).join(" ");
    return '<button class="'+classes+'" data-action="question-index" data-index="'+i+'" aria-label="'+(i+1)+'번 문항'+(a?" 답 선택됨":" 미응답")+'">'+(i+1)+'</button>';
  }).join("")+'</div><div class="map-key"><span>미응답</span><span>응답</span><span>검토</span></div>';
}
function renderQuiz() {
  const s=activeSession();if(!s)return empty("진행 중인 학습이 없습니다.","단원별 퀴즈나 모의고사를 시작할 수 있습니다.",button("퀴즈 시작","navigate",{page:"practice"}));
  if(!sessionValid(s))return empty("문제은행이 업데이트되었습니다.","기존 시험의 문항 버전이 달라져 새 세션이 필요합니다.",button("이 세션 종료","discard-session",{},"secondary"));
  s.index=clamp(s.index||0,0,s.queue.length-1);
  const entry=s.queue[s.index],q=qOf(entry.id),choice=s.answers[q.id],graded=!!s.graded[q.id],isExam=s.mode==="exam";
  const responded=Object.keys(s.answers).length;
  const correct=s.queue.filter(e=>s.graded[e.id]&&s.answers[e.id]===qOf(e.id).answer_id).length;
  const mark=s.flags[q.id]?"검토 해제":"검토 표시";
  const right=(!isExam&&!graded)?button("정답 확인","grade",{},"primary"):s.index===s.queue.length-1?button(isExam?"시험 제출":"학습 완료","finish",{},"primary"):button("다음 문항 →","next",{},"primary");
  return pageHead(s.label,isExam?"시험 모드 · 제출 후 채점":"연습 모드 · 문항별 해설",button("나중에 이어 풀기","navigate",{page:"home"},"secondary"))+
    '<div class="quiz-layout"><section class="panel quiz-panel"><div class="question-top"><span class="question-index">문제 '+(s.index+1)+" / "+s.queue.length+'</span><div>'+button(bookmarked(q.id)?"★ 북마크":"☆ 북마크","bookmark",{id:q.id},"secondary")+'</div></div>'+progressBar(isExam?responded:Object.keys(s.graded).length,s.queue.length)+
    '<div class="question-meta" style="margin-top:18px">'+pill(unitName(q.subject,q.unit))+pill(q.item_name)+'</div><div class="question-stem">'+questionText(q.question)+'</div>'+choiceMarkup(q,entry,choice,!isExam&&graded,!isExam&&graded)+
    (!isExam&&graded?feedback(q,entry,choice):"")+
    '<div class="quiz-actions"><div>'+ (s.index>0?button("← 이전","prev",{},"secondary"):disabledButton("← 이전"))+button(mark,"flag",{},"secondary")+'</div><div>'+(s.index<s.queue.length-1&&!isExam&&!graded?button("건너뛰기","next",{},"ghost-button"):"")+right+'</div></div></section>'+
    '<aside class="panel question-map"><div class="panel-title"><h3>'+(isExam?"남은 시간":"진행 상태")+'</h3>'+pill(responded+"/"+s.queue.length)+'</div>'+(isExam?'<div class="timer" id="timer">'+fmtTime(Math.max(0,Math.ceil((s.deadline-Date.now())/1000)))+'</div>':'<div class="stat-value" style="font-size:1.4rem">'+Object.keys(s.graded).length+'<small> 완료 · '+correct+' 정답</small></div>')+'<div class="section-head"><h3>문항 이동</h3></div>'+mapMarkup(s)+'<div class="form-actions">'+button(isExam?"시험 제출":"학습 종료","finish",{},"secondary")+'</div></aside></div>';
}
function calculateResult(s,ex) {
  const bySubject=ex.subjects.map(sub=>{
    const entries=s.queue.filter(e=>qOf(e.id,ex)?.subject===sub.id);
    const graded=entries.filter(e=>s.mode==="exam"||s.graded[e.id]);
    const correct=graded.filter(e=>s.answers[e.id]===qOf(e.id,ex).answer_id).length;
    return {id:sub.id,name:sub.name,total:graded.length,correct,score:graded.length?100*correct/graded.length:0};
  });
  const total=bySubject.reduce((n,g)=>n+g.total,0),correct=bySubject.reduce((n,g)=>n+g.correct,0);
  const score=total?100*correct/total:0;
  return {bySubject,total,correct,score,passed:s.mode==="exam"&&score>=ex.passScore&&(ex.subjectMin===null||bySubject.every(g=>g.score>=ex.subjectMin))};
}
function finishSession(ex=exam,expired=false,navigate=true) {
  const s=state.active[ex.id];
  if(!s||!sessionValid(s,ex))return;
  for(const entry of s.queue){
    if(s.mode==="exam"||s.answers[entry.id])recordAttempt(s,qOf(entry.id,ex),s.answers[entry.id]);
  }
  const result=calculateResult(s,ex);
  const history={id:s.id,exam:ex.id,mode:s.mode,label:s.label,at:stamp(),started:s.started,
    duration:Math.max(0,Math.round((Math.min(Date.now(),s.deadline||Date.now())-s.started)/1000)),
    queue:s.queue,answers:s.answers,graded:s.graded,flags:s.flags,...result,expired,
    snapshots:s.queue.map(e=>{const q=qOf(e.id,ex);return {id:q.id,subject:q.subject,concept:q.concept,question:q.question,answerText:q.options.find(o=>o.id===q.answer_id).text,
      selectedText:q.options.find(o=>o.id===s.answers[q.id])?.text||"",correct:s.answers[q.id]===q.answer_id};})};
  state.history.push(history);delete state.active[ex.id];save();
  if(navigate){resultFilter="all";go("result",history.id);if(expired)toast("제한 시간이 종료되어 시험을 제출했습니다.");}
}
function getHistory(id) {return state.history.find(h=>h.id===id&&h.exam===exam.id);}
function renderResult(id) {
  const h=getHistory(id);if(!h)return empty("결과를 찾을 수 없습니다.","학습 기록을 확인하세요.");
  const title=h.mode==="exam"?(h.passed?"합격 기준 충족":"합격 기준 미달"):"퀴즈 결과";
  let html='<button class="back-link" data-action="navigate" data-page="history">← 학습 기록</button>'+pageHead(h.label,fmtDate(h.at)+" · "+fmtTime(h.duration)+" 소요")+
    '<div class="result-hero '+(h.mode==="exam"&&!h.passed?"failed":"")+'"><div><h2>'+title+'</h2><p>'+h.correct+' / '+h.total+' 정답 · 미응답 '+(h.queue.length-Object.keys(h.answers).length)+'문항</p></div><div class="result-score">'+Math.round(h.score)+'<small style="font-size:1rem">점</small></div></div>';
  if(h.mode==="exam"){
    html+='<section class="panel"><div class="panel-title"><h2>과목별 성적</h2></div><div class="table-wrap"><table><thead><tr><th>과목</th><th>정답</th><th>점수</th><th>판정</th></tr></thead><tbody>'+h.bySubject.map(s=>'<tr><td>'+esc(s.name)+'</td><td>'+s.correct+'/'+s.total+'</td><td>'+Math.round(s.score)+'</td><td>'+(exam.subjectMin!==null?(s.score<exam.subjectMin?pill("과락","red"):pill("충족","green")):(s.score<exam.passScore?pill("미달","red"):pill("충족","green")))+'</td></tr>').join("")+'</tbody></table></div></section>';
  }
  const wrong=h.snapshots.filter(s=>!s.correct&&h.graded[s.id]).map(s=>qOf(s.id)).filter(Boolean);
  html+='<div class="section-head"><h2>문항별 결과</h2>'+ (wrong.length?button("틀린 문제 다시 풀기","retry-result",{id},"secondary"):"")+'</div><div class="filter-row">'+[["all","전체"],["wrong","오답"],["correct","정답"],["unanswered","미응답"]].map(([v,t])=>button(t,"result-filter",{id:v},"chip "+(resultFilter===v?"active":""))).join("")+'</div><div class="result-list">';
  for(const [index,entry] of h.queue.entries()){
    const snap=h.snapshots[index], answered=!!h.answers[entry.id], correct=!!snap.correct;
    if(resultFilter==="wrong"&&(!answered||correct)||resultFilter==="correct"&&!correct||resultFilter==="unanswered"&&answered)continue;
    html+='<button class="result-row" data-action="result-question" data-id="'+esc(id)+'" data-index="'+index+'"><span><strong>'+ (index+1)+'. '+esc(snap.concept)+'</strong><small>'+esc(subjectName(snap.subject))+'</small></span>'+pill(!answered?"미응답":correct?"정답":"오답",!answered?"":correct?"green":"red")+'</button>';
  }
  return html+'</div>';
}
function renderResultQuestion(arg) {
  const [id,indexStr]=arg.split("/"),h=getHistory(id),index=Number(indexStr);
  if(!h||!h.queue[index])return empty("결과를 찾을 수 없습니다.","학습 기록으로 돌아가세요.");
  const entry=h.queue[index],q=qOf(entry.id),snap=h.snapshots[index];
  let html='<button class="back-link" data-action="result" data-id="'+id+'">← 시험 결과</button>'+pageHead((index+1)+"번 문항",snap.concept);
  if(!q||q.version!==entry.version)return html+notice("풀이한 이후에 문항이 수정되었거나 제외되었습니다. 저장된 당시 기록을 표시합니다.")+'<section class="panel" style="margin-top:12px"><div class="question-stem">'+questionText(snap.question)+'</div><p>당시 선택 '+esc(snap.selectedText||"미응답")+'</p><p>당시 정답 '+esc(snap.answerText)+'</p></section>';
  return html+'<section class="panel quiz-panel"><div class="question-stem">'+questionText(q.question)+'</div>'+choiceMarkup(q,entry,h.answers[q.id],true,true)+feedback(q,entry,h.answers[q.id])+'<div class="quiz-actions">'+(index?button("← 이전","result-question",{id,index:index-1},"secondary"):"<span></span>")+(index<h.queue.length-1?button("다음 →","result-question",{id,index:index+1}):"")+'</div></section>';
}
function reviewQuestions(filter=reviewFilter) {
  const latest=latestAttempts();
  return exam.questions.filter(q=>filter==="bookmarks"?bookmarked(q.id):latest.has(q.id)&&!latest.get(q.id).correct);
}
function renderReview() {
  const list=reviewQuestions();
  return pageHead("오답·북마크","놓친 개념과 다시 보고 싶은 문제를 복습합니다.")+
    '<div class="filter-row">'+button("오답 "+reviewQuestions("wrong").length,"review-filter",{id:"wrong"},"chip "+(reviewFilter==="wrong"?"active":""))+button("북마크 "+reviewQuestions("bookmarks").length,"review-filter",{id:"bookmarks"},"chip "+(reviewFilter==="bookmarks"?"active":""))+'</div>'+
    (list.length?'<div class="section-head"><h2>'+list.length+'문항</h2>'+button("모두 다시 풀기","review-start")+'</div><div class="result-list">'+list.map(q=>'<div class="result-row"><span><strong>'+esc(q.concept)+'</strong><small>'+esc(unitName(q.subject,q.unit)+" · "+q.item_name)+'</small></span><div style="display:flex;gap:5px">'+button("풀기","single",{id:q.id},"secondary")+(reviewFilter==="bookmarks"?button("★","bookmark",{id:q.id},"ghost-button"):"")+'</div></div>').join("")+'</div>':empty(reviewFilter==="wrong"?"복습할 오답이 없습니다.":"북마크한 문항이 없습니다.",reviewFilter==="wrong"?"퀴즈를 풀면 틀린 문항이 여기에 저장됩니다.":"문제를 풀면서 별표를 눌러 저장하세요.",button("문제 연습","navigate",{page:"practice"})));
}
function renderHistory() {
  const s=examStats(), history=state.history.filter(h=>h.exam===exam.id).slice().reverse();
  let html=pageHead("학습 기록","현재 종목의 이론 진도와 풀이 기록입니다.")+
    '<div class="stats-grid" style="margin-top:0">'+stat("학습한 이론",s.learned+"<small> / "+exam.lessons.length+"</small>","세세항목 완료")+stat("푼 문제",s.totalAttempts+"<small> 문항</small>","중복 제외 최근 풀이")+stat("정답률",s.totalAttempts?pct(s.correct,s.totalAttempts)+"%":"—","최근 풀이 기준")+stat("학습 세션",history.length+"<small> 회</small>","퀴즈·모의고사 완료")+'</div>'+
    '<div class="section-head"><h2>과목별 진도</h2></div><section class="panel">';
  for(const sub of exam.subjects){
    const lessons=exam.lessons.filter(l=>l.subject===sub.id),questions=exam.questions.filter(q=>q.subject===sub.id),latest=latestAttempts();
    const done=lessons.filter(l=>learned(l.id)).length, tried=questions.filter(q=>latest.has(q.id)), correct=tried.filter(q=>latest.get(q.id).correct).length;
    html+='<div class="settings-row"><span><strong>'+esc(sub.name)+'</strong><p>이론 '+done+'/'+lessons.length+' · 문제 '+tried.length+'/'+questions.length+'</p></span><div style="width:95px;text-align:right"><strong>'+(tried.length?pct(correct,tried.length)+"%":"—")+'</strong>'+progressBar(done,lessons.length)+'</div></div>';
  }
  return html+'</section><div class="section-head"><h2>완료한 학습</h2><p>'+history.length+'회</p></div>'+(history.length?'<div class="result-list">'+history.map(h=>'<button class="result-row" data-action="result" data-id="'+esc(h.id)+'"><span><strong>'+esc(h.label)+'</strong><small>'+esc(fmtDate(h.at))+' · '+h.correct+'/'+h.total+' 정답</small></span>'+pill(Math.round(h.score)+"점",h.mode==="exam"&&!h.passed?"amber":"green")+'</button>').join("")+'</div>':empty("완료한 학습 기록이 없습니다.","문제를 풀고 제출하면 결과가 여기에 저장됩니다."));
}
function renderSettings() {
  return pageHead("설정","화면 표시와 학습 기록 관리")+
    '<div class="form-grid"><section class="panel"><div class="panel-title"><h2>화면</h2></div><div class="settings-row"><div><strong>테마</strong><p>밝은 화면과 다크 모드</p></div>'+button(state.theme==="dark"?"밝게":"어둡게","theme",{},"secondary")+'</div><div class="settings-row"><div><strong>글자 크기</strong><p>'+state.font+'px</p></div><div style="display:flex;gap:5px">'+button("−","font",{delta:-1},"secondary")+button("+","font",{delta:1},"secondary")+'</div></div></section>'+
    '<section class="panel"><div class="panel-title"><h2>학습 기록</h2></div><div class="settings-row"><div><strong>백업 다운로드</strong><p>모든 종목의 진도·오답·시험 기록</p></div>'+button("내보내기","export",{},"secondary")+'</div><div class="settings-row"><div><strong>백업 복원</strong><p>저장해 둔 JSON 파일에서 복원</p></div>'+button("불러오기","import",{},"secondary")+'</div><div class="status-note">'+notice("기록은 현재 브라우저에 저장됩니다. 다른 기기로 옮길 때 백업과 복원을 사용할 수 있습니다.",true)+'</div></section>'+
    '<section class="panel"><div class="panel-title"><h2>자료 현황</h2></div>'+catalog.exams.map(e=>'<div class="settings-row"><span><strong>'+esc(e.name)+'</strong><p>이론 '+e.lessons.length+'개 · 문제 '+e.questions.length+'/'+e.totalQuestions+'개</p></span>'+pill(e.questions.length?"학습 가능":"이론 제공",e.questions.length?"green":"amber")+'</div>').join("")+'</section>'+
    '<section class="panel"><div class="panel-title"><h2>오프라인 학습</h2></div><p class="stat-hint">'+(window.isSecureContext&&"serviceWorker" in navigator?"첫 접속 후 자료가 캐시되면 오프라인에서도 사용할 수 있습니다.":"오프라인 기능은 HTTPS 또는 localhost 환경에서 사용할 수 있습니다.")+'</p><div class="status-note">'+notice("아이폰에서는 Safari 공유 메뉴에서 홈 화면에 추가할 수 있습니다.",true)+'</div></section></div>';
}
function render() {
  if(!catalog)return;
  renderShell();
  const pages={home:renderHome,theory:renderTheory,unit:()=>renderUnit(route.arg),lesson:()=>renderLesson(route.arg),
    practice:renderPractice,exam:renderExam,quiz:renderQuiz,review:renderReview,history:renderHistory,
    result:()=>renderResult(route.arg),"result-question":()=>renderResultQuestion(route.arg),settings:renderSettings};
  $("main").innerHTML=(pages[route.page]||renderHome)();
}
function selectChoice(id) {
  const s=activeSession();if(!sessionValid(s))return;
  const entry=s.queue[s.index];
  if(s.mode==="practice"&&s.graded[entry.id])return;
  if(!entry.options.includes(id))return;
  s.answers[entry.id]=id;save();render();
}
function moveQuestion(index) {const s=activeSession();if(!s)return;s.index=clamp(index,0,s.queue.length-1);save();render();window.scrollTo({top:0,behavior:"instant"});}
function grade() {
  const s=activeSession();if(!sessionValid(s)||s.mode!=="practice")return;
  const q=qOf(s.queue[s.index].id),choice=s.answers[q.id];
  if(!choice){toast("정답을 확인하려면 보기를 선택하세요.");return;}
  recordAttempt(s,q,choice);save();render();
  requestAnimationFrame(()=>$("answer-feedback")?.scrollIntoView({block:"nearest",behavior:"smooth"}));
}
function handleAction(el) {
  const {action,id,page,exam:course,index,delta}=el.dataset;
  switch(action) {
    case "navigate": go(page);break;
    case "course": selectExam(course);go("home");break;
    case "unit": go("unit",id);break;
    case "lesson": go("lesson",id);break;
    case "mark-lesson": {
      const key=keyFor(exam.id,id);
      if(state.completed[key])delete state.completed[key];else state.completed[key]=stamp();
      save();render();break;
    }
    case "theory-filter": theoryFilter=id;search="";render();break;
    case "search": search=$("theory-search")?.value||"";render();break;
    case "unit-practice": practiceUnit=id;go("practice");break;
    case "lesson-practice": {
      const pool=practiceQuestions().filter(q=>lessonKey(q)===id);
      startPractice(pool,currentLesson(id)?.title||"개념 퀴즈","all");break;
    }
    case "start-practice": {
      const pool=practiceQuestions().filter(q=>practiceUnit==="all"||unitKey(q.subject,q.unit)===practiceUnit);
      const [sub,u]=practiceUnit.split("/");
      startPractice(pool,practiceUnit==="all"?"전체 단원 연습":unitName(sub,u));break;
    }
    case "exam-set": chosenSet=id;render();break;
    case "start-exam": startExam();break;
    case "resume": go("quiz");break;
    case "discard-session": if(confirm("진행 중인 세션을 종료할까요?")){delete state.active[exam.id];save();go("home");}break;
    case "choose": selectChoice(id);break;
    case "grade": grade();break;
    case "prev": moveQuestion(activeSession().index-1);break;
    case "next": moveQuestion(activeSession().index+1);break;
    case "question-index": moveQuestion(Number(index));break;
    case "flag": {
      const s=activeSession(),qid=s.queue[s.index].id;
      if(s.flags[qid])delete s.flags[qid];else s.flags[qid]=true;
      save();render();break;
    }
    case "finish": {
      const s=activeSession();if(!s||!sessionValid(s))break;
      const remaining=s.queue.length-Object.keys(s.answers).length;
      if(s.mode==="exam"||remaining>0)if(!confirm(remaining+"문항이 미응답입니다. "+(s.mode==="exam"?"시험을 제출할까요?":"학습을 종료할까요?")))break;
      finishSession();break;
    }
    case "bookmark": {
      const key=keyFor(exam.id,id);
      if(state.bookmarks[key]){delete state.bookmarks[key];toast("북마크 해제");}else{state.bookmarks[key]=stamp();toast("북마크에 저장했습니다.");}
      save();render();break;
    }
    case "similar": {
      const q=qOf(id);if(q)startPractice(practiceQuestions().filter(x=>x.id!==id&&lessonKey(x)===lessonKey(q)),q.item_name,"all");break;
    }
    case "review-filter": reviewFilter=id;render();break;
    case "review-start": startPractice(reviewQuestions(),reviewFilter==="wrong"?"오답 다시 풀기":"북마크 복습","all");break;
    case "single": {const q=qOf(id);if(q)startSession("practice",[q],"문항 복습");break;}
    case "result": resultFilter="all";go("result",id);break;
    case "result-question": go("result-question",id+"/"+index);break;
    case "result-filter": resultFilter=id;render();break;
    case "retry-result": {
      const h=getHistory(id),list=h?.snapshots.filter(q=>!q.correct&&h.graded[q.id]).map(q=>qOf(q.id)).filter(Boolean)||[];
      startPractice(list,"오답 다시 풀기","all");break;
    }
    case "theme": state.theme=state.theme==="dark"?"light":"dark";save();renderShell();break;
    case "font": state.font=clamp((Number(state.font)||16)+Number(delta),14,20);save();render();break;
    case "export": {
      const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});
      const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="CBT-학습기록-"+new Date().toISOString().slice(0,10)+".json";a.click();
      setTimeout(()=>URL.revokeObjectURL(url),3000);break;
    }
    case "import": $("import-file").click();break;
  }
}
document.addEventListener("click",e=>{const el=e.target.closest("[data-action]");if(el&&!el.disabled&&catalog){e.preventDefault();handleAction(el);}});
$("theme-toggle").addEventListener("click",()=>{state.theme=state.theme==="dark"?"light":"dark";save();renderShell();});
document.addEventListener("change",e=>{
  if(e.target.id==="mobile-course"){selectExam(e.target.value);go("home");}
  if(e.target.id==="practice-unit"){practiceUnit=e.target.value;render();}
  if(e.target.id==="practice-count"){practiceCount=e.target.value;render();}
  if(e.target.id==="practice-order"){practiceOrder=e.target.value;}
});
document.addEventListener("keydown",e=>{
  if(e.key==="Enter"&&e.target.id==="theory-search"){search=e.target.value;render();return;}
  if(route.page==="quiz"&&!["INPUT","TEXTAREA","SELECT","BUTTON"].includes(e.target.tagName)){
    const s=activeSession(),entry=s?.queue[s.index];
    if(entry&&/^[1-4]$/.test(e.key)){e.preventDefault();selectChoice(entry.options[Number(e.key)-1]);}
  }
});
$("import-file").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(!validState(data)||!data.attempts.every(a=>a&&typeof a.qid==="string"&&typeof a.exam==="string"&&typeof a.correct==="boolean")||
      !data.history.every(h=>h&&typeof h.id==="string"&&Array.isArray(h.queue)&&Array.isArray(h.snapshots)&&Array.isArray(h.bySubject)&&h.answers&&h.graded))throw Error("형식");
    if(confirm("현재 기록을 선택한 백업 파일로 복원할까요?")){state={...defaults(),...data};selectExam(data.exam);save();go("home");toast("학습 기록을 복원했습니다.");}
  }catch{toast("올바른 학습 기록 JSON 파일을 선택해 주세요.");}
});
function tick() {
  if(!catalog)return;
  for(const ex of catalog.exams){
    const s=state.active[ex.id];
    if(s?.mode==="exam"&&s.deadline<=Date.now()&&sessionValid(s,ex))finishSession(ex,true,ex.id===exam.id&&route.page==="quiz");
  }
  const s=activeSession(),timer=$("timer");
  if(timer&&s?.mode==="exam"){const seconds=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));timer.textContent=fmtTime(seconds);timer.classList.toggle("urgent",seconds<=60);}
}
window.addEventListener("hashchange",()=>{parseRoute();render();window.scrollTo({top:0,behavior:"instant"});});
window.addEventListener("online",()=>catalog&&renderShell());window.addEventListener("offline",()=>catalog&&renderShell());
document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick();});
async function init() {
  try {
    const response=await fetch("./data/catalog.json");
    if(!response.ok)throw new Error("자료 파일 없음");
    catalog=await response.json();selectExam(state.exam);parseRoute();render();tick();
    setInterval(tick,1000);
    if("serviceWorker" in navigator&&window.isSecureContext)navigator.serviceWorker.register("./sw.js").catch(()=>{});
  } catch(error) {
    $("main").innerHTML=empty("학습 자료를 열 수 없습니다.","로컬 웹 서버를 실행하고 새로고침해 주세요.",'<button class="primary" onclick="location.reload()">다시 불러오기</button>');
    console.error(error);
  }
}
init();
