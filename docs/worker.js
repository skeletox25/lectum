import * as ort from './vendor/ort.wasm.min.mjs';
import { encode, tokenizer } from './encoder.js';
import { parse, summarize, rankFormulas } from './analysis.js';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
let model, tokenize, last;

async function local(file) {
  const response = await fetch('./model/' + file);
  if (!response.ok) throw Error('Model file unavailable');
  return response;
}

onmessage = async ({data:{text,level}}) => {
  try {
    if (text !== last?.text) {
      const parsed = parse(text);
      if (parsed.sentences.length > 1200) {
        postMessage({error:'В лекции больше 1 200 предложений. Разделите её на части.'});
        return;
      }
      if (!model) {
        postMessage({status:'Загружаем RuBERT и среду запуска (около 51 МБ)…'});
        tokenize = tokenizer(await (await local('vocab.txt')).text());
        const bytes = await (await local('model_quantized.onnx')).arrayBuffer();
        model = await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
      }
      postMessage({status:'RuBERT анализирует предложения…'});
      const vectors = await encode(ort,model,tokenize,parsed.sentences.map(s=>s.value),
        progress => postMessage({status:`Анализируем лекцию · ${Math.round(progress*100)}%`}));
      last = {text, ...parsed, vectors};
    }
    const {sentences,vectors,formulas,definitions} = last;
    const summary = summarize(sentences,vectors,level);
    postMessage({result:{summary,formulas:rankFormulas(formulas,summary),definitions, total:sentences.length}});
  } catch (error) {
    console.error(error);
    postMessage({error:'Не удалось запустить RuBERT. Попробуйте обновить страницу в актуальной версии Chrome или Edge.'});
  }
};
