function createSpatialPlotPicker(m) {
    'use strict';
    const caches=new WeakMap(), axes=[0,1,2];
    function blocks(record,mesh) {
        const data=record.pickVertices||record.centers;if(!data)return null;
        const stride=mesh?9:record.pickStride===7?42:6;
        let cached=caches.get(record);
        if(cached?.data===data && cached.stride===stride)return cached;
        const groups=[];
        for(let start=0;start<data.length;start+=stride*64) {
            const end=Math.min(data.length,start+stride*64),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
            for(let k=start;k+stride<=end;k+=stride)for(let i=0;i<(mesh?9:6);i++) {
                const a=i%3;lo[a]=Math.min(lo[a],data[k+i]);hi[a]=Math.max(hi[a],data[k+i]);
            }
            groups.push({start,end,lo,hi});
        }
        cached={data,stride,groups};caches.set(record,cached);return cached;
    }
    function intersectsBox(o,d,box,pad=0) {
        let lo=0,hi=Infinity;
        for(const k of axes) {
            const a=box.lo[k]-pad,b=box.hi[k]+pad;
            if(Math.abs(d[k])<1e-14){if(o[k]<a||o[k]>b)return false;continue;}
            const t=(a-o[k])/d[k],u=(b-o[k])/d[k];lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
            if(lo>hi)return false;
        }return true;
    }
    function rayTriangle(o,d,a,b,c) {
        const u=m.sub(b,a),v=m.sub(c,a),h=m.cross(d,v),det=m.dot(u,h);
        if(Math.abs(det)<1e-14*m.norm(u)*m.norm(v)*m.norm(d))return null;
        const s=m.sub(o,a),t=m.dot(s,h)/det;if(t<0||t>1)return null;
        const q=m.cross(s,u),k=m.dot(d,q)/det;if(k<0||t+k>1)return null;
        const distance=m.dot(v,q)/det;return distance>=0?distance:null;
    }
    function pick(engine,cam,ray,project,x,y,accept,nearest) {
        const hits=[];if(!ray)return hits;
        const clip=ArchSpatialBounds.box(engine);
        for(const [index,en] of engine.entries.entries()) {
            const role=ArchSpatial.hosts.type(en);
            if(en.type!=='function'||!role||!engine.isSceneEntryVisible(en)||en.compilationError||en.parameterRangeError)continue;
            const proxy={source:en,readonly:true,name:en.autoNumber,spatialShape:{kind:'math',role}};
            if(!accept(proxy))continue;
            const shape=ArchSpatial.hosts.mathHost(engine,en);if(!shape || shape.two&&!engine.overlayDrawingEnabled&&!en.extendTo3D)continue;
            proxy.spatialShape=shape;
            let best=null;
            for(const mesh of [false,true]) {
                const record=(mesh?engine.cache3D.meshes:engine.cache3D.lines).get(index);
                const cache=record&&blocks(record,mesh);if(!cache)continue;
                const sample=record.sampleView||engine.cache3D.view;
                if(!sample)continue;
                const units=['x','y','z'].map(k=>sample.scale/(sample.axisScales?.[k]||1)),offset=[sample.x,sample.y,sample.z||0];
                const toWorld=p=>p.map((v,k)=>(v+offset[k])*units[k]);
                const o=ray.p.map((v,k)=>v/units[k]-offset[k]),d=ray.d.map((v,k)=>v/units[k]);
                const pad=2*(engine.camera3D.rho+engine.bounds3D*2)*Math.tan(engine.get3DFieldOfView()/2)*14/cam.h *
                    Math.max(...cam.units.map((u,k)=>u/units[k]));
                const {data,stride,groups}=cache,at=k=>[data[k],data[k+1],data[k+2]];
                for(const group of groups) {
                    if((mesh||!nearest)&&!intersectsBox(o,d,group,mesh?0:pad))continue;
                    for(let k=group.start;k+stride<=group.end;k+=stride) {
                        let world,dist=0;
                        if(mesh) {
                            const t=rayTriangle(o,d,at(k),at(k+3),at(k+6));if(t===null)continue;
                            world=m.move(ray.p,ray.d,t);
                        } else {
                            const a=toWorld(at(k)),b=toWorld(at(k+3)),u=project(cam,a),v=project(cam,b);if(!u||!v)continue;
                            const dx=v[0]-u[0],dy=v[1]-u[1],frac=m.clamp(((x-u[0])*dx+(y-u[1])*dy)/(dx*dx+dy*dy||1),0,1);
                            dist=Math.hypot(x-u[0]-frac*dx,y-u[1]-frac*dy);if(!nearest&&dist>11)continue;
                            const t=frac*u[3]/((1-frac)*v[3]+frac*u[3]);world=m.move(a,m.sub(b,a),t);
                        }
                        if(!ArchSpatialBounds.contains(world,clip))continue;
                        const q=project(cam,world);if(!q)continue;
                        const priority=mesh?2:1;
                        if(!best||priority<best.priority || priority===best.priority&&(dist<best.d || Math.abs(dist-best.d)<1e-8 && q[2]<best.z)) {
                            best={e:proxy,priority,d:dist,z:q[2],world:shape.two?[world[0],world[1],0]:world};
                        }
                    }
                }
            }
            if(best)hits.push(best);
        }
        return hits;
    }
    return {pick};
}
