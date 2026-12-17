import {decode,decodeStudy,prompt} from './generation.js';

// Only these destinations can receive credentials. Never accept a URL from storage or a request.
export const providers={
  gemini:{name:'Google AI Studio',model:'gemini-3.8-flash',endpoint:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',link:'https://aistudio.google.com/apikey',note:'Бесплатная квота зависит от региона и проекта. Google может использовать данные бесплатного тарифа для улучшения продуктов.'},
  glm:{name:'Z.ai',model:'glm-4.7-flash',endpoint:'https://api.z.ai/api/paas/v4/chat/completions',link:'https://z.ai/manage-apikey/apikey-list',note:'GLM-4.7-Flash указана в бесплатном тарифе Z.ai. FlashX тарифицируется отдельно. Для подключения используйте Запуск.cmd.'},
  groq:{name:'Groq',model:'openai/gpt-oss-120b',endpoint:'https://api.groq.com/openai/v1/chat/completions',link:'https://console.groq.com/keys',note:'Проверьте лимиты модели в консоли Groq. Доступность зависит от региона.'},
  qwen:{name:'Alibaba Cloud · Сингапур',model:'qwen-flash',endpoint:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',link:'https://modelstudio.console.alibabacloud.com/',note:'Стартовая квота ограничена. Во избежание списаний включите Free Quota Only в Model Studio, если доступно.'},
  ollama:{name:'Ollama',model:'qwen3:4b',endpoint:'http://127.0.0.1:11434/api/chat',link:'https://ollama.com/download',note:'Без API-ключа. Установите Ollama, выполните ollama pull qwen3:4b (около 2,5 ГБ) и откройте Lectum через Запуск.cmd.'}
};
export const validModel=model=>typeof model==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,119}$/.test(model);

export function validConfig(c){
  return !!c && Object.hasOwn(providers,c.provider) && validModel(c.model) && (c.provider==='ollama'?['qwen3:4b','qwen3:8b','qwen3:1.7b'].includes(c.model):typeof c.key==='string' && /^[!-~]{1,1024}$/.test(c.key));
}
export async function generate(config,{text,level,study=0,synthesis=false},signal,request=fetch){
  if(!validConfig(config))return {error:'Проверьте настройки модели и ключ.'};
  const {provider,model}=config;
  const {name,endpoint}=providers[provider];
  const offline=provider==='ollama';
  const messages=[{role:'system',content:prompt(level,study,synthesis)},{role:'user',content:text}];
  const body=offline?{model,messages,stream:false,think:false,format:'json',options:{num_ctx:16384,num_predict:6144,temperature:0.2}}:{model,messages,max_tokens:8192};
  if(provider==='glm')body.thinking={type:'disabled'};
  if(provider==='groq'&&model.includes('gpt-oss'))body.reasoning_effort='low';
  const headers={'Content-Type':'application/json'};
  if(!offline)headers.Authorization=`Bearer ${config.key}`;
  try {
    const response=await request(endpoint,{method:'POST',signal:AbortSignal.any([signal,AbortSignal.timeout(offline?900000:240000)]),headers,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify(body)});
    if(!response.ok){
      const message=({401:'Ключ не принят. Проверьте его в настройках.',403:'Доступ закрыт. Проверьте регион и права проекта.',404:'Модель не найдена. Проверьте её идентификатор.',429:'Достигнут лимит запросов или токенов. Проверьте квоту.',413:'Превышен объём запроса.'})[response.status];
      return {error:`${name} (${response.status}). ${message||'Проверьте модель и доступность сервиса.'}`,split:response.status===413};
    }
    const responseBody=await response.json();
    const choice=offline?responseBody:responseBody.choices?.[0];
    if((choice?.finish_reason||choice?.done_reason)==='length')return {split:true,error:`${name} достиг лимита длины ответа.`};
    const content=choice?.message?.content;
    if(!content)return {error:`${name} не вернул текст.`};
    try {return study?{study:decodeStudy(content,study)}:{part:decode(content)};}
    catch{return {split:true,error:`${name} вернул ответ в неподходящем формате.`};}
  }catch(error){
    if(signal.aborted)throw error;
    if(error.name==='TimeoutError')return {error:`${name} не успел завершить запрос.`};
    return {error:offline?'Запустите Ollama и проверьте установку модели.':`Нет связи с ${name}. Проверьте интернет и регион. При ограничениях браузера откройте Lectum через Запуск.cmd.`};
  }
}
