if (typeof globalThis.requestAnimationFrame !== 'function') {
    globalThis.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 1000 / 60);
    globalThis.cancelAnimationFrame = handle => clearTimeout(handle);
}

/* Worker adapter for the existing Arch numerical and tessellation code.
 * This prelude runs before the shared engine definitions. No browser objects,
 * user interface events, or GPU resources are transferred across the boundary.
 */
globalThis.window = globalThis;
// The shared sandbox classifies host values using browser interface constructors.
// Workers have no DOM instances. Empty nominal types let these instanceof checks
// return false without granting the sandbox any DOM or network capability.
for (const name of ['Node','Element','DOMRectReadOnly','DOMTokenList','CSSStyleDeclaration',
    'CanvasRenderingContext2D','ImageData','NodeList','HTMLCollection','FileList']) {
    if (typeof globalThis[name] === 'undefined')
        Object.defineProperty(globalThis,name,{value:class WorkerAbsentHostType {},configurable:false,writable:false});
}
globalThis.document = {
    body: {dataset: {}, classList: {contains: () => false}},
    getElementById(id) {
        const text = globalThis.__archAsyncWasm?.[id];
        return text === undefined ? null : {dataset: {archUrl: text}};
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    documentElement: {style: {}}
};
globalThis.alert = message => { throw new Error(String(message)); };

globalThis.__archAsyncStart = async function () {
    try {
        await ArchScriptSandbox.ready;
        if (typeof ArchCore !== 'undefined') {
            await new Promise(resolve => ArchCore.onReady(resolve));
        }
        const originalRecalculate3D = ArchEngine.prototype.recalculate3D;
        let engine = null;
        let advancedSignature = null, registryInput = null;
        let busy = false;

        const omitted = new Set(['func', 'funcX', 'funcY', 'funcZ', 'compiledFunc',
            'webglVertices', 'webglFillVertices', 'cachedPoints', 'archProgram',
            'slider', 'sliderInstance', 'vbo', 'nbo', 'ibo']);
        function plain(value, seen = new Set()) {
            if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return value;
            if (typeof value !== 'object') return undefined;
            if (seen.has(value)) return undefined;
            if (ArrayBuffer.isView(value)) return Array.from(value);
            seen.add(value);
            let result;
            if (Array.isArray(value)) result = value.map(item => plain(item, seen));
            else if (value instanceof Map) result = [...value].map(([key,item]) => [plain(key,seen),plain(item,seen)]);
            else if (value instanceof Set) result = [...value].map(item => plain(item,seen));
            else {
                result = {};
                for (const key of Object.keys(value)) {
                    if (omitted.has(key) || (key.startsWith('_') && key !== '__asyncId')) continue;
                    const item = plain(value[key], seen);
                    if (item !== undefined) result[key] = item;
                }
            }
            seen.delete(value);
            return result;
        }

        function cpuGL(owner, packets) {
            const bindings = new Map();
            const positions = new Map();
            let nextId = 0, color = [0,0,0,1], colorSource = null, offset = [owner.offset.x,owner.offset.y], lineWidth = 1.5;
            const gl = {
                ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, STATIC_DRAW: 35044,
                DYNAMIC_DRAW: 35048, FLOAT: 5126, TRIANGLES: 4, LINES: 1,
                createBuffer() { return {id: ++nextId, data: null}; },
                bindBuffer(target, buffer) { bindings.set(target,buffer); },
                bufferData(target, data) {
                    const buffer = bindings.get(target);
                    if (!buffer) throw new Error('Worker buffer is not bound');
                    buffer.data = typeof data === 'number' ? new Uint8Array(data) : data.slice();
                },
                bufferSubData(target, offsetBytes, data) {
                    const buffer = bindings.get(target);
                    if (!buffer?.data) throw new Error('Worker buffer has no storage');
                    new Uint8Array(buffer.data.buffer,buffer.data.byteOffset,buffer.data.byteLength)
                        .set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),offsetBytes);
                },
                deleteBuffer(buffer) { if (buffer) buffer.data = null; },
                vertexAttribPointer(location,size,type,normalized,stride,offsetBytes) {
                    positions.set(location,{size,stride,offsetBytes,buffer:bindings.get(gl.ARRAY_BUFFER)});
                },
                enableVertexAttribArray() {}, disableVertexAttribArray() {},
                uniform4fv(location, values) {
                    if (location === 'color') {color=Array.from(values);colorSource=owner._asyncColorSources?.get(values) || null;}
                },
                uniform2f(location,x,y) { if (location === 'viewOffset') offset = [x,y]; },
                uniform1f() {}, useProgram() {}, lineWidth(value) { lineWidth = value; },
                drawArrays(mode, first, count) {
                    if (!count) return;
                    const attribute = positions.get('position');
                    const buffer = attribute?.buffer || bindings.get(gl.ARRAY_BUFFER);
                    if (!buffer?.data) throw new Error('Worker draw has no vertex data');
                    const source = new Float32Array(buffer.data.buffer, buffer.data.byteOffset, buffer.data.byteLength / 4);
                    const stride = attribute?.stride ? attribute.stride/4 : (attribute?.size || 2);
                    const start = (attribute?.offsetBytes || 0)/4 + first*stride;
                    const vertices = new Float32Array(count*2);
                    const originX = (offset[0]-owner.offset.x)/owner.scaleX;
                    const originY = (owner.offset.y-offset[1])/owner.scaleY;
                    for (let i=0;i<count;i++) {
                        vertices[i*2] = source[start+i*stride];
                        vertices[i*2+1] = source[start+i*stride+1];
                    }
                    const entry=owner.__packetOwner;
                    const strokeWidth=mode===gl.TRIANGLES ? (gl._archStrokeWidth ||
                        (entry && (entry.type==='function' || entry.type==='point_list') ? owner.getPlotEntryThickness(entry) : 0)) : 0;
                    (owner.__asyncPackets || packets).push({entryId:entry?.__asyncId ?? null,
                        strokeWidth, strokeScaleX:owner.scaleX, strokeScaleY:owner.scaleY,
                        mode,vertices,origin:{x:originX,y:originY},color:color.slice(),
                        colorSource:colorSource ? {hsb:colorSource.slice()} : null,lineWidth,bufferId:buffer.id});
                }
            };
            return gl;
        }

        function installUIStubs(target) {
            for (const name of ['requestDraw','updateEntryList','updateStatisticsValues','updateZViewControls',
                'calculateAuxiliary3D','updateGeometryMeasurementDisplay','updateGlobalPlayState',
                'updateHistoryButtons','showTopPrompt','updateEntryVariableValuesDisplay',
                'updatePrecisionLabels','updateParametricRangeLabels','updateCategoryButtonIcon','syncStyleParameterDisplay',
                'updateGlowFallback','restoreOriginalPrecisions','init']) target[name] = () => {};
            // The full graph pass must complete before any tessellation.
            target.recalculate3D = () => {};
            const originalPlotGeometry = ArchEngine.prototype.plotSingleGeometryGL;
            target.plotSingleGeometryGL = function(entry,...args) {
                // Filled polygons are rendered from their calculated points on the
                // UI thread; the legacy outline packet would never be displayed.
                if (entry.geometryType==='polygon' || entry.geometryType==='polyeq') return;
                this.__packetOwner=entry;
                try { return originalPlotGeometry.call(this,entry,...args); }
                finally { this.__packetOwner=null; }
            };
            // Preserve color inputs separately from geometry so theme changes can
            // repaint the existing UI-thread buffers without another worker job.
            const convertColor = ArchEngine.prototype.hsbToRgbaArray;
            target._asyncColorSources = new WeakMap();
            target.hsbToRgbaArray = function(...args) {
                const rgba = convertColor.apply(this,args);
                this._asyncColorSources.set(rgba,args.slice(0,6));
                return rgba;
            };
        }

        let inputDefinitions = new Map(), inputStyles = new Map();
        let registrySignature = null, mathSettings = null, renderContext = null;
        let published3D = new Map(), publishedScene = null, currentWork = null;
        let cancelledJob = null;
        const pendingEvaluated=new Set();
        const identifier = entry => entry.__asyncId;
        const parameterCaches = new WeakMap();
        const isParameter = entry => ['parametric','parametric3d','parametricSurface'].includes(entry.plotType);
        function parameterSource(entry) {
            return JSON.stringify([entry.plotType,entry.processedExprX,entry.processedExprY,entry.processedExprZ,
                entry.largeOpTokensX,entry.largeOpTokensY,entry.largeOpTokensZ,entry.parametricParameters,entry.parametricBoundTokens]);
        }
        function parameterState(entry,dimension) {
            if (entry.compilationError || !entry.funcX || !entry.funcY) return null;
            if (!entry._asyncParameterSource) entry._asyncParameterSource=parameterSource(entry);
            const globalRange=(entry.parametricParameters || [{global:true}]).some(parameter=>parameter.global) ? [engine.tmin,engine.tmax] : null;
            const steps=entry.plotType==='parametricSurface' ? engine.getParametricSurfaceResolution() :
                dimension==='2D' ? Math.max(2,Math.min(100000,Math.floor(engine.explicitPrecisionStep*100))) :
                Math.max(100,Math.min(100000,Math.floor(engine.explicitPrecisionStep*200)));
            return {source:entry._asyncParameterSource,advanced:advancedSignature,
                values:JSON.stringify([globalRange,(entry.dependencies || []).filter(name=>engine.variables.has(name)).map(name=>[name,engine.variables.get(name)]),
                    steps,engine.integralNumSteps,engine.autoBreakpointDetectionEnabled]),steps};
        }
        function sameParameterState(cache,state) {
            return cache && state && cache.source===state.source && cache.advanced===state.advanced && cache.values===state.values;
        }
        function parameterCache(entry) {
            let cache=parameterCaches.get(entry);
            if (!cache) parameterCaches.set(entry,cache={});
            return cache;
        }
        function ensure2DParameter(entry) {
            const state=parameterState(entry,'2D'),store=parameterCache(entry);
            if (!state) {entry.cachedPoints=[];return;}
            if (sameParameterState(store.d2,state)) {
                entry.cachedPoints=store.d2.points;
                currentWork.parameterCacheHits.push(identifier(entry));
            } else {
                entry.cachedPoints=[];
                const start=engine.plottedFunctionPoints.length;
                try {engine.recalculateParametricCache(entry);}
                finally {engine.plottedFunctionPoints.length=start;}
                store.d2={...state,points:entry.cachedPoints};
                currentWork.parameterSamples.push(identifier(entry));
            }
            const ownerKey=engine._plotPointOwnerKey ||= Symbol('plotPointOwner');
            for (const point of entry.cachedPoints || []) if (point) {
                point[ownerKey]=entry;
                if (!engine._asyncParameterPointSet.has(point)) {
                    engine._asyncParameterPointSet.add(point);engine.plottedFunctionPoints.push(point);
                }
            }
        }
        function sampleCurve3D(entry,steps) {
            const ranges=engine.resolveParametricRanges(entry);
            if (!ranges) return null;
            const [[minimum,maximum]]=ranges,advanced=engine.calcJSUtils.getAdvancedFuncsMap();
            const sample=t=>{
                try {
                    const point=[entry.funcX(t,engine.variables,Math,advanced),entry.funcY(t,engine.variables,Math,advanced),
                        entry.plotType==='parametric3d' ? entry.funcZ(t,engine.variables,Math,advanced) : 0];
                    return point.every(value=>Number.isFinite(value) && Math.abs(value)<1e20) ? point : null;
                } catch(_){return null;}
            };
            const points=new Array(steps+1),low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
            for(let i=0;i<=steps;i++) {
                const point=points[i]=sample(minimum*(1-i/steps)+maximum*(i/steps));
                if(point)for(let axis=0;axis<3;axis++){low[axis]=Math.min(low[axis],point[axis]);high[axis]=Math.max(high[axis],point[axis]);}
            }
            if(!Number.isFinite(low[0]))return null;
            const center=low.map((value,axis)=>value*.5+high[axis]*.5),segments=[];
            for(let i=1;i<=steps;i++) {
                const p=points[i-1],q=points[i];
                if(!p || !q)continue;
                if(engine.autoBreakpointDetectionEnabled) {
                    const middle=sample(minimum*(1-(i-.5)/steps)+maximum*((i-.5)/steps));
                    if(!middle)continue;
                    const length=Math.hypot(...p.map((v,axis)=>v-q[axis]));
                    const deviation=Math.hypot(...p.map((v,axis)=>middle[axis]-(v*.5+q[axis]*.5)));
                    // View-independent checks: avoid joining opposite sides of an
                    // undefined/pole interval without truncating the parameter domain.
                    if(deviation>Math.max(1e-12,length*.75))continue;
                    const beyond=p.reduce((sum,v,axis)=>sum+(middle[axis]-v)*(middle[axis]-q[axis]),0);
                    if(beyond>length*length*.05 && deviation>length*.1)continue;
                }
                segments.push(p.map((v,axis)=>v-center[axis]),q.map((v,axis)=>v-center[axis]));
            }
            return segments.length ? {segments,sampleView:{x:center[0],y:center[1],z:center[2],scale:1}} : null;
        }
        function curveRecord(entry,cache) {
            const thickness=engine.highPerformancePlottingEnabled ? 1 : (entry.thickness ?? 3),thick=thickness>1.5;
            const style=JSON.stringify([entry.color,thickness]);
            if(cache.record && cache.wireThick===thick) {
                cache.record.vbo.data=cache.vertices;
                if(cache.wireStyle!==style) cache.record={...cache.record,color:entry.color,thickness};
                cache.wireStyle=style;
                return cache.record;
            }
            const vertices=[];
            for(let i=0;i<cache.curve.segments.length;i+=2) {
                const p=cache.curve.segments[i],q=cache.curve.segments[i+1];
                if(thick)vertices.push(...p,...q,1,...q,...p,1,...p,...q,-1,...q,...p,-1,...q,...p,1,...p,...q,-1);
                else vertices.push(...p,...q);
            }
            cache.vertices=new Float32Array(vertices);
            cache.wireThick=thick;cache.wireStyle=style;
            cache.record={vbo:engine.createBuffer(cache.vertices),count:cache.vertices.length/(thick?7:3),color:entry.color,
                isThick:thick,thickness,sampleView:cache.curve.sampleView};
            cache.record.vbo.data=cache.vertices;
            return cache.record;
        }
        function ensure3DParameter(entry,index) {
            const surface=entry.plotType==='parametricSurface',map=surface?engine.cache3D.meshes:engine.cache3D.lines;
            const frameVisible=!engine.showPlaybackControls || !engine.currentFrame || !entry.displayFrame || entry.displayFrame===engine.currentFrame;
            const visible=engine.getEffectiveVisibility(entry) || engine.showHiddenMath;
            const overlay=entry.plotType!=='parametric' || engine.overlayDrawingEnabled || entry.extendTo3D;
            if(!frameVisible || !visible || engine.isHiddenByCheckbox(entry) || !overlay) {map.delete(index);return;}
            const state=parameterState(entry,'3D'),store=parameterCache(entry);
            if(!state){map.delete(index);return;}
            let cache=store.d3;
            if(!sameParameterState(cache,state)) {
                map.delete(index);
                cache={...state};
                if(surface) {
                    const previous=engine._asyncFullParameterRange;engine._asyncFullParameterRange=true;
                    try {engine.buildParametricSurfaceMesh(entry,index);} finally {engine._asyncFullParameterRange=previous;}
                    cache.record=map.get(index) || null;
                    if(cache.record){cache.vertices=cache.record.vbo.data;cache.normals=cache.record.nbo.data;}
                } else cache.curve=sampleCurve3D(entry,state.steps);
                store.d3=cache;
                currentWork.parameterSamples.push(identifier(entry));currentWork.meshEntries.push(identifier(entry));
            } else currentWork.parameterCacheHits.push(identifier(entry));
            if(surface) {
                if(!cache.record){map.delete(index);return;}
                cache.record.vbo.data=cache.vertices;cache.record.nbo.data=cache.normals;
                const style=JSON.stringify(entry.color);
                if(cache.wireStyle!==style)cache.record={...cache.record,color:entry.color};
                cache.wireStyle=style;map.set(index,cache.record);
            } else {
                if(!cache.curve){map.delete(index);return;}
                map.set(index,curveRecord(entry,cache));
            }
        }

        function definitionKey(entry) {
            let expression = entry.originalExprWithPoints || entry.expr;
            if (entry.type === 'variable' && entry.isEditableIndependent) expression = null;
            if (entry.type === 'geometry' && entry.geometryType === 'point')
                expression = engine.dependencyRelationKey(String(expression));
            return JSON.stringify([entry.type,entry.geometryType,entry.name,entry.key,entry.autoNumber,
                expression,entry.plotType,entry.body,entry.bodyJs,entry.params,entry.isEditableIndependent,
                entry.dependencies,entry.objectDependencies,entry.variableDependencies,entry.parametricParameters]);
        }
        function styleKey(entry) {
            return JSON.stringify([entry.visible,entry.displayFrame,entry.extendTo3D,
                entry.sliceAxis,entry.sliceVal,entry.isSelected,entry.lineDash,entry.circleFilled,entry.isLocked,entry.dragEnabled,
                entry.locked,entry.playState]);
        }
        function reconcileEntries(incoming) {
            const previous = new Map((engine.entries || []).map(entry=>[identifier(entry),entry]));
            const definitions = new Map(), styles = new Map(), restyle = new Set();
            let definitionChanged = false;
            engine.entries = incoming.map(input=>{
                const id=identifier(input), old=previous.get(id);
                if (input.__asyncUnchanged) {
                    if (!old) throw new Error('Missing incremental object '+id);
                    definitions.set(id,inputDefinitions.get(id)); styles.set(id,inputStyles.get(id));
                    return old;
                }
                const key=definitionKey(input), style=styleKey(input);
                let entry=old;
                if (!old || inputDefinitions.get(id)!==key) {
                    entry=input;
                    definitionChanged=true;
                } else {
                    // Preserve computed coordinates, dependency references, compiled
                    // closures and sampling caches when only controls have changed.
                    const controls=['expr','originalExprWithPoints','min','max','step','playState','playMode',
                        'playDirection','color','visible','thickness','displayFrame','extendTo3D','sliceAxis',
                        'sliceVal','isSelected','lineDash','circleFilled','isLocked','locked','dragEnabled'];
                    for (const field of controls) {
                        if (field === 'thickness') {
                            if (!input.styleExpressions?.thickness && input.thickness !== undefined)
                                engine.applyStyleValue(entry, field, input.thickness);
                            continue;
                        }
                        if (field in input) entry[field]=input[field];
                    }
                    if (input.styleExpressions) entry.styleExpressions=input.styleExpressions;
                    else if (entry.styleExpressions) delete entry.styleExpressions;
                    if (entry.type==='variable' && entry.isEditableIndependent) entry.value=input.value;
                    for (const field of Object.keys(input)) if (field.endsWith('_expr')) entry[field]=input[field];
                }
                if (!old || inputStyles.get(id)!==style) {
                    restyle.add(entry);
                    entry.webglVertices=null;
                }
                definitions.set(id,key); styles.set(id,style);
                return entry;
            });
            if (previous.size!==incoming.length || [...previous.keys()].some(id=>!definitions.has(id))) definitionChanged=true;
            inputDefinitions=definitions;inputStyles=styles;
            return {restyle,definitionChanged};
        }
        function installWorkCounters(target) {
            for (const [name,key] of [['recompileFunctions','compiled'],['recalculateGeometryObjects','geometry'],
                ['recalculateVariableValues','variables'],['recalculatePointLists','pointLists']]) {
                const fn=target[name];target[name]=function(entries,...args){
                    if (currentWork) currentWork[key].push(...(entries || this.entries).map(identifier));
                    const value=fn.call(this,entries,...args);
                    if(name==='recompileFunctions') for(const entry of entries || this.entries)
                        if(isParameter(entry)) entry._asyncParameterSource=parameterSource(entry);
                    return value;
                };
            }
            for (const name of ['parseInputInternal','parseGeometryDefinition']) {
                const fn=target[name];target[name]=function(...args){if(currentWork)currentWork.parsed++;return fn.apply(this,args)};
            }
            const rebuild=target.rebuildDependencyIndex;
            target.rebuildDependencyIndex=function(...args){if(currentWork)currentWork.graphBuilds++;return rebuild.apply(this,args)};
        }
        // Count each mathematical entry once, including entries reused from cache.
        // Progress messages are throttled independently of the numerical engine.
        function entryProgress(message,phase,entries) {
            let tracked=new Set(entries.filter(entry=>entry.type!=='text')),done=new Set();
            let lastPercent=-1,lastSent=0;
            const report=(force=false)=>{
                const total=tracked.size,completed=done.size;
                const percent=total ? Math.floor(completed*100/total) : 100;
                const now=performance.now();
                if(!force && (percent===lastPercent || now-lastSent<32)) return;
                lastPercent=percent;lastSent=now;
                postMessage({type:'progress',id:message.id,scene:message.scene,phase,completed,total});
            };
            const progress={
                start(current,affected) {
                    tracked=new Set(current.filter(entry=>entry.type!=='text'));
                    done=new Set([...tracked].filter(entry=>!affected.has(entry)));
                    report();
                },
                complete(batch) {for(const entry of batch)if(tracked.has(entry))done.add(entry);report();},
                finish() {done=new Set(tracked);report(true);}
            };
            report(true);
            return progress;
        }
        async function checkpoint(message) {
            await new Promise(resolve=>setTimeout(resolve,0));
            if (cancelledJob===message.id) throw {cancelled:true};
        }
        function dependencyPrecisionKey() {
            return engine.getDependencyPrecisionKey();
        }

        function prepare(state, packets) {
            if (!engine) {
                engine = Object.create(ArchEngine.prototype);
                engine.calcJSUtils = Function('return (' + globalThis.__calcJSUtilsSource + ')')();
                installUIStubs(engine);
                installWorkCounters(engine);
            }
            const oldPoints = engine.plottedFunctionPoints || [];
            for (const [key,value] of Object.entries(state)) {
                if (['calcJSUtils','variables','cache3D','statisticsRuntime','canvas','canvasContainer',
                     'gl','glTop','axisCtx','entries','__proto__','constructor','prototype'].includes(key)) continue;
                if (typeof engine[key] === 'function') continue;
                engine[key] = value;
            }
            const entryChanges=reconcileEntries(state.entries || []);
            if (!engine.variables) engine.variables=state.variables instanceof Map ? new Map(state.variables) : new Map(state.variables || []);
            for (const key of ['allowedVariableKeys','disallowedVariableKeys','geometryKeywords','defaultAdvancedFunctionNames']) {
                if (!(engine[key] instanceof Set)) engine[key] = new Set(engine[key] || []);
            }
            if (!engine.allowedVariableKeys.size) engine.allowedVariableKeys = new Set('abcdfghijklmnopqrstuvw');
            if (!engine.disallowedVariableKeys.size) engine.disallowedVariableKeys = new Set('exyz');
            engine.offset ||= {x:0,y:0};
            engine.offset3D ||= {x:0,y:0,z:0};
            const size = state.canvasSize || {width:state.width || 800,height:state.height || 600};
            engine.canvasContainer = {clientWidth:size.width,clientHeight:size.height};
            engine.canvas = {clientWidth:size.width,clientHeight:size.height,width:size.width,height:size.height,bounds3D:engine.bounds3D};
            engine.explicitPrecisionSlider = {options:{value:state.explicitPrecisionStep || 2}};
            engine.implicitPrecisionSlider = {options:{value:20/(state.implicitPrecisionStep || 5)}};
            engine.statistics ||= StatisticsEngine.createDefault();
            engine.statisticsRuntime ||= {values:[],errors:[],regressions:new Map()};
            engine.annotations ||= [];
            engine._styledAnnotations = null;
            for (const annotation of engine.annotations) if (annotation.styleExpressions) (engine._styledAnnotations ||= new Set()).add(annotation);
            engine.traceState = {active:false};
            engine.selectionState ||= {selectedEntries:[],selectedAnnotations:[]};
            // Structured snapshots copy these references independently of entries.
            // Restore their identity before existing geometry/style code compares them.
            const entriesById = new Map(engine.entries.map(entry => [entry.__asyncId,entry]));
            const restoreEntry = reference => reference?.__asyncId == null ? null : (entriesById.get(reference.__asyncId) || null);
            for (const key of ['highlightedObject','geometryHoverObject','dragSnapHighlight','createdHighlight'])
                engine[key] = restoreEntry(engine[key]);
            engine.selectionState.selectedEntries = (engine.selectionState.selectedEntries || []).map(restoreEntry).filter(Boolean);
            engine.builtinAxisEntries ||= [
                {type:'geometry',geometryType:'line',name:'Xaxis',isMeaningful:true,x1:0,y1:0,x2:1,y2:0},
                {type:'geometry',geometryType:'line',name:'Yaxis',isMeaningful:true,x1:0,y1:0,x2:0,y2:1}
            ];
            engine.builtinOriginEntry ||= {type:'geometry',geometryType:'point',name:'O',isMeaningful:true,x_val:0,y_val:0};
            engine.entryAutoNumberCounters ||= {func:0,eq:0,para:0,plist:0};
            engine.isPanning = engine.dragging = engine.isZooming = engine.isSmoothPanningActive = false;
            engine.isCapturingForCache = false;
            engine.blocks01 ||= new Set();
            engine.implictplotindex ||= [0]; engine.implictplotdata ||= []; engine.implicttempdata ||= [];
            engine.orderedBlocks01ForImplicitProcessing ||= []; engine.implicitFillData ||= new Map();
            engine.currentUnitStep ||= 0; engine.plottedFunctionPoints=oldPoints;
            engine._implicitCellCache ||= new Map();
            engine.cache3D ||= {meshes:new Map(),lines:new Map(),labels:[]};
            engine.__asyncPackets=packets;
            if (!engine.gl) {engine.gl=cpuGL(engine,packets);engine.lineVertexBuffer=engine.gl.createBuffer();}
            engine.attributeLocations={vertexPosition:'position'};
            engine.uniformLocations={color:'color',viewOffset:'viewOffset',viewScale:'viewScale',canvasCssSize:'canvasCssSize'};
            if (state.calcJSUtils?.__asyncUnchanged && !registryInput) throw new Error('Missing incremental function registry');
            const functions=state.calcJSUtils?.__asyncUnchanged ? registryInput : (state.calcJSUtils || {});
            registryInput=functions;
            const signature=JSON.stringify(functions.advancedCustomFunctions || {});
            const advancedChanged=advancedSignature!==null && signature!==advancedSignature;
            if (signature!==advancedSignature) {
                engine.initializeAdvancedCalcJSFunctions();
                for (const [name,definition] of Object.entries(functions.advancedCustomFunctions || {})) {
                    const params=definition.params || [], body=definition.bodyJsString;
                    if (typeof body!=='string') continue;
                    ArchScriptSandbox.validateOperator(name,params,body);
                    engine.calcJSUtils.advancedCustomFunctions[name]={params,bodyJsString:body,
                        compiledFunc:createSandboxedFunction(params,body,name)};
                }
                engine.calcJSUtils.advancedCustomFunctionNames=Object.keys(engine.calcJSUtils.advancedCustomFunctions).sort((a,b)=>b.length-a.length);
                advancedSignature=signature;
            }
            const ownedFunctions=new Set(engine.entries.filter(e=>e.type==='custom_function_definition').map(e=>e.name.toLowerCase()));
            const supplied=functions.customFunctions || {};
            const nextRegistry=JSON.stringify([Object.entries(supplied).filter(([name])=>!ownedFunctions.has(name.toLowerCase())),functions.calc3 || []]);
            const registryChanged=registrySignature!==null && nextRegistry!==registrySignature;
            if (nextRegistry!==registrySignature) {
                if (registrySignature===null) engine.calcJSUtils.customFunctions={...supplied};
                else {
                    for (const name of Object.keys(engine.calcJSUtils.customFunctions))
                        if (!(name in supplied)) delete engine.calcJSUtils.customFunctions[name];
                    for (const [name,definition] of Object.entries(supplied))
                        if (!ownedFunctions.has(name.toLowerCase()) || !engine.calcJSUtils.customFunctions[name])
                            engine.calcJSUtils.customFunctions[name]=definition;
                }
                engine.calcJSUtils.calc3=functions.calc3 || Object.keys(engine.calcJSUtils.customFunctions);
                if (!functions.customFunctions) engine.initializeCalcJSBuiltinFunctions();
                registrySignature=nextRegistry;
            }
            size.restyle=entryChanges.restyle;
            size.force=advancedChanged || (registryChanged && !entryChanges.definitionChanged);
            return size;
        }

        async function compute(message) {
            const started=performance.now(), packets2D=[];
            currentWork={parsed:0,compiled:[],geometry:[],variables:[],pointLists:[],graphBuilds:0,meshEntries:[],parameterSamples:[],parameterCacheHits:[]};
            const state=message.state;
            const size=prepare(state,packets2D);
            const nextMath=JSON.stringify([engine.integralNumSteps,engine.solveIntegralIterations,engine.tmin,engine.tmax]);
            const mathChanged=mathSettings!==null && nextMath!==mathSettings;
            if (engine._dependencyIndex && !mathChanged && !size.force)
                engine._dependencyPrecisionKey=dependencyPrecisionKey();
            postMessage({type:'parse-start',id:message.id,scene:message.scene});
            const compileStarted=performance.now();
            const compilation=entryProgress(message,'compile',engine.entries);
            engine.recalculateAll({force:mathChanged || size.force,animation:true,updateSidebar:false,
                onEvaluationStart:(entries,affected)=>compilation.start(entries,affected),
                onEntryProcessed:batch=>compilation.complete(batch)});
            compilation.finish();
            const compileElapsed=performance.now()-compileStarted,calculateStarted=performance.now();
            mathSettings=nextMath;
            postMessage({type:'parse-end',id:message.id,scene:message.scene});
            const calculation=entryProgress(message,'compute',engine.entries);
            const evaluated=new Set(engine._lastRecalculatedEntries || []);
            for(const entry of evaluated) pendingEvaluated.add(entry);
            const nextRender=JSON.stringify([engine.is3DMode,engine.explicitPrecisionStep,engine.implicitPrecisionStep,
                engine.bounds3D,engine.scale3D,engine.axisScales3D,engine.offset3D,engine.scale,engine.axisScales,engine.offset,size.width,size.height,
                engine.overlayDrawingEnabled,engine.autoBreakpointDetectionEnabled,engine.adaptivePlottingEnabled]);
            const fullRender=nextRender!==renderContext;
            const selected=new Set([...evaluated,...size.restyle]);
            for (const entry of engine.entries) {
                const display=JSON.stringify([engine.getEffectiveVisibility(entry),engine.isHiddenByCheckbox(entry),
                    engine.showHiddenMath,engine.showHiddenGeo,engine.showPlaybackControls ? engine.currentFrame : 0,
                    engine.highlightedObject===entry,engine.geometryHoverObject===entry,engine.dragSnapHighlight===entry,
                    engine.createdHighlight===entry]);
                if (entry._asyncDisplayKey!==display) {selected.add(entry);entry.webglVertices=null;entry._asyncDisplayKey=display;}
            }
            for(const entry of selected) if(entry.type==='function') entry._asyncRenderDirty=true;
            if (!engine.is3DMode) {
                if(fullRender) engine.clearPlotData();
                renderContext=nextRender;
            }
            await checkpoint(message);
            const meshes3D=[],lines3D=[];
            let publishNext=null;
            if (engine.is3DMode) {
                // Retain CPU mesh buffers and rebuild only affected objects. Yield
                // between batches so superseded viewport/quality jobs can stop
                // without discarding the dependency graph and compiled functions.
                if (fullRender) {
                    for (const map of [engine.cache3D.meshes,engine.cache3D.lines]) {
                        for (const [index,record] of map) if(!isParameter(engine.entries[index])) {
                            engine.release3DBuffers(record);map.delete(index);
                        }
                    }
                }
                engine.cache3D.view={x:engine.offset3D.x,y:engine.offset3D.y,z:engine.offset3D.z || 0,scale:engine.scale3D,axisScales:{...engine.axisScales3D}};
                const targets=engine.entries.filter(entry=>entry.type==='function' && (fullRender || selected.has(entry) || entry._asyncRenderDirty));
                const targetSet=new Set(targets);
                calculation.complete(engine.entries.filter(entry=>!targetSet.has(entry)));
                for (const entry of targets) entry._asyncRenderDirty=true;
                renderContext=nextRender;
                let yielded=performance.now();
                for (let i=0;i<targets.length;i+=8) {
                    const batch=targets.slice(i,i+8);
                    const regular=batch.filter(entry=>!isParameter(entry));
                    if(regular.length) originalRecalculate3D.call(engine,new Set(regular));
                    currentWork.meshEntries.push(...regular.map(identifier));
                    for(const entry of batch) {
                        if(isParameter(entry)) ensure3DParameter(entry,engine.entries.indexOf(entry));
                        entry._asyncRenderDirty=false;
                    }
                    calculation.complete(batch);
                    if(performance.now()-yielded>=8 || i+8>=targets.length) {
                        await checkpoint(message);yielded=performance.now();
                    }
                }
                if (publishedScene!==message.scene) published3D=new Map();
                const current=new Map();
                for (const [kind,map,output] of [['mesh',engine.cache3D.meshes,meshes3D],['line',engine.cache3D.lines,lines3D]])
                    for (const [index,record] of map) {
                        const entryId=identifier(engine.entries[index]),key=kind+':'+entryId;
                        current.set(key,record);
                        if (published3D.get(key)===record) continue;
                        output.push({entryId,index,vertices:record.vbo.data.slice(),
                            normals:record.nbo?.data.slice(),count:record.count,color:record.color,
                            mode:record.mode,isThick:record.isThick,thickness:record.thickness,sampleView:record.sampleView});
                    }
                engine._asyncRemoved3D=[...published3D.keys()].filter(key=>!current.has(key));
                engine._asyncPartial3D=publishedScene===message.scene;
                publishNext=current;
            } else {
                engine._asyncParameterPointSet=new Set(engine.plottedFunctionPoints);
                engine.gl.uniform2f('viewOffset',engine.offset.x,engine.offset.y);
                calculation.complete(engine.entries.filter(entry=>!['function','geometry','point_list'].includes(entry.type)));
                engine.processImplicitBlocksOnGrid(size.width,size.height);
                calculation.complete(engine.entries.filter(entry=>entry.type==='function' && entry.plotType==='implicit'));
                for (const entry of engine.entries) {
                    if (engine.isHiddenByCheckbox(entry)) {calculation.complete([entry]);continue;}
                    const visible=engine.getEffectiveVisibility(entry) || (entry.type==='function' && engine.showHiddenMath);
                    const frameVisible=!engine.showPlaybackControls || engine.currentFrame===0 || entry.displayFrame===0 || entry.displayFrame===engine.currentFrame;
                    if (!visible || !frameVisible) {calculation.complete([entry]);continue;}
                    engine.__packetOwner=entry;
                    if (entry.type==='point_list') engine.plotPointListGL(entry,size.width,size.height);
                    else if (entry.type==='function' && !entry.compilationError) {
                        if ((entry.plotType==='x' || entry.plotType==='y') && entry.func) engine.plotExplicitFunctionGL(entry,size.width,size.height);
                        else if (entry.plotType==='parametric' && entry.funcX && entry.funcY) {
                            ensure2DParameter(entry);
                            if(entry.cachedPoints?.length) engine.plotParametricFunctionGL(entry,size.width,size.height);
                        }
                    }
                    if(entry.type!=='geometry') calculation.complete([entry]);
                }
                engine.__packetOwner=null;
                const implicitStart=packets2D.length;
                engine.drawImplicitGL(size.width,size.height);
                const owners=new Map();
                for (const map of [engine._implicitGLCache?.fills,engine._implicitGLCache?.lines])
                    for (const [index,batch] of map || []) owners.set(batch.vbo.id,engine.entries[index]?.__asyncId);
                for (let i=implicitStart;i<packets2D.length;i++) packets2D[i].entryId=owners.get(packets2D[i].bufferId) ?? null;
                engine.plotAllGeometryGL(size.width,size.height);
                calculation.complete(engine.entries.filter(entry=>entry.type==='geometry'));
            }
            calculation.finish();
            const colorOwners = new Map(engine.entries.map(entry=>[identifier(entry),entry]));
            const preferredHue = engine.preferredColorValue === 0 ? 58 : engine.preferredColorValue;
            for (const packet of packets2D) {
                if (!packet.colorSource) continue;
                const args=packet.colorSource.hsb,entry=colorOwners.get(packet.entryId);
                const selected=entry?.type==='geometry' && (entry.isSelected || engine.selectionState?.selectedEntries?.includes(entry));
                const highlighted=entry && (engine.highlightedObject===entry || engine.geometryHoverObject===entry ||
                    engine.dragSnapHighlight===entry || engine.createdHighlight===entry);
                packet.colorSource.preferred=!!(selected && !highlighted && args[0]===preferredHue && args[1]===100 && args[2]===100 && args[3]===0);
            }
            for (const packet of packets2D) delete packet.bufferId;
            await checkpoint(message);
            for (const packet of packets2D) delete packet.bufferId;
            const result={type:'result',id:message.id,scene:message.scene,precisionKey:message.precisionKey,
                evaluationReusable:true,reusedEvaluation:evaluated.size===0,work:currentWork,
                styleResults:engine._activeStyleOwners?.map(owner=>({id:identifier(owner) ?? 0,expressions:owner.styleExpressions,color:owner.color,thickness:owner.thickness})),
                timings:{compile:compileElapsed,calculate:performance.now()-calculateStarted},
                entries:[...pendingEvaluated].filter(entry=>engine.entries.includes(entry)).map(entry=>plain(entry)),variables:[...engine.variables],
                statisticsRuntime:plain(engine.statisticsRuntime),statisticsDataKey:engine.getStatisticsDataKey(),packets2D,meshes3D,lines3D,
                partial3D:engine._asyncPartial3D,removed3D:engine._asyncRemoved3D || [],
                renderedFrame:{enabled:!!engine.showPlaybackControls,frame:engine.currentFrame},
                plottedFunctionPoints:plain(engine.plottedFunctionPoints),implictplotdata:engine.implictplotdata.map(segment=>segment.slice()),
                view:{is3DMode:engine.is3DMode,scale:engine.scale,offset:{...engine.offset},scale3D:engine.scale3D,axisScales3D:{...engine.axisScales3D},
                    offset3D:{...engine.offset3D},width:size.width,height:size.height,bounds3D:engine.bounds3D},elapsed:performance.now()-started};
            const transfer=[];
            for (const record of [...packets2D,...meshes3D,...lines3D])
                for (const field of ['vertices','normals']) if (record[field]?.buffer && !transfer.includes(record[field].buffer)) transfer.push(record[field].buffer);
            postMessage(result,transfer);
            pendingEvaluated.clear();
            if(publishNext){published3D=publishNext;publishedScene=message.scene;}
        }
        onmessage=async event=>{
            const message=event.data;
            if (message?.type==='discard') {published3D=new Map();publishedScene=null;for(const entry of engine?.entries || [])pendingEvaluated.add(entry);return;}
            if (message?.type==='supersede') {cancelledJob=message.id;return;}
            if (!message?.state || busy) return;
            busy=true;
            try { await compute(message); }
            catch (error) { if(error?.cancelled) postMessage({type:'cancelled',id:message.id,scene:message.scene});
                else postMessage({type:'error',id:message.id,scene:message.scene,error:String(error?.stack || error)}); }
            finally { busy=false; }
        };
        postMessage({type:'ready'});
    } catch(error) {
        postMessage({type:'error',error:String(error?.stack || error)});
    }
};

