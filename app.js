import {icon} from './icons.js'
import {snapshot,prepare,exchange} from './sync.js'
import {checkLesson,checkGuide,cues} from './lesson.js'
import {glossaryMatcher,annotated} from './glossary.js'
import {id,align,groups,initial} from './model.js'
const $=s=>document.querySelector(s),main=$('main'),dlg=$('dialog'),header=$('header')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let actions={},seq=0
function btn(label,fn,cls='',title=''){
 let k=++seq;actions[k]=fn
 return `<button type="button" data-k="${k}" class="${cls}" title="${esc(title)}">${label}</button>`
}
const ib=(i,title,f,c='')=>btn(icon(i),f,'ib '+c,title)
let timer
function toast(msg){$('aside').textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$('aside').textContent='',3200)}
document.addEventListener('click',async e=>{
 let b=e.target.closest('button[data-k]')
 if(b)try{await actions[b.dataset.k]?.()}catch(err){alert(err.message)}
})
function modal(title,html){
 clearSelectionBar()
 dlg.innerHTML=`<div class="row sticky"><h2>${esc(title)}</h2>${ib('close','关闭',()=>dlg.close())}</div><div class="body">${html}</div>`
 dlg.showModal();dlg.scrollTop=0
}
const field=(name,label,value='',type='text',attrs='')=>`<label>${label}${type==='area'?`<textarea id="${name}" ${attrs}>${esc(value)}</textarea>`:`<input id="${name}" type="${type}" value="${esc(value)}" ${attrs}>`}</label>`
const val=n=>$('#'+n).value.trim(),need=n=>{let v=val(n);if(!v)throw Error('请填写'+$('#'+n).parentElement.firstChild.textContent);return v}
const saveBtn=(f,t='保存')=>btn(t,f,'primary wide')
let db,conn,category='全部',view='课程库',course,chapter,filter='全部',query='',layout=false,focusRow,locked=false
const chapters=c=>db.chapters.filter(h=>h.course===c.id),rows=h=>db.rows.filter(r=>r.chapter===h.id),find=(arr,k)=>arr.find(x=>x.id===k),parent=h=>find(db.courses,h.course),progress=h=>db.progress.find(p=>p.chapter===h.id)
let sync={token:'',base:null,when:0},revision=0,busy=false,pending=false,syncTimer,issue='',conflicted=false
function status(){
 const msg=busy?'同步中…':issue||(!sync.token?'尚未连接':!navigator.onLine?'离线 · 联网后继续':pending?'等待同步':sync.when?'上次同步 '+new Date(sync.when).toLocaleString():'等待首次同步')
 for(const el of document.querySelectorAll('.syncStatus'))el.textContent=msg
 const cloud=$('.cloud')
 if(cloud){cloud.title='云同步 · '+msg;cloud.classList.toggle('warn',!!issue);cloud.classList.toggle('active',!!sync.token&&!issue)}
}
function schedule(delay=2000){
 clearTimeout(syncTimer)
 if(sync.token&&!locked)syncTimer=setTimeout(()=>runSync(),delay)
}
let stampLocal
function stale(){
 if(locked)return
 locked=true;issue='其他标签页已修改数据，请刷新';status()
 alert('其他标签页已修改数据。此页已暂停保存，请先导出未保存的内容，再刷新页面。')
}
function persist(includeSync=false,original=null){
 if(locked)return
 const tx=conn.transaction('data','readwrite'),store=tx.objectStore('data')
 tx.onabort=()=>{locked=true;issue='本地存储失败，已暂停同步';status();alert('存储失败，请立即导出备份并检查空间。')}
 const prev=stampLocal,stamp=stampLocal=id(),check=store.get('stamp')
 const data=structuredClone(db),config=includeSync?structuredClone(sync):null
 check.onsuccess=()=>{
  if(check.result!==prev)return stale()
  store.put(stamp,'stamp')
  store.put(data,'state')
  if(config)store.put(config,'sync-v1')
  if(original)store.put(original,'pre-sync')
 }
}
function save(){
 revision++
 for(const x of [...db.notes,...db.terms])if(!x.id)x.id=id()
 persist()
 if(sync.token){pending=true;status();schedule()}
}
function syncPanel(){
 modal('云同步',`<div class="syncBox"><b class="syncStatus"></b><p>GitHub 私有仓库 · DinggniD / bilingual-academy-sync</p></div>`+
 (sync.token?saveBtn(()=>runSync(true),'立即同步')+
 (conflicted?'<p>可先下载本机备份。以下操作将用选定一端的整套数据替换另一端。</p>'+btn('导出本机备份',backup,'blue wide')+btn('使用云端全部数据',()=>resolveSync('cloud'),'blue wide')+btn('使用本机全部数据',()=>resolveSync('local'),'danger wide'):'')+
 btn('下载连接前的备份',async()=>{
  const read=conn.transaction('data').objectStore('data').get('pre-sync')
  read.onsuccess=()=>read.result?backup(read.result):toast('没有找到备份')
 },'blue wide')+btn('断开本机同步',()=>{
  if(busy)return toast('请等待本次同步完成')
  if(!confirm('断开后保留本机和云端内容，并从本机移除令牌。继续吗？'))return
  clearTimeout(syncTimer);sync={token:'',base:null,when:0};issue='';conflicted=false;pending=false;persist(true);dlg.close();status()
 },'danger wide'):'')+
 `<details ${sync.token?'':'open'}><summary>${sync.token?'更换令牌':'连接这台设备'}</summary>
 <p>首次连接会合并双方课程，保存一份连接前的本机备份。课程、字幕、笔记、收藏、高亮、术语和进度将存入私有仓库，历史版本会保留。排版偏好仅在本机保存。</p>
 <ol><li><a target="_blank" rel="noopener noreferrer" href="https://github.com/settings/personal-access-tokens/new?name=Bilingual-${id().slice(0,6)}&amp;target_name=DinggniD&amp;contents=write&amp;expires_in=90">在 GitHub 创建专用令牌</a></li>
 <li>选择 Only select repositories，仅勾选 <b>bilingual-academy-sync</b>。</li>
 <li>确认 Contents 为 Read and write，点 Generate token，复制后粘贴到下方。</li></ol>
 ${field('access','专用令牌','','password','placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"')}
 <p>令牌保存在当前浏览器，不进入备份。只在自己的设备上连接，请勿发送给他人。每台设备需设置一次。</p></details>`+
 saveBtn(()=>{
  if(busy)return toast('请等待本次同步完成')
  const token=val('access')
  if(!/^github_pat_[a-zA-Z0-9_]{20,}$/.test(token))throw Error('请粘贴 GitHub 细粒度令牌。')
  const original=sync.token?null:structuredClone(db)
  if(original)db={...prepare(db),prefs:db.prefs}
  sync.token=token;pending=true;issue='';persist(true,original)
  course=course&&find(db.courses,course.id)
  render();syncPanel();runSync(true)
 },sync.token?'保存新令牌':'连接并合并课程'))
 const details=dlg.querySelector('details')
 details.append(dlg.querySelector('.body').lastElementChild)
 status()
}
function resolveSync(side){
 if(confirm('确定以'+(side==='cloud'?'云端':'本机')+'全部数据为准？另一端尚未合并的修改将被替换。'))runSync(true,side)
}
async function runSync(manual=false,choice){
 if(!sync.token||locked||busy||(!manual&&conflicted))return
 if(!navigator.onLine){status();return}
 if(!manual&&document.hidden&&!pending)return
 if(dlg.open&&!dlg.querySelector('.syncStatus')){schedule(5000);return}
 busy=true;issue='';status()
 const rev=revision,local=snapshot(db)
 try{
  const current=await new Promise((resolve,reject)=>{
   const read=conn.transaction('data').objectStore('data').get('stamp')
   read.onsuccess=()=>resolve(read.result);read.onerror=()=>reject(read.error)
  })
  if(rev!==revision)return
  if(current!==stampLocal)return stale()
  const merged=await exchange(sync.token,sync.base,local,data=>{try{validate({...data,prefs:db.prefs})}catch{throw Error('云端数据不完整或存在冲突，已暂停同步。')}},choice)
  // Do not close an editor, change a reader's position or replace newer local edits.
  if(locked)return
  const different=merged!==local&&JSON.stringify(merged)!==JSON.stringify(local)
  if(rev!==revision||different&&(chapter||dlg.open&&!dlg.querySelector('.syncStatus'))){
   pending=true;issue=chapter?'退出阅读后合并云端更新':'有新修改，等待合并';return
  }
  if(different){
   db={...merged,prefs:db.prefs};revision++
   course=course&&find(db.courses,course.id)
  }
  const updated=!sync.base||JSON.stringify(sync.base)!==JSON.stringify(merged)
  sync.when=Date.now();pending=false;conflicted=false
  if(updated||different){sync.base=structuredClone(merged);persist(true)}
  if(different||manual){
   const panel=dlg.open
   if(different)render()
   if(panel)syncPanel()
   if(manual)toast('同步完成')
  }
 }catch(e){
  issue=e instanceof TypeError||e.name==='AbortError'?'连接失败，已保留本地数据，稍后重试':e.message
  conflicted=issue.includes('冲突')
  if(conflicted&&dlg.querySelector('.syncStatus'))syncPanel()
 }finally{
  busy=false;status()
  schedule(issue?30000:pending?2000:60000)
 }
}
window.addEventListener('online',()=>schedule(100))
window.addEventListener('offline',status)
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)schedule(300)
 else if(pending)runSync()
})
function start(){
 let request=indexedDB.open('bilingual-academy',1)
 request.onupgradeneeded=()=>request.result.createObjectStore('data')
 request.onerror=()=>main.textContent='无法访问本地数据库，请检查浏览器存储权限。'
 request.onsuccess=()=>{
  conn=request.result
  const store=conn.transaction('data').objectStore('data')
  const previous=store.get('stamp')
  previous.onsuccess=()=>stampLocal=previous.result
  const config=store.get('sync-v1')
  config.onsuccess=()=>{if(config.result)sync=config.result}
  let read=store.get('state')
  read.onsuccess=()=>{db=read.result||initial();if(!read.result)save();render();schedule(500);if(location.search==='?check')deviceCheck()}
 }
}
const tabs=['课程库','知识库','术语库']
function go(v,c,h,row){
 record();view=v;course=c;chapter=h;focusRow=row;render();if(!h&&pending)schedule(300)
}
function render(){
 clearSelectionBar();dlg.close();actions={};document.documentElement.dataset.theme=db.prefs.theme
 header.innerHTML=`<div class="bar">${btn('<img src="./icon192.png?v=12" width="34" alt="">ETC',()=>go(tabs[0]),'brand')}<nav>${tabs.map((t,i)=>btn(icon(['library','star','book'][i])+t,()=>go(t),view===t||i===0&&course?'active':'')).join('')}</nav><div class="tools">${ib('cloud','云同步',syncPanel,'cloud')}${ib('search','搜索',()=>search())}${ib('settings','设置与备份',settings)}</div></div>`
 document.body.classList.toggle('reading',!!chapter)
 main.innerHTML=chapter?reader():course?detail():view===tabs[0]?home():knowledge()
 status();window.scrollTo(0,0)
 if(chapter){
  let r=focusRow||progress(chapter)?.row||rows(chapter)[0]?.id
  focusRow=null
  const target=document.getElementById('r'+r)?.closest('article')
  if(target&&target!==$('article'))target.scrollIntoView()
  track()
 }
}
const pct=c=>Math.round(100*chapters(c).reduce((s,h)=>s+(progress(h)?.fraction||0),0)/(chapters(c).length||1))
const meter=n=>`<div class="meter"><div style="width:${n}%"></div></div>`
const coverNames=['对话灵感','神经网络','提示键盘','智能助手','阅读笔记','音频学习','影像创作','探索星空']
function art(cover){
 if(typeof cover==='string')return `<img class="cover" src="${esc(cover)}" alt="">`
 // Crop the atlas just inside each tile so adjacent colors never bleed through.
 const x=cover%2 ? 99.4 : 0.6
 const y=0.2+Math.floor(cover/2)*33.2
 return `<span class="cover illustrated" aria-hidden="true" style="background-position:${x}% ${y}%"></span>`
}
function home(){
 let last=[...db.progress].sort((a,b)=>b.at-a.at)[0],h=find(db.chapters,last?.chapter),c=h&&parent(h)
 let cats=['全部',...new Set(db.courses.map(x=>x.cat).filter(x=>x!=='全部'))]
 if(!cats.includes(category))category='全部'
 return (c?`<h2>继续学习</h2><section class="hero"><div class="keyArt" aria-hidden="true"><i class="letter">A</i><i class="han">文</i><i class="smile"><b></b></i><i class="burst">✳</i><i class="spark">✦</i></div><div class="eyebrow">${icon('book')}${esc(c.name)}</div><h1>${esc(h.title)}</h1><div class="stat">第 ${chapters(c).indexOf(h)+1} 章 · 共 ${chapters(c).length} 章 ${meter(pct(c))}${pct(c)}%</div>${btn(icon('book')+'继续阅读',()=>go(tabs[0],c,h),'primary')}</section>`:'')+
 `<div class="row"><h2>我的课程 <small>${db.courses.length}</small></h2>${btn(icon('plus')+'新建课程',()=>editCourse(),'newCourse')}</div><div class="row filters"><div class="strip">${cats.map(t=>btn(esc(t),()=>{category=t;render()},category===t?'selected':'pill')).join('')}</div>${ib(layout?'grid':'list','切换视图',()=>{layout=!layout;render()})}</div><div class="grid ${layout?'vertical':''}">${db.courses.filter(c=>category==='全部'||c.cat===category).map(c=>btn(art(c.cover)+`<div class="caption"><strong>${esc(c.name)}</strong><div class="row meta">${chapters(c).length} 章 <span>${pct(c)?pct(c)+'%':'未开始'}</span></div>${meter(pct(c))}</div>`,()=>go(tabs[0],c),'card')).join('')||'<p>新建课程，导入你的第一份字幕。</p>'}</div>`
}
function editCourse(c){
 modal(c?'编辑课程':'新建课程',field('name','课程名称',c?.name)+field('cat','分类',c?.cat,'text','list="cats" placeholder="未分类"')+`<datalist id="cats">${[...new Set(db.courses.map(x=>x.cat))].map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`+field('desc','课程简介',c?.desc,'area')+field('cover','自定义封面','', 'file','accept="image/*"')+`<fieldset class="coverPicker"><legend>内置封面</legend><div class="coverChoices">${coverNames.map((name,n)=>btn(art(n),()=>{
   cover=n
   $('#cover').value=''
   show()
  },'sample',name)).join('')}</div></fieldset>`+saveBtn(async()=>{
  let name=need('name'),cat=val('cat')||'未分类',desc=val('desc')
  if(cat==='全部')throw Error('请更换分类名')
  let file=$('#cover').files[0]
  if(file){
   let image=await createImageBitmap(file),canvas=document.createElement('canvas')
   canvas.width=960;canvas.height=584
   let scale=Math.max(960/image.width,584/image.height),w=image.width*scale,h=image.height*scale
   canvas.getContext('2d').drawImage(image,(960-w)/2,(584-h)/2,w,h);cover=canvas.toDataURL('image/jpeg',.87)
  }
  navigator.storage?.persist?.().catch(()=>{});if(!c){c={id:id()};db.courses.unshift(c)}
  Object.assign(c,{name,cat,desc,cover});category='全部';save();go(tabs[0],c)
 })+(c?btn('删除课程',()=>remove(c),'danger wide'):''))
 let cover=c?.cover??0
 function show(){
  const custom=$('#cover').files.length>0
  dlg.querySelectorAll('.sample').forEach((button,i)=>{
   button.setAttribute('aria-label',coverNames[i])
   button.setAttribute('aria-pressed',String(!custom&&cover===i))
  })
 }
 $('#cover').onchange=show
 show()
}
function remove(c,h){
 if(!confirm('确认删除'+(h?h.title:c.name)+'及其全部关联内容和笔记？'))return
 let ids=(h?[h]:chapters(c)).map(x=>x.id)
 for(let k of ['sources','rows','notes','stars','marks','progress'])db[k]=db[k].filter(x=>!ids.includes(x.chapter))
 db.chapters=db.chapters.filter(x=>!ids.includes(x.id))
 if(!h)db.courses=db.courses.filter(x=>x!==c)
 save();go(tabs[0],h?c:null)
}
const back=(label,f)=>btn(icon('back')+esc(label),f,'blue')
function detail(){
 return `<div class="row">${back('课程库',()=>go(tabs[0]))}${btn(icon('edit')+'编辑课程',()=>editCourse(course),'blue')}</div><div class="intro"><h1>${esc(course.name)}</h1><p>${esc(course.cat)} · 已完成 ${pct(course)}%</p>${course.desc?`<div class="summaryWindow"><div class="courseDescription" tabindex="0" aria-label="课程简介">${esc(course.desc)}</div></div>`:''}</div><div class="row"><h2>课程目录</h2>${btn(icon('plus')+'添加章节',()=>editChapter(),'blue')}</div>${toc(true)}`
}
function chapterIntro(h,compact=false){
 if(!h.intro)return ''
 return compact
  ? `<span class="chapterPreview">${esc(h.intro)}</span>`
  : `<p class="chapterIntro summaryWindow" tabindex="0" aria-label="章节简介">${esc(h.intro)}</p>`
}
function toc(edit){
 let prev=[]
 return chapters(course).map((h,i)=>{
  let dirs=h.path.split('/').filter(Boolean),prefix='',same=true
  dirs.forEach((d,k)=>{same=same&&prev[k]===d;if(!same)prefix+=`<h3 style="padding-left:${Math.min(k,5)*12}px">${esc(d)}</h3>`});prev=dirs
  return prefix+`<div class="row item" style="padding-left:${Math.min(dirs.length,5)*12}px">${btn(`<small>${i+1}</small><span class="chapterLabel">${esc(h.title)}${chapterIntro(h,true)}</span>`,()=>go(tabs[0],course,h),chapter===h?'active grow':'grow')}<small>${Math.round((progress(h)?.fraction||0)*100)}%</small>${edit?ib('edit','编辑章节与排序',()=>editChapter(h)):''}</div>`
 }).join('')||'<p>添加章节并导入英文或中文字幕。</p>'
}
function videoID(s){
 if(!s)return ''
 try{let u=new URL(s),v=u.hostname==='youtu.be'?u.pathname.slice(1):/(^|\.)youtube\.com$/.test(u.hostname)&&(u.searchParams.get('v')||u.pathname.split('/')[2]);if(/^[\w-]{11}$/.test(v))return v}catch{}
 throw Error('请检查 YouTube 链接')
}
function editChapter(h){
 let glossary=h?.glossary||[],linkedSource=null
 let list=chapters(course),source=db.sources.find(x=>x.chapter===h?.id)
 modal(h?'编辑章节':'添加章节',
 '<div class="guideImport">'+field('guideFile',h?'补充简介与术语 · 选择同章精译 JSON':'导入精译稿 · JSON（可选）','','file','accept=".json,application/json"')+
 '<div id="guideStatus" role="status"></div><textarea hidden id="lessonPayload"></textarea></div>'+
 field('title','章节名称',h?.title)+
 field('intro','章节简介（可选）',h?.intro,'area','placeholder="简要介绍本章内容和学习重点"')+
 field('path','多级目录',h?.path,'text','placeholder="第一单元 / 入门"')+field('pos','章节顺序',h?list.indexOf(h)+1:list.length+1,'number','min="1"')+field('url','YouTube 链接（可选）',h?.url)+
 ['en','zh'].map(k=>field(k+'file',(k==='en'?'英文':'中文')+'字幕 · SRT / VTT / TXT','','file','accept=".srt,.vtt,.txt,text/plain,text/vtt"')+field(k,'或粘贴原文',source?.[k],'area')).join('')+
 saveBtn(()=>{
  let title=need('title'),url=val('url'),path=val('path').split('/').map(x=>x.trim()).filter(Boolean).join('/'),pos=Math.max(0,parseInt(val('pos'))-1||0)
  videoID(url)
  let en=val('en'),zh=val('zh'),changed=!h||['en','zh'].some(k=>val(k)!==source[k].replace(/\r\n?/g,'\n').trim())
  let data=changed?align(en,zh):rows(h)
  if(!data.length)throw Error('请至少导入一种语言的字幕')
  const ch={...h,id:h?.id||id(),course:course.id,title,url,path}
  if(linkedSource&&(en!==linkedSource.en||zh!==linkedSource.zh))
   throw Error('导入后字幕原文有变动。请重新选择精译稿，或在预览中校正字幕。')
  if(glossary.length&&(!changed||linkedSource)){
   checkGuide({glossary},data.length)
   ch.glossary=glossary
  }else delete ch.glossary
  const intro=val('intro')
  if(intro)ch.intro=intro
  else delete ch.intro
  function commit(data){
   if(h&&changed&&!confirm('替换原文会清除本章旧校正、笔记、标记与进度。建议先备份。继续吗？'))return
   if(changed){
    for(let k of ['notes','marks','stars','progress'])db[k]=db[k].filter(x=>x.chapter!==ch.id)
    db.sources=db.sources.filter(x=>x.chapter!==ch.id).concat({chapter:ch.id,en,zh})
    db.rows=db.rows.filter(x=>x.chapter!==ch.id).concat(data.map(x=>({...x,chapter:ch.id})))
   }
   list=list.filter(x=>x!==h);list.splice(pos,0,ch);db.chapters=db.chapters.filter(x=>x.course!==course.id).concat(list)
   save();go(tabs[0],course)
  }
  if(changed)correct(data,commit)
  else commit(data)
 },'保存或预览字幕')+(h?btn('校正现有字幕',()=>correct(structuredClone(rows(h)),data=>{db.rows=db.rows.filter(x=>x.chapter!==h.id).concat(data);save();render()}),'blue wide')+btn('删除章节',()=>remove(course,h),'danger wide'):''))
 const status=$('#guideStatus'),payload=$('#lessonPayload'),input=$('#guideFile')
 function describe(){
  status.textContent=glossary.length?'本章有 '+glossary.length+' 个术语，阅读时点虚线词语查看。':
   h?'只补充学习资料，保留字幕、笔记和进度。':'也可以在下方手动填写或上传字幕。'
 }
 describe()
 function loadLesson(item){
  checkLesson(item)
  if(h){
   if(!item.intro&&!item.glossary?.length)throw Error('这份文件没有章节简介或术语。')
   const original=cues(source.en),incoming=cues(item.en)
   if(original.length!==incoming.length||original.some((r,i)=>r.start!==incoming[i].start||r.end!==incoming[i].end||r.text!==incoming[i].text))
    throw Error('英文内容或时间轴与本章不符，请选择对应章节的精译稿。')
   if(['en','zh'].some(k=>val(k)!==source[k].replace(/\r\n?/g,'\n').trim()))
    throw Error('请先处理未保存的字幕修改，再补充学习资料。')
   if((item.intro&&val('intro')&&item.intro!==val('intro')||item.glossary?.length&&glossary.length)&&
      !confirm('要更新本章已有的简介或课程术语吗？个人术语、笔记和字幕不受影响。'))return
  }else{
   if(['title','url','en','zh','intro'].some(val)&&!confirm('用精译稿替换表单中的标题、链接、简介和字幕？'))return
   for(const k of ['title','url','en','zh'])$('#'+k).value=item[k]
  }
  if(!h||item.intro)$('#intro').value=item.intro||''
  if(!h||item.glossary?.length)glossary=item.glossary||[]
  linkedSource={en:val('en'),zh:val('zh')}
  describe()
  status.textContent='已读入精译稿。'+status.textContent
 }
 input.onchange=async()=>{
  const file=input.files[0]
  if(!file)return
  try{
   if(file.size>20*1024*1024)throw Error('文件过大，请拆分章节。')
   const raw=await file.text()
   if(input.isConnected&&input.files[0]===file)loadLesson(JSON.parse(raw))
  }catch(err){alert(err instanceof SyntaxError?'请选择有效的精译 JSON。':err.message)}
  finally{input.value=''}
 }
 payload.onchange=()=>{
  try{loadLesson(JSON.parse(payload.value));payload.dataset.loaded='yes'}
  catch(e){alert(e.message)}
  finally{payload.value=''}
 }
 for(let k of ['en','zh'])$('#'+k+'file').onchange=async e=>{
  let f=e.target.files[0];if(!f)return
  $('#'+k).value=await f.text()
  if(!val('title'))$('#title').value=f.name.replace(/\.[^.]+$/,'')
 }
}
function correct(data,commit){
 let index=0
 function show(){
  let r=data[index]
  function sync(){
   r.en=val('cen');r.zh=val('czh')
   let a=val('start'),b=val('end')
   if(+a<0||b&&+b<+a)throw Error('请检查时间')
   r.start=a===''?null:+a;r.end=b===''?null:+b
  }
  function move(i){sync();index=i;show()}
  modal('字幕校正',`<div class="row">${btn('上一条',()=>move(Math.max(0,index-1)))}${index+1} / ${data.length}${btn('下一条',()=>move(Math.min(data.length-1,index+1)))}</div>`+
   field('jump','跳到第几条',index+1,'number','min="1"')+btn('跳转',()=>move(Math.min(data.length-1,Math.max(0,(parseInt(val('jump'))||1)-1))),'blue')+btn('定位缺译（'+data.filter(x=>!x.en||!x.zh).length+'）',()=>{sync();let i=data.findIndex((x,i)=>i>index&&(!x.en||!x.zh));if(i<0)i=data.findIndex(x=>!x.en||!x.zh);if(i>=0)move(i);else show()},'blue')+
   '<div class="row">'+field('start','开始（秒）',r.start,'number','step=".001"')+field('end','结束（秒）',r.end,'number','step=".001"')+'</div>'+field('czh','中文',r.zh,'area')+field('cen','英文',r.en,'area')+
   '<div class="row">'+[-1,1].map(n=>btn(n<0?'中文与上条互换':'中文与下条互换',()=>{sync();let other=data[index+n];if(other){[other.zh,r.zh]=[r.zh,other.zh];show()}},'blue')).join('')+'</div>'+saveBtn(()=>{sync();if(data.some(x=>!x.en&&!x.zh))throw Error('请补充空白字幕');commit(data)},'保存全部字幕'))
 }
 show()
}
let scrollTimer,tracked
function track(){
 tracked=chapter
 record()
}
function record(){
 if(!tracked||tracked!==chapter||!document.querySelector('article'))return
 const all=[...document.querySelectorAll('article')]
 let i=all.findLastIndex(a=>a.getBoundingClientRect().top<=145)
 i=Math.max(0,i)
 let row=all[i].firstElementChild.id.slice(1)
 let fraction=scrollY>0&&scrollY+innerHeight>=document.body.scrollHeight-3?1:i/all.length
 let p=progress(chapter)
 if(p?.row===row&&p.fraction>=fraction&&p.at===Math.max(...db.progress.map(x=>x.at)))return
 if(!p){p={chapter:chapter.id};db.progress.push(p)}
 Object.assign(p,{row,fraction:Math.max(p.fraction||0,fraction),at:Date.now()});save()
}
window.onscroll=()=>{if(!chapter)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(record,250)}
document.addEventListener('visibilitychange',()=>{if(document.hidden)record()})
function play(sec){
 let v=videoID(chapter.url),t=Math.floor(sec||0)
 $('#video').innerHTML=`<iframe allowfullscreen allow="autoplay" src="https://www.youtube-nocookie.com/embed/${v}?start=${t}&autoplay=1"></iframe><div class="row"><a target="_blank" rel="noopener" href="https://youtu.be/${v}?t=${t}">在 YouTube 打开 ${icon('external')}</a>${btn('关闭视频',()=>$('#video').innerHTML='')}</div>`
 window.scrollTo(0,0)
}
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
function personalTerm(t){
 return db.terms.find(x=>normalized(x.en)===normalized(t.en)||(!x.en&&normalized(x.zh)===normalized(t.zh)))
}
function showGlossary(personal){
 const data=rows(chapter)
 const list=(chapter.glossary||[]).map(t=>{
  const r=data[t.cue-1]
  return btn('<b>'+esc(termName(t))+'</b><small>'+(r?.start!=null?stamp(r.start)+' · ':'')+
   (personalTerm(t)?'已加入术语库':'查看释义与原文')+'</small>',()=>showConcept(t,r,()=>showGlossary(personal)),'result')
 }).join('')
 modal('本章术语',list+personal.map(t=>btn('<b>'+esc(termName(t))+'</b>'+esc(t.def),()=>term(t),'result')).join(''))
}
function showConcept(t,row,fromList=false,origin=chapter){
 const saved=personalTerm(t)
 const title=parent(origin).name+' · '+origin.title+(row?.start!=null?' · '+stamp(row.start):'')
 const source={title,en:row?.en||'',zh:row?.zh||''}
 const collect=()=>{
  if(!personalTerm(t)){
   db.terms.unshift({id:id(),en:t.en,zh:t.zh,def:t.def,source})
   save()
   if(!chapter)render()
  }
  showConcept(t,row,fromList,origin)
 }
 modal('课程术语','<div class="concept"><strong>'+esc(t.en)+'</strong><b>'+esc(t.zh)+'</b><p>'+esc(t.def)+'</p>'+
  '<div class="excerpt"><small>'+esc(title)+'</small><p>'+esc(source.zh)+'</p><p class="english">'+esc(source.en)+'</p></div></div>'+
  (saved?btn('已加入术语库 · 编辑',()=>term(saved),'blue wide'):saveBtn(collect,'加入我的术语库'))+
  (fromList?btn('返回本章术语',fromList,'blue wide'):''))
}
function reader(){
 const glossary=chapter.glossary||[]
 const concepts=[...glossary,...db.terms]
 const match={en:glossaryMatcher(concepts,'en'),zh:glossaryMatcher(concepts,'zh')}
 const data=rows(chapter)
 const personal=new Set()
 const matches=new Map()
 for(const row of data){
  for(const lang of ['zh','en']){
   const hits=match[lang](row[lang])
   matches.set(row.id+lang,hits)
   for(const hit of hits)if(!glossary.includes(hit.term))personal.add(hit.term)
  }
 }
 const extra=[...personal].filter(t=>!glossary.some(g=>personalTerm(g)===t))
 const count=glossary.length+extra.length
 let p=db.prefs,list=chapters(course),next=list[list.indexOf(chapter)+1]
 return `<div class="reader" style="--size:${p.size}px;--line:${p.line};--gap:${p.gap}px"><div class="row sticky controls">${back('目录',()=>go(tabs[0],course))}<div class="tools">${ib('list','跳转章节',()=>modal('课程目录',toc(false)))}${ib('search','搜索本章',()=>search(true))}${btn('Aa',()=>settings(true),'ib')}</div></div>
 <div class="row"><small>${esc(course.name)}</small>${chapter.url?btn(icon('play')+'播放视频',()=>play(0),'blue'):''}</div><h1>${esc(chapter.title)}</h1>${chapterIntro(chapter)}${count?btn(icon('book')+'本章术语 · '+count,()=>showGlossary(extra),'guideLink'):''}<div id="video"></div><div class="strip">${['中文','对照','英文'].map(t=>btn(t,()=>{record();p.lang=t;save();render()},t===p.lang?'selected':'pill')).join('')}${btn(p.raw?'原始字幕':'语义段落',()=>{record();p.raw=!p.raw;save();render()},'blue')}</div>
 ${groups(data,p.raw).map(g=>{
 let r=g[0],ids=g.map(x=>x.id),has=k=>db[k].some(x=>ids.includes(x.row))
 function line(k){
  return g.map(x=>{
   const marks=db.marks.filter(m=>m.row===x.id&&m.lang===k)
   const text=annotated(x[k],marks,matches.get(x.id+k),esc,(label,t)=>
    btn(label,()=>{if(!selectedText())db.terms.includes(t)?term(t):showConcept(t,x)},'conceptLink','查看术语释义'))
   return `<span data-row="${x.id}" data-lang="${k}">${text}</span>`
  }).join(k==='en'?' ':'')
 }
 return `<article>${ids.map(i=>`<i id="r${i}"></i>`).join('')}${p.lang==='英文'?'':'<div>'+line('zh')+'</div>'}${p.lang==='中文'?'':'<div class="english">'+line('en')+'</div>'}<div class="row actions"><div class="strip">${r.start!=null?(chapter.url?btn(stamp(r.start),()=>play(r.start),'blue'):stamp(r.start)):''}${g.some(x=>!x.zh||!x.en)?'缺译':''}</div><div class="tools">
 ${ib('mark','高亮选中文字或整段',()=>highlight(g),has('marks')?'active':'')}
 ${ib('note','写笔记',()=>note(g),' '+(has('notes')?'active':''))}
 ${ib('star','收藏段落',()=>{if(has('stars'))db.stars=db.stars.filter(x=>!ids.includes(x.row));else db.stars.push({chapter:chapter.id,row:r.id,ids});refresh()},has('stars')?'active':'')}
 ${ib('edit','校正字幕',()=>correct(structuredClone(g),data=>{data.forEach(x=>Object.assign(find(db.rows,x.id),x));refresh()}))}</div></div></article>`
 }).join('')}
 ${saveBtn(()=>{progress(chapter).fraction=1;save();go(tabs[0],course,next)},next?'完成本章，阅读下一章':'完成本章，返回目录')}</div>`
}
function refresh(){let y=scrollY;save();render();scrollTo(0,y)}
let selection
const selectionBar=document.createElement('div')
selectionBar.className='selectionBar'
selectionBar.hidden=true
selectionBar.innerHTML='<button title="添加术语">'+icon('plus')+'术语</button><button>高亮</button>'
document.body.append(selectionBar)

function clearSelectionBar(){
 selection=null
 selectionBar.hidden=true
}
function selectedText(){
 const s=getSelection()
 if(!chapter||!s?.rangeCount||s.isCollapsed||dlg.open)return null
 const range=s.getRangeAt(0)
 const article=range.commonAncestorContainer.parentElement?.closest('article')
 if(!article)return null
 const parts=[]
 for(const el of article.querySelectorAll('[data-row]')){
  if(!range.intersectsNode(el))continue
  const span=document.createRange()
  span.selectNodeContents(el)
  if(el.contains(range.startContainer))span.setStart(range.startContainer,range.startOffset)
  if(el.contains(range.endContainer))span.setEnd(range.endContainer,range.endOffset)
  const text=span.toString().trim()
  if(!text)continue
  const prefix=document.createRange()
  prefix.selectNodeContents(el)
  prefix.setEnd(span.startContainer,span.startOffset)
  const start=prefix.toString().length+span.toString().indexOf(text)
  parts.push({chapter:chapter.id,row:el.dataset.row,lang:el.dataset.lang,start,text})
 }
 if(!parts.length||parts.some(p=>p.lang!==parts[0].lang))return null
 return {parts,article,text:parts.map(p=>p.text).join(parts[0].lang==='zh'?'':' ')}
}
function sameMark(m,p){
 if(m.row!==p.row||m.lang!==p.lang||m.text!==p.text)return false
 return (m.start??find(db.rows,m.row)[m.lang].indexOf(m.text))===p.start
}
function updateSelection(){
 selection=selectedText()
 selectionBar.hidden=!selection
 if(!selection)return
 const marked=selection.parts.every(p=>db.marks.some(m=>sameMark(m,p)))
 selectionBar.lastElementChild.textContent=marked?'取消高亮':'高亮'
 const rect=getSelection().getRangeAt(0).getBoundingClientRect()
 if(rect.bottom<60||rect.top>innerHeight){selectionBar.hidden=true;return}
 const width=selectionBar.offsetWidth
 const left=Math.min(innerWidth-width-10,Math.max(10,rect.left+(rect.width-width)/2))
 const top=rect.bottom+12+selectionBar.offsetHeight<innerHeight-32?rect.bottom+12:rect.top-selectionBar.offsetHeight-14
 selectionBar.style.left=left+'px'
 selectionBar.style.top=Math.max(68,top)+'px'
}
document.addEventListener('selectionchange',updateSelection)
window.addEventListener('scroll',()=>{if(selection)updateSelection()})
window.addEventListener('resize',()=>{if(selection)updateSelection()})
document.addEventListener('pointerdown',e=>{
 if(e.target.closest('.selectionBar,[title="高亮选中文字或整段"]')&&selection)e.preventDefault()
},true)
selectionBar.addEventListener('click',e=>{
 if(!selection)return
 const group=Array.from(selection.article.querySelectorAll('i[id]'),el=>find(db.rows,el.id.slice(1)))
 if(e.target.closest('button')===selectionBar.firstElementChild)collectTerm(group,selection)
 else highlight(group)
})
function highlight(g){
 const ids=new Set(g.map(x=>x.id))
 if(selection&&selection.parts.every(p=>ids.has(p.row))){
  const {parts}=selection
  const remove=parts.every(p=>db.marks.some(m=>sameMark(m,p)))
  if(remove)db.marks=db.marks.filter(m=>!parts.some(p=>sameMark(m,p)))
  else for(const p of parts){
   if(!db.marks.some(m=>sameMark(m,p)))db.marks.push(p)
  }
 }else if(db.marks.some(m=>ids.has(m.row))){
  db.marks=db.marks.filter(m=>!ids.has(m.row))
 }else{
  for(const r of g)for(const lang of ['zh','en']){
   if(r[lang]&&db.prefs.lang!==(lang==='zh'?'英文':'中文'))
    db.marks.push({row:r.id,chapter:chapter.id,lang,start:0,text:r[lang]})
  }
 }
 clearSelectionBar()
 getSelection().removeAllRanges()
 refresh()
}
function note(g,n=db.notes.find(n=>g.some(x=>x.id===n.row))){
 modal('个人笔记','<p>'+esc(g.map(x=>x.zh||x.en).join(''))+'</p>'+field('memo','笔记',n?.text,'area')+saveBtn(()=>{
  let text=need('memo')
  if(n)n.text=text
  else db.notes.push({row:g[0].id,chapter:g[0].chapter,text,ids:g.map(x=>x.id)})
  refresh()
 })+(n?btn('删除笔记',()=>{if(confirm('删除这条笔记？')){db.notes=db.notes.filter(x=>x!==n);refresh()}},'danger wide'):''))
}
const termName=t=>[t.en,t.zh].filter(Boolean).join(' · ')
const normalized=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
function collectTerm(g,sel){
 const source={title:course.name+' · '+chapter.title,zh:g.map(x=>x.zh).join(''),en:g.map(x=>x.en).join(' ')}
 const text=sel.text
 const lang=/\p{Script=Han}/u.test(text)?'zh':'en'
 const existing=db.terms.find(t=>normalized(t[lang])===normalized(text))
 const known=chapter.glossary?.find(t=>normalized(t[lang])===normalized(text))
 const entry=existing||{id:id(),en:known?.en||'',zh:known?.zh||'',def:known?.def||'',source,[lang]:text}
 if(!existing){db.terms.unshift(entry);refresh()}
 clearSelectionBar();getSelection().removeAllRanges()
 toast(existing?'术语已在库中':'已加入术语库')
 $('aside').insertAdjacentHTML('beforeend',btn('编辑',()=>{toast('');term(entry)},'editTerm'))
}
function term(t,source=t?.source){
 const context=source?'<details><summary>查看原文</summary><small>'+esc(source.title)+'</small><p>'+esc(source.zh)+'</p><p>'+esc(source.en)+'</p></details>':''
 modal('专业术语',field('en','英文',t?.en)+field('zh','中文',t?.zh)+field('def','释义',t?.def,'area')+context+saveBtn(()=>{
  let data={en:val('en'),zh:val('zh'),def:val('def')}
  if(!data.en&&!data.zh)throw Error('请至少填写一种语言的术语')
  if(db.terms.some(x=>x!==t&&normalized(x.en)===normalized(data.en)&&normalized(x.zh)===normalized(data.zh)))throw Error('该术语已在库中')
  if(t)Object.assign(t,data);else db.terms.unshift({...data,source})
  if(chapter){refresh();toast(t?'术语已更新':'已加入术语库')}
  else refresh()
 })+(t?btn('删除术语',()=>{if(confirm('删除术语？')){db.terms=db.terms.filter(x=>x!==t);refresh()}},'danger wide'):''))
}
const types={stars:'收藏',notes:'笔记',marks:'高亮'}
function hit(r,body){
 let h=find(db.chapters,r.chapter),c=parent(h)
 return btn(`<small>${esc(c.name)} · ${esc(h.title)}</small>${body}`,()=>go(tabs[0],c,h,r.id),'result')
}
function knowledge(){
 if(view===tabs[2]){
  const personal=db.terms.map(t=>btn('<b>'+esc(termName(t))+'</b>'+esc(t.def),()=>term(t),'result')).join('')
  const guides=db.chapters.filter(h=>h.glossary?.length).map(h=>{
   const data=rows(h)
   return '<h3>'+esc(h.title)+'</h3>'+h.glossary.map(t=>btn(
    '<b>'+esc(termName(t))+'</b>'+esc(t.def),()=>showConcept(t,data[t.cue-1],false,h),'result guideTerm'
   )).join('')
  }).join('')
  return '<div class="row"><h2>术语库</h2>'+btn(icon('plus')+'添加术语',()=>term(),'blue')+'</div>'+
   (personal?'<h3>我的术语</h3>'+personal:'')+(guides?'<h2 class="guideHeading">课程术语</h2>'+guides:'')+
   (personal||guides?'':'<p>在正文选中单词或短语，点「＋术语」即可收录。</p>')
 }
 return '<h2>知识库</h2><div class="strip">'+['全部',...Object.values(types)].map(t=>btn(t,()=>{filter=t;render()},filter===t?'selected':'pill')).join('')+'</div>'+
 (Object.entries(types).filter(([k,t])=>filter==='全部'||filter===t).map(([k,t])=>db[k].map(n=>{
 let g=(n.ids||[n.row]).map(i=>find(db.rows,i))
 return '<div class="row item">'+hit(g[0],'<b>'+t+' · '+esc(n.text||g.map(x=>x.zh||x.en).join(''))+'</b>'+esc(g.map(x=>x.en).join(' ')))+(k==='notes'?ib('edit','编辑',()=>note(g,n)):ib('close','移除',()=>{db[k]=db[k].filter(x=>x!==n);refresh()}))+'</div>'
 }).join('')).join('')||'<p>阅读时标记的重点、收藏和笔记会汇总在这里。</p>')
}
function search(local=false){
 modal(local?'搜索本章':'全文搜索',field('query','',query,'search','placeholder="搜索中文或英文"')+'<div id="hits"></div>')
 let input=$('#query')
 input.oninput=()=>{
  query=input.value
  let q=query.trim().toLowerCase(),matches=(...v)=>v.join(' ').toLowerCase().includes(q)
  $('#hits').innerHTML=!q?'':((local?'':db.courses.filter(c=>matches(c.name,c.desc,c.cat)).map(c=>btn(esc(c.name),()=>go(tabs[0],c),'result')).join('')+db.terms.filter(t=>matches(t.zh,t.en,t.def)).map(t=>btn(esc(termName(t)),()=>term(t),'result')).join('')+db.chapters.filter(h=>matches(h.title,h.path,h.intro)).map(h=>btn(esc(h.title),()=>go(tabs[0],parent(h),h),'result')).join(''))+
  db.rows.filter(r=>(!local||r.chapter===chapter.id)&&matches(r.zh,r.en,...db.notes.filter(n=>n.row===r.id).map(n=>n.text))).map(r=>hit(r,esc(r.zh)+'<br>'+esc(r.en)+'<br>'+esc(db.notes.find(n=>n.row===r.id)?.text))).join('')||'<p>没有匹配结果</p>')
 }
 input.focus();input.oninput()
}
function settings(read=false){
 let p=db.prefs
 modal(read?'阅读设置':'设置与备份','<div class="strip">'+['自动','浅色','深色','护眼'].map(t=>btn(t,()=>{p.theme=t;document.documentElement.dataset.theme=t;save();settings(read)},p.theme===t?'selected':'pill')).join('')+'</div>'+
 [['size','字号',14,32,1],['line','行距',1.3,2.6,.05],['gap','段距',6,60,2]].map(([k,t,min,max,step])=>field(k,t,p[k],'range',`min="${min}" max="${max}" step="${step}"`)).join('')+
 saveBtn(()=>{for(let k of ['size','line','gap'])p[k]=+val(k);refresh()},'应用排版')+
 (read?'':btn(icon('cloud')+'云同步',syncPanel,'blue wide')+'<h3>本地数据</h3><p>清理网站数据或更换设备前请导出备份。恢复备份前请先断开云同步。</p>'+btn('导出完整备份',backup,'blue wide')+field('restore','恢复备份（替换全部数据）','','file','accept=".json,application/json"')+'<p>在 iPhone Safari 中打开 HTTPS 网址，轻点分享，选择“添加到主屏幕”。</p>'))
 if(!read)$('#restore').onchange=async e=>{
  try{
   if(sync.token)return alert('请先断开云同步，以免覆盖其他设备的数据。')
   let data=JSON.parse(await e.target.files[0].text())
   validate(data)
   if(confirm('将用备份中的 '+data.courses.length+' 门课程替换全部本地数据，确定继续？')){
    db=data;save();go(tabs[0]);toast('已导入备份')
   }
  }catch{alert('备份无效或版本不兼容')}
 }
}
function backup(data=db){
 let a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='ETC-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function validate(d){
 function check(x){if(!x)throw Error()}
 check(d.version===1&&['自动','浅色','深色','护眼'].includes(d.prefs.theme)&&['中文','对照','英文'].includes(d.prefs.lang))
 for(let [k,v] of Object.entries(initial()))if(Array.isArray(v))check(Array.isArray(d[k]))
 for(let [k,v] of Object.entries(initial().prefs))check(typeof d.prefs[k]===typeof v)
 for(let list of [d.rows,d.chapters,d.courses]){
  check(new Set(list.map(x=>x.id)).size===list.length)
  list.forEach(x=>check(typeof x.id==='string'&&/^[a-z0-9-]{36}$/.test(x.id)))
 }
 for(const h of d.chapters)if(h.glossary!==undefined)checkGuide(h,d.rows.filter(r=>r.chapter===h.id).length)
 d.terms.forEach(t=>check(typeof t.en==='string'&&typeof t.zh==='string'))
 d.progress.forEach(p=>check(Number.isFinite(p.at)&&Number.isFinite(p.fraction)&&p.fraction>=0&&p.fraction<=1))
 d.rows.forEach(r=>check(r.start===null||Number.isFinite(r.start)))
 d.marks.forEach(m=>check(['zh','en'].includes(m.lang)&&typeof m.text==='string'))
 d.courses.forEach(c=>check(c.name&&((Number.isInteger(c.cover)&&c.cover>=0&&c.cover<coverNames.length)||/^data:image\/jpeg;base64,/.test(c.cover))))
 d.chapters.forEach(h=>{check(find(d.courses,h.course)&&typeof h.path==='string'&&(h.intro==null||typeof h.intro==='string')&&h.title&&d.sources.some(s=>s.chapter===h.id)&&d.rows.some(r=>r.chapter===h.id));videoID(h.url)})
 for(let k of ['sources','rows','notes','stars','marks','progress'])for(let x of d[k]){
  check(find(d.chapters,x.chapter))
  if(['rows','sources'].includes(k))check(typeof x.en==='string'&&typeof x.zh==='string')
  else {check(find(d.rows,x.row)?.chapter===x.chapter);if(x.ids){check(x.ids.length>0);x.ids.forEach(i=>check(find(d.rows,i)?.chapter===x.chapter))}}
 }
}
document.documentElement.dataset.lessonImport='1'
start()
if('serviceWorker' in navigator){
 const workers=navigator.serviceWorker
 if(workers.controller){
  workers.addEventListener('controllerchange',()=>{
   if(!dlg.open&&!course&&!busy&&!pending)location.reload()
   else toast('新版已就绪，重新打开即可更新')
  },{once:true})
 }
 workers.register('./sw.js',{updateViaCache:'none'}).then(registration=>{
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden&&navigator.onLine)registration.update().catch(()=>{})
  })
 }).catch(()=>toast('离线缓存失败，请联网刷新'))
}

async function deviceCheck(){
 const results=document.createElement('div')
 modal('设备自测','<p id="device"></p><div id="checks"></div><p>检查在本机完成，不上传测试结果。关闭后可试读，断网后重新打开可验证离线启动。</p>')
 $('#device').textContent=[/iPhone/.test(navigator.userAgent)?'iPhone 浏览器标识':'其他浏览器标识',innerWidth+' × '+innerHeight,navigator.standalone||matchMedia('(display-mode: standalone)').matches?'主屏幕':'浏览器',navigator.onLine?'联网':'离线'].join(' · ')
 $('#checks').append(results)
 async function check(name,test){
  const item=document.createElement('p');results.append(item);item.textContent=name+' …'
  try{
   if(!await test())throw Error('检查未通过')
   item.textContent='通过 · '+name
  }catch(e){item.textContent='未通过 · '+name+' · '+e.message}
 }
 await check('首页布局无横向溢出',()=>main.scrollWidth<=main.clientWidth+1)
 await check('SRT / VTT 双语配对',()=>{
  const data=align('WEBVTT\n\n00:01.000 --> 00:03.000\nHello','1\n00:00:01,000 --> 00:00:03,000\n你好')
  return data.length===1&&data[0].en==='Hello'&&data[0].zh==='你好'
 })
 await check('本地数据库读写',()=>new Promise((resolve,reject)=>{
  const key='check-'+id(),tx=conn.transaction('data','readwrite'),table=tx.objectStore('data')
  table.put('测试',key)
  const read=table.get(key)
  table.delete(key)
  tx.oncomplete=()=>resolve(read.result==='测试')
  tx.onabort=()=>reject(Error('写入失败'))
 }))
 await check('离线服务已激活',async()=>!!(await Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(r,10000))]))?.active)
 await check('课程页与阅读器缓存完整',async()=>{
  const files=['./','./covers.jpg','./app.js','./model.js','./icons.js','./style.css','./icon192.png?v=12']
  return (await Promise.all(files.map(f=>caches.match(f)))).every(r=>r?.ok)
 })
}
