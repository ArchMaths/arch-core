// Alpha blending needs one far-to-near order for the whole 3D scene.
// Upload positions once and stream only the triangle indices as the camera turns.
const archPointLighting=`
    vec3 pointColor(vec3 color,vec3 normal,mat4 camera) {
        vec3 right=normalize(vec3(camera[0][0],camera[1][0],camera[2][0]));
        vec3 up=normalize(vec3(camera[0][1],camera[1][1],camera[2][1]));
        vec3 front=normalize(cross(right,up));
        vec3 light=normalize(front-0.55*right+0.70*up);
        vec3 n=normalize(normal);
        float diffuse=0.42+0.58*max(dot(n,light),0.0);
        float gloss=0.27*pow(max(dot(n,normalize(light+front)),0.0),18.0);
        return color*diffuse+vec3(gloss);
    }`;
const ArchSpatialAlphaModes=Object.freeze({SHAPE:0,MESH:1,STROKE:2,POINT:3,LOCUS:4});
function createSpatialTransparency(gl,createProgram) {
    const {MESH,POINT,STROKE,LOCUS}=ArchSpatialAlphaModes;
    const FLOATS=10, STRIDE=FLOATS*4, BUCKETS=4096;
    const BEHIND=1, COPLANAR=2, AHEAD=4;
    // Up to two splitting planes; each fragment is kept on one side of each (side 0 keeps both sides).
    // lift: the object's drawing-order offset in view units (see ArchEngine.computeSceneLayers3D).
    const vertex=`attribute vec3 pos, aux;
        attribute vec2 info;
        attribute vec4 paint;
        attribute float lift;
        uniform mat4 mvp;
        uniform vec3 units, offset, light;
        uniform vec2 viewport;
        uniform vec4 plane, plane2;
        uniform float locusBias;
        varying vec3 scene;
        varying lowp vec4 tint;
        varying mediump float kind;
        varying mediump float height;
        varying mediump float height2;
        varying mediump float shade;
        ${archPointLighting}
        void main() {
            kind=info.x;
            tint=paint;
            scene=pos/units-offset+vec3(lift);
            height=dot(plane.xyz,scene)+plane.w;
            height2=dot(plane2.xyz,scene)+plane2.w;
            shade=1.0;
            if(kind==0.0) {
                shade=0.79+0.21*abs(dot(normalize(aux),normalize(vec3(0.4,-0.54,0.78))));
            } else if(kind==1.0) {
                float facing=dot(normalize(aux*units),light);
                shade=0.3+max(facing,0.0)+0.5*max(-facing,0.0);
            }
            vec4 p=mvp*vec4(scene,1.0);
            if(kind==3.0) {
                tint.rgb=pointColor(tint.rgb,aux,mvp);
            } else if(kind>=2.0) {
                vec4 q=mvp*vec4(aux/units-offset+vec3(lift),1.0);
                vec2 d=(q.xy/q.w-p.xy/p.w)*viewport;
                p.xy+=vec2(-d.y,d.x)*info.y*p.w/(max(length(d),0.001)*viewport);
                if(kind==4.0)p.z-=locusBias*p.w;
            }
            gl_Position=p;
        }`;
    const fragment=`precision mediump float;
        uniform float bounds;
        uniform float side, side2;
        varying vec3 scene;
        varying lowp vec4 tint;
        varying mediump float kind;
        varying mediump float height;
        varying mediump float height2;
        varying mediump float shade;
        void main() {
            if(any(greaterThan(abs(scene),vec3(bounds+0.00001))))discard;
            if((side<0.0 && height>=0.0) || (side>0.0 && height<0.0))discard;
            if((side2<0.0 && height2>=0.0) || (side2>0.0 && height2<0.0))discard;
            if(kind==3.0 && !gl_FrontFacing)discard;
            gl_FragColor=vec4(tint.rgb*shade,tint.a);
        }`;
    const program=createProgram(gl,vertex,fragment);
    const uniform=Object.fromEntries(['mvp','units','offset','viewport','light','bounds','plane','side','plane2','side2','locusBias'].map(n=>[n,gl.getUniformLocation(program,n)]));
    const attrib=['pos','aux','info','paint','lift'].map(n=>gl.getAttribLocation(program,n));
    const vertices=gl.createBuffer(), indices=gl.createBuffer();
    const wide=gl.getExtension('OES_element_index_uint');
    const histogram=new Uint32Array(BUCKETS*9), planarMeshes=new WeakMap();
    let previous=[], splitKey='', orderKey=null, total=0, capacity=0, centers, depths, buckets, groups, groups2, layers, order, indexType=Uint16Array, ranges, fallback;
    const sides=[1,-1,-1,-1,-1,1];
    const isStroke=kind=>kind===STROKE||kind===LOCUS;

    function triangleCount({data,stride,kind}) {
        if(isStroke(kind))return data.length/(stride===7?42:6)*2;
        return data.length/stride/3;
    }
    function sameGeometry(a,b) {
        return a?.data===b.data && a.kind===b.kind && a.stride===b.stride &&
            (b.transform ? b.transform.every((value,i)=>value===a.transform?.[i]) : !a.transform);
    }

    function findMeshPlane(data) {
        // Classify once per sampled mesh, using positions so coplanar parametric
        // meshes and ordinary graph meshes share the same path.
        for(let i=0;i<data.length;i+=9) {
            const ax=data[i+3]-data[i],ay=data[i+4]-data[i+1],az=data[i+5]-data[i+2];
            const bx=data[i+6]-data[i],by=data[i+7]-data[i+1],bz=data[i+8]-data[i+2];
            const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx,len=Math.hypot(x,y,z);
            if(len<1e-15)continue;
            const n=[x/len,y/len,z/len],p=[data[i],data[i+1],data[i+2]];
            const eps=4e-6*Math.max(1,Math.hypot(...p));
            for(let j=0;j<data.length;j+=3) {
                if(Math.abs(n[0]*(data[j]-p[0])+n[1]*(data[j+1]-p[1])+n[2]*(data[j+2]-p[2]))>eps)return null;
            }
            return {n,p};
        }
        return null;
    }
    const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    // Planes of a source in math units, as n·x=d with a unit normal. Layer offsets are applied on the GPU only.
    // whole: the entire source lies in the plane (plane, polygon, conic, planar mesh).
    function sourcePlanes(source,units) {
        const out=[];
        if(source.plane || source.planes) {
            for(const plane of source.planes || [source.plane]) {
                const len=Math.hypot(...plane.n);
                if(!(len>0))continue;
                const n=plane.n.map(x=>x/len);
                out.push({n,d:plane.p?dot3(n,plane.p):plane.d/len,whole:!!source.plane});
            }
        } else if(source.kind===MESH) {
            const {data,transform}=source;
            if(!planarMeshes.has(data))planarMeshes.set(data,findMeshPlane(data));
            const sample=planarMeshes.get(data);
            if(sample) {
                const [sx,sy,sz,tx,ty,tz]=transform || [1,1,1,0,0,0];
                const n=[sample.n[0]/sx,sample.n[1]/sy,sample.n[2]/sz],len=Math.hypot(...n),u=n.map(x=>x/len);
                const p=[sample.p[0]*sx+tx,sample.p[1]*sy+ty,sample.p[2]*sz+tz];
                out.push({n:u,d:dot3(u,p),whole:true});
            }
        }
        return out;
    }
    // At most two splitting planes. Faces of different objects in one plane are drawn in layer order,
    // which is the drawing order, so the planes holding the most such objects come first; otherwise the
    // first translucent plane (or planar object) splits the scene as before.
    function splittingPlanes(sources,units) {
        if(sources.length<2)return [];
        const clusters=[], whole=[];
        sources.forEach((source,index)=>{
            for(const raw of sourcePlanes(source,units)) {
                let k=0;
                for(let j=1;j<3;j++)if(Math.abs(raw.n[j])>Math.abs(raw.n[k]))k=j;
                const sign=raw.n[k]<0?-1:1, n=raw.n.map(x=>x*sign), d=raw.d*sign, tol=1e-6*Math.max(1,Math.abs(d));
                let cluster=clusters.find(c=>Math.abs(c.d-d)<=tol && dot3(c.n,n)>1-1e-9);
                if(!cluster)clusters.push(cluster={n,d,layers:new Set(),first:index});
                cluster.layers.add(source.layer || 0);
                if(raw.whole && !whole[index])whole[index]=cluster;
            }
        });
        const firstPlane=sources.findIndex(source=>source.plane?.kind==='plane');
        const legacy=firstPlane>=0?whole[firstPlane]:whole.find(Boolean);
        const shared=clusters.filter(c=>c.layers.size>1).sort((a,b)=>b.layers.size-a.layers.size || a.first-b.first);
        const picks=[];
        for(const cluster of [shared[0],shared[1] || legacy,legacy])
            if(cluster && !picks.includes(cluster) && picks.length<2)picks.push(cluster);
        return picks.map(({n,d})=>({n,d}));
    }
    function classify(source,first,spec,target) {
        const {data,stride,kind,transform}=source;
        const [sx,sy,sz,tx,ty,tz]=transform || [1,1,1,0,0,0];
        const x=spec.n[0]*sx,y=spec.n[1]*sy,z=spec.n[2]*sz;
        const d=spec.n[0]*tx+spec.n[1]*ty+spec.n[2]*tz-spec.d;
        const at=i=>x*data[i]+y*data[i+1]+z*data[i+2]+d;
        const eps=8e-6*Math.max(1,Math.abs(d),Math.abs(x),Math.abs(y),Math.abs(z));
        const stroke=isStroke(kind);
        const step=stroke?(stride===7?42:6):stride*3;
        for(let i=0;i<data.length;i+=step) {
            const a=at(i),b=at(i+(stroke?3:stride)),c=stroke?a:at(i+stride*2);
            const lo=Math.min(a,b,c),hi=Math.max(a,b,c);
            const group=lo>=-eps && hi<=eps?COPLANAR:hi<=0?BEHIND:lo>=0?AHEAD:BEHIND|AHEAD;
            target[first++]=group;
            if(stroke)target[first++]=group;
        }
    }
    function upload(source,first,count) {
        const {data,normals,stride,kind,color,transform,weight}=source;
        const [sx,sy,sz,tx,ty,tz]=transform || [1,1,1,0,0,0], lift=source.layer || 0;
        const out=new Float32Array(count*3*FLOATS), words=new Uint32Array(out.buffer);
        const pixel=new Uint32Array(1);
        new Uint8Array(pixel.buffer).set(color.map(c=>Math.round(Math.max(0,Math.min(1,c))*255)));
        let at=0, center=first*3;
        function xyz(i) {
            return [data[i]*sx+tx,data[i+1]*sy+ty,data[i+2]*sz+tz];
        }
        function emit(x,y,z,nx,ny,nz,edge) {
            out[at]=x;out[at+1]=y;out[at+2]=z;
            out[at+3]=nx;out[at+4]=ny;out[at+5]=nz;
            out[at+6]=kind;out[at+7]=edge;
            words[at+8]=pixel[0];out[at+9]=lift;
            at+=FLOATS;
        }
        function centroid(x,y,z) {
            centers[center++]=x;centers[center++]=y;centers[center++]=z;
        }
        if(isStroke(kind)) {
            const step=stride===7?42:6;
            for(let i=0;i<data.length;i+=step) {
                const p=xyz(i),q=xyz(i+3);
                for(let j=0;j<6;j++) {
                    const start=j===0||j===1||j===4;
                    emit(...(start?p:q),...(start?q:p),sides[j]*weight);
                }
                const x=(p[0]+q[0])*.5,y=(p[1]+q[1])*.5,z=(p[2]+q[2])*.5;
                centroid(x,y,z);centroid(x,y,z);
            }
        } else {
            for(let i=0,j=0;i<data.length;i+=stride*3,j+=9) {
                let x=0,y=0,z=0;
                for(let k=0;k<3;k++) {
                    const pos=i+k*stride,index=normals?j+k*3:pos+3,n=normals||data;
                    const px=data[pos]*sx+tx,py=data[pos+1]*sy+ty,pz=data[pos+2]*sz+tz;
                    emit(px,py,pz,n[index]/sx,n[index+1]/sy,n[index+2]/sz,0);
                    x+=px;y+=py;z+=pz;
                }
                centroid(x/3,y/3,z/3);
            }
        }
        layers.fill(lift,first,first+count);
        gl.bufferSubData(gl.ARRAY_BUFFER,first*3*STRIDE,out);
        if(fallback)fallback.set(words,first*3*FLOATS);
    }

    function update(sources,specs) {
        const sizes=sources.map(triangleCount);
        const count=sizes.reduce((sum,n)=>sum+n,0);
        const needsFallback=!wide && count*3>65536;
        const resize=count>capacity || count<capacity/4 || !!fallback!==needsFallback;
        indexType=count*3>65536?Uint32Array:Uint16Array;
        const planeKey=specs.map(s=>[...s.n,s.d].join(',')).join('|');
        const planeChanged=planeKey!==splitKey;
        if(resize) {
            capacity=Math.ceil(count*1.125);
            centers=new Float32Array(capacity*3);
            depths=new Float32Array(capacity);
            buckets=new Uint16Array(capacity);
            groups=new Uint8Array(capacity);
            groups2=new Uint8Array(capacity);
            layers=new Float32Array(capacity);
            fallback=needsFallback?new Uint32Array(capacity*3*FLOATS):null;
            gl.bufferData(gl.ARRAY_BUFFER,capacity*3*STRIDE,gl.DYNAMIC_DRAW);
        }
        if(resize || count!==total || planeChanged || !(order instanceof indexType))order=null;
        let first=0;
        const next=[];
        for(let i=0;i<sources.length;i++) {
            const source=sources[i], old=previous[i];
            const moved=resize || old?.first!==first || !sameGeometry(old?.source,source);
            if(moved || old.source.normals!==source.normals || old.source.weight!==source.weight ||
                (old.source.layer || 0)!==(source.layer || 0) ||
                !source.color.every((value,k)=>value===old.source.color[k])) {
                upload(source,first,sizes[i]);
                if(fallback)orderKey=null;
            }
            if(moved || planeChanged) {
                if(specs[0])classify(source,first,specs[0],groups);
                if(specs[1])classify(source,first,specs[1],groups2);
                orderKey=null;
            }
            next.push({source,first});
            first+=sizes[i];
        }
        if(count!==total||previous.length!==sources.length)orderKey=null;
        total=count;previous=next;splitKey=planeKey;
    }

    // Back-to-front order. With splitting planes, the scene is drawn region by region (far side,
    // the plane itself, near side) like a two-level BSP; faces lying in a splitting plane are
    // ordered by layer instead of depth, so coplanar objects keep their drawing order everywhere.
    function sort(axis,planes) {
        const [x,y,z]=axis;
        let lo=Infinity,hi=-Infinity,lowLayer=Infinity,highLayer=-Infinity;
        for(let i=0,j=0;i<total;i++,j+=3) {
            const d=centers[j]*x+centers[j+1]*y+centers[j+2]*z;
            depths[i]=d;
            if(d<lo)lo=d;
            if(d>hi)hi=d;
            const layer=layers[i];
            if(layer<lowLayer)lowLayer=layer;
            if(layer>highLayer)highLayer=layer;
        }
        const scale=hi>lo?(BUCKETS-1)/(hi-lo):0, layerScale=highLayer>lowLayer?(BUCKETS-1)/(highLayer-lowLayer):0;
        // For each plane, the regions in drawing order, and for each triangle group the regions it is drawn in.
        const regions=plane=>plane.far<0?[[BEHIND,-1],[COPLANAR,0],[AHEAD,1]]:[[AHEAD,1],[COPLANAR,0],[BEHIND,-1]];
        const slotsOf=plane=>{
            const slots=[];
            if(!plane) {for(let g=0;g<8;g++)slots[g]=[0];return slots;}
            const order=regions(plane);
            for(let g=0;g<8;g++)slots[g]=order.flatMap(([mask],j)=>g&mask?[j]:[]);
            return slots;
        };
        const slots1=slotsOf(planes[0]), slots2=slotsOf(planes[1]);
        const n1=planes[0]?3:1, n2=planes[1]?3:1, combos=n1*n2;
        const first=planes[0]?groups:null, second=planes[1]?groups2:null;
        histogram.fill(0,0,combos*BUCKETS);
        for(let i=0;i<total;i++) {
            const g1=first?first[i]:7, g2=second?second[i]:7;
            const flat=g1===COPLANAR?planes[0]:g2===COPLANAR?planes[1]:null;
            let bin;
            if(flat) {
                const rank=(layers[i]-lowLayer)*layerScale|0;
                bin=flat.ascending?rank:BUCKETS-1-rank;
            } else bin=Math.max(0,Math.min(BUCKETS-1,(hi-depths[i])*scale|0));
            buckets[i]=bin;
            for(const j1 of slots1[g1])for(const j2 of slots2[g2])histogram[(j1*n2+j2)*BUCKETS+bin]++;
        }
        let cursor=0;
        const result=[];
        for(let c=0;c<combos;c++) {
            const start=cursor,base=c*BUCKETS;
            for(let bin=base;bin<base+BUCKETS;bin++) {
                const n=histogram[bin];histogram[bin]=cursor;cursor+=n;
            }
            const j1=c/n2|0,j2=c%n2;
            result.push({start:start*3,count:(cursor-start)*3,
                sides:[planes[0]?regions(planes[0])[j1][1]:0,planes[1]?regions(planes[1])[j2][1]:0]});
        }
        if(!order || order.length<cursor*3)order=new indexType(Math.ceil(cursor*1.125)*3);
        for(let i=0;i<total;i++) {
            const k=i*3, g1=first?first[i]:7, g2=second?second[i]:7, bin=buckets[i];
            for(const j1 of slots1[g1])for(const j2 of slots2[g2]) {
                const j=histogram[(j1*n2+j2)*BUCKETS+bin]++*3;
                order[j]=k;order[j+1]=k+1;order[j+2]=k+2;
            }
        }
        return result;
    }

    function draw(sources,cam,mvp,width,height,eye,bounds) {
        if(!sources.length) {
            if(total) {
                gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
                gl.bufferData(gl.ARRAY_BUFFER,0,gl.DYNAMIC_DRAW);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,0,gl.DYNAMIC_DRAW);
                if(draw.sorted){gl.deleteBuffer(draw.sorted);draw.sorted=null;}
                total=capacity=0;previous=[];splitKey='';orderKey=null;centers=depths=buckets=groups=groups2=layers=order=ranges=fallback=null;
            }
            return;
        }
        const specs=splittingPlanes(sources,cam.units);
        // Scene-space planes and the side the eye is on.
        const planes=specs.map(spec=>{
            const clip=cam.units.map((u,i)=>u*spec.n[i]);
            const shift=-spec.d+clip.reduce((sum,x,i)=>sum+x*cam.offset[i],0);
            const signed=shift+clip.reduce((sum,x,i)=>sum+x*eye[i],0);
            // Layers move towards +x,+y,+z. Seen from that side, higher layers are in front.
            const towards=clip[0]+clip[1]+clip[2];
            const norm=Math.hypot(...clip)||1;
            return {far:signed>=0?-1:1,ascending:towards===0 || towards*signed>0,uniform:[...clip,shift].map(v=>v/norm)};
        });
        const axis=cam.units.map((unit,i)=>mvp[4*i+2]/unit);
        const magnitude=Math.hypot(...axis);
        const key=axis.map(d=>d/magnitude).join(',')+':'+planes.map(p=>p.far+','+p.ascending).join(';');
        gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
        update(sources,specs);
        if(!total)return;
        const sorted= fallback && (draw.sorted ||= gl.createBuffer());
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
        if(orderKey!==key || !order) {
            ranges=sort(axis,planes);
            const end=ranges.at(-1), length=end.start+end.count;
            if(sorted) {
                const ordered=new Uint32Array(length*FLOATS);
                for(let i=0;i<length;i+=3) {
                    const first=order[i]*FLOATS;
                    ordered.set(fallback.subarray(first,first+3*FLOATS),i*FLOATS);
                }
                gl.bindBuffer(gl.ARRAY_BUFFER,sorted);
                gl.bufferData(gl.ARRAY_BUFFER,ordered,gl.DYNAMIC_DRAW);
            } else gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,order.subarray(0,length),gl.DYNAMIC_DRAW);
            orderKey=key;
        }
        if(sorted)gl.bindBuffer(gl.ARRAY_BUFFER,sorted);
        gl.useProgram(program);
        gl.uniformMatrix4fv(uniform.mvp,false,mvp);
        gl.uniform3fv(uniform.units,cam.units);
        gl.uniform3fv(uniform.offset,cam.offset);
        gl.uniform2f(uniform.viewport,width,height);
        const length=Math.hypot(...eye)||1;
        gl.uniform3fv(uniform.light,eye.map(v=>v/length));
        gl.uniform1f(uniform.bounds,bounds);
        // NDC bias scaled with the depth slope of the current near plane (same world-space offset).
        gl.uniform1f(uniform.locusBias,0.000008*(cam.depthScale||1));
        gl.uniform4fv(uniform.plane,planes[0]?.uniform || [0,0,0,0]);
        gl.uniform4fv(uniform.plane2,planes[1]?.uniform || [0,0,0,0]);
        const sizes=[3,3,2,4,1], offsets=[0,12,24,32,36];
        attrib.forEach((loc,i)=>{
            const color=i===3;
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc,sizes[i],color?gl.UNSIGNED_BYTE:gl.FLOAT,color,STRIDE,offsets[i]);
        });
        gl.depthMask(false);
        const wideIndices=order instanceof Uint32Array;
        for(const {start,count,sides} of ranges) {
            if(!count)continue;
            gl.uniform1f(uniform.side,sides[0]);
            gl.uniform1f(uniform.side2,sides[1]);
            if(sorted)gl.drawArrays(gl.TRIANGLES,start,count);
            else gl.drawElements(gl.TRIANGLES,count,wideIndices?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,start*(wideIndices?4:2));
        }
        attrib.forEach(loc=>gl.disableVertexAttribArray(loc));
    }
    return {draw};
}
