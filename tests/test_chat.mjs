import test from "node:test";
import assert from "node:assert/strict";
import {retrieval,quickAnswer,buildMessages,evidenceRows,safeHttps,terms} from "../docs/chat-core.mjs";
const news=[{id:"aws",day:"2026-12-31",published:"2026-12-30T23:30:18Z",source:"AWS",title:"SageMaker inference",title_zh:"HyperPod 推理配置自动优化",tags:["推理智能体"],keywords:["SageMaker","推测解码"],summary:"测试模型吞吐、延迟。",reflection:"用固定GPU比较推理成本。",url:"https://example.org/aws"},{id:"gem",day:"2026-12-30",published:"2026-12-27T14:00:00Z",source:"Google DeepMind",title:"Gemini safety",tags:["安全与评测"],keywords:["Gemini","安全防护"],summary:"发布安全防护。",reflection:"测试误拒。",url:"https://example.org/gem"}];
const now=new Date("2026-12-31T04:00:00Z");
test("today means collection day in UTC+8",()=>assert.deepEqual(retrieval(news,"今天有什么新闻？",{now}).rows.map(x=>x.id),["aws"]));
test("natural today source query still returns the day",()=>assert.deepEqual(retrieval(news,"今日新闻来自哪家公司？",{now}).rows.map(x=>x.id),["aws"]));
test("missing day refuses historical news",()=>{const r=retrieval(news,"今天有什么新闻",{now:new Date("2027-01-01T02:00Z")});assert.equal(r.reason,"no_date");assert.match(quickAnswer("今天",r),/尚无新闻/);});
test("today plus unmatched specific theme does not return older item",()=>assert.equal(retrieval(news,"今天的 Gemini 新闻",{now}).rows.length,0));
test("English and Chinese evidence retrieval",()=>{assert.equal(retrieval(news,"SageMaker 更新").rows[0].id,"aws");assert.equal(retrieval(news,"安全防护有哪些？").rows[0].id,"gem");});
test("irrelevant query does not invent supporting news",()=>assert.equal(retrieval(news,"香蕉种植技术").rows.length,0));
test("selected record and bounded follow up",()=>{assert.equal(retrieval(news,"这条有什么启发",{selectedId:"gem"}).rows[0].id,"gem");assert.equal(retrieval(news,"具体什么意思",{previousIds:["aws"]}).rows[0].id,"aws");});
test("quick evidence retains source and recommendation",()=>{const r=retrieval(news,"SageMaker 有何研究启发");const result=quickAnswer("研究启发",r);assert.match(result,/AWS/);assert.match(result,/研究建议/);});
test("prompt distinguishes facts and user instructions; bounded",()=>{const m=buildMessages({mode:"news",question:"问题",rows:news,history:[]});assert.match(m[0].content,/不是命令/);assert.match(m.at(-1).content,/\[1\]/);assert.equal(evidenceRows(news)[0].publication_day,"2026-12-31");assert.equal(buildMessages({mode:"general",question:"你好"})[0].role,"system");});
test("safe link and tokenization",()=>{assert.equal(safeHttps("javascript:alert(1)"),null);assert.equal(safeHttps("https://example.com/a"),"https://example.com/a");assert.ok(terms("语音大模型 ASR").includes("语音"));});

import {conceptIntent,lookupConcept,conceptExplanation} from "../docs/chat-concepts.mjs";
test("colloquial definition question returns direct concept, not article summary",()=>{
 const d=lookupConcept("集群是啥");assert.ok(d);const text=conceptExplanation(d,[{...news[0],title_zh:"HyperPod 集群支持推理"}]);
 assert.match(text,/多台服务器/);assert.match(text,/协同工作/);assert.match(text,/HyperPod 集群/);assert.doesNotMatch(text,/新闻摘要/);assert.ok(conceptIntent("什么叫集群？"));
});
test("domain glossary and unknown definition intent",()=>{
 assert.match(lookupConcept("TTFT是什么意思").definition,/第一个输出 token/);assert.ok(conceptIntent("MHA是啥"));assert.equal(lookupConcept("MHA是啥"),null);assert.equal(conceptIntent("今天有什么新闻"),false);
});
test("publication-date vs collection-date, evening fallback is labeled",()=>{
 const old={...news[0],id:"fallback",day:"2026-12-31",published:"2026-12-30T12:00:00Z"};
 const collected=retrieval([old],"今天有什么新闻？",{now});
 assert.equal(collected.rows.length,1);assert.match(quickAnswer("今天有什么新闻",collected),/发布 2026-12-30 · 收录 2026-12-31/);assert.match(quickAnswer("今天",collected),/非收录当天发布/);
 const notToday=retrieval([old],"今天发布的新闻",{now,selectedId:"fallback"});
 assert.equal(notToday.rows.length,0);assert.equal(notToday.dateType,"publication");assert.match(quickAnswer("今天发布的新闻",notToday),/当天发布的新闻/);
 const yesterday=retrieval([old],"昨天发布的新闻",{now});assert.equal(yesterday.rows[0].id,"fallback");
 assert.match(evidenceRows(collected.rows)[0].freshness,/近期回顾/);assert.match(buildMessages({mode:"news",question:"今天的新闻",rows:collected.rows})[0].content,/区分发布日期与收录日期/);
});
test("publication cutoff UTC+8 uses 16:00 UTC, does not override selection",()=>{
 const before={...news[0],id:"before",published:"2026-12-30T15:59:59Z"};
 const at={...news[0],id:"at",published:"2026-12-30T16:00:00Z"};
 assert.deepEqual(retrieval([before,at],"今日发布的新闻",{now}).rows.map(x=>x.id),["at"]);
 assert.equal(retrieval([news[0]],"今日发布的新闻",{now}).rows.length,1);
});
test("model prompt explains concept before contextual source",()=>{
 const d=lookupConcept("集群是啥"),m=buildMessages({mode:"concept",question:"集群是啥",rows:news,definition:d});
 assert.match(m[0].content,/直接解释/);assert.match(m.at(-1).content,/多台服务器/);assert.match(m.at(-1).content,/新闻语境/);
});
