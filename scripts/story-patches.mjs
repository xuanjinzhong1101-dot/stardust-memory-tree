export function patchStory(code, one) {
    code = one(code, 'localVideo(){', `
        async localAnnotate(id,fields){
            const index=this.localIndex(id),entry=this.#a[index];
            if(!entry)throw Error('这张回忆已不存在');
            const media={...entry.media,
                chapterId:String(fields.chapterId||'').slice(0,60),
                order:Math.max(0,Math.min(24,Number(fields.order)||0)),
                backText:String(fields.backText||'').slice(0,600)};
            if(Object.hasOwn(fields,'voice')){
                const voice=fields.voice;
                if(voice!==null&&(!(voice instanceof Blob)||!voice.type.startsWith('audio/')||voice.size>10485760))
                    throw Error('语音格式不支持或超过 10 MB');
                media.voice=voice;
            }
            await globalThis.__xmasMedia.persist('put',media);
            entry.media=media;globalThis.__xmasMedia.changed();
        }
        localBack(canvas){this.#t.setFocusFace(canvas);this.#e.sharpFace=true}
        localVideo(){`, 'story metadata methods');
    code = one(code, 'caption:old.media.caption};',
        'caption:old.media.caption,chapterId:old.media.chapterId,order:old.media.order,backText:old.media.backText,voice:old.media.voice};',
        'preserve story on replacement');
    code = one(code, "if(action==='video')return this.#o.localVideo();", `
        if(action==='video')return this.#o.localVideo();
        if(action==='back'){this.#o.localBack(payload.canvas);return}
        if(action==='front'){if(this.#n.focused>=0)await this.#o.focus(this.#n.focused);return}
        if(action==='intro'){
            this.#ee();this.#n.restartOpening();this.dataset.mode='tree';return;
        }
        if(action==='audioFocus'){this.#r.duck(payload.value);return}
    `, 'story renderer commands');
    code = one(code, "if(action==='remove')return this.#o.remove(item.layer);",
        "if(action==='annotate')return this.#o.localAnnotate(payload.id,payload.fields);if(action==='remove')return this.#o.remove(item.layer);",
        'story annotation command');
    code = one(code, 'get count(){return this.#N.length}', `
        restartOpening(){
            this.mode='tree';this.#r=+!this.#e;this.#x=this.#b=this.#_=+!!this.#e;
            this.#i=0;this.#o=this.#e?0:Tt;this.focused=-1;this.sharpFace=false;
        }
        localFlip(right,up,angle){return x(right,up,angle)}
        get count(){return this.#N.length}`, 'replayable gathering');
    code = one(code, 'this.#n.step(Math.min(t/1e3,.1))',
        'globalThis.__xmasStoryScene?.opening||this.#n.step(Math.min(t/1e3,.1))', 'opening gate');
    code = one(code, 'step(e){this.#t+=e,',
        'step(e){const story=globalThis.__xmasStoryScene;if(story)story.angle=f(story.angle,story.back?Math.PI:0,13,e);this.#t+=e,',
        'physical card flip animation');
    code = one(code, '...h(f.right,W.width*f.size)',
        '...h(t===this.focused?this.localFlip(f.right,f.up,globalThis.__xmasStoryScene?.angle||0):f.right,W.width*f.size)',
        'card flip transform');
    code = one(code, 'if (gl_FrontFacing) {', 'if (gl_FrontFacing || vMeta.z > 0.5) {', 'back-face texture');
    code = one(code, 'texture(uFocusFace, vUv).rgb',
        'texture(uFocusFace, gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y)).rgb', 'readable back-face text');
    code = one(code, 'this.#n.refresh(e,yt,(e,t,n)=>{',
        'this.#n.refresh(e,yt,(e,t,n)=>{if(globalThis.__xmasStoryScene?.back&&this.#a[this.#e.focused]?.layer===e)return;',
        'do not overwrite letter with video frames');
    code = one(code, 'this.dataset.focus=n;let r=',
        'this.dataset.focus=n;this.dispatchEvent(new CustomEvent(`xmas-card-focus`,{detail:t.localList().find(item=>item.index===e)||null}));let r=',
        'card focus notification');
    code = one(code, 'delete this.dataset.focus,this.#r.duck(!1)',
        'delete this.dataset.focus,this.dispatchEvent(new Event(`xmas-card-release`)),this.#r.duck(!1)', 'card release notification');
    code = one(code, 'if(this.#n.focused>=0){this.#ee();return}',
        'if(this.#n.focused>=0){if(this.dispatchEvent(new Event(`xmas-card-tap`,{cancelable:true})))this.#ee();return}',
        'tap to flip');
    code = one(code, '#Q(){this.#n.burst(),this.#r.sparkle()}',
        '#Q(){if(this.dispatchEvent(new Event(`xmas-local-star`,{cancelable:true}))){this.#n.burst();this.#r.sparkle()}}', 'star finale');
    code = one(code, 'draw(e){let t=this.#e,n=this.#_;', `
        localNight(frame){
            const gl=this.#e,u=this.#f.background;
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.#p,this.#m);
            gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.depthMask(false);
            gl.useProgram(this.#t.background);gl.bindVertexArray(null);
            gl.uniform1f(u.uAspect,this.#p/this.#m);gl.uniform1f(u.uTime,performance.now()/1000);
            gl.uniform1f(u.uIgnite,0);gl.uniform1f(u.uYaw,0);gl.uniform1f(u.uMorph,1);
            gl.uniform1f(u.uBurst,100);gl.uniform1f(u.uDim,0.85);gl.uniform1f(u.uPulse,0);
            gl.uniform2f(u.uBase,0.5,-2);gl.uniform2f(u.uStar,0.5,-2);gl.uniform4f(u.uPointer,0,0,0,0);
            gl.drawArrays(gl.TRIANGLES,0,3);
        }
        draw(e){
            if(globalThis.__xmasStoryScene?.opening){this.localNight(e);return}
            if(globalThis.__xmasStoryScene?.finaleReady)
                e.glow*=1.0+0.16*(0.5+0.5*Math.sin(e.time*1.7));
            let t=this.#e,n=this.#_;`, 'quiet night before opening');
    return code;
}

export function patchStoryRuntime(runtime, one) {
    runtime = one(runtime, "if (intro && matchMedia('(prefers-reduced-motion: no-preference)').matches)",
        "if (false && intro && matchMedia('(prefers-reduced-motion: no-preference)').matches)", 'replace upstream intro');
    runtime = one(runtime,
        "photos.map(async ({ id, kind, caption, added, blob }) => ({ id, kind: kind ?? 'photo', caption, added, blob: await encode(blob) }))",
        `photos.map(async ({id,kind,caption,added,blob,name,width,height,duration,chapterId,order,backText,voice}) => ({
            id,kind:kind??'photo',caption,added,name,width,height,duration,chapterId,order,backText,
            voice:voice?await encode(voice):null,blob:await encode(blob)
        }))`, 'export story card data');
    runtime = one(runtime, 'return { items, track: music ? await encode(music) : null, greeting,',
        'return { items, story:await globalThis.__xmasStory.pack(encode), track: music ? await encode(music) : null, greeting,',
        'export story settings');
    runtime = one(runtime,
        "gift.items.map(async (item) => ({ ...item, blob: await decode(item.blob) }))",
        "gift.items.map(async (item) => ({ ...item, blob: await decode(item.blob),voice:item.voice?await decode(item.voice):null }))",
        'import voice attachments');
    runtime = one(runtime, "const music = gift.track && (await decode(gift.track));",
        "const music = gift.track && (await decode(gift.track));const story=gift.story?{...gift.story,finaleVideo:gift.story.finaleVideo?await decode(gift.story.finaleVideo):null}:null;",
        'import story video');
    runtime = one(runtime, 'if (music) tx.objectStore(MUSIC).put(music, TRACK);',
        "if(story)tx.objectStore(MUSIC).put(story,'local-story');else tx.objectStore(MUSIC).delete('local-story');if (music) tx.objectStore(MUSIC).put(music, TRACK);",
        'persist imported story');
    runtime = one(runtime, 'if (!photos.length && !music && !greeting) return null;',
        'if (!photos.length && !music && !greeting && !globalThis.__xmasStory.hasContent()) return null;',
        'export text-only gift');
    return runtime;
}
