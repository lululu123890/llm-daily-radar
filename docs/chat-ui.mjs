import {buildMessages} from "./chat-core.mjs?v=2.3";
import {conceptIntent,lookupConcept,conceptExplanation} from "./chat-concepts.mjs?v=2.3";
const $=id=>document.getElementById(id);
const transcript=$("chatMessages"),input=$("chatQuestion"),status=$("chatStatus"),progress=$("chatProgress"),mobile=matchMedia("(max-width: 920px)");
let worker=null,ready=false,busy=false,history=[],active=null,pending=null;
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function scroll(stream=false){
 const last=transcript.lastElementChild;
 if(!stream&&last&&last.offsetHeight>transcript.clientHeight-18)transcript.scrollTop+=last.getBoundingClientRect().top-transcript.getBoundingClientRect().top-9;
 else transcript.scrollTop=transcript.scrollHeight;
}
function fitDock(){if(mobile.matches)return;const dock=$("chatDock"),top=Math.max(12,dock.getBoundingClientRect().top);dock.style.setProperty("--chat-height",Math.max(400,Math.min(innerHeight-24,innerHeight-top-12))+"px")}
let resizeFrame=0;function scheduleFit(){if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;fitDock()})}
window.addEventListener("scroll",scheduleFit,{passive:true});window.addEventListener("resize",scheduleFit);
function msg(role,label,text){const node=el("div",null,"chat-message "+role),bubble=el("div",text,"chat-bubble");node.append(el("div",label,"who"),bubble);transcript.append(node);scroll();return bubble}
function action(bubble,text,fn){const b=el("button",text,"chat-answer-action");b.type="button";b.onclick=()=>{if(!busy)fn()};bubble.append(b);scroll()}
function setState(label,detail="",pct=null){$("chatState").textContent=label;status.textContent=detail;progress.hidden=pct===null;if(pct!==null)progress.value=Math.max(0,Math.min(100,pct))}
function controls(){$("chatLoad").disabled=busy||ready;$("chatLoad").textContent=ready?"✓ AI 已开启":"开启本机 AI";$("chatStop").disabled=!busy;$("chatStop").hidden=!busy;$("chatSend").disabled=busy;$("chatDevice").disabled=busy||ready;$("chatUnload").disabled=!ready||busy}
function openDock({hero=false}={}){
 if(mobile.matches){$("chatDock").classList.add("open");$("chatDockToggle").setAttribute("aria-expanded","true")}
 else if(hero&&$("chatDock").getBoundingClientRect().top>innerHeight-120)$("readingDesk").scrollIntoView({block:"start"});
 fitDock();input.focus({preventScroll:true});
}
function closeDock(){$("chatDock").classList.remove("open");$("chatDockToggle").setAttribute("aria-expanded","false")}
$("chatDockToggle").onclick=()=>openDock();$("chatClose").onclick=closeDock;
document.querySelector('a[href="#radarChat"]').addEventListener("click",e=>{e.preventDefault();openDock({hero:true})});
if(location.hash==="#radarChat"&&mobile.matches)openDock();mobile.addEventListener?.("change",()=>{if(!mobile.matches)closeDock()});
function storeTurn(question,text){history.push({role:"user",content:question},{role:"assistant",content:text});if(history.length>24)history=history.slice(-24)}
function release(){if(worker)worker.terminate();worker=null;ready=false;busy=false;active=null;controls();progress.hidden=true}
function failed(message){const previous=active;release();setState("模型暂不可用","可能是网络、浏览器或内存问题；可重试或在设置中切换 CPU。");if(previous){previous.bubble.textContent=previous.definition?conceptExplanation(previous.definition):"本机 AI 暂时无法回答，请重试或切换 CPU。";pending=previous;action(previous.bubble,"重新开启 AI 回答",()=>start(previous))}else msg("assistant","系统","模型加载未完成。可以重试、切换 CPU，或先使用常见术语解释。");scroll();console.warn("Local AI error:",String(message||"").slice(0,220))}
function start(request=null){
 if(request)pending=request;
 if(ready){if(pending&&!busy){const n=pending;pending=null;generate(n)}return}
 if(busy)return;
 if(!window.Worker||!window.isSecureContext||location.protocol==="file:"){setState("本机模型未开启","请使用 HTTPS 网页（或本地 HTTP 服务器）。");return}
 busy=true;controls();setState("正在加载","首次约 800 MB；下载后由浏览器缓存。");
 try{worker=new Worker(new URL("./chat-worker.mjs?v=2.3",import.meta.url),{type:"module"})}catch(e){failed(e.message);return}
 worker.onmessage=({data:m})=>{
  if(m.type==="status")setState("正在加载",m.message);
  else if(m.type==="progress")setState("正在下载",m.file+" · 当前文件",m.percent??null);
  else if(m.type==="ready"){ready=true;busy=false;controls();setState("✓ 本机 AI 就绪","Qwen2.5-0.5B · "+(m.device==="webgpu"?"WebGPU 加速":"CPU/WASM"));if(pending){const n=pending;pending=null;generate(n)}}
  else if(m.type==="token"&&active){active.partial+=m.text;active.bubble.textContent=active.partial;scroll(true)}
  else if(m.type==="done"&&active){const a=active;active=null;busy=false;controls();const response=(m.answer||a.partial).trim()||"模型没有生成有效回答。";a.bubble.textContent=response;storeTurn(a.question,response);setState("✓ 本机 AI 就绪","回答可能有误，请独立核实。");scroll()}
  else if(m.type==="error")failed(m.message);
 };worker.onerror=e=>{e.preventDefault();failed(e.message)};worker.postMessage({type:"load",device:$("chatDevice").value});
}
function stop(){const a=active;release();pending=null;if(a)a.bubble.textContent=(a.partial||"")+"\n【生成已停止】";setState("已停止","重新开启时可使用浏览器缓存。");scroll()}
function generate(req){if(!ready||busy)return;const bubble=msg("assistant","Qwen 本机 AI","正在组织回答…");active={...req,bubble,partial:""};busy=true;controls();setState("AI 正在回答","本机推理，CPU 模式可能较慢。");worker.postMessage({type:"generate",messages:buildMessages({question:req.question,history,definition:req.definition})})}
function send(){
 if(busy)return;const q=input.value.trim().slice(0,600);if(!q)return;pending=null;input.value="";msg("user","你",q);
 const definition=lookupConcept(q),req={question:q,definition};
 if(ready){generate(req);return}
 if(definition){const answer=conceptExplanation(definition),bubble=msg("assistant","技术词典 · 直接解释",answer);storeTurn(q,answer);action(bubble,"开启 AI 进一步讲解（首次约 800 MB）",()=>start(req));return}
 pending=req;const bubble=msg("assistant","本机 AI 尚未开启",conceptIntent(q)?"这个术语不在内置词典中，开启本机 AI 后继续回答。":"开启本机 AI 后可以自由提问；无需注册或 API Key。");action(bubble,"开启 AI 并回答此问题（首次约 800 MB）",()=>start(req));
}
$("chatLoad").onclick=()=>start();$("chatStop").onclick=stop;$("chatUnload").onclick=()=>{release();pending=null;setState("未开启","模型已释放，缓存仍由浏览器管理。")};
$("chatForm").addEventListener("submit",e=>{e.preventDefault();send()});input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}});
$("chatClear").onclick=()=>{if(busy)stop();pending=null;transcript.replaceChildren();history=[];welcome()};
for(const prompt of document.querySelectorAll("[data-chat-prompt]"))prompt.onclick=()=>{input.value=prompt.dataset.chatPrompt;input.focus({preventScroll:true})};
function welcome(){msg("assistant","Radar Copilot","你好，我是你的本机聊天助手。想问什么直接输入即可。\n常见技术术语无需下载；开启本机 AI 后，可以自由聊天和继续追问。")}
welcome();controls();fitDock();setState("技术词典已就绪","开启 AI 首次约 800 MB，推荐 Chrome/Edge + Wi-Fi。");
