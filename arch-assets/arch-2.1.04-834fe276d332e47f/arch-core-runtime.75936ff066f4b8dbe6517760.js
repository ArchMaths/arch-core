/* Arch Dev Tools 源码注释 · WASM 加速。管理内存与批量采样，通过快路径一致性验证后计算曲线、曲面和网格。 · SHA-256 75936ff066f4b8dbe6517760588eafe171f4ab16122e5ec6d5b1e3caeb1dc061 */


                /* [06.01] 核心加载与内存视图
                 * 初始化模块、维护线性内存视图和就绪通知。
                 */
                const ArchCore = ( () => {
                    const ABI_VERSION = 1;
                    const FLAG_STRICT_POW = 1;

                    const state = {
                        ready: false,
                        failed: false,
                        error: null,
                        enabled: true,
                        ex: null,
                        logOps: null,
                        memory: null,
                        buffer: null,
                        f64: null,
                        f32: null,
                        i32: null,
                        u8: null,
                    };
                    const readyCallbacks = [];
                    const encoder = new TextEncoder();
                    const decoder = new TextDecoder();

                    state.enabled = true;

                    function refreshViews() {
                        const buf = state.memory.buffer;
                        if (state.buffer !== buf) {
                            state.buffer = buf;
                            state.f64 = new Float64Array(buf);
                            state.f32 = new Float32Array(buf);
                            state.i32 = new Int32Array(buf);
                            state.u8 = new Uint8Array(buf);
                        }
                    }

                    function wasiImports() {
                        let pending = '';
                        return {
                            fd_write(fd, iovs, iovsLen, nwrittenPtr) {
                                refreshViews();
                                let written = 0;
                                for (let i = 0; i < iovsLen; i++) {
                                    const ptr = state.i32[(iovs >> 2) + i * 2];
                                    const len = state.i32[(iovs >> 2) + i * 2 + 1];
                                    pending += decoder.decode(state.u8.subarray(ptr, ptr + len));
                                    written += len;
                                }
                                let nl;
                                while ((nl = pending.indexOf('\n')) >= 0) {
                                    console.warn('[archcore]', pending.slice(0, nl));
                                    pending = pending.slice(nl + 1);
                                }
                                state.i32[nwrittenPtr >> 2] = written;
                                return 0;
                            },
                            fd_close() {
                                return 0;
                            },
                            fd_seek() {
                                return 0;
                            },
                            proc_exit(code) {
                                throw new Error('archcore exited with code ' + code);
                            },
                        };
                    }

                    async function loadWasm(id, imports) {
                        const url = document.getElementById(id)?.dataset.archUrl;
                        if (!url) throw new Error(id + ' URL missing');
                        const response = await fetch(url, {credentials: 'same-origin'});
                        if (!response.ok) throw new Error(id + ' download failed: ' + response.status);
                        if (WebAssembly.instantiateStreaming && response.headers.get('Content-Type') === 'application/wasm') {
                            return WebAssembly.instantiateStreaming(response, imports);
                        }
                        return WebAssembly.instantiate(await response.arrayBuffer(), imports);
                    }

                    async function init() {
                        try {
                            if (typeof WebAssembly !== 'object')
                                throw new Error('WebAssembly unavailable');
                            const [{instance}, {instance: logOpsInstance}] = await Promise.all([
                                loadWasm('archcore-wasm', {wasi_snapshot_preview1: wasiImports()}),
                                loadWasm('archlogops-wasm'),
                            ]);
                            const ex = instance.exports;
                            if (typeof ex._initialize === 'function')
                                ex._initialize();
                            if (ex.ac_abi_version() !== ABI_VERSION)
                                throw new Error('archcore ABI mismatch');
                            state.ex = ex;
                            state.memory = ex.memory;
                            refreshViews();
                            state.logOps = logOpsInstance.exports;
                            state.ready = true;
                        } catch (e) {
                            state.failed = true;
                            state.error = e;
                            console.warn('[archcore] disabled, using JS paths:', e);
                        }
                        const callbacks = readyCallbacks.splice(0);
                        for (const cb of callbacks) {
                            try {
                                cb(state.ready);
                            } catch (e) {
                                console.error(e);
                            }
                        }
                    }

                    /* [06.02] 共享缓冲与表达式编译
                     * 分配临时缓冲、编码字符串、缓存编译程序和更新参数。
                     */
                    const scratch = new Map();
                    function scratchPtr(name, bytes) {
                        let s = scratch.get(name);
                        if (!s || s.bytes < bytes) {
                            if (s)
                                state.ex.ac_free(s.ptr);
                            const cap = Math.max(bytes, s ? s.bytes * 2 : 0, 4096);
                            s = {
                                ptr: state.ex.ac_alloc(cap),
                                bytes: cap
                            };
                            if (!s.ptr)
                                throw new Error('archcore out of memory');
                            scratch.set(name, s);
                        }
                        return s.ptr;
                    }

                    function f64Scratch(name, count) {
                        const ptr = scratchPtr(name, count * 8);
                        refreshViews();
                        return {
                            ptr,
                            view: state.f64.subarray(ptr >> 3, (ptr >> 3) + count)
                        };
                    }
                    function writeString(name, str) {
                        const bytes = encoder.encode(str);
                        const ptr = scratchPtr(name, bytes.length + 1);
                        refreshViews();
                        state.u8.set(bytes, ptr);
                        state.u8[ptr + bytes.length] = 0;
                        return {
                            ptr,
                            len: bytes.length
                        };
                    }
                    function lastError() {
                        const ex = state.ex;
                        refreshViews();
                        const ptr = ex.ac_error_ptr();
                        return decoder.decode(state.u8.subarray(ptr, ptr + ex.ac_error_len()));
                    }

                    const MAX_PROGRAMS = 512;
                    const programs = new Map();

                    function compileProgram(source, argNames, paramNames) {
                        const key = argNames.join(',') + '|' + paramNames.join(',') + '|' + source;
                        let rec = programs.get(key);
                        if (rec) {
                            programs.delete(key);
                            programs.set(key, rec);
                            return rec.handle ? rec : null;
                        }
                        const src = writeString('src', source);
                        const names = writeString('names', argNames.concat(paramNames).join('\n'));
                        const handle = state.ex.ac_compile(src.ptr, src.len, names.ptr, names.len, argNames.length);
                        rec = {
                            key,
                            handle,
                            source,
                            argNames: argNames.slice(),
                            paramNames: paramNames.slice(),
                            error: handle ? null : lastError(),
                            verified: false,

                            rejected: false,
                            paramValues: new Float64Array(paramNames.length),
                        };
                        programs.set(key, rec);
                        while (programs.size > MAX_PROGRAMS) {
                            const [oldKey,old] = programs.entries().next().value;
                            programs.delete(oldKey);
                            if (old.handle)
                                state.ex.ac_release(old.handle);
                            old.handle = 0;
                        }
                        return handle ? rec : null;
                    }

                    function setParams(rec, variables) {
                        const names = rec.paramNames;
                        const n = names.length;
                        if (n === 0)
                            return true;
                        const {ptr, view} = f64Scratch('params', n);
                        for (let i = 0; i < n; i++) {
                            const k = names[i];
                            const v = variables && variables.has(k) ? variables.get(k) : NaN;
                            if (typeof v !== 'number')
                                return false;
                            view[i] = v;
                        }
                        state.ex.ac_set_params(rec.handle, ptr, n);
                        return true;
                    }

                    let pristineAdvanced = null;

                    /* [06.03] 加速路径一致性验证
                     * 检查自定义函数兼容性，并用采样结果验证计算路径。
                     */
                    function advancedIsPristine(engine, name) {
                        if (!pristineAdvanced) {
                            pristineAdvanced = new Map();
                            if (typeof ADVANCED_FUNCTION_DEFINITIONS !== 'undefined') {
                                for (const d of ADVANCED_FUNCTION_DEFINITIONS)
                                    pristineAdvanced.set(d.name, d);
                            }
                        }
                        const def = pristineAdvanced.get(name);
                        const live = engine.calcJSUtils && engine.calcJSUtils.advancedCustomFunctions ? engine.calcJSUtils.advancedCustomFunctions[name] : null;
                        if (!def || !live)
                            return false;
                        return live.bodyJsString === def.bodyJsString && JSON.stringify(live.params) === JSON.stringify(def.params);
                    }

                    const PROBE_VALUES = [-7.3, -2, -1, -0.5, 0, 0.3, 0.5, 1, 1.7, 2, 3.14159, 10, -55.5, 2.5, 0.25, -3.9];
                    const PROBE_COUNT = 24;

                    function probeMatches(a, b) {
                        if (Number.isNaN(a) || Number.isNaN(b))
                            return Number.isNaN(a) && Number.isNaN(b);
                        if (!Number.isFinite(a) || !Number.isFinite(b))
                            return a === b;
                        return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
                    }

                    /* 开发索引 verifyProgram · 用参考采样对照引擎原始求值，确认 WASM 编译结果可用于绘制。 */
                    function verifyProgram(engine, fn, rec) {
                        const argc = rec.argNames.length;
                        const lanes = [];
                        for (let k = 0; k < argc; k++) {
                            const lane = f64Scratch('probe-arg' + k, PROBE_COUNT);
                            for (let i = 0; i < PROBE_COUNT; i++) {
                                lane.view[i] = PROBE_VALUES[(i * (k + 1) * 7 + k * 3) % PROBE_VALUES.length];
                            }
                            lanes.push(lane.ptr);
                        }
                        const out = f64Scratch('probe-out', PROBE_COUNT);
                        evalPtrs(rec, lanes, PROBE_COUNT, out.ptr, 0);
                        refreshViews();
                        const advMap = engine.calcJSUtils.getAdvancedFuncsMap();
                        for (let i = 0; i < PROBE_COUNT; i++) {
                            const argv = [];
                            for (let k = 0; k < argc; k++)
                                argv.push(state.f64[(lanes[k] >> 3) + i]);
                            let want;
                            try {
                                want = fn(...argv, engine.variables, Math, advMap);
                            } catch (e) {
                                want = NaN;
                            }
                            const got = state.f64[(out.ptr >> 3) + i];
                            if (typeof want !== 'number' || !probeMatches(got, want)) {
                                console.debug('[archcore] probe mismatch, keeping JS path:', rec.source, argv, got, want);
                                return false;
                            }
                        }
                        return true;
                    }

                    /* 开发索引 programFor · 选择合适的 WASM 数学快路径。 */
                    function programFor(engine, fn) {
                        if (!state.ready || typeof fn !== 'function')
                            return null;
                        const meta = fn.archSource;
                        if (!meta)
                            return null;
                        let rec = fn.archProgram;
                        if (rec === undefined) {
                            rec = null;
                            const advRe = /__advanced__\.([A-Za-z_$][\w$]*)/g;
                            let m;
                            let ok = true;
                            while ((m = advRe.exec(meta.body)) !== null) {
                                if (!advancedIsPristine(engine, m[1])) {
                                    ok = false;
                                    break;
                                }
                            }
                            if (ok) {
                                try {
                                    rec = compileProgram(meta.body, meta.args, meta.params);
                                } catch (e) {
                                    console.warn('[archcore] compile failed:', e);
                                    rec = null;
                                }
                            }
                            try {
                                fn.archProgram = rec;
                            } catch (e) {}
                        }
                        if (!rec || !rec.handle || rec.rejected)
                            return null;
                        if (!setParams(rec, engine.variables))
                            return null;
                        if (!rec.verified) {
                            if (!verifyProgram(engine, fn, rec)) {
                                rec.rejected = true;
                                return null;
                            }
                            rec.verified = true;
                            setParams(rec, engine.variables);
                        }
                        return rec;
                    }

                    function programForZView(engine, fn, outputZ=false) {
                        const height = (engine.offset3D.z || 0) * engine.scale3D;
                        if (!height) return programFor(engine, fn);
                        const meta = fn?.archSource;
                        if (!meta || meta.args.length !== 3 || meta.args[2] !== 'z' || /__arch(?:sum|prod|int)/.test(meta.body)) return null;
                        let cached = fn.archZView;
                        if (!cached || cached.height !== height || cached.outputZ !== outputZ) {
                            const translated = (x, y, z, variables, math, advanced) => fn(x, y, z + height, variables, math, advanced) - (outputZ ? height : 0);
                            const body = meta.body.replace(/(?<![\w$.])z(?![\w$])/g, `(z+(${height}))`);
                            translated.archSource = {...meta, body: outputZ ? `(${body})-(${height})` : body};
                            cached = fn.archZView = {height, outputZ, translated};
                        }
                        return programFor(engine, cached.translated);
                    }

                    /* [06.04] 向量求值与核心接口
                     * 提供指针批量求值、仿射采样及核心能力访问。
                     */
                    function evalPtrs(rec, argPtrs, n, outPtr, flags) {
                        const tablePtr = scratchPtr('argtable', 32);
                        refreshViews();
                        for (let k = 0; k < 8; k++)
                            state.i32[(tablePtr >> 2) + k] = argPtrs[k] || 0;
                        return state.ex.ac_eval(rec.handle, tablePtr, n, outPtr, flags);
                    }

                    function evalAffine(rec, spec, n, flags, outName) {
                        const argc = rec.argNames.length;
                        const specBuf = f64Scratch('affine-spec', Math.max(argc, 1) * 4);
                        for (let k = 0; k < argc; k++) {
                            const s = spec[k] || [0, 0, 1, 0];
                            specBuf.view[k * 4] = s[0];
                            specBuf.view[k * 4 + 1] = s[1];
                            specBuf.view[k * 4 + 2] = s[2] || 1;
                            specBuf.view[k * 4 + 3] = s[3] || 0;
                        }
                        const out = f64Scratch(outName || 'affine-out', Math.max(n, 1));
                        state.ex.ac_eval_affine(rec.handle, specBuf.ptr, n, out.ptr, flags);
                        refreshViews();
                        return state.f64.subarray(out.ptr >> 3, (out.ptr >> 3) + n);
                    }

                    return {
                        FLAG_STRICT_POW,
                        state,
                        init,
                        get ready() {
                            return state.ready;
                        },
                        get active() {
                            return state.ready;
                        },
                        get enabled() {
                            return true;
                        },
                        onReady(cb) {
                            if (state.ready || state.failed)
                                cb(state.ready);
                            else
                                readyCallbacks.push(cb);
                        },
                        get exports() {
                            return state.ex;
                        },
                        refreshViews,
                        views() {
                            refreshViews();
                            return state;
                        },
                        scratchPtr,
                        f64Scratch,
                        compileProgram,
                        setParams,
                        programFor,
                        programForZView,
                        advancedIsPristine,
                        evalPtrs,
                        evalAffine,
                        lastError,
                        lg(x) {
                            return state.logOps ? state.logOps.ac_lg(x) : Math.log10(x);
                        },
                        log(x) {
                            return state.logOps ? state.logOps.ac_log(x) : Math.log10(x);
                        },
                        logbase(base, x) {
                            return state.logOps ? state.logOps.ac_logbase(base, x) : Math.log(x) / Math.log(base);
                        },
                        logb(base, x) {
                            return state.logOps ? state.logOps.ac_logb(base, x) : Math.log(x) / Math.log(base);
                        },
                        programCount() {
                            return programs.size;
                        },

                        kernels: {},
                    };
                }
                )();

                window.ArchCore = ArchCore;

                (function() {

                    /* [06.05] 二维显式与参数曲线加速
                     * 生成显式函数顶点、断点检查样本和参数曲线缓存。
                     */
                    function explicitSamples(engine, funcEntry, cssWidth, cssHeight) {
                        if (engine.scaleX !== engine.scale || engine.scaleY !== engine.scale) return false;
                        if (!ArchCore.active)
                            return false;
                        if (funcEntry.plotType !== 'y' && funcEntry.plotType !== 'x')
                            return false;
                        const rec = ArchCore.programFor(engine, funcEntry.func);
                        if (!rec || rec.argNames.length !== 1)
                            return false;

                        const entryThickness = engine.getPlotEntryThickness(funcEntry);
                        const useQuads = entryThickness > 1.5;
                        const lineThicknessMath = useQuads ? (entryThickness / engine.scale) : (1.5 / engine.scale);
                        const isYType = funcEntry.plotType === 'y';
                        const explicitPrecisionSliderValue = engine.explicitPrecisionSlider ? engine.explicitPrecisionSlider.options.value : 2;
                        const modernBreaks = engine.get2DBreakpointProbeLimit() > 0;
                        const inspectSamples = modernBreaks && (engine.adaptivePlottingEnabled || !engine.isContinuousImplicitFunction(funcEntry));

                        const ex = ArchCore.exports;
                        const count = ex.ac_explicit2d_run(rec.handle, isYType ? 0 : 1, cssWidth, cssHeight, engine.offset.x, engine.offset.y, engine.scale, engine.canvas.clientWidth, engine.canvas.clientHeight, engine.adaptivePlottingEnabled ? 1 : 0, modernBreaks ? 0 : 1, !modernBreaks && engine.adaptiveExtendEnabled ? 1 : 0, engine.explicitPrecisionStep, explicitPrecisionSliderValue, lineThicknessMath, useQuads ? 1 : 0, 0);
                        if (count < 0)
                            return false;

                        const vptr = ex.ac_explicit2d_vertices_ptr();
                        const vlen = ex.ac_explicit2d_vertices_len();
                        const pptr = ex.ac_explicit2d_points_ptr();
                        const plen = ex.ac_explicit2d_points_len();
                        const views = ArchCore.views();

                        funcEntry.webglVertices = inspectSamples ? null : new Float32Array(views.f32.subarray(vptr >> 2, (vptr >> 2) + vlen));
                        const f64 = views.f64;
                        const points = inspectSamples ? [] : null;
                        for (let i = 0; i < plen; i += 2) {
                            const point = {
                                x: f64[(pptr >> 3) + i],
                                y: f64[(pptr >> 3) + i + 1]
                            };
                            engine.plottedFunctionPoints.push(point);
                            if (points)
                                points.push(point);
                        }
                        if (points) {
                            if (!isYType)
                                points.reverse();
                            funcEntry.webglVertices = engine._buildExplicitVertices(points, funcEntry, cssWidth, cssHeight);
                        }
                        return true;
                    }

                    function parametricCache(engine, funcEntry) {
                        if (funcEntry.parametricParameters)
                            return false;
                        if (!ArchCore.active)
                            return false;
                        const recX = ArchCore.programFor(engine, funcEntry.funcX);
                        if (!recX || recX.argNames.length !== 1)
                            return false;
                        const recY = ArchCore.programFor(engine, funcEntry.funcY);
                        if (!recY || recY.argNames.length !== 1)
                            return false;

                        const ex = ArchCore.exports;
                        const count = ex.ac_parametric_cache_run(recX.handle, recY.handle, engine.tmin, engine.tmax, engine.explicitPrecisionStep, 0);
                        if (count < 0)
                            return false;

                        const cptr = ex.ac_parametric_cache_ptr();
                        const clen = ex.ac_parametric_cache_len();
                        const pptr = ex.ac_parametric_cache_plotted_ptr();
                        const plen = ex.ac_parametric_cache_plotted_len();
                        const {f64} = ArchCore.views();

                        const cachedPoints = new Array(clen / 2);
                        for (let i = 0, j = 0; i < clen; i += 2,
                        j++) {
                            const x = f64[(cptr >> 3) + i];
                            const y = f64[(cptr >> 3) + i + 1];
                            cachedPoints[j] = Number.isNaN(x) ? null : {
                                x,
                                y
                            };
                        }
                        funcEntry.cachedPoints = cachedPoints;
                        for (let i = 0; i < plen; i += 2) {
                            engine.plottedFunctionPoints.push({
                                x: f64[(pptr >> 3) + i],
                                y: f64[(pptr >> 3) + i + 1]
                            });
                        }
                        return true;
                    }

                    ArchCore.kernels.explicitSamples = explicitSamples;
                    ArchCore.kernels.parametricCache = parametricCache;
                }
                )();

                (function() {

                    /* [06.06] 三维切片与曲线加速
                     * 映射曲线类型和切片轴，生成切片、平面隐式图形及三维曲线。
                     */
                    function slicePlotTypeCode(plotType) {
                        if (plotType === 'z')
                            return 0;
                        if (plotType === 'x3d')
                            return 1;
                        if (plotType === 'y3d')
                            return 2;
                        if (plotType === 'implicit3d')
                            return 3;
                        return -1;
                    }
                    function sliceAxisCode(axis) {
                        if (axis === 'x')
                            return 0;
                        if (axis === 'y')
                            return 1;
                        if (axis === 'z')
                            return 2;
                        return -1;
                    }
                    function signCode(sign) {
                        switch (sign) {
                        case '=':
                            return 0;
                        case '>=':
                            return 1;
                        case '<=':
                            return 2;
                        case '>':
                            return 3;
                        case '<':
                            return 4;
                        default:
                            return 0;
                        }
                    }

                    function slice3d(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (!ArchCore.active)
                            return false;
                        const plotTypeCode = slicePlotTypeCode(entry.plotType);
                        const axisCode = sliceAxisCode(entry.sliceAxis);
                        if (plotTypeCode < 0 || axisCode < 0)
                            return false;
                        const rec = ArchCore.programForZView(engine, entry.func, entry.plotType === 'z');
                        if (!rec || rec.argNames.length !== 3)
                            return false;

                        const mcRes = Math.max(10, Math.min(200, Math.floor(250 / engine.implicitPrecisionStep)));
                        const entryThickness = engine.highPerformancePlottingEnabled ? 1 : (entry.thickness ?? 3);
                        const useThickLines = entryThickness > 1.5;

                        const ex = ArchCore.exports;
                        const floatLen = ex.ac_flat3d_slice_run(rec.handle, plotTypeCode, mcRes, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, axisCode, entry.sliceVal - (entry.sliceAxis === 'z' ? (engine.offset3D.z || 0) * engine.scale3D : 0), useThickLines ? 1 : 0, ArchCore.FLAG_STRICT_POW);
                        if (floatLen < 0)
                            return false;

                        const stride = useThickLines ? 7 : 3;
                        const count = floatLen / stride;
                        if (count > 0) {
                            const ptr = ex.ac_flat3d_slice_verts_ptr();
                            const f32 = ArchCore.views().f32;

                            const verts = f32.subarray(ptr >> 2, (ptr >> 2) + floatLen);
                            const gl = engine.gl;
                            const vbo = gl.createBuffer();
                            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                            gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
                            const pickVertices=vbo.data || verts.slice();
                            engine.cache3D.lines.set(index, {
                                pickVertices,pickStride:useThickLines?7:3,centers:!useThickLines?pickVertices:null,
                                vbo,
                                count,
                                color: entry.color,
                                mode: useThickLines ? gl.TRIANGLES : gl.LINES,
                                thickness: entryThickness,
                                isThick: useThickLines,
                            });
                        }
                        return true;
                    }

                    function flatImplicit3d(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (engine.offset3D.z) return false;
                        if (!ArchCore.active)
                            return false;
                        if (entry.plotType !== 'implicit')
                            return false;
                        const rec = ArchCore.programFor(engine, entry.func);
                        if (!rec || rec.argNames.length !== 2)
                            return false;

                        const mcRes = Math.max(10, Math.min(200, Math.floor(250 / engine.implicitPrecisionStep)));
                        const entryThickness = engine.highPerformancePlottingEnabled ? 1 : (entry.thickness ?? 3);
                        const useThickLines = entryThickness > 1.5;
                        const effectiveSign = entry.sign || '=';
                        const sCode = signCode(effectiveSign);
                        const autoBreak = engine.autoBreakpointDetectionEnabled ? 1 : 0;

                        const ex = ArchCore.exports;
                        const ok = ex.ac_flat3d_implicit_run(rec.handle, mcRes, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, sCode, autoBreak, useThickLines ? 1 : 0, ArchCore.FLAG_STRICT_POW);
                        if (ok < 0)
                            return false;

                        const lineLen = ex.ac_flat3d_implicit_lines_len();
                        const linePtr = ex.ac_flat3d_implicit_lines_ptr();
                        const fillLen = ex.ac_flat3d_implicit_fill_verts_len();
                        const fillPtr = ex.ac_flat3d_implicit_fill_verts_ptr();
                        const normLen = ex.ac_flat3d_implicit_fill_norms_len();
                        const normPtr = ex.ac_flat3d_implicit_fill_norms_ptr();
                        const f32 = ArchCore.views().f32;
                        const gl = engine.gl;

                        {
                            const verts = f32.subarray(linePtr >> 2, (linePtr >> 2) + lineLen);
                            const vbo = gl.createBuffer();
                            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                            gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
                            const stride = useThickLines ? 7 : 3;
                            const pickVertices=vbo.data || verts.slice();
                            engine.cache3D.lines.set(index, {
                                pickVertices,pickStride:useThickLines?7:3,centers:!useThickLines?pickVertices:null,
                                vbo,
                                count: lineLen / stride,
                                color: entry.color,
                                mode: useThickLines ? gl.TRIANGLES : gl.LINES,
                                thickness: entryThickness,
                                isThick: useThickLines,
                            });
                        }

                        if (fillLen > 0) {
                            const verts = f32.subarray(fillPtr >> 2, (fillPtr >> 2) + fillLen);
                            const norms = f32.subarray(normPtr >> 2, (normPtr >> 2) + normLen);
                            const vbo = gl.createBuffer();
                            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                            gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
                            const nbo = gl.createBuffer();
                            gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
                            gl.bufferData(gl.ARRAY_BUFFER, norms, gl.STATIC_DRAW);
                            engine.cache3D.meshes.set(index, {
                                pickVertices:vbo.data||verts.slice(),
                                pickNormals:nbo.data||norms.slice(),
                                vbo,
                                nbo,
                                count: fillLen / 3,
                                color: entry.color
                            });
                        }

                        return true;
                    }

                    function curves3d(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (engine.offset3D.z) return false;
                        if (entry.parametricParameters)
                            return false;
                        if (!ArchCore.active)
                            return false;
                        const plotType = entry.plotType;
                        const entryThickness = engine.highPerformancePlottingEnabled ? 1 : (entry.thickness ?? 3);
                        const useThickLines = entryThickness > 1.5;
                        const ex = ArchCore.exports;
                        let floatLen;
                        let getPtr;

                        if (plotType === 'parametric' || plotType === 'parametric3d') {
                            const recX = ArchCore.programFor(engine, entry.funcX);
                            const recY = ArchCore.programFor(engine, entry.funcY);
                            if (!recX || !recY || recX.argNames.length !== 1 || recY.argNames.length !== 1)
                                return false;
                            let handleZ = 0;
                            if (plotType === 'parametric3d') {
                                const recZ = ArchCore.programFor(engine, entry.funcZ);
                                if (!recZ || recZ.argNames.length !== 1)
                                    return false;
                                handleZ = recZ.handle;
                            }
                            const numSteps = Math.max(100, Math.floor(engine.explicitPrecisionStep * 200));
                            floatLen = ex.ac_flat3d_parametric_run(recX.handle, recY.handle, handleZ, numSteps, engine.tmin, engine.tmax, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, useThickLines ? 1 : 0, ArchCore.FLAG_STRICT_POW);
                            if (floatLen < 0)
                                return false;
                            getPtr = ex.ac_flat3d_parametric_verts_ptr;
                        } else if (plotType === 'y' || plotType === 'x') {
                            const rec = ArchCore.programFor(engine, entry.func);
                            if (!rec || rec.argNames.length !== 1)
                                return false;
                            const numSteps = Math.max(100, Math.floor(engine.explicitPrecisionStep * 200));
                            const isYType = plotType === 'y' ? 1 : 0;
                            floatLen = ex.ac_flat3d_xy_run(rec.handle, isYType, numSteps, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, useThickLines ? 1 : 0, ArchCore.FLAG_STRICT_POW);
                            if (floatLen < 0)
                                return false;
                            getPtr = ex.ac_flat3d_xy_verts_ptr;
                        } else {
                            return false;
                        }

                        const stride = useThickLines ? 7 : 3;
                        const count = floatLen / stride;

                        {
                            const ptr = getPtr();
                            const f32 = ArchCore.views().f32;

                            const verts = f32.subarray(ptr >> 2, (ptr >> 2) + floatLen);
                            const gl = engine.gl;
                            const vbo = gl.createBuffer();
                            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                            gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
                            const pickVertices=vbo.data || verts.slice();
                            engine.cache3D.lines.set(index, {
                                pickVertices,pickStride:useThickLines?7:3,centers:!useThickLines?pickVertices:null,
                                vbo,
                                count,
                                color: entry.color,
                                mode: useThickLines ? gl.TRIANGLES : gl.LINES,
                                thickness: entryThickness,
                                isThick: useThickLines,
                            });
                        }
                        return true;
                    }

                    ArchCore.kernels.slice3d = slice3d;
                    ArchCore.kernels.flatImplicit3d = flatImplicit3d;
                    ArchCore.kernels.curves3d = curves3d;
                }
                )();

                (function() {

                    /* [06.07] 二维隐式分块加速
                     * 为隐式关系生成分块数据，并衔接边界、填充和缓存处理。
                     */
                    function plotTypeCode(pt) {
                        if (pt === 'implicit')
                            return 0;

                        if (pt === 'implicit3d' || pt === 'z')
                            return 1;

                        if (pt === 'x3d')
                            return 2;

                        if (pt === 'y3d')
                            return 3;

                        return 0;
                    }

                    function signCode(sign) {
                        switch (sign) {
                        case '=':
                            return 0;

                        case '>=':
                            return 1;

                        case '<=':
                            return 2;

                        case '>':
                            return 3;

                        case '<':
                            return 4;

                        default:
                            return 0;
                        }
                    }

                    /* 开发索引 implicitBlock · 按数学坐标计算二维分块区域，同时将采样结果按绘图要求组织。 */
                    function implicitBlock(engine, cellCenterXMath, cellCenterYMath, unitStep) {
                        if (!ArchCore.active)
                            return false;
                        const ex = ArchCore.exports;

                        engine.implicttempdata.length = 0;
                        const cellSizeInPixels = unitStep * Math.max(engine.scaleX,engine.scaleY);
                        let implictjump = Math.ceil(cellSizeInPixels / engine.implicitPrecisionStep);
                        if (implictjump <= 0)
                            implictjump = 1;
                        engine.implictjump = implictjump;
                        const numPoints1D = implictjump + 1;
                        const subCellStepMath = unitStep / implictjump;
                        const cellMinXMath = cellCenterXMath - unitStep / 2;
                        const cellMaxYMath = cellCenterYMath + unitStep / 2;

                        const implicitFunctions = (engine._implicitEvaluationEntries || engine.entries).filter(e => e.type === 'function' && (e.plotType === 'implicit' || e.plotType === 'implicit3d' || e.plotType === 'z' || e.plotType === 'x3d' || e.plotType === 'y3d') && e.func && !e.compilationError && (e.visible || engine.showHiddenMath) && (engine.overlayDrawingEnabled || !['implicit3d', 'z', 'x3d', 'y3d'].includes(e.plotType)));
                        if (implicitFunctions.length === 0)
                            return true;

                        const nFuncs = implicitFunctions.length;
                        const origIndex = new Array(nFuncs);
                        const handlesArr = new Int32Array(nFuncs);
                        const plotTypesArr = new Int32Array(nFuncs);
                        const signsArr = new Int32Array(nFuncs);
                        const hybrid = [];

                        for (let f = 0; f < nFuncs; f++) {
                            const entry = implicitFunctions[f];
                            origIndex[f] = engine.entries.indexOf(entry);
                            plotTypesArr[f] = plotTypeCode(entry.plotType);
                            signsArr[f] = signCode(entry.sign);
                            const rec = ArchCore.programFor(engine, entry.func);
                            if (rec) {
                                handlesArr[f] = rec.handle;
                            } else {
                                handlesArr[f] = 0;
                                hybrid.push({
                                    f: f,
                                    entry: entry,
                                    plotType: entry.plotType
                                });
                            }
                        }

                        const valuesPtr = ex.ac_implicit2d_values_ptr(nFuncs, numPoints1D);
                        if (!valuesPtr)
                            return false;
                        const hPtr = ArchCore.scratchPtr('implicit2d-handles', nFuncs * 4);
                        const ptPtr = ArchCore.scratchPtr('implicit2d-plotTypes', nFuncs * 4);
                        const snPtr = ArchCore.scratchPtr('implicit2d-signs', nFuncs * 4);

                        let views = ArchCore.views();
                        views.i32.set(handlesArr, hPtr >> 2);
                        views.i32.set(plotTypesArr, ptPtr >> 2);
                        views.i32.set(signsArr, snPtr >> 2);

                        if (hybrid.length > 0) {
                            const xs = new Float64Array(numPoints1D);
                            const ys = new Float64Array(numPoints1D);
                            for (let i = 0; i < numPoints1D; i++) {
                                xs[i] = cellMinXMath + i * subCellStepMath;
                                ys[i] = cellMaxYMath - i * subCellStepMath;
                            }

                            const baseMap = engine.calcJSUtils.getAdvancedFuncsMap();
                            const advancedFuncsMap = Object.assign({}, baseMap);
                            const originalPow = advancedFuncsMap.pow;
                            advancedFuncsMap.pow = (a, b) => {
                                if (a < 0 && Math.abs(b - Math.round(b)) > 1e-10)
                                    return NaN;
                                return originalPow(a, b);
                            }
                            ;
                            const gN = numPoints1D * numPoints1D;
                            const f64 = views.f64;

                            const base = valuesPtr >> 3;
                            for (let h = 0; h < hybrid.length; h++) {
                                const funcEntry = hybrid[h].entry;
                                const plotType = hybrid[h].plotType;
                                const sliceBase = base + hybrid[h].f * gN;
                                for (let iy = 0; iy < numPoints1D; iy++) {
                                    const y = ys[iy];
                                    const rowBase = sliceBase + iy * numPoints1D;
                                    for (let ix = 0; ix < numPoints1D; ix++) {
                                        const x = xs[ix];
                                        let value = NaN;
                                        try {
                                            if (plotType === 'implicit3d' || plotType === 'z') {
                                                value = funcEntry.func(x, y, 0, engine.variables, Math, advancedFuncsMap);
                                            } else if (plotType === 'x3d') {
                                                const val = funcEntry.func(0, y, 0, engine.variables, Math, advancedFuncsMap);
                                                value = x - val;
                                            } else if (plotType === 'y3d') {
                                                const val = funcEntry.func(x, 0, 0, engine.variables, Math, advancedFuncsMap);
                                                value = y - val;
                                            } else {
                                                value = funcEntry.func(x, y, engine.variables, Math, advancedFuncsMap);
                                            }
                                        } catch (e) {
                                            value = NaN;
                                        }
                                        f64[rowBase + ix] = Number.isFinite(value) ? value : NaN;
                                    }
                                }
                            }
                        }

                        const ok = ex.ac_implicit2d_run(nFuncs, numPoints1D, subCellStepMath, cellMinXMath, cellMaxYMath, unitStep, engine.scale, engine.implicitPrecisionStep, 0, hPtr, ptPtr, snPtr, ArchCore.FLAG_STRICT_POW);
                        if (!ok)
                            return false;

                        views = ArchCore.views();

                        const gridLength = numPoints1D * numPoints1D;
                        const grid = views.f64.subarray(valuesPtr >> 3, (valuesPtr >> 3) + nFuncs * gridLength);
                        const segmentFilters = implicitFunctions.map( (entry, f) => engine.createImplicitSegmentFilter(entry, cellMinXMath, cellMaxYMath, subCellStepMath, numPoints1D, (ix, iy) => grid[f * gridLength + iy * numPoints1D + ix]));
                        const segCount = ex.ac_implicit2d_seg_count();
                        if (segCount > 0) {
                            const segCoordsPtr = ex.ac_implicit2d_seg_coords_ptr();
                            const segFuncPtr = ex.ac_implicit2d_seg_func_ptr();
                            const coords = views.f64.subarray(segCoordsPtr >> 3, (segCoordsPtr >> 3) + segCount * 4);
                            const funcs = views.i32.subarray(segFuncPtr >> 2, (segFuncPtr >> 2) + segCount);
                            const plotData = engine.implictplotdata;
                            const points = engine.plottedFunctionPoints;
                            for (let i = 0; i < segCount; i++) {
                                const o = i * 4;
                                const x1 = coords[o]
                                  , y1 = coords[o + 1]
                                  , x2 = coords[o + 2]
                                  , y2 = coords[o + 3];
                                const filter = segmentFilters[funcs[i]];
                                if (filter && !filter(x1, y1, x2, y2))
                                    continue;
                                const oi = origIndex[funcs[i]];
                                plotData.push([x1, y1, x2, y2, oi]);
                                points.push({
                                    x: x1,
                                    y: y1
                                });
                                points.push({
                                    x: x2,
                                    y: y2
                                });
                            }
                        }

                        const fillCount = ex.ac_implicit2d_fill_count();
                        if (fillCount > 0) {
                            const fillCoordsPtr = ex.ac_implicit2d_fill_coords_ptr();
                            const fillFuncPtr = ex.ac_implicit2d_fill_func_ptr();
                            const coords = views.f64.subarray(fillCoordsPtr >> 3, (fillCoordsPtr >> 3) + fillCount * 6);
                            const funcs = views.i32.subarray(fillFuncPtr >> 2, (fillFuncPtr >> 2) + fillCount);
                            for (let i = 0; i < fillCount; i++) {
                                const oi = origIndex[funcs[i]];
                                let arr = engine.implicitFillData.get(oi);
                                if (!arr) {
                                    arr = [];
                                    engine.implicitFillData.set(oi, arr);
                                }
                                const o = i * 6;
                                arr.push(coords[o], coords[o + 1], coords[o + 2], coords[o + 3], coords[o + 4], coords[o + 5]);
                            }
                        }

                        return true;
                    }

                    ArchCore.kernels.implicitBlock = implicitBlock;
                }
                )();

                (function() {

                    /* [06.08] 三维网格与曲面加速
                     * 上传网格，生成隐式曲面、拉伸体、显式表面和带状曲线，并在核心就绪时刷新已有绘图。
                     */
                    function uploadMesh(engine, index, entry, vptr, vlen, nptr, nlen) {
                        if (vlen <= 0)
                            return;
                        const f32 = ArchCore.views().f32;

                        const vertsView = f32.subarray(vptr >> 2, (vptr >> 2) + vlen);
                        const normsView = f32.subarray(nptr >> 2, (nptr >> 2) + nlen);
                        const gl = engine.gl;
                        const vbo = gl.createBuffer();
                        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                        gl.bufferData(gl.ARRAY_BUFFER, vertsView, gl.STATIC_DRAW);
                        const nbo = gl.createBuffer();
                        gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
                        gl.bufferData(gl.ARRAY_BUFFER, normsView, gl.STATIC_DRAW);
                        engine.cache3D.meshes.set(index, {
                            pickVertices:vbo.data||vertsView.slice(),
                            pickNormals:nbo.data||normsView.slice(),
                            vbo,
                            nbo,
                            count: vlen / 3,
                            color: entry.color
                        });
                    }

                    function mcResFor(engine) {
                        return Math.max(10, Math.min(160, Math.floor(200 / engine.implicitPrecisionStep)));
                    }

                    function mcImplicit3d(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (!ArchCore.active)
                            return false;
                        const rec = ArchCore.programForZView(engine, entry.func, entry.plotType === 'z');
                        if (!rec || rec.argNames.length !== 3)
                            return false;

                        const mcRes = mcResFor(engine);
                        const ex = ArchCore.exports;
                        const ok = ex.ac_mc3d_implicit3d(rec.handle, mcRes, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, ArchCore.FLAG_STRICT_POW);
                        if (!ok)
                            return false;

                        const vptr = ex.ac_mc3d_vertices_ptr();
                        const vlen = ex.ac_mc3d_vertices_len();
                        const nptr = ex.ac_mc3d_normals_ptr();
                        const nlen = ex.ac_mc3d_normals_len();
                        uploadMesh(engine, index, entry, vptr, vlen, nptr, nlen);
                        return true;
                    }

                    function mcExtrusion(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (!ArchCore.active)
                            return false;
                        const rec = ArchCore.programFor(engine, entry.func);
                        if (!rec || rec.argNames.length !== 2)
                            return false;

                        const mcRes = mcResFor(engine);
                        const ex = ArchCore.exports;
                        const ok = ex.ac_mc3d_extrusion(rec.handle, mcRes, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, ArchCore.FLAG_STRICT_POW);
                        if (!ok)
                            return false;

                        const vptr = ex.ac_mc3d_vertices_ptr();
                        const vlen = ex.ac_mc3d_vertices_len();
                        const nptr = ex.ac_mc3d_normals_ptr();
                        const nlen = ex.ac_mc3d_normals_len();
                        uploadMesh(engine, index, entry, vptr, vlen, nptr, nlen);
                        return true;
                    }

                    ArchCore.kernels.mcImplicit3d = mcImplicit3d;
                    ArchCore.kernels.mcExtrusion = mcExtrusion;
                }
                )();

                (function() {

                    function depAxisFor(plotType) {
                        if (plotType === 'z')
                            return 0;
                        if (plotType === 'x3d')
                            return 1;
                        if (plotType === 'y3d')
                            return 2;
                        return -1;
                    }

                    function uploadMesh(engine, index, entry, vptr, vlen, nptr, nlen) {
                        if (vlen <= 0)
                            return;
                        const f32 = ArchCore.views().f32;

                        const vertsView = f32.subarray(vptr >> 2, (vptr >> 2) + vlen);
                        const normsView = f32.subarray(nptr >> 2, (nptr >> 2) + nlen);
                        const gl = engine.gl;
                        const vbo = gl.createBuffer();
                        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                        gl.bufferData(gl.ARRAY_BUFFER, vertsView, gl.STATIC_DRAW);
                        const nbo = gl.createBuffer();
                        gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
                        gl.bufferData(gl.ARRAY_BUFFER, normsView, gl.STATIC_DRAW);
                        engine.cache3D.meshes.set(index, {
                            pickVertices:vbo.data||vertsView.slice(),
                            pickNormals:nbo.data||normsView.slice(),
                            vbo,
                            nbo,
                            count: vlen / 3,
                            color: entry.color
                        });
                    }

                    /* 开发索引 surface3d · 采样参数曲面的顶点和法向并上传绘制数据。 */
                    function surface3d(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (!ArchCore.active)
                            return false;
                        const depAxis = depAxisFor(entry.plotType);
                        if (depAxis < 0)
                            return false;
                        const rec = ArchCore.programForZView(engine, entry.func, entry.plotType === 'z');
                        if (!rec || rec.argNames.length !== 3)
                            return false;

                        const resolution = Math.max(10, Math.floor(15 * engine.explicitPrecisionStep));
                        const ex = ArchCore.exports;
                        const count = ex.ac_surface3d_run(rec.handle, depAxis, resolution, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, engine.autoBreakpointDetectionEnabled ? 1 : 0, engine.explicitPrecisionStep, ArchCore.FLAG_STRICT_POW);
                        if (count < 0)
                            return false;

                        const vptr = ex.ac_surface3d_vertices_ptr();
                        const vlen = ex.ac_surface3d_vertices_len();
                        const nptr = ex.ac_surface3d_normals_ptr();
                        const nlen = ex.ac_surface3d_normals_len();
                        uploadMesh(engine, index, entry, vptr, vlen, nptr, nlen);
                        return true;
                    }

                    function ribbon3d(engine, entry, index, range) {
                        if (engine.scaleX3D !== engine.scale3D || engine.scaleY3D !== engine.scale3D || engine.scaleZ3D !== engine.scale3D) return false;
                        if (!ArchCore.active)
                            return false;
                        let axis;
                        if (entry.plotType === 'y')
                            axis = 0;
                        else if (entry.plotType === 'x')
                            axis = 1;
                        else
                            return false;
                        const rec = ArchCore.programFor(engine, entry.func);
                        if (!rec || rec.argNames.length !== 1)
                            return false;

                        const resolution = Math.max(10, Math.floor(15 * engine.explicitPrecisionStep));
                        const ex = ArchCore.exports;
                        const count = ex.ac_ribbon3d_run(rec.handle, axis, resolution, range, engine.offset3D.x, engine.offset3D.y, engine.scale3D, ArchCore.FLAG_STRICT_POW);
                        if (count < 0)
                            return false;

                        const vptr = ex.ac_ribbon3d_vertices_ptr();
                        const vlen = ex.ac_ribbon3d_vertices_len();
                        const nptr = ex.ac_ribbon3d_normals_ptr();
                        const nlen = ex.ac_ribbon3d_normals_len();
                        uploadMesh(engine, index, entry, vptr, vlen, nptr, nlen);
                        return true;
                    }

                    ArchCore.kernels.surface3d = surface3d;
                    ArchCore.kernels.ribbon3d = ribbon3d;
                }
                )();

                ArchCore.init();

                ArchCore.onReady( (ok) => {
                    const engine = window.archInstance;
                    if (!ok || !engine)
                        return;
                    try {
                        engine.clearPlotData();
                        if (engine.is3DMode)
                            engine.recalculate3D();
                        engine.requestDraw();
                    } catch (e) {
                        console.warn('[archcore] refresh failed', e);
                    }
                }
                );
            