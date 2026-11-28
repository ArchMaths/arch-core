
window.ArchCardTouchGate = (() => {
    const pointers=new Set();let touches=0,mouse=false,armed=false,until=0;
    const held=()=>pointers.size>0||touches>0||mouse;
    const release=()=>{if(armed&&!held())until=performance.now()+100;};
    const expire=()=>{if(armed&&!held()&&performance.now()>=until)armed=false;};
    const blocked=target=>{expire();return armed&&(held()||performance.now()<until)&&!!target?.closest?.('.entry-item');};
    document.addEventListener('pointerdown',e=>{expire();pointers.add(e.pointerId);},true);
    for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{pointers.delete(e.pointerId);release();},true);
    document.addEventListener('mousedown',()=>{expire();mouse=true;},true);
    document.addEventListener('mouseup',()=>{mouse=false;release();},true);
    document.addEventListener('touchstart',e=>{expire();touches=e.touches.length;},true);
    for(const type of ['touchend','touchcancel'])document.addEventListener(type,e=>{touches=e.touches.length;release();},true);
    for(const type of ['mousedown','touchstart','pointerdown','mousemove','touchmove','pointermove','click'])
        document.addEventListener(type,e=>{if(blocked(e.target)){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();}},{capture:true,passive:false});
    window.addEventListener('blur',()=>{pointers.clear();touches=0;mouse=false;release();});
    return {arm(){
        armed=true;until=held()?Infinity:performance.now()+100;
        for(const id of pointers)try{document.body.setPointerCapture(id);}catch(_){}
    },blocked};
})();

window.ArchAppTools = (() => {
    const icons={"guide": "data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSIxMC41MzEyIiBoZWlnaHQ9IjEwLjUzMTIiIHZpZXdCb3g9IjAsMCwxMC41MzEyLDEwLjUzMTIiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKC0yMzQuNzM0NCwtMTc0LjczNDQpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMzQuNzM0NCwxODUuMjY1NnYtMTAuNTMxMmgxMC41MzEydjEwLjUzMTJ6IiBmaWxsLW9wYWNpdHk9IjAuMDAzOTIiIGZpbGw9IiNmZmZmZmYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIwIiBzdHJva2UtbGluZWNhcD0iYnV0dCIvPjxnIGZpbGw9Im5vbmUiIHN0cm9rZS1vcGFjaXR5PSIwLjk4ODI0IiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMS4yNSI+PGc+PHBhdGggZD0iTTIzNy45OTM3MiwxNzcuMzYxMjZsLTAuMDA0LC0wLjQ2NjE1Yy0wLjAyMTk2LC0wLjU1NjQ5IDAuMzIxMSwtMS4wNDEyNiAwLjc4NDA4LC0xLjA5NDgzYzAuMDA3NzIsLTAuMDAwOSAwLjAxNTQyLC0wLjAwMTY2IDAuMDIzMTEsLTAuMDAyMzFsMy44NzAxOSwtMC4wMTcxNGMwLjQ2MDE4LC0wLjAwMTI3IDAuODQ0NjEsMC40MzU2NCAwLjg2NzgsMC45OTc5OWMwLjAwMDM5LDAuMDA5MzcgMC4wMDA2NywwLjAxODcyIDAuMDAwODUsMC4wMjgwNWwwLjAwMzk0LDAuNDgwODZsMC4wMzU0OCw0LjY0NzYybDAuMDA5NTgsMS4xNzAwN2MwLjAyMTc0LDAuNTU2NDkgLTAuMzIxNSwxLjA0MTA3IC0wLjc4NDUsMS4wOTQzOWMtMC4wMDc3MiwwLjAwMDg4IC0wLjAxNTQxLDAuMDAxNjYgLTAuMDIzMSwwLjAwMjI5bC0zLjg2NTc4LDAuMDE3MDZjLTAuNDYwMTksMC4wMDE1NCAtMC44NDQ3OCwtMC40MzUxNyAtMC44NjgxNywtMC45OTc1Yy0wLjAwMDM5LC0wLjAwOTM3IC0wLjAwMDY5LC0wLjAxODcyIC0wLjAwMDg3LC0wLjAyODA1bC0wLjAwNzk3LC0wLjkyOTQyeiIgc3Ryb2tlLWxpbmVjYXA9ImJ1dHQiLz48cGF0aCBkPSJNMjM5LjcyMTc4LDE3OC4zMzk5OGwxLjg2NDE0LC0wLjAyNTQxIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMjM5Ljc3NDYxLDE4MC4wMTYzOGwxLjg2NDE1LC0wLjAyNTQxIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMjM5Ljc3NDE1LDE4MS43NTcyNmwxLjg2NDE1LC0wLjAyNTQxIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L2c+PHBhdGggZD0iTTIzNi40MTQyNiwxNzYuNzAwMjdsMC4wOTg1Miw2Ljk5NDYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjwvZz48L2c+PC9nPjwvc3ZnPjwhLS1yb3RhdGlvbkNlbnRlcjo1LjI2NTYwMTAwMzUyMjQyOjUuMjY1NjAxMDAzNTIyMzkxNS0tPg==", "update": "data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI4LjU2OTc3IiBoZWlnaHQ9IjguNTY5NzciIHZpZXdCb3g9IjAsMCw4LjU2OTc3LDguNTY5NzciPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKC0yMzUuNzE1MTEsLTE3NS43MTUxMSkiPjxnIHN0cm9rZS1taXRlcmxpbWl0PSIxMCI+PHBhdGggZD0iTTIzNS43MTUxMSwxODQuMjg0ODl2LTguNTY5NzdoOC41Njk3N3Y4LjU2OTc3eiIgZmlsbC1vcGFjaXR5PSIwLjAwMzkyIiBmaWxsPSIjZmZmZmZmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMCIgc3Ryb2tlLWxpbmVjYXA9ImJ1dHQiLz48cGF0aCBkPSJNMjM5Ljk3Nzg1LDE3Ni43OTIyMXYzLjkwODM1IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PHBhdGggZD0iTTIzOS45Nzc4NSwxNzYuNjI5MzZsLTEuNjA5MjYsMi4wMzU2IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PHBhdGggZD0iTTI0MC4xNDcyNCwxNzYuNTQ3OTRsMS42MDkyNiwyLjI3OTg3IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PHBhdGggZD0iTTI0Mi40OTU4NSwxNzkuNTQyMmMwLjM2OTY3LDAuMzY5MTcgMC42MDU1OSwwLjgyNDI2IDAuNjQ3NzEsMS4zMjQ2MWMwLjExMjY1LDEuMzM4MTEgLTEuMjAzNDUsMi40OTMyNSAtMi45Mzk1OSwyLjU4MDA3Yy0xLjczNjE0LDAuMDg2ODIgLTMuMjM0ODgsLTAuOTI3NTUgLTMuMzQ3NTMsLTIuMjY1NjZjLTAuMDUzMzgsLTAuNjM0MDUgMC4yMTQwMywtMS4yMjcwMiAwLjY5NDkyLC0xLjY4NDcyIiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMSIgc3Ryb2tlLWxpbmVjYXA9ImJ1dHQiLz48L2c+PC9nPjwvc3ZnPjwhLS1yb3RhdGlvbkNlbnRlcjo0LjI4NDg4NzAyODQ3NDQwMTo0LjI4NDg4NzAyODQ3NDQyOS0tPg=="};
    let panel=null,opened=false,closeTimer=null,guideLoadSequence=0;
    // 使用说明按钮在 appmode 0 / 1 下都可用；离线版（bdfzmode = -1）完全隐藏并停用
    const disabled=()=>Number(window.bdfzmode)===-1;
    function syncButton(){
        const button=document.getElementById('fullscreen-btn'),icon=document.getElementById('fullscreen-icon');
        if(!button||!icon)return;
        if(disabled()){button.hidden=true;button.setAttribute('aria-hidden','true');button.tabIndex=-1;return;}
        const update=!!window.ArchUpdates?.getPending();
        const label=update?'更新':'使用说明',src=update?icons.update:icons.guide;
        if(icon.getAttribute('src')!==src)icon.src=src;
        icon.classList.toggle('arch-app-update-icon',update);icon.classList.toggle('arch-app-guide-icon',!update);
        icon.alt=label;button.title=label;button.setAttribute('aria-label',label);button.setAttribute('role','button');button.tabIndex=0;
        button.setAttribute('aria-expanded',String(opened));
    }
    function close(restoreFocus=true){
        if(!panel||!opened)return;
        opened=false;panel.inert=true;panel.setAttribute('aria-hidden','true');panel.classList.add('chat-hidden');
        ++guideLoadSequence;
        // Release the guide document so a subsequent open cannot reuse its DOM or memory cache.
        const frame=panel.querySelector('#arch-guide-frame');if(frame)frame.src='about:blank';
        clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!opened)panel.style.display='none';},250);
        syncButton();if(restoreFocus)document.getElementById('fullscreen-btn')?.focus({preventScroll:true});
    }
    async function reloadGuideResources(frame,sequence){
        try {
            // Only remove guide entries, preserving other application caches and local data.
            if(window.caches){
                for(const name of await caches.keys()){
                    const cache=await caches.open(name);
                    const requests=await cache.keys();
                    await Promise.all(requests.filter(request=>{
                        const url=new URL(request.url);
                        return ['archmaths.cn','www.archmaths.cn'].includes(url.hostname)
                            && (url.pathname==='/guide'||url.pathname.startsWith('/guide/'));
                    }).map(request=>cache.delete(request)));
                }
            }
        }catch(_){}
        if(!opened||sequence!==guideLoadSequence)return;
        const url=new URL('https://archmaths.cn/guide/');
        url.searchParams.set('_arch_guide_refresh',Date.now()+'-'+sequence);
        frame.src=url.toString();
    }
    function open(){
        if(disabled())return;
        if(opened)return;
        const chat=document.getElementById('ai-chat-panel');
        if(chat&&getComputedStyle(chat).display!=='none'&&!chat.classList.contains('chat-hidden'))document.getElementById('ai-chat-close-btn')?.click();
        if(!panel){
            panel=document.createElement('aside');panel.id='arch-guide-panel';panel.className='chat-hidden';
            panel.setAttribute('aria-label','使用说明');
            panel.innerHTML='<div id="arch-guide-header"><span><img id="arch-guide-header-icon" alt="">使用说明</span><button type="button" id="arch-guide-close-btn" aria-label="关闭使用说明" title="关闭">✕</button></div><iframe id="arch-guide-frame" title="Arch 使用说明" src="about:blank" allowfullscreen></iframe>';
            panel.querySelector('img').src=icons.guide;
            panel.querySelector('button').addEventListener('click',()=>close());document.body.appendChild(panel);
        }
        clearTimeout(closeTimer);opened=true;panel.style.display='flex';panel.inert=false;panel.setAttribute('aria-hidden','false');
        void reloadGuideResources(panel.querySelector('#arch-guide-frame'),++guideLoadSequence);
        panel.getBoundingClientRect();requestAnimationFrame(()=>{if(opened)panel.classList.remove('chat-hidden');});
        syncButton();panel.querySelector('button').focus({preventScroll:true});
    }
    function activate(){
        if(disabled())return;
        if(window.ArchUpdates?.getPending()){close(false);void window.ArchUpdates.openPending();}
        else if(opened)close();else open();
    }
    document.addEventListener('keydown',e=>{
        if(opened&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}
        else if(!disabled()&&e.target?.id==='fullscreen-btn'&&['Enter',' '].includes(e.key)){e.preventDefault();activate();}
    },true);
    document.addEventListener('click',e=>{if(e.target.closest?.('#ai-chat-btn'))close(false);},true);
    const mount=()=>{syncButton();};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
    return {syncButton,open,close,activate};
})();
