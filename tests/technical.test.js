import test from 'node:test';
import assert from 'node:assert/strict';
import {complete,decode,decodeStudy} from '../deepseek.js';
import {outline} from '../docs/study.js';
test('Проверка вопросов, ответов и карточек DeepSeek',()=>{
  const pack={questions:Array.from({length:20},(_,i)=>({question:`Задание ${i}`,options:['Один','Два','Три'],correct:1,explanation:'Разбор'})),cards:[{question:'Вопрос',answer:'Ответ'}]};
  for(const count of [10,15,20])assert.equal(decodeStudy(JSON.stringify(pack),count).questions.length,count);
  pack.questions[1].correct=4;
  assert.throws(()=>decodeStudy(JSON.stringify(pack),10));
});
test('Разметка лекции сохраняет названия глав и подглав',()=>{
  const {sentences}=parse('Глава 1. Механика\n1.1 Скорость\nСкорость движения определяется изменением положения тела со временем.');
  const {chapters,points}=outline({summary:sentences.map(s=>s.value),headings:sentences});
  assert.equal(chapters[0].title,'Механика');
  assert.equal(chapters[0].items[0].title,'Скорость');
  assert.equal(points.length,1);
});
test('Пропущенные разделы и одиночные слеши LaTeX',()=>{
  const data=decode(String.raw`{"overview":"Среднее.","formulas":[{"formula":"\bar{x}=\frac{S}{n}","symbols":{"n":"число элементов"},"meaning":"Среднее."}]}`);
  assert.equal(data.formulas[0].formula,String.raw`\bar{x}=\frac{S}{n}`);
  assert.match(data.formulas[0].symbols,/число элементов/);
  assert.deepEqual(data.examples,[]);
});
test('Лимит и повреждённый JSON сообщаются отдельно',async()=>{
  for (const [finish_reason,pattern] of [['length',/лимита/],['stop',/JSON/]]) {
    const reply=await complete('mock','folder','тест',1,new AbortController().signal,async()=>Response.json({choices:[{finish_reason,message:{content:'{"overview":'}}]}));
    assert.match(reply.error,pattern);
    assert.equal(reply.split,true);
  }
});
import {parse} from '../docs/analysis.js';
import {lectureParts} from '../docs/technical.js';

test('C++ отделяется от формулы с индексами и степенями',()=>{
  const formula=String.raw`S_n=\sum_{i=1}^{n}(x_i-1)^2`;
  const {examples,formulas}=parse('int n = 0;\nfor(int i=0;i<10;i++) {\n n+=i;\n}\n$'+formula+'$');
  assert.equal(examples.length,1);
  assert.match(examples[0].code,/n\+=i/);
  assert.deepEqual(formulas.map(f=>f.formula),[formula]);
});
test('Границы частей сохраняют содержание лекции',()=>{
  const source='Начало абзаца.\n\n'.repeat(9000)+'Конец.';
  const chunks=lectureParts(source);
  assert.equal(chunks.join(''),source);
  assert.ok(chunks.every(s=>s.length<=40000));
});
test('Сервер запрашивает модель в каталоге и разбирает ответ без сетевого вызова',async()=>{
  const reply={overview:'Объявление переменных.',topics:[],definitions:[],examples:[],formulas:[{formula:'int n = 0',symbols:'n',meaning:'Инициализация нулём.'}]};
  const result=await complete('mock','folder','int n = 0',1,new AbortController().signal,async(url,options)=>{
    assert.equal(url,'https://ai.api.cloud.yandex.net/v1/chat/completions');
    assert.equal(JSON.parse(options.body).model,'gpt://folder/deepseek-v4.1-flash');
    return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]});
  });
  assert.equal(result.part.formulas.length,0);
  assert.equal(result.part.examples[0].code,'int n = 0');
});
