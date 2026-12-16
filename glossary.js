// Prefer the full phrase ("next token prediction" over "token") and keep
// apostrophes, punctuation and word boundaries out of the clickable range.
export function glossaryMatcher(terms,lang){
 const lookup=new Map()
 for(const t of terms){
  const key=t[lang].trim().toLowerCase()
  if(key&&!lookup.has(key))lookup.set(key,t)
 }
 if(!lookup.size)return ()=>[]
 const patterns=[...lookup.keys()].sort((a,b)=>b.length-a.length)
  .map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
 const boundary='[a-z0-9_]'
 const re=new RegExp(lang==='en'?'(^|[^a-z0-9_])('+patterns+')(?!'+boundary+')':patterns,'giu')
 return text=>Array.from(text.matchAll(re),m=>{
  const word=lang==='en'?m[2]:m[0]
  const end=m.index+m[0].length
  return {start:end-word.length,end,term:lookup.get(word.toLowerCase())}
 }).filter(x=>x.term)
}

// Compose both annotations on the original string, never on escaped markup.
export function annotated(text,mark,matches,escape,link){
 const marks=Array.isArray(mark)?mark:mark?[{text:mark}]:[]
 const ranges=marks.map(m=>{
  const start=m.start??text.indexOf(m.text)
  return {start,end:start+m.text.length,value:m.text}
 }).filter(r=>r.start>=0&&text.slice(r.start,r.end)===r.value).sort((a,b)=>a.start-b.start)
 function part(a,b){
  let html='',cursor=a
  for(const range of ranges){
   const left=Math.max(cursor,range.start),right=Math.min(b,range.end)
   if(left>=right)continue
   html+=escape(text.slice(cursor,left))+'<mark>'+escape(text.slice(left,right))+'</mark>'
   cursor=right
  }
  return html+escape(text.slice(cursor,b))
 }
 let pos=0,html=''
 for(const {start,end,term} of matches){
  html+=part(pos,start)+link(part(start,end),term)
  pos=end
 }
 return html+part(pos,text.length)
}
