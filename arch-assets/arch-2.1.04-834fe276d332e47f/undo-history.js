// Undo/redo for direct manipulation. Commands, creations and deletions already record a snapshot themselves; this
// module adds the gestures that did not: moving objects and annotations, panning and zooming the view, rotating the 3D
// view, drawing or erasing annotations and dragging colour, transparency, thickness or value sliders. A gesture is one
// step: the state before the first pointer goes down is recorded once the last pointer is released and only if the
// state changed, so a slider records once per drag and release rather than on every move.
// It also keeps large strings (images, PDF and audio data) once for all snapshots, so the 50 kept steps stay small.
const ArchUndoHistory=(()=>{
    'use strict';
    const LIMIT=50;
    // Pointer gestures here may change the document: the drawing surface, the annotation toolbar, the entry cards and the
    // statistics column style controls.
    const SURFACES='#canvas-container, #annotation-menu, #entry-list, #statistics-details';
    // The history buttons themselves, the keyboard and playback toggles (a running animation is not a step).
    const IGNORED='#canvas-history, #plot-list-tools, #annotation-history, #keyboard, #keyboard-catalog, .play-toggle-btn, .frame-play-toggle-btn';
    const WHEEL_IDLE=450, MOVE_SLOP=4;

    // ---- Shared storage for large snapshot strings ----
    const TOKEN='\u0000arch-pool:', LARGE=2048, ids=new Map(), strings=[];
    function pack(key,value) {
        if(typeof value!=='string' || value.length<LARGE)return value;
        let id=ids.get(value);
        if(id===undefined){id=strings.length;strings.push(value);ids.set(value,id);}
        return TOKEN+id;
    }
    function unpack(key,value) {
        return typeof value==='string' && value.startsWith(TOKEN) ? strings[Number(value.slice(TOKEN.length))] ?? '' : value;
    }

    // The listeners are added when this file loads, before the drawing and 3D handlers, which stop some pointer events
    // for themselves; they do nothing until the calculator is attached.
    let engine=null, gesture=null, timer=0;
    const pointers=new Map();
    // The document is changing by itself (playing variables, frames or a running script).
    const live=()=>engine.globalPlayState!==0 || !!engine.isGlobalScriptRunning?.();
    function begin(kind) {
        if(gesture)return;
        gesture={kind,before:engine.saveSnapshot(),top:engine.undoStack.at(-1),size:engine.undoStack.length,live:live(),moved:false};
    }
    function finish() {
        clearTimeout(timer);timer=0;
        const g=gesture;gesture=null;
        if(!g)return;
        // The action recorded itself (creating objects, a 3D point drag, deleting, undo/redo, ...).
        if(engine.undoStack.at(-1)!==g.top || engine.undoStack.length!==g.size)return;
        // While the document animates, a tap is not an edit; only a real drag is.
        if(g.live && !g.moved && g.kind==='pointer')return;
        if(engine.saveSnapshot()===g.before)return;
        engine.undoStack.push(g.before);
        if(engine.undoStack.length>engine.maxStackSize)engine.undoStack.splice(0,engine.undoStack.length-engine.maxStackSize);
        engine.redoStack=[];
        engine.updateHistoryButtons();
    }
    function later(delay) {
        clearTimeout(timer);
        // Let the gesture's own pointerup/click handlers (and any immediate follow-up) run first.
        timer=setTimeout(()=>{if(!pointers.size)finish();},delay);
    }
    window.addEventListener('pointerdown',event=>{
        const target=event.target;
        if(!engine || !(target instanceof Element) || target.closest(IGNORED) || !target.closest(SURFACES))return;
        // A primary pointer starts a new contact: anything left over lost its pointerup.
        if(event.isPrimary)pointers.clear();
        pointers.set(event.pointerId,[event.clientX,event.clientY]);
        clearTimeout(timer);
        begin('pointer');
        gesture.kind='pointer';
    },true);
    window.addEventListener('pointermove',event=>{
        const start=pointers.get(event.pointerId);
        if(start && gesture && Math.hypot(event.clientX-start[0],event.clientY-start[1])>MOVE_SLOP)gesture.moved=true;
    },true);
    const release=event=>{
        if(!pointers.delete(event.pointerId) || pointers.size)return;
        later(40);
    };
    window.addEventListener('pointerup',release,true);
    window.addEventListener('pointercancel',release,true);
    // Wheel and trackpad zoom: a burst of wheel events is one step.
    window.addEventListener('wheel',event=>{
        const target=event.target;
        if(!engine || !(target instanceof Element) || !target.closest('#canvas-container'))return;
        begin('wheel');
        gesture.moved=true;
        if(!pointers.size)later(WHEEL_IDLE);
    },{capture:true,passive:true});

    // Annotation mode hides the sidebar, so it gets its own undo and redo buttons in the bottom-right corner, shown
    // while the annotation toolbar is open in that mode.
    function annotationButtons() {
        const menu=document.getElementById('annotation-menu');
        if(!menu || document.getElementById('annotation-history'))return [];
        const group=document.createElement('div');
        group.id='annotation-history';group.hidden=true;
        group.setAttribute('role','group');group.setAttribute('aria-label','编辑历史');
        const buttons=[['undo','撤回'],['redo','重做']].map(([action,label])=>{
            const button=document.createElement('button'), icon=document.createElement('img');
            button.id='annotation-'+action+'-btn';button.type='button';button.className='anno-history-btn';
            button.title=label;button.setAttribute('aria-label',label);button.disabled=true;
            icon.alt='';icon.src=document.querySelector('#'+action+'-btn img')?.src || '';
            button.append(icon);
            button.addEventListener('click',()=>engine[action]());
            group.append(button);
            return button;
        });
        document.body.append(group);
        const sync=()=>{group.hidden=engine.currentUIMode!=='annotation' || !menu.classList.contains('open');};
        new MutationObserver(sync).observe(menu,{attributes:true,attributeFilter:['class']});
        sync();
        return buttons;
    }
    function attach(calculator) {
        engine=calculator;
        engine.maxStackSize=LIMIT;
        const [undo,redo]=annotationButtons(), update=engine.updateHistoryButtons;
        engine.updateHistoryButtons=function(...args) {
            const result=update.apply(this,args);
            if(undo)undo.disabled=!this.undoStack.length;
            if(redo)redo.disabled=!this.redoStack.length;
            return result;
        };
        engine.updateHistoryButtons();
    }
    return {attach,pack,unpack,LIMIT};
})();
