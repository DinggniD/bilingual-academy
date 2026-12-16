// Three-way merge: the last successful snapshot distinguishes edits from deletions.
import {initial,id} from './model.js'
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const tables=['courses','chapters','sources','rows','notes','stars','marks','progress','terms']
const key=(t,x)=>t==='progress'||t==='sources'?x.chapter:t==='marks'?JSON.stringify([x.row,x.lang,x.start??null,x.text]):t==='stars'?x.row:x.id
const index=(db,t)=>new Map((db?.[t]||[]).map(x=>[key(t,x),x]))
export function snapshot(db){
 const data={version:1}
 for(const t of tables)data[t]=structuredClone(db[t])
 return data
}
// Older installs independently generated UUIDs for the four identical demo courses.
export function prepare(db){
 const data=snapshot(db),samples=initial(),ids=new Map()
 const demoID=(i,n)=>'da00000'+i+'-0000-4000-8000-'+String(n).padStart(12,'0')
 const content=(d,c)=>d.chapters.filter(h=>h.course===c.id).map(h=>[
  h.title,h.url,h.path,d.rows.filter(r=>r.chapter===h.id).map(r=>[r.zh,r.en,r.start,r.end]),
  d.sources.filter(s=>s.chapter===h.id).map(s=>[s.zh,s.en])])
 samples.courses.forEach((sample,i)=>{
  const c=data.courses.find(x=>x.name===sample.name&&x.desc===sample.desc&&x.cat===sample.cat&&x.cover===i)
  if(!c||!same(content(data,c),content(samples,sample))||data.courses.some(x=>x.id===demoID(i,0)))return
  let n=0
  ids.set(c.id,demoID(i,n++))
  for(const h of data.chapters.filter(h=>h.course===c.id)){
   ids.set(h.id,demoID(i,n++))
   for(const r of data.rows.filter(r=>r.chapter===h.id))ids.set(r.id,demoID(i,n++))
  }
 })
 for(const t of tables)for(const x of data[t]){
  for(const k of ['id','course','chapter','row'])if(ids.has(x[k]))x[k]=ids.get(x[k])
  if(x.ids)x.ids=x.ids.map(v=>ids.get(v)||v)
  if((t==='terms'||t==='notes')&&!x.id)x.id=id()
 }
 return data
}
function conflict(){throw Error('两端有冲突，已暂停写入。请导出备份，再选择冲突处理方式。')}
export function merge(base,local,cloud){
 if(!cloud)return local
 if(same(local,base))return cloud
 if(same(cloud,base))return local
 const out={version:1}
 for(const t of tables){
  const [b,l,r]=[base,local,cloud].map(d=>index(d,t))
  const reordered=m=>!same([...m.keys()].filter(k=>b.has(k)),[...b.keys()].filter(k=>m.has(k)))
  const added=m=>[...m.keys()].some(k=>!b.has(k))
  const order=(reordered(l)||added(l))&&!reordered(r)&&!added(r)?[l,r]:[r,l]
  const list=out[t]=[]
  for(const k of new Set(order.flatMap(m=>[...m.keys()]))){
   const prev=b.get(k),a=l.get(k),z=r.get(k)
   let value
   if(same(a,z)||same(z,prev))value=a
   else if(same(a,prev))value=z
   else if(t==='progress'&&a&&z)value={...(a.at>z.at?a:z),fraction:Math.max(a.fraction,z.fraction)}
   else if((t==='notes'||t==='terms')&&a&&z){
    list.push({...a,id:id()})
    value=z
   }else conflict()
   if(value)list.push(value)
  }
 }
 // Never discard annotations when another device removed their parent.
 const courses=index(out,'courses'),chapters=index(out,'chapters'),rows=index(out,'rows')
 if(out.chapters.some(h=>!courses.has(h.course))||out.rows.some(x=>!chapters.has(x.chapter))||
  ['notes','marks','stars','progress'].some(t=>out[t].some(x=>!rows.has(x.row))))conflict()
 return out
}
const repo='https://api.github.com/repos/DinggniD/bilingual-academy-sync'
const file='/contents/library-v1.json'
const encoder=new TextEncoder()
function encode(s){
 let bytes=encoder.encode(s),parts=[]
 if(bytes.length>20*1024*1024)throw Error('同步文件超过 20 MB，请压缩课程封面后重试。')
 for(let i=0;i<bytes.length;i+=16384)parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
 return btoa(parts.join(''))
}
export async function exchange(token,base,local,validate,choice){
 async function request(path,body,raw=false){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000)
  try{
   const response=await fetch(repo+path,{method:body?'PUT':'GET',body:body&&JSON.stringify(body),
    headers:{Authorization:'Bearer '+token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},
    cache:'no-store',credentials:'omit',redirect:'error',signal:ctrl.signal})
   if(!response.ok){
    if(response.status===404&&path===file&&!body&&!raw)return null
    if([401,403,404].includes(response.status))throw Error('无法访问私有仓库。请检查令牌有效期、Contents 读写权限或 API 限额。')
    if([409,422].includes(response.status))throw Error('云端版本已变化，将自动重试。')
    throw Error('GitHub 返回 '+response.status+'，本地内容已保留。')
   }
   return await response.json()
  }finally{clearTimeout(timer)}
 }
 const info=await request('')
 if(info.private!==true||info.full_name.toLowerCase()!=='dinggnid/bilingual-academy-sync')throw Error('同步仓库不是指定私有仓库，已停止。')
 const meta=await request(file)
 if(!meta)throw Error('云端文件缺失，已停止写入。请检查私有仓库。')
 let cloud=null
 if(meta){
  cloud=meta.content?JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta.content),c=>c.charCodeAt(0)))):await request(file+'?ref='+encodeURIComponent(info.default_branch),null,true)
  validate(cloud)
 }
 if(!choice&&base&&same(base,local)&&same(local,cloud))return local
 const result=choice==='local'?local:choice==='cloud'?cloud:merge(base,local,cloud)
 validate(result)
 if(!same(result,cloud)){
  await request(file,{message:'Sync library',content:encode(JSON.stringify(result)),sha:meta?.sha})
 }
 return result
}
