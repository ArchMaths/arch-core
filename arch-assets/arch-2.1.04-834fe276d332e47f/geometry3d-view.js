function createSpatialBounds() {
    const m=ArchSpatial.m, axes=[0,1,2];
    function box(e) {
        const units=[e.scaleX3D,e.scaleY3D,e.scaleZ3D], offsets=[e.offset3D.x,e.offset3D.y,e.offset3D.z||0];
        return {min:units.map((s,i)=>(offsets[i]-e.bounds3D)*s),max:units.map((s,i)=>(offsets[i]+e.bounds3D)*s)};
    }
    const clampPoint=(p,b)=>p.map((x,i)=>m.clamp(x,b.min[i],b.max[i]));
    const contains=(p,b)=>axes.every(i=>p[i]>=b.min[i]-1e-8 && p[i]<=b.max[i]+1e-8);
    function clipLine(p,d,lo,hi,b) {
        for(const k of axes) {
            if(Math.abs(d[k])<1e-14) {if(p[k]<b.min[k] || p[k]>b.max[k])return null;continue;}
            const a=(b.min[k]-p[k])/d[k], c=(b.max[k]-p[k])/d[k];
            lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));
            if(lo>hi) return null;
        }
        return [lo,hi];
    }
    function clipFace(vertices,b) {
        let ps=vertices;
        for(const i of axes) for(const side of [-1,1]) {
            const edge=side<0?b.min[i]:b.max[i],out=[];
            if(!ps.length)return [];
            for(let j=0;j<ps.length;j++) {
                const a=ps[j],c=ps[(j+1)%ps.length],da=side*(a[i]-edge),dc=side*(c[i]-edge);
                if(da<=0)out.push(a);
                if(da*dc<0)out.push(m.move(a,m.sub(c,a),da/(da-dc)));
            }
            ps=out;
        }
        return ps;
    }
    function planePolygon(f,b) {
        const vertices=Array.from({length:8},(_,j)=>axes.map(i=>(j&(1<<i))?b.max[i]:b.min[i]));
        const points=[];
        for(let j=0;j<8;j++) for(const i of axes) {
            if(j&(1<<i))continue;
            const a=vertices[j],c=vertices[j|(1<<i)],da=m.signedPlane(f,a),dc=m.signedPlane(f,c);
            if(Math.abs(da)<m.EPS)points.push(a);if(Math.abs(dc)<m.EPS)points.push(c);
            if(da*dc<0)points.push(m.move(a,m.sub(c,a),da/(da-dc)));
        }
        const ps=m.unique(points), center=ps.length?m.mean(ps):f.p;
        const theta=p=>Math.atan2(m.dot(m.sub(p,center),f.v),m.dot(m.sub(p,center),f.u));
        return ps.sort((a,c)=>theta(a)-theta(c));
    }
    function clipGeometry(g,b) {
        const faces=[], paths=[],faceIds=[];
        for(let i=0;i<g.faces.length;i+=3) {
            const tri=g.faces.slice(i,i+3);
            const before=faces.length;
            if(tri.every(p=>contains(p,b))) faces.push(...tri);
            else {
                const ps=clipFace(tri,b);
                for(let j=1;j<ps.length-1;j++)faces.push(ps[0],ps[j],ps[j+1]);
            }
            if(g.faceIds?.length)for(let j=before;j<faces.length;j+=3)faceIds.push(g.faceIds[i/3]);
        }
        for(const path of g.paths) {
            if(path.pts.every(p=>contains(p,b))){paths.push(path);continue;}
            for(let i=1;i<path.pts.length;i++) {
                const a=path.pts[i-1],d=m.sub(path.pts[i],a),range=clipLine(a,d,0,1,b);
                if(range)paths.push({pts:range.map(t=>m.move(a,d,t)),branch:path.branch,
                    ts:path.ts?range.map(t=>path.ts[i-1]+(path.ts[i]-path.ts[i-1])*t):undefined});
            }
        }
        return {faces,faceIds,paths,dots:g.dots.filter(p=>contains(p,b))};
    }
    return {box,contains,clampPoint,clipLine,planePolygon,clipGeometry};
}
const ArchSpatialBounds=createSpatialBounds();

function createSpatialView() {
    'use strict';
    const m=ArchSpatial.m, {add,sub,mul,dot,norm,move,world,TAU,clamp}=m;
    const states=new WeakMap();
    const plotPicker=createSpatialPlotPicker(m), overlays=new WeakMap();
    function drawing(s,reach,box) {
        const paths=[], faces=[], faceIds=[],dots=[];
        const path=(pts,ts,branch)=>paths.push({pts,ts,branch});
        function face(ps,triangles,id) {for(const [a,b,c] of triangles){faces.push(ps[a],ps[b],ps[c]);faceIds.push(id);}}
        function samples(n,fn) {return Array.from({length:n+1},(_,i)=>fn(i/n));}
        const at=(t,branch)=>m.pointAt(s,t,branch);
        if(s.kind==='point') dots.push(s.p);
        if(s.kind==='line') {
            const span=(reach*2+norm(s.p))/norm(s.d);
            const a=s.mode==='line'?-span:0, b=['vector','segment'].includes(s.mode)?1:span;
            const range=box?ArchSpatialBounds.clipLine(s.p,s.d,s.mode==='line'?-Infinity:a,['vector','segment'].includes(s.mode)?1:Infinity,box):[a,b];
            if(range)path(range.map(t=>move(s.p,s.d,t)),range);
            if(s.mode==='vector') {
                const end=add(s.p,s.d), back=move(end,m.unit(s.d),-Math.min(norm(s.d)*0.16,reach*.04));
                const width=m.distance(back,end)*0.45, axes=m.basis(s.d);
                const ring=samples(10,t=>move(move(back,axes.u,width*Math.cos(t*TAU)),axes.v,width*Math.sin(t*TAU)));
                ring.slice(1).forEach((p,i)=>faces.push(end,ring[i],p));
            }
        }
        if(s.kind==='plane') {
            const ps=box?ArchSpatialBounds.planePolygon(s,box):[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>world(s,x*reach,y*reach));
            if(ps.length>=3) { for(let i=1;i<ps.length-1;i++)faces.push(ps[0],ps[i],ps[i+1]); }
        }
        if(s.kind==='conic') {
            const limit=s.family==='hyperbola'?Math.min(14,Math.acosh(1+reach/Math.min(s.a,s.b))):
                s.family==='parabola'?Math.sqrt(4*s.a*reach):0;
            for(const branch of s.family==='hyperbola'?[1,-1]:[1]) {
                const ts=samples(120,t=>limit?limit*(2*t-1):t);
                const ps=ts.map(t=>at(t,branch));path(ps,ts,branch);
                if(s.sector || s.filled) {
                    if(s.sector)path([ps[0],s.p,ps.at(-1)]);
                    const anchor=s.sweep!==undefined&&!s.sector?ps[0]:s.p;
                    for(let i=anchor===ps[0]?2:1;i<ps.length;i++)faces.push(anchor,ps[i-1],ps[i]);
                }
            }
        }
        if(s.kind==='polygon' || s.family==='polyhedron') {
            const edges=new Set();
            for(const [index,f] of (s.faces||[s]).entries()) {
                face(f.vertices,f.triangles,index+1);
                f.vertices.forEach((p,i)=>{
                    const q=f.vertices[(i+1)%f.vertices.length], key=[p.join(','),q.join(',')].sort().join('/');
                    if(!edges.has(key)) {edges.add(key);path([p,q]);}
                });
            }
        }
        if(s.kind==='solid' && s.axes) {
            const [a,b,c]=s.axes, at=(u,v)=>add(s.p,m.fromAxes(s,[a*Math.cos(u)*Math.sin(v),b*Math.sin(u)*Math.sin(v),c*Math.cos(v)]));
            let prev=null;
            for(let i=0;i<=24;i++) {
                const v=i/24*Math.PI, ring=samples(48,t=>at(TAU*t,v));
                if(prev) for(let j=0;j<48;j++) faces.push(prev[j],prev[j+1],ring[j],ring[j],prev[j+1],ring[j+1]);
                prev=ring;
            }
        }
        if(s.kind==='solid' && ['cone','cylinder'].includes(s.family)) {
            const top=move(s.p,s.axisStep||s.n,s.h), r=s.r;
            const bottom=samples(64,t=>world(s,r*Math.cos(TAU*t),r*Math.sin(TAU*t)));
            const upper=bottom.map(p=>s.family==='cone'?top:move(p,s.axisStep||s.n,s.h));
            path(bottom);if(s.family!=='cone') path(upper);
            for(let i=0;i<64;i++) {
                faces.push(s.p,bottom[i+1],bottom[i],bottom[i],bottom[i+1],upper[i]);
                if(s.family!=='cone') faces.push(top,upper[i],upper[i+1],upper[i],bottom[i+1],upper[i+1]);
            }
        }
        if(s.kind==='section') for(const ps of s.paths) {if(ps.length===1)dots.push(ps[0]);else path(ps);}
        const geometry={paths,faces,faceIds,dots};
        return box?ArchSpatialBounds.clipGeometry(geometry,box):geometry;
    }
    // Planes, full lines, rays, hyperbolas and parabolas are bounded by the box itself.
    // Every other shape is finite and only meets the box through the final clip.
    function reachesBox(s) {
        return s.kind==='plane' || s.kind==='line' && s.mode!=='segment' && s.mode!=='vector' ||
            s.kind==='conic' && (s.family==='hyperbola' || s.family==='parabola');
    }
    const emptyGeometry=Object.freeze({faces:[],faceIds:[],paths:[],dots:[]});
    function extent(g) {
        const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
        let finite=true;
        const grow=p=>{
            for(let i=0;i<3;i++) {
                const v=p[i];
                if(!Number.isFinite(v)) {finite=false;continue;}
                if(v<lo[i])lo[i]=v;
                if(v>hi[i])hi[i]=v;
            }
        };
        g.faces.forEach(grow);
        for(const path of g.paths)path.pts.forEach(grow);
        g.dots.forEach(grow);
        return {lo,hi,finite};
    }
    // 'inside' and 'outside' give exactly what clipGeometry would; null means clip against this box.
    function placement({lo,hi,finite},b) {
        if(!finite)return null;
        if(lo[0]>hi[0])return 'inside';
        let inside=true;
        for(let i=0;i<3;i++) {
            if(hi[i]<b.min[i]-1e-6 || lo[i]>b.max[i]+1e-6)return 'outside';
            if(lo[i]<b.min[i]-1e-8 || hi[i]>b.max[i]+1e-8)inside=false;
        }
        return inside?'inside':null;
    }
    // Planes that hold a noticeable share of a shape's faces: polyhedron faces, the base of a cone or cylinder.
    // The transparency pass uses them to find faces of different objects that lie in one plane.
    function facePlanes(faces) {
        const found=new Map();
        let total=0;
        for(let i=0;i+2<faces.length;i+=3) {
            const a=faces[i],n=m.cross(sub(faces[i+1],a),sub(faces[i+2],a)),area=norm(n);
            if(!(area>1e-14))continue;
            total+=area;
            const k=[0,1,2].reduce((best,j)=>Math.abs(n[j])>Math.abs(n[best])?j:best,0);
            const u=mul(n,(n[k]<0?-1:1)/area),d=dot(u,a);
            const key=u.map(v=>Math.round(v*1e5)).join(',')+','+Math.round(d*1e5);
            const hit=found.get(key);
            if(hit)hit.area+=area;
            else found.set(key,{n:u,d,area});
        }
        return [...found.values()].filter(p=>p.area>=total*.05).sort((a,b)=>b.area-a.area).slice(0,12).map(({n,d})=>({n,d}));
    }
    function programs(gl) {
        // layer: per-object view-space offset that separates coplanar objects by drawing order.
        // scene: offset position, so faces and strokes are clipped to the box like the core shaders.
        const vertex=`attribute vec3 pos,other; attribute float side; uniform vec4 color; varying lowp vec4 tint; uniform mat4 mvp; uniform vec3 units,offset,layer;
            varying mediump float shade; varying highp vec3 scene; uniform vec2 size; uniform float weight,depthBias; uniform mediump int mode;
            ${archPointLighting}
            void main(){tint=color;if(mode==2)tint.rgb=pointColor(tint.rgb,other,mvp);shade=mode==0 ? 0.79+0.21*abs(dot(normalize(other),normalize(vec3(0.4,-0.54,0.78)))) : 1.;scene=pos/units-offset+layer;vec4 a=mvp*vec4(scene,1.); gl_Position=a; gl_Position.z-=a.w*depthBias; gl_PointSize=weight;
            if(mode==1){vec4 b=mvp*vec4(other/units-offset+layer,1.);vec2 diff=(b.xy/b.w-a.xy/a.w)*size;
            vec2 perp=vec2(-diff.y,diff.x)/max(length(diff),0.001);gl_Position.xy+=side*weight*perp/size*a.w;}}`;
        const frag=`precision mediump float; varying mediump float shade; varying lowp vec4 tint;uniform mediump int mode;
            #ifdef GL_FRAGMENT_PRECISION_HIGH
            varying highp vec3 scene; uniform highp float bounds;
            #else
            varying mediump vec3 scene; uniform mediump float bounds;
            #endif
            void main(){if(mode==2 && !gl_FrontFacing)discard;
            if(mode!=2 && any(greaterThan(abs(scene),vec3(bounds))))discard;
            gl_FragColor=vec4(tint.rgb*shade,tint.a);}`;
        const program=linkProgram(gl,vertex,frag);
        const uni=Object.fromEntries(['mvp','units','offset','layer','bounds','size','weight','mode','color','depthBias'].map(n=>[n,gl.getUniformLocation(program,n)]));
        const attr=Object.fromEntries(['pos','other','side'].map(n=>[n,gl.getAttribLocation(program,n)]));
        return {program,uni,attr};
    }
    function linkProgram(gl,vertex,frag) {
        const program=gl.createProgram();
        for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,frag]]) {
            const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
            if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program,shader);gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        return program;
    }
    function range(values,stride) {
        if(!values.length)return null;
        const cpu=values instanceof Float32Array?values:new Float32Array(values);
        return {id:null,count:cpu.length/stride,stride,cpu};
    }
    const dashPatterns={long:[20,15],short:[10,10],dotted:[2,8]};
    function strokeBuffer(geom,spans,units,pixelSize,dash) {
        const strokes=[],pattern=dashPatterns[dash];
        function stroke(a,b) {
            const dir=sub(b,a),length=Math.max(...dir.map((x,i)=>Math.abs(x)/spans[i]));
            const count=Math.max(1,Math.ceil(48*length));
            let first=a;
            for(let j=1;j<=count;j++) {
                const last=j===count?b:move(a,dir,j/count);
                strokes.push(...first,...last,1,...first,...last,-1,...last,...first,-1,...last,...first,-1,...first,...last,-1,...last,...first,1);
                first=last;
            }
        }
        for(const {pts} of geom.paths) {
            let phase=0;
            for(let i=1;i<pts.length;i++) {
                const a=pts[i-1],b=pts[i];
                if(!pattern){stroke(a,b);continue;}
                const dir=sub(b,a),pixels=Math.hypot(...dir.map((x,k)=>x/units[k]))/pixelSize;
                if(!(pixels>0))continue;
                const period=pattern[0]+pattern[1];
                for(let start=-phase;start<pixels;start+=period) {
                    const lo=Math.max(0,start),hi=Math.min(pixels,start+pattern[0]);
                    if(hi>lo)stroke(move(a,dir,lo/pixels),move(a,dir,hi/pixels));
                }
                phase=(phase+pixels)%period;
            }
        }
        return range(strokes,7);
    }
    // All point types use the same unit sphere. Its diameter matches the point size at the view centre.
    const ballNormals=[];
    for(let i=0;i<6;i++)for(let j=0;j<16;j++) {
        const normal=(lat,lon)=>{
            const t=(lat/6-.5)*Math.PI,u=lon*TAU/16;
            return [Math.cos(t)*Math.cos(u),Math.cos(t)*Math.sin(u),Math.sin(t)];
        };
        const a=normal(i,j),b=normal(i,j+1),c=normal(i+1,j),d=normal(i+1,j+1);
        if(i>0)ballNormals.push(a,b,c);
        if(i<5)ballNormals.push(c,b,d);
    }
    function ballBuffer(dots,units,radius) {
        const cpu=new Float32Array(dots.length*ballNormals.length*6);
        let k=0;
        for(const p of dots)for(const n of ballNormals) {
            for(let i=0;i<3;i++)cpu[k++]=p[i]+n[i]*units[i]*radius;
            cpu.set(n,k);k+=3;
        }
        return range(cpu,6);
    }
    function buffers(geom,shape,box,partition) {
        // Same subdivision as before, without allocating a vector per step: flat faces are split at their
        // longest edge (measured relative to the box) until every edge is below 1/detail of the box.
        const s0=box.max[0]-box.min[0],s1=box.max[1]-box.min[1],s2=box.max[2]-box.min[2];
        const flat=shape.kind==='plane'||shape.kind==='polygon'||shape.family==='polyhedron'||shape.kind==='conic';
        const detail=shape.kind==='conic'?18:28, limit=1/detail;
        let out=new Float32Array(6*256), size=0;
        function vertex(x,y,z,normal) {
            if(size+6>out.length) {const grown=new Float32Array(out.length*2);grown.set(out);out=grown;}
            if(shape.axes) normal=m.fromAxes(shape,m.toAxes(shape,sub([x,y,z],shape.p)).map((v,k)=>v/(shape.axes[k]**2)));
            out[size++]=x;out[size++]=y;out[size++]=z;
            out[size++]=normal[0];out[size++]=normal[1];out[size++]=normal[2];
        }
        const edge=(ax,ay,az,bx,by,bz)=>Math.max(Math.abs(ax-bx)/s0,Math.abs(ay-by)/s1,Math.abs(az-bz)/s2);
        function triangle(ax,ay,az,bx,by,bz,cx,cy,cz,normal,budget) {
            if(budget) {
                const ab=edge(ax,ay,az,bx,by,bz),bc=edge(bx,by,bz,cx,cy,cz),ca=edge(cx,cy,cz,ax,ay,az),longest=Math.max(ab,bc,ca);
                if(longest>limit) {
                    // Rotate so that a-b is the longest edge, as the original [a,b,c] rotation did.
                    if(ab!==longest) {
                        if(bc===longest) {const tx=ax,ty=ay,tz=az;ax=bx;ay=by;az=bz;bx=cx;by=cy;bz=cz;cx=tx;cy=ty;cz=tz;}
                        else {const tx=cx,ty=cy,tz=cz;cx=bx;cy=by;cz=bz;bx=ax;by=ay;bz=az;ax=tx;ay=ty;az=tz;}
                    }
                    const mx=(ax+bx)*.5,my=(ay+by)*.5,mz=(az+bz)*.5;
                    triangle(ax,ay,az,mx,my,mz,cx,cy,cz,normal,budget-1);
                    triangle(mx,my,mz,bx,by,bz,cx,cy,cz,normal,budget-1);
                    return;
                }
            }
            vertex(ax,ay,az,normal);vertex(bx,by,bz,normal);vertex(cx,cy,cz,normal);
        }
        const faces=geom.faces, budget=flat&&!partition?12:0;
        for(let i=0;i+2<faces.length;i+=3) {
            const a=faces[i],b=faces[i+1],c=faces[i+2], normal=m.cross(sub(b,a),sub(c,a));
            if(norm(normal)<1e-14)continue;
            triangle(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2],normal,budget);
        }
        return [range(out.slice(0,size),6),null,null];
    }
    // The draw matrix uses engine.get3DNearPlane(); picking keeps the historical 0.1 near plane.
    const rayNear=0.1, farPlane=1000;
    const ndcDepth=(near,distance)=>(farPlane+near)/(farPlane-near)-2*farPlane*near/((farPlane-near)*distance);
    function camera(engine,mvp,vp) {
        const rect=engine.canvas.getBoundingClientRect(), units=[engine.scaleX3D,engine.scaleY3D,engine.scaleZ3D];
        const near=engine.get3DNearPlane?.() ?? rayNear;
        // NDC depth biases scale with the depth slope, so their world-space effect stays the same.
        const depthScale=(near/(farPlane-near))/(rayNear/(farPlane-rayNear));
        return {mvp,units,offset:[engine.offset3D.x,engine.offset3D.y,engine.offset3D.z||0],near,depthScale,
            x:rect.left+vp.x,y:rect.top+rect.height-vp.y-vp.h,w:vp.w,h:vp.h,rect};
    }
    function transform(matrix,p) {
        return [0,1,2,3].map(row=>p.reduce((sum,x,i)=>sum+x*matrix[i*4+row],0));
    }
    function invert(matrix) {
        const a=Array.from({length:4},(_,r)=>Array.from({length:8},(_,c)=>c<4?matrix[c*4+r]:Number(c-4===r)));
        for(let i=0;i<4;i++) {
            let k=i;for(let j=i+1;j<4;j++) if(Math.abs(a[j][i])>Math.abs(a[k][i])) k=j;
            if(Math.abs(a[k][i])<1e-12) return null;
            [a[i],a[k]]=[a[k],a[i]];
            const v=a[i][i];a[i]=a[i].map(x=>x/v);
            for(let j=0;j<4;j++) if(j!==i) {const f=a[j][i];a[j]=a[j].map((x,k)=>x-f*a[i][k]);}
        }
        return Array.from({length:16},(_,i)=>a[i%4][4+Math.floor(i/4)]);
    }
    function project(cam,p) {
        const v=transform(cam.mvp,[...p.map((x,i)=>x/cam.units[i]-cam.offset[i]),1]);
        // w is the view depth; keep the historical visible range [0.1, 1000] whatever the draw near plane is.
        if(!(v[3]>=rayNear && v[3]<=farPlane)) return null;
        return [cam.x+(1+v[0]/v[3])*cam.w/2, cam.y+(1-v[1]/v[3])*cam.h/2,v[2]/v[3],v[3]];
    }
    function ray(engine,x,y) {
        const cam=states.get(engine)?.cam;
        if(!cam) return null;
        const inv=invert(cam.mvp);
        if(!inv) return null;
        const unproject=z=>{
            const v=transform(inv,[(x-cam.x)*2/cam.w-1,1-(y-cam.y)*2/cam.h,z,1]);
            return cam.units.map((unit,i)=>(v[i]/v[3]+cam.offset[i])*unit);
        };
        // Start the ray at depth 0.1 as before, even when the draw near plane is further out.
        const p=unproject(ndcDepth(cam.near ?? rayNear,rayNear));return {p,d:m.unit(sub(unproject(1),p))};
    }
    function projectPlane(engine,plane,x,y) {
        const r=ray(engine,x,y),den=r?dot(r.d,plane.n):0;
        if(Math.abs(den)<1e-9)return null;
        const t=dot(sub(plane.p,r.p),plane.n)/den;
        return t>=0?move(r.p,r.d,t):null;
    }
    // While a creation tool is active the XY plane is drawn as a translucent floor (through the transparency
    // pass, so it sorts against every other surface) and taps cannot pick objects behind it.
    const creatingXY=engine=>engine.is3DMode && engine.gridStyle!=='hidden' && typeof ArchSpatialUI!=='undefined' && !!ArchSpatialUI.creating?.(engine);
    const floorPlane={kind:'plane',n:[0,0,1],p:[0,0,0]};
    function xyFloor(engine) {
        if(!creatingXY(engine))return null;
        const b=ArchSpatialBounds.box(engine);
        if(b.min[2]>0 || b.max[2]<0)return null;
        const [x0,y0]=b.min,[x1,y1]=b.max, key=[x0,y0,x1,y1].join(',');
        let data=xyFloor.cache?.key===key?xyFloor.cache.data:null;
        if(!data) {
            const v=[[x0,y0],[x1,y0],[x1,y1],[x0,y0],[x1,y1],[x0,y1]];
            data=new Float32Array(v.flatMap(([x,y])=>[x,y,0,0,0,1]));xyFloor.cache={key,data};
        }
        const color=engine.isDarkModeActive?[.36,.42,.48,.42]:[.6,.66,.72,.38];
        return {data,stride:6,color,kind:ArchSpatialAlphaModes.SHAPE,weight:0,plane:floorPlane,planes:[floorPlane],layer:0};
    }
    // Where the tap ray meets the visible XY plane: the side the camera is on, or null if it misses.
    function xyOccluder(engine,x,y) {
        if(!creatingXY(engine))return null;
        const r=ray(engine,x,y);
        if(!r || Math.abs(r.d[2])<1e-12)return null;
        const t=-r.p[2]/r.d[2];if(!(t>0))return null;
        const b=ArchSpatialBounds.box(engine);
        if(!ArchSpatialBounds.contains(move(r.p,r.d,t),b))return null;
        return {side:r.d[2]<0?1:-1,tol:(b.max[2]-b.min[2])*1e-6};
    }
    const behindXY=(occluder,world)=>!!(occluder && world && world[2]*occluder.side<-occluder.tol);
    function draw(engine,mvp,vp,preview=true,translucent=[],eye=[0,0,1]) {
        const gl=engine.gl, records=engine.entries.filter(entry=>entry.spatial && entry.isMeaningful && entry.spatialShape && engine.isSceneEntryVisible(entry));
        const drafts=preview?window.ArchKeyboardPreview?.pointLists?.() || []:[];
        for(const source of (drafts.length?engine.entries.concat(drafts):engine.entries)) {
            const list=source.type==='point_list';
            if(source.spatial || !list && (source.type!=='geometry'||!engine.overlayDrawingEnabled) || !engine.isSceneEntryVisible(source))continue;
            const s=list?ArchSpatial.listShape(source):ArchSpatial.lifted(source);if(!s)continue;
            let ref=overlays.get(source);
            if(!ref || ref.original!==s) {
                const planar=!list||source.listDimension!==3;
                ref={source,original:s,overlay2D:planar,plotList:list,readonly:true,name:source.autoNumber||source.name,spatialShape:{...s,overlay2D:planar}};
                overlays.set(source,ref);
            }
            Object.assign(ref,{color:source.color,thickness:source.thickness,lineDash:source.lineDash,labelMode:source.labelMode,labelText:source.labelText,showCoordinates:source.showCoordinates});
            records.push(ref);
        }
        // Ordered drawing: draw in the engine's scene order, which follows the sidebar once it was reordered.
        if(engine.orderedDrawingEnabled) {
            engine.getSceneDrawOrder();
            const position=engine._sceneDrawCustom && engine._sceneDrawPosition;
            if(position) {const at=r=>position.get(r.overlay2D || r.plotList?r.source:r) ?? Number.MAX_SAFE_INTEGER;records.sort((a,b)=>at(a)-at(b));}
        }
        const ghost=engine.spatialPreview;
        if(ghost) records.push(ghost);
        if(engine.spatialGuide)records.push(engine.spatialGuide);
        let state=states.get(engine);
        if(!state) {state={cache:new Map()};states.set(engine,state);}
        state.cam=camera(engine,mvp,vp);
        const selection=engine.spatialFaceHover || engine.spatialFaceChoice;
        if(selection) {
            const host=records.find(e=>e.spatial && e.name===selection.name);
            const face=host?.spatialShape?.faces?.[selection.index-1];
            if(face) {
                if(state.markedFace?.source!==face)state.markedFace={source:face,spatialShape:{...face,sectionBoundary:true},
                    name:'',labelMode:'none',thickness:2,color:{h:9,s:85,b:92,a:48}};
                state.markedFace.host=host;
                records.push(state.markedFace);
            }
        } else state.markedFace=null;
        // Drawing-order offsets supplied by the engine for this frame. Overlays follow their source entry,
        // a marked face follows its solid, and previews or guides sit on the top layer.
        const layers=engine._sceneLayers3D;
        const layerOf=e=>{
            if(!layers)return 0;
            const owner=e.host || (e.overlay2D || e.plotList ? e.source : e);
            return layers.shift.get(owner) ?? layers.top;
        };
        const live=new Set(records);
        function dispose(record) {record.buffers.forEach(b=>{if(b?.id)gl.deleteBuffer(b.id);});}
        for(const [e,r] of state.cache) if(!live.has(e)) {dispose(r);state.cache.delete(e);}
        const floor=xyFloor(engine);
        if(floor)translucent.push(floor);
        if(!records.length && !translucent.length && !state.alpha)return;
        if(!state.shader) state.shader=programs(gl);
        const {program,uni,attr}=state.shader, cam=state.cam,dpr=window.devicePixelRatio||1;
        const box=ArchSpatialBounds.box(engine), boxKey=[...box.min,...box.max].join(',');
        const reach=Math.max(...box.max.map(Math.abs),...box.min.map(Math.abs))*1.8;
        const previousProgram=gl.getParameter(gl.CURRENT_PROGRAM), previousBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        const previousElements=gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
        const blend=gl.isEnabled(gl.BLEND),depth=gl.getParameter(gl.DEPTH_WRITEMASK),cull=gl.isEnabled(gl.CULL_FACE);
        const blendFactors=[gl.BLEND_SRC_RGB,gl.BLEND_DST_RGB,gl.BLEND_SRC_ALPHA,gl.BLEND_DST_ALPHA].map(x=>gl.getParameter(x));
        gl.useProgram(program);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.uniformMatrix4fv(uni.mvp,false,mvp);gl.uniform3fv(uni.units,cam.units);gl.uniform3fv(uni.offset,cam.offset);gl.uniform2f(uni.size,vp.w*dpr,vp.h*dpr);
        gl.uniform1f(uni.bounds,engine.bounds3D+1e-5*Math.max(1,engine.bounds3D));
        const partitionPlane=records.find(e=>{
            if(e.spatialShape.kind!=='plane'||!e.color)return false;
            const {h,s,b,a}=e.color,alpha=engine.hsbToRgbaArray(h,s,b,a)[3];
            return alpha>0&&alpha<.9999;
        });
        const pixelSize=2*engine.camera3D.rho*Math.tan(engine.get3DFieldOfView()/2)/vp.h;
        // Panning moves the box but not its size. Finite shapes are built once without clipping;
        // only those crossing the box are clipped again, and GPU buffers depend on the box size alone.
        const spans=sub(box.max,box.min), built=spans.join(',')+'|'+cam.units.join(',');
        // While the box is panned, moved along z or zoomed and nothing is playing or running
        // (engine._deferred3DRebuild), shapes keep the geometry built for the previous box, like the cached
        // math meshes. Only new or changed shapes are built; everything is rebuilt when the gesture ends.
        const frozen=!!engine._deferred3DRebuild, units=cam.units.join(',');
        for(const e of records) {
            const s=e.spatialShape, partition=e===partitionPlane;
            let record=state.cache.get(e);
            if(record && record.s!==s) {dispose(record);record=null;}
            if(!record) {record={s,buffers:[]};state.cache.set(e,record);}
            if(frozen && record.geom)continue;
            let geom=null;
            if(reachesBox(s)) {
                if(record.clip!==boxKey) {record.clip=boxKey;geom=drawing(s,reach,box);}
            } else {
                const head=s.kind==='line' && s.mode==='vector'?Math.min(norm(s.d)*0.16,reach*.04):0;
                if(!record.raw || record.head!==head) {
                    record.raw=drawing(s,reach,null);record.head=head;record.clip=null;
                    record.extent=extent(record.raw);
                }
                const clip=placement(record.extent,box) || boxKey;
                if(record.clip!==clip) {
                    record.clip=clip;
                    geom=clip==='inside'?record.raw:clip==='outside'?emptyGeometry:ArchSpatialBounds.clipGeometry(record.raw,box);
                }
            }
            if(geom) {record.geom=geom;record.built=null;record.facePlanes=null;}
            if(record.built!==built || record.partition!==partition) {
                dispose(record);
                record.buffers=buffers(record.geom,s,box,partition);
                record.built=built;record.partition=partition;record.strokeKey=null;record.radius=undefined;
            }
            const dash=e.lineDash||'solid',key=dashPatterns[dash]?dash+':'+pixelSize:dash;
            if(record.strokeKey!==key && record.geom.paths.length) {
                if(record.buffers[1]?.id)gl.deleteBuffer(record.buffers[1].id);
                record.buffers[1]=strokeBuffer(record.geom,spans,cam.units,pixelSize,dash);
                record.strokeKey=key;
            }
        }
        const {SHAPE,STROKE,POINT,LOCUS}=ArchSpatialAlphaModes;
        for(let mode=0;mode<=2;mode++) {
            gl.uniform1i(uni.mode,mode);gl.depthMask(true);
            for(const e of records) {
                const rec=state.cache.get(e);
                if(e.thickness===0 && mode!==0)continue;
                const planarFace=mode===0 && e.overlay2D && e.spatialShape.kind==='polygon';
                const fill=planarFace?e.source.gammaPolygonFill:undefined;
                if(planarFace && fill===null)continue;
                const selected=engine.spatialSelection===e.name || engine.spatialHover===e.name || engine.spatialPicking?.includes(e.name);
                if(mode===2 && rec.geom.dots.length) {
                    const radius=(6+(e.thickness??3)+(selected?3:0))*pixelSize/2;
                    if(rec.radius!==radius || rec.ballUnits!==units && !frozen) {
                        if(rec.buffers[2]?.id)gl.deleteBuffer(rec.buffers[2].id);
                        rec.buffers[2]=ballBuffer(rec.geom.dots,cam.units,radius);rec.radius=radius;rec.ballUnits=units;
                    }
                }
                const buf=rec.buffers[mode];
                if(!buf)continue;
                const customFill=fill && typeof fill==='object' && [fill.h,fill.s,fill.b].every(Number.isFinite);
                const col=customFill?fill:e.color || {h:56,s:80,b:76,a:0};
                const disk=ArchSpatial.canFillInterior(e.source||e);
                const rgba=engine.hsbToRgbaArray(col.h,col.s,col.b,col.a,false,mode===0&&disk?ArchSpatial.circleFillOpacityScale:1);
                if(planarFace && !customFill)rgba[3]*=.38;
                if(rgba[3]<=0)continue;
                if(selected && mode===0 && !disk)rgba[3]+=0.12*(1-rgba[3]);
                const weight=((mode===2?6:0.5)+(e.thickness??3)+(selected?3:0))*dpr;
                const lift=layerOf(e);
                if(rgba[3]<0.9999) {
                    const kind=mode===0?SHAPE:mode===2?POINT:e.spatialShape.intersectionLocus?LOCUS:STROKE;
                    const s=e.spatialShape;
                    const plane=mode===0 && ['plane','polygon','conic'].includes(s.kind)?s:null;
                    // Planes are passed without the layer offset; the transparency pass adds it back.
                    let planes;
                    if(mode===0) {
                        if(plane) planes=[plane];
                        else planes=rec.facePlanes ||= facePlanes(rec.geom.faces);
                    }
                    // Data are in math units; the transparency pass adds the layer offset on the GPU.
                    translucent.push({data:buf.cpu,stride:buf.stride,color:rgba,kind,weight,plane,planes,layer:lift});
                    continue;
                }
                gl.uniform3f(uni.layer,lift,lift,lift);
                gl.uniform4fv(uni.color,rgba);
                // Keep the solved line visible at the sampled surface without painting over unrelated foreground objects.
                gl.uniform1f(uni.depthBias,mode>0&&e.spatialShape.intersectionLocus?0.000008*cam.depthScale:0);
                gl.uniform1f(uni.weight,weight);
                if(!buf.id)buf.id=engine.createBuffer(buf.cpu);
                gl.bindBuffer(gl.ARRAY_BUFFER,buf.id);
                gl.enableVertexAttribArray(attr.pos);gl.vertexAttribPointer(attr.pos,3,gl.FLOAT,false,buf.stride*4,0);
                for(const [loc,count,offset] of [[attr.other,3,12],[attr.side,1,24]]) {
                    if(mode===1 || loc===attr.other) {gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,count,gl.FLOAT,false,buf.stride*4,offset);}
                    else gl.disableVertexAttribArray(loc);
                }
                gl.drawArrays(gl.TRIANGLES,0,buf.count);
            }
        }
        Object.values(attr).forEach(i=>gl.disableVertexAttribArray(i));
        if(translucent.length && !state.alpha)state.alpha=createSpatialTransparency(gl,linkProgram);
        if(state.alpha)state.alpha.draw(translucent,cam,mvp,vp.w*dpr,vp.h*dpr,eye,engine.bounds3D);
        gl.depthMask(depth);gl.blendFuncSeparate(...blendFactors);if(!blend) gl.disable(gl.BLEND);if(cull) gl.enable(gl.CULL_FACE);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,previousElements);
        gl.bindBuffer(gl.ARRAY_BUFFER,previousBuffer);gl.useProgram(previousProgram);
    }
    function pointHitRadius(engine) {
        return Math.max(15,engine.getGeometrySnapTolerancePixels());
    }
    function hitsPoint(engine,p,x,y) {
        const cam=states.get(engine)?.cam, q=cam&&project(cam,p);
        return !!q && Math.hypot(q[0]-x,q[1]-y)<=pointHitRadius(engine);
    }
    function movementArrows(engine,ctx,cam,hint) {
        const center=project(cam,hint.p);
        if(!center)return;
        const size=2*Math.tan(engine.get3DFieldOfView()/2)*center[3]/cam.h;
        const axes=hint.axis==='z'?[2]:[0,1], faces=[];
        const vertical=project(cam,move(hint.p,[0,0,1],size*cam.units[2]*46));
        const endOn=hint.axis==='z' && (!vertical || Math.hypot(vertical[0]-center[0],vertical[1]-center[1])<5);
        const light=m.unit([-.4,-.65,.8]), dark=engine.isDarkModeActive;
        function vertex(delta) {
            if(endOn)return [center[0]+delta[0],center[1]-delta[2]+.2*delta[1],center[2]+delta[1]*1e-5];
            return project(cam,hint.p.map((v,i)=>v+delta[i]*size*cam.units[i]));
        }
        function face(points,normal) {
            if(points.some(p=>!p))return;
            const shade=Math.round((dark?154:105)+(dark?42:37)*dot(normal,light));
            faces.push({points,shade,depth:points.reduce((sum,p)=>sum+p[2],0)/points.length});
        }
        for(const axis of axes)for(const sign of [-1,1]) {
            const along=[0,0,0], across=(axis+1)%3, up=(axis+2)%3;
            along[axis]=sign;
            const ring=(length,radius)=>Array.from({length:10},(_,i)=>{
                const offset=mul(along,length), angle=i*TAU/10;
                offset[across]=radius*Math.cos(angle);offset[up]=radius*Math.sin(angle);
                return vertex(offset);
            });
            const start=ring(8,2.4),shaft=ring(27,2.4),head=ring(26,6),tip=vertex(mul(along,46));
            face(head,mul(along,-1));
            for(let i=0;i<10;i++) {
                const next=(i+1)%10, a=(i+.5)*TAU/10, normal=[0,0,0];
                normal[across]=Math.cos(a);normal[up]=Math.sin(a);
                face([start[i],shaft[i],shaft[next],start[next]],normal);
                face([head[i],tip,head[next]],m.unit(move(normal,along,.3)));
            }
        }
        ctx.save();ctx.beginPath();ctx.rect(cam.x-cam.rect.left,cam.y-cam.rect.top,cam.w,cam.h);
        ctx.arc(center[0]-cam.rect.left,center[1]-cam.rect.top,6,0,TAU);ctx.clip('evenodd');
        for(const {points,shade} of faces.sort((a,b)=>b.depth-a.depth)) {
            ctx.fillStyle=ctx.strokeStyle='rgb('+shade+' '+shade+' '+shade+')';ctx.lineWidth=.45;
            ctx.beginPath();
            points.forEach((p,i)=>{const x=p[0]-cam.rect.left,y=p[1]-cam.rect.top;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
            ctx.closePath();ctx.fill();ctx.stroke();
        }
        ctx.restore();
    }
    function labels(engine,indicator) {
        const state=states.get(engine);
        if(!state)return;
        const measures=engine.overlayDrawingEnabled?engine.entries.filter(e=>!e.spatial && e.type==='geometry' && e.isMeaningful &&
            ['length','angle','area'].includes(e.geometryType) && Number.isFinite(e.value) && engine.isSceneEntryVisible(e)):[];
        if(!state.cache.size && !measures.length)return;
        const ctx=engine.axisCtx, cam=state.cam, dpr=window.devicePixelRatio||1;
        ctx.save();ctx.scale(dpr,dpr);ctx.beginPath();ctx.rect(cam.x-cam.rect.left,cam.y-cam.rect.top,cam.w,cam.h);ctx.clip();
        if(indicator)movementArrows(engine,ctx,cam,indicator);
        // Point labels at 160% of the former 13px; the offset from the dot grows with them.
        ctx.font='bold 20.8px system-ui';ctx.fillStyle=engine.isDarkModeActive?'#eff9ff':'#184253';
        for(const [e,r] of state.cache) {
            if(engine.showPointLabels===false && !engine.isDraggedPointLabel(e) || r.s.kind!=='point' || !r.geom.dots.length) continue;
            // A 2D point shown in the 3D view keeps its two coordinates.
            const text=engine.pointLabelText(e,e.overlay2D||r.s.overlay2D?r.s.p.slice(0,2):r.s.p);
            if(!text) continue;
            const pos=project(cam,r.s.p);
            if(pos) ctx.fillText(text,pos[0]-cam.rect.left+10,pos[1]-cam.rect.top-10);
        }
        ctx.font='bold 13px system-ui';
        const bbox=measures.length?ArchSpatialBounds.box(engine):null;
        for(const e of measures) {
            const get=name=>typeof name==='string'?ArchSpatial.shape(engine,name)?.p:null;
            let anchor,text;
            if(e.geometryType==='length') {
                const a=get(e.p1Name),b=get(e.p2Name);if(!a||!b)continue;
                anchor=m.mean([a,b]);text='l='+Number(e.value.toPrecision(4));
            } else if(e.geometryType==='angle') {
                anchor=get(e.vertexName);text=Number(e.value.toFixed(1))+'°';
            } else {
                const pts=(e.pointNames||[]).map(get);if(!pts.length||pts.some(p=>!p))continue;
                anchor=m.mean(pts);text='S='+Number(e.value.toPrecision(4));
            }
            if(!anchor||!ArchSpatialBounds.contains(anchor,bbox))continue;
            const q=project(cam,anchor);if(q)ctx.fillText(text,q[0]-cam.rect.left+13,q[1]-cam.rect.top+17);
        }
        // A point being moved shows its coordinates in its own label; the boxed readout stays for new points.
        const hint=typeof ArchSpatialUI==='object' && ArchSpatialUI.draggedPoint(engine)?null:engine.spatialPositionHint;
        if(hint) {
            const q=project(cam,hint.p);
            if(q) {
                const text=hint.axis.toUpperCase()+'   ('+hint.p.map(v=>Number(v.toFixed(2))).join(', ')+')';
                const w=ctx.measureText(text).width+12, x=clamp(q[0]-cam.rect.left+12,cam.x-cam.rect.left,cam.x-cam.rect.left+cam.w-w);
                const y=clamp(q[1]-cam.rect.top-61,cam.y-cam.rect.top,cam.y-cam.rect.top+cam.h-22);
                ctx.fillStyle=engine.isDarkModeActive?'rgba(25,35,40,.92)':'rgba(248,252,253,.94)';
                ctx.fillRect(x,y,w,22);ctx.fillStyle=engine.isDarkModeActive?'#deeff6':'#184253';ctx.fillText(text,x+6,y+15);
            }
        }
        ctx.restore();
    }
    function pick(engine,x,y,accept=()=>true,nearestPath=false,mode='object') {
        const state=states.get(engine);if(!state) return null;
        const cam=state.cam, candidates=[];
        for(const [e,rec] of state.cache) {
            if((!e.spatial && !e.overlay2D && !e.plotList) || e.plotList&&!e.source.autoNumber || !accept(e) || e.autoSpatialPlane && !engine.getEffectiveVisibility(e)) continue;
            const {geom}=rec;
            if(mode==='disk' && ArchSpatial.isBaseEllipse(rec.s)) {
                const s=rec.s,p=projectPlane(engine,s,x,y),q=p&&project(cam,p);
                const local=p&&m.local(s,p);
                if(q && ArchSpatialBounds.contains(p,ArchSpatialBounds.box(engine)) && Math.hypot(local[0]/s.a,local[1]/s.b)<=1)
                    candidates.push({e,priority:2,d:0,z:q[2],world:p});
            }
            if(mode==='vertex') {
                for(const [i,p] of (rec.s.vertices||[]).entries()) {
                    if(!ArchSpatialBounds.contains(p,ArchSpatialBounds.box(engine)))continue;
                    const q=project(cam,p);if(!q)continue;
                    const d=Math.hypot(x-q[0],y-q[1]);
                    if(d<=pointHitRadius(engine))candidates.push({e,priority:0,d,z:q[2],vertexIndex:i+1,world:p});
                }
                continue;
            }
            for(const p of geom.dots) {
                const a=project(cam,p);if(!a)continue;
                const d=Math.hypot(x-a[0],y-a[1]);if(d<=pointHitRadius(engine))candidates.push({e,priority:0,d,z:a[2],world:p});
            }
            if(mode!=='face')for(const {pts,ts,branch} of geom.paths) {
                let a=project(cam,pts[0]);
                for(let i=1;i<pts.length;i++) {
                    const b=project(cam,pts[i]);
                    if(a&&b) {
                        const dx=b[0]-a[0],dy=b[1]-a[1], t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
                        const d=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
                        if(d<11 || nearestPath && ts) {
                            const along=t*a[3]/((1-t)*b[3]+t*a[3]);
                            candidates.push({e,priority:1,d,z:a[2]+t*(b[2]-a[2]),param:ts?ts[i-1]+along*(ts[i]-ts[i-1]):null,branch,
                                world:move(pts[i-1],sub(pts[i],pts[i-1]),along)});
                        }
                    }
                    a=b;
                }
            }
            for(let i=0;i<geom.faces.length;i+=3) {
                const a=project(cam,geom.faces[i]),b=project(cam,geom.faces[i+1]),c=project(cam,geom.faces[i+2]);
                if(!a||!b||!c) continue;
                const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
                if(Math.abs(d)<1e-6) continue;
                const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d;
                const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;
                if(u>=-1e-9&&v>=-1e-9&&u+v<=1+1e-9) {
                    const w=[u/a[3],v/b[3],(1-u-v)/c[3]],sum=w[0]+w[1]+w[2];
                    const world=[0,1,2].map(j=>(w[0]*geom.faces[i][j]+w[1]*geom.faces[i+1][j]+w[2]*geom.faces[i+2][j])/sum);
                    candidates.push({e,priority:mode==='face' && rec.s.kind==='plane'?3:2,
                        d:0,z:a[2]*u+b[2]*v+c[2]*(1-u-v),faceIndex:geom.faceIds?.[i/3],world});
                }
            }
        }
        if(mode==='object')candidates.push(...plotPicker.pick(engine,cam,ray(engine,x,y),project,x,y,accept,nearestPath));
        const occluder=xyOccluder(engine,x,y);
        if(occluder)candidates.splice(0,candidates.length,...candidates.filter(c=>!behindXY(occluder,c.world)));
        candidates.sort((a,b)=>a.priority-b.priority || a.d-b.d || a.z-b.z);
        return candidates.length?{...candidates[0],cursor:[x,y]}:null;
    }
    // Whether draw() renders this entry (as a spatial object or as a 2D object lifted into the scene).
    function drawsEntry(engine,entry) {
        if(!engine.isSceneEntryVisible(entry))return false;
        if(entry.spatial)return !!(entry.isMeaningful && entry.spatialShape);
        if(entry.type==='point_list')return !!ArchSpatial.listShape(entry);
        return entry.type==='geometry' && engine.overlayDrawingEnabled && !!ArchSpatial.lifted(entry);
    }
    return {draw,drawsEntry,labels,ray,projectPlane,pick,hitsPoint,drawing,hiddenByXY:(engine,x,y,world)=>behindXY(xyOccluder(engine,x,y),world),reset:e=>states.delete(e),screen(engine,p){const cam=states.get(engine)?.cam;return cam?project(cam,p):null;}};
}
const ArchSpatialView = createSpatialView();
