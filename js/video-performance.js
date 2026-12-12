(() => {
    const profiles = {
        auto: { label: '自动', fps: 60, dpr: 1.4, pixels: 1950000, minimum: 0.82 },
        high: { label: '高清', fps: 60, dpr: 1.5, pixels: 2400000, minimum: 1 },
        low: { label: '流畅', fps: 60, dpr: 1.1, pixels: 1300000, minimum: 0.82 },
    };
    const valid = (value) => Object.hasOwn(profiles, value) ? value : null;
    let saved;
    try { saved = localStorage.getItem('xmas-local-quality'); } catch {}
    let mode = valid(new URLSearchParams(location.search).get('quality')) || valid(saved) || 'auto';
    let scale = 1, due = 0, previous = 0, started = 0, warmup = 0;
    let sampleTime = 0, sampleFrames = 0, slowFrames = 0, stable = 0, dirty = false;
    const stats = { frames: 0, skipped: 0, scale: 1, averageFrameMs: 0, cpuFrameMs: 0 };
    let host;
    const constrained = () => {
        host ||= document.querySelector('xmas-tree');
        return host?.dataset.hand === 'loading' || host?.dataset.mediaPaused === 'true';
    };
    const reset = () => { due = previous = warmup = sampleTime = sampleFrames = slowFrames = stable = 0; };
    globalThis.__xmasPerformance = {
        profiles, stats,
        get mode() { return mode; },
        choose(value) {
            if (!valid(value) || value === mode) return;
            mode = value;
            scale = stats.scale = 1;
            dirty = true;
            reset();
            try { localStorage.setItem('xmas-local-quality', mode); } catch {}
        },
        pixelRatio(width, height) {
            const profile = profiles[mode];
            return Math.min(devicePixelRatio || 1, profile.dpr,
                Math.sqrt(profile.pixels / Math.max(1, width * height))) * scale;
        },
        shouldRender(now) {
            const interval = 1000 / (constrained() ? 24 : profiles[mode].fps);
            if (document.hidden || now + 0.7 < due) { stats.skipped++; return false; }
            due = due && now - due < interval * 2 ? due + interval : now + interval;
            started = performance.now();
            return true;
        },
        consumeResize() { const changed = dirty; dirty = false; return changed; },
        endFrame(now) {
            stats.frames++;
            stats.cpuFrameMs += (performance.now() - started - stats.cpuFrameMs) * 0.08;
            const delta = previous ? now - previous : 0;
            previous = now;
            if (delta <= 0 || delta > 250) return;
            stats.averageFrameMs += (delta - stats.averageFrameMs) * 0.08;
            if (constrained()) { warmup = sampleTime = sampleFrames = slowFrames = 0; return; }
            warmup += delta;
            if (warmup < 3000 || mode === 'high') return;
            sampleTime += delta;
            sampleFrames++;
            if (delta > 25) slowFrames++;
            if (sampleTime < 1800) return;
            const mean = sampleTime / sampleFrames;
            if (mean > 24 && slowFrames / sampleFrames > 0.22 && scale > profiles[mode].minimum) {
                scale = stats.scale = Math.max(profiles[mode].minimum, scale * 0.9);
                dirty = true;
                stable = 0;
            } else if (mean < 19 && stats.cpuFrameMs < 9 && scale < 1 && ++stable >= 4) {
                scale = stats.scale = Math.min(1, scale + 0.04);
                dirty = true;
                stable = 0;
            } else if (mean >= 19) stable = 0;
            sampleTime = sampleFrames = slowFrames = 0;
        },
        capture(callback) {
            document.querySelector('xmas-tree')?.dispatchEvent(new CustomEvent('xmas-local-capture', { detail: callback }));
        },
    };
    document.addEventListener('visibilitychange', reset);
})();
