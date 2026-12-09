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
        // Shift uses the left-arrow icon turned to point up (keyboard-layout.css), on both keypads.
        icons.set('shift',icons.get('←'));
        for(const legacyShift of keyboard.querySelectorAll('[data-key="shift"],[data-key^="shift_page"]')) {
            const img=icons.get('←')?.cloneNode(false);
            if(!img) continue;
            img.alt='';img.removeAttribute('style');img.className='arch-shift-icon';
            legacyShift.replaceChildren(img);legacyShift.setAttribute('aria-label','shift');
        }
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
        const letterKeys=[];
        function keyButton(key,custom=false) {
            const button=document.createElement('button');
            button.type='button';button.dataset.key=key;
            if(custom) {button.dataset.symbol='';button.title=key;}
            const color=['del','enter'].includes(key)?'keyboard-del-enter-color':['←','→','paste'].includes(key)?'keyboard-arrow-color':'keyboard-default-color';
            button.className='btn arch-new-key '+color;
            if (!custom && icons.get(key)) {
                const img=icons.get(key).cloneNode(false);
                img.alt='';button.append(img);
                if(key==='shift'){img.removeAttribute('style');img.className='arch-shift-icon';}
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
        // Page 4: the names created so far, by kind (tabs on the left), in a 6 x 4 grid. A point inserts its
        // coordinate reference [A,x], [A,y] or [A,z] (switch under the tabs) as one token, deleted as a whole.
        const symbolTabs=[['variables','变量名','创建的变量名会显示在这里'],['functions','函数名','创建的函数名会显示在这里'],
            ['points','点坐标','创建的点会显示在这里']];
        let symbolTab='variables', pointAxis='x';
        const side=document.createElement('div');side.className='arch-symbol-side';
        const tabList=document.createElement('div');tabList.className='arch-symbol-tabs';tabList.setAttribute('role','tablist');
        const tabButtons=symbolTabs.map(([id,label])=>{
            const b=document.createElement('button');b.type='button';b.className='arch-symbol-tab';
            b.dataset.tab=id;b.setAttribute('role','tab');b.textContent=label;tabList.append(b);return b;
        });
        const axisSwitch=document.createElement('div');axisSwitch.className='arch-axis-switch';
        axisSwitch.setAttribute('role','radiogroup');axisSwitch.setAttribute('aria-label','坐标分量');
        const axisButtons=['x','y','z'].map(axis=>{
            const b=document.createElement('button');b.type='button';b.dataset.axis=axis;b.textContent=axis;
            b.setAttribute('role','radio');b.setAttribute('aria-label',axis+' 坐标');axisSwitch.append(b);return b;
        });
        side.append(tabList,axisSwitch);
        side.addEventListener('click',event=>{
            const tab=event.target.closest('[data-tab]'), axis=event.target.closest('[data-axis]');
            if(tab) symbolTab=tab.dataset.tab;
            else if(axis) pointAxis=axis.dataset.axis;
            else return;
            event.stopPropagation();
            symbolsKey=null;refreshSymbols();
            if(tab) pool.scrollTop=0;
        });
        const pool=document.createElement('div');
        pool.className='arch-symbol-grid';pool.setAttribute('role','group');
        const scroll=document.createElement('arch-math-scroll');
        scroll.className='arch-symbol-scroll';scroll.setAttribute('vertical','');scroll.append(pool);
        const actions=document.createElement('div');actions.className='arch-symbol-actions';
        for(const k of ['←','→','del','enter']) actions.append(keyButton(k));
        const emptyHint=document.createElement('span');
        emptyHint.className='arch-symbol-empty-hint';
        emptyHint.hidden=true;
        modern[3].append(side,scroll,actions,emptyHint);
        // '2d' for planar points, '3d' for spatial ones, '' otherwise.
        function pointKind(e,entry) {
            if(!entry.name) return '';
            if(entry.spatial) return entry.spatialShape?.kind==='point' ? '3d' : '';
            return e.isGeometryPointMarker?.(entry) && Number.isFinite(entry.x_val) && Number.isFinite(entry.y_val) ? '2d' : '';
        }
        function refreshSymbols() {
            const e=engine(), entries=e?.entries || [], is3D=!!e?.is3DMode;
            if(!is3D && pointAxis==='z') pointAxis='x';
            const names=[];
            for(const entry of entries) {
                if(symbolTab==='variables' && (entry.type==='variable'||entry.type==='constant') && entry.name) names.push([entry.name]);
                if(symbolTab==='functions' && (entry.type==='custom_function_definition'||entry.type==='advanced_custom_function_definition') && entry.name) names.push([entry.name]);
                if(symbolTab==='points') {const kind=pointKind(e,entry);if(kind) names.push([entry.name,kind]);}
            }
            const signature=JSON.stringify([symbolTab,pointAxis,is3D,names]);
            if(signature===symbolsKey) return;
            symbolsKey=signature;
            for(const b of tabButtons) {
                const on=b.dataset.tab===symbolTab;
                b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));
            }
            const axes=is3D?3:2;
            axisSwitch.hidden=symbolTab!=='points';
            axisSwitch.style.setProperty('--axes',axes);
            axisSwitch.style.setProperty('--axis-index',['x','y','z'].indexOf(pointAxis));
            axisButtons[2].hidden=!is3D;
            for(const b of axisButtons) b.setAttribute('aria-checked',String(b.dataset.axis===pointAxis));
            const seen=new Set(), buttons=[];
            for(const [name,kind] of names) {
                if(seen.has(name)) continue;
                seen.add(name);
                if(symbolTab==='points') {
                    const b=keyButton('['+name+','+pointAxis+']',true);
                    b.textContent=name;b.setAttribute('aria-label',name+' 的 '+pointAxis+' 坐标');
                    // A planar point has no z coordinate.
                    if(kind==='2d' && pointAxis==='z') b.disabled=true;
                    buttons.push(b);
                } else buttons.push(keyButton(name+(symbolTab==='functions'?'(':''),true));
            }
            emptyHint.textContent=symbolTabs.find(([id])=>id===symbolTab)[2];
            emptyHint.hidden=buttons.length>0;
            while (buttons.length<24) {
                const empty=document.createElement('span');
                empty.className='arch-symbol-placeholder';
                empty.setAttribute('aria-hidden','true');
                buttons.push(empty);
            }
            const offset=pool.scrollTop;
            pool.replaceChildren(...buttons);
            pool.scrollTop=offset;
            scroll.refresh?.();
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
