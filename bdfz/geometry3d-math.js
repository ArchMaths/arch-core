function createSpatialMath() {
    'use strict';
    const EPS = 1e-8, TAU = 2*Math.PI;
    const add = (a,b) => a.map((v,i) => v+b[i]);
    const sub = (a,b) => a.map((v,i) => v-b[i]);
    const mul = (a,k) => a.map(v => v*k);
    const dot = (a,b) => a.reduce((s,v,i) => s+v*b[i],0);
    const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const norm = a => Math.hypot(...a);
    const distance = (a,b) => norm(sub(a,b));
    const near = (a,b) => distance(a,b) <= EPS*(1+Math.max(norm(a),norm(b))*1e-5);
    const require = (ok,message) => { if (!ok) throw new Error(message); };
    const unit = a => { const n=norm(a); require(n>EPS && Number.isFinite(n),'方向为零或定义点重合'); return mul(a,1/n); };
    const move = (p,d,t) => add(p,mul(d,t));
    const mean = points => mul(points.reduce(add,[0,0,0]),1/points.length);
    const clamp = (t,a,b) => Math.min(b,Math.max(a,t));
    const positive = (v,label='半径') => {require(Number.isFinite(v) && v>EPS,label+'必须大于零'); return v;};
    const wrap = a => ((a%TAU)+TAU)%TAU;
    const degrees = a => a*180/Math.PI;
    function basis(normal,preferred) {
        const n=unit(normal);
        const ref=preferred || (Math.abs(n[0])<0.85 ? [1,0,0] : [0,1,0]);
        const u=unit(move(ref,n,-dot(ref,n)));
        return {u,v:cross(n,u),n};
    }
    const point = p => ({kind:'point',p});
    function line(p,d,mode='line') {
        unit(d);
        return {kind:'line',p,d,mode};
    }
    function plane(p,normal,preferred) { return {kind:'plane',p,...basis(normal,preferred)}; }
    function local(frame,p) {
        const v=sub(p,frame.p);
        return [dot(v,frame.u),dot(v,frame.v),dot(v,frame.n)];
    }
    const world = (frame,x,y) => move(move(frame.p,frame.u,x),frame.v,y);
    const toAxes=(s,v)=>s.frame?s.frame.map(axis=>dot(v,axis)):v;
    const fromAxes=(s,v)=>s.frame?s.frame.reduce((sum,axis,i)=>move(sum,axis,v[i]),[0,0,0]):v;
    function conic(family,p,axes,a,b,extra={}) {
        positive(a,'尺寸'); positive(b,'尺寸');
        return {kind:'conic',family,p,u:axes.u,v:axes.v,n:axes.n,a,b,...extra};
    }
    function circum(a,b,c) {
        const ab=sub(b,a), ac=sub(c,a), normal=cross(ab,ac), den=2*dot(normal,normal);
        require(norm(normal)>EPS*norm(ab)*norm(ac) && den>0,'三点重合或共线');
        const center=add(a,mul(add(mul(cross(ac,normal),dot(ab,ab)),mul(cross(normal,ab),dot(ac,ac))),1/den));
        const r=distance(a,center);
        return conic('ellipse',center,basis(normal,sub(a,center)),r,r);
    }
    function pointAt(s,t,branch=1) {
        if (s.kind==='line') {
            require(inLine(s,t),'参数超出线段或射线范围');
            return move(s.p,s.d,t);
        }
        if(s.family==='hyperbola') {
            require(branch===1 || branch===-1,'双曲线分支须为 1 或 -1');
            return world(s,s.a*branch*Math.cosh(t),s.b*Math.sinh(t));
        }
        if(s.family==='parabola') return world(s,t*t/(4*s.a),t);
        if(s.sweep!==undefined) require(t>=-EPS && t<=1+EPS,'圆弧参数须在 0 到 1 之间');
        const angle=t*(s.sweep ?? TAU);
        return world(s,s.a*Math.cos(angle),s.b*Math.sin(angle));
    }
    function inLine(s,t) {
        if(s.mode==='ray') return t>=-EPS;
        return !['segment','vector'].includes(s.mode) || (t>=-EPS && t<=1+EPS);
    }
    const signedPlane = (s,p) => dot(sub(p,s.p),s.n);
    function planeLine(a,b) {
        const d=cross(a.n,b.n), den=dot(d,d);
        require(den>EPS*EPS,'两平面平行或重合，没有唯一交线');
        const offset=dot(b.n,sub(b.p,a.p));
        return line(move(a.p,cross(d,a.n),offset/den),unit(d));
    }
    function unique(points) { return points.filter((p,i) => p.every(Number.isFinite) && !points.slice(0,i).some(q=>near(p,q))); }
    function quadratic(a,b,c) {
        const m=Math.max(Math.abs(a),Math.abs(b),Math.abs(c));
        if(!m) return [];
        a/=m; b/=m; c/=m;
        if(Math.abs(a)<1e-14) return Math.abs(b)<1e-14 ? [] : [-c/b];
        const disc=b*b-4*a*c, tol=1e-12*(b*b+Math.abs(4*a*c)+1e-16);
        if(disc < -tol) return [];
        if(Math.abs(disc)<=tol) return [-b/(2*a)];
        const q=-0.5*(b+(b>=0 ? 1 : -1)*Math.sqrt(disc));
        return [q/a,c/q].sort((x,y)=>x-y);
    }
    function coefficients(s) {
        if(s.family==='parabola') return [0,1,0,-4*s.a,0,0];
        return [1/(s.a*s.a),(s.family==='hyperbola'?-1:1)/(s.b*s.b),0,0,0,-1];
    }
    function conicValue(s,x,y) {
        const [a,b,,d,,f]=coefficients(s);
        return a*x*x+b*y*y+d*x+f;
    }
    function onConic(s,p) {
        const [x,y,z]=local(s,p);
        if(Math.abs(z)>1e-6*(1+norm([x,y]))) return false;
        const [a,b,,d]=coefficients(s);
        if(Math.abs(conicValue(s,x,y))>1e-7*(1+Math.abs(a*x*x)+Math.abs(b*y*y)+Math.abs(d*x))) return false;
        if(s.sweep===undefined) return true;
        const angle=wrap(Math.atan2(y/s.b,x/s.a));
        return angle<=s.sweep+1e-7 || TAU-angle<1e-7;
    }
    function lineConic(l,s) {
        const [x,y,z]=local(s,l.p);
        const dx=dot(l.d,s.u), dy=dot(l.d,s.v), dz=dot(l.d,s.n);
        if(Math.abs(dz)>EPS*norm(l.d)) {
            const t=-z/dz, p=move(l.p,l.d,t);
            return inLine(l,t) && onConic(s,p) ? [p] : [];
        }
        if(Math.abs(z)>EPS*(1+norm(sub(l.p,s.p)))) return [];
        const [a,b,,d]=coefficients(s);
        return quadratic(a*dx*dx+b*dy*dy,2*a*x*dx+2*b*y*dy+d*dx,conicValue(s,x,y))
            .filter(t=>inLine(l,t)).map(t=>move(l.p,l.d,t)).filter(p=>onConic(s,p));
    }
    // Isolate the real roots of a quartic at its derivative roots. Checking the
    // stationary points also retains tangencies (even-multiplicity roots).
    function realRoots(coeff) {
        const m=Math.max(...coeff.map(Math.abs));
        if(m<1e-14) return [];
        const v=coeff.map(a=>a/m);
        while(v.length && Math.abs(v[v.length-1])<1e-13) v.pop();
        if(v.length<2) return [];
        if(v.length<=3) return quadratic(v[2]||0,v[1],v[0]);
        const evalAt=t=>v.reduceRight((s,a)=>s*t+a,0);
        const radius=1+Math.max(...v.slice(0,-1).map(a=>Math.abs(a/v.at(-1))));
        const cuts=[-radius,...realRoots(v.slice(1).map((a,i)=>a*(i+1))).filter(x=>Math.abs(x)<radius),radius];
        const roots=cuts.filter(x=>Math.abs(evalAt(x))<=1e-11*Math.max(1,v.reduceRight((s,a)=>s*Math.abs(x)+Math.abs(a),0)));
        for(let i=1;i<cuts.length;i++) {
            let lo=cuts[i-1], hi=cuts[i], f=evalAt(lo);
            if(Math.sign(f)*Math.sign(evalAt(hi))>=0) continue;
            for(let j=0;j<95;j++) {
                const mid=(lo+hi)/2;
                if(Math.sign(evalAt(mid))===Math.sign(f)) lo=mid; else hi=mid;
            }
            roots.push((lo+hi)/2);
        }
        return roots.sort((a,b)=>a-b);
    }
    function conicConic(a,b) {
        if(norm(cross(a.n,b.n))>EPS) return lineConic(planeLine(a,b),a).filter(p=>onConic(b,p));
        if(Math.abs(signedPlane(b,a.p))>EPS) return [];
        const parabola=a.family==='parabola', hyper=a.family==='hyperbola';
        const den=parabola?[1,0,0]:[1,0,hyper?-1:1];
        const x=parabola?[0,0,1/(4*a.a)]:[a.a,0,hyper?a.a:-a.a];
        const y=parabola?[0,1,0]:[0,2*a.b,0];
        const linear=axis=>den.map((d,i)=>d*dot(sub(a.p,b.p),axis)+x[i]*dot(a.u,axis)+y[i]*dot(a.v,axis));
        const bx=linear(b.u), by=linear(b.v), [aa,bb,,dd,,ff]=coefficients(b);
        const poly=[0,0,0,0,0];
        for(let i=0;i<3;i++) for(let j=0;j<3;j++) poly[i+j]+=aa*bx[i]*bx[j]+bb*by[i]*by[j]+dd*bx[i]*den[j]+ff*den[i]*den[j];
        require(poly.some(v=>Math.abs(v)>1e-12),'两条曲线重合，没有离散交点');
        const candidates=[];
        for(const t of realRoots(poly)) {
            const at=c=>c[0]+t*(c[1]+t*c[2]), d=at(den);
            if(Math.abs(d)>1e-12) candidates.push(world(a,at(x)/d,at(y)/d));
        }
        if(!parabola) candidates.push(world(a,-a.a,0));
        return unique(candidates.filter(p=>onConic(a,p)&&onConic(b,p)));
    }
    function intersections(a,b) {
        if(a.kind==='conic' && b.kind==='conic') return conicConic(a,b);
        if((a.kind==='plane' && b.kind==='conic') || (b.kind==='plane' && a.kind==='conic')) {
            const plane=a.kind==='plane'?a:b, curve=a.kind==='conic'?a:b;
            if(norm(cross(plane.n,curve.n))<EPS) return [];
            return lineConic(planeLine(plane,curve),curve);
        }
        if(a.kind!=='line' && b.kind==='line') [a,b]=[b,a];
        if(a.kind==='line' && b.kind==='conic') return lineConic(a,b);
        if(a.kind==='line' && b.kind==='plane') {
            const n=dot(a.d,b.n);
            if(Math.abs(n)<=EPS*norm(a.d)) return [];
            const t=-signedPlane(b,a.p)/n;
            return inLine(a,t) ? [move(a.p,a.d,t)] : [];
        }
        if(a.kind==='line' && b.kind==='line') {
            const d=cross(a.d,b.d), dd=dot(d,d), gap=sub(b.p,a.p);
            if(norm(d)<=EPS*norm(a.d)*norm(b.d)) return [];
            const t=dot(cross(gap,b.d),d)/dd, u=dot(cross(gap,a.d),d)/dd;
            const p=move(a.p,a.d,t);
            return inLine(a,t)&&inLine(b,u)&&near(p,move(b.p,b.d,u)) ? [p] : [];
        }
        return [];
    }
    function tangent(s,p,branch) {
        require(branch===1||branch===-1,'切线分支须为 1 或 -1');
        const [x,y,z]=local(s,p);
        require(Math.abs(z)<EPS*(1+distance(p,s.p)),'经过点须位于圆锥曲线平面内');
        const [a,b,,d,,f]=coefficients(s);
        const gx=a*x+d/2, gy=b*y, k=d*x/2+f, den=gx*gx+gy*gy;
        require(den>1e-16,'此点没有实切线');
        const polar=line(world(s,-k*gx/den,-k*gy/den),add(mul(s.u,-gy),mul(s.v,gx)));
        const touches=lineConic(polar,s);
        require(touches.length,'此点没有在曲线范围内的实切线');
        const touch=touches[branch===1?0:touches.length-1], uv=local(s,touch);
        return line(p,unit(add(mul(s.u,-2*b*uv[1]),mul(s.v,2*a*uv[0]+d))));
    }
    // Ear clipping keeps concave faces intact, also used by sections and solids.
    function polygon(vertices) {
        require(vertices.length>=3 && unique(vertices).length===vertices.length,'多边形至少需要三个互异顶点');
        const p=vertices[0], normal=[0,0,0];
        for(let i=1;i<vertices.length-1;i++) {
            const term=cross(sub(vertices[i],p),sub(vertices[i+1],p));
            term.forEach((v,j)=>normal[j]+=v);
        }
        const frame=plane(p,normal,sub(vertices[1],p)), coords=vertices.map(q=>local(frame,q));
        const scale=Math.max(1,...vertices.map(v=>distance(p,v)));
        require(coords.every(q=>Math.abs(q[2])<=EPS*scale),'多边形顶点须共面');
        const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
        const tol=EPS*scale*scale;
        const inside=(a,b,p)=>p[0]>=Math.min(a[0],b[0])-EPS && p[0]<=Math.max(a[0],b[0])+EPS && p[1]>=Math.min(a[1],b[1])-EPS && p[1]<=Math.max(a[1],b[1])+EPS;
        const hit=(a,b,c,d)=>{
            const ab1=turn(a,b,c),ab2=turn(a,b,d),cd1=turn(c,d,a),cd2=turn(c,d,b);
            return (ab1*ab2<0 && cd1*cd2<0) || (Math.abs(ab1)<tol && inside(a,b,c)) || (Math.abs(ab2)<tol && inside(a,b,d)) || (Math.abs(cd1)<tol && inside(c,d,a)) || (Math.abs(cd2)<tol && inside(c,d,b));
        };
        const count=coords.length;
        for(let i=0;i<count;i++) for(let j=i+2;j<count;j++) {
            if(i===0 && j===count-1) continue;
            require(!hit(coords[i],coords[(i+1)%count],coords[j],coords[(j+1)%count]),'多边形的边自交');
        }
        const idx=coords.map((_,i)=>i), triangles=[];
        while(idx.length>3) {
            const ear=idx.findIndex((b,k)=>{
                const a=idx[(k+idx.length-1)%idx.length], c=idx[(k+1)%idx.length];
                return turn(coords[a],coords[b],coords[c])>tol && !idx.some(d=>d!==a&&d!==b&&d!==c&&
                    turn(coords[a],coords[b],coords[d])>=-tol&&turn(coords[b],coords[c],coords[d])>=-tol&&turn(coords[c],coords[a],coords[d])>=-tol);
            });
            require(ear>=0,'多边形退化，无法三角化');
            triangles.push([idx[(ear+idx.length-1)%idx.length],idx[ear],idx[(ear+1)%idx.length]]);
            idx.splice(ear,1);
        }
        triangles.push(idx);
        return {...frame,kind:'polygon',vertices,triangles,area:norm(normal)/2};
    }
    return {EPS,TAU,add,sub,mul,dot,cross,norm,distance,near,require,unit,move,mean,clamp,positive,wrap,degrees,basis,point,line,plane,local,world,toAxes,fromAxes,conic,circum,pointAt,inLine,signedPlane,planeLine,unique,intersections,tangent,polygon,quadratic,realRoots,onConic};
}
