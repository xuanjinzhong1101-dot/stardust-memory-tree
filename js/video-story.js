(() => {
    const tree = document.querySelector('xmas-tree');
    const media = globalThis.__xmasMedia;
    const scene = globalThis.__xmasStoryScene;
    const embedded = Boolean(document.getElementById('xmas-gift'));
    let view = embedded || new URLSearchParams(location.search).get('view') === 'gift';
    let config = { recipient: '', title: '', openingLine: '', chapters: [], finaleTitle: '', letter: '', finaleVideo: null };
    let items = [], current = null, viewed = new Set(), focusedTimer, flipTimer, progressTimer;
    let configReady;
    const ready = new Promise((resolve) => { configReady = resolve; });
    const originalTitle = tree.querySelector('h1').innerHTML;
    const memoryKey = 'local-story';
    let voice, voiceUrl, heldVideo, frontToken = 0;

    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }
    function icon(name) {
        const element = node('span', 'media-icon');
        element.setAttribute('aria-hidden', 'true');
        element.innerHTML = globalThis.__xmasMediaIcons[name] || globalThis.__xmasMediaIcons.play;
        return element;
    }
    function button(label, glyph, handler, onlyIcon = false) {
        const element = node('button', `media-button${onlyIcon ? ' media-icon-button' : ''}`);
        element.type = 'button';
        element.title = label;
        element.setAttribute('aria-label', label);
        element.append(icon(glyph));
        if (!onlyIcon) element.append(document.createTextNode(label));
        if (handler) element.addEventListener('click', handler);
        return element;
    }
    const notify = (text) => {
        const target = tree.querySelector('[data-toast]');
        target.textContent = text;
        tree.dataset.notice = '';
        setTimeout(() => delete tree.dataset.notice, 3500);
    };
    async function setting(action, value) {
        const db = await media.openDatabase();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction('music', action === 'read' ? 'readonly' : 'readwrite');
                const request = action === 'read' ? tx.objectStore('music').get(memoryKey)
                    : tx.objectStore('music').put(value, memoryKey);
                let result;
                request.onsuccess = () => { result = request.result; };
                tx.oncomplete = () => resolve(result);
                tx.onabort = tx.onerror = () => reject(tx.error || Error('礼物设置无法保存'));
            });
        } finally { db.close(); }
    }
    const groups = () => {
        const definitions = [...config.chapters, { id: '', title: '回忆' }];
        const known = new Set(config.chapters.map((chapter) => chapter.id));
        return definitions.map((chapter) => ({
            ...chapter,
            items: items.filter((item) => (known.has(item.chapterId) ? item.chapterId : '') === chapter.id)
                .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || a.added - b.added),
        })).filter((chapter) => chapter.items.length);
    };
    const currentGroup = () => groups().find((chapter) => chapter.items.some((item) => item.id === current?.id));
    const hasFinale = () => Boolean(config.letter.trim() || config.finaleVideo);
    const finished = () => groups().every((chapter) => chapter.items.every((item) => viewed.has(item.id)));
    function stopVoice() {
        if (voice) {
            voice.pause();
            voice.removeAttribute('src');
            voice.load();
            voice = null;
        }
        if (voiceUrl) URL.revokeObjectURL(voiceUrl);
        voiceUrl = null;
        void media.request('audioFocus', { value: false }).catch(() => {});
    }
    function resetCard() {
        clearTimeout(focusedTimer);
        clearTimeout(flipTimer);
        frontToken++;
        stopVoice();
        scene.back = false;
        scene.angle = 0;
        heldVideo = null;
    }
    function syncTitle() {
        const heading = tree.querySelector('h1');
        heading.classList.toggle('story-custom-title', Boolean(config.title));
        if (config.title) heading.textContent = config.title;
        else heading.innerHTML = originalTitle;
        tree.dataset.title = config.title || 'Merry Christmas';
        document.title = config.title || '星光回忆树 · Stardust Memory Tree';
    }

    const author = node('div', 'story-author-controls');
    author.append(node('span', 'story-mode-label', '制作'));
    author.append(button('礼物设置', 'settings-2', () => globalThis.__xmasStoryEditor?.open()));
    author.append(button('预览礼物', 'eye', () => void enterView()));
    document.body.append(author);
    const exit = button('返回制作', 'corner-down-left', () => void leaveView(), true);
    exit.classList.add('story-exit');
    document.body.append(exit);

    const opening = node('section', 'story-opening');
    opening.setAttribute('aria-label', '专属开场');
    const openingName = node('p', 'story-opening-name');
    const openingTitle = node('h2');
    const openingLine = node('p', 'story-opening-line');
    const begin = button('打开这份回忆', 'sparkles', () => {
        scene.opening = false;
        opening.hidden = true;
        tree.removeAttribute('data-story-opening');
        updateChrome();
    });
    opening.append(openingName, openingTitle, openingLine, begin);
    document.body.append(opening);

    const chapterRail = node('nav', 'story-chapters');
    chapterRail.setAttribute('aria-label', '回忆章节');
    document.body.append(chapterRail);
    const finaleButton = button('树顶的礼物', 'sparkles', () => void openFinale());
    finaleButton.classList.add('story-finale-button');
    document.body.append(finaleButton);
    const cardControls = node('div', 'story-card-controls');
    cardControls.setAttribute('role', 'group');
    cardControls.setAttribute('aria-label', '翻看回忆');
    const cardLabel = node('span', 'story-card-label');
    const previous = button('上一张回忆', 'chevron-left', () => void navigate(-1), true);
    const next = button('下一张回忆', 'chevron-right', () => void navigate(1), true);
    const flip = button('翻到背面', 'replace', () => void turnCard());
    const playVoice = button('播放语音', 'volume-2', () => {
        if (voice && !voice.paused) voice.pause();
        else void startVoice();
    }, true);
    cardControls.append(previous, cardLabel, flip, playVoice, next);
    document.body.append(cardControls);

    function updateChrome() {
        document.body.classList.toggle('story-view', view);
        document.body.classList.toggle('story-readonly', embedded);
        author.hidden = view;
        exit.hidden = !view || embedded;
        opening.hidden = !scene.opening;
        tree.toggleAttribute('data-story-opening', scene.opening);
        chapterRail.hidden = !view || scene.opening;
        finaleButton.hidden = !hasFinale() || scene.opening;
        cardControls.hidden = !current || scene.opening;
        const group = currentGroup();
        const index = group?.items.findIndex((item) => item.id === current?.id) ?? -1;
        cardLabel.textContent = group ? `${group.title} · ${index + 1} / ${group.items.length}` : '';
        previous.disabled = !group || index <= 0;
        next.disabled = !group || index >= group.items.length - 1;
        flip.disabled = !current?.backText && !current?.voice;
        flip.setAttribute('aria-label', scene.back ? '翻回正面' : '翻到背面');
        flip.lastChild.textContent = scene.back ? '翻回正面' : '翻到背面';
        playVoice.hidden = !current?.voice || !scene.back;
        scene.finaleReady = hasFinale() && (!view || finished());
        finaleButton.classList.toggle('story-finale-ready', scene.finaleReady);
        finaleButton.setAttribute('aria-label', scene.finaleReady ? '打开树顶的礼物' : '树顶的礼物尚未点亮');
        document.body.classList.toggle('story-card-focused', Boolean(current));
        chapterRail.replaceChildren();
        for (const chapter of groups()) {
            const complete = chapter.items.every((item) => viewed.has(item.id));
            const control = node('button', `story-chapter${complete ? ' is-complete' : ''}`);
            control.type = 'button';
            control.textContent = chapter.title;
            control.setAttribute('aria-label', `打开章节 ${chapter.title}${complete ? '，已看完' : ''}`);
            if (group?.id === chapter.id) control.setAttribute('aria-current', 'true');
            control.addEventListener('click', () => void media.request('focus', { id: chapter.items[0].id }));
            chapterRail.append(control);
        }
        if (groups().length) chapterRail.append(node('span', 'story-progress',
            `${groups().filter((chapter) => chapter.items.every((item) => viewed.has(item.id))).length} / ${groups().length} 组已点亮`));
    }

    async function loadItems() {
        items = await media.request('list');
        if (current) current = items.find((item) => item.id === current.id) || null;
        updateChrome();
    }
    async function enterView() {
        await ready;
        view = true;
        current = null;
        viewed = new Set();
        resetCard();
        scene.opening = true;
        openingName.textContent = config.recipient ? `给 ${config.recipient}` : '给你';
        openingTitle.textContent = config.title || '一份写给你的回忆';
        openingLine.textContent = config.openingLine;
        openingLine.hidden = !config.openingLine;
        updateChrome();
        await media.request('pause', { value: false });
        await media.request('intro');
        begin.focus({ preventScroll: true });
    }
    async function leaveView() {
        view = false;
        scene.opening = false;
        resetCard();
        await media.request('pause', { value: false });
        await media.request('release');
        current = null;
        updateChrome();
    }
    async function navigate(direction) {
        const group = currentGroup();
        if (!group) return;
        const index = group.items.findIndex((item) => item.id === current.id) + direction;
        if (group.items[index]) await media.request('focus', { id: group.items[index].id });
    }
    function backCanvas(item) {
        const canvas = document.createElement('canvas');
        canvas.width = 768;
        canvas.height = 960;
        const context = canvas.getContext('2d');
        context.fillStyle = '#f2e9df';
        context.fillRect(0, 0, 768, 960);
        context.strokeStyle = '#cebdaf';
        context.strokeRect(36, 36, 696, 888);
        context.fillStyle = '#8c7469';
        context.font = '22px "Oct Han", sans-serif';
        context.fillText('写在回忆背面', 74, 100);
        const text = item.backText || '';
        let size = text.length > 260 ? 25 : text.length > 120 ? 30 : 38;
        context.fillStyle = '#514048';
        let lines;
        do {
            context.font = `${size}px "Long Cang", "Oct Han", serif`;
            lines = [];
            for (const paragraph of text.split('\n')) {
                let line = '';
                for (const character of paragraph) {
                    if (context.measureText(line + character).width > 610) {
                        lines.push(line);
                        line = '';
                    }
                    line += character;
                }
                lines.push(line);
            }
            if (lines.length * size * 1.6 <= 650 || size <= 17) break;
            size--;
        } while (size > 16);
        const lineHeight = size * 1.6;
        let y = Math.max(155, (960 - lines.length * lineHeight) / 2);
        for (const line of lines) {
            context.fillText(line, 78, y);
            y += lineHeight;
        }
        if (item.voice) {
            context.font = '21px "Oct Han", sans-serif';
            context.fillStyle = '#927c73';
            context.fillText('还有一段声音，留给你', 78, 870);
        }
        return canvas;
    }
    async function turnCard() {
        if (!current || (!current.backText && !current.voice)) return;
        const item = current;
        const token = ++frontToken;
        scene.back = !scene.back;
        if (scene.back) {
            heldVideo = await media.request('video');
            if (token !== frontToken || current?.id !== item.id) return;
            heldVideo?.pause();
            if (item.voice) void startVoice();
        } else stopVoice();
        updateChrome();
        clearTimeout(flipTimer);
        flipTimer = setTimeout(async () => {
            if (token !== frontToken || current?.id !== item.id) return;
            try {
                if (scene.back) {
                    await document.fonts.load('30px "Long Cang"', item.backText || '').catch(() => []);
                    if (token !== frontToken || current?.id !== item.id || !scene.back) return;
                    await media.request('back', { canvas: backCanvas(item) });
                } else await media.request('front');
            } catch (error) { notify(media.errorText(error)); }
        }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170);
    }
    async function startVoice() {
        if (!current?.voice) return;
        if (!voice) {
            voiceUrl = URL.createObjectURL(current.voice);
            voice = new Audio(voiceUrl);
            voice.addEventListener('ended', () => void media.request('audioFocus', { value: false }));
        }
        try {
            await voice.play();
            await media.request('audioFocus', { value: true });
        } catch { notify('可点语音按钮播放这段声音'); }
    }

    const finale = node('dialog', 'story-finale');
    finale.setAttribute('aria-labelledby', 'story-finale-title');
    const finaleHeading = node('h2', '', '最后，想对你说');
    finaleHeading.id = 'story-finale-title';
    const finaleContent = node('div', 'story-finale-content');
    const finaleClose = button('收好这份礼物', 'check', () => finale.close());
    finale.append(finaleHeading, finaleContent, finaleClose);
    document.body.append(finale);
    let finaleUrl, finaleVideo;
    async function openFinale(force = false) {
        if (!hasFinale()) return;
        if (view && !finished() && !force) return notify('再看完几段回忆，树顶的星星就会亮起');
        resetCard();
        await media.request('release');
        await media.request('pause', { value: true });
        finaleHeading.textContent = config.finaleTitle || '最后，想对你说';
        finaleContent.replaceChildren();
        if (config.letter.trim()) finaleContent.append(node('p', 'story-letter', config.letter));
        if (config.finaleVideo) {
            finaleVideo = document.createElement('video');
            finaleVideo.controls = finaleVideo.playsInline = true;
            finaleVideo.setAttribute('aria-label', '压轴视频');
            finaleUrl = URL.createObjectURL(config.finaleVideo);
            finaleVideo.src = finaleUrl;
            finaleContent.append(finaleVideo);
        }
        finale.showModal();
        if (finaleVideo) void finaleVideo.play().catch(() => {});
    }
    finale.addEventListener('keydown', (event) => event.stopPropagation());
    finale.addEventListener('close', () => {
        finaleVideo?.pause();
        if (finaleVideo) { finaleVideo.removeAttribute('src'); finaleVideo.load(); }
        finaleVideo = null;
        if (finaleUrl) URL.revokeObjectURL(finaleUrl);
        finaleUrl = null;
        void media.request('pause', { value: false });
    });

    tree.addEventListener('xmas-card-focus', (event) => {
        const pausedForViewing = document.hidden;
        resetCard();
        current = event.detail;
        updateChrome();
        if (!current) return;
        const id = current.id;
        focusedTimer = setTimeout(() => {
            if (current?.id !== id || document.hidden || pausedForViewing) return;
            viewed.add(id);
            updateChrome();
        }, 1100);
    });
    tree.addEventListener('xmas-card-release', () => {
        resetCard();
        current = null;
        updateChrome();
    });
    tree.addEventListener('xmas-card-tap', (event) => {
        if (!current || (!current.backText && !current.voice)) return;
        event.preventDefault();
        void turnCard();
    });
    tree.addEventListener('xmas-local-star', (event) => {
        if (!hasFinale()) return;
        event.preventDefault();
        void openFinale();
    });
    tree.addEventListener('xmas-media-change', () => {
        clearTimeout(progressTimer);
        progressTimer = setTimeout(() => void loadItems(), 80);
    });
    addEventListener('keydown', (event) => {
        if (!current || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
            || event.target instanceof HTMLSelectElement || document.querySelector('dialog[open]')) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.stopImmediatePropagation();
            void navigate(event.key === 'ArrowLeft' ? -1 : 1);
        }
    }, { capture: true });
    addEventListener('pagehide', stopVoice);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopVoice(); });

    globalThis.__xmasStory = {
        ready, node, icon, button, setting, notify,
        get config() { return config; },
        get view() { return view; },
        get embedded() { return embedded; },
        get title() { return config.title || 'Merry Christmas'; },
        async save(value) {
            if (view) throw Error('请返回制作模式后编辑');
            const next = {
                recipient: String(value.recipient || '').trim().slice(0, 30),
                title: String(value.title || '').trim().slice(0, 48),
                openingLine: String(value.openingLine || '').trim().slice(0, 160),
                chapters: (value.chapters || []).slice(0, 8).map((chapter) => ({
                    id: String(chapter.id).slice(0, 60), title: String(chapter.title).trim().slice(0, 24),
                })).filter((chapter) => chapter.id && chapter.title),
                finaleTitle: String(value.finaleTitle || '').trim().slice(0, 40),
                letter: String(value.letter || '').trim().slice(0, 4000),
                finaleVideo: value.finaleVideo || null,
            };
            await setting('write', next);
            config = next;
            syncTitle();
            updateChrome();
            tree.dispatchEvent(new Event('xmas-story-change'));
        },
        enterView, leaveView, openFinale,
        hasContent: () => Boolean(config.title || config.openingLine || hasFinale()),
        async pack(encode) {
            await ready;
            return { ...config, finaleVideo: config.finaleVideo ? await encode(config.finaleVideo) : null };
        },
    };
    scene.opening = view;
    updateChrome();
    void (async () => {
        await globalThis.__xmasGiftReady;
        const saved = await setting('read').catch(() => null);
        if (saved) config = { ...config, ...saved };
        configReady();
        syncTitle();
        await loadItems();
        if (view) await enterView();
    })().catch((error) => { configReady(); notify(media.errorText(error)); });
})();
