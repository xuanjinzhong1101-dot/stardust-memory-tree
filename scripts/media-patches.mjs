// Adapt the pinned renderer without modifying its vendored source.
export function patchMedia(code, one) {
    // Only the held Live card runs a decoder. All other cards use their first frame.
    code = one(code, 'let r=!this.#r&&(n===this.#n||e-->0)', 'let r=!this.#r&&n===this.#n', 'focused-only video decoding');
    code = one(code, 'this.#e.forEach((t,n)=>t.video.muted=n!==e)', 'this.#e.forEach(t=>t.video.muted=!0)', 'gesture-safe muted autoplay');
    code = one(code, 'focus(e){this.#n=e,this.#e.forEach',
        'focus(e){if(e!==null&&e!==this.#n){const video=this.#e.get(e)?.video;if(video)video.currentTime=0}this.#n=e,this.#e.forEach', 'replay Live when picked up');
    code = one(code, '},_t=30,vt=class', '},_t=24,vt=class', 'Live update cadence');
    code = one(code, 'let o=t===this.#n;!o&&', 'let o=t===this.#n;if(e-i.painted<1e3/_t)continue;!o&&', 'focused texture upload limit');
    code = one(code, 'this.#i(),r}remove(e){', `this.#i(),r}
        rekey(from,to){const value=this.#e.get(from);if(value){this.#e.delete(from);this.#e.set(to,value)}}
        remove(e){`, 'video replacement staging');
    code = one(code, 'throw URL.revokeObjectURL(r.src),e}return this.#e.set(e,{video:r',
        'throw URL.revokeObjectURL(r.src),r.removeAttribute(`src`),r.load(),e}r.preload=`metadata`;return this.#e.set(e,{video:r',
        'video load failure cleanup');
    return patchStore(code, one);
}

function patchStore(code, one) {
    function method(startText, endText, replacement, label) {
        const start = code.indexOf(startText);
        const end = code.indexOf(endText, start + startText.length);
        if (start < 0 || end < 0) throw new Error(`Missing ${label}`);
        code = code.slice(0, start) + replacement + code.slice(end);
    }
    code = one(code, 'get room(){return 24-(this.#c()?this.#a.length:0)}', `
        get room(){return 24-(this.#c()?this.#a.length:0)}
        localList(){return this.#a.flatMap((entry,index)=>entry.kind===\`greeting\`?[]:[{...entry.media,index,layer:entry.layer}])}
        localIndex(id){return this.#a.findIndex(entry=>entry.media?.id===id)}
        localVideo(){const entry=this.#a[this.#e.focused];return entry?.kind===\`video\`?this.#n.video(entry.layer):null}
        async localImport(files){
            let added=0;const errors=[];
            for(const file of files){
                if(this.room<=0){errors.push('最多保存 24 项');break}
                let media;
                try{
                    media=await globalThis.__xmasMedia.prepare(file,Se);
                    if(!this.#c())this.#f();
                    await this.#u({kind:media.kind,media});
                    try{await globalThis.__xmasMedia.persist('put',media)}
                    catch(error){const index=this.localIndex(media.id);if(index>=0)this.#localDrop(index);throw error}
                    added++;
                }catch(error){errors.push(file.name+'：'+globalThis.__xmasMedia.errorText(error))}
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            if(!this.#a.length)await this.#d();
            globalThis.__xmasMedia.changed();
            return {added,errors};
        }
        #localDrop(index){
            const entry=this.#a[index];if(!entry)return;
            this.#a.splice(index,1);this.#e.remove(index);this.#n.remove(entry.layer);
        }
        async localReplace(id,file){
            const index=this.localIndex(id),old=this.#a[index];
            if(!old)throw Error('项目已不存在，请重新选择');
            const prepared=await globalThis.__xmasMedia.prepare(file,Se);
            const media={...prepared,id:old.media.id,added:old.media.added,caption:old.media.caption};
            const temporary=-1;
            let frame;
            try{
                if(media.kind===\`video\`)await this.#n.add(temporary,media.blob,media.caption);
                frame=await this.#l({kind:media.kind,media,layer:temporary});
                O(this.#r,frame);
                await globalThis.__xmasMedia.persist('put',media);
                this.#n.remove(old.layer);
                if(media.kind===\`video\`)this.#n.rekey(temporary,old.layer);
                this.#a[index]={kind:media.kind,media,layer:old.layer};
                this.#t.setFace(old.layer,this.#r);
            }catch(error){this.#n.remove(temporary);throw error}
            finally{if(frame)xt(frame)}
            globalThis.__xmasMedia.changed();
        }
    `, 'album store methods');

    method('async setCaption(e,t){', 'enqueue(e){', `
        async setCaption(layer,text){
            const index=this.#a.findIndex(entry=>entry.layer===layer),entry=this.#a[index];
            if(!entry||entry.kind===\`greeting\`)return;
            const media={...entry.media,caption:String(text).slice(0,20)};
            const frame=await this.#l({...entry,media});
            try{
                O(this.#r,frame);
                await globalThis.__xmasMedia.persist('put',media);
                entry.media=media;this.#n.caption(layer,media.caption);
                this.#t.setFace(layer,this.#r);
                if(this.#e.sharpFace&&this.#e.focused===index){O(this.#i,frame);this.#t.setFocusFace(this.#i)}
            }finally{xt(frame)}
            globalThis.__xmasMedia.changed();
        }
    `, 'atomic caption edits');
    code = one(code, 'enqueue(e){this.#o=this.#o.then(e).catch(e=>console.error(e))}',
        'enqueue(e){const task=this.#o.then(e);this.#o=task.catch(()=>{});return task}', 'awaitable media queue');
    method('async remove(e){let t=this.#a.findIndex', 'async focus(e){', `
        async remove(layer){
            const index=this.#a.findIndex(entry=>entry.layer===layer),entry=this.#a[index];
            if(!entry||entry.kind===\`greeting\`)return;
            await globalThis.__xmasMedia.persist('delete',entry.media.id);
            this.#localDrop(index);
            if(!this.#c()){this.#f();await this.#d()}
            globalThis.__xmasMedia.changed();
        }
    `, 'transactional deletion');
    method('async#u(e){let t=new Set', 'async#d(){', `
        async#u(entry){
            const used=new Set(this.#a.map(value=>value.layer));
            const layer=Array.from({length:24},(_,index)=>index).find(index=>!used.has(index));
            if(layer===undefined)throw Error('最多保存 24 项');
            let frame;
            try{
                if(entry.kind===\`video\`)await this.#n.add(layer,entry.media.blob,entry.media.caption);
                const value={...entry,layer};frame=await this.#l(value);
                O(this.#r,frame);this.#t.setFace(layer,this.#r);this.#a.push(value);this.#e.add(layer);
            }catch(error){this.#n.remove(layer);throw error}
            finally{if(frame)xt(frame)}
        }
    `, 'media decode cleanup');
    method('async#re(e){let t=this.#o;', 'async#ie(e){', `
        async#re(files){
            if(!this.#o)return;
            const track=files.filter(file=>file.type.startsWith('audio/')).at(-1);
            if(track)await this.#ie(track);
            const media=files.filter(file=>/^(image|video)\\//.test(file.type));
            if(!media.length)return;
            this.#ee();
            const result=await this.#o.localImport(media);
            this.#G([result.added?'已添加 '+result.added+' 项':'',...result.errors].filter(Boolean).join('；'));
        }
    `, 'unified upload path');

    code = one(code, 'this.#y=new AbortController;let t=this.#y.signal;', `
        this.#y=new AbortController;let t=this.#y.signal;
        this.addEventListener(\`xmas-local-capture\`,event=>{this.#T();event.detail(this.#i)},{signal:t});
        queueMicrotask(()=>globalThis.__xmasMedia.connect(this,{
            request:(action,payload={})=>this.#o.enqueue(async()=>{
                if(action==='list')return this.#o.localList();
                if(action==='video')return this.#o.localVideo();
                if(action==='release'){this.#ee();return}
                if(action==='pause'){
                    this.#o.suspend(payload.value);
                    this.#n.hold=payload.value;
                    this.dataset.mediaPaused=String(payload.value);return;
                }
                if(action==='focus'){
                    const index=this.#o.localIndex(payload.id);
                    if(index<0)throw Error('项目已不存在');
                    this.#$(index);return;
                }
                this.#ee();
                if(action==='add')return this.#o.localImport(payload.files);
                const index=this.#o.localIndex(payload.id);
                if(index<0)throw Error('项目已不存在');
                const item=this.#o.localList().find(item=>item.id===payload.id);
                if(action==='remove')return this.#o.remove(item.layer);
                if(action==='caption')return this.#o.setCaption(item.layer,payload.caption);
                if(action==='replace')return this.#o.localReplace(payload.id,payload.file);
                throw Error('不支持的相册操作');
            })
        }));
    `, 'album renderer bridge');
    code = one(code, 'n?.addEventListener(`input`,', 'n?.addEventListener(`change`,', 'caption redraw debounce');
    code = one(code, '#ce(e){let t=this.#s;', '#ce(e){if(this.dataset.mediaPaused===`true`)return;let t=this.#s;', 'album gesture isolation');
    // Importing a corrupt stored clip should not leave the whole album queue pending.
    code = one(code,
        'await new Promise((e,t)=>{r.addEventListener(`loadeddata`,()=>e(),{once:!0}),r.addEventListener(`error`,()=>t(Error(`视频读不出来`)),{once:!0})})',
        'await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{r.removeEventListener(`loadeddata`,ready);r.removeEventListener(`error`,fail);reject(Error(`视频读取超时`))},12000);const ready=()=>{clearTimeout(timer);r.removeEventListener(`error`,fail);resolve()},fail=()=>{clearTimeout(timer);r.removeEventListener(`loadeddata`,ready);reject(Error(`视频读不出来`))};r.addEventListener(`loadeddata`,ready,{once:!0});r.addEventListener(`error`,fail,{once:!0})})',
        'bounded video decoder startup');
    // Preserve the glints and topper, make the dense tree body finer, not dimmer.
    code = one(code, 'float px = aData.z * swell * (1.0 + 0.2 * morphed) * uPixelScale / depth;',
        `float fine = (kind == FOLIAGE || kind == DUST || kind == SNOW || kind == GROUND) ? 0.76 : 1.0;
  float px = aData.z * fine * swell * (1.0 + 0.12 * morphed) * uPixelScale / depth;
  if (kind == FOLIAGE || kind == DUST) color *= 1.14;`, 'fine star particles');
    return code;
}
