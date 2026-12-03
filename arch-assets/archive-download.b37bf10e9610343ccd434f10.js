(() => {
    'use strict';

    const megabyte = 1048576;
    const archiveCloudIcon = '<svg viewBox="0,0,113.2616,110.66782" aria-hidden="true"><g stroke-miterlimit="10" transform="translate(-183.3692,-124.66609)"><path d="M208.4556,216.28706c-2.83167,0.01216 -5.63077,-0.60399 -8.19559,-1.80407c-5.1243,-2.37139 -9.17742,-6.57215 -11.36401,-11.77799c-1.11117,-2.59822 -1.68128,-5.3956 -1.67558,-8.22145c-0.00976,-2.8675 0.4964,-5.71336 1.49428,-8.40164c0.95786,-2.61361 2.38133,-5.03206 4.20143,-7.13816c1.81091,-2.08441 4.00715,-3.79965 6.4682,-5.05159c2.57807,-1.30649 5.4096,-2.0362 8.29801,-2.1385l1.64972,-0.05171c0.31294,-3.98328 1.34333,-7.8772 3.04147,-11.49394c1.57606,-3.33675 3.78102,-6.33813 6.49405,-8.83959c2.73319,-2.48855 5.92925,-4.41508 9.40615,-5.66985c3.76002,-1.35154 7.73048,-2.0234 11.72584,-1.98416c3.99762,-0.03974 7.9697,0.64119 11.72584,2.01012c3.471,1.2677 6.665,3.19275 9.40714,5.66974c2.71599,2.48877 4.92168,5.48234 6.49405,8.81374c1.69769,3.61691 2.72809,7.51073 3.04158,11.49394h0.82431c2.89325,-0.02072 5.75467,0.60441 8.37568,1.82981c2.54871,1.18704 4.84198,2.85882 6.75192,4.92211c1.92264,2.08707 3.45072,4.50561 4.51001,7.13816c2.1995,5.39415 2.1995,11.43509 0,16.82925c-1.06325,2.62277 -2.59107,5.03215 -4.51001,7.11231c-1.90353,2.05947 -4.18751,3.73123 -6.72606,4.9231c-2.61109,1.22765 -5.46462,1.85302 -8.34983,1.82992zM271.44035,209.68937c2.02496,0.0158 4.02646,-0.43403 5.84994,-1.31474c1.76541,-0.84739 3.34976,-2.02903 4.66534,-3.47954c1.32102,-1.46857 2.36829,-3.1619 3.09218,-4.99978c0.75151,-1.8677 1.13651,-3.86258 1.13399,-5.87579c0.01659,-2.11148 -0.38648,-4.20522 -1.18581,-6.15962c-0.7605,-1.86019 -1.87153,-3.55684 -3.2726,-4.99757c-1.40202,-1.4332 -3.07571,-2.57249 -4.92321,-3.35127c-1.94036,-0.8171 -4.02724,-1.22904 -6.13255,-1.21056c-1.64215,0.05533 -3.2383,-0.54794 -4.43333,-1.67558c-1.17837,-1.13415 -1.94075,-2.63189 -2.16435,-4.25203c-0.17272,-1.2374 -0.37053,-2.44004 -0.5934,-3.60792c-0.73898,-3.6573 -2.30819,-7.09599 -4.58657,-10.05081c-1.45734,-1.82065 -3.19747,-3.39558 -5.15401,-4.66468c-1.96978,-1.26623 -4.12678,-2.21419 -6.39163,-2.80902c-4.8184,-1.23725 -9.87125,-1.23725 -14.68964,0c-2.26113,0.59294 -4.41708,1.5317 -6.39152,2.78305c-1.96016,1.25401 -3.70132,2.82109 -5.15412,4.63883c-2.27782,2.95529 -3.84725,6.39376 -4.58757,10.05081c-0.2234,1.16846 -0.42086,2.38838 -0.59241,3.65973c-0.13164,1.76544 -1.00168,3.39351 -2.39626,4.48404c-1.44279,0.99881 -3.16951,1.5051 -4.92321,1.44356c-2.02497,-0.01589 -4.02649,0.43394 -5.84994,1.31474c-1.77485,0.85455 -3.36751,2.04457 -4.69009,3.50439c-1.33189,1.47501 -2.38804,3.17724 -3.11815,5.02563c-1.51184,3.77136 -1.51184,7.98033 0,11.75169c0.72304,1.83832 1.77045,3.53181 3.09229,4.99978c1.3149,1.45073 2.89891,2.63244 4.66413,3.47954c1.82385,0.88079 3.82572,1.33062 5.85104,1.31474z" fill="currentColor" stroke="none" stroke-width="1" stroke-linecap="butt"/><path d="M220.84545,153.642c21.46711,5.21104 37.40708,24.55788 37.40708,47.6277c0,4.6937 -0.65983,9.23329 -1.89178,13.53108" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="butt"/><path d="M255.41793,155.1876l-34.62258,47.06604" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M221.10727,203.10141l62.38303,-0.36542" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/></g></svg>';

    class ArchiveParts {
        constructor(parts) {
            this.parts = parts;
            this.part = 0;
            this.pos = 0;
        }

        peek() {
            while (this.part < this.parts.length && this.pos >= this.parts[this.part].length) {
                this.part++;
                this.pos = 0;
            }
            return this.parts[this.part]?.[this.pos] ?? '';
        }

        space() {
            while (/^[\x20\t\r\n]$/.test(this.peek())) this.pos++;
            return this.peek();
        }

        take(token) {
            if (this.space() !== token) throw new SyntaxError('存档 JSON 不完整');
            this.pos++;
        }

        seek(pattern) {
            while (this.peek()) {
                pattern.lastIndex = this.pos;
                const hit = pattern.exec(this.parts[this.part]);
                if (hit) {
                    this.pos = pattern.lastIndex;
                    return hit[0];
                }
                this.part++;
                this.pos = 0;
            }
            throw new SyntaxError('存档 JSON 意外结束');
        }

        skipString() {
            const quote = /["\\]/g;
            while (this.seek(quote) === '\\') {
                if (!this.peek()) throw new SyntaxError('存档 JSON 转义序列不完整');
                this.pos++;
            }
        }

        value() {
            const token = this.space();
            const part = this.part, pos = this.pos;
            if (!token) throw new SyntaxError('存档 JSON 缺少值');
            if (token === '"') {
                this.pos++;
                this.skipString();
            } else if (token === '{' || token === '[') {
                const structural = /["[\]{}]/g;
                let depth = 1;
                this.pos++;
                while (depth) {
                    const next = this.seek(structural);
                    if (next === '"') this.skipString();
                    else depth += next === '{' || next === '[' ? 1 : -1;
                }
            } else {
                while (this.peek() && !/^[\x20\t\r\n,\]}]$/.test(this.peek())) this.pos++;
            }
            const pieces = this.parts.slice(part, this.part + 1);
            if (part === this.part) return JSON.parse(pieces[0].slice(pos, this.pos));
            pieces[0] = pieces[0].slice(pos);
            if (this.part < this.parts.length)
                pieces[pieces.length - 1] = pieces[pieces.length - 1].slice(0, this.pos);
            this.parts.fill('', part, this.part);
            return JSON.parse(pieces.join(''));
        }

        record(readField) {
            this.take('{');
            const record = Object.create(null);
            if (this.space() !== '}') {
                do {
                    const key = this.value();
                    if (typeof key !== 'string') throw new SyntaxError('存档 JSON 键无效');
                    this.take(':');
                    record[key] = readField(key);
                    if (this.space() !== ',') break;
                    this.pos++;
                } while (true);
            }
            this.take('}');
            return record;
        }

        layers() {
            this.take('[');
            const layers = [];
            if (this.space() !== ']') {
                do {
                    layers.push(this.value());
                    if (this.space() !== ',') break;
                    this.pos++;
                } while (true);
            }
            this.take(']');
            return layers;
        }

        archive() {
            const archive = this.record(key =>
                (key === 'webglMesh' || key === 'pondArchParametricAtlas') && this.space() === '{'
                    ? this.record(field => field === 'layers' ? this.layers() : this.value())
                    : this.value());
            if (this.space()) throw new SyntaxError('存档 JSON 结尾无效');
            return archive;
        }
    }

    function waitToResume(delay, signal) {
        return new Promise((resolve, reject) => {
            const abort = () => {
                clearTimeout(timer);
                reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
            };
            const timer = setTimeout(() => {
                signal.removeEventListener('abort', abort);
                resolve();
            }, delay);
            if (signal.aborted) abort();
            else signal.addEventListener('abort', abort, {once: true});
        });
    }

    async function receive(url, {signal, paint, acceptErrorResponse = false, archive = false}) {
        const parts = [];
        const decoder = new TextDecoder();
        let received = 0, total = 0, etag = null, resumable = false, lastPaint = 0;
        paint('正在连接服务器…');

        for (let attempt = 0; ; attempt++) {
            try {
                const headers = {};
                if (received) {
                    headers.Range = 'bytes=' + received + '-';
                    if (etag && new URL(url, location.href).origin === location.origin) headers['If-Range'] = etag;
                }
                const response = await fetch(url, {headers, cache: 'no-store', signal});
                try {
                    if (!response.ok && (!acceptErrorResponse || received))
                        throw new Error('HTTP ' + response.status);
                    const encoding = response.headers.get('Content-Encoding');
                    const unencoded = !encoding || encoding === 'identity';
                    if (received) {
                        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('Content-Range') || '');
                        if (response.status !== 206 || !unencoded || !range || Number(range[1]) !== received ||
                            Number(range[2]) !== total - 1 || Number(range[3]) !== total ||
                            (etag && response.headers.get('ETag') !== etag)) {
                            resumable = false;
                            throw new Error('服务器返回的存档与已下载内容不一致');
                        }
                    } else {
                        total = Number(response.headers.get('X-Archive-Size') ||
                            (unencoded && response.headers.get('Content-Length'))) || 0;
                        etag = response.headers.get('ETag');
                        resumable = response.ok && total > 0 && unencoded &&
                            response.headers.get('Accept-Ranges') === 'bytes';
                        paint('', received, total);
                    }
                } catch (error) {
                    await response.body?.cancel();
                    throw error;
                }
                if (!response.body) {
                    const text = await response.text();
                    return archive ? JSON.parse(text) : text;
                }
                const reader = response.body.getReader();
                try {
                    while (true) {
                        const {done, value} = await reader.read();
                        if (done) break;
                        parts.push(decoder.decode(value, {stream: true}));
                        received += value.byteLength;
                        const now = performance.now();
                        if (now - lastPaint >= 100) {
                            paint('', received, total);
                            lastPaint = now;
                        }
                    }
                } finally {
                    reader.releaseLock();
                }
                if (total && received !== total) throw new Error('存档下载不完整');
                break;
            } catch (error) {
                if (signal.aborted || attempt >= 3 || !resumable || received === 0 || received >= total) throw error;
                paint('网络中断，正在续传…', received, total);
                await waitToResume(400 * 2 ** attempt, signal);
            }
        }

        parts.push(decoder.decode());
        paint('正在读取存档…', received, total);
        // Large mesh archives are parsed a layer at a time, without building a
        // second copy of the full archive as a Blob or one large JSON string.
        if (archive && received >= 16 * megabyte) return new ArchiveParts(parts).archive();
        const text = parts.join('');
        return archive ? JSON.parse(text) : text;
    }

    class ArchiveDownloadView {
        constructor(host) {
            this.host = host || document.createElement('section');
            this.host.className = host ? 'arch-archive-download arch-archive-download-startup'
                : 'arch-archive-download arch-archive-download-island';
            this.host.hidden = false;
            this.status = document.createElement('span');
            this.status.setAttribute('aria-live', 'polite');
            this.status.className = 'arch-archive-download-status';
            this.progress = document.createElement('progress');
            this.progress.setAttribute('aria-label', '存档下载进度');
            this.cancel = document.createElement('button');
            this.cancel.type = 'button';
            this.retryButton = document.createElement('button');
            this.retryButton.type = 'button';
            this.retryButton.textContent = '重试';
            this.retryButton.hidden = true;
            if (host) {
                this.cancel.textContent = '取消';
                const actions = document.createElement('span');
                actions.className = 'arch-archive-download-actions';
                actions.append(this.retryButton, this.cancel);
                this.host.replaceChildren(this.status, actions, this.progress);
            } else {
                const icon = document.createElement('span');
                icon.className = 'arch-archive-download-icon';
                icon.setAttribute('aria-hidden', 'true');
                icon.innerHTML = archiveCloudIcon;
                this.control = document.createElement('span');
                this.control.className = 'arch-archive-download-control';
                this.control.innerHTML = '<svg class="arch-archive-download-ring" viewBox="0 0 48 48" aria-hidden="true">' +
                    '<circle class="arch-archive-download-track" cx="24" cy="24" r="20"/>' +
                    '<circle class="arch-archive-download-fill" cx="24" cy="24" r="20" pathLength="100" stroke-dasharray="26 100" transform="rotate(-90 24 24)"/></svg>';
                this.ring = this.control.querySelector('.arch-archive-download-fill');
                this.cancel.className = 'arch-archive-download-stop';
                this.cancel.title = '取消下载';
                this.cancel.setAttribute('aria-label', '取消下载');
                this.cancel.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true">' +
                    '<rect x="4.5" y="4.5" width="11" height="11" rx="3.4"/>' +
                    '<path d="M 4.5 10.4 L 8.2 14 L 15.8 6.4" pathLength="1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
                this.control.append(this.progress, this.cancel);
                this.host.replaceChildren(icon, this.status, this.control);
                document.body.append(this.host);
            }
            this.cancel.onclick = () => {
                this.cancelled = true;
                this.controller?.abort();
                this.finishRetry?.(false);
            };
        }

        paint(message, received = 0, total = 0) {
            this.cancel.disabled = false;
            this.progress.hidden = false;
            if (total > 0) {
                this.progress.max = total;
                this.progress.value = received;
            } else {
                this.progress.removeAttribute('value');
            }
            const mb = bytes => (bytes / megabyte).toFixed(1) + ' MB';
            const percent = total ? Math.min(100, Math.floor(100 * received / total)) : null;
            this.control?.toggleAttribute('data-indeterminate', percent === null);
            this.ring?.setAttribute('stroke-dasharray', (percent ?? 26) + ' 100');
            this.status.textContent = message || (percent === null ? '已下载 ' + mb(received)
                : (this.control ? '下载存档中 ' : '下载存档 · ') + percent + '%');
        }

        loading() {
            this.status.textContent = '正在加载存档…';
            this.cancel.disabled = true;
        }

        async succeed() {
            this.progress.max = this.progress.value = 100;
            this.control.removeAttribute('data-indeterminate');
            this.ring.setAttribute('stroke-dasharray', '100 100');
            this.status.textContent = '存档已加载';
            this.cancel.removeAttribute('title');
            this.cancel.setAttribute('aria-label', '存档已加载');
            this.host.classList.add('is-success');
            await new Promise(resolve => setTimeout(resolve, 850));
        }

        retry() {
            this.status.textContent = '存档加载失败';
            this.cancel.disabled = false;
            this.progress.hidden = true;
            this.retryButton.hidden = false;
            return new Promise(resolve => {
                this.finishRetry = value => {
                    this.finishRetry = null;
                    this.retryButton.hidden = true;
                    resolve(value);
                };
                this.retryButton.onclick = () => this.finishRetry(true);
            });
        }

        close() {
            this.host.remove();
        }
    }

    window.ArchArchiveDownload = {ArchiveDownloadView, receive};
})();
