import {retrieval,quickAnswer,buildMessages,safeHttps} from "./chat-core.mjs?v=2.2";
import {conceptIntent,lookupConcept,conceptExplanation,reasoningIntent} from "./chat-concepts.mjs?v=2.2";
const $=id=>document.getElementById(id),rows=JSON.parse($("data").textContent).news||[];
const transcript=$("chatMessages"),input=$("chatQuestion"),status=$("chatStatus"),progress=$("chatProgress");
const mobile=matchMedia("(max-width: 920px)");
let worker=null,ready=false,busy=false,mode="news",selectedId=null,priorIds=[],history=[],active=null,pending=null,lastConcept=null;
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function scroll(stream=false){
 const last=transcript.lastElementChild;
 if(!stream&&last&&last.offsetHeight>transcript.clientHeight-18){transcript.scrollTop+=last.getBoundingClientRect().top-transcript.getBoundingClientRect().top-9}
 else transcript.scrollTop=transcript.scrollHeight;
}
function fitDock(){
 if(mobile.matches)return;
 const dock=$("chatDock"),top=Math.max(12,dock.getBoundingClientRect().top);
 dock.style.setProperty("--chat-height",Math.max(400,Math.min(innerHeight-24,innerHeight-top-12))+"px");
}
let resizeFrame=0;function scheduleFit(){if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;fitDock()})}
window.addEventListener("scroll",scheduleFit,{passive:true});window.addEventListener("resize",scheduleFit);
function msg(role,label,text,sources=[],sourceKind="news"){
 const node=el("div",null,"chat-message "+role),bubble=el("div",text,"chat-bubble");node.append(el("div",label,"who"),bubble);transcript.append(node);
 if(sources.length)appendSources(bubble,sources,sourceKind);scroll();return bubble;
}
function appendSources(bubble,sources,kind="news"){
 const div=el("div",null,"chat-sources");div.append(el("span",kind==="concept"?"关联文章（仅供理解新闻语境）":"参考归档 · 阅读原文","chat-sources-label"));
 sources.forEach((x,i)=>{const href=safeHttps(x.url);if(!href)return;const a=el("a","["+String(i+1)+"] "+(x.title_zh||x.title)+" ↗");a.href=href;a.target="_blank";a.rel="noopener noreferrer";div.append(a)});bubble.append(div);
}
function action(bubble,text,fn){
 const b=el("button",text,"chat-answer-action");b.type="button";b.onclick=fn;bubble.append(b);scroll();
}
function setState(label,detail="",pct=null){$("chatState").textContent=label;status.textContent=detail;progress.hidden=pct===null;if(pct!==null)progress.value=Math.max(0,Math.min(100,pct))}
function controls(){
 $("chatLoad").disabled=busy||ready;$("chatLoad").textContent=ready?"✓ AI 已开启":"开启本机 AI";
 $("chatStop").disabled=!busy;$("chatStop").hidden=!busy;
 $("chatSend").disabled=busy;$("chatDevice").disabled=busy||ready;$("chatUnload").disabled=!ready||busy;
}
function openDock({hero=false}={}){
 if(mobile.matches){$("chatDock").classList.add("open");$("chatDockToggle").setAttribute("aria-expanded","true")}
 else if(hero&&$("chatDock").getBoundingClientRect().top>innerHeight-120)$("readingDesk").scrollIntoView({block:"start"});
 fitDock();input.focus({preventScroll:true});
}
function closeDock(){$("chatDock").classList.remove("open");$("chatDockToggle").setAttribute("aria-expanded","false")}
$("chatDockToggle").onclick=()=>openDock();$("chatClose").onclick=closeDock;
document.querySelector('a[href="#radarChat"]').addEventListener("click",e=>{e.preventDefault();openDock({hero:true})});
if(location.hash==="#radarChat"&&mobile.matches)openDock();
mobile.addEventListener?.("change",()=>{if(!mobile.matches)closeDock()});
function setMode(next){
 mode=next;$("chatNews").setAttribute("aria-pressed",String(mode==="news"));$("chatGeneral").setAttribute("aria-pressed",String(mode==="general"));
 if(mode==="general"){selectedId=null;priorIds=[];showSelection()}else showSelection();
}
function showSelection(){
 const x=rows.find(r=>r.id===selectedId);$("chatContext").hidden=!x;$("chatContextLabel").textContent=x?"正在讨论："+(x.title_zh||x.title):"";
 input.placeholder=x?"问这篇新闻，例如：集群是啥？":mode==="general"?"直接提问（不联网）…":"问今天的新闻，或者直接问一个技术名词…";
}
function storeTurn(req,text){
 history.push({mode:req.mode,selectedId:req.selectedId,role:"user",content:req.question},{mode:req.mode,selectedId:req.selectedId,role:"assistant",content:text});
 if(history.length>24)history=history.slice(-24);
}
function release(){if(worker)worker.terminate();worker=null;ready=false;busy=false;active=null;controls();progress.hidden=true}
function failed(message){
 const previous=active;release();
 setState("模型暂不可用","可能是网络、浏览器或内存问题；可重试或在设置中切换 CPU。");
 if(previous){
  const answer=previous.definition?conceptExplanation(previous.definition,previous.result?.rows||[]):"本机 AI 生成失败，暂时不能可靠回答这个问题。请重新开启或在设置里选择 CPU。";
  previous.bubble.textContent=answer;pending=previous;action(previous.bubble,"重新开启 AI 回答",()=>start(previous));
 }else{msg("assistant","系统","模型加载未完成。可以重试、切换 CPU，或先查看新闻和技术词典。")}
 scroll();console.warn("Local AI error:",String(message||"").slice(0,220));
}
function start(request=null){
 if(request)pending=request;
 if(ready){if(pending&&!busy){const n=pending;pending=null;generate(n)}return}
 if(busy)return;
 if(!window.Worker||!window.isSecureContext||location.protocol==="file:"){setState("本机模型未开启","请使用 HTTPS 网页（或本地 HTTP 服务器）；基础资料检索仍可用。");return}
 busy=true;controls();setState("正在加载","首次约 800 MB；下载后由浏览器缓存。");
 try{worker=new Worker(new URL("./chat-worker.mjs?v=2.2",import.meta.url),{type:"module"});}catch(e){failed(e.message);return}
 worker.onmessage=({data:m})=>{
  if(m.type==="status")setState("正在加载",m.message);
  else if(m.type==="progress")setState("正在下载",m.file+" · 当前文件",m.percent??null);
  else if(m.type==="ready"){ready=true;busy=false;controls();setState("✓ 本机 AI 就绪","Qwen2.5-0.5B · "+(m.device==="webgpu"?"WebGPU 加速":"CPU/WASM"));if(pending){const n=pending;pending=null;generate(n)}}
  else if(m.type==="token"&&active){active.partial+=m.text;active.bubble.textContent=active.partial;scroll(true)}
  else if(m.type==="done"&&active){const a=active;active=null;busy=false;controls();const response=(m.answer||a.partial).trim()||"模型没有生成有效回答。";a.bubble.textContent=response;if(a.result?.rows?.length)appendSources(a.bubble,a.result.rows,a.mode);storeTurn(a,response);setState("✓ 本机 AI 就绪","回答可能有误，请核对原文。");scroll()}
  else if(m.type==="error")failed(m.message);
 };
 worker.onerror=e=>{e.preventDefault();failed(e.message)};worker.postMessage({type:"load",device:$("chatDevice").value});
}
function stop(){
 const a=active;release();pending=null;
 if(a){a.bubble.textContent=(a.partial||"")+"\n【生成已停止】";if(a.result?.rows?.length)appendSources(a.bubble,a.result.rows,a.mode)}
 setState("已停止","重新开启时可使用浏览器缓存。");scroll();
}
function generate(req){
 if(!ready||busy)return;
 const bubble=msg("assistant",req.mode==="concept"?"Qwen 本机 AI · 概念解释":req.mode==="general"?"Qwen 本机 AI · 自由聊天":"Qwen 本机 AI","正在组织回答…");
 active={...req,bubble,partial:""};busy=true;controls();setState("AI 正在回答","本机推理，CPU 模式可能较慢。");
 const context=history.filter(x=>x.mode===req.mode&&x.selectedId===req.selectedId);
 worker.postMessage({type:"generate",messages:buildMessages({mode:req.mode,question:req.question,rows:req.result?.rows||[],history:context,definition:req.definition})});
}
function offerModel(req,message){
 pending=req;
 const bubble=msg("assistant","需要本机 AI",message,req.result?.rows||[],req.mode);
 action(bubble,"开启 AI 并回答此问题（首次约 800 MB）",()=>{if(busy)return;start(req)});
}
function send(){
 if(busy)return;
 const q=input.value.trim().slice(0,600);if(!q)return;
 pending=null;input.value="";msg("user","你",q);
 let result=mode==="news"?retrieval(rows,q,{selectedId,previousIds:priorIds,now:new Date()}):null;
 if(result?.rows.length)priorIds=result.rows.map(x=>x.id);
 const followConcept=lastConcept&&/^(?:那|那么|它|这个|该|再|继续|能不能|有没有|举个|举例|更|具体|为什么)/.test(q)&&!/(新闻|今天|昨天|最新)/.test(q);
 const concept=conceptIntent(q)||followConcept,definition=lookupConcept(q)||(followConcept?lastConcept.definition:null);
 const req={question:followConcept&&!conceptIntent(q)?lastConcept.question+"；追问："+q:q,mode:concept?"concept":mode,result,definition,selectedId:mode==="news"?selectedId:null};
 if(concept){
  lastConcept={question:req.question,definition};
  // Use an accurate curated definition immediately for direct definition queries.
  if(definition&&conceptIntent(q)){
   const answer=conceptExplanation(definition,result?.rows||[]),bubble=msg("assistant","技术词典 · 直接解释",answer,result?.rows||[],"concept");storeTurn(req,answer);
   action(bubble,ready?"让 AI 进一步讲解":"开启 AI 进一步讲解（首次约 800 MB）",()=>{if(!busy)start(req)});return;
  }
  if(ready)generate(req);else offerModel(req,"这个问题需要结合概念生成解释，技术词典目前没有足够的直接答案。开启本机 AI 后，我会接着回答，而不是复述新闻摘要。");return;
 }
 lastConcept=null;
 if(mode==="general"){if(ready)generate(req);else offerModel(req,"自由聊天需要开启本机 AI（首次下载约 800 MB，无需账号或 API Key）。");return}
 const asksNews=/今天|今日|当天|昨天|昨日|最新|最近|新闻|资讯|发布|news|today|yesterday|latest/i.test(q);
 if(!result?.rows.length){
  if(asksNews||result?.reason==="no_date"){const answer=quickAnswer(q,result);msg("assistant","新闻检索",answer);storeTurn(req,answer);return}
  req.mode="general";req.result=null;if(ready)generate(req);else offerModel(req,"当前归档没有找到相关资料。开启本机 AI 后可直接回答一般问题。");return;
 }
 if(ready){generate(req);return}
 if(reasoningIntent(q)&&!/(研究启发|研究感悟|有什么感悟|复现建议)/.test(q)){offerModel(req,"已找到相关资料，但这个问题需要分析，不能仅用新闻摘要代替答案。开启本机 AI 后自动继续回答。");return}
 const answer=quickAnswer(q,result);msg("assistant","新闻检索 · 已收录资料",answer,result.rows);storeTurn(req,answer);
}
$("chatNews").onclick=()=>setMode("news");$("chatGeneral").onclick=()=>setMode("general");
$("chatLoad").onclick=()=>start();$("chatStop").onclick=stop;$("chatUnload").onclick=()=>{release();pending=null;setState("未开启","模型已释放，缓存仍由浏览器管理。")};
$("chatForm").addEventListener("submit",e=>{e.preventDefault();send()});input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}});
$("chatClear").onclick=()=>{if(busy)stop();pending=null;transcript.replaceChildren();history=[];priorIds=[];lastConcept=null;selectedId=null;showSelection();welcome()};
$("chatUnselect").onclick=()=>{selectedId=null;lastConcept=null;priorIds=[];showSelection()};
for(const prompt of document.querySelectorAll("[data-chat-prompt]"))prompt.onclick=()=>{setMode("news");if(prompt.dataset.chatPrompt.includes("今天")||prompt.dataset.chatPrompt.includes("最近")){selectedId=null;showSelection()}input.value=prompt.dataset.chatPrompt;input.focus({preventScroll:true})};
window.addEventListener("radar:ask",e=>{const found=rows.find(x=>x.id===e.detail?.id);if(!found)return;setMode("news");selectedId=found.id;priorIds=[found.id];lastConcept=null;pending=null;showSelection();openDock()});
function welcome(){msg("assistant","Radar Copilot","边读新闻，边问问题。\n直接问「集群是啥？」这类常见术语，无需下载；开启本机 AI 后可继续追问和自由聊天。")}
welcome();setMode("news");controls();fitDock();setState("技术词典已就绪","开启 AI 首次约 800 MB，推荐 Chrome/Edge + Wi-Fi。");
