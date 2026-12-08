const ArchPlotDimension=(()=>{
    const preference='arch.ui.convert3DNotification';
    const spatial={x:'x3d',y:'y3d',implicit:'implicit3d'};
    function init(engine) {
        const control=document.getElementById('convert-3d-notification-toggle');
        engine.convert3DNotificationEnabled=true;
        try{engine.convert3DNotificationEnabled=window.ArchGammaAgent.storage.getItem(preference)!=='false';}catch{}
        control.checked=engine.convert3DNotificationEnabled;
        control.addEventListener('change',()=>setPreference(engine,control.checked));
    }
    function setPreference(engine,enabled) {
        engine.convert3DNotificationEnabled=enabled;
        document.getElementById('convert-3d-notification-toggle').checked=enabled;
        try{window.ArchGammaAgent.storage.setItem(preference,String(enabled));}catch{}
    }
    function eligible(entry) {
        return entry?.type==='function' && Object.hasOwn(spatial,entry.plotType) &&
            (entry.plotType!=='implicit'||!entry.sign||entry.sign==='=');
    }
    function apply(entry,choice) {
        if(!entry||!choice)return;
        if(choice==='3d'&&eligible(entry))entry.plotType=spatial[entry.plotType];
        if(eligible(entry)||Object.values(spatial).includes(entry.plotType))entry.extendTo3D=false;
    }
    function choose(engine) {
        const present=()=>new Promise(resolve=>{
            const overlay=document.createElement('div'),previous=document.activeElement;
            overlay.id='plot-dimension-modal';overlay.className='cloud-upload-modal-overlay';
            overlay.innerHTML='<section class="cloud-upload-modal" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="plot-dimension-title"><h3 id="plot-dimension-title">3D对象转换</h3><div class="cloud-upload-modal-notice">将图像添加到 XY 平面，或将表达式解析为三维曲面。</div><label class="checkbox-list-item object-confirmation-option"><span>下次不再显示</span><input type="checkbox" id="plot-dimension-skip"></label><div class="cloud-upload-modal-actions"><button type="button" class="checkbox-modal-btn checkbox-cancel" data-choice="cancel">放弃输入</button><button type="button" class="checkbox-modal-btn checkbox-cancel" data-choice="xy">添加2D对象</button><button type="button" class="checkbox-modal-btn checkbox-cancel" data-choice="3d">添加3D对象</button></div></section>';
            const buttons=Array.from(overlay.querySelectorAll('button'));
            const controls=Array.from(overlay.querySelectorAll('input,button'));
            const skip=overlay.querySelector('#plot-dimension-skip');
            skip.onchange=()=>setPreference(engine,!skip.checked);
            function close(choice) {
                document.removeEventListener('keydown',key,true);overlay.remove();
                if(previous?.isConnected)previous.focus({preventScroll:true});
                resolve(choice);
            }
            function key(event) {
                if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close('cancel');}
                else if(event.key==='Tab') {
                    event.preventDefault();event.stopImmediatePropagation();
                    const at=controls.indexOf(document.activeElement),length=controls.length;
                    controls[at<0?(event.shiftKey?length-1:0):(at+(event.shiftKey?length-1:1))%length].focus();
                }
            }
            buttons.forEach(button=>button.onclick=()=>close(button.dataset.choice));
            document.body.append(overlay);document.addEventListener('keydown',key,true);
            overlay.firstElementChild.focus({preventScroll:true});
        });
        const decision=(engine._objectConfirmationQueue||Promise.resolve()).then(present);
        engine._objectConfirmationQueue=decision.catch(()=>null);
        return decision;
    }
    function submit(engine,source,options) {
        const editing=engine.entries[engine.editingEntryIndex];
        const commit=choice=>{
            if(choice==='cancel')return;
            if(!editing)return engine.addEntry(source,{...options,plotDimension:choice});
            const i=engine.entries.indexOf(editing);
            if(i<0)return;
            engine.editingEntryIndex=i;
            try{return engine.applyEditToEntry(source,options.mathFactorials,choice);}
            finally{engine.editingEntryIndex=-1;}
        };
        if(!engine.is3DMode)return commit(null);
        if(!engine.convert3DNotificationEnabled)return commit('3d');
        if(engine.areObjectConfirmationsSuppressed() || (editing&&!['function','text','custom_function_definition'].includes(editing.type)))return commit(null);
        const input=engine.normalizeMathInput(source),decl=engine.getEntryInputDeclaration(input);
        if(/^(?:\/\/|\$|\/-\/|data:image)/i.test(input)||decl&&decl.kind!=='function')return commit(null);
        const draft=ArchKeyboardPreview.parsingContext(engine),initial=draft.entries.length;
        let ask=false;
        try {
            if(decl && !editing && engine.findEntryInputConflict(decl)<0) {
                draft.appendParsedInput(input,decl,-1,null,false,options.plotHue);
                ask=draft.entries.slice(initial).some(eligible);
            } else if(!decl)ask=eligible(draft.parseInputInternal(input.toLowerCase(),input,engine.entries.indexOf(editing)));
        }catch{ /* The regular input path reports parse errors. */ }
        return ask?choose(engine).then(commit):commit(null);
    }
    return {init,apply,submit,eligible};
})();
