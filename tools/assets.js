import { mkdir, copyFile, readFile, writeFile, readdir } from 'node:fs/promises';
const dest = 'docs/vendor/';
await mkdir(dest + 'fonts', { recursive: true });
const copy = (from, to = from.split('/').at(-1)) => copyFile('node_modules/' + from, dest + to);
for (const name of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  await copy('onnxruntime-web/dist/' + name);
}
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) await copy('pdfjs-dist/build/' + name);
await copy('fflate/esm/browser.js', 'fflate.js');
for (const file of ['pdfmake.min.js','vfs_fonts.js']) await copy('pdfmake/build/'+file);
for (const name of ['katex.mjs', 'katex.min.css']) await copy('katex/dist/' + name);
for (const name of await readdir('node_modules/katex/dist/fonts')) {
  if (name.endsWith('.woff2')) await copy('katex/dist/fonts/' + name, 'fonts/' + name);
}
for (const family of ['manrope','inter']) {
  for (const subset of ['latin','cyrillic']) {
    await copy(`@fontsource-variable/${family}/files/${family}-${subset}-wght-normal.woff2`, `fonts/${family}-${subset}.woff2`);
  }
}
const licenses = ['pdfmake',await readFile('node_modules/pdfmake/LICENSE','utf8'),'Roboto, Copyright Google Inc., Apache License 2.0 (see below)'];
for (const name of ['@fontsource-variable/manrope','@fontsource-variable/inter','katex','lucide-static','pdfjs-dist','fflate']) {
  licenses.push(name, await readFile(`node_modules/${name}/LICENSE`, 'utf8'));
}
const ms = await fetch('https://raw.githubusercontent.com/microsoft/onnxruntime/v1.22.0/LICENSE');
if (!ms.ok) throw Error('Could not retrieve ONNX license');
licenses.push('onnxruntime-web', await ms.text());
await writeFile(dest + 'LICENSES.txt', licenses.join('\n\n'));
const icons = ['file-text','sparkles','moon','sun','history','circle-help','flask-conical','cloud-upload','trash-2','book-open','sigma','list','copy','download','lock-keyhole','x','check','brain-circuit','align-left','notebook-text','chevron-right','arrow-left','file-down','printer'];
icons.push('house','library','layers','list-checks','settings','star','rotate-ccw','arrow-right','arrow-left-right','menu','chevron-left');
let svg = '<svg xmlns="http://www.w3.org/2000/svg">';
for (const name of icons) {
  const source = await readFile(`node_modules/lucide-static/icons/${name}.svg`, 'utf8');
  svg += `<symbol id="${name}" viewBox="0 0 24 24">${source.match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1]}</symbol>`;
}
await writeFile(dest + 'icons.svg', svg + '</svg>');
