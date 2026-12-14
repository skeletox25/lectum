import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web/wasm';
import { encode, tokenizer } from '../docs/encoder.js';
import { dot, parse, rankFormulas, summarize } from '../docs/analysis.js';

test('Неравенство с тире не попадает в определения',()=>{
  const result=parse("При f''(x₀)>0 — минимум.\nСкорость — это векторная величина.");
  assert.equal(result.formulas[0].formula,"f''(x₀)>0");
  assert.deepEqual(result.definitions.map(item=>item.term),['Скорость']);
});

test('Отбор формул, устранение повторов и LaTeX',()=>{
  const {formulas}=parse('Сила F = ma.\nF=ma\n$x=\\frac{1}{2}$');
  assert.equal(formulas.length,2);
  const sorted=rankFormulas(formulas,['Сила F = ma.']);
  assert.ok(sorted[0].key && !sorted[1].key && sorted[1].latex);
});

test('Краткий конспект сохраняет порядок исходных фраз',()=>{
  const sentences=Array.from({length:10},(_,i)=>({value:String(i)}));
  const vectors=sentences.map((_,i)=>Float32Array.from({length:312},(_,j)=>Number(i===j)));
  const result=summarize(sentences,vectors,0);
  assert.equal(result.length,2);
  assert.ok(+result[0]<+result[1]);
});

test('RuBERT-tiny2 сближает перефразированные предложения',async()=>{
  ort.env.wasm.numThreads=1;
  const session=await ort.InferenceSession.create(readFileSync('docs/model/model_quantized.onnx'));
  try {
    const tokenize=tokenizer(readFileSync('docs/model/vocab.txt','utf8'));
    const [a,b,c]=await encode(ort,session,tokenize,[
      'Производная показывает скорость изменения функции.',
      'Скорость изменения функции задаётся её производной.',
      'Морские волны разбиваются о камни.'
    ]);
    assert.equal(a.length,312);
    assert.ok(Math.abs(dot(a,a)-1)<1e-5);
    console.log('Сходство близких фраз',dot(a,b).toFixed(3),'разных фраз',dot(a,c).toFixed(3));
    assert.ok(dot(a,b)>dot(a,c));
  } finally { await session.release(); }
});
