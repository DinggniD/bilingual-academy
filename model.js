export const id=()=>crypto.randomUUID()
export function parse(raw){
 const s=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim()
 if(!s)return []
 const time=t=>t.replace(',','.').split(':').reduce((v,n)=>60*v+Number(n),0)
 const re=/^(?:(?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d+)?)$/
 let rows=[]
 for(let block of s.split(/\n[ \t]*\n/)){
  let lines=block.split('\n').map(l=>l.trim())
  if(/^(NOTE|STYLE|REGION)\b/.test(lines[0]))continue
  let i=lines.findIndex(l=>l.includes('-->'))
  if(i<0)continue
  let [a,b]=lines[i].split(/\s*-->\s*/);b=b.split(/\s/)[0]
  if(!re.test(a)||!re.test(b)||time(b)<time(a)||lines.slice(i+1).some(l=>l.includes('-->')))throw Error('时间轴格式错误，请检查字幕间的空行和时间')
  rows.push({start:time(a),end:time(b),text:lines.slice(i+1).join(' ').replace(/<[^>]+>/g,'')})
 }
 return rows.length?rows.sort((a,b)=>a.start-b.start):s.split(/\n+/).map(t=>({text:t.trim()})).filter(t=>t.text)
}
export function align(en,zh){
 let a=parse(en),b=parse(zh),out=[],i=0,j=0
 while(i<a.length||j<b.length){
  let e=a[i],z=b[j]
  if(e?.start!=null&&z?.start!=null&&Math.abs(e.start-z.start)>.35&&Math.min(e.end,z.end)-Math.max(e.start,z.start)<.3){
   if(e.start<z.start)z=null
   else e=null
  }
  out.push({id:id(),start:e?.start??z?.start??null,end:e?.end??z?.end??null,en:e?.text||'',zh:z?.text||''})
  if(e)i++
  if(z)j++
 }
 return out
}
export function groups(rows,raw){
 let result=[],g=[]
 for(let row of rows){
  if(!g.length)result.push(g)
  g.push(row)
  if(raw||/[。！？.!?]["”’]?\s*$/.test(row.en||row.zh)||g.length>=6||g.map(x=>x.zh).join('').length>160)g=[]
 }
 return result
}
export function initial(){
 let db={version:1,courses:[],chapters:[],sources:[],rows:[],notes:[],stars:[],marks:[],progress:[],terms:[],prefs:{theme:'自动',size:19,line:1.85,gap:26,lang:'对照',raw:false}}
 const demos=[
 ['Claude 使用入门','AI 基础','从一次简单的对话开始，学习如何与 Claude 协作。',[
 ['认识 Claude','Claude 可以帮助你分析文本、起草文章和编写代码。|Claude can help you analyze text, draft articles, and write code.','先从一项自己熟悉的小任务开始，这样你就能判断回答是否有用。|Start with a small, familiar task so you can judge whether the answer is useful.'],
 ['理解上下文','模型会参考对话中已有的信息。|The model uses information already present in the conversation.','切换到无关的任务时，开启新对话能减少干扰。|Starting a new conversation can reduce distractions when you switch to an unrelated task.'],
 ['编写有效的提示词','好的提示词首先要说清楚你希望完成的任务。|An effective prompt starts with a clear description of the task.','想象你正在给一位刚加入团队的同事写工作说明。|Imagine writing instructions for a colleague who just joined your team.','对方需要哪些背景信息？怎样才算完成了任务？|What background information do they need? What would success look like?','例如，你可以请 Claude 把一份会议记录整理成三个行动项，并为每一项注明负责人。|For example, ask Claude to turn meeting notes into three action items and name the owner of each one.','如果记录里没有提到负责人，就请它写上“待确认”。|If the notes do not name an owner, ask it to write “to be confirmed.”','最后，逐项对照原始记录，检查是否遗漏了重要信息。|Finally, check each item against the original notes for omissions.'],
 ['检查回答','用原始资料核对数字和引文。|Verify figures and quotations against the source material.','请模型明确指出哪些结论依赖假设。|Ask the model to identify conclusions that depend on assumptions.'],
 ['迭代与改进','每次只修改提示词中的一个条件。|Change one constraint in your prompt at a time.','保留相同的测试输入，比较两次输出。|Keep the test input fixed and compare the two outputs.']]],
 ['大语言模型基础','AI 基础','理解语言模型如何生成文本。',[
 ['什么是词元','模型把文本拆分为称作词元的小单元。|Models split text into small units called tokens.','一个词可以对应多个词元。|A single word can span multiple tokens.'],
 ['预测下一个词元','语言模型为可能出现的下一个词元分配概率。|A language model assigns probabilities to possible next tokens.','每生成一个词元，它都会成为后续预测的上下文。|Each generated token becomes context for subsequent predictions.']]],
 ['提示词工程实践','提示词工程','用例子和结构提升输出质量。',[
 ['提供示例','给出一对输入和输出，展示你期望的格式。|Provide an input and output pair to demonstrate the format you expect.','加入一个边界案例，说明如何处理缺失值。|Include an edge case to show how missing values should be handled.'],
 ['结构化输出','列出希望返回的字段。|List the fields you want returned.','在使用结果之前，检查字段类型。|Check field types before using the result.']]],
 ['构建 AI 智能体','智能体','了解工具调用和执行循环。',[
 ['工具调用','智能体可以请求调用工具来获取新信息。|An agent can request a tool call to obtain new information.','应用负责验证参数和权限。|The application validates arguments and permissions.'],
 ['停止条件','为执行循环设置步数上限。|Set a step limit for the execution loop.','当信息不足时，智能体可以暂停并请求澄清。|When information is missing, the agent can pause and ask for clarification.']]]]
 demos.forEach(([name,cat,desc,lessons],cover)=>{
  let course=id()
  db.courses.push({id:course,name,cat,desc:desc+'（原创示例课程）',cover})
  lessons.forEach(([title,...pairs],index)=>{
   let chapter=id(),[zh,en]=[0,1].map(i=>pairs.map(p=>p.split('|')[i]).join('\n'))
   db.chapters.push({id:chapter,title,course,path:'',url:''})
   db.sources.push({chapter,en,zh})
   let rows=align(en,zh).map(r=>({...r,chapter}))
   db.rows.push(...rows)
   if(cover===0&&index<=2||cover===1&&!index)db.progress.push({chapter,row:rows[0].id,fraction:cover===0&&index===2?0:1,at:100-cover*10+index})
  })
 })
 return db
}
