// Integration for the local installation. The upstream renderer stays unchanged.
(() => {
    const downloadIcon = '__LOCAL_DOWNLOAD_ICON__';
    const tree = document.querySelector('xmas-tree');
    if (!tree) return;

    const toast = (message) => {
        const element = tree.querySelector('[data-toast]');
        if (!element) return;
        element.textContent = message;
        tree.dataset.notice = '';
        setTimeout(() => delete tree.dataset.notice, 3500);
    };
    const ready = () => 'ready' in tree.dataset;
    const button = (name) => tree.querySelector(`[data-action="${name}"]`);

    // Keyboard commands from the previously installed version remain available.
    addEventListener('keydown', (event) => {
        if (!ready() || event.ctrlKey || event.metaKey || event.altKey
            || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        const mode = event.key.toLowerCase() === 't' ? 'tree'
            : event.key.toLowerCase() === 's' ? 'galaxy' : null;
        if (mode && tree.dataset.mode !== mode) button('mode')?.click();
    });

    const save = async () => {
        const canvas = tree.querySelector('[data-tree-canvas]');
        if (!canvas || !ready()) return;
        const bitmap = document.createElement('canvas');
        bitmap.width = canvas.width;
        bitmap.height = canvas.height;
        const context = bitmap.getContext('2d');
        globalThis.__xmasPerformance.capture((source) => context.drawImage(source, 0, 0));
        context.font = `${Math.round(bitmap.height * 0.045)}px "Pinyon Script", serif`;
        context.fillStyle = '#fff4e7';
        context.fillText(globalThis.__xmasStory?.title || 'Merry Christmas', bitmap.width * 0.035, bitmap.height * 0.92);
        const blob = await new Promise((resolve) => bitmap.toBlob(resolve, 'image/png'));
        if (!blob) return toast('图片保存失败，请重试');
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `christmas-tree-${new Date().toISOString().slice(0, 10)}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        toast('图片已生成');
    };

    const dock = tree.querySelector('[data-action="mode"]')?.parentElement;
    const template = button('upload');
    if (dock && template) {
        const control = template.cloneNode(true);
        control.removeAttribute('data-action');
        control.setAttribute('data-local-save', '');
        control.setAttribute('title', '保存图片');
        control.setAttribute('aria-label', '保存图片');
        const text = control.querySelector('span');
        if (text) text.textContent = '保存';
        else control.lastChild.textContent = ' 保存';
        const icon = control.querySelector('svg');
        if (icon) {
            const replacement = new DOMParser().parseFromString(downloadIcon, 'image/svg+xml').documentElement;
            for (const attribute of icon.attributes) {
                if (attribute.name.startsWith('data-astro-')) replacement.setAttribute(attribute.name, attribute.value);
            }
            icon.replaceWith(document.importNode(replacement, true));
        }
        control.addEventListener('click', () => void save().catch(() => toast('图片保存失败，请重试')));
        dock.appendChild(control);
    }

    const settings = tree.querySelector('#xmas-settings');
    const sample = settings?.querySelector('.pill');
    if (settings && sample) {
        const label = document.createElement('label');
        label.className = sample.className;
        for (const attribute of sample.attributes) {
            if (attribute.name.startsWith('data-astro-')) label.setAttribute(attribute.name, attribute.value);
        }
        const select = document.createElement('select');
        select.setAttribute('aria-label', '渲染画质');
        const performance = globalThis.__xmasPerformance;
        for (const [key, profile] of Object.entries(performance.profiles)) select.add(new Option(profile.label, key));
        select.value = performance.mode;
        select.addEventListener('change', () => performance.choose(select.value));
        label.append('画质 ', select);
        settings.append(label);
    }

    // Expose only lifecycle state, not photos or camera data, for the startup guard.
    let deadline = setTimeout(() => {
        if (ready()) return;
        tree.dataset.fallback = '';
    }, 18000);
    const observer = new MutationObserver(() => {
        if (!ready()) return;
        clearTimeout(deadline);
        observer.disconnect();
    });
    observer.observe(tree, { attributes: true, attributeFilter: ['data-ready'] });
    if (ready()) {
        clearTimeout(deadline);
        observer.disconnect();
    }
})();
