/* Arch Dev Tools 源码注释 · 将图片像素转换为 Arch 坐标，生成顺序绘制的多边形和点列。 · SHA-256 2e2ca024abadbc9c549f69993dfea1c26b40bc89b680ad515f6067603463a6f8 */
(() => {
    'use strict';

    const channel = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
    const hsb = value => value && ['h', 's', 'b', 'a'].every(key => channel(value[key]));

    function color(value) {
        if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
            const components = [1, 3, 5].map(index => Number.parseInt(value.slice(index, index + 2), 16) / 255);
            const [r, g, b] = components;
            const max = Math.max(r, g, b);
            const spread = max - Math.min(r, g, b);
            let hue = 0;
            if (spread) {
                if (max === r) hue = (g - b) / spread;
                else if (max === g) hue = 2 + (b - r) / spread;
                else hue = 4 + (r - g) / spread;
            }
            return {h: ((hue + 6) % 6) * 100 / 6, s: max ? 100 * spread / max : 0, b: 100 * max, a: 0};
        }
        const valueWithAlpha = value && typeof value === 'object' ? {...value, a: value.a ?? 0} : null;
        if (!hsb(valueWithAlpha)) throw new Error('颜色用 #RRGGBB 或 {h,s,b,a}，各分量为 0–100');
        const {h, s, b, a} = valueWithAlpha;
        return {h, s, b, a};
    }

    function opacity(fill, value) {
        if (value === undefined) return fill;
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('fillOpacity 为 0–1，1 表示完全不透明');
        return {...fill, a: 100 * (1 - value)};
    }

    /* 开发索引 styleFill · 按矢量接口把填充参数派发至兼容的原生条目。 */
    function styleFill(entry, style) {
        if (!['polygon', 'polyeq'].includes(entry.geometryType))
            throw new Error('fill、fillColor、fillOpacity 适用于多边形');
        if (style.fill !== undefined && typeof style.fill !== 'boolean') throw new Error('fill 必须为布尔值');
        if (style.fill === false || style.fillColor === null) return null;
        const base = style.fillColor ?? style.color ?? entry.gammaPolygonFill ?? entry.color;
        return opacity(color(base), style.fillOpacity);
    }

    function fillFor(entry, stroke, visible) {
        if (entry.gammaPolygonFill === null) return null;
        const fill = entry.gammaPolygonFill;
        if (hsb(fill)) return visible ? fill : {...fill, a: fill.a + 0.75 * (100 - fill.a)};
        return stroke.a < 100 ? {...stroke, a: 50 + 0.5 * stroke.a} : null;
    }

    function inlinePolygon(expression) {
        if (typeof expression !== 'string') return null;
        const punctuation = {'（': '(', '）': ')', '，': ',', '−': '-'};
        const normalized = expression.trim().replace(/[（），−]/g, character => punctuation[character]);
        const match = normalized.match(/^polygon\s*\(\s*([a-z][\w]*)\s*,\s*(?:(\d+)\s*,\s*)?(\([\s\S]*)\)$/i);
        if (!match) return null;
        const coordinates = [];
        const number = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
        const pair = new RegExp('\\s*\\(\\s*(' + number + ')\\s*,\\s*(' + number + ')\\s*\\)\\s*', 'y');
        while (pair.lastIndex < match[3].length) {
            const point = pair.exec(match[3]);
            if (!point) throw new Error('坐标多边形应给出数值坐标对。可改用 vector.draw 的 points 数组');
            coordinates.push([Number(point[1]), Number(point[2])]);
            if (pair.lastIndex === match[3].length) break;
            if (match[3][pair.lastIndex] !== ',') throw new Error('多边形顶点之间需要用逗号分隔');
            pair.lastIndex++;
            if (pair.lastIndex === match[3].length) throw new Error('多边形最后一个顶点后无需逗号');
        }
        if (match[2] !== undefined && Number(match[2]) !== coordinates.length)
            throw new Error('polygon 声明的顶点数与坐标数量不一致；也可以使用 vector.draw');
        return {kind: 'polygon', name: match[1], points: coordinates};
    }

    function fit(api, {width, height, padding = 0.08}) {
        if (![width, height].every(value => Number.isFinite(value) && value > 0) ||
            !Number.isFinite(padding) || padding < 0 || padding >= 0.5)
            throw new Error('给出参考图的 width、height 和两侧留白 padding（0 至 0.5 之间）');
        const engine = api.engine;
        const display = engine.canvasContainer.getBoundingClientRect();
        const center = engine.getViewportCenter2D();
        const usableWidth = 2 * Math.min(center.x, display.width - center.x);
        const usableHeight = 2 * Math.min(center.y, display.height - center.y);
        const factor = 1 - padding * 2;
        const unit = factor * Math.min(usableWidth / width, usableHeight / height);
        const view = api.setView({dimension: '2d', center: {x: width / 2, y: -height / 2},
            axisUnits: {x: unit, y: unit}, axesLocked: true});
        const settings = api.extensions().settings;
        for (const [name, value] of Object.entries({orderedDrawing: true, gridStyle: 'hidden', showAxes: false,
            showAxisNumbers: false, showPointLabels: false, smartColorInversion: false})) settings.set(name, value);
        return {view, width, height, coordinates: 'image', orderedDrawing: true};
    }

    function prepareShape(shape, index, coordinates) {
        if (!shape || typeof shape !== 'object' || !['polygon', 'polyline'].includes(shape.kind))
            throw new Error('第 ' + (index + 1) + ' 个图形的 kind 应为 polygon 或 polyline');
        const extra = Object.keys(shape).filter(key => !['kind', 'name', 'points', 'fill', 'stroke', 'thickness'].includes(key));
        if (extra.length) throw new Error('矢量图形字段无效：' + extra.join('、'));
        const points = shape.points;
        const polygon = shape.kind === 'polygon';
        if (!Array.isArray(points) || points.length < (polygon ? 3 : 2) ||
            points.some(point => !Array.isArray(point) || point.length !== 2 || point.some(v => !Number.isFinite(v))))
            throw new Error(shape.kind + ' 需要有限的 [[x,y],...] 坐标对，Polygon 至少 3 点，折线至少 2 点');
        if (shape.name !== undefined && (typeof shape.name !== 'string' || !/^[a-z][a-z0-9_]*$/i.test(shape.name)))
            throw new Error('图形名称必须由英文字母开头，只含字母、数字或下划线');
        const coordinatesInWorld = points.map(([x, y]) => [x, coordinates === 'image' ? -y : y]);
        const distinct = new Set(coordinatesInWorld.map(point => point.join(',')));
        if (distinct.size < (polygon ? 3 : 2)) throw new Error('矢量图形缺少足够的不同顶点');
        if (!polygon && shape.fill != null) throw new Error('折线使用 stroke 上色，闭合色块请使用 polygon');
        const fill = shape.fill == null ? null : color(shape.fill);
        const stroke = shape.stroke == null ? null : color(shape.stroke);
        if (!fill && !stroke) throw new Error('为多边形提供 fill 或 stroke，为折线提供 stroke');
        const thickness = shape.thickness ?? 2;
        if (!Number.isFinite(thickness) || thickness <= 0) throw new Error('thickness 必须是正数');
        return {polygon, points: coordinatesInWorld, fill, stroke, thickness, name: shape.name};
    }

    function draw(api, {shapes, coordinates = 'world'}, signal, style) {
        if (api.engine.is3DMode) throw new Error('矢量工具在二维坐标系使用，可先调用 vector.fit 或 view.set');
        if (!['world', 'image'].includes(coordinates)) throw new Error('coordinates 应为 world 或 image');
        if (!Array.isArray(shapes) || !shapes.length) throw new Error('shapes 应为一个非空数组');
        const prepared = shapes.map((shape, index) => prepareShape(shape, index, coordinates));
        const engine = api.engine;
        const source = engine.entries.slice();
        const usedNames = new Set(source.flatMap(entry => [entry.name, entry.key].filter(Boolean).map(name => String(name).toLowerCase())));
        const allocate = prefix => {
            let next = 1;
            return () => {
                let name;
                do name = prefix + next++;
                while (usedNames.has(name.toLowerCase()));
                usedNames.add(name.toLowerCase());
                return name;
            };
        };
        const nextPoint = allocate('Gv');
        const nextShape = allocate('Shape');
        for (const item of prepared) {
            if (!item.polygon || !item.name) continue;
            if (usedNames.has(item.name.toLowerCase())) throw new Error('图形名称重名：' + item.name + '；请使用新名称');
            usedNames.add(item.name.toLowerCase());
        }
        return api.checkedMutation(() => {
            engine.pushSnapshot();
            const parse = (expression, type, geometryType) => {
                const normalized = engine.normalizeMathInput(expression);
                const entry = engine.parseInputInternal(normalized.toLowerCase(), normalized);
                if (!entry || entry.type !== type || (geometryType && entry.geometryType !== geometryType) || entry.compilationError)
                    throw new Error('无法创建 Arch 的 ' + (geometryType || type) + ' 对象');
                engine.entries.push(entry);
                return entry;
            };
            const entries = [];
            for (const item of prepared) {
                window.ArchAgentProtocol.abortCheck(signal);
                let entry;
                if (item.polygon) {
                    const pointNames = item.points.map(([x, y]) => {
                        const name = nextPoint();
                        const point = parse('point(' + name + ',' + x + ',' + y + ')', 'geometry', 'point');
                        point.visible = false;
                        point.labelMode = 'none';
                        return point.name;
                    });
                    entry = parse('polygon(' + (item.name || nextShape()) + ',' + pointNames.length + ',' +
                        pointNames.join(',') + ')', 'geometry', 'polygon');
                    entry.gammaPolygonFill = item.fill;
                } else {
                    entry = parse('/-/ ' + item.points.map(point => '(' + point.join(',') + ')').join(''), 'point_list');
                }
                entry.color = item.stroke || item.fill;
                entry.thickness = item.thickness;
                entries.push(entry);
            }
            engine.syncEntryAutoNumbers(source);
            api.refresh();
            if (style) api.style(entries[0], style);
            engine.updateGlobalPlayState();
            return entries.map(entry => api.describe(entry));
        });
    }

    function createInline(api, shape, style, signal) {
        const {fill, fillColor, fillOpacity, color: outline, ...standard} = style ?? {};
        if (fill !== undefined && typeof fill !== 'boolean') throw new Error('fill 必须为布尔值');
        const fillSpec = fill === false || fillColor === null ? null : opacity(color(fillColor ?? outline ??
            {h: 0, s: 0, b: 65, a: 0}), fillOpacity);
        const stroke = outline ?? (fillSpec ? undefined : {h: 0, s: 0, b: 65, a: 0});
        return draw(api, {shapes: [{...shape, fill: fillSpec, stroke}]}, signal, standard);
    }

    window.ArchGammaVectors = Object.freeze({fit, draw, inlinePolygon, createInline, color, styleFill, fillFor});
})();
