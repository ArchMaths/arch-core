/* Hit testing and cursor placement for the local SVG math editor. */
(() => {
    // The caret is independent of the SVG. Arrow keys only reposition this
    // single element, and never invoke TeX layout again for unchanged input.
    class FormulaEditor {
        constructor(output) {
            this.output=output;
            this.openingPulses=new Map();
            this.caret=document.createElement('span');
            this.caret.className='math-insertion-caret';
            this.caret.setAttribute('aria-hidden','true');
            this.resize = new ResizeObserver(() => {
                this.visualOrder?.clear();
                if (this.caret.isConnected) this.place(this.offset);
            });
            this.resize.observe(output);
        }
        render(layout) {
            const priorTrail=this.layout?.source===layout?.source ? this.fractionTrail : null;
            this.fractionTrail=[];
            this.powerExit=null;
            this.virtualExit=null;
            this.layout=layout;
            this.output.innerHTML=layout?.markup || '';
            if (this.openingPulses.size) this.animateConfirmedOpenings(layout);
            // Replacing the SVG on each keystroke should not restart the color cycle.
            if (this.output.querySelector('[data-fence="auto-open"]')) {
                const now=performance.now();
                this.autoFenceSince??=now;
                this.output.style.setProperty('--arch-fence-phase',(this.autoFenceSince-now)+'ms');
            } else this.autoFenceSince=null;
            const previousPath=this.focused?.path;
            this.fields=[];
            this.fieldByElement=new Map();
            this.visualOrder=new Map();
            for (const el of this.output.querySelectorAll('[data-arch-field]')) {
                const data=layout.fields[Number(el.dataset.archField)];
                if (!data) continue;
                const parent=this.fieldByElement.get(el.parentElement.closest('[data-arch-field]'));
                const view={...data,call:layout.calls[data.callId],el,parent,
                    path:(parent ? parent.path+'/' : '')+data.key,markers:[]};
                this.fields.push(view);
                this.fieldByElement.set(el,view);
            }
            this.focused=this.fields.find(f=>f.path===previousPath) || null;
            this.markers=Array.from(this.output.querySelectorAll('[data-from]'),el=>({
                el,from:Number(el.dataset.from),to:Number(el.dataset.to),
                end:Number(el.dataset.exit ?? el.dataset.to),kind:el.dataset.kind,
                field:this.fieldByElement.get(el.closest('[data-arch-field]'))
            }));
            const boundaries=new Map(layout?.fractions.map(f=>[f.slash,f]) || []);
            this.fractions=[];
            for (const marker of this.markers) {
                if (marker.kind!=='fraction') continue;
                const node=marker.el.querySelector('[data-mml-node="mfrac"]');
                const range=boundaries.get(marker.from);
                if (!range || !node?.children[1]) continue;
                const fraction={...range,el:marker.el,den:node.children[1],rule:node.lastElementChild,field:marker.field};
                this.fractions.push(fraction);
            }
            const powers=new Map(layout?.powers.map(p=>[p.operator+1,p]) || []);
            this.powers=[];
            for (const marker of this.markers) {
                if (marker.kind!=='power' && marker.kind!=='groupPower') continue;
                const range=powers.get(marker.to);
                const script=marker.el.querySelector('[data-mml-node="msup"]')?.lastElementChild;
                if (range && script) this.powers.push({...range,el:marker.el,script,field:marker.field});
            }
            for (const old of priorTrail || []) {
                const match=this.fractions.find(f=>f.slash===old.slash && f.field?.path===old.field?.path);
                if (match) this.fractionTrail.push(match);
            }
            this.markerByElement=new WeakMap();
            for (const marker of this.markers) {
                this.markerByElement.set(marker.el,marker);
                for (let field=marker.field;field;field=field.parent) field.markers.push(marker);
            }
            if (this.markers.length) this.output.append(this.caret);
            return this.markers.length>0;
        }
        animateConfirmedOpenings(layout) {
            const now=performance.now(), duration=220;
            for (const [prefix,started] of this.openingPulses) {
                const elapsed=started===null ? 0 : now-started;
                const openings=elapsed<duration && layout?.source.startsWith(prefix) &&
                    this.output.querySelectorAll('[data-fence="entered"][data-from="'+(prefix.length-1)+'"][data-to="'+prefix.length+'"]');
                if (!openings?.length) {
                    this.openingPulses.delete(prefix);
                    continue;
                }
                if (started===null) this.openingPulses.set(prefix,now);
                // MathJax positions each delimiter with its own SVG transform.
                // Scale its contents about their center without moving that delimiter.
                for (const open of openings) {
                    const group=document.createElementNS(open.namespaceURI,'g');
                    group.classList.add('math-confirmed-open');
                    group.append(...open.childNodes);
                    open.append(group);
                    const pulse=group.animate([{transform:'scale(1)'},{transform:'scale(1.3)'},{transform:'scale(1)'}],
                        {duration,easing:'ease-in-out'});
                    pulse.currentTime=elapsed;
                }
            }
        }
        get fractionExit() { return this.fractionTrail?.at(-1); }
        clearFocus() {
            this.fractionTrail=[];
            this.virtualExit=null;
            this.focused=null;
            this.powerExit=null;
        }
        fieldAt(offset) {
            if (this.virtualExit) return null;
            const fits=f=>f && offset>=f.from && offset<=f.to;
            let best=fits(this.focused)?this.focused:null;
            for (const f of this.fields || []) {
                if (!f.commasNeeded && fits(f) && (!best || (f.call.start>best.call.start && best.el.contains(f.el)))) best=f;
            }
            return best;
        }
        selectField(field,dir=1) {
            this.virtualExit=null;
            this.focused=field;
            this.fractionTrail=[];
            this.powerExit=null;
            return dir>0 ? field.from : field.to;
        }
        orderedFields(call,parent) {
            const key=(parent?.path || '')+'|'+call.start;
            if (!this.visualOrder.has(key)) {
                const fields=this.fields.filter(f=>f.call===call && f.parent===parent);
                if (['sum','int','prod'].includes(call.type)) {
                    // These templates use a fixed entry order even when a wide
                    // limit moves its visual midpoint across the other limit.
                    const roles=['variable','lower','upper','body'];
                    const ordered=roles.map(role=>fields.find(f=>f.role===role));
                    this.visualOrder.set(key,ordered);
                    return ordered;
                }
                const boxes=fields.map(f=>({f,box:f.el.getBoundingClientRect()}));
                // Traverse the printed formula left to right; stacked slots in
                // the same column are visited from top to bottom.
                boxes.sort((a,b)=>Math.round(a.box.left)-Math.round(b.box.left) ||
                    a.box.top-b.box.top || a.f.index-b.f.index);
                this.visualOrder.set(key,boxes.map(item=>item.f));
            }
            return this.visualOrder.get(key);
        }
        startOperator(start) {
            const variable=this.fields.find(f=>f.call.start===start && f.role==='variable');
            return variable ? this.selectField(variable) : null;
        }
        denominatorAt(offset) {
            const focused=this.focused?.el;
            let best=null;
            for (const f of this.fractions || []) {
                if (offset<f.from || offset>f.to || this.fractionExit?.el.contains(f.el)) continue;
                if (focused && !focused.contains(f.el) && !f.den.contains(focused)) continue;
                if (!best || f.slash>best.slash) best=f;
            }
            return best;
        }
        operandAt(offset) {
            let best=this.denominatorAt(offset);
            if (best && this.powerExit?.el.contains(best.el)) best=null;
            for (const p of this.powers || []) {
                if (offset<p.from || offset>p.to || this.powerExit?.el.contains(p.el) || this.fractionExit?.el.contains(p.el)) continue;
                if (this.focused && !this.focused.el.contains(p.el) && !p.script.contains(this.focused.el)) continue;
                if (!best || p.operator>(best.operator ?? best.slash)) best=p;
            }
            return best;
        }
        stepFraction(offset,dir) {
            if (dir<0 && this.fractionExit) {
                const target=this.fractionTrail.pop().to;
                return target;
            }
            if (dir>0) {
                const f=this.denominatorAt(offset);
                if (f && f.to===offset && f.to>f.from) {
                    this.fractionTrail.push(f);
                    this.powerExit=null;
                    return f.end;
                }
            }
            return null;
        }
        horizontal(offset,dir) {
            const layout=this.layout;
            if (!layout) return null;
            if (this.virtualExit) {
                if (dir<0) return this.selectField(this.orderedFields(this.virtualExit.call,this.virtualExit.parent).at(-1),-1);
                const current=this.virtualExit.call;
                const outer=layout.calls.find(c=>c.end===current.end+1 && c.start<current.start);
                if (outer) this.virtualExit=this.fields.find(f=>f.call===outer);
                return offset;
            }
            // Enter nested templates from the outside. At a shared boundary,
            // the active argument distinguishes two otherwise identical offsets.
            const entry=layout.calls.find(c=>dir>0 ? c.start===offset : c.end===offset);
            if (entry && entry.fields.length) {
                const parent=this.fieldAt(offset);
                const first=this.fields.find(f=>f.call===entry && (!parent || parent.el.contains(f.el))) ||
                    this.fields.find(f=>f.call===entry);
                if (first) {
                    const fields=this.orderedFields(entry,first.parent);
                    return this.selectField(dir>0?fields[0]:fields.at(-1),dir);
                }
            }
            const field=this.fieldAt(offset);
            if (field && offset===(dir>0?field.to:field.from)) {
                const fields=this.orderedFields(field.call,field.parent), n=fields.indexOf(field)+dir;
                if (n>=0 && n<fields.length) return this.selectField(fields[n],dir);
                this.clearFocus();
                if (dir>0 && field.call.end>layout.source.length) {
                    this.virtualExit=field;
                    return layout.source.length;
                }
                return dir>0 ? field.call.end : field.call.start;
            }
            const atom=layout.atoms.find(a=>(dir>0?a.from:a.to)===offset);
            return atom ? (dir>0?atom.to:atom.from) : null;
        }
        powerStops(offset) {
            return (this.markers || []).filter(m=>m.kind==='power' && m.end===offset && m.end>m.to)
                .sort((a,b)=>b.from-a.from);
        }
        stepPower(offset,direction) {
            const stops=this.powerStops(offset), index=stops.indexOf(this.powerExit);
            if (direction>0 && index+1<stops.length) { this.powerExit=stops[index+1]; return true; }
            if (direction<0 && index>=0) { this.powerExit=stops[index-1] || null; return true; }
            if (direction<0 || index<0) this.powerExit=null;
            return false;
        }
        place(offset) {
            this.offset=offset;
            this.focused=this.fieldAt(offset);
            if (this.powerExit?.end!==offset) this.powerExit=null;
            if (this.fractionExit && this.fractionExit.end!==offset) this.fractionTrail=[];
            let best=null, bestScore=-Infinity, fraction=0;
            const candidates=this.focused?.markers || this.markers || [];
            const operand=this.operandAt(offset);
            const lane=operand?.script || operand?.den;
            for (const m of candidates) {
                if (lane && !lane.contains(m.el)) continue;
                let score, f;
                if (m.kind==='frame' || m.kind==='fraction' || m.kind==='power' || m.kind==='callPower' || m.kind==='groupPower') {
                    if (offset===m.end && m.end>m.to) {score=6;f=1;}
                    else if (offset>=m.from && offset<=m.to) {score=1;f=0;}
                    else continue;
                } else {
                    const pos=Math.max(m.from,Math.min(m.to,offset));
                    score=(pos===offset ? (m.kind==='slot'?12:pos===m.to?8:7) : -Math.abs(pos-offset));
                    f=(pos-m.from)/Math.max(1,m.to-m.from);
                }
                if (score>bestScore) {best=m;bestScore=score;fraction=f;}
            }
            if (this.virtualExit) {
                const call=this.virtualExit.call;
                best=this.markers.find(m=>m.end===call.end && m.from<=call.open && m.kind!=='leaf') ||
                    this.markers.find(m=>m.end===call.end) || best;
                fraction=1;
            } else if (this.powerExit) {best=this.powerExit;fraction=1;}
            else {
                const completed=(this.markers || []).find(m=>(m.kind==='callPower' || m.kind==='groupPower') && m.end===offset && (!this.focused || this.focused.el.contains(m.el)));
                if (completed) {best=completed;fraction=1;}
            }
            if (this.fractionExit && !this.powerExit) {best=this.fractionExit;fraction=1;}
            if (!best && this.focused) best={el:this.focused.el,kind:'slot'};
            if (!best) return;
            const b=best.el.getBoundingClientRect(), host=this.output.getBoundingClientRect();
            const base=(this.powerExit || (best.kind==='callPower' || best.kind==='groupPower') && offset===best.end)
                ? best.el.querySelector('[data-mml-node="msup"] > g:first-child')?.getBoundingClientRect() : null;
            if (!host.width || !host.height) return;
            // The keyboard can be scaled independently in both axes during its opening animation.
            const sx=this.output.offsetWidth/host.width, sy=this.output.offsetHeight/host.height;
            const x=(b.left-host.left+fraction*b.width)*sx+this.output.scrollLeft;
            // Short glyphs such as a decimal point still need a legible insertion bar.
            const rule=this.fractionExit && !this.powerExit ? this.fractionExit.rule.getBoundingClientRect() : null;
            const matrix=rule && this.fractionExit.rule.getScreenCTM();
            const height=matrix ? Math.max(9/sy,850*Math.hypot(matrix.a,matrix.b)) : 15/sy;
            const line=rule ? {top:rule.top+rule.height/2-height*.55,height} : base || b;
            const h=Math.max(9,line.height*sy), y=(line.top-host.top+line.height/2)*sy-h/2+this.output.scrollTop;
            this.caret.style.cssText='left:'+x+'px;top:'+Math.max(0,y-1)+'px;height:'+(h+2)+'px';
            if (x<this.output.scrollLeft+3) this.output.scrollLeft=x-5;
            else if (x>this.output.scrollLeft+this.output.clientWidth-5) this.output.scrollLeft=x-this.output.clientWidth+7;
            if (y<this.output.scrollTop+2) this.output.scrollTop=y-3;
            else if (y+h>this.output.scrollTop+this.output.clientHeight-2) this.output.scrollTop=y+h-this.output.clientHeight+3;
        }
        nearest(x,y,vertical=0,target=null,slop=6) {
            this.virtualExit=null;
            this.fractionTrail=[];
            // Prefer the actual touched SVG field. For a tap in the padding
            // around a small script, choose the nearest field before its glyph.
            let field=!vertical && this.fieldByElement.get(target?.closest?.('[data-arch-field]'));
            const direct=!vertical && target?.closest?.('[data-from]');
            if (!field && !vertical && !direct?.matches('[data-kind="leaf"],[data-kind="slot"]')) {
                let distance=Infinity;
                for (const f of this.fields) {
                    const r=f.el.getBoundingClientRect();
                    const dx=Math.max(r.left-x,0,x-r.right), dy=Math.max(r.top-y,0,y-r.bottom);
                    const d=dx*dx+dy*dy;
                    if (d<=slop*slop && (d<distance || (d===distance && f.call.start>field.call.start))) {field=f;distance=d;}
                }
            }
            let best=null, score=Infinity, outside=null, selected=null;
            const hit=direct && this.markerByElement.get(direct);
            const directLeaf=hit && (hit.kind==='leaf' || hit.kind==='slot');
            let lane=null;
            if (!directLeaf && !vertical) {
                for (const f of this.fractions) {
                    if (field && !field.el.contains(f.el) && !f.den.contains(field.el)) continue;
                    const box=f.el.getBoundingClientRect(), den=f.den.getBoundingClientRect();
                    const rule=f.rule.getBoundingClientRect();
                    // At the right tip of the bar, insertion belongs to the
                    // surrounding line; taps below it stay in the denominator.
                    if (x>=box.right-2 && x<=box.right+slop && Math.abs(y-rule.top-rule.height/2)<=2) {
                        this.fractionTrail=[f]; this.powerExit=null; this.focused=f.field || null;
                        return f.end;
                    }
                    if (x<box.left-2 || x>box.right+2 || y<rule.bottom+1 || y>den.bottom+slop) continue;
                    if (!lane || lane.den.contains(f.el)) lane=f;
                }
            }
            const candidates=directLeaf ? [hit] : field?.markers || this.markers || [];
            for (const m of candidates) {
                if (lane && !lane.den.contains(m.el)) continue;
                const frame=['power','groupPower','callPower','frame','fraction'].includes(m.kind);
                if (vertical && frame) continue;
                const b=m.el.getBoundingClientRect();
                if (vertical && (b.top+b.height/2-y)*vertical<=2) continue;
                const f=Math.max(0,Math.min(1,(x-b.left)/Math.max(1,b.width)));
                const baseline=m.kind==='power' && f>.7 ? m.el.querySelector('[data-mml-node="msup"] > g:first-child')?.getBoundingClientRect() : null;
                const dx=frame ? Math.min(Math.abs(x-b.left),Math.abs(x-b.right)) : Math.abs(x-b.left-f*b.width);
                const dy=vertical ? Math.abs(y-b.top-b.height/2) : Math.max(0,b.top-y,y-b.bottom);
                const atExit=baseline && Math.abs(x-b.right)<6 && y>=baseline.top && y<=baseline.bottom+2;
                const d=atExit ? -1 : dx*dx+dy*dy+(frame?16:0);
                if (d<score) {score=d;selected=m.field;outside=atExit?m:null;best=frame ? (f<.5?m.from:m.end) : Math.round(m.from+f*(m.to-m.from));}
            }
            this.focused=selected || field || null;
            this.powerExit=outside;
            if (best==null && field) return field.from;
            const atom=this.layout?.atoms.find(a=>best>a.from && best<a.to);
            if (atom) return best-atom.from<(atom.to-atom.from)/2 ? atom.from : atom.to;
            return best;
        }
        vertical(direction) {
            const box=this.caret.getBoundingClientRect();
            return this.nearest(box.left,box.top+box.height/2,direction);
        }
    }
    window.ArchFormulaEditor=FormulaEditor;
})();
