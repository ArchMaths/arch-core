// 显示更多 / 显示更少: the geometry tool panel and the settings page first show only their common items. A text
// button at the end of each list switches between the two forms. Each list remembers the user's choice in its own
// cookie (localStorage where cookies do not work, e.g. file URLs); the choice belongs to this device and is never
// saved in archives.
const ArchShowMore=(()=>{
    'use strict';
    const KEYS={geometry:'arch_geometry_show_more',settings:'arch_settings_show_more'};
    const MAX_AGE=34560000;

    function readCookie(key) {
        try {
            for(const part of document.cookie.split(';')) {
                const [name,value]=part.trim().split('=');
                if(name===key)return value;
            }
        } catch(_) {}
        return null;
    }
    // Whether the list shows everything; the first launch shows less.
    function shown(kind) {
        const key=KEYS[kind];
        let value=readCookie(key);
        if(value===null) {try {value=localStorage.getItem(key);} catch(_) {}}
        return value==='1';
    }
    function remember(kind,more) {
        const key=KEYS[kind], value=more?'1':'0';
        try {
            const secure=location.protocol==='https:'?'; Secure':'';
            document.cookie=key+'='+value+'; Max-Age='+MAX_AGE+'; Path=/; SameSite=Lax'+secure;
            if(readCookie(key)===value)return;
        } catch(_) {}
        try {localStorage.setItem(key,value);} catch(_) {}
    }

    // The text button at the end of a list. onChange(more) runs after the new choice is remembered.
    function toggle(kind,onChange) {
        const button=document.createElement('button');
        button.type='button';button.className='arch-show-more';button.dataset.showMore=kind;
        const sync=()=>{
            const more=shown(kind);
            button.textContent=more?'显示更少':'显示更多';
            button.setAttribute('aria-expanded',String(more));
        };
        button.addEventListener('click',event=>{
            event.stopPropagation();
            const more=!shown(kind);
            remember(kind,more);sync();onChange(more);
        });
        sync();
        return button;
    }

    // Geometry tools. host holds the .geo-category sections of the full catalogue (the 2D panel or the 3D tool box);
    // with 显示更少 they are replaced by one 「常用工具」 category holding the tools named in common, in that order.
    // The toggle goes after the last category; rebuild() renders the panel again after a switch.
    function tools(host,keyOf,common,rebuild) {
        if(!shown('geometry')) {
            const buttons=new Map(Array.from(host.querySelectorAll('.geo-btn'),b=>[keyOf(b),b]));
            const section=document.createElement('section'), title=document.createElement('h3'), row=document.createElement('div');
            section.className='geo-category arch-common-tools';section.dataset.group='常用工具';
            title.textContent='常用工具';row.className='geo-btn-row';
            row.append(...common.map(key=>buttons.get(key)).filter(Boolean));
            section.append(title,row);
            const categories=host.querySelectorAll(':scope > .geo-category');
            categories[0]?.before(section);
            categories.forEach(category=>category.remove());
            if(!section.isConnected)host.append(section);
        }
        host.append(toggle('geometry',()=>{
            rebuild();
            // Keep the keyboard focus on the switch, which was rendered again.
            host.ownerDocument.querySelector('.arch-show-more[data-show-more="geometry"]')?.focus({preventScroll:true});
        }));
    }

    // Settings: the extra items carry data-settings-more and are hidden while the page shows less.
    function settings() {
        const panel=document.getElementById('settings-panel'), list=panel?.querySelector('.settings-from-core-wrapper');
        if(!list)return;
        const apply=more=>panel.classList.toggle('settings-show-less',!more);
        apply(shown('settings'));
        list.append(toggle('settings',apply));
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',settings,{once:true});
    else settings();

    return {shown,remember,toggle,tools};
})();
