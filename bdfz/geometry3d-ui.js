function createSpatialUI() {
    'use strict';
    const {cmd,m}=ArchSpatial, view=ArchSpatialView, states=new WeakMap();
    const defaults={x:'0',y:'0',z:'0',初始x:'0',初始y:'0',初始z:'0',半径:'1',底面半径:'1',法向半轴:'1',参数:'0',分支:'1',有向高度:'1',比例:'2',角度:'90',径向比例:'.5'};
    const number=x=>String(Number(x.toPrecision(10)));
    const el=(tag,cls,txt)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(txt!==undefined)node.textContent=txt;return node;};
    function button(title,action,cls) {
        const b=el('button',cls,title);b.type='button';b.addEventListener('click',action);return b;
    }
    function state(e) {
        if(!states.has(e)) states.set(e,{mode:'move',variant:0,selected:null,values:[],points:[],parametersOpen:false});
        return states.get(e);
    }
    function nameFor(e,type) {
        return ArchSpatial.nameAllocator(e,type)();
    }
    function select(e,name) {state(e).selected=name;e.spatialSelection=name;e.requestDraw();}
    function resetDraft(e) {
        const s=state(e), spec=cmd.specs.get(s.mode);
        if(s.autoFaceVariant||s.autoConicVariant)s.variant=0;
        s.autoFaceVariant=s.autoConicVariant=false;
        s.points=[];s.values=[];s.active=0;s.editing=null;s.error='';s.guideNote='';e.spatialPicking=[];e.spatialPreview=null;e.spatialHover=null;e.spatialPositionHint=null;
        e.spatialFaceChoice=null;e.spatialFaceHover=null;
        if(!spec) return;
        s.name=s.suggested=nameFor(e,spec.output);
        const fields=spec.signatures[s.variant];
        s.values=fields.map(f=>f.types==='#'?(defaults[f.label]??''):'');
        s.active=Math.max(0,fields.findIndex(f=>f.types!=='#'&&f.types!=='n'));
    }
    function choose(e,key,variant=0,anchor=null,{card=false,keepGuide=false}={}) {
        const s=state(e);
        abandon(e);if(!keepGuide)s.guide=null;s.guideNote='';
        s.mode=key;s.autoFaceVariant=s.autoConicVariant=false;s.allIntersections=key==='intersect' && variant==='all';
        s.variant=s.allIntersections?0:Number(variant);s.parametersOpen=false;resetDraft(e);
        if(card && guidedTools[key])startGuide(e,key);
        panel(e,anchor);e.requestDraw();
        if(s.guideFocus){s.guideFocus=false;e.geometryPanel.querySelector('[data-slot="'+s.active+'"]')?.focus({preventScroll:true});}
    }
    // Solids built on a base: without a usable base selected, the tool first runs the polygon (or circle)
    // tool as step 1, then resumes with the new base filled in.
    const guidedTools={pyramid:'polygon',prism:'polygon',extrudepyramid:'polygon',extrudeprism:'polygon',cone:'circle',cylinder:'circle'};
    const baseWords={polygon:'底面多边形',circle:'底面圆'};
    function acceptsBase(key,entry) {
        const shape=entry?.spatialShape;
        if(!shape || entry.isMeaningful===false)return false;
        if(roundTool(key))return ArchSpatial.isBaseCircle(shape);
        return cmd.matches(cmd.specs.get(key).signatures[0][0].types,cmd.typeOf(shape));
    }
    function startGuide(e,key) {
        const s=state(e), chosen=e.entries.find(entry=>entry.name===s.selected && entry.spatial);
        if(acceptsBase(key,chosen)){continueWithBase(e,key,chosen.name,false);return;}
        const base=guidedTools[key], title=cmd.specs.get(key).title;
        s.guide={tool:key,base};
        s.mode=base;s.variant=base==='circle'?1:0;resetDraft(e);
        // A base circle defaults to lying parallel to the XY plane: place the centre, then confirm the radius.
        if(base==='circle')s.values=['','XYplane3D',defaults.半径];
        e.showTopPrompt('创建'+title+'：先画'+baseWords[base]+'。'+guideStepText(s),false,4200);
    }
    function guideStepText(s) {
        return s.guide.base==='circle'
            ?'点按画布放置圆心（或点选已有的点），再确认半径并按「创建」。'
            :'依次点按画布放置顶点（或点选已有的点），点回第一个顶点或按「完成多边形」闭合。';
    }
    function continueWithBase(e,key,name,created) {
        const s=state(e), spec=cmd.specs.get(key);
        s.guide=null;s.mode=key;s.variant=roundTool(key)?1:0;resetDraft(e);
        s.values[0]=name;if(roundTool(key))s.values[1]=defaults.有向高度;
        e.spatialPicking=[name];
        const fields=spec.signatures[s.variant];
        let next=fields.findIndex((f,i)=>f.types!=='#' && !s.values[i]);
        if(next<0){next=fields.findIndex(f=>f.types==='#');s.parametersOpen=true;s.guideFocus=true;}
        s.active=next;
        const step=fields[next].types==='#'
            ?(key.startsWith('extrude')?'输入有向高度后按「创建」，也可按住底面拖动拉伸。':'输入有向高度后按「创建」，或点选已有的点作为'+(key==='cone'?'锥顶':'顶面中心')+'。')
            :'在画布中点选'+fields[next].label+'（点按空白处会放置新点，再拖动一次可调整高度）。';
        s.guideNote=(created?'第 2 步（共 2 步）：底面 '+name+' 已创建。':'已使用选中的底面 '+name+'。')+step;
        e.showTopPrompt(s.guideNote,false,4200);
    }
    async function result(e,expr) {
        const outcome=await e.addEntry(expr);
        if(!outcome)return null;
        if(outcome.error)throw new Error(outcome.error);
        const entry=outcome.entries?.find(ob=>ob.spatial && !ob.autoSpatialVertex && !ob.autoSpatialPlane);
        if(!entry)throw new Error('无法创建此构造');
        return entry;
    }
    function fail(e,text) {
        const s=state(e);s.error=text;e.showTopPrompt(text,true);
        const box=e.geometryPanel?.querySelector('.sp-error');if(box) box.textContent=text;
    }
    async function submitBranches(e,s) {
        const [first,second]=s.values.map(name=>e.entries.find(v=>v.name?.toLowerCase()===name.toLowerCase())?.spatialShape || cmd.builtins.get(name.toLowerCase()));
        if(!first || !second)return false;
        let branches;
        if(s.mode==='intersect') {
            const found=ArchSpatial.intersections.solutions(first,second);
            if(found.continuous)throw new Error('交集含有连续部分，请选择“最接近原点”或填写起始 XYZ');
            const count=found.points.length;
            if(count<2)return false;
            branches=Array.from({length:count},(_,i)=>i+1);
        } else if(s.mode==='tangent') {
            const left=m.tangent(first,second.p,1),right=m.tangent(first,second.p,-1);
            if(m.norm(m.cross(left.d,right.d))<m.EPS)return false;
            branches=[1,-1];
        } else return false;
        const spec=cmd.specs.get(s.mode), backup=e.saveSnapshot(),undo=e.undoStack.slice(),redo=e.redoStack.slice();
        try {
            let added;
            for(const [i,branch] of branches.entries()) {
                const requested=i===0 && !(s.name===s.suggested && ArchSpatial.reserved(e,s.name))?s.name:nameFor(e,spec.output);
                added=await result(e,spec.command+'('+[requested,...s.values,branch].join(',')+')');
                if(!added)return true;
                if(!added.isMeaningful)throw new Error(added.detailsString);
            }
            e.undoStack=undo.concat(backup).slice(-e.maxStackSize);e.redoStack=[];e.updateHistoryButtons();
            select(e,added.name);resetDraft(e);panel(e);return true;
        } catch(error) {
            e.applySnapshot(backup);e.undoStack=undo;e.redoStack=redo;e.updateHistoryButtons();throw error;
        }
    }
    async function submit(e) {
        const s=state(e), spec=cmd.specs.get(s.mode);
        try {
            if(spec && s.name===s.suggested && ArchSpatial.reserved(e,s.name))s.name=nameFor(e,spec.output);
            let expr;
            if(s.editing) expr=s.source.trim();
            else {
                const fields=spec.signatures[s.variant];
                const args=fields.at(-1).repeat?[String(s.points.length),...s.points]:s.values;
                expr=spec.command+'('+[s.name,...args].join(',')+')';
            }
            let entry;
            if(s.editing) {
                const idx=e.entries.indexOf(s.editing);
                if(idx<0) throw new Error('对象已被移除');
                expr=ArchSpatial.parseEntry(e,e.normalizeMathInput(expr),idx).expr;
                e.editingEntryIndex=idx;
                const changed=await e.applyEditToEntry(expr);
                entry=changed?.entries?.find(o=>o.spatial)||e.entries.find(ob=>ob.expr===e.normalizeMathInput(expr));
                if(!entry) throw new Error('定义未保存，请检查依赖关系');
            } else {entry=await result(e,expr);if(!entry)return;}
            select(e,entry.name);
            if(s.guide && !s.editing && entry.isMeaningful) {
                continueWithBase(e,s.guide.tool,entry.name,true);panel(e);
                if(s.guideFocus){s.guideFocus=false;e.geometryPanel.querySelector('[data-slot="'+s.active+'"]')?.focus({preventScroll:true});}
                e.requestDraw();return;
            }
            if(s.editing) {s.source='';s.mode='move';}
            resetDraft(e);panel(e);
            if(!entry.isMeaningful && entry.detailsString) fail(e,entry.detailsString);
        } catch(error) {fail(e,error.message);}
    }
    function edit(e,entry) {
        if(!entry || !e.canEditGeometry())return;
        if(!entry.spatial) {
            if(entry.type==='geometry' && e.overlayDrawingEnabled)e.startEditEntry(e.entries.indexOf(entry));
            return;
        }
        if(e.currentUIMode!=='geometry')e.setUIMode('geometry');
        const s=state(e);s.mode='edit';s.editing=entry;s.source=entry.expr;s.error='';select(e,entry.name);panel(e);
        const box=e.geometryPanel.querySelector('.sp-source');box?.focus();box?.select();
    }
    function toolCatalog(e) {
        const box=el('div','sp-tools'), groups=new Map();
        for(const spec of cmd.specs.values()) {
            if(!groups.has(spec.group)) {
                const group=el('section','geo-category'), grid=el('div','geo-btn-row');
                group.dataset.group=spec.group;
                group.append(el('h3','',spec.group),grid);groups.set(spec.group,grid);box.append(group);
            }
            const b=button('',event=>{
                event.stopPropagation();
                const s=state(e);
                choose(e,(s.guide?.tool||s.mode)===spec.key?'move':spec.key,0,b,{card:true});
            },'geo-btn');
            const icon=el('span','geo-btn-icon');icon.setAttribute('aria-hidden','true');
            const image=el('img');image.alt='';image.src=ArchSpatialIcons.url(spec.key);icon.append(image);
            b.append(icon,el('span','geo-btn-text',spec.title));
            b.title=spec.command;b.dataset.spatialTool=spec.key;b.setAttribute('aria-pressed','false');
            groups.get(spec.group).append(b);
        }
        return box;
    }
    function panel(e,clicked=null) {
        if(!e.is3DMode) return;
        const host=e.geometryPanel,s=state(e),spec=cmd.specs.get(s.mode);
        let box=host.querySelector('.sp-tools');
        if(!box) {
            box=toolCatalog(e);
            host.dataset.spatial='true';host.replaceChildren(box);host.scrollTop=s.scrollTop || 0;
        }
        const buttons=Array.from(box.querySelectorAll('[data-spatial-tool]'));
        const viewport=host.getBoundingClientRect();
        const anchor=clicked || buttons.find(b=>{
            const r=b.getBoundingClientRect();return r.bottom>viewport.top && r.top<viewport.bottom;
        });
        const anchorTop=anchor?.getBoundingClientRect().top;
        for(const b of buttons) {
            const pressed=b.dataset.spatialTool===(s.guide?.tool||s.mode);
            b.classList.toggle('active',pressed);b.setAttribute('aria-pressed',String(pressed));
        }
        const previous=box.querySelector('.sp-form');
        const form=el('form','sp-form');form.addEventListener('submit',event=>{event.preventDefault();submit(e);});
        form.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.key==='Escape'){ev.preventDefault();choose(e,'move');}});
        const hint=el('p','sp-hint');
        if(s.mode==='move') {
            const selected=e.entries.find(a=>a.name===s.selected && (a.spatial || e.overlayDrawingEnabled && a.type==='geometry' && ArchSpatial.hosts.type(a)));
            if(selected && e.canEditGeometry()) {
                const sel=el('div','sp-chosen');sel.append(el('strong','',selected.name),el('span','',selected.detailsString||''),button('编辑定义',()=>edit(e,selected)));
                sel.dataset.selected=selected.name;form.append(sel);
            }
        } else if(s.editing) {
            const field=el('input','sp-source');field.type='text';field.autocomplete='off';field.spellcheck=false;
            field.value=s.source||'';field.placeholder='point3D(A,1,2,3)';field.setAttribute('aria-label','空间几何指令');
            field.addEventListener('input',()=>{s.source=field.value;});
            const go=el('button','sp-primary','保存修改');go.type='submit';
            form.append(el('strong','','编辑 '+s.editing.name),field,go);
        } else if(spec) {
            if(s.guide) {
                const title=cmd.specs.get(s.guide.tool).title, guide=el('div','sp-guide');guide.setAttribute('role','status');
                guide.append(el('strong','','创建'+title+' · 第 1 步（共 2 步）'),el('span','','先画'+baseWords[s.guide.base]+'：'+guideStepText(s)+'也可以直接点选已有的'+(s.guide.base==='circle'?'圆':'多边形')+'。完成后自动回到「'+title+'」。'));
                form.append(guide);
            } else if(s.guideNote) {
                const guide=el('div','sp-guide');guide.setAttribute('role','status');guide.append(el('span','',s.guideNote));form.append(guide);
            }
            const heading=el('div','sp-tool-title');heading.append(el('strong','',spec.title),el('code','',spec.command));form.append(heading);
            if(spec.signatures.length>1) {
                const variants=el('select','sp-variant');variants.setAttribute('aria-label','构造方式');
                const labels=spec.key==='intersect'?['最接近原点','指定离散分支','从起始 XYZ 搜索']:null;
                spec.signatures.forEach((fields,i)=>{const opt=el('option','',labels?.[i] || fields.map(f=>f.label).join(' · '));opt.value=i;variants.append(opt);});
                if(spec.key==='objpoint')variants.options[0].textContent='直接点选对象';
                if(labels) {const all=el('option','','全部离散交点');all.value='all';variants.append(all);}
                variants.value=s.allIntersections?'all':s.variant;variants.addEventListener('change',()=>choose(e,spec.key,variants.value,null,{keepGuide:true}));form.append(variants);
            }
            const fields=spec.signatures[s.variant], grid=el('div','sp-fields');
            const names=el('datalist');names.id='sp-ref-names';
            for(const name of [...e.entries.filter(o=>o.spatial||ArchSpatial.hosts.type(o)).map(o=>o.autoNumber||o.name),...cmd.builtins.keys()]){const opt=el('option');opt.value=name;names.append(opt);}
            function field(label,value,idx) {
                const wrap=el('label','sp-field');wrap.append(el('span','',label));
                const i=el('input');i.value=value;i.setAttribute('aria-label',label);i.autocomplete='off';i.spellcheck=false;
                i.dataset.slot=idx;
                if(idx>=0 && fields[idx].types!=='#') i.setAttribute('list',names.id);
                if(idx===s.active)i.classList.add('sp-current');
                i.addEventListener('focus',()=>{if(idx>=0){s.active=idx;grid.querySelectorAll('input').forEach(n=>n.classList.toggle('sp-current',n===i));}});
                i.addEventListener('input',()=>{if(idx<0)s.name=i.value;else s.values[idx]=i.value;});
                wrap.append(i);grid.append(wrap);
            }
            field('名称',s.name,-1);
            if(fields.at(-1).repeat) {
                const wrap=el('label','sp-field');wrap.append(el('span','','顶点顺序'));
                const list=el('input');list.value=s.points.join(',');list.setAttribute('aria-label','顶点顺序');
                list.oninput=()=>{try{s.points=cmd.argumentsOf('vertices('+list.value+')');}catch{s.points=[];}};wrap.append(list);grid.append(wrap);
                hint.textContent='依次点选顶点，点回首点闭合，或按完成。';
            } else {
                fields.forEach((f,i)=>field(f.label,s.values[i],i));
                if(s.mode==='point' && s.variant===0) hint.textContent='第一次按住并拖动确定 XY，松手后再次拖动确定 Z。';
                else if(s.mode==='parallelplane' && e.spatialFaceChoice)hint.textContent='已选 '+e.spatialFaceChoice.name+' 的第 '+e.spatialFaceChoice.index+' 面，请点选经过点。';
                else if(s.mode==='parallelplane' && s.active===0 && s.variant===0)hint.textContent='点选平面、多边形或多面体的一个面，也可以先选经过点。';
                else if(vertexTool(s) && s.active===0)hint.textContent='点选一个顶点，或指定对象后输入从 1 开始的序号。';
                else if(s.mode.startsWith('extrude')) hint.textContent='点选底面后输入高度，也可按住底面拖动拉伸。';
                else if(roundTool(s.mode)&&s.active===0)hint.textContent='点选底面圆，再选顶面中心或锥顶。也可输入有向高度或按住底面拖动。';
                else if(roundTool(s.mode)&&s.variant===1&&s.active===1)hint.textContent='输入有向高度，或直接点选已有的顶面中心或锥顶。';
                else if(conicBase(s.mode) && s.active===0) {
                    const base=s.mode==='sphere'?'圆':'椭圆';
                    hint.textContent=fields[0].types==='P'?'点选中心，或直接点选已有的'+base+'。':'点选已有的'+base+'，也可输入对象名。';
                }
                else if(fields[s.active]?.types!=='#') hint.textContent='在画布中点选'+fields[s.active].label+'，也可在栏内输入对象名。';
            }
            const go=el('button','sp-primary',fields.at(-1).repeat?'完成多边形':'创建');go.type='submit';
            const parameters=el('details','sp-parameters');
            parameters.open=!!s.parametersOpen || (fields[s.active]?.types==='#' && s.mode!=='point');
            parameters.addEventListener('toggle',()=>{if(parameters.isConnected)s.parametersOpen=parameters.open;});
            parameters.append(el('summary','','输入参数'),grid,names);
            if(fields.at(-1).repeat) form.append(parameters,go); else {parameters.append(go);form.append(parameters);}
        }
        if(s.pending)hint.textContent='沿竖直辅助线拖动，再次松手确定 Z。';
        if(hint.textContent) form.append(hint);
        previous?.remove();
        if(form.childElementCount || s.error) {
            const error=el('div','sp-error',s.error||'');error.setAttribute('role','status');form.append(error);
            const owner=s.guide?.tool || spec?.key || (s.editing || e.entries.find(item=>item.name===s.selected && item.spatial))?.spatial.op;
            let last=buttons.find(b=>b.dataset.spatialTool===owner);
            if(last) {
                const rowTop=last.offsetTop;
                while(last.nextElementSibling?.offsetTop===rowTop)last=last.nextElementSibling;
                last.after(form);
            } else box.prepend(form);
        }
        if(anchor && host.clientHeight) {
            const delta=anchor.getBoundingClientRect().top-anchorTop;
            if(Math.abs(delta)>.5)host.scrollTop+=delta;
        }
    }
    function horizontal(e,x,y,z) {
        const r=view.ray(e,x,y);
        if(!r||Math.abs(r.d[2])<1e-8) return null;
        const t=(z-r.p[2])/r.d[2];return t>0?m.move(r.p,r.d,t):null;
    }
    function integerTarget(e,p,axes) {
        if(!e.geometrySnapEnabled)return null;
        const target=p.slice();
        for(const i of axes)target[i]=Math.round(p[i]);
        // Keep a free interval between grid points even in a foreshortened view.
        const box=ArchSpatialBounds.box(e);
        if(m.distance(p,target)>1/3 || target.some((v,i)=>v<box.min[i] || v>box.max[i]))return null;
        const a=view.screen(e,p),b=view.screen(e,target);
        if(!a || !b || Math.hypot(a[0]-b[0],a[1]-b[1])>=e.getGeometrySnapTolerancePixels())return null;
        return target;
    }
    function snapOnHost(e,hit) {
        if(!e.geometrySnapEnabled || !Number.isFinite(hit?.param))return hit;
        const host=hit.e.spatialShape;
        const at=m.pointAt(host,hit.param,hit.branch), target=integerTarget(e,at,[0,1,2]);
        if(!target)return hit;
        let t;
        if(host.kind==='line') {
            t=m.dot(m.sub(target,host.p),host.d)/m.dot(host.d,host.d);
            if(!m.inLine(host,t))return hit;
        } else {
            const [x,y]=m.local(host,target);
            if(host.family==='parabola')t=y;
            else if(host.family==='hyperbola')t=Math.asinh(y/host.b);
            else {
                const angle=m.wrap(Math.atan2(y/host.b,x/host.a));
                t=(m.TAU-angle<m.EPS?0:angle)/(host.sweep??m.TAU);
                if(host.sweep!==undefined && t>1+m.EPS)return hit;
            }
        }
        return m.near(m.pointAt(host,t,hit.branch),target)?{...hit,param:t}:hit;
    }
    function constrainHeight(e,p,x,y,startX,startY) {
        if(Math.hypot(x-startX,y-startY)<0.75)return p[2];
        const a=view.screen(e,p),b=view.screen(e,m.move(p,[0,0,1],1));if(!a||!b)return p[2];
        const dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy;
        if(d<1) return p[2]+(startY-y)*e.scaleZ3D/20;
        // Closest point on the vertical world line to the cursor ray gives the
        // correct height under perspective, including non-uniform axis scales.
        const r=view.ray(e,a[0]+x-startX,a[1]+y-startY),k=[0,0,1],v=m.sub(p,r.p),cos=m.dot(k,r.d);
        return p[2]+(cos*m.dot(r.d,v)-v[2])/(1-cos*cos);
    }
    function ghost(e,p) {
        e.spatialPreview={name:'',labelMode:'none',visible:true,thickness:4,color:{h:48,s:85,b:80,a:0},spatialShape:m.point(p)};
        e.requestDraw();
    }
    function free(e) {return !e.readonly && e.geometryType==='point3d' && e.spatial.args.every(x=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x));}
    function place(e,name,p) {return result(e,'point3D('+[name,...p.map(number)].join(',')+')');}
    function binding(e,hit) {
        const s=hit.e.spatialShape;
        if(s.sector||s.circle) {
            const p=(hit.cursor && view.projectPlane(e,s,...hit.cursor)) || hit.world;
            if(!p)return null;
            const tolerance=e.geometrySnapEnabled?e.getGeometrySnapTolerancePixels():0;
            const params=ArchSpatial.hosts.diskParameters(s,p,q=>view.screen(e,q),tolerance);
            if(s.circle && (!s.filled || params[1]===1))params[0]=snapOnHost(e,{...hit,param:params[0]}).param;
            return params;
        }
        if(['line','conic'].includes(s.kind) && Number.isFinite(hit.param)) {
            const snap=snapOnHost(e,hit);
            return snap.branch===-1?[snap.param,-1]:[snap.param];
        }
        return ArchSpatial.hosts.binding(s,hit.world,hit);
    }
    function attached(e,name,hit) {
        const params=binding(e,hit);
        if(!params?.every(Number.isFinite))throw new Error('此位置没有可用的对象参数');
        return result(e,'objpoint3D('+[name,hit.e.name,...params.map(number)].join(',')+')');
    }
    function pickBuiltin(e,x,y,types) {
        const box=ArchSpatialBounds.box(e),candidates=[];
        if(types.split('/').includes('L') && e.showAxes) for(const name of ['Xaxis3D','Yaxis3D','Zaxis3D']) {
            const shape=cmd.builtins.get(name.toLowerCase());
            const range=ArchSpatialBounds.clipLine(shape.p,shape.d,-Infinity,Infinity,box);
            if(!range)continue;
            const [a,b]=range.map(t=>view.screen(e,m.move(shape.p,shape.d,t)));
            if(!a||!b)continue;
            const dx=b[0]-a[0],dy=b[1]-a[1],t=m.clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
            const dist=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
            const param=range[0]+(range[1]-range[0])*t*a[3]/((1-t)*b[3]+t*a[3]);
            if(dist<9 && !view.hiddenByXY(e,x,y,m.move(shape.p,shape.d,param)))candidates.push({d:dist,e:{name,spatialShape:shape},param});
        }
        if(candidates.length)return candidates.sort((a,b)=>a.d-b.d)[0];
        if(types.split('/').includes('F') && e.gridStyle!=='hidden') {
            const p=horizontal(e,x,y,0);
            if(p && ArchSpatialBounds.contains(p,box))return {e:{name:'XYplane3D',spatialShape:cmd.builtins.get('xyplane3d')}};
        }
        return null;
    }
    function constraintHit(e,x,y) {
        const hit=view.pick(e,x,y,en=>!['point','measure'].includes(en.spatialShape.kind)) || pickBuiltin(e,x,y,'L');
        return hit?{...hit,constraint:true}:null;
    }
    function vertexTool(s) {return s.mode==='point' && s.variant>0 || s.mode==='objpoint' && [2,3].includes(s.variant);}
    const roundTool=mode=>mode==='cone'||mode==='cylinder';
    const conicBase=mode=>mode==='sphere'?ArchSpatial.isBaseCircle:mode==='ellipsoid'?ArchSpatial.isBaseEllipse:null;
    function toolHit(e,s,x,y,field) {
        const accept=en=>cmd.matches(field.types,cmd.typeOf(en.spatialShape));
        if(['tangent','tangentplane'].includes(s.mode) && s.active===0 && !s.values[1]) {
            const point=view.pick(e,x,y,en=>en.spatialShape.kind==='point');
            if(point)return {...point,pointFirst:true};
        }
        if(s.mode==='tangent' && s.active===0) {
            return view.pick(e,x,y,en=>s.variant>=2?en.spatialShape.intersectionLocus&&en.spatialShape.kind!=='point':
                accept(en) || s.variant===0 && en.spatialShape.intersectionLocus && en.spatialShape.kind!=='point');
        }
        if(roundTool(s.mode) && s.active===0) {
            const center=s.variant===0 && view.pick(e,x,y,accept);
            return center || view.pick(e,x,y,en=>ArchSpatial.isBaseCircle(en.spatialShape),false,'disk');
        }
        const isBase=conicBase(s.mode);
        if(isBase && s.active===0) {
            const center=field.types==='P'&&view.pick(e,x,y,accept);
            return center || view.pick(e,x,y,en=>isBase(en.spatialShape),false,'disk');
        }
        if(s.mode==='intersect')return view.pick(e,x,y,en=>en.spatialShape.kind!=='point' && accept(en)) ||
            view.pick(e,x,y,en=>en.spatialShape.kind==='point');
        if(s.mode==='objpoint' && s.variant===0 && s.active===0)return view.pick(e,x,y,en=>en.spatialShape.intersectionLocus || !['point','measure'].includes(en.spatialShape.kind)) || pickBuiltin(e,x,y,'L');
        if(s.mode==='parallelplane' && s.active===0) {
            if(s.variant===0 && !s.values[1]) {
                const first=view.pick(e,x,y,en=>en.spatialShape.kind==='point');
                if(first)return {...first,pointFirst:true};
            }
            return view.pick(e,x,y,en=>en.spatialShape.family==='polyhedron'||accept(en),false,'face');
        }
        if(vertexTool(s) && s.active===0) {
            const corner=view.pick(e,x,y,accept,false,'vertex');
            if(corner) {
                const shape=corner.e.spatialShape;
                if(shape.family==='polyhedron') {
                    const position=shape.vertices[corner.vertexIndex-1];
                    const front=view.pick(e,x,y,en=>en===corner.e,false,'face')?.faceIndex;
                    const hasVertex=f=>f.vertices.some(p=>m.near(p,position));
                    const face=shape.faces[front-1] && hasVertex(shape.faces[front-1])?front:shape.faces.findIndex(hasVertex)+1;
                    corner.faceIndex=face;corner.cornerIndex=shape.faces[face-1].vertices.findIndex(p=>m.near(p,position))+1;
                }
                return corner;
            }
            return view.pick(e,x,y,accept,false,'face');
        }
        if(s.mode==='plane' && s.variant===6 && s.active===0)return view.pick(e,x,y,accept,false,'face');
        return view.pick(e,x,y,en=>s.mode==='point' && s.variant===0?en.spatialShape.kind==='point':accept(en));
    }
    function faceChoice(hit) {
        return hit?.faceIndex && hit.e.spatialShape.family==='polyhedron'?{name:hit.e.name,index:hit.faceIndex}:null;
    }
    async function feed(e,hit,p) {
        const s=state(e),spec=cmd.specs.get(s.mode);
        if(!spec)return;
        try {
            if(s.mode==='point' && s.variant===0) {
                if(hit?.e && !hit.constraint) {select(e,hit.e.name);panel(e);return;}
                if(!p && !hit?.constraint) throw new Error('当前视角下无法定位，请转动视角或输入坐标');
                const n=s.name===s.suggested && ArchSpatial.reserved(e,s.name)?nameFor(e,'P'):s.name;
                const obj=hit?.constraint?await attached(e,n,hit):await place(e,n,p);if(!obj)return;select(e,obj.name);resetDraft(e);panel(e);return;
            }
            if(roundTool(s.mode)&&s.active===1&&s.variant===1&&hit?.e.spatialShape.kind==='point') {
                s.variant=2;s.values[1]=hit.e.name;submit(e);return;
            }
            if(s.mode==='tangent'&&s.active===0&&s.variant===0&&hit?.e.spatialShape.intersectionLocus&&hit.e.spatialShape.kind!=='conic') {
                const through=s.values[1];
                s.autoConicVariant=true;s.variant=3;s.values=[hit.e.name,through||''];s.active=1;
                e.spatialPicking=[hit.e.name];
                if(through)submit(e);else {panel(e);e.requestDraw();}
                return;
            }
            const fields=spec.signatures[s.variant];
            const repeated=fields.at(-1).repeat, field=repeated?fields.at(-1):fields[s.active];
            if(!field || field.types==='#')return;
            if(roundTool(s.mode) && s.active===0 && ArchSpatial.isBaseCircle(hit?.e.spatialShape)) {
                if(s.variant===2) {
                    s.values=[hit.e.name,''];s.active=1;e.spatialPicking=[hit.e.name];panel(e);e.requestDraw();return;
                }
                s.variant=1;s.active=1;s.values=[hit.e.name,defaults.有向高度];s.parametersOpen=true;
                e.spatialPicking=[hit.e.name];panel(e);e.requestDraw();
                e.geometryPanel.querySelector('[data-slot="1"]')?.focus({preventScroll:true});
                return;
            }
            if(s.active===0 && field.types==='P' && conicBase(s.mode)?.(hit?.e.spatialShape)) {
                s.autoConicVariant=true;s.variant=s.mode==='sphere'?2:1;s.values=[hit.e.name];
                submit(e);return;
            }
            if(s.mode==='objpoint' && s.variant===0 && s.active===0 && hit) {
                const name=s.name===s.suggested && ArchSpatial.reserved(e,s.name)?nameFor(e,'P'):s.name;
                const obj=await attached(e,name,hit);if(!obj)return;select(e,obj.name);resetDraft(e);panel(e);return;
            }
            if(hit?.pointFirst) {
                s.values[1]=hit.e.name;e.spatialPicking=[hit.e.name];s.active=0;panel(e);e.requestDraw();return;
            }
            if(s.active===0 && hit?.faceIndex && s.mode==='parallelplane' && hit.e.spatialShape.family==='polyhedron') {
                const through=s.values.at(-1);
                s.autoFaceVariant=s.variant===0;s.variant=1;s.values=[hit.e.name,String(hit.faceIndex),through];s.active=2;
                e.spatialFaceChoice=faceChoice(hit);e.spatialHover=null;e.spatialPicking=[];
                if(through)submit(e);else {panel(e);e.requestDraw();}
                return;
            }
            if(s.active===0 && s.mode==='plane' && s.variant===6 && hit?.faceIndex) {
                s.values=[hit.e.name,String(hit.faceIndex)];submit(e);return;
            }
            if(s.active===0 && vertexTool(s) && hit?.vertexIndex) {
                s.values=fields.length===2?[hit.e.name,String(hit.vertexIndex)]:[hit.e.name,String(hit.faceIndex),String(hit.cornerIndex)];
                submit(e);return;
            }
            if(s.active===0 && vertexTool(s) && fields.length===3 && hit?.faceIndex)s.values[1]=String(hit.faceIndex);
            if(s.mode==='objpoint' && s.active===0 && !vertexTool(s) && hit) {
                let values=s.variant===6?hit.world:binding(e,hit);
                if(s.variant===12 && hit.e.spatialShape.paths)values=null;
                if(values) {
                    if(s.variant===8 || s.variant===10)values=values.slice(0,2);
                    for(let i=0;i<values.length&&i+1<fields.length;i++)s.values[i+1]=number(values[i]);
                }
            }
            let ref=hit?.constraint?await attached(e,nameFor(e,'P'),hit):hit?.e;
            if(field.types==='P' && !ref && p) ref=await place(e,nameFor(e,'P'),p);
            if(!ref) return;
            if(repeated) {
                if(s.points.length>=3 && s.points[0]===ref.name){submit(e);return;}
                if(!s.points.includes(ref.name)) s.points.push(ref.name);
                e.spatialPicking=s.points.slice();panel(e);e.requestDraw();return;
            }
            s.values[s.active]=ref.name;
            if(s.mode==='objpoint' && s.variant===1 && hit?.e.spatialShape.family==='hyperbola' && Number.isFinite(hit.param)) {
                s.values[1]=number(hit.param);
                s.values[2]=String(hit.branch||1);
                submit(e);return;
            }
            const next=fields.findIndex((f,i)=>f.types!=='#' && !s.values[i]);
            e.spatialPicking=s.values.filter(Boolean);
            if(next>=0) {s.active=next;panel(e);e.requestDraw();}
            else if(fields.every(f=>f.types!=='#') || s.mode==='parallelplane' && e.spatialFaceChoice && s.values.every(Boolean)) {
                if(s.variant===0 && (s.mode==='tangent' || s.mode==='intersect' && s.allIntersections)) {
                    try {if(await submitBranches(e,s))return;} catch(error){fail(e,error.message);return;}
                }
                submit(e);
            }
            else {const empty=fields.findIndex((f,i)=>f.types==='#'&&!s.values[i]);s.active=empty>=0?empty:fields.findIndex(f=>f.types==='#');s.parametersOpen=true;panel(e);e.geometryPanel.querySelector('[data-slot="'+s.active+'"]')?.focus({preventScroll:true});}
        } catch(error) {fail(e,error.message);}
    }
    function abandon(e,commitPoint=true) {
        const s=state(e), g=s.pending || s.gesture;
        s.pending=null;s.gesture=null;e.spatialGuide=null;e.spatialPreview=null;e.spatialPositionHint=null;e.spatialHover=null;
        if(commitPoint && g && !g.hit && g.mode!=='move' && (g.firstRelease!==undefined || g.stage==='z')) {
            const name=g.mode==='point' && (s.name!==s.suggested || !ArchSpatial.reserved(e,s.name))?s.name:nameFor(e,'P');
            place(e,name,[g.pos[0],g.pos[1],0]).catch(err=>fail(e,err.message));
            resetDraft(e);
        }
        if(g?.backup && g.originalExpr && e.entries.includes(g.hit?.e)) {
            const entry=g.hit.e, original=ArchSpatial.parseEntry(e,g.originalExpr,e.entries.indexOf(entry));
            Object.assign(entry,{spatial:original.spatial,expr:original.expr,objectDependencies:original.objectDependencies,
                variableDependencies:original.variableDependencies,dependencies:original.dependencies});
            e.recalculateAll({changedEntries:[entry]});e.requestDraw();
        }
    }
    function attach(e) {
        const s=state(e), host=e.canvas.parentElement;
        syncEditControl(e);
        window.addEventListener('resize',()=>requestAnimationFrame(()=>syncEditControl(e)));
        const layout=new ResizeObserver(()=>syncEditControl(e));layout.observe(e.canvas);layout.observe(e.sidebar);
        e.geometryPanel.addEventListener('scroll',()=>{
            if(e.geometryPanel.dataset.spatial && e.geometryPanel.clientHeight)s.scrollTop=e.geometryPanel.scrollTop;
        },{passive:true});
        const onCanvas=target=>target===host || target===e.canvas || target===e.axisCanvas || target?.id==='anno-canvas';
        const active=()=>e.is3DMode && ['geometry','plot'].includes(e.currentUIMode) && !window.isKeyboardOpen && !document.querySelector('dialog[open]');
        const stop=ev=>{ev.preventDefault();ev.stopImmediatePropagation();};
        const mouse=(ev)=>[ev.clientX,ev.clientY];
        function plainMove(){return e.currentUIMode!=='geometry' || s.mode==='move';}
        function updateLive(entry,expr) {
            const parsed=ArchSpatial.parseEntry(e,expr,e.entries.indexOf(entry));
            Object.assign(entry,{spatial:parsed.spatial,expr:parsed.expr,objectDependencies:parsed.objectDependencies,
                variableDependencies:parsed.variableDependencies,dependencies:parsed.dependencies});
            ArchSpatial.evaluate(e,entry);
            e.recalculateAll({changedEntries:[entry],animation:true,updateSidebar:false});
            e.deferCanvasSidebar('list');e.requestDraw();
        }
        const bounded=p=>ArchSpatialBounds.clampPoint(p,ArchSpatialBounds.box(e));
        function dropLine(p) {
            const foot=[p[0],p[1],0],a=view.screen(e,p),b=view.screen(e,foot);
            const px=a&&b?Math.hypot(a[0]-b[0],a[1]-b[1]):0;
            if(px<1){e.spatialGuide=null;return;}
            const count=Math.min(200,Math.ceil(px/10)),delta=m.sub(foot,p),paths=[];
            for(let i=0;i<count;i++)paths.push([m.move(p,delta,i/count),m.move(p,delta,Math.min(1,(i+0.55)/count))]);
            e.spatialGuide={name:'',labelMode:'none',visible:true,thickness:1,color:{h:58,s:35,b:65,a:18},
                spatialShape:{kind:'section',paths}};
        }
        function livePosition(g,p) {
            const within=bounded(p);
            g.pos=integerTarget(e,within,g.stage==='xy'?[0,1]:[2]) || within;
            e.spatialPositionHint={p:g.pos,axis:g.stage};
            if(g.stage==='xy')dropLine(g.pos);
            if(g.mode==='move') {
                const en=g.hit.e, expr='point3D('+[en.name,...g.pos.map(number)].join(',')+')';
                if(expr===en.expr)return;
                if(!g.backup)g.backup=e.saveSnapshot();
                updateLive(en,expr);
            } else ghost(e,g.pos);
        }
        function endEdit(g) {
            if(!g.backup)return;
            e.undoStack.push(g.backup);if(e.undoStack.length>e.maxStackSize)e.undoStack.shift();
            e.redoStack=[];e.updateHistoryButtons();e.recalculateAll();e.updateEntryList();
        }
        function updateGesture(g,x,y) {
            if(g.mode==='move' && !e.canEditGeometry())return;
            if(g.lastX===x && g.lastY===y)return;
            g.lastX=x;g.lastY=y;
            if(Math.hypot(x-g.sx,y-g.sy)>2)g.moved=true;
            if(!g.moved)return;
            if(g.stage==='xy') {
                const p=horizontal(e,x,y,g.orig[2]);if(!p||!g.anchor)return;
                livePosition(g,[g.orig[0]+p[0]-g.anchor[0],g.orig[1]+p[1]-g.anchor[1],g.orig[2]]);
            } else if(g.stage==='z') {
                livePosition(g,[g.zBase[0],g.zBase[1],constrainHeight(e,g.zBase,x,y,g.sx,g.sy)]);
            } else if(g.mode==='move') {
                const en=g.hit.e;
                if(!e.canEditGeometry()||en.geometryType!=='objpoint3d' || [2,3].includes(en.spatial.variant))return;
                const name=en.spatial.args[0],shape=ArchSpatial.shape(e,name);
                const world=(shape?.sector||shape?.circle) && view.projectPlane(e,shape,x,y);
                const axis=cmd.builtins.get(name.toLowerCase()),r=axis?.kind==='line'?view.ray(e,x,y):null;
                let hit;
                if(world)hit={e:{name,spatialShape:shape},world,cursor:[x,y]};
                else if(r) {
                    const line=m.unit(axis.d),v=m.sub(axis.p,r.p),c=m.dot(line,r.d),den=1-c*c;
                    if(den>1e-10) {
                        const box=ArchSpatialBounds.box(e),range=ArchSpatialBounds.clipLine(axis.p,axis.d,-Infinity,Infinity,box);
                        const param=(c*m.dot(v,r.d)-m.dot(v,line))/(den*m.norm(axis.d));
                        if(range)hit={e:{name,spatialShape:axis},param:m.clamp(param,...range)};
                    }
                } else hit=view.pick(e,x,y,a=>a.name.toLowerCase()===name.toLowerCase(),true);
                if(!hit)return;
                let values=binding(e,hit);if(!values)return;
                let args=values.map(number);
                if(en.spatial.variant===12) {
                    const component=e.evaluateExpressionWithCalcJS(en.spatial.args[1],Object.fromEntries(e.variables));
                    const local=ArchSpatial.hosts.binding(hit.e.spatialShape,hit.world,{...hit,component});
                    if(!local)return;
                    args=[en.spatial.args[1],number(local[0])];
                }
                if(en.spatial.variant===8 || en.spatial.variant===10)args=[...args.slice(0,2),en.spatial.args[3]];
                if(en.spatial.variant===6 && hit.world)args=hit.world.map(number);
                const params=[en.name,en.spatial.args[0],...args];
                if(!g.backup)g.backup=e.saveSnapshot();
                updateLive(en,'objpoint3D('+params.join(',')+')');select(e,en.name);
            } else if(g.extrude) {
                const base=g.hit.e.spatialShape, origin=base.kind==='polygon'?m.mean(base.vertices):base.p;
                const start=view.screen(e,origin), end=view.screen(e,m.add(origin,base.n));
                if(!start||!end)return;
                const dx=end[0]-start[0],dy=end[1]-start[1];
                g.height=((x-g.sx)*dx+(y-g.sy)*dy)/(dx*dx+dy*dy||1);
                if(Math.abs(g.height)<1e-6)return;
                try {const temp=ArchSpatial.parseEntry(e,cmd.specs.get(s.mode).command+'('+[s.name,g.hit.e.name,number(g.height)].join(',')+')');
                    ArchSpatial.evaluate(e,temp);if(temp.isMeaningful)e.spatialPreview=temp;e.requestDraw();}catch{}
            }
        }
        async function finish(ev,cancel=false) {
            const g=s.gesture;if(!g||g.id!==ev.pointerId)return;
            stop(ev);s.gesture=null;
            if(host.hasPointerCapture?.(g.id))host.releasePointerCapture(g.id);
            s.suppressUntil=performance.now()+400;
            try {
                if(cancel){s.gesture=g;abandon(e);if(e.currentUIMode==='geometry')panel(e);e.requestDraw();return;}
                // Touch hardware may coalesce the last move before lifting.
                updateGesture(g,ev.clientX,ev.clientY);
                if(g.stage==='xy') {
                    if(!g.hit && g.mode!=='move' && g.mode!=='point') {
                        // A construction can use the point immediately. A second drag lifts the same dependency.
                        const point=await place(e,nameFor(e,'P'),[g.pos[0],g.pos[1],0]);
                        if(!point)return;
                        await feed(e,{e:point},null);
                        g.mode='move';g.createdForTool=true;g.hit={e:point};g.originalExpr=point.expr;g.pos=point.spatialShape.p.slice();
                    }
                    g.firstRelease=performance.now();s.pending=g;e.spatialPositionHint={p:g.pos,axis:'z'};
                    if(g.mode==='move'&&!g.createdForTool)select(e,g.hit.e.name);
                    e.spatialGuide={name:'',labelMode:'none',visible:true,thickness:1,color:{h:8,s:74,b:80,a:12},
                        spatialShape:m.line(g.pos,[0,0,1])};
                    if(e.currentUIMode==='geometry')panel(e);else e.showTopPrompt('再拖动一次确定 Z 高度');
                    e.requestDraw();return;
                }
                e.spatialGuide=null;e.spatialPreview=null;e.spatialPositionHint=null;e.spatialHover=null;
                if(g.stage==='z') {
                    s.pending=null;
                    if(g.mode==='move'){
                        const doubleTap=!g.moved && !g.backup && performance.now()-g.firstRelease<300;
                        endEdit(g);
                        if(doubleTap&&!g.createdForTool){edit(e,g.hit.e);return;}
                        if(e.currentUIMode==='geometry')panel(e);
                    }
                    else feed(e,g.hit,g.pos);
                } else if(g.mode==='move') {
                    if(g.backup)endEdit(g);
                    else if(g.hit && !g.moved) {
                        const again=s.selected===g.hit.e.name;
                        if(again && s.lastTap && performance.now()-s.lastTap<320){edit(e,g.hit.e.source || g.hit.e);s.lastTap=0;return;}
                        select(e,g.hit.e.name);s.lastTap=performance.now();
                    }
                    if(e.currentUIMode==='geometry')panel(e);
                } else if(g.extrude && g.moved && Number.isFinite(g.height)) {
                    if(roundTool(s.mode))s.variant=1;
                    s.values[0]=g.hit.e.name;s.values[1]=number(g.height);submit(e);
                } else feed(e,g.hit,g.pos);
            } catch(error) {if(g.backup)e.applySnapshot(g.backup);fail(e,error.message);}
            e.requestDraw();
        }
        window.addEventListener('click',ev=>{
            if(s.pending && !s.pending.hit && !onCanvas(ev.target)) {
                abandon(e);
                if(e.currentUIMode==='geometry' && !e.geometryPanel.contains(ev.target))panel(e);
                e.requestDraw();
            }
        },true);
        window.addEventListener('pointerdown',ev=>{
            if(ev.isPrimary)s.suppressUntil=0;
            if(!active() || !onCanvas(ev.target))return;
            if(ev.pointerType==='touch' && !ev.isPrimary) {
                const captured=s.gesture?.id;
                abandon(e);s.suppressUntil=0;
                if(captured!==undefined && host.hasPointerCapture?.(captured))host.releasePointerCapture(captured);
                e.requestDraw();return;
            }
            if(ev.button!==0 || !ev.isPrimary || ev.shiftKey || ev.altKey)return;
            const [x,y]=mouse(ev);
            if(s.pending) {
                const g=s.pending;
                if(view.hitsPoint(e,g.pos,x,y)) {
                    stop(ev);host.setPointerCapture(ev.pointerId);
                    s.gesture=g;g.stage='z';g.id=ev.pointerId;g.zBase=g.pos.slice();g.lastX=g.lastY=null;
                    g.sx=x;g.sy=y;g.moved=false;
                    return;
                }
                // XY was confirmed on release. A miss deselects without changing Z.
                if(g.mode==='move')endEdit(g);
                s.lastTap=0;s.suppressUntil=0;
                if(g.mode==='move')s.pending=null;
                abandon(e);select(e,null);
                if(e.currentUIMode==='geometry')panel(e);
                if(!plainMove()&&!g.createdForTool)return;
            }
            let hit,mode=plainMove()?'move':s.mode,pos=null;
            if(mode==='edit')return;
            if(s.guide && mode===s.guide.base && !s.points.length && !s.values[0]) {
                const tool=s.guide.tool, base=view.pick(e,x,y,en=>acceptsBase(tool,en),false,roundTool(tool)?'disk':undefined);
                if(base && tool.startsWith('extrude')) {
                    // Extrusions keep their press-and-drag gesture: leave the guide and let the tool take this press.
                    s.guide=null;s.mode=tool;s.variant=0;resetDraft(e);mode=tool;panel(e);
                } else if(base) {
                    stop(ev);s.suppressUntil=performance.now()+400;
                    continueWithBase(e,tool,base.e.name,false);panel(e);
                    if(s.guideFocus){s.guideFocus=false;e.geometryPanel.querySelector('[data-slot="'+s.active+'"]')?.focus({preventScroll:true});}
                    e.requestDraw();return;
                }
            }
            if(mode==='move') {
                if(!e.canEditGeometry())return;
                hit=view.pick(e,x,y);
                if(hit?.e.readonly && !hit.e.overlay2D)return;
                if(!hit) {
                    if(s.selected) {select(e,null);s.lastTap=0;if(e.currentUIMode==='geometry')panel(e);}
                    return;
                }
            } else {
                const fields=cmd.specs.get(mode)?.signatures[s.variant];
                const field=fields?.at(-1).repeat?fields.at(-1):fields?.[s.active];
                const freeTool=mode==='point' && s.variant===0;
                if(!field)return;
                if(!freeTool && field.types==='#') {
                    if(!roundTool(mode)||s.variant!==1||s.active!==1)return;
                    hit=view.pick(e,x,y,en=>en.spatialShape.kind==='point');
                    if(!hit)return;
                } else hit=toolHit(e,s,x,y,field);
                if(!hit && !freeTool && field.types!=='P')hit=pickBuiltin(e,x,y,field.types);
                if(!hit && (freeTool||field.types==='P'))hit=constraintHit(e,x,y);
                // A point on the chosen base can never be the apex (or the matching vertex): tapping the base
                // again keeps it as the base, e.g. right after the guided base step.
                if((mode==='pyramid'||mode==='prism') && s.active>0 && hit?.e?.name===s.values[0]) {
                    stop(ev);s.suppressUntil=performance.now()+400;
                    e.showTopPrompt('底面 '+s.values[0]+' 已选好，请点选'+field.label+'。',false,2600);return;
                }
                if(mode==='objpoint' && !vertexTool(s) && hit)hit=snapOnHost(e,hit);
                if(!hit && !freeTool && field.types!=='P')return;
                if(!hit) {
                    const box=ArchSpatialBounds.box(e), z=m.clamp(0,box.min[2],box.max[2]);
                    const p=horizontal(e,x,y,z);
                    if(!p){fail(e,'当前视角平行于 XY 平面，请稍微转动视角');return;}
                    pos=bounded(p);
                }
            }
            stop(ev);host.setPointerCapture(ev.pointerId);
            const extrude=hit && (mode.startsWith('extrude') || roundTool(mode)&&s.variant!==2&&s.active===0&&ArchSpatial.isBaseCircle(hit.e.spatialShape));
            const g=s.gesture={id:ev.pointerId,mode,hit,pos,originalExpr:hit?.e?.expr,sx:x,sy:y,moved:false,extrude};
            if(!hit || (mode==='move' && free(hit.e))) {
                g.stage='xy';g.orig=pos || hit.e.spatialShape.p.slice();
                g.pos=(pos && integerTarget(e,pos,[0,1])) || g.orig.slice();
                g.anchor=horizontal(e,x,y,g.orig[2]);
                dropLine(g.pos);e.spatialPositionHint={p:g.pos,axis:'xy'};
                if(pos) ghost(e,g.pos);else select(e,hit.e.name);
            }
        },true);
        window.addEventListener('pointermove',ev=>{
            const g=s.gesture;
            if(!g) {
                if(s.pending || ev.buttons || ev.pointerType==='touch' || !active() || plainMove() || !onCanvas(ev.target))return;
                const spec=cmd.specs.get(s.mode),fields=spec?.signatures[s.variant];
                if(!fields)return;
                const slot=fields.at(-1).repeat?fields.at(-1):fields[s.active];
                if(!slot)return;
                const seeksPoint=slot.types==='P' || s.mode==='point' && s.variant===0;
                const hit=toolHit(e,s,ev.clientX,ev.clientY,slot);
                const snap=hit || (seeksPoint?constraintHit(e,ev.clientX,ev.clientY):null);
                e.spatialFaceHover=s.active===0 && (s.mode==='parallelplane'||s.mode==='plane'&&s.variant===6)?faceChoice(hit):null;
                e.spatialHover=e.spatialFaceHover?null:snap?.e.name;e.spatialPreview=null;
                if(seeksPoint) {
                    const q=snap?.world || (snap?.e.spatialShape.kind==='line' && Number.isFinite(snap.param)
                        ?m.pointAt(snap.e.spatialShape,snap.param):snap?.e.spatialShape.p) || horizontal(e,ev.clientX,ev.clientY,0);
                    const last=(s.mode==='polygon'?s.points:s.values.slice(0,s.active)).at(-1);
                    const prev=e.entries.find(en=>en.name===last)?.spatialShape;
                    if(q && prev?.kind==='point' && ['segment','line','ray','vector','polygon','midpoint','anglebisector'].includes(s.mode)) {
                        const end=snap?q:(integerTarget(e,bounded(q),[0,1]) || bounded(q));
                        e.spatialPreview={name:'',labelMode:'none',visible:true,thickness:1,color:{h:57,s:65,b:80,a:15},
                            spatialShape:{kind:'section',paths:[[prev.p,end]]}};
                    }
                }
                e.requestDraw();return;
            }
            if(g.id!==ev.pointerId)return;
            stop(ev);const [x,y]=mouse(ev);
            updateGesture(g,x,y);
        },true);
        window.addEventListener('pointerup',ev=>finish(ev),true);
        window.addEventListener('pointercancel',ev=>finish(ev,true),true);
        host.addEventListener('lostpointercapture',ev=>{
            if(ev.target===host && !host.hasPointerCapture(ev.pointerId))finish(ev,true);
        });
        window.addEventListener('blur',()=>{if(s.gesture||s.pending&&!s.pending.hit){abandon(e);e.requestDraw();}});
        for(const type of ['mousedown','mousemove','mouseup','touchstart','touchmove','touchend','click']) {
            window.addEventListener(type,ev=>{
                if(onCanvas(ev.target) && (s.gesture || ((type==='click'||type==='mouseup'||type==='touchend') && performance.now()<(s.suppressUntil||0))))stop(ev);
            },{capture:true,passive:false});
        }
        window.addEventListener('keydown',ev=>{
            if(!active() || e.currentUIMode!=='geometry' || /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName))return;
            if(ev.key==='Escape'){stop(ev);choose(e,'move');}
            if(ev.key==='Enter' && s.mode==='polygon'){stop(ev);submit(e);}
        },true);
    }
    function leave(e,commitPoint=true) {
        const s=state(e);
        abandon(e,commitPoint);
        s.mode='move';s.guide=null;s.guideNote='';s.lastTap=0;resetDraft(e);
        if(e.geometryPanel?.dataset.spatial && e.geometryPanel.clientHeight)s.scrollTop=e.geometryPanel.scrollTop;
    }
    function reset(e) {leave(e,false);select(e,null);delete e.geometryPanel.dataset.spatial;}
    function movementHint(e) {
        if(e.spatialPositionHint)return e.spatialPositionHint;
        const s=states.get(e);
        if(s?.mode!=='move' || !s.selected || !['plot','geometry'].includes(e.currentUIMode))return null;
        const point=e.entries.find(entry=>entry.name===s.selected && entry.isMeaningful && free(entry));
        if(point?.spatialShape?.kind!=='point' || !e.isSceneEntryVisible(point) || !ArchSpatialBounds.contains(point.spatialShape.p,ArchSpatialBounds.box(e)))return null;
        return {axis:'xy',p:point.spatialShape.p};
    }
    function syncEditControl(e) {
        const pill=document.getElementById('status-pill');
        if(!pill)return;
        const enabled=e.canEditGeometry(),s=states.get(e);
        if(!enabled && s && (s.editing || s.selected || s.gesture?.mode==='move' || s.pending?.mode==='move')) {
            if(s.gesture?.mode==='move' || s.pending?.mode==='move')abandon(e);
            if(s.editing){s.mode='move';resetDraft(e);}
            select(e,null);if(e.currentUIMode==='geometry'&&e.is3DMode)panel(e);
        }
        if(!enabled && window.isKeyboardOpen && e.entries[e.editingEntryIndex]?.type==='geometry') {
            e.editingEntryIndex=-1;window.closeKeyboard?.(false);
        }
        if(e.is3DMode && e.isPortraitMode && e.canvas) {
            const rect=e.canvas.getBoundingClientRect(),v=e.get3DViewport();
            pill.style.setProperty('--spatial-pill-bottom',Math.max(58,window.innerHeight-rect.bottom+v.y+12)+'px');
        }
    }
    // A tool that creates objects is active (not plain moving or editing an existing object).
    const creating=e=>{const s=states.get(e);return e.currentUIMode==='geometry' && !!s && !['move','edit'].includes(s.mode);};
    return {panel,attach,reset,leave,movementHint,syncEditControl,creating,dragging:e=>!!states.get(e)?.gesture};
}
const ArchSpatialUI = createSpatialUI();
