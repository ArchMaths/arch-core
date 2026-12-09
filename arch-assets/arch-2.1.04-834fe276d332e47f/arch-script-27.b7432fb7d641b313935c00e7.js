/* Arch Dev Tools 源码注释 · Arch 2.0.10 本地模块，资源路径 /assets/1efa58bbbb7c3af2/arch-script-27.b7432fb7d641b313935c00e7.js。 · SHA-256 b7432fb7d641b313935c00e7b190276407d1e1cd3b761793bd98f1f7ccba2298 */
(() => {
    'use strict';

    const svgNamespace = 'http://www.w3.org/2000/svg';
    const symbolPrefix = 'arch-wallpaper-';
    // The same shapes and color sets are used by the standalone wallpaper.
    const reference = [
      [['A','stone'],['arch','logo'],['bdfz','blue'],['ribbons','mint'],['R','letterBlue']],
      [['envelope','blue'],['C','mint'],['loops','ice'],['derivative','blue'],['matrix','stone']],
      [['construction','ice'],['orbits','blue'],['circles','mint'],['H','stone'],['angle','mint']]
    ];
    const palettes = [
      {stone:['#deedea','#88a8a9'],logo:['#c4f7f7','#29abe2'],blue:['#afd8f2','#728ab5'],mint:['#c1f4e5','#9dc6af'],letterBlue:['#afd8f2','#6886bc'],ice:['#c4f7f7','#87d7f4']},
      {stone:['#f3e6cc','#b69975'],logo:['#fff0b9','#e98618'],blue:['#ffd39a','#c48355'],mint:['#ffe69b','#c6a44e'],letterBlue:['#ffd39a','#b97442'],ice:['#fff0bb','#e9b854']},
      {stone:['#ebe0eb','#ac96b0'],logo:['#f4d5ed','#b74d98'],blue:['#d5bfeb','#9673ad'],mint:['#f3c5da','#c58da9'],letterBlue:['#d5bfeb','#8a65a4'],ice:['#f7d9e7','#da9cc6']}
    ];
    const formats = [[5, 3], [4, 3], [3, 3], [3, 4], [3, 5]];
    const referenceTiles = reference.flat();
    const allIcons = referenceTiles.map(([icon]) => icon);
    const compactIcons = ['A', 'arch', 'R', 'bdfz', 'C', 'envelope', 'orbits', 'H', 'angle',
        'loops', 'derivative', 'matrix', 'construction', 'circles', 'ribbons'];
    const placement = {arch: [131, 129, 506, 502], bdfz: [111, 118, 576, 535]};

    function chooseFormat(backdrop) {
        const ratio = (backdrop.clientWidth || innerWidth) / (backdrop.clientHeight || innerHeight || 1);
        const distance = ([columns, rows]) => Math.abs(Math.log(ratio / (columns / rows)));
        return formats.reduce((best, format) => distance(format) < distance(best) ? format : best);
    }

    function createTile(index, tone) {
        const tile = document.createElement('div');
        tile.className = 'arch-wallpaper-tile';
        const face = document.createElementNS(svgNamespace, 'svg');
        face.setAttribute('viewBox', '0 0 768 800');
        face.setAttribute('class', 'arch-wallpaper-face');
        const icon = document.createElementNS(svgNamespace, 'use');
        face.appendChild(icon);
        tile.appendChild(face);
        return {tile, face, icon, index, tone};
    }

    function drawGrid(backdrop, mode, format, repeat) {
        const [columns, rowCount] = format;
        const icons = columns * rowCount === 15 ? allIcons : compactIcons;
        const rows = [];
        const tiles = [];
        const tones = [];
        for (let r = 0; r < rowCount; r++) {
            const row = document.createElement('div');
            row.className = 'arch-wallpaper-row';
            if (repeat) row.style.width = '200%';
            const line = [];
            for (let c = 0; c < columns; c++) {
                const preferred = referenceTiles[r * columns + c][1];
                const neighbors = [line[c - 1], tones[r - 1]?.[c]];
                if (c === columns - 1) neighbors.push(line[0]);
                const tone = [preferred, 'stone', 'blue', 'mint', 'ice'].find(candidate =>
                    neighbors.every(neighbor => !neighbor || palettes.every(palette => palette[candidate][0] !== palette[neighbor][0]))
                );
                line.push(tone);
            }
            tones.push(line);
            for (let c = 0; c < columns * (repeat ? 2 : 1); c++) {
                const tile = createTile(r * columns + c % columns, line[c % columns]);
                row.appendChild(tile.tile);
                tiles.push(tile);
            }
            rows.push(row);
        }
        backdrop.replaceChildren(...rows);
        return {mode, columns, icons, rows, tiles};
    }

    function paintBacking(grid, phase) {
        const palette = palettes[phase % palettes.length];
        for (const {tile, tone} of grid.tiles) {
            tile.style.backgroundColor = palette[tone][0];
        }
    }

    function paintFaces(grid, phase) {
        const palette = palettes[phase % palettes.length];
        for (const {face, icon, index, tone} of grid.tiles) {
            let name = grid.icons[(index + phase * 7) % grid.icons.length];
            if (name === 'bdfz' && grid.mode !== 1) name = 'pentagon';
            const [x, y, width, height] = placement[name] || [0, 0, 768, 800];
            icon.setAttribute('href', '#' + symbolPrefix + name);
            icon.setAttribute('x', x);
            icon.setAttribute('y', y);
            icon.setAttribute('width', width);
            icon.setAttribute('height', height);
            const [paper, ink] = palette[tone];
            face.style.backgroundColor = paper;
            face.style.color = name === 'arch' && tone === 'ice' ? palette.logo[1] : ink;
        }
    }

    function startRows(grid) {
        const hold = 1200;
        const step = 2250;
        const duration = step * grid.columns;
        const keyframes = [];
        for (let column = 0; column < grid.columns; column++) {
            const transform = 'translateX(' + (-50 * column / grid.columns) + '%)';
            keyframes.push({offset: column * step / duration, transform});
            keyframes.push({offset: (column * step + hold) / duration, transform, easing: 'cubic-bezier(.42,0,.2,1)'});
        }
        keyframes.push({offset: 1, transform: 'translateX(-50%)'});
        return grid.rows.filter(row => typeof row.animate === 'function')
            .map(row => row.animate(keyframes, {duration, iterations: Infinity}));
    }

    function openAccountWallpaper(overlay, mode) {
        const backdrop = document.createElement('div');
        backdrop.className = 'arch-wallpaper';
        backdrop.setAttribute('aria-hidden', 'true');
        overlay.prepend(backdrop);

        let format;
        let grid;
        let phase = 0;
        let slideAnimations = [];
        let flipInterval = null;
        let flipFrame = 0;

        function stopMotion() {
            clearInterval(flipInterval);
            flipInterval = null;
            cancelAnimationFrame(flipFrame);
            flipFrame = 0;
            for (const animation of slideAnimations) animation.cancel();
            slideAnimations = [];
            backdrop.style.removeProperty('--arch-wallpaper-flip-width');
            if (grid) paintBacking(grid, phase);
        }

        function flip() {
            const next = phase + 1;
            paintBacking(grid, next);
            const start = performance.now();
            function frame(now) {
                const progress = Math.min(1, Math.max(0, (now - start) / 850));
                const angle = Math.PI * progress * progress * (3 - 2 * progress);
                if (progress >= 0.5 && phase !== next) {
                    phase = next;
                    paintFaces(grid, phase);
                }
                backdrop.style.setProperty('--arch-wallpaper-flip-width', Math.abs(Math.cos(angle)));
                flipFrame = progress < 1 ? requestAnimationFrame(frame) : 0;
            }
            flipFrame = requestAnimationFrame(frame);
        }

        function syncMotion() {
            if (document.hidden || !backdrop.isConnected || overlay.hidden || document.getElementById('arch-startup-splash')) {
                stopMotion();
                return;
            }
            if (flipInterval !== null) return;
            slideAnimations = startRows(grid);
            flipInterval = setInterval(flip, 5000);
        }

        function resize() {
            const next = chooseFormat(backdrop);
            if (format === next) return;
            stopMotion();
            format = next;
            grid = drawGrid(backdrop, mode, format, true);
            paintBacking(grid, phase);
            paintFaces(grid, phase);
            syncMotion();
        }

        resize();
        window.addEventListener('resize', resize);
        document.addEventListener('visibilitychange', syncMotion);
        window.addEventListener('arch-startup-finished', syncMotion);
        return () => {
            stopMotion();
            window.removeEventListener('resize', resize);
            document.removeEventListener('visibilitychange', syncMotion);
            window.removeEventListener('arch-startup-finished', syncMotion);
            backdrop.remove();
        };
    }

    const splash = document.getElementById('arch-startup-splash');
    const backdrop = document.getElementById('arch-startup-wallpaper');
    if (backdrop) {
        const mode = Number(document.documentElement.dataset.archMode);
        const grid = drawGrid(backdrop, mode, chooseFormat(backdrop), false);
        paintBacking(grid, 0);
        paintFaces(grid, 0);
    }
    const logo = window.archSharedArchiveSerial ? null : document.getElementById('arch-startup-logo');
    let logoFinished = !logo;
    let engineReady = false;
    let logoFrame = 0;
    let startupExpired = false;
    const startupTimeout = splash && !window.archSharedArchiveSerial ? setTimeout(() => {
        startupExpired = true;
        if (!logoFrame) hideStartup();
    }, 10000) : null;

    function finishStartup() {
        engineReady = true;
        if (logoFinished) hideStartup();
    }

    function finishLogo() {
        logoFinished = true;
        if (engineReady || startupExpired) hideStartup();
    }

    async function playLogo() {
        try {
            const response = await fetch(logo.dataset.src);
            if (!response.ok) throw new Error('Startup logo unavailable');
            const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
            const sequence = svg.querySelector('animate[attributeName="viewBox"]');
            if (svg.namespaceURI !== svgNamespace || svg.localName !== 'svg' || !sequence ||
                svg.querySelector('script, foreignObject, image, use')) {
                throw new Error('Invalid startup logo');
            }
            const values = (sequence.getAttribute('values') || '').split(';');
            const frames = values.filter((value, index) => value && value !== values[index - 1]);
            if (frames.length < 2) throw new Error('Startup logo has no frames');
            sequence.remove();
            if (!splash?.isConnected || splash.classList.contains('fade-out')) return;

            // Advance only after a render opportunity. A cached refresh or a hidden tab
            // can delay painting, so wall-clock time alone cannot finish the logo.
            const frameDuration = 50;
            const drawing = document.importNode(svg, true);
            drawing.id = logo.id;
            drawing.setAttribute('aria-hidden', 'true');
            drawing.setAttribute('viewBox', frames[0]);
            logo.replaceWith(drawing);
            let index = 0;
            let nextFrame = null;
            const draw = now => {
                if (nextFrame === null) nextFrame = now + frameDuration;
                if (now + 0.5 >= nextFrame) {
                    index++;
                    if (index >= frames.length) {
                        logoFrame = 0;
                        finishLogo();
                        return;
                    }
                    drawing.setAttribute('viewBox', frames[index]);
                    nextFrame = now + frameDuration;
                }
                logoFrame = requestAnimationFrame(draw);
            };
            logoFrame = requestAnimationFrame(draw);
        } catch (_) {
            document.getElementById('arch-startup-complete-logo')?.removeAttribute('hidden');
            finishLogo();
        }
    }

    if (logo) void playLogo();

    function hideStartup() {
        if (!splash || splash.classList.contains('fade-out')) return;
        clearTimeout(startupTimeout);
        cancelAnimationFrame(logoFrame);
        splash.classList.add('fade-out');
        setTimeout(() => {
            splash.remove();
            window.archStartupFinished = true;
            window.dispatchEvent(new Event('arch-startup-finished'));
        }, 320);
    }

    window.ArchWallpaper = {openAccount: openAccountWallpaper, finishStartup};
})();
