import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const types = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.wasm':'application/wasm', '.txt':'text/plain' };
const root = fileURLToPath(new URL('./docs/', import.meta.url));
export const server = http.createServer(async (req,res) => {
  try {
    let file = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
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
