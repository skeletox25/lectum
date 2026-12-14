// Recreate the distributable encoder from a pinned ONNX export of RuBERT-tiny2.
import { createHash } from 'node:crypto';
import { writeFile, mkdir } from 'node:fs/promises';
import schema from '../node_modules/onnxruntime-web/lib/onnxjs/ort-schema/protobuf/onnx.js';

async function download(path, hash) {
  const response = await fetch('https://huggingface.co/' + path);
  if (!response.ok) throw Error(`${path}: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== hash) throw Error('Checksum mismatch');
  return bytes;
}

await mkdir('docs/model', { recursive: true });
const vocab = await download('cointegrated/rubert-tiny2/resolve/e8ed3b0c8bbf4fb6984c3de043bf7d2f4e5969ae/vocab.txt',
  'f056a69b097422652053bf87565c35543e5d81540ca4b7dddd28de4157a969e0');
const bytes = await download('Vuy/rubert-tiny2-onnx/resolve/b30bfc9ab0662a1996b61c89c97e04dd90904d9d/model_optimized.onnx',
  '39dcd6f039c9dfa269795259cec99ca85c75a2002ba72efe186b8068a8d7ad03');
const { ModelProto } = schema.onnx;
const model = ModelProto.decode(bytes);
const graph = model.graph;
const table = graph.initializer.find(t => t.name === 'embeddings.word_embeddings.weight');
const [rows, width] = table.dims.map(Number);
const weights = new Float32Array(Uint8Array.from(table.rawData).buffer);
// Symmetric INT8 quantization per vocabulary row. Preserve FP32 for transformer layers.
const scales = new Float32Array(rows);
const values = new Int8Array(weights.length);
for (let i = 0; i < rows; i++) {
  const start = i * width;
  let peak = 0;
  for (let j = start; j < start + width; j++) peak = Math.max(peak, Math.abs(weights[j]));
  scales[i] = peak / 127 || 1;
  for (let j = start; j < start + width; j++) values[j] = Math.round(weights[j] / scales[i]);
}
const name = table.name;
Object.assign(table, { name: 'words_int8', dataType: 3, rawData: Buffer.from(values.buffer) });
graph.initializer.push({ name: 'scales', dataType: 1, dims: [rows, 1], rawData: Buffer.from(scales.buffer) });
graph.node.unshift(
  { opType: 'Cast', input: ['words_int8'], output: ['words_float'], attribute: [{ name: 'to', type: 2, i: 1 }] },
  { opType: 'Mul', input: ['words_float', 'scales'], output: [name] },
);
await writeFile('docs/model/vocab.txt', vocab);
await writeFile('docs/model/model_quantized.onnx', ModelProto.encode(model).finish());
