/* A draft owns its parser registries, derived entries and plot caches. The live
 * engine supplies the camera and WebGL programs, never the destination scene. */
window.ArchKeyboardPreview = (() => {
    let current = null, pending = null, last = null;
    const noop = () => {};
    function clear(engine) {
        clearTimeout(pending); last = null;
        if (!current) return;
        const {ctx} = current;
        for (const records of [ctx.cache3D.meshes, ctx.cache3D.lines])
            for (const record of records.values()) ctx.release3DBuffers(record);
        if (ctx._implicitGLCache) for (const batches of [ctx._implicitGLCache.lines,ctx._implicitGLCache.fills])
            for (const batch of batches.values()) ctx.gl.deleteBuffer(batch.vbo);
        ctx.disposeBatchedPointBuffers();
        current = null;
        engine._gridBufferKey = null;
        engine.requestDraw();
    }
    function parsingContext(engine) {
        const ctx = Object.create(engine), registry = engine.calcJSUtils;
        Object.defineProperty(ctx,'entries',{value:engine.entries.slice(), writable:true});
        Object.assign(ctx,{
            variables:new Map(engine.variables),
            calcJSUtils:{...registry, calc3:registry.calc3.slice(), customFunctions:{...registry.customFunctions},
                advancedCustomFunctionNames:registry.advancedCustomFunctionNames.slice(), advancedCustomFunctions:{...registry.advancedCustomFunctions}},
            cache3D:{meshes:new Map(), lines:new Map()}, _asyncDrawing:null, _batchedPointBuffers:null,
            _implicitGLCache:null, _implicitDisplayEntries:null, _implicitCellCache:new Map(),
            blocks01:new Set(), orderedBlocks01ForImplicitProcessing:[], implicitFillData:new Map(),
            implicttempdata:[], implictplotindex:[0], implictplotdata:[], plottedFunctionPoints:[],
            showTopPrompt:noop, updateZViewControls:noop, calculateAuxiliary3D:noop
        });
        return ctx;
    }
    function build(engine, text, plotHue) {
        const source = engine.normalizeMathInput(text);
        if (!source || /^(\/\/|\$|data:image)/i.test(source) || /[=<>+\-*/^,?:&|!]$/.test(source)) return;
        const declaration = engine.getEntryInputDeclaration(source);
        if (declaration) {
            const key = declaration.name.toLowerCase();
            if (engine.findEntryInputConflict(declaration) >= 0 || engine.getRegisteredInputFunction(key) ||
                engine.entries.some(e => (e.key || e.name)?.toLowerCase() === key)) return;
        }
        // The input committer can promote an existing auto-plot. Leave that action to Submit.
        if (engine.entries.some(e => e.isAutoCreatedPlot && engine.normalizeMathInput(e.expr).toLowerCase() === source.toLowerCase())) return;
        const ctx=parsingContext(engine);
        const baseCount = ctx.entries.length;
        ctx.appendParsedInput(source,declaration,-1,null,false,plotHue);
        const entries = ctx.entries.slice(baseCount);
        if (entries.every(e => e.type === 'variable' || e.type === 'constant') || entries.some(e => e.type === 'text')) return;
        // Non-coordinate function definitions have no automatic plot to compile.
        // Compile a call with numeric arguments to validate their body as well.
        for (const definition of entries) {
            if (definition.type !== 'custom_function_definition' || entries.some(e => e.isAutoCreatedPlot)) continue;
            const call = 'y=' + definition.name + '(' + definition.params.map(() => '0').join(',') + ')';
            const probe = ctx.parseInputInternal(call.toLowerCase(),call);
            ctx.recompileFunctions([probe]);
            if (probe.compilationError) return;
        }
        ctx.recalculateVariableValues(entries);
        ctx.recompileFunctions(entries);
        ctx.recalculatePointLists(entries);
        ctx.recalculateGeometryObjects(entries);
        if (entries.some(e => e.compilationError || e.parameterRangeError || (e.type === 'geometry' && !e.isMeaningful))) return;
        ctx.entries = entries;
        const engineMethods = Object.getPrototypeOf(engine);
        ctx.processImplicitBlocksOnGrid = engineMethods.processImplicitBlocksOnGrid;
        ctx.recalculate3D = engineMethods.recalculate3D;
        current = {ctx};
        engine._gridBufferKey = null;
        engine.requestDraw();
    }
    function update(engine, text, plotHue) {
        if (last === text) return;
        clear(engine);
        last = text;
        if (!text) return;
        pending = setTimeout(() => {
            // Partial keyboard input commonly fails to parse between keystrokes.
            try { build(engine,text,plotHue); } catch { clear(engine); }
        }, 110);
    }
    function draw2D(width,height) {
        if (!current) return;
        const {ctx} = current;
        const key = [width,height,ctx.scaleX,ctx.scaleY,ctx.offset.x,ctx.offset.y].join(',');
        if (current.view !== key) {
            ctx.clearPlotData();
            current.view = key;
        }
        for (const e of ctx.entries) {
            if (e.type === 'geometry') {
                ctx.plotSingleGeometryGL(e,width,height);
                if (['polygon','polyeq'].includes(e.geometryType)) ctx.drawPolygons2D(width,height,e);
            } else if (e.type === 'point_list') ctx.plotPointListGL(e,width,height);
            else if (e.type === 'function') {
                if (['x','y'].includes(e.plotType)) ctx.plotExplicitFunctionGL(e,width,height);
                else if (e.plotType === 'parametric') ctx.plotParametricFunctionGL(e,width,height);
                else {
                    ctx.processImplicitBlocksOnGrid(width,height);
                    ctx.drawImplicitGL(width,height);
                }
            }
        }
    }
    function draw3D(drawMesh,drawLine) {
        if (!current) return;
        const {ctx} = current;
        const key = JSON.stringify([ctx.scale3D,ctx.axisScales3D,ctx.offset3D,ctx.bounds3D]);
        if (key !== current.view) {
            ctx.recalculate3D();
            current.view = key;
        }
        for (const [index,mesh] of ctx.cache3D.meshes) drawMesh(mesh,index,ctx.entries[index]);
        for (const [index,line] of ctx.cache3D.lines) drawLine(line,index,ctx.entries[index]);
    }
    return {parsingContext,update,clear,draw2D,draw3D,pointLists:()=>current?.ctx.entries.filter(e=>e.type==='point_list') || [],get active(){return !!current;}};
})();
