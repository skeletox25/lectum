import {separateCode,isCode} from './technical.js';
const mathBlock = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|\$([^$\n]+?)\$/g;
const equation = /[=≈≡≠≤≥∝<>]/u;
const normal = text => text.replace(/\s+/g,' ').trim();

export function formulasIn(text) {
  text=text.split('\n').filter(line=>!isCode(line)).join('\n');
  const results = new Map();
  function add(value, latex=false) {
    const formula = normal(value).replace(/[.,;:!?]+$/,'').trim();
    if (formula && formula.length < 1000) results.set(formula.replace(/\s/g,''), {formula,latex});
  }
  const plain = text.replace(mathBlock, (_,a,b,c,d) => {
    const value = a || b || c || d;
    if (equation.test(value) || /[+\-^/*∫∑√]|\\(frac|sum|sqrt|int|lim)/.test(value)) add(value,true);
    return ' ';
  });
  for (const line of plain.split(/\n|;|[.,](?=\s)|[:!?](?!=)|\s+[—–]\s+/)) {
    if (!equation.test(line)) continue;
    // Strip prose around an inline expression, keeping short variables and units.
    const fragments = line.split(/(?:[А-Яа-яЁё]{2,})(?=\s|$)/u);
    for (const fragment of fragments) {
      const value = fragment.trim().replace(/^[-–—•]\s*/, '').replace(/^[аив]\s+(?=[a-zα-ω])/iu,'');
      if (!equation.test(value) || !/\S\s*[=≈≡≠≤≥∝<>]\s*\S/u.test(value)) continue;
      if (/https?:|www\.|@/.test(value)) continue;
      add(value, /\\[a-z]+|[_^]/.test(value));
    }
  }
  return [...results.values()];
}

// Equations from the selected sentences come first. Keep the rest for revision.
export function rankFormulas(formulas, summary) {
  const selected = new Set(formulasIn(summary.join('\n')).map(f=>f.formula.replace(/\s/g,'')));
  return formulas.map(item=>({...item, key:selected.has(item.formula.replace(/\s/g,''))}))
    .sort((a,b)=>Number(b.key)-Number(a.key));
}

export function definitionIn(sentence) {
  const clean = sentence.replace(/^\s*(?:[-•]|\d+[.)]|Определение\s*\d*[.:])\s*/iu,'');
  const match = clean.match(/^(.{1,90}?)\s+(?:[-—–]\s+(?:это\s+)?|это\s+|(?:представляет собой|называется|называют|определяется как|есть)\s+)(.{4,})$/iu);
  if (match && match[1].split(/\s+/).length <= 8 && !equation.test(match[1]) && !/[.;?!]/.test(match[1]) && /[а-яёa-z]{2}/iu.test(match[2])) {
    return {term:match[1].trim(), text:clean};
  }
  const reverse = clean.match(/^Под (.{2,80}?) (?:понимают|понимается) .+/iu);
  if (reverse) return {term:reverse[1],text:clean};
  return null;
}

export function parse(text) {
  const {prose,examples}=separateCode(text);
  text=prose;
  const formulas = formulasIn(text);
  const sentences = [];
  const definitions = [];
  const known = new Set();
  const segmenter = new Intl.Segmenter('ru',{granularity:'sentence'});
  const lines = text.replace(mathBlock, m => normal(m)).split(/\n+/);
  let chapter='',subheading='';
  for (const line of lines) {
    const heading=line.trim().match(/^(#{1,3}\s+|(?:тема|лекция|глава|раздел)\s+\d+[.:]?\s+|\d+\.\d+[.]?\s+)(.{2,100})$/iu);
    if(heading){
      if(/^(?:##|\d)/.test(heading[1])) subheading=heading[2];
      else {chapter=heading[2];subheading='';}
      continue;
    }
    for (const {segment} of segmenter.segment(line)) {
      const value = normal(segment);
      const key = value.toLowerCase().replace(/[.!?]+$/,'');
      if (!key || known.has(key)) continue;
      known.add(key);
      const definition = definitionIn(value);
      if (definition) definitions.push(definition);
      if (!definition && (value.match(/[\p{L}]{2,}/gu) || []).length < 3) continue;
      sentences.push({value,definition:!!definition,chapter,subheading});
    }
  }
  return {sentences, formulas, definitions,examples};
}

export function dot(a,b) {
  let value = 0;
  for (let i=0; i<a.length; i++) value += a[i] * b[i];
  return value;
}

// Maximal marginal relevance: favour central sentences without repeating a single idea.
export function summarize(sentences, vectors, level) {
  // Balance coverage across the beginning, middle and end of long lectures.
  const parts=Math.ceil(sentences.length/400);
  if (parts>1) {
    const summary=[];
    for(let i=0;i<parts;i++) {
      const first=Math.floor(i*sentences.length/parts);
      const end=Math.floor((i+1)*sentences.length/parts);
      summary.push(...summarize(sentences.slice(first,end),vectors.slice(first,end),level));
    }
    return summary;
  }
  const center = new Float32Array(312);
  for (const v of vectors) for (let j=0; j<center.length; j++) center[j] += v[j];
  const length = Math.hypot(...center) || 1;
  const scores = sentences.map((s,i) => dot(vectors[i],center) / length + (s.definition ? .055 : 0) + .025 / (i+1) - (s.value.length > 500 ? .12 : 0));
  const count = Math.max(1, Math.min([10,20,38][level], Math.round([.18,.34,.55][level] * sentences.length)));
  const overlap = new Float32Array(scores.length);
  const chosen = [];
  while (chosen.length < count) {
    let best = -Infinity, index = -1;
    for (let i=0; i<scores.length; i++) {
      const score = scores[i] - .45 * overlap[i];
      if (score > best) {best = score; index = i;}
    }
    chosen.push(index);
    scores[index] = -Infinity;
    for (let i=0; i<scores.length; i++) overlap[i] = Math.max(overlap[i],dot(vectors[index],vectors[i]));
  }
  return chosen.sort((a,b)=>a-b).map(i=>sentences[i].value);
}
