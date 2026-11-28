(() => {
    'use strict';

    const megabyte = 1048576;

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
            this.cancel.textContent = '取消';
            this.retryButton = document.createElement('button');
            this.retryButton.type = 'button';
            this.retryButton.textContent = '重试';
            this.retryButton.hidden = true;
            const actions = document.createElement('span');
            actions.className = 'arch-archive-download-actions';
            actions.append(this.retryButton, this.cancel);
            this.host.replaceChildren(this.status, actions, this.progress);
            if (!host) document.body.append(this.host);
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
            this.status.textContent = message || (total
                ? '下载存档 · ' + Math.floor(100 * received / total) + '%'
                : '已下载 ' + mb(received));
        }

        loading() {
            this.status.textContent = '正在加载存档…';
            this.cancel.disabled = true;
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
