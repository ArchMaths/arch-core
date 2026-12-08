(() => {
    'use strict';

    const format = 'arch-indexed-triangles-v1';
    const legacyFormat = 'arch-indexed-affine-triangles-v1';
    const legacyFov = 2 * Math.atan(324 / 843.6709651567994);

    function decodeLayers() {
        self.onmessage = async ({data: {layer, yUp}}) => {
            try {
                let compressed;
                if (Uint8Array.fromBase64) {
                    compressed = Uint8Array.fromBase64(layer.data);
                } else {
                    const base64 = atob(layer.data);
                    compressed = new Uint8Array(base64.length);
                    for (let i = 0; i < base64.length; i++) compressed[i] = base64.charCodeAt(i);
                }
                const points = 3 * layer.vertices, indices = 3 * layer.faces;
                const bytes = 5 * points + 4 * indices;
                const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
                const raw = new Uint8Array(bytes);
                let size = 0;
                while (true) {
                    const {done, value} = await reader.read();
                    if (done) break;
                    if (size + value.length > bytes) {
                        await reader.cancel();
                        throw new Error('网格解压数据超出声明长度');
                    }
                    raw.set(value, size);
                    size += value.length;
                }
                if (size !== bytes) throw new Error('网格数据长度错误');

                const positions = new Float32Array(points);
                const positionBits = new Uint32Array(positions.buffer);
                const word = (offset, stride) => raw[offset] | (raw[offset + stride] << 8) |
                    (raw[offset + 2 * stride] << 16) | (raw[offset + 3 * stride] << 24);
                for (let i = 0; i < points; i++) {
                    positionBits[i] = word(i, points);
                    if (!Number.isFinite(positions[i])) throw new Error('网格坐标必须为有限数');
                }
                const elements = new Uint32Array(indices);
                let vertex = 0;
                for (let i = 0; i < indices; i++) {
                    vertex += word(4 * points + i, indices);
                    if (vertex < 0 || vertex >= layer.vertices) throw new Error('网格顶点索引超出范围');
                    elements[i] = vertex;
                }
                const colors = new Uint8Array(points);
                const colorStart = 4 * (points + indices);
                for (let i = 0; i < layer.vertices; i++) {
                    colors[3 * i] = raw[colorStart + i];
                    colors[3 * i + 1] = raw[colorStart + layer.vertices + i];
                    colors[3 * i + 2] = raw[colorStart + 2 * layer.vertices + i];
                    if (yUp) {
                        const height = positions[3 * i + 1];
                        positions[3 * i + 1] = -positions[3 * i + 2];
                        positions[3 * i + 2] = height;
                    }
                }
                self.postMessage({positions, elements, colors}, [positions.buffer, elements.buffer, colors.buffer]);
            } catch (error) {
                self.postMessage({error: error.message});
            }
        };
    }

    function createProgram(gl) {
        const shaders = [];
        const compile = (type, code) => {
            const shader = gl.createShader(type);
            if (!shader) throw new Error('无法创建网格着色器');
            shaders.push(shader);
            gl.shaderSource(shader, code);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
            return shader;
        };
        const program = gl.createProgram();
        if (!program) throw new Error('无法创建网格绘图程序');
        try {
            gl.attachShader(program, compile(gl.VERTEX_SHADER, `
                attribute vec3 position;
                attribute vec3 color;
                uniform vec3 units, offset;
                uniform mat4 mvp;
                varying vec3 rgb;
                void main() {
                    gl_Position = mvp * vec4(position / units - offset, 1.0);
                    rgb = color;
                }`));
            gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
                precision mediump float;
                varying vec3 rgb;
                uniform float opacity;
                void main() { gl_FragColor = vec4(rgb, opacity); }`));
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
            return program;
        } catch (error) {
            gl.deleteProgram(program);
            throw error;
        } finally {
            for (const shader of shaders) gl.deleteShader(shader);
        }
    }

    class ArchWebGLMesh {
        static fromArchive(engine, state) {
            const key = state.webglMesh == null ? 'pondArchParametricAtlas' : 'webglMesh';
            const data = state[key];
            if (data == null) return null;
            const legacy = key === 'pondArchParametricAtlas';
            const count = value => Number.isSafeInteger(value) && value > 0;
            const validLayer = layer => layer && count(layer.vertices) && count(layer.faces) &&
                15 * layer.vertices + 12 * layer.faces <= 0x7fffffff &&
                typeof layer.data === 'string' && Number.isFinite(layer.opacity) &&
                layer.opacity >= 0 && layer.opacity <= 1;
            if (data.format !== (legacy ? legacyFormat : format) || !Array.isArray(data.layers) ||
                !data.layers.length || !data.layers.every(validLayer) ||
                data.layers.reduce((sum, layer) => sum + layer.faces, 0) !== data.faces) {
                engine.showTopPrompt('WebGL 网格存档格式无效', true);
                return null;
            }
            return new ArchWebGLMesh(engine, key, data, legacy);
        }

        constructor(engine, key, data, legacy) {
            this.engine = engine;
            this.key = key;
            this.data = data;
            this.yUp = legacy;
            this.fov = legacy ? legacyFov :
                (typeof data.cameraFovDegrees === 'number' && data.cameraFovDegrees >= 5 && data.cameraFovDegrees <= 150
                    ? data.cameraFovDegrees * Math.PI / 180 : null);
            const fallbackCount = Number.isSafeInteger(data.nativePreviewFaces) && data.nativePreviewFaces > 0
                ? data.nativePreviewFaces : 0;
            this.fallbackNumbers = new Set(Array.isArray(data.nativePreviewEntries) ? data.nativePreviewEntries :
                engine.entries.slice(0, fallbackCount).map(entry => entry.autoNumber).filter(Boolean));
            this.bindFallbackEntries();
            this.batches = [];
            this.ready = false;
        }

        bindFallbackEntries() {
            this.fallback = new Set(this.engine.entries.filter(entry => this.fallbackNumbers.has(entry.autoNumber)));
        }

        exportTo(state) {
            state[this.key] = this.fallbackNumbers.size
                ? {...this.data, nativePreviewEntries: [...this.fallbackNumbers]} : this.data;
        }

        hides(entry) {
            return this.ready && this.fallback.has(entry);
        }

        whenSettled() {
            return this.loadResult ?? Promise.resolve(this.ready);
        }

        load() {
            this.dispose();
            this.loadResult = new Promise(resolve => { this.finishLoad = resolve; });
            const engine = this.engine, gl = this.gl = engine.gl;
            try {
                this.vao = gl.getExtension('OES_vertex_array_object');
                if (!this.vao || !gl.getExtension('OES_element_index_uint'))
                    throw new Error('绘图设备不支持索引网格');
                this.program = createProgram(gl);
                this.attributes = ['position', 'color'].map(name => gl.getAttribLocation(this.program, name));
                this.uniforms = Object.fromEntries(['mvp', 'units', 'offset', 'opacity']
                    .map(name => [name, gl.getUniformLocation(this.program, name)]));

                const url = URL.createObjectURL(new Blob(['(', decodeLayers.toString(), ')()'], {type: 'text/javascript'}));
                let worker;
                try {
                    worker = this.worker = new Worker(url);
                } finally {
                    URL.revokeObjectURL(url);
                }
                worker.onerror = event => {
                    event.preventDefault();
                    if (this.worker === worker) this.fail(event.message || '网格解码失败');
                };
                worker.onmessage = ({data}) => {
                    if (this.worker !== worker || gl.isContextLost()) return;
                    if (data.error) return this.fail(data.error);
                    try {
                        const layer = this.data.layers[this.batches.length];
                        this.batches.push(this.upload(layer, data));
                        if (this.batches.length < this.data.layers.length) {
                            next();
                        } else {
                            worker.terminate();
                            this.worker = null;
                            this.ready = true;
                            engine.requestDraw();
                            this.finishLoad(true);
                            this.finishLoad = null;
                        }
                    } catch (error) {
                        this.fail(error.message);
                    }
                };
                const next = () => worker.postMessage({layer: this.data.layers[this.batches.length], yUp: this.yUp});
                next();
            } catch (error) {
                this.fail(error.message);
            }
        }

        fail(message) {
            this.dispose();
            this.engine.showTopPrompt('WebGL 网格加载失败：' + message, true, 5000);
            this.engine.requestDraw();
        }

        upload(layer, data) {
            const {gl, vao, attributes} = this;
            const previousVao = gl.getParameter(vao.VERTEX_ARRAY_BINDING_OES);
            const previousArray = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
            const binding = vao.createVertexArrayOES();
            if (!binding) throw new Error('无法创建网格顶点数组');
            const buffers = [];
            try {
                vao.bindVertexArrayOES(binding);
                for (const [index, array] of [data.positions, data.colors, data.elements].entries()) {
                    const target = index === 2 ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
                    const buffer = gl.createBuffer();
                    if (!buffer) throw new Error('无法创建网格缓冲区');
                    buffers.push(buffer);
                    gl.bindBuffer(target, buffer);
                    gl.bufferData(target, array, gl.STATIC_DRAW);
                    if (gl.getBufferParameter(target, gl.BUFFER_SIZE) !== array.byteLength)
                        throw new Error('网格缓冲区上传失败');
                    if (index !== 2) {
                        gl.vertexAttribPointer(attributes[index], 3, index === 0 ? gl.FLOAT : gl.UNSIGNED_BYTE,
                            index === 1, 0, 0);
                        gl.enableVertexAttribArray(attributes[index]);
                    }
                }
                return {layer, binding, buffers, count: data.elements.length};
            } catch (error) {
                vao.deleteVertexArrayOES(binding);
                for (const buffer of buffers) gl.deleteBuffer(buffer);
                throw error;
            } finally {
                vao.bindVertexArrayOES(previousVao);
                gl.bindBuffer(gl.ARRAY_BUFFER, previousArray);
            }
        }

        /* 开发索引 WebGL 网格绘制 · 隔离 VAO，并恢复混色、深度写入与着色器。 */
        draw(mvp) {
            if (!this.ready || this.gl.isContextLost()) return;
            const {gl, vao, program, uniforms, engine} = this;
            const previousVao = gl.getParameter(vao.VERTEX_ARRAY_BINDING_OES);
            const previousProgram = gl.getParameter(gl.CURRENT_PROGRAM);
            const blend = gl.isEnabled(gl.BLEND);
            const blendFactors = [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA]
                .map(pname => gl.getParameter(pname));
            const depthWrite = gl.getParameter(gl.DEPTH_WRITEMASK);
            try {
                gl.useProgram(program);
                gl.uniformMatrix4fv(uniforms.mvp, false, mvp);
                gl.uniform3f(uniforms.units, engine.scaleX3D, engine.scaleY3D, engine.scaleZ3D);
                gl.uniform3f(uniforms.offset, engine.offset3D.x, engine.offset3D.y, engine.offset3D.z || 0);
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                for (const {layer, binding, count} of this.batches) {
                    if (layer.visible === false || layer.opacity === 0) continue;
                    const transparent = layer.opacity < 1;
                    if (transparent) gl.enable(gl.BLEND);
                    else gl.disable(gl.BLEND);
                    gl.depthMask(!transparent);
                    gl.uniform1f(uniforms.opacity, layer.opacity);
                    vao.bindVertexArrayOES(binding);
                    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
                }
            } finally {
                vao.bindVertexArrayOES(previousVao);
                gl.useProgram(previousProgram);
                gl.depthMask(depthWrite);
                gl.blendFuncSeparate(...blendFactors);
                if (blend) gl.enable(gl.BLEND);
                else gl.disable(gl.BLEND);
            }
        }

        dispose() {
            this.finishLoad?.(false);
            this.finishLoad = null;
            this.worker?.terminate();
            this.worker = null;
            for (const {buffers, binding} of this.batches) {
                this.vao.deleteVertexArrayOES(binding);
                for (const buffer of buffers) this.gl.deleteBuffer(buffer);
            }
            if (this.program) this.gl.deleteProgram(this.program);
            this.program = null;
            this.batches = [];
            this.ready = false;
        }
    }

    window.ArchWebGLMesh = ArchWebGLMesh;
})();
