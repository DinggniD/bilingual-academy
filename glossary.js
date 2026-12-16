// Prefer the full phrase ("next token prediction" over "token") and keep
// apostrophes, punctuation and word boundaries out of the clickable range.
export function glossaryMatcher(terms,lang){
 const lookup=new Map()
 for(const t of terms){
  const key=t[lang].trim().toLowerCase()
  if(!lookup.has(key))lookup.set(key,t)
 }
 if(!lookup.size)return ()=>[]
 const patterns=[...lookup.keys()].sort((a,b)=>b.length-a.length)
  .map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
 const boundary='[a-z0-9_]'
 const re=new RegExp(lang==='en'?'(?<!'+boundary+')(?:'+patterns+')(?!'+boundary+')':patterns,'giu')
 return text=>Array.from(text.matchAll(re),m=>({
  start:m.index,end:m.index+m[0].length,term:lookup.get(m[0].toLowerCase())
 })).filter(x=>x.term)
}

// Compose both annotations on the original string, never on escaped markup.
export function annotated(text,mark,matches,escape,link){
 const from=mark?text.indexOf(mark):-1,to=from<0?-1:from+mark.length
 function part(a,b){
  const left=Math.max(from,a),right=Math.min(to,b)
  if(left>=right)return escape(text.slice(a,b))
  return escape(text.slice(a,left))+'<mark>'+escape(text.slice(left,right))+'</mark>'+escape(text.slice(right,b))
 }
 let pos=0,html=''
 for(const {start,end,term} of matches){
  html+=part(pos,start)+link(part(start,end),term)
  pos=end
 }
 return html+part(pos,text.length)
}
