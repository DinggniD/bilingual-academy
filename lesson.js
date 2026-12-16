// The same format is checked by the local packer and by the extension before import.
export function cues(raw) {
  if (typeof raw!=='string'||!raw.trim()) throw Error('缺少字幕正文。')
  let previous = -1
  return raw.replace(/^\uFEFF/,'').trim().replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/).map((block,i)=>{
    const lines=block.split('\n')
    if (/^\d+$/.test(lines[0].trim())) lines.shift()
    const parts=lines.shift().trim().match(/^(\d+:[0-5]\d:[0-5]\d[,.]\d{3})\s*-->\s*(\d+:[0-5]\d:[0-5]\d[,.]\d{3})$/)
    const text=lines.join(' ').replace(/<[^>]+>/g,'').trim()
    if (!parts||!text||text.includes('-->')) throw Error('第 '+(i+1)+' 条字幕格式或正文有误。')
    const time=t=>t.replace(',','.').split(':').reduce((n,s)=>n*60+Number(s),0)
    const start=time(parts[1]),end=time(parts[2])
    if (start<previous||end<=start) throw Error('第 '+(i+1)+' 条字幕时间有误。')
    previous=start
    return {start,end,text}
  })
}
export function checkLesson(item) {
  if (item?.format!=='academy-lesson-v1'||typeof item.title!=='string'||!item.title.trim())
    throw Error('请选择已翻译课程中的精译 JSON 文件。')
  if(typeof item.url!=='string'||(item.url&&!/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(item.url)))
    throw Error('视频地址无效。')
  const en=cues(item.en),zh=cues(item.zh)
  if(en.length!==zh.length)throw Error('中英文字幕条数不同。')
  const wrong=en.findIndex((r,i)=>r.start!==zh[i].start||r.end!==zh[i].end)
  if(wrong>=0)throw Error('第 '+(wrong+1)+' 条中英文时间轴不一致。')
  checkGuide(item,en.length)
  return {count:en.length,first:en[0].text,translation:zh[0].text}
}

// Cue numbers are one-based, like the SRT files. Row UUIDs vary by device.
export function checkGuide({intro='',glossary=[]},count) {
  if(typeof intro!=='string'||!Array.isArray(glossary)||glossary.length>200)
    throw Error('章节简介或术语表格式有误。')
  const seen=new Set()
  for(const [i,t] of glossary.entries()){
    if(!t||!['en','zh','def'].every(k=>typeof t[k]==='string'&&t[k].trim())||
       t.en.length>160||t.zh.length>160||!Number.isInteger(t.cue)||t.cue<1||t.cue>count)
      throw Error('第 '+(i+1)+' 个术语缺少名称、释义或有效的字幕序号。')
    const key=t.en.trim().toLowerCase()
    if(seen.has(key))throw Error('本章术语重复：'+t.en)
    seen.add(key)
  }
}
