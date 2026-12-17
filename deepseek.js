import {prompt,decode,decodeStudy} from './docs/generation.js';
export {decode,decodeStudy} from './docs/generation.js';
const endpoint='https://ai.api.cloud.yandex.net/v1/chat/completions';
export async function complete(key,folder,text,level,signal,request=fetch,synthesis=false,count=0) {
  const response=await request(endpoint,{
    method:'POST', signal:AbortSignal.any([signal,AbortSignal.timeout(240000)]),redirect:'error',
    headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`,'OpenAI-Project':folder},
    body:JSON.stringify({model:`gpt://${folder}/deepseek-v4.1-flash`,max_tokens:8192,
      messages:[{role:'system',content:prompt(level,count,synthesis)}, {role:'user',content:text}]})
  });
  if(!response.ok) return {error:({401:'Проверьте API-ключ в .env.',403:'Проверьте доступ к модели и каталогу Yandex AI Studio.',429:'Лимит Yandex AI Studio исчерпан. Повторите позже.'})[response.status] || `Yandex AI Studio вернула ошибку ${response.status}. Проверьте модель и настройки каталога.`};
  const choice=(await response.json()).choices?.[0];
  if(choice?.finish_reason==='length') return {split:true,error:'DeepSeek достиг лимита длины ответа.'};
  if(typeof choice?.message?.content!=='string'||!choice.message.content.trim()) return {error:'DeepSeek не вернул текст ответа.'};
  try { return count?{study:decodeStudy(choice.message.content,count)}:{part:decode(choice.message.content)}; }
  catch(error) {
    return {split:true,error:error instanceof SyntaxError?'DeepSeek вернул повреждённый JSON.':'Не удалось прочитать структуру разделов ответа DeepSeek.'};
  }
}
