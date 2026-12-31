// Runs only after the visitor opts in to downloading a local model.
const LIB="https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const MODEL="onnx-community/Qwen2.5-0.5B-Instruct-ONNX-MHA";
const REVISION="b1e71b59c0c33ee49eb562303578961795624293";
let api=null,generator=null,busy=false;
function send(type,extra={}){self.postMessage({type,...extra})}
function progress(p){
 if(p.status==="progress")send("progress",{file:String(p.file||"").split("/").at(-1).slice(0,90),percent:Number.isFinite(p.progress)?Math.round(p.progress):null});
 else if(p.status==="done"&&String(p.file||"").endsWith("model_q4.onnx"))send("status",{message:"权重下载完成，正在初始化推理引擎（CPU 可能需要等待）…"});
 else if(p.status==="initiate"||p.status==="download")send("status",{message:"正在准备模型文件…"});
}
async function load(mode){
 api=await import(LIB);
 api.env.allowLocalModels=false;api.env.useBrowserCache=true;
 // GitHub Pages is not cross-origin isolated; single-thread WASM is compatible.
 api.env.backends.onnx.wasm.numThreads=1;api.env.backends.onnx.wasm.proxy=false;
 let devices=mode==="cpu"?["wasm"]:mode==="gpu"?["webgpu"]:["webgpu","wasm"];
 if(mode==="auto"){
  try{if(!self.navigator.gpu||!(await self.navigator.gpu.requestAdapter()))devices=["wasm"]}catch{devices=["wasm"]}
 }
 let last;
 for(const device of devices){
  try{
   send("status",{message:device==="webgpu"?"正在初始化 WebGPU 模型…":"正在初始化 CPU/WASM 模型（可能较慢）…"});
   generator=await api.pipeline("text-generation",MODEL,{revision:REVISION,device,dtype:"q4",progress_callback:progress});
   send("ready",{device,model:MODEL});return;
  }catch(e){last=e;generator=null;if(device==="webgpu"&&devices.length>1)send("status",{message:"WebGPU 未能启动，正在尝试 CPU 模式…"});}
 }
 throw last||new Error("无法初始化模型");
}
async function generate(messages){
 if(!generator)throw Error("模型尚未加载");
 const streamer=new api.TextStreamer(generator.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:text=>send("token",{text})});
 const result=await generator(messages,{max_new_tokens:220,do_sample:false,repetition_penalty:1.06,streamer});
 const raw=result?.[0]?.generated_text;
 const answer=Array.isArray(raw)?raw.at(-1)?.content:typeof raw==="string"?raw:"";
 send("done",{answer:typeof answer==="string"?answer:""});
}
self.onmessage=async (event)=>{
 const m=event.data||{};
 if(busy)return;
 if(m.type!=="load"&&m.type!=="generate")return;
 busy=true;
 try{if(m.type==="load")await load(m.device);else await generate(m.messages)}
 catch(e){send("error",{phase:m.type,message:String(e?.message||"模型执行失败").slice(0,220)})}
 finally{busy=false}
};
