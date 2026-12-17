import test from 'node:test';
import assert from 'node:assert/strict';
import {providers,generate,validConfig} from '../docs/byok.js';
import {localStudy} from '../docs/study.js';

for(const [provider,p] of Object.entries(providers)) test(`Формат запроса и ответа ${provider}`,async()=>{
  const config={provider,model:p.model,key:'demo-key',endpoint:'https://invalid.example'};
  const result=await generate(config,{text:'Тест',level:1},new AbortController().signal,async(url,opts)=>{
    assert.equal(url,p.endpoint);
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.Authorization,provider==='ollama'?undefined:'Bearer demo-key');
    assert.equal(JSON.parse(opts.body).model,p.model);
    const message={content:JSON.stringify({overview:'Тема лекции.'})};
    return Response.json(provider==='ollama'?{message}:{choices:[{message}]});
  });
  assert.equal(result.part.overview,'Тема лекции.');
});
test('Проверка параметров и обработка квоты',async()=>{
  assert.equal(validConfig({provider:'other',key:'test',model:'test'}),false);
  const r=await generate({provider:'groq',key:'demo-key',model:'test'},{text:'Тест',level:0},new AbortController().signal,async()=>new Response('',{status:429}));
  assert.match(r.error,/429/);
});
test('Вопросы по определениям и формулам не содержат готовый ответ',()=>{
  const definitions=['Сила','Скорость','Ускорение'].map((term,i)=>({term,text:`${term} — это величина номер ${i}.`}));
  const formulas=['v=s/t','F=m*a','I=U/R'].map(formula=>({formula}));
  const {questions}=localStudy({definitions,formulas,summary:[]},'',10);
  assert.equal(questions.length,6);
  for(const q of questions) {
    assert.equal(q.options.length,new Set(q.options).size);
    assert.ok(!q.question.includes(q.options[q.correct]));
  }
});
