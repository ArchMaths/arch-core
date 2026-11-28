
(() => {
    const modalSelector='.cloud-upload-modal, .checkbox-modal, .arch-app-guide-sheet, .arch-update-card, dialog';
    const pixel=document.createElement('canvas');pixel.width=pixel.height=1;const colorCtx=pixel.getContext('2d',{willReadFrequently:true});
    const rgba=color=>{colorCtx.clearRect(0,0,1,1);colorCtx.fillStyle=color||'transparent';colorCtx.fillRect(0,0,1,1);return [...colorCtx.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v);};
    let scheduled=false;
    function refreshContrast() {
        scheduled=false;
        for(const button of document.querySelectorAll(modalSelector.split(',').map(selector=>selector.trim()+' button').join(','))) {
            if(button.classList.contains('fp-partition-btn')){button.style.setProperty('color','#fff','important');continue;}
            // Color transitions can briefly (or permanently after a theme change)
            // leave the foreground matched to the old fill. Keep motion effects,
            // but apply the readable foreground and fill together.
            button.style.setProperty('transition-property','transform, opacity, box-shadow, border-color','important');
            const ancestors=[];for(let node=button;node;node=node.parentElement)ancestors.push(node);
            let rgb=document.documentElement.getAttribute('data-theme')==='dark'?[18,18,18]:[255,255,255];
            for(const node of ancestors.reverse()) {const c=rgba(getComputedStyle(node).backgroundColor);rgb=rgb.map((v,i)=>c[i]*c[3]+v*(1-c[3]));}
            const linear=rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
            const lum=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
            const ink=(lum+.05)/.05>=1.05/(lum+.05)?'#000':'#fff';
            const normalized=ink==='#000'?'rgb(0, 0, 0)':'rgb(255, 255, 255)';
            if(button.style.getPropertyValue('color')!==normalized || button.style.getPropertyPriority('color')!=='important')button.style.setProperty('color',ink,'important');
        }
    }
    const schedule=()=>{if(!scheduled&&document.querySelector(modalSelector)){scheduled=true;requestAnimationFrame(refreshContrast);}};
    new MutationObserver(records=>{if(records.some(record=>record.target.nodeType===1&&record.target.closest(modalSelector)||[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches(modalSelector)||node.querySelector(modalSelector)))))schedule();}).observe(document.body,{childList:true,subtree:true});
    new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['style','data-theme','data-bdfz-theme','data-transparency-enabled','data-immersive-strong','data-immersive-ultra','data-glow-fallback','data-app-compatibility']});
    window.ArchDialogContrast={refresh:refreshContrast};schedule();
    document.addEventListener('transitionend',event=>{if(event.target.closest?.(modalSelector))schedule();},true);
    async function chooseNameConflict(data) {
        return new Promise(resolve=>{
            const overlay=document.createElement('div');overlay.className='cloud-upload-modal-overlay';overlay.id='cloud-name-conflict';overlay.style.zIndex='2147483000';
            overlay.innerHTML='<section class="cloud-upload-modal" role="dialog" aria-modal="true" aria-labelledby="cloud-conflict-title"><h3 id="cloud-conflict-title">发现同名存档</h3><p class="cloud-upload-modal-notice"></p><div class="cloud-upload-modal-actions"><button type="button" class="checkbox-modal-btn checkbox-cancel" data-choice="cancel">取消</button><button type="button" class="checkbox-modal-btn checkbox-cancel" data-choice="overwrite">覆盖</button><button type="button" class="checkbox-modal-btn checkbox-confirm" data-choice="copy">另存</button></div></section>';
            if (data.opened_archive) overlay.querySelector('h3').textContent = '已打开云存档';
            const originalName = data.existing_name ?? data.name ?? '';
            overlay.querySelector('p').textContent = '原存档“' + originalName + '”（流水号 ' + data.existing_serial +
                '）。覆盖将保留该流水号并使用本次隐私设置；另存会在名称后加上“(副本)”。';
            const before=document.activeElement;let settled=false;
            const close=choice=>{if(settled)return;settled=true;document.removeEventListener('keydown',key,true);overlay.remove();if(before?.isConnected&&!before.disabled)before.focus();resolve(choice);};
            const key=event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close('cancel');}if(event.key==='Tab'){const buttons=[...overlay.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);event.preventDefault();buttons[(index+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();}};
            overlay.addEventListener('click',event=>{const button=event.target.closest('[data-choice]');if(button)close(button.dataset.choice);else if(event.target===overlay)close('cancel');});
            document.addEventListener('keydown',key,true);document.body.appendChild(overlay);refreshContrast();overlay.querySelector('[data-choice="copy"]').focus();
        });
    }
    function jsonReply(data) {
        return new Response(JSON.stringify(data), {headers: {'Content-Type': 'application/json'}});
    }

    window.ArchCloudUpload = {async save(url, options) {
        const body = new URLSearchParams(options.body);
        const newSerial = body.get('serial');
        for (let attempt = 0; attempt < 4; attempt++) {
            const response = await fetch(url, {...options, body: new URLSearchParams(body)});
            let data;
            try { data = await response.clone().json(); }
            catch (_) { return response; }
            if (data.code !== 'name_conflict') {
                if (data.success && body.get('name_resolution') === 'overwrite' && data.serial !== body.get('replace_serial')) {
                    return jsonReply({success: false, error: '服务器未确认原存档流水号，覆盖结果无法确认'});
                }
                return response;
            }

            const originalSerial = data.existing_serial;
            if (typeof originalSerial !== 'string' || !/^[0-9]{12}$/.test(originalSerial)) {
                return jsonReply({success: false, error: '原存档流水号无效'});
            }
            const choice = await chooseNameConflict(data);
            if (choice === 'cancel') return jsonReply({success: false, cancelled: true});
            body.set('name_resolution', choice);
            if (choice === 'overwrite') {
                body.set('serial', originalSerial);
                body.set('replace_serial', originalSerial);
            } else {
                body.set('serial', newSerial);
                body.delete('replace_serial');
            }
        }
        return jsonReply({success: false, error: '原存档已变更，请重试'});
    }};
})();
