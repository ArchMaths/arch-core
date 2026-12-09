function createSpatialSolids(m) {
    'use strict';
    const {EPS,TAU,add,sub,mul,dot,cross,norm,distance,unit,move,mean,positive,require,basis,plane,point,line,conic,polygon,local,world,signedPlane,unique,near,clamp}=m;
    function polyhedron(base,top,pyramid) {
        const height=signedPlane(base,top);
        require(Math.abs(height)>EPS,'顶点与底面之间需要非零高度');
        const bottom=base.vertices, delta=sub(top,bottom[0]);
        const roof=pyramid ? [] : bottom.map(p=>add(p,delta));
        const faces=[base];
        if(!pyramid) faces.push(polygon(roof));
        for(let i=0;i<bottom.length;i++) {
            const j=(i+1)%bottom.length;
            faces.push(polygon(pyramid?[bottom[i],bottom[j],top]:[bottom[i],bottom[j],roof[j],roof[i]]));
        }
        const vertices=bottom.concat(pyramid?[top]:roof);
        return {kind:'solid',family:'polyhedron',vertices,faces,volume:base.area*Math.abs(height)/(pyramid?3:1),area:faces.reduce((s,f)=>s+f.area,0)};
    }
    function regular(a,b,c,tetra) {
        const ab=sub(b,a), side=positive(norm(ab),'棱长'), u=unit(ab);
        let v;
        if(c) {
            const d=sub(c,a);
            v=unit(move(d,u,-dot(d,u)));
        } else {
            let n=[0,0,1];
            if(norm(cross(n,u))<EPS) n=[0,1,0];
            v=unit(cross(n,u));
        }
        const n=cross(u,v);
        if(tetra) {
            const third=move(move(a,u,side/2),v,side*Math.sqrt(3)/2), base=polygon([a,b,third]);
            return polyhedron(base,move(mean(base.vertices),n,side*Math.sqrt(2/3)),true);
        }
        return polyhedron(polygon([a,b,move(b,v,side),move(a,v,side)]),move(a,n,side),false);
    }
    function roundSolid(a,b,r,cone,preferred) {
        const d=sub(b,a), h=positive(norm(d),'轴高');
        positive(r);
        return {kind:'solid',family:cone?'cone':'cylinder',p:a,...basis(d,preferred),h,r,
            volume:Math.PI*r*r*h/(cone?3:1),area:Math.PI*r*(cone?r+Math.hypot(r,h):2*(r+h))};
    }
    function isBaseEllipse(s) {return s?.family==='ellipse' && s.sweep===undefined;}
    function isBaseCircle(s) {return isBaseEllipse(s) && Math.abs(s.a-s.b)<EPS;}
    function roundFromCircle(base,top,cone) {
        require(isBaseCircle(base),'底面须为一个完整的圆');
        if(typeof top==='number')return roundSolid(base.p,move(base.p,base.n,top),base.a,cone,base.u);
        const delta=sub(top.p,base.p), altitude=dot(delta,base.n);
        require(Math.abs(altitude)>EPS,'顶点或顶面中心须离开底面');
        const s=roundSolid(base.p,move(base.p,base.n,altitude),base.a,cone,base.u);
        if(norm(cross(delta,s.n))<=EPS)return s;
        s.axisStep=mul(delta,1/s.h);
        // Integrate the length of the cross product of the angular and axial derivatives.
        let lateral=0;
        for(let i=0;i<256;i++) {
            const t=TAU*(i+.5)/256, radial=add(mul(s.u,Math.cos(t)),mul(s.v,Math.sin(t)));
            const generator=cone?move(delta,radial,-s.r):delta;
            lateral+=norm(cross(cross(s.n,radial),generator));
        }
        s.area=(cone?1:2)*Math.PI*s.r*s.r+lateral*TAU*s.r/256/(cone?2:1);
        return s;
    }
    function ellipsoid(p,a,b,c,sphere=false,frame) {
        [a,b,c].forEach(x=>positive(x,'半轴'));
        // Surface element of the affine image of the unit sphere. Periodic midpoint quadrature.
        let area=4*Math.PI*a*a;
        if(!sphere && !(a===b && b===c)) {
            area=0;
            for(let i=0;i<40;i++) {
                const t=Math.PI*(i+0.5)/40, st=Math.sin(t), ct=Math.cos(t);
                for(let j=0;j<80;j++) {
                    const h=TAU*(j+0.5)/80;
                    area+=Math.hypot(b*c*st*Math.cos(h),a*c*st*Math.sin(h),a*b*ct)*st*Math.PI/40*TAU/80;
                }
            }
        }
        return {kind:'solid',family:sphere?'sphere':'ellipsoid',p,axes:[a,b,c],frame,r:a,volume:4*Math.PI*a*b*c/3,area};
    }
    function ellipsoidFromConic(base,height,sphere=false) {
        if(sphere) {
            require(isBaseCircle(base),'请选择完整的圆');
            return ellipsoid(base.p,base.a,base.a,base.a,true);
        }
        require(isBaseEllipse(base),'请选择完整的椭圆');
        return ellipsoid(base.p,base.a,base.b,height??Math.min(base.a,base.b),false,[base.u,base.v,base.n]);
    }
    const circle=(p,n,r)=>conic('ellipse',p,basis(n),r,r);
    function cutEllipsoid(s,f) {
        // Map the cutting plane into unit-sphere coordinates, then diagonalize
        // the resulting ellipse's two spanning vectors in physical coordinates.
        const axes=s.axes, mapped=m.toAxes(s,f.n).map((n,i)=>n*axes[i]), len=norm(mapped);
        const d=dot(f.n,sub(f.p,s.p))/len, n=unit(mapped);
        require(Math.abs(d)<=1+EPS,'平面与曲面无交');
        const scale=q=>m.fromAxes(s,q.map((v,i)=>v*axes[i]));
        const center=add(s.p,scale(mul(n,d))), r=Math.sqrt(Math.max(0,1-d*d));
        if(r<EPS) return point(center);
        const frame=basis(n), u=scale(mul(frame.u,r)), v=scale(mul(frame.v,r));
        const t=0.5*Math.atan2(2*dot(u,v),dot(u,u)-dot(v,v));
        const major=add(mul(u,Math.cos(t)),mul(v,Math.sin(t))), minor=sub(mul(v,Math.cos(t)),mul(u,Math.sin(t)));
        return conic('ellipse',center,basis(f.n,major),norm(major),norm(minor));
    }
    function sphereSphere(a,b) {
        const axis=sub(b.p,a.p), d=norm(axis);
        require(d>EPS,'同心球没有唯一交曲线');
        require(d<=a.r+b.r+EPS && d>=Math.abs(a.r-b.r)-EPS,'两球面无交');
        const h=(d*d+a.r*a.r-b.r*b.r)/(2*d), center=move(a.p,axis,h/d), r2=a.r*a.r-h*h;
        return r2<EPS*EPS ? point(center) : circle(center,axis,Math.sqrt(r2));
    }
    function section(paths) {
        const valid=paths.filter(path=>path.length && path.every(p=>p.every(Number.isFinite)));
        require(valid.length,'两个对象没有公共部分');
        if(valid.every(path=>path.every(p=>near(p,valid[0][0])))) return point(valid[0][0]);
        return {kind:'section',paths:valid};
    }
    function cutPolyhedron(s,f) {
        const paths=[], isolated=[];
        function addEdge(a,b) {
            if(!near(a,b) && !paths.some(([c,d])=>near(a,c)&&near(b,d)||near(a,d)&&near(b,c))) paths.push([a,b]);
        }
        for(const face of s.faces) {
            const vs=face.vertices, ds=vs.map(p=>signedPlane(f,p));
            if(ds.every(d=>Math.abs(d)<EPS)) {
                vs.forEach((p,i)=>addEdge(p,vs[(i+1)%vs.length]));
                continue;
            }
            // Intersect the face boundary and keep inside intervals, including
            // disjoint intervals on a concave face.
            const pts=[];
            vs.forEach((p,i)=>{
                const j=(i+1)%vs.length, a=ds[i], b=ds[j];
                if(Math.abs(a)<=EPS) pts.push(p);
                if(a*b<0 && Math.abs(a)>EPS && Math.abs(b)>EPS) pts.push(move(p,sub(vs[j],p),a/(a-b)));
            });
            const all=unique(pts), dir=cross(f.n,face.n);
            all.sort((a,b)=>dot(sub(a,b),dir));
            isolated.push(...all);
            for(let i=1;i<all.length;i++) {
                const mid=mean([all[i-1],all[i]]);
                const inside=face.triangles.some(tri=>tri.every((k,j)=>{
                    const a=vs[k],b=vs[tri[(j+1)%3]];
                    return dot(cross(sub(b,a),sub(mid,a)),face.n)>=-EPS;
                }));
                if(inside) addEdge(all[i-1],all[i]);
            }
        }
        const pieces=[...paths,...unique(isolated).filter(p=>!paths.some(pair=>pair.some(q=>near(p,q)))).map(p=>[p])];
        if(paths.length===1 && pieces.length===1) return line(paths[0][0],sub(paths[0][1],paths[0][0]),'segment');
        if(paths.length>=3 && pieces.length===paths.length) {
            const rest=paths.slice(1), loop=paths[0].slice();
            while(rest.length) {
                const tail=loop.at(-1), next=rest.findIndex(edge=>edge.some(p=>near(p,tail)));
                if(next<0) break;
                const [edge]=rest.splice(next,1);loop.push(near(edge[0],tail)?edge[1]:edge[0]);
            }
            if(!rest.length && near(loop[0],loop.at(-1))) {
                loop.pop();
                if(unique(loop).length===loop.length)return {...polygon(loop),sectionBoundary:true};
            }
        }
        return section(pieces);
    }
    function cutRound(s,f) {
        const ku=dot(f.n,s.u), kv=dot(f.n,s.v), kz=dot(f.n,s.axisStep||s.n), d=dot(f.n,sub(f.p,s.p));
        const radial=Math.hypot(ku,kv), dr=s.family==='cone'?-s.r/s.h:0;
        const radius=z=>s.r+dr*z;
        const at=(t,z)=>move(world(s,radius(z)*Math.cos(t),radius(z)*Math.sin(t)),s.axisStep||s.n,z);
        if(radial<EPS) {
            const z=d/kz;
            require(z>=-EPS && z<=s.h+EPS,'截面位于立体之外');
            const center=move(s.p,s.axisStep||s.n,clamp(z,0,s.h));
            return radius(z)<EPS ? point(center) : circle(center,s.n,radius(z));
        }
        // A complete, untruncated oblique ellipse is kept as an analytic conic
        // so points, tangents and area can depend on the section afterwards.
        if(Math.abs(kz)>EPS) {
            const tilt=radial/kz,k=dr*tilt,A=1-k*k,rc=s.r+dr*d/kz;
            if(A>EPS && Math.abs(rc)>EPS) {
                const xc=-rc*k/A,rx=Math.abs(rc)/A,ry=Math.abs(rc)/Math.sqrt(A);
                const z=d/kz-tilt*xc,span=Math.abs(tilt)*rx;
                if(z-span>=-EPS && z+span<=s.h+EPS) {
                    const horiz=mul(add(mul(s.u,ku),mul(s.v,kv)),1/radial);
                    const center=move(move(s.p,horiz,xc),s.axisStep||s.n,z);
                    const axis=move(horiz,s.axisStep||s.n,-tilt);
                    if(s.axisStep) {
                        const u=mul(axis,rx),v=mul(cross(s.n,horiz),ry);
                        const angle=.5*Math.atan2(2*dot(u,v),dot(u,u)-dot(v,v));
                        const major=add(mul(u,Math.cos(angle)),mul(v,Math.sin(angle)));
                        const minor=sub(mul(v,Math.cos(angle)),mul(u,Math.sin(angle)));
                        return conic('ellipse',center,basis(f.n,major),norm(major),norm(minor));
                    }
                    return conic('ellipse',center,basis(f.n,axis),rx*norm(axis),ry);
                }
            }
        }
        const paths=[],curves=new Map(), boundaries=[0,TAU], phase=Math.atan2(kv,ku);
        const angles=value=>{
            if(Math.abs(value)>radial+EPS) return [];
            const alpha=Math.acos(clamp(value/radial,-1,1));
            return [...new Set([m.wrap(phase+alpha),m.wrap(phase-alpha)])];
        };
        for(const z of [0,s.h]) {
            const r=radius(z);
            if(r<EPS) {
                if(Math.abs(d-kz*z)<EPS) paths.push([move(s.p,s.axisStep||s.n,z)]);
                continue;
            }
            const ends=angles((d-kz*z)/r);
            boundaries.push(...ends);
            if(ends.length) paths.push(ends.map(t=>at(t,z)));
        }
        if(dr!==0) boundaries.push(...angles(-kz/dr));
        for(const t of boundaries) {
            const k=ku*Math.cos(t)+kv*Math.sin(t);
            if(Math.abs(kz+dr*k)<EPS && Math.abs(d-s.r*k)<EPS) paths.push([at(t,0),at(t,s.h)]);
        }
        boundaries.sort((a,b)=>a-b);
        const height=t=>{
            const k=ku*Math.cos(t)+kv*Math.sin(t);
            return (d-s.r*k)/(kz+dr*k);
        };
        for(let i=1;i<boundaries.length;i++) {
            const a=boundaries[i-1], b=boundaries[i], mid=height((a+b)/2);
            if(b-a<EPS || !Number.isFinite(mid) || mid<0 || mid>s.h) continue;
            const steps=Math.max(2,Math.ceil(128*(b-a)/TAU)), path=[];
            for(let j=0;j<=steps;j++) {
                const t=a+(b-a)*j/steps, z=height(t);
                path.push(at(t,clamp(Number.isFinite(z)?z:mid,0,s.h)));
            }
            paths.push(path);curves.set(path,[a,b]);
        }
        const result=section(paths);
        if(result.kind==='section'&&curves.size) {
            result.roundSource=s;result.roundPlane=f;result.curveAngles=result.paths.map(path=>curves.get(path)||null);
        }
        return result;
    }
    function sectionArc(section,index,t) {
        const s=section.roundSource,f=section.roundPlane,[a,b]=section.curveAngles[index],angle=a+(b-a)*t;
        const radial=add(mul(s.u,Math.cos(angle)),mul(s.v,Math.sin(angle)));
        const k=dot(f.n,radial),slope=s.family==='cone'?-s.r/s.h:0,den=dot(f.n,s.axisStep||s.n)+slope*k;
        const path=section.paths[index];
        const raw=Math.abs(den)>1e-12?(dot(f.n,sub(f.p,s.p))-s.r*k)/den:dot(sub(t<.5?path[0]:path.at(-1),s.p),s.n);
        const h=clamp(raw,0,s.h);
        return move(move(s.p,s.n,h),radial,s.r+slope*h);
    }
    function cut(a,b) {
        if(a.kind==='plane' && b.kind==='plane') return m.planeLine(a,b);
        if(a.family==='sphere' && b.family==='sphere') return sphereSphere(a,b);
        if(b.kind==='plane') [a,b]=[b,a];
        require(a.kind==='plane' && b.kind==='solid','请选择两个平面、两个球面或一个平面与一个立体');
        if(b.family==='polyhedron') return cutPolyhedron(b,a);
        if(b.axes) return cutEllipsoid(b,a);
        return cutRound(b,a);
    }
    return {polyhedron,regular,roundSolid,roundFromCircle,isBaseCircle,isBaseEllipse,ellipsoid,ellipsoidFromConic,sectionArc,cut};
}
