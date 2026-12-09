// Creation tip cards in the geometry sidebar (2D and 3D). A card opens under the row of the active tool card and
// shows the construction steps with the current one highlighted. 3D cards (geometry3d-ui.js) add the creation
// method menu, inputs edited with the Arch keyboard and the create button; the 2D card follows the canvas
// clicks of the classic geometry tools.
const ArchGeometryGuide=(()=>{
    'use strict';
    const el=(tag,cls,txt)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(txt!==undefined)node.textContent=txt;return node;};
    // Rounded ">" drawn by CSS (mask), so it follows the text colour; rotate it for open states.
    const chevron=(cls='')=>{const icon=el('span','agc-chevron'+(cls?' '+cls:''));icon.setAttribute('aria-hidden','true');return icon;};

    // Step flow such as 绘制底面多边形 › 选择锥顶. Steps before `current` are done.
    function steps(list,current) {
        const box=el('ol','agc-steps');box.setAttribute('aria-label','创建步骤');
        list.forEach((text,i)=>{
            const item=el('li','agc-step');
            if(i)item.append(chevron('agc-step-sep'));
            item.append(el('span','agc-step-text',text));
            item.dataset.state=i<current?'done':i===current?'current':'next';
            if(i===current)item.setAttribute('aria-current','step');
            box.append(item);
        });
        return box;
    }

    // Insert the card after the last tool card on the same visual row as `tool` (cards wrap in their category).
    function placeAfterRow(card,tool,fallback) {
        if(!tool){fallback.prepend(card);return;}
        let last=tool;
        const top=tool.offsetTop;
        while(last.nextElementSibling?.offsetTop===top && last.nextElementSibling.matches('.geo-btn'))last=last.nextElementSibling;
        last.after(card);
    }

    // Software-drawn replacement for <select>: a borderless row with a rounded ">" that unfolds the list below it.
    let openMenu=null;
    function closeOpenMenu(restoreFocus=false) {
        const menu=openMenu;openMenu=null;
        if(!menu)return;
        menu.list.hidden=true;menu.wrap.classList.remove('open');
        menu.trigger.setAttribute('aria-expanded','false');
        if(restoreFocus && menu.trigger.isConnected)menu.trigger.focus({preventScroll:true});
    }
    document.addEventListener('pointerdown',event=>{if(openMenu && !openMenu.wrap.contains(event.target))closeOpenMenu();},true);
    function menu({label,caption,options,value,onChange}) {
        const wrap=el('div','agc-menu'), current=options.find(o=>String(o.value)===String(value))||options[0];
        const trigger=el('button','agc-menu-trigger');trigger.type='button';
        trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
        trigger.setAttribute('aria-label',label+'：'+current.text);trigger.dataset.value=current.value;
        trigger.append(chevron('agc-menu-chevron'),el('span','agc-menu-value',current.text));
        const list=el('div','agc-menu-list');list.hidden=true;list.setAttribute('role','listbox');list.setAttribute('aria-label',label);
        list.append(el('div','agc-menu-caption',caption));
        const items=options.map(option=>{
            const item=el('button','agc-menu-option');item.type='button';
            item.setAttribute('role','option');item.dataset.value=option.value;
            const selected=option===current;
            item.setAttribute('aria-selected',String(selected));item.classList.toggle('selected',selected);
            item.append(el('span','agc-menu-mark'),el('span','agc-menu-text',option.text));
            item.addEventListener('click',event=>{
                event.stopPropagation();closeOpenMenu();
                if(!selected)onChange(option.value);
            });
            list.append(item);return item;
        });
        const record={wrap,list,trigger};
        trigger.addEventListener('click',event=>{
            event.stopPropagation();
            if(openMenu===record){closeOpenMenu();return;}
            closeOpenMenu();
            openMenu=record;list.hidden=false;wrap.classList.add('open');trigger.setAttribute('aria-expanded','true');
            if(trigger.matches(':focus-visible'))(items.find(i=>i.classList.contains('selected'))||items[0]).focus({preventScroll:true});
        });
        wrap.addEventListener('keydown',event=>{
            if(event.key==='Escape' && openMenu===record){event.preventDefault();event.stopPropagation();closeOpenMenu(true);return;}
            if(!['ArrowDown','ArrowUp'].includes(event.key))return;
            event.preventDefault();event.stopPropagation();
            if(openMenu!==record){trigger.click();(items.find(i=>i.classList.contains('selected'))||items[0]).focus({preventScroll:true});return;}
            const at=items.indexOf(document.activeElement), step=event.key==='ArrowDown'?1:-1;
            items[(at<0?0:at+step+items.length)%items.length].focus({preventScroll:true});
        });
        wrap.append(trigger,list);
        return wrap;
    }

    // Pill-shaped create button: the same fill and rub/glow response as the dialog「确认」button.
    function primary(text) {
        const button=el('button','agc-primary checkbox-modal-btn checkbox-confirm',text);button.type='submit';
        window.makeRubbable?.(button,{maxTranslate:4,maxStretch:.08,maxSquash:.03,glowSize:120,releaseSelf:true});
        return button;
    }

    // Card inputs are edited with the Arch keyboard. Enter keeps the keyboard open and moves to the next input of
    // the card; after the last input the keyboard closes. Tapping elsewhere closes it as usual.
    let session=null;
    function clearEditing() {document.querySelectorAll('.agc-input-editing').forEach(n=>n.classList.remove('agc-input-editing'));}
    function endSession() {
        const ended=session;session=null;clearEditing();
        ended?.onClose?.();
    }
    let watching=false;
    function watchKeyboard() {
        const keyboard=document.getElementById('keyboard');
        if(watching || !keyboard)return;
        watching=true;
        new MutationObserver(()=>{
            if(window.isKeyboardOpen)return;
            if(session)endSession();
            if(command)endCommand();
        }).observe(keyboard,{attributes:true,attributeFilter:['class']});
    }
    function editInputs({inputs,start,apply,onFocus,onDone,onClose,scope}) {
        watchKeyboard();
        function open(key) {
            const input=inputs().find(i=>i.dataset.key===key);
            if(!input){window.closeKeyboard?.(false);return;}
            clearEditing();input.classList.add('agc-input-editing');
            session={scope,key,onClose};
            onFocus?.(key,input);
            const submit=text=>{
                apply(key,String(text).trim());
                const list=inputs(), at=list.findIndex(i=>i.dataset.key===key), next=list[at+1];
                if(next){open(next.dataset.key);return {keepOpen:true};}
                endSession();
                onDone?.();
                return undefined;
            };
            submit.keepOpenOnSubmit=true;
            window.globalOpenKeyboardForValue(input.value,submit);
            input.blur();
        }
        open(start);
    }
    // Re-rendered cards ask which input (if any) the keyboard is editing.
    const editing=scope=>session?.scope===scope?session.key:null;
    function input(key,value,label,scope,onClick) {
        const field=el('input','agc-input');
        field.type='text';field.readOnly=true;field.inputMode='none';field.autocomplete='off';field.spellcheck=false;
        field.value=value??'';field.dataset.key=key;field.setAttribute('aria-label',label);
        if(editing(scope)===key)field.classList.add('agc-input-editing');
        field.addEventListener('click',event=>{event.stopPropagation();onClick(key,field);});
        field.addEventListener('keydown',event=>{
            if(event.key!=='Enter' && event.key!==' ')return;
            event.preventDefault();event.stopPropagation();onClick(key,field);
        });
        return field;
    }

    // ---- 2D: the classic geometry tools are driven by canvas clicks (engine.geometryInteractionState). ----
    const planarSteps={
        point:['点按绘图区放置点'],intersect:['选择第一个对象','选择第二个对象'],midpoint:['选择第一个点','选择第二个点'],
        segment:['选择第一个端点','选择第二个端点'],ray:['选择起点','选择经过点'],line:['选择第一个点','选择第二个点'],
        vector:['选择起点','选择终点'],circle_pr:['选择圆心','选择圆上一点'],circle_cr:['选择圆心','输入半径'],
        circulararc:['选择圆心','选择起始点','选择终点'],parallelline:['选择一条线','选择经过点'],
        perpendicularline:['选择一条线','选择经过点'],anglebisector:['选择边上一点','选择顶点','选择另一边上一点'],
        ellipse:['选择第一个焦点','选择第二个焦点','选择曲线上一点'],hyperbola:['选择第一个焦点','选择第二个焦点','选择曲线上一点'],
        parabola:['选择焦点','选择准线'],polygon:['依次选择顶点','点回起始点闭合'],polyeq:['选择第一个顶点','选择相邻顶点','输入边数'],
        length:['选择第一个点','选择第二个点'],angle:['选择边上一点','选择顶点','选择另一边上一点'],area:['依次选择顶点','点回起始点闭合'],
        isparallel:['选择第一条线','选择第二条线'],isperpendicular:['选择第一条线','选择第二条线'],
        isconcyclic:['选择第一个点','选择第二个点','选择第三个点','选择第四个点'],rotate:['选择旋转中心','选择要旋转的点','输入角度'],
        reflect:['选择对称轴或对称中心','选择要作用的点'],translate:['选择向量或射线','选择要平移的点'],
        fitline:['依次选择点','点回起始点完成'],tangent:['选择曲线','选择经过点'],trace:['选择要追踪的点']
    };
    const openEnded={polygon:3,area:3,fitline:2};
    function planarStep(type,state) {
        const count=(state.pointsSelected?.length||0)+(state.objectsSelected?.length||0);
        if(openEnded[type])return count>=openEnded[type]?1:0;
        if(type==='translate' && state.dx_expr!==null && state.dx_expr!==undefined)return 1;
        return Math.min(count,(planarSteps[type]||[]).length-1);
    }
    function renderPlanar(engine) {
        const host=engine.geometryPanel;
        if(!host)return;
        host.querySelector('.agc-planar')?.remove();
        const state=engine.geometryInteractionState;
        if(engine.is3DMode || engine.currentUIMode!=='geometry' || !state?.active || !planarSteps[state.type])return;
        const tool=host.querySelector('.geo-btn[data-geo-type="'+state.type+'"]');
        const card=el('section','agc-card agc-planar');card.dataset.tool=state.type;card.setAttribute('aria-label','创建提示');
        const head=el('div','agc-head');
        head.append(el('strong','agc-title',tool?.querySelector('.geo-btn-text')?.textContent.trim()||state.type),
            el('code','agc-command',state.type.replace(/_(pr|cr)$/,'')));
        const hint=el('p','agc-hint',state.prompt||'');hint.setAttribute('role','status');
        card.append(head,steps(planarSteps[state.type],planarStep(state.type,state)),hint);
        placeAfterRow(card,tool,host);
    }
    function attachPlanar(engine) {
        const update=engine.updateGeometryInteractionUI;
        engine.updateGeometryInteractionUI=function(...args) {
            const value=update.apply(this,args);
            renderPlanar(this);
            return value;
        };
    }

    // ---- Keyboard command bubble (math typesetting on). While a geometry call such as point3D( is typed, the top
    // notification stays up until the call is closed. Like the sidebar card it shows the argument steps with the
    // current one highlighted and lets the user pick the construction; other notices interrupt it briefly. ----
    let command=null, restoreTimer=0;
    const promptElement=()=>{
        let prompt=document.getElementById('geometry-interaction-prompt');
        if(!prompt){prompt=el('div');prompt.id='geometry-interaction-prompt';document.body.append(prompt);}
        return prompt;
    };
    function closePromptMenu() {if(openMenu && document.getElementById('geometry-interaction-prompt')?.contains(openMenu.wrap))closeOpenMenu();}
    function renderCommand() {
        const {engine,hint}=command, prompt=promptElement();
        clearTimeout(engine._promptTimer);clearTimeout(restoreTimer);restoreTimer=0;
        const fields=hint.forms[hint.index]||[], current=Math.min(hint.arg,fields.length-1);
        const box=el('div','agc-keyhint'), head=el('div','agc-keyhint-head');
        const title=hint.title || engine.geometryToolTitles?.get(hint.name) ||
            document.querySelector('.geo-btn[data-geo-type="'+hint.name+'"] .geo-btn-text')?.textContent.trim();
        head.append(el('code','agc-keyhint-name',hint.command));
        if(title)head.append(el('span','agc-keyhint-title',title));
        head.append(el('span','agc-keyhint-progress','步骤 '+(current+1)+'/'+fields.length));
        box.append(head,steps(fields,current));
        if(hint.forms.length>1) {
            // Drop the shared leading 名称 so the options differ at a glance.
            const strip=hint.forms.every(f=>f[0]==='名称');
            box.append(menu({label:'构造方式',caption:'创建方法 共'+hint.forms.length+'种',value:String(hint.index),
                options:hint.forms.map((f,i)=>({value:String(i),text:(strip?f.slice(1):f).join(' · ')})),
                onChange:value=>command?.choose?.(Number(value))}));
        }
        // Taps inside the bubble must neither close the Arch keyboard nor take focus from it.
        box.addEventListener('click',event=>event.stopPropagation());
        box.addEventListener('mousedown',event=>event.preventDefault());
        prompt.classList.remove('error-state','multiline','geometry-tool-prompt');
        prompt.classList.add('agc-keyhint-prompt');
        prompt.replaceChildren(box);
        command.shown=true;
        if(!prompt.classList.contains('show')) {
            void prompt.offsetWidth;
            requestAnimationFrame(()=>{if(command?.shown)prompt.classList.add('show');});
        }
    }
    function endCommand() {
        if(!command)return;
        const ended=command;command=null;clearTimeout(restoreTimer);restoreTimer=0;
        closePromptMenu();
        const prompt=document.getElementById('geometry-interaction-prompt');
        if(ended.shown && prompt?.classList.contains('agc-keyhint-prompt'))prompt.classList.remove('show');
        window.ArchMathDisplay?.preferGeometryForm?.(null);
    }
    // hint: ArchMathDisplay.geometryHint for the text before the cursor (null ends the bubble); choose(index) applies a
    // construction picked in the menu.
    function commandHint(engine,hint,choose) {
        watchKeyboard();
        if(!hint){endCommand();return;}
        const key=[hint.name,hint.index,hint.arg,hint.forms.length].join(':');
        if(command?.key===key) {
            Object.assign(command,{hint,choose});
            // Unchanged: keep the bubble, or let a short notice finish before it comes back.
            if(command.shown || restoreTimer)return;
        } else command={engine,hint,choose,key,shown:false};
        renderCommand();
    }
    function attachPrompt(engine) {
        const show=engine.showTopPrompt;
        engine.showTopPrompt=function(text,isError,duration) {
            document.getElementById('geometry-interaction-prompt')?.classList.remove('agc-keyhint-prompt');
            if(command) {
                command.shown=false;closePromptMenu();clearTimeout(restoreTimer);restoreTimer=0;
                const shownFor=duration===undefined?800:duration;
                if(shownFor)restoreTimer=setTimeout(()=>{restoreTimer=0;if(command)renderCommand();},shownFor+60);
            }
            return show.apply(this,arguments);
        };
    }
    function lockSidewaysScroll(engine) {
        const panel=engine.geometryPanel;
        panel?.addEventListener('scroll',()=>{if(panel.scrollLeft)panel.scrollLeft=0;},{passive:true});
    }
    function attach(engine) {attachPlanar(engine);attachPrompt(engine);lockSidewaysScroll(engine);}

    return {chevron,steps,menu,primary,editInputs,editing,input,placeAfterRow,closeMenu:closeOpenMenu,attach,attachPlanar,renderPlanar,commandHint};
})();
