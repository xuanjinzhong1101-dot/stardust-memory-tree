(() => {
    const tree = document.querySelector('xmas-tree');
    const icons = globalThis.__xmasMediaIcons;
    let bridge;
    let connectResolve;
    const connected = new Promise((resolve) => { connectResolve = resolve; });
    const request = async (action, payload) => {
        if (globalThis.__xmasStory?.view && ['add', 'remove', 'replace', 'caption', 'annotate'].includes(action)) {
            throw Error('请返回制作模式后编辑');
        }
        if (!bridge) {
            let timer;
            try {
                await Promise.race([connected, new Promise((_, reject) => {
                    timer = setTimeout(() => reject(Error('场景尚未启动，请关闭相册后刷新重试')), 20000);
                })]);
            } finally { clearTimeout(timer); }
        }
        return bridge.request(action, payload);
    };
    const errorText = (error) => error?.name === 'QuotaExceededError'
        ? '本机存储空间不足，原来的内容未更改' : error?.message || '操作失败，请重试';
    let toastTimer;
    function toast(text) {
        const element = tree.querySelector('[data-toast]');
        if (!element) return;
        element.textContent = text;
        tree.dataset.notice = '';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => delete tree.dataset.notice, 4000);
    }
    const icon = (name) => {
        const element = document.createElement('span');
        element.className = 'media-icon';
        element.innerHTML = icons[name] || icons.play;
        element.setAttribute('aria-hidden', 'true');
        return element;
    };
    function command(label, name, handler, iconOnly = false) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `media-button${iconOnly ? ' media-icon-button' : ''}`;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.append(icon(name));
        if (!iconOnly) button.append(document.createTextNode(label));
        if (handler) button.addEventListener('click', handler);
        return button;
    }

    function openDatabase() {
        return new Promise((resolve, reject) => {
            const open = indexedDB.open('xmas-tree', 2);
            open.onupgradeneeded = () => {
                const db = open.result;
                if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
                if (!db.objectStoreNames.contains('music')) db.createObjectStore('music');
            };
            open.onsuccess = () => resolve(open.result);
            open.onerror = () => reject(open.error);
            open.onblocked = () => reject(Error('相册正被其他页面使用，请关闭旧页面后重试'));
        });
    }
    async function persist(action, value) {
        const db = await openDatabase();
        try {
            await new Promise((resolve, reject) => {
                const tx = db.transaction('photos', 'readwrite');
                const store = tx.objectStore('photos');
                if (action === 'delete') store.delete(value);
                else store.put(value);
                tx.oncomplete = resolve;
                tx.onabort = () => reject(tx.error || Error('相册写入中断，原内容未更改'));
                tx.onerror = () => reject(tx.error || Error('相册无法写入'));
            });
        } finally { db.close(); }
    }

    function blobFromCanvas(canvas) {
        return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob)
            : reject(Error('无法生成预览图')), 'image/jpeg', 0.86));
    }
    async function posterFrom(source, width, height) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 480 / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        return blobFromCanvas(canvas);
    }
    async function videoInfo(blob) {
        const url = URL.createObjectURL(blob);
        const video = document.createElement('video');
        video.muted = video.playsInline = true;
        video.preload = 'auto';
        try {
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => finish(Error('视频读取超时，请换一段较短的 MP4')), 12000);
                const finish = (error) => {
                    clearTimeout(timeout);
                    video.onloadeddata = video.onerror = null;
                    if (error) reject(error);
                    else resolve();
                };
                video.onloadeddata = () => finish();
                video.onerror = () => finish(Error('浏览器无法播放此视频，请使用 H.264 MP4 或 WebM'));
                video.src = url;
            });
            if (!Number.isFinite(video.duration) || !video.videoWidth) throw Error('视频文件无效');
            if (video.duration > 90) throw Error('视频请控制在 90 秒以内');
            return {
                duration: video.duration, width: video.videoWidth, height: video.videoHeight,
                poster: await posterFrom(video, video.videoWidth, video.videoHeight),
            };
        } finally {
            video.pause();
            video.removeAttribute('src');
            video.load();
            URL.revokeObjectURL(url);
        }
    }
    async function prepare(file, encode) {
        if (!/^(image|video)\//.test(file.type)) throw Error('请选择照片或短视频');
        if (file.size > 80 * 1024 * 1024) throw Error('单个文件不能超过 80 MB');
        if (!file.size) throw Error('文件是空的');
        const info = file.type.startsWith('video/') ? await videoInfo(file) : {};
        const item = await encode(file);
        if (item.kind === 'photo') {
            const bitmap = await createImageBitmap(item.blob);
            try {
                info.poster = await posterFrom(bitmap, bitmap.width, bitmap.height);
                info.width = bitmap.width;
                info.height = bitmap.height;
            } finally { bitmap.close(); }
        }
        return { ...item, ...info, name: file.name };
    }

    const dialog = document.createElement('dialog');
    dialog.className = 'media-album';
    dialog.setAttribute('aria-labelledby', 'media-album-title');
    dialog.innerHTML = `
        <header class="media-header"><div><h2 id="media-album-title">回忆相册</h2><p id="media-count">0 / 24 项</p></div><div class="media-header-actions"></div></header>
        <div class="media-body">
            <section class="media-library" aria-label="相册列表">
                <div class="media-filters" role="tablist" aria-label="媒体类型"></div>
                <div class="media-grid"></div>
                <div class="media-empty" hidden>还没有照片或短视频</div>
            </section>
            <section class="media-detail" aria-label="媒体预览">
                <div class="media-preview"></div>
                <div class="media-details" hidden>
                    <div class="media-file-meta"><strong id="media-name"></strong><span id="media-meta"></span></div>
                    <form class="media-caption-form"><label for="media-caption">照片下面的字</label><div class="media-caption-row"><input id="media-caption" maxlength="20" autocomplete="off"><span class="media-caption-save"></span></div></form>
                    <div class="media-detail-actions"></div>
                </div>
            </section>
        </div>
        <footer class="media-footer"><p role="status" id="media-status"></p><span>仅保存在当前浏览器</span></footer>`;
    document.body.appendChild(dialog);
    const $ = (selector) => dialog.querySelector(selector);
    const grid = $('.media-grid');
    const preview = $('.media-preview');
    const caption = $('#media-caption');
    const message = $('#media-status');
    const filters = $('.media-filters');
    let items = [], selectedId = null, filter = 'all', busy = false;
    let pendingSelection = null;
    let selectedVideo;
    const urls = new Set();
    const previewUrls = new Set();
    const objectUrl = (blob, pool) => {
        const url = URL.createObjectURL(blob);
        pool.add(url);
        return url;
    };
    const revoke = (pool) => { for (const url of pool) URL.revokeObjectURL(url); pool.clear(); };
    function clearPreview() {
        selectedVideo?.pause();
        if (selectedVideo) {
            selectedVideo.removeAttribute('src');
            selectedVideo.load();
            selectedVideo = null;
        }
        preview.replaceChildren();
        revoke(previewUrls);
    }
    const nameOf = (item) => item.name || `${item.kind === 'video' ? '短视频' : '照片'} ${String(items.indexOf(item) + 1).padStart(2, '0')}`;
    const duration = (seconds) => Number.isFinite(seconds)
        ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : 'LIVE';
    function status(text, error = false) {
        message.textContent = text;
        message.classList.toggle('media-error', error);
    }
    function setBusy(value) {
        busy = value;
        dialog.setAttribute('aria-busy', String(value));
        dialog.querySelectorAll('button:not([data-close]),input,select').forEach((element) => { element.disabled = value; });
    }
    async function mutate(work) {
        if (busy) return;
        setBusy(true);
        try {
            await work();
            await refresh();
        } catch (error) { status(errorText(error), true); }
        finally { setBusy(false); }
    }

    const addInput = document.createElement('input');
    addInput.type = 'file';
    addInput.accept = 'image/*,video/*';
    addInput.multiple = true;
    addInput.hidden = true;
    addInput.setAttribute('aria-label', '添加照片或短视频');
    const replaceInput = addInput.cloneNode();
    replaceInput.multiple = false;
    replaceInput.setAttribute('aria-label', '替换照片或短视频');
    dialog.append(addInput, replaceInput);
    addInput.addEventListener('change', () => {
        const files = [...addInput.files];
        addInput.value = '';
        if (!files.length) return;
        void mutate(async () => {
            status('正在导入…');
            const result = await request('add', { files });
            status([result.added ? `已添加 ${result.added} 项` : '', ...result.errors].filter(Boolean).join('；'), !result.added);
        });
    });
    replaceInput.addEventListener('change', () => {
        const file = replaceInput.files[0];
        replaceInput.value = '';
        const id = selectedId;
        if (!file || !id) return;
        void mutate(async () => {
            status('正在替换…');
            await request('replace', { id, file });
            status('已替换，文字和位置已保留');
        });
    });
    $('.media-header-actions').append(
        command('添加', 'image-plus', () => addInput.click()),
        command('关闭相册', 'x', () => dialog.close(), true),
    );
    $('.media-header-actions').lastChild.dataset.close = '';

    for (const [value, label] of [['all', '全部'], ['photo', '照片'], ['video', 'LIVE 视频']]) {
        const tab = command(label, '', () => {
            filter = value;
            const visible = items.filter((item) => filter === 'all' || item.kind === filter);
            if (!visible.some((item) => item.id === selectedId)) selectedId = visible[0]?.id || null;
            renderGrid();
            renderSelected();
        });
        tab.querySelector('.media-icon').remove();
        tab.setAttribute('role', 'tab');
        tab.dataset.filter = value;
        filters.append(tab);
    }
    filters.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const tabs = [...filters.children];
        const active = tabs.indexOf(document.activeElement);
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
            : (active + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        tabs[index].click();
        tabs[index].focus();
    });

    async function refresh() {
        clearTimeout(changedTimer);
        items = await request('list');
        if (!dialog.open) return;
        if (!items.some((item) => item.id === selectedId)) selectedId = items[0]?.id || null;
        $('#media-count').textContent = `${items.length} / 24 项`;
        renderGrid();
        renderSelected();
    }
    function renderGrid() {
        revoke(urls);
        grid.replaceChildren();
        for (const tab of filters.children) tab.setAttribute('aria-selected', String(tab.dataset.filter === filter));
        const visible = items.filter((item) => filter === 'all' || item.kind === filter);
        $('.media-empty').hidden = visible.length !== 0;
        $('.media-empty').textContent = items.length ? '没有这一类型的内容' : '还没有照片或短视频';
        for (const item of visible) {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'media-tile';
            tile.dataset.mediaId = item.id;
            tile.setAttribute('aria-label', `查看 ${nameOf(item)}`);
            tile.setAttribute('aria-pressed', String(item.id === selectedId));
            const art = document.createElement('div');
            art.className = 'media-thumbnail';
            if (item.poster || item.kind === 'photo') {
                const image = document.createElement('img');
                image.loading = 'lazy';
                image.decoding = 'async';
                image.alt = '';
                image.src = objectUrl(item.poster || item.blob, urls);
                art.append(image);
            } else art.append(icon('play'));
            const badge = document.createElement('span');
            badge.className = 'media-badge';
            badge.textContent = item.kind === 'video'
                ? `LIVE${Number.isFinite(item.duration) ? ` ${duration(item.duration)}` : ''}` : '照片';
            art.append(badge);
            const title = document.createElement('span');
            title.className = 'media-tile-name';
            title.textContent = nameOf(item);
            tile.append(art, title);
            tile.addEventListener('click', () => {
                if (busy || item.id === selectedId) return;
                selectedId = item.id;
                for (const child of grid.children) child.setAttribute('aria-pressed', String(child.dataset.mediaId === selectedId));
                renderSelected();
            });
            grid.append(tile);
        }
    }
    function renderSelected() {
        clearPreview();
        const item = items.find((entry) => entry.id === selectedId);
        $('.media-details').hidden = !item;
        if (!item) {
            preview.append(icon('images'));
            dialog.dispatchEvent(new CustomEvent('xmas-album-selection', { detail: null }));
            return;
        }
        const media = document.createElement(item.kind === 'video' ? 'video' : 'img');
        media.src = objectUrl(item.blob, previewUrls);
        if (item.kind === 'video') {
            selectedVideo = media;
            media.controls = media.loop = media.muted = media.playsInline = true;
            media.preload = 'auto';
            media.setAttribute('aria-label', 'LIVE 视频预览');
            void media.play().catch(() => {});
        } else media.alt = item.caption || nameOf(item);
        preview.append(media);
        $('#media-name').textContent = nameOf(item);
        $('#media-meta').textContent = [item.kind === 'video' ? 'LIVE 视频' : '照片',
            item.duration ? duration(item.duration) : null,
            item.width && item.height ? `${item.width} × ${item.height}` : null,
            `${(item.blob.size / 1024 / 1024).toFixed(1)} MB`].filter(Boolean).join(' · ');
        caption.value = item.caption || '';
        dialog.dispatchEvent(new CustomEvent('xmas-album-selection', { detail: item }));
    }

    const saveCaption = command('保存文字', 'check', null);
    saveCaption.type = 'submit';
    $('.media-caption-save').append(saveCaption);
    $('.media-caption-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const id = selectedId, text = caption.value.trim();
        void mutate(async () => {
            await request('caption', { id, caption: text });
            status('文字已保存');
        });
    });
    $('.media-detail-actions').append(
        command('拿到眼前', 'arrow-up-right', () => {
            pendingSelection = selectedId;
            dialog.close();
        }),
        command('替换内容', 'replace', () => replaceInput.click()),
        command('删除', 'trash-2', () => {
            const item = items.find((entry) => entry.id === selectedId);
            if (!item || !confirm(`删除「${nameOf(item)}」？这会从当前浏览器的相册和圣诞树中移除，原文件不会受影响。`)) return;
            void mutate(async () => {
                await request('remove', { id: item.id });
                status('已删除');
            });
        }, true),
    );
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('cancel', (event) => {
        if (busy) { event.preventDefault(); return; }
    });
    dialog.addEventListener('close', () => {
        clearPreview();
        revoke(urls);
        void request('pause', { value: false }).then(() => {
            if (pendingSelection) {
                const id = pendingSelection;
                pendingSelection = null;
                return request('focus', { id });
            }
        }).catch((error) => toast(errorText(error)));
    });
    async function openAlbum() {
        if (dialog.open) return;
        dialog.showModal();
        status('正在读取相册…');
        try {
            await request('release');
            await request('pause', { value: true });
            await refresh();
            status('');
        } catch (error) { status(errorText(error), true); }
    }
    tree.addEventListener('click', (event) => {
        const remove = event.target instanceof Element && event.target.closest('[data-action="remove"]');
        if (remove && !confirm('从当前浏览器的相册和树上删除这项内容？原文件不会受影响。')) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, { capture: true });

    const dock = tree.querySelector('[data-action="upload"]');
    if (dock) {
        const button = dock.cloneNode(false);
        button.dataset.localAlbum = '';
        button.removeAttribute('data-action');
        button.setAttribute('aria-label', '回忆相册');
        button.title = '查看和管理照片、LIVE 视频';
        button.append(icon('images'), document.createTextNode('相册'));
        button.addEventListener('click', () => void openAlbum());
        dock.before(button);
    }

    // Live controls act on the exact decoder used by the held card.
    const live = document.createElement('div');
    live.className = 'media-live-controls';
    live.setAttribute('role', 'group');
    live.setAttribute('aria-label', 'LIVE 视频控制');
    live.hidden = true;
    const liveBadge = document.createElement('span');
    liveBadge.textContent = 'LIVE';
    let heldVideo, heldEvents;
    const play = command('暂停视频', 'pause', () => {
        if (!heldVideo) return;
        if (heldVideo.paused) void heldVideo.play().catch(() => toast('无法播放，请在相册里预览'));
        else heldVideo.pause();
    }, true);
    const sound = command('打开视频声音', 'volume-x', () => {
        if (heldVideo) heldVideo.muted = !heldVideo.muted;
    }, true);
    const syncLive = () => {
        if (!heldVideo) return;
        const update = (button, label, glyph) => {
            button.replaceChildren(icon(glyph));
            button.setAttribute('aria-label', label);
            button.title = label;
        };
        update(play, heldVideo.paused ? '播放视频' : '暂停视频', heldVideo.paused ? 'play' : 'pause');
        update(sound, heldVideo.muted ? '打开视频声音' : '静音视频', heldVideo.muted ? 'volume-x' : 'volume-2');
    };
    live.append(liveBadge, play, sound);
    tree.querySelector('.focus-bar')?.append(live);
    new MutationObserver(async () => {
        heldEvents?.abort();
        heldVideo = null;
        live.hidden = tree.dataset.focus !== 'video';
        if (live.hidden) return;
        const video = await request('video');
        if (!video || tree.dataset.focus !== 'video') return;
        heldVideo = video;
        heldEvents = new AbortController();
        for (const event of ['play', 'pause', 'volumechange']) video.addEventListener(event, syncLive, { signal: heldEvents.signal });
        syncLive();
    }).observe(tree, { attributes: true, attributeFilter: ['data-focus'] });

    let changedTimer;
    globalThis.__xmasMedia = {
        prepare, persist, errorText, request, openDatabase, inspectVideo: videoInfo,
        refreshAlbum: refresh,
        connect(host, capability) {
            if (host !== tree || bridge) return;
            bridge = capability;
            connectResolve();
        },
        changed() {
            tree.dispatchEvent(new Event('xmas-media-change'));
            clearTimeout(changedTimer);
            if (dialog.open && !busy) changedTimer = setTimeout(() => void refresh(), 60);
        },
    };
})();
