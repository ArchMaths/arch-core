/* Arch Dev Tools 源码注释 · 读取公开分区并更新列表筛选和界面。 · SHA-256 3de7278a413000876e4f268d697e2ccadbcff4a7eac27e775a5985b151d07ab5 */

window.ArchPartitions = (() => {
    const defaults = [
        ['exam-solutions','备考题解','#B54728'], ['resources','资源共享','#216E56'],
        ['functions','函数绘图','#2766B8'], ['geometry','几何作图','#7752AD'],
        ['3d-make','3D Make','#A63B6B'], ['ai-playground','AI Playground','#386C81']
    ].map(([id,name,color]) => ({id,name,color,kind:'normal'}));
    let catalog = defaults, loadedAt = 0, pending = null;
    const base = (location.protocol === 'file:' || !location.hostname.includes('archmaths.cn')) ? 'https://www.archmaths.cn' : '';
    async function get(force = false) {
        if (!force && loadedAt && Date.now()-loadedAt < 30000) return catalog;
        if (pending) return pending;
        pending = (async () => {
            const response = await fetch(base+'/archive_partitions.php', {cache:'no-store'});
            const data = await response.json();
            if (!response.ok || !data.success || !Array.isArray(data.partitions)) throw new Error(data.error || '分区加载失败');
            catalog = data.partitions; loadedAt = Date.now(); return catalog;
        })();
        try { return await pending; } finally { pending = null; }
    }
    function controls(current = {}, prefix = 'archive-partition') {
        const root = document.createElement('div'); root.className = 'arch-partition-controls';
        for (const [kind,title] of [['normal','普通分区'],['contest','赛事分区']]) {
            const field = document.createElement('fieldset'); field.className = 'arch-partition-choice-field';
            const legend = document.createElement('legend'); legend.textContent = title;
            const input = document.createElement('input'); input.type='hidden'; input.name=kind+'_partition_id'; input.id=prefix+'-'+kind;
            input.value = current[input.name] || '';
            const group = document.createElement('div'); group.className = 'arch-partition-choices'; group.setAttribute('role','group'); group.setAttribute('aria-label',title);
            const options = [{id:'',name:kind==='contest'?'不参加赛事':'无分区',color:'#616B78'},...catalog.filter(p=>p.kind===kind)];
            for (const item of options) {
                const button=document.createElement('button'); button.type='button'; button.className='fp-partition-btn arch-partition-choice';
                button.textContent=item.name;button.dataset.partitionChoice=item.id;button.dataset.partitionKind=kind;
                button.style.setProperty('--partition-color',/^#[0-9a-f]{6}$/i.test(item.color)?item.color:'#616B78');
                button.setAttribute('aria-pressed',String(input.value===item.id));
                button.addEventListener('click',()=>{
                    input.value=item.id;
                    group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
                    input.dispatchEvent(new Event('change',{bubbles:true}));
                });
                button.addEventListener('keydown',event=>{
                    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
                    event.preventDefault();const buttons=[...group.querySelectorAll('button')],index=buttons.indexOf(button);
                    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length;
                    buttons[next].focus();buttons[next].click();
                });
                group.append(button);
            }
            field.append(legend,input,group);root.append(field);
        }
        return root;
    }
    function values(root) {
        const params = {};
        root.querySelectorAll('[name$="_partition_id"]').forEach(input => {params[input.name] = input.value;});
        return params;
    }
    function names(file) {
        return [file.normal_partition_id,file.contest_partition_id].map(id => catalog.find(p => p.id === id)?.name).filter(Boolean);
    }
    function contestName(file) {
        return catalog.find(partition => partition.id === file.contest_partition_id && partition.kind === 'contest')?.name || '';
    }
    function remarkControls(remark = '', prefix = 'arch-cloud-remark') {
        const root = document.createElement('div'); root.className = 'arch-partition-controls';
        const label = document.createElement('label'); label.className = 'arch-partition-field';
        const text = document.createElement('span'); text.textContent = '备注（选填，最多 40 个字）';
        const input = document.createElement('textarea'); input.name='remark'; input.id=prefix; input.rows=2; input.maxLength=80; input.value=remark;
        const count = document.createElement('span'); count.className='arch-cloud-remark-count'; count.setAttribute('aria-live','polite');
        const sync = () => {const length=Array.from(input.value.trim()).length; count.textContent=length+' / 40'; count.classList.toggle('over-limit',length>40);};
        input.addEventListener('input',sync); sync(); label.append(text,input,count); root.append(label); return root;
    }
    async function edit(file, save, {remarkOnly = false, detailsOnly = false} = {}) {
        if (!remarkOnly && !detailsOnly) await get(true);
        return new Promise(resolve => {
            const overlay = document.createElement('div'); overlay.className = 'checkbox-modal-overlay arch-partition-editor';
            overlay.style.zIndex = '2147482000';
            overlay.innerHTML = '<section class="checkbox-modal" role="dialog" aria-modal="true" aria-labelledby="arch-partition-edit-title"><h3 id="arch-partition-edit-title">调整存档分区</h3><p class="arch-partition-archive-name"></p><p class="arch-partition-hint">每个存档最多归属一个普通分区和一个赛事分区。选择“无分区”或“不参加赛事”可移出对应分区。</p><div class="arch-partition-fields-host"></div><label class="arch-partition-public-consent" hidden><input type="checkbox"> 同意将此存档设为公开并参赛</label><p class="arch-partition-error" role="alert"></p><div class="checkbox-modal-actions"><button type="button" class="checkbox-modal-btn checkbox-cancel" data-cancel>取消</button><button type="button" class="checkbox-modal-btn checkbox-confirm" data-save>保存</button></div></section>';
            overlay.querySelector('.arch-partition-archive-name').textContent = file.name || file.title || file.serial || '';
            if (remarkOnly || detailsOnly) {
                overlay.querySelector('h3').textContent=detailsOnly?'编辑名称与备注':'编辑云存档备注';
                overlay.querySelector('.arch-partition-hint').textContent='备注最多 40 个字，清空后保存即可移除备注。';
            }
            const fields = remarkOnly || detailsOnly ? remarkControls(file.remark || '', 'arch-edit-remark') : controls(file, 'arch-partition-edit');
            if (detailsOnly) {
                const label=document.createElement('label');label.className='arch-partition-field';
                const title=document.createElement('span');title.textContent='名称';
                const input=document.createElement('input');input.type='text';input.name='name';input.id='arch-edit-name';input.value=file.name || '';input.maxLength=600;
                label.append(title,input);fields.prepend(label);
                overlay.querySelector('.arch-partition-archive-name').hidden=true;
            }
            overlay.querySelector('.arch-partition-fields-host').append(fields);
            const consent = overlay.querySelector('.arch-partition-public-consent');
            const syncConsent = () => { consent.hidden = remarkOnly || detailsOnly || !file.private || !values(fields).contest_partition_id; };
            fields.addEventListener('change', syncConsent); syncConsent();
            const previous = document.activeElement; let saving = false, settled = false;
            const close = (result = null) => {
                if (saving || settled) return; settled = true;
                document.removeEventListener('keydown', key, true); overlay.remove();
                if (previous?.isConnected) previous.focus({preventScroll:true}); resolve(result);
            };
            const key = event => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); }
                if (event.key === 'Tab') {
                    const items = [...overlay.querySelectorAll('select, textarea, input:not([type="hidden"]), button')].filter(el => !el.disabled && !el.closest('[hidden]'));
                    if (!items.length) return;
                    event.preventDefault(); const index = items.indexOf(document.activeElement);
                    items[(index+(event.shiftKey?-1:1)+items.length)%items.length].focus();
                }
            };
            overlay.querySelector('[data-cancel]').addEventListener('click', () => close());
            if (!detailsOnly)
                overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
            overlay.querySelector('[data-save]').addEventListener('click', async () => {
                if (saving) return;
                const error = overlay.querySelector('.arch-partition-error'); error.textContent = '';
                const remark = remarkOnly || detailsOnly ? fields.querySelector('textarea').value.trim() : '';
                if ((remarkOnly || detailsOnly) && Array.from(remark).length>40) {error.textContent='备注不能超过 40 个字'; return;}
                const name=detailsOnly ? fields.querySelector('[name="name"]').value.trim() : '';
                if(detailsOnly && (!name || new TextEncoder().encode(name).length>600)){error.textContent='名称不能为空，且不能超过 600 字节';return;}
                if (!consent.hidden && !consent.querySelector('input').checked) {error.textContent = '请先确认公开访问，或选择不参加赛事。'; return;}
                saving = true; overlay.querySelectorAll('button,select,textarea,input').forEach(el => {el.disabled = true;});
                try {
                    const result = await save(detailsOnly ? {name,remark} : remarkOnly ? {remark} : {...values(fields), make_public:consent.hidden?'0':'1'});
                    if (!result?.success) throw new Error(result?.error || '分区保存失败');
                    saving = false; close(result);
                } catch (e) {error.textContent = e.message || '网络错误，请重试';}
                finally {saving = false; overlay.querySelectorAll('button,select,textarea,input').forEach(el => {el.disabled = false;});}
            });
            document.body.append(overlay); document.addEventListener('keydown', key, true); fields.querySelector('[name="name"],.arch-partition-choice[aria-pressed="true"],textarea').focus();
        });
    }
    return {get, controls, values, names, contestName, remarkControls, edit, get catalog() {return catalog;}};
})();

