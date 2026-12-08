/* Arch Dev Tools 源码注释 · 扩展 Agent，包含存档分段读取、资源、帧与源码导航。 · SHA-256 ea4c149742e296b7dd057d779afd1208e22a1c1f751fe7d3bd720604597dd97e */
(() => {
    'use strict';

    const protocol = window.ArchAgentProtocol;
    const BaseAgentAPI = protocol.AgentAPI;
    const specs = protocol.specs;
    const vectors = window.ArchGammaVectors;
    const readOnlyTools = new Set([
        'archives.list', 'archives.read', 'attachments.open', 'attachments.release', 'canvas.capture', 'frames.get', 'objects.get', 'objects.list',
        'project.read', 'resources.list', 'settings.controls', 'settings.list', 'skills.list',
        'skills.read', 'source.list', 'source.read', 'source.search', 'state.get', 'script.get',
        'table.get', 'table.values', 'table.summary', 'table.regressions', 'tools.list', 'ui.buttons',
        'view.get', 'wait'
    ]);
    const isReadOnly = action => readOnlyTools.has(action.tool) ||
        (['table.settings', 'view.axes'].includes(action.tool) && Object.keys(action.args ?? {}).length === 0);
    Object.assign(specs, {
        'resources.list': [[], '列出当前工程、画布、上传附件、软件设置、说明书和源码的可读取入口'],
        'tools.list': [['prefix'], '列出工具名、参数和说明，可按前缀筛选'],
        'objects.list': [['query', 'type', 'offset', 'limit'], '搜索或分页读取对象；记住返回的 oN 和 nextOffset'],
        'objects.get': [['target'], '读取指定对象的表达式、数值、样式、帧和有效性'],
        'archives.list': [['scope', 'catalog', 'query', 'offset', 'limit'], '搜索或分页列出示例（examples）、公开云存档（public）、本账号云存档（mine，含私密）。目录有存档名称 title 和备注 remark。catalog 可在公开目录选 school 或 external'],
        'archives.read': [['scope', 'id', 'path', 'format', 'offset', 'limit', 'revision'], '按目录 id 读取指定存档。先用 index 查看实际字段及保存版本 savedVersion，旧版本结构可能不同。有 globalScript 时可按此路径读取源码。data 读选定集合实际值，raw 按 UTF-8 字节读原文。使用 nextOffset 和 archive.revision 续读'],
        'objects.create': [['expression', 'style'], '单个 Arch 对象。多边形用 polygon(名称,顶点数,点名...) 或 vector.draw；style 支持 color、visible、thickness，闭合多边形另支持 fill、fillColor、fillOpacity'],
        'objects.style': [['target', 'color', 'visible', 'thickness', 'fill', 'fillColor', 'fillOpacity'], '修改样式。多边形 fillOpacity 是 0–1，1 完全不透明；fillColor 可用 #RRGGBB'],
        'project.read': [['path', 'offset', 'limit'], '读取当前完整存档的数据。path 是键名和下标数组；空 path 列根键。可分页读取子项或长字符串'],
        'canvas.capture': [[], '主动取得当前坐标系截图，下轮以图片返回；可先用 frames.set 或 view.set 切换画面'],
        'frames.get': [[], '查询总帧数、当前帧、播放速度、播放状态和绑定表达式'],
        'frames.set': [['enabled', 'current', 'total', 'fps', 'playing', 'expression'], '修改逐帧播放设置；current 为 0 时显示所有帧，expression 为空时解除绑定'],
        'objects.frame': [['target', 'frame'], '设置对象显示在指定帧；0 为每帧都显示'],
        'settings.controls': [['offset', 'limit'], '列出所有设置和坐标系控件。也可指定 offset 和 limit 分页'],
        'settings.control': [['id', 'value'], '按 settings.controls 给出的 ID 操作对应的开关、下拉项、数值或分段控件'],
        'attachments.open': [['id', 'crop', 'keep'], '按 ID 读取附件，默认只回传一次。keep:true 在任务中保留参考图，crop:{x,y,width,height} 读局部'],
        'attachments.release': [['id'], '停止向后续回合发送已保留的参考图，必要时可重新打开'],
        'vector.fit': [['width', 'height', 'padding'], '按参考图尺寸建立等比 2D 视口、打开顺序绘图并关闭网格。对应 vector.draw 的 image 坐标'],
        'vector.draw': [['shapes', 'coordinates'], '分层绘制真实 Arch 多边形/点列。shapes:[{kind:"polygon"|"polyline",name?,points:[[x,y],...],fill?:"#RRGGBB",stroke?:"#RRGGBB",thickness?}]；image 向下为正，world 向上为正。数组后项覆盖前项'],
        'view.set': [['center', 'origin', 'unit', 'dimension', 'axisUnits', 'axisRatios', 'axisBounds', 'axesLocked'], '设置取景与比例。二维 origin:{x,y} 是原点的画布像素位置，center 是画布中心的数学坐标，两者任选；unit 为像素/单位'],
        'source.list': [[], '列出本发布版所有 HTML、JS、CSS 源码文件及行数'],
        'source.search': [['query', 'file', 'limit'], '在源码中按文字查找位置；返回短摘录和行号'],
        'source.read': [['file', 'line', 'offset', 'limit'], '读单个文件的一段。可指定起始行，后续用 nextOffset 继续；limit 为字节数']
    });
    const commonTools = ['resources.list', 'state.get', 'tools.list', 'objects.list', 'objects.get',
        'project.read', 'archives.list', 'archives.read', 'canvas.capture', 'frames.get', 'frames.set', 'objects.frame',
        'settings.list', 'settings.set', 'settings.controls', 'settings.control',
        'attachments.open', 'attachments.release', 'vector.fit', 'vector.draw', 'objects.style',
        'source.list', 'source.search', 'source.read', 'skills.list', 'skills.read',
        'objects.create', 'objects.edit', 'variables.set', 'view.set', 'view.axes'];

    const storage = Object.fromEntries(['getItem', 'setItem', 'removeItem'].map(method => [
        method, (key, ...args) => localStorage[method]('arch.gamma.' + key, ...args)
    ]));
    const record = value => value !== null && typeof value === 'object';
    const integer = (value, name, min, max = Number.MAX_SAFE_INTEGER) => {
        if (!Number.isSafeInteger(value) || value < min || value > max)
            throw new Error(name + ' 必须是 ' + min + ' 至 ' + max + ' 的整数');
        return value;
    };
    const pageLimit = (value, fallback) => {
        if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
        return typeof value === 'number' && value >= 1 ? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER) : fallback;
    };
    const boolean = (value, name) => {
        if (typeof value !== 'boolean') throw new Error(name + ' 必须是布尔值');
        return value;
    };
    const text = (value, name) => {
        if (typeof value !== 'string') throw new Error(name + ' 必须是字符串');
        return value;
    };
    const tool = name => ({name, args: specs[name][0], description: specs[name][1]});
    const settingsPanels = '#settings-panel, #axis-settings-panel';
    const controlSelector = 'input[id], select[id], .settings-segmented-control[id], .custom-slider-container[id]';

    function fieldSummary(value) {
        if (Array.isArray(value)) return {kind: 'array', length: value.length};
        if (record(value)) return {kind: 'object', length: Object.keys(value).length};
        if (typeof value === 'string' && value.length > 160) return {kind: 'string', length: value.length};
        return {kind: value === null ? 'null' : typeof value, value};
    }

    function page(items, offset, limit) {
        const next = Math.min(items.length, offset + limit);
        return {total: items.length, offset, limit, nextOffset: next < items.length ? next : null, items: items.slice(offset, next)};
    }

    function settingControls() {
        return [...document.querySelectorAll(settingsPanels)].flatMap(panel =>
            [...panel.querySelectorAll(controlSelector)]).filter(node =>
                !node.matches('input[type=hidden], input[type=file], input[type=button], input[type=password]'));
    }

    function describeControl(node) {
        const label = document.querySelector('label[for="' + CSS.escape(node.id) + '"]');
        const rowLabel = node.closest('.settings-item-row')?.querySelector('label');
        const info = {id: node.id, label: (label || rowLabel)?.textContent.trim() || node.id, disabled: !!node.disabled};
        if (node.matches('select'))
            return {...info, type: 'select', value: node.value, choices: [...node.options].map(item => ({
                value: item.value, label: item.textContent.trim(), disabled: item.disabled
            }))};
        if (node.matches('.settings-segmented-control'))
            return {...info, type: 'segment', choices: [...node.querySelectorAll('.ssc-item[data-value]')].map(item => ({
                value: item.dataset.value, label: item.textContent.trim(), selected: item.classList.contains('active')
            }))};
        if (node.sliderInstance) {
            const {value, min, max, step} = node.sliderInstance.options;
            return {...info, type: 'slider', value, min, max, step};
        }
        return {...info, type: node.type, value: node.type === 'checkbox' ? node.checked : node.value,
            ...(node.min !== undefined ? {min: node.min, max: node.max, step: node.step} : {})};
    }

    function setControl(id, value) {
        const node = settingControls().find(candidate => candidate.id === id);
        if (!node || node.disabled) throw new Error('找不到可编辑的设置控件，请先用 settings.controls 查询');
        if (node.matches('.settings-segmented-control')) {
            const option = [...node.querySelectorAll('.ssc-item[data-value]')].find(item => item.dataset.value === String(value));
            if (!option || option.disabled || option.getAttribute('aria-disabled') === 'true')
                throw new Error('分段取值不可用');
            option.click();
            return describeControl(node);
        }
        if (node.sliderInstance) {
            const {min, max} = node.sliderInstance.options;
            if (!Number.isFinite(value) || value < min || value > max) throw new Error('滑杆值超出范围');
            node.sliderInstance.setValue(value, true);
            return describeControl(node);
        }
        if (node.type === 'checkbox') {
            node.checked = boolean(value, 'value');
        } else if (node.matches('select')) {
            const chosen = [...node.options].find(option => option.value === String(value) && !option.disabled);
            if (!chosen) throw new Error('下拉选项不可用');
            node.value = chosen.value;
        } else if (['number', 'range', 'text'].includes(node.type)) {
            node.value = typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value, 'value');
            if (!node.validity.valid || (node.type === 'number' && node.value === '')) throw new Error('控件值无效');
        } else {
            throw new Error('控件类型请通过对应的 Arch 工具操作');
        }
        node.dispatchEvent(new Event('input', {bubbles: true}));
        node.dispatchEvent(new Event('change', {bubbles: true}));
        return describeControl(node);
    }

    /* 开发索引 prepareReference · Gamma 图片在本轮进入反馈前裁图并构造参考数据。 */
    async function prepareReference(item, crop, signal) {
        const image = new Image();
        image.src = item.data;
        await image.decode();
        protocol.abortCheck(signal);
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        item.width = width;
        item.height = height;
        if (crop === undefined) return {url: item.data, width, height};
        if (!crop || typeof crop !== 'object' || Array.isArray(crop)) throw new Error('crop 使用 {x,y,width,height}');
        const x = integer(crop.x, 'crop.x', 0, width - 1);
        const y = integer(crop.y, 'crop.y', 0, height - 1);
        const w = integer(crop.width, 'crop.width', 1, width - x);
        const h = integer(crop.height, 'crop.height', 1, height - y);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(image, x, y, w, h, 0, 0, w, h);
        return {url: canvas.toDataURL('image/png'), width: w, height: h, crop: {x, y, width: w, height: h}};
    }

    /* 开发索引 GammaAgentAPI · 补充 Gamma 任务工具。 */
    class GammaAgentAPI extends BaseAgentAPI {
        constructor(engine, request = {}) {
            super(engine);
            this.request = request;
            this.attachments = [];
            this.outgoing = {images: [], files: []};
            this.references = new Map();
        }

        describe(entry) {
            return {...super.describe(entry), ...(entry.gammaPolygonFill !== undefined ? {gammaPolygonFill: entry.gammaPolygonFill} : {})};
        }

        style(entry, args) {
            const {fill, fillColor, fillOpacity, ...standard} = args;
            const custom = fill !== undefined || fillColor !== undefined || fillOpacity !== undefined;
            const material = custom ? vectors.styleFill(entry, args) : undefined;
            if (typeof standard.color === 'string') {
                standard.color = vectors.color(standard.color);
            }
            super.style(entry, standard);
            if (custom) {
                entry.gammaPolygonFill = material;
                this.engine.requestDraw();
            }
            return this.describe(entry);
        }

        view() {
            const current = super.view();
            if (this.engine.is3DMode) return current;
            const {x, y} = this.engine.offset;
            const {width, height} = this.engine.canvas.getBoundingClientRect();
            return {...current, origin: {x, y}, viewport: {width, height}};
        }

        configureView(values) {
            const options = {...values};
            const twoD = (options.dimension ?? (this.engine.is3DMode ? '3d' : '2d')) === '2d';
            const ratios = options.axisRatios;
            if (twoD && options.unit !== undefined && options.axesLocked === true &&
                !options.axisUnits && !options.axisBounds && (!ratios || (ratios.x === 1 && ratios.y === 1))) {
                options.axisUnits = {x: options.unit, y: options.unit};
                delete options.unit;
                delete options.axisRatios;
            }
            if (options.origin !== undefined) {
                this.extensions().view.set(options);
                return this.view();
            }
            return this.setView(options);
        }

        settings() {
            return this.extensions().settings.list().filter(setting => setting.available !== false);
        }

        addAttachments(images, files) {
            for (const [kind, items] of [['image', images], ['file', files]]) {
                for (const media of items) {
                    const data = kind === 'image' ? media.url : media.data;
                    if (this.attachments.some(item => item.kind === kind && item.data === data)) continue;
                    this.attachments.push({id: 'attachment-' + (this.attachments.length + 1), kind,
                        name: media.name || ('参考图片 ' + (this.attachments.length + 1)), data, size: media.size});
                }
            }
        }

        resources() {
            return {
                canvas: {available: true, tool: 'canvas.capture'},
                project: {available: true, tool: 'project.read', rootPath: []},
                archives: {list: 'archives.list', read: 'archives.read',
                    scopes: {examples: '所有示例', public: '校内和外部公开云存档', mine: '当前账号的云存档，含私密'}},
                objects: {tool: 'objects.list'},
                settings: {tool: 'settings.list', controls: 'settings.controls'},
                frames: {tool: 'frames.get'},
                vector: {fit: 'vector.fit', draw: 'vector.draw'},
                source: {available: true, list: 'source.list', search: 'source.search', read: 'source.read'},
                documentation: {list: 'skills.list', read: 'skills.read'},
                attachments: this.attachments.map(({id, kind, name, size, width, height}) => ({
                    id, kind, name, size, width, height, retained: this.references.has(id)
                }))
            };
        }

        snapshot() {
            const engine = this.engine;
            const objects = {};
            for (const entry of engine.entries) {
                if (entry.type !== 'constant') objects[entry.type] = (objects[entry.type] || 0) + 1;
            }
            return {
                view: this.view(),
                objectCounts: objects,
                table: {rows: engine.statistics.rows.length, columns: engine.statistics.columns.length},
                frames: this.frames(),
                resources: this.resources()
            };
        }

        frames() {
            const e = this.engine;
            return {enabled: !!e.showPlaybackControls, current: e.currentFrame, total: e.totalFrames,
                fps: e.playbackFPS, playing: !!e.isFramePlaying, expression: e.frameExpr || ''};
        }

        setFrames(args) {
            const engine = this.engine;
            const current = this.frames();
            const total = args.total === undefined ? current.total : integer(args.total, 'total', 1);
            const frame = args.current === undefined ? Math.min(current.current, total) : integer(args.current, 'current', 0, total);
            const fps = args.fps === undefined ? current.fps : integer(args.fps, 'fps', 1);
            const expression = args.expression === undefined ? (args.current === undefined ? current.expression : '') :
                text(args.expression, 'expression').trim();
            const enabled = args.enabled === undefined ? current.enabled : boolean(args.enabled, 'enabled');
            const playing = args.playing === undefined ? current.playing && !expression : boolean(args.playing, 'playing');
            if (expression && playing) throw new Error('帧绑定表达式和手动播放不能同时开启');
            if (playing && !enabled) throw new Error('播放时请同时开启逐帧播放控件');
            if (args.enabled !== undefined) this.extensions().settings.set('showPlaybackControls', enabled);
            Object.assign(engine, {totalFrames: total, currentFrame: frame, playbackFPS: fps,
                frameExpr: expression, isFramePlaying: enabled && playing, frameAccumulator: 0,
                lastAnimationTime: performance.now()});
            engine.updateGlobalPlayState();
            engine.recalculateAll();
            engine.updateEntryList();
            engine.requestDraw();
            engine.pushSnapshot();
            return this.frames();
        }

        project(args) {
            const path = args.path ?? [];
            if (!Array.isArray(path) || path.some(key =>
                !(typeof key === 'string' || (Number.isSafeInteger(key) && key >= 0))))
                throw new Error('path 必须由键名和数组下标组成');
            let value = this.engine.exportStateObject();
            for (const key of path) {
                if (!record(value) || !Object.hasOwn(value, key)) throw new Error('存档没有这个路径；先查看上一级');
                value = value[key];
            }
            const offset = integer(args.offset ?? 0, 'offset', 0);
            if (typeof value === 'string') {
                const limit = pageLimit(args.limit, 1200);
                const end = Math.min(value.length, offset + limit);
                return {path, length: value.length, offset, nextOffset: end < value.length ? end : null, text: value.slice(offset, end)};
            }
            if (!record(value)) return {path, value};
            const keys = Object.keys(value);
            const entries = page(keys, offset, pageLimit(args.limit, 24));
            return {path, kind: Array.isArray(value) ? 'array' : 'object', ...entries,
                items: entries.items.map(key => ({key, ...fieldSummary(value[key])}))};
        }

        async requestResource(action, args, signal) {
            const {url, authHeaders} = this.request;
            if (!url || !authHeaders) throw new Error('资源工具需要连接 Gamma 接口');
            const query = new URLSearchParams({action});
            const options = {signal, cache: 'no-store'};
            if (action.startsWith('archives_')) {
                options.method = 'POST';
                options.headers = authHeaders({'Content-Type': 'application/json'});
                options.body = JSON.stringify(args);
            } else {
                query.set('build', document.documentElement.dataset.gammaBuild);
                for (const [key, value] of Object.entries(args)) query.set(key, value);
                options.headers = authHeaders();
            }
            const response = await fetch(url + '?' + query, options);
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.error || '资源读取失败');
            return data.result;
        }

        async openAttachment({id, crop, keep}, signal) {
            const item = this.attachments.find(media => media.id === id);
            if (!item) throw new Error('附件不存在，请先用 resources.list 查看编号');
            const info = {id, name: item.name, kind: item.kind};
            if (item.kind !== 'image') {
                if (crop !== undefined) throw new Error('crop 仅适用于图片');
                this.outgoing.files.push({name: item.name, data: item.data});
                return {...info, delivery: '下一轮附上文件'};
            }
            const retained = keep === undefined ? false : boolean(keep, 'keep');
            const {url, ...metadata} = await prepareReference(item, crop, signal);
            const key = crop === undefined ? id : id + ':' + [crop.x, crop.y, crop.width, crop.height].join(',');
            const ref = {url, ...info, ...metadata};
            if (retained) this.references.set(key, ref);
            else this.outgoing.images.push(ref);
            return {...info, ...metadata, retained, delivery: retained ? '参考图将在任务后续回合沿用' : '仅下一轮附上图片'};
        }

        releaseAttachment(id) {
            for (const [key, media] of this.references)
                if (media.id === id) this.references.delete(key);
            return {id, retained: false};
        }

        feedbackImages() {
            return [...this.references.values(), ...this.outgoing.images];
        }

        queueImage(url, metadata) {
            this.outgoing.images.push({url, ...metadata});
        }

        async execute(action, signal) {
            protocol.abortCheck(signal);
            const args = action.args;
            if (!Object.hasOwn(specs, action.tool)) throw new Error('未知工具：' + action.tool + '；可用 tools.list 查询');
            if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('args 必须是 JSON 对象');
            const extra = Object.keys(args).filter(field => !specs[action.tool][0].includes(field));
            if (extra.length) throw new Error(action.tool + ' 不支持 ' + extra.join('、') + '；支持的参数：' + specs[action.tool][0].join('、'));
            switch (action.tool) {
            case 'view.set': return this.configureView(args);
            case 'vector.fit': return vectors.fit(this, args);
            case 'vector.draw': return vectors.draw(this, args, signal);
            case 'objects.create': {
                const polygon = vectors.inlinePolygon(args.expression);
                if (polygon) return vectors.createInline(this, polygon, args.style, signal);
                return super.execute(action, signal);
            }
            case 'resources.list': return this.resources();
            case 'tools.list': {
                const prefix = text(args.prefix ?? '', 'prefix');
                return Object.keys(specs).filter(name => name.startsWith(prefix)).map(tool);
            }
            case 'objects.list': {
                const search = text(args.query ?? '', 'query').toLowerCase();
                const type = text(args.type ?? '', 'type');
                const entries = this.engine.entries.filter(entry => entry.type !== 'constant' &&
                    (!type || [entry.type, entry.geometryType, entry.plotType].includes(type)) &&
                    (!search || [entry.name, entry.expr, entry.autoNumber].some(item => String(item ?? '').toLowerCase().includes(search))));
                const result = page(entries, integer(args.offset ?? 0, 'offset', 0), pageLimit(args.limit, 12));
                return {...result, items: result.items.map(entry => this.describe(entry))};
            }
            case 'objects.get': {
                const entry = this.resolve(args.target);
                return {...this.describe(entry), frame: entry.displayFrame || 0};
            }
            case 'project.read': return this.project(args);
            case 'archives.list': return this.requestResource('archives_list', args, signal);
            case 'archives.read': return this.requestResource('archives_read', args, signal);
            case 'frames.get': return this.frames();
            case 'frames.set': return this.setFrames(args);
            case 'objects.frame': {
                const entry = this.resolve(args.target);
                entry.displayFrame = integer(args.frame, 'frame', 0, this.engine.totalFrames);
                this.engine.updateEntryList();
                this.engine.requestDraw();
                this.engine.pushSnapshot();
                return {target: this.id(entry), frame: entry.displayFrame};
            }
            case 'settings.controls': {
                const all = settingControls();
                const controls = page(all, integer(args.offset ?? 0, 'offset', 0), pageLimit(args.limit, all.length));
                return {...controls, items: controls.items.map(describeControl)};
            }
            case 'settings.control': return setControl(args.id, args.value);
            case 'canvas.capture': {
                const {url, frame, dimension} = await protocol.captureScreenshot(this.engine, signal);
                const metadata = {kind: 'canvas', id: action.id, frame, dimension};
                this.queueImage(url, metadata);
                return {...metadata, delivery: '下一轮附上这张坐标系截图'};
            }
            case 'attachments.open': return this.openAttachment(args, signal);
            case 'attachments.release': return this.releaseAttachment(args.id);
            case 'source.list': return this.requestResource('source_list', args, signal);
            case 'source.search': return this.requestResource('source_search', args, signal);
            case 'source.read': return this.requestResource('source_read', args, signal);
            default: return super.execute(action, signal);
            }
        }

        /* 开发索引 executeBatch · 串行执行操作包，记录幂等 ID 和执行结果。 */
        async executeBatch(packet, ledger, signal) {
            const results = [];
            let failedWrite;
            for (const action of packet.actions) {
                protocol.abortCheck(signal);
                const readOnly = isReadOnly(action);
                if (failedWrite && !readOnly && !ledger.has(action.id)) {
                    results.push({id: action.id, tool: action.tool, ok: false, skipped: true, blockedBy: failedWrite});
                    continue;
                }
                const [result] = await super.executeBatch({actions: [action]}, ledger, signal);
                results.push(result);
                if (!result.ok && !readOnly) failedWrite ??= action.id;
            }
            return results;
        }
    }

    function feedbackFor(task, updates) {
        const images = task.api.feedbackImages();
        return {
            goal: task.goal,
            round: task.round,
            state: task.api.snapshot(),
            tools: commonTools.map(tool),
            requirements: [...task.instructions, ...updates.map(({text}) => ({text}))],
            userUpdates: updates.map(({text}) => ({text})),
            images: images.map(({url, ...metadata}, index) => ({image: index + 1, ...metadata})),
            results: task.lastResults,
            recentActionIds: [...task.ledger.keys()].slice(-30),
            verificationRequired: true
        };
    }

    protocol.AgentAPI = GammaAgentAPI;
    window.ArchGammaAgent = Object.freeze({storage, feedbackFor, isReadOnly});
})();
