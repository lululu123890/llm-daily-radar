# LLM Daily Radar · 大模型每日新闻

**每天一条经过筛选的大模型动态，逐日积累个人研究知识库。**  
One source-linked LLM story per UTC+8 calendar day, with a searchable archive and research takeaways. No paid API, GPU, or external service credentials required.

[打开新闻检索网站](https://lululu123890.github.io/llm-daily-radar/) · [阅读今日精选与历史归档](NEWS.md) · [RSS订阅](https://lululu123890.github.io/llm-daily-radar/feed.xml) · [下载CSV](docs/news.csv)

## Features / 主要功能

| 功能 | 实现 |
|---|---|
| 自动聚合 | 官方 RSS/Atom，多源并发、超时隔离、健康检查 |
| 日更精选 | 每天最多一条；当天发布优先，晚间回退最近48小时；按相关性、来源与主题证据排序 |
| 去重 | 标准化 URL、移除跟踪参数、标题相似度；同一天反复运行不重复收录 |
| 分类与关键字 | 语音音频、多模态、模型发布、推理/智能体、训练数据、安全评测、开源部署等 |
| 摘要与技术思考 | 透明规则摘要、来源短摘录、结合分类给出研究启发；不把自动建议当作新闻事实 |
| 交互式知识库 | 关键词检索、分类/来源/月份/时效筛选、收藏、感悟笔记与导出；动态雷达、深浅色、灵感盲盒、阅读进度、七日信号图、来源小测验、复制摘要 |
| Radar Copilot 聊天 AI | 关键词 + 中文二元词检索、带真实资料链接的问答；本机 Qwen 轻量模型（无需 API Key）、自由聊天，未加载模型时明确展示资料检索结果 |
| 多格式归档 | Markdown、JSON、CSV、RSS、单文件 HTML，GitHub Actions 定时更新并部署网站 |

## How it works

~~~mermaid
flowchart LR
 A[Official RSS / Atom] --> B[Concurrent fetch & XML parse]
 B --> C[Filter model-specific terms / freshness]
 C --> D[Canonical URL + title dedup]
 D --> E[Explainable ranking / one per day]
 E --> F[Archive JSON]
 F --> G[Markdown / RSS / CSV]
 F --> H[Searchable static dashboard]
~~~

评分（可审计）：标题中直接匹配模型相关关键词 +5，否则正文元数据匹配 +2；新鲜度为 6×exp(-age/3)，再加来源权重、分类证据，减最近来源复用惩罚。先按 UTC+8 发布日筛选当天新闻（当天预印本优先于前一天官方动态）；同一发布时间日期优先官方动态，再按评分排序。21:00 前只收当天发布；晚间允许回退到最近 48 小时，明确标注近期回顾。只保留可辨认的发布日期（不把仅有 Atom updated 的记录当作新发布），没有合格的新内容时记录无结果，不重复或编造新闻。

12 个数据源在 [sources.json](sources.json)：OpenAI、Google DeepMind、Google AI、Hugging Face、Google Research、Microsoft Research、AWS Machine Learning、NVIDIA Developer，以及 arXiv cs.CL、cs.AI、cs.SD、eess.AS。来源自述不一定是独立验证。预印本未经同行评审。仅使用标题、链接、原始日期、分类和很短的来源简介摘录（不保存全文）；研究感悟为按主题自动映射的建议。摘要基于标题与RSS元数据，不是全文阅读或 LLM 生成；需要核对具体发布范围、评测和结论时，请点原文。

## Quick start

Python 3.10+，核心实现仅用标准库。先 clone，再在项目根目录运行：

~~~bash
python -m unittest discover -s tests -v
python -m llm_radar update --dry-run
python -m llm_radar update
python -m llm_radar search "Gemini"
python -m llm_radar search --tag 语音音频
python -m llm_radar stats
python -m llm_radar render
~~~

打开 `docs/index.html` 即可离线浏览归档，无需运行服务器；收藏、已读、深浅色及个人笔记仅写入浏览器 localStorage，支持导出自己的笔记 JSON。可通过 `python -m http.server 8000 --directory docs` 本地访问。CLI 搜索结果也为 JSON，可进一步用 pandas 分析。

## Daily schedule

GitHub Actions 每天 UTC+8 08:17、14:37、21:37（UTC 00:17、06:37、13:37）尝试收录，当天已有记录即不再新增；可手动执行 "Daily news & dashboard"。GitHub 的调度可能延迟；若公开仓库长期无活动，平台可能停用定时任务。失败只记录状态，保留既有历史数据。不需要私人 API Token：工作流内置的仓库级 GITHUB_TOKEN 用于提交归档；部署采用 GitHub Pages 的标准 Actions 权限。可在 Settings → Pages 选择 GitHub Actions 发布。在 Actions 中可查看日志和停用/重新启用任务。

## 数据结构与边界

`data/news.json` 是唯一归档：每条记录包括 collection day、published UTC、来源、可信链接、主题标签、关键词、摘要、研究启发、评分明细及入选候选数。`data/health.json` 记录最近一次实际抓取状态、当天优先/晚间回退阶段与来源健康；网页区分当天发布和近期回顾。`docs/` 和 `NEWS.md` 可由归档完全重建。规则排序不是事实准确性鉴定，也不能覆盖所有媒体，不冒充全面新闻搜索或客观重要性排名。无需模型额度，适合在本科/研究生 AI 方向作品集展示信息检索与工程化思路。

MIT code license; news titles and linked material belong to their respective publishers. Initial implementation developed with AI assistance.

## 可选：本地大模型润色摘要与研究感悟

默认规则摘要始终可用，不调用付费 API。若已在本机安装 Ollama 与任一本地聊天模型，可对当日最新记录执行：

~~~bash
python -m llm_radar enrich --model <your-local-ollama-model>
~~~

该命令仅连接本机 127.0.0.1:11434，输入标题和短RSS摘录，不发送私人数据或全文。保留原始规则摘要及研究感悟，生成内容明确标记为AI建议；无法从有限元数据判断时请读原文。可选调用采用模拟测试验证接口，未在本项目实际下载或运行模型。GitHub 日更默认不调用该命令。


## Radar Copilot：免费聊天 AI / Browser-local chat

网页桌面端聊天栏固定在文章右侧，点击“问 AI”只指定当前文章，不跳转阅读位置；手机端采用可关闭的底部问答栏。常见术语（集群、推理、TTFT、SFT 等）由内置技术词典直接解释，无需下载；不认识的术语或需要推理的问题引导开启本机 AI 并续答，不以新闻摘要冒充答案。每条结果附真实的原文链接；当天无记录时不会用旧新闻冒充；“今天有什么新闻”按收录日期返回并标注发布时间与近期回顾，“今天发布了什么新闻”严格按 UTC+8 发布日期检索。对于生成式问答和自由聊天，点击“开启本机 AI”：使用 Transformers.js 3.8.1（固定 CDN 版本）和 [ONNX Qwen2.5-0.5B-Instruct](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct-ONNX-MHA) 四位量化 (固定模型 revision)。无需账号、API Key、付费推理服务，使用访问者设备的 WebGPU 或 CPU/WASM，并在 Web Worker 中计算。首次下载约 800 MB 权重和运行时文件，推荐桌面 Chrome/Edge、Wi-Fi 和足够的可用内存/磁盘，之后可使用浏览器缓存；CPU 模式可能较慢。浏览器环境不支持或模型加载失败时仍可使用透明资料检索。模型只在点击开启时请求 CDN 和模型仓库；问题、对话不调用云端推理；聊天会话不持久化。模型较小，可能出错，引用的是检索资料而非事实真实性保证，自由聊天不联网。页面其他检索功能支持离线 HTML，聊天模块请通过 HTTPS 或本地 HTTP 服务器打开。

本地验证：Node.js 22+ 下运行 node --test tests/test_chat.mjs（生成证据、时间边界、双语词法检索、无匹配拒答、链接安全）。CPU/WebGPU 实际速度取决于设备；2026-12-31，公开网页实测 CPU/WASM 模型完整下载并生成中文 SageMaker 新闻回答（真实归档链接）及自由聊天算术回答。WebGPU 设备性能未实测；测试不把规则答案视作模型生成。
