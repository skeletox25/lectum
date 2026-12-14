import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { zipSync } from 'fflate';
import { server } from '../server.js';
import { mkdir,readFile } from 'node:fs/promises';

await mkdir('.cache', {recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER || 'msedge',headless:true});
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}/`;
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
  page.on('console',msg=>{if(msg.type()==='error') console.error(msg.text());});
  page.on('request',req=>{ if(!req.url().startsWith(base) && /^https?:/.test(req.url())) errors.push(req.url()); });
  page.on('response',res=>{if(res.status()>=400) errors.push(res.url());});
  page.setDefaultTimeout(10000);
  await page.route('**/api/lecture',route=>route.fulfill({json:{ready:false}}));
  await page.goto(base);
  await page.evaluate(()=>document.fonts.ready);
  const snapshot=name=>page.screenshot({path:`.cache/${name}.png`,fullPage:true});
  const text=selector=>page.innerText(selector);
  const click=selector=>page.click(selector);
  const waitResult=async()=>{
    await page.waitForSelector('#meta:visible, #error:visible');
    assert.equal(await text('#error'),'');
  };
  await snapshot('site');
  await click('#run');
  assert.match(await text('#error'),/текст/);
  await click('#example');
  const original=await page.inputValue('#lecture');
  await click('#run');
  await waitResult();
  console.log(await text('#content'),await text('#meta'));
  assert.match(await text('#meta'),/RuBERT/);
  const n=await page.locator('#content p').count();
  assert.ok(n>1);
  await snapshot('summary');
  await click('#levels button:last-child');
  await waitResult();
  assert.ok((await page.locator('#content p').count())>n);
  await click('#tabs button:nth-child(3)');
  assert.equal(await page.locator('.formula').count(),7);
  await click('#tabs button:nth-child(2)');
  assert.equal(await page.locator('#content strong').count(),2);
  const download=page.waitForEvent('download');
  await click('#save');
  assert.match(await readFile(await (await download).path(),'utf8'),/Критическая точка[\s\S]*ФОРМУЛЫ/);
  await page.reload();
  await click('#history');
  await click('#entries button:first-child');
  assert.equal(await page.inputValue('#lecture'),original);
  assert.ok(await page.isEnabled('#save'));
  await click('#clear');
  for(const width of [320,390,810,1024,1280]) {
    await page.setViewportSize({width,height:800});
    if(width===390) await snapshot('mobile');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const upload=async(name,buffer)=>{
    await page.setInputFiles('#file',{name,buffer,mimeType:'application/octet-stream'});
    await page.waitForSelector('#run:enabled');
  };
  await upload('text.txt',Buffer.from('Тестовая лекция про плотность вещества.'));
  assert.match(await page.inputValue('#lecture'),/плотность/);
  const pdfPage=await browser.newPage();
  await upload('empty.pdf',await pdfPage.pdf());
  assert.match(await text('#error'),/текстового слоя/);
  assert.match(await page.inputValue('#lecture'),/плотность/);
  await pdfPage.setContent('<p>Лекция по математике</p>');
  await upload('test.pdf',await pdfPage.pdf());
  assert.match(await page.inputValue('#lecture'),/математике/);
  const doc='<w:document xmlns:w="urn:w"><w:p><w:t>Сила — это векторная величина. $F=ma$</w:t></w:p></w:document>';
  await upload('test.docx',Buffer.from(zipSync({'word/document.xml':Buffer.from(doc)})));
  assert.match(await page.inputValue('#lecture'),/векторная/);
  await click('#run');
  await waitResult();
  await click('#tabs button:nth-child(3)');
  await page.waitForSelector('.formula .katex');
  const pptx = zipSync({
    'ppt/presentation.xml':Buffer.from('<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldIdLst><p:sldId id="1" r:id="r2"/><p:sldId id="2" r:id="r1"/></p:sldIdLst></p:presentation>'),
    'ppt/_rels/presentation.xml.rels':Buffer.from('<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>'),
    'ppt/slides/slide1.xml':Buffer.from('<a:p xmlns:a="urn:a"><a:r><a:t>Давление — это отношение силы к площади.</a:t></a:r><a:br/><a:r><a:t>p=F/S</a:t></a:r></a:p>'),
    'ppt/slides/slide2.xml':Buffer.from('<a:p xmlns:a="urn:a"><a:r><a:t>Меха</a:t></a:r><a:r><a:t>ника</a:t></a:r></a:p>'),
    'ppt/media/picture.png':new Uint8Array(11*1024*1024)
  },{level:0});
  assert.ok(pptx.length>10*1024*1024);
  await upload('slides.PPTX',Buffer.from(pptx));
  assert.equal(await page.inputValue('#lecture'),'Механика\n\nДавление — это отношение силы к площади.\np=F/S');
  const long=Array.from({length:3500},(_,i)=>`Пример ${i} показывает изменение скорости движения тела в зависимости от времени наблюдения за объектом.`).join('\n')+'\nПлотность — это отношение массы вещества к объёму.\nρ=m/V';
  await upload('long.txt',Buffer.from(long));
  assert.ok((await page.inputValue('#lecture')).endsWith('ρ=m/V'));
  await click('#run');
  await click('#cancel');
  assert.ok(await page.isEnabled('#run'));
  await click('#run');
  await page.waitForSelector('#meta:visible,#error:visible',{timeout:150000});
  await waitResult();
  console.log(await text('#meta'));
  assert.ok(Number((await text('#meta')).split('—').at(-1).replace(/\s/g,''))>50000);
  await click('#tabs button:nth-child(3)');
  assert.match(await text('#content'),/ρ=m\/V/);
  await click('#tabs button:nth-child(2)');
  assert.match(await text('#content'),/Плотность/);
  const mixed='int n = 0;\nОбъём шара зависит от радиуса.\n$V=\\frac{4}{3}\\pi r^3$';
  await page.fill('#lecture',mixed);
  await click('#run');
  await waitResult();
  await click('#tabs button:nth-child(3)');
  assert.equal(await page.locator('.formula').count(),1);
  await click('#examplesTab');
  assert.equal(await text('#content code'),'int n = 0;');
  const part={overview:'Объём зависит от радиуса.',topics:[{title:'Геометрия',text:'Объём пропорционален кубу радиуса.'}],definitions:[],formulas:[{formula:'V=4πr³/3',symbols:'r — радиус шара.',meaning:'Вычисление объёма шара.'}],examples:[{title:'Пример',code:'int n = 0;',text:'Создаётся целочисленная переменная.'}]};
  part.formulas.push({formula:'\\bar{x}=\\frac{1}{n}\\sum_{i=1}^{n}x_i',symbols:'\\bar{x} — среднее, x_i — элемент.',meaning:'Среднее для $n>0$. В коде `x_i`.'});
  await page.route('**/api/lecture',route=>route.fulfill({json:route.request().method()==='GET'?{ready:true}:{part}}));
  await page.reload();
  await page.waitForSelector('#mode:visible');
  await page.fill('#lecture',mixed);
  page.once('dialog',dialog=>dialog.accept());
  await click('#run');
  await waitResult();
  assert.match(await text('#content'),/Геометрия/);
  await click('#tabs button:nth-child(3)');
  assert.match(await text('#content'),/радиус шара/);
  assert.equal(await page.locator('.details .katex').count(),3);
  assert.equal(await text('.details code'),'x_i');
  await click('#examplesTab');
  assert.match(await text('#content'),/целочисленная/);
  let requests=0;
  const sent=[];
  await page.route('**/api/lecture',route=>{
    requests++;
    const body=route.request().postDataJSON();
    if(!body.synthesis) sent.push(body.text);
    if(requests===2) return route.fulfill({json:{split:true,error:'Превышен лимит.'}});
    return route.fulfill({json:{part:body.synthesis?{...part,overview:'Общий обзор лекции.'}:part}});
  });
  const source='Геометрия шара. '.repeat(1400).trim();
  await page.fill('#lecture',source);
  page.once('dialog',dialog=>dialog.accept());
  await click('#run');
  await page.waitForSelector('#error:visible');
  assert.match(await text('#error'),/Часть 2/);
  assert.match(await text('#meta'),/Черновик/);
  assert.equal(requests,2);
  page.once('dialog',dialog=>dialog.accept());
  await click('#run');
  await waitResult();
  assert.equal(requests,5);
  assert.equal(sent[0]+sent.slice(2).join(''),source);
  assert.match(await text('#content'),/Общий обзор лекции/);
  assert.deepEqual(errors,[]);
  console.log('Browser tests passed');
} finally {
  server.close();
  await browser.close();
}
