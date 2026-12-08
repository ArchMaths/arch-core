/* Segmented switches and custom scrollbars shared by the file page and keyboard. */
(() => {
    class MathScroll extends HTMLElement {
        connectedCallback() {
            if (this.observer || this.closest('.entry-measure-host')) return;
            const strip=this.firstElementChild;
            if (!strip) return;
            const vertical=this.hasAttribute('vertical');
            const view=vertical?'clientHeight':'clientWidth', content=vertical?'scrollHeight':'scrollWidth';
            const position=vertical?'scrollTop':'scrollLeft', size=vertical?'height':'width';
            const start=vertical?'top':'left', pointer=vertical?'clientY':'clientX';
            const track=document.createElement('span'), thumb=document.createElement('span');
            track.className='math-scroll-track';thumb.className='math-scroll-thumb';track.hidden=true;
            const indicator=!!this.closest('.entry-item');
            if (indicator) {
                track.classList.add('math-scroll-indicator');
                track.setAttribute('aria-hidden','true');
            } else {
                track.setAttribute('role','scrollbar');
                track.setAttribute('aria-label',vertical?(strip.getAttribute('aria-label') || '列表')+'滚动位置':'横向滚动公式');
                track.setAttribute('aria-orientation',vertical?'vertical':'horizontal');
                strip.id ||= 'arch-scroll-area-'+(++MathScroll.sequence);
                track.setAttribute('aria-controls',strip.id);
                track.tabIndex=0;
            }
            track.append(thumb);this.append(track);
            const sync=()=>{
                const viewport=strip[view], max=strip[content]-viewport;
                track.hidden=!viewport || max<=1;
                if (indicator) strip.tabIndex=track.hidden?-1:0;
                if (track.hidden) return;
                const length=track[view];
                const extent=Math.min(length,Math.max(20,length*viewport/strip[content]));
                const offset=(length-extent)*Math.max(0,Math.min(max,strip[position]))/max;
                thumb.style[size]=extent+'px';
                thumb.style.transform=(vertical?'translateY(':'translateX(')+offset+'px)';
                if (!indicator) {
                    track.setAttribute('aria-valuemin','0');
                    track.setAttribute('aria-valuemax',String(max));
                    track.setAttribute('aria-valuenow',String(Math.round(strip[position])));
                }
            };
            if (!indicator) {
                let grab=null;
                const slide=e=>{
                    const bounds=track.getBoundingClientRect(), travel=bounds[size]-thumb.getBoundingClientRect()[size];
                    if (travel>0) strip[position]=(e[pointer]-bounds[start]-grab)/travel*(strip[content]-strip[view]);
                    sync();
                };
                track.onpointerdown=e=>{
                    if (!e.isPrimary || e.button!==0) return;
                    e.preventDefault();e.stopPropagation();
                    const box=thumb.getBoundingClientRect();
                    grab=e.target===thumb?e[pointer]-box[start]:box[size]/2;
                    track.setPointerCapture(e.pointerId);
                    slide(e);
                };
                track.onpointermove=e=>{if(grab!==null && track.hasPointerCapture(e.pointerId)) slide(e);};
                track.onlostpointercapture=()=>{grab=null;};
                track.onclick=e=>{e.preventDefault();e.stopPropagation();};
                if(vertical) track.onwheel=e=>{
                    if(!e.deltaY) return;
                    e.preventDefault();strip.scrollTop+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?strip.clientHeight:1);
                };
            }
            const keyboardTarget=indicator?strip:track;
            const onKey=e=>{
                const offsets=vertical?{ArrowUp:-32,ArrowDown:32,PageUp:-strip[view],PageDown:strip[view]}:{ArrowLeft:-32,ArrowRight:32};
                offsets.Home=-strip[content];offsets.End=strip[content];
                if (!Object.hasOwn(offsets,e.key)) return;
                e.preventDefault();e.stopPropagation();strip[position]+=offsets[e.key];sync();
            };
            keyboardTarget.addEventListener('keydown',onKey);
            strip.addEventListener('scroll',sync,{passive:true});
            this.observer=new ResizeObserver(sync);
            this.observer.observe(strip);
            this.refresh=sync;
            this.cleanup=()=>{
                strip.removeEventListener('scroll',sync);
                keyboardTarget.removeEventListener('keydown',onKey);
                track.remove();
            };
            sync();
        }
        disconnectedCallback() {
            this.observer?.disconnect();this.observer=null;
            this.cleanup?.();this.cleanup=null;this.refresh=null;
        }
    }
    MathScroll.sequence=0;
    customElements.define('arch-math-scroll',MathScroll);

    function bindSegment(track, modes, getMode, setMode) {
            const options = [...track.querySelectorAll('.cloud-seg-opt')];
            const slider = track.querySelector('.cloud-seg-slider');
            let drag = null;
            let suppressClickUntil = 0;
            const currentIndex = () => Math.max(0, modes.indexOf(getMode()));
            const clampIndex = index => Math.max(0, Math.min(modes.length - 1, index));
            const moveSlider = (index, animate) => {
                track.classList.toggle('dragging', !animate);
                slider.style.translate = (index * 100) + '%';
            };
            const sync = () => {
                const index = currentIndex();
                options.forEach((option, i) => option.classList.toggle('active', i === index));
                moveSlider(index, true);
            };

            options.forEach((option, i) => option.addEventListener('click', () => {
                if (Date.now() >= suppressClickUntil && i !== currentIndex())
                    setMode(modes[i]);
            }));
            track.addEventListener('pointerdown', event => {
                if (!event.isPrimary || event.button !== 0 || drag)
                    return;
                drag = {pointerId: event.pointerId, startX: event.clientX, index: currentIndex(), moved: false};
                track.classList.add('pressing');
                try {
                    track.setPointerCapture(event.pointerId);
                } catch (_) {}
            });
            track.addEventListener('pointermove', event => {
                if (!drag || event.pointerId !== drag.pointerId)
                    return;
                const dx = event.clientX - drag.startX;
                if (!drag.moved && Math.abs(dx) <= 6)
                    return;
                drag.moved = true;
                const step = track.getBoundingClientRect().width / modes.length;
                moveSlider(clampIndex(drag.index + dx / step), false);
            });
            const endDrag = event => {
                if (!drag || event.pointerId !== drag.pointerId)
                    return;
                const {startX, index, moved} = drag;
                drag = null;
                track.classList.remove('pressing');
                if (event.type !== 'pointerup') {
                    sync();
                    return;
                }
                const rect = track.getBoundingClientRect();
                const step = rect.width / modes.length;
                const target = moved ? Math.round(index + (event.clientX - startX) / step)
                    : Math.floor((event.clientX - rect.left) / step);
                const next = modes[clampIndex(target)];
                if (moved)
                    suppressClickUntil = Date.now() + 100;
                if (next === getMode())
                    sync();
                else
                    setMode(next);
            };
            track.addEventListener('pointerup', endDrag);
            track.addEventListener('pointercancel', endDrag);
            track.addEventListener('lostpointercapture', endDrag);
            sync();
            return {options, sync};
        }


    const controlSurface='#entry-list,#keyboard,#keyboard-catalog,#plot-list-tools,#plot-input-menu,#keyboard-toggle-container,'+
        '#status-pill,#view-mode-toggle-circle,#reset-view-btn,#selection-mode-btn,#screenshot-btn,#annotation-split-btn,button,.btn,[role="button"]';
    // Cancel native selection/image dragging without cancelling taps, scrolling,
    // or the sidebar's pointer-captured reorder gesture.
    let pointerField=null;
    function collapsePointerRange(field) {
        if (field!==pointerField || !field || field.selectionStart==null || field.selectionStart===field.selectionEnd) return;
        const caret=field.selectionDirection==='backward'?field.selectionStart:field.selectionEnd;
        field.setSelectionRange(caret,caret);
    }
    // Native text inputs may ignore user-select on touch. Keep the tap caret,
    // but do not leave a selection handle over an input on a control surface.
    document.addEventListener('pointerdown',event=>{
        pointerField=event.isPrimary && event.button===0 && event.target.matches?.('input,textarea') &&
            event.target.closest(controlSurface) ? event.target : null;
    },true);
    document.addEventListener('select',event=>collapsePointerRange(event.target),true);
    document.addEventListener('pointerup',()=>collapsePointerRange(pointerField),true);
    document.addEventListener('dblclick',event=>collapsePointerRange(event.target),true);
    document.addEventListener('keydown',()=>{pointerField=null;},true);
    document.addEventListener('focusout',event=>{if(event.target===pointerField)pointerField=null;},true);
    function suppressNativeSelection(event) {
        const target=event.target;
        if (!target.closest?.(controlSurface)) return;
        if (target.matches('input,textarea') && target!==pointerField && event.type!=='dragstart') return;
        event.preventDefault();
    }
    for (const type of ['selectstart','dragstart','contextmenu'])
        document.addEventListener(type,suppressNativeSelection);

    window.ArchControls={bindSegment};
})();
