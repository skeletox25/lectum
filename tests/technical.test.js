import test from 'node:test';
import assert from 'node:assert/strict';
import {complete,decode} from '../deepseek.js';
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
