/* The typeset keypad shares Arch's input buffer and command dispatcher with the plain keypad. */
window.ArchKeypad = (() => {
    const numericTail = [
        ['7','8','9','×','÷'], ['4','5','6','+','-'], ['1','2','3','=','del'], ['0','.','←','→','enter']
    ];
    const numeric2D = [['x','y','pi','e'],['^2','^','sqrt(','abs('],['<','>','round(','logbase('],['paste',',','(',')']];
    const numeric3D = [['x','y','z','pi'],['^2','^','sqrt(','e'],['<','>','round(','abs('],['paste',',','(',')']];
    const functions = [
        ['sin(','cos(','tan(','range(','llim(','ulim(','!'],
        ['asin(','acos(','atan(','max(','min(','<=','>='],
        ['ln(','lg(','logbase(','sum(','prod(','int(','del'],
        ['exp(','floor(','ceil(','diffat(','←','→','enter']
    ];
    const letters = [
        [...'1234567890.'], [...'qwertyuiop',')'], ['shift',...'asdfghjkl(','del'], [',',...'zxcvbnm','←','→','enter']
    ];
    const categories = [
        ['常用','abs sqrt cbrt logbase ln lg exp'], ['三角函数','sin cos tan csc sec cot'],
        ['反三角函数','asin acos atan acsc asec acot'], ['双曲函数','sinh cosh tanh csch sech coth'],
        ['反双曲函数','asinh acosh atanh acsch asech acoth'],
        ['取整和定义域','round floor ceil sgn heaviside range llim ulim max min'],
        ['函数与微积分','sum prod int diffat root'], ['概率','normdist tdist chisqdist lognormdist gammadist'],
        ['高级','gamma erf erfc zeta beta sinintegral cosintegral expintegral li psi fresnels fresnelc elliptick elliptice']
    ];
    const geoCategories = {point:'点',line:'线',conic:'圆锥曲线',measure:'度量',predicate:'判定',transform:'变换',polygon:'多边形'};
    const titles = {normdist:'正态分布',tdist:'t 分布',chisqdist:'卡方分布',lognormdist:'对数正态分布',gammadist:'伽马分布',
        elliptick:'ellipticK',elliptice:'ellipticE',diffat:'d/dx',range:'范围',llim:'下界',ulim:'上界'};
    const shortNames={lambertw:'ltw',sinintegral:'si',cosintegral:'ci',expintegral:'ei',
        fresnels:'sfn',fresnelc:'cfn',elliptick:'kint',elliptice:'eint',heaviside:'heav',
        normdist:'norm',chisqdist:'chisq',lognormdist:'lognm',gammadist:'gmdst'};
    const mathKeys=new Set(['sqrt(','floor(','ceil(','abs(','round(']);
    const faces = {'^2':'x<sup>2</sup>','^':'<i>a</i><sup>b</sup>','sqrt(':'√','abs(':'|□|','round(':'[□]',
        'floor(':'⌊□⌋','ceil(':'⌈□⌉','logbase(':'log<sub>b</sub> <i>a</i>','lg(':'log<sub>10</sub>',
        'exp(':'e<sup>x</sup>','sum(':'∑','prod(':'∏','int(':'∫',pi:'π','<=':'≤','>=':'≥',paste:'剪贴板',shift:'⇧'};
    const inverse=/^a(sin|cos|tan|csc|sec|cot|sinh|cosh|tanh|csch|sech|coth)\($/;
    function face(button,key,custom=false) {
        const name=key.length>1 && key.endsWith('(')?key.slice(0,-1):key;
        const superscript=!custom && inverse.exec(key);
        if (!custom && (Object.hasOwn(faces,key) || superscript)) {
            const label=document.createElement('span');
            label.className=mathKeys.has(key)?'keyboard-notation math-key-glyph':'keyboard-notation';
            label.innerHTML=superscript?superscript[1]+'<sup>−1</sup>':faces[key];
            button.append(label);
        } else button.textContent=custom?name:titles[name] || name;
    }
    function create(keyboard,engine,press,bindKeyEffects) {
        const pages=[...keyboard.querySelectorAll('.keyboard-page-content')];
        const nav=[...keyboard.querySelectorAll('[data-kpage]')];
        const pageNames=['123','sin cos tan','ABC','f(x)'];
        const legacy=pages.map(page=>[...page.childNodes]);
        const modern=pages.map(()=>document.createDocumentFragment());
        const icons=new Map();
        for (const key of ['←','→','del','enter']) {
            const img=pages[0].querySelector('[data-key="'+key+'"] img');
            if (img) icons.set(key,img);
        }
        icons.set('paste',document.querySelector('#keyboard-paste-btn img'));
        const geoNames=new Map([['polyeq','正多边形']]);
        for(const button of pages[3].querySelectorAll('[data-key$="("]')) {
            const name=button.dataset.key.slice(0,-1);
            if(!geoNames.has(name)) geoNames.set(name,button.textContent.trim());
        }
        const legacyPlane=pages[3].querySelector('.keyboard-geo-grid'),legacySpace=document.createElement('div');
        legacySpace.className='keyboard-geo-grid spatial-key-grid';
        for(const spec of ArchSpatial.cmd.specs.values()){
            const b=document.createElement('button');b.type='button';b.className='btn keyboard-default-color';
            b.dataset.key=spec.command+'(';b.textContent=spec.title;b.title=spec.command;legacySpace.append(b);
        }
        legacySpace.addEventListener('click',event=>{
            const b=event.target.closest('[data-key]');if(b){event.stopPropagation();press(b.dataset.key);}
        },true);
        let enabled=false, dimension, upper=false, symbolsKey=null;
        const pools=[], letterKeys=[];
        function keyButton(key,custom=false) {
            const button=document.createElement('button');
            button.type='button';button.dataset.key=key;
            if(custom) {button.dataset.symbol='';button.title=key;}
            const color=['del','enter'].includes(key)?'keyboard-del-enter-color':['←','→'].includes(key)?'keyboard-arrow-color':'keyboard-default-color';
            button.className='btn arch-new-key '+color;
            if (!custom && icons.get(key)) {
                const img=icons.get(key).cloneNode(false);
                img.alt='';button.append(img);
            } else face(button,key,custom);
            const aria={del:'删除',enter:'输入',paste:'粘贴剪贴板',shift:'切换大小写','←':'光标向左','→':'光标向右','!':'阶乘'};
            button.setAttribute('aria-label',aria[key] || (custom?key:button.textContent || key));
            return button;
        }
        function rows(data,kind) {
            return data.map(keys=>{
                const row=document.createElement('div');
                row.className='keyboard-row arch-key-row '+kind;
                for(const key of keys) {
                    const b=keyButton(key);
                    if(kind==='arch-abc-row' && /^[a-z]$/.test(key)) letterKeys.push({key,text:b.firstChild});
                    row.append(b);
                }
                return row;
            });
        }
        const numRows=is3D=>rows((is3D?numeric3D:numeric2D).map((left,i)=>left.concat(numericTail[i])),'arch-num-row');
        modern[1].append(...rows(functions,'arch-func-row'));
        modern[2].append(...rows(letters,'arch-abc-row'));
        for (const name of ['自定义变量','自定义函数']) {
            const pool=document.createElement('div');
            pool.className='arch-symbol-grid';pool.setAttribute('role','group');pool.setAttribute('aria-label',name);
            const scroll=document.createElement('arch-math-scroll');
            scroll.className='arch-symbol-scroll';scroll.setAttribute('vertical','');
            scroll.append(pool);pools.push(pool);modern[3].append(scroll);
        }
        const actions=document.createElement('div');actions.className='arch-symbol-actions';
        for(const k of ['←','→','del','enter']) actions.append(keyButton(k));
        const emptyHint=document.createElement('span');
        emptyHint.className='arch-symbol-empty-hint';
        emptyHint.textContent='创建的变量和函数名会显示在这里';
        emptyHint.hidden=true;
        modern[3].append(actions,emptyHint);
        function refreshSymbols() {
            const entries=engine()?.entries || [];
            const vars=[],funcs=[];
            for(const e of entries) {
                if ((e.type==='variable'||e.type==='constant') && e.name) vars.push(e.name);
                if ((e.type==='custom_function_definition'||e.type==='advanced_custom_function_definition') && e.name) funcs.push(e.name);
            }
            const signature=JSON.stringify([vars,funcs]);
            if(signature===symbolsKey) return;
            symbolsKey=signature;
            emptyHint.hidden=vars.length>0 || funcs.length>0;
            for(const [index,names] of [vars,funcs].entries()) {
                const pool=pools[index], offset=pool.scrollTop;
                const buttons=[...new Set(names)].map(name=>keyButton(name+(index?'(':''),true));
                while (buttons.length<16) {
                    const empty=document.createElement('span');
                    empty.className='arch-symbol-placeholder';
                    empty.setAttribute('aria-hidden','true');
                    buttons.push(empty);
                }
                pool.replaceChildren(...buttons);
                pool.scrollTop=offset;
                pool.parentElement.refresh?.();
            }
        }
        function setCase(value) {
            upper=value;
            for(const {key,text} of letterKeys) text.data=upper?key.toUpperCase():key;
            pages[2].querySelector('.arch-new-key[data-key="shift"]')?.setAttribute('aria-pressed',String(upper));
        }
        function refresh() {
            const is3D=!!engine()?.is3DMode;
            const geo=is3D?'space':'geometry';
            if(modes[1]!==geo||geoTab.dataset.section!==geo) {
                modes[1]=geo;geoTab.dataset.section=geo;geoTab.textContent=is3D?'三维几何':'二维几何';
                if(section!=='math')section=geo;
                segment.sync();if(dialog.open)renderMenu();
            }
            if(!enabled) {
                const grid=pages[3].querySelector('.keyboard-geo-grid'),next=is3D?legacySpace:legacyPlane;
                if(grid && grid!==next)grid.replaceWith(next);
                return;
            }
            if(dimension!==is3D) {
                dimension=is3D;
                pages[0].replaceChildren(...numRows(is3D));
                pages[0].querySelectorAll('.arch-new-key').forEach(bindKeyEffects);
            }
            if(pages[3].classList.contains('active')) refreshSymbols();
        }
        function setMode(value) {
            if(value===enabled) {refresh();return;}
            enabled=value;
            if(!enabled) hideMenu();
            for (let i=0;i<pages.length;i++) {
                if(enabled) {
                    pages[i].replaceChildren(modern[i]);
                    if(i<3) pages[i].querySelectorAll('.arch-new-key').forEach(bindKeyEffects);
                } else {
                    modern[i].append(...pages[i].childNodes);
                    pages[i].replaceChildren(...legacy[i]);
                }
                nav[i].textContent=enabled?pageNames[i]:String(i+1);
                nav[i].setAttribute('aria-label',enabled?pageNames[i]:'第'+(i+1)+'页');
            }
            dimension=undefined;if(enabled)setCase(false);refresh();
        }
        keyboard.querySelector('.keyboard-buttons-panel').addEventListener('click',event=>{
            const b=event.target.closest('.arch-new-key');
            if(!enabled || !b) return;
            event.stopPropagation();
            const k=b.dataset.key;
            if(k==='shift' && !b.hasAttribute('data-symbol')){setCase(!upper);return;}
            press(upper && pages[2].contains(b) && /^[a-z]$/.test(k)?k.toUpperCase():k,b.hasAttribute('data-symbol'));
        });

        const dialog=document.getElementById('keyboard-catalog'), menuButton=document.getElementById('keyboard-more-btn');
        const list=dialog.querySelector('.arch-catalog-list'), search=dialog.querySelector('input');
        menuButton.querySelector('img').src=document.querySelector('#top-right-menu-icon img').src;
        const tabs=[...dialog.querySelectorAll('[data-section]')];
        const geoTab=dialog.querySelector('[data-geometry-catalog]'),modes=['math','geometry'];
        let section='math';
        function groups() {
            const e=engine();
            if(section==='space') {
                const groups=new Map();
                for(const spec of ArchSpatial.cmd.specs.values()) {
                    if(!groups.has(spec.group)) groups.set(spec.group,[]);
                    groups.get(spec.group).push(spec.command);
                }
                return [...groups];
            }
            if(section==='geometry') {
                const groups=new Map(Object.entries(geoCategories).map(([k,v])=>[k,[v,[]]]));
                for(const name of e.geometryKeywords) {
                    const group=groups.get(e.getGeometryEntryCategory({geometryType:name}));
                    if(group) group[1].push(name);
                    else {
                        if(!groups.has('other')) groups.set('other',['其他几何指令',[]]);
                        groups.get('other')[1].push(name);
                    }
                }
                return [...groups.values()];
            }
            const groups=categories.map(([title,names])=>[title,names.split(' ')]);
            const known=new Set(groups.flatMap(([,names])=>names));
            const extra=[...new Set([...e.calcJSUtils.calc1,...e.calcJSUtils.calc3,...e.calcJSUtils.advancedCustomFunctionNames])];
            const rest=extra.filter(name=>!known.has(name) && name!=='logb');
            if(rest.length) groups.push(['其他函数',rest]);
            return groups;
        }
        function renderMenu() {
            const query=search.value.trim().toLowerCase(), fragment=document.createDocumentFragment();
            for(const [title,names] of groups()) {
                const group=document.createElement('section'), heading=document.createElement('h3'), grid=document.createElement('div');
                heading.textContent=title;grid.className='arch-catalog-grid';
                for(const name of names) {
                    const b=document.createElement('button');b.type='button';b.dataset.key=name+'(';
                    const spec=section==='space' && ArchSpatial.cmd.identify(name+'(');
                    const caption=spec?spec.title:section==='geometry'?geoNames.get(name):titles[name];
                    if(spec) b.title=spec.signatures.map(sig=>spec.command+'(名称,'+sig.map(f=>f.label).join(',')+')').join(' / ');
                    if(caption)b.textContent=caption;else face(b,b.dataset.key);
                    const alias=name==='logbase'?'logb':name==='lg'?'log10':'';
                    const short=section==='math' && shortNames[name];
                    if(query && ![title,name,alias,b.textContent,short || ''].join(' ').toLowerCase().includes(query)) continue;
                    if (short) {
                        const full=document.createElement('span'), compact=document.createElement('span');
                        full.className='arch-label-full';full.textContent=b.textContent;
                        compact.className='arch-label-short';compact.textContent=short;
                        b.setAttribute('aria-label',full.textContent);
                        b.replaceChildren(full,compact);
                    }
                    grid.append(b);
                }
                if(grid.childElementCount){group.append(heading,grid);fragment.append(group);}
            }
            if(!fragment.childElementCount){const empty=document.createElement('p');empty.textContent='没有匹配的指令';fragment.append(empty);}
            list.replaceChildren(fragment);list.scrollTop=0;list.parentElement.refresh?.();
            for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.section===section));
        }
        const segment=ArchControls.bindSegment(dialog.querySelector('.cloud-seg'),modes,()=>section,next=>{
            section=next;segment.sync();renderMenu();
        });
        let closingAnimation = null;
        function hideMenu() {
            closingAnimation = null;
            dialog.classList.remove('closing');
            if (dialog.open) dialog.close();
        }
        function dismissMenu(onClosed) {
            if (!dialog.open || closingAnimation) return;
            dialog.classList.add('closing');
            const animation = dialog.getAnimations?.().find(effect => effect.animationName === 'modal-slide-down');
            if (!animation) {
                hideMenu();
                onClosed?.();
                return;
            }
            closingAnimation = animation;
            const finish = () => {
                if (closingAnimation !== animation) return;
                hideMenu();
                onClosed?.();
            };
            animation.finished.then(finish, finish);
        }
        menuButton.addEventListener('click',()=>{
            if(dialog.open)return;
            refresh();search.value='';section=engine()?.is3DMode?'space':'math';segment.sync();renderMenu();dialog.showModal();list.parentElement.refresh?.();menuButton.setAttribute('aria-expanded','true');
        });
        dialog.querySelector('[data-close]').addEventListener('click',()=>dismissMenu());
        dialog.addEventListener('cancel',event=>{
            event.preventDefault();
            dismissMenu();
        });
        dialog.addEventListener('close',()=>{
            if (!dialog.open) menuButton.setAttribute('aria-expanded','false');
        });
        
        dialog.addEventListener('click',event=>{
            if(event.target!==dialog) return;
            const r=dialog.getBoundingClientRect();
            if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dismissMenu();
        });
        dialog.addEventListener('keydown',e=>e.stopPropagation());
        search.addEventListener('input',renderMenu);
        list.addEventListener('click',e=>{
            const key=e.target.closest('[data-key]')?.dataset.key;
            if(key && !closingAnimation){
                dismissMenu(()=>{
                    if (window.isKeyboardOpen) keyboard.querySelector('#keyboard-input-display').focus({preventScroll:true});
                });
                press(key);
            }
        });
        return {setMode,refresh,hideMenu,pageChanged(){if(enabled)setCase(false);refresh();}};
    }
    return {create,shortNames};
})();
