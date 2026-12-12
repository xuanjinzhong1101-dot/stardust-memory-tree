(() => {
    const story = globalThis.__xmasStory;
    const media = globalThis.__xmasMedia;
    const tree = document.querySelector('xmas-tree');
    const { node, button } = story;
    const dialog = node('dialog', 'story-editor');
    dialog.setAttribute('aria-labelledby', 'story-editor-heading');
    dialog.innerHTML = `
        <form class="story-settings-form">
            <header class="story-dialog-header"><h2 id="story-editor-heading">礼物设置</h2><span class="story-settings-close"></span></header>
            <div class="story-settings-body">
                <section><h3>专属开场</h3>
                    <label>对方的名字<input name="recipient" maxlength="30" autocomplete="off"></label>
                    <label>礼物标题<input name="title" maxlength="48" autocomplete="off"></label>
                    <label>开场的一句话<textarea name="openingLine" maxlength="160" rows="2"></textarea></label>
                </section>
                <section><h3>回忆章节</h3><div class="story-chapter-editor"></div><div class="story-chapter-add"></div><p class="story-form-meta">最多 8 组</p></section>
                <section><h3>树顶的礼物</h3>
                    <label>标题<input name="finaleTitle" maxlength="40" autocomplete="off"></label>
                    <label>最后的一封信<textarea name="letter" maxlength="4000" rows="7"></textarea></label>
                    <div class="story-finale-file"></div><p class="story-finale-file-name"></p>
                </section>
            </div>
            <footer class="story-settings-footer"><p role="status" class="story-settings-status"></p><span class="story-settings-save"></span></footer>
        </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const field = (name) => form.elements.namedItem(name);
    const status = dialog.querySelector('.story-settings-status');
    let chapters = [], finaleVideo = null, settingsBusy = false, pendingPreview = false;
    const uuid = () => `chapter-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    function disabled(value) {
        settingsBusy = value;
        dialog.querySelectorAll('input,textarea,button').forEach((element) => { element.disabled = value; });
    }
    function renderChapters() {
        const rows = dialog.querySelector('.story-chapter-editor');
        rows.replaceChildren();
        chapters.forEach((chapter, index) => {
            const row = node('div', 'story-chapter-row');
            const input = document.createElement('input');
            input.value = chapter.title;
            input.maxLength = 24;
            input.setAttribute('aria-label', `第 ${index + 1} 组名称`);
            input.addEventListener('input', () => { chapter.title = input.value; });
            const up = button('章节上移', 'arrow-up', () => {
                [chapters[index - 1], chapters[index]] = [chapters[index], chapters[index - 1]];
                renderChapters();
            }, true);
            const down = button('章节下移', 'arrow-down', () => {
                [chapters[index + 1], chapters[index]] = [chapters[index], chapters[index + 1]];
                renderChapters();
            }, true);
            up.disabled = index === 0;
            down.disabled = index === chapters.length - 1;
            row.append(input, up, down, button('移除章节', 'x', () => { chapters.splice(index, 1); renderChapters(); }, true));
            rows.append(row);
        });
        dialog.querySelector('[data-chapter-add]').disabled = chapters.length >= 8;
    }
    const add = button('添加章节', 'image-plus', () => {
        if (chapters.length >= 8) return;
        chapters.push({ id: uuid(), title: '' });
        renderChapters();
        dialog.querySelector('.story-chapter-row:last-child input').focus();
    });
    add.dataset.chapterAdd = '';
    dialog.querySelector('.story-chapter-add').append(add);
    dialog.querySelector('.story-settings-close').append(button('关闭礼物设置', 'x', () => dialog.close(), true));
    const save = button('保存礼物设置', 'check', null);
    save.type = 'submit';
    const preview = button('保存并预览', 'eye', () => { pendingPreview = true; form.requestSubmit(); });
    dialog.querySelector('.story-settings-save').append(save, preview);
    const finaleInput = document.createElement('input');
    finaleInput.type = 'file';
    finaleInput.accept = 'video/*';
    finaleInput.hidden = true;
    finaleInput.setAttribute('aria-label', '上传压轴视频');
    dialog.append(finaleInput);
    dialog.querySelector('.story-finale-file').append(
        button('添加压轴视频', 'video', () => finaleInput.click()),
        button('移除压轴视频', 'trash-2', () => { finaleVideo = null; showFinale(); }, true),
    );
    function showFinale() {
        dialog.querySelector('.story-finale-file-name').textContent = finaleVideo
            ? `已选择视频 · ${(finaleVideo.size / 1048576).toFixed(1)} MB` : '未选择视频';
        dialog.querySelector('.story-finale-file .media-icon-button').disabled = !finaleVideo;
    }
    finaleInput.addEventListener('change', async () => {
        const file = finaleInput.files[0];
        finaleInput.value = '';
        if (!file) return;
        disabled(true);
        try {
            if (!file.type.startsWith('video/') || file.size > 80 * 1048576) throw Error('请选择 80 MB 以内的视频');
            await media.inspectVideo(file);
            finaleVideo = file;
            status.textContent = '视频已就绪';
        } catch (error) { status.textContent = media.errorText(error); }
        finally { disabled(false); showFinale(); renderChapters(); }
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (settingsBusy) return;
        if (chapters.some((chapter) => !chapter.title.trim())) {
            status.textContent = '请填写章节名称，或移除空章节';
            pendingPreview = false;
            return;
        }
        disabled(true);
        try {
            await story.save({
                recipient: field('recipient').value, title: field('title').value,
                openingLine: field('openingLine').value, chapters,
                finaleTitle: field('finaleTitle').value, letter: field('letter').value, finaleVideo,
            });
            status.textContent = '设置已保存';
            if (pendingPreview) { dialog.close(); await story.enterView(); }
        } catch (error) { status.textContent = media.errorText(error); }
        finally { pendingPreview = false; disabled(false); renderChapters(); showFinale(); }
    });
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('cancel', (event) => { if (settingsBusy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
        if (!story.view) void media.request('pause', { value: false });
    });
    globalThis.__xmasStoryEditor = {
        busy: () => settingsBusy,
        async open() {
            await story.ready;
            if (story.view) return;
            const config = story.config;
            for (const name of ['recipient', 'title', 'openingLine', 'finaleTitle', 'letter']) field(name).value = config[name] || '';
            chapters = config.chapters.map((chapter) => ({ ...chapter }));
            finaleVideo = config.finaleVideo;
            status.textContent = '';
            showFinale();
            renderChapters();
            dialog.showModal();
            await media.request('release');
            await media.request('pause', { value: true });
        },
    };

    // Per-card notes are saved with the media record, so replacement keeps the story.
    const album = document.querySelector('.media-album');
    const editor = node('form', 'story-card-editor');
    editor.innerHTML = `
        <div class="story-card-fields"><label>所属章节<select name="chapterId" aria-label="所属章节"></select></label>
            <label>组内顺序<input name="order" aria-label="组内顺序" type="number" min="0" max="24" step="1"></label></div>
        <label>写在背面的话<textarea name="backText" aria-label="写在背面的话" maxlength="600" rows="3"></textarea></label>
        <div class="story-voice-actions"></div><div class="story-voice-preview"></div>
        <div class="story-note-save"></div><p role="status" class="story-note-status"></p>`;
    album.querySelector('.media-details').append(editor);
    const chapterSelect = editor.elements.namedItem('chapterId');
    const order = editor.elements.namedItem('order');
    const backText = editor.elements.namedItem('backText');
    const noteStatus = editor.querySelector('.story-note-status');
    let selected = null, pendingVoice = null, noteBusy = false, voicePreviewUrl, recording, pendingMic = false, micGeneration = 0;
    const voiceFile = document.createElement('input');
    voiceFile.type = 'file';
    voiceFile.accept = 'audio/*';
    voiceFile.hidden = true;
    voiceFile.setAttribute('aria-label', '上传卡片语音');
    editor.append(voiceFile);
    const uploadVoice = button('添加语音', 'upload', () => voiceFile.click());
    const recordVoice = button('录一段话', 'mic', () => void startRecording());
    const stopRecordingButton = button('停止录音', 'square', () => finishRecording(false));
    stopRecordingButton.hidden = true;
    const removeVoice = button('移除语音', 'trash-2', () => { pendingVoice = null; renderVoice(); }, true);
    editor.querySelector('.story-voice-actions').append(uploadVoice, recordVoice, stopRecordingButton, removeVoice);
    const noteSave = button('保存回忆', 'check', null);
    noteSave.type = 'submit';
    editor.querySelector('.story-note-save').append(noteSave);

    function chaptersForCard() {
        chapterSelect.replaceChildren(new Option('未分组', ''));
        for (const chapter of story.config.chapters) chapterSelect.add(new Option(chapter.title, chapter.id));
        chapterSelect.value = selected?.chapterId || '';
        if (chapterSelect.selectedIndex < 0) chapterSelect.value = '';
    }
    function renderVoice() {
        const preview = editor.querySelector('.story-voice-preview');
        const old = preview.querySelector('audio');
        if (old) { old.pause(); old.removeAttribute('src'); old.load(); }
        preview.replaceChildren();
        if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
        voicePreviewUrl = null;
        if (pendingVoice) {
            const audio = document.createElement('audio');
            audio.controls = true;
            voicePreviewUrl = URL.createObjectURL(pendingVoice);
            audio.src = voicePreviewUrl;
            audio.setAttribute('aria-label', '卡片语音预览');
            preview.append(audio);
        }
        removeVoice.disabled = !pendingVoice;
    }
    async function checkAudio(blob) {
        if (!blob.type.startsWith('audio/') || blob.size > 10 * 1048576) throw Error('请选择 10 MB 以内的音频');
        const url = URL.createObjectURL(blob);
        const audio = new Audio();
        try {
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => end(Error('音频读取超时')), 8000);
                const end = (error) => {
                    clearTimeout(timeout); audio.onloadedmetadata = audio.onerror = null;
                    if (error) reject(error); else resolve();
                };
                audio.onloadedmetadata = () => end();
                audio.onerror = () => end(Error('此音频无法播放，请换成 MP3、WAV 或 WebM'));
                audio.src = url;
            });
            if (Number.isFinite(audio.duration) && audio.duration > 90) throw Error('语音请控制在 90 秒以内');
        } finally { audio.removeAttribute('src'); audio.load(); URL.revokeObjectURL(url); }
    }
    voiceFile.addEventListener('change', async () => {
        const file = voiceFile.files[0];
        const id = selected?.id;
        voiceFile.value = '';
        if (!file) return;
        try {
            await checkAudio(file);
            if (selected?.id !== id) return;
            pendingVoice = file;
            renderVoice();
            noteStatus.textContent = '语音已就绪';
        } catch (error) { noteStatus.textContent = media.errorText(error); }
    });
    function recordingUi(active) {
        for (const control of editor.querySelectorAll('input,textarea,select,button')) control.disabled = active;
        stopRecordingButton.hidden = !active;
        stopRecordingButton.disabled = false;
        recordVoice.hidden = active;
        album.querySelectorAll('.media-tile').forEach((tile) => { tile.disabled = active; });
    }
    async function startRecording() {
        if (recording || pendingMic || !selected) return;
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            noteStatus.textContent = '此浏览器不能录音，可以导入已有语音';
            return;
        }
        const generation = ++micGeneration;
        const id = selected.id;
        pendingMic = true;
        let acquired;
        recordingUi(true);
        noteStatus.textContent = '等待麦克风授权…';
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            acquired = stream;
            if (generation !== micGeneration || !album.open || selected?.id !== id) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((mime) => MediaRecorder.isTypeSupported(mime));
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            const session = { recorder, stream, chunks: [], cancel: false, id };
            recording = session;
            recorder.ondataavailable = (event) => { if (event.data.size) session.chunks.push(event.data); };
            recorder.onstop = () => {
                clearTimeout(session.timeout);
                stream.getTracks().forEach((track) => track.stop());
                const blob = new Blob(session.chunks, { type: recorder.mimeType || 'audio/webm' });
                recording = null;
                recordingUi(false);
                if (!session.cancel && selected?.id === id && blob.size) {
                    pendingVoice = blob;
                    renderVoice();
                    noteStatus.textContent = '录音已就绪';
                }
            };
            recorder.onerror = () => { session.cancel = true; finishRecording(true); noteStatus.textContent = '录音中断，可以重试或导入音频'; };
            recorder.start(500);
            noteStatus.textContent = '正在录音…';
            session.timeout = setTimeout(() => finishRecording(false), 90000);
        } catch (error) {
            acquired?.getTracks().forEach((track) => track.stop());
            noteStatus.textContent = error.name === 'NotAllowedError' ? '麦克风未获授权，可以导入已有语音' : '麦克风无法启动，可以导入已有语音';
            recordingUi(false);
        } finally { pendingMic = false; if (!recording) recordingUi(false); }
    }
    function finishRecording(cancel) {
        micGeneration++;
        pendingMic = false;
        if (recording) {
            recording.cancel ||= cancel;
            if (recording.recorder.state !== 'inactive') recording.recorder.stop();
            recording.stream.getTracks().forEach((track) => track.stop());
        } else recordingUi(false);
    }
    album.addEventListener('xmas-album-selection', (event) => {
        finishRecording(true);
        selected = event.detail;
        pendingVoice = selected?.voice || null;
        noteStatus.textContent = '';
        backText.value = selected?.backText || '';
        order.value = String(selected?.order || 0);
        chaptersForCard();
        renderVoice();
    });
    tree.addEventListener('xmas-story-change', chaptersForCard);
    album.addEventListener('close', () => {
        finishRecording(true);
        editor.querySelector('audio')?.pause();
    });
    addEventListener('pagehide', () => finishRecording(true));
    editor.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!selected || noteBusy || recording || pendingMic) return;
        noteBusy = true;
        noteSave.disabled = true;
        const id = selected.id;
        try {
            await media.request('annotate', { id, fields: {
                chapterId: chapterSelect.value, order: Number(order.value),
                backText: backText.value, voice: pendingVoice,
            } });
            await media.refreshAlbum();
            noteStatus.textContent = '回忆已保存';
        } catch (error) { noteStatus.textContent = media.errorText(error); }
        finally { noteBusy = false; noteSave.disabled = false; }
    });
})();
