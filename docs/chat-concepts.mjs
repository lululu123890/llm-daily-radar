// Human-authored, small offline glossary. No model or network required.
const GLOSSARY=[
 {name:"HyperPod",aliases:["hyperpod","超节点集群"],definition:"HyperPod 是 AWS SageMaker 用来管理大规模机器学习计算资源的服务能力，可以把多台计算节点组织为集群，供大型模型训练和推理使用。",example:"例如，模型推理要试不同 GPU 数量与并发配置时，可以在 HyperPod 集群中安排测试。"},
 {name:"张量并行（Tensor Parallelism）",aliases:["张量并行","tensor parallelism"],definition:"把同一层的大矩阵运算拆成几个部分，分给多个 GPU 同时计算，再通过通信合并结果。",example:"单块 GPU 放不下模型某层时，可让两块 GPU 分别计算不同部分；通信也会带来开销。"},
 {name:"推测解码（Speculative Decoding）",aliases:["推测解码","投机解码","speculative decoding"],definition:"用较小或较快的草稿模型先猜出多个候选 token，再由目标大模型一次验证。通过验证的 token 就不用逐一重新生成。",example:"候选猜得准可以提升生成速度，猜得不准或额外开销大时则未必更快。"},
 {name:"KV Cache",aliases:["kv cache","kv缓存","kv 缓存","键值缓存"],definition:"生成时保存前面 token 的注意力 Key 和 Value，后续生成新 token 时复用，避免反复计算前面的内容。",example:"对话越长，缓存通常越大，因而会占用更多显存。"},
 {name:"计算集群（Cluster）",aliases:["gpu集群","gpu 集群","计算集群","集群","cluster"],definition:"集群就是把多台服务器或计算节点通过网络连接起来，作为一个计算资源池协同工作。它们可以共同训练大模型，也可以分担不同用户的推理请求。",example:"如果一台服务器算力不够，可以用多台服务器上的 GPU 分工计算；具体怎样分工取决于数据并行、张量并行等策略。"},
 {name:"大模型推理（Inference）",aliases:["模型推理","推理","inference"],definition:"推理是用已经训练好的模型处理新输入、产生预测或生成回答的过程。它通常不修改模型参数。",example:"你输入一句问题，语言模型逐步生成答案，就是一次推理；重新更新模型权重才属于训练。"},
 {name:"训练（Training）",aliases:["模型训练","训练","training"],definition:"通过样本和损失函数调整模型参数，使模型在指定任务上做得更好。",example:"语音情感分类中，让模型从带标签的音频学习，训练完成后再在未见样本上评估。"},
 {name:"微调（Fine-tuning / SFT）",aliases:["普通sft","监督微调","微调","fine-tuning","sft"],definition:"在已经预训练好的模型基础上，用任务相关的数据继续训练。SFT（监督微调）使用输入与目标答案对监督模型。",example:"用音频与人工情绪标签训练一个已有语音大模型，使它更适合情感识别。"},
 {name:"LoRA",aliases:["lora","低秩适配","低秩微调"],definition:"一种参数高效微调方法：通常冻结原始模型参数，为部分权重矩阵增加低秩可训练增量。",example:"微调大模型时不必更新全部权重，从而减少需要训练的参数和部分显存开销。"},
 {name:"量化（Quantization）",aliases:["量化","quantization","4-bit","4bit"],definition:"用较低精度的数值格式表示模型权重或运算，如将部分权重从 16/32 位压缩到 4 位。",example:"模型文件和显存占用通常变小，但速度与精度变化需要实际测试。"},
 {name:"Token",aliases:["token","词元","标记单元"],definition:"Token 是模型处理文本时的基本离散单元，可以是一个字、词的一部分、标点或其他符号。它并不总等于一个单词。",example:"语言模型把问题编码为 token，逐个预测后续 token 生成回答。"},
 {name:"首 token 延迟（TTFT）",aliases:["ttft","首 token 延迟","首token延迟","首词延迟"],definition:"从发送请求到模型生成第一个输出 token 所经过的时间。",example:"它反映开始响应的快慢；之后每个 token 的生成速度还需要看吞吐等指标。"},
 {name:"吞吐量（Throughput）",aliases:["吞吐量","吞吐","throughput"],definition:"单位时间内处理的工作量。大模型服务常用每秒生成 token 数或每秒完成请求数衡量。",example:"在相同硬件上，吞吐更高通常意味着能服务更多请求，但也要同时看响应延迟。"},
 {name:"批处理（Batching）",aliases:["批处理","batching","batch size","批大小","batch"],definition:"把多个输入请求合在一批进行计算，而不是每个请求完全独立处理。",example:"合并多个推理请求可能提高 GPU 利用率，但等批次形成也可能增加延迟。"},
 {name:"GPU",aliases:["gpu","图形处理器","显卡"],definition:"GPU 是适合大规模并行数值运算的处理器。神经网络的矩阵计算可以利用它的并行能力。",example:"训练语音大模型或推理语言模型时，GPU 可加速大量矩阵乘法。"},
 {name:"多模态（Multimodal）",aliases:["多模态","multimodal"],definition:"让模型处理或结合不同类型的信息，例如文字、音频、图像和视频。",example:"语音情感识别可以结合说话内容的语义与音高、强度、语速等声学信息。"},
 {name:"RAG（检索增强生成）",aliases:["rag","检索增强生成"],definition:"先从知识库检索与问题相关的资料，再把资料提供给生成模型，帮助它回答问题。",example:"这网页先检索已收录的新闻，再让本机模型根据资料组织答案；仍需核查原文。"},
 {name:"ASR（自动语音识别）",aliases:["asr","自动语音识别"],definition:"把人类的说话音频自动转换成文本。语音识别的是内容，不等于语音情绪识别。",example:"把采访录音转成逐句文本，通常是 ASR 的任务。"},
 {name:"LLM（大语言模型）",aliases:["llm","大语言模型","大模型"],definition:"大语言模型是通过大量数据训练、能理解或生成语言的神经网络模型。通常根据输入预测后续 token，也可经过任务适配。",example:"Qwen、Gemini 等模型可用于问答、摘要、写作或其他语言任务。"},
 {name:"WebGPU",aliases:["webgpu"],definition:"浏览器中的图形与通用并行计算接口，可以让网页使用设备 GPU 运行计算任务。",example:"本网站的本机 AI 可尝试 WebGPU 加速；设备不支持时可切换 CPU 模式。"},
 {name:"API Key",aliases:["api key","api 密钥","apikey"],definition:"用于向某个 API 服务证明调用者身份或权限的凭据。应谨慎保管，不应公开写入网页。",example:"本网站采用本机推理，不需要把推理 API 密钥发布到 GitHub。"}
];
const norm=s=>String(s??"").normalize("NFKC").toLowerCase();
function contains(q,alias){const a=norm(alias);return /[\p{Script=Han}]/u.test(a)?q.includes(a):new RegExp("(?:^|[^a-z0-9])"+a.replace(/[.*+?^$()|[\]\\]/g,"\\$&")+"(?:$|[^a-z0-9])","i").test(q)}
export function conceptIntent(question){
 const q=norm(question);
 const ask=/是啥|啥是|啥意思|啥叫|什么是|是什么|什么意思|什么叫|怎么理解|如何理解|怎么解释|解释一下|解释下|解释什么|具体指|指的什么|what (?:is|are|does)|define\b|meaning of/.test(q);
 // These ask for news summaries, not definitions of the term "news".
 return ask&&!/(?:新闻|资讯|消息)(?:讲|说|主要|内容|是啥|是什么|有什么)|(?:今天|今日|昨天|最近|最新).{0,8}(?:新闻|资讯)/.test(q);
}
export function lookupConcept(question){
 if(!conceptIntent(question))return null;
 const q=norm(question);
 // Prefer a specific, multi-word match rather than a generic nested term.
 const hits=GLOSSARY.flatMap(g=>g.aliases.filter(a=>contains(q,a)).map(a=>({g,a})));
 hits.sort((a,b)=>b.a.length-a.a.length);
 return hits[0]?.g||null;
}
export function conceptExplanation(concept,rows=[]){
 if(!concept)return null;
 let text=concept.definition+"\n\n举个例子："+concept.example;
 if(concept.name.includes("集群")&&rows.some(x=>/hyperpod/i.test([x.title,x.title_zh,x.summary].join(" "))))text+="\n\n放到你正在看的新闻里：HyperPod 集群就是提供计算节点的环境，AWS 在上面测试模型推理配置，寻找更合适的部署方案。";
 return text;
}
export function reasoningIntent(q){return /为什么|为何|原因|能不能|能否|是否|是不是|怎么做|如何做|如何实现|怎么实现|怎么使用|如何使用|哪种|区别|不同|优缺点|优点|缺点|适合|影响|比较|对比|怎么选|怎么理解|how (?:to|does)|why\b|compare/i.test(q)}
