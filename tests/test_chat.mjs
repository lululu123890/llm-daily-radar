import test from "node:test";
import assert from "node:assert/strict";
import {buildMessages} from "../docs/chat-core.mjs";
import {conceptIntent,lookupConcept,conceptExplanation} from "../docs/chat-concepts.mjs";
test("direct general question does not consult or insert archive data",()=>{
 const m=buildMessages({question:"你好",rows:[{title:"UNRELATED_MARKER",summary:"PRIVATE_ARCHIVE_DATA"}]});
 assert.match(m[0].content,/不能联网或读取本网页新闻归档/);assert.equal(m.at(-1).content,"问题：你好");assert.ok(!JSON.stringify(m).includes("UNRELATED_MARKER"));assert.ok(!JSON.stringify(m).includes("PRIVATE_ARCHIVE_DATA"));
});
test("ordinary conversation and bounded history",()=>{
 const h=Array.from({length:10},(_,i)=>({role:i%2===0?"user":"assistant",content:"消息"+i+"a".repeat(500)}));
 const m=buildMessages({question:"继续",history:h});assert.equal(m.length,8);assert.equal(m[1].content.length,340);assert.match(m[1].content,/消息4/);assert.equal(m.at(-1).content,"问题：继续");
});
test("quoted technical dictionary assists generation",()=>{const d=lookupConcept("集群是啥");const m=buildMessages({question:"集群是啥",definition:d});assert.match(m.at(-1).content,/技术词典参考释义/);assert.match(m.at(-1).content,/多台服务器/);});
test("short question gives an instant grounded glossary answer",()=>{const d=lookupConcept("集群是啥");assert.ok(d);const a=conceptExplanation(d);assert.match(a,/多台服务器/);assert.match(a,/协同工作/);assert.match(a,/举个例子/);assert.doesNotMatch(a,/当前新闻|新闻摘要|关联文章/);});
test("domain glossary covers TTFT, SFT and unknown intent",()=>{assert.match(lookupConcept("TTFT是什么意思").definition,/第一个输出 token/);assert.match(lookupConcept("什么是 SFT").definition,/监督微调/);assert.ok(conceptIntent("MHA是啥"));assert.equal(lookupConcept("MHA是啥"),null)});
test("non-definition questions do not return glossary",()=>{assert.equal(lookupConcept("你好"),null);assert.equal(lookupConcept("今天有什么新闻"),null);assert.equal(conceptIntent("今天有什么新闻"),false)});
test("general chat makes no claims of real-time information",()=>{const m=buildMessages({question:"今天的新闻是什么"});assert.match(m[0].content,/不知道实时信息时请直说/);assert.equal(m.length,2)});
