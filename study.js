const words=s=>s.match(/[А-Яа-яЁёA-Za-z]{5,}/g)||[];
const stop=/^(когда|котор|такие|также|этого|данны|будет|можно|чтобы|через|следу|между|имеет|явля|вмест|после|перед|тогда|образом|если|пример|здесь|своей|равна|равно|равен)/i;
const terms=s=>words(s).filter(w=>!stop.test(w));
const short=s=>s.split(/(?<=[.!?])\s+/)[0];
const clean=s=>s.replace(/\s+/g,' ').trim();
export function shuffle(items){
  const list=items.slice();
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}
function label(text){
  const term=text.match(/^(.{2,55}?)\s+(?:[—–-]\s+это|определяется|равна|показывает|представляет|называется|зависит)\s/i);
  if(term)return term[1];
  if(/^если\s/iu.test(text))return 'Условия и следствия';
  if(/услови|критерий/iu.test(text))return 'Условия применения';
  if(/например|пример/iu.test(text))return 'Пример';
  if(/[=≡≈]/.test(text))return 'Расчётная формула';
  return 'Ключевое положение';
}
export function outline(result){
  const topics=result.topics?.length?result.topics:result.summary.map((text,i)=>{
    const heading=result.headings?.[i];
    return {title:heading?.subheading||label(text),chapter:heading?.chapter,text};
  });
  const chapters=[];
  for(const t of topics){
    const title=t.chapter || 'Основные понятия и методы';
    let chapter=chapters.at(-1);
    if(!chapter||chapter.title!==title){
      chapter={title,items:[]};chapters.push(chapter);
    }
    const last=chapter.items.at(-1);
    if(last?.title===t.title)last.text+='\n'+t.text;
    else chapter.items.push({...t});
  }
  const candidates=[...new Set(topics.map(t=>t.point||short(t.text)))];
  const points=candidates.length<=5?candidates:Array.from({length:5},(_,i)=>candidates[Math.round(i*(candidates.length-1)/4)]);
  return {chapters,points};
}

// Offline practice is grounded in the original sentences. Hide one important word
// and use other words from the lecture as distractors, never generated facts.
export function localStudy(result,text,count){
  const lines=[...new Set([...(result.total===0?[]:result.summary),...(result.topics||[]).map(t=>t.text),...text.split(/\n+|(?<=[.!?])\s+/)].map(clean))]
    .filter(s=>s.length>=24&&s.length<=350&&terms(s).length>=2&&!/^(тема|лекция|глава|раздел)\s+\d+/iu.test(s)).slice(0,1000);
  const pool=[...new Set(lines.flatMap(terms).map(w=>w.toLowerCase()))];
  const questions=[],cards=[];
  for(const d of result.definitions) cards.push({question:`Как определяется понятие «${d.term}»?`,answer:d.text});
  for(const f of result.formulas) if(f.meaning) cards.push({question:`Что означает формула ${f.formula}?`,answer:[f.meaning,f.symbols].join('\n')});
  for(const e of result.examples||[]) if(e.code && e.text) cards.push({question:`Что делает этот код?\n${e.code}`,answer:e.text});
  const used=new Set();
  for(let pass=0;pass<4&&questions.length<count;pass++){
    for(const sentence of lines){
      const candidates=terms(sentence).sort((a,b)=>b.length-a.length);
      const word=candidates.find(w=>!used.has(w.toLowerCase()));
      if(!word)continue;
      const value=word.toLowerCase();
      const others=shuffle(pool.filter(t=>!sentence.toLowerCase().includes(t))).slice(0,3);
      if(others.length<2)continue;
      used.add(value);
      const options=shuffle([...others,value]);
      const question=`Восстановите пропуск в лекции.\n${sentence.replaceAll(word,'_____')}`;
      questions.push({question,options,correct:options.indexOf(value),explanation:sentence});
      if(pass===0)cards.push({question,answer:sentence});
      if(questions.length===count)break;
    }
  }
  return {questions,cards:cards.slice(0,30),local:true};
}

export function studySource(result){
  const groups=[result.summary,(result.topics||[]).map(t=>t.title+' '+t.text),result.definitions.map(d=>d.text),result.formulas.map(f=>f.formula+' '+f.meaning),result.examples.map(e=>e.title+' '+e.text+' '+(e.code||''))];
  return groups.map(group=>{
    const step=Math.max(1,Math.ceil(group.length/20));
    const picked=group.filter((_,i)=>i%step===0);
    return picked.map(s=>s.slice(0,Math.floor(7500/picked.length))).join('\n');
  }).join('\n\n');
}

export function practice(container,kind,study,inline,icon,persist){
  const {cards,questions}=study;
  const list=kind==='cards'?cards:questions;
  const button=(id,title,extra='')=>`<button type="button" id="${id}" ${extra}>${title}</button>`;
  const find=id=>container.querySelector('#'+id);
  const paint=html=>container.innerHTML=html;
  if(!list.length){
    paint('<h2>Недостаточно материала</h2><p>Для самопроверки добавьте лекцию с полными предложениями и определениями.</p>');
    return;
  }
  const all=list.map((_,i)=>i);
  const info=study.local?'По тексту лекции':'DeepSeek';
  if(kind==='cards'){
    const hard=study.hard??=[];
    const deck=study.deck??={index:0,repeat:false};
    const order=deck.repeat&&hard.length?hard:all;
    if(!hard.length) deck.repeat=false;
    deck.index=Math.min(deck.index,order.length-1);
    const id=order[deck.index], card=cards[id];
    paint(`<div class="heading"><b>${deck.index+1} из ${order.length} · ${info}</b>${button('filter',deck.repeat?'Все карточки':`Сложные · ${hard.length}`,hard.length?'':'disabled')}</div>
      <button id="flip" aria-pressed="false"><span class="face"><small>Вопрос</small><span>${inline(card.question)}</span><small>Показать ответ</small></span><span class="face back" aria-hidden="true"><small>Ответ</small><span>${inline(card.answer)}</span><small>К вопросу</small></span></button>
      <div class="heading">${button('prev',icon('chevron-left'),'aria-label="Предыдущая карточка"')}${button('star',icon('star')+(hard.includes(id)?'Уже знаю':'Сложно'),`aria-pressed="${hard.includes(id)}"`)}${button('next',icon('chevron-right'),'aria-label="Следующая карточка"')}</div>`);
    const flip=find('flip');
    flip.onclick=()=>{
      const back=flip.getAttribute('aria-pressed')!=='true';
      flip.setAttribute('aria-pressed',back);
      flip.firstElementChild.setAttribute('aria-hidden',back);
      flip.lastElementChild.setAttribute('aria-hidden',!back);
    };
    find('prev').onclick=()=>{deck.index=(deck.index+order.length-1)%order.length;refresh('prev');};
    find('next').onclick=()=>{deck.index=(deck.index+1)%order.length;refresh('next');};
    find('star').onclick=()=>{
      if(hard.includes(id)) hard.splice(hard.indexOf(id),1);else hard.push(id);
      refresh('star');
    };
    find('filter').onclick=()=>{deck.repeat=!deck.repeat;deck.index=0;refresh('filter');};
  } else {
    const run=study.run??={order:all,answers:[],index:0};
    const {order,index,answers}=run;
    if(index===order.length){
      const wrong=order.filter((id,i)=>questions[id].correct!==answers[i]);
      const score=order.length-wrong.length;
      paint(`<h2>Тест завершён</h2><div class="score">${Math.round(score/order.length*100)}%</div><p>Правильных ответов ${score} из ${order.length}.</p>${wrong.length?button('retry','Повторить ошибки · '+wrong.length):''}${button('again','Пройти весь тест заново','class="primary"')}`);
      function restart(order){study.run={order,answers:[],index:0};refresh();}
      if(wrong.length)find('retry').onclick=()=>restart(wrong);
      find('again').onclick=()=>restart(all);
      return;
    }
    const q=questions[order[index]], selected=answers[index], done=selected!==undefined;
    paint(`<small>Вопрос ${index+1} из ${order.length} · ${info}</small><progress max="${order.length}" value="${answers.length}"></progress>
      <h2>${inline(q.question)}</h2><div class="options">${q.options.map((option,i)=>`<button class="${done?(i===q.correct?'correct':selected===i?'wrong':''):''}" ${done?'disabled':''}><b>${'АБВГДЕ'[i]}</b><span>${inline(option)}</span></button>`).join('')}</div>
      ${done?`<div class="note" role="status"><strong>${selected===q.correct?'Верно!':'Ошибка. Правильный ответ — '+inline(q.options[q.correct])+'.'}</strong><p>${inline(q.explanation)}</p></div>${button('advance',index+1===order.length?'Узнать результат':'Следующий вопрос','class="primary"')}`:''}`);
    container.querySelectorAll('.options button').forEach((b,i)=>b.onclick=()=>{answers[index]=i;refresh('advance');});
    if(done)find('advance').onclick=()=>{run.index++;refresh();};
  }
  function refresh(focus){
    practice(container,kind,study,inline,icon,persist);
    persist();
    if(focus) find(focus)?.focus({preventScroll:true});
  }
}
