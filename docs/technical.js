const cpp=/\b(?:int|double|float|bool|char|long|short|void|auto|string|size_t|unsigned|const)\s+[*& ]*\w+|\b(?:for|while|if|switch|printf|scanf)\s*\(|\b(?:cin|cout|cerr)\s*[<>]{2}|std::|#\s*(?:include|define)|\b(?:return|using namespace)\b|\+\+|--\w|[+*/%-]=|==|!=|^\s*(?:\/\/|[{}]|\w+(?:\[.*?\])?\s*=.*;\s*$)/;
export const isCode=text=>cpp.test(text);

function explain(code) {
  const notes=[];
  for(const [,type,name,value] of code.matchAll(/\b(int|double|float|bool|char|string|auto)\s+(\w+)\s*(?:=\s*([^;\n]+))?/g)) {
    if(!value && code.includes(name+'(')) continue;
    notes.push(`Объявляется переменная ${name} типа ${type}${value?' с начальным значением '+value.trim():''}.`);
  }
  if(/\bcin\s*>>/.test(code)) notes.push('Поток cin считывает данные с клавиатуры или из стандартного ввода.');
  if(/\b(for|while)\s*\(/.test(code)) notes.push('Цикл повторяет действия, пока выполняется его условие.');
  if(/\bif\s*\(/.test(code)) notes.push('Условие if определяет, будет ли выполнен следующий блок.');
  if(/\bcout\s*<</.test(code)) notes.push('Поток cout выводит результат.');
  return notes.join(' ') || 'Фрагмент из лекции. Для объяснения его назначения выберите DeepSeek в локальной версии Lectum.';
}

export function separateCode(text) {
  const examples=[];
  const prose=[];
  let block=[],fenced=false,depth=0;
  function flush() {
    const code=block.join('\n').trimEnd();
    if(code) examples.push({title:'Пример кода',code,text:explain(code)});
    block=[];
    depth=0;
  }
  for(let line of text.split(/\r?\n/)) {
    if(/^\s*```/.test(line)) {flush();fenced=!fenced;continue;}
    if(!fenced && !depth) {
      line=line.replace(/`([^`]+)`/g,(raw,code)=>{
        if(!isCode(code)) return raw;
        examples.push({title:'Фрагмент кода',code,text:explain(code)});
        return 'этот фрагмент кода';
      });
    }
    if(fenced||depth>0||isCode(line)) {
      block.push(line);
      depth=Math.max(0,depth+(line.match(/\{/g)||[]).length-(line.match(/\}/g)||[]).length);
    } else {
      flush();
      if(/^\s*(Пример|Алгоритм|Задача)\s*\d*[.:]\s*\S/iu.test(line)) examples.push({title:'Из лекции',text:line.trim()});
      prose.push(line);
    }
  }
  flush();
  return {examples,prose:prose.join('\n')};
}

export function lectureParts(text,limit=12000) {
  const parts=[];
  while(text.length>limit) {
    let end=0;
    for(const boundary of ['\n\n','\n','. ',' ']) {
      end=text.lastIndexOf(boundary,limit-boundary.length)+boundary.length;
      if(end>limit*.7) break;
    }
    if(end<=limit*.7) end=limit;
    if(/[\uD800-\uDBFF]/.test(text[end-1])) end--;
    parts.push(text.slice(0,end));
    text=text.slice(end);
  }
  if(text.trim()) parts.push(text);
  return parts;
}

export function combine(parts) {
  const unique=(field,key)=>[...new Map(parts.flatMap(p=>p[field]).map(item=>[item[key].trim(),item])).values()];
  const topics=parts.flatMap(p=>p.topics);
  return {cloud:true,summary:[...new Set(parts.map(p=>p.overview))],topics,
    definitions:unique('definitions','term'),formulas:unique('formulas','formula').map(f=>({...f,latex:/[\\_^]/.test(f.formula)})),
    examples:parts.flatMap(p=>p.examples)};
}
