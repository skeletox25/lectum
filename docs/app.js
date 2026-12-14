import katex from './vendor/katex.mjs';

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
function renderLatex(value) {
  try { return katex.renderToString(value,{throwOnError:true,displayMode:true,trust:false,maxSize:10,maxExpand:300}); } catch { return escape(value); }
}
function escape(text) { return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'); }
function render() {
  $('#busy').hidden = true;
  $('#copy').disabled = !result || !sections()[active].length;
  $('#save').disabled = !result;
  $('#content').scrollTop = 0;
  if (!result) {
    $('#placeholder').hidden = false;
    $('#content').hidden = $('#meta').hidden = true;
    $('#placeholder h3').textContent = ['Здесь появится ваш конспект','Здесь появятся формулы','Здесь появятся определения'][active];
    return;
  }
  $('#busy').hidden = true; $('#placeholder').hidden = true; $('#content').hidden = false; $('#meta').hidden = false;
  if (active === 0) {
    $('#content').innerHTML = result.summary.map((s,i)=>`<p><strong>${i+1}.</strong> ${escape(s)}</p>`).join('');
    $('#meta').textContent = `Предложений в конспекте — ${result.summary.length} из ${result.total} · RuBERT-tiny2`;
    if (result.tokens) $('#meta').textContent+=` · Токенов обработано — ${result.tokens.toLocaleString('ru-RU')}`;
  } else if (active === 1) {
    $('#content').innerHTML = result.formulas.length ? result.formulas.map(({formula,latex,key})=>`<div class="formula">${key?'<small>В конспекте</small>':''}${latex ? renderLatex(formula) : escape(formula)}</div>`).join('') : '<div class="empty"><p>Формулы не найдены. Проверьте, сохранились ли знаки равенства или разметка LaTeX.</p></div>';
    $('#meta').textContent = `Найдено формул: ${result.formulas.length}`;
  } else {
    $('#content').innerHTML = result.definitions.length ? result.definitions.map(({term,text})=>`<p>${escape(text).replace(escape(term),()=>`<strong>${escape(term)}</strong>`)}</p>`).join('') : '<div class="empty"><p>Определения не найдены. Проверьте, что в тексте есть конструкции «это», «называется» или «понимают».</p></div>';
    $('#meta').textContent = `Найдено определений: ${result.definitions.length}`;
  }
}
let historyList = [];
try { historyList = JSON.parse(sessionStorage.getItem('lectum-history') || '[]'); } catch {}
function saveHistory() {
  historyList.unshift({text:$('#lecture').value, level, date:new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}), result});
  historyList.length = Math.min(10, historyList.length);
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
      const text=content.items.map(item=>item.str).join(' ');
      pages.push(text);
      size+=text.length;
      page.cleanup();
      if (size>maxChars) throw Error(`В PDF больше ${limit} символов. Разделите лекцию на части.`);
    }
  } finally { await doc.destroy(); }
  const text = pages.join('\n\n');
  if (!text.trim()) throw Error('В PDF нет текстового слоя. Загрузите PDF с распознаваемым текстом или вставьте текст вручную.');
  return text;
}
async function openFile(file) {
  if (!file || $('#run').disabled) return;
  $('#file').value='';
  if (file.size > 100 * 1024 * 1024) { setError('Файл больше 100 МБ. Разделите его на части.'); return; }
  lock(true);
  setBusy('Читаем файл…');
  setError('');
  try {
    let text;
    if (file.name.toLowerCase().endsWith('.txt')) {
      const buffer=await file.arrayBuffer();
      try { text=new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
      catch { text=new TextDecoder('windows-1251').decode(buffer); }
    }
    else if (/\.(docx|pptx)$/i.test(file.name)) {
      const {readOffice}=await import('./office.js');
      text=await readOffice(file,maxChars,setBusy);
    }
    else if (file.name.toLowerCase().endsWith('.pdf')) text = await readPdf(file);
    else throw Error('Поддерживаются PDF, DOCX, PPTX и TXT.');
    if (!text.trim()) throw Error('В файле не найден текст.');
    if (text.length>maxChars) throw Error(`В файле больше ${limit} символов. Разделите лекцию на части.`);
    replaceText(text);
    showToast(`Загружен файл «${file.name}»`);
  } catch (error) { setError(/[а-я]/iu.test(error.message) ? error.message : 'Не удалось прочитать файл. Проверьте формат документа и отсутствие пароля.'); }
  finally {lock(false);}
}

function lock(busy) {
  $('#cancel').hidden=true;
  for (const b of $$('#source button, #history, #tabs button')) b.disabled=busy;
  $('#lecture').readOnly=busy;
  if (busy) $('#copy').disabled=$('#save').disabled=true;
  else render();
}
function sections() {
  return [result.summary,result.formulas.map(f=>f.formula),result.definitions.map(d=>d.text)];
}
function tab(index) {
  active=index;
  $$('#tabs button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
  render();
}
function reset() {
  result=null;
  updateCount();
  setError('');
  tab(0);
}
function replaceText(text) {
  $('#lecture').value=text;
  $('#lecture').scrollTop=0;
  reset();
}
$('#lecture').addEventListener('input', reset);
$('#clear').addEventListener('click',()=>{ replaceText(''); $('#lecture').focus(); });
$('#example').addEventListener('click',()=>{ replaceText(sample); $('#lecture').focus(); });
$$('#levels button').forEach((button,i)=>button.onclick=()=>{
  if (level===i) return;
  chooseLevel(i);
  if(result) analyze();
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
function analyze(){
  const text=$('#lecture').value.trim();
  if (!text) { setError('Добавьте текст лекции или нажмите «Пример».'); return; }
  if ($('#lecture').value.length>maxChars) { setError(`Текст превышает ${limit} символов. Разделите лекцию на части.`); return; }
  setError(''); lock(true); setBusy('Подготавливаем нейросеть…');
  $('#cancel').hidden=false;
  if (matchMedia('(max-width:800px)').matches) $('#output').scrollIntoView({block:'start'});
  const error='Не удалось загрузить модуль анализа. Обновите страницу и проверьте подключение к сайту.';
  try { worker ??= new Worker('./worker.js',{type:'module'}); }
  catch { failed(error); return; }
  worker.onerror=()=>failed(error);
  worker.onmessage = event => {
    if (event.data.status) { $('#progress').textContent=event.data.status; return; }
    if (event.data.error) { failed(event.data.error); return; }
    result=event.data.result;
    lock(false);
    tab(0);
    saveHistory();
  };
  worker.postMessage({text,level});
}
$('#run').onclick=analyze;
$('#cancel').onclick=()=>{
  worker?.terminate();
  worker=undefined;
  lock(false);
  showToast('Анализ остановлен');
};
async function copyCurrent() {
  if (!result) return;
  const text=sections()[active].join('\n');
  try { await navigator.clipboard.writeText(text); showToast('Скопировано в буфер обмена'); } catch { showToast('Не удалось скопировать — выделите текст вручную'); }
}
$('#copy').addEventListener('click',copyCurrent);
$('#save').addEventListener('click',()=>{
  if(!result)return;
  const text = sections().map((rows,i)=>['КОНСПЕКТ','ФОРМУЛЫ','ОПРЕДЕЛЕНИЯ'][i]+'\n\n'+(rows.join('\n')||'Не найдены')).join('\n\n');
  const link=document.createElement('a'); link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})); link.download='lectum-конспект.txt'; link.click(); URL.revokeObjectURL(link.href);
});
$('#theme').onclick=()=>{
  const dark=document.documentElement.classList.toggle('dark');
  $('#theme').innerHTML=icon(dark?'sun':'moon');
  $('#theme').setAttribute('aria-label',dark?'Светлая тема':'Тёмная тема');
  try {localStorage.setItem('lectum-dark',dark);} catch {}
};
try {if (localStorage.getItem('lectum-dark')==='true') $('#theme').click();} catch {}
function dialog(id){const d=$(id); d.querySelector('.close').addEventListener('click',()=>d.close()); d.addEventListener('click',e=>{if(e.target===d)d.close()}); return d;}
const info=dialog('#info'), recent=dialog('#recent');
$('#help').addEventListener('click',()=>info.showModal());
$('#history').addEventListener('click',()=>{
  $('#entries').innerHTML=historyList.length ? historyList.map((entry,i)=>`<button data-history="${i}">${escape(entry.text.slice(0,90))}…<small>${escape(entry.date)} · ${$$('#levels button')[entry.level].textContent}</small></button>`).join('') : '<p>История пуста.</p>';
  $('#forget').hidden=!historyList.length;
  recent.showModal();
});
$('#entries').onclick=event=>{
  const b=event.target.closest('[data-history]');
  if(!b)return;
  const entry=historyList[+b.dataset.history];
  replaceText(entry.text);
  chooseLevel(entry.level);
  result=entry.result;
  render();
  recent.close();
};
$('#forget').onclick=()=>{
  historyList=[];
  try { sessionStorage.removeItem('lectum-history'); } catch {}
  $('#entries').innerHTML='<p>История пуста.</p>';
  $('#forget').hidden=true;
};
$('#model').addEventListener('click',()=>showToast('Локальная нейросеть RuBERT-tiny2 · 312 признаков'));
updateCount();
