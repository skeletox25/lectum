// WordPiece for the cased Russian BERT vocabulary. IDs are vocabulary line numbers.
export function tokenizer(source) {
  const vocab = new Map(source.trimEnd().split(/\r?\n/).map((word,i) => [word,i]));
  function split(word) {
    if (word.length > 100) return [vocab.get('[UNK]')];
    const pieces = [];
    let start = 0;
    while (start < word.length) {
      let end = word.length;
      while (end > start) {
        const token = (start ? '##' : '') + word.slice(start,end);
        if (vocab.has(token)) {
          pieces.push(vocab.get(token));
          break;
        }
        end--;
      }
      if (end === start) return [vocab.get('[UNK]')];
      start = end;
    }
    return pieces;
  }
  return text => {
    const ids = [];
    for (const [word] of text.normalize('NFC').matchAll(/[\p{L}\p{N}\p{M}]+|[^\s]/gu)) {
      ids.push(...split(word));
    }
    const chunks = [];
    for (let i=0; i<ids.length; i+=126) {
      chunks.push([vocab.get('[CLS]'), ...ids.slice(i,i+126), vocab.get('[SEP]')]);
    }
    return chunks;
  };
}

export async function encode(ort, session, tokenize, texts, progress = () => {}) {
  const vectors = texts.map(()=>new Float32Array(312));
  const chunks = texts.flatMap((text,index)=>tokenize(text).map(row=>({index,row})));
  const tokens = chunks.reduce((sum,c)=>sum+c.row.length-2,0);
  // Group similar lengths to keep padding small on long lectures.
  chunks.sort((a,b)=>a.row.length-b.row.length);
  for (let offset = 0; offset < chunks.length; offset += 12) {
    const batch = chunks.slice(offset,offset+12).map(c=>c.row);
    const size = Math.max(...batch.map(row => row.length));
    const shape = [batch.length,size];
    const ids = new BigInt64Array(batch.length * size);
    const mask = new BigInt64Array(ids.length);
    batch.forEach((row,i) => {
      ids.set(row.map(BigInt), i * size);
      mask.fill(1n,i * size,i * size + row.length);
    });
    const tensor = values => new ort.Tensor('int64',values,shape);
    const result = await session.run({input_ids:tensor(ids), attention_mask:tensor(mask), token_type_ids:tensor(new BigInt64Array(ids.length))});
    const hidden = result.last_hidden_state;
    if (hidden?.dims[2] !== 312) throw Error('Unexpected RuBERT output');
    // CLS pooling as recommended in the RuBERT-tiny2 model card.
    for (let i=0; i<batch.length; i++) {
      const start = i * size * 312;
      const cls = hidden.data.subarray(start,start+312);
      const length = Math.hypot(...cls);
      if (!length || !Number.isFinite(length)) throw Error('Invalid embedding');
      const vector = vectors[chunks[offset+i].index];
      const weight = (batch[i].length-2)/length;
      for (let j=0;j<312;j++) vector[j]+=cls[j]*weight;
    }
    hidden.dispose();
    progress((offset+batch.length)/chunks.length,tokens);
  }
  for (const vector of vectors) {
    const norm=Math.hypot(...vector)||1;
    for (let j=0;j<312;j++) vector[j]/=norm;
  }
  return vectors;
}
