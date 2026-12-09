function createArchSpatial() {
    'use strict';
    const m=createSpatialMath(), solids=createSpatialSolids(m), numeric=createSpatialNumeric(m), hosts=createSpatialHosts(m,numeric,solids);
    const intersections=createSpatialIntersections(m,solids,numeric),cmd=createSpatialCommands(m,solids,intersections,hosts);
    const planarCache=new WeakMap(),listCache=new WeakMap();
    const solidTools=new Set(['prism','pyramid','extrudeprism','extrudepyramid','cube','tetrahedron']);
    const layouts=new WeakMap();
    const isCircle=entry=>entry?.geometryType==='circle'||entry?.geometryType==='circle3d';
    const fillable=new Set(['circle','circle3d','circulararc','circulararc3d','circumcirculararc3d','ellipse','ellipse_ab','ellipse3d']);
    const canFillInterior=entry=>fillable.has(entry?.geometryType);
    const interiorFilled=entry=>canFillInterior(entry) && entry.circleFilled===true;
    const circleFilled=entry=>isCircle(entry) && interiorFilled(entry);
    const circleFillOpacityScale=1.4;
    function conicStyle(entry,s) {
        if(s && canFillInterior(entry)){s.circle=isCircle(entry);s.filled=interiorFilled(entry);}
        return s;
    }
    function lookupEntry(engine,name) {
        const key=name.toLowerCase();
        return engine._evaluationObjectMap?.get(key) || engine._archiveParseContext?.geometry?.get(key) || engine._archiveParseContext?.plots?.get(key) ||
            engine.entries.find(e=>e.type==='geometry' && e.name?.toLowerCase()===key || (e.type==='function'||e.type==='point_list') && e.autoNumber?.toLowerCase()===key) ||
            engine.builtinAxisEntries?.find(e=>e.name.toLowerCase()===key) || (key==='o'?engine.builtinOriginEntry:null);
    }
    function referenceType(engine,name) {
        const builtin=cmd.builtins.get(name.toLowerCase());
        if(builtin) return cmd.typeOf(builtin);
        const entry=lookupEntry(engine,name);
        if(!entry?.spatial) return hosts.type(entry) || (entry?'2D':undefined);
        const spec=cmd.specs.get(entry.spatial.op);
        if(spec.key.endsWith('sector'))return 'SC';
        if(spec.output==='I') return cmd.typeOf(entry.spatialShape)||'I';
        if(solidTools.has(spec.key)) {
            if(!spec.key.startsWith('extrude'))return 'H';
            const base=lookupEntry(engine,entry.spatial.args[0]);
            if(base?.spatial?.op==='polygon' || base?.spatialShape?.kind==='polygon'||hosts.type(base)==='G')return 'H';
            return 'R';
        }
        if(spec.output==='S')return ['sphere','ellipsoid'].includes(spec.key)?'B':'R';
        return spec.output;
    }
    function reservedSymbol(engine,k) {
        if(cmd.builtins.has(k) || /^(?:[xyze]|pi|o|xaxis|yaxis|(?:func|eq|plist|para|const|text)\d+)$/.test(k) ||
            engine.geometryKeywords.has(k) || cmd.specs.has(k.replace(/3d$/,'')) && k.endsWith('3d')) return true;
        const math=engine.calcJSUtils;
        return Object.hasOwn(math.constants,k) || math.calc1.includes(k) || math.advancedCustomFunctionNames.includes(k) ||
            Object.hasOwn(math.customFunctions,k) || Object.hasOwn(math.advancedCustomFunctions,k);
    }
    function reserved(engine,name,ignore=-1) {
        const k=name.toLowerCase();
        return reservedSymbol(engine,k) || engine.entries.some((e,i)=>i!==ignore && [e.key,e.name,e.autoNumber].some(n=>typeof n==='string' && n.toLowerCase()===k));
    }
    function nameAllocator(engine,type) {
        const used=new Set(engine.entries.flatMap(e=>[e.name,e.key,e.autoNumber]).filter(Boolean).map(n=>n.toLowerCase()));
        const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ',prefix={L:'l',V:'v',F:'p',C:'c',G:'g',S:'s',M:'m',I:'i'}[type];
        let i=0;
        return ()=>{
            for(;;i++) {
                const n=type==='P'?letters[i%26]+(i<26?'':Math.floor(i/26)):prefix+(i+1);
                const key=n.toLowerCase();
                if(!used.has(key) && !reservedSymbol(engine,key)){used.add(key);i++;return n;}
            }
        };
    }
    function parseEntry(engine,source,index=-1,restore) {
        const parsed=cmd.parse(source,a=>referenceType(engine,a),restore===undefined?{}:{restore:true,variant:restore});
        if(restore===undefined) m.require(!reserved(engine,parsed.name,index),'该名称已被几何对象、数学对象或内置符号占用');
        const spec=cmd.specs.get(parsed.op);
        return {type:'geometry',geometryType:parsed.op+'3d',spatial:parsed,name:parsed.name,expr:parsed.expr,
            ...(parsed.op==='circle'?{circleFilled:true}:{}),
            objectDependencies:parsed.objectDependencies,variableDependencies:parsed.variableDependencies,
            dependencies:[...new Set([...parsed.objectDependencies,...parsed.variableDependencies])],
            color:{h:({P:60,L:62,V:50,F:55,C:85,G:50,S:49,I:92,M:0})[spec.output],s:75,b:78,a:50},
            thickness:3,visible:true,labelMode:'name',labelText:'',lineDash:'solid',displayFrame:0,isMeaningful:false};
    }
    function shape(engine,name) {
        const e=lookupEntry(engine,name);
        if(e && !e.spatial) {
            if(e.type==='point_list')return listShape(e);
            if(e.type==='function')return hosts.mathHost(engine,e);
            return lifted(e);
        }
        return (e?.isMeaningful && e.spatialShape) || cmd.builtins.get(name.toLowerCase());
    }
    function listShape(e) {
        let cached=listCache.get(e);
        if(cached && cached.points===e.pointCache && cached.segments===e.segments)return cached.shape;
        const vertices=e.pointCache.map(p=>[p.valueX,p.valueY,e.listDimension===3?p.valueZ:0]),paths=[];
        for(const ids of e.segments) {
            let path=[];
            for(const i of ids) {
                const p=vertices[i];
                if(p?.every(Number.isFinite))path.push(p);
                else if(path.length){paths.push(path);path=[];}
            }
            if(path.length)paths.push(path);
        }
        const shape={kind:'section',pointList:true,vertices,paths};
        listCache.set(e,{points:e.pointCache,segments:e.segments,shape});return shape;
    }
    function lifted(e) {
        if(!e?.isMeaningful)return null;
        if(!planarCache.has(e)){try{planarCache.set(e,conicStyle(e,hosts.lift(e)));}catch{planarCache.set(e,null);}}
        return planarCache.get(e);
    }
    function planarCircleParameters(engine,entry,x,y) {
        const circle=lifted(entry),tolerance=engine.geometrySnapEnabled?engine.getGeometrySnapTolerancePixels():0;
        return hosts.diskParameters(circle,[x,y,0],p=>[p[0]*engine.scaleX,p[1]*engine.scaleY],tolerance);
    }
    function planarCircleDefinition(engine,entry,name,x,y) {
        const args=planarCircleParameters(engine,entry,x,y).map(p=>p.toPrecision(8));
        return 'point('+[name,entry.name,...args].join(',')+')';
    }
    function coordinates(engine,expression) {
        return expression.replace(/\[\s*([a-z_]\w*)\s*,\s*([xyz])\s*\]/gi,(all,name,axis)=>{
            const e=lookupEntry(engine,name), builtin=cmd.builtins.get(name.toLowerCase());
            if(!e?.spatial && !builtin) return axis.toLowerCase()==='z' && hosts.type(e)==='P'?(e.isMeaningful?'(0)':'(0/0)'):all;
            const s=shape(engine,name);
            return s?.kind==='point' ? '('+s.p['xyz'.indexOf(axis.toLowerCase())]+')' : '(0/0)';
        });
    }
    // Card text of a computed 3D object. Points show their coordinates with 5 significant digits. Lines, planes,
    // conics, spheres and ellipsoids show a short equation or their defining data; polygons, the other solids and
    // intersection curves keep their type name.
    function describe(entry,s) {
        const title=cmd.specs.get(entry.spatial.op).title, largest=v=>Math.max(...v.map(Math.abs));
        const num=(x,scale=Math.abs(x))=>{
            if(Math.abs(x)<1e-12*Math.max(1,scale))return '0';
            const r=Number(x.toPrecision(5));return String(Object.is(r,-0)?0:r);
        };
        const tuple=v=>{const k=largest(v);return '('+v.map(x=>num(x,k)).join(', ')+')';};
        const shifted=(axis,c,scale)=>{const t=num(c,scale);return t==='0'?axis:'('+axis+(t.startsWith('-')?' + '+t.slice(1):' - '+t)+')';};
        // c1·x + c2·y + c3·z with unit coefficients written as the bare variable.
        const linear=(coefficients,names)=>{
            const k=largest(coefficients);let text='';
            coefficients.forEach((c,i)=>{
                const t=num(c,k);if(t==='0')return;
                const negative=t.startsWith('-'), size=negative?t.slice(1):t, term=(size==='1'?'':size)+names[i];
                text+=text?(negative?' - ':' + ')+term:(negative?'-':'')+term;
            });
            return text||'0';
        };
        if(s.kind==='point')return tuple(s.p);
        if(entry.spatial.op==='intersectcurve')return title;
        if(s.kind==='line') {
            if(s.mode==='vector')return tuple(s.d);
            const origin=largest(s.p)<1e-12*Math.max(1,largest(s.d))?'':tuple(s.p)+' + ';
            return '(x, y, z) = '+origin+'t'+tuple(s.d)+({segment:', 0 ≤ t ≤ 1',ray:', t ≥ 0'}[s.mode]||'');
        }
        if(s.kind==='plane') {
            // Scale the normal so the first coefficient is 1, or to the smallest whole numbers when that is exact.
            const k=largest(s.n);let n=s.n.map(v=>Math.abs(v)<1e-12*k?0:v);
            const first=n.find(v=>v);n=n.map(v=>v/first);
            for(let f=1;f<=12;f++) {
                if(n.every(v=>Math.abs(v*f-Math.round(v*f))<1e-9*Math.max(1,Math.abs(v*f)))){n=n.map(v=>Math.round(v*f));break;}
            }
            const d=m.dot(n,s.p);
            return linear(n,['x','y','z'])+' = '+num(d,largest(n)*Math.max(1,largest(s.p)));
        }
        if(s.kind==='conic') {
            const center=tuple(s.p);
            if(s.family==='parabola')return '顶点: '+center+', p = '+num(2*s.a);
            if(s.family==='ellipse' && Math.abs(s.a-s.b)<=1e-12*s.a) {
                const radius='圆心: '+center+', 半径: '+num(s.a);
                return s.sweep===undefined?radius:radius+', 圆心角: '+num(s.sweep*180/Math.PI)+'°';
            }
            return '中心: '+center+', a = '+num(s.a)+', b = '+num(s.b);
        }
        if(s.kind==='solid' && (s.family==='sphere' || s.family==='ellipsoid')) {
            const k=largest(s.p), [x,y,z]=['x','y','z'].map((axis,i)=>shifted(axis,s.p[i],k));
            if(s.family==='sphere')return x+'² + '+y+'² + '+z+'² = '+num(s.r*s.r);
            // An ellipsoid whose axes lie along the coordinate axes has a standard equation.
            const squares=[NaN,NaN,NaN];
            (s.frame||[[1,0,0],[0,1,0],[0,0,1]]).forEach((axis,i)=>{
                const j=axis.findIndex(v=>Math.abs(Math.abs(v)-1)<1e-9);
                if(j>=0 && Number.isNaN(squares[j]))squares[j]=s.axes[i]*s.axes[i];
            });
            if(squares.every(Number.isFinite))return [x,y,z].map((v,i)=>v+'²/'+num(squares[i])).join(' + ')+' = 1';
            return '中心: '+tuple(s.p)+', 半轴: '+s.axes.map(v=>num(v)).join(', ');
        }
        return title;
    }
    function evaluate(engine,entry) {
        const format=x=>Number(x.toPrecision(7)).toString();
        try {
            const s=cmd.compute(entry.spatial,name=>shape(engine,name),expr=>{
                if(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(expr)) return Number(expr);
                const value=engine.resolvePointCoords(coordinates(engine,expr)).replace(
                    /(?<![\w.])(\d+(?:\.\d*)?|\.\d+)[eE]([+-]?\d+)(?![\w.])/g,'($1*10^($2))');
                return engine.evaluateExpressionWithCalcJS(value,Object.fromEntries(engine.variables));
            });
            m.require(!s.p || s.p.every(Number.isFinite),'坐标超出数值范围');
            m.require(s.kind!=='measure'||Number.isFinite(s.value),'度量超出数值范围');
            for(const key of ['volume','area','a','b','r']) if(key in s) m.require(Number.isFinite(s[key]),'尺寸超出数值范围');
            entry.spatialShape=conicStyle(entry,s);
            entry.isMeaningful=true;
            entry.detailsString=s.kind==='measure'?format(s.value)+s.unit:describe(entry,s);
            entry.value=s.kind==='measure'?s.value:null;
            if(s.kind==='point') [entry.x_val,entry.y_val,entry.z_val]=s.p;
            entry.compilationError=undefined;
        } catch(error) {
            entry.isMeaningful=false;entry.spatialShape=null;entry.value=null;
            entry.x_val=entry.y_val=entry.z_val=null;entry.detailsString=error.message;
        }
    }
    function rename(entry,expr,oldName,newName) {
        const args=cmd.argumentsOf(expr), def=entry.spatial, spec=cmd.specs.get(def.op);
        const roles=cmd.roles(spec.signatures[def.variant],args.slice(1));
        return spec.command+'('+args.map((s,i)=>{
            if(i && roles[i-1].types!=='#' && s.toLowerCase()===oldName.toLowerCase()) return newName;
            return s.replace(/\[\s*([a-z_]\w*)(\s*,\s*[xyz]\s*\])/gi,(all,n,tail)=>n.toLowerCase()===oldName.toLowerCase()?'['+newName+tail:all);
        }).join(',')+')';
    }
    // Only committed constructions materialize helpers. Keyboard previews and worker parsing stay pure.
    function bindFacePlane(engine,entry) {
        const def=entry?.spatial;
        if(def?.op!=='parallelplane')return;
        const sourceType=referenceType(engine,def.args[0]);
        if(def.variant===0 ? !cmd.matches('G',sourceType) : sourceType!=='H')return;
        const source=def.args.slice(0,-1);
        const sameSource=h=>h.autoSpatialPlane && h.spatial?.op==='plane' && h.spatial.args.length===source.length &&
            h.spatial.args.every((arg,i)=>arg.toLowerCase()===source[i].toLowerCase());
        let helper=engine.entries.find(sameSource);
        if(!helper) {
            const name=nameAllocator(engine,'F')();
            helper=parseEntry(engine,'plane3D('+[name,...source].join(',')+')');
            helper.autoSpatialPlane=true;helper.visible=false;
            engine.entries.push(helper);
        }
        const resolved=cmd.parse('parallelplane3D('+[entry.name,helper.name,def.args.at(-1)].join(',')+')',name=>referenceType(engine,name));
        Object.assign(entry,{spatial:resolved,expr:resolved.expr,dependencies:resolved.objectDependencies.slice(),
            objectDependencies:resolved.objectDependencies,variableDependencies:resolved.variableDependencies});
    }
    function pruneFacePlanes(engine) {
        const helpers=engine.entries.filter(e=>e.autoSpatialPlane && !e.visible);
        if(!helpers.length)return;
        const graph=engine.rebuildDependencyIndex();
        const unused=new Set(helpers.filter(e=>!graph.dependents.get(e)?.size));
        if(unused.size)engine.entries=engine.entries.filter(e=>!unused.has(e));
    }
    function inheritManaged(engine,target,source) {
        if(canFillInterior(source) && canFillInterior(target))target.circleFilled=interiorFilled(source);
        if(!source?.spatial || !target?.spatial)return;
        if(Array.isArray(source.omittedSpatialVertices) && target.spatial.op===source.spatial.op)
            target.omittedSpatialVertices=source.omittedSpatialVertices.slice();
        if(target.spatial.op!==source.spatial.op || target.spatial.args.length!==source.spatial.args.length ||
            !target.spatial.args.every((arg,i)=>arg.toLowerCase()===source.spatial.args[i].toLowerCase())) {
            if(source.autoSpatialVertex) {
                const oldParent=lookupEntry(engine,source.spatial.args[0]);
                if(oldParent)layouts.delete(oldParent);
            }
            return;
        }
        if(source.autoSpatialVertex)target.autoSpatialVertex=true;
        if(source.autoSpatialPlane)target.autoSpatialPlane=true;
    }
    function rememberRemovedVertices(engine,removed) {
        for(const e of removed) {
            if(!e.autoSpatialVertex || !e.spatial)continue;
            const parent=lookupEntry(engine,e.spatial.args[0]);
            if(!parent || removed.has(parent))continue;
            const slot=e.spatial.args.slice(1).join(',');
            parent.omittedSpatialVertices=[...new Set([...(parent.omittedSpatialVertices||[]),slot])];
        }
    }
    function vertexLayout(engine,parent) {
        const {op,args,variant}=parent.spatial;
        if(op==='cube')return {count:4,baseInputs:2,topInputs:0,pyramid:false};
        if(op==='tetrahedron')return {count:3,baseInputs:2,topInputs:0,pyramid:true};
        const base=lookupEntry(engine,args[0]), named=base?.spatial?.op==='polygon'||hosts.type(base)==='G';
        const count=hosts.type(base)==='G'?base.points?.length:named?base.spatial.args.length-1:base?.spatialShape?.vertices?.length;
        if(count===undefined && !base?.isMeaningful)return null; // A section may temporarily have no real locus.
        const pyramid=op==='pyramid'||op==='extrudepyramid';
        return {count:count||0,baseInputs:named?count:0,topInputs:(op==='prism'||op==='pyramid')&&variant===0?1:0,pyramid};
    }
    function syncVertices(engine,candidates=engine.entries) {
        let existing,nextName,changed=false;
        for(const parent of candidates) {
            if(!solidTools.has(parent?.spatial?.op))continue;
            const layout=vertexLayout(engine,parent);
            if(!layout)continue;
            const {count,baseInputs,topInputs,pyramid}=layout;
            const stamp=[count,baseInputs,topInputs,pyramid].join('/');
            if(layouts.get(parent)===stamp)continue;
            layouts.set(parent,stamp);
            if(!existing) {
                existing=new Map();
                for(const e of engine.entries) {
                    const def=e.spatial;
                    if(!def || !(def.op==='point' && def.variant>0 || def.op==='objpoint' && def.variant>=2))continue;
                    const key=def.args[0].toLowerCase();
                    if(!existing.has(key))existing.set(key,[]);
                    existing.get(key).push(e);
                }
                nextName=nameAllocator(engine,'P');
            }
            const wanted=new Set(), omitted=new Set(Array.isArray(parent.omittedSpatialVertices)?parent.omittedSpatialVertices:[]);
            for(let i=baseInputs+1;i<=count;i++)wanted.add('1,'+i);
            if(count && pyramid && !topInputs)wanted.add('2,3'); // apex in the first triangular side
            if(!pyramid)for(let i=topInputs+1;i<=count;i++)wanted.add('2,'+i);
            const retired=[];
            for(const e of existing.get(parent.name.toLowerCase()) || []) {
                const [,index,corner]=e.spatial.args;
                if(!/^\d+$/.test(index) || corner!==undefined && !/^\d+$/.test(corner))continue;
                const i=Number(index),j=Number(corner);
                let slot;
                if(corner===undefined) {
                    if(i<1 || i>count+(pyramid?1:count))continue;
                    slot=i<=count?'1,'+i:'2,'+(pyramid?3:i-count);
                } else if(e.autoSpatialVertex || i===1 || !pyramid && i===2 || pyramid && i===2 && j===3) {
                    slot=i+','+j;
                } else {
                    const side=i-(pyramid?1:2);
                    if(side<1 || side>count || j<1 || j>(pyramid?3:4))continue;
                    slot=pyramid && j===3?'2,3':(j<=2?'1,':'2,')+(j===1||j===4?side:side%count+1);
                }
                if(e.autoSpatialVertex && !wanted.has(slot))retired.push(e);
                else omitted.add(slot);
            }
            if(retired.length) {
                // Preserve referenced vertices across a topology change; they may become valid again.
                const graph=engine.rebuildDependencyIndex();
                const unused=new Set(retired.filter(e=>!graph.dependents.get(e)?.size));
                if(unused.size){engine.entries=engine.entries.filter(e=>!unused.has(e));changed=true;}
            }
            for(const slot of wanted) {
                if(omitted.has(slot))continue;
                const child=parseEntry(engine,'point3D('+[nextName(),parent.name,slot].join(',')+')');
                child.autoSpatialVertex=true;child.displayFrame=parent.displayFrame||0;
                engine.entries.push(child);changed=true;
            }
        }
        return changed;
    }
    function hasStroke(entry) {
        if(!entry.spatial)return false;
        const s=entry.spatialShape;
        if(s)return ['line','conic','polygon','section'].includes(s.kind)||s.kind==='solid'&&!s.axes;
        const op=entry.spatial.op;
        return ['L','V','C','G','I'].includes(cmd.specs.get(op)?.output)||solidTools.has(op)||op==='cone'||op==='cylinder';
    }
    return {m,cmd,hosts,numeric,intersections,lookupEntry,hasStroke,isCircle,circleFilled,canFillInterior,interiorFilled,circleFillOpacityScale,planarCircleParameters,planarCircleDefinition,
        isBaseCircle:solids.isBaseCircle,isBaseEllipse:solids.isBaseEllipse,lifted,listShape,invalidate2D:e=>{planarCache.delete(e);listCache.delete(e);},shape,parseEntry,evaluate,rename,reserved,nameAllocator,coordinates,referenceType,bindFacePlane,pruneFacePlanes,
        inheritManaged,rememberRemovedVertices,syncVertices};
}
const ArchSpatial = createArchSpatial();
