/* Arch Dev Tools 源码注释 · Arch 2.0.10 本地模块，资源路径 /assets/1efa58bbbb7c3af2/arch-cloud-ui-shared.4d500985cb7ab31090ae8608.js。 · SHA-256 4d500985cb7ab31090ae8608b50ebca3fd24181627beb5ca8722ca4223a4a3fd */

(() => {
    const modalSelector = '.cloud-upload-modal, .checkbox-modal, .arch-app-guide-sheet, .arch-update-card, .arch-welcome, #arch-auth-overlay, dialog:not(#keyboard-catalog)';
    const modalButtons = `:is(${modalSelector}) button:not(.fp-partition-btn, .arch-auth-tab)`;
    const primaryAction = '.checkbox-confirm, .arch-app-guide-actions .primary, #arch-app-guide-next, #arch-update-now, .arch-auth-primary, .arch-auth-danger';
    function prepareModalButtons() {
        for (const button of document.querySelectorAll(modalButtons)) {
            button.classList.add('arch-modal-action');
            button.classList.toggle('arch-modal-action-primary', button.matches(primaryAction));
            if (!button.dataset.rubbable)
                window.makeRubbable?.(button, {maxTranslate: 4, maxStretch: .08, maxSquash: .03, glowSize: 120});
        }
    }

    new MutationObserver(records => {
        const dialogChanged = records.some(({target, addedNodes}) =>
            (target.nodeType === 1 && target.closest(modalSelector) && !target.closest('.arch-modal-action'))
            || [...addedNodes].some(node => node.nodeType === 1 && (node.matches(modalSelector) || node.querySelector(modalSelector))));
        if (dialogChanged)
            prepareModalButtons();
    }).observe(document.body, {childList: true, subtree: true});
    window.ArchDialogContrast = {refresh: prepareModalButtons};
    prepareModalButtons();

    function actionDialog(message, {title = '提示', confirmText = '确认', initialValue = null} = {}) {
        return new Promise(resolve => {
            const previous = document.activeElement;
            const overlay = document.createElement('div');
            overlay.className = 'checkbox-modal-overlay';
            overlay.style.zIndex = '10004';
            overlay.innerHTML = `
                <section class="checkbox-modal" role="alertdialog" aria-modal="true" style="width:340px;max-width:90vw;">
                    <h3></h3>
                    <form>
                        <p class="cloud-upload-modal-notice"></p>
                        <div class="checkbox-modal-actions">
                            <button type="button" class="checkbox-modal-btn checkbox-cancel">取消</button>
                            <button type="submit" class="checkbox-modal-btn checkbox-confirm"></button>
                        </div>
                    </form>
                </section>`;
            const modal = overlay.firstElementChild;
            modal.setAttribute('aria-label', title);
            modal.querySelector('h3').textContent = title;
            const description = modal.querySelector('p');
            description.textContent = message;
            const [cancel, confirm] = modal.querySelectorAll('button');
            confirm.textContent = confirmText;
            let input = null;
            if (initialValue !== null) {
                modal.setAttribute('role', 'dialog');
                const label = document.createElement('label');
                label.className = 'arch-partition-field';
                label.style.marginBottom = '12px';
                input = document.createElement('input');
                input.type = 'text';
                input.value = initialValue;
                label.append(message, input);
                description.replaceWith(label);
            }
            const controls = input ? [input, cancel, confirm] : [cancel, confirm];

            const finish = accepted => {
                if (!overlay.isConnected)
                    return;
                overlay.remove();
                if (previous?.isConnected && !previous.disabled)
                    previous.focus({preventScroll: true});
                resolve(input ? (accepted ? input.value : null) : accepted);
            };
            cancel.addEventListener('click', () => finish(false));
            modal.querySelector('form').addEventListener('submit', event => {
                event.preventDefault();
                finish(true);
            });
            overlay.addEventListener('click', event => {
                if (!input && event.target === overlay)
                    finish(false);
            });
            overlay.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    finish(false);
                } else if (event.key === 'Tab') {
                    event.preventDefault();
                    const index = controls.indexOf(document.activeElement);
                    const next = (index + controls.length + (event.shiftKey ? -1 : 1)) % controls.length;
                    controls[next].focus();
                }
            });
            document.body.appendChild(overlay);
            (input || cancel).focus({preventScroll: true});
            input?.select();
        });
    }
    window.ArchDialogs = {
        confirm: actionDialog,
        rename: value => actionDialog('存档名称', {title: '重命名作品', confirmText: '保存', initialValue: String(value ?? '')})
    };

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
            overlay.addEventListener('click',event=>{const button=event.target.closest('[data-choice]');if(button)close(button.dataset.choice);});
            document.addEventListener('keydown',key,true);document.body.appendChild(overlay);prepareModalButtons();overlay.querySelector('[data-choice="copy"]').focus();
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
