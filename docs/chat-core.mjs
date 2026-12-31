// Build a small, private, general-chat prompt. News archives are not consulted.
const cut=(s,n)=>String(s??"").slice(0,n);
export function buildMessages({question,history=[],definition=null}){
 const recent=history.slice(-6).filter(x=>x.role==="user"||x.role==="assistant").map(x=>({role:x.role,content:cut(x.content,340)}));
 const system="你是本机运行的轻量通用聊天助手。直接回答用户的问题，用简洁易懂的中文或用户使用的语言。遇到技术名词，先给通俗定义再举例；如果提供了内置技术词典释义，请优先依据它。你不能联网或读取本网页新闻归档，不知道实时信息时请直说。不编造事实、数据或来源。";
 const content="问题："+cut(question,600)+(definition?"\n技术词典参考释义："+cut(definition.definition,400)+"\n例子："+cut(definition.example,200):"");
 return [{role:"system",content:system},...recent,{role:"user",content}];
}
