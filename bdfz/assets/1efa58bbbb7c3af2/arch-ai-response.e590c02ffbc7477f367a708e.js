/* Arch Dev Tools 源码注释 · 普通对话输出的增量处理和颜色绘图协议。 · SHA-256 e590c02ffbc7477f367a708ef2d398f630fb08d088a28add81d54cc1c84faef9 */
/* Stream framing is independent of browser/network read boundaries. */
(() => {
    let lastDiagnostic = null;
    const multi2Suffix = '$end$$$';
    const withoutMulti2End = source => source.startsWith('$multi2$') && source.endsWith(multi2Suffix)
        ? source.slice(0, -'end$$$'.length) : source;
    const multi2Prefix = /^\s*(?:```[^\r\n`]*\r?\n\s*)?\$multi2\$/;
    async function drainReader(reader) {
        const timeout = setTimeout(() => void reader.cancel().catch(() => {}), 15000);
        try {
            while (!(await reader.read()).done) {}
        } catch (_) {
            // The reply is already complete. Drain only for server-side persistence.
        } finally {
            clearTimeout(timeout);
            reader.releaseLock();
        }
    }
    const abortCheck = signal => {
        if (signal?.aborted) throw new DOMException('已取消请求', 'AbortError');
    };
    const textContent = value => typeof value === 'string' ? value : Array.isArray(value)
        ? value.map(part => typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '').join('') : '';
    const errorText = data => typeof data?.error === 'string' ? data.error
        : data?.error?.message || (data?.success === false ? data.message || 'AI 接口返回失败' : '');
    async function read(response, signal, onDelta = () => {}, strict = false, onDrain) {
        const diagnostic = {status: response.status, contentType: response.headers.get('content-type') || '',
            format: '', bytes: 0, events: 0, contentChars: 0, finishReason: null, error: null};
        lastDiagnostic = diagnostic;
        let reader, buffer = '', dataLines = [], result = '', reasoning = '', ended = false, eof = false;
        const fail = message => { throw new Error(message); };
        const emit = (content, thinking) => {
            if (content) {
                const previousLength = result.length;
                result += content;
                if (!strict && result.includes(multi2Suffix)) {
                    const prefix = multi2Prefix.exec(result);
                    const end = prefix ? result.indexOf(multi2Suffix, prefix[0].length) : -1;
                    if (end !== -1) {
                        result = result.slice(0, end + multi2Suffix.length);
                        content = result.slice(previousLength);
                        diagnostic.finishReason = 'multi2_end';
                        ended = true;
                    }
                }
            }
            if (thinking) reasoning += thinking;
            diagnostic.contentChars = result.length;
            if (content || thinking) onDelta({content, reasoning_content: thinking});
        };
        const consume = data => {
            diagnostic.events++;
            if (strict && typeof data?.gamma_repair?.error === 'string') {
                onDelta({gamma_repair: data.gamma_repair});
                return;
            }
            const error = errorText(data);
            if (error || data?.success === false || data?.error) fail(error || 'AI 接口返回失败');
            const choice = data?.choices?.[0];
            if (choice?.finish_reason) {
                diagnostic.finishReason = choice.finish_reason;
                if (strict && !['stop', 'tool_calls'].includes(choice.finish_reason)) fail('AI 回复未完整结束：' + choice.finish_reason);
            }
            if (choice?.delta) emit(textContent(choice.delta.content), textContent(choice.delta.reasoning_content));
            else {
                const content = textContent(data?.reply) || textContent(choice?.message?.content);
                // Some proxies send a final full message after incremental deltas.
                emit(result && content.startsWith(result) ? content.slice(result.length) : content,
                    textContent(choice?.message?.reasoning_content));
            }
            if (!strict && choice?.finish_reason) ended = true;
        };
        const dispatch = () => {
            if (!dataLines.length || ended) return;
            const payload = dataLines.join('\n').trim();
            dataLines = [];
            if (!payload) return;
            if (payload === '[DONE]') { ended = true; return; }
            let event;
            try { event = JSON.parse(payload); }
            catch (_) { fail('AI 返回的流式数据无法解析'); }
            consume(event);
        };
        const line = value => {
            if (value === '') { dispatch(); return; }
            if (value.startsWith(':')) return;
            const colon = value.indexOf(':');
            const field = colon < 0 ? value : value.slice(0, colon);
            if (field !== 'data') return;
            let content = colon < 0 ? '' : value.slice(colon + 1);
            if (content.startsWith(' ')) content = content.slice(1);
            // Also accept legacy proxies that omit blank lines between complete JSON records.
            if (dataLines.length) {
                let complete = dataLines.join('\n').trim() === '[DONE]';
                if (!complete) { try { JSON.parse(dataLines.join('\n')); complete = true; } catch (_) {} }
                if (complete) dispatch();
            }
            if (!ended) dataLines.push(content);
        };
        const feed = (chunk, final = false) => {
            buffer += chunk;
            if (!diagnostic.format) {
                buffer = buffer.replace(/^\uFEFF/, '');
                const start = buffer.trimStart();
                if (!start) { if (final) buffer = ''; return; }
                diagnostic.format = start.startsWith('{') || start.startsWith('[') ? 'json' : 'sse';
            }
            if (diagnostic.format === 'json') {
                if (final) {
                    let data;
                    try { data = JSON.parse(buffer); }
                    catch (_) { fail('AI 返回的 JSON 无法解析'); }
                    consume(data);
                    buffer = '';
                }
                return;
            }
            while (!ended) {
                const end = buffer.search(/[\r\n]/);
                if (end < 0) break;
                if (!final && buffer[end] === '\r' && end === buffer.length - 1) break;
                const length = buffer[end] === '\r' && buffer[end + 1] === '\n' ? 2 : 1;
                const value = buffer.slice(0, end);
                buffer = buffer.slice(end + length);
                line(value);
            }
            if (final && !ended) {
                if (buffer) line(buffer);
                buffer = '';
                dispatch();
            }
        };
        const onAbort = () => { if (reader) void reader.cancel().catch(() => {}); };
        try {
            abortCheck(signal);
            if (!response.ok) {
                let data;
                try { data = await response.json(); } catch (_) {}
                abortCheck(signal);
                fail(errorText(data) || `AI 接口返回 HTTP ${response.status}`);
            }
            if (response.body && typeof response.body.getReader === 'function') {
                reader = response.body.getReader();
                signal?.addEventListener('abort', onAbort, {once: true});
                const decoder = new TextDecoder('utf-8');
                while (!ended) {
                    abortCheck(signal);
                    const {done, value} = await reader.read();
                    abortCheck(signal);
                    if (value) diagnostic.bytes += value.byteLength;
                    feed(decoder.decode(value || new Uint8Array(), {stream: !done}), done);
                    if (done) { eof = true; break; }
                }
            } else {
                const body = await response.text();
                abortCheck(signal);
                diagnostic.bytes = new TextEncoder().encode(body).length;
                feed(body, true);
            }
            abortCheck(signal);
            if (strict && diagnostic.format === 'sse' && !ended) fail('AI 连接在回复完成前中断，请继续任务');
            if (!result.trim()) fail(reasoning.trim() ? 'AI 仅返回了思考内容，未返回回答正文'
                : `AI 接口未返回回答正文（HTTP ${response.status}，${diagnostic.contentType || '未知响应类型'}）`);
            return result;
        } catch (error) {
            diagnostic.error = error.message;
            throw error;
        } finally {
            signal?.removeEventListener('abort', onAbort);
            if (reader) {
                if (!strict && ended && !eof && !signal?.aborted) {
                    const draining = drainReader(reader);
                    onDrain?.(draining);
                } else {
                    if (!eof) await reader.cancel().catch(() => {});
                    reader.releaseLock();
                }
            }
        }
    }
    window.ArchAIResponse = Object.freeze({read, withoutMulti2End, get lastDiagnostic() {
        return lastDiagnostic ? {...lastDiagnostic} : null;
    }});
})();
