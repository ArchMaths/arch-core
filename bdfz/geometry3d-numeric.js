function createSpatialNumeric(m) {
    'use strict';
    const {norm,dot,clamp,distance}=m;
    const finite=v=>Array.isArray(v) && v.length && v.every(Number.isFinite);
    function linearSolve(mat,rhs) {
        const n=rhs.length, a=mat.map((row,i)=>[...row,rhs[i]]);
        for(let c=0;c<n;c++) {
            let best=c;for(let i=c+1;i<n;i++)if(Math.abs(a[i][c])>Math.abs(a[best][c]))best=i;
            if(Math.abs(a[best][c])<1e-15)return null;
            [a[c],a[best]]=[a[best],a[c]];
            const d=a[c][c];for(let j=c;j<=n;j++)a[c][j]/=d;
            for(let i=0;i<n;i++)if(i!==c) {const k=a[i][c];for(let j=c;j<=n;j++)a[i][j]-=k*a[c][j];}
        }
        return a.map(row=>row[n]);
    }
    function rowStep(rows,rhs,damping=1e-11) {
        const gram=rows.map((a,i)=>rows.map((b,j)=>dot(a,b)+(i===j?damping:0)));
        const weights=linearSolve(gram,rhs);
        return weights && rows[0].map((_,j)=>weights.reduce((s,w,i)=>s+w*rows[i][j],0));
    }
    function samples(chart,seed,reach) {
        if(!chart.at)return [];
        const ranges=chart.ranges.map(([lo,hi],i)=>[Number.isFinite(lo)?lo:(chart.guess?.(seed)?.[i]??0)-reach,
            Number.isFinite(hi)?hi:(chart.guess?.(seed)?.[i]??0)+reach]);
        const grid=[],size=ranges.length===1?48:8;
        function visit(par) {
            if(par.length===ranges.length) {
                const p=chart.at(par);if(finite(p))grid.push({p,par});return;
            }
            const [lo,hi]=ranges[par.length];for(let i=0;i<=size;i++)visit([...par,lo*(1-i/size)+hi*i/size]);
        }
        visit([]);return grid;
    }
    // Unknowns are the common world point followed by the local parameters of each parametrization.
    // Parametric charts retain their declared bounds throughout every Newton and tangent step.
    function solve(charts,seed,worldBox=null,{local=false,all=false,trace=false}={}) {
        const offsets=[],bounds=[[-Infinity,Infinity],[-Infinity,Infinity],[-Infinity,Infinity]];
        for(const c of charts){offsets.push(bounds.length);bounds.push(...(c.ranges||[]));}
        const bounded=w=>w.map((x,i)=>clamp(x,...bounds[i]));
        const reach=worldBox?Math.max(.25,distance(worldBox.lo,worldBox.hi)):Math.max(8,Math.min(256,norm(seed)*.3));
        const tol=Math.max(2e-9,Math.min(1e-7,reach*2e-10)),points=[],states=[],paths=[];
        let overlap=false;
        const nominalStep=reach/95;
        let continuous=false;
        function residual(w) {
            const p=w.slice(0,3),out=[];
            for(let i=0;i<charts.length;i++) {
                const c=charts[i],par=w.slice(offsets[i],offsets[i]+(c.ranges?.length||0));
                if(c.at) {const v=c.at(par);if(!finite(v))return null;out.push(p[0]-v[0],p[1]-v[1],p[2]-v[2]);}
                else {const r=c.eq(p);if(!finite(r))return null;out.push(...r);}
                if(c.contact) {
                    const v=c.contact(p,par);
                    if(!Number.isFinite(v))return null;
                    out.push(v);
                }
            }
            return out;
        }
        function frame(w) {
            const f=residual(w);if(!f)return null;
            const J=f.map(()=>Array(w.length).fill(0));
            for(let i=0;i<w.length;i++) {
                const h=Math.max(2e-6,Math.abs(w[i])*2e-7),lo=Math.max(bounds[i][0],w[i]-h),hi=Math.min(bounds[i][1],w[i]+h);
                if(!(hi>lo))continue;
                const u=w.slice(),v=w.slice();u[i]=lo;v[i]=hi;
                const fu=lo===w[i]?f:residual(u),fv=hi===w[i]?f:residual(v);
                if(!fu&&!fv)continue;
                for(let k=0;k<f.length;k++) {
                    if(fu&&fv)J[k][i]=(fv[k]-fu[k])/(hi-lo);
                    else if(fv&&hi>w[i])J[k][i]=(fv[k]-f[k])/(hi-w[i]);
                    else if(fu&&w[i]>lo)J[k][i]=(f[k]-fu[k])/(w[i]-lo);
                }
            }
            const sizes=J.map(row=>Math.max(norm(row),1e-10)),rows=J.map((row,k)=>row.map(v=>v/sizes[k]));
            return {f,rows,sizes,err:norm(f.map((v,i)=>v/sizes[i]))};
        }
        const valid=(w,f)=>f && f.err<=tol && f.f.every((v,i)=>Math.abs(v)<=Math.min(2e-5,tol*Math.max(1,f.sizes[i]))) &&
            charts.every((c,i)=>!c.valid||c.valid(w.slice(0,3),w.slice(offsets[i],offsets[i]+(c.ranges?.length||0)),tol*8));
        function project(start) {
            let w=bounded(start),accepted=null;
            for(let i=0;i<60;i++) {
                const f=frame(w);if(!f)return accepted;
                if(valid(w,f)) {
                    accepted={w,f};
                    // Near a double root the residual is quadratic in the position error.
                    // Polish before deduplication so a tangent is not reported as multiple branches.
                    if(f.err<1e-13)return accepted;
                }
                const step=rowStep(f.rows,f.f.map((v,j)=>-v/f.sizes[j]),f.err<1e-5?2e-14:1e-11);
                if(!step || !finite(step))return accepted;
                const growth=Math.min(1,(reach+norm(w.slice(0,3))*.3+1)/Math.max(norm(step.slice(0,3)),1e-30));
                let next=null;
                for(let k=growth;k>=growth/128;k/=2) {
                    const trial=bounded(w.map((v,j)=>v+k*step[j])),r=residual(trial);
                    if(r&&norm(r.map((v,j)=>v/f.sizes[j]))<f.err*(1-1e-12)){next=trial;break;}
                }
                if(!next)return accepted;w=next;
            }
            const f=frame(w);return valid(w,f)?{w,f}:accepted;
        }
        function tangent(rows,v) {
            const normal=rowStep(rows,rows.map(row=>dot(row,v)));
            return normal?v.map((x,j)=>x-normal[j]):v.map(()=>0);
        }
        function tangentDirection(root,aim) {
            const {w,f}=root;
            const towards=dir=>tangent(f.rows,w.map((_,j)=>j<3?dir[j]:0));
            if(aim)return towards(aim);
            const dirs=[[1,0,0],[0,1,0],[0,0,1]].map(towards);
            return dirs.reduce((best,next)=>norm(next.slice(0,3))>norm(best.slice(0,3))?next:best);
        }
        function insideTrace(p) {
            return !worldBox || p.every((x,i)=>x>=worldBox.lo[i]-tol*4&&x<=worldBox.hi[i]+tol*4);
        }
        function onTracedPath(p) {
            return paths.some(path=>path.some((q,i)=>{
                if(!i)return distance(p,q)<nominalStep*.22;
                const a=path[i-1],edge=m.sub(q,a),d=dot(edge,edge);
                return distance(p,m.move(a,edge,d?clamp(dot(m.sub(p,a),edge)/d,0,1):0))<nominalStep*.22;
            }));
        }
        function traceBranch(root) {
            const first=root.w.slice(0,3),initial=tangentDirection(root),speed=norm(initial.slice(0,3));
            if(speed<1e-5)return [first];
            const forward=initial.slice(0,3).map(v=>v/speed);
            function advance(sign) {
                const path=[first];let current=root,aim=forward.map(v=>v*sign);
                for(let i=0;i<760;i++) {
                    const p=path.at(-1),direction=tangentDirection(current,aim),rate=norm(direction.slice(0,3));
                    if(rate<1e-5)break;
                    let next,delta;
                    for(let shrink=1;shrink>=1/512;shrink/=2) {
                        const step=nominalStep*shrink,trial=project(current.w.map((x,j)=>x+step*direction[j]/rate));
                        if(!trial)continue;
                        const q=trial.w.slice(0,3),d=m.sub(q,p),len=norm(d);
                        if(!insideTrace(q)||len<step*.25||len>step*1.65||dot(d,aim)<step*.2)continue;
                        next=trial;delta=d;break;
                    }
                    if(!next)break;
                    const q=next.w.slice(0,3);
                    if(path.length>8 && distance(q,first)<nominalStep*.8 && dot(delta,forward)*sign>0) {
                        path.push(first);return {path,closed:true};
                    }
                    path.push(q);current=next;aim=delta.map(v=>v/norm(delta));
                }
                return {path,closed:false};
            }
            const a=advance(1);
            return a.closed?a.path:advance(-1).path.reverse().concat(a.path.slice(1));
        }
        function occupiesArea(root) {
            const p=root.w.slice(0,3),first=tangentDirection(root),a=norm(first.slice(0,3));
            if(a<1e-3)return false;
            const dirs=[[1,0,0],[0,1,0],[0,0,1]].map(axis=>tangentDirection(root,axis));
            const orthogonal=dirs.find(d=>norm(m.cross(d.slice(0,3),first.slice(0,3)))>.15*a);
            if(!orthogonal)return false;
            const step=nominalStep*.7,dir=first.map((v,j)=>v/a+orthogonal[j]/norm(orthogonal.slice(0,3)));
            return [first,orthogonal,dir].every(t=>{
                const len=norm(t.slice(0,3));
                return [-1,1].some(sign=>{
                    const w=root.w.map((v,i)=>v+sign*step*t[i]/len),q=project(w)?.w;
                    return q&&insideTrace(q.slice(0,3))&&distance(p,q.slice(0,3))>step*.8&&distance(q.slice(0,3),w.slice(0,3))<step*.08;
                });
            });
        }
        function improve(root) {
            for(let i=0;i<25;i++) {
                const {w,f}=root,p=w.slice(0,3),d=distance(p,seed);
                const aim=w.map((v,j)=>j<3?seed[j]-v:0),step=tangent(f.rows,aim);
                if(norm(step.slice(0,3))<tol*4)break;
                let next;
                for(let k=1;k>=1/64;k/=2) {
                    const q=project(w.map((x,j)=>x+k*step[j]));
                    if(q && distance(q.w.slice(0,3),seed)<d-tol*.05){next=q;break;}
                }
                if(!next)break;root=next;
            }
            return root;
        }
        const grids=charts.map(c=>samples(c,seed,reach));
        function makeStart(p,knownIndex=-1,known=null) {
            const w=[...p];
            for(let i=0;i<charts.length;i++)if(charts[i].at) {
                const grid=grids[i], guess=charts[i].guess?.(p);
                let best=i===knownIndex?known:guess;
                if(!best && grid.length)best=grid.reduce((a,b)=>distance(a.p,p)<=distance(b.p,p)?a:b).par;
                if(!best)return null;w.push(...best);
            }
            return w;
        }
        function attempt(w) {
            if(!w)return false;
            const root=project(w);if(!root)return false;
            const p=root.w.slice(0,3);
            if(trace) {
                if(!insideTrace(p)||onTracedPath(p)||points.some(q=>distance(q,p)<nominalStep*.12))return false;
                if(occupiesArea(root)){overlap=true;return true;}
                const path=traceBranch(root);
                if(path.length>1)paths.push(path);else points.push(p);
                return paths.length>=12;
            }
            if(points.some(q=>distance(q,p)<tol*16))return false;
            let movable=false;
            for(let i=0;i<3 && !movable;i++){
                const v=w.map((_,j)=>j===i?1:0),dir=tangent(root.f.rows,v),len=norm(dir.slice(0,3));
                if(len<1e-4)continue;
                if(!all){movable=true;break;}
                const h=Math.max(1e-3,Math.min(1,reach)*.002);
                const other=project(root.w.map((x,j)=>x+h*dir[j]/len));
                movable=!!other && distance(other.w.slice(0,3),p)>h*.45;
            }
            continuous ||= movable;
            const chosen=movable?improve(root):root, point=chosen.w.slice(0,3);
            if(!points.some(q=>distance(q,point)<Math.max(tol*20,2e-6))) {points.push(point);states.push(chosen.w);}
            return !all && distance(point,seed)<tol*8;
        }
        let done=attempt(makeStart(seed));
        for(const [i,g] of grids.entries())if(!done && g.length) {
            const ranked=g.slice().sort((a,b)=>distance(a.p,seed)-distance(b.p,seed));
            const starts=local?ranked.slice(0,5):[...ranked.slice(0,6),...g.filter((_,j)=>j%Math.max(1,Math.floor(g.length/26))===0)];
            for(const s of starts){if(attempt(makeStart(s.p,i,s.par))){done=true;break;}}
        }
        if(!done && (!local || !points.length)) {
            const centers=[seed];if(!worldBox && norm(seed)>reach)centers.push([0,0,0]);
            for(const center of centers) {
                for(const r of (worldBox?[reach]:[reach,reach*4,reach*16,reach*64])) {
                    if(!worldBox && r>reach*4 && points.length)break;
                    const lo=worldBox?.lo || center.map(x=>x-r),hi=worldBox?.hi || center.map(x=>x+r);
                    const density=trace?5:4;
                    for(let i=0;i<density&&!done;i++)for(let j=0;j<density&&!done;j++)for(let k=0;k<density&&!done;k++) {
                        const p=[i,j,k].map((v,a)=>lo[a]+(hi[a]-lo[a])*v/(density-1));
                        done=attempt(makeStart(p));
                    }
                    if(done)break;
                }
                if(done)break;
            }
        }
        if(trace)return overlap?{paths:[],points:[],overlap}:{paths,points:points.filter(p=>!onTracedPath(p)),overlap};
        let best=-1;for(let i=0;i<points.length;i++)if(best<0||distance(points[i],seed)<distance(points[best],seed)-tol)best=i;
        return {points,continuous,best:points[best],parameters:best<0?[]:charts.map((c,i)=>states[best].slice(offsets[i],offsets[i]+(c.ranges?.length||0)))};
    }
    return {solve};
}
