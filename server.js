import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { complete } from './deepseek.js';
import { generate,validConfig } from './docs/byok.js';

try { process.loadEnvFile(fileURLToPath(new URL('./.env',import.meta.url))); }
catch(error) { if(error.code!=='ENOENT') throw error; }
const {YANDEX_API_KEY:key,YANDEX_FOLDER_ID:folder}=process.env;
async function cloud(req,res) {
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  const send=data=>res.end(JSON.stringify(data));
  const host=`127.0.0.1:${req.socket.localPort}`;
  if(req.headers.host!==host) return res.writeHead(403).end();
  if(req.method==='GET') {
    let ollama;
    try {
      const response=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(900)});
      const names=(await response.json()).models.map(m=>m.name);
      ollama=['qwen3:4b','qwen3:8b','qwen3:1.7b'].find(model=>names.includes(model));
    } catch {}
    return send({ready:Boolean(key && folder),ollama});
  }
  if(req.method!=='POST'||req.headers.origin!==`http://${host}`||req.headers['content-type']!=='application/json') return res.writeHead(403).end();
  const cancel=new AbortController();
  res.on('close',()=>cancel.abort());
  try {
    let body='';
    req.setEncoding('utf8');
    for await(const chunk of req) {
      body+=chunk;
      if(body.length>300000) return res.writeHead(413).end();
    }
    const {text,level,synthesis,study=0,config}=JSON.parse(body);
    if(![0,10,15,20].includes(study)) return res.writeHead(400).end();
    if(typeof text!=='string'||!text.trim()||text.length>40000||![0,1,2].includes(level)) return res.writeHead(400).end();
    if(config!=null){
      if(!validConfig(config)) return res.writeHead(400).end();
      return send(await generate(config,{text,level,synthesis:synthesis===true,study},cancel.signal));
    }
    if(!key || !folder) return send({error:'Заполните .env и перезапустите Lectum.'});
    send(await complete(key,folder,text,level,cancel.signal,fetch,synthesis===true,study));
  } catch {send({error:'Не удалось получить ответ от модели. Проверьте подключение.'});}
}

const types = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.wasm':'application/wasm', '.txt':'text/plain' };
const root = fileURLToPath(new URL('./docs/', import.meta.url));
export const server = http.createServer(async (req,res) => {
  try {
    let file = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(file==='/api/lecture') return cloud(req,res);
    if (file === '/') file = '/index.html';
    const absolute = path.resolve(root, '.' + file);
    if (!absolute.startsWith(root)) throw Error();
    const data = await readFile(absolute);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': data.length });
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const open = process.argv.includes('--open');
  server.listen(open ? 0 : 4173, '127.0.0.1', () => {
    const address = `http://127.0.0.1:${server.address().port}`;
    console.log(`Lectum — ${address}\nОставьте это окно открытым, пока пользуетесь сайтом. Для остановки нажмите Ctrl+C.`);
    if (open && process.platform==='win32') execFile('explorer.exe',[address], { windowsHide:true });
  });
}
