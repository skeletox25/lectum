import {zipSync,strToU8} from './vendor/fflate.js';

const xml=s=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const prefix='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const wordType='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const headings=['Конспект','Определения','Формулы','Примеры и код'];

export function documentRows(groups,scope){
  const rows=[];
  groups.forEach((group,i)=>{
    if(!group.length || (scope!=='all' && Number(scope)!==i)) return;
    rows.push({text:headings[i],level:1});
    for(const paragraph of group) {
      const [first,...rest]=paragraph.split('\n');
      if(i===0 && (/^\d+\./.test(first)||first==='Основные тезисы'||first==='Краткое содержание')){
        rows.push({text:first,level:/^\d+\.\d+/.test(first)?3:2});
        if(rest.length) rows.push({text:rest.join('\n')});
      } else rows.push({text:paragraph});
    }
  });
  return rows;
}
function docx(rows){
  const paragraphs=rows.map(({text,level})=>{
    const lines=xml(text).split(/\r?\n/).map(line=>`<w:t xml:space="preserve">${line}</w:t>`).join('<w:br/>');
    const style=level?`<w:keepNext/><w:spacing w:before="220" w:after="100"/><w:outlineLvl w:val="${level-1}"/>`:'<w:spacing w:after="130"/>';
    return `<w:p><w:pPr>${style}</w:pPr><w:r><w:rPr>${level?'<w:b/><w:color w:val="11684E"/>':''}<w:sz w:val="${[23,36,30,26][level||0]}"/></w:rPr>${lines}</w:r></w:p>`;
  }).join('');
  const files={
    '[Content_Types].xml':strToU8(prefix+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${wordType}.main+xml"/></Types>`),
    '_rels/.rels':strToU8(prefix+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml':strToU8(prefix+`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`)
  };
  return new Blob([zipSync(files)],{type:wordType});
}
function script(file){
  return new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    tag.src=new URL('./vendor/'+file,import.meta.url).href;
    tag.onload=resolve;tag.onerror=reject;
    document.head.append(tag);
  });
}
let loaded;
async function pdf(rows){
  loaded??=script('pdfmake.min.js').then(()=>script('vfs_fonts.js')).catch(e=>{loaded=null;throw e;});
  await loaded;
  return window.pdfMake.createPdf({pageSize:'A4',pageMargins:48,defaultStyle:{fontSize:11,lineHeight:1.25},
    footer:n=>({text:`Lectum   ·   ${n}`,alignment:'center',fontSize:9,color:'#64736f'}),
    content:rows.map(({text,level})=>({text,bold:!!level,fontSize:[11,20,15,13][level||0],color:level?'#11684e':'#1d302a',margin:[0,level?10:0,0,8]}))
  }).getBlob();
}
export async function download(groups,scope,format){
  const rows=documentRows(groups,scope);
  if(!rows.length) throw Error('empty');
  const blob=format==='DOCX'?docx(rows):format==='PDF'?await pdf(rows):new Blob([rows.map(row=>row.level===1?row.text.toUpperCase():row.text).join('\n\n')],{type:'text/plain;charset=utf-8'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=`Lectum-${headings[Number(scope)||0]}.${format.toLowerCase()}`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
