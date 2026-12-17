import {unzipSync} from './vendor/fflate.js';

const presentation='ppt/presentation.xml';
const relationships='ppt/_rels/presentation.xml.rels';
const slide=/^ppt\/slides\/slide\d+\.xml$/i;
const elements=(parent,name)=>Array.from(parent.getElementsByTagNameNS('*',name));

function order(files,xml) {
  if (!files[presentation] || !files[relationships]) {
    return Object.keys(files).filter(name=>slide.test(name)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  }
  const links=new Map(elements(xml(relationships),'Relationship').map(node=>[
    node.getAttribute('Id'),new URL(node.getAttribute('Target'),'https://office.invalid/ppt/').pathname.slice(1)
  ]));
  const list=elements(xml(presentation),'sldIdLst')[0];
  if (!list) return [];
  return elements(list,'sldId').map(node=>{
    const id=Array.from(node.attributes).find(attr=>attr.localName==='id' && attr.namespaceURI);
    const path=links.get(id?.value);
    if (!slide.test(path) || !files[path]) throw Error('В PPTX не найден один из слайдов. Сохраните презентацию заново.');
    return path;
  });
}

export async function readOffice(file,maxChars,progress) {
  const pptx=/\.pptx$/i.test(file.name);
  let bytes=0;
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:item=>{
    const wanted=pptx ? slide.test(item.name)||item.name===presentation||item.name===relationships : ['word/document.xml','docProps/app.xml'].includes(item.name);
    if (!wanted) return false;
    bytes+=item.originalSize;
    if (bytes>100*1024*1024) throw Error('Объём разметки документа превышает 100 МБ. Разделите файл на части.');
    return true;
  }});
  const decoder=new TextDecoder();
  const parser=new DOMParser();
  function xml(path) {
    if (!files[path]) throw Error('Не удалось прочитать документ. Проверьте формат файла.');
    const doc=parser.parseFromString(decoder.decode(files[path]),'application/xml');
    if (doc.querySelector('parsererror')) throw Error('Не удалось прочитать разметку документа.');
    return doc;
  }
  const paths=pptx ? order(files,xml) : ['word/document.xml'];
  const pages=[];
  let length=0;
  for (const [i,path] of paths.entries()) {
    if (pptx && i%20===0) {
      progress(`Читаем слайд ${i+1} из ${paths.length}…`);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    const paragraphs=elements(xml(path),'p').filter(p=>p.parentNode?.localName!=='p');
    const text=paragraphs.map(p=>elements(p,'*').map(node=>{
      if (node.localName==='t') return node.textContent;
      if (node.localName==='br') return '\n';
      if (node.localName==='tab') return '\t';
      return '';
    }).join('').trim()).filter(Boolean).join('\n');
    if(text) pages.push(text);
    length+=text.length;
    if(length>maxChars) throw Error('Слишком много текста. Разделите документ на части.');
  }
  if (pptx && !pages.length) throw Error('В PPTX нет доступного текста. Текст на картинках нужно распознать отдельно.');
  const count=pptx ? paths.length : files['docProps/app.xml'] ? Number(elements(xml('docProps/app.xml'),'Pages')[0]?.textContent) : 0;
  return {text:pages.join('\n\n'),pages:Number.isSafeInteger(count)&&count>0?count:0};
}
