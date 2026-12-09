/* Plot sidebar controls. The presentation order is independent of evaluation order; with ordered drawing it is also the drawing order. */
window.ArchPlotSidebar=(()=>{
    function rank(entry) {
        if (!entry) return -1; // The global playback controls are pinned above entries.
        return Number.isSafeInteger(entry.sidebarOrder) && entry.sidebarOrder>=0 ? entry.sidebarOrder : Number.MAX_SAFE_INTEGER;
    }
    function create(engine) {
        const list=engine.entryList, sidebar=engine.sidebar;
        const toggle=document.getElementById('plot-reorder-btn'), more=document.getElementById('plot-input-menu-btn');
        const menu=document.getElementById('plot-input-menu');
        const formula=menu.querySelector('[data-plot-input="formula"]');
        function copyIcon(target,source) {target.querySelector('img').src=document.querySelector(source).src;}
        copyIcon(toggle,'#ordered-drawing-icon');
        copyIcon(more,'label[for="async-drawing-toggle"] img');
        copyIcon(menu,'label[for="async-drawing-toggle"] img');
        copyIcon(formula,'#keyboard-toggle-btn img');
        menu.style.setProperty('--plot-ai-mask','url("'+document.querySelector('#ai-chat-btn img').src+'")');
        sidebar.style.setProperty('--plot-card-more','url("'+document.querySelector('#top-right-menu-icon img').src+'")');
        document.body.append(menu);
        const syncStatusPosition=()=>{
            if(engine.showFpsLabel) engine.updateOverlayPositions();
        };
        new ResizeObserver(syncStatusPosition).observe(sidebar);
        window.addEventListener('resize',syncStatusPosition);
        // Undo and redo live at the top right of the sidebar in every layout: plot and geometry,
        // plus code and statistics in landscape (see plot-sidebar.css). They no longer float on the canvas.
        const history=document.getElementById('canvas-history');
        const toolbar=document.getElementById('plot-list-tools');
        toolbar.prepend(history);
        const foldedIcon=menu.querySelector('.plot-menu-folded-icon');
        const menuItems=menu.querySelector('.plot-input-menu-items');
        const textDialog=document.getElementById('plot-text-dialog');
        const textForm=textDialog.querySelector('form'), textInput=textForm.querySelector('textarea');
        let sorting=false,drag=null,frame=0,anchor=null,textTrigger=null,textEdit=null;
        let menuAnimations=[],closingMenu=false;

        function closeMenu() {
            for(const animation of menuAnimations) {
                animation.onfinish=null;
                animation.cancel();
            }
            menuAnimations=[];
            closingMenu=false;
            menu.hidden=true;
            menu.inert=false;
            foldedIcon.hidden=true;
            anchor?.setAttribute('aria-expanded','false');
            anchor=null;
        }
        function dismissMenu(restoreFocus=false) {
            const trigger=anchor;
            const finish=()=>{
                closeMenu();
                if(restoreFocus) trigger?.focus({preventScroll:true});
            };
            if(!menuAnimations.length) {finish();return;}
            if(closingMenu) return;
            closingMenu=true;
            menu.inert=true;
            menuAnimations[0].onfinish=finish;
            for(const animation of menuAnimations) animation.reverse();
        }
        function showMenu(button) {
            if(anchor===button && !menu.hidden && !closingMenu) {dismissMenu(true);return;}
            closeMenu();
            anchor=button;
            const start=getArchPanelBounds(button);
            const fromBottom=button===more;
            const keyboardFocus=button.matches(':focus-visible');
            formula.hidden=fromBottom;
            menu.hidden=false;
            button.setAttribute('aria-expanded','true');

            const anchorBounds=fromBottom ? button.parentElement.getBoundingClientRect() : start;
            menu.style.borderRadius=fromBottom ? Math.min(anchorBounds.width,anchorBounds.height)/2+'px' : '';
            const {width,height}=menu.getBoundingClientRect();
            const bottom=anchorBounds.top+anchorBounds.height;
            if(fromBottom) {
                menu.style.left=anchorBounds.left+'px';
                menu.style.top=(bottom-height)+'px';
            } else {
                const top=bottom+height+12<=innerHeight ? bottom+6 : start.top-height-6;
                menu.style.left=Math.max(6,Math.min(innerWidth-width-6,start.left))+'px';
                menu.style.top=Math.max(6,Math.min(innerHeight-height-6,top))+'px';
            }

            const focusMenu=()=>{
                menu.inert=false;
                if(keyboardFocus) menuItems.querySelector('button:not([hidden])').focus({preventScroll:true});
            };
            if(!fromBottom || !archCanMorphPanels()) {focusMenu();return;}

            const end=getArchPanelBounds(menu);
            const dip={...start,top:start.top+Math.min(10,Math.max(0,innerHeight-start.top-start.height-2))};
            const [folded,unfolded]=archPanelMorphKeyframes(start,end);
            const [lowered]=archPanelMorphKeyframes(dip,end);
            const duration=320, timing={duration,fill:'both'};
            const iconScale=' scale('+end.width/start.width+','+end.height/start.height+')';
            foldedIcon.hidden=false;
            menu.inert=true;
            const surface=menu.animate([
                {...folded,easing:'ease-out'},
                {...lowered,offset:.21,easing:'cubic-bezier(.25,.62,.36,1)'},
                unfolded
            ],timing);
            menuAnimations=[
                surface,
                foldedIcon.animate([
                    {opacity:1,transform:'translate(-50%,-50%)'+iconScale},
                    {opacity:1,offset:.21,transform:'translate(-50%,-50%)'+iconScale},
                    {opacity:0,offset:.43,transform:'translate(-50%,-50%)'},
                    {opacity:0}
                ],timing),
                menuItems.animate([{opacity:0},{opacity:0,offset:.46},{opacity:1}],timing)
            ];
            surface.onfinish=focusMenu;
        }
        more.addEventListener('click',()=>showMenu(more));
        list.addEventListener('scroll',closeMenu,{passive:true});
        window.addEventListener('resize',closeMenu);
        document.addEventListener('pointerdown',event=>{
            if(!menu.hidden && !event.target.closest('#plot-input-tools,#plot-input-menu,.plot-input-plus')) dismissMenu();
        },true);

        function fitTextDialog() {
            const view=window.visualViewport;
            if(!textDialog.open || !view) return;
            const bottom=Math.max(0,document.documentElement.clientHeight-view.offsetTop-view.height);
            textDialog.style.setProperty('--plot-text-top',view.offsetTop+'px');
            textDialog.style.setProperty('--plot-text-bottom',bottom+'px');
            textDialog.style.setProperty('--plot-text-visible-height',view.height+'px');
        }
        window.visualViewport?.addEventListener('resize',fitTextDialog);
        window.visualViewport?.addEventListener('scroll',fitTextDialog);
        textInput.addEventListener('input',()=>textInput.setCustomValidity(''));
        // The text dialog adds a text entry, or (openText with onSubmit) edits other free text such as a point label,
        // so text is never typed on the math keyboard.
        const textTitle=textDialog.querySelector('#plot-text-title'), textConfirm=textDialog.querySelector('.checkbox-confirm');
        // singleLine: Enter confirms instead of starting a new line (point labels).
        let textSingleLine=false;
        function openText({title='输入文本',value='',confirm='添加',allowEmpty=false,onSubmit=null,trigger=null,singleLine=false}={}) {
            if(window.isKeyboardOpen) window.closeKeyboard(false);
            textTrigger=trigger;
            textEdit=onSubmit;
            textSingleLine=singleLine;
            textForm.reset();
            textTitle.textContent=title;
            textConfirm.textContent=confirm;
            textInput.required=!allowEmpty;
            textInput.value=value;
            textInput.setCustomValidity('');
            textDialog.showModal();
            fitTextDialog();
            textInput.focus({preventScroll:true});
            textInput.setSelectionRange(value.length,value.length);
        }
        window.ArchTextInput={open:openText};
        textForm.addEventListener('submit',event=>{
            event.preventDefault();
            const value=textInput.value;
            if(textEdit) {
                const submit=textEdit;
                textEdit=null;
                textDialog.close();
                submit(value);
                return;
            }
            if(!value.trim()) {
                textInput.setCustomValidity('请输入文本');
                textInput.reportValidity();
                return;
            }
            engine.addEntry('//'+value);
            textDialog.close();
        });
        textDialog.querySelector('[data-cancel]').addEventListener('click',()=>textDialog.close());
        textDialog.addEventListener('keydown',event=>{
            event.stopPropagation();
            if(textSingleLine && event.target===textInput && event.key==='Enter' && !event.isComposing && !event.shiftKey) {
                event.preventDefault();
                textForm.requestSubmit();
            }
        });
        textDialog.addEventListener('close',()=>{
            const trigger=textTrigger;
            textTrigger=null;textEdit=null;
            if(!textDialog.open) trigger?.focus({preventScroll:true});
        });

        menu.addEventListener('click',event=>{
            event.stopPropagation();
            const kind=event.target.closest('[data-plot-input]')?.dataset.plotInput;
            if(!kind) return;
            const trigger=anchor;
            leave();
            if(kind==='ai') {
                const panel=document.getElementById('ai-chat-panel');
                if(!panel || getComputedStyle(panel).display==='none' || panel.classList.contains('chat-hidden'))
                    document.getElementById('ai-chat-btn').click();
            } else if(kind==='text') {
                openText({trigger});
            } else newInput(kind==='points' ? '/-/' : '');
        });
        function newInput(prefix='') {
            leave();engine.editingEntryIndex=-1;window.globalOpenKeyboardForEdit(prefix);
        }
        list.addEventListener('click',event=>{
            const button=event.target.closest('.plot-quick-input button');
            if(!button)return;
            event.stopPropagation();
            if(button.classList.contains('plot-input-plus')) showMenu(button);else newInput();
        });

        function mount(row) {
            if(!row.entry || !row.element) return;
            const card=row.element.firstElementChild;
            const overlay=card.lastElementChild?.classList.contains('entry-sort-handle') ? card.lastElementChild : null;
            if(sorting && !overlay) {
                for(const child of card.children) child.inert=true;
                const handle=document.createElement('button');
                handle.type='button';handle.className='entry-sort-handle';
                handle.setAttribute('aria-label','拖动或用上下方向键移动 '+(row.entry.autoNumber || row.entry.name || row.entry.expr));
                card.append(handle);
            } else if(!sorting && overlay) {
                overlay.remove();
                for(const child of card.children) child.inert=false;
            }
        }
        function endDrag() {
            if(!drag) return;
            const {id,line,ghost}=drag;drag=null;
            cancelAnimationFrame(frame);frame=0;line.remove();ghost.remove();
            if(list.hasPointerCapture(id)) list.releasePointerCapture(id);
        }
        function setSorting(value) {
            closeMenu();endDrag();
            if(sorting===value) return;
            sorting=value;sidebar.classList.toggle('plot-reordering',value);
            toggle.setAttribute('aria-pressed',String(value));
            toggle.setAttribute('aria-label',value?'完成排序':'重新排序');toggle.title=toggle.getAttribute('aria-label');
            if(value) {
                engine.finishEntrySidebarScroll();
                engine.finishEntryCardAnimation(false);
                const expanded=engine.entries.filter(e=>e.expanded);
                for(const e of expanded) e.expanded=false;
                if(expanded.length) engine.updateEntryList({rows:expanded,onlyRows:true});
            }
            for(const row of engine.ensureEntryVirtualList().mounted) mount(row);
        }
        function leave() {setSorting(false);}
        toggle.addEventListener('click',()=>setSorting(!sorting));
        document.addEventListener('keydown',event=>{
            if(event.key!=='Escape') return;
            if(!menu.hidden) dismissMenu(true);
            else if(sorting) {leave();toggle.focus();}
        });
        const visibleRows=()=>engine.ensureEntryVirtualList().rows.filter(row=>row.entry);
        // Keep filtered-out entries in their previous slots.
        function move(entry,before) {
            const all=engine.entries.slice().sort((a,b)=>rank(a)-rank(b));
            const visible=all.filter(e=>engine.entryMatchesSidebarFilter(e)), from=visible.indexOf(entry);
            if(from<0 || entry===before || (before && !visible.includes(before)))return;
            visible.splice(from,1);
            const to=before?visible.indexOf(before):visible.length;
            if(to===from)return;
            visible.splice(to,0,entry);
            engine.finishEntrySidebarScroll();
            engine.pushSnapshot();
            let i=0;
            all.forEach((e,index)=>{(engine.entryMatchesSidebarFilter(e)?visible[i++]:e).sidebarOrder=index;});
            engine.updateEntryList({structural:true});
            // With ordered drawing, entries are drawn in sidebar order (see getSceneDrawOrder).
            if(engine.orderedDrawingEnabled)engine.requestDraw();
        }
        list.addEventListener('keydown',event=>{
            const handle=event.target.closest('.entry-sort-handle');
            if(!handle || !['ArrowUp','ArrowDown'].includes(event.key))return;
            event.preventDefault();event.stopPropagation();
            const entry=engine.entries[Number(handle.closest('.entry-item').dataset.index)];
            const rows=visibleRows(),at=rows.findIndex(row=>row.entry===entry);
            if(at<0 || (event.key==='ArrowUp'?at===0:at===rows.length-1))return;
            move(entry,event.key==='ArrowUp'?rows[at-1].entry:rows[at+2]?.entry);
            engine._entryVirtual.byEntry.get(entry)?.element?.querySelector('.entry-sort-handle')?.focus({preventScroll:true});
        });
        function position() {
            if(!drag) return;
            const state=engine.ensureEntryVirtualList(), {y}=drag, view=list.getBoundingClientRect();
            drag.moved ||= Math.abs(y-drag.startY)>3;
            if(!drag.moved) return;
            drag.line.hidden=false;drag.ghost.hidden=false;
            if(!state.byEntry.has(drag.entry) || drag.filter!==engine.categoryFilterMode) {endDrag();return;}
            const edge=Math.min(40,view.height/4);
            const speed=y<view.top+edge?-Math.min(16,(view.top+edge-y)/2):
                y>view.bottom-edge?Math.min(16,(y-view.bottom+edge)/2):0;
            const previousTop=list.scrollTop;
            if(speed) list.scrollTop+=speed;
            const bounds=state.content.getBoundingClientRect(), local=y-bounds.top;
            let slot=state.index.at(local);
            if(local>state.index.prefix(slot)+state.rows[slot].height/2) slot++;
            if(!state.rows[0].entry) slot=Math.max(1,slot);
            drag.before=state.rows[slot]?.entry;
            drag.line.style.top=state.index.prefix(slot)+'px';
            drag.ghost.style.top=Math.min(view.bottom-drag.ghost.offsetHeight,Math.max(view.top,y-drag.grab))+'px';
            return list.scrollTop!==previousTop;
        }
        function tick() {frame=0;if(position()) frame=requestAnimationFrame(tick);}
        function schedule() {if(!frame) frame=requestAnimationFrame(tick);}
        list.addEventListener('pointerdown',event=>{
            const handle=event.target.closest('.entry-sort-handle');
            if(!sorting || !handle || drag || !event.isPrimary || event.button!==0)return;
            event.preventDefault();event.stopPropagation();
            const card=handle.closest('.entry-item'), entry=engine.entries[Number(card.dataset.index)];
            const rect=card.getBoundingClientRect(),line=document.createElement('div'),ghost=document.createElement('div');
            line.className='plot-drop-line';ghost.className='plot-drag-card';line.hidden=ghost.hidden=true;ghost.setAttribute('aria-hidden','true');
            ghost.textContent=engine.entryExpressionPreview(entry.originalExprWithPoints || entry.expr || '');
            ghost.style.left=rect.left+'px';ghost.style.width=rect.width+'px';ghost.style.top=rect.top+'px';
            engine.ensureEntryVirtualList().content.append(line);document.body.append(ghost);
            drag={id:event.pointerId,entry,y:event.clientY,startY:event.clientY,grab:event.clientY-rect.top,line,ghost,filter:engine.categoryFilterMode};
            list.setPointerCapture(event.pointerId);
        });
        list.addEventListener('pointermove',event=>{
            if(drag?.id===event.pointerId){event.preventDefault();drag.y=event.clientY;schedule();}
        });
        list.addEventListener('pointerup',event=>{
            if(drag?.id!==event.pointerId)return;
            drag.y=event.clientY;position();if(!drag)return;
            const {entry,before,moved,filter}=drag;endDrag();
            if(moved && filter===engine.categoryFilterMode) move(entry,before);
        });
        for(const type of ['lostpointercapture','pointercancel']) list.addEventListener(type,event=>{if(drag?.id===event.pointerId)endDrag();});
        window.addEventListener('blur',endDrag);
        return {mount,leave,get sorting(){return sorting;}};
    }
    return {rank,create};
})();
