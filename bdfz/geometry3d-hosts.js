function createSpatialHosts(m,numeric,solids) {
    'use strict';
    const {add,sub,mul,dot,cross,norm,move,clamp,distance,world,local}=m;
    const markers=['point','midpoint','intersect','rotate','reflect','translate'];
    const lines=['line','ray','segment','vector','perpendicularline','parallelline','anglebisector','tangent','fitline'];
    const known={y:'MC',x:'MC',parametric:'MC',parametric3d:'MC',z:'MS',x3d:'MS',y3d:'MS',parametricSurface:'MS',implicit:'Q2',implicit3d:'Q3'};
    const xy=p=>[p?.x_val??p?.x??NaN,p?.y_val??p?.y??NaN,0];
    const finite=p=>p&&p.every(Number.isFinite);
    function type(entry) {
        if(entry?.type==='point_list')return 'PL';
        if(entry?.type==='function')return known[entry.plotType];
        if(entry?.type!=='geometry' || entry.spatial)return;
        const k=entry.geometryType;
        if(markers.includes(k))return 'P';
        if(lines.includes(k))return k==='vector'?'V':'L';
        if(['circle','ellipse','ellipse_ab','hyperbola','parabola','circulararc'].includes(k))return 'C';
        if(k==='polygon'||k==='polyeq')return 'G';
    }
    function lift(entry) {
        const kind=type(entry),k=entry?.geometryType;
        if(!kind || !entry.isMeaningful)return null;
        if(kind==='P'){const p=xy(entry);return finite(p)?m.point(p):null;}
        if(kind==='L'||kind==='V') {
            const p=entry.p1?xy(entry.p1):[entry.x1,entry.y1,0],d=entry.dir_vec||entry.dir;
            return m.line(p,d?[d.x,d.y,0]:sub(entry.p2?xy(entry.p2):[entry.x2,entry.y2,0],p),['segment','vector','ray'].includes(k)?k:'line');
        }
        if(kind==='G')return m.polygon(entry.points.map(xy));
        if(k==='circle'||k==='circulararc') {
            const t=k==='circle'?0:entry.startAngle;
            const axes=m.basis([0,0,1],[Math.cos(t),Math.sin(t),0]);
            return m.conic('ellipse',xy(entry.center),axes,entry.radius,entry.radius,k==='circulararc'?{sweep:m.wrap(entry.endAngle-t)}:{});
        }
        const t=entry.rotation||0,axes=m.basis([0,0,1],[Math.cos(t),Math.sin(t),0]);
        if(k==='parabola')return m.conic('parabola',xy(entry.vertex),axes,entry.p,1);
        return m.conic(k==='hyperbola'?k:'ellipse',xy(entry.center),axes,entry.a,entry.b);
    }
    function mathHost(engine,entry) {
        const k=entry.plotType,role=known[k];if(!role||entry.compilationError)return null;
        const two=['y','x','implicit','parametric'].includes(k),param=k.startsWith('parametric');
        if(!(param?entry.funcX:entry.func))engine.recompileFunctions([entry]);
        const advanced=engine.calcJSUtils.getAdvancedFuncsMap();
        const value=(field,...args)=>{try{return entry[field](...args,engine.variables,Math,advanced);}catch{return NaN;}};
        const s={kind:'math',role,plotType:k,two,ref:entry.autoNumber};
        if(param) {
            const ranges=engine.resolveParametricRanges(entry);if(!ranges)return null;
            s.ranges=ranges;s.at=q=>[value('funcX',...q),value('funcY',...q),two?0:value('funcZ',...q)];
            s.chart={at:s.at,ranges};return s;
        }
        if(role==='Q2'||role==='Q3') {
            s.chart={eq:p=>two?[value('func',p[0],p[1]),p[2]]:[value('func',...p)]};return s;
        }
        const dep=k==='z'?2:k==='x'||k==='x3d'?0:1,indep=[0,1,2].filter(i=>i!==dep && (!two||i!==2));
        s.fromWorld=p=>indep.map(i=>p[i]);
        s.at=q=>{
            const p=[0,0,0];indep.forEach((axis,i)=>p[axis]=q[i]);
            p[dep]=two?value('func',q[0]):value('func',...p);return p;
        };
        s.chart={eq:p=>{const a=s.at(s.fromWorld(p)),v=p[dep]-a[dep];return two?[v,p[2]]:[v];}};
        return s;
    }
    function pathSegments(s,component) {
        const paths=s.sectionBoundary?[[...s.vertices,s.vertices[0]]]:s.paths;
        if(component!==undefined)m.require(Number.isInteger(component)&&component>=1&&component<=paths.length,'交线分段序号越界');
        const segs=[];
        for(const [index,path] of paths.entries()) {
            if(component!==undefined && index!==component-1)continue;
            if(path.length===1)segs.push({a:path[0],b:path[0],length:0});
            for(let i=1;i<path.length;i++)segs.push({a:path[i-1],b:path[i],length:distance(path[i-1],path[i]),index,start:i-1,steps:path.length-1});
        }
        return segs;
    }
    function onPath(s,t,component) {
        m.require(t>=0&&t<=1,'交线位置须在 0 到 1 之间');
        const segs=pathSegments(s,component);m.require(segs.length,'没有有效交线');
        let d=segs.reduce((a,v)=>a+v.length,0)*t;
        for(const v of segs){if(d<=v.length){
            const f=v.length?d/v.length:0;
            return s.curveAngles?.[v.index]?solids.sectionArc(s,v.index,(v.start+f)/v.steps):move(v.a,sub(v.b,v.a),f);
        }d-=v.length;}
        return segs.at(-1).b;
    }
    function radial(s,lon,lat,rho=1) {
        m.require(rho>=0&&rho<=1,'径向比例须在 0 到 1 之间');
        const t=lon*Math.PI/180;
        if(s.axes) {
            m.require(Math.abs(lat)<=90,'纬度须在 -90 到 90 度之间');
            const a=lat*Math.PI/180;
            const local=[Math.cos(t)*Math.cos(a),Math.sin(t)*Math.cos(a),Math.sin(a)].map((v,i)=>v*s.axes[i]*rho);
            return add(s.p,m.fromAxes(s,local));
        }
        m.require(lat>=0&&lat<=1,'高度比例须在 0 到 1 之间');
        const r=rho*s.r*(s.family==='cone'?1-lat:1);
        return move(world(s,r*Math.cos(t),r*Math.sin(t)),s.axisStep||s.n,s.h*lat);
    }
    function diskParameters(s,p,project,tolerance=0) {
        const [x,y]=local(s,p),dx=x/s.a,dy=y/s.b;
        const rho=Math.hypot(dx,dy);
        const angle=rho>m.EPS?m.wrap(Math.atan2(dy,dx)):0;
        const sweep=s.sweep??m.TAU;
        if(!s.sector && !s.filled)return [angle/m.TAU];
        const theta=m.TAU-angle<m.EPS?0:angle;
        const candidates=[];
        function candidate(t,r) {
            const q=move(s.p,sub(m.pointAt(s,t),s.p),r);
            candidates.push({args:[t,r],q,dist:distance(p,q)});
        }
        if(!s.sector || theta<=sweep)candidate(theta/sweep,1);
        if(s.sector) {
            for(const t of [0,1]) {
                const end=m.pointAt(s,t),v=sub(end,s.p);
                candidate(t,clamp(dot(sub(p,s.p),v)/dot(v,v),0,1));
            }
        }
        if(rho>1 || s.sector && theta>sweep) {
            return candidates.reduce((best,q)=>q.dist<best.dist?q:best).args;
        }
        if(tolerance>0 && rho>.05) {
            const screen=project(p);
            let best=null,snap=tolerance;
            for(const c of candidates) {
                // The sides meet at the center. Shrink their snap bands there
                // so a sector keeps a usable interior even at a narrow angle.
                const fraction=s.sector && c.args[1]!==1
                    ?rho*Math.min(.22,.5*Math.sin(Math.min(sweep/2,Math.PI/2))):.24;
                if(c.dist>Math.min(s.a,s.b)*fraction)continue;
                const q=project(c.q);if(!screen||!q)continue;
                const d=Math.hypot(screen[0]-q[0],screen[1]-q[1]);
                if(d<snap){snap=d;best=c.args;}
            }
            if(best)return best;
        }
        return [theta/sweep,rho];
    }
    function barycentric(f,p,clipped=false) {
        for(let i=0;i<f.triangles.length;i++) {
            const [a,b,c]=f.triangles[i].map(j=>f.vertices[j]);
            const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),normal=cross(ab,ac),den=dot(normal,normal);
            if(!den)continue;
            let u=dot(cross(ap,ac),normal)/den,v=dot(cross(ab,ap),normal)/den;
            if(u>=-1e-6&&v>=-1e-6&&u+v<=1+1e-6) {
                if(clipped){u=clamp(u,0,1);v=clamp(v,0,1-u);}
                return [i+1,u,v];
            }
        }
        return null;
    }
    function facePoint(s,face,tri,u,v) {
        m.require(Number.isInteger(face)&&face>=1&&(s.faces?face<=s.faces.length:face===1),'面序号越界');
        const f=s.faces?s.faces[face-1]:s;
        m.require(Number.isInteger(tri)&&tri>=1&&tri<=f.triangles.length,'面内三角片序号越界');
        m.require(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8,'面内系数须非负且和不超过 1');
        const [a,b,c]=f.triangles[tri-1].map(i=>f.vertices[i]);
        return move(move(a,sub(b,a),u),sub(c,a),v);
    }
    function mathPoint(s,params) {
        if(s.at && params.length===(s.role==='MC'?1:2)) {
            if(s.ranges)m.require(params.every((x,i)=>x>=s.ranges[i][0]&&x<=s.ranges[i][1]),'参数超出曲线或曲面范围');
            const p=s.at(params);m.require(finite(p),'函数在该位置无定义');return p;
        }
        const seed=params.length===2?[...params,0]:params;
        m.require(seed.length===3,'需要起始 XYZ');
        const found=numeric.solve([s.chart],seed,null,{local:true});
        m.require(found.best,'数值搜索未找到对象上的有效位置');return found.best;
    }
    function binding(s,p,hit={}) {
        if(!p && ['line','conic'].includes(s.kind)&&Number.isFinite(hit.param))p=m.pointAt(s,hit.param,hit.branch);
        if(!finite(p))return null;
        if(s.kind==='math') {
            if(s.fromWorld)return s.fromWorld(p);
            if(!s.at)return s.two?[p[0],p[1]]:p;
            const found=numeric.solve([s.chart],p,null,{local:true});
            return found.best?found.parameters[0]:null;
        }
        if(s.kind==='section'||s.sectionBoundary) {
            const segs=pathSegments(s,hit.component),length=segs.reduce((a,v)=>a+v.length,0);
            let best=Infinity,param=0,base=0;
            for(const s of segs){const dir=sub(s.b,s.a),t=s.length?clamp(dot(sub(p,s.a),dir)/(s.length*s.length),0,1):0;
                const d=distance(p,move(s.a,dir,t));if(d<best){best=d;param=length?(base+t*s.length)/length:0;}base+=s.length;}
            return [param];
        }
        if(s.kind==='point'&&s.intersectionLocus)return [0];
        if(s.kind==='polygon' || s.faces) {
            const faces=s.faces||[s],order=faces.map((_,i)=>i+1);
            if(hit.faceIndex)order.unshift(hit.faceIndex);
            for(const id of order) {
                const f=faces[id-1];if(!f || Math.abs(m.signedPlane(f,p))>1e-6*(1+distance(f.p,p)))continue;
                const bary=barycentric(f,p,true);if(bary)return [id,...bary];
            }
            return null;
        }
        if(s.kind==='solid') {
            if(s.axes) {const v=m.toAxes(s,sub(p,s.p)).map((x,i)=>x/s.axes[i]),len=norm(v);
                return [Math.atan2(v[1],v[0])*180/Math.PI,Math.asin(clamp(v[2]/(len||1),-1,1))*180/Math.PI];}
            const z=dot(sub(p,s.p),s.n),[x,y]=local(s,move(p,s.axisStep||s.n,-z)),height=clamp(z/s.h,0,1),r=s.r*(s.family==='cone'?1-height:1);
            const args=[Math.atan2(y,x)*180/Math.PI,height];
            if(height<1e-6||height>1-1e-6)args.push(r?clamp(Math.hypot(x,y)/r,0,1):0);
            return args;
        }
        if(s.kind==='plane')return local(s,p).slice(0,2);
        if(s.sector || s.circle)return diskParameters(s,p,()=>null);
        if(s.kind==='line')return [dot(sub(p,s.p),s.d)/dot(s.d,s.d)];
        return Number.isFinite(hit.param)?(hit.branch===-1?[hit.param,-1]:[hit.param]):null;
    }
    function refinePlanarCell(engine,entry,x,y,step,values,hits,advanced) {
        const corners=[[x,y],[x+step,y],[x+step,y+step],[x,y+step]];
        for(let i=0;i<4;i++) {
            const j=(i+1)%4;
            if((values[i]<0)===(values[j]<0))continue;
            let a=corners[i],b=corners[j],fa=values[i];
            let best=Math.abs(values[i])<Math.abs(values[j])?a:b,min=Math.min(Math.abs(values[i]),Math.abs(values[j]));
            const initial=min;
            for(let k=0;k<15 && min>1e-10;k++) {
                const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
                let f;try{f=entry.func((mid[0]+engine.offset3D.x)*engine.scaleX3D,(mid[1]+engine.offset3D.y)*engine.scaleY3D,engine.variables,Math,advanced);}
                catch{return false;}
                if(!Number.isFinite(f))return false;
                if(Math.abs(f)<min){min=Math.abs(f);best=mid;}
                if((f<0)===(fa<0)){a=mid;fa=f;}else b=mid;
            }
            if(min>1e-7 && min>initial*.05)return false;
            hits[i].x=best[0];hits[i].y=best[1];
        }
        return true;
    }
    return {type,lift,mathHost,mathPoint,onPath,radial,diskParameters,facePoint,binding,refinePlanarCell};
}
