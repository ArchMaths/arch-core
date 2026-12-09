(() => {
    'use strict';

    const $ = selector => document.querySelector(selector);
    const menuItem = id => `#top-right-menu-dropdown [data-action="${id}"]`;
    const key = (page, value) => `#keyboard-page-${page} [data-key="${value}"]`;
    const page = number => `[data-kpage="${number}"]`;
    const geometry = type => `#geometry-panel [data-geo-type="${type}"]`;
    const click = selector => $(selector)?.click();
    const engine = () => window.archInstance;
    const portrait = () => engine().isPortraitMode;
    const home = '#portrait-nav-toggle-btn';
    const nav = '#sidebar-nav-buttons';
    const menu = '#top-right-menu-icon';
    const ai = '#arch-tour-ai';
    const chatTargets = () => '#arch-tour-ai-input, #arch-tour-ai-send' + (portrait() ? '' : ', #ai-chat-close-btn');
    const canvas = '#plot-canvas';
    const red = '#anno-swatches-grid [data-anno-swatch-idx="0"]';
    const currentSettingsTab = () => $('#settings-nav-control .ssc-item.active')?.dataset.value;
    const precisionSlider = () => engine().explicitPrecisionSlider;
    const explicitPrecision = () => precisionSlider().options.value;
    const curveOffset = 2;
    const curveExpression = `x+${curveOffset}`;
    const surfaceExpression = 'z=sin(xy)+2';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const completionKey = 'arch_onboarding_complete';

    function hasCompletionCookie() {
        return document.cookie.split(';').some(value => value.trim() === completionKey + '=1');
    }

    function readCompletion() {
        try {
            if (hasCompletionCookie()) return true;
        } catch (_) {}
        try { return localStorage.getItem(completionKey) === '1'; } catch (_) { return false; }
    }
    const mockReply = '好问题，让我思考一会儿。新手引导结束后我就会告诉你啦。';
    const section = {
        nav: '认识界面', plot: '二维绘图', view: '画布与坐标轴', three: '三维绘图',
        geo: '几何构造', pen: '画布批注', file: '保存练习', help: 'Arch Intelligence'
    };

    let session = null;
    let frame = 0;
    let invite, inviteReady = false, completed = readCompletion();
    let overlay, card, title, description, progress, back, next, spotlight, spotlightContext, touchDots;
    let navigationLabels;

    function updateInvite() {
        if (invite)
            invite.hidden = !inviteReady || completed || Boolean(session) || Boolean($('#arch-app-guide, #arch-update-dialog'));
    }

    function rememberCompletion() {
        completed = true;
        updateInvite();
        try {
            const secure = location.protocol === 'https:' ? '; Secure' : '';
            document.cookie = completionKey + '=1; Max-Age=34560000; Path=/; SameSite=Lax' + secure;
            if (hasCompletionCookie()) return;
        } catch (_) {}
        // File URLs and other environments without cookies still remember the user's choice.
        try { localStorage.setItem(completionKey, '1'); } catch (_) {}
    }

    function mountInvite() {
        if (completed) return;
        invite = document.createElement('div');
        invite.id = 'arch-tour-invite';
        invite.hidden = true;
        invite.innerHTML = '<button type="button" class="arch-tour-invite-close" aria-label="关闭新手引导提示">×</button>' +
            '<button type="button" class="arch-tour-invite-start"><span>进入新手引导</span><span aria-hidden="true">→</span></button>';
        const [close, open] = invite.querySelectorAll('button');
        close.addEventListener('click', () => {
            rememberCompletion();
            updateDialogs.disconnect();
        });
        open.addEventListener('click', start);
        document.body.append(invite);
        const updateDialogs = new MutationObserver(records => {
            if (completed) {
                updateDialogs.disconnect();
                return;
            }
            if (records.some(record => [...record.addedNodes, ...record.removedNodes]
                .some(node => node.nodeType === 1 && node.matches('#arch-app-guide, #arch-update-dialog')))) updateInvite();
        });
        updateDialogs.observe(document.body, {childList: true});
        const ready = () => requestAnimationFrame(() => {
            inviteReady = Boolean(engine());
            updateInvite();
        });
        if (window.archStartupFinished) ready();
        else window.addEventListener('arch-startup-finished', ready, {once: true});
    }

    const expression = entry => (entry.originalExpr || entry.originalExpression || entry.expr || '').replace(/\s/g, '');
    const curve = () => engine().entries.find(entry => expression(entry).replace(/^y=/, '') === curveExpression);
    const surface = () => engine().entries.find(entry => expression(entry).replace('x*y', 'xy') === surfaceExpression);
    const objectPoint = () => engine().entries.find(entry => entry.pointOnObject && entry.geometryType === 'point');
    const line = () => engine().entries.find(entry => entry.geometryType === 'line');
    const stroke = () => engine().annotations.find(annotation => annotation.type === 'pen');
    const pen = () => engine().annotationState.pen;
    const isRed = () => pen().color.h === 0 && pen().color.s === 100 && pen().color.b === 90 && pen().color.a === 0;
    const navOpen = () => $(nav).classList.contains('nav-visible');
    const menuOpen = () => $(menu).getAttribute('aria-expanded') === 'true';
    const selectedStroke = () => engine().annotations[engine().selectedAnnotationIndex] === stroke() && Boolean(stroke());
    const isChatOpen = () => !$(ai).hidden;
    const tool = type => engine().geometryInteractionState.type === type;
    const screenPoint = point => ({
        x: engine().offset.x + point.x_val * engine().scaleX,
        y: engine().offset.y - point.y_val * engine().scaleY
    });
    const xy = () => [engine().offset.x, engine().offset.y];
    const xy3D = () => [engine().offset3D.x, engine().offset3D.y];
    const camera = () => [engine().camera3D.theta, engine().camera3D.phi];
    const strokeScale = () => [stroke()?.scaleX, stroke()?.scaleY];
    const changed = (read, tolerance) => before => {
        const current = read();
        if (Array.isArray(current)) return current.some((value, index) => Math.abs(value - before[index]) > tolerance);
        return Math.abs(current - before) > tolerance;
    };
    const isPointHit = coords => {
        const point = objectPoint();
        if (!point) return false;
        const at = screenPoint(point);
        return Math.hypot(coords.x - at.x, coords.y - at.y) <= 12 * engine().geometryHitboxMultiplier;
    };
    const axisClearance = () => Math.max(18, 10 * engine().geometryHitboxMultiplier + 4);
    const awayFromAxes = ({x, y}) => {
        const {offset} = engine();
        const clearance = axisClearance();
        return Math.abs(x - offset.x) > clearance && Math.abs(y - offset.y) > clearance;
    };
    const curveHitAwayFromAxes = coords => {
        if (!awayFromAxes(coords) || engine().findObjectNearClick(coords)) return false;
        const hit = engine().findPlotObjectNearClick(coords);
        if (!hit || hit.object !== curve()) return false;
        return awayFromAxes(screenPoint({x_val: hit.parameter, y_val: hit.parameter + curveOffset}));
    };
    const strokeHit = coords => engine().findAnnotationAt(coords).index === engine().annotations.indexOf(stroke()) && Boolean(stroke());
    const onPlane = coords => {
        const hit = engine().getRayPlaneIntersection(coords.x, coords.y);
        const plane = engine().getXYDragPlane3D();
        return hit && plane.visible && hit.x >= plane.minX && hit.x <= plane.maxX &&
            hit.y >= plane.minY && hit.y <= plane.maxY;
    };
    const setNav = mode => {
        if (engine().currentUIMode === 'annotation') engine().exitAnnotationMode();
        if (document.body.classList.contains('sidebar-hidden')) click('#show-sidebar-btn');
        click(`#nav-btn-${mode}`);
    };
    const setSettingsTab = tab => {
        if (!tab) return;
        engine().settingsNavControl.update(tab);
        document.querySelectorAll('#settings-panel .settings-panel-content').forEach(panel => {
            panel.classList.toggle('active', panel.id === `settings-panel-${tab}`);
        });
    };
    const setDimension = three => {
        if (engine().is3DMode !== three) click('#view-mode-toggle-circle');
    };
    const setColor = color => {
        engine().setStyleParameters(pen(), color);
        engine().updateAnnotationEditMenu();
    };
    const setExpanded = open => {
        if (engine().isAnnotationMenuExpanded !== open) click('#annotation-color-btn');
    };
    const setHome = open => {
        if (portrait() && navOpen() !== open) click(home);
    };
    const setKeyboard = (value, number) => {
        window.globalOpenKeyboardForEdit(value);
        click(page(number));
    };
    const addCurve = () => { if (!curve()) engine().addEntry(curveExpression); };
    const addSurface = () => { if (!surface()) engine().addEntry(surfaceExpression); };
    const addPoint = () => {
        if (objectPoint()) return;
        const area = canvasArea();
        const at = curveSpot(area);
        const x = at ? (at.x - area.origin.left - engine().offset.x) / engine().scaleX : 0;
        engine().addEntry(`point(${engine().autonamePoint()},${curve().autoNumber},${x.toPrecision(8)})`);
    };
    const addLine = () => {
        if (line()) return;
        const point = objectPoint();
        const name = engine().autonamePoint();
        engine().addEntry(`point(${name},${point.x_val + 2},${point.y_val + 2})`);
        engine().addEntry(`line(${engine().autonameByPrefix('l')},${point.name},${name})`);
    };
    const addStroke = () => {
        if (stroke()) return;
        const {x, y} = engine().getViewportCenter2D();
        const rect = engine().canvas.getBoundingClientRect();
        const event = (dx, dy) => ({clientX: rect.left + x + dx, clientY: rect.top + y + dy});
        engine().handleAnnotationInteractionStart(event(28, -38));
        engine().handleAnnotationInteractionMove(event(50, -54));
        engine().handleAnnotationInteractionMove(event(78, -30));
        engine().handleAnnotationInteractionEnd();
    };
    const selectStroke = () => {
        engine().selectedAnnotationIndex = engine().annotations.indexOf(stroke());
        engine().updateAnnotationEditMenu();
        engine().requestDraw();
    };

    const action = (id, group, title, text, target, done, options = {}) =>
        ({id, group, title, text, target, done, ...options});
    const note = (id, group, title, text, options = {}) =>
        action(id, group, title, text, null, null, options);
    const gesture = (id, group, title, text, read, done, options = {}) =>
        action(id, group, title, text, canvas, done, {read, gesture: true, ...options});
    const workspace = (id, group, mode, label, text = `点击「${label}」。`) =>
        action(id, group, `进入${label}`,
            () => portrait() && !navOpen() ? `点击 Home，再选择「${label}」。` : text,
            () => portrait() && !navOpen() ? home : `#nav-btn-${mode}`,
            () => engine().currentUIMode === mode,
            {skip: () => setNav(mode), needsClick: `#nav-btn-${mode}`});
    const keyboardOpen = (id, group, text) =>
        action(id, group, '打开数学键盘', text, '#keyboard-toggle-btn', () => window.isKeyboardOpen,
            {mode: 'plot', openingKeyboard: true, skip: () => setKeyboard('', 1)});
    const switchPage = (id, group, from, to, value, text) =>
        action(id, group, `切换到键盘第 ${to} 页`, text, page(to), () => $(page(to)).classList.contains('active'),
            {keys: [value, from], skip: () => setKeyboard(value, to)});
    const typeKey = (id, group, number, value, initial, result, text) =>
        action(id, group, `输入 ${value}`, text, key(number, value), () => $('#keyboard-input-display').dataset.beforeCursor === result,
            {keys: [initial, number], skip: () => setKeyboard(result, number)});
    const submit = (id, group, expression, done, add) =>
        action(id, group, '提交表达式', '点击回车键，绘制图像。', key(1, 'enter'), done,
            {keys: [expression, 1], skip: () => { window.closeKeyboard(false); add(); }});
    // The folded menu leaves out the 2D/3D switch while the coordinate pill at the bottom right shows it; the tour
    // then points at the pill and skips opening the menu.
    const pillDimension = () => visible($('#dimension-toggle-btn'));
    const openMenu = (id, group, text) =>
        action(id, group, '展开折叠菜单', text, menu, menuOpen,
            {only: () => !pillDimension(), skip: () => engine().setTopRightMenuOpen(true)});
    const dimension = (id, enabled) =>
        action(id, 'three', enabled ? '进入三维视图' : '回到二维视图',
            () => pillDimension()
                ? (enabled ? '点击右下角的「3D」，进入 3D 绘图。' : '点击右下角的「2D」，回到 2D 绘图。')
                : (enabled ? '点击「三维视图」，进入 3D 绘图。' : '点击「二维视图」，回到 2D 绘图。'),
            () => pillDimension() ? '#dimension-toggle-btn' : menuItem('view-mode-toggle-circle'), () => engine().is3DMode === enabled,
            {menu: () => !pillDimension(), skip: () => { engine().setTopRightMenuOpen(false); setDimension(enabled); }});

    const navText = () => [
        '绘图 · 输入表达式并绘制图像',
        '几何 · 构造点、直线等对象',
        '统计 · 整理数据并进行拟合',
        '代码 · 创建和运行绘图脚本',
        '关于 · 查看版本信息与帮助',
        '文件 · 加载、保存和管理存档',
        '设置 · 调节外观和计算选项',
        ...(portrait() ? ['Home 旁的按钮 · 收起侧栏'] : ['收起侧栏 · 腾出绘图空间'])
    ].join('\n');

    const steps = [
        note('navigation', 'nav', '侧栏按钮的用途',
            () => portrait() && !navOpen() ? '点击 Home 打开菜单，查看八个侧栏按钮的名称。' : navText(),
            {target: () => portrait() ? home : null,
                highlight: () => portrait() && !navOpen() ? home : `${nav} [id^="nav-btn-"], #portrait-collapse-btn`}),
        workspace('plot', 'plot', 'plot', '绘图'),
        keyboardOpen('keyboard-2d', 'plot', '点击「输入表达式」，打开数学键盘。'),
        typeKey('curve-x', 'plot', 1, 'x', '', 'x', '点击 x 键。'),
        typeKey('curve-plus', 'plot', 1, '+', 'x', 'x+', '点击加号键。'),
        typeKey('curve-two', 'plot', 1, '2', 'x+', curveExpression, '点击数字键 2。'),
        submit('draw-curve', 'plot', curveExpression, curve, addCurve),
        gesture('pan', 'view', '移动画布', '在绘图区按住并拖动，观察坐标系跟着移动。',
            xy, changed(xy, 12), {demo: 'pan'}),
        gesture('zoom', 'view', '缩放画布', '在绘图区滚动鼠标滚轮，或用双指捏合、张开。',
            () => engine().scale, changed(() => engine().scale, 1), {demo: 'zoom', twoFingers: true, wheel: true}),
        note('axis-tip', 'view', '单独拉伸纵轴',
            '横屏时可点击「坐标系设置」，关闭「锁定轴比例」，再沿纵轴张开双指。鼠标也可以按住 Shift，在纵轴上向上滚动。',
            {only: portrait, demo: 'axis-stretch', region: 'axis'}),
        action('axis-open', 'view', '打开坐标系设置', '点击「坐标系设置」。',
            '#coordinate-settings-btn', () => engine().zViewControlsOpen,
            {only: () => !portrait(), skip: () => engine().setZViewControlsOpen(true)}),
        action('axis-unlock', 'view', '解除轴比例锁定', '关闭「锁定轴比例」，单独调整 x 轴和 y 轴。',
            '.axis-ratio-lock', () => !engine().axesLocked,
            {only: () => !portrait(), axisPanel: true, skip: () => engine().setAxesLocked(false)}),
        gesture('axis-stretch', 'view', '沿纵轴拉长坐标轴',
            '沿高亮的 y 轴把两指拉开。使用鼠标时，按住 Shift，把鼠标移到 y 轴并向上滚动。',
            () => engine().axisScales.y, before => engine().axisScales.y > before * 1.02,
            {only: () => !portrait(), region: 'axis', demo: 'axis-stretch', twoFingers: true, wheel: true,
                skip: () => engine().setAxisUnitLength('y', engine().scaleY * 1.3)}),
        openMenu('menu-3d', 'three', '点击右上角的折叠菜单。'),
        dimension('view-3d', true),
        keyboardOpen('keyboard-3d', 'three', '点击「输入表达式」，准备输入曲面方程。'),
        typeKey('surface-z', 'three', 1, 'z', '', 'z', '点击 z 键。'),
        typeKey('surface-equals', 'three', 1, '=', 'z', 'z=', '点击等号键。'),
        switchPage('surface-page-two', 'three', 1, 2, 'z=', '点击页码 2，在键盘第二页找到 sin 键。'),
        typeKey('surface-sin', 'three', 2, 'sin(', 'z=', 'z=sin(', '点击 sin 键，输入 sin(。'),
        switchPage('surface-page-one', 'three', 2, 1, 'z=sin(', '点击页码 1，回到键盘第一页。'),
        typeKey('surface-x', 'three', 1, 'x', 'z=sin(', 'z=sin(x', '点击 x 键。'),
        typeKey('surface-y', 'three', 1, 'y', 'z=sin(x', 'z=sin(xy', '点击 y 键。'),
        typeKey('surface-close', 'three', 1, ')', 'z=sin(xy', 'z=sin(xy)', '点击右括号键。'),
        typeKey('surface-plus', 'three', 1, '+', 'z=sin(xy)', 'z=sin(xy)+', '点击加号键。'),
        typeKey('surface-two', 'three', 1, '2', 'z=sin(xy)+', surfaceExpression, '点击数字键 2。'),
        submit('draw-surface', 'three', surfaceExpression, surface, addSurface),
        workspace('surface-settings', 'three', 'settings', '设置', '曲面已绘制。点击「设置」，调整曲面的采样精度。'),
        action('surface-precision', 'three', '提高显函数精度',
            '在「常用 → 性能」中向右拖动「显函数、参数曲线精度」滑杆，提高曲面的采样精度。',
            '#explicit-precision-slider-container', before => !precisionSlider().isDragging && explicitPrecision() > before,
            {mode: 'settings', settingsTab: 'common', read: explicitPrecision, slider: precisionSlider,
                skip: () => {
                    const slider = precisionSlider();
                    slider.setValue(Math.min(slider.options.max, Math.max(explicitPrecision(), session.baseline + 2)), true);
                }}),
        workspace('surface-return-plot', 'three', 'plot', '绘图', '回到「绘图」，观察采样加密后的曲面。'),
        gesture('rotate', 'three', '旋转三维坐标系', '在 xy 网格外的空白位置按住并拖动，转动视角。',
            camera, changed(camera, 0.08), {hit: coords => !onPlane(coords), region: 'rotate', demo: 'drag'}),
        gesture('xy-pan', 'three', '移动 xy 平面', '在 xy 网格内按住并拖动，平移坐标系。',
            xy3D, changed(xy3D, 0.1), {hit: onPlane, region: 'plane', demo: 'drag'}),
        gesture('z-pan', 'three', '沿 z 轴移动',
            '双指横向排开并一起上移或下移。使用实体键盘时，也可以按 ← 或 →。',
            () => engine().offset3D.z, changed(() => engine().offset3D.z, 0.12),
            {arrows: true, demo: 'z-pan', twoFingers: true}),
        gesture('zoom-3d', 'three', '缩放三维坐标系',
            '在绘图区用双指捏合或张开，观察曲面的远近变化。使用鼠标时，滚动鼠标滚轮。',
            () => engine().scale3D, before => Math.abs(engine().scale3D / before - 1) > 0.03,
            {demo: 'zoom-3d', twoFingers: true, wheel: true}),
        openMenu('menu-2d', 'three', '再次点击右上角的折叠菜单。'),
        dimension('view-2d', false),
        workspace('geometry', 'geo', 'geometry', '几何'),
        action('point-tool', 'geo', '选择点工具', '点击「点」。', geometry('point'), () => tool('point'),
            {mode: 'geometry', skip: () => engine().handleGeometryButtonClick('point')}),
        gesture('point-on-curve', 'geo', `在 ${curveExpression} 上描点`,
            `点击 y = ${curveExpression} 上的高亮位置，避开 x 轴和 y 轴，创建受直线约束的点。`,
            null, objectPoint, {mode: 'geometry', tool: 'point', region: 'curve',
                hit: curveHitAwayFromAxes,
                after: () => engine().cancelGeometryInteraction(true),
                skip: () => { addPoint(); engine().cancelGeometryInteraction(true); }}),
        gesture('drag-point', 'geo', '水平拖动对象点', `沿水平方向拖动这个点，观察它如何沿 y = ${curveExpression} 移动。`,
            () => objectPoint()?.x_val, changed(() => objectPoint()?.x_val, 0.06),
            {mode: 'geometry', hit: isPointHit, region: 'point'}),
        action('line-tool', 'geo', '选择直线工具', '点击「直线」。', geometry('line'), () => tool('line'),
            {mode: 'geometry', skip: () => engine().handleGeometryButtonClick('line')}),
        gesture('line-first', 'geo', '选取直线上的第一个点', '点击刚才创建的对象点。',
            null, () => engine().geometryInteractionState.pointsSelected.includes(objectPoint()?.name),
            {mode: 'geometry', tool: 'line', hit: isPointHit, region: 'point',
                skip: () => pickPointForLine()}),
        gesture('line-second', 'geo', '创建直线', '点击坐标系中的任意另一处，选取第二个点并创建直线。',
            null, line, {mode: 'geometry', tool: 'line', firstPoint: true, fullCanvas: true,
                skip: addLine, after: () => engine().cancelGeometryInteraction(true)}),
        action('annotation', 'pen', '进入批注模式',
            () => annotationTarget('anno-split-right') === menu ? '打开折叠菜单，再点击「进入批注模式」。' : '点击「进入批注模式」。',
            () => annotationTarget('anno-split-right'), () => engine().currentUIMode === 'annotation',
            {mode: 'geometry', skip: () => engine().enterAnnotationMode()}),
        action('color-menu', 'pen', '展开画笔菜单', '点击圆形的颜色按钮，展开画笔设置。',
            '#annotation-color-btn', () => engine().isAnnotationMenuExpanded,
            {mode: 'annotation', skip: () => setExpanded(true)}),
        action('red-pen', 'pen', '选红色画笔', '在色卡里点击红色。', red, isRed,
            {mode: 'annotation', expanded: true, skip: () => setColor({h: 0, s: 100, b: 90, a: 0})}),
        gesture('draw-stroke', 'pen', '在画布上画一笔', '按住并拖动，随意画一小笔。留出一些空间，方便下一步拖动控点。',
            null, stroke, {mode: 'annotation', skip: addStroke}),
        action('exit-annotation', 'pen', '退出批注模式', '点击批注工具栏的关闭按钮。',
            '#annotation-exit-btn', () => engine().currentUIMode !== 'annotation',
            {mode: 'annotation', skip: () => engine().exitAnnotationMode()}),
        gesture('select-stroke', 'pen', '选中刚才的批注', '点击刚画的红色笔迹。出现选框后就可以调节大小。',
            null, selectedStroke, {mode: 'geometry', hit: strokeHit, region: 'stroke', skip: selectStroke}),
        gesture('resize-stroke', 'pen', '调整批注大小', '拖动选框边缘或角上的控点，缩放这条批注。',
            strokeScale, changed(strokeScale, 0.04),
            {mode: 'geometry', selected: true, region: 'handles', hit: coords => {
                const hit = engine().findAnnotationAt(coords);
                return hit.index === engine().selectedAnnotationIndex && Boolean(hit.handle);
            }}),
        action('disable-edit', 'pen', '切换操作模式',
            () => `点击${portrait() ? '右上角' : '右下角'}的操作模式按钮，切换到「移动+选择（函数与几何）」。此时批注不能再被选中。`,
            () => document.getElementById('top-right-mode-btn')?.hidden === false ? '#top-right-mode-btn' : '#var-lock-btn', () => !engine().canEditAnnotations(),
            {mode: 'geometry', selected: true, skip: disableAnnotationEditing}),
        gesture('pan-over-stroke', 'pen', '从批注位置移动画布', '从红色笔迹所在的位置开始拖动。批注跟随画布一起移动。',
            xy, changed(xy, 12), {mode: 'geometry', region: 'stroke', hit: strokeHit}),
        workspace('file', 'file', 'file', '文件'),
        action('save', 'file', '演示保存到本地', '点击「保存存档」体验本地保存。此步骤仅演示保存操作，结束后会回到原工作区。',
            '#save-file-btn', null, {mode: 'file', clickOnly: true}),
        workspace('return-plot', 'help', 'plot', '绘图', '回到「绘图」，接下来体验 Arch Intelligence。'),
        action('ai-entry', 'help', '打开 Arch Intelligence', '点击右上角的 AI 入口。',
            '#ai-chat-btn', isChatOpen, {mode: 'plot', skip: openChat}),
        action('ai-try', 'help', '试用 AI 对话',
            () => portrait() ? '可以输入一个问题试试。练习消息仅在本机处理，准备好后点击「完成引导」。' :
                '可以输入一个问题试试。练习消息仅在本机处理，体验后点击 AI 侧栏右上角的关闭按钮或「完成引导」。',
            chatTargets, () => !isChatOpen(), {chat: true, finish: true, skip: closeChat,
                highlight: () => chatTargets() + ', .arch-tour-chat-messages .bot:last-child'})
    ];

    function pickPointForLine() {
        const {x, y} = screenPoint(objectPoint());
        const rect = engine().canvas.getBoundingClientRect();
        engine().handleGeometryClick({clientX: rect.left + x, clientY: rect.top + y});
    }

    function disableAnnotationEditing() {
        if (engine().canEditAnnotations()) engine().setOperationMode('geometry', '2d');
    }

    function annotationTarget(id) {
        if (menuOpen()) return menuItem(id);
        return visible($(`#${id}`)) ? `#${id}` : menu;
    }

    function visible(element) {
        if (!element || !element.getClientRects().length) return false;
        const style = getComputedStyle(element);
        return style.visibility !== 'hidden' && style.opacity !== '0';
    }

    function snapshot() {
        return {state: engine().saveSnapshot(), color: {...pen().color}};
    }

    function prepare(step) {
        const app = engine();
        app.setTopRightMenuOpen(resolve(step.menu) === true);
        app.setZViewControlsOpen(step.axisPanel === true);
        window.closeKeyboard(false);
        app.cancelGeometryInteraction(true);
        if (step.mode === 'annotation') {
            if (app.currentUIMode !== 'annotation') {
                setNav('geometry');
                app.enterAnnotationMode();
            }
        } else if (step.mode) setNav(step.mode);
        if (step.tool) app.handleGeometryButtonClick(step.tool);
        if (step.firstPoint) pickPointForLine();
        if (step.selected) {
            if (!app.canEditAnnotations()) app.setOperationMode('all', '2d');
            selectStroke();
        }
        if (step.id === 'axis-stretch' && app.axesLocked) app.setAxesLocked(false);
        if (step.keys) setKeyboard(...step.keys);
        if (step.mode === 'annotation') setExpanded(Boolean(step.expanded));
        setHome(Boolean(step.home));
        if (step.chat) openChat();
        else closeChat();
    }

    function route() {
        return steps.filter(step => !step.only || step.only());
    }

    function enter(step, restoreUI = false) {
        if (!step) { stop(); return; }
        const previous = session.step;
        session.step = step;
        session.acted = false;
        session.down = null;
        session.menuPointer = null;
        session.touchPoints = [];
        session.demoStarted = performance.now();
        if (restoreUI) prepare(step);
        if (step.settingsTab) {
            setSettingsTab(step.settingsTab);
            $(step.target)?.scrollIntoView({block: 'center'});
        }
        if (step.id === 'draw-surface') precisionSlider().setValue(2, true);
        if (step.region === 'axis') {
            if (step.id === 'axis-stretch') engine().setZViewControlsOpen(false);
            const area = canvasArea();
            if (engine().offset.x + area.origin.left < area.left + 25 ||
                engine().offset.x + area.origin.left > area.right - 25)
                centerCanvasAt(0, 0);
        }
        if (step.id === 'point-on-curve') {
            click('#reset-view-btn');
            if (!curveSpot(canvasArea())) {
                const app = engine();
                const clearance = axisClearance() + 12;
                const x = Math.max(1, clearance / app.scaleX, clearance / app.scaleY - curveOffset);
                centerCanvasAt(x, x + curveOffset);
            }
        }
        if (step.id === 'line-first') {
            const area = canvasArea();
            const point = objectPoint();
            const {x, y} = screenPoint(point);
            if (!contains(margin(area, -20), x + area.origin.left, y + area.origin.top))
                centerCanvasAt(point.x_val, point.y_val);
        }
        if (step.id === 'draw-stroke') setExpanded(false);
        if (step.id === 'select-stroke') centerStrokeIfNeeded();
        if (step.id === 'pan-over-stroke') {
            disableAnnotationEditing();
            centerStrokeIfNeeded();
        }
        if (previous?.id === 'ai-try' && step.id !== 'ai-try') closeChat();
        session.baseline = step.read?.();
        session.checkpoints.set(step.id, {scene: snapshot(), mode: engine().currentUIMode});
        overlay.dataset.step = step.id;
        render();
        drawGesture(session.demoStarted);
    }

    function forward(force = false) {
        const {step} = session;
        if (force) step.skip?.();
        step.after?.();
        if (!session) return;
        const pages = route();
        const index = pages.indexOf(step);
        if (index === pages.length - 1) {
            rememberCompletion();
            stop();
        } else enter(pages[index + 1]);
    }

    function backward() {
        const pages = route();
        const previous = pages[pages.indexOf(session.step) - 1];
        if (!previous) return;
        const checkpoint = session.checkpoints.get(previous.id);
        if (checkpoint) {
            if (engine().currentUIMode === 'annotation') engine().exitAnnotationMode();
            engine().applySnapshot(checkpoint.scene.state);
            setColor(checkpoint.scene.color);
            setNav(checkpoint.mode === 'annotation' ? 'geometry' : checkpoint.mode);
        }
        enter(previous, true);
    }

    function start() {
        const app = engine();
        if (!app || session) return;
        const trigger = document.activeElement;
        const backup = {
            scene: snapshot(), mode: app.currentUIMode, undo: app.undoStack, redo: app.redoStack,
            mesh: app.webglMeshArchive, cloudArchiveSerial: app.cloudArchiveSerial,
            hidden: document.body.classList.contains('sidebar-hidden'),
            pen: {...pen(), color: {...pen().color}}, colorMode: app.globalColorMode, stylus: app.stylusModeEnabled,
            settingsTab: currentSettingsTab(), trigger
        };
        window.ArchAppTools?.close(false);
        const realChat = $('#ai-chat-panel');
        if (realChat.style.display === 'flex' && !realChat.classList.contains('chat-hidden')) click('#ai-chat-close-btn');
        mount();
        session = {backup, checkpoints: new Map(), events: new AbortController()};
        updateInvite();
        try {
            window.closeKeyboard(false);
            if (app.currentUIMode === 'annotation') app.exitAnnotationMode();
            app.cancelGeometryInteraction(true);
            app.webglMeshArchive = null;
            app.createNewProject();
            setDimension(false);
            setNav('about');
            app.filename = 'Arch 新手练习';
            app.fileNameDisplay.textContent = app.filename;
            app.globalColorMode = 'palette';
            app.stylusModeEnabled = false;
            click('#reset-view-btn');
            document.body.classList.add('arch-tour-active');
            overlay.hidden = false;
            enter(route()[0], true);
            card.focus({preventScroll: true});
            bindSessionEvents(session.events.signal);
            scheduleFrame();
        } catch (error) {
            stop();
            throw error;
        }
    }

    function stop() {
        if (!session) return;
        const {backup, events} = session;
        closeChat();
        session = null;
        cancelFrame();
        events.abort();
        overlay.hidden = true;
        document.body.classList.remove('arch-tour-active');
        engine().setTopRightMenuOpen(false);
        window.closeKeyboard(false);
        if (engine().currentUIMode === 'annotation') engine().exitAnnotationMode();
        engine().cancelGeometryInteraction(true);
        engine().webglMeshArchive = backup.mesh;
        engine().cloudArchiveSerial = backup.cloudArchiveSerial;
        engine().globalColorMode = backup.colorMode;
        engine().stylusModeEnabled = backup.stylus;
        engine().applySnapshot(backup.scene.state);
        Object.assign(pen(), backup.pen);
        engine().updateAnnotationEditMenu();
        engine().undoStack = backup.undo;
        engine().redoStack = backup.redo;
        engine().updateHistoryButtons();
        setNav(backup.mode === 'annotation' ? 'plot' : backup.mode);
        setSettingsTab(backup.settingsTab);
        if (backup.mode === 'annotation') engine().enterAnnotationMode();
        if (backup.hidden) click('#nav-btn-collapse');
        updateInvite();
        if (visible(backup.trigger)) backup.trigger.focus({preventScroll: true});
        $(ai).querySelector('.arch-tour-chat-messages').replaceChildren();
        $('#arch-tour-ai-input').value = '';
    }

    function canvasArea(topInset = 52) {
        const origin = $(canvas).getBoundingClientRect();
        const area = {origin, left: origin.left, right: origin.right, top: origin.top + topInset, bottom: origin.bottom};
        const sidebar = $('#sidebar-background');
        if (!document.body.matches('.sidebar-hidden, .annotation-sidebar-hidden') && sidebar.getClientRects().length) {
            const panel = sidebar.getBoundingClientRect();
            if (portrait() && panel.top > area.top + 60) area.bottom = Math.min(area.bottom, panel.top);
            else if (!portrait()) area.left = Math.max(area.left, panel.right);
        }
        return area;
    }

    const box = (x, y, radius = 19) => ({left: x - radius, top: y - radius, right: x + radius, bottom: y + radius});
    const margin = (rect, padding) => ({
        left: rect.left - padding, top: rect.top - padding, right: rect.right + padding, bottom: rect.bottom + padding
    });
    const intersection = (a, b) => ({
        left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
        right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom)
    });
    const areaOf = rect => Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
    const contains = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

    function strokeBounds(origin) {
        const annotation = stroke();
        const {offset, scaleX, scaleY} = engine();
        const left = origin.left + offset.x + annotation.x * scaleX;
        const bottom = origin.top + offset.y - annotation.y * scaleY;
        const right = left + annotation.width * annotation.scaleX * scaleX;
        const top = bottom - annotation.height * annotation.scaleY * scaleY;
        return {left, top, right, bottom};
    }

    function centerStrokeIfNeeded() {
        const area = canvasArea();
        const bounds = strokeBounds(area.origin);
        const x = (bounds.left + bounds.right) / 2;
        const y = (bounds.top + bounds.bottom) / 2;
        if (contains(area, x, y)) return;
        const app = engine();
        app.offset.x += (area.left + area.right) / 2 - x;
        app.offset.y += (area.top + area.bottom) / 2 - y;
        app.clearPlotData();
        app.requestDraw();
    }

    function centerCanvasAt(x, y) {
        const app = engine();
        app.centerCanvas();
        app.offset.x -= x * app.scaleX;
        app.offset.y += y * app.scaleY;
        app.requestDraw();
    }

    function curveSpot(area) {
        const {origin} = area;
        const {offset, scaleX, scaleY} = engine();
        const axisX = origin.left + offset.x;
        const axisY = origin.top + offset.y;
        const xIntercept = axisX - curveOffset * scaleX;
        const screenX = y => xIntercept + (axisY - y) * scaleX / scaleY;
        const inset = Math.min(64, (area.right - area.left) * 0.2, (area.bottom - area.top) * 0.2);
        const yAxisGap = axisClearance() + 4;
        const xAxisGap = yAxisGap * scaleX / scaleY;
        const left = Math.max(area.left + inset, screenX(area.bottom - inset));
        const right = Math.min(area.right - inset, screenX(area.top + inset));
        const longest = [
            [left, Math.min(right, xIntercept - xAxisGap, axisX - yAxisGap)],
            [Math.max(left, xIntercept + xAxisGap), Math.min(right, axisX - yAxisGap)],
            [Math.max(left, axisX + yAxisGap, xIntercept + xAxisGap), right]
        ].filter(([start, end]) => end >= start).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
        if (!longest) return null;
        const x = (longest[0] + longest[1]) / 2;
        return {x, y: axisY - (x - xIntercept) * scaleY / scaleX};
    }

    function sceneHighlight(step, area) {
        const {origin} = area;
        if (step.region === 'axis') {
            const x = origin.left + engine().offset.x;
            return [{...area, left: x - 24, right: x + 24}];
        }
        if (step.region === 'point' && objectPoint()) {
            const {x, y} = screenPoint(objectPoint());
            return [box(origin.left + x, origin.top + y)];
        }
        if (['stroke', 'handles'].includes(step.region) && stroke()) return [margin(strokeBounds(origin), 14)];
        if (step.region === 'curve') {
            const spot = curveSpot(area);
            if (spot) return [box(spot.x, spot.y, 25)];
        }
        if (step.region === 'rotate' || step.region === 'plane') {
            const positions = step.region === 'rotate' ? [[.5, .18], [.16, .19], [.83, .22], [.83, .72], [.16, .72]] :
                [[.5, .56], [.5, .48], [.43, .6], [.57, .6], [.5, .7]];
            const point = positions.map(([x, y]) => threeAnchor(area, x, y))
                .find(coords => Boolean(onPlane(coords)) === (step.region === 'plane'));
            if (point) return [box(origin.left + point.x, origin.top + point.y, 29)];
        }
        return [area];
    }

    function threeAnchor(area, x, y) {
        return {
            x: area.left - area.origin.left + (area.right - area.left) * x,
            y: area.top - area.origin.top + (area.bottom - area.top) * y
        };
    }

    function highlights(step) {
        if (step.gesture || step.demo) {
            const area = canvasArea(step.fullCanvas ? 0 : undefined);
            return sceneHighlight(step, area).map(rect => intersection(rect, area)).filter(areaOf);
        }
        const selector = resolve(step.highlight || step.target);
        if (!selector) return [];
        return [...document.querySelectorAll(selector)].filter(visible).map(el => {
            const rect = el.getBoundingClientRect();
            const container = el.closest('#top-right-menu-dropdown, .arch-tour-chat-messages');
            const target = container ? intersection(rect, container.getBoundingClientRect()) : rect;
            return intersection(target, {left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight});
        }).filter(areaOf);
    }

    function gestureMotion(kind, area, highlight) {
        const w = area.right - area.left;
        const h = area.bottom - area.top;
        const centerX = area.left + w / 2;
        const centerY = area.top + h / 2;
        const d = Math.min(68, w * 0.22, h * 0.28);
        const grip = Math.min(27, d * 0.55);
        const axisX = area.origin.left + engine().offset.x;
        const within = (x, y) => ({
            x: Math.max(area.left + 15, Math.min(area.right - 15, x)),
            y: Math.max(area.top + 15, Math.min(area.bottom - 15, y))
        });
        const path = (x, y, dx, dy) => [within(x, y), within(x + dx, y + dy)];
        switch (kind) {
            case 'zoom':
                return [path(centerX - grip, centerY, -d + grip, 0), path(centerX + grip, centerY, d - grip, 0)];
            case 'axis-stretch':
            case 'zoom-3d': {
                const x = kind === 'axis-stretch' ? axisX : centerX;
                return [path(x, centerY - grip, 0, -d + grip), path(x, centerY + grip, 0, d - grip)];
            }
            case 'z-pan':
                return [path(centerX - grip, centerY + d * 0.4, 0, -d), path(centerX + grip, centerY + d * 0.4, 0, -d)];
            case 'drag': {
                const x = highlight ? (highlight.left + highlight.right) / 2 : centerX;
                const y = highlight ? (highlight.top + highlight.bottom) / 2 : centerY;
                return [path(x, y, x > centerX + w / 4 ? -d : d, d * 0.34)];
            }
            default:
                return [path(centerX - d * 0.55, centerY + d * 0.3, d, -d * 0.55)];
        }
    }

    function drawGesture(now) {
        const motion = session.demoMotion;
        const live = session.down && session.touchPoints;
        const elapsed = Math.max(0, now - session.demoStarted) % 2100;
        const amount = reducedMotion.matches ? 0 : Math.max(0, Math.min(1, (elapsed - 270) / 820));
        const progress = amount * amount * (3 - 2 * amount);
        const opacity = reducedMotion.matches || live ? 1 :
            Math.min(1, elapsed / 140, Math.max(0, (1850 - elapsed) / 250));
        const alpha = String(Math.round(opacity * 100) / 100);
        touchDots.forEach((dot, index) => {
            const path = motion?.[index];
            const point = motion && (live ? live[index] : path && {
                x: path[0].x + (path[1].x - path[0].x) * progress,
                y: path[0].y + (path[1].y - path[0].y) * progress
            });
            if (dot.hidden !== !point) dot.hidden = !point;
            if (point) {
                const transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px)`;
                if (dot.style.transform !== transform) dot.style.transform = transform;
                if (dot.style.opacity !== alpha) dot.style.opacity = alpha;
            }
        });
    }

    function recordTouchPoints(event) {
        if (!session.step.demo) return;
        session.touchPoints = event.touches ? Array.from(event.touches, ({clientX, clientY}) => ({x: clientX, y: clientY})) :
            [{x: event.clientX, y: event.clientY}];
    }

    function placeCard(rects) {
        const {offsetWidth: width, offsetHeight: height} = card;
        const inset = 12;
        const maxX = Math.max(inset, window.innerWidth - width - inset);
        const maxY = Math.max(inset, window.innerHeight - height - inset);
        const lefts = [inset, maxX / 2, maxX];
        const tops = [inset, maxY, maxY / 2];
        let best = {x: inset, y: inset, score: Infinity};
        for (const y of tops) for (const x of lefts) {
            const box = {left: x, top: y, right: x + width, bottom: y + height};
            const score = rects.reduce((sum, rect) => sum + areaOf(intersection(box, margin(rect, 16))), 0);
            if (score < best.score) best = {x, y, score};
        }
        const transform = `translate(${Math.round(best.x)}px, ${Math.round(best.y)}px)`;
        if (card.style.transform !== transform) card.style.transform = transform;
    }

    function showNavigationLabels(step) {
        const show = step.id === 'navigation' && (!portrait() || navOpen());
        const layer = $('#arch-tour-nav-labels');
        if (layer.hidden === show) layer.hidden = !show;
        if (!show) return [];
        const bounds = [];
        for (const [button, label] of navigationLabels) {
            const rect = button.getBoundingClientRect();
            const isVisible = visible(button) && rect.left >= 0 && rect.right <= innerWidth &&
                rect.top >= 0 && rect.bottom <= innerHeight;
            if (label.hidden === isVisible) label.hidden = !isVisible;
            if (!isVisible) continue;
            const onLeft = (rect.left + rect.right) / 2 > innerWidth / 2;
            const x = Math.round(onLeft ? rect.left - 8 : rect.right + 8);
            const y = Math.round((rect.top + rect.bottom) / 2);
            const transform = `translate(${x}px, ${y}px) translate(${onLeft ? -100 : 0}%, -50%)`;
            if (label.style.transform !== transform) label.style.transform = transform;
            bounds.push(label.getBoundingClientRect());
        }
        return bounds;
    }

    function drawSpotlight(rects, labels) {
        const width = overlay.clientWidth;
        const height = overlay.clientHeight;
        const density = Math.min(window.devicePixelRatio || 1, 2);
        const toBox = ({left, top, right, bottom}) => [
            Math.round(left), Math.round(top), Math.round(right) - Math.round(left), Math.round(bottom) - Math.round(top)
        ];
        const padded = rects.map(rect => margin(rect, 3));
        const cutouts = padded.map(toBox);
        const controls = session.step.gesture && cutouts.length ?
            [...document.querySelectorAll('#status-pill.show, #annotation-menu.open, #annotation-split-btn, #top-right-menu-toggle')]
                .filter(visible).map(element => toBox(element.getBoundingClientRect())) : [];
        const layout = JSON.stringify([width, height, density, cutouts, controls]);
        if (session.spotlight !== layout) {
            session.spotlight = layout;
            const pixelWidth = Math.round(width * density);
            const pixelHeight = Math.round(height * density);
            if (spotlight.width !== pixelWidth) spotlight.width = pixelWidth;
            if (spotlight.height !== pixelHeight) spotlight.height = pixelHeight;
            const ctx = spotlightContext;
            const tint = 'rgba(9, 18, 32, 0.46)';
            ctx.setTransform(density, 0, 0, density, 0, 0);
            ctx.clearRect(0, 0, width, height);
            ctx.fillStyle = tint;
            ctx.fillRect(0, 0, width, height);

            // Update the cutouts in one canvas paint so animated targets never reload a mask.
            ctx.beginPath();
            for (const rect of cutouts) ctx.roundRect(...rect, 9);
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = '#000';
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';

            if (controls.length) {
                ctx.save();
                ctx.beginPath();
                for (const rect of controls) ctx.roundRect(...rect, 9);
                ctx.clip();
                ctx.clearRect(0, 0, width, height);
                ctx.fillStyle = tint;
                ctx.fillRect(0, 0, width, height);
                ctx.restore();
            }
            ctx.beginPath();
            for (const rect of cutouts) ctx.roundRect(...rect, 9);
            ctx.strokeStyle = '#65b5ff';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        placeCard([...padded, ...labels]);
    }

    const resolve = value => typeof value === 'function' ? value() : value;

    function render() {
        const {step} = session;
        const pages = route();
        const number = pages.indexOf(step);
        const label = `${section[step.group]} · ${number + 1} / ${pages.length}`;
        if (progress.textContent !== label) progress.textContent = label;
        if (title.textContent !== step.title) title.textContent = step.title;
        const instruction = resolve(step.text);
        const formula = step.group === 'plot' ? `y = ${curveExpression}` : surfaceExpression;
        const text = step.openingKeyboard || step.keys ? `目标解析式 ${formula}\n${instruction}` : instruction;
        if (description.textContent !== text) description.textContent = text;
        if (back.disabled !== (number <= 0)) back.disabled = number <= 0;
        const nextLabel = resolve(step.finish) ? '完成引导' :
            (step.id !== 'navigation' && (step.done || step.target)) ? '跳过此步' : '下一步';
        if (next.textContent !== nextLabel) next.textContent = nextLabel;
        const rects = highlights(step);
        drawSpotlight(rects, showNavigationLabels(step));
        session.demoMotion = step.demo ? gestureMotion(step.demo, canvasArea(), rects[0]) : null;
    }

    function scheduleFrame() {
        if (session && !document.hidden && !frame) frame = requestAnimationFrame(tick);
    }

    function cancelFrame() {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
    }

    function tick(now) {
        frame = 0;
        if (!session || document.hidden) return;
        const {step} = session;
        const pages = route();
        if (!pages.includes(step)) {
            const index = steps.indexOf(step);
            const replacement = step.id.startsWith('axis-') && portrait() ? pages.find(item => item.id === 'axis-tip') : null;
            enter(replacement || pages.find(item => steps.indexOf(item) > index), true);
        } else if (!session.down && session.acted && (step.done ? step.done(session.baseline) : step.clickOnly)) {
            forward();
        } else if ((!session.down || !['rotate', 'plane'].includes(step.region)) &&
            (!session.lastRender || now - session.lastRender >= 32)) {
            session.lastRender = now;
            render();
        }
        if (session?.demoMotion) drawGesture(now);
        scheduleFrame();
    }

    function makeRectInteraction(event, step) {
        if (!step.gesture) return true;
        const area = canvasArea(step.fullCanvas ? 0 : undefined);
        const coords = engine().getEventCoordinates(event);
        if (!contains(area, coords.x + area.origin.left, coords.y + area.origin.top)) return false;
        if (step.region === 'axis' && Math.abs(coords.x - engine().offset.x) > 24) return false;
        if (step.id === 'axis-stretch' && event.type === 'wheel' && !event.shiftKey) return false;
        if (event.type === 'wheel' && !step.wheel) return false;
        if (step.twoFingers && (event.type === 'mousedown' || event.touches?.length > 2)) return false;
        if (!step.twoFingers && event.touches?.length > 1) return false;
        return !step.hit || step.hit(coords);
    }

    function block(event) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
    }

    function moveFocus(event) {
        const selector = resolve(session.step.target);
        const candidates = [...card.querySelectorAll('button:not(:disabled)'), ...(selector ? document.querySelectorAll(selector) : [])]
            .flatMap(element => [element, ...element.querySelectorAll('input')])
            .filter(element => element.tabIndex >= 0 && !element.disabled && visible(element));
        const index = candidates.indexOf(document.activeElement);
        const nextIndex = index < 0 ? 0 : (index + candidates.length + (event.shiftKey ? -1 : 1)) % candidates.length;
        block(event);
        candidates[nextIndex]?.focus({preventScroll: true});
    }

    function gate(event) {
        // Arch delegates menu actions and archive download to internal scripted clicks.
        if (!session || !event.isTrusted) return;
        const {step} = session;
        const target = event.target;
        const type = event.type;
        if (type === 'keydown' && event.key === 'Tab') { moveFocus(event); return; }
        if (type === 'mouseup' || type === 'touchend' || type === 'touchcancel') {
            // Geometry tools place touch points on release, so a blocked press must also block its release.
            const rejected = type === 'touchend' && target.closest?.(canvas) &&
                (!session.down || (step.tool && !makeRectInteraction(event, step)));
            if (session.down) {
                if (event.touches?.length) recordTouchPoints(event);
                else {
                    session.down = null;
                    session.touchPoints = [];
                    session.demoStarted = performance.now();
                    if (!rejected && type !== 'touchcancel') session.acted = true;
                }
            }
            if (rejected) block(event);
            return;
        }
        if (card.contains(target)) {
            if (type === 'keydown' || type === 'keyup' || type === 'keypress') {
                if (event.key === 'Escape' && type === 'keydown') { block(event); stop(); return; }
                if (step.arrows && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
                    session.acted = true;
                    return;
                }
                if (['Enter', ' '].includes(event.key)) event.stopImmediatePropagation();
                else block(event);
            }
            return;
        }
        if (type === 'keydown' || type === 'keyup' || type === 'keypress') {
            if (event.key === 'Escape' && type === 'keydown') { block(event); stop(); return; }
            if (step.chat && target.closest?.(ai)) return;
            if (step.arrows && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { session.acted = true; return; }
            if (['Enter', ' '].includes(event.key) && !event.shiftKey && !event.altKey &&
                !event.ctrlKey && !event.metaKey && api.allowsControl(target)) return;
            block(event);
            return;
        }
        if (type === 'contextmenu' || type === 'dragstart' || type === 'drop' || type === 'auxclick') {
            block(event); return;
        }
        if (type === 'wheel' && step.chat && target.closest?.('.arch-tour-chat-messages')) return;
        const selector = resolve(step.target);
        const allowed = selector && target.closest?.(selector);
        const draggingSlider = step.slider?.().isDragging;
        if (type === 'pointerup' || type === 'pointercancel') {
            if (session.menuPointer?.id === event.pointerId) {
                session.menuPointer.released = type === 'pointerup' &&
                    document.elementFromPoint(event.clientX, event.clientY)?.closest('.trm-item') === session.menuPointer.item;
            }
            return;
        }
        if (type === 'pointermove') {
            if (!allowed && !session.down && !session.menuPointer && !draggingSlider) block(event);
            return;
        }
        if (type === 'mousemove' || type === 'touchmove') {
            if (!session.down && !allowed && !draggingSlider) block(event);
            else if (step.gesture && event.touches && event.touches.length !== (step.twoFingers ? 2 : 1)) block(event);
            else if (session.down) recordTouchPoints(event);
            return;
        }
        if (!allowed || (event.button !== undefined && event.button > 0 && type !== 'wheel') ||
            (type !== 'click' && !makeRectInteraction(event, step))) {
            block(event); return;
        }
        if (type === 'pointerdown') {
            if (allowed.matches('.trm-item')) session.menuPointer = {id: event.pointerId, item: allowed, released: false};
            if (!step.gesture && step.done && (!step.needsClick || target.closest(step.needsClick)))
                session.acted = true;
        }
        if (type === 'mousedown' || type === 'touchstart') {
            if (step.gesture) {
                session.down = type;
                recordTouchPoints(event);
            }
        } else if (type === 'wheel' && step.gesture) session.acted = true;
        else if (type === 'click' && !step.gesture && step.done && (!step.needsClick || target.closest(step.needsClick))) session.acted = true;
    }

    function mount() {
        if (overlay) return;
        overlay = document.createElement('div');
        overlay.id = 'arch-tour';
        overlay.hidden = true;
        overlay.innerHTML = `
            <canvas aria-hidden="true" id="arch-tour-spotlight"></canvas>
            <div id="arch-tour-gesture" aria-hidden="true">
                <span hidden></span><span hidden></span>
            </div>
            <div id="arch-tour-nav-labels" aria-hidden="true" hidden></div>
            <section id="arch-tour-card" class="cloud-upload-modal" aria-labelledby="arch-tour-title" tabindex="-1">
                <span id="arch-tour-progress"></span>
                <button type="button" id="arch-tour-exit" class="cloud-upload-close" aria-label="退出新手引导" title="退出新手引导">×</button>
                <div aria-live="polite" aria-atomic="true">
                    <h3 id="arch-tour-title"></h3><p id="arch-tour-text" class="cloud-upload-modal-notice"></p>
                </div>
                <div class="cloud-upload-modal-actions">
                    <button type="button" id="arch-tour-back" class="checkbox-modal-btn checkbox-cancel">上一步</button>
                    <button type="button" id="arch-tour-next" class="checkbox-modal-btn checkbox-confirm"></button>
                </div>
            </section>`;
        document.body.append(overlay);
        const labelLayer = $('#arch-tour-nav-labels');
        const buttons = [...$(nav).querySelectorAll('.sidebar-nav-btn'), $('#portrait-collapse-btn')];
        navigationLabels = buttons.map(button => {
            const label = document.createElement('span');
            label.textContent = button.title;
            labelLayer.append(label);
            return [button, label];
        });
        card = $('#arch-tour-card');
        title = $('#arch-tour-title');
        description = $('#arch-tour-text');
        progress = $('#arch-tour-progress');
        spotlight = $('#arch-tour-spotlight');
        spotlightContext = spotlight.getContext('2d');
        touchDots = [...$('#arch-tour-gesture').children];
        back = $('#arch-tour-back');
        next = $('#arch-tour-next');
        back.addEventListener('click', backward);
        next.addEventListener('click', () => forward(true));
        $('#arch-tour-exit').addEventListener('click', () => stop());

        const practice = document.createElement('div');
        practice.id = 'arch-tour-ai';
        practice.hidden = true;
        practice.innerHTML = `
            <div class="arch-tour-chat-messages" aria-live="polite"></div>
            <form><input type="text" id="arch-tour-ai-input" aria-label="练习问题" placeholder="输入练习问题…">
                <button type="submit" id="arch-tour-ai-send">发送</button></form>`;
        $('#ai-chat-panel').append(practice);
        for (const type of ['keydown', 'keyup', 'keypress'])
            practice.addEventListener(type, event => event.stopPropagation());
        practice.querySelector('form').addEventListener('submit', event => {
            event.preventDefault();
            const input = $('#arch-tour-ai-input');
            const message = input.value.trim();
            if (!session || !message) return;
            chatMessage(message, 'user');
            chatMessage(mockReply, 'bot');
            input.value = '';
        });

    }

    function bindSessionEvents(signal) {
        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup',
            'touchstart', 'touchmove', 'touchend', 'touchcancel', 'click', 'auxclick', 'contextmenu', 'dragstart', 'drop',
            'wheel', 'keydown', 'keyup', 'keypress']) {
            window.addEventListener(type, gate, {capture: true, passive: false, signal});
        }
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) cancelFrame();
            else scheduleFrame();
        }, {signal});
    }

    function chatMessage(text, type) {
        const messages = $(ai).querySelector('.arch-tour-chat-messages');
        const bubble = document.createElement('div');
        bubble.className = `ai-chat-bubble ${type}`;
        bubble.textContent = text;
        messages.append(bubble);
        messages.scrollTop = messages.scrollHeight;
    }

    function openChat() {
        if (!session || isChatOpen()) return;
        const panel = $('#ai-chat-panel');
        session.chatStyles = {display: panel.style.display, hidden: panel.classList.contains('chat-hidden')};
        panel.style.display = 'flex';
        panel.classList.add('arch-tour-practice-chat');
        panel.classList.remove('chat-hidden');
        $(ai).hidden = false;
        if (!$(ai).querySelector('.ai-chat-bubble')) chatMessage('你好！可以在这里试着问我一个问题。', 'bot');
    }

    function closeChat() {
        if (!session || !isChatOpen()) return;
        const panel = $('#ai-chat-panel');
        $(ai).hidden = true;
        panel.classList.remove('arch-tour-practice-chat');
        panel.classList.toggle('chat-hidden', session.chatStyles.hidden);
        panel.style.display = session.chatStyles.display;
        if (session.step?.id === 'ai-try') session.acted = true;
    }

    const api = window.ArchOnboarding = {
        start, openChat, closeChat, get active() { return Boolean(session); },
        get pickingSecondLinePoint() { return session?.step?.id === 'line-second'; },
        demoLocalSave() {
            if (!session) return false;
            if (session.step?.id === 'save') {
                engine().showTopPrompt('已完成本地保存演示，本次未生成文件', false, 2400);
                session.acted = true;
            }
            return true;
        },
        allowsControl(element) {
            if (!session) return true;
            const selector = resolve(session.step.target);
            return Boolean(selector && element.closest?.(selector));
        },
        allowsMenuItem(item) {
            return !session || (session.menuPointer?.released && session.menuPointer.item === item);
        }
    };
    mountInvite();
})();
