import katex from './vendor/katex.mjs';
import {lectureParts,combine,isCode} from './technical.js';
import {outline,localStudy,practice,studySource} from './study.js';
import {providers,validConfig,generate} from './byok.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const sample = `Тема 4. Производная и её приложения

Производная функции — это предел отношения приращения функции к приращению аргумента, когда приращение аргумента стремится к нулю. Геометрически производная равна угловому коэффициенту касательной к графику функции.

Производная суммы равна сумме производных: (f(x)+g(x))' = f'(x)+g'(x). Для произведения справедливо правило (f(x)g(x))' = f'(x)g(x)+f(x)g'(x).

Если производная функции положительна во всех точках интервала, то функция возрастает на этом интервале. Если производная отрицательна на всём интервале, функция убывает.

Критическая точка — это точка области определения функции, в которой производная равна нулю или не существует. Такие точки используются при исследовании функции на экстремум.

Во внутренней точке локального экстремума дифференцируемой функции выполняется условие f'(x₀)=0. Для стационарной точки применяется критерий второй производной. При f''(x₀)>0 наблюдается локальный минимум, при f''(x₀)<0 наблюдается локальный максимум.

Производная широко применяется в физике. Скорость движения тела определяется формулой v(t)=s'(t), а ускорение — формулой a(t)=v'(t)=s''(t).`;
let level = 1;
let result = null;
let active = 0;
let worker;
let attachment=null;
let byok=null;
const countQuestions=()=>Number($('#quizSize').value);
function attach(file){
  attachment=file;
  $('#upload').hidden=!!file;
  $('#attachment').hidden=!file;
  if(!file)return;
  $('#attachment b').textContent=file.name;
  const size=file.size>=1048576?`${(file.size/1048576).toFixed(2)} МБ`:file.size>=1024?`${(file.size/1024).toFixed(1)} КБ`:`${file.size} Б`;
  const pages=file.pages||Math.max(1,Math.ceil($('#lecture').value.length/1800));
  const unit=/\.pptx$/i.test(file.name)?'слайд.':'стр.';
  $('#attachment small').textContent=`${size} · ${file.pages?'':'≈ '}${pages} ${unit}`;
  $('#attachment small').title=file.pages?'':'Оценка из расчёта 1 800 символов на страницу';
}
$('#removeFile').onclick=()=>replaceText('');
const maxChars=1_000_000;
const limit=maxChars.toLocaleString('ru-RU');
function icon(name) { return `<svg aria-hidden="true"><use href="vendor/icons.svg#${name}"></use></svg>`; }
$$('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });

function setError(message) { const node = $('#error'); node.textContent = message; node.hidden = !message; }
function updateCount() {
  const n = $('#lecture').value.length;
  $('#count').textContent = `${n.toLocaleString('ru-RU')} / ${limit} символов`;
  $('#count').classList.toggle('over', n > maxChars);
}
function chooseLevel(index) {
  level = index;
  $$('#levels button').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
}
function setBusy(message) {
  $('#placeholder').hidden = true; $('#content').hidden = true; $('#meta').hidden = true; $('#busy').hidden = false; $('#progress').textContent = message;
}
function renderLatex(value,displayMode=true) {
  try { return katex.renderToString(value,{throwOnError:true,displayMode,trust:false,maxSize:10,maxExpand:300}); } catch { return escape(value); }
}
function escape(text) { return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'); }
function inline(text) {
  // Match raw text first, then escape prose and code separately from KaTeX output.
  const tokens=/`([^`\n]+)`|\$([^$\n]+)\$|\\\((.+?)\\\)|(?:\\(?:bar|hat|vec|overline)\{[^{}\n]+\}|\\frac\{[^{}\n]+\}\{[^{}\n]+\}|(?<![\p{L}\d_])[a-zA-Zα-ωΑ-Ω](?=[_^]))(?:[_^](?:\{[^{}\n]+\}|\d+|[a-zA-Zα-ω]))*(?![\p{L}\d_])/gu;
  let html='',offset=0;
  for(const m of text.matchAll(tokens)) {
    html+=escape(text.slice(offset,m.index));
    html+=m[1]?`<code>${escape(m[1])}</code>`:renderLatex(m[2]||m[3]||m[0],false);
    offset=m.index+m[0].length;
  }
  return html+escape(text.slice(offset));
}
function render() {
  $('#studyLinks').hidden=!result?.study;
  if(result?.study){
    $('#studyLinks [data-page="cards"]').innerHTML=icon('layers')+`Карточки · ${result.study.cards.length}`;
    $('#studyLinks [data-page="quiz"]').innerHTML=icon('list-checks')+`Тест · ${result.study.questions.length}`;
  }
  $('#examplesTab').hidden=!result?.examples?.length;
  $('#busy').hidden = true;
  $('#copy').disabled = !result || !sections()[active].length;
  $('#save').disabled = !result;
  $('#content').scrollTop = 0;
  if (!result) {
    $('#placeholder').hidden = false;
    $('#content').hidden = $('#meta').hidden = true;
    $('#placeholder h3').textContent = ['Здесь появится ваш конспект','Здесь появятся определения','Здесь появятся формулы'][active];
    return;
  }
  $('#busy').hidden = true; $('#placeholder').hidden = true; $('#content').hidden = false; $('#meta').hidden = false;
  if (active === 0) {
    const {chapters,points}=outline(result);
    const body=chapters.map((chapter,i)=>`<h3>${i+1}. ${inline(chapter.title)}</h3>`+chapter.items.map((item,j)=>`<h4>${i+1}.${j+1} ${inline(item.title)}</h4><p>${inline(item.text)}</p>`).join('')).join('');
    const highlights=`<h3>Основные тезисы</h3><ul>${points.map(p=>`<li>${inline(p)}</li>`).join('')}</ul>`;
    if(result.cloud) {
      $('#content').innerHTML='<h3>Краткое содержание</h3>'+result.summary.map(s=>`<p>${inline(s)}</p>`).join('')+body+highlights;
      $('#meta').textContent=result.modelName||'DeepSeek V4.1 Flash · Yandex AI Studio';
      return;
    }
    $('#content').innerHTML = result.total?body+highlights:result.summary.map(s=>`<p>${escape(s)}</p>`).join('');
    $('#meta').textContent = `Предложений в конспекте — ${result.summary.length} из ${result.total} · RuBERT-tiny2`;
    if (result.tokens) $('#meta').textContent+=` · Токенов обработано — ${result.tokens.toLocaleString('ru-RU')}`;
    if(!result.total) $('#meta').textContent='Локальный разбор материала';
  } else if (active === 2) {
    $('#content').innerHTML = result.formulas.length ? result.formulas.map(({formula,latex,key,symbols,meaning})=>`<div class="formula">${key?'<small>В конспекте</small>':''}${latex ? renderLatex(formula) : escape(formula)}</div>`+(symbols?`<p class="details"><strong>Обозначения</strong> ${inline(symbols)}<br><strong>Смысл и применение</strong> ${inline(meaning)}</p>`:'')).join('') : '<div class="empty"><p>Формулы не найдены. Проверьте, сохранились ли знаки равенства или разметка LaTeX.</p></div>';
    $('#meta').textContent = `Найдено формул: ${result.formulas.length}`;
  } else if(active===1) {
    $('#content').innerHTML = result.definitions.length ? result.definitions.map(({term,text})=>`<p><strong>${inline(term)}</strong>${inline(text.startsWith(term)?text.slice(term.length):' — '+text)}</p>`).join('') : '<div class="empty"><p>Определения не найдены.</p></div>';
    $('#meta').textContent = `Найдено определений: ${result.definitions.length}`;
  } else {
    $('#content').innerHTML=result.examples.map(e=>`<h3>${escape(e.title)}</h3>${e.code?`<pre><code>${escape(e.code)}</code></pre>`:''}<p>${inline(e.text)}</p>`).join('');
    $('#meta').textContent=`Примеры и алгоритмы · ${result.examples.length}`;
  }
}
let historyList = [];
try { historyList = JSON.parse(sessionStorage.getItem('lectum-history') || '[]'); } catch {}
function saveHistory() {
  historyList.unshift({text:$('#lecture').value,attachment, level, date:new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}), result});
  historyList.length = Math.min(10, historyList.length);
  persist();
}
function persist(){
  try { sessionStorage.setItem('lectum-history',JSON.stringify(historyList)); } catch { showToast('История доступна до перезагрузки страницы'); }
}
let toastTimer;
function showToast(text) { const t=$('#toast'); t.textContent=text; t.hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.hidden=true,2300); }

async function readPdf(file) {
  const pdfjsLib = await import('./vendor/pdf.min.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
  const doc = await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  const pages = [];
  let size=0;
  try {
    for (let i=1; i<=doc.numPages; i++) {
      setBusy(`Читаем страницу ${i} из ${doc.numPages}…`);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const lines=content.items.map(item=>(item.str||'')+(item.hasEOL?'\n':' ')).join('').split('\n');
      const text=lines.map((line,i)=>line.trimEnd()+
        (isCode(line)||isCode(lines[i+1]||'')||/[.!?:;{}]$/.test(line.trim())?'\n':' ')).join('');
      pages.push(text);
      size+=text.length;
      page.cleanup();
      if (size>maxChars) throw Error(`В PDF больше ${limit} символов. Разделите лекцию на части.`);
    }
  } finally { await doc.destroy(); }
  const text = pages.join('\n\n');
  if (!text.trim()) throw Error('В PDF нет текстового слоя. Загрузите PDF с распознаваемым текстом или вставьте текст вручную.');
  return {text,pages:pages.length};
}
async function openFile(file) {
  if (!file || $('#run').disabled) return;
  $('#file').value='';
  if (file.size > 100 * 1024 * 1024) { setError('Файл больше 100 МБ. Разделите его на части.'); return; }
  lock(true);
  setBusy('Читаем файл…');
  setError('');
  try {
    let text,pages=0;
    if (file.name.toLowerCase().endsWith('.txt')) {
      const buffer=await file.arrayBuffer();
      try { text=new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
      catch { text=new TextDecoder('windows-1251').decode(buffer); }
    }
    else if (/\.(docx|pptx)$/i.test(file.name)) {
      const {readOffice}=await import('./office.js');
      ({text,pages}=await readOffice(file,maxChars,setBusy));
    }
    else if (file.name.toLowerCase().endsWith('.pdf')) ({text,pages}=await readPdf(file));
    else throw Error('Поддерживаются PDF, DOCX, PPTX и TXT.');
    if (!text.trim()) throw Error('В файле не найден текст.');
    if (text.length>maxChars) throw Error(`В файле больше ${limit} символов. Разделите лекцию на части.`);
    replaceText(text);
    attach({name:file.name,size:file.size,pages});
    showToast(`Загружен файл «${file.name}»`);
  } catch (error) { setError(/[а-я]/iu.test(error.message) ? error.message : 'Не удалось прочитать файл. Проверьте формат документа и отсутствие пароля.'); }
  finally {lock(false);}
}

function lock(busy) {
  $('#mode').disabled=busy;
  $('#cancel').hidden=true;
  for (const b of $$('#source button, [data-page], #tabs button')) b.disabled=busy;
  if(busy) $('#studyLinks').hidden=true;
  $('#lecture').readOnly=busy;
  if (busy) $('#copy').disabled=$('#save').disabled=true;
  else render();
}
function sections() {
  const {chapters,points}=outline(result);
  const summary=result.cloud?['Краткое содержание',...result.summary]:[];
  chapters.forEach((chapter,i)=>{
    summary.push(`${i+1}. ${chapter.title}`);
    chapter.items.forEach((item,j)=>summary.push(`${i+1}.${j+1} ${item.title}\n${item.text}`));
  });
  summary.push('Основные тезисы',...points.map(p=>'• '+p));
  const rows=[summary,result.definitions.map(d=>d.text.startsWith(d.term)?d.text:d.term+' — '+d.text),result.formulas.map(f=>[f.formula,f.symbols,f.meaning].filter(Boolean).join('\n'))];
  if(result.examples?.length) rows.push(result.examples.map(e=>[e.title,e.code,e.text].filter(Boolean).join('\n')));
  return rows;
}
function tab(index) {
  active=index;
  $$('#tabs button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
  render();
}
function reset() {
  resume=null;
  result=null;
  updateCount();
  setError('');
  tab(0);
}
function replaceText(text) {
  attach(null);
  $('#lecture').value=text;
  $('#lecture').scrollTop=0;
  reset();
}
$('#lecture').addEventListener('input',()=>{if(!$('#lecture').value)attach(null);reset();});
$('#clear').addEventListener('click',()=>{ replaceText(''); $('#lecture').focus(); });
$('#example').addEventListener('click',()=>{ replaceText(sample); $('#lecture').focus(); });
$$('#levels button').forEach((button,i)=>button.onclick=()=>{
  if (level===i) return;
  chooseLevel(i);
  if(result && !cloudMode()) analyze();
});
$$('#tabs button').forEach((button,i)=>button.onclick=()=>tab(i));
$('#upload').addEventListener('click',()=>$('#file').click());
$('#file').addEventListener('change',event=>openFile(event.target.files[0]));
for (const type of ['dragenter','dragover']) $('#upload').addEventListener(type,event=>{event.preventDefault();$('#upload').classList.add('over')});
for (const type of ['dragleave','drop']) $('#upload').addEventListener(type,event=>{event.preventDefault();$('#upload').classList.remove('over')});
$('#upload').addEventListener('drop',event=>openFile(event.dataTransfer.files[0]));
function failed(message) {
  worker?.terminate();
  worker=undefined;
  lock(false);
  setError(message);
  $('#error').scrollIntoView({block:'nearest'});
}
const cloudMode=()=>$('#mode').value!=='local';
const byokMode=()=>$('#mode').value==='byok';
let controller;
let resume=null;
function showDraft(job) {
  if(job.outputs.length){
    result=combine(job.outputs);
    result.modelName=job.modelName;
    tab(0);
    $('#meta').textContent=`Черновик · готово частей ${job.outputs.length} из ${job.parts.length}`;
  }
}
const localServer=location.hostname==='127.0.0.1';
const mode=$('#mode'), provider=$('#byokProvider'), keyInput=$('#byokKey'), modelInput=$('#byokModel');
const deepOption=mode.querySelector('[value=cloud]');
deepOption.hidden=deepOption.disabled=true;
function displayMode(){
  const custom=byokMode()?byok:null;
  const offline=!cloudMode()||custom?.provider==='ollama';
  const service=custom?providers[custom.provider].name:'Yandex AI Studio';
  $('#notice').textContent=offline?(custom?'Генерация на этом компьютере через Ollama.':'Выбор предложений без генерации. Для связного конспекта подключите свою модель.'):`Материал будет передан в ${service}. Проверьте тариф.`;
  $('footer span').innerHTML=icon('lock-keyhole');
  $('footer span').append(offline?'Обработка на устройстве':'Обработка в '+service);
  $('#model').innerHTML=icon('brain-circuit');
  $('#model').append(custom?.model||(offline?'RuBERT-tiny2':'DeepSeek V4.1 Flash'));
}
function activate(config){
  byok=config;
  mode.options[2].textContent=config?config.model+' · '+providers[config.provider].name:'Подключить модель…';
  mode.value=config?'byok':'local';
  resume=null;
  displayMode();
}
function configure(){
  const p=providers[provider.value];
  keyInput.value='';
  modelInput.value=p.model;
  $('#byokHint').textContent=p.note;
  $('#byokHost').textContent=new URL(p.endpoint).host;
  $('#getKey').href=p.link;
  const offline=provider.value==='ollama';
  $('#getKey').textContent=offline?'Скачать Ollama':'Получить ключ';
  keyInput.parentElement.hidden=offline;
  $('#saveByok').disabled=!localServer && ['glm','ollama'].includes(provider.value);
  keyInput.disabled=$('#saveByok').disabled;
  $('#byokStatus').textContent=$('#saveByok').disabled?'Этот вариант доступен через Запуск.cmd.':'';
}
provider.onchange=configure;
configure();
displayMode();
$('#saveByok').onclick=()=>{
  const config={provider:provider.value,model:modelInput.value.trim(),key:keyInput.value.trim()};
  if(!validConfig(config)||config.key===config.model){
    $('#byokStatus').textContent=config.provider==='ollama'?'Выберите qwen3:4b, qwen3:8b или qwen3:1.7b.':'Введите идентификатор модели и API-ключ без пробелов.';return;
  }
  activate(config);keyInput.value='';
  $('#byokStatus').textContent='Выбрана модель '+config.model+'. Подключение проверится при создании конспекта.';
  navigate('home');showToast('Выбрана модель '+config.model);
};
$('#clearByok').onclick=()=>{keyInput.value='';activate(null);$('#byokStatus').textContent='Подключение удалено.';};
mode.onchange=()=>{
  if(byokMode()&&!byok){mode.value='local';navigate('settings');provider.focus();}
  displayMode();resume=null;
};
if(localServer){
  fetch('/api/lecture').then(r=>r.json()).then(({ready,ollama})=>{
    deepOption.hidden=deepOption.disabled=!ready;
    if(!byok && !$('#lecture').value && !$('#run').disabled && mode.value==='local'){
      if(ollama)activate({provider:'ollama',model:ollama,key:''});
      else if(ready) mode.value='cloud';
    }
    displayMode();
  }).catch(()=>{});
}

async function analyze(){
  const text=$('#lecture').value.trim();
  if (!text) { setError('Добавьте текст лекции или нажмите «Пример».'); return; }
  if ($('#lecture').value.length>maxChars) { setError(`Текст превышает ${limit} символов. Разделите лекцию на части.`); return; }
  const config=byokMode()?byok:null;
  if(byokMode()&&!config){navigate('settings');return;}
  const modelName=config?config.model+' · '+providers[config.provider].name:'DeepSeek V4.1 Flash · Yandex AI Studio';
  const offline=config?.provider==='ollama';
  const job=cloudMode()?(resume?.text===text && resume.level===level && resume.modelName===modelName ? resume : {text,level,modelName,parts:lectureParts(text,offline?6500:12000),outputs:[]}):null;
  if(job){
    const remaining=job.parts.length-job.outputs.length+Number(job.parts.length>1)+1;
    const start=job.outputs.length?`Продолжить с части ${job.outputs.length+1}? Готовые части сохранены.`:'Создать конспект?';
    if(!confirm(`${start} ${modelName}. ${offline?'Лекция обрабатывается на компьютере.':'Текст передаётся провайдеру. Возможны списания по тарифу.'} Запросов — ${remaining}, включая тест и карточки.`)) return;
  }
  setError(''); lock(true); setBusy('Подготавливаем нейросеть…');
  $('#cancel').hidden=false;
  if (matchMedia('(max-width:800px)').matches) $('#output').scrollIntoView({block:'start'});
  if(job){
    resume=job;
    const {parts,outputs}=job;
    controller=new AbortController();
    const {signal}=controller;
    async function ask(payload){
      if(config&&!localServer)return generate(config,{level,...payload},signal);
      const response=await fetch('/api/lecture',{method:'POST',signal,redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({level,...payload,config})});
      return response.json();
    }
    try {
      while(outputs.length<parts.length){
        const part=parts[outputs.length];
        setBusy(`${modelName} готовит конспект · часть ${outputs.length+1} из ${parts.length}`);
        const data=await ask({text:part});
        if(data.error){
          const index=outputs.length;
          const smaller=data.split && part.length>2400 ? lectureParts(part,Math.ceil(part.length*.58)).filter(s=>s.trim()) : [];
          if(smaller.length>1) parts.splice(index,1,...smaller);
          const hint=smaller.length>1?'Для повтора эта часть разделена на меньшие фрагменты. ':'';
          failed(`Часть ${index+1}. ${data.error} ${hint}Нажмите «Создать конспект», чтобы продолжить в этой вкладке.`);
          showDraft(job);
          return;
        }
        outputs.push(data.part);
      }
      const combined=combine(outputs);
      if(outputs.length>1){
        setBusy('Объединяем темы лекции в общий обзор…');
        const budget=Math.floor((offline?7000:40000)/outputs.length)-2;
        const notes=outputs.map(p=>p.overview.slice(0,budget)).join('\n\n');
        try {
          const data=await ask({text:notes,synthesis:true});
          if(!data.part) throw Error();
          combined.summary=[data.part.overview];
        } catch {
          if(signal.aborted) return;
          setError('Общий обзор не получен. Показаны краткие содержания отдельных частей.');
        }
      }
      resume=null;
      result=combined;
      combined.modelName=modelName;
      setBusy(`${modelName} составляет тест и карточки…`);
      try {
        const data=await ask({text:studySource(result,offline?7000:37500),study:countQuestions()});
        if(!data.study) throw Error(data.error||'');
        combined.study=data.study;
        combined.study.modelName=modelName;
      } catch(error) {
        if(signal.aborted)return;
        combined.study=localStudy(combined,text,countQuestions());
        setError((error.message||'Не удалось получить задания от модели.')+' Конспект готов, упражнения составлены локально.');
      }
      tab(0); lock(false); saveHistory();
    } catch {if(!signal.aborted) {failed('Связь прервалась. Нажмите «Создать конспект», чтобы продолжить.');showDraft(job);}}
    return;
  }
  const error='Не удалось загрузить модуль анализа. Обновите страницу и проверьте подключение к сайту.';
  try { worker ??= new Worker('./worker.js',{type:'module'}); }
  catch { failed(error); return; }
  worker.onerror=()=>failed(error);
  worker.onmessage = event => {
    if (event.data.status) { $('#progress').textContent=event.data.status; return; }
    if (event.data.error) { failed(event.data.error); return; }
    result=event.data.result;
    result.study=localStudy(result,text,countQuestions());
    lock(false);
    tab(0);
    saveHistory();
  };
  worker.postMessage({text,level});
}
$('#run').onclick=analyze;
$('#cancel').onclick=()=>{
  if(cloudMode()&&!resume&&result&&!result.study){
    result.study=localStudy(result,$('#lecture').value,countQuestions());
    saveHistory();
  }
  controller?.abort();
  worker?.terminate();
  worker=undefined;
  lock(false);
  if(resume) showDraft(resume);
  showToast('Анализ остановлен');
};
async function copyCurrent() {
  if (!result) return;
  const text=sections()[active].join('\n');
  try { await navigator.clipboard.writeText(text); showToast('Скопировано в буфер обмена'); } catch { showToast('Не удалось скопировать — выделите текст вручную'); }
}
$('#copy').addEventListener('click',copyCurrent);
const exportDialog=dialog('#export');
$('#save').onclick=()=>{
  $('#exportError').textContent='';
  $('#scope').value='all';
  $('#scope').options[1].disabled=!result.definitions.length;
  $('#scope').options[2].disabled=!result.formulas.length;
  exportDialog.showModal();
};
$('#download').onclick=async()=>{
  $('#download').disabled=true;
  try {
    const {download}=await import('./export.js');
    await download(sections(),$('#scope').value,$('#format').value);
    exportDialog.close();
  }catch(error){console.error(error);$('#exportError').textContent='Не удалось создать файл. Повторите скачивание.';}
  finally{$('#download').disabled=false;}
};
$('#theme').onclick=()=>{
  const dark=document.documentElement.classList.toggle('dark');
  $('#darkSetting').checked=dark;
  $('#theme').innerHTML=icon(dark?'sun':'moon');
  $('#theme').setAttribute('aria-label',dark?'Светлая тема':'Тёмная тема');
  try {localStorage.setItem('lectum-dark',dark);} catch {}
};
try {if (localStorage.getItem('lectum-dark')==='true') $('#theme').click();} catch {}
function dialog(id){const d=$(id); d.querySelector('.close').addEventListener('click',()=>d.close()); d.addEventListener('click',e=>{if(e.target===d)d.close()}); return d;}
const info=dialog('#info');
$('#help').addEventListener('click',()=>info.showModal());
function library(){
  $('#entries').innerHTML=historyList.length ? historyList.map((entry,i)=>`<div><button data-history="${i}">${escape(entry.attachment?.name||entry.text.slice(0,90))}<small>${escape(entry.date)} · ${$$('#levels button')[entry.level].textContent}</small></button><button data-delete="${i}" aria-label="Удалить лекцию">${icon('trash-2')}</button></div>`).join('') : '<p>Здесь появятся готовые конспекты. Откройте главную страницу и добавьте лекцию.</p>';
  $('#forget').hidden=!historyList.length;
}
$('#entries').onclick=event=>{
  const remove=event.target.closest('[data-delete]');
  if(remove){historyList.splice(+remove.dataset.delete,1);persist();library();return;}
  const b=event.target.closest('[data-history]');
  if(!b)return;
  const entry=historyList[+b.dataset.history];
  replaceText(entry.text);
  attach(entry.attachment);
  chooseLevel(entry.level);
  result=entry.result;
  result.study??=localStudy(result,entry.text,countQuestions());
  render();
  navigate('home');
};
$('#forget').onclick=()=>{
  historyList=[];
  try { sessionStorage.removeItem('lectum-history'); } catch {}
  $('#entries').innerHTML='<p>История пуста.</p>';
  $('#forget').hidden=true;
};
$('#model').addEventListener('click',()=>info.showModal());
function navigate(page){
  const btn=$(`#sidebar [data-page="${page}"]`);
  $('#crumb').textContent=btn.textContent;
  for(const link of $$('#sidebar button'))link.setAttribute('aria-current',link===btn?'page':'false');
  for(const panel of $$('.view'))panel.hidden=panel.id!==page;
  if(page==='library')library();
  if(page==='cards'||page==='quiz'){
    const panel=$(`#${page} section`);
    if(!result?.study) {
      panel.innerHTML='<h2>Выберите лекцию</h2><p>Сначала создайте конспект или откройте готовый в разделе «Мои лекции».</p><button class="primary">'+(historyList.length?'Мои лекции':'Добавить лекцию')+'</button>';
      panel.querySelector('button').onclick=()=>navigate(historyList.length?'library':'home');
    } else practice(panel,page,result.study,inline,icon,persist);
  }
  window.scrollTo(0,0);
}
for(const button of $$('[data-page]'))button.onclick=()=>navigate(button.dataset.page);
$('#darkSetting').onchange=()=>$('#theme').click();
try {
  $('#quiet').checked=localStorage.getItem('lectum-quiet')==='true';
  const count=localStorage.getItem('lectum-count');
  if(['10','15','20'].includes(count))$('#quizSize').value=count;
}catch{}
function preferences(){
  document.documentElement.classList.toggle('quiet',$('#quiet').checked);
  try {
    localStorage.setItem('lectum-quiet',$('#quiet').checked);
    localStorage.setItem('lectum-count',$('#quizSize').value);
  }catch{}
}
preferences();
$('#quiet').onchange=$('#quizSize').onchange=preferences;
document.addEventListener('keydown',()=>document.documentElement.classList.add('keyboard'));
document.addEventListener('pointerdown',()=>document.documentElement.classList.remove('keyboard'));
updateCount();
