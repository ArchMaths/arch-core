function createSpatialCommands(m, solids, intersections, hosts) {
    'use strict';
    const {EPS,TAU,add,sub,mul,dot,cross,norm,distance,unit,move,mean,positive,require,basis,plane,point,line,conic,polygon,local,clamp}=m;
    const specs=new Map();
    function define(key,title,group,output,...variants) {
        const signatures=variants.map(text=>text.split(' ').map(field=>{
            const [types,label]=field.split(':');
            return {types:types.replace('*',''),label,repeat:types.endsWith('*')};
        }));
        specs.set(key,{key,command:key+'3D',title,group,output,signatures});
    }
    define('point','空间点','点','P','#:x #:y #:z','G/H/PL:多边形、多面体或点列 #:顶点序号','H:多面体 #:面序号 #:面内顶点序号');
    define('objpoint','对象上的点','点','P','L/C/I/MC:曲线或显函数 #:参数','C:双曲线、圆或扇形 #:参数 #:分支或半径比例','G/H:多边形或多面体 #:顶点序号','H:多面体 #:面序号 #:面内顶点序号',
        'MS:显函数或参数曲面 #:第一参数 #:第二参数','Q2:二维隐函数 #:初始x #:初始y','Q2/Q3/MC/MS:数学对象 #:初始x #:初始y #:初始z',
        'B:球面或椭球 #:经度 #:纬度','B:球体或椭球体 #:经度 #:纬度 #:径向比例','R:圆柱或圆锥 #:周向角 #:高度比例','R:圆柱或圆锥 #:周向角 #:高度比例 #:径向比例',
        'H/G:多面体或多边形 #:面序号 #:三角片序号 #:系数u #:系数v','I:分段交线 #:分段序号 #:段内比例','F:平面 #:局部u #:局部v');
    define('midpoint','中点','点','P','P:起点 P:终点');
    const operands='P/L/C/F/G/S/I/MC/MS/Q2/Q3';
    define('intersect','交点','点','P',operands+':对象一 '+operands+':对象二',operands+':对象一 '+operands+':对象二 #:分支',operands+':对象一 '+operands+':对象二 #:初始x #:初始y #:初始z');
    for(const [k,title] of [['line','直线'],['segment','线段'],['ray','射线'],['vector','向量']])
        define(k,title,'线',k==='vector'?'V':'L','P:起点 P:经过点');
    define('perpendicularline','垂线','线','L','L/F:线或平面 P:经过点','L:直线 P:经过点 F:方向平面');
    define('parallelline','平行线','线','L','L:参考线 P:经过点','F:参考平面 P:经过点 P:方向点');
    define('anglebisector','角平分线','线','L','P:第一点 P:顶点 P:第三点');
    define('tangent','切线','线','L','C:圆锥曲线 P:经过点','C:圆锥曲线 P:经过点 #:分支','I/L/C/G:相交曲线 P:经过点 #:初始x #:初始y #:初始z','I/L/G:相交曲线 P:经过点');
    define('plane','平面','平面','F','P:第一点 P:第二点 P:第三点','P:经过点 V:法向量','P:经过点 L:包含直线','L:直线一 L:直线二','G/C:面内对象','#:a #:b #:c #:d','H:多面体 #:面序号');
    define('parallelplane','平行平面','平面','F','F/G:平面或多边形 P:经过点','H:多面体 #:面序号 P:经过点');
    define('perpendicularplane','垂直平面','平面','F','L:法线方向 P:经过点','F:参考面 P:第一点 P:第二点');
    define('tangentplane','切平面','平面','F','B/MS/Q3:曲面 P:经过点','B/MS/Q3:曲面 P:经过点 #:初始x #:初始y #:初始z');
    define('circle','圆','曲线与多边形','C','L:轴线 P:圆上一点','P:圆心 L/F:法向参考 #:半径','P:第一点 P:第二点 P:第三点','P:圆心 #:法向x #:法向y #:法向z #:半径');
    define('circulararc','圆弧','曲线与多边形','C','P:圆心 P:起点 P:终止方向','P:圆心 P:起点 P:终止方向 L/F:正法向');
    define('circularsector','圆扇形','曲线与多边形','C','P:圆心 P:起点 P:终止方向','P:圆心 P:起点 P:终止方向 L/F:正法向');
    define('circumcirculararc','外接圆弧','曲线与多边形','C','P:起点 P:途经点 P:终点');
    define('circumcircularsector','外接扇形','曲线与多边形','C','P:起点 P:途经点 P:终点');
    define('ellipse','椭圆','曲线与多边形','C','P:焦点一 P:焦点二 P:曲线上一点');
    define('hyperbola','双曲线','曲线与多边形','C','P:焦点一 P:焦点二 P:曲线上一点');
    define('parabola','抛物线','曲线与多边形','C','P:焦点 L:准线');
    const surfaces='F/S/G/SC/MS/Q3';
    define('intersectcurve','相交曲线','曲线与多边形','I',surfaces+':对象一 '+surfaces+':对象二',
        surfaces+':对象一 '+surfaces+':对象二 #:初始x #:初始y #:初始z');
    define('polygon','多边形','曲线与多边形','G','n:点数 P*:顶点');
    define('pyramid','棱锥','立体','S','G:底面 P:锥顶','G:底面 #:有向高度');
    define('prism','棱柱','立体','S','G:底面 P:第一顶点对应的顶点','G:底面 #:有向高度');
    define('tetrahedron','正四面体','立体','S','P:第一点 P:第二点','P:第一点 P:第二点 P:底面方向点');
    define('cube','正六面体','立体','S','P:第一点 P:第二点','P:第一点 P:第二点 P:底面方向点');
    define('sphere','球面','立体','S','P:球心 P:球面上一点','P:球心 #:半径','C:参考圆');
    define('ellipsoid','椭球体','立体','S','P:中心 #:x半轴 #:y半轴 #:z半轴','C:参考椭圆','C:参考椭圆 #:法向半轴');
    define('cone','圆锥','立体','S','P:底面中心 P:锥顶 #:底面半径','C:底面圆 #:有向高度','C:底面圆 P:顶面中心或锥顶');
    define('cylinder','圆柱','立体','S','P:底面中心 P:顶面中心 #:底面半径','C:底面圆 #:有向高度','C:底面圆 P:顶面中心或锥顶');
    define('extrudepyramid','拉成锥体','立体','S','G/C:多边形或圆 #:有向高度');
    define('extrudeprism','拉成柱体','立体','S','G/C:多边形或圆 #:有向高度');
    define('reflect','对称点','点变换','P','F:对称面 P:原像','P:对称中心 P:原像','L:对称轴 P:原像');
    define('rotate','绕轴旋转','点变换','P','L:有向轴 P:原像 #:角度');
    define('translate','平移','点变换','P','V:向量 P:原像','P:原像 #:dx #:dy #:dz');
    define('dilate','位似','点变换','P','P:中心 P:原像 #:比例');
    define('angle','角度','度量','M','P:第一点 P:顶点 P:第三点','L/F:对象一 L/F:对象二');
    define('length','长度','度量','M','P:第一点 P:第二点','L/C/G:对象');
    define('area','面积','度量','M','C/G/S:对象','n:点数 P*:顶点');
    define('volume','体积','度量','M','S:立体');

    const kinds={point:'P',line:'L',plane:'F',polygon:'G',conic:'C',solid:'S',measure:'M',section:'I'};
    const builtins=new Map([['o3d',point([0,0,0])],['xaxis3d',line([0,0,0],[1,0,0])],['yaxis3d',line([0,0,0],[0,1,0])],['zaxis3d',line([0,0,0],[0,0,1])],
        ['xyplane3d',plane([0,0,0],[0,0,1])],['yzplane3d',plane([0,0,0],[1,0,0])],['xzplane3d',plane([0,0,0],[0,-1,0])]]);
    const typeOf=s=>s?.pointList?'PL':s?.kind==='math'?s.role:s?.sector?'SC':s?.family==='polyhedron'?'H':s?.kind==='solid'?(s.axes?'B':'R'):
        s?.sectionBoundary?'PG':s?.kind==='point'&&s.intersectionLocus?'IP':s?.kind==='line' && s.mode==='vector' ? 'V' : kinds[s?.kind];
    const matches=(expected,type)=>{
        const types=expected.split('/');
        return types.includes(type) || (type==='V' && types.includes('L')) || (['H','B','R'].includes(type) && types.includes('S')) ||
            (type==='PG' && (types.includes('I') || types.includes('G'))) || (type==='IP' && (types.includes('I') || types.includes('P'))) ||
            (type==='PL' && types.includes('I')) || (type==='SC' && types.includes('C'));
    };
    function identify(text) {
        const match=/^\s*(?:([a-z]+)3d|3d([a-z]+))\s*\(/i.exec(text);
        return match && specs.get((match[1]||match[2]).toLowerCase());
    }
    function argumentsOf(text) {
        const start=text.indexOf('('), parts=[], stack=[')'];
        let last=start+1;
        for(let i=last;i<text.length;i++) {
            const ch=text[i];
            if(ch==='('||ch==='[') stack.push(ch==='('?')':']');
            else if(ch===')'||ch===']') {
                require(stack.pop()===ch,'括号不匹配');
                if(!stack.length) {
                    require(!text.slice(i+1).trim(),'指令右括号后有多余内容');
                    parts.push(text.slice(last,i).trim());
                    require(parts.every(Boolean),'参数不能为空');
                    return parts;
                }
            } else if(ch===',' && stack.length===1) {parts.push(text.slice(last,i).trim());last=i+1;}
        }
        throw new Error('缺少右括号');
    }
    const identifier=/^[A-Za-z_][A-Za-z0-9_]*$/;
    function tuple(text) {
        if(typeof text!=='string'||!['(','['].includes(text[0]))return null;
        if(!text.endsWith(text[0]==='('?')':']'))return null;
        let parts;
        try {parts=argumentsOf('tuple('+text.slice(1,-1)+')');}catch{return null;}
        return parts.length===2||parts.length===3?parts:null;
    }
    const coordinateIndex=text=>/^\[\s*[a-z_]\w*\s*,\s*[xyz]\s*\]$/i.test(text);
    function roles(sig,args) {
        if(!sig.at(-1).repeat) return sig.length===args.length ? sig : null;
        const n=Number(args[0]);
        if(!/^\d+$/.test(args[0]) || n<3 || n!==args.length-1) return null;
        return [sig[0],...args.slice(1).map(()=>sig[1])];
    }
    function parse(text,lookup,options={}) {
        const spec=identify(text);
        require(spec,'未知的 3D 指令');
        const [name,...args]=argumentsOf(text);
        require(identifier.test(name),'对象名须以字母或下划线开头，只含字母、数字、下划线');
        const objectDeps=new Set(), valueDeps=new Set();
        if(!options.restore && (spec.key==='tangentplane'||spec.key==='tangent') && args.length>=2 &&
            (tuple(args[0]) || matches('P',lookup(args[0]))) && identifier.test(args[1]) &&
            !matches('P',lookup(args[1]))) [args[0],args[1]]=[args[1],args[0]];
        const group=tuple(args.at(-1));
        const freePoint=spec.key==='point' && args.length===1;
        const displacement=spec.key==='translate' && args.length===2 && (tuple(args[0])||lookup(args[0])==='P');
        const seed=group && spec.signatures.some(sig=>sig.length===args.length+2 && sig.at(-3).label==='初始x');
        if(group && (freePoint || !coordinateIndex(args.at(-1)) && (seed||displacement))) {
            args.splice(-1,1,...group);
            if(group.length===2)args.push('0');
        }
        const variant=spec.signatures.findIndex((sig,i)=>{
            const fields=roles(sig,args);
            if(!fields || (options.variant!==undefined && i!==options.variant)) return false;
            return fields.every(({types},j)=>{
                const a=args[j], kind=lookup(a);
                if(types==='n') return true;
                const literal=tuple(a);
                if(types==='#') return (!literal || coordinateIndex(a)) && (options.restore || !kind);
                if(literal) {
                    if(coordinateIndex(a) && spec.signatures.some(alt=>alt.length===fields.length && alt[j].types==='#') &&
                        !options.restore)return false;
                    return types.split('/').includes('P');
                }
                return identifier.test(a) && (options.restore || matches(types,kind));
            });
        });
        require(variant>=0,'参数数量、类型或顶点数不符合 '+spec.command+' 的定义');
        const fields=roles(spec.signatures[variant],args);
        fields.forEach(({types},j)=>{
            if(types==='n') return;
            const literal=types==='#'?null:tuple(args[j]);
            if(types!=='#' && !literal) {objectDeps.add(args[j].toLowerCase());return;}
            const expr=(literal||[args[j]]).join(' ').replace(/\[\s*([a-z_]\w*)\s*,\s*[xyz]\s*\]/gi,(_,s)=>{objectDeps.add(s.toLowerCase());return '0';});
            require(!/[;={}"'`\\]/.test(expr),'数值参数需要数学表达式');
            for(const match of expr.matchAll(/[a-z_]\w*/gi)) valueDeps.add(match[0].toLowerCase());
        });
        return {name,args,variant,op:spec.key,expr:spec.command+'('+[name,...args].join(',')+')',objectDependencies:[...objectDeps],variableDependencies:[...valueDeps]};
    }
    const axisDirection=s=>s.kind==='line'?s.d:s.n;
    const foot=(p,l)=>move(l.p,l.d,dot(sub(p,l.p),l.d)/dot(l.d,l.d));
    const angle=(u,v)=>m.degrees(Math.acos(clamp(dot(unit(u),unit(v)),-1,1)));
    const measure=(value,unit='')=>({kind:'measure',value,unit});
    function indexed(items,index,label) {
        require(items && Number.isSafeInteger(index) && index>=1 && index<=items.length,label+'须为 1 到 '+(items?.length||0)+' 的整数');
        return items[index-1];
    }
    function indexedVertex(host,index,corner) {
        const vertices=corner===undefined?host.vertices:indexed(host.faces,index,'面序号').vertices;
        return point(indexed(vertices,corner??index,'顶点序号'));
    }
    function compute(def,lookup,evaluate) {
        const {op,args,variant}=def, sig=roles(specs.get(op).signatures[variant],args);
        const values=args.map((a,i)=>{
            if(sig[i].types==='n') return Number(a);
            if(sig[i].types==='#') {
                const x=evaluate(a);
                require(Number.isFinite(x),'数值参数无定义或超出有限范围');
                return x;
            }
            const literal=tuple(a);
            if(literal) {
                const p=literal.map(value=>evaluate(value));
                if(p.length===2)p.push(0);
                require(p.every(Number.isFinite),'点坐标必须为有限数');
                return point(p);
            }
            const s=lookup(a);
            require(s && matches(sig[i].types,typeOf(s)),'依赖对象无效或类型不匹配：'+a);
            return s;
        });
        const [a,b,c,d,e]=values;
        switch(op) {
        case 'point': return variant===0?point([a,b,c]):indexedVertex(a,b,c);
        case 'objpoint':
            if(variant===2 || variant===3)return indexedVertex(a,b,c);
            if(variant===11)return point(hosts.facePoint(a,b,c,d,e));
            if(a.kind==='math')return point(hosts.mathPoint(a,values.slice(1)));
            if(a.kind==='point' && a.intersectionLocus)return point(a.p);
            if(a.kind==='solid')return point(hosts.radial(a,b,c,d));
            if(a.kind==='section'||a.sectionBoundary)return point(hosts.onPath(a,variant===12?c:b,variant===12?b:undefined));
            if(a.kind==='plane')return point(m.world(a,b,c));
            if((a.sector||a.circle) && c!==undefined){
                require(c>=0 && c<=1,'半径比例须在 0 到 1 之间');
                return point(move(a.p,sub(m.pointAt(a,b),a.p),a.sector||a.filled?c:1));
            }
            require(c===undefined || a.family==='hyperbola','额外参数仅适用于双曲线或扇形');
            return point(m.pointAt(a,b,c));
        case 'midpoint': return point(mean([a.p,b.p]));
        case 'intersect': {
            return point(intersections.choose(a,b,variant===2?[c,d,e]:[0,0,0],variant===1?c:undefined));
        }
        case 'line':case 'segment':case 'ray':case 'vector': return line(a.p,sub(b.p,a.p),op);
        case 'perpendicularline': {
            if(c) return line(b.p,cross(c.n,a.d));
            return line(b.p,a.kind==='plane'?a.n:sub(foot(b.p,a),b.p));
        }
        case 'parallelline': {
            if(!c) return line(b.p,a.d);
            const dir=sub(c.p,b.p);
            return line(b.p,move(dir,a.n,-dot(dir,a.n)));
        }
        case 'anglebisector': return line(b.p,add(unit(sub(a.p,b.p)),unit(sub(c.p,b.p))));
        case 'tangent': return variant<2?m.tangent(a,b.p,c??1):intersections.tangentLine(a,b.p,c===undefined?b.p:[c,d,e],lookup);
        case 'tangentplane': return intersections.tangentPlane(a,b.p,c===undefined?b.p:[c,d,e]);
        case 'plane':
            if(variant===0) return plane(a.p,cross(sub(b.p,a.p),sub(c.p,a.p)),sub(b.p,a.p));
            if(variant===1) return plane(a.p,b.d);
            if(variant===2) return plane(a.p,cross(b.d,sub(a.p,b.p)));
            if(variant===3) {
                let n=cross(a.d,b.d);
                if(norm(n)<EPS*norm(a.d)*norm(b.d)) n=cross(a.d,sub(b.p,a.p));
                const f=plane(a.p,n);
                require(Math.abs(m.signedPlane(f,b.p))<EPS*(1+distance(a.p,b.p)),'异面直线无法确定共面平面');
                return f;
            }
            if(variant===4) return plane(a.p,a.n,a.u);
            if(variant===6) {const f=indexed(a.faces,b,'面序号');return plane(f.p,f.n,f.u);}
            return plane(mul(unit([a,b,c]),-d/norm([a,b,c])),[a,b,c]);
        case 'parallelplane': {
            const f=variant===0?a:indexed(a.faces,b,'面序号');
            return plane((variant===0?b:c).p,f.n,f.u);
        }
        case 'perpendicularplane': return c?plane(b.p,cross(a.n,sub(c.p,b.p))):plane(b.p,a.d);
        case 'circle':
            if(variant===0) {
                const p=foot(b.p,a), r=distance(p,b.p);
                return conic('ellipse',p,basis(a.d,sub(b.p,p)),r,r);
            }
            if(variant===2) return m.circum(a.p,b.p,c.p);
            return variant===1?conic('ellipse',a.p,basis(axisDirection(b)),c,c):conic('ellipse',a.p,basis([b,c,d]),e,e);
        case 'circulararc':case 'circularsector': {
            const u=sub(b.p,a.p), end=sub(c.p,a.p), r=positive(norm(u)), normal=d?axisDirection(d):cross(u,end), axes=basis(normal,u);
            require(norm(end)>EPS && Math.abs(dot(unit(u),axes.n))<EPS && Math.abs(dot(unit(end),axes.n))<EPS,'起止方向须位于指定圆平面内');
            const sweep=m.wrap(Math.atan2(dot(end,axes.v),dot(end,axes.u)));
            require(sweep>EPS,'圆弧起止方向重合');
            return conic('ellipse',a.p,axes,r,r,{sweep,sector:op==='circularsector'});
        }
        case 'circumcirculararc':case 'circumcircularsector': {
            const s=m.circum(a.p,b.p,c.p), end=local(s,c.p);
            s.sweep=m.wrap(Math.atan2(end[1],end[0]));s.sector=op==='circumcircularsector';
            return s;
        }
        case 'ellipse':case 'hyperbola': {
            const p=mean([a.p,b.p]), u=sub(b.p,a.p), focal=norm(u)/2;
            const axes=basis(cross(u,sub(c.p,p)),u);
            const d1=distance(c.p,a.p), d2=distance(c.p,b.p), h=op==='ellipse'?(d1+d2)/2:Math.abs(d1-d2)/2;
            return conic(op,p,axes,h,Math.sqrt(op==='ellipse'?h*h-focal*focal:focal*focal-h*h));
        }
        case 'parabola': {
            const q=foot(a.p,b), p=mean([a.p,q]), dir=sub(a.p,q);
            return conic('parabola',p,basis(cross(dir,b.d),dir),norm(dir)/2,1);
        }
        case 'polygon': return polygon(values.slice(1).map(s=>s.p));
        case 'intersectcurve':return {...intersections.curve(a,b,variant===0?undefined:[c,d,e]),intersectionLocus:true,intersectionSources:args.slice(0,2)};
        case 'pyramid':case 'prism': {
            const tapered=op==='pyramid';
            const top=typeof b==='number'?move(tapered?mean(a.vertices):a.vertices[0],a.n,b):b.p;
            return solids.polyhedron(a,top,tapered);
        }
        case 'cube':case 'tetrahedron': return solids.regular(a.p,b.p,c?.p,op==='tetrahedron');
        case 'sphere': {
            if(variant===2)return solids.ellipsoidFromConic(a,undefined,true);
            const r=typeof b==='number'?b:distance(a.p,b.p);
            return solids.ellipsoid(a.p,r,r,r,true);
        }
        case 'ellipsoid':return variant===0?solids.ellipsoid(a.p,b,c,d):solids.ellipsoidFromConic(a,b);
        case 'cone':case 'cylinder':
            return variant===0?solids.roundSolid(a.p,b.p,c,op==='cone'):solids.roundFromCircle(a,b,op==='cone');
        case 'extrudepyramid':case 'extrudeprism': {
            const tapered=op==='extrudepyramid';
            if(a.kind==='polygon') return solids.polyhedron(a,move(tapered?mean(a.vertices):a.p,a.n,b),tapered);
            return solids.roundFromCircle(a,b,tapered);
        }
        case 'reflect':
            if(a.kind==='point') return point(sub(mul(a.p,2),b.p));
            if(a.kind==='line') return point(sub(mul(foot(b.p,a),2),b.p));
            return point(move(b.p,a.n,-2*m.signedPlane(a,b.p)));
        case 'rotate': {
            const dir=unit(a.d), delta=sub(b.p,a.p), t=c*Math.PI/180;
            return point(add(a.p,add(add(mul(delta,Math.cos(t)),mul(cross(dir,delta),Math.sin(t))),mul(dir,dot(dir,delta)*(1-Math.cos(t))))));
        }
        case 'translate':return point(variant===0?add(b.p,a.d):add(a.p,[b,c,d]));
        case 'dilate':return point(move(a.p,sub(b.p,a.p),c));
        case 'angle':
            if(c) return measure(angle(sub(a.p,b.p),sub(c.p,b.p)),'°');
            {const theta=angle(axisDirection(a),axisDirection(b)), acute=Math.min(theta,180-theta);
            return measure(a.mode==='vector' && b.mode==='vector'?theta:a.kind!==b.kind?90-acute:acute,'°');}
        case 'length':
            if(b) return measure(distance(a.p,b.p));
            if(a.kind==='line') {require(['segment','vector'].includes(a.mode),'无界直线或射线没有有限长度');return measure(norm(a.d));}
            if(a.kind==='polygon') return measure(a.vertices.reduce((v,p,i,ps)=>v+distance(p,ps[(i+1)%ps.length]),0));
            require(a.family==='ellipse','开放圆锥曲线没有有限长度');
            {const end=a.sweep??TAU;
            let sum=0;for(let i=0;i<256;i++){const t=end*(i+0.5)/256;sum+=Math.hypot(a.a*Math.sin(t),a.b*Math.cos(t));}
            return measure(sum*end/256);}
        case 'area':
            if(variant===1) return measure(polygon(values.slice(1).map(s=>s.p)).area);
            if(a.kind!=='conic') return measure(a.area);
            require(a.family==='ellipse' && (a.sweep===undefined || a.sector),'此曲线没有封闭面积');
            return measure(a.a*a.b*(a.sweep??TAU)/2);
        case 'volume':return measure(a.volume);
        default:throw new Error('未知空间构造');
        }
    }
    return {specs,builtins,typeOf,matches,identify,argumentsOf,tuple,coordinateIndex,roles,parse,compute,identifier};
}
