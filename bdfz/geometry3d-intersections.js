function createSpatialIntersections(m,solids,numeric) {
    'use strict';
    const {add,sub,mul,dot,cross,norm,move,clamp,distance,world,quadratic}=m;
    const axes=[0,1,2], origin=[0,0,0];
    const finite=p=>p?.every(Number.isFinite);
    function bounds(points) {
        const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
        for(const p of points)if(finite(p))for(const i of axes){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}
        return {lo,hi};
    }
    const combine=(a,b)=>!a?b:!b?a:{lo:axes.map(i=>Math.max(a.lo[i],b.lo[i])),hi:axes.map(i=>Math.min(a.hi[i],b.hi[i]))};
    function disk(p,n,r) {return {...m.plane(p,n),radius:r};}
    function inside(f,p,tol) {
        if(f.sectorHost) {
            const s=f.sectorHost,[x,y]=m.local(s,p),r=Math.hypot(x/s.a,y/s.b),ang=m.wrap(Math.atan2(y/s.b,x/s.a));
            return r<=1+tol/Math.min(s.a,s.b) && (r<tol || ang<=s.sweep+tol || m.TAU-ang<tol);
        }
        if(f.vertices)return f.triangles.some(t=>t.every((k,j)=>{
            const edge=sub(f.vertices[t[(j+1)%3]],f.vertices[k]);
            return dot(cross(edge,sub(p,f.vertices[k])),f.n)>=-tol*norm(edge);
        }));
        if(f.radius!==undefined)return distance(p,f.p)<=f.radius+tol;
        if(f.round) {
            const h=dot(sub(p,f.round.p),f.round.n);
            return h>=-tol && h<=f.round.h+tol;
        }
        return true;
    }
    function planePatch(f,box) {
        return {f,box,flat:true,value:p=>m.signedPlane(f,p),gradient:()=>f.n,bend:()=>0,curvature:0};
    }
    function patches(s) {
        if(s.sector) {
            const w=s.u.map((u,i)=>Math.hypot(u*s.a,s.v[i]*s.b));
            return [planePatch({...m.plane(s.p,s.n,s.u),sectorHost:s},{lo:sub(s.p,w),hi:add(s.p,w)})];
        }
        if(s.kind==='plane'||s.kind==='polygon')return [planePatch(s,s.vertices?bounds(s.vertices):null)];
        if(s.faces)return s.faces.map(f=>planePatch(f,bounds(f.vertices)));
        if(s.axes) {
            const iv=s.axes.map(a=>1/(a*a)),form=v=>m.toAxes(s,v).reduce((sum,x,i)=>sum+x*x*iv[i],0);
            const width=s.frame?axes.map(i=>Math.hypot(...s.frame.map((v,j)=>v[i]*s.axes[j]))):s.axes;
            return [{f:s,width,box:{lo:sub(s.p,width),hi:add(s.p,width)},value:p=>form(sub(p,s.p))-1,
                gradient:p=>m.fromAxes(s,m.toAxes(s,sub(p,s.p)).map((x,i)=>2*x*iv[i])),bend:form,curvature:Math.max(...iv)}];
        }
        const top=move(s.p,s.axisStep||s.n,s.h),cone=s.family==='cone',k=cone?-s.r/s.h:0;
        const width=s.n.map(n=>s.r*Math.sqrt(Math.max(0,1-n*n)));
        const bottomBox={lo:sub(s.p,width),hi:add(s.p,width)},topBox=cone?{lo:top,hi:top}:{lo:sub(top,width),hi:add(top,width)};
        const box=bounds([bottomBox.lo,bottomBox.hi,topBox.lo,topBox.hi]);
        const step=s.axisStep||s.n;
        const radial=v=>move(v,step,-dot(v,s.n));
        const side={f:{round:s},box,curvature:Math.max(dot(step,step),k*k),
            bend:v=>{const r=radial(v);return dot(r,r)-(k*dot(v,s.n))**2;},
            value:p=>{const v=sub(p,s.p),r=radial(v);return dot(r,r)-(s.r+k*dot(v,s.n))**2;},
            gradient:p=>{const v=sub(p,s.p),r=radial(v);return mul(move(r,s.n,-dot(r,step)-k*(s.r+k*dot(v,s.n))),2);}};
        const out=[side,planePatch(disk(s.p,s.n,s.r),bottomBox)];
        if(!cone)out.push(planePatch(disk(top,s.n,s.r),topBox));
        return out;
    }
    function residual(patch,p) {
        const f=Math.abs(patch.value(p)),g=norm(patch.gradient(p));
        return f/Math.max(g,Math.sqrt(f*patch.curvature),1e-30);
    }
    const lineRange=l=>[l.mode==='line'?-Infinity:0,['segment','vector'].includes(l.mode)?1:Infinity];
    function intersectRanges(a,b,tol) {
        const lo=Math.max(a[0],b[0]),hi=Math.min(a[1],b[1]);
        if(lo>hi+tol)return null;
        return lo>hi?[(lo+hi)/2,(lo+hi)/2]:[lo,hi];
    }
    function edgeList(s) {
        if(s.sectorHost) {
            const c=s.sectorHost;
            return [{...c,sector:false},m.line(c.p,sub(m.pointAt(c,0),c.p),'segment'),m.line(c.p,sub(m.pointAt(c,1),c.p),'segment')];
        }
        if(s.vertices)return s.vertices.map((a,i)=>m.line(a,sub(s.vertices[(i+1)%s.vertices.length],a),'segment'));
        if(s.radius!==undefined)return [m.conic('ellipse',s.p,s,s.radius,s.radius)];
        if(s.round) {
            const c=s.round,base=m.conic('ellipse',c.p,c,c.r,c.r),top=move(c.p,c.axisStep||c.n,c.h);
            return [base,c.family==='cone'?m.point(top):{...base,p:top}];
        }
        return [];
    }
    // Intervals cut out of a line by a filled face, including disjoint intervals of a concave polygon.
    function lineIntervals(l,f,tol) {
        if(f.radius!==undefined) {
            const v=sub(l.p,f.p),roots=quadratic(dot(l.d,l.d),2*dot(v,l.d),dot(v,v)-f.radius*f.radius);
            return roots.length?[[roots[0],roots.at(-1)]]:[];
        }
        if(f.round) {
            const s=f.round,z=dot(sub(l.p,s.p),s.n),dz=dot(l.d,s.n);
            if(Math.abs(dz)<1e-13*norm(l.d))return inside(f,l.p,tol)?[[-Infinity,Infinity]]:[];
            return [[-z/dz,(s.h-z)/dz].sort((a,b)=>a-b)];
        }
        if(!f.vertices && !f.sectorHost)return [[-Infinity,Infinity]];
        const times=[],d2=dot(l.d,l.d),td=tol/Math.sqrt(d2);
        for(const edge of edgeList(f)) {
            if(edge.kind==='conic') {for(const p of m.intersections(l,edge))times.push(dot(sub(p,l.p),l.d)/d2);continue;}
            const off=sub(edge.p,l.p),den=dot(cross(l.d,edge.d),f.n);
            if(Math.abs(den)<1e-13*norm(l.d)*norm(edge.d)) {
                if(norm(cross(off,l.d))<=tol*norm(l.d))times.push(dot(off,l.d)/d2,dot(add(off,edge.d),l.d)/d2);
            } else {
                const u=dot(cross(off,l.d),f.n)/den;
                if(u>=-tol/norm(edge.d)&&u<=1+tol/norm(edge.d))times.push(dot(cross(off,edge.d),f.n)/den);
            }
        }
        times.sort((a,b)=>a-b);
        const t=times.filter((v,i)=>!i||v-times[i-1]>td), intervals=t.map(v=>[v,v]);
        for(let i=1;i<t.length;i++)if(inside(f,move(l.p,l.d,(t[i-1]+t[i])/2),tol))intervals.push([t[i-1],t[i]]);
        return intervals;
    }
    function appendInterval(out,l,range,seed,tol) {
        if(!range)return;
        const t=dot(sub(seed,l.p),l.d)/dot(l.d,l.d);
        out.points.push(move(l.p,l.d,clamp(t,...range)));
        if((range[1]-range[0])*norm(l.d)>tol)out.continuous=true;
    }
    function linePatch(l,patch,out,seed,tol) {
        // Solve near the patch instead of subtracting two large squared distances at a far-away line origin.
        const shift=patch.box?dot(sub(m.mean([patch.box.lo,patch.box.hi]),l.p),l.d)/dot(l.d,l.d):0;
        const anchor=move(l.p,l.d,shift);
        const A=patch.bend(l.d),B=dot(patch.gradient(anchor),l.d),C=patch.value(anchor),speed=norm(l.d);
        const zeroA=Math.abs(A)<=1e-14*patch.curvature*speed*speed;
        if(zeroA && Math.abs(B)<=1e-13*speed*Math.max(Number.EPSILON,norm(patch.gradient(anchor)))) {
            if(residual(patch,anchor)<=tol)for(const r of lineIntervals(l,patch.f,tol))appendInterval(out,l,intersectRanges(r,lineRange(l),tol/speed),seed,tol);
            return;
        }
        for(const t of quadratic(zeroA?0:A,B,C)) {
            const p=move(anchor,l.d,t);
            if(m.inLine(l,t+shift)&&inside(patch.f,p,tol)&&residual(patch,p)<=tol)out.points.push(p);
        }
    }
    // Rational parametrizations cover both hyperbola branches. tan(t/2) omits one ellipse point.
    function rational(s) {
        const par=s.family==='parabola',hyp=s.family==='hyperbola';
        return {d:par?[1,0,0]:[1,0,hyp?-1:1],x:par?[0,0,1/(4*s.a)]:[s.a,0,hyp?s.a:-s.a],
            y:par?[0,1,0]:[0,2*s.b,0]};
    }
    const polynomial=(a,t)=>a.reduceRight((s,v)=>s*t+v,0);
    const derivative=a=>a.slice(1).map((v,i)=>v*(i+1));
    function product(a,b) {
        const out=Array(a.length+b.length-1).fill(0);
        a.forEach((v,i)=>b.forEach((w,j)=>out[i+j]+=v*w));return out;
    }
    function rationalPoints(s,r,roots) {
        const ps=[];
        for(const t of roots) {
            const d=polynomial(r.d,t);if(Math.abs(d)>1e-13)ps.push(world(s,polynomial(r.x,t)/d,polynomial(r.y,t)/d));
        }
        if(s.family!=='parabola')ps.push(world(s,-s.a,0));
        return ps.filter(p=>finite(p)&&m.onConic(s,p));
    }
    function nearestOnCurve(s,seed) {
        if(s.kind==='point')return [s.p];
        if(s.kind==='line')return [move(s.p,s.d,clamp(dot(sub(seed,s.p),s.d)/dot(s.d,s.d),...lineRange(s)))];
        const r=rational(s), [x,y]=m.local(s,seed),xx=r.x.map((n,i)=>n-x*r.d[i]),yy=r.y.map((n,i)=>n-y*r.d[i]);
        const y2=product(yy,yy),num=product(xx,xx).map((v,i)=>v+y2[i]);
        const a=product(derivative(num),r.d),b=product(num,derivative(r.d));
        const stationary=m.realRoots(a.map((v,i)=>v-2*b[i]));
        const ps=rationalPoints(s,r,[0,...stationary]);
        if(s.sweep!==undefined)ps.push(m.pointAt(s,1));
        return ps;
    }
    function curveInterval(s,patch,points,tol) {
        const ranges=new Map();
        for(const p of points) {
            const [x,y]=m.local(s,p),branch=s.family==='hyperbola'&&x<0?-1:1;
            const t=s.family==='parabola'?y:s.family==='hyperbola'?Math.asinh(y/s.b):
                m.wrap(Math.atan2(y/s.b,x/s.a))/(s.sweep??m.TAU);
            if(!ranges.has(branch))ranges.set(branch,[]);
            ranges.get(branch).push(t);
        }
        for(const [branch,values] of ranges) {
            const ts=values.sort((a,b)=>a-b);
            if(s.family==='ellipse' && s.sweep===undefined)ts.push(ts[0]+1);
            const probes=ts.flatMap(t=>[t-.001,t+.001]);
            for(let i=1;i<ts.length;i++)if(ts[i]-ts[i-1]>1e-9)probes.push((ts[i-1]+ts[i])/2);
            for(const t of probes) {
                if(s.sweep!==undefined && (t<0 || t>1))continue;
                const p=m.pointAt(s,t,branch);
                if(finite(p)&&inside(patch.f,p,tol*.001)&&residual(patch,p)<=tol)return true;
            }
        }
        return false;
    }
    function conicPatch(s,patch,out,seed,tol) {
        const r=rational(s),grad=patch.gradient(s.p),xx=patch.bend(s.u),yy=patch.bend(s.v);
        const coeff=Array(5).fill(0),amp=Array(5).fill(0);
        for(const [left,right,k] of [[r.d,r.d,patch.value(s.p)],[r.x,r.d,dot(grad,s.u)],[r.y,r.d,dot(grad,s.v)],
            [r.x,r.x,xx],[r.y,r.y,yy],[r.x,r.y,patch.bend(add(s.u,s.v))-xx-yy]]) {
            product(left,right).forEach((v,i)=>{coeff[i]+=k*v;amp[i]+=Math.abs(k*v);});
        }
        const whole=coeff.every((v,i)=>Math.abs(v)<=1e-12*Math.max(1,amp[i]));
        let ps=whole?nearestOnCurve(s,seed):rationalPoints(s,r,m.realRoots(coeff));
        if(whole) {
            for(const edge of edgeList(patch.f)) {
                if(edge.kind==='point'){if(m.onConic(s,edge.p))ps.push(edge.p);}
                else {try{ps.push(...m.intersections(s,edge));}catch{/* The two boundary curves coincide. */}}
            }
        }
        ps=ps.filter(p=>inside(patch.f,p,tol)&&residual(patch,p)<=tol);
        if(whole&&ps.length&&curveInterval(s,patch,ps,tol))out.continuous=true;
        out.points.push(...ps);
    }
    function closestPlanePair(a,b,out,seed,tol) {
        const f=a.f,g=b.f;
        if(norm(cross(f.n,g.n))>m.EPS) {
            const l=m.planeLine(f,g);
            for(const u of lineIntervals(l,f,tol))for(const v of lineIntervals(l,g,tol))appendInterval(out,l,intersectRanges(u,v,tol),seed,tol);
            return;
        }
        if(Math.abs(m.signedPlane(f,g.p))>tol)return;
        const candidates=[move(seed,f.n,-m.signedPlane(f,seed))];
        const left=edgeList(f),right=edgeList(g);
        for(const edge of [...left,...right])candidates.push(...nearestOnCurve(edge,seed));
        for(const x of left)for(const y of right){try{candidates.push(...m.intersections(x,y));}catch{}}
        const ps=candidates.filter(p=>inside(f,p,tol)&&inside(g,p,tol));
        out.points.push(...ps);
        if(ps.length && (!left.length || !right.length || m.unique(ps).length>1))out.continuous=true;
    }
    // Refine a seed onto both implicit surfaces with the minimum-norm Newton step.
    // Damping and residual checks prevent nearby disjoint surfaces from being accepted.
    function refine(a,b,start,scale,tol) {
        let p=start;
        for(let i=0;i<55;i++) {
            const ga=a.gradient(p),gb=b.gradient(p),la=norm(ga),lb=norm(gb);
            const old=Math.hypot(residual(a,p),residual(b,p));
            if(old<=tol*.18)return p;
            if(la<1e-18||lb<1e-18)return null;
            const u=mul(ga,1/la),v=mul(gb,1/lb),c=clamp(dot(u,v),-1,1),d=Math.max(1e-12,1-c*c);
            const fa=a.value(p)/la,fb=b.value(p)/lb;
            let delta=add(mul(u,(-fa+c*fb)/d),mul(v,(-fb+c*fa)/d));
            const length=norm(delta);if(length>scale)delta=mul(delta,scale/length);
            let next=null;
            for(let step=1;step>=1/128;step/=2) {
                const q=add(p,mul(delta,step));
                if(finite(q)&&Math.hypot(residual(a,q),residual(b,q))<old){next=q;break;}
            }
            if(!next)return null;p=next;
        }
        return Math.max(residual(a,p),residual(b,p))<=tol*.5?p:null;
    }
    function approach(a,b,p,seed,scale,tol) {
        for(let i=0;i<30;i++) {
            const tangent=cross(a.gradient(p),b.gradient(p)),len=norm(tangent);
            if(len<1e-14)return p;
            const dir=mul(tangent,1/len),step=clamp(dot(sub(seed,p),dir),-scale*.4,scale*.4);
            if(Math.abs(step)<tol)return p;
            const old=distance(p,seed);let improved=false;
            for(let r=1;r>=1/64;r/=2) {
                const q=refine(a,b,move(p,dir,step*r),scale,tol);
                if(q && inside(a.f,q,tol)&&inside(b.f,q,tol)&&distance(q,seed)<old-tol*.01){p=q;improved=true;break;}
            }
            if(!improved)break;
        }
        return p;
    }
    function numericPair(a,b,box,out,seed,tol) {
        const span=sub(box.hi,box.lo),scale=Math.max(norm(span),tol*32);
        for(const [side,other] of [[a,b],[b,a]]) {
            if(!side.width)continue;
            for(const i of axes) {
                const width=side.width[i],eps=1e-12*Math.max(1,width);
                if(span[i]>eps)continue;
                const h=(box.hi[i]+box.lo[i])/2-side.f.p[i];
                if(Math.abs(Math.abs(h)-width)>eps)continue;
                const direction=axes.map(j=>Number(i===j)), s=side.f;
                const support=m.fromAxes(s,m.toAxes(s,direction).map((v,j)=>v*s.axes[j]**2/width));
                const p=move(s.p,support,Math.sign(h));
                if(residual(other,p)<=tol&&inside(other.f,p,tol))out.points.push(p);
                return;
            }
        }
        const starts=[seed,axes.map(i=>clamp(seed[i],box.lo[i],box.hi[i])),m.mean([box.lo,box.hi])];
        for(let x=0;x<5;x++)for(let y=0;y<5;y++)for(let z=0;z<5;z++)
            starts.push([x,y,z].map((j,i)=>box.lo[i]+span[i]*j/4));
        const initial=[];
        for(const start of starts) {
            const root=refine(a,b,start,scale,tol);
            if(!root || !inside(a.f,root,tol)||!inside(b.f,root,tol) || initial.some(p=>distance(p,root)<Math.max(tol*4,scale*.0003)))continue;
            initial.push(root);
        }
        for(const p of initial) {
            const q=approach(a,b,p,seed,scale,tol);
            if(finite(q)&&residual(a,q)<=tol&&residual(b,q)<=tol) {
                out.points.push(q);
                const ga=a.gradient(q),gb=b.gradient(q);
                if(norm(cross(ga,gb))>1e-5*norm(ga)*norm(gb))out.continuous=true;
            }
        }
        // A nearest point may be on an end cap or face edge where a smooth-patch minimum is infeasible.
        for(const [source,other] of [[a,b],[b,a]])for(const edge of edgeList(source.f)) {
            if(edge.kind==='line')linePatch(edge,other,out,seed,tol);
            else if(edge.kind==='conic')conicPatch(edge,other,out,seed,tol);
            else if(residual(other,edge.p)<=tol && inside(other.f,edge.p,tol))out.points.push(edge.p);
        }
    }
    function parallelCylinders(a,b,out,seed,tol) {
        const offset=sub(b.p,a.p),radial=move(offset,a.n,-dot(offset,a.n)),d=norm(radial);
        if(d>a.r+b.r+tol || d<Math.abs(a.r-b.r)-tol)return;
        let origins;
        if(d<=tol) {
            const gap=sub(seed,a.p),v=move(gap,a.n,-dot(gap,a.n));
            origins=[move(a.p,norm(v)>tol?mul(v,1/norm(v)):a.u,a.r)];
        } else {
            const u=mul(radial,1/d),x=(d*d+(a.r-b.r)*(a.r+b.r))/(2*d),h=Math.sqrt(Math.max(0,a.r*a.r-x*x));
            const foot=move(a.p,u,x),v=cross(a.n,u);
            origins=h<tol?[foot]:[move(foot,v,h),move(foot,v,-h)];
        }
        for(const p of origins) {
            const l=m.line(p,a.n),pair=intersectRanges([0,a.h],lineIntervals(l,{round:b},tol)[0],tol);
            appendInterval(out,l,pair,seed,tol);
            if(pair && d<=tol)out.continuous=true;
        }
    }
    const patchKind=s=>s.sector || ['solid','polygon','plane'].includes(s.kind);
    function charts(s) {
        if(s.kind==='math')return [s.chart];
        if(patchKind(s))return patches(s).map(k=>({eq:p=>[k.value(p)],box:k.box,valid:(p,q,t)=>inside(k.f,p,t)}));
        if(s.kind==='section')return s.paths.flatMap((path,i)=>s.curveAngles?.[i]?[{ranges:[[0,1]],at:q=>solids.sectionArc(s,i,q[0])}]:path.length===1?charts(m.point(path[0])):
            path.slice(1).flatMap((p,i)=>m.near(p,path[i])?[]:charts(m.line(path[i],sub(p,path[i]),'segment'))));
        if(s.kind==='point')return [{eq:p=>sub(p,s.p),box:{lo:s.p,hi:s.p}}];
        if(s.kind==='line') {
            const basis=m.basis(s.d),range=lineRange(s);
            return [{eq:p=>{const d=sub(p,s.p);return [dot(d,basis.u),dot(d,basis.v)];},
                valid:p=>m.inLine(s,dot(sub(p,s.p),s.d)/dot(s.d,s.d)),
                box:range.every(Number.isFinite)?bounds(range.map(t=>move(s.p,s.d,t))):null}];
        }
        return [{eq:p=>{
            const [x,y,z]=m.local(s,p);
            return [z,s.family==='parabola'?y*y-4*s.a*x:(x/s.a)**2+(s.family==='hyperbola'?-1:1)*(y/s.b)**2-1];
        },valid:p=>m.onConic(s,p)}];
    }
    function pair(a,b,out,seed,tol) {
        if(a.kind==='math'||b.kind==='math') {
            const left=charts(a),right=charts(b);
            for(const u of left)for(const v of right) {
                const box=combine(u.box,v.box);
                if(box&&axes.some(i=>box.lo[i]>box.hi[i]+tol))continue;
                const found=numeric.solve([u,v],seed,box,{all:out.enumerate});
                out.points.push(...found.points);out.continuous ||=found.continuous;
            }
            return;
        }
        if(a.kind==='section' || b.kind==='section') {
            if(a.kind!=='section')[a,b]=[b,a];
            for(const [index,path] of a.paths.entries()) {
                if(a.curveAngles?.[index]) {
                    pair({kind:'math',chart:{ranges:[[0,1]],at:q=>solids.sectionArc(a,index,q[0])}},b,out,seed,tol);
                    continue;
                }
                for(let i=1;i<path.length;i++)if(!m.near(path[i-1],path[i]))pair(m.line(path[i-1],sub(path[i],path[i-1]),'segment'),b,out,seed,tol);
                if(path.length===1)pair(m.point(path[0]),b,out,seed,tol);
            }
            return;
        }
        if(a.kind==='point'||b.kind==='point') {
            if(a.kind!=='point')[a,b]=[b,a];
            const p=a.p;
            if(patchKind(b)?patches(b).some(k=>residual(k,p)<=tol&&inside(k.f,p,tol)):
                b.kind==='conic'?m.onConic(b,p):distance(p,nearestOnCurve(b,p)[0])<=tol)out.points.push(p);
            return;
        }
        if(!patchKind(a)&&!patchKind(b)) {out.points.push(...m.intersections(a,b));return;}
        if(!patchKind(b))[a,b]=[b,a];
        if(a.kind==='line'||a.kind==='conic') {
            for(const k of patches(b)) {
                if(a.kind==='line')linePatch(a,k,out,seed,tol);else conicPatch(a,k,out,seed,tol);
            }
            return;
        }
        const sameAxes=a.axes&&b.axes&&a.axes.every((v,i)=>v===b.axes[i]) &&
            (!a.frame&&!b.frame || a.frame&&b.frame&&a.frame.every((v,i)=>Math.abs(dot(v,b.frame[i]))>1-1e-14));
        if(a.family==='sphere'&&b.family==='sphere' || sameAxes) {
            let cut;
            if(a.family==='sphere' && b.family==='sphere')cut=solids.cut(a,b);
            else {
                const normal=m.fromAxes(a,m.toAxes(a,sub(b.p,a.p)).map((v,i)=>v/a.axes[i]**2)),length=norm(normal);
                m.require(length>0,'两椭球面重合，不能确定独立的交线');
                cut=solids.cut(a,m.plane(m.mean([a.p,b.p]),mul(normal,1/length)));
            }
            out.points.push(...nearestOnCurve(cut,seed));out.continuous ||= cut.kind!=='point';return;
        }
        const left=patches(a),right=patches(b);
        for(const l of left)for(const r of right) {
            const box=combine(l.box,r.box);
            if(box && axes.some(i=>box.lo[i]>box.hi[i]+tol))continue;
            if(l.flat&&r.flat){closestPlanePair(l,r,out,seed,tol);continue;}
            if(l.f.round?.family==='cylinder' && r.f.round?.family==='cylinder' && !a.axisStep && !b.axisStep && norm(cross(a.n,b.n))<1e-12) {
                parallelCylinders(a,b,out,seed,tol);continue;
            }
            const flat=l.flat?l:r.flat?r:null,other=flat===l?b:a;
            if(flat) {
                let cut;
                try {cut=solids.cut(m.plane(flat.f.p,flat.f.n),other);}
                catch {if(other.axes)continue;}
                if(cut?.kind==='point') {if(inside(flat.f,cut.p,tol))out.points.push(cut.p);continue;}
                if(cut?.kind==='conic') {conicPatch(cut,flat,out,seed,tol);continue;}
            }
            if(box)numericPair(l,r,box,out,seed,tol);
        }
    }
    function onObject(s,tol) {
        if(s.kind==='math')return s.chart.at?()=>true:p=>s.chart.eq(p).every(v=>Number.isFinite(v)&&Math.abs(v)<=2.1e-5);
        if(patchKind(s)) {
            const parts=patches(s);
            return p=>parts.some(k=>residual(k,p)<=tol && inside(k.f,p,tol));
        }
        if(s.kind==='conic')return p=>m.onConic(s,p);
        if(s.kind==='line')return p=>distance(p,nearestOnCurve(s,p)[0])<=tol;
        if(s.kind==='point')return p=>distance(p,s.p)<=tol;
        return p=>s.paths.some((ps,index)=>{
            const angles=s.curveAngles?.[index];
            if(angles) {
                const [x,y]=m.local(s.roundSource,p),theta=m.wrap(Math.atan2(y,x));
                return [theta,theta+m.TAU,theta-m.TAU].some(t=>{
                    const f=(t-angles[0])/(angles[1]-angles[0]);
                    return f>=-1e-7 && f<=1+1e-7 && distance(p,solids.sectionArc(s,index,clamp(f,0,1)))<=tol;
                }) || distance(p,ps[0])<=tol || distance(p,ps.at(-1))<=tol;
            }
            return ps.some((a,i)=>{
            if(!i)return distance(a,p)<=tol;
            const v=sub(ps[i-1],a),d=dot(v,v);
            return distance(p,move(a,v,d?clamp(dot(sub(p,a),v)/d,0,1):0))<=tol;
            });
        });
    }
    function solutions(a,b,seed=origin,enumerate=true) {
        const out={points:[],continuous:false,enumerate};
        function feature(s) {
            if(s.axes)return Math.min(...s.axes);
            if(s.h)return Math.min(s.r,s.h);
            if(s.a)return Math.min(s.a,s.b);
            if(s.vertices){const box=bounds(s.vertices);return norm(sub(box.hi,box.lo));}
            return Infinity;
        }
        const size=Math.min(feature(a),feature(b));
        const coordinate=Math.max(1,...(a.p||origin).map(Math.abs),...(b.p||origin).map(Math.abs));
        const tol=2e-8*Math.max(1,Number.isFinite(size)?size:1)+32*Number.EPSILON*coordinate;
        pair(a,b,out,seed,tol);
        const l=a.kind==='line'?a:b.kind==='line'?b:null;
        const order=(p,q)=>{
            if(l)return dot(sub(p,q),l.d);
            for(const i of axes)if(Math.abs(p[i]-q[i])>tol)return p[i]-q[i];
            return 0;
        };
        const first=onObject(a,tol),second=onObject(b,tol);
        const unique=[];
        for(const p of out.points)if(finite(p) && first(p) && second(p) && !unique.some(q=>distance(p,q)<=tol*2))unique.push(p);
        out.points=unique.sort(order);
        return out;
    }
    function choose(a,b,seed=origin,index) {
        const out=solutions(a,b,seed,index!==undefined);
        m.require(out.points.length,'未找到同时位于两个对象上的交点');
        if(index!==undefined) {
            m.require(!out.continuous,'交集含有连续部分，请使用起始 XYZ 选点');
            const i=index===-1?out.points.length-1:index-1;
            m.require(Number.isSafeInteger(i)&&i>=0&&i<out.points.length,'此交点分支不存在');
            return out.points[i];
        }
        return out.points.reduce((best,p)=>distance(p,seed)<distance(best,seed)-1e-10?p:best);
    }
    function planarPaths(a,b,tol) {
        const sameDirection=norm(cross(a.n,b.n))<=m.EPS;
        if(!sameDirection) {
            const axis=m.planeLine(a,b),overlap=[];
            for(const u of lineIntervals(axis,a,tol))for(const v of lineIntervals(axis,b,tol)) {
                const range=intersectRanges(u,v,tol);
                if(range?.every(Number.isFinite))overlap.push(range);
            }
            overlap.sort((x,y)=>x[0]-y[0]);
            const joined=[];
            for(const range of overlap) {
                const last=joined.at(-1);
                if(last&&range[0]<=last[1]+tol)last[1]=Math.max(last[1],range[1]);
                else joined.push(range);
            }
            return joined.map(range=>range.map(t=>move(axis.p,axis.d,t)));
        }
        if(Math.abs(m.signedPlane(a,b.p))>tol)return [];
        const out=[];
        for(const [f,g] of [[a,b],[b,a]])for(const edge of edgeList(f)) {
            if(edge.kind==='line') {
                for(const t of lineIntervals(edge,g,tol)) {
                    const range=intersectRanges(t,[0,1],tol/norm(edge.d));
                    if(range)out.push(range.map(s=>move(edge.p,edge.d,s)));
                }
            } else {
                const points=[0,1];
                for(const cut of edgeList(g)) {
                    try {
                        for(const p of m.intersections(edge,cut)) {
                            const [x,y]=m.local(edge,p),angle=m.wrap(Math.atan2(y/edge.b,x/edge.a));
                            points.push(clamp(angle/(edge.sweep??m.TAU),0,1));
                        }
                    } catch { /* the two arcs share the same boundary */ }
                }
                points.sort((x,y)=>x-y);
                for(let i=1;i<points.length;i++) {
                    const x=points[i-1],y=points[i],mid=m.pointAt(edge,(x+y)/2);
                    if(y-x<1e-9 || !inside(g,mid,tol))continue;
                    const count=Math.max(2,Math.ceil((y-x)*96));
                    out.push(Array.from({length:count+1},(_,j)=>m.pointAt(edge,x+(y-x)*j/count)));
                }
            }
        }
        return out;
    }
    function surfaceCharts(s) {
        if(s.kind==='math') {
            m.require(s.role==='MS'||s.role==='Q3','请选择三维曲面');
            const c={...s.chart};
            if(s.ranges) {
                const [[u,v],[a,b]]=s.ranges,pts=[];
                for(let i=0;i<=10;i++)for(let j=0;j<=10;j++)pts.push(s.at([u+(v-u)*i/10,a+(b-a)*j/10]));
                const box=bounds(pts);
                if(finite(box.lo)&&finite(box.hi)) {
                    const pad=Math.max(1e-3,distance(box.lo,box.hi)*.08);
                    c.box={lo:box.lo.map(x=>x-pad),hi:box.hi.map(x=>x+pad)};
                }
            }
            return [c];
        }
        m.require(patchKind(s),'请选择平面、多边形、扇形、立体或数学曲面');
        return patches(s).map(p=>({eq:x=>[p.value(x)],normal:x=>p.gradient(x),box:p.box,valid:(x,params,tol)=>inside(p.f,x,tol),flat:p.flat&&p.f}));
    }
    function curve(a,b,seed=origin) {
        if(a.kind==='plane' && ['plane','solid'].includes(b.kind) || b.kind==='plane' && a.kind==='solid' ||
            a.family==='sphere'&&b.family==='sphere')return solids.cut(a,b);
        const left=surfaceCharts(a),right=surfaceCharts(b),paths=[],tol=2e-7;
        let overlap=false;
        const window={lo:seed.map(x=>x-9),hi:seed.map(x=>x+9)};
        for(const u of left)for(const v of right) {
            if(u.flat&&v.flat) {paths.push(...planarPaths(u.flat,v.flat,tol));continue;}
            const box=combine(u.box,v.box)||window;
            if(axes.some(i=>box.lo[i]>box.hi[i]+tol))continue;
            const found=numeric.solve([u,v],seed,box,{trace:true});
            paths.push(...found.paths,...found.points.map(p=>[p]));
            overlap ||= found.overlap;
        }
        const kept=[];
        for(const raw of paths) {
            const ps=raw.filter((p,i)=>finite(p)&&(!i||distance(p,raw[i-1])>tol));
            if(!ps.length)continue;
            if(kept.some(other=>ps.length===other.length&&
                (ps.every((p,i)=>distance(p,other[i])<tol)||ps.every((p,i)=>distance(p,other[ps.length-1-i])<tol))))continue;
            kept.push(ps);
        }
        m.require(kept.length,overlap?'两个曲面有重叠区域，不能确定单一相交曲线':'在当前求解范围内未找到有效的相交曲线');
        const parts=kept.filter(ps=>ps.length>1);
        if(!parts.length && kept.length===1)return m.point(kept[0][0]);
        if(parts.length===1 && kept.length===1 && parts[0].length===2)return m.line(parts[0][0],sub(parts[0][1],parts[0][0]),'segment');
        return {kind:'section',paths:kept};
    }
    function surfaceGradient(chart,p,par) {
        let n;
        if(chart.normal)n=chart.normal(p);
        else if(chart.at) {
            const derivatives=par.map((t,i)=>{
                const h=1e-5*Math.max(1,Math.abs(t)),[lo,hi]=chart.ranges[i];
                const left=par.slice(),right=par.slice();
                left[i]=Math.max(lo,t-h);right[i]=Math.min(hi,t+h);
                return mul(sub(chart.at(right),chart.at(left)),1/(right[i]-left[i]));
            });
            n=cross(derivatives[0],derivatives[1]);
        } else {
            n=axes.map(i=>{
                const h=1e-5*Math.max(1,Math.abs(p[i])),a=p.slice(),b=p.slice();
                a[i]-=h;b[i]+=h;
                return (chart.eq(b)[0]-chart.eq(a)[0])/(2*h);
            });
        }
        return n;
    }
    function normalAt(chart,p,par) {
        const gradient=surfaceGradient(chart,p,par),length=norm(gradient);
        return Number.isFinite(length)&&length>0?mul(gradient,1/length):null;
    }
    function smoothAt(chart,p,par,n) {
        if(chart.normal)return true;
        const q=chart.at?par:p, f=chart.at||chart.eq, center=f(q);
        for(let i=0;i<q.length;i++) {
            const h=2e-6*Math.max(1,Math.abs(q[i])),lo=q.slice(),hi=q.slice();
            lo[i]-=h;hi[i]+=h;
            if(chart.ranges && (lo[i]<chart.ranges[i][0]||hi[i]>chart.ranges[i][1]))continue;
            const left=sub(center,f(lo)),right=sub(f(hi),center);
            // At a crease the two one-sided derivatives disagree in the normal direction.
            const kink=sub(right,left);
            const deviation=chart.at?Math.abs(dot(kink,n)):norm(kink);
            const scale=chart.at?Math.max(norm(left),norm(right)):h*norm(surfaceGradient(chart,p,par));
            if(!Number.isFinite(deviation)||deviation>0.015*scale+64*Number.EPSILON*norm(center))return false;
        }
        return true;
    }
    function contact(charts,through,seed) {
        const constraints=charts.map(c=>({...c,
            ...(c.eq?{eq:p=>{
                const slope=norm(surfaceGradient(c,p,[]));
                return slope>0?c.eq(p).map(v=>v/slope):[NaN];
            }}:{}),
            contact:(p,par)=>{
            const n=normalAt(c,p,par);
            return n?dot(n,sub(through,p)):NaN;
        }}));
        const found=numeric.solve(constraints,seed,null,{local:true});
        if(!found.best)return null;
        const p=found.best,ns=charts.map((c,i)=>normalAt(c,p,found.parameters[i]));
        if(ns.some((n,i)=>!n || !smoothAt(charts[i],p,found.parameters[i],n) || Math.abs(dot(n,sub(through,p)))>2e-6*(1+distance(p,through))))return null;
        return {p,ns};
    }
    function tangentPlane(surface,through,seed) {
        if(surface.axes) {
            const delta=sub(through,surface.p),local=m.toAxes(surface,delta);
            const squared=local.reduce((v,x,i)=>v+(x/surface.axes[i])**2,0);
            m.require(squared>=1-1e-11,'内部点没有实切面');
            const normal=v=>{
                const n=m.fromAxes(surface,m.toAxes(surface,v).map((x,i)=>x/surface.axes[i]**2));
                return mul(n,1/norm(n));
            };
            let touch=through;
            if(squared>1+1e-11) {
                const polar=m.plane(move(surface.p,delta,1/squared),normal(delta));
                const section=solids.cut(surface,polar);
                touch=nearestOnCurve(section,seed).reduce((a,b)=>distance(a,seed)<=distance(b,seed)?a:b);
            }
            return {...m.plane(touch,normal(sub(touch,surface.p))),contactPoint:touch};
        }
        const found=contact(surfaceCharts(surface),through,seed);
        m.require(found,'未找到经过该点的正则切平面');
        return {...m.plane(found.p,found.ns[0]),contactPoint:found.p};
    }
    function tangentLine(curve,through,seed,lookup) {
        m.require(curve.intersectionLocus && curve.kind!=='point','请选择具有切线的相交曲线');
        if(curve.kind==='line') {
            m.require(norm(cross(sub(through,curve.p),m.unit(curve.d)))<1e-7,'经过点须位于交线的延长线上');
            return m.line(through,curve.d);
        }
        if(curve.kind==='conic') {
            const candidates=[1,-1].map(branch=>m.tangent(curve,through,branch));
            const score=l=>Math.min(...m.intersections(l,curve).map(p=>distance(p,seed)));
            return candidates.reduce((a,b)=>score(a)<=score(b)?a:b);
        }
        const [a,b]=curve.intersectionSources.map(lookup);
        let best;
        function consider(p,dir) {
            const score=distance(p,seed);
            if(!best||score<best.score)best={score,p,dir};
        }
        for(const u of surfaceCharts(a))for(const v of surfaceCharts(b)) {
            if(u.flat && v.flat) {
                if(norm(cross(u.flat.n,v.flat.n))>=m.EPS) {
                    const edge=m.planeLine(u.flat,v.flat);
                    if(norm(cross(sub(through,edge.p),m.unit(edge.d)))>1e-7)continue;
                    const t=dot(sub(seed,edge.p),edge.d)/dot(edge.d,edge.d);
                    for(const left of lineIntervals(edge,u.flat,1e-8))for(const right of lineIntervals(edge,v.flat,1e-8)) {
                        const range=intersectRanges(left,right,1e-9);
                        if(range&&range[1]-range[0]>1e-9)consider(move(edge.p,edge.d,clamp(t,...range)),edge.d);
                    }
                    continue;
                }
                if(Math.abs(m.signedPlane(u.flat,v.flat.p))>m.EPS)continue;
                // Coplanar intersections are bounded by the surviving edges of either face.
                for(const [host,other] of [[u.flat,v.flat],[v.flat,u.flat]])for(const edge of edgeList(host)) {
                    if(edge.kind==='line') {
                        if(norm(cross(sub(through,edge.p),m.unit(edge.d)))>1e-7)continue;
                        for(const span of lineIntervals(edge,other,1e-8)) {
                            const range=intersectRanges(span,[0,1],1e-9);
                            if(!range||range[1]-range[0]<1e-9)continue;
                            const t=clamp(dot(sub(seed,edge.p),edge.d)/dot(edge.d,edge.d),...range);
                            consider(move(edge.p,edge.d,t),edge.d);
                        }
                    } else if(edge.kind==='conic') {
                        for(const branch of [1,-1]) {
                            try {
                                const l=m.tangent(edge,through,branch);
                                for(const p of m.intersections(l,edge))if(inside(other,p,1e-7))consider(p,l.d);
                            } catch { /* No real contact on this arc. */ }
                        }
                    }
                }
                continue;
            }
            const found=contact([u,v],through,seed);
            if(!found)continue;
            const dir=cross(...found.ns);
            if(norm(dir)>=1e-7)consider(found.p,dir);
        }
        m.require(best,'未找到经过该点的正则交线切线');
        return {...m.line(best.p,best.dir),contactPoint:best.p};
    }
    return {solutions,choose,curve,tangentLine,tangentPlane};
}
