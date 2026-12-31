import {retrieval,quickAnswer,buildMessages,safeHttps} from "./chat-core.mjs";
const $=id=>document.getElementById(id);
const rows=JSON.parse($("data").textContent).news||[];
const transcript=$("chatMessages"),input=$("chatQuestion"),status=$("chatStatus"),progress=$("chatProgress");
let worker=null,ready=false,busy=false,mode="news",selectedId=null,priorIds=[],history=[],active=null;
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function scroll(){transcript.scrollTop=transcript.scrollHeight}
function msg(role,label,text,sources=[]){
 const node=el("div",null,"chat-message "+role),bubble=el("div",text,"chat-bubble");node.append(el("div",label,"who"),bubble);transcript.append(node);
 if(sources.length)appendSources(bubble,sources);
 scroll();return bubble;
}
function appendSources(bubble,sources){
 const div=el("div",null,"chat-sources");div.append(el("span","参考归档（检索结果，不等于模型已验证每句话）","chat-sources-label"));
 sources.forEach((x,i)=>{const href=safeHttps(x.url);if(!href)return;const a=el("a","["+String(i+1)+"] "+(x.title_zh||x.title)+" · "+x.source+" ↗");a.href=href;a.target="_blank";a.rel="noopener noreferrer";div.append(a)});bubble.append(div);
}
function setState(label,detail="",pct=null){
 $("chatState").textContent=label;status.textContent=detail;progress.hidden=pct===null;if(pct!==null)progress.value=Math.max(0,Math.min(100,pct));
}
function controls(){
 $("chatLoad").disabled=busy||ready;
 $("chatStop").disabled=!busy;
 $("chatSend").disabled=busy;
 $("chatDevice").disabled=busy||ready;
 $("chatUnload").disabled=!ready||busy;
}
function setMode(next){
 mode=next;$("chatNews").setAttribute("aria-pressed",String(mode==="news"));$("chatGeneral").setAttribute("aria-pressed",String(mode==="general"));
 if(mode==="general"){selectedId=null;showSelection();input.placeholder="向本机 AI 提问（不联网、不查询实时信息）…"}else input.placeholder="比如：今天有什么大模型新闻？有什么研究启发？";
}
function showSelection(){
 const x=rows.find(r=>r.id===selectedId);
 $("chatContext").hidden=!x;$("chatContextLabel").textContent=x?"指定新闻："+(x.title_zh||x.title):"";
}
function storeTurn(question,text,kind){
 history.push({mode:kind,role:"user",content:question},{mode:kind,role:"assistant",content:text});
 if(history.length>24)history=history.slice(-24);
}
function release(){
 if(worker)worker.terminate();worker=null;ready=false;busy=false;active=null;controls();progress.hidden=true;
}
function failed(message){
 const previous=active;release();
 setState("本机模型暂不可用","可能是网络、浏览器兼容性或内存不足；可以改用 CPU 或继续免费资料检索。");
 if(previous){
  const text=previous.mode==="news"?"本机 AI 生成失败。下面是资料检索结果（非生成式 AI）：\n"+quickAnswer(previous.question,previous.result):"本机 AI 生成失败，请重新加载或选择 CPU 模式。";
  previous.bubble.textContent=text;if(previous.result?.rows?.length)appendSources(previous.bubble,previous.result.rows);
 }else{
  msg("assistant","系统", "模型加载未完成。请确认网络、可用磁盘空间和浏览器支持；可重试或改用 CPU。新闻资料检索仍可用。");
 }
 scroll();console.warn("Local AI error:",String(message||"").slice(0,220));
}
function start(){
 if(ready||busy)return;
 if(!window.Worker||!window.isSecureContext||location.protocol==="file:"){
  setState("本机模型未开启","请使用 HTTPS 网页（或本地 http://localhost），资料检索不受影响。");return;
 }
 busy=true;controls();setState("正在加载","首次约 800 MB，下载后由浏览器缓存；请勿关闭本页。");
 try{worker=new Worker(new URL("./chat-worker.mjs",import.meta.url),{type:"module"});}
 catch(e){failed(e.message);return}
 worker.onmessage=({data:m})=>{
  if(m.type==="status")setState("正在加载",m.message);
  else if(m.type==="progress")setState("正在下载",m.file+" · 当前文件进度",m.percent??null);
  else if(m.type==="ready"){ready=true;busy=false;controls();setState("✓ 本机 AI 就绪", "Qwen2.5-0.5B-Instruct · "+(m.device==="webgpu"?"WebGPU 加速":"CPU/WASM")+" · 不发送聊天给模型服务");}
  else if(m.type==="token"&&active){active.partial+=m.text;active.bubble.textContent=active.partial;scroll()}
  else if(m.type==="done"&&active){
   const a=active;active=null;busy=false;controls();const response=(m.answer||a.partial).trim()||"模型没有生成有效回答。";
   a.bubble.textContent=response;if(a.result?.rows?.length)appendSources(a.bubble,a.result.rows);
   storeTurn(a.question,response,a.mode);setState("✓ 本机 AI 就绪","可以继续提问。回答可能有误，请以原始新闻为准。");scroll();
  }
  else if(m.type==="error")failed(m.message);
 };
 worker.onerror=e=>{e.preventDefault();failed(e.message)};
 worker.postMessage({type:"load",device:$("chatDevice").value});
}
function stop(){
 const a=active;release();
 if(a){a.bubble.textContent=(a.partial||"")+"\n【生成已停止】";if(a.result?.rows?.length)appendSources(a.bubble,a.result.rows)}
 setState("已停止","已释放运行中的模型。重新开启时可优先使用浏览器缓存。");scroll();
}
function send(){
 if(busy)return;
 const q=input.value.trim().slice(0,600);if(!q)return;
 input.value="";msg("user","你",q);
 const result=mode==="news"?retrieval(rows,q,{selectedId,previousIds:priorIds,now:new Date()}):null;
 if(result)priorIds=result.rows.map(x=>x.id);
 if(result&&!result.rows.length){
  const answer=quickAnswer(q,result);msg("assistant","资料检索 · 非生成式 AI",answer);storeTurn(q,answer,mode);return;
 }
 if(!ready){
  if(mode==="news"){const answer=quickAnswer(q,result);msg("assistant","资料检索 · 非生成式 AI",answer,result.rows);storeTurn(q,answer,mode)}
  else msg("assistant","系统","自由聊天需要先点击“开启本机 AI”。无需 API Key；首次下载模型约 800 MB，之后可使用本机缓存。");
  return;
 }
 const bubble=msg("assistant","Qwen 本机 AI","正在组织回答…");
 active={question:q,mode,result,bubble,partial:""};busy=true;controls();setState("AI 正在回答","本机推理中，CPU 模式可能较慢。");
 const context=history.filter(x=>x.mode===mode);worker.postMessage({type:"generate",messages:buildMessages({mode,question:q,rows:result?.rows||[],history:context})});
}
$("chatNews").onclick=()=>setMode("news");$("chatGeneral").onclick=()=>setMode("general");
$("chatLoad").onclick=start;$("chatStop").onclick=stop;$("chatUnload").onclick=()=>{release();setState("未开启","模型已释放，下载文件仍由浏览器管理。")};
$("chatForm").addEventListener("submit",e=>{e.preventDefault();send()});
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}});
$("chatClear").onclick=()=>{if(busy)stop();transcript.replaceChildren();history=[];priorIds=[];selectedId=null;showSelection();welcome()};
$("chatUnselect").onclick=()=>{selectedId=null;showSelection()};
for(const prompt of document.querySelectorAll("[data-chat-prompt]"))prompt.onclick=()=>{setMode("news");selectedId=null;showSelection();input.value=prompt.dataset.chatPrompt;input.focus()};
window.addEventListener("radar:ask",e=>{const found=rows.find(x=>x.id===e.detail?.id);if(!found)return;setMode("news");selectedId=found.id;showSelection();input.value="这条新闻有什么研究启发？";$("radarChat").scrollIntoView({block:"start"});input.focus()});
function welcome(){msg("assistant","Radar Copilot","你好！我可以帮你查找每日新闻、理解技术术语、整理研究启发。\n\n默认是无需下载的资料检索。开启本机 AI 后，就能使用 Qwen 小模型生成答案和自由聊天。");}
welcome();setMode("news");controls();setState("未开启本机 AI","首次下载约 800 MB；推荐 Chrome/Edge 和 Wi-Fi。聊天和个人笔记不上传至推理服务。");
