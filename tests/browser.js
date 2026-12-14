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
  await click('#tabs button:nth-child(2)');
  assert.equal(await page.locator('.formula').count(),7);
  await click('#tabs button:last-child');
  assert.equal(await page.locator('#content strong').count(),2);
  const download=page.waitForEvent('download');
  await click('#save');
  assert.match(await readFile(await (await download).path(),'utf8'),/ФОРМУЛЫ[\s\S]*Критическая точка/);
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
  await click('#tabs button:nth-child(2)');
  await page.waitForSelector('.formula .katex');
  assert.deepEqual(errors,[]);
  console.log('Browser tests passed');
} finally {
  server.close();
  await browser.close();
}
