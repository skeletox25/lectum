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
      if(!parsed.sentences.length) {
        const {formulas,definitions,examples}=parsed;
        const summary=[examples.length?'Примеры из лекции вынесены в раздел «Примеры и код».':formulas.length?'Математические выражения собраны в разделе «Формулы».':'Недостаточно полных предложений. Добавьте текст лекции.'];
        postMessage({result:{summary,formulas,definitions,examples,total:0}});
        return;
      }
      last=undefined;
      if (!model) {
        postMessage({status:'Загружаем RuBERT и среду запуска (около 51 МБ)…'});
        tokenize = tokenizer(await (await local('vocab.txt')).text());
        const bytes = await (await local('model_quantized.onnx')).arrayBuffer();
        model = await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
      }
      postMessage({status:'RuBERT анализирует предложения…'});
      let tokens, percent=-1;
      const vectors = await encode(ort,model,tokenize,parsed.sentences.map(s=>s.value),
        (progress,count) => {
          tokens=count;
          const next=Math.round(progress*100);
          if (next!==percent) postMessage({status:`Анализируем лекцию · ${next}%`});
          percent=next;
        });
      last = {text, ...parsed, vectors,tokens};
    }
    const {sentences,vectors,formulas,definitions} = last;
    const summary = summarize(sentences,vectors,level);
    const chosen=new Set(summary);
    const headings=sentences.filter(s=>chosen.has(s.value)).map(({chapter,subheading})=>({chapter,subheading}));
    postMessage({result:{summary,headings,formulas:rankFormulas(formulas,summary),definitions,examples:last.examples,total:sentences.length,tokens:last.tokens}});
  } catch (error) {
    console.error(error);
    postMessage({error:'Не удалось запустить RuBERT. Попробуйте обновить страницу в актуальной версии Chrome или Edge.'});
  }
};
