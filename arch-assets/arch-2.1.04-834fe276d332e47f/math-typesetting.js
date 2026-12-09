/* Arch expressions use bundled MathJax TeX outlines; text entries use the native text renderer. */
window.MathJax = {
    startup: {
        typeset: false,
        ready() {
            const tex = MathJax._.input.tex;
            new tex.SymbolMap.CommandMap('arch-marks', {archmark:'mark',archfield:'field',archinputsigns:'inputSigns'}, {
                inputSigns(parser,name) {
                    const body=parser.ParseArg(name);
                    body.walkTree(node=>{
                        if (node.kind!=='mo' || node.attributes.get('fence')) return;
                        const text=node.childNodes[0], symbol=text?.getText();
                        if (symbol==='/') text.setText('÷');
                        else if (symbol==='∗' || symbol==='*') text.setText('⋅');
                    });
                    parser.Push(body);
                },
                field(parser,name) {
                    const id=parser.GetArgument(name), body=parser.ParseArg(name);
                    parser.Push(/^\d+$/.test(id) ? parser.create('node','mrow',[body],{'data-arch-field':id}) : body);
                },
                mark(parser, name) {
                    const spec = parser.GetArgument(name);
                    const node = parser.ParseArg(name);
                    if (!/^(?:[\da-f]{6}|base),(?:\d+,\d+,(?:leaf|frame|fraction|slot|power|callPower|groupPower|fence|keypadUnaryFence|inferredFence|inferredSolidFence|inferredRoundFence|ghostFence|roundFence|ghostRoundFence|entered|pending),\d+)?$/.test(spec)) {
                        parser.Push(node);
                        return;
                    }
                    const [ink,from,to,kind,exit] = spec.split(',');
                    const attrs = {'data-arch-ink':ink};
                    if (from) Object.assign(attrs,{'data-from':from,'data-to':to,'data-kind':kind,'data-exit':exit});
                    parser.Push(parser.create('node','mrow',[node],attrs));
                }
            });
            tex.Configuration.Configuration.create('arch-marks',{handler:{macro:['arch-marks']}});
            MathJax.startup.defaultReady();
        }
    },
    options: {enableMenu: false, enableAssistiveMml: false},
    tex: {packages: ['base', 'ams', 'arch-marks'], maxBuffer: 4096, maxMacros: 300},
    svg: {fontCache: 'local'}
};

window.ArchMathDisplay = (() => {
    const preferences = {};
    const largeFormulaCache = new Map();
    const formulaCache = new Map();
    function cached(map, key, make, limit = 384) {
        if (map.has(key)) return map.get(key);
        const value = make();
        if (map.size >= limit) map.delete(map.keys().next().value);
        map.set(key, value);
        return value;
    }
    const controls=new Map();
    function enabled(key) {
        if (key==='live') return true;
        if (key==='keyboard') key='appearance';
        if (!(key in preferences)) {
            try { preferences[key] = localStorage.getItem('arch.math.' + key) !== 'false'; }
            catch { preferences[key] = true; }
        }
        return preferences[key];
    }
    function bind(key, id, refresh) {
        const input = document.getElementById(id);
        if (key==='keyboard') key='appearance';
        input.checked=enabled(key);
        if (!controls.has(key)) controls.set(key,[]);
        controls.get(key).push({input,refresh});
        input.addEventListener('change',()=>{
            preferences[key]=input.checked;
            try {localStorage.setItem('arch.math.'+key,String(input.checked));} catch {}
            for(const control of controls.get(key)) control.input.checked=input.checked;
            for(const control of controls.get(key)) control.refresh();
        });
    }
    const escape = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
    const boundLabels = new Map([['range','取值范围'],['llim','下界'],['ulim','上界']]);
    // Treat spelled-out Greek names as complete identifiers in the display lexer.
    // Otherwise epsilon can split into e + psi + lon and acquire a unary call.
    const greekNames='alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(' ');
    const relations = {'<=':'\\le ', '>=':'\\ge ', '!=':'\\ne ', '==':'=', '≤':'\\le ', '≥':'\\ge ', '≠':'\\ne ', '&&':'\\land ', '||':'\\lor ', '%':'\\bmod '};
    const precedence = {',':1, '=':2, '<':2, '>':2, ...Object.fromEntries(Object.keys(relations).map(k => [k,2])),
        '?':2, ':':2, '&&':2, '||':2, '+':3, '-':3, '%':4, '*':4, '×':4, '/':4, '÷':4, '^':6};
    function keyboardOperator(symbol) {
        if (symbol==='/') return '÷';
        if (symbol==='*' || symbol==='×') return '⋅';
        return symbol;
    }
    function comparisonGlyph(op) {
        return op==='<=' ? '≤' : op==='>=' ? '≥' : op;
    }
    // Keep one display unit per source code unit, even when two characters
    // share one glyph. Buffer offsets, selections and copied text stay native.
    function displayUnits(source,keyboard) {
        const units=source.split('');
        if (source.trimStart().startsWith('//') || /^\s*[A-Za-z_]\w*\s*\([^)]*\)\s*=\s*\{/.test(source)) return units;
        const points=source.startsWith('/-/');
        const pattern=/"(?:\\.|[^"\\])*(?:"|$)|\\(?:[a-zA-Z]+|.)|[<>]=|[()（）/*×]/g;
        let depth=0, match;
        while ((match=pattern.exec(source))) {
            const op=match[0];
            if (/^\\(?:text|textnormal|textrm|textbf|textit|texttt|operatorname)$/.test(op)) {
                // These groups contain a label, including any nested braces.
                const group=/\s*\*?\s*\{/y;
                group.lastIndex=pattern.lastIndex;
                if (group.test(source)) {
                    let pos=group.lastIndex, braces=1;
                    while (pos<source.length && braces) {
                        const c=source[pos++];
                        if (c==='\\' && pos<source.length) pos++;
                        else if (c==='{') braces++;
                        else if (c==='}') braces--;
                    }
                    pattern.lastIndex=pos;
                }
                continue;
            }
            if (points) {
                if (op==='(' || op==='（') depth++;
                if (op===')' || op==='）') depth=Math.max(0,depth-1);
                if (!depth) continue;
            }
            const glyph=comparisonGlyph(op);
            if (glyph!==op) {
                units[match.index]=glyph;
                units[match.index+1]='';
            } else if (keyboard && op.length===1) units[match.index]=keyboardOperator(op);
        }
        return units;
    }
    function keyboardSourceDisplay(source) {
        return displayUnits(source,true).join('');
    }
    function displayComparisons(source) {
        return /[<>]=/.test(source) ? displayUnits(source,false).join('') : source;
    }
    function identifier(name) {
        if (name==='pi') return '\\pi ';
        const [base, ...sub] = name.split('_');
        const body = base.length > 1 ? '\\mathrm{' + base + '}' : base;
        return sub.length ? body + '_{' + sub.join('\\_') + '}' : body;
    }
    function tokenInk(engine, entry, token, next='') {
        const parametric = ['parametric','parametric3d','parametricSurface'].includes(entry.plotType);
        const implicit = ['implicit','implicit3d'].includes(entry.plotType);
        if (/^(?:[=<>]=?|!=|≤|≥|≠)$/.test(token))
            return entry.type === 'function' && (parametric || implicit) ? 'ff0000' : '8c8c8c';
        if (/^[-+*/^(),×÷]$/.test(token)) return '8c8c8c';
        if (!/^[A-Za-z_]/.test(token)) return 'base';
        const name = token.toLowerCase(), calc = engine?.calcJSUtils;
        const builtin = calc?.calc1.includes(name) || engine?.builtinFuncNames?.includes(name);
        if (entry.type === 'geometry') {
            if (name === entry.geometryType?.toLowerCase()) return '0099ff';
            if (name === entry.name?.toLowerCase() || entry.objectDependencies?.some(d => d.toLowerCase() === name)) return '00bf39';
        } else {
            if (parametric && /^[xyz]$/.test(name) && next === '=') return 'ff0000';
            if (!builtin && (calc?.calc3.includes(name) || calc?.advancedCustomFunctionNames.includes(name) ||
                (entry.type?.endsWith('function_definition') && entry.name === token))) return '0099ff';
        }
        return builtin ? 'b300ff' : 'bf6f00';
    }
    function keyboardContext(source) {
        const engine = window.archInstance;
        const normalized=engine?.normalizeMathInput(source) ?? source;
        const declaration=engine?.getEntryInputDeclaration(normalized);
        const command=normalized.match(/^([a-zA-Z_][\w]*)\(/)?.[1].toLowerCase();
        if (declaration?.kind==='geometry' || ArchSpatial.cmd.identify(normalized) || (!declaration && engine?.geometryKeywords.has(command==='intercept'?'intersect':command))) {
            return {type:'geometry',...declaration,geometryType:command,
                objectDependencies:engine.entries.filter(e => e.type==='geometry').map(e => e.name).filter(Boolean)};
        }
        if (declaration?.kind==='variable') return {type:'variable',name:declaration.name};
        if (declaration?.kind==='function') {
            const params=normalized.slice(normalized.indexOf('(')+1,normalized.indexOf(')')).split(',').filter(Boolean);
            return {type:'custom_function_definition',name:declaration.name,params};
        }
        if (/^(curve|surface)\(|,\s*[yz]\s*=/.test(source)) return {type:'function',plotType:'parametric'};
        return {type:'function',plotType:/[<>≤≥]|^[^=]+[+^*/-][^=]*=/.test(source) ? 'implicit' : 'y'};
    }
    const closingFor = {'(':')','[':']','{':'}','（':'）'};
    function mathPunctuation(source) { return source.replace(/[（），]/g,c=>({'（':'(','）':')','，':','})[c]); }
    function missingClosers(source) {
        if (source.trimStart().startsWith('//')) return '';
        const stack = [];
        const codeBody = /^\s*[A-Za-z_]\w*\s*\([^)]*\)\s*=\s*\{/.test(source);
        let quote = '';
        for (let i=0;i<source.length;i++) {
            const c = source[i];
            if (c === '\\') { i++; continue; }
            if (quote) { if (c === quote) quote=''; continue; }
            if (!codeBody && c === "'" && /[\p{L}\p{N}_'′″’]/u.test(source[i-1] || '')) continue;
            if (c === '"' || c === "'") { quote=c; continue; }
            if (Object.hasOwn(closingFor,c)) stack.push(closingFor[c]);
            else if (')]}）'.includes(c) && mathPunctuation(stack.pop() || '') !== mathPunctuation(c)) return '';
        }
        return stack.reverse().join('');
    }
    const fencedOperators=new Set(['abs','floor','ceil','round']);
    const unaryOperators=new Set('ln lg log exp sqrt cbrt abs floor ceil round sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh'.split(' '));

    const templateArities=new Map(Object.entries({
        sqrt:1,cbrt:1,abs:1,floor:1,ceil:1,round:1,exp:1,
        root:3,logbase:2,logb:2,diff:2,diffat:3,sum:4,int:4,prod:4
    }));
    // The first signature is the initial keyboard hint. Alternatives stay available as the call is filled.
    const planarSignatures={
        point:['名称,x,y','名称,坐标','名称,对象,参数','名称,对象,参数,半径比例'],
        midpoint:['名称,第一点,第二点'],intersect:['名称,对象一,对象二','名称,对象一,对象二,分支','名称,对象一,对象二,初始x,初始y'],
        segment:['名称,起点,终点'],ray:['名称,起点,经过点'],line:['名称,第一点,第二点'],vector:['名称,起点,终点'],
        perpendicularline:['名称,参考线,经过点'],parallelline:['名称,参考线,经过点'],anglebisector:['名称,第一点,顶点,第三点'],
        circle:['名称,圆心,半径或圆上一点'],circulararc:['名称,圆心,起点,终止方向'],
        ellipse:['名称,焦点一,焦点二,经过点','名称,半轴a,半轴b'],hyperbola:['名称,焦点一,焦点二,经过点'],parabola:['名称,焦点,准线'],
        polygon:['名称,点数,顶点…'],polyeq:['名称,第一点,第二点,边数'],length:['名称,第一点,第二点'],
        angle:['名称,第一点,顶点,第三点'],area:['名称,点数,顶点…'],fitline:['名称,点数,点…'],
        isparallel:['名称,线一,线二','线一,线二'],isperpendicular:['名称,线一,线二','线一,线二'],
        isconcyclic:['名称,点一,点二,点三,点四','点一,点二,点三,点四'],
        rotate:['名称,中心,原像,角度'],reflect:['名称,对称轴或点,原像'],translate:['名称,向量,原像','名称,原像,dx,dy'],
        tangent:['名称,曲线,经过点','名称,曲线,经过点,初始斜率或分支','名称,曲线,经过点,初始x,初始y']
    };
    // A construction chosen in the keyboard's command bubble replaces the guessed one for that command.
    let preferredForm=null;
    function preferGeometryForm(name,index) {preferredForm=name?{name:String(name).toLowerCase(),index}:null;}
    function geometryHint(source,engine=window.archInstance) {
        const match=/^\s*([a-z][a-z0-9]*|3d[a-z]+)\s*(\(|$)/i.exec(source);
        if(!match||!engine)return null;
        const raw=match[1].toLowerCase(),spec=ArchSpatial.cmd.identify(raw+'(');
        const key=raw==='intercept'?'intersect':raw;
        if(!spec && !Object.hasOwn(planarSignatures,key))return null;
        const open=!!match[2],args=[];
        let depth=0,start=match[0].length,closed=false;
        if(open) {
            for(let i=start;i<source.length;i++) {
                const c=source[i];
                if(c==='('||c==='[')depth++;
                else if(c===')'||c===']'){
                    if(!depth){args.push(source.slice(start,i).trim());closed=true;break;}
                    depth--;
                } else if(c===','&&!depth){args.push(source.slice(start,i).trim());start=i+1;}
            }
            if(!closed)args.push(source.slice(start).trim());
        }
        const forms=spec?spec.signatures.map(sig=>['名称',...sig.map(f=>f.label+(f.repeat?'…':''))]):planarSignatures[key].map(s=>s.split(','));
        // Coordinate tuples and a grouped trial XYZ each occupy a single source argument.
        const grouped=spec && ArchSpatial.cmd.tuple(args.at(-1));
        const candidates=forms.map((fields,index)=>{
            const repeat=fields.at(-1).endsWith('…');
            let count=repeat?2+(/^\d+$/.test(args[1]||'')?Number(args[1]):key==='fitline'?2:3):fields.length;
            let score=0;
            if(grouped && (spec.key==='point'&&args.length===2&&index===0 ||
                fields.length===args.length+2 && fields.at(-3)==='初始x')) {
                count=args.length;score+=6;
            }
            if(spec)for(let j=1;j<args.length;j++) {
                const arg=args[j],sig=spec.signatures[index],f=sig[Math.min(j-1,sig.length-1)];
                if(!arg||!f)continue;
                const type=ArchSpatial.cmd.tuple(arg)&&!ArchSpatial.cmd.coordinateIndex(arg)?'P':
                    ArchSpatial.cmd.identifier.test(arg)?ArchSpatial.referenceType(engine,arg):null;
                if(type && type!=='2D')score+=ArchSpatial.cmd.matches(f.types,type)?3:-4;
                else if(/^[+-]?\d/.test(arg))score+=['#','n'].includes(f.types)?2:-2;
            }
            if(key==='point'&&fields[1]==='坐标')score+=ArchSpatial.cmd.tuple(args[1])?4:-1;
            if(key==='ellipse'&&fields.length===3&&/^[-+]?\d/.test(args[1]||''))score+=3;
            return {count,index,score:score-(args.length>count?100:0)};
        });
        const chosen=preferredForm?.name===raw?candidates[preferredForm.index]:null;
        const best=chosen||candidates.reduce((a,b)=>a.score>=b.score?a:b), name=spec?.command||raw;
        const order=[best.index,...forms.map((_,i)=>i).filter(i=>i!==best.index)];
        const text=order.slice(0,3).map(i=>name+'('+forms[i].join(',')+')').join('\n')+
            (forms.length>3?'\n另有 '+(forms.length-3)+' 种构造方式':'');
        const slots=Math.min(12,Math.max(0,best.count-args.length));
        // forms/arg/title feed the step progress and the construction menu of the keyboard command bubble.
        return {name:raw,arity:best.count,open,closed,index:best.index,text,command:name,title:spec?.title||'',forms,
            arg:open?Math.max(0,args.length-1):0,
            suffix:(open?(args.at(-1)?'':'□'):'(')+Array.from({length:slots},(_,i)=>(open||i?',':'')+'□').join('')+
                (best.count-args.length>12?',…':'')+(open?'':')')};
    }
    function templateArity(name,engine) {
        const fixed=templateArities.get(name);
        if (fixed) return fixed;
        const registry=engine?.calcJSUtils;
        const count=(registry?.customFunctions[name] || registry?.advancedCustomFunctions[name])?.params?.length;
        return count>1 ? count : 0;
    }
    function keyboardNames(scope) {
        const engine=window.archInstance;
        return engine.getMathSymbolNames(-1,[...engine.geometryKeywords,...[...ArchSpatial.cmd.specs.keys()].map(k=>k+'3d'),...greekNames,'intercept','curve','surface','root',
            ...(scope.params || []),...(scope.objectDependencies || []),scope.name || '']);
    }
    function keypadArity(left,key,source) {
        if (!key.endsWith('(')) return 0;
        const name=key.slice(0,-1).toLowerCase(), engine=window.archInstance;
        const count=templateArity(name,engine);
        if (count<2) return 0;
        const scope=keyboardContext(source);
        if (scope.params?.some(p=>p.toLowerCase()===name)) return 0;
        const prefix=left.match(/[a-z_][a-z0-9_]*$/i)?.[0];
        if (prefix && engine.improvedTokenize(prefix+name,keyboardNames(scope)).at(-1)!==name) return 0;
        return count;
    }
    function operatorLabel(v) {
        const label=boundLabels.get(v.toLowerCase());
        return label ? '\\operatorname{\\text{'+label+'}}' :
            v.length===1 || v.includes('_') ? identifier(v) : '\\operatorname{'+v+'}';
    }

    // A physical letter can finish abs in xabs or be part of a registered
    // identifier such as flooring. Leave a longer name available for typing.
    function completesFencedName(left,source) {
        const name=left.match(/(?:abs|floor|ceil|round)$/i)?.[0].toLowerCase();
        if (!name) return false;
        const engine=window.archInstance;
        if (!engine) return false;
        const scope=keyboardContext(source);
        const names=keyboardNames(scope);
        const word=left.match(/[a-z_][a-z0-9_]*$/i)[0].toLowerCase();
        if (engine.improvedTokenize(word,names).at(-1)!==name) return false;
        for (const symbol of names) {
            for (let pos=symbol.indexOf(name);pos!==-1;pos=symbol.indexOf(name,pos+1)) {
                const end=pos+name.length;
                if (end<symbol.length && word.endsWith(symbol.slice(0,end))) return false;
            }
        }
        return !scope.params?.some(param=>param.toLowerCase()===name);
    }

    function isUnaryOperator(name,engine) {
        const advanced=engine.calcJSUtils.advancedCustomFunctions[name];
        return unaryOperators.has(name) ||
            (engine.builtinFuncNames.includes(name) && engine.calcJSUtils.customFunctions[name]?.params.length===1) ||
            (advanced?.params?.length===1 && advanced.compiledFunc?.archExecutionMode==='native-builtin');
    }

    // Find the end of each product from right to left. Nested calls and powers
    // form single factors. The original token offsets remain the caret coordinates.
    function inferUnaryCalls(tokens,entry,engine,edits,source,origin,normalizeNumbers=false) {
        if (!normalizeNumbers && !tokens.some((t,i)=>tokens[i+1]?.v!=='(' && isUnaryOperator(t.v.toLowerCase(),engine))) return tokens;
        // A number attached to a name may straddle lexer matches (sin0.5x).
        // Recover its original spelling before identifying adjacent factors.
        const numbers=/(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?/y;
        const merged=[];
        for (let i=0;i<tokens.length;i++) {
            const token=tokens[i];
            numbers.lastIndex=token.at-origin;
            const number=/^[\d.]/.test(token.v) && numbers.exec(source);
            if (number && number[0].length>token.v.length) {
                const end=origin+numbers.lastIndex;
                let last=i;
                while (tokens[last+1]?.end<=end) last++;
                if (tokens[last].end===end) {
                    merged.push({v:number[0],at:token.at,end});
                    i=last;
                    continue;
                }
            }
            merged.push(token);
        }
        tokens=merged;
        const calls=new Set([...engine.calcJSUtils.calc1,...engine.calcJSUtils.calc3,
            ...engine.calcJSUtils.advancedCustomFunctionNames,...engine.geometryKeywords,...[...ArchSpatial.cmd.specs.keys()].map(k=>k+'3d'),'root','curve','surface']);
        const locals=new Set((entry.params || []).map(name=>name.toLowerCase()));
        const factors=[], products=[], closes=[], opens=new Set(), stack=[];
        for (let i=tokens.length-1;i>=0;i--) {
            const {v}=tokens[i], name=v.toLowerCase(), next=tokens[i+1]?.v;
            let end=i+1;
            if (')]}'.includes(v)) {stack.push(i);continue;}
            if (Object.hasOwn(closingFor,v)) {
                const close=stack.pop();
                if (tokens[close]?.v!==closingFor[v]) continue;
                end=close+1;
            } else if (/^[\p{L}\d._]/u.test(v)) {
                if (next==='(' && calls.has(name) && !locals.has(name)) end=factors[i+1] || end;
                else if (next!=='(' && isUnaryOperator(name,engine) && !locals.has(name)) {
                    const fenced=fencedOperators.has(name);
                    const signed=fenced && (next==='+' || next==='-');
                    const argumentEnd=signed ? products[i+2] || i+2 : products[i+1];
                    if (argumentEnd || fenced || (name==='sin' && !next)) {
                        end=argumentEnd || end;
                        opens.add(i);
                        closes[end-1]=(closes[end-1] || 0)+1;
                    }
                }
            } else continue;
            if (tokens[end]?.v==='^') {
                let exponent=end+1;
                if (['+','-'].includes(tokens[exponent]?.v)) exponent++;
                end=factors[exponent] || end;
            }
            factors[i]=end;
            const after=['*','×'].includes(tokens[end]?.v) ? end+1 : end;
            products[i]=products[after] || end;
        }
        if (!opens.size) return tokens;
        const result=[];
        let depth=0;
        function insert(v,at) {
            edits.push({at,v});
            result.push({v,at,end:at,inferred:true});
        }
        for (let i=0;i<tokens.length;i++) {
            const t=tokens[i], prev=tokens[i-1];
            if ((depth || opens.has(i)) && prev && factors[i] && !opens.has(i-1) &&
                (/^[\p{L}\d._]/u.test(prev.v) || ')]}'.includes(prev.v)) &&
                !(t.v==='(' && calls.has(prev.v.toLowerCase()) && !locals.has(prev.v.toLowerCase()))) insert('*',t.at);
            result.push(t);
            if (opens.has(i)) {insert('(',t.end);depth++;}
            for (let n=closes[i] || 0;n>0;n--) {insert(')',t.end);depth--;}
        }
        return result;
    }

    // Source ranges survive the TeX layout pass. A cursor in an exponent or a
    // root can use the actual scaled glyph box, including inside nested calls.
    function archTokens(source,entry,origin,cuts,splitProducts=false,factorials=[]) {
        const pattern = /(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?|[\p{L}_][\p{L}\p{N}_]*['′″’]+|[A-Za-z_][A-Za-z0-9_]*|[<>!=]=|&&|\|\||[^\s]/gu;
        const tokens=[];
        const engine=window.archInstance;
        const splits=new Map();
        let names;
        function symbolNames() {
            if (!names) {
                // Geometry dispatch precedes arithmetic evaluation in Arch. Its commands
                // must also participate in longest-first matching in the display lexer.
                names=keyboardNames(entry);
                for (const binder of engine.calcJSUtils.collectMathBinderNames(source.toLowerCase(),names)) names.add(binder);
            }
            return names;
        }
        function knownName(lower) {
            return engine.geometryKeywords.has(lower) || engine.calcJSUtils.calc1.includes(lower) || symbolNames().has(lower);
        }
        function registeredParts(word,at) {
            if (!engine || !/^[A-Za-z_]\w+$/.test(word)) return null;
            const lower=word.toLowerCase();
            if (knownName(lower)) return [lower];
            const symbols=symbolNames();
            if (!splits.has(lower)) splits.set(lower,engine.improvedTokenize(lower,symbols));
            const parts=splits.get(lower);
            const product=splitProducts || factorials.some(f=>at>=f.start+factOpen.length && at<f.end-factClose.length);
            return parts.length>1 && parts.join('')===lower &&
                (product || /^[xyzt]+$/.test(lower) || parts.some(part=>symbols.has(part))) ? parts : null;
        }
        for (const match of mathPunctuation(source).matchAll(pattern)) {
            const word=match[0], at=match.index+origin, end=at+word.length;
            // A symbol from the current archive also takes precedence across
            // keyboard cuts: two π keys spell the variable pipi if it exists.
            const parts=/['′″’]$/.test(word) ? [word] : registeredParts(word,at);
            if (parts) {
                let offset=0;
                for (const part of parts) {
                    const next=offset+part.length;
                    tokens.push({v:word.slice(offset,next),at:at+offset,end:at+next});
                    offset=next;
                }
                continue;
            }
            let lo=0,hi=cuts.length;
            while (lo<hi) {const mid=(lo+hi)>>>1;if(cuts[mid]<=at) lo=mid+1; else hi=mid;}
            let start=at;
            for (let k=lo;k<cuts.length && cuts[k]<end;k++) {
                const cut=cuts[k];
                // The end of one button and the start of the next can coincide.
                if (cut>start) tokens.push({v:word.slice(start-at,cut-at),at:start,end:cut});
                start=cut;
            }
            tokens.push({v:word.slice(start-at),at:start,end});
        }
        return tokens;
    }

    const factOpen='gamma(1+(', factClose='))';

    // Ranges belong to the editor, never to the evaluator. Edits inside the
    // argument resize the range; editing its underlying wrapper as text drops it.
    function shiftFactorials(marks,at,removed,added) {
        const after=at+removed, delta=added-removed, result=[];
        for (const f of marks) {
            if (at>=f.end) {result.push(f);continue;}
            if (after<=f.start) {
                result.push({start:f.start+delta,end:f.end+delta,stars:f.stars.map(n=>n+delta)});
            } else if (at>=f.start+factOpen.length && after<=f.end-factClose.length) {
                result.push({start:f.start,end:f.end+delta,stars:f.stars.filter(n=>n<at || n>=after).map(n=>n<at?n:n+delta)});
            }
        }
        return result;
    }

    // Store occurrence numbers rather than absolute offsets: Arch may add y=
    // or an entry name and normalize whitespace while creating an entry.
    function factorialOccurrences(source) {
        const offsets=[];
        for (const match of source.matchAll(/gamma\s*[(（]\s*1\s*\+\s*[(（]/gi)) offsets.push(match.index);
        return offsets;
    }
    function packFactorials(source,marks) {
        if (!marks.length) return [];
        const starts=new Map(factorialOccurrences(source).map((at,i)=>[at,i]));
        return marks.flatMap(f=>{
            const occurrence=starts.get(f.start);
            if (occurrence===undefined || !source.startsWith(factClose,f.end-2)) return [];
            const generated=new Set(f.stars), stars=[];
            let ordinal=0;
            for (let i=f.start+factOpen.length;i<f.end-2;i++) if (source[i]==='*') {
                if (generated.has(i)) stars.push(ordinal);
                ordinal++;
            }
            return [{occurrence,stars}];
        });
    }
    function unpackFactorials(source,notation) {
        if (!Array.isArray(notation) || !notation.length) return [];
        const starts=factorialOccurrences(source), pairs=new Map(), stack=[];
        for (let i=0;i<source.length;i++) {
            if (source[i]==='(') stack.push(i);
            if (source[i]===')' && stack.length) pairs.set(stack.pop(),i);
        }
        return notation.flatMap(item=>{
            if (!Number.isInteger(item?.occurrence)) return [];
            const start=starts[item.occurrence];
            if (start==null || !source.startsWith(factOpen,start)) return [];
            const close=pairs.get(start+factOpen.length-1);
            if (close==null || pairs.get(start+factOpen.indexOf('('))!==close+1) return [];
            const ordinals=new Set(Array.isArray(item.stars)?item.stars:[]), stars=[];
            let ordinal=0;
            for(let i=start+factOpen.length;i<close;i++) if(source[i]==='*' && ordinals.has(ordinal++)) stars.push(i);
            return [{start,end:close+2,stars}];
        });
    }

    function factorialOperand(source,offset,lower=0) {
        const prefix=source.slice(lower,offset), scope=keyboardContext(source), engine=window.archInstance;
        const edits=[];
        let ts=archTokens(prefix,scope,lower,[],true);
        ts=inferUnaryCalls(ts,scope,engine,edits,prefix,lower,true);
        const calls=new Set([...engine.calcJSUtils.calc1,...engine.calcJSUtils.calc3,
            ...engine.calcJSUtils.advancedCustomFunctionNames,...engine.geometryKeywords,...[...ArchSpatial.cmd.specs.keys()].map(k=>k+'3d'),'root','curve','surface']);
        const name=t=>t && (/^[\p{L}_]/u.test(t.v) || /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t.v));
        const callable=t=>t && calls.has(t.v.toLowerCase()) && !scope.params?.includes(t.v);
        const pairs=new Map(), stack=[];
        for (let i=0;i<ts.length;i++) {
            if (Object.hasOwn(closingFor,ts[i].v)) stack.push(i);
            else if (')]}'.includes(ts[i].v)) {
                const open=stack.pop();
                if (open!==undefined && closingFor[ts[open].v]===ts[i].v) pairs.set(i,open);
            }
        }
        function atomStart(i) {
            if (i<0) return -1;
            if (name(ts[i]) && !callable(ts[i])) return i;
            let open=pairs.get(i);
            if (open===undefined || open===i-1) return -1;
            if (ts[open].v==='(' && callable(ts[open-1])) open--;
            return open;
        }
        let first=ts.length;
        while (first>0) {
            let i=atomStart(first-1);
            if (i<0) break;
            while (ts[i-1]?.v==='^') {
                const base=atomStart(i-2);
                if (base<0) break;
                i=base;
            }
            first=i;
            if (ts[first-1]?.inferred && ts[first-1].v==='*') first--;
        }
        // Shorthand unary calls have virtual parentheses. A written operator
        // inside such a call still separates the postfix operand (sinx*3y!).
        for (let i=ts.length-1;i>=first;i--) {
            if (ts[i].inferred) continue;
            if (pairs.has(i)) {i=pairs.get(i);continue;}
            if (['*','×','/','÷','+','-'].includes(ts[i].v)) {first=i+1;break;}
        }
        const start=ts[first]?.at ?? offset, stars=new Set();
        if (first<ts.length) {
            // A closed but incomplete group, such as (x+), is not an operand.
            if (pairs.size) {
                try {archTex(source.slice(start,offset),scope);}
                catch {return {start:offset,stars:[]};}
            }
            for (const edit of edits) if (edit.v==='*' && edit.at>start && edit.at<offset) stars.add(edit.at);
            for (let i=first+1;i<ts.length;i++) {
                const prev=ts[i-1], next=ts[i];
                if ((name(prev) || ')]}'.includes(prev.v)) && (name(next) || Object.hasOwn(closingFor,next.v)) &&
                    !(next.v==='(' && callable(prev))) stars.add(next.at);
            }
        }
        return {start,stars:[...stars].sort((a,b)=>a-b)};
    }

    function archTex(source, entry={}, editing=false, origin=0, ghosts=new Set(), layout=null,factorials=layout?.factorials || []) {
        const engine=window.archInstance;
        let tokens=archTokens(source,entry,origin,layout?.cuts || [],false,factorials);
        if (layout?.unaryEdits && engine) tokens=inferUnaryCalls(tokens,entry,engine,layout.unaryEdits,source,origin);
        const close = {'(':')','[':']','{':'}'};
        let i=0;
        const pairs=new Map(), stack=[];
        for (let j=0;j<tokens.length;j++) {
            if (Object.hasOwn(close,tokens[j].v)) stack.push(j);
            else if (')]}'.includes(tokens[j].v) && stack.length) pairs.set(stack.pop(),j);
        }
        const marked=factorials.length ? new Map(factorials.map(f=>[f.start,f])) : null;
        const generatedStars=factorials.length ? new Set(factorials.flatMap(f=>f.stars)) : null;
        let factorialBody=null;
        const peek = () => tokens[i]?.v;
        function mark(t, body, kind='leaf', exit=t.end, ink=tokenInk(window.archInstance,entry,t.v,peek())) {
            // Ordinary numbers, single variables and punctuation already have
            // an unambiguous MathJax glyph. Only context-dependent colours
            // need extra TeX nodes outside the interactive editor.
            const semanticFence=kind==='roundFence';
            if (!editing && !semanticFence && (kind === 'frame' || kind === 'fraction' || kind === 'power' || kind === 'callPower' || kind === 'groupPower' || ink === 'base' || ink === '8c8c8c' ||
                (ink === 'bf6f00' && /^[a-z]$/i.test(t.v)))) return body;
            const range = editing || semanticFence ? [t.at,t.end,kind,exit].join(',') : '';
            return '\\archmark{' + ink + ',' + range + '}{' + body + '}';
        }
        function slot() {
            const at = tokens[i]?.at ?? origin+source.length;
            return mark({v:'',at,end:at},'\\square','slot',at,'a0a0a0');
        }
        function group(l,r,body) {
            return '\\left' + (l==='{' ? '\\{' : l) + ' ' + body + '\\right' + (r==='}' ? '\\}' : r);
        }
        function fenced(open,end,left,right,body,round=false) {
            const math=group(left,right,body);
            if (!editing && !round) return math;
            const ghost=!open.confirmedPair && ghosts.has(end.at);
            if (open.inferred) {
                const kind=round ? 'inferredRoundFence' : open.confirmedPair ? 'inferredSolidFence' : 'inferredFence';
                return mark(open,math,kind,end.end,round?'b300ff':'base');
            }
            if (ghost && open.keypadUnary && left==='(') return mark(open,math,'keypadUnaryFence',end.end,'base');
            const kind=round ? (ghost?'ghostRoundFence':'roundFence') : (ghost?'ghostFence':'fence');
            return mark(open,math,kind,end.end,round?'b300ff':'base');
        }
        function args(opener) {
            const start=i, items=[], commas=[];
            let incomplete=false;
            if (peek() !== close[opener.v] || editing) {
                for (;;) {
                    const first=i;
                    items.push(expr(2));
                    if (i===first) incomplete=true;
                    if (peek() !== ',') break;
                    commas.push(tokens[i++]);
                }
            }
            const end=tokens[i++];
            if (end?.v !== close[opener.v]) throw new SyntaxError('Incomplete group');
            return {items,commas,end,empty:i-start===commas.length+1,incomplete};
        }
        function joined({items,commas}) {
            return items.map((s,j) => (j ? mark(commas[j-1],',') : '') + s).join('');
        }
        function atom() {
            if (editing && (!peek() || ['^',',',')',']','}'].includes(peek()))) return slot();
            const t=tokens[i++], v=t?.v;
            if (!t) throw new SyntaxError('Incomplete expression');
            if (v==='<=' || v==='>=') return mark(t,comparisonGlyph(v));
            if (editing && ['/', '÷', '*', '×'].includes(v)) return mark(t,keyboardOperator(v));
            const factorial=marked?.get(t.at);
            if (factorial && v==='gamma' && tokens[i+3]?.v==='(' &&
                pairs.get(i+3)===pairs.get(i)-1 && tokens[pairs.get(i)]?.end===factorial.end) {
                const inner=tokens[i+3], parent=factorialBody;
                i+=4;
                const first=i;
                factorialBody=factorial;
                const arg=args(inner), last=i-1;
                factorialBody=parent;
                const end=tokens[i++].end;
                let body=joined(arg) || '\\square';
                const simple=last-first<=1 || pairs.get(first)===last-1 ||
                    (tokens[first+1]?.v==='(' && pairs.get(first+1)===last-1 && !marked.has(tokens[first].at));
                if (!simple) body=group('(',')',body);
                if (layout) {
                    const id=factorialField(layout,factorial,arg.empty);
                    body='\\archfield{'+id+'}{'+body+'}';
                    if (arg.empty || arg.incomplete) layout.incompleteOperand=true;
                }
                const bang=mark({v:'!',at:arg.end.at,end},'!','leaf',end,'b300ff');
                return mark({...t,end:inner.end},body+bang,'frame',end);
            }
            if (v==='!' || v==='-' || v==='+') return mark(t,v==='!'?'\\neg ':v)+expr(5);
            if (Object.hasOwn(close,v)) {
                const exponent=editing && v==='(' && tokens[i-2]?.v==='^';
                const g=args(t);
                // Superscript placement already groups the operand. Keep a visible
                // fence if the parenthesized expression is the base of another power.
                return exponent && peek()!=='^' ? joined(g) : fenced(t,g.end,v,g.end.v,joined(g));
            }
            if (/^[\d.]/.test(v)) return mark(t,v);
            const primes=v.match(/['′″’]+$/);
            if (primes) {
                // A primed point name keeps its spelling and geometry colour. Give the
                // prime marks their own source ranges for hit testing at superscript size.
                const base=v.slice(0,primes.index), ink=tokenInk(window.archInstance,entry,v);
                const stem=mark({v:base,at:t.at,end:t.at+base.length},identifier(base),'leaf',t.at+base.length,ink);
                const marks=Array.from(primes[0],(ch,i)=>{
                    const at=t.at+base.length+i;
                    return mark({v:ch,at,end:at+1},ch==='″'?'\\prime\\prime':'\\prime','leaf',at+1,ink);
                });
                return '{'+stem+'}^{'+marks.join('')+'}';
            }
            if (!/^[A-Za-z_]/.test(v)) {
                if (/^[\p{L}∞]$/u.test(v)) return mark(t,v);
                throw new SyntaxError('Unknown token');
            }
            if (v==='pi' || peek()!=='(') {
                const arity=layout?.unaryEdits && (layout.geometry?.name===v.toLowerCase()?layout.geometry.arity:templateArity(v.toLowerCase(),engine));
                if (arity>1 && (!peek() || /^[,)\]}+*/^=<>-]$/.test(peek())) &&
                    !entry.params?.some(p=>p.toLowerCase()===v.toLowerCase()) && entry.name?.toLowerCase()!==v.toLowerCase()) {
                    // The hint has no source offsets or editable fields. Typing or
                    // copying the name only ever touches the actual buffer.
                    layout.hintPositions.add(t.end);
                    if (t.end===layout.hintOffset) {
                        const hint=group('(',')',Array(arity).fill('\\square').join(','));
                        return mark(t,operatorLabel(v))+'\\archmark{999999,}{'+hint+'}';
                    }
                }
                if (layout && v==='pi') layout.atoms.push({type:'pi',from:t.at,to:t.end});
                const split=v.indexOf('_');
                if (editing && split>0) {
                    const base=v.slice(0,split), sub=v.slice(split+1);
                    const offset=t.at+split+1;
                    const subTex=sub ? mark({v:sub,at:offset,end:t.end},sub.replace(/_/g,'\\_')) :
                        mark({v:'',at:offset,end:offset},'\\square','slot',offset,'a0a0a0');
                    return mark({v:base,at:t.at,end:offset-1},identifier(base))+'_{'+subTex+'}';
                }
                return mark(t,identifier(v));
            }
            const open=tokens[i++], g=args(open), a=g.items, name=v.toLowerCase();
            open.confirmedPair=fencedOperators.has(name);
            const closeKind=ghosts.get?.(g.end.at);
            open.keypadUnary=closeKind==='functionKey' && isUnaryOperator(name,engine);
            if (layout?.unaryEdits && (open.confirmedPair || open.inferred) && a.length===1) {
                if (open.end===g.end.at) layout.incompleteOperand=true;
                layout.unaryOperands.push({start:t.at,from:open.end,to:g.end.at,end:g.end.end,inferred:!!open.inferred,paired:open.confirmedPair});
            }
            const frame = (body,kind='frame') => mark({...t,end:open.end},body,kind,g.end.end);
            if(layout?.geometry?.name===name && t.at===source.search(/\S/)) {
                const missing=Math.max(0,layout.geometry.arity-a.length);
                if(g.incomplete)layout.incompleteOperand=true;
                const tail=layout.hintOffset<=g.end.at && missing?'\\archmark{999999,}{'+',\\square'.repeat(Math.min(12,missing))+(missing>12?',\\ldots':'')+'}':'';
                return mark(t,operatorLabel(v))+fenced(open,g.end,'(',')',joined(g)+tail);
            }
            const arity=templateArity(name,engine);
            if (layout && arity>1 && (g.incomplete || a.length<arity)) layout.incompleteOperand=true;
            const call=layout && !open.inferred && arity && a.length<=arity ? {
                type:name,start:t.at,open:open.at,end:g.end.end,close:g.end.at,fields:[],sourceArgs:a.length,empty:g.empty
            } : null;
            if (call && a.length===arity && layout.argumentSeparators) {
                for (const comma of g.commas) layout.argumentSeparators.add(comma.at);
            }
            const callId=call ? layout.calls.push(call)-1 : -1;
            function field(index,role) {
                const from=index===0 ? open.end : (g.commas[index-1]?.end ?? g.end.at);
                const to=g.commas[index]?.at ?? g.end.at;
                const body=a[index] ?? (editing ? mark({v:'',at:to,end:to},'\\square','slot',to,'a0a0a0') : '');
                if (!call) return body;
                const data={key:name+'@'+t.at+':'+role,role,index,from,to,callId,
                    commasNeeded:Math.max(0,index-g.commas.length)};
                const id=layout.fields.push(data)-1;
                call.fields.push(id);
                return '\\archfield{'+id+'}{'+body+'}';
            }
            if (a.length===1 && arity===1) {
                const body=field(0,'value');
                const showParens=(open.inferred || closeKind==='confirmedUnaryOpen') && !open.confirmedPair;
                const value=showParens ? fenced(open,g.end,'(',')',body) : body;
                if (name==='sqrt') return frame('\\sqrt{'+value+'}');
                if (name==='cbrt') return frame('\\sqrt[3]{'+value+'}');
                if (name==='abs') return fenced(open,g.end,'|','|',value);
                if (name==='exp') return frame('{'+mark(t,'\\mathrm e','leaf',t.end,'b300ff')+'}^{'+value+'}','callPower');
                if (name==='floor') return fenced(open,g.end,'\\lfloor','\\rfloor',value);
                if (name==='ceil') return fenced(open,g.end,'\\lceil','\\rceil',value);
                if (name==='round') return fenced(open,g.end,'[',']',value,true);
            }
            // Both appearances
            // of the differentiation variable edit the very same source argument.
            if (arity && (a.length===arity || editing && a.length<arity)) {
                if (name==='logbase' || name==='logb') {
                    const base=field(0,'base'), value=field(1,'value');
                    return mark(t,'\\log')+'_{'+base+'}'+fenced(g.commas[0] || open,g.end,'(',')',value);
                }
                if (name==='diff' || name==='diffat') {
                    const variable=field(1,'variable'), body=field(0,'body');
                    const derivative='\\frac{\\mathrm d}{\\mathrm d '+variable+'}'+group('(',')',body);
                    if (name==='diff') return frame(derivative);
                    return frame('\\left.'+derivative+'\\right|_{'+field(1,'at-variable')+'='+field(2,'at-value')+'}');
                }
                if (name==='sum' || name==='prod') {
                    const variable=field(1,'variable'), lower=field(2,'lower'), upper=field(3,'upper'), body=field(0,'body');
                    return frame('\\'+name+'_{'+variable+'='+lower+'}^{'+upper+'}{'+body+'}');
                }
                if (name==='int') {
                    const lower=field(2,'lower'), upper=field(3,'upper'), body=field(0,'body'), variable=field(1,'variable');
                    return frame('\\int_{'+lower+'}^{'+upper+'}{'+body+'}\\,\\mathrm d '+variable);
                }
            }
            let body;
            if (call && arity>1) {
                const parts=[];
                for (let index=0;index<arity;index++) {
                    if (index) {
                        const comma=g.commas[index-1];
                        parts.push(comma ? mark(comma,',') : '\\archmark{999999,}{,}');
                    }
                    parts.push(field(index,'arg'+index));
                }
                body=parts.join('');
            } else body=joined(g);
            return mark(t,operatorLabel(v))+fenced(open,g.end,'(',')',body);
        }
        function expr(min) {
            const start=tokens[i]?.at ?? origin+source.length;
            let left=atom();
            while (peek() && ![')',']','}'].includes(peek())) {
                const t=tokens[i], op=t.v, explicit=Object.hasOwn(precedence,op);
                const level=explicit ? precedence[op] : 4;
                if (level<min) break;
                if (explicit) i++;
                else if (factorialBody && layout?.unaryEdits) layout.unaryEdits.push({at:t.at,v:'*',factorial:factorialBody.start});
                const rightStart=i;
                const right=expr(op==='^'?level:level+1);
                if (op==='/' || op==='÷') {
                    const end=tokens[i-1]?.end ?? t.end;
                    const grouped=tokens[rightStart]?.v==='(' && pairs.get(rightStart)===i-1;
                    if (layout) layout.fractions.push({
                        slash:t.at, start, end, grouped,
                        from:grouped ? tokens[rightStart].end : t.end,
                        to:grouped ? tokens[i-1].at : end
                    });
                    left=mark(t,'\\frac{'+left+'}{'+right+'}','fraction',end);
                }
                else if (op==='^') {
                    const end=tokens[i-1];
                    const grouped=tokens[rightStart]?.v==='(' && pairs.get(rightStart)===i-1;
                    if (layout) {
                        if (start===t.at || rightStart===i || (grouped && i===rightStart+2)) layout.incompleteOperand=true;
                        layout.powers.push({
                            operator:t.at, end:end?.end ?? t.end, grouped,
                            from:grouped ? tokens[rightStart].end : t.end,
                            to:grouped ? end.at : end?.end ?? t.end
                        });
                    }
                    left=mark({...t,at:start},'{'+left+'}^{'+right+'}',grouped?'groupPower':'power',end?.end ?? t.end);
                }
                else left+=(explicit && !t.inferred && !generatedStars?.has(t.at) ? mark(t,relations[op] || (op==='*'||op==='×'?'\\cdot ':op)) : ' ')+right;
            }
            return left;
        }
        const result=expr(1);
        if (i!==tokens.length) throw new SyntaxError('Incomplete expression');
        return result;
    }
    // Reuse each glyph outline across all mounted formulas.
    let glyphBank;
    function shareGlyphs(svg) {
        const defs = svg.querySelector('defs');
        if (!defs) return;
        if (!glyphBank) {
            const sprite = document.createElementNS(svg.namespaceURI,'svg');
            sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
            sprite.setAttribute('aria-hidden','true');
            glyphBank = document.createElementNS(svg.namespaceURI,'defs');
            sprite.append(glyphBank);
            document.body.append(sprite);
        }
        const ids = new Map();
        for (const path of Array.from(defs.children)) {
            const id = path.id.replace(/^MJX-\d+-/,'arch-glyph-');
            ids.set('#' + path.id,'#' + id);
            if (!document.getElementById(id)) {
                path.id = id;
                glyphBank.append(path);
            }
        }
        defs.remove();
        for (const use of svg.querySelectorAll('use')) {
            const id = ids.get(use.getAttribute('xlink:href') || use.getAttribute('href'));
            if (id) use.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',id);
        }
    }
    function markFences(svg) {
        for (const el of svg.querySelectorAll('[data-kind="entered"],[data-kind="pending"]')) {
            el.dataset.fence=el.dataset.kind;
            el.dataset.kind='leaf';
        }
        for (const frame of svg.querySelectorAll('[data-kind$="Fence"],[data-kind="fence"]')) {
            const delimiters=frame.querySelectorAll('[data-mml-node="mo"]');
            if (delimiters.length<2) continue;
            const kind=frame.dataset.kind, round=/round/i.test(kind);
            const autoOpen=kind==='inferredFence' || kind==='keypadUnaryFence';
            const inferred=frame.dataset.kind.startsWith('inferred');
            const assign=(node,pos,pending)=>{
                Object.assign(node.dataset,{from:String(pos),to:String(inferred?pos:pos+1),exit:String(inferred?pos:pos+1),kind:'leaf',
                    fence:pending?'pending':round?'round':'entered',archInk:pending?'999999':round?'b300ff':'base'});
            };
            assign(delimiters[0],Number(frame.dataset.from),false);
            assign(delimiters[delimiters.length-1],Number(frame.dataset.exit)-(inferred?0:1),autoOpen || /^ghost/.test(kind));
            if (autoOpen) {
                delimiters[0].dataset.fence='auto-open';
                delimiters[0].dataset.closeAt=delimiters[delimiters.length-1].dataset.from;
            }
            if (inferred) delimiters[delimiters.length-1].dataset.inferredRight=frame.dataset.from;
            frame.dataset.kind='frame';
            frame.removeAttribute('data-arch-ink');
        }
    }
    function colorGlyphs(svg) {
        const leafColors=new WeakMap();
        for (const glyph of svg.querySelectorAll('g use,g rect,g line,g path,g text')) {
            const mark=glyph.closest('[data-arch-ink]');
            let ink=mark?.dataset.archInk;
            if (!ink) {
                const leaf=glyph.closest('[data-mml-node="mi"],[data-mml-node="mo"],[data-mml-node="mn"],[data-mml-node="mtext"]');
                if (leaf && leafColors.has(leaf)) ink=leafColors.get(leaf);
                else {
                    const token=leaf && Array.from(leaf.querySelectorAll('use[data-c]'),u=>String.fromCodePoint(parseInt(u.dataset.c,16))).join('').normalize('NFKC');
                    const names={'∑':'sum','∏':'prod','∫':'int','√':'sqrt','π':'pi','−':'-','⋅':'*'};
                    const structure=glyph.closest('[data-mml-node="msqrt"],[data-mml-node="mroot"],[data-mml-node="mfrac"]');
                    const plain=names[token] || token || (['msqrt','mroot'].includes(structure?.dataset.mmlNode) ? 'sqrt' : '/');
                    ink=/^[A-Za-z]$/.test(plain) ? 'bf6f00' : tokenInk(window.archInstance,{},plain);
                    if (leaf) leafColors.set(leaf,ink);
                }
            }
            // Commas typed in the keyboard (marks with a source range) use the entered-bracket colour, pure black or
            // white; hint commas (999999) stay grey.
            if (ink === '8c8c8c' && mark?.dataset.from !== undefined && glyph.dataset?.c === '2C') {
                glyph.setAttribute('data-entered-comma','');
                continue;
            }
            if (ink !== 'base') {
                if (glyph.getAttribute('fill') !== 'none') glyph.setAttribute('fill','#'+ink);
                if (glyph.getAttribute('stroke') !== 'none') glyph.setAttribute('stroke','#'+ink);
            }
        }
    }
    function formula(tex) {
        if (!window.MathJax.tex2svg) return null;
        const large = tex.length > 1024;
        return cached(large ? largeFormulaCache : formulaCache, tex, () => {
            try {
                // Bound macro expansion relative to the input, including generated TeX for large Arch objects.
                const options = MathJax.startup.document.inputJax[0].parseOptions.options;
                options.maxBuffer = Math.max(4096, 4 * tex.length);
                options.maxMacros = Math.max(300, 2 * tex.length);
                const node = MathJax.tex2svg(tex, {display:false, em:16, ex:8, containerWidth:1024});
                const svg = node.querySelector('svg');
                if (!svg || svg.querySelector('[data-mml-node="merror"],[data-mjx-error],a,foreignObject,image,script')) return null;
                const [, y, w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
                if (![y,w,h].every(Number.isFinite) || !(w > 0 && h > 0)) return null;
                svg.setAttribute('width', w / 1000 + 'em');
                svg.setAttribute('height', h / 1000 + 'em');
                svg.style.verticalAlign = -(y + h) / 1000 + 'em';
                svg.setAttribute('aria-hidden', 'true');
                markFences(svg);
                colorGlyphs(svg);
                shareGlyphs(svg);
                return {markup:svg.outerHTML};
            } catch { return null; }
        }, large ? 4 : 384);
    }
    function html(tex, source) {
        const f = formula(tex);
        return f ? '<span class="arch-formula" role="math" aria-label="' + escape(source) + '">' + f.markup + '</span>' : '';
    }
    // Numeric tuples can be displayed as a single text run in the local TeX font.
    // A large sampled curve therefore needs no separate DOM tree for each vertex.
    function pointListHTML(source, editing=false, ghosts=new Set(), layout=null, factorials=layout?.factorials || []) {
        const number = String.raw`(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)`;
        const numeric = new RegExp('^\\(\\s*(' + number + ')\\s*,\\s*(' + number + ')\\s*\\)$','i');
        const format = value => value.replace(/-/g,'−').replace(/e([+−]?\d+)/i,' × 10<sup>$1</sup>');
        const token = (body,at,end,ink) => {
            if (editing && /^[()]$/.test(body)) ink=ghosts.has(at)?'999999':'var(--arch-entered-fence)';
            else if (editing && body.trim()===',') ink='var(--arch-entered-fence)';
            if (!editing && !ink) return body;
            const range = editing ? ' data-from="'+at+'" data-to="'+end+'" data-kind="leaf"' : '';
            return '<span'+range+(ink ? ' style="color:'+(ink.startsWith('var(')?ink:'#'+ink)+'"' : '')+'>'+body+'</span>';
        };
        const parts = editing ? [token('/-/ ',0,3,'8c8c8c')] : [];
        let start = 3, depth = 0, space = '';
        for (let i = start; i < source.length; i++) {
            const c = source[i];
            if (c === '(') {
                if (!depth) start = i;
                depth++;
            } else if (c === ')' && depth && --depth === 0) {
                const tuple = source.slice(start,i+1), pair = tuple.match(numeric);
                if (/^\(x,\s*x\)$/i.test(tuple)) { parts.push(' / '); space = ''; }
                else {
                    const rendered = pair ? tuple.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[(),]/gi,(v,k) => {
                        if (/^[(),]$/.test(v)) return token(v===','?', ':v,start+k,start+k+1,'8c8c8c');
                        const sign=/^[+-]/.test(v) ? 1 : 0;
                        return (sign ? token(format(v[0]),start+k,start+k+1,'8c8c8c') : '') +
                            token(format(v.slice(sign)),start+k+sign,start+k+v.length,'');
                    }) : editing ? html(archTex(tuple,{},true,start,ghosts,layout),tuple) : expression(tuple,{},false,start,factorials) || escape(displayComparisons(tuple));
                    parts.push(space,rendered);
                    space = '\u2002';
                }
                start = i+1;
            } else if (!depth && c === '/') {
                parts.push(token(' / ',i,i+1,'8c8c8c')); space = ''; start = i+1;
            }
        }
        if (start < source.length) {
            const tail=displayUnits(source,editing).slice(start).join('');
            parts.push(space,token(escape(tail),start,source.length,''));
        }
        return '<span class="arch-formula arch-point-list" role="math" aria-label="点列"><span class="arch-points">' +
            parts.join('') + '</span></span>';
    }
    function expression(source, entry={}, keyboardPreview=false,origin=0,factorials=unpackFactorials(source || '',entry.mathFactorials)) {
        if (!source) return '';
        if (source.startsWith('/-/')) return pointListHTML(source,false,new Set(),null,factorials);
        try {
            const wrapped = source.match(/^(?:\$\$([\s\S]+)\$\$|\$([^$]+)\$|\\\(([\s\S]+)\\\)|\\\[([\s\S]+)\\\])$/);
            const literal=wrapped ? wrapped.slice(1).find(Boolean) : source.includes('\\') ? source : null;
            const tex=literal!=null ? displayComparisons(literal) : archTex(source,entry,false,origin,new Set(),null,factorials);
            const inlineSigns=keyboardPreview && (wrapped || source.includes('\\')) && /[*/]/.test(tex);
            return html('\\displaystyle ' + (inlineSigns?'\\archinputsigns{'+tex+'}':tex), source);
        } catch { return ''; }
    }
    function scalarName(entry) {
        return html('\\archmark{ffaa00,}{'+identifier(entry.name)+'}',entry.name);
    }
    function parametricCard(entry, source) {
        try {
            const spec=window.archInstance.parseParametricSpec(source);
            if (!spec) return '';
            const scope={type:entry.type,plotType:entry.plotType,params:spec.parameters.map(p=>p.name)};
            const factorials=unpackFactorials(source,entry.mathFactorials);
            let cursor=0;
            function component(part,assignment='') {
                if (!factorials.length) return archTex(assignment+part,scope);
                const at=source.indexOf(part,cursor);
                if (at>=0) cursor=at+part.length;
                return archTex(assignment+part,scope,false,at-assignment.length,new Set(),null,at>=0?factorials:[]);
            }
            const rows=spec.components.map((part,i)=>'\\displaystyle '+component(part,'xyz'[i]+'='));
            const domains=spec.parameters.filter(p=>!p.global).map(p=>
                archTex(p.name,scope)+'\\in\\left['+component(p.minExpr)+','+component(p.maxExpr)+'\\right]');
            const system='\\left\\{\\begin{array}{l}'+rows.join('\\\\')+'\\end{array}\\right.';
            return html(system+(domains.length?'\\quad '+domains.join(',\\; '):''),source);
        } catch { return ''; }
    }
    function entryHTML(entry, source) {
        if (!enabled('appearance') || entry.type==='text' || !entry.expr) return '';
        if (entry.mathFactorials?.length && entry.originalExprWithPoints) source=entry.originalExprWithPoints;
        if (entry.type==='function' && ['parametric','parametric3d','parametricSurface'].includes(entry.plotType)) {
            const system=parametricCard(entry,entry.originalExprWithPoints || source);
            if (system) return system;
        }
        if (entry.type === 'advanced_custom_function_definition' && entry.bodyJs != null) {
            const signature = entry.name + '(' + entry.params.join(',') + ')';
            const name = expression(signature,entry);
            if (name) return '<span class="arch-formula arch-definition" role="math">' +
                name + ' = {' + escape(entry.bodyJs) + '}</span>';
        }
        return expression(source,entry) || '<span class="arch-formula" role="math">' + escape(displayComparisons(source)) + '</span>';
    }
    // Preserve TeX argument boundaries when editing pasted fractions, radicals
    // and scripts. Environments and prose retain their literal editing surface.
    function editableTeX(source,ghosts) {
        const wrapper = source.match(/^(\$\$|\$|\\\(|\\\[)/)?.[0] || '';
        const closing = {'$':'$','$$':'$$','\\(':'\\)','\\[':'\\]'}[wrapper];
        let i=wrapper.length;
        const limit=closing && source.endsWith(closing) && source.length>=2*wrapper.length
            ? source.length-closing.length : source.length;
        const mark=(a,b,body,kind='leaf',end=b,ink='base') =>
            '\\archmark{'+ink+','+[a,b,kind,end].join(',')+'}{'+body+'}';
        const slot=() => mark(i,i,'\\square','slot',i,'a0a0a0');
        function group(open='{',close='}') {
            while (i<limit && /\s/.test(source[i])) i++;
            if (source[i]!==open || i>=limit) return atom();
            i++;
            let body='';
            while (i<limit && source[i]!==close) body+=atom();
            if (!body) body=slot();
            if (source[i]===close) i++;
            return body;
        }
        function atom() {
            if (i>=limit) return slot();
            const a=i, c=source[i++];
            if ((c==='<' || c==='>') && i<limit && source[i]==='=') {
                const op=source.slice(a,++i);
                return mark(a,i,comparisonGlyph(op),'leaf',i,tokenInk(window.archInstance,{},op));
            }
            if (c==='{') {i--;return '{'+group()+'}';}
            if (c==='^'||c==='_') return c+'{'+group()+'}';
            if (c==='}'||c==='$') throw new SyntaxError('Unmatched TeX delimiter');
            if (/\s/.test(c)) return c;
            if (c==='\\') {
                const name=source.slice(i,limit).match(/^[a-zA-Z]+|^./u)?.[0] || '';
                i+=name.length;
                const b=i;
                if (['frac','dfrac','tfrac'].includes(name)) {
                    const n=group(), d=group();
                    return mark(a,b,'\\'+name+'{'+n+'}{'+d+'}','frame',i,'8c8c8c');
                }
                if (name==='sqrt') {
                    const degree=source[i]==='['?'['+group('[',']')+']':'';
                    const radicand=group();
                    return mark(a,b,'\\sqrt'+degree+'{'+radicand+'}','frame',i,'b300ff');
                }
                if (name==='left'||name==='right') {
                    const delimiter=source.slice(i).match(/^(?:\\[a-zA-Z]+|\\.|.)/u)?.[0];
                    if (!delimiter) throw new SyntaxError('Missing delimiter');
                    i+=delimiter.length;
                    return '\\'+name+delimiter+' ';
                }
                if (!/^(?:alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|rho|sigma|phi|omega|sin|cos|tan|log|ln|exp|sum|prod|int|infty|leq?|geq?|ne|times|cdot|pm)$/.test(name))
                    throw new SyntaxError('Literal TeX command');
                const ink=tokenInk(window.archInstance,{},relations[name] || name);
                return mark(a,b,'\\'+name+' ','leaf',b,ink);
            }
            if ('()[]'.includes(c)) return mark(a,i,c,ghosts.has(a)?'pending':'entered',i,ghosts.has(a)?'999999':'base');
            return mark(a,i,keyboardOperator(c),'leaf',i,tokenInk(window.archInstance,{},c));
        }
        let tex='';
        while (i<limit) tex+=atom();
        return html('\\displaystyle '+(tex || slot()),source);
    }
    // Ask the same precedence parser whether all of the proposed operand
    // would remain in the denominator or exponent. This probe builds no SVG and touches no DOM.
    function needsOperandGroup(operand,kind) {
        if (!operand || /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(operand)) return false;
        // A numeric coefficient followed by another factor is already a product.
        if (/^\s*[+-]?(?:\d+\.?\d*|\.\d+)\s*[a-df-zA-DF-Z_(]/.test(operand)) return true;
        const engine=window.archInstance;
        try {
            const balanced=mathPunctuation(operand+missingClosers(operand));
            const tokens=engine.improvedTokenize(balanced,engine.getMathSymbolNames());
            const power=kind==='powerOperand';
            const probe=(power?'1^':'1/')+tokens.join(' ');
            const model={calls:[],fields:[],atoms:[],fractions:[],powers:[],cuts:[]};
            archTex(probe,{},true,0,new Set(),model);
            const range=power ? model.powers.find(p=>p.operator===1) : model.fractions.find(f=>f.slash===1);
            return range?.end!==probe.length;
        } catch { return false; }
    }
    function factorialField(layout,mark,empty) {
        const {start,end}=mark, from=start+factOpen.length, to=end-factClose.length;
        const call={type:'factorial',start,open:from-1,close:to,end,fields:[],empty,sourceArgs:1};
        const callId=layout.calls.push(call)-1;
        const id=layout.fields.push({key:'factorial@'+start,role:'value',index:0,from,to,callId,commasNeeded:0})-1;
        call.fields.push(id);
        return id;
    }

    // Keep structural fields editable even if a neighbouring unfinished token
    // prevents the whole line from being laid out as TeX.
    function unfinishedFactorialMarkup(layout) {
        const {source,factorials}=layout, units=displayUnits(source,true);
        const byStart=new Map(factorials.map(f=>[f.start,f]));
        for (const list of [layout.calls,layout.fields,layout.atoms,layout.fractions,layout.powers,layout.unaryOperands]) list.length=0;
        layout.incompleteOperand=true;
        if (layout.unaryEdits) layout.unaryEdits.length=0;
        delete layout.completedSource;
        function leaf(text,from,to,kind='leaf') {
            return '<span data-kind="'+kind+'" data-from="'+from+'" data-to="'+to+'">'+escape(text)+'</span>';
        }
        function segment(first,last) {
            let result='', i=first;
            while (i<last) {
                const f=byStart.get(i);
                if (!f || f.end>last) {
                    const width=source.codePointAt(i)>0xffff?2:1;
                    result+=leaf(units.slice(i,i+width).join(''),i,i+width);
                    i+=width;
                    continue;
                }
                const from=i+factOpen.length, to=f.end-2, empty=from===to;
                const id=factorialField(layout,f,empty);
                result+='<span data-arch-field="'+id+'">'+(empty?leaf('□',from,to,'slot'):segment(from,to))+'</span>'+leaf('!',to,f.end);
                i=f.end;
            }
            return result;
        }
        return '<span class="arch-formula" role="math" aria-label="'+escape(source)+'">'+segment(0,source.length)+'</span>';
    }

    function keyboardLayout(source, pendingOffsets=[], cuts=[], hintOffset=source.length, factorials=[]) {
        // This transient model is reconstructed from the source on edit or paste.
        // Only ordinary Arch source passes to copy, preview, submit and archive.
        const layout={source,markup:'',cuts,factorials,hintOffset,hintPositions:new Set(),argumentSeparators:new Set(),atoms:[],calls:[],fields:[],fractions:[],powers:[],unaryOperands:[]};
        if (source.trimStart().startsWith('//')) return layout;
        layout.geometry=geometryHint(source);
        const completed=source+missingClosers(source);
        if (!/["\\$]/.test(source) && !/^\s*[\w]+\s*\([^)]*\)\s*=\s*\{/.test(source)) layout.unaryEdits=[];
        let tex;
        try {
            const ghosts=pendingOffsets instanceof Map ? new Map(pendingOffsets) : new Map(Array.from(pendingOffsets,at=>[at,'close']));
            for (let i=source.length;i<completed.length;i++) ghosts.set(i,'close');
            if (/[\\$]/.test(source)) layout.markup=editableTeX(source,ghosts);
            else if (source.startsWith('/-/')) layout.markup=pointListHTML(completed,true,ghosts,layout);
            else tex=archTex(completed,keyboardContext(source),true,0,ghosts,layout);
        } catch { /* Incomplete input remains available in the source editor. */ }
        if (layout.unaryEdits?.length) {
            let start=0, text='';
            layout.unaryEdits.sort((a,b)=>a.at-b.at);
            for (const {at,v} of layout.unaryEdits) {
                text+=completed.slice(start,at)+v;
                start=at;
            }
            layout.completedSource=text+completed.slice(start);
        }
        if (tex) layout.markup=html('\\displaystyle '+tex,layout.completedSource ?? source);
        if (!layout.markup && factorials.length) layout.markup=unfinishedFactorialMarkup(layout);
        return layout;
    }
    function scrollHTML(body) { return body ? '<arch-math-scroll>'+body+'</arch-math-scroll>' : ''; }
    // Touch and trackpad use native horizontal scrolling. A mouse can also drag the strip.
    let drag = null, suppressClick = false;
    document.addEventListener('pointerdown', event => {
        suppressClick = false;
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        const strip = event.target.closest('#keyboard-formula') || event.target.closest('.arch-formula');
        if (strip && strip.scrollWidth > strip.clientWidth + 1)
            drag = {strip,id:event.pointerId,start:event.clientX,left:strip.scrollLeft,moved:false};
    });
    document.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const delta = event.clientX - drag.start;
        if (Math.abs(delta) < 4 && !drag.moved) return;
        if (!drag.moved) drag.strip.setPointerCapture(drag.id);
        drag.moved = true;
        drag.strip.scrollLeft = drag.left - delta;
        event.preventDefault();
    });
    function endDrag(event) {
        if (!drag || event.pointerId !== drag.id) return;
        suppressClick = drag.moved;
        drag = null;
    }
    document.addEventListener('pointerup',endDrag);
    document.addEventListener('pointercancel',endDrag);
    document.addEventListener('click',event => {
        if (!suppressClick) return;
        suppressClick=false;
        event.preventDefault();
        event.stopImmediatePropagation();
    },true);
    return {factorial:{open:factOpen,close:factClose,operand:factorialOperand,shift:shiftFactorials,pack:packFactorials,unpack:unpackFactorials},geometryHint,preferGeometryForm,enabled,bind,tokenInk,keyboardSourceDisplay,displayUnits,closingFor,fencedOperators,completesFencedName,keypadArity,missingClosers,scrollHTML,scalarName,expression,entryHTML,keyboardLayout,needsOperandGroup};
})();
