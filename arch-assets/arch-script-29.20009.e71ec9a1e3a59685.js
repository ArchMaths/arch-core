/* Arch Dev Tools 源码注释 · 文件页、分区筛选、示例和账户面板，refreshExamples 是公开目录入口。 · SHA-256 60864b0b62792de990203ab62224a67963be98c1b9190c492250dd907c1bb3d8 */


                (function() {
                    const ACCT_BASE = (location.protocol === 'file:' || !location.hostname.includes('archmaths.cn')) ? 'https://www.archmaths.cn' : '';

                    const BDFZ_MODE = Number(window.bdfzmode) === 1;
                    const API = ACCT_BASE + (BDFZ_MODE ? '/accounttest/api.php' : '/extacct/api.php');

                    if (!BDFZ_MODE) {
                        const tierPromo = document.getElementById('about-tier-promo');
                        if (tierPromo)
                            tierPromo.style.display = 'none';
                        const ctaText = document.querySelector('#about-login-cta .about-cta-text');
                        if (ctaText)
                            ctaText.textContent = '若要使用 ArchAI 与云存档功能，请先登录。';

                        const cornerImg = document.getElementById('about-corner-img');
                        if (cornerImg)
                            cornerImg.style.display = 'none';
                    }

                    const sideImg = document.getElementById('about-side-img');
                    if (BDFZ_MODE && sideImg) {
                        sideImg.addEventListener('load', () => {
                            sideImg.classList.add('about-side-img-ready');
                            document.body.classList.add('about-side-img-on');

                        }
                        );
                        sideImg.addEventListener('error', () => {
                            sideImg.classList.remove('about-side-img-ready');
                            document.body.classList.remove('about-side-img-on');
                        }
                        );
                        sideImg.src = ACCT_BASE + '/aboutimg/image.php';
                    }

                    if (Number(window.appmode) === 1) {
                        const bigscreenBtn = document.getElementById('about-bigscreen-btn');
                        if (bigscreenBtn)
                            bigscreenBtn.style.display = 'none';
                    }

                    if (BDFZ_MODE) {
                        const bdfzCredit = document.getElementById('about-bdfz-credit');
                        if (bdfzCredit)
                            bdfzCredit.style.display = 'flex';
                    }

                    // 备案号：bdfzmode 为 0 或 1 时隐藏，仅离线版（-1）显示
                    if (!archOfflineMode()) {
                        const icpBeian = document.getElementById('about-icp-beian');
                        if (icpBeian)
                            icpBeian.style.display = 'none';
                    }
                    /* [14.01] 账户本地状态与登录入口
                     * 读取和维护本地账户缓存，恢复登录状态并同步相关按钮。
                     */
                    const CACHE_KEY = 'arch_account_v1';
                    const TOKEN_KEY = 'arch_token_v1';
                    const MAX_AGE = 30 * 24 * 3600 * 1000;

                    let user = null;
                    let csrf = '';
                    let token = '';
                    let accountCredentialRevision = 0;

                    function getToken() {
                        return token;
                    }
                    function readCache() {
                        try {
                            const raw = localStorage.getItem(CACHE_KEY);
                            if (!raw)
                                return null;
                            const c = JSON.parse(raw);
                            if (!c || typeof c.u !== 'string' || typeof c.t !== 'number')
                                return null;
                            if (Date.now() - c.t > MAX_AGE)
                                return 'expired';
                            return c;
                        } catch (e) {
                            return null;
                        }
                    }
                    function writeCache(u) {
                        try {
                            localStorage.setItem(CACHE_KEY, JSON.stringify({
                                u: u.username,
                                e: u.email || '',
                                t: Date.now()
                            }));
                        } catch (e) {}
                    }
                    function clearCache() {
                        try {
                            localStorage.removeItem(CACHE_KEY);
                        } catch (e) {}
                    }
                    function loadToken() {
                        try {
                            return localStorage.getItem(TOKEN_KEY) || '';
                        } catch (e) {
                            return '';
                        }
                    }
                    function saveToken(t) {
                        ++accountCredentialRevision;
                        try {
                            localStorage.setItem(TOKEN_KEY, t);
                        } catch (e) {}
                    }
                    function clearToken() {
                        ++accountCredentialRevision;
                        try {
                            localStorage.removeItem(TOKEN_KEY);
                        } catch (e) {}
                    }
                    function esc(s) {
                        const d = document.createElement('div');
                        d.textContent = String(s);
                        return d.innerHTML;
                    }
                    function firstChar(s) {
                        const a = [...String(s || '?')];
                        return (a[0] || '?').toUpperCase();
                    }

                    function extractTokenFromUrl() {
                        const m = (location.hash || '').match(/[#&]arch_token=([a-fA-F0-9]{64})/);
                        if (!m)
                            return '';
                        const t = m[1].toLowerCase();
                        try {
                            history.replaceState(null, '', location.pathname + location.search);
                        } catch (e) {
                            location.hash = '';
                        }
                        return t;
                    }

                    (function installAuthFetch() {
                        if (typeof window.fetch !== 'function')
                            return;
                        const origFetch = window.fetch.bind(window);
                        const AUTH_PATHS = ['/accounttest/api.php', '/extacct/api.php', '/Cloud1/cloud.php', '/CloudExt/cloud.php', '/Cloud1/contest.php', '/gamma/arch_ai_v3.php', '/notice/api.php', '/feedback/feedback.php'];
                        const OFFLINE_BLOCKED_PATHS = ['/accounttest/', '/extacct/', '/Cloud1/', '/CloudExt/', '/gamma/arch_ai_v3.php', '/aboutimg/'];
                        window.fetch = function(input, init) {
                            init = init || {};
                            const t = getToken();
                            const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
                            if (archOfflineMode() && url && OFFLINE_BLOCKED_PATHS.some(p => url.indexOf(p) !== -1))
                                return Promise.reject(new TypeError('AI / ArchCloud 在离线版中已停用'));
                            if (t && url && AUTH_PATHS.some(function(p) {
                                return url.indexOf(p) !== -1;
                            })) {
                                try {
                                    const headers = new Headers(init.headers || {});
                                    if (!headers.has('X-Auth-Token'))
                                        headers.set('X-Auth-Token', t);
                                    init.headers = headers;
                                } catch (e) {}
                            }
                            return origFetch(input, init);
                        }
                        ;
                    }
                    )();

                    function loginUrl() {

                        if (!BDFZ_MODE)
                            return '#';
                        const from = location.protocol === 'file:' ? 'archmaths://login' : (location.pathname.indexOf('/bdfz') === 0 ? '/bdfz/' : (location.pathname.indexOf('/appmode') === 0 ? '/appmode/' : (location.pathname.indexOf('/beta') === 0 ? '/beta/' : '/alpha/')));
                        return ACCT_BASE + '/accounttest/?from=' + encodeURIComponent(from);
                    }
                    function isLoggedIn() {
                        return !!user;
                    }
                    function getCsrf() {
                        return csrf;
                    }

                    function isNight() {
                        return false;
                    }

                    function applyButtonStates() {
                        const night = isNight();
                        const up = document.getElementById('cloud-upload-btn');
                        if (up)
                            up.classList.toggle('arch-btn-disabled', !user || night);
                        const ld = document.getElementById('cloud-load-btn');
                        if (ld)
                            ld.classList.toggle('arch-btn-disabled', night);
                        const ai = document.getElementById('ai-chat-btn');
                        if (ai)
                            ai.classList.toggle('arch-btn-disabled', night);
                    }

                    /* 开发索引 14.02 · 文件页按 bdfzmode 和分区筛选示例。示例点击以 ID 交给 loadExampleSave。 */
                    /* [14.02] 文件页与示例列表
                     * ArchFilePage 维护示例展示、加载入口和列表滚动条。
                     */
                    window.ArchFilePage = (function() {
                        const MODES = ['example', 'community', 'mine'];
                        let inited = false;
                        let mode = null;
                        let suppressUntil = 0;
                        let segBox = null
                          , segSlider = null
                          , segOpts = [];
                        let exampleBox = null
                          , exampleListBox = null
                          , cloudBox = null
                          , listBox = null
                          , searchInput = null
                          , usageWarn = null;
                        let segRow = null
                          , searchToggle = null
                          , searchClose = null;
                        let fpSbTrack = null
                          , fpSbThumb = null
                          , fpSbDragging = false
                          , fpSbDragStartY = 0
                          , fpSbDragStartScrollTop = 0;
                        let exampleSbTrack = null
                          , exampleSbThumb = null
                          , exampleSbDragging = false
                          , exampleSbDragStartY = 0
                          , exampleSbDragStartScrollTop = 0;
                        let myFiles = []
                          , allFiles = []
                          , myUsage = null;
                        let exampleFiles = []
                          , exampleRequest = 0;

                        const updateFpExampleScrollbar = () => {
                            if (!exampleSbTrack || !exampleSbThumb || !exampleListBox || !exampleBox)
                                return;
                            const visible = exampleBox.style.display !== 'none';
                            const overflow = exampleListBox.scrollHeight > exampleListBox.clientHeight + 1;
                            if (!visible || !overflow) {
                                exampleSbTrack.classList.remove('visible');
                                return;
                            }
                            exampleSbTrack.classList.add('visible');
                            const trackH = exampleListBox.clientHeight;
                            exampleSbTrack.style.top = exampleListBox.offsetTop + 'px';
                            exampleSbTrack.style.height = Math.max(0, trackH) + 'px';
                            const thumbH = Math.min(trackH, Math.max(24, trackH * (exampleListBox.clientHeight / exampleListBox.scrollHeight)));
                            const maxScroll = exampleListBox.scrollHeight - exampleListBox.clientHeight;
                            const thumbTop = maxScroll > 0 ? Math.max(0, (exampleListBox.scrollTop / maxScroll) * (trackH - thumbH)) : 0;
                            exampleSbThumb.style.height = thumbH + 'px';
                            exampleSbThumb.style.top = thumbTop + 'px';
                        }
                        ;
                        const setupFpExampleScrollbar = () => {
                            if (!exampleSbTrack || !exampleSbThumb || !exampleListBox)
                                return;
                            exampleSbThumb.addEventListener('pointerdown', (e) => {
                                if (!exampleSbTrack.classList.contains('visible'))
                                    return;
                                e.preventDefault();
                                e.stopPropagation();
                                exampleSbDragging = true;
                                exampleSbDragStartY = e.clientY;
                                exampleSbDragStartScrollTop = exampleListBox.scrollTop;
                                try {
                                    exampleSbThumb.setPointerCapture(e.pointerId);
                                } catch (err) {}
                            }
                            );
                            exampleSbThumb.addEventListener('pointermove', (e) => {
                                if (!exampleSbDragging)
                                    return;
                                const trackRect = exampleSbTrack.getBoundingClientRect();
                                const thumbRect = exampleSbThumb.getBoundingClientRect();
                                const usable = trackRect.height - thumbRect.height;
                                if (usable <= 0)
                                    return;
                                const maxScroll = exampleListBox.scrollHeight - exampleListBox.clientHeight;
                                if (maxScroll <= 0)
                                    return;
                                exampleListBox.scrollTop = exampleSbDragStartScrollTop + ((e.clientY - exampleSbDragStartY) / usable) * maxScroll;
                            }
                            );
                            const endDrag = (e) => {
                                if (!exampleSbDragging)
                                    return;
                                exampleSbDragging = false;
                                try {
                                    if (e && e.pointerId != null && exampleSbThumb.hasPointerCapture(e.pointerId))
                                        exampleSbThumb.releasePointerCapture(e.pointerId);
                                } catch (err) {}
                            }
                            ;
                            exampleSbThumb.addEventListener('pointerup', endDrag);
                            exampleSbThumb.addEventListener('pointercancel', endDrag);
                            exampleListBox.addEventListener('scroll', updateFpExampleScrollbar);
                            if (window.ResizeObserver) {
                                try {
                                    new ResizeObserver(updateFpExampleScrollbar).observe(exampleListBox);
                                } catch (e) {}
                            }
                            window.addEventListener('resize', updateFpExampleScrollbar);
                            updateFpExampleScrollbar();
                        }
                        ;
                        const renderShareActions = (serial) => {
                            const icon = 'data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjI5Ljg0Mzc2LDE5Ny40OTk5OGMtMC45NjU5NywwLjAwMjkzIC0xLjkyMTQ2LC0wLjIwMDE1IC0yLjgwMjc0LC0wLjU5NTdjLTEuNzYzMzUsLTAuNzczNzggLTMuMTcxNTQsLTIuMTgxOTYgLTMuOTQ1MzEsLTMuOTQ1MzJjLTAuMzk1MiwtMC44ODEzOSAtMC41OTgyNiwtMS44MzY4IC0wLjU5NTcsLTIuODAyNzN2LTE3LjgxMjVjLTAuMDAyMzYsLTAuOTY1OTEgMC4yMDA3LC0xLjkyMTI4IDAuNTk1NywtMi44MDI3M2MwLjc3Mzc3LC0xLjc2MzM2IDIuMTgxOTYsLTMuMTcxNTQgMy45NDUzMSwtMy45NDUzMmMwLjg4MTU3LC0wLjM5NDY0IDEuODM2ODcsLTAuNTk3NjggMi44MDI3NCwtMC41OTU3aDYuNDA2MjVjMC42OTAzNiwwIDEuMjUsMC41NTk2NCAxLjI1LDEuMjVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWgtNi4zNDc2NmMtMC42NDMxOCwtMC4wMDEwNCAtMS4yNzkxNCwwLjEzNTQ4IC0xLjg2NTIzLDAuNDAwMzljLTEuMTc0MjksMC41MjMyNSAtMi4xMTM0NywxLjQ2MjQzIC0yLjYzNjcyLDIuNjM2NzJjLTAuMjY1MTcsMC41ODYgLTAuNDAxNywxLjIyMjAyIC0wLjQwMDM5LDEuODY1MjN2MTcuNjk1MzJjLTAuMDAxNzIsMC42NDMyNSAwLjEzNDgzLDEuMjc5MzUgMC40MDAzOSwxLjg2NTIzYzAuNTIzMjUsMS4xNzQyOSAxLjQ2MjQzLDIuMTEzNDcgMi42MzY3MiwyLjYzNjcyYzAuNTg1NzksMC4yNjU4MiAxLjIyMTk1LDAuNDAyMzggMS44NjUyMywwLjQwMDM5aDE3LjY5NTMxYzAuNjU3MTMsMC4wMDQyNCAxLjMwNzE4LC0wLjEzNTc3IDEuOTA0MywtMC40MTAxNmMwLjU4MTIyLC0wLjI2NDY0IDEuMTA3ODQsLTAuNjM1NTkgMS41NTI3NCwtMS4wOTM3NWMwLjQ0NjMyLC0wLjQ2MTMzIDAuODAzODUsLTEuMDAwOTMgMS4wNTQ2OCwtMS41OTE3OWMwLjI1OTcsLTAuNjAxMTcgMC4zOTI2OCwtMS4yNDk0MyAwLjM5MDYzLC0xLjkwNDN2LTYuMjVjMCwtMC42OTAzNiAwLjU1OTY0LC0xLjI1IDEuMjUsLTEuMjVjMC42OTAzNiwwIDEuMjUsMC41NTk2NCAxLjI1LDEuMjV2Ni40MDYyNWMwLjAwMjU2LDAuOTY1OTMgLTAuMjAwNSwxLjkyMTM0IC0wLjU5NTcsMi44MDI3M2MtMC43NzM3OCwxLjc2MzM1IC0yLjE4MTk3LDMuMTcxNTQgLTMuOTQ1MzIsMy45NDUzMmMtMC44ODEyNywwLjM5NTU1IC0xLjgzNjc2LDAuNTk4NjMgLTIuODAyNzMsMC41OTU3ek0yMzcuNTAwMDEsMTgxLjI0OTk4Yy0wLjAwMjUzLC0wLjMzMTU1IDAuMTMxNzEsLTAuNjQ5NDkgMC4zNzEwOSwtMC44Nzg5MWwxNS4zNzExLC0xNS4zNzEwOWgtMTEuOTkyMTljLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWgxNWMwLjY4NjQ0LDAuMDA5MzYgMS4yNDA2NCwwLjU2MzU2IDEuMjUsMS4yNXYxNWMwLDAuNjkwMzYgLTAuNTU5NjQsMS4yNSAtMS4yNSwxLjI1Yy0wLjY5MDM2LDAgLTEuMjUsLTAuNTU5NjQgLTEuMjUsLTEuMjV2LTExLjk3MjY2bC0xNS4zNzEwOCwxNS4zNTE1N2MtMC4xMTkzNiwwLjExMDI1IC0wLjI1NDI2LDAuMjAyMzggLTAuNDAwMzksMC4yNzM0M2MtMC4xNDk5OCwwLjA2ODU5IC0wLjMxMzY1LDAuMTAxOTkgLTAuNDc4NTEsMC4wOTc2NmMtMC42ODY0NSwtMC4wMDkzNSAtMS4yNDA2NSwtMC41NjM1NSAtMS4yNSwtMS4yNXoiIGZpbGw9IiM1OGE2ZmYiIHN0cm9rZT0iIzU4YTZmZiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMDMtLT4=';
                            return `<div class="cloud-my-actions">
                                <button type="button" class="cloud-ico-btn" title="复制流水号" onclick="event.stopPropagation();window._fpCloudCopySerial('${serial}')"><img src="${icon}" alt="">流水号</button>
                                <button type="button" class="cloud-ico-btn" title="复制链接" onclick="event.stopPropagation();window._fpCloudCopyLink('${serial}')"><img src="${icon}" alt="">链接</button>
                            </div>`;
                        };
                        const renderExamples = () => {
                            if (!exampleListBox)
                                return;
                            const query = searchInput ? searchInput.value.trim() : '';
                            const visibleExamples = archFilterCloudFiles(filterByPartition(exampleFiles), query, false);
                            if (!visibleExamples.length) {
                                exampleListBox.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">' + (query ? '没有找到匹配的示例存档' : '当前分区暂无示例存档') + '</div>';
                                updateFpExampleScrollbar();
                                return;
                            }
                            exampleListBox.innerHTML = visibleExamples.map(f => {
                                const shareActions = Number(window.appmode) === 0 && /^00[0-9]{10}$/.test(f.serial)
                                    ? renderShareActions(f.serial) : '';
                                return '<div class="cloud-save-item" onclick="window._fpExampleSelect(\'' + esc2(f.id) + '\')">'
                                    + '<div class="example-save-title"><span>' + esc2(f.title) + '</span>'
                                    + (f.is_card ? '<span class="example-card-badge">卡</span>' : '') + shareActions + '</div>'
                                    + '<div class="example-save-remark">' + esc2(f.remark || '') + '</div>'
                                    + '<div class="fp-partition-label">' + esc2(window.ArchPartitions.contestName(f)) + '</div>'
                                    + '</div>';
                            }).join('');
                            updateFpExampleScrollbar();
                        }
                        ;
                        const refreshExamples = async () => {
                            if (!exampleListBox)
                                return;
                            const request = ++exampleRequest;
                            exampleListBox.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">加载中...</div>';
                            updateFpExampleScrollbar();
                            try {
                                const mode = Number(window.bdfzmode);
                                const params = new URLSearchParams({action: 'list', bdfzmode: mode});
                                const r = await fetch(archExampleApi() + '?' + params, {
                                    cache: 'no-store'
                                });
                                const d = await r.json();
                                if (!r.ok || !d || !d.success || !Array.isArray(d.files))
                                    throw new Error();
                                if (request !== exampleRequest)
                                    return;
                                exampleFiles = d.files.filter(file => !file.visibility || file.visibility === 'all'
                                    || (file.visibility === 'bdfz' && mode === 1)
                                    || (file.visibility === 'rcf' && mode === 0));
                                renderExamples();
                            } catch (e) {
                                if (request !== exampleRequest)
                                    return;
                                exampleListBox.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">网络开小差了</div>' + '<div style="text-align:center;padding-bottom:14px;"><button type="button" onclick="window._fpExampleRetry()" style="border:none;border-radius:16px;padding:6px 26px;font-size:13px;font-weight:bold;background:var(--text-color-accent);color:#fff;cursor:pointer;">刷新</button></div>';
                                updateFpExampleScrollbar();
                            }
                        }
                        ;
                        window._fpExampleRetry = refreshExamples;
                        window._fpExampleSelect = (id) => {
                            if (window.archInstance && archInstance.loadExampleSave)
                                archInstance.loadExampleSave(id);
                        }
                        ;

// File page partition filters: selection is independent for each of the three tabs.
let partitionCatalog = [], partitionLoadSequence = 0;
const partitionSelection = {example:'all', community:'all', mine:'all'};
const filterByPartition = files => {
    const id = partitionSelection[mode || 'example'];
    if (id === 'all') return files;
    if (id === 'unassigned') return files.filter(f => !f.normal_partition_id && !f.contest_partition_id);
    return files.filter(f => f.normal_partition_id === id || f.contest_partition_id === id);
};
const renderPartitions = () => {
    const row = document.getElementById('fp-partition-buttons'); if (!row) return;
    const selected = partitionSelection[mode || 'example'];
    const catalog = partitionCatalog.length ? partitionCatalog : window.ArchPartitions.catalog;
    const eventPartitions = catalog.filter(p => p.kind === 'contest');
    const normalPartitions = catalog.filter(p => p.kind !== 'contest');
    const options = [{id:'all',name:'全部',color:'#515867'}, {id:'unassigned',name:'未分区',color:'#616B78'}, ...eventPartitions,
        ...(eventPartitions.length && normalPartitions.length ? [{separator:true}] : []), ...normalPartitions];
    row.replaceChildren(...options.map(p => {
        if (p.separator) {
            const divider=document.createElement('span');divider.className='fp-partition-divider';
            divider.setAttribute('role','separator');divider.setAttribute('aria-orientation','vertical');return divider;
        }
        const button = document.createElement('button'); button.type = 'button'; button.className = 'fp-partition-btn';
        button.dataset.partitionId = p.id; button.textContent = p.name;
        button.style.setProperty('--partition-color', /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#515867');
        button.setAttribute('aria-pressed', String(p.id === selected));
        button.title = p.kind === 'contest' ? '赛事分区：'+p.name : p.name;
        button.addEventListener('click', () => {
            partitionSelection[mode || 'example'] = p.id;
            row.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
            button.scrollIntoView({behavior:'smooth', block:'nearest', inline:'nearest'});
            if (mode === 'example') renderExamples(); else renderList();
        });
        return button;
    }));

};
const refreshPartitions = async () => {
    const sequence = ++partitionLoadSequence;
    try {
        const rows = await window.ArchPartitions.get(true);
        if (sequence !== partitionLoadSequence) return;
        partitionCatalog = rows;
        for (const m of MODES) if (!['all','unassigned'].includes(partitionSelection[m]) && !rows.some(p => p.id === partitionSelection[m])) partitionSelection[m] = 'all';
        renderPartitions();
        if (mode === 'example') renderExamples(); else renderList();
    } catch (_) {
        const row = document.getElementById('fp-partition-buttons'); if (!row || sequence !== partitionLoadSequence) return;
        const retry = document.createElement('button'); retry.type='button'; retry.className='fp-partition-btn'; retry.textContent='分区加载失败，重试';
        retry.addEventListener('click', () => {retry.remove(); void refreshPartitions();}); row.append(retry);
    
    }
};
const setupPartitions = () => {
    const row = document.getElementById('fp-partition-buttons');
    row.addEventListener('wheel', e => {
        if (Math.abs(e.deltaX)>Math.abs(e.deltaY) || row.scrollWidth<=row.clientWidth) return;
        const canScroll = e.deltaY>0 ? row.scrollLeft<row.scrollWidth-row.clientWidth-1 : row.scrollLeft>1;
        if (canScroll) {e.preventDefault(); row.scrollLeft += e.deltaY;}
    }, {passive:false});

    renderPartitions();
};
window._fpCloudPartitions = async serial => {
    const file = myFiles.find(f => f.serial === serial); if (!file) return;
    try {
        const result = await window.ArchPartitions.edit(file, params => acctPost('set_partitions', {serial,...params}));
        if (result) {tip('分区已更新',false); await refreshMyList(); renderList();}
    } catch (e) {tip(e.message || '分区加载失败，请重试',true);}
};
                        const refreshMyList = async () => {
                            try {
                                const response=await fetch(archCloudApi()+'?action=my_list');
                                const data=await response.json(); if(!response.ok || !data.success) return false;
                                myFiles=data.files || []; myUsage=data; return true;
                            } catch (_) {return false;}
                        };
                        const refreshAllList = async () => {
                            try {
                                const response=await fetch(archCloudApi()+'?action=list');
                                const data=await response.json(); if(!response.ok || !data.success) return false;
                                allFiles=data.files || []; return true;
                            } catch (_) {return false;}
                        };
                        /* [14.03] 云文件列表与筛选
                         * 处理云文件列表、分类筛选、操作确认和滚动显示。
                         */
                        const netErrHtml = () => '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">网络开小差了</div>' + '<div style="text-align:center;padding-bottom:14px;"><button type="button" onclick="window._fpCloudRetry()" style="border:none;border-radius:16px;padding:6px 26px;font-size:13px;font-weight:bold;background:var(--text-color-accent);color:#fff;cursor:pointer;">刷新</button></div>';

                        const loggedIn = () => !!(window.ArchAccount && ArchAccount.isLoggedIn());
                        const isApp = () => Number(window.appmode) === 1;
                        const esc2 = (s) => {
                            const d = document.createElement('div');
                            d.textContent = String(s);
                            return d.innerHTML;
                        }
                        ;
                        const fmtSize = (bytes) => {
                            bytes = Number(bytes) || 0;
                            if (bytes < 1024)
                                return bytes + ' B';
                            if (bytes < 1048576)
                                return (bytes / 1024).toFixed(1) + ' KB';
                            return (bytes / 1048576).toFixed(2) + ' MB';
                        }
                        ;
                        const tip = (m, isErr) => {
                            if (window.archInstance && archInstance.showTopPrompt)
                                archInstance.showTopPrompt(m, isErr, 2500);
                        }
                        ;
                        const acctPost = async (action, params) => {
                            const r = await fetch(archCloudApi() + '?action=' + action, {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/x-www-form-urlencoded',
                                    'X-CSRF-Token': window.ArchAccount ? ArchAccount.getCsrf() : ''
                                },
                                body: new URLSearchParams(params)
                            });
                            return r.json();
                        }
                        ;

                        const fpConfirm = (message) => new Promise( (resolve) => {
                            const overlay = document.createElement('div');
                            overlay.className = 'checkbox-modal-overlay';
                            overlay.style.zIndex = '10004';
                            overlay.innerHTML = '<div class="checkbox-modal" style="width:340px;max-width:90vw;">' + '<h3 style="text-align:center;margin:0 0 8px;">提示</h3>' + '<div style="font-size:14px;line-height:1.6;text-align:left;margin:0 0 12px;">' + esc2(message) + '</div>' + '<div class="checkbox-modal-actions">' + '<button class="checkbox-modal-btn checkbox-cancel" id="fp-cf-no">取消</button>' + '<button class="checkbox-modal-btn checkbox-confirm" id="fp-cf-yes">确认</button>' + '</div></div>';
                            document.body.appendChild(overlay);
                            const done = (v) => {
                                if (overlay.parentNode)
                                    overlay.remove();
                                resolve(v);
                            }
                            ;
                            overlay.querySelector('#fp-cf-no').addEventListener('click', () => done(false));
                            overlay.querySelector('#fp-cf-yes').addEventListener('click', () => done(true));
                            overlay.addEventListener('click', (e) => {
                                if (e.target === overlay)
                                    done(false);
                            }
                            );
                        }
                        );

                        const applySlider = (f, animate) => {
                            if (!segSlider)
                                return;
                            segSlider.style.transition = animate ? '' : 'none';
                            segSlider.style.transform = 'translateX(' + (f * 100) + '%)';
                        }
                        ;

                        const updateFpCloudScrollbar = () => {
                            if (!fpSbTrack || !fpSbThumb || !listBox || !cloudBox)
                                return;
                            const cloudVisible = cloudBox.style.display !== 'none';
                            const overflow = listBox.scrollHeight > listBox.clientHeight + 1;
                            if (!cloudVisible || !overflow) {
                                fpSbTrack.classList.remove('visible');
                                return;
                            }
                            fpSbTrack.classList.add('visible');

                            const trackH = listBox.clientHeight;
                            fpSbTrack.style.top = listBox.offsetTop + 'px';
                            fpSbTrack.style.height = Math.max(0, trackH) + 'px';
                            const thumbH = Math.min(trackH, Math.max(24, trackH * (listBox.clientHeight / listBox.scrollHeight)));
                            const maxScroll = listBox.scrollHeight - listBox.clientHeight;
                            const thumbTop = maxScroll > 0 ? Math.max(0, (listBox.scrollTop / maxScroll) * (trackH - thumbH)) : 0;
                            fpSbThumb.style.height = thumbH + 'px';
                            fpSbThumb.style.top = thumbTop + 'px';
                        }
                        ;
                        const setupFpCloudScrollbar = () => {
                            if (!fpSbTrack || !fpSbThumb || !listBox)
                                return;
                            fpSbThumb.addEventListener('pointerdown', (e) => {
                                if (!fpSbTrack.classList.contains('visible'))
                                    return;
                                e.preventDefault();
                                e.stopPropagation();
                                fpSbDragging = true;
                                fpSbDragStartY = e.clientY;
                                fpSbDragStartScrollTop = listBox.scrollTop;
                                try {
                                    fpSbThumb.setPointerCapture(e.pointerId);
                                } catch (err) {}
                            }
                            );
                            fpSbThumb.addEventListener('pointermove', (e) => {
                                if (!fpSbDragging)
                                    return;
                                const trackRect = fpSbTrack.getBoundingClientRect();
                                const thumbRect = fpSbThumb.getBoundingClientRect();
                                const usable = trackRect.height - thumbRect.height;
                                if (usable <= 0)
                                    return;
                                const maxScroll = listBox.scrollHeight - listBox.clientHeight;
                                if (maxScroll <= 0)
                                    return;
                                listBox.scrollTop = fpSbDragStartScrollTop + ((e.clientY - fpSbDragStartY) / usable) * maxScroll;
                            }
                            );
                            const endFpSbDrag = (e) => {
                                if (!fpSbDragging)
                                    return;
                                fpSbDragging = false;
                                try {
                                    if (e && e.pointerId != null && fpSbThumb.hasPointerCapture(e.pointerId))
                                        fpSbThumb.releasePointerCapture(e.pointerId);
                                } catch (err) {}
                            }
                            ;
                            fpSbThumb.addEventListener('pointerup', endFpSbDrag);
                            fpSbThumb.addEventListener('pointercancel', endFpSbDrag);
                            listBox.addEventListener('scroll', updateFpCloudScrollbar);
                            if (window.ResizeObserver) {
                                try {
                                    new ResizeObserver(updateFpCloudScrollbar).observe(listBox);
                                } catch (e) {}
                            }
                            window.addEventListener('resize', updateFpCloudScrollbar);
                            updateFpCloudScrollbar();
                        }
                        ;

                        const partitionActionIcon = document.querySelector('label[for="async-drawing-toggle"] img')?.getAttribute('src') || '';
                        const buildListHtml = (files, m) => {
                            files=filterByPartition(files);
                            let html = '';
                            files.forEach(f => {
                                html += '<div class="cloud-save-item" onclick="window._fpCloudSelect(\'' + f.serial + '\')">';
                                html += '<div class="cloud-save-title">' + esc2(f.name) + '</div>';
                                html += '<div class="cloud-save-remark">'+esc2(f.remark || '')+'</div>';
                                html += '<div class="fp-partition-label">'+esc2(window.ArchPartitions.contestName(f))+'</div>';
                                html += '<div class="cloud-save-meta">流水号：' + f.serial + (m === 'community' ? ' | 创建者：' + esc2(f.owner_name || '匿名') : '') + ' | 大小：' + fmtSize(f.size) + (f.private ? ' | <span style="color:#d29922;">私密访问</span>' : '') + '</div>';
                                if (m === 'mine') {
                                    html += '<div class="cloud-my-actions">' + (isApp() ? '' : '<button class="cloud-ico-btn" title="复制流水号" onclick="event.stopPropagation();window._fpCloudCopySerial(\'' + f.serial + '\')"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjI5Ljg0Mzc2LDE5Ny40OTk5OGMtMC45NjU5NywwLjAwMjkzIC0xLjkyMTQ2LC0wLjIwMDE1IC0yLjgwMjc0LC0wLjU5NTdjLTEuNzYzMzUsLTAuNzczNzggLTMuMTcxNTQsLTIuMTgxOTYgLTMuOTQ1MzEsLTMuOTQ1MzJjLTAuMzk1MiwtMC44ODEzOSAtMC41OTgyNiwtMS44MzY4IC0wLjU5NTcsLTIuODAyNzN2LTE3LjgxMjVjLTAuMDAyMzYsLTAuOTY1OTEgMC4yMDA3LC0xLjkyMTI4IDAuNTk1NywtMi44MDI3M2MwLjc3Mzc3LC0xLjc2MzM2IDIuMTgxOTYsLTMuMTcxNTQgMy45NDUzMSwtMy45NDUzMmMwLjg4MTU3LC0wLjM5NDY0IDEuODM2ODcsLTAuNTk3NjggMi44MDI3NCwtMC41OTU3aDYuNDA2MjVjMC42OTAzNiwwIDEuMjUsMC41NTk2NCAxLjI1LDEuMjVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWgtNi4zNDc2NmMtMC42NDMxOCwtMC4wMDEwNCAtMS4yNzkxNCwwLjEzNTQ4IC0xLjg2NTIzLDAuNDAwMzljLTEuMTc0MjksMC41MjMyNSAtMi4xMTM0NywxLjQ2MjQzIC0yLjYzNjcyLDIuNjM2NzJjLTAuMjY1MTcsMC41ODYgLTAuNDAxNywxLjIyMjAyIC0wLjQwMDM5LDEuODY1MjN2MTcuNjk1MzJjLTAuMDAxNzIsMC42NDMyNSAwLjEzNDgzLDEuMjc5MzUgMC40MDAzOSwxLjg2NTIzYzAuNTIzMjUsMS4xNzQyOSAxLjQ2MjQzLDIuMTEzNDcgMi42MzY3MiwyLjYzNjcyYzAuNTg1NzksMC4yNjU4MiAxLjIyMTk1LDAuNDAyMzggMS44NjUyMywwLjQwMDM5aDE3LjY5NTMxYzAuNjU3MTMsMC4wMDQyNCAxLjMwNzE4LC0wLjEzNTc3IDEuOTA0MywtMC40MTAxNmMwLjU4MTIyLC0wLjI2NDY0IDEuMTA3ODQsLTAuNjM1NTkgMS41NTI3NCwtMS4wOTM3NWMwLjQ0NjMyLC0wLjQ2MTMzIDAuODAzODUsLTEuMDAwOTMgMS4wNTQ2OCwtMS41OTE3OWMwLjI1OTcsLTAuNjAxMTcgMC4zOTI2OCwtMS4yNDk0MyAwLjM5MDYzLC0xLjkwNDN2LTYuMjVjMCwtMC42OTAzNiAwLjU1OTY0LC0xLjI1IDEuMjUsLTEuMjVjMC42OTAzNiwwIDEuMjUsMC41NTk2NCAxLjI1LDEuMjV2Ni40MDYyNWMwLjAwMjU2LDAuOTY1OTMgLTAuMjAwNSwxLjkyMTM0IC0wLjU5NTcsMi44MDI3M2MtMC43NzM3OCwxLjc2MzM1IC0yLjE4MTk3LDMuMTcxNTQgLTMuOTQ1MzIsMy45NDUzMmMtMC44ODEyNywwLjM5NTU1IC0xLjgzNjc2LDAuNTk4NjMgLTIuODAyNzMsMC41OTU3ek0yMzcuNTAwMDEsMTgxLjI0OTk4Yy0wLjAwMjUzLC0wLjMzMTU1IDAuMTMxNzEsLTAuNjQ5NDkgMC4zNzEwOSwtMC44Nzg5MWwxNS4zNzExLC0xNS4zNzEwOWgtMTEuOTkyMTljLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWgxNWMwLjY4NjQ0LDAuMDA5MzYgMS4yNDA2NCwwLjU2MzU2IDEuMjUsMS4yNXYxNWMwLDAuNjkwMzYgLTAuNTU5NjQsMS4yNSAtMS4yNSwxLjI1Yy0wLjY5MDM2LDAgLTEuMjUsLTAuNTU5NjQgLTEuMjUsLTEuMjV2LTExLjk3MjY2bC0xNS4zNzEwOCwxNS4zNTE1N2MtMC4xMTkzNiwwLjExMDI1IC0wLjI1NDI2LDAuMjAyMzggLTAuNDAwMzksMC4yNzM0M2MtMC4xNDk5OCwwLjA2ODU5IC0wLjMxMzY1LDAuMTAxOTkgLTAuNDc4NTEsMC4wOTc2NmMtMC42ODY0NSwtMC4wMDkzNSAtMS4yNDA2NSwtMC41NjM1NSAtMS4yNSwtMS4yNXoiIGZpbGw9IiM1OGE2ZmYiIHN0cm9rZT0iIzU4YTZmZiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMDMtLT4=" alt="复制流水号"></button>') + '<button class="cloud-ico-btn" title="重命名" onclick="event.stopPropagation();window._fpCloudRename(\'' + f.serial + '\')"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjIwLDE3Mi41Yy0wLjAwNTYxLC0wLjk5OTkgMC4xOTM4MSwtMS45OTAzNCAwLjU4NTk0LC0yLjkxMDE2YzAuNzYzLC0xLjgwMTI3IDIuMTk0NzQsLTMuMjM2NTEgMy45OTQxNCwtNC4wMDM5YzAuOTIyNTksLTAuMzk0MjYgMS45MTY2NSwtMC41OTM3NCAyLjkxOTkyLC0wLjU4NTk0aDE1djIuNWgtMTVjLTAuNjY3NywtMC4wMDQyMyAtMS4zMjkxNSwwLjEyODcyIC0xLjk0MzM2LDAuMzkwNjJjLTEuMjAwMjIsMC41MTAxMyAtMi4xNTU4NywxLjQ2NTc4IC0yLjY2NiwyLjY2NmMtMC4yNjIyNiwwLjYxNDA5IC0wLjM5NTIzLDEuMjc1NjIgLTAuMzkwNjIsMS45NDMzNnYxNWMtMC4wMDQ4MSwwLjY2Nzc2IDAuMTI4MTcsMS4zMjkzMiAwLjM5MDYyLDEuOTQzMzZjMC41MTAxMywxLjIwMDIyIDEuNDY1NzgsMi4xNTU4NyAyLjY2NiwyLjY2NmMwLjYxMzkyLDAuMjYyODEgMS4yNzU1NywwLjM5NTgxIDEuOTQzMzYsMC4zOTA2MmgxNXYyLjVoLTE1Yy0xLjAwMzI3LDAuMDA3OCAtMS45OTczMywtMC4xOTE2OCAtMi45MTk5MiwtMC41ODU5NGMtMS43OTYwMywtMC43NjczOSAtMy4yMjY3NSwtMi4xOTgxMSAtMy45OTQxNCwtMy45OTQxNGMtMC4zOTQ0LC0wLjkyMjU0IC0wLjU5Mzg5LC0xLjkxNjY0IC0wLjU4NTk0LC0yLjkxOTkyek0yMzQuODgyODEsMTcwLjcyMjY2bDYuODc1LDE1YzAuMDc3MDYsMC4xNjUxMyAwLjExNzA2LDAuMzQ1MTIgMC4xMTcxOSwwLjUyNzM0Yy0wLjAxMDgyLDAuMTk0NTEgLTAuMDUzNzEsMC4zODU4OSAtMC4xMjY5NSwwLjU2NjQxYy0wLjExMjYxLDAuMjYyNDIgLTAuMzI3OTQsMC40NjcxNiAtMC41OTU3MSwwLjU2NjRjLTAuMTY1MDksMC4wNzcxNyAtMC4zNDUxLDAuMTE3MTcgLTAuNTI3MzQsMC4xMTcxOWMtMC4xOTQ2LC0wLjAxMDE5IC0wLjM4NjA4LC0wLjA1MzExIC0wLjU2NjQxLC0wLjEyNjk1Yy0wLjI2MjUyLC0wLjExMjQ3IC0wLjQ2NzMxLC0wLjMyNzg1IC0wLjU2NjQsLTAuNTk1NzFsLTEuNjc5NjksLTMuNjUyMzRoLTguMTI1bC0xLjY3OTY5LDMuNjUyMzRjLTAuMDk5MjMsMC4yNjc3NyAtMC4zMDM5NywwLjQ4MzEgLTAuNTY2NCwwLjU5NTcxYy0wLjE4MDM0LDAuMDczOCAtMC4zNzE4MiwwLjExNjcxIC0wLjU2NjQxLDAuMTI2OTVjLTAuMTgyMjUsMC4wMDAwOSAtMC4zNjIyOCwtMC4wMzk5MiAtMC41MjczNCwtMC4xMTcxOWMtMC4yNjc4NiwtMC4wOTkwOSAtMC40ODMyNCwtMC4zMDM4OCAtMC41OTU3MSwtMC41NjY0Yy0wLjA3MzQ3LC0wLjE4MDQ0IC0wLjExNjM4LC0wLjM3MTg3IC0wLjEyNjk1LC0wLjU2NjQxYzAuMDAwMTMsLTAuMTgyMjIgMC4wNDAxMywtMC4zNjIyMSAwLjExNzE5LC0wLjUyNzM0bDYuODc1LC0xNWMwLjA5OTcxLC0wLjIxNTg3IDAuMjU4OTQsLTAuMzk4ODIgMC40NTksLTAuNTI3MzVjMC40MTE0OCwtMC4yNjA0MiAwLjkzNjE4LC0wLjI2MDQyIDEuMzQ3NjYsMGMwLjE5OTgsMC4xMjg4MiAwLjM1ODk1LDAuMzExNjkgMC40NTg5NiwwLjUyNzM1ek0yMzAuODIwMzEsMTgwLjYyNWg1Ljg1OTM4bC0yLjkyOTY5LC02LjM2NzE5ek0yNDAsMTYxLjI1YzAuMDA5MzUsLTAuNjg2NDUgMC41NjM1NSwtMS4yNDA2NSAxLjI1LC0xLjI1aDEwYzAuNjkwMzYsMCAxLjI1LDAuNTU5NjQgMS4yNSwxLjI1YzAsMC42OTAzNiAtMC41NTk2NCwxLjI1IC0xLjI1LDEuMjVoLTMuNzV2MzVoMy43NWMwLjY5MDM2LDAgMS4yNSwwLjU1OTY0IDEuMjUsMS4yNWMwLDAuNjkwMzYgLTAuNTU5NjQsMS4yNSAtMS4yNSwxLjI1aC0xMGMtMC42OTAzNiwwIC0xLjI1LC0wLjU1OTY0IC0xLjI1LC0xLjI1YzAsLTAuNjkwMzYgMC41NTk2NCwtMS4yNSAxLjI1LC0xLjI1aDMuNzV2LTM1aC0zLjc1Yy0wLjY4NjQ1LC0wLjAwOTM1IC0xLjI0MDY1LC0wLjU2MzU1IC0xLjI1LC0xLjI1ek0yNTAsMTY3LjV2LTIuNWgyLjVjMC45OTk5MiwtMC4wMDU3NSAxLjk5MDM4LDAuMTkzNjcgMi45MTAxNiwwLjU4NTk0YzEuODA0NjUsMC43NjI5OSAzLjI0MDkxLDIuMTk5MjUgNC4wMDM5LDQuMDAzOWMwLjM5MjEzLDAuOTE5ODIgMC41OTE1NSwxLjkxMDI2IDAuNTg1OTQsMi45MTAxNnYxNWMwLjAwNzk1LDEuMDAzMjggLTAuMTkxNTQsMS45OTczOCAtMC41ODU5NCwyLjkxOTkyYy0wLjc2NzM5LDEuNzk5NCAtMi4yMDI2MywzLjIzMTE0IC00LjAwMzksMy45OTQxNGMtMC45MTk3OCwwLjM5MjI3IC0xLjkxMDI0LDAuNTkxNjkgLTIuOTEwMTYsMC41ODU5NGgtMi41di0yLjVoMi41YzAuNjY3NzksMC4wMDUxNCAxLjMyOTQyLC0wLjEyNzg1IDEuOTQzMzYsLTAuMzkwNjJjMS4yMDAyMiwtMC41MTAxMiAyLjE1NTg4LC0xLjQ2NTc4IDIuNjY2LC0yLjY2NmMwLjI2MjIzLC0wLjYxNDEgMC4zOTUyLC0xLjI3NTYzIDAuMzkwNjMsLTEuOTQzMzZ2LTE1YzAuMDA0MzcsLTAuNjY3NzEgLTAuMTI4NTksLTEuMzI5MiAtMC4zOTA2MywtMS45NDMzNmMtMC41MTAxMiwtMS4yMDAyMiAtMS40NjU3OCwtMi4xNTU4OCAtMi42NjYsLTIuNjY2Yy0wLjYxNDIyLC0wLjI2MTg1IC0xLjI3NTY3LC0wLjM5NDggLTEuOTQzMzYsLTAuMzkwNjJ6IiBmaWxsPSIjNThhNmZmIiBzdHJva2U9IiM1OGE2ZmYiIHN0cm9rZS13aWR0aD0iMiIvPjwvZz48L2c+PC9zdmc+PCEtLXJvdGF0aW9uQ2VudGVyOjI1LjQ3MjU3NTAwMDAwMDA5OjI1LjQ3MjU2NTAwMDAwMDE0NS0tPg==" alt="重命名"></button>' + '<button type="button" class="cloud-ico-btn fp-partition-manage" title="调整分区" aria-label="调整分区" onclick="event.stopPropagation();window._fpCloudPartitions(\'' + f.serial + '\')"><span class="fp-partition-action-icon" aria-hidden="true" style="--partition-action-icon:url(' + partitionActionIcon + ')"></span></button>' + '<button class="cloud-ico-btn" title="' + (f.private ? '设为公开' : '设为私密') + '" onclick="event.stopPropagation();window._fpCloudTogglePrivate(\'' + f.serial + '\')">' + (f.private ? '<img class="icon-when-light" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU1LDE3OS44NTM2M3YxNS4xOTUzMmMwLjAwMTcyLDAuNjQzMjUgLTAuMTM0ODMsMS4yNzkzNSAtMC40MDAzOSwxLjg2NTIzYy0wLjUyMzI1LDEuMTc0MjkgLTEuNDYyNDMsMi4xMTM0NyAtMi42MzY3MiwyLjYzNjcyYy0wLjU4NTgsMC4yNjU3NyAtMS4yMjE5NiwwLjQwMjMzIC0xLjg2NTIzLDAuNDAwMzloLTIwLjE5NTMyYy0wLjY0MzI4LDAuMDAyMDQgLTEuMjc5NDYsLTAuMTM0NTIgLTEuODY1MjMsLTAuNDAwMzljLTEuMTc0MjksLTAuNTIzMjUgLTIuMTEzNDcsLTEuNDYyNDMgLTIuNjM2NzIsLTIuNjM2NzJjLTAuMjY1NzksLTAuNTg1OCAtMC40MDIzNSwtMS4yMjE5NiAtMC40MDAzOSwtMS44NjUyM3YtMTUuMTk1MzJjLTAuMDAxMTUsLTAuNjMyNzIgMC4xMzE5OSwtMS4yNTg0OCAwLjM5MDYyLC0xLjgzNTkzYzAuMjU2MTcsLTAuNTc5MjMgMC42MTMyOSwtMS4xMDgzIDEuMDU0NjksLTEuNTYyNWMwLjQ0MzE1LC0wLjQ1NTg0IDAuOTY2MTMsLTAuODI2NTUgMS41NDMsLTEuMDkzNzVjMC41NzQxMSwtMC4yNzA4MiAxLjIwMTE2LC0wLjQxMDkgMS44MzU5NCwtMC40MTAxNmgwLjE3NTc4di01Yy0wLjAyMTc2LC0yLjY0Njc5IDEuMDI3ODcsLTUuMTg5ODcgMi45MTAxNiwtNy4wNTA3OGMwLjkxMzE0LC0wLjg5NDkzIDEuOTkwOTEsLTEuNjA0NiAzLjE3MzgyLC0yLjA4OTg0YzEuMjQxNDUsLTAuNTEyNTkgMi41NzI5MiwtMC43NzE1OCAzLjkxNiwtMC43NjE3MmMxLjk1MjcsLTAuMDAxNzIgMy44NjU4NywwLjU1MDIyIDUuNTE3NTgsMS41OTE3OWMwLjgxMzcsMC41MTUxNiAxLjU0NDY2LDEuMTUwNjMgMi4xNjgsMS44ODQ3N2MwLjYzNDMsMC43NDc1MyAxLjE0NTI4LDEuNTkxNDcgMS41MTM2NywyLjVjMC4wNjIyMywwLjE1NTM5IDAuMDk1MzMsMC4zMjA5MSAwLjA5NzY1LDAuNDg4MjhjMC4wMTE5OSwwLjMzMzMzIC0wLjExMTI4LDAuNjU3MzYgLTAuMzQxNzksMC44OTg0NGMtMC4yMzM3NCwwLjIzNjc0IC0wLjU1NjIzLDAuMzY0MzEgLTAuODg4NjcsMC4zNTE1NmMtMC4yNTI2NCwwLjAxNTcxIC0wLjUwMjQyLC0wLjA2MDYxIC0wLjcwMzEzLC0wLjIxNDg0Yy0wLjE4MjgsLTAuMTU3NzQgLTAuMzQwODIsLTAuMzQyMSAtMC40Njg3NSwtMC41NDY4OGMtMC4yNjA3NCwtMC40MTYgLTAuNDk4MzcsLTAuODIyOSAtMC43MTI4OSwtMS4yMjA3Yy0wLjIzMzI5LC0wLjQyMDY2IC0wLjUyNjAxLC0wLjgwNTQ4IC0wLjg2OTE0LC0xLjE0MjU4Yy0wLjY4NzUyLC0wLjcwNTIxIC0xLjUyMDczLC0xLjI1MTc5IC0yLjQ0MTQxLC0xLjYwMTU2Yy0wLjkxNjY3LC0wLjM1MDA3IC0xLjg4OTg1LC0wLjUyODgyIC0yLjg3MTA5LC0wLjUyNzM1Yy0xLjk4NDI5LC0wLjAwOTQ1IC0zLjg5MjYxLDAuNzYyMyAtNS4zMTI1LDIuMTQ4NDRjLTEuNDE1NzgsMS4zOTUzNiAtMi4yMDUxMSwzLjMwNTI1IC0yLjE4NzUsNS4yOTN2NWgxNy41OTc2NmMwLjY0MzE3LC0wLjAwMDk4IDEuMjc5MTIsMC4xMzU1MyAxLjg2NTIzLDAuNDAwMzljMS4xNzQyOSwwLjUyMzI1IDIuMTEzNDcsMS40NjI0MyAyLjYzNjcyLDIuNjM2NzJjMC4yNjUxNSwwLjU4NiAwLjQwMTY3LDEuMjIyMDEgMC40MDAzNSwxLjg2NTJ6TTI1Mi41LDE3OS45NTEyOWMwLjAwMDk5LC0wLjMzMjE2IC0wLjA2NTQ1LC0wLjY2MTA3IC0wLjE5NTMxLC0wLjk2NjhjLTAuMjUyODYsLTAuNjA0NDIgLTAuNzMzNDcsLTEuMDg1MDMgLTEuMzM3ODksLTEuMzM3ODljLTAuMzA1ODQsLTAuMTI5NDkgLTAuNjM0NjcsLTAuMTk1OTIgLTAuOTY2OCwtMC4xOTUzMWgtMjBjLTAuMzM1NDcsLTAuMDAyNjEgLTAuNjY3ODksMC4wNjM4OCAtMC45NzY1NiwwLjE5NTMxYy0wLjU5NTgsMC4yNTcyNiAtMS4wNzA4NywwLjczMjMzIC0xLjMyODEzLDEuMzI4MTNjLTAuMTMxOTgsMC4zMDg1IC0wLjE5ODQ5LDAuNjQxMDMgLTAuMTk1MzEsMC45NzY1NnYxNWMtMC4wMDI3OCwwLjMzODY1IDAuMDYzNjgsMC42NzQzIDAuMTk1MzEsMC45ODYzM2MwLjI0NjEsMC41OTc2NSAwLjcyMDcxLDEuMDcyMjYgMS4zMTgzNiwxLjMxODM2YzAuMzExOTksMC4xMzE3NyAwLjY0NzY3LDAuMTk4MjQgMC45ODYzMywwLjE5NTMxaDIwYzAuMzM1NTYsMC4wMDM1MiAwLjY2ODE3LC0wLjA2MyAwLjk3NjU2LC0wLjE5NTMxYzAuNTk1OCwtMC4yNTcyNiAxLjA3MDg3LC0wLjczMjMzIDEuMzI4MTMsLTEuMzI4MTNjMC4xMzE5NCwtMC4zMDg1MSAwLjE5ODQ1LC0wLjY0MTA0IDAuMTk1MzEsLTAuOTc2NTZ6TTI0Mi41LDE4Ny40NTEyOWMwLjAwMzE0LDAuMzM1NTIgLTAuMDYzMzcsMC42NjgwNSAtMC4xOTUzMSwwLjk3NjU2Yy0wLjI1NzI2LDAuNTk1OCAtMC43MzIzMywxLjA3MDg3IC0xLjMyODEzLDEuMzI4MTNjLTAuMzA4MzksMC4xMzIzMSAtMC42NDEsMC4xOTg4MyAtMC45NzY1NiwwLjE5NTMxYy0wLjMzODY2LDAuMDAyOTMgLTAuNjc0MzQsLTAuMDYzNTQgLTAuOTg2MzMsLTAuMTk1MzFjLTAuNTk3NjUsLTAuMjQ2MSAtMS4wNzIyNiwtMC43MjA3MSAtMS4zMTgzNiwtMS4zMTgzNmMtMC4xMzE2MywtMC4zMTIwMyAtMC4xOTgwOSwtMC42NDc2OCAtMC4xOTUzMSwtMC45ODYzM2MtMC4wMDMxOCwtMC4zMzU1MyAwLjA2MzMzLC0wLjY2ODA2IDAuMTk1MzEsLTAuOTc2NTZjMC4yNTcyNiwtMC41OTU4IDAuNzMyMzMsLTEuMDcwODcgMS4zMjgxMywtMS4zMjgxM2MwLjYyMTYxLC0wLjI2MDQyIDEuMzIxNzUsLTAuMjYwNDIgMS45NDMzNiwwYzAuNjA0NDIsMC4yNTI4NiAxLjA4NTAzLDAuNzMzNDcgMS4zMzc4OSwxLjMzNzg5YzAuMTI5ODYsMC4zMDU3MyAwLjE5NjMsMC42MzQ2NCAwLjE5NTMxLDAuOTY2OHoiIGZpbGw9IiMxYTdmMzciIHN0cm9rZT0iIzFhN2YzNyIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTE3LS0+" alt="设为公开"><img class="icon-when-dark" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU1LDE3OS44NTM2M3YxNS4xOTUzMmMwLjAwMTcyLDAuNjQzMjUgLTAuMTM0ODMsMS4yNzkzNSAtMC40MDAzOSwxLjg2NTIzYy0wLjUyMzI1LDEuMTc0MjkgLTEuNDYyNDMsMi4xMTM0NyAtMi42MzY3MiwyLjYzNjcyYy0wLjU4NTgsMC4yNjU3NyAtMS4yMjE5NiwwLjQwMjMzIC0xLjg2NTIzLDAuNDAwMzloLTIwLjE5NTMyYy0wLjY0MzI4LDAuMDAyMDQgLTEuMjc5NDYsLTAuMTM0NTIgLTEuODY1MjMsLTAuNDAwMzljLTEuMTc0MjksLTAuNTIzMjUgLTIuMTEzNDcsLTEuNDYyNDMgLTIuNjM2NzIsLTIuNjM2NzJjLTAuMjY1NzksLTAuNTg1OCAtMC40MDIzNSwtMS4yMjE5NiAtMC40MDAzOSwtMS44NjUyM3YtMTUuMTk1MzJjLTAuMDAxMTUsLTAuNjMyNzIgMC4xMzE5OSwtMS4yNTg0OCAwLjM5MDYyLC0xLjgzNTkzYzAuMjU2MTcsLTAuNTc5MjMgMC42MTMyOSwtMS4xMDgzIDEuMDU0NjksLTEuNTYyNWMwLjQ0MzE1LC0wLjQ1NTg0IDAuOTY2MTMsLTAuODI2NTUgMS41NDMsLTEuMDkzNzVjMC41NzQxMSwtMC4yNzA4MiAxLjIwMTE2LC0wLjQxMDkgMS44MzU5NCwtMC40MTAxNmgwLjE3NTc4di01Yy0wLjAyMTc2LC0yLjY0Njc5IDEuMDI3ODcsLTUuMTg5ODcgMi45MTAxNiwtNy4wNTA3OGMwLjkxMzE0LC0wLjg5NDkzIDEuOTkwOTEsLTEuNjA0NiAzLjE3MzgyLC0yLjA4OTg0YzEuMjQxNDUsLTAuNTEyNTkgMi41NzI5MiwtMC43NzE1OCAzLjkxNiwtMC43NjE3MmMxLjk1MjcsLTAuMDAxNzIgMy44NjU4NywwLjU1MDIyIDUuNTE3NTgsMS41OTE3OWMwLjgxMzcsMC41MTUxNiAxLjU0NDY2LDEuMTUwNjMgMi4xNjgsMS44ODQ3N2MwLjYzNDMsMC43NDc1MyAxLjE0NTI4LDEuNTkxNDcgMS41MTM2NywyLjVjMC4wNjIyMywwLjE1NTM5IDAuMDk1MzMsMC4zMjA5MSAwLjA5NzY1LDAuNDg4MjhjMC4wMTE5OSwwLjMzMzMzIC0wLjExMTI4LDAuNjU3MzYgLTAuMzQxNzksMC44OTg0NGMtMC4yMzM3NCwwLjIzNjc0IC0wLjU1NjIzLDAuMzY0MzEgLTAuODg4NjcsMC4zNTE1NmMtMC4yNTI2NCwwLjAxNTcxIC0wLjUwMjQyLC0wLjA2MDYxIC0wLjcwMzEzLC0wLjIxNDg0Yy0wLjE4MjgsLTAuMTU3NzQgLTAuMzQwODIsLTAuMzQyMSAtMC40Njg3NSwtMC41NDY4OGMtMC4yNjA3NCwtMC40MTYgLTAuNDk4MzcsLTAuODIyOSAtMC43MTI4OSwtMS4yMjA3Yy0wLjIzMzI5LC0wLjQyMDY2IC0wLjUyNjAxLC0wLjgwNTQ4IC0wLjg2OTE0LC0xLjE0MjU4Yy0wLjY4NzUyLC0wLjcwNTIxIC0xLjUyMDczLC0xLjI1MTc5IC0yLjQ0MTQxLC0xLjYwMTU2Yy0wLjkxNjY3LC0wLjM1MDA3IC0xLjg4OTg1LC0wLjUyODgyIC0yLjg3MTA5LC0wLjUyNzM1Yy0xLjk4NDI5LC0wLjAwOTQ1IC0zLjg5MjYxLDAuNzYyMyAtNS4zMTI1LDIuMTQ4NDRjLTEuNDE1NzgsMS4zOTUzNiAtMi4yMDUxMSwzLjMwNTI1IC0yLjE4NzUsNS4yOTN2NWgxNy41OTc2NmMwLjY0MzE3LC0wLjAwMDk4IDEuMjc5MTIsMC4xMzU1MyAxLjg2NTIzLDAuNDAwMzljMS4xNzQyOSwwLjUyMzI1IDIuMTEzNDcsMS40NjI0MyAyLjYzNjcyLDIuNjM2NzJjMC4yNjUxNSwwLjU4NiAwLjQwMTY3LDEuMjIyMDEgMC40MDAzNSwxLjg2NTJ6TTI1Mi41LDE3OS45NTEyOWMwLjAwMDk5LC0wLjMzMjE2IC0wLjA2NTQ1LC0wLjY2MTA3IC0wLjE5NTMxLC0wLjk2NjhjLTAuMjUyODYsLTAuNjA0NDIgLTAuNzMzNDcsLTEuMDg1MDMgLTEuMzM3ODksLTEuMzM3ODljLTAuMzA1ODQsLTAuMTI5NDkgLTAuNjM0NjcsLTAuMTk1OTIgLTAuOTY2OCwtMC4xOTUzMWgtMjBjLTAuMzM1NDcsLTAuMDAyNjEgLTAuNjY3ODksMC4wNjM4OCAtMC45NzY1NiwwLjE5NTMxYy0wLjU5NTgsMC4yNTcyNiAtMS4wNzA4NywwLjczMjMzIC0xLjMyODEzLDEuMzI4MTNjLTAuMTMxOTgsMC4zMDg1IC0wLjE5ODQ5LDAuNjQxMDMgLTAuMTk1MzEsMC45NzY1NnYxNWMtMC4wMDI3OCwwLjMzODY1IDAuMDYzNjgsMC42NzQzIDAuMTk1MzEsMC45ODYzM2MwLjI0NjEsMC41OTc2NSAwLjcyMDcxLDEuMDcyMjYgMS4zMTgzNiwxLjMxODM2YzAuMzExOTksMC4xMzE3NyAwLjY0NzY3LDAuMTk4MjQgMC45ODYzMywwLjE5NTMxaDIwYzAuMzM1NTYsMC4wMDM1MiAwLjY2ODE3LC0wLjA2MyAwLjk3NjU2LC0wLjE5NTMxYzAuNTk1OCwtMC4yNTcyNiAxLjA3MDg3LC0wLjczMjMzIDEuMzI4MTMsLTEuMzI4MTNjMC4xMzE5NCwtMC4zMDg1MSAwLjE5ODQ1LC0wLjY0MTA0IDAuMTk1MzEsLTAuOTc2NTZ6TTI0Mi41LDE4Ny40NTEyOWMwLjAwMzE0LDAuMzM1NTIgLTAuMDYzMzcsMC42NjgwNSAtMC4xOTUzMSwwLjk3NjU2Yy0wLjI1NzI2LDAuNTk1OCAtMC43MzIzMywxLjA3MDg3IC0xLjMyODEzLDEuMzI4MTNjLTAuMzA4MzksMC4xMzIzMSAtMC42NDEsMC4xOTg4MyAtMC45NzY1NiwwLjE5NTMxYy0wLjMzODY2LDAuMDAyOTMgLTAuNjc0MzQsLTAuMDYzNTQgLTAuOTg2MzMsLTAuMTk1MzFjLTAuNTk3NjUsLTAuMjQ2MSAtMS4wNzIyNiwtMC43MjA3MSAtMS4zMTgzNiwtMS4zMTgzNmMtMC4xMzE2MywtMC4zMTIwMyAtMC4xOTgwOSwtMC42NDc2OCAtMC4xOTUzMSwtMC45ODYzM2MtMC4wMDMxOCwtMC4zMzU1MyAwLjA2MzMzLC0wLjY2ODA2IDAuMTk1MzEsLTAuOTc2NTZjMC4yNTcyNiwtMC41OTU4IDAuNzMyMzMsLTEuMDcwODcgMS4zMjgxMywtMS4zMjgxM2MwLjYyMTYxLC0wLjI2MDQyIDEuMzIxNzUsLTAuMjYwNDIgMS45NDMzNiwwYzAuNjA0NDIsMC4yNTI4NiAxLjA4NTAzLDAuNzMzNDcgMS4zMzc4OSwxLjMzNzg5YzAuMTI5ODYsMC4zMDU3MyAwLjE5NjMsMC42MzQ2NCAwLjE5NTMxLDAuOTY2OHoiIGZpbGw9IiM1NmQzNjQiIHN0cm9rZT0iIzU2ZDM2NCIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTE3LS0+" alt="设为公开">' : '<img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU1LjAwMDAxLDE3OS45OTk5M3YxNWMwLjAwNDMzLDAuNjY3NzEgLTAuMTI4NjMsMS4zMjkxOCAtMC4zOTA2MywxLjk0MzM2Yy0wLjUxMDEzLDEuMjAwMjIgLTEuNDY1NzgsMi4xNTU4NyAtMi42NjYsMi42NjZjLTAuNjEzOTUsMC4yNjI3MiAtMS4yNzU1OCwwLjM5NTcxIC0xLjk0MzM2LDAuMzkwNjJoLTIwYy0wLjY2NzgsMC4wMDUyOCAtMS4zMjk0NywtMC4xMjc3MSAtMS45NDMzNiwtMC4zOTA2MmMtMS4yMDAyMiwtMC41MTAxMyAtMi4xNTU4NywtMS40NjU3OCAtMi42NjYsLTIuNjY2Yy0wLjI2MjkxLC0wLjYxMzg5IC0wLjM5NTkxLC0xLjI3NTU2IC0wLjM5MDYyLC0xLjk0MzM2di0xNWMtMC4wMDUwOSwtMC42Njc3OCAwLjEyNzksLTEuMzI5NDEgMC4zOTA2MiwtMS45NDMzNmMwLjUxMDEzLC0xLjIwMDIyIDEuNDY1NzgsLTIuMTU1ODcgMi42NjYsLTIuNjY2YzAuNjE0MTgsLTAuMjYxOTkgMS4yNzU2NSwtMC4zOTQ5NSAxLjk0MzM2LC0wLjM5MDYydi01Yy0wLjAwODQ1LC0xLjMzODU1IDAuMjU3NDQsLTIuNjY0NjUgMC43ODEyNSwtMy44OTY0OGMxLjAwOTA5LC0yLjQwMjMyIDIuOTE5OTQsLTQuMzEzMTggNS4zMjIyNiwtNS4zMjIyN2MyLjQ5MzI0LC0xLjA0MTY3IDUuMjk5NzYsLTEuMDQxNjcgNy43OTMsMGMyLjQwMjMzLDEuMDA5MDkgNC4zMTMxOCwyLjkxOTk0IDUuMzIyMjcsNS4zMjIyN2MwLjUyMjg5LDEuMjMyMTIgMC43ODg3NCwyLjU1ODAyIDAuNzgxMjUsMy44OTY0OHY1YzAuNjY3NjksLTAuMDA0MTMgMS4zMjkxMiwwLjEyODgyIDEuOTQzMzYsMC4zOTA2MmMxLjIwMDIyLDAuNTEwMTMgMi4xNTU4NywxLjQ2NTc4IDIuNjY2LDIuNjY2YzAuMjYxOCwwLjYxNDI0IDAuMzk0NzQsMS4yNzU2NyAwLjM5MDYsMS45NDMzNnpNMjUyLjUwMDAxLDE3OS45OTk5M2MwLjAwMDUxLC0wLjMzMjEyIC0wLjA2NTkxLC0wLjY2MDkzIC0wLjE5NTMxLC0wLjk2NjhjLTAuMjUyODYsLTAuNjA0NDIgLTAuNzMzNDcsLTEuMDg1MDMgLTEuMzM3ODksLTEuMzM3ODljLTAuMzA1ODcsLTAuMTI5NCAtMC42MzQ2OCwtMC4xOTU4MiAtMC45NjY4LC0wLjE5NTMxaC0yMGMtMC4zMzU0OCwtMC4wMDI2NiAtMC42Njc5MSwwLjA2MzgzIC0wLjk3NjU2LDAuMTk1MzFjLTAuNTk1OCwwLjI1NzI2IC0xLjA3MDg3LDAuNzMyMzMgLTEuMzI4MTMsMS4zMjgxM2MtMC4xMzIyMiwwLjMwODQyIC0wLjE5ODczLDAuNjQxMDEgLTAuMTk1MzEsMC45NzY1NnYxNWMtMC4wMDMwMiwwLjMzODY3IDAuMDYzNDUsMC42NzQzNyAwLjE5NTMxLDAuOTg2MzNjMC4yNDYxLDAuNTk3NjYgMC43MjA3LDEuMDcyMjYgMS4zMTgzNiwxLjMxODM2YzAuMzExOTYsMC4xMzE4NiAwLjY0NzY2LDAuMTk4MzMgMC45ODYzMywwLjE5NTMxaDIwYzAuMzM1NTUsMC4wMDM0MiAwLjY2ODE0LC0wLjA2MzA5IDAuOTc2NTYsLTAuMTk1MzFjMC41OTU4LC0wLjI1NzI2IDEuMDcwODcsLTAuNzMyMzMgMS4zMjgxMywtMS4zMjgxM2MwLjEzMTQ4LC0wLjMwODY1IDAuMTk3OTcsLTAuNjQxMDggMC4xOTUzMSwtMC45NzY1NnpNMjMyLjUwMDAxLDE3NC45OTk5M2gxNXYtNWMwLjAwNjk3LC0xLjAwNjM1IC0wLjE5MjQ1LC0yLjAwMzQ0IC0wLjU4NTk0LC0yLjkyOTY5Yy0wLjc1NjIzLC0xLjc5Nzg5IC0yLjE4NjQ4LC0zLjIyODE0IC0zLjk4NDM3LC0zLjk4NDM3Yy0xLjg3NSwtMC43ODEyNSAtMy45ODQzOCwtMC43ODEyNSAtNS44NTkzOCwwYy0xLjc5Nzg5LDAuNzU2MjMgLTMuMjI4MTQsMi4xODY0OCAtMy45ODQzNywzLjk4NDM3Yy0wLjM5MzQ5LDAuOTI2MjUgLTAuNTkyOTEsMS45MjMzNCAtMC41ODU5NCwyLjkyOTY5ek0yNDIuNTAwMDEsMTg3LjQ5OTkzYzAuMDAyNjYsMC4zMzU0OCAtMC4wNjM4MywwLjY2NzkxIC0wLjE5NTMxLDAuOTc2NTZjLTAuMjU3MjYsMC41OTU4IC0wLjczMjMzLDEuMDcwODcgLTEuMzI4MTMsMS4zMjgxM2MtMC4zMDg0MiwwLjEzMjIyIC0wLjY0MTAxLDAuMTk4NzMgLTAuOTc2NTYsMC4xOTUzMWMtMC4zMzg2NywwLjAwMzAyIC0wLjY3NDM3LC0wLjA2MzQ1IC0wLjk4NjMzLC0wLjE5NTMxYy0wLjU5NzY2LC0wLjI0NjEgLTEuMDcyMjYsLTAuNzIwNyAtMS4zMTgzNiwtMS4zMTgzNmMtMC4xMzE4NiwtMC4zMTE5NiAtMC4xOTgzMywtMC42NDc2NiAtMC4xOTUzMSwtMC45ODYzM2MtMC4wMDM0MiwtMC4zMzU1NSAwLjA2MzA5LC0wLjY2ODE0IDAuMTk1MzEsLTAuOTc2NTZjMC4yNTcyNiwtMC41OTU4IDAuNzMyMzMsLTEuMDcwODcgMS4zMjgxMywtMS4zMjgxM2MwLjMwODY1LC0wLjEzMTQ4IDAuNjQxMDgsLTAuMTk3OTcgMC45NzY1NiwtMC4xOTUzMWMwLjMzMjEyLC0wLjAwMDUxIDAuNjYwOTMsMC4wNjU5MSAwLjk2NjgsMC4xOTUzMWMwLjYwNDQyLDAuMjUyODYgMS4wODUwMywwLjczMzQ3IDEuMzM3ODksMS4zMzc4OWMwLjEyOTQsMC4zMDU4NyAwLjE5NTgyLDAuNjM0NjggMC4xOTUzMSwwLjk2Njh6IiBmaWxsPSIjZDI5OTIyIiBzdHJva2U9IiNkMjk5MjIiIHN0cm9rZS13aWR0aD0iMiIvPjwvZz48L2c+PC9zdmc+PCEtLXJvdGF0aW9uQ2VudGVyOjI1LjQ3MjU3NTAwMDAwMDA5OjI1LjQ3MjU2NTAwMDAwMDA5LS0+" alt="设为私密">') + '</button>' + '<button class="cloud-ico-btn" title="删除" onclick="event.stopPropagation();window._fpCloudDelete(\'' + f.serial + '\')"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU4Ljc1MTc1LDE2Ni4yNTAyNGMwLjAxMjAxLDAuMjM5MTMgLTAuMDQ1NjYsMC40NzY2IC0wLjE2NiwwLjY4MzU5Yy0wLjEwNzE3LDAuMTY2MjYgLTAuMjU5NjUsMC4yOTg0MSAtMC40Mzk0NSwwLjM4MDg2Yy0wLjE5MTY0LDAuMDg3MzkgLTAuMzk2MDYsMC4xNDM0NCAtMC42MDU0NywwLjE2NmMtMC4yMjY4OSwwLjAyNjUxIC0wLjQ1NTE2LDAuMDM5NTUgLTAuNjgzNTksMC4wMzkwNmMtMC4xMzAzNywwIC0wLjI2MDc0LC0wLjAwMjkzIC0wLjM5MDYzLC0wLjAwOTc3Yy0wLjEzMDM3LC0wLjAwNjM0IC0wLjI0NzU1LC0wLjAwOTU5IC0wLjM1MTU2LC0wLjAwOTc2bC0zLjI0MjE5LDI4LjA2NTkyYy0wLjIxOTc5LDEuODQyOSAtMS40MzU3NSwzLjQxNTM5IC0zLjE2NDA2LDQuMDkxNzljLTAuNTcxNTUsMC4yMjc5MSAtMS4xODE1NiwwLjM0Mzk0IC0xLjc5Njg3LDAuMzQxOGgtMTUuODIwMzRjLTAuNjE1MzIsMC4wMDIxOSAtMS4yMjUzMywtMC4xMTM4NSAtMS43OTY4NywtMC4zNDE4Yy0xLjcyNTcsLTAuNjc5ODkgLTIuOTQwMjMsLTIuMjUwNTQgLTMuMTY0MDYsLTQuMDkxNzlsLTMuMjQyMTksLTI4LjA2NTloLTAuMTk1MzFsLTAuMzkwNjMsMC4wMTk1M2gtMC4xOTUzMWMtMC4yMjE5MywwLjAwMDE0IC0wLjQ0MzY4LC0wLjAxMjkgLTAuNjY0MDYsLTAuMDM5MDZjLTAuMjA3NjMsLTAuMDIxNzUgLTAuNDA5NTMsLTAuMDgxMzIgLTAuNTk1NzEsLTAuMTc1NzhjLTAuMTc1MSwtMC4wOTAxNCAtMC4zMjMzMiwtMC4yMjQ4OCAtMC40Mjk2OCwtMC4zOTA2M2MtMC4yMjYxNywtMC4zOTE1NiAtMC4yMjgyMywtMC44NzM1NyAtMC4wMDUzOSwtMS4yNjcwNGMwLjIyMjgzLC0wLjM5MzQ3IDAuNjM3MjcsLTAuNjM5NjEgMS4wODkzOSwtMC42NDcwMmgxMS4zNjcxOWMwLjEyNjczLC0wLjcwNzQ4IDAuMzg4NjcsLTEuMzgzODggMC43NzE0OCwtMS45OTIxOWMwLjc1ODk5LC0xLjIxNzUzIDEuOTAzODcsLTIuMTQ1OCAzLjI1MiwtMi42MzY3MmMxLjM2MjczLC0wLjQ5NDc5IDIuODU2MDIsLTAuNDk0NzkgNC4yMTg3NSwwYzAuNjY5MTEsMC4yNDMxNSAxLjI5MjkyLDAuNTk2MzEgMS44NDU3MSwxLjA0NDkyYzAuNTUzMzMsMC40NDk0MiAxLjAyODQ5LDAuOTg3MjggMS40MDYyNSwxLjU5MThjMC4zODI0LDAuNjA4NTEgMC42NDQzMSwxLjI4NDg0IDAuNzcxNDgsMS45OTIxOWgxMS4zNjcxOWMwLjY4NjQ1LDAuMDA5MzUgMS4yNDA2NSwwLjU2MzU1IDEuMjUsMS4yNXpNMjUzLjU5NTUsMTY3LjUwMDI0aC0yNy4xODc1bDMuMjAzMTIsMjcuNzkyNDhjMC4xMjM0NSwxLjI3MDYzIDEuMjA0MTEsMi4yMzIxNCAyLjQ4MDQ3LDIuMjA3aDE1LjgyMDMyYzAuMzA3MjIsMC4wMDEyOSAwLjYxMTk2LC0wLjA1NTAxIDAuODk4NDMsLTAuMTY2YzAuMjc5NDMsLTAuMTA1OTggMC41Mzc0NiwtMC4yNjE0NyAwLjc2MTcyLC0wLjQ1OWMwLjIyMzg3LC0wLjE5ODg1IDAuNDA5MjUsLTAuNDM3MTkgMC41NDY4OCwtMC43MDMxMmMwLjE0MzM1LC0wLjI3NDEgMC4yMzU5OCwtMC41NzE4NiAwLjI3MzQzLC0wLjg3ODkxek0yMzUuMDAxNzUsMTg4Ljc0OTc0di0xMi40OTk1YzAsLTAuNjkwMzYgMC41NTk2NCwtMS4yNSAxLjI1LC0xLjI1YzAuNjkwMzYsMCAxLjI1LDAuNTU5NjQgMS4yNSwxLjI1djEyLjQ5OTVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWMtMC42OTAzNiwwIC0xLjI1LC0wLjU1OTY0IC0xLjI1LC0xLjI1ek0yMzYuNDY2NTksMTY1LjAwMDIzaDcuMDcwMzJjLTAuMTI1ODEsLTAuMzY5MDUgLTAuMzEwNDksLTAuNzE1MzIgLTAuNTQ2ODgsLTEuMDI1MzljLTAuMjMyMDcsLTAuMzAzNDQgLTAuNTA4NjMsLTAuNTcwMTIgLTAuODIwMzEsLTAuNzkxYy0xLjI5OTM0LC0wLjkxODY0IC0zLjAzNjYsLTAuOTE4NjQgLTQuMzM1OTQsMGMtMC4zMTE2OCwwLjIyMDg4IC0wLjU4ODI0LDAuNDg3NTYgLTAuODIwMzEsMC43OTFjLTAuMjM2NTcsMC4zMDk5NiAtMC40MjEyNywwLjY1NjI2IC0wLjU0Njg4LDEuMDI1NHpNMjQyLjUwMTc1LDE4OC43NDk3NHYtMTIuNDk5NWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWMwLjY5MDM2LDAgMS4yNSwwLjU1OTY0IDEuMjUsMS4yNXYxMi40OTk1YzAsMC42OTAzNiAtMC41NTk2NCwxLjI1IC0xLjI1LDEuMjVjLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNXoiIGZpbGw9IiNmODUxNDkiIHN0cm9rZT0iI2Y4NTE0OSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTc0LS0+" alt="删除"></button>' + '</div>';
                                } else if (!isApp()) {
                                    html += renderShareActions(f.serial);
                                }
                                html += '</div>';
                            }
                            );
                            if (files.length === 0) {
                                html += '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">' + ((searchInput && searchInput.value.trim()) ? '没有找到匹配的存档' : (partitionSelection[mode || 'example'] !== 'all' ? '当前分区暂无匹配存档' : (m === 'mine' ? '你还没有云存档，点击"上传到ArchCloud"创建吧' : '社区暂无公开存档'))) + '</div>';
                            }
                            return html;
                        }
                        ;

                        let cloudSearchSequence = 0;
                        const renderList = async () => {
                            const request = ++cloudSearchSequence;
                            if (!listBox)
                                return;
                            const query = searchInput ? searchInput.value.trim() : '';
                            if (mode === 'mine') {
                                listBox.innerHTML = buildListHtml(archFilterCloudFiles(myFiles, query, false), 'mine');
                                updateFpCloudScrollbar();
                                return;
                            }
                            if (mode !== 'community')
                                return;
                            let files = allFiles;
                            if (/^\d{12}$/.test(query)) {
                                listBox.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">搜索中...</div>';
                                updateFpCloudScrollbar();
                                try {
                                    const r = await fetch(archCloudApi() + '?action=list&serial=' + encodeURIComponent(query));
                                    const d = await r.json();
                                    if (d && d.success && Array.isArray(d.files))
                                        files = d.files;
                                } catch (e) {}
                            }
                            if (request !== cloudSearchSequence || mode !== 'community' || (searchInput ? searchInput.value.trim() : '') !== query)
                                return;
                            files = archFilterCloudFiles(files, query);
                            listBox.innerHTML = buildListHtml(files, 'community');
                            updateFpCloudScrollbar();
                        }
                        ;

                        const syncModeUI = () => {
                            segOpts.forEach(o => o.classList.toggle('active', o.dataset.fpMode === mode));
                            segOpts.forEach(o => o.classList.toggle('fp-disabled', o.dataset.fpMode === 'mine' && !loggedIn()));
                            applySlider(MODES.indexOf(mode), true);
                            if (exampleBox)
                                exampleBox.style.display = mode === 'example' ? '' : 'none';
                            if (cloudBox)
                                cloudBox.style.display = mode === 'example' ? 'none' : 'flex';
                            if (usageWarn)
                                usageWarn.style.display = 'none';
                            renderPartitions();
                            updateFpCloudScrollbar();
                            updateFpExampleScrollbar();
                        }
                        ;

                        const setMode = async (m) => {
                            if (archOfflineMode())
                                m = 'example';
                            if (m === 'mine' && !loggedIn()) {
                                tip('请先登录后查看"我的云存档"', true);
                                if (mode === null)
                                    m = 'example';
                                else
                                    return;
                            }
                            if (MODES.indexOf(m) < 0)
                                m = 'example';
                            mode = m;
                            ++cloudSearchSequence;
                            syncModeUI();
                            if (m === 'example') { renderExamples(); return; }
                            if (!listBox)
                                return;

                            listBox.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">加载中...</div>';
                            updateFpCloudScrollbar();
                            if (m === 'mine') {
                                const ok = await refreshMyList();
                                if (mode !== m)
                                    return;
                                if (!ok) {
                                    listBox.innerHTML = netErrHtml();
                                    updateFpCloudScrollbar();
                                    return;
                                }
                                if (myUsage && myUsage.quota_bytes !== undefined && (myUsage.quota_bytes - myUsage.usage_bytes) < myUsage.warn_remain_bytes && usageWarn) {
                                    usageWarn.textContent = '云盘剩余空间小于' + Math.max(1, Math.round((Number(myUsage.warn_remain_bytes) || 0) / 1048576)) + 'MB，请注意清理';
                                    usageWarn.style.display = '';
                                }
                            } else {
                                const ok = await refreshAllList();
                                if (mode !== m)
                                    return;
                                if (!ok) {
                                    listBox.innerHTML = netErrHtml();
                                    updateFpCloudScrollbar();
                                    return;
                                }
                            }
                            renderList();
                        }
                        ;

                        function collapseSearch() {
                            if (segRow)
                                segRow.classList.remove('search-open');
                            if (searchInput && searchInput.value !== '') {
                                searchInput.value = '';
                                if (mode === 'example')
                                    renderExamples();
                                else
                                    renderList();
                            }
                        }

                        /* [14.04] 文件页事件与显示生命周期
                         * 装配搜索和列表操作，处理页面显示及账户变化后的刷新。
                         */
                        function init() {
                            if (inited)
                                return;
                            segBox = document.getElementById('file-cloud-seg');
                            if (!segBox)
                                return;
                            inited = true;
                            exampleBox = document.getElementById('file-page-example');
                            exampleListBox = document.getElementById('fp-example-list');
                            cloudBox = document.getElementById('file-page-cloud');
                            listBox = document.getElementById('fp-cloud-list');
                            searchInput = document.getElementById('fp-cloud-search');
                            usageWarn = document.getElementById('fp-cloud-usage-warn');
                            segRow = document.getElementById('fp-seg-row');
                            searchToggle = document.getElementById('fp-search-toggle');
                            searchClose = document.getElementById('fp-search-close');
                            fpSbTrack = document.getElementById('fp-cloud-scrollbar');
                            fpSbThumb = document.getElementById('fp-cloud-scrollbar-thumb');
                            setupFpCloudScrollbar();
                            exampleSbTrack = document.getElementById('fp-example-scrollbar');
                            exampleSbThumb = document.getElementById('fp-example-scrollbar-thumb');
                            setupFpExampleScrollbar();
                            setupPartitions();
                            segSlider = segBox.querySelector('.cloud-seg-slider');
                            segOpts = Array.prototype.slice.call(segBox.querySelectorAll('.cloud-seg-opt'));

                            const syncNarrow = () => {
                                let need = 0;
                                segOpts.forEach(o => {
                                    need += o.scrollWidth;
                                }
                                );
                                segBox.classList.toggle('narrow', segBox.clientWidth < need + 24);
                            }
                            ;
                            syncNarrow();
                            if (window.ResizeObserver) {
                                try {
                                    new ResizeObserver(syncNarrow).observe(segBox);
                                } catch (e) {}
                            }
                            window.addEventListener('resize', syncNarrow);

                            segOpts.forEach(o => o.addEventListener('click', () => {
                                if (Date.now() < suppressUntil)
                                    return;
                                setMode(o.dataset.fpMode);
                            }
                            ));

                            let drag = null;
                            segBox.addEventListener('pointerdown', (e) => {
                                if (e.pointerType === 'mouse' && e.button !== 0)
                                    return;
                                drag = {
                                    startX: e.clientX,
                                    startIdx: Math.max(0, MODES.indexOf(mode)),
                                    moved: false
                                };
                                applySlider(drag.startIdx, false);
                                try {
                                    segBox.setPointerCapture(e.pointerId);
                                } catch (_) {}
                            }
                            );
                            segBox.addEventListener('pointermove', (e) => {
                                if (!drag)
                                    return;
                                const step = segBox.getBoundingClientRect().width / 3;
                                const dx = e.clientX - drag.startX;
                                if (Math.abs(dx) > 6)
                                    drag.moved = true;
                                const f = Math.max(0, Math.min(2, drag.startIdx + dx / step));
                                applySlider(f, false);
                            }
                            );
                            const finishDrag = (e) => {
                                if (!drag)
                                    return;
                                const rect = segBox.getBoundingClientRect();
                                const step = rect.width / 3;
                                const f = Math.max(0, Math.min(2, drag.startIdx + (e.clientX - drag.startX) / step));

                                const target = drag.moved ? Math.round(f) : Math.min(2, Math.max(0, Math.floor((e.clientX - rect.left) / step)));
                                const wasMoved = drag.moved;
                                drag = null;
                                const next = MODES[Math.max(0, Math.min(2, target))];
                                if (wasMoved)
                                    suppressUntil = Date.now() + 100;
                                if (next !== mode)
                                    setMode(next);
                                else
                                    applySlider(MODES.indexOf(mode), true);
                            }
                            ;
                            segBox.addEventListener('pointerup', finishDrag);
                            segBox.addEventListener('pointercancel', finishDrag);

                            if (searchInput) {
                                searchInput.addEventListener('input', () => {
                                    if (mode === 'example')
                                        renderExamples();
                                    else
                                        renderList();
                                }
                                );
                                if (typeof window.makeRubbable === 'function') {
                                    try {
                                        makeRubbable(searchInput, {
                                            maxTranslate: 3,
                                            maxStretch: 0.06,
                                            maxSquash: 0.02,
                                            glowSize: 140,
                                            releaseSelfFilter: 'input'
                                        });
                                    } catch (e) {}
                                }
                            }

                            if (searchToggle)
                                searchToggle.addEventListener('click', () => {
                                    if (!segRow)
                                        return;
                                    segRow.classList.add('search-open');
                                    if (searchInput)
                                        searchInput.focus();
                                }
                                );
                            if (searchClose)
                                searchClose.addEventListener('click', collapseSearch);

                            window._fpCloudRetry = () => {
                                if (mode === 'mine' || mode === 'community')
                                    setMode(mode);
                            }
                            ;
                            window._fpCloudSelect = async (serial) => {
                                await window.archInstance?.openCloudArchive(serial);
                            }
                            ;
                            window._fpCloudCopySerial = async (serial) => {
                                try {
                                    await navigator.clipboard.writeText(serial);
                                    tip('流水号已复制', false);
                                } catch (e) {
                                    tip('复制失败，请手动复制：' + serial, true);
                                }
                            }
                            ;
                            window._fpCloudCopyLink = async (serial) => {
                                const url = archShareBase() + '?cloud=' + serial;
                                try {
                                    await navigator.clipboard.writeText(url);
                                    tip('链接已复制', false);
                                } catch (e) {
                                    tip('复制失败，请手动复制：' + url, true);
                                }
                            }
                            ;
                            window._fpCloudRename = async serial => {
                                const file=myFiles.find(f=>f.serial===serial);if(!file)return;
                                try {
                                    const result=await window.ArchPartitions.edit(file,params=>acctPost('rename',{serial,...params}),{detailsOnly:true});
                                    if(result){tip('名称与备注已更新',false);await refreshMyList();renderList();}
                                }catch(e){tip(e.message || '编辑失败，请重试',true);}
                            };
                            window._fpCloudDelete = async (serial) => {
                                if (!await window.confirmCloudArchiveDeletion(serial))
                                    return;
                                try {
                                    const d = await acctPost('delete', {
                                        serial
                                    });
                                    if (d && d.success) {
                                        tip('已删除存档 ' + serial, false);
                                        await refreshMyList();
                                        renderList();
                                    } else
                                        tip('删除失败：' + ((d && d.error) || '未知错误'), true);
                                } catch (e) {
                                    tip('网络错误', true);
                                }
                            }
                            ;
                            window._fpCloudTogglePrivate = async serial => {
                                const file=myFiles.find(f=>f.serial===serial);
                                if(file && !file.private && file.contest_partition_id && !await fpConfirm('设为私密访问会同时移出赛事分区，是否继续？')) return;
                                try {
                                    const data=await acctPost('toggle_private',{serial});
                                    if(!data.success) throw new Error(data.error || '操作失败');
                                    tip(data.private?'已设为私密访问':'已设为公开访问',false);
                                    await refreshMyList(); renderList();
                                } catch(e) {tip(e.message || '网络错误',true);}
                            };
                        }

                        function onShow() {
                            init();
                            if (!inited)
                                return;

                            setMode('example');
                            collapseSearch();
                            refreshPartitions();
                            refreshExamples();
                        }

                        function onAuthChange() {
                            init();
                            if (!inited || mode === null)
                                return;
                            if (mode === 'mine' && !loggedIn())
                                setMode('example');
                            else
                                syncModeUI();
                        }

                        return {
                            onShow,
                            onAuthChange
                        };
                    }
                    )();

                    let acctConnState = 'ok';

                    /* [14.05] 账户组件与通知状态
                     * 渲染账户信息、连接状态、通知角标和退出登录流程。
                     */
                    function renderWidget() {
                        const box = document.getElementById('arch-account-widget');
                        if (box) {
                            if (user) {

                                const tier = (BDFZ_MODE && (user.tier === 'vip' || user.tier === 'svip')) ? user.tier : 'normal';
                                const tierText = BDFZ_MODE ? (tier === 'svip' ? 'SVIP' : (tier === 'vip' ? 'VIP' : '普通用户')) : '';
                                const avatarCls = 'arch-avatar' + (tier !== 'normal' ? ' arch-avatar-tier-' + tier : '');
                                box.innerHTML = '<div class="' + avatarCls + '" title="' + esc(user.username).replace(/"/g, '&quot;') + '">' + esc(firstChar(user.username)) + '</div>' + '<div class="arch-user-col"><span class="arch-username">' + esc(user.username) + '</span>' + (tierText ? '<span class="arch-tier-label tier-' + tier + '">' + tierText + '</span>' : '') + '</div>' + '<button type="button" class="arch-pass-btn" id="arch-notice-btn"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjQwLDE2MS43Mjc0NWMxLjE3MTYxLC0wLjAwMzI1IDIuMzM4MSwwLjE1NDU4IDMuNDY2NzIsMC40NjkwM2MxLjA5MTg4LDAuMzAzNSAyLjE0MDQzLDAuNzQ1NTMgMy4xMjAwNSwxLjMxNTMxYzEuOTM1MywxLjEzMzIgMy41NDY4OCwyLjc0NDc4IDQuNjgwMDksNC42ODAwOGMwLjU2OTc4LDAuOTc5NjMgMS4wMTE4MSwyLjAyODE4IDEuMzE1MzEsMy4xMjAwNmMwLjMxNDQ1LDEuMTI4NjMgMC40NzIyOCwyLjI5NTExIDAuNDY5MDMsMy40NjY3MnY5LjYwNDg3bDMuMzg1MTYsNC40ODU4M2MwLjE2MTkyLDAuMjI5NjMgMC4yOTIyNCwwLjQ3OTk3IDAuMzg3NDUsMC43NDQzM2MwLjA5MzczLDAuMjU4MjUgMC4xNDIwMiwwLjUzMDc4IDAuMTQyNzUsMC44MDU1MWMwLjAwNDczLDAuNjk5MTMgLTAuMjcwOSwxLjM3MDk5IC0wLjc2NTI3LDEuODY1MzZjLTAuNDk0MzcsMC40OTQzNyAtMS4xNjYyMywwLjc3IC0xLjg2NTM2LDAuNzY1MjdoLTcuOTMyNjljLTAuMzA5OTMsMS40NzI2MSAtMS4xMTE4MSwyLjc5NTkxIC0yLjI3Mzc2LDMuNzUyMjJjLTIuNDAzODYsMS45NjA3NCAtNS44NTUxLDEuOTYwNzQgLTguMjU4OTcsMGMtMS4xNjE5NSwtMC45NTYzMSAtMS45NjM4MywtMi4yNzk2MSAtMi4yNzM3NiwtMy43NTIyMmgtNy45MzI2OWMtMC42OTkxMywwLjAwNDczIC0xLjM3MDk5LC0wLjI3MDkgLTEuODY1MzYsLTAuNzY1MjdjLTAuNDk0MzcsLTAuNDk0MzcgLTAuNzcsLTEuMTY2MjMgLTAuNzY1MjcsLTEuODY1MzZjMC4wMDA0OCwtMC4yNzQ3NSAwLjA0ODc4LC0wLjU0NzMzIDAuMTQyNzUsLTAuODA1NTFjMC4wOTUsLTAuMjY0NDQgMC4yMjUzNCwtMC41MTQ4MiAwLjM4NzQ1LC0wLjc0NDMzbDMuMzg1MTYsLTQuNDg1ODN2LTkuNjA0ODdjLTAuMDAzNSwtMS4xNzE2MiAwLjE1NDMzLC0yLjMzODE1IDAuNDY5MDMsLTMuNDY2NzJjMC4zMDMwNSwtMS4wOTIwNCAwLjc0NTExLC0yLjE0MDY0IDEuMzE1MzEsLTMuMTIwMDZjMS4xMzMyMSwtMS45MzUyOSAyLjc0NDc5LC0zLjU0Njg2IDQuNjgwMDksLTQuNjgwMDZjMC45Nzk1NCwtMC41Njk5NiAyLjAyODEsLTEuMDEyIDMuMTIwMDUsLTEuMzE1MzFjMS4xMjg2MSwtMC4zMTQ1MiAyLjI5NTExLC0wLjQ3MjM1IDMuNDY2NzIsLTAuNDY5MDV6TTI0MCwxNjQuMzM3NjljLTEuMzk3NTYsLTAuMDA4NjIgLTIuNzgyMDksMC4yNjg5OCAtNC4wNjgzLDAuODE1N2MtMi41MDgyNSwxLjA1MzU5IC00LjUwMzM3LDMuMDQ4NyAtNS41NTY5Niw1LjU1Njk1Yy0wLjU0Njg3LDEuMjg2MTcgLTAuODI0NDcsMi42NzA3MyAtMC44MTU3LDQuMDY4MzF2OS44MjkxOGMtMC4wMDEyNywwLjIxMTM4IC0wLjAzNTY5LDAuNDIxMjUgLTAuMTAxOTcsMC42MjE5N2MtMC4wNjMzNSwwLjIwMTUgLTAuMTU5ODMsMC4zOTEwMiAtMC4yODU0OSwwLjU2MDc5bC0zLjUwNzUyLDQuNjQ4OThoMjguNjcxODZsLTMuNTA3NTIsLTQuNjQ4OThjLTAuMTI1ODYsLTAuMTY5NjYgLTAuMjIyMzUsLTAuMzU5MjEgLTAuMjg1NDksLTAuNTYwNzljLTAuMDY2NTMsLTAuMjAwNjYgLTAuMTAwOTQsLTAuNDEwNTcgLTAuMTAxOTcsLTAuNjIxOTd2LTkuODI5MThjMC4wMDg1MiwtMS4zOTc1NSAtMC4yNjkwNywtMi43ODIwNyAtMC44MTU3LC00LjA2ODMxYy0xLjA1MzU5LC0yLjUwODI1IC0zLjA0ODcxLC00LjUwMzM2IC01LjU1Njk2LC01LjU1Njk1Yy0xLjI4NjI0LC0wLjU0NjYzIC0yLjY3MDc1LC0wLjgyNDIyIC00LjA2ODMsLTAuODE1N3pNMjM2LjMwODk1LDE5My4wNDk4MmMwLjEzMDQ5LDAuMzg1NyAwLjMyMzM4LDAuNzQ3MzcgMC41NzEsMS4wNzA2MWMwLjI0MTc2LDAuMzE3MzEgMC41MzA1OSwwLjU5NTgxIDAuODU2NDgsMC44MjU4OGMwLjMyNjcyLDAuMjMyMDEgMC42ODgwNSwwLjQxMDk1IDEuMDcwNjEsMC41MzAyYzAuNzc2NDgsMC4yNDQ3IDEuNjA5NDQsMC4yNDQ3IDIuMzg1OTMsMGMwLjM4MjU2LC0wLjExOTI2IDAuNzQzODksLTAuMjk4MTkgMS4wNzA2MSwtMC41MzAyYzAuMzI1ODksLTAuMjMwMDcgMC42MTQ3MiwtMC41MDg1NyAwLjg1NjQ4LC0wLjgyNTg4YzAuMjQ3NDMsLTAuMzIzMzYgMC40NDAzMSwtMC42ODQ5OSAwLjU3MSwtMS4wNzA2MXoiIGZpbGw9IiM1OGE2ZmYiIHN0cm9rZT0iIzU4YTZmZiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwNC0tPg==" alt="">通知中心<span class="notice-badge"></span></button>' + '<button type="button" class="arch-pass-btn" id="arch-settings-btn"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjI5Ljg0Mzc1LDE5Ny40OTk5OWMtMC45NjU5NywwLjAwMjkzIC0xLjkyMTQ2LC0wLjIwMDE1IC0yLjgwMjc0LC0wLjU5NTdjLTEuNzYzMzUsLTAuNzczNzggLTMuMTcxNTQsLTIuMTgxOTYgLTMuOTQ1MzEsLTMuOTQ1MzJjLTAuMzk1MiwtMC44ODEzOSAtMC41OTgyNiwtMS44MzY4IC0wLjU5NTcsLTIuODAyNzN2LTIwLjMxMjVjLTAuMDAyMzYsLTAuOTY1OTEgMC4yMDA3LC0xLjkyMTI4IDAuNTk1NywtMi44MDI3M2MwLjc3Mzc3LC0xLjc2MzM2IDIuMTgxOTYsLTMuMTcxNTQgMy45NDUzMSwtMy45NDUzMmMwLjg4MTU3LC0wLjM5NDY0IDEuODM2ODcsLTAuNTk3NjggMi44MDI3NCwtMC41OTU3aDIwLjMxMjVjMC45NjU4NywtMC4wMDE5OCAxLjkyMTE2LDAuMjAxMDYgMi44MDI3MywwLjU5NTdjMS43NjMzNSwwLjc3Mzc4IDMuMTcxNTQsMi4xODE5NyAzLjk0NTMyLDMuOTQ1MzJjMC4zOTUsMC44ODE0NSAwLjU5ODA2LDEuODM2ODIgMC41OTU3LDIuODAyNzN2MjAuMzEyNWMwLjAwMjU2LDAuOTY1OTMgLTAuMjAwNSwxLjkyMTM0IC0wLjU5NTcsMi44MDI3M2MtMC43NzM3OCwxLjc2MzM1IC0yLjE4MTk3LDMuMTcxNTQgLTMuOTQ1MzIsMy45NDUzMmMtMC44ODEyNywwLjM5NTU1IC0xLjgzNjc2LDAuNTk4NjMgLTIuODAyNzMsMC41OTU3ek0yNTAuMDk3NjUsMTk0Ljk5OTk5YzAuNjQzMjgsMC4wMDE5OSAxLjI3OTQ1LC0wLjEzNDU3IDEuODY1MjQsLTAuNDAwMzljMS4xNzQyOSwtMC41MjMyNSAyLjExMzQ3LC0xLjQ2MjQzIDIuNjM2NzIsLTIuNjM2NzJjMC4yNjU1NiwtMC41ODU4OCAwLjQwMjExLC0xLjIyMTk4IDAuNDAwMzksLTEuODY1MjN2LTIwLjE5NTMyYzAuMDAxMzEsLTAuNjQzMjEgLTAuMTM1MjIsLTEuMjc5MjMgLTAuNDAwMzksLTEuODY1MjNjLTAuNTIzMjUsLTEuMTc0MjkgLTEuNDYyNDMsLTIuMTEzNDcgLTIuNjM2NzIsLTIuNjM2NzJjLTAuNTg2MDksLTAuMjY0OTEgLTEuMjIyMDYsLTAuNDAxNDMgLTEuODY1MjQsLTAuNDAwMzloLTIwLjE5NTMxYy0wLjY0MzE4LC0wLjAwMTA0IC0xLjI3OTE0LDAuMTM1NDggLTEuODY1MjMsMC40MDAzOWMtMS4xNzQyOSwwLjUyMzI1IC0yLjExMzQ3LDEuNDYyNDMgLTIuNjM2NzIsMi42MzY3MmMtMC4yNjUxNywwLjU4NiAtMC40MDE3LDEuMjIyMDIgLTAuNDAwMzksMS44NjUyM3YyMC4xOTUzMmMtMC4wMDE3MiwwLjY0MzI1IDAuMTM0ODMsMS4yNzkzNSAwLjQwMDM5LDEuODY1MjNjMC41MjMyNSwxLjE3NDI5IDEuNDYyNDMsMi4xMTM0NyAyLjYzNjcyLDIuNjM2NzJjMC41ODU3OSwwLjI2NTgyIDEuMjIxOTUsMC40MDIzOCAxLjg2NTIzLDAuNDAwMzl6TTIzMC45NzY1NiwxODUuNzYxNzFjLTAuMDA0NzgsLTAuNDU1MjEgMC4wODE1NSwtMC45MDY3OCAwLjI1MzkxLC0xLjMyODEzYzAuMTU5MzEsLTAuMzg4MDggMC4zOTUxMiwtMC43NDAxMyAwLjY5MzM2LC0xLjAzNTE1YzAuMjk5NjQsLTAuMjg5OTcgMC42NTUxNiwtMC41MTU5MSAxLjA0NDkyLC0wLjY2NDA2YzAuNDI0MywtMC4xNTk5NyAwLjg3NDcsLTAuMjM5NDUgMS4zMjgxMiwtMC4yMzQzOGgxMS40MDYyNWMwLjQ1MzQzLC0wLjAwNTA3IDAuOTAzODMsMC4wNzQ0MSAxLjMyODEzLDAuMjM0MzhjMC4zODk3NiwwLjE0ODE1IDAuNzQ1MjgsMC4zNzQwOSAxLjA0NDkyLDAuNjY0MDZjMC4yOTgyNCwwLjI5NTAzIDAuNTM0MDQsMC42NDcwNyAwLjY5MzM2LDEuMDM1MTVjMC4xNzIzNiwwLjQyMTM1IDAuMjU4NjksMC44NzI5MiAwLjI1MzkxLDEuMzI4MTNjMC4wNDExNiwxLjEyNjg4IC0wLjIzMjc2LDIuMjQyOSAtMC43OTEsMy4yMjI2NmMtMC41MTU1NiwwLjg0ODMgLTEuMjI5MzYsMS41NTg3NSAtMi4wODAwOCwyLjA3MDMxYy0wLjg5NTQ0LDAuNTM1NDIgLTEuODc2NjcsMC45MTIwNiAtMi45MDAzOSwxLjExMzI4Yy0yLjE0NTM3LDAuNDQyNzEgLTQuMzU4NTQsMC40NDI3MSAtNi41MDM5MSwwYy0xLjAyMzcxLC0wLjIwMTIzIC0yLjAwNDk1LC0wLjU3Nzg2IC0yLjkwMDM5LC0xLjExMzI4Yy0wLjg1MDcxLC0wLjUxMTU2IC0xLjU2NDUxLC0xLjIyMjAxIC0yLjA4MDA3LC0yLjA3MDMxYy0wLjU1ODI1LC0wLjk3OTc1IC0wLjgzMjIsLTIuMDk1NzggLTAuNzkxMDQsLTMuMjIyNjZ6TTI0Ni41MjM0NCwxODUuNjY0MDVjMC4wMjU0OSwtMC4yMDc5IC0wLjA2OTEyLC0wLjQxMjI3IC0wLjI0NDE0LC0wLjUyNzM0Yy0wLjE3NzIzLC0wLjA5NDAzIC0wLjM3NTYsLTAuMTQxMSAtMC41NzYxOCwtMC4xMzY3MmgtMTEuNDA2MmMtMC4yMDA1OCwtMC4wMDQzOCAtMC4zOTg5NCwwLjA0MjY5IC0wLjU3NjE3LDAuMTM2NzJjLTAuMTc1MDIsMC4xMTUwNyAtMC4yNjk2MywwLjMxOTQ0IC0wLjI0NDE0LDAuNTI3MzRjLTAuMDM3NzksMC43OTA1IDAuMTc0MDMsMS41NzI4NyAwLjYwNTQ3LDIuMjM2MzNjMC4zOTg4OSwwLjU2MjY1IDAuOTMyODMsMS4wMTYgMS41NTI3MywxLjMxODM2YzAuNjYxMDEsMC4zMjE2OCAxLjM3MDI5LDAuNTMyODEgMi4wOTk2MSwwLjYyNWMxLjUwMzIzLDAuMjA4MzMgMy4wMjgwMiwwLjIwODMzIDQuNTMxMjUsMGMwLjcyOTMyLC0wLjA5MjE5IDEuNDM4NiwtMC4zMDMzMiAyLjA5OTYxLC0wLjYyNWMwLjYxOTksLTAuMzAyMzYgMS4xNTM4NCwtMC43NTU3MSAxLjU1Mjc0LC0xLjMxODM2YzAuNDMxNDIsLTAuNjYzNDcgMC42NDMyMiwtMS40NDU4MyAwLjYwNTQyLC0yLjIzNjMzek0yMzUsMTc0LjkwMjMzYy0wLjAwNDAzLC0wLjY1NzEgMC4xMzU5NywtMS4zMDcxMSAwLjQxMDE1LC0xLjkwNDI5YzAuMjY1NDgsLTAuNTgwNzMgMC42MzYzMywtMS4xMDcyMSAxLjA5Mzc1LC0xLjU1Mjc0YzAuNDYyMDIsLTAuNDQ1NDcgMS4wMDE0NiwtMC44MDI4OSAxLjU5MTgsLTEuMDU0NjljMS4yMjYzLC0wLjUyNDIgMi42MTQyOCwtMC41MjA2NyAzLjgzNzg5LDAuMDA5NzdjMS4yMDAyMiwwLjUxMDEzIDIuMTU1ODcsMS40NjU3OCAyLjY2NiwyLjY2NmMwLjUzMzg3LDEuMjM3MiAwLjUzMzg3LDIuNjM5OCAwLDMuODc3Yy0wLjI1NjEyLDAuNTg5OCAtMC42MjA0OCwxLjEyNjM5IC0xLjA3NDIyLDEuNTgyYy0wLjQ1NzcxLDAuNDU1NzMgLTAuOTk3OTEsMC44MjAyOCAtMS41OTE4LDEuMDc0MjJjLTAuNjA5NiwwLjI2NjcgLTEuMjY4MjEsMC40MDMwNyAtMS45MzM1OSwwLjQwMDM5Yy0wLjY3ODI2LDAuMDA1MzcgLTEuMzUwMTYsLTAuMTMxMDEgLTEuOTcyNjYsLTAuNDAwMzljLTAuNTk3NTksLTAuMjU1OTQgLTEuMTM4NTksLTAuNjI3NjggLTEuNTkxOCwtMS4wOTM3NWMtMC40NTMwNCwtMC40NjcxMSAtMC44MTEyMSwtMS4wMTc2NCAtMS4wNTQ2OCwtMS42MjEwOWMtMC4yNTYxMywtMC42MjkzMiAtMC4zODU1NSwtMS4zMDMgLTAuMzgwODQsLTEuOTgyNDN6TTI0Mi41LDE3NC45OTk5OWMwLjAwMDk5LC0wLjMzMjE2IC0wLjA2NTQ1LC0wLjY2MTA3IC0wLjE5NTMxLC0wLjk2NjhjLTAuMjUyODYsLTAuNjA0NDIgLTAuNzMzNDcsLTEuMDg1MDMgLTEuMzM3ODksLTEuMzM3ODljLTAuNjIxNjEsLTAuMjYwNDIgLTEuMzIxNzUsLTAuMjYwNDIgLTEuOTQzMzYsMGMtMC41OTU4LDAuMjU3MjYgLTEuMDcwODcsMC43MzIzMyAtMS4zMjgxMywxLjMyODEzYy0wLjEzMTc1LDAuMzA4NTcgLTAuMTk4MjUsMC42NDEwNSAtMC4xOTUzMSwwLjk3NjU2Yy0wLjAwMjU0LDAuMzM4NjMgMC4wNjM5MSwwLjY3NDIzIDAuMTk1MzEsMC45ODYzM2MwLjI0NjEsMC41OTc2NiAwLjcyMDcsMS4wNzIyNiAxLjMxODM2LDEuMzE4MzZjMC4zMTE5OSwwLjEzMTc3IDAuNjQ3NjcsMC4xOTgyNCAwLjk4NjMzLDAuMTk1MzFjMC4zMzU1NiwwLjAwMzUyIDAuNjY4MTcsLTAuMDYzIDAuOTc2NTYsLTAuMTk1MzFjMC41OTU4LC0wLjI1NzI2IDEuMDcwODcsLTAuNzMyMzMgMS4zMjgxMywtMS4zMjgxM2MwLjEzMTk0LC0wLjMwODUxIDAuMTk4NDUsLTAuNjQxMDQgMC4xOTUzMSwtMC45NzY1NnoiIGZpbGw9IiM1OGE2ZmYiIHN0cm9rZT0iIzU4YTZmZiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMjAyLS0+" alt="">账户设置</button>' + '<button type="button" class="arch-logout-btn" id="arch-logout-btn"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjIxLjI0OTk4LDE5My41NzM4OXYtMjcuMTQ4Yy0wLjAwNTU2LC0wLjI5NzA2IDAuMDk4NzgsLTAuNTg1NzEgMC4yOTMsLTAuODEwNTVjMC4xOTQ4NSwtMC4yMjczOSAwLjQ2NTQyLC0wLjM3NjU1IDAuNzYxNzIsLTAuNDE5OTJsMTcuNSwtMi42NzU3OGMwLjA3MDYzLC0wLjAxNDcxIDAuMTQyNzIsLTAuMDIxMjcgMC4yMTQ4NCwtMC4wMTk1M2MwLjMzMDc0LC0wLjAwODUgMC42NDk3OCwwLjEyMjY2IDAuODc4OTEsMC4zNjEzM2MwLjIzMjU4LDAuMjM2NDcgMC4zNTk0MiwwLjU1NzA4IDAuMzUxNTYsMC44ODg2N3YxMy43NWgxMi45Mjk2OWwtMi41LC0yLjE4NzVjLTAuMjc4OTIsLTAuMjMwNDUgLTAuNDM3MTksLTAuNTc1NzcgLTAuNDI5NjksLTAuOTM3NWMwLjAwOTM1LC0wLjY4NjQ1IDAuNTYzNTUsLTEuMjQwNjUgMS4yNSwtMS4yNWMwLjMwODYxLC0wLjAwMTI3IDAuNjA3MTMsMC4xMDk4MSAwLjgzOTg0LDAuMzEyNWw0Ljk4MDQ3LDQuMzc1YzAuMjc0MTQsMC4yMzQwOSAwLjQzMTMxLDAuNTc3MDEgMC40Mjk2OSwwLjkzNzVjMC4wMDcyOSwwLjM2MTY5IC0wLjE1MDk0LDAuNzA2OTEgLTAuNDI5NjksMC45Mzc1bC00Ljk4MDQ3LDQuMzc1Yy0wLjIzMjYsMC4yMDI4OSAtMC41MzExOSwwLjMxMzk5IC0wLjgzOTg0LDAuMzEyNWMtMC42ODY0NCwtMC4wMDkzNiAtMS4yNDA2NCwtMC41NjM1NiAtMS4yNSwtMS4yNWMtMC4wMDE4NCwtMC4zNjA1MyAwLjE1NTM3LC0wLjcwMzU0IDAuNDI5NjksLTAuOTM3NWwyLjUsLTIuMTg3NWgtMTIuOTI5NzJ2MTYuMjQ5NTZjMC4wMDUwOSwwLjMyNjM0IC0wLjExNzU3LDAuNjQxNzUgLTAuMzQxOCwwLjg3ODkxYy0wLjIyMTQzLDAuMjQ0OTYgLTAuNTM5MDcsMC4zODA1OCAtMC44NjkxNCwwLjM3MTA5Yy0wLjA3ODYyLDAuMDAyNzMgLTAuMTU3MjksLTAuMDAzODMgLTAuMjM0MzcsLTAuMDE5NTNsLTE3LjUsLTIuNjc1NzhjLTAuMjk2NjQsLTAuMDQyMzQgLTAuNTY3NTYsLTAuMTkxNjkgLTAuNzYxNzIsLTAuNDE5OTJjLTAuMTk0NDMsLTAuMjI0NzIgLTAuMjk4NzksLTAuNTEzNDUgLTAuMjkyOTcsLTAuODEwNTV6TTIyMy43NDk5OCwxOTIuNDk5NjdsMTUsMi4zMDQ2OXYtMjkuNTg5MzZsLTE1LDIuMjg1MTZ6TTIzMy4xMjQ5OCwxODEuMjUwMTZjMC4wMDM3MiwtMC44OTAwNSAwLjYzNTE2LC0xLjY1Mzc0IDEuNTA4NjYsLTEuODI0NjRjMC44NzM1LC0wLjE3MDkgMS43NDYxOSwwLjI5ODUxIDIuMDg1MDgsMS4xMjE1MmMwLjMzODg5LDAuODIzMDIgMC4wNDk3NSwxLjc3MDgzIC0wLjY5MDgzLDIuMjY0NTRjLTAuNzQwNTgsMC40OTM3MSAtMS43MjY2OCwwLjM5NjA3IC0yLjM1NjA1LC0wLjIzMzNjLTAuMzU3ODIsLTAuMzQ4MjIgLTAuNTU1NzQsLTAuODI4ODkgLTAuNTQ2ODcsLTEuMzI4MTF6TTI0My43NDk5OCwxNzUuMDAwMTZ2LTEwaDEuMjVjMC42ODY0NSwwLjAwOTM1IDEuMjQwNjUsMC41NjM1NSAxLjI1LDEuMjV2OC43NXpNMjQzLjc0OTk4LDE5NC45OTk2N3YtMTIuNDk5NWgyLjV2MTEuMjQ5NWMtMC4wMDkzNSwwLjY4NjQ1IC0wLjU2MzU1LDEuMjQwNjUgLTEuMjUsMS4yNXoiIGZpbGw9IiNmODUxNDkiIHN0cm9rZT0iI2Y4NTE0OSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMzQ0LS0+" alt="">退出登录</button>';
                                const lb = document.getElementById('arch-logout-btn');
                                if (lb)
                                    lb.addEventListener('click', logout);
                                const sb = document.getElementById('arch-settings-btn');
                                if (sb)
                                    sb.addEventListener('click', openAccountSettings);
                                const nb = document.getElementById('arch-notice-btn');
                                if (nb)
                                    nb.addEventListener('click', openNoticeCenter);

                                if (acctConnState === 'failed') {
                                    box.innerHTML = '<button type="button" class="arch-pass-btn" id="arch-acct-retry-btn">重新连接</button>';
                                    const arb2 = document.getElementById('arch-acct-retry-btn');
                                    if (arb2)
                                        arb2.addEventListener('click', function() {
                                            acctConnState = 'ok';
                                            fetchAccountInfo();
                                        });
                                }
                            } else {
                                box.innerHTML = '<button type="button" class="arch-pass-btn" id="arch-notice-btn-logout"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjQwLDE2MS43Mjc0NWMxLjE3MTYxLC0wLjAwMzI1IDIuMzM4MSwwLjE1NDU4IDMuNDY2NzIsMC40NjkwM2MxLjA5MTg4LDAuMzAzNSAyLjE0MDQzLDAuNzQ1NTMgMy4xMjAwNSwxLjMxNTMxYzEuOTM1MywxLjEzMzIgMy41NDY4OCwyLjc0NDc4IDQuNjgwMDksNC42ODAwOGMwLjU2OTc4LDAuOTc5NjMgMS4wMTE4MSwyLjAyODE4IDEuMzE1MzEsMy4xMjAwNmMwLjMxNDQ1LDEuMTI4NjMgMC40NzIyOCwyLjI5NTExIDAuNDY5MDMsMy40NjY3MnY5LjYwNDg3bDMuMzg1MTYsNC40ODU4M2MwLjE2MTkyLDAuMjI5NjMgMC4yOTIyNCwwLjQ3OTk3IDAuMzg3NDUsMC43NDQzM2MwLjA5MzczLDAuMjU4MjUgMC4xNDIwMiwwLjUzMDc4IDAuMTQyNzUsMC44MDU1MWMwLjAwNDczLDAuNjk5MTMgLTAuMjcwOSwxLjM3MDk5IC0wLjc2NTI3LDEuODY1MzZjLTAuNDk0MzcsMC40OTQzNyAtMS4xNjYyMywwLjc3IC0xLjg2NTM2LDAuNzY1MjdoLTcuOTMyNjljLTAuMzA5OTMsMS40NzI2MSAtMS4xMTE4MSwyLjc5NTkxIC0yLjI3Mzc2LDMuNzUyMjJjLTIuNDAzODYsMS45NjA3NCAtNS44NTUxLDEuOTYwNzQgLTguMjU4OTcsMGMtMS4xNjE5NSwtMC45NTYzMSAtMS45NjM4MywtMi4yNzk2MSAtMi4yNzM3NiwtMy43NTIyMmgtNy45MzI2OWMtMC42OTkxMywwLjAwNDczIC0xLjM3MDk5LC0wLjI3MDkgLTEuODY1MzYsLTAuNzY1MjdjLTAuNDk0MzcsLTAuNDk0MzcgLTAuNzcsLTEuMTY2MjMgLTAuNzY1MjcsLTEuODY1MzZjMC4wMDA0OCwtMC4yNzQ3NSAwLjA0ODc4LC0wLjU0NzMzIDAuMTQyNzUsLTAuODA1NTFjMC4wOTUsLTAuMjY0NDQgMC4yMjUzNCwtMC41MTQ4MiAwLjM4NzQ1LC0wLjc0NDMzbDMuMzg1MTYsLTQuNDg1ODN2LTkuNjA0ODdjLTAuMDAzNSwtMS4xNzE2MiAwLjE1NDMzLC0yLjMzODE1IDAuNDY5MDMsLTMuNDY2NzJjMC4zMDMwNSwtMS4wOTIwNCAwLjc0NTExLC0yLjE0MDY0IDEuMzE1MzEsLTMuMTIwMDZjMS4xMzMyMSwtMS45MzUyOSAyLjc0NDc5LC0zLjU0Njg2IDQuNjgwMDksLTQuNjgwMDZjMC45Nzk1NCwtMC41Njk5NiAyLjAyODEsLTEuMDEyIDMuMTIwMDUsLTEuMzE1MzFjMS4xMjg2MSwtMC4zMTQ1MiAyLjI5NTExLC0wLjQ3MjM1IDMuNDY2NzIsLTAuNDY5MDV6TTI0MCwxNjQuMzM3NjljLTEuMzk3NTYsLTAuMDA4NjIgLTIuNzgyMDksMC4yNjg5OCAtNC4wNjgzLDAuODE1N2MtMi41MDgyNSwxLjA1MzU5IC00LjUwMzM3LDMuMDQ4NyAtNS41NTY5Niw1LjU1Njk1Yy0wLjU0Njg3LDEuMjg2MTcgLTAuODI0NDcsMi42NzA3MyAtMC44MTU3LDQuMDY4MzF2OS44MjkxOGMtMC4wMDEyNywwLjIxMTM4IC0wLjAzNTY5LDAuNDIxMjUgLTAuMTAxOTcsMC42MjE5N2MtMC4wNjMzNSwwLjIwMTUgLTAuMTU5ODMsMC4zOTEwMiAtMC4yODU0OSwwLjU2MDc5bC0zLjUwNzUyLDQuNjQ4OThoMjguNjcxODZsLTMuNTA3NTIsLTQuNjQ4OThjLTAuMTI1ODYsLTAuMTY5NjYgLTAuMjIyMzUsLTAuMzU5MjEgLTAuMjg1NDksLTAuNTYwNzljLTAuMDY2NTMsLTAuMjAwNjYgLTAuMTAwOTQsLTAuNDEwNTcgLTAuMTAxOTcsLTAuNjIxOTd2LTkuODI5MThjMC4wMDg1MiwtMS4zOTc1NSAtMC4yNjkwNywtMi43ODIwNyAtMC44MTU3LC00LjA2ODMxYy0xLjA1MzU5LC0yLjUwODI1IC0zLjA0ODcxLC00LjUwMzM2IC01LjU1Njk2LC01LjU1Njk1Yy0xLjI4NjI0LC0wLjU0NjYzIC0yLjY3MDc1LC0wLjgyNDIyIC00LjA2ODMsLTAuODE1N3pNMjM2LjMwODk1LDE5My4wNDk4MmMwLjEzMDQ5LDAuMzg1NyAwLjMyMzM4LDAuNzQ3MzcgMC41NzEsMS4wNzA2MWMwLjI0MTc2LDAuMzE3MzEgMC41MzA1OSwwLjU5NTgxIDAuODU2NDgsMC44MjU4OGMwLjMyNjcyLDAuMjMyMDEgMC42ODgwNSwwLjQxMDk1IDEuMDcwNjEsMC41MzAyYzAuNzc2NDgsMC4yNDQ3IDEuNjA5NDQsMC4yNDQ3IDIuMzg1OTMsMGMwLjM4MjU2LC0wLjExOTI2IDAuNzQzODksLTAuMjk4MTkgMS4wNzA2MSwtMC41MzAyYzAuMzI1ODksLTAuMjMwMDcgMC42MTQ3MiwtMC41MDg1NyAwLjg1NjQ4LC0wLjgyNTg4YzAuMjQ3NDMsLTAuMzIzMzYgMC40NDAzMSwtMC42ODQ5OSAwLjU3MSwtMS4wNzA2MXoiIGZpbGw9IiM1OGE2ZmYiIHN0cm9rZT0iIzU4YTZmZiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwNC0tPg==" alt="">通知中心<span class="notice-badge"></span></button>' + '<button type="button" class="arch-login-btn" id="arch-login-btn">登录ArchCloud</button>';
                                const lg = document.getElementById('arch-login-btn');
                                if (lg)
                                    lg.addEventListener('click', function() {
                                        openAuthModal('auth');
                                    });
                                const nb = document.getElementById('arch-notice-btn-logout');
                                if (nb)
                                    nb.addEventListener('click', openNoticeCenter);
                            }

                            if (typeof window.makeRubbable === 'function')
                                ['arch-notice-btn', 'arch-settings-btn', 'arch-logout-btn', 'arch-notice-btn-logout', 'arch-login-btn', 'arch-acct-retry-btn'].forEach(id => {
                                    const el = document.getElementById(id);
                                    if (el)
                                        window.makeRubbable(el, {
                                            maxTranslate: 4,
                                            maxStretch: 0.08,
                                            maxSquash: 0.03,
                                            glowSize: 180,
                                            releaseSelf: true
                                        });
                                }
                                );
                        }

                        const cta = document.getElementById('about-login-cta');
                        if (cta) {
                            if (user) {
                                cta.style.display = 'none';
                            } else {
                                cta.style.display = '';
                                const link = document.getElementById('about-login-link');
                                if (link) {
                                    link.href = loginUrl();
                                    if (!link.dataset.archAuthBound) {
                                        link.dataset.archAuthBound = '1';
                                        link.addEventListener('click', function(e) {
                                            if (window.ArchAccount && ArchAccount.openAuthModal) {
                                                e.preventDefault();
                                                ArchAccount.openAuthModal('auth');
                                            }
                                        });
                                    }
                                }
                            }
                        }

                        const mb = document.getElementById('about-membership');
                        if (mb) {
                            if (user) {
                                mb.style.display = 'flex';
                                const lbl = document.getElementById('about-streak-label');
                                const fill = document.getElementById('about-streak-fill');
                                const track = fill ? fill.parentElement : null;
                                const retryBtn = document.getElementById('about-acct-retry-btn');
                                if (acctConnState === 'retrying') {
                                    if (lbl)
                                        lbl.textContent = '网络不稳定，正在重新连接……';
                                    if (track)
                                        track.style.display = 'none';
                                    if (retryBtn)
                                        retryBtn.style.display = 'none';
                                } else if (acctConnState === 'failed') {
                                    if (lbl)
                                        lbl.textContent = '连接失败';
                                    if (track)
                                        track.style.display = 'none';
                                    if (retryBtn)
                                        retryBtn.style.display = '';
                                } else {
                                    const streak = (typeof user.streak_days === 'number' && user.streak_days > 0) ? user.streak_days : 0;
                                    if (lbl)
                                        lbl.textContent = '本账号已连续登录 ' + streak + ' 天';
                                    if (track)
                                        track.style.display = '';
                                    if (retryBtn)
                                        retryBtn.style.display = 'none';
                                    if (fill) {
                                        fill.style.width = Math.max(0, Math.min(100, streak / 30 * 100)) + '%';
                                        fill.style.background = streak >= 30 ? '#56c8f5' : (streak >= 7 ? '#d29922' : '#8b949e');
                                    }
                                }
                            } else {
                                mb.style.display = 'none';
                            }
                        }

                        applyButtonStates();

                        if (window.ArchAiGate)
                            window.ArchAiGate(user);

                        applyNoticeBadge();

                        if (window.ArchFilePage)
                            window.ArchFilePage.onAuthChange();
                    }

                    let noticeCountCache = 0;
                    function applyNoticeBadge() {
                        const count = noticeCountCache;
                        const text = count > 99 ? '99+' : String(count);
                        ['about-notice-btn', 'arch-notice-btn', 'arch-notice-btn-logout'].forEach(id => {
                            const btn = document.getElementById(id);
                            if (!btn)
                                return;
                            let badge = btn.querySelector('.notice-badge');
                            if (!badge) {
                                badge = document.createElement('span');
                                badge.className = 'notice-badge';
                                btn.appendChild(badge);
                            }
                            badge.textContent = text;
                            badge.style.display = count > 0 ? 'block' : 'none';
                        }
                        );
                    }
                    async function updateNoticeBadge() {
                        try {
                            const channel = BDFZ_MODE ? 'beta' : 'alpha';
                            const r = await fetch(ACCT_BASE + '/notice/api.php?action=list&channel=' + channel);
                            const d = await r.json();
                            if (!d || !d.success)
                                return;
                            const annCount = (d.announcements || []).length;
                            const msgCount = (d.logged_in && d.messages) ? d.messages.length : 0;
                            noticeCountCache = annCount + msgCount;
                            applyNoticeBadge();
                        } catch (e) {}
                    }

                    async function logout() {
                        try {
                            await fetch(API + '?action=logout', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'X-CSRF-Token': csrf
                                },
                                body: '{}'
                            });
                        } catch (e) {}
                        user = null;
                        csrf = '';
                        token = '';
                        clearToken();
                        clearCache();
                        renderWidget();
                        if (returnToAppLocal(''))
                            return;
                        if (window.archInstance && archInstance.showTopPrompt)
                            archInstance.showTopPrompt('已退出登录', false, 2000);
                    }

                    function openAccountSettings() {
                        openAuthModal('user');
                    }

                    /* [14.06] 通知、反馈与致谢弹窗
                     * 生成通知中心、反馈表单和致谢界面。
                     */
                    function openNoticeCenter() {
                        const overlay = document.createElement('div');
                        overlay.className = 'checkbox-modal-overlay';
                        overlay.style.zIndex = '10000';

                        const segHtml = '<div class="cloud-seg" id="notice-seg">' + '<div class="cloud-seg-slider"></div>' + '<div class="cloud-seg-opt active" data-mode="ann">公告</div>' + '<div class="cloud-seg-opt" data-mode="msg">私信</div>' + '</div>';

                        overlay.innerHTML = '<div class="checkbox-modal" style="width:420px;max-width:90vw;">' + '<h3>通知中心</h3>' + segHtml + '<div class="cloud-list-scroll" id="notice-list-scroll"><div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">加载中...</div></div>' + '<div id="notice-login-hint" style="display:none;padding:8px 4px 0;text-align:center;font-size:12px;color:var(--text-color-subtle,#888);">登录后可以删除已读信息</div>' + '</div>';
                        document.body.appendChild(overlay);

                        const closeWithAnimation = () => {
                            const modal = overlay.querySelector('.checkbox-modal');
                            if (modal) {
                                modal.classList.add('closing');
                                setTimeout( () => overlay.remove(), 350);
                            } else {
                                overlay.remove();
                            }

                            updateNoticeBadge();
                        }
                        ;
                        let allowOverlayClose = false;
                        overlay.addEventListener('pointerdown', function(e) {
                            allowOverlayClose = e.target === overlay;
                        });
                        overlay.addEventListener('pointercancel', function() {
                            allowOverlayClose = false;
                        });
                        overlay.addEventListener('click', function(e) {
                            if (allowOverlayClose && e.target === overlay)
                                closeWithAnimation();
                            allowOverlayClose = false;
                        });

                        const listContainer = overlay.querySelector('#notice-list-scroll');
                        const loginHint = overlay.querySelector('#notice-login-hint');
                        const segBox = overlay.querySelector('#notice-seg');
                        const segOpts = segBox ? Array.prototype.slice.call(segBox.querySelectorAll('.cloud-seg-opt')) : [];
                        const segSlider = segBox ? segBox.querySelector('.cloud-seg-slider') : null;
                        let mode = 'ann';

                        let annList = [];
                        let msgList = [];
                        let msgEnabled = false;

                        const segApplySlider = (f, animate) => {
                            if (!segSlider)
                                return;
                            segSlider.style.transition = animate ? '' : 'none';
                            segSlider.style.transform = 'translateX(' + (f * 100) + '%)';
                        }
                        ;
                        const setMode = (m) => {
                            if (mode === m)
                                return;
                            mode = m;
                            if (segBox)
                                segBox.classList.toggle('community', m === 'msg');
                            segOpts.forEach(o => o.classList.toggle('active', o.dataset.mode === m));
                            segApplySlider(m === 'msg' ? 1 : 0, true);
                            renderList();
                        }
                        ;
                        const renderList = () => {
                            let html = '';
                            if (mode === 'ann') {
                                if (annList.length === 0) {
                                    html = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">暂无公告</div>';
                                } else {
                                    annList.forEach(a => {
                                        html += '<div class="notice-item">' + '<div class="notice-item-title">' + esc(a.title) + '</div>' + '<div class="notice-item-body">' + esc(a.body) + '</div>' + '<div class="notice-item-time">' + esc(a.time) + '</div>' + (msgEnabled ? '<div class="notice-item-actions"><button type="button" class="cloud-ico-btn" title="删除" data-notice-del-ann="' + esc(String(a.id)) + '"><img class="icon-when-light" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU4Ljc1MTc1LDE2Ni4yNTAyNGMwLjAxMjAxLDAuMjM5MTMgLTAuMDQ1NjYsMC40NzY2IC0wLjE2NiwwLjY4MzU5Yy0wLjEwNzE3LDAuMTY2MjYgLTAuMjU5NjUsMC4yOTg0MSAtMC40Mzk0NSwwLjM4MDg2Yy0wLjE5MTY0LDAuMDg3MzkgLTAuMzk2MDYsMC4xNDM0NCAtMC42MDU0NywwLjE2NmMtMC4yMjY4OSwwLjAyNjUxIC0wLjQ1NTE2LDAuMDM5NTUgLTAuNjgzNTksMC4wMzkwNmMtMC4xMzAzNywwIC0wLjI2MDc0LC0wLjAwMjkzIC0wLjM5MDYzLC0wLjAwOTc3Yy0wLjEzMDM3LC0wLjAwNjM0IC0wLjI0NzU1LC0wLjAwOTU5IC0wLjM1MTU2LC0wLjAwOTc2bC0zLjI0MjE5LDI4LjA2NTkyYy0wLjIxOTc5LDEuODQyOSAtMS40MzU3NSwzLjQxNTM5IC0zLjE2NDA2LDQuMDkxNzljLTAuNTcxNTUsMC4yMjc5MSAtMS4xODE1NiwwLjM0Mzk0IC0xLjc5Njg3LDAuMzQxOGgtMTUuODIwMzRjLTAuNjE1MzIsMC4wMDIxOSAtMS4yMjUzMywtMC4xMTM4NSAtMS43OTY4NywtMC4zNDE4Yy0xLjcyNTcsLTAuNjc5ODkgLTIuOTQwMjMsLTIuMjUwNTQgLTMuMTY0MDYsLTQuMDkxNzlsLTMuMjQyMTksLTI4LjA2NTloLTAuMTk1MzFsLTAuMzkwNjMsMC4wMTk1M2gtMC4xOTUzMWMtMC4yMjE5MywwLjAwMDE0IC0wLjQ0MzY4LC0wLjAxMjkgLTAuNjY0MDYsLTAuMDM5MDZjLTAuMjA3NjMsLTAuMDIxNzUgLTAuNDA5NTMsLTAuMDgxMzIgLTAuNTk1NzEsLTAuMTc1NzhjLTAuMTc1MSwtMC4wOTAxNCAtMC4zMjMzMiwtMC4yMjQ4OCAtMC40Mjk2OCwtMC4zOTA2M2MtMC4yMjYxNywtMC4zOTE1NiAtMC4yMjgyMywtMC44NzM1NyAtMC4wMDUzOSwtMS4yNjcwNGMwLjIyMjgzLC0wLjM5MzQ3IDAuNjM3MjcsLTAuNjM5NjEgMS4wODkzOSwtMC42NDcwMmgxMS4zNjcxOWMwLjEyNjczLC0wLjcwNzQ4IDAuMzg4NjcsLTEuMzgzODggMC43NzE0OCwtMS45OTIxOWMwLjc1ODk5LC0xLjIxNzUzIDEuOTAzODcsLTIuMTQ1OCAzLjI1MiwtMi42MzY3MmMxLjM2MjczLC0wLjQ5NDc5IDIuODU2MDIsLTAuNDk0NzkgNC4yMTg3NSwwYzAuNjY5MTEsMC4yNDMxNSAxLjI5MjkyLDAuNTk2MzEgMS44NDU3MSwxLjA0NDkyYzAuNTUzMzMsMC40NDk0MiAxLjAyODQ5LDAuOTg3MjggMS40MDYyNSwxLjU5MThjMC4zODI0LDAuNjA4NTEgMC42NDQzMSwxLjI4NDg0IDAuNzcxNDgsMS45OTIxOWgxMS4zNjcxOWMwLjY4NjQ1LDAuMDA5MzUgMS4yNDA2NSwwLjU2MzU1IDEuMjUsMS4yNXpNMjUzLjU5NTUsMTY3LjUwMDI0aC0yNy4xODc1bDMuMjAzMTIsMjcuNzkyNDhjMC4xMjM0NSwxLjI3MDYzIDEuMjA0MTEsMi4yMzIxNCAyLjQ4MDQ3LDIuMjA3aDE1LjgyMDMyYzAuMzA3MjIsMC4wMDEyOSAwLjYxMTk2LC0wLjA1NTAxIDAuODk4NDMsLTAuMTY2YzAuMjc5NDMsLTAuMTA1OTggMC41Mzc0NiwtMC4yNjE0NyAwLjc2MTcyLC0wLjQ1OWMwLjIyMzg3LC0wLjE5ODg1IDAuNDA5MjUsLTAuNDM3MTkgMC41NDY4OCwtMC43MDMxMmMwLjE0MzM1LC0wLjI3NDEgMC4yMzU5OCwtMC41NzE4NiAwLjI3MzQzLC0wLjg3ODkxek0yMzUuMDAxNzUsMTg4Ljc0OTc0di0xMi40OTk1YzAsLTAuNjkwMzYgMC41NTk2NCwtMS4yNSAxLjI1LC0xLjI1YzAuNjkwMzYsMCAxLjI1LDAuNTU5NjQgMS4yNSwxLjI1djEyLjQ5OTVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWMtMC42OTAzNiwwIC0xLjI1LC0wLjU1OTY0IC0xLjI1LC0xLjI1ek0yMzYuNDY2NTksMTY1LjAwMDIzaDcuMDcwMzJjLTAuMTI1ODEsLTAuMzY5MDUgLTAuMzEwNDksLTAuNzE1MzIgLTAuNTQ2ODgsLTEuMDI1MzljLTAuMjMyMDcsLTAuMzAzNDQgLTAuNTA4NjMsLTAuNTcwMTIgLTAuODIwMzEsLTAuNzkxYy0xLjI5OTM0LC0wLjkxODY0IC0zLjAzNjYsLTAuOTE4NjQgLTQuMzM1OTQsMGMtMC4zMTE2OCwwLjIyMDg4IC0wLjU4ODI0LDAuNDg3NTYgLTAuODIwMzEsMC43OTFjLTAuMjM2NTcsMC4zMDk5NiAtMC40MjEyNywwLjY1NjI2IC0wLjU0Njg4LDEuMDI1NHpNMjQyLjUwMTc1LDE4OC43NDk3NHYtMTIuNDk5NWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWMwLjY5MDM2LDAgMS4yNSwwLjU1OTY0IDEuMjUsMS4yNXYxMi40OTk1YzAsMC42OTAzNiAtMC41NTk2NCwxLjI1IC0xLjI1LDEuMjVjLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNXoiIGZpbGw9IiNmODUxNDkiIHN0cm9rZT0iI2Y4NTE0OSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTc0LS0+" alt="删除"><img class="icon-when-dark" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU4Ljc1MTc1LDE2Ni4yNTAyNGMwLjAxMjAxLDAuMjM5MTMgLTAuMDQ1NjYsMC40NzY2IC0wLjE2NiwwLjY4MzU5Yy0wLjEwNzE3LDAuMTY2MjYgLTAuMjU5NjUsMC4yOTg0MSAtMC40Mzk0NSwwLjM4MDg2Yy0wLjE5MTY0LDAuMDg3MzkgLTAuMzk2MDYsMC4xNDM0NCAtMC42MDU0NywwLjE2NmMtMC4yMjY4OSwwLjAyNjUxIC0wLjQ1NTE2LDAuMDM5NTUgLTAuNjgzNTksMC4wMzkwNmMtMC4xMzAzNywwIC0wLjI2MDc0LC0wLjAwMjkzIC0wLjM5MDYzLC0wLjAwOTc3Yy0wLjEzMDM3LC0wLjAwNjM0IC0wLjI0NzU1LC0wLjAwOTU5IC0wLjM1MTU2LC0wLjAwOTc2bC0zLjI0MjE5LDI4LjA2NTkyYy0wLjIxOTc5LDEuODQyOSAtMS40MzU3NSwzLjQxNTM5IC0zLjE2NDA2LDQuMDkxNzljLTAuNTcxNTUsMC4yMjc5MSAtMS4xODE1NiwwLjM0Mzk0IC0xLjc5Njg3LDAuMzQxOGgtMTUuODIwMzRjLTAuNjE1MzIsMC4wMDIxOSAtMS4yMjUzMywtMC4xMTM4NSAtMS43OTY4NywtMC4zNDE4Yy0xLjcyNTcsLTAuNjc5ODkgLTIuOTQwMjMsLTIuMjUwNTQgLTMuMTY0MDYsLTQuMDkxNzlsLTMuMjQyMTksLTI4LjA2NTloLTAuMTk1MzFsLTAuMzkwNjMsMC4wMTk1M2gtMC4xOTUzMWMtMC4yMjE5MywwLjAwMDE0IC0wLjQ0MzY4LC0wLjAxMjkgLTAuNjY0MDYsLTAuMDM5MDZjLTAuMjA3NjMsLTAuMDIxNzUgLTAuNDA5NTMsLTAuMDgxMzIgLTAuNTk1NzEsLTAuMTc1NzhjLTAuMTc1MSwtMC4wOTAxNCAtMC4zMjMzMiwtMC4yMjQ4OCAtMC40Mjk2OCwtMC4zOTA2M2MtMC4yMjYxNywtMC4zOTE1NiAtMC4yMjgyMywtMC44NzM1NyAtMC4wMDUzOSwtMS4yNjcwNGMwLjIyMjgzLC0wLjM5MzQ3IDAuNjM3MjcsLTAuNjM5NjEgMS4wODkzOSwtMC42NDcwMmgxMS4zNjcxOWMwLjEyNjczLC0wLjcwNzQ4IDAuMzg4NjcsLTEuMzgzODggMC43NzE0OCwtMS45OTIxOWMwLjc1ODk5LC0xLjIxNzUzIDEuOTAzODcsLTIuMTQ1OCAzLjI1MiwtMi42MzY3MmMxLjM2MjczLC0wLjQ5NDc5IDIuODU2MDIsLTAuNDk0NzkgNC4yMTg3NSwwYzAuNjY5MTEsMC4yNDMxNSAxLjI5MjkyLDAuNTk2MzEgMS44NDU3MSwxLjA0NDkyYzAuNTUzMzMsMC40NDk0MiAxLjAyODQ5LDAuOTg3MjggMS40MDYyNSwxLjU5MThjMC4zODI0LDAuNjA4NTEgMC42NDQzMSwxLjI4NDg0IDAuNzcxNDgsMS45OTIxOWgxMS4zNjcxOWMwLjY4NjQ1LDAuMDA5MzUgMS4yNDA2NSwwLjU2MzU1IDEuMjUsMS4yNXpNMjUzLjU5NTUsMTY3LjUwMDI0aC0yNy4xODc1bDMuMjAzMTIsMjcuNzkyNDhjMC4xMjM0NSwxLjI3MDYzIDEuMjA0MTEsMi4yMzIxNCAyLjQ4MDQ3LDIuMjA3aDE1LjgyMDMyYzAuMzA3MjIsMC4wMDEyOSAwLjYxMTk2LC0wLjA1NTAxIDAuODk4NDMsLTAuMTY2YzAuMjc5NDMsLTAuMTA1OTggMC41Mzc0NiwtMC4yNjE0NyAwLjc2MTcyLC0wLjQ1OWMwLjIyMzg3LC0wLjE5ODg1IDAuNDA5MjUsLTAuNDM3MTkgMC41NDY4OCwtMC43MDMxMmMwLjE0MzM1LC0wLjI3NDEgMC4yMzU5OCwtMC41NzE4NiAwLjI3MzQzLC0wLjg3ODkxek0yMzUuMDAxNzUsMTg4Ljc0OTc0di0xMi40OTk1YzAsLTAuNjkwMzYgMC41NTk2NCwtMS4yNSAxLjI1LC0xLjI1YzAuNjkwMzYsMCAxLjI1LDAuNTU5NjQgMS4yNSwxLjI1djEyLjQ5OTVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWMtMC42OTAzNiwwIC0xLjI1LC0wLjU1OTY0IC0xLjI1LC0xLjI1ek0yMzYuNDY2NTksMTY1LjAwMDIzaDcuMDcwMzJjLTAuMTI1ODEsLTAuMzY5MDUgLTAuMzEwNDksLTAuNzE1MzIgLTAuNTQ2ODgsLTEuMDI1MzljLTAuMjMyMDcsLTAuMzAzNDQgLTAuNTA4NjMsLTAuNTcwMTIgLTAuODIwMzEsLTAuNzkxYy0xLjI5OTM0LC0wLjkxODY0IC0zLjAzNjYsLTAuOTE4NjQgLTQuMzM1OTQsMGMtMC4zMTE2OCwwLjIyMDg4IC0wLjU4ODI0LDAuNDg3NTYgLTAuODIwMzEsMC43OTFjLTAuMjM2NTcsMC4zMDk5NiAtMC40MjEyNywwLjY1NjI2IC0wLjU0Njg4LDEuMDI1NHpNMjQyLjUwMTc1LDE4OC43NDk3NHYtMTIuNDk5NWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWMwLjY5MDM2LDAgMS4yNSwwLjU1OTY0IDEuMjUsMS4yNXYxMi40OTk1YzAsMC42OTAzNiAtMC41NTk2NCwxLjI1IC0xLjI1LDEuMjVjLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNXoiIGZpbGw9IiNmZjdiNzIiIHN0cm9rZT0iI2ZmN2I3MiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTc0LS0+" alt="删除"></button></div>' : '') + '</div>';
                                    }
                                    );
                                }
                            } else if (!msgEnabled) {
                                html = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">登录后可查看私信消息</div>';
                            } else if (msgList.length === 0) {
                                html = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">暂无私信</div>';
                            } else {
                                msgList.forEach(m => {
                                    html += '<div class="notice-item">' + '<div class="notice-item-title">' + esc(m.title) + '</div>' + '<div class="notice-item-body">' + esc(m.body) + '</div>' + '<div class="notice-item-time">' + esc(m.time) + '</div>' + '<div class="notice-item-actions"><button type="button" class="cloud-ico-btn" title="删除" data-notice-del="' + esc(String(m.id)) + '"><img class="icon-when-light" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU4Ljc1MTc1LDE2Ni4yNTAyNGMwLjAxMjAxLDAuMjM5MTMgLTAuMDQ1NjYsMC40NzY2IC0wLjE2NiwwLjY4MzU5Yy0wLjEwNzE3LDAuMTY2MjYgLTAuMjU5NjUsMC4yOTg0MSAtMC40Mzk0NSwwLjM4MDg2Yy0wLjE5MTY0LDAuMDg3MzkgLTAuMzk2MDYsMC4xNDM0NCAtMC42MDU0NywwLjE2NmMtMC4yMjY4OSwwLjAyNjUxIC0wLjQ1NTE2LDAuMDM5NTUgLTAuNjgzNTksMC4wMzkwNmMtMC4xMzAzNywwIC0wLjI2MDc0LC0wLjAwMjkzIC0wLjM5MDYzLC0wLjAwOTc3Yy0wLjEzMDM3LC0wLjAwNjM0IC0wLjI0NzU1LC0wLjAwOTU5IC0wLjM1MTU2LC0wLjAwOTc2bC0zLjI0MjE5LDI4LjA2NTkyYy0wLjIxOTc5LDEuODQyOSAtMS40MzU3NSwzLjQxNTM5IC0zLjE2NDA2LDQuMDkxNzljLTAuNTcxNTUsMC4yMjc5MSAtMS4xODE1NiwwLjM0Mzk0IC0xLjc5Njg3LDAuMzQxOGgtMTUuODIwMzRjLTAuNjE1MzIsMC4wMDIxOSAtMS4yMjUzMywtMC4xMTM4NSAtMS43OTY4NywtMC4zNDE4Yy0xLjcyNTcsLTAuNjc5ODkgLTIuOTQwMjMsLTIuMjUwNTQgLTMuMTY0MDYsLTQuMDkxNzlsLTMuMjQyMTksLTI4LjA2NTloLTAuMTk1MzFsLTAuMzkwNjMsMC4wMTk1M2gtMC4xOTUzMWMtMC4yMjE5MywwLjAwMDE0IC0wLjQ0MzY4LC0wLjAxMjkgLTAuNjY0MDYsLTAuMDM5MDZjLTAuMjA3NjMsLTAuMDIxNzUgLTAuNDA5NTMsLTAuMDgxMzIgLTAuNTk1NzEsLTAuMTc1NzhjLTAuMTc1MSwtMC4wOTAxNCAtMC4zMjMzMiwtMC4yMjQ4OCAtMC40Mjk2OCwtMC4zOTA2M2MtMC4yMjYxNywtMC4zOTE1NiAtMC4yMjgyMywtMC44NzM1NyAtMC4wMDUzOSwtMS4yNjcwNGMwLjIyMjgzLC0wLjM5MzQ3IDAuNjM3MjcsLTAuNjM5NjEgMS4wODkzOSwtMC42NDcwMmgxMS4zNjcxOWMwLjEyNjczLC0wLjcwNzQ4IDAuMzg4NjcsLTEuMzgzODggMC43NzE0OCwtMS45OTIxOWMwLjc1ODk5LC0xLjIxNzUzIDEuOTAzODcsLTIuMTQ1OCAzLjI1MiwtMi42MzY3MmMxLjM2MjczLC0wLjQ5NDc5IDIuODU2MDIsLTAuNDk0NzkgNC4yMTg3NSwwYzAuNjY5MTEsMC4yNDMxNSAxLjI5MjkyLDAuNTk2MzEgMS44NDU3MSwxLjA0NDkyYzAuNTUzMzMsMC40NDk0MiAxLjAyODQ5LDAuOTg3MjggMS40MDYyNSwxLjU5MThjMC4zODI0LDAuNjA4NTEgMC42NDQzMSwxLjI4NDg0IDAuNzcxNDgsMS45OTIxOWgxMS4zNjcxOWMwLjY4NjQ1LDAuMDA5MzUgMS4yNDA2NSwwLjU2MzU1IDEuMjUsMS4yNXpNMjUzLjU5NTUsMTY3LjUwMDI0aC0yNy4xODc1bDMuMjAzMTIsMjcuNzkyNDhjMC4xMjM0NSwxLjI3MDYzIDEuMjA0MTEsMi4yMzIxNCAyLjQ4MDQ3LDIuMjA3aDE1LjgyMDMyYzAuMzA3MjIsMC4wMDEyOSAwLjYxMTk2LC0wLjA1NTAxIDAuODk4NDMsLTAuMTY2YzAuMjc5NDMsLTAuMTA1OTggMC41Mzc0NiwtMC4yNjE0NyAwLjc2MTcyLC0wLjQ1OWMwLjIyMzg3LC0wLjE5ODg1IDAuNDA5MjUsLTAuNDM3MTkgMC41NDY4OCwtMC43MDMxMmMwLjE0MzM1LC0wLjI3NDEgMC4yMzU5OCwtMC41NzE4NiAwLjI3MzQzLC0wLjg3ODkxek0yMzUuMDAxNzUsMTg4Ljc0OTc0di0xMi40OTk1YzAsLTAuNjkwMzYgMC41NTk2NCwtMS4yNSAxLjI1LC0xLjI1YzAuNjkwMzYsMCAxLjI1LDAuNTU5NjQgMS4yNSwxLjI1djEyLjQ5OTVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWMtMC42OTAzNiwwIC0xLjI1LC0wLjU1OTY0IC0xLjI1LC0xLjI1ek0yMzYuNDY2NTksMTY1LjAwMDIzaDcuMDcwMzJjLTAuMTI1ODEsLTAuMzY5MDUgLTAuMzEwNDksLTAuNzE1MzIgLTAuNTQ2ODgsLTEuMDI1MzljLTAuMjMyMDcsLTAuMzAzNDQgLTAuNTA4NjMsLTAuNTcwMTIgLTAuODIwMzEsLTAuNzkxYy0xLjI5OTM0LC0wLjkxODY0IC0zLjAzNjYsLTAuOTE4NjQgLTQuMzM1OTQsMGMtMC4zMTE2OCwwLjIyMDg4IC0wLjU4ODI0LDAuNDg3NTYgLTAuODIwMzEsMC43OTFjLTAuMjM2NTcsMC4zMDk5NiAtMC40MjEyNywwLjY1NjI2IC0wLjU0Njg4LDEuMDI1NHpNMjQyLjUwMTc1LDE4OC43NDk3NHYtMTIuNDk5NWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWMwLjY5MDM2LDAgMS4yNSwwLjU1OTY0IDEuMjUsMS4yNXYxMi40OTk1YzAsMC42OTAzNiAtMC41NTk2NCwxLjI1IC0xLjI1LDEuMjVjLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNXoiIGZpbGw9IiNmODUxNDkiIHN0cm9rZT0iI2Y4NTE0OSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTc0LS0+" alt="删除"><img class="icon-when-dark" src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSI1MC45NDUxNSIgaGVpZ2h0PSI1MC45NDUxNSIgdmlld0JveD0iMCwwLDUwLjk0NTE1LDUwLjk0NTE1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjE0LjUyNzQyLC0xNTQuNTI3NDMpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMTQuNTI3NDIsMjA1LjQ3MjU4di01MC45NDUxNWg1MC45NDUxNXY1MC45NDUxNXoiIGZpbGwtb3BhY2l0eT0iMC4wMTE3NiIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48cGF0aCBkPSJNMjU4Ljc1MTc1LDE2Ni4yNTAyNGMwLjAxMjAxLDAuMjM5MTMgLTAuMDQ1NjYsMC40NzY2IC0wLjE2NiwwLjY4MzU5Yy0wLjEwNzE3LDAuMTY2MjYgLTAuMjU5NjUsMC4yOTg0MSAtMC40Mzk0NSwwLjM4MDg2Yy0wLjE5MTY0LDAuMDg3MzkgLTAuMzk2MDYsMC4xNDM0NCAtMC42MDU0NywwLjE2NmMtMC4yMjY4OSwwLjAyNjUxIC0wLjQ1NTE2LDAuMDM5NTUgLTAuNjgzNTksMC4wMzkwNmMtMC4xMzAzNywwIC0wLjI2MDc0LC0wLjAwMjkzIC0wLjM5MDYzLC0wLjAwOTc3Yy0wLjEzMDM3LC0wLjAwNjM0IC0wLjI0NzU1LC0wLjAwOTU5IC0wLjM1MTU2LC0wLjAwOTc2bC0zLjI0MjE5LDI4LjA2NTkyYy0wLjIxOTc5LDEuODQyOSAtMS40MzU3NSwzLjQxNTM5IC0zLjE2NDA2LDQuMDkxNzljLTAuNTcxNTUsMC4yMjc5MSAtMS4xODE1NiwwLjM0Mzk0IC0xLjc5Njg3LDAuMzQxOGgtMTUuODIwMzRjLTAuNjE1MzIsMC4wMDIxOSAtMS4yMjUzMywtMC4xMTM4NSAtMS43OTY4NywtMC4zNDE4Yy0xLjcyNTcsLTAuNjc5ODkgLTIuOTQwMjMsLTIuMjUwNTQgLTMuMTY0MDYsLTQuMDkxNzlsLTMuMjQyMTksLTI4LjA2NTloLTAuMTk1MzFsLTAuMzkwNjMsMC4wMTk1M2gtMC4xOTUzMWMtMC4yMjE5MywwLjAwMDE0IC0wLjQ0MzY4LC0wLjAxMjkgLTAuNjY0MDYsLTAuMDM5MDZjLTAuMjA3NjMsLTAuMDIxNzUgLTAuNDA5NTMsLTAuMDgxMzIgLTAuNTk1NzEsLTAuMTc1NzhjLTAuMTc1MSwtMC4wOTAxNCAtMC4zMjMzMiwtMC4yMjQ4OCAtMC40Mjk2OCwtMC4zOTA2M2MtMC4yMjYxNywtMC4zOTE1NiAtMC4yMjgyMywtMC44NzM1NyAtMC4wMDUzOSwtMS4yNjcwNGMwLjIyMjgzLC0wLjM5MzQ3IDAuNjM3MjcsLTAuNjM5NjEgMS4wODkzOSwtMC42NDcwMmgxMS4zNjcxOWMwLjEyNjczLC0wLjcwNzQ4IDAuMzg4NjcsLTEuMzgzODggMC43NzE0OCwtMS45OTIxOWMwLjc1ODk5LC0xLjIxNzUzIDEuOTAzODcsLTIuMTQ1OCAzLjI1MiwtMi42MzY3MmMxLjM2MjczLC0wLjQ5NDc5IDIuODU2MDIsLTAuNDk0NzkgNC4yMTg3NSwwYzAuNjY5MTEsMC4yNDMxNSAxLjI5MjkyLDAuNTk2MzEgMS44NDU3MSwxLjA0NDkyYzAuNTUzMzMsMC40NDk0MiAxLjAyODQ5LDAuOTg3MjggMS40MDYyNSwxLjU5MThjMC4zODI0LDAuNjA4NTEgMC42NDQzMSwxLjI4NDg0IDAuNzcxNDgsMS45OTIxOWgxMS4zNjcxOWMwLjY4NjQ1LDAuMDA5MzUgMS4yNDA2NSwwLjU2MzU1IDEuMjUsMS4yNXpNMjUzLjU5NTUsMTY3LjUwMDI0aC0yNy4xODc1bDMuMjAzMTIsMjcuNzkyNDhjMC4xMjM0NSwxLjI3MDYzIDEuMjA0MTEsMi4yMzIxNCAyLjQ4MDQ3LDIuMjA3aDE1LjgyMDMyYzAuMzA3MjIsMC4wMDEyOSAwLjYxMTk2LC0wLjA1NTAxIDAuODk4NDMsLTAuMTY2YzAuMjc5NDMsLTAuMTA1OTggMC41Mzc0NiwtMC4yNjE0NyAwLjc2MTcyLC0wLjQ1OWMwLjIyMzg3LC0wLjE5ODg1IDAuNDA5MjUsLTAuNDM3MTkgMC41NDY4OCwtMC43MDMxMmMwLjE0MzM1LC0wLjI3NDEgMC4yMzU5OCwtMC41NzE4NiAwLjI3MzQzLC0wLjg3ODkxek0yMzUuMDAxNzUsMTg4Ljc0OTc0di0xMi40OTk1YzAsLTAuNjkwMzYgMC41NTk2NCwtMS4yNSAxLjI1LC0xLjI1YzAuNjkwMzYsMCAxLjI1LDAuNTU5NjQgMS4yNSwxLjI1djEyLjQ5OTVjMCwwLjY5MDM2IC0wLjU1OTY0LDEuMjUgLTEuMjUsMS4yNWMtMC42OTAzNiwwIC0xLjI1LC0wLjU1OTY0IC0xLjI1LC0xLjI1ek0yMzYuNDY2NTksMTY1LjAwMDIzaDcuMDcwMzJjLTAuMTI1ODEsLTAuMzY5MDUgLTAuMzEwNDksLTAuNzE1MzIgLTAuNTQ2ODgsLTEuMDI1MzljLTAuMjMyMDcsLTAuMzAzNDQgLTAuNTA4NjMsLTAuNTcwMTIgLTAuODIwMzEsLTAuNzkxYy0xLjI5OTM0LC0wLjkxODY0IC0zLjAzNjYsLTAuOTE4NjQgLTQuMzM1OTQsMGMtMC4zMTE2OCwwLjIyMDg4IC0wLjU4ODI0LDAuNDg3NTYgLTAuODIwMzEsMC43OTFjLTAuMjM2NTcsMC4zMDk5NiAtMC40MjEyNywwLjY1NjI2IC0wLjU0Njg4LDEuMDI1NHpNMjQyLjUwMTc1LDE4OC43NDk3NHYtMTIuNDk5NWMwLC0wLjY5MDM2IDAuNTU5NjQsLTEuMjUgMS4yNSwtMS4yNWMwLjY5MDM2LDAgMS4yNSwwLjU1OTY0IDEuMjUsMS4yNXYxMi40OTk1YzAsMC42OTAzNiAtMC41NTk2NCwxLjI1IC0xLjI1LDEuMjVjLTAuNjkwMzYsMCAtMS4yNSwtMC41NTk2NCAtMS4yNSwtMS4yNXoiIGZpbGw9IiNmZjdiNzIiIHN0cm9rZT0iI2ZmN2I3MiIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvZz48L3N2Zz48IS0tcm90YXRpb25DZW50ZXI6MjUuNDcyNTc1MDAwMDAwMDk6MjUuNDcyNTY1MDAwMDAwMTc0LS0+" alt="删除"></button></div>' + '</div>';
                                }
                                );
                            }
                            listContainer.innerHTML = html;
                        }
                        ;
                        const loadList = async (silent) => {
                            if (!silent)
                                listContainer.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">加载中...</div>';
                            try {
                                const channel = BDFZ_MODE ? 'beta' : 'alpha';
                                const r = await fetch(ACCT_BASE + '/notice/api.php?action=list&channel=' + channel);
                                const d = await r.json();
                                if (!d || !d.success) {
                                    listContainer.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">无法连接服务器，请稍后重试</div>';
                                    return;
                                }
                                annList = d.announcements || [];
                                msgEnabled = !!(d.logged_in && d.messages);
                                msgList = msgEnabled ? (d.messages || []) : [];
                                if (loginHint)
                                    loginHint.style.display = msgEnabled ? 'none' : '';
                                renderList();
                            } catch (e) {
                                listContainer.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-color-subtle,#888);">无法连接服务器，请稍后重试</div>';
                            }
                        }
                        ;

                        listContainer.addEventListener('click', async (e) => {
                            const annBtn = e.target.closest('[data-notice-del-ann]');
                            if (annBtn) {
                                const id = annBtn.getAttribute('data-notice-del-ann');
                                annBtn.disabled = true;
                                if (!msgEnabled) {

                                    annList = annList.filter(a => String(a.id) !== id);
                                    renderList();
                                    if (noticeCountCache > 0) {
                                        noticeCountCache -= 1;
                                        applyNoticeBadge();
                                    }
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('已删除（未登录，刷新后将重新显示）', false, 2500);
                                    return;
                                }
                                try {
                                    const r = await fetch(ACCT_BASE + '/notice/api.php?action=delete_ann', {
                                        method: 'POST',
                                        headers: {
                                            'Content-Type': 'application/x-www-form-urlencoded'
                                        },
                                        body: new URLSearchParams({
                                            id: id
                                        })
                                    });
                                    const d = await r.json();
                                    if (d && d.success) {
                                        annList = annList.filter(a => String(a.id) !== id);
                                        renderList();
                                        if (noticeCountCache > 0) {
                                            noticeCountCache -= 1;
                                            applyNoticeBadge();
                                        }
                                        if (window.archInstance && archInstance.showTopPrompt)
                                            archInstance.showTopPrompt('已删除', false, 2000);
                                    } else {
                                        if (window.archInstance && archInstance.showTopPrompt)
                                            archInstance.showTopPrompt('删除失败：' + ((d && d.error) || '未知错误'), true);
                                        annBtn.disabled = false;
                                    }
                                } catch (err) {
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('删除失败，无法连接服务器', true);
                                    annBtn.disabled = false;
                                }
                                return;
                            }
                            const btn = e.target.closest('[data-notice-del]');
                            if (!btn)
                                return;
                            const id = btn.getAttribute('data-notice-del');
                            btn.disabled = true;
                            try {
                                const r = await fetch(ACCT_BASE + '/notice/api.php?action=delete_msg', {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/x-www-form-urlencoded'
                                    },
                                    body: new URLSearchParams({
                                        id: id
                                    })
                                });
                                const d = await r.json();
                                if (d && d.success) {
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('已删除', false, 2000);
                                    loadList(true);
                                } else {
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('删除失败：' + ((d && d.error) || '未知错误'), true);
                                    btn.disabled = false;
                                }
                            } catch (err) {
                                if (window.archInstance && archInstance.showTopPrompt)
                                    archInstance.showTopPrompt('删除失败，无法连接服务器', true);
                                btn.disabled = false;
                            }
                        }
                        );

                        let segClickSuppress = 0;
                        segOpts.forEach(o => o.addEventListener('click', () => {
                            if (Date.now() < segClickSuppress)
                                return;
                            setMode(o.dataset.mode);
                        }
                        ));
                        if (segBox && segSlider) {
                            let segDrag = null;
                            segBox.addEventListener('pointerdown', (e) => {
                                if (e.pointerType === 'mouse' && e.button !== 0)
                                    return;
                                segDrag = {
                                    startX: e.clientX,
                                    startIdx: mode === 'msg' ? 1 : 0,
                                    moved: false
                                };
                                segApplySlider(segDrag.startIdx, false);
                                try {
                                    segBox.setPointerCapture(e.pointerId);
                                } catch (_) {}
                            }
                            );
                            segBox.addEventListener('pointermove', (e) => {
                                if (!segDrag)
                                    return;
                                const step = segBox.getBoundingClientRect().width / 2;
                                const dx = e.clientX - segDrag.startX;
                                if (Math.abs(dx) > 6)
                                    segDrag.moved = true;
                                const f = Math.max(0, Math.min(1, segDrag.startIdx + dx / step));
                                segApplySlider(f, false);
                            }
                            );
                            const finishSegDrag = (e) => {
                                if (!segDrag)
                                    return;
                                const rect = segBox.getBoundingClientRect();
                                const step = rect.width / 2;
                                const f = Math.max(0, Math.min(1, segDrag.startIdx + (e.clientX - segDrag.startX) / step));
                                const target = segDrag.moved ? Math.round(f) : Math.min(1, Math.max(0, Math.floor((e.clientX - rect.left) / step)));
                                const wasMoved = segDrag.moved;
                                segDrag = null;
                                const nextMode = Math.max(0, Math.min(1, target)) === 1 ? 'msg' : 'ann';
                                if (wasMoved)
                                    segClickSuppress = Date.now() + 100;
                                if (nextMode !== mode)
                                    setMode(nextMode);
                                else
                                    segApplySlider(nextMode === 'msg' ? 1 : 0, true);
                            }
                            ;
                            segBox.addEventListener('pointerup', finishSegDrag);
                            segBox.addEventListener('pointercancel', finishSegDrag);
                        }

                        loadList();
                    }

                    function openFeedback() {
                        const overlay = document.createElement('div');
                        overlay.className = 'checkbox-modal-overlay';
                        overlay.style.zIndex = '10000';
                        overlay.innerHTML = '<div class="checkbox-modal" style="width:420px;max-width:90vw;">' + '<h3>意见反馈</h3>' + '<div style="font-size:13px;color:var(--text-color-subtle,#888);margin:0 0 10px;text-align:left;line-height:1.6;">无论是否登录都可以提交反馈；登录状态下将自动附带您的账号信息。</div>' + '<textarea id="feedback-text" class="feedback-textarea" maxlength="2000" placeholder="请输入你的反馈...（2000字以内）"></textarea>' + '<div class="cloud-upload-modal-actions">' + '<button class="checkbox-modal-btn checkbox-cancel" id="feedback-modal-cancel">取消</button>' + '<button class="checkbox-modal-btn checkbox-confirm" id="feedback-modal-confirm">提交</button>' + '</div>' + '</div>';
                        document.body.appendChild(overlay);

                        const closeWithAnimation = () => {
                            const modal = overlay.querySelector('.checkbox-modal');
                            if (modal) {
                                modal.classList.add('closing');
                                setTimeout( () => overlay.remove(), 350);
                            } else {
                                overlay.remove();
                            }
                        }
                        ;
                        const textarea = overlay.querySelector('#feedback-text');
                        const cancelBtn = overlay.querySelector('#feedback-modal-cancel');
                        const confirmBtn = overlay.querySelector('#feedback-modal-confirm');
                        cancelBtn.addEventListener('click', closeWithAnimation);
                        overlay.addEventListener('click', function(e) {
                            if (e.target === overlay)
                                closeWithAnimation();
                        });
                        confirmBtn.addEventListener('click', async () => {
                            const text = textarea.value.trim();
                            if (!text) {
                                if (window.archInstance && archInstance.showTopPrompt)
                                    archInstance.showTopPrompt('请输入反馈内容', true);
                                return;
                            }
                            confirmBtn.disabled = true;
                            try {
                                const channel = BDFZ_MODE ? 'beta' : 'alpha';
                                const r = await fetch(ACCT_BASE + '/feedback/feedback.php?action=submit', {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/x-www-form-urlencoded'
                                    },
                                    body: new URLSearchParams({
                                        text: text,
                                        channel: channel
                                    })
                                });
                                const d = await r.json();
                                if (d && d.success) {
                                    closeWithAnimation();
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('反馈已提交，感谢你的反馈！', false, 2000);
                                } else {
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt((d && d.error) || '提交失败，请稍后重试', true);
                                    confirmBtn.disabled = false;
                                }
                            } catch (e) {
                                if (window.archInstance && archInstance.showTopPrompt)
                                    archInstance.showTopPrompt('提交失败，无法连接服务器', true);
                                confirmBtn.disabled = false;
                            }
                        }
                        );
                        textarea.focus();
                    }

                    function openAcknowledgements() {
                        if (archOfflineMode())
                            return;
                        const overlay = document.createElement('div');
                        overlay.className = 'checkbox-modal-overlay';
                        overlay.style.zIndex = '10000';
                        overlay.innerHTML = `<div class="checkbox-modal" role="dialog" aria-modal="true" aria-labelledby="acknowledgements-title" style="width:420px;max-width:90vw;">
                            <h3 id="acknowledgements-title">致谢</h3>
                            <div style="font-size:14px;margin:0 0 10px;text-align:left;line-height:1.8;overflow-y:auto;">
                                <div>Arch图形计算器的诞生离不开ta们的支持</div>
                                <div style="margin-top:8px;font-weight:bold;">（程序设计）</div>
                                <div><a href="https://www.archmaths.cn/aushen/repository/author/" target="_blank" rel="noopener noreferrer" style="color:var(--text-color-accent);">金雍翔（清华大学）</a></div>
                                <div style="margin-top:8px;font-weight:bold;">（运维和改进）</div>
                                <div>张家瑞 （WASM计算引擎优化）</div>
                                <div>汤子晏（AI提示词优化）</div>
                                <div>曹智铭（AI接口优化）</div>
                                <div>北京大学附属中学（运维和推广）</div>
                            </div>
                            <div class="cloud-upload-modal-actions">
                                <button type="button" class="checkbox-modal-btn checkbox-cancel" id="acknowledgements-close">关闭</button>
                            </div>
                        </div>`;
                        document.body.appendChild(overlay);
                        const closeWithAnimation = () => {
                            const modal = overlay.querySelector('.checkbox-modal');
                            if (modal) {
                                modal.classList.add('closing');
                                setTimeout( () => overlay.remove(), 350);
                            } else {
                                overlay.remove();
                            }
                        }
                        ;
                        const closeButton = overlay.querySelector('#acknowledgements-close');
                        closeButton.addEventListener('click', closeWithAnimation);
                        overlay.addEventListener('click', event => {
                            if (event.target === overlay)
                                closeWithAnimation();
                        }
                        );
                        if (typeof window.makeRubbable === 'function')
                            window.makeRubbable(closeButton);
                        closeButton.focus();
                    }

                    const aboutNoticeBtn = document.getElementById('about-notice-btn');
                    if (aboutNoticeBtn)
                        aboutNoticeBtn.addEventListener('click', openNoticeCenter);
                    const aboutSettingsBtn = document.getElementById('about-settings-btn');
                    if (aboutSettingsBtn)
                        aboutSettingsBtn.addEventListener('click', openAccountSettings);
                    const aboutFeedbackBtn = document.getElementById('about-feedback-btn');
                    if (aboutFeedbackBtn)
                        aboutFeedbackBtn.addEventListener('click', openFeedback);
                    const acknowledgementTriggers = [document.getElementById('au-badge'), document.getElementById('about-author-credit')];
                    acknowledgementTriggers.forEach(trigger => {
                        if (!trigger)
                            return;
                        if (archOfflineMode()) {
                            ['role', 'tabindex', 'title', 'aria-label'].forEach(name => trigger.removeAttribute(name));
                            return;
                        }
                        trigger.addEventListener('click', openAcknowledgements);
                        trigger.addEventListener('keydown', event => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                openAcknowledgements();
                            }
                        }
                        );
                    }
                    );

                    let authOverlay = null;
                    let disposeAuthWallpaper = null;

                    let recoverToken = '';

                    let ssoRegisterToken = '';

                    let ssoPending = null;
                    let ssoAppRet = '';

                    (function detectSsoReturn() {
                        if (!BDFZ_MODE)
                            return;
                        const p = new URLSearchParams(location.search);
                        if (p.get('sso') === '1' && p.get('code')) {
                            ssoPending = {
                                code: p.get('code'),
                                mode: p.get('ssomode') || 'login',
                                sub: p.get('ssosub') || ''
                            };
                            ssoAppRet = p.get('appret') || '';
                            try {
                                history.replaceState(null, '', location.pathname + location.hash);
                            } catch (e) {}
                        }
                    }
                    )();

                    const SSO_NEED_AUTHORIZE = 16;

                    /* [14.07] 登录返回与状态刷新
                     * 处理身份验证返回、登录完成和账户状态刷新，协调应用返回流程。
                     */
                    function ssoStart(mode, sub) {
                        let cb;
                        if (location.protocol === 'file:') {
                            const base = ACCT_BASE + (Number(window.bdfzmode) === 1 ? '/bdfz/' : '/rcf/');
                            const u = new URL(base);
                            u.searchParams.set('sso', '1');
                            u.searchParams.set('ssomode', mode);
                            if (sub)
                                u.searchParams.set('ssosub', sub);
                            u.searchParams.set('appret', 'archmaths://login');
                            cb = u.toString();
                        } else {
                            const u = new URL(location.href);
                            u.hash = '';
                            u.searchParams.set('sso', '1');
                            u.searchParams.set('ssomode', mode);
                            if (sub)
                                u.searchParams.set('ssosub', sub);
                            cb = u.toString();
                        }
                        location.href = 'https://sso.subit.org.cn/oauth?needAuthorize=' + SSO_NEED_AUTHORIZE + '&from=' + encodeURIComponent(cb);
                    }

                    function returnToAppLocal(t) {
                        if (Number(window.appmode) !== 1 || location.protocol === 'file:')
                            return false;
                        try {
                            location.href = 'archmaths://login' + (t ? '#arch_token=' + encodeURIComponent(t) : '');
                        } catch (e) {
                            return false;
                        }
                        return true;
                    }

                    async function completeLogin(r) {
                        if (r && r.token) {
                            token = r.token;
                            saveToken(token);
                        }
                        await refreshAccountState();
                        renderWidget();
                        closeAuthModal();
                        if (ssoAppRet) {
                            location.href = ssoAppRet + '#arch_token=' + encodeURIComponent(token);
                            return;
                        }
                        if (returnToAppLocal(token))
                            return;
                        if (window.archInstance && archInstance.showTopPrompt)
                            archInstance.showTopPrompt((r && r.message) || '登录成功', false, 2500);
                    }

                    async function processSsoReturn() {
                        if (!ssoPending)
                            return;
                        const pend = ssoPending;
                        ssoPending = null;
                        if (!csrf)
                            await refreshAccountState();
                        let r;
                        try {
                            r = await acctApi('sso_exchange', {
                                code: pend.code,
                                mode: pend.mode
                            });
                        } catch (e) {
                            r = {
                                success: false,
                                error: '网络错误，无法连接服务器'
                            };
                        }
                        if (!r || !r.success) {
                            const err = (r && r.error) || 'SSubITO 身份核验失败';

                            if (pend.mode === 'verify') {
                                if (window.archInstance && archInstance.showTopPrompt)
                                    archInstance.showTopPrompt('SubIT账户信息和Arch账户不一致', true, 3000);
                                return;
                            }
                            openAuthModal('auth', {
                                tab: pend.mode
                            });
                            setTimeout( () => {
                                if (authOverlay) {
                                    const m = authOverlay.querySelector('#archAuth-msg');
                                    if (m) {
                                        m.textContent = err;
                                        m.className = 'arch-auth-msg arch-auth-error';
                                    }
                                }
                            }
                            , 30);
                            return;
                        }
                        if (r.action === 'login') {
                            await completeLogin(r);
                        } else if (r.action === 'register') {
                            openAuthModal('auth', {
                                sso: r
                            });
                        } else if (r.action === 'recover') {
                            openAuthModal('auth', {
                                recover: r
                            });
                        } else if (r.action === 'verify') {
                            openAuthModal('auth', {
                                ssoVerify: {
                                    name: r.name,
                                    usin: r.usin,
                                    phone: r.phone,
                                    sub: pend.sub,
                                    token: r.sso_token || ''
                                }
                            });
                        }
                    }

                    function injectAuthStyle() {
                        const st = document.getElementById('arch-auth-style') || document.createElement('style');
                        st.id = 'arch-auth-style';
                        st.textContent = '#arch-auth-overlay{position:fixed;inset:0;z-index:10003;display:flex;justify-content:center;align-items:center;padding:24px;background:#c1f4e5;isolation:isolate;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;color:#1f2328}' + '.arch-auth-card{position:relative;z-index:1;background:rgba(255,255,255,0.82);border:1px solid rgba(0,0,0,0.06);border-radius:20px;padding:34px;width:400px;max-width:94vw;max-height:90vh;overflow-y:auto;box-shadow:0 18px 50px rgba(0,0,0,0.18);backdrop-filter:none;-webkit-backdrop-filter:none;box-sizing:border-box}' + '.arch-auth-close{position:absolute;top:10px;right:14px;border:none;background:transparent;font-size:20px;line-height:1;color:#6b7280;cursor:pointer;padding:6px;z-index:2}' + '.arch-auth-close:hover{color:#1f2328}' + '.arch-auth-back{position:absolute;top:10px;left:14px;border:none;background:transparent;font-size:20px;line-height:1;color:#6b7280;cursor:pointer;padding:6px;z-index:2;display:none}' + '.arch-auth-back:hover{color:#1f2328}' + '.arch-auth-brand{display:flex;align-items:center;justify-content:center;gap:9px;font-size:21px;color:#000;margin-bottom:24px;font-weight:bold}' + '.arch-auth-login-title{text-align:center;font-size:17px;font-weight:bold;color:#1f2328;margin-bottom:18px}' + '.arch-auth-register-note,.arch-auth-recover-note{margin-top:16px;font-size:12px;color:#9aa0a6;text-align:center;line-height:1.5}' + '.arch-auth-tabs{position:relative;display:flex;background:rgba(0,0,0,0.07);border-radius:999px;padding:2px;margin-bottom:22px;user-select:none;touch-action:pan-y}' + '.arch-auth-tabs-slider{position:absolute;top:2px;bottom:2px;left:2px;width:calc(33.333% - 2px);background:#4b5563;border-radius:999px;transition:transform .32s cubic-bezier(.34,1.56,.64,1)}' + '.arch-auth-tab{position:relative;z-index:1;flex:1;padding:9px 0;border:none;background:transparent;color:#6b7280;font-size:14px;font-weight:600;cursor:pointer;transition:color .2s;outline:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}' + '.arch-auth-tab.arch-auth-active{color:#fff}' + '#arch-auth-overlay label{display:block;font-size:13px;color:#6b7280;margin:14px 0 6px}' + '#arch-auth-overlay input[type=text],#arch-auth-overlay input[type=password],#arch-auth-overlay input[type=email]{width:100%;background:#f2f3f5;border:1px solid #e3e5e8;border-radius:999px;padding:11px 18px;color:#1f2328;font-size:14px;outline:none;transition:border-color .2s,background .2s;box-sizing:border-box}' + '#arch-auth-overlay input:focus{border-color:#1f6feb;background:#fff}' + '.arch-auth-primary{width:100%;margin-top:24px;padding:12px;border-radius:999px;border:none;background:#4b5563;color:#fff;font-size:14px;font-weight:bold;cursor:pointer;transition:background .2s}' + '.arch-auth-primary:hover:not(:disabled){background:#374151}' + '.arch-auth-primary:disabled{opacity:.5;cursor:not-allowed}' + '.arch-auth-danger{width:100%;margin-top:20px;padding:11px;border-radius:999px;border:1px solid #e5484d;background:transparent;color:#e5484d;font-size:14px;cursor:pointer;transition:background .15s}' + '.arch-auth-danger:hover{background:#e5484d14}' + '.arch-auth-menu-list{margin-top:16px;display:flex;flex-direction:column;gap:10px}' + '.arch-auth-menu-btn{width:100%;padding:11px;border-radius:999px;border:1px solid #4b5563;background:#4b5563;color:#fff;font-size:14px;font-weight:600;cursor:pointer;transition:all .15s}' + '.arch-auth-menu-btn:hover{background:#374151}' + '.arch-auth-menu-btn.arch-auth-sso-btn{background:#4b5563;border:1px solid #4b5563;color:#fff}' + '.arch-auth-menu-btn.arch-auth-sso-btn:hover{background:#374151}' + '.arch-auth-sso-btn img{width:16px;height:16px;object-fit:contain;vertical-align:middle}' + '.arch-auth-menu-btn.arch-auth-danger-btn{border-color:#e5484d;color:#e5484d;background:transparent}' + '.arch-auth-menu-btn.arch-auth-danger-btn:hover{background:#e5484d14}' + '.arch-auth-menu-btn.arch-auth-gray-btn{background:#e5e5ea;color:#4b5563;border:none}' + '.arch-auth-menu-btn.arch-auth-gray-btn:hover{background:#dcdce2}' + '.arch-auth-panel-title{text-align:center;font-size:17px;font-weight:bold;color:#1f2328;margin-bottom:18px}' + '.arch-auth-msg{margin-top:14px;font-size:13px;text-align:center;min-height:18px;line-height:1.5}' + '.arch-auth-msg.arch-auth-error{color:#e5484d}' + '.arch-auth-msg.arch-auth-ok{color:#18a058}' + '.arch-auth-info{font-size:14px;color:#6b7280;margin:10px 0;word-break:break-all}' + '.arch-auth-info b{color:#1f2328;margin-left:6px}';
                        document.head.appendChild(st);
                        let recoveryStyle = document.getElementById('arch-auth-recovery-style');
                        if (!recoveryStyle) {
                            recoveryStyle = document.createElement('style');
                            recoveryStyle.id = 'arch-auth-recovery-style';
                            recoveryStyle.textContent = "#arch-auth-overlay { padding-bottom: calc(80px + env(safe-area-inset-bottom, 0px)); }\n.arch-auth-recovery {\n    position: fixed;\n    right: max(16px, env(safe-area-inset-right, 0px));\n    bottom: calc(16px + env(safe-area-inset-bottom, 0px));\n    z-index: 10004;\n    display: flex;\n    flex-wrap: wrap;\n    justify-content: flex-end;\n    gap: 8px;\n    max-width: calc(100vw - 32px);\n}\n.arch-auth-recovery-pill {\n    min-height: 40px;\n    padding: 9px 16px;\n    border: 1px solid rgba(255,255,255,.55);\n    border-radius: 999px;\n    background: rgba(255,255,255,.68);\n    color: #303640;\n    box-shadow: 0 4px 18px rgba(24,32,48,.12);\n    backdrop-filter: blur(14px);\n    -webkit-backdrop-filter: blur(14px);\n    font: 600 13px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;\n    cursor: pointer;\n    -webkit-tap-highlight-color: transparent;\n}\n.arch-auth-recovery-pill:hover { background: rgba(255,255,255,.84); }\n.arch-auth-recovery-pill:focus-visible { outline: 2px solid #1f6feb; outline-offset: 3px; }\n.arch-auth-recovery-pill:disabled { opacity: .6; cursor: wait; }\n@media (max-height: 540px) {\n    #arch-auth-overlay { padding-top: 12px; padding-bottom: 66px; }\n    #arch-auth-overlay .arch-auth-card { max-height: calc(100dvh - 88px); }\n    .arch-auth-recovery { bottom: 10px; }\n}\n";
                            document.head.appendChild(recoveryStyle);
                        }
                    }

                    // Account initialization is shared by startup, forms, and recovery actions.
                    let accountInitPromise = null;
                    let accountInitController = null;

                    async function requestAccount(action, payload, signal) {
                        const opts = {
                            method: payload === null ? 'GET' : 'POST',
                            cache: 'no-store',
                            signal
                        };
                        if (payload !== null) {
                            opts.headers = {'Content-Type': 'application/json', 'X-CSRF-Token': csrf};
                            opts.body = JSON.stringify(payload);
                        }
                        const response = await fetch(API + '?action=' + encodeURIComponent(action), opts);
                        const data = await response.json().catch(() => null);
                        return {status: response.status, data: data || {
                            success: false, error: '服务器响应异常（HTTP ' + response.status + '）'
                        }};
                    }

                    function invalidateAccountInitialization() {
                        ++accountCredentialRevision;
                        csrf = '';
                        accountInitController?.abort();
                        accountInitController = null;
                        accountInitPromise = null;
                    }

                    async function refreshAccountState(options = {}) {
                        if (options.force)
                            invalidateAccountInitialization();
                        if (accountInitPromise)
                            return accountInitPromise;
                        const controller = new AbortController();
                        accountInitController = controller;
                        accountInitPromise = (async () => {
                            try {
                                while (!controller.signal.aborted) {
                                    const revision = accountCredentialRevision;
                                    const reply = await requestAccount('init', null, controller.signal);
                                    if (controller.signal.aborted)
                                        break;
                                    // A login or logout may have completed while the GET was in flight.
                                    if (revision !== accountCredentialRevision)
                                        continue;
                                    const d = reply.data;
                                    if (reply.status !== 200 || !d.success || typeof d.csrf !== 'string' || !d.csrf)
                                        return {success: false, error: d.error || '无法更新登录令牌，请重试'};
                                    csrf = d.csrf;
                                    if (d.logged_in && d.user) {
                                        user = d.user;
                                        writeCache(user);
                                    } else {
                                        user = null;
                                        clearCache();
                                        if (token) {
                                            token = '';
                                            clearToken();
                                        }
                                    }
                                    return d;
                                }
                                return {success: false, error: '登录状态更新已取消，请重试'};
                            } catch (e) {
                                return {success: false, error: controller.signal.aborted
                                    ? '登录状态更新已取消，请重试' : '网络错误，无法更新登录令牌'};
                            } finally {
                                if (accountInitController === controller) {
                                    accountInitController = null;
                                    accountInitPromise = null;
                                }
                            }
                        })();
                        return accountInitPromise;
                    }

                    async function acctApi(action, payload) {
                        if (action === 'init' && payload === null)
                            return refreshAccountState();
                        try {
                            if (payload !== null && (!csrf || accountInitPromise)) {
                                const initialized = await refreshAccountState();
                                if (!initialized.success)
                                    return initialized;
                            }
                            let reply = await requestAccount(action, payload);
                            const csrfRejected = reply.status === 403 && (reply.data.code === 'csrf_failed'
                                || String(reply.data.error || '').startsWith('请求校验失败'));
                            if (csrfRejected && payload !== null) {
                                csrf = '';
                                const initialized = await refreshAccountState();
                                if (!initialized.success)
                                    return initialized;
                                // The server rejected this request before its business action; retry once.
                                reply = await requestAccount(action, payload);
                            }
                            if (reply.data.csrf)
                                csrf = reply.data.csrf;
                            return reply.data;
                        } catch (e) {
                            return {success: false, error: '网络错误，无法连接服务器'};
                        }
                    }

                    async function renewAccountCredentials() {
                        const state = await refreshAccountState({force: true});
                        if (!state.success)
                            return state;
                        if (!state.logged_in)
                            return {success: true, message: '已更新请求令牌，请重新登录'};
                        const issued = await acctApi('token', null);
                        if (!issued.success || !issued.token)
                            return {success: false, error: issued.error || '无法更新登录令牌，请重试'};
                        token = issued.token;
                        saveToken(token);
                        return {success: true, message: '登录令牌已更新'};
                    }

                    function clearNativeAccountCache() {
                        return new Promise((resolve, reject) => {
                            const bridge = window.ArchAndroid;
                            if (!bridge || typeof bridge.clearAccountCache !== 'function') {
                                // Compatibility for appmode previews and an older app shell.
                                acctApi('logout', {}).then(d => d.success ? resolve() : reject(new Error(d.error || '清理登录缓存失败')));
                                return;
                            }
                            const requestId = 'account-' + Date.now() + '-' + Math.random().toString(16).slice(2);
                            const finish = error => {
                                clearTimeout(timer);
                                window.removeEventListener('arch-account-cache-cleared', receive);
                                error ? reject(error) : resolve();
                            };
                            const receive = event => {
                                if (event.detail?.requestId !== requestId)
                                    return;
                                finish(event.detail.success ? null : new Error(event.detail.error || '清理登录缓存失败'));
                            };
                            const timer = setTimeout(() => finish(new Error('清理登录缓存超时，请重试')), 15000);
                            window.addEventListener('arch-account-cache-cleared', receive);
                            try {
                                if (bridge.clearAccountCache(requestId) === false)
                                    finish(new Error('当前 App 无法清理登录缓存'));
                            } catch (e) { finish(e); }
                        });
                    }

                    const AUTH_REOPEN_KEY = 'arch_auth_refresh_view';

                    function installAuthRecoveryControls(overlay, showMsg, showAuthView) {
                        const group = document.createElement('div');
                        group.className = 'arch-auth-recovery';
                        group.setAttribute('role', 'group');
                        group.setAttribute('aria-label', '登录页面恢复工具');
                        const isApp = Number(window.appmode) === 1;
                        const actions = isApp ? [['renew', '更新令牌'], ['clear', '清除登录缓存']] : [['reload', '强制刷新']];
                        for (const [action, label] of actions) {
                            const button = document.createElement('button');
                            button.type = 'button';
                            button.className = 'arch-auth-recovery-pill';
                            button.dataset.authRecovery = action;
                            button.textContent = label;
                            button.addEventListener('click', async () => {
                                if (group.dataset.busy)
                                    return;
                                group.dataset.busy = 'true';
                                group.querySelectorAll('button').forEach(b => b.disabled = true);
                                button.textContent = action === 'clear' ? '清理中…' : '更新中…';
                                try {
                                    if (action === 'reload') {
                                        const view = overlay.dataset.authView || 'auth';
                                        try {
                                            sessionStorage.setItem(AUTH_REOPEN_KEY, JSON.stringify({
                                                view: view === 'settings-form' ? 'settings' : view,
                                                tab: overlay.dataset.authTab || 'login', time: Date.now()
                                            }));
                                        } catch (_) {}
                                        const url = new URL(location.href);
                                        url.searchParams.set('_arch_auth_refresh', String(Date.now()));
                                        location.replace(url.toString());
                                        return;
                                    }
                                    if (action === 'clear') {
                                        await clearNativeAccountCache();
                                        clearLocalAccountState();
                                        recoverToken = '';
                                        ssoRegisterToken = '';
                                        invalidateAccountInitialization();
                                        renderWidget();
                                        showAuthView();
                                        const refreshed = await refreshAccountState();
                                        if (!refreshed.success)
                                            throw new Error('登录缓存已清除；' + refreshed.error);
                                        showMsg('登录缓存已清除，请重新登录', false);
                                    } else {
                                        const result = await renewAccountCredentials();
                                        if (!result.success)
                                            throw new Error(result.error);
                                        renderWidget();
                                        showMsg(result.message, false);
                                    }
                                } catch (e) {
                                    showMsg(e.message || '操作失败，请重试', true);
                                } finally {
                                    delete group.dataset.busy;
                                    group.querySelectorAll('button').forEach(b => b.disabled = false);
                                    button.textContent = label;
                                }
                            });
                            group.appendChild(button);
                        }
                        overlay.appendChild(group);
                    }

                    function restoreAuthRefreshView() {
                        let saved;
                        try {
                            saved = JSON.parse(sessionStorage.getItem(AUTH_REOPEN_KEY) || 'null');
                            sessionStorage.removeItem(AUTH_REOPEN_KEY);
                        } catch (_) { return; }
                        if (!saved || Date.now() - saved.time > 60000)
                            return;
                        const view = ['auth', 'user', 'settings'].includes(saved.view) ? saved.view : 'auth';
                        const tab = ['login', 'register', 'recover'].includes(saved.tab) ? saved.tab : 'login';
                        void openAuthModal(view, {tab});
                    }

                    function clearLocalAccountState() {
                        token = '';
                        clearToken();
                        user = null;
                        clearCache();
                    }

                    function closeAuthModal() {
                        if (authOverlay) {
                            disposeAuthWallpaper?.();
                            disposeAuthWallpaper = null;
                            authOverlay.remove();
                            authOverlay = null;
                        }
                    }

                    /* [14.08] 账户操作弹窗
                     * 管理登录、注册、找回和账户设置表单，以及提示、校验和视图切换。
                     */
                    async function openAuthModal(view, opts) {
                        if (archOfflineMode())
                            return;
                        injectAuthStyle();
                        closeAuthModal();
                        ssoRegisterToken = (opts && opts.sso && opts.sso.sso_token) ? opts.sso.sso_token : '';
                        const ASSETS = 'https://www.archmaths.cn/accounttest/';
                        const overlay = document.createElement('div');
                        overlay.id = 'arch-auth-overlay';
                        overlay.innerHTML = '<div class="arch-auth-card">' + '<button type="button" class="arch-auth-close" id="archAuth-close" title="关闭">✕</button>' + '<button type="button" class="arch-auth-back" id="archAuth-back" title="返回"><img src="data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiIHdpZHRoPSIxNC43MzY2NyIgaGVpZ2h0PSIxNC40MTk3NSIgdmlld0JveD0iMCwwLDE0LjczNjY3LDE0LjQxOTc1Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjMyLjYzMTY3LC0xNzIuNzkwMTEpIj48ZyBzdHJva2UtbWl0ZXJsaW1pdD0iMTAiPjxwYXRoIGQ9Ik0yMzIuNjMxNjcsMTg3LjIwOTg2di0xNC40MTk3NWgxNC43MzY2N3YxNC40MTk3NXoiIGZpbGwtb3BhY2l0eT0iMCIgZmlsbD0iI2ZmZmZmZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiIHN0cm9rZS1saW5lY2FwPSJidXR0Ii8+PHBhdGggZD0iTTI0NS43MDQ1MywxNzkuODQxNTNoLTEwLjkzMzY2IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMi41IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMjM0LjI5NTQ5LDE3OS44NDE1M2w1LjA3MDY4LC00LjU5NTMiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZmZmZiIgc3Ryb2tlLXdpZHRoPSIyLjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik0yMzkuNTI0NjMsMTg0Ljc1Mzc1bC00LjkxMjIyLC00LjU1NDQxIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMi41IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L2c+PC9nPjwvc3ZnPjwhLS1yb3RhdGlvbkNlbnRlcjo3LjM2ODMzNDc3MDIwMjYzNzo3LjIwOTg4NTEwNjgxMTUyNy0tPg==" alt="返回" style="width:18px;height:18px;display:block;filter:brightness(0);"></button>' + '<div class="arch-auth-brand"><span>Arch 账户系统</span></div>' + '<div id="archAuth-auth-view">' + '<div class="arch-auth-tabs" id="archAuth-tabs">' + '<div class="arch-auth-tabs-slider"></div>' + '<button class="arch-auth-tab arch-auth-active" id="archAuth-tab-login" type="button">登录</button>' + '<button class="arch-auth-tab" id="archAuth-tab-register" type="button">注册</button>' + '<button class="arch-auth-tab" id="archAuth-tab-recover" type="button">账号找回</button>' + '</div>' + '<div id="archAuth-login-panel">' + (BDFZ_MODE ? '<button type="button" class="arch-auth-menu-btn arch-auth-sso-btn" id="archAuth-sso-login" style="margin:0 0 14px;"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAACxIAAAsSAdLdfvwAABtJSURBVHhe7Z17rCzJXd8/Vd0z59xzz315bcveldldQBF2ECSWDCJKbKJIgSiCP1CEyJ8hyBLEURBCSv4gfyQSUh44UUIM/icWeSn/5AVOYoxCUIAYK4rDG4PiJba87N593N177r3nnDkz3fXLH1U1U1PTPd09zz5z67P67dzu6Uc9vv2rX9dU1VEiIiVwZaDU8Ah4fQL/4Zde51d+80t88asPODsfc3rjFC0ao1gJrXS8qxNGTLyrE+n+1/P+Suzn5cWYd96+wbd84Hn+9Dd/Dd/5rRknBm5qyIuCI63JtUaJiIyA+2PQQ/hvvwv/7F/+R14+HzI+ehdn44zBnXcyGV1NL74KSq34JDhEFm+uF3fVEt5/lYey6v5dqMp/l/SH918l/VX370JV/rukf53yV0oh5DC+4Kac80x+zvO3R3z0L/05vuMbBwyAE0ADalKKPNLwEvDTP/s2/+4//wLDW+9lJCdcqRMKdQJKAwVgoEMm5qgokE5UVMjinnrEBPfvcqKn4v6dqMp/xa46lJ7dv8NpM6ru34WK/C/uqWet8leAzkAMUHBkLrhVPuS9wxE/9Je/k+/6oOY2cESBuhKRB8CP//wlP/Pz/5tS5eijU64mCsMQYeguWoBao9kJM7QKQYXGNdqm5RCR7gUZEt5/FZblf8lXHqUUEich3l7Gsvu3oTflr4Ex+eiMk+KMO/KIH/vo9/C9H8zJRFAPReSX/hB+8B99lof5u5mUBSe3TrkYTzDYuGdWkC4OkhXioQ17iLgQm1JUxvfvWrgVHqoT8f3j5DQVT/RALYi7ifj+Xdlb+VsnqqY31GgxlOePydUVJ4x4/taYT/zN7+b9z4D6khH5K3/75/j9J+/mzeImOhPKYoQaaLJcI84rG3Ibx7iLdmaDHmKhMFtc2oh0F0HIFj10nJ8qtFILsWen/Cy5fyv2Vv4GJZBFNzVFgbm6Ih/AO/Rj/vwfv8XHP/pt6F/8wiUvPSg4L3MkO7Ihx+AYrUDJBG2uQCZosRmxZjqbfdJWt/haWmYGBtVgVdfoYnF+utqy6xHlp8riY+JrNFl8/64WX2shLQ1WdY12ZhHnRDUGZUpUlsGNmxT5Lc7UKb/8xVf5nUegf/+VM84Hd7jSQ9sMuKdIK+XEq9GiUWKfxDZP47bZRBpiL7NLNnHvTZTBqmzi3l3KQJSmVDmFGk7DYIsGPeRKnfCY23zutx+jPvIPPy+ff1VxJUNQuXsoDANK92TZpk3UANDTJ6WOuFmcsmaTp2tiON+MNRVQ3O1Ul866ZjFrH/RVYqL7e1H4dDSJJO52q0tnXb6ua/krAVE5ZDcAgzIX5OUEgAkK1BAoGKozvuP9p+iXvnqfUh+BdkLVVsRGacTHzZLbpyGR2DHzArcOdeFhUBrJb/DwwqCe+9in5f7wBUqlrGjdL0JKTIXXWLxY/ETV0fQE74uU/v3SLv3a9kO7ODwTg0iJQVvvjWE4KPjwi0fe7WonZvfp4hYz93Pl9fDQNjxatOtCnO6UfpyQx2SmQIuJezwBEFEgOlDp3FGz3UbN26psNoMz2l637XF1rHt+HW2v2/a4OtY9v4621217XBO+18R650Unu7gnYJ0bJxKbZDH8rWapoDfJrA97P/Hcuvdf9/x1Wff+656/Lpu+v1bK9vwoBdr+Wyu1O0EnErugs6BXjYHiGGpd68qmz1/XurLp89e1rqx7fls6CzqR6DONgq57suLtXbPu/dc9f13Wvf+656/Luvdf9/w6GgWdSFwnkqATB0USdOKg0EnTiT4S91v7X6kXYu8oDndq1k+Rs54fOJ64PoRDL0wsbMfTomJHMBNiOuE3CfyQ6I+glXbLJXg2KDTlpv6EQp6O8W4uAtvs+alD/pxwKlGiET+xelr+dhZUJgWZFK4s12drMXQcAy1FaWBoTTmxBHPR7DHGTj5osqzClEFTkPuCU4AMwRzPkhClNzQthoGM0Rg7q0flZG5fVjF/L9m8TetY6Vk9odECQ7lgKBd2rmCFXnzMLCKICKUzEXGzcATctpGm+VQ7wbhJBc6mIgJtNMo/2S7tlRYSbwNgx3YbcjvkUOngZcJevyoe8xgFpdKUSgPLZu94751s3pjVsxTAGEVBNp1E4ifbdkAtvhACqOc+9hk7Y2X6rb9w/OkT1o7YK1cLxnvhACdgP9bVi3vGfDr82dPrx2/Ayl/TzmxAje2nGdr9yq0I5U+peCAEDTp3rYcGKVBmRC4FEz2cpani3IRtXZXYVlKrkS1jGbq1EgtEaQqGiLJhSMhMN5EefV0oO8tqkJV85MXjjirdOH6WDCgjU+FWDtx2s8+95/aWG7s/c95cGXdN0WCcxQ+EaBvCqGK2rw2C9TCmREQxwU4cnuIfoGQzm5aNE6LkiMkAKBVuNrdd7yUW8yqo5/7aZ92cQn+12DNv00MTeDcFuYLSwPljGLpFbcQLcibM0GNPu3Liz5Bck+dCYQwqG1qPK6X9zr2coKrmUHpmLYmgKY1Lr85cRu138czsxAyRkmyYczQ85eLsoVu4ZrZWolJW5DGzltc/EMs9dH8EbSYMZMxtPUaPz9DFGMA9vdo1WfbFIV4CwF+7aoqYdp3ypTaUg1MeFacwOIWBPVi598b69IHCkIlNjyjNRA0Ro0GV3Bi9xd2hoZhcLHkgnm6MMug8Rx3d5vXzASa/CblzBMagjRV0Vf11F/SWYuguDMyYo+KMn/3Jb+dZ4GgC9wb2uwugBAaAf4Z9SnzK4kcxZgKMgH/7OcPf/9e/zOWN99heOzHkpSEz9qWvTtQqeGmZ6Nx5eOGuPOaTP/ot/Mln4dSlMbGIuLJ5Bfgb//TLfO6lt7kcuncSV/5mSflbIj32WdDH5oI749f5T5/4i3wAOBXQbmESo9VU0Ku+dV2hOAd+6jOv8PGf+yLFM1/Pk8klYMiLwgpaL19ER2Gma0KIgoHOuTd+hU/98Lfz4efhyMCg7olqSVyhcSvXRN/OD5EM3gZ+4BN/wC/83ltcHp+A1igf+VW8N81TpUdt15OZfylcXguqpj853l4HJYaMETedN7brAirAzhGzKzKAQWptsS9vZsp7+VwxyHLG44mNoaWkQFGglooZoCTHuJUvMykwjDHqitIIxobpvovaWtbSgnPI5m3uerFdg/PnDFtOYzIKFAMDWWlfzEUZ109r5wdWmsOqIiDSoA9glzTYO0AZtJmQhYnVfsPGzlbOM5l2QfnnOezrFPerobLeeTnOGwTBjkiJ/WMevqdkPXzKwvz5WmlTM307PzZ/hCiNQU9/8wKmq3VtgkYPfWjMvXj4Lr7EzlHBTG2Uqu6dWoFUm7ARUYv/3ypNSMS6dbvu+btAzOzn6lUWY68Ld9evyR3i46dWFeZ/XNmAWDdCmPglGfG7wiCnMgfrnt83jBub4c1R9a421z0aOZBrkVeuQUKth3beZgWP87ThBxvNBhk1E/4GUUffdZJIdKJXgl4Wfj5dr66JVWkUtOxoXY6w92Eq6iXX19F/C1FjFKfa0Mw3c2Y+PHAvJ7XWskmcoyFW9vhusTjWDbvMqiw+Lj5/Ae8tlnmNfRKlKY6d4zi6jqVlsCuq0po8cmIVeiHoRGJTJEEfIE9zpW5tTuGmiaPk60YcA8exsCfOZ9f8To/te8xcQThmSEfWFpf/rsWWSPSTpOKWeE9hOyxW8Z27Yer1W/ay9Ml7h71pq/5tn17USFV6e5GwJQh21BjoqSaqujepCS1i2hzTls7XEqYjGn3S44hlIUwKu0T9vqVod7g9ulCaifYz8MNZ+OvRGEPvYjw0zgN6pnlbev04Go1t8/jYTolGLq+YlHAxclPFiLxKkBIriMUx3LGVS6wupvbbjble5rGVYXJ1Pn1EcVP9YiEvH3fuLlVhGaCdmx1fnXN0klNmA/vXYbMj0NFk4yXOoYnlat4xVWW9Mda88MIUoaOb6JN7TG7e4C3gAfA6KjCm9gbwBqrRwvPD/Y9Q2D8GvB0MGn10iwfkPATONbzp0u3z8BrwGorXUNyPLM5vbPeB1zU8BorBMVdFMR2LTou/VNxF2I1TsKYr37gb+gt779z2Rsu4YR7xzOgrfPanv49ngbv+C7HeY10maB4Cn/rsy/yDT3+JxzeeZSIj+6UbE62WNDeCBjVAYRiaEaKgPLlH+egNPvi+Y+4dlahs6CrGEs8Aj//WdRfuFq/zz3/427gdXiIqd19KsvgVVMkluNa5gn//6w/4zK/9AU8uFKMxZEcnlAqMLmxMK7P1R3Q8gjHeju6mGHNyfMXg1l1+7f++zYOrAUUhiPjVspitlzI9Kc5gaVtId8zs7xTa9mmQt5xTmATtBK0HgGEoF5SiKM0x5DlDeeymZOUgGu2mC21S0O8cv8wXfvIv8K4tCfqhgo//9zf51Kf/F1flEUbdYGxsi1RmdkaOEfvATq/TIOLwe6VGaH2GznMYPMOTJ5eooZ9sfOJi6M0IOk5Vj/GJj21HuIVppkWe50DOmDtccofSrfxTiqIwMCmFq4mZWmFY2Yxxd1WB1eC/aiyl4FolcKWPuchOGGlr4/wml/lNxvomY30DowegFbKCGX1Eoe4yLm8zvlAMshPEr0OYB3OxfDi++rNfnddEhDLAGLDLVhmdgbFrSiA2BrR/G33+hTB8sfH7VjK1Vh03Ytwk4FLlTJT9tEtzDRGVI1pTaii0Xe1IAFFmLn8L23p+u1Q5Qo6eLuzjy7Ww5bghkqBbYGel2wUGS4Vr6gyZGTMsLxjICCgotKHQhjKzZgLz+1ayDU4ircWFdhrXm4NfRHP2vWiblklWYzoyt7/QBegLlLqYX8tQDINJwbAYozYk6iTorri4za/kpN1CCGaLovMeflto5n9iFmVm95t7hwr7jeMhutF2EBaJsjF16Mn99Di7Aqlvi6pZ8nqzQOOs7/lmZXH//mmMFldiPt+a0gwQM7BtrikR540nGiZaI2En9HQuY7AwRTjHsaP5JYV9tYc15rfj3IfHNhm4ZbTddumT7+rXLoCZ2xVb66wm3XYBzRzDMYWcMNGaQunpeROV2/LzC80ot7yEWzfFLoxpXwjbsDkFHDyxZFxsqP2DHT9Y69lUDGJXWd0Fc2sGOpv6LInSGAu4Iv3BlREZIuSzJdfEPiSl1i3WRWnP5q6USPSAJOjEQbE1QYfjP9rGP5slbAKfHhYb/2tWAtO+6DiUaUf7I3fAmn3qy9nahRN9YmuCrusdqaPrrO9DJyy7LuOB4x6MsCdjPaIr+t4IbxEL9d9w/KbYmqBXISz87WU5ccj0Zjx06MX9ZVfzMN1irn3RtfzqYmK/HZdTfPwy2wu1nnq9VK1+5hYwgZg71HViTXy38yHQK0F7/HM7/5IYxXCJSqpat42VVhwHd4qJt5KiBXop6MR6PM2tWy8F7RN1SE3hRpj20S40X91Z5Rrxz91zP31vmBWv3e3oLaOTgBNVTH9gaabdUYnENaG3gk6eOjFFtX+R7M146Lk+bvfpGxr71IVb238O6/rfN8Wmy6//dKy/Tj0oM1pceXe0zOpTx2wJskQTST+Jg8IJun2MsivSk7Y6T7M3b4yhV6VrDNp9bbtEFVXvH5txDtEVG/qhu9b/plhMSaJ3bHtdjkNia4Ku6x2pI42HboH/6TS0nRGNxWgYy9G1/jfF1gS9CmEkv1hEiUQzjYKui4Xi7XWZ6+N2n6FPeNqJ/OPC/sZYORy7scF66xtLy2DXmKCsD7jME1ukV4L2eA904M6kE/5hj1uvnRLHzUti6H3RS0En1uNprtRe5t0naucv8j1GR+UR9AjPVeL033HMHPeOrNJTEvc9L+mH3hf9SUlQaYnEqvRK0InEuvRW0MlT745DevluFHTdLz7x9rrM9XG7z6oYcVfU5Xtf1MXMU5pi5oiqPu1DoLJs9kVtZSUSLUn6SRwUvRV0bxOW6DWNa9utSt0YkDrSeOgWxHFyaFsniuIb+qG71v+mcClJ0WviMNiairv2EqTx0C2Iey6W9GJsnmi8X8NYjq71vym2JuhVCLuRFosokWimMYaui4Xi7XWZ6+N2n/vsK63L976I/OMiscduiLHDiPiQ6FV+TFD2FXWQ2BI7i1p2QK8E7fEeqMa5PJX4h72q9ar02NsgjpuXxND7opeCTiRWpZeC9ok6pKZwXXRUHmEMvLNKjPuel/RD74v+pCSotERiVXol6ERiXXor6OSpd8chvXw3rm1X94tPvL0uc33c7nPnMWKPaYyZ437nuF86Yuc9JDuismz2RW1lJRItSfpJHBS9FXRvE5boNVvTTdexEGk8dAviODm0rRNF8Q390F3rf1MspiSRuMZsTdB1vSN1pPHQLYh7Lpb0YmyeaPRIw1iOrvW/KbYm6FUIu5EWiyiRaCaNh65hXx6mjsg/LhJ77IYYO4yID4le5ccEZV9RB4ktsbOoZQf0StAe74FqnMtTiX/Yq1qvSo+9DeK4eUkMvS96KehEYlV6KWifqENqCtdFR+URxsA7q8S473lJP/S+6E9KgkpLJFalV4JOJNalt4JOnnp3HNLLdxoPXUNd//u+aIyZ437nuF86Yuc9JDuismz2RW1lJRItSfpJHBRO0P1rfNKTlliFxhh6VbrGoGk8dAviODm0rRNF8Q390F3rf1MspiSRuMZsTdB1vSN1pPHQLYh7Lpb0YmyeaPRIw1iOrvW/KbYm6FUII/nFIkokmmkUdF0sFG+vy1wft/s81L7SVYj84yKxx26IscOI+JDoVX5MUPYVdZDYEjuLWnZArwTt8R6oxrk8lfiHvar1qvTY2yCOm5fE0Puil4JOJFall4L2iVqrKVwSP15HdFQeYQy8s0qM+56X9EPvi/6kJKi0RGJVeiXoRGJdkqAThxSZNQu67hefeHsd2hRm41t9Q7/rAmp54uvy3Za6/vtVaYyZ4/zH/dIRS8vyGlNZNonEdSUJOnFQ9FbQFa1kItFI49p2u2JunIj7XBozNhHEk5XnN8TQvSSOkzu8M1S9g/hT28XRURTf0A+96XeItriUrCybjbKrVIRDVa8DWjbfYu1QYztlF/rpGWW8Yyus20vSPyIf3zCWY1/574mgNUI+1xzahBkQu1djFkOQDk2uxZ9pguYStCxWSJ8wqkMWa4grelFjwRFhCFERTvSZxhi6LhaKt9dDUzCkDLUpgDFgCiiLqbBbW+w9ZFY5s/mLikwKMin6L2pY9IrLLC6PqVOwBgblbOYgApcxjY2Dz2tAr1I5J6n4YQm9cSevPI/yYncVJ+hrE1OH8tw8gZjntq8XPUmxQVOgw6ZQu2pTgNLW5gq9vVnvBqgx4L2xBpVjspxS55S6J0VRgwHEPYA2TzOL81tn8Tn+egsPyELIoRdbvdh6Qi9qUWHQakwWf6EBHYg5/jm3pQlQKCg16FC4yt1j4cb9Jm6gmrx2/H18vt3pyviaxcwxPUm9oZxccuq2FFAilCgKFIVSFAoKVrOx69swN04p9ADRmYvJC9AFqGLqZXb9Vt4GUVaQZWRhCGKAUqpt4bgKGw5ziqJkPBohIlPV960smuiFoAWNOrnDW8AV8DbwiIyHZDxkwEMyzmAtexM4z48x+ZBxYV+GoAA1cqHIMh+3XwqVcx7k5ZGzh8789pmqttrjnV0AD59ccXV1xent2/Yl/JrSC0Ff6SFv5/d4A3gdOAfuO3vF2X333Sr2hrvmA8l5IgNu3rqDFoOSEchjkIteC3qsjnkQlMmrwb99GYXbVRYfE17jAaBOjjg9vYkxJYPjG72LjduinvvYZ+T+8AVKfNviM2E/1bQ7y2rfN0G+y24jTZJMIJtwM7/gHeVD9OQRRWEQckoXP2dlHp/ViE9jkcH4SPH2kwJufj2MB+RDhXBJqc/tseYOyHAz+dkgSimGcsGt8k2OzQWq5if7cCm1Kpb15BRqyCS7jbpxj8cjGJUatHuxkKAbcMk1th17ex36V1iDRqYdBYZBXvKRF49Rz33sv8j94dfWCnr2uc0E2wJTFByZMYpi9gC5T7VCgflKNgpKbShVjpFjhNx13xWI90KSbzmPq6MoGJgxGdsJBQRty4bcCoXcvYiHgt4v10zQm6ftjz5988j9wdf3/sVMB0FfL5UmEg0kQScOiiToFdnsWJYeUvnrS/9Jgk4cFAcr6Hg8bp0larim/dAHK+jE08nexkPv+/x1SR6+nyxXcyJxzUiCThwUSdCJg0LXratQx75j1+tC3btHYru0V3IicQ2oEbRZ+Cruv933W/6+799EX8rp0JjNiaxGu0lOKPETlsLOdD+iKZHYL1VOQYlBidNvMbZSf+977lCM3uJILhjIKBjQPyOJ2hLHxSlG3gV2rDzTVm/mZDWGgYw4kUsG5SXm8hz9DS++h1tDO+XSjjG1h85YXcxxpVcJoGpfX4jTrGvMH5vYNJFzDby0KLueihf3zczw/hefRX3yt0R+/N/8T16enCL6ZLZC0UIFxQP+F4krtWlaUEzdNKGq5qaK+P7rEqe/7tGelkzLdCbaMV/vrvSVW8YNpstb5HLJ1x4/5u/+1T+D/qYX4G4+IpeiuftuOljFNwMzm65I5ExH27H5JU/iffFxKD9De7nF91/X4rTYmRLB/cQaQT7ic5KtZ7beI2KNKk1GwTvyEd/0AqgvjUQ++V//H//iV77KG2cZ6t49RFTgj3wlun9XeaHIkzV5ytjzxZ6t1iPX7W+4X1fi9MfpjR/7aem49NWmP9EZNbc2SFDyxQTEcOPkiHvlA37qr3+YP/U1oM5F5AHw/X/vc3zhlSvGwztccIwwsCfKGCVmoy+GsWBaC6DuuA0LOiZObyzwJOTtosS2fjZmHgJwfJQj5w8YXL7Fd33oBX7iBz7AXQFlROQx8NUx/MhP/A9+9SuXjG8/RyEnAAzKJygMYz0Eui8lUIsXRVsRNB23ZVHH1/cin4q4KX2JNSgYmgtEaSb6FJQmN+fcK9/mQ+/R/JO/9RGeFTgxoEREBDgT+KMJ/J2f+V0+/+UzXhtllCpnaEbukicU7umow1du7NFi6jycJ77Oqp6vKR0x4X3ic+M0x6zipeN7JKrJZcyxuQBglB3bfuezl/m+P/sn+NHv/TreDbwrxy4P7PQMbkmoN4HfeBX+8b/6Rf7PS3/Eyb13UnLMxaUGaSdoKipLRwuk1Ik1FHe4rkbMsu88y0RYdf9l19oGy9L3tBPqR1NwOsi4PH+Tu6dH/LH33eX7v+db+dD74BngBNCuCbWCFtekahgBj90SWq9ewu99ZcIffvk1BuoUZeYFvUyMRBVWt+JPyLLz29B0fvyQeXw+4vO3Tdf0NXFo58/e2gzKlDz/7G2+4UV47g7cAu4CJWOGCDkDQPH/Adu/ujtZ0jk1AAAAAElFTkSuQmCC" alt=""><img src="/gamma/assets/a5eef313cede7ae3/arch-image.c452546da0d7b9f017f25960.webp" alt="">SSubITO/希悦登录</button>' : '') + '<form id="archAuth-form-login" autocomplete="on">' + (BDFZ_MODE ? '<div class="arch-auth-register-note" style="margin:0 0 2px;">未注册过账户的请点击“注册”</div>' + '<label for="archAuth-login-username">用户名 / 姓名 / 学工号</label>' + '<input type="text" id="archAuth-login-username" autocomplete="username" placeholder="用户名、姓名或学工号" required>' : '<div class="arch-auth-register-note" style="margin:0 0 2px;">未注册过账户的请点击“注册”</div>' + '<label for="archAuth-login-username">用户名 / 邮箱</label>' + '<input type="text" id="archAuth-login-username" autocomplete="username" placeholder="用户名或邮箱" required>') + '<label for="archAuth-login-password">密码</label>' + '<input type="password" id="archAuth-login-password" autocomplete="current-password" required>' + '<button type="submit" class="arch-auth-primary" id="archAuth-btn-login">登 录</button>' + '</form>' + '</div>' + '<div id="archAuth-register-panel" style="display:none">' + (BDFZ_MODE ? '<div id="archAuth-register-choice">' + '<button type="button" class="arch-auth-menu-btn arch-auth-sso-btn" id="archAuth-sso-register" style="margin:0 0 14px;">希悦/SSubITO 快捷注册</button>' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-reg-usin-toggle">学工号注册</button>' + '<div class="arch-auth-register-note">教师学工号也支持注册。</div>' + '</div>' + '<div id="archAuth-register-form" style="display:none">' + '<form id="archAuth-form-register" autocomplete="off">' + '<label for="archAuth-reg-name">姓名</label>' + '<input type="text" id="archAuth-reg-name" autocomplete="name" required>' + '<label for="archAuth-reg-usin">学号或教职工号</label>' + '<input type="text" id="archAuth-reg-usin" autocomplete="off" required>' + '<label for="archAuth-reg-phone">手机号后四位</label>' + '<input type="text" id="archAuth-reg-phone" autocomplete="off" inputmode="numeric" maxlength="4" required>' + '<label for="archAuth-reg-username">用户名</label>' + '<input type="text" id="archAuth-reg-username" autocomplete="off" required>' + '<label for="archAuth-reg-password">密码（至少 6 位）</label>' + '<input type="password" id="archAuth-reg-password" autocomplete="new-password" required>' + '<label for="archAuth-reg-confirm">确认密码</label>' + '<input type="password" id="archAuth-reg-confirm" autocomplete="new-password" required>' + '<button type="submit" class="arch-auth-primary" id="archAuth-btn-register">注 册</button>' + '</form>' + '<div class="arch-auth-register-note">注册将通过学校服务器核实姓名、学号与手机号后四位，请如实填写</div>' + '</div>' : '<form id="archAuth-form-register" autocomplete="off">' + '<label for="archAuth-reg-email">邮箱</label>' + '<div style="display:flex;gap:8px;align-items:center;">' + '<input type="email" id="archAuth-reg-email" autocomplete="email" placeholder="用于接收验证码的邮箱" required style="flex:1;">' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-reg-sendcode" style="flex-shrink:0;width:auto;padding:11px 16px;margin:0;">发送验证码</button>' + '</div>' + '<label for="archAuth-reg-code">邮箱验证码</label>' + '<input type="text" id="archAuth-reg-code" autocomplete="off" inputmode="numeric" maxlength="6" placeholder="6 位数字验证码" required>' + '<label for="archAuth-reg-username">用户名</label>' + '<input type="text" id="archAuth-reg-username" autocomplete="off" required>' + '<label for="archAuth-reg-password">密码（至少 6 位）</label>' + '<input type="password" id="archAuth-reg-password" autocomplete="new-password" required>' + '<label for="archAuth-reg-confirm">确认密码</label>' + '<input type="password" id="archAuth-reg-confirm" autocomplete="new-password" required>' + '<button type="submit" class="arch-auth-primary" id="archAuth-btn-register">注 册</button>' + '</form>' + '<div class="arch-auth-register-note">仅支持 126、163、QQ 邮箱注册，验证码 10 分钟内有效</div>') + '</div>' + '<div id="archAuth-recover-panel" style="display:none">' + (BDFZ_MODE ? '<div id="archAuth-recover-choice">' + '<button type="button" class="arch-auth-menu-btn arch-auth-sso-btn" id="archAuth-sso-recover" style="margin:0 0 14px;">希悦/SSubITO 快捷验证</button>' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-rec-usin-toggle">学工号核验</button>' + '</div>' + '<div id="archAuth-recover-form" style="display:none">' + '<form id="archAuth-form-recover" autocomplete="off">' + '<label for="archAuth-rec-name">姓名</label>' + '<input type="text" id="archAuth-rec-name" autocomplete="name" required>' + '<label for="archAuth-rec-usin">学工号</label>' + '<input type="text" id="archAuth-rec-usin" autocomplete="off" required>' + '<label for="archAuth-rec-phone">手机尾号</label>' + '<input type="text" id="archAuth-rec-phone" autocomplete="off" inputmode="numeric" maxlength="4" required>' + '<button type="submit" class="arch-auth-primary" id="archAuth-btn-recover">核验身份</button>' + '</form>' + '<div class="arch-auth-register-note">核验通过后将显示账户名，并允许修改用户名或密码</div>' + '</div>' : '<form id="archAuth-form-recover" autocomplete="off">' + '<label for="archAuth-rec-email">注册邮箱</label>' + '<div style="display:flex;gap:8px;align-items:center;">' + '<input type="email" id="archAuth-rec-email" autocomplete="email" placeholder="注册时使用的邮箱" required style="flex:1;">' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-rec-sendcode" style="flex-shrink:0;width:auto;padding:11px 16px;margin:0;">发送验证码</button>' + '</div>' + '<label for="archAuth-rec-code">邮箱验证码</label>' + '<input type="text" id="archAuth-rec-code" autocomplete="off" inputmode="numeric" maxlength="6" placeholder="6 位数字验证码" required>' + '<button type="submit" class="arch-auth-primary" id="archAuth-btn-recover">验证邮箱</button>' + '</form>' + '<div class="arch-auth-register-note">验证通过后将显示账户名，并允许修改用户名或密码</div>') + '</div>' + '<div id="archAuth-recover-result-panel" style="display:none">' + '<div class="arch-auth-login-title">找回成功</div>' + '<div class="arch-auth-info">账户名：<b id="archAuth-rr-name"></b></div>' + '<div class="arch-auth-menu-list">' + '<button class="arch-auth-menu-btn" id="archAuth-rr-username-btn" type="button">修改用户名</button>' + '<button class="arch-auth-menu-btn" id="archAuth-rr-password-btn" type="button">修改密码</button>' + '</div>' + '<div id="archAuth-rr-username-form" style="display:none">' + '<label for="archAuth-rr-new-username">新用户名</label>' + '<input type="text" id="archAuth-rr-new-username" autocomplete="off">' + '<button type="button" class="arch-auth-primary" id="archAuth-rr-username-submit">确认修改</button>' + '</div>' + '<div id="archAuth-rr-password-form" style="display:none">' + '<label for="archAuth-rr-new-password">新密码（至少 6 位）</label>' + '<input type="password" id="archAuth-rr-new-password" autocomplete="new-password">' + '<label for="archAuth-rr-new-confirm">确认新密码</label>' + '<input type="password" id="archAuth-rr-new-confirm" autocomplete="new-password">' + '<button type="button" class="arch-auth-primary" id="archAuth-rr-password-submit">确认修改</button>' + '</div>' + '</div>' + '</div>' + '<div id="archAuth-user-view" style="display:none">' + '<div class="arch-auth-info">用户名：<b id="archAuth-uv-name"></b></div>' + (BDFZ_MODE ? '<div class="arch-auth-info">姓名：<b id="archAuth-uv-student-name"></b></div>' + '<div class="arch-auth-info">学号：<b id="archAuth-uv-usin"></b></div>' : '<div class="arch-auth-info">邮箱：<b id="archAuth-uv-email"></b></div>') + '<div class="arch-auth-menu-list">' + '<button class="arch-auth-menu-btn" id="archAuth-btn-settings" type="button">账号设置</button>' + '<button class="arch-auth-menu-btn arch-auth-danger-btn" id="archAuth-btn-delete-account" type="button">注销账号</button>' + '<button class="arch-auth-menu-btn arch-auth-gray-btn" id="archAuth-btn-logout" type="button">退出登录</button>' + '</div>' + '</div>' + '<div id="archAuth-settings-view" style="display:none">' + '<div class="arch-auth-panel-title">账号设置</div>' + '<div class="arch-auth-menu-list">' + '<button class="arch-auth-menu-btn" id="archAuth-btn-settings-password" type="button">修改密码</button>' + '<button class="arch-auth-menu-btn" id="archAuth-btn-settings-username" type="button">修改用户名</button>' + '<button class="arch-auth-menu-btn arch-auth-gray-btn" id="archAuth-btn-settings-back" type="button">返回</button>' + '</div>' + '</div>' + '<div id="archAuth-settings-form-view" style="display:none">' + '<div class="arch-auth-panel-title" id="archAuth-settings-form-title">修改密码</div>' + (BDFZ_MODE ? '<div id="archAuth-settings-choice">' + '<button type="button" class="arch-auth-menu-btn arch-auth-sso-btn" id="archAuth-sso-verify" style="margin:0 0 14px;">希悦/SSubITO 快捷验证</button>' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-vf-usin-toggle">学工号身份核验</button>' + '</div>' : '') + '<form id="archAuth-form-identity" autocomplete="off"' + (BDFZ_MODE ? ' style="display:none"' : '') + '>' + (BDFZ_MODE ? '<label for="archAuth-vf-name">姓名</label>' + '<input type="text" id="archAuth-vf-name" autocomplete="name" required>' + '<label for="archAuth-vf-usin">学工号</label>' + '<input type="text" id="archAuth-vf-usin" autocomplete="off" required>' + '<label for="archAuth-vf-phone">手机尾号</label>' + '<input type="text" id="archAuth-vf-phone" autocomplete="off" inputmode="numeric" maxlength="4" required>' : '<label for="archAuth-vf-code">邮箱验证码（发送至当前账户邮箱）</label>' + '<div style="display:flex;gap:8px;align-items:center;">' + '<input type="text" id="archAuth-vf-code" autocomplete="off" inputmode="numeric" maxlength="6" placeholder="6 位数字验证码" required style="flex:1;">' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-vf-sendcode" style="flex-shrink:0;width:auto;padding:11px 16px;margin:0;">发送验证码</button>' + '</div>') + '<div id="archAuth-vf-password-fields">' + '<label for="archAuth-vf-new-password">新密码（至少 6 位）</label>' + '<input type="password" id="archAuth-vf-new-password" autocomplete="new-password">' + '<label for="archAuth-vf-new-confirm">确认新密码</label>' + '<input type="password" id="archAuth-vf-new-confirm" autocomplete="new-password">' + '</div>' + '<div id="archAuth-vf-username-fields" style="display:none">' + '<label for="archAuth-vf-new-username">新用户名</label>' + '<input type="text" id="archAuth-vf-new-username" autocomplete="off">' + '</div>' + '<button type="submit" class="arch-auth-primary" id="archAuth-btn-settings-submit">确认修改</button>' + '</form>' + '</div>' + '<div id="archAuth-delete-view" style="display:none">' + '<div class="arch-auth-panel-title">注销账号</div>' + '<div class="arch-auth-recover-note">注销后账户将被永久删除，不可恢复</div>' + '<form id="archAuth-form-delete" autocomplete="off">' + (BDFZ_MODE ? '<label for="archAuth-del-name">姓名</label>' + '<input type="text" id="archAuth-del-name" autocomplete="name" required>' + '<label for="archAuth-del-usin">学工号</label>' + '<input type="text" id="archAuth-del-usin" autocomplete="off" required>' + '<label for="archAuth-del-phone">手机尾号</label>' + '<input type="text" id="archAuth-del-phone" autocomplete="off" inputmode="numeric" maxlength="4" required>' : '<label for="archAuth-del-code">邮箱验证码（发送至当前账户邮箱）</label>' + '<div style="display:flex;gap:8px;align-items:center;">' + '<input type="text" id="archAuth-del-code" autocomplete="off" inputmode="numeric" maxlength="6" placeholder="6 位数字验证码" required style="flex:1;">' + '<button type="button" class="arch-auth-menu-btn" id="archAuth-del-sendcode" style="flex-shrink:0;width:auto;padding:11px 16px;margin:0;">发送验证码</button>' + '</div>') + '<button type="submit" class="arch-auth-danger" id="archAuth-btn-delete-submit">确认注销</button>' + '<button type="button" class="arch-auth-menu-btn arch-auth-gray-btn" id="archAuth-btn-delete-back">返回</button>' + '</form>' + '</div>' + '<div class="arch-auth-msg" id="archAuth-msg"></div>' + '</div>';
                        document.body.appendChild(overlay);
                        authOverlay = overlay;
                        disposeAuthWallpaper = window.ArchWallpaper?.openAccount(overlay, Number(window.bdfzmode));

                        const $id = (id) => overlay.querySelector('#' + id);
                        const msgEl = $id('archAuth-msg');
                        let settingsMode = '';

                        let settingsSsoToken = '';

                        function showMsg(text, isError) {
                            msgEl.textContent = text || '';
                            msgEl.className = 'arch-auth-msg' + (text ? (isError ? ' arch-auth-error' : ' arch-auth-ok') : '');
                        }

                        function showView(name) {
                            overlay.dataset.authView = name;
                            $id('archAuth-auth-view').style.display = name === 'auth' ? '' : 'none';
                            $id('archAuth-user-view').style.display = name === 'user' ? '' : 'none';
                            $id('archAuth-settings-view').style.display = name === 'settings' ? '' : 'none';
                            $id('archAuth-settings-form-view').style.display = name === 'settings-form' ? '' : 'none';
                            $id('archAuth-delete-view').style.display = name === 'delete' ? '' : 'none';
                        }

                        function showUserView() {
                            showView('user');
                            const u = user || {};
                            $id('archAuth-uv-name').textContent = u.username || '';
                            if (BDFZ_MODE) {
                                const sn = $id('archAuth-uv-student-name');
                                if (sn)
                                    sn.textContent = u.student_name || '';
                                const us = $id('archAuth-uv-usin');
                                if (us)
                                    us.textContent = u.usin || '';
                            } else {
                                const em = $id('archAuth-uv-email');
                                if (em)
                                    em.textContent = u.email || '';
                            }
                            showMsg('', false);
                        }

                        let authBackHandler = null;
                        const archBackBtn = $id('archAuth-back');
                        if (archBackBtn)
                            archBackBtn.addEventListener('click', () => {
                                if (authBackHandler)
                                    authBackHandler();
                            }
                            );
                        function setAuthBack(fn) {
                            authBackHandler = fn || null;
                            if (archBackBtn)
                                archBackBtn.style.display = fn ? 'block' : 'none';
                        }
                        function toggleSubView(choiceId, formId, showForm) {
                            const choice = $id(choiceId);
                            const form = $id(formId);
                            if (!choice || !form)
                                return;
                            choice.style.display = showForm ? 'none' : '';
                            form.style.display = showForm ? '' : 'none';
                        }
                        function showRegisterChoice() {
                            toggleSubView('archAuth-register-choice', 'archAuth-register-form', false);
                            setAuthBack(null);
                        }
                        function showRegisterForm() {
                            toggleSubView('archAuth-register-choice', 'archAuth-register-form', true);
                            setAuthBack(showRegisterChoice);
                        }
                        function showRecoverChoice() {
                            toggleSubView('archAuth-recover-choice', 'archAuth-recover-form', false);
                            setAuthBack(null);
                        }
                        function showRecoverForm() {
                            toggleSubView('archAuth-recover-choice', 'archAuth-recover-form', true);
                            setAuthBack(showRecoverChoice);
                        }
                        function showSettingsChoice() {
                            if (!$id('archAuth-settings-choice'))
                                return;
                            toggleSubView('archAuth-settings-choice', 'archAuth-form-identity', false);
                            setAuthBack(null);
                        }
                        function showSettingsForm() {
                            if (!$id('archAuth-settings-choice'))
                                return;
                            toggleSubView('archAuth-settings-choice', 'archAuth-form-identity', true);
                            setAuthBack(showSettingsChoice);
                        }

                        function wireSendCodeBtn(btnId, getEmail, purpose) {
                            const btn = $id(btnId);
                            if (!btn)
                                return;
                            btn.addEventListener('click', async () => {
                                const email = getEmail ? getEmail() : '';
                                if (getEmail && !email) {
                                    showMsg('请先填写邮箱地址', true);
                                    return;
                                }
                                if (getEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                                    showMsg('请填写正确的邮箱地址', true);
                                    return;
                                }
                                btn.disabled = true;
                                const r = await acctApi('send_code', {
                                    purpose: purpose,
                                    email: email
                                });
                                if (r.success) {
                                    showMsg(r.message || '验证码已发送', false);
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('不要忘记检查垃圾邮箱~', false, 3000);
                                    let left = 60;
                                    btn.textContent = left + ' 秒后重发';
                                    const timer = setInterval( () => {
                                        left--;
                                        if (left <= 0) {
                                            clearInterval(timer);
                                            btn.disabled = false;
                                            btn.textContent = '发送验证码';
                                        } else {
                                            btn.textContent = left + ' 秒后重发';
                                        }
                                    }
                                    , 1000);
                                } else {
                                    btn.disabled = false;
                                    showMsg(r.error || '验证码发送失败', true);
                                }
                            }
                            );
                        }
                        if (!BDFZ_MODE) {
                            wireSendCodeBtn('archAuth-reg-sendcode', () => $id('archAuth-reg-email').value.trim(), 'register');
                            wireSendCodeBtn('archAuth-rec-sendcode', () => $id('archAuth-rec-email').value.trim(), 'recover');
                            wireSendCodeBtn('archAuth-vf-sendcode', null, 'settings');
                            wireSendCodeBtn('archAuth-del-sendcode', null, 'settings');
                        }

                        const TAB_MODES = ['login', 'register', 'recover'];
                        let activeTabIndex = 0;
                        let tabDragSuppress = 0;

                        let ssoGuardUntil = 0;
                        function switchTab(mode) {
                            overlay.dataset.authTab = mode;
                            const idx = TAB_MODES.indexOf(mode);
                            activeTabIndex = idx;
                            $id('archAuth-tab-login').classList.toggle('arch-auth-active', mode === 'login');
                            $id('archAuth-tab-register').classList.toggle('arch-auth-active', mode === 'register');
                            $id('archAuth-tab-recover').classList.toggle('arch-auth-active', mode === 'recover');
                            $id('archAuth-login-panel').style.display = mode === 'login' ? '' : 'none';
                            $id('archAuth-register-panel').style.display = mode === 'register' ? '' : 'none';
                            $id('archAuth-recover-panel').style.display = mode === 'recover' ? '' : 'none';
                            $id('archAuth-recover-result-panel').style.display = 'none';
                            if (mode === 'register')
                                showRegisterChoice();
                            if (mode === 'recover')
                                showRecoverChoice();
                            const slider = overlay.querySelector('#archAuth-tabs .arch-auth-tabs-slider');
                            if (slider) {
                                slider.style.transition = '';
                                slider.style.transform = 'translateX(' + (idx * 100) + '%)';
                            }
                            ssoGuardUntil = Date.now() + 500;
                            showMsg('', false);
                        }
                        function showAuthView() {
                            showView('auth');
                            switchTab('login');
                        }
                        $id('archAuth-tab-login').addEventListener('click', () => {
                            if (Date.now() < tabDragSuppress)
                                return;
                            switchTab('login');
                        }
                        );
                        $id('archAuth-tab-register').addEventListener('click', () => {
                            if (Date.now() < tabDragSuppress)
                                return;
                            switchTab('register');
                        }
                        );
                        $id('archAuth-tab-recover').addEventListener('click', () => {
                            if (Date.now() < tabDragSuppress)
                                return;
                            switchTab('recover');
                        }
                        );
                        (function initTabDrag() {
                            const tabs = $id('archAuth-tabs');
                            const slider = tabs.querySelector('.arch-auth-tabs-slider');
                            let drag = null;
                            function setFraction(f, animate) {
                                slider.style.transition = animate ? '' : 'none';
                                slider.style.transform = 'translateX(' + (f * 100) + '%)';
                            }
                            tabs.addEventListener('pointerdown', (e) => {
                                if (e.pointerType === 'mouse' && e.button !== 0)
                                    return;
                                drag = {
                                    startX: e.clientX,
                                    startIndex: activeTabIndex,
                                    moved: false
                                };
                                setFraction(activeTabIndex, false);
                                try {
                                    tabs.setPointerCapture(e.pointerId);
                                } catch (_) {}
                            }
                            );
                            tabs.addEventListener('pointermove', (e) => {
                                if (!drag)
                                    return;
                                const step = tabs.getBoundingClientRect().width / TAB_MODES.length;
                                const dx = e.clientX - drag.startX;
                                if (Math.abs(dx) > 6)
                                    drag.moved = true;
                                const f = Math.max(0, Math.min(TAB_MODES.length - 1, drag.startIndex + dx / step));
                                setFraction(f, false);
                            }
                            );
                            function finishDrag(e) {
                                if (!drag)
                                    return;
                                const rect = tabs.getBoundingClientRect();
                                const step = rect.width / TAB_MODES.length;
                                const f = Math.max(0, Math.min(TAB_MODES.length - 1, drag.startIndex + (e.clientX - drag.startX) / step));
                                const target = drag.moved ? Math.round(f) : Math.floor((e.clientX - rect.left) / step);
                                const wasMoved = drag.moved;
                                drag = null;
                                const finalIndex = Math.max(0, Math.min(TAB_MODES.length - 1, target));
                                if (wasMoved)
                                    tabDragSuppress = Date.now() + 100;
                                switchTab(TAB_MODES[finalIndex]);
                            }
                            tabs.addEventListener('pointerup', finishDrag);
                            tabs.addEventListener('pointercancel', finishDrag);
                        }
                        )();

                        if (BDFZ_MODE) {
                            const ssoBtnLogin = $id('archAuth-sso-login');
                            if (ssoBtnLogin)
                                ssoBtnLogin.addEventListener('click', () => {
                                    if (Date.now() < ssoGuardUntil)
                                        return;
                                    ssoStart('login');
                                }
                                );
                            const ssoBtnReg = $id('archAuth-sso-register');
                            if (ssoBtnReg)
                                ssoBtnReg.addEventListener('click', () => {
                                    if (Date.now() < ssoGuardUntil)
                                        return;
                                    ssoStart('register');
                                }
                                );
                            const ssoBtnRec = $id('archAuth-sso-recover');
                            if (ssoBtnRec)
                                ssoBtnRec.addEventListener('click', () => {
                                    if (Date.now() < ssoGuardUntil)
                                        return;
                                    ssoStart('recover');
                                }
                                );
                            const ssoBtnVerify = $id('archAuth-sso-verify');
                            if (ssoBtnVerify)
                                ssoBtnVerify.addEventListener('click', () => {
                                    if (Date.now() < ssoGuardUntil)
                                        return;
                                    ssoStart('verify', settingsMode);
                                }
                                );

                            const regUsinToggle = $id('archAuth-reg-usin-toggle');
                            if (regUsinToggle)
                                regUsinToggle.addEventListener('click', showRegisterForm);
                            const recUsinToggle = $id('archAuth-rec-usin-toggle');
                            if (recUsinToggle)
                                recUsinToggle.addEventListener('click', showRecoverForm);
                            const vfUsinToggle = $id('archAuth-vf-usin-toggle');
                            if (vfUsinToggle)
                                vfUsinToggle.addEventListener('click', () => {
                                    resetIdentityForm();
                                    showSettingsForm();
                                }
                                );
                        }

                        async function handleLoginSuccess(r) {
                            await completeLogin(r);
                        }

                        async function handleCredentialChangeSuccess(r, fallbackMsg) {
                            recoverToken = '';
                            clearLocalAccountState();
                            renderWidget();
                            await refreshAccountState();
                            if (returnToAppLocal(''))
                                return;
                            showAuthView();
                            showMsg((r && r.message) || fallbackMsg, false);
                        }

                        $id('archAuth-form-login').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            const username = $id('archAuth-login-username').value.trim();
                            const password = $id('archAuth-login-password').value;
                            if (!username || !password) {
                                showMsg('账号和密码不能为空', true);
                                return;
                            }
                            const btn = $id('archAuth-btn-login');
                            btn.disabled = true;
                            const r = await acctApi('login', {
                                username,
                                password
                            });
                            btn.disabled = false;
                            if (r.success)
                                await handleLoginSuccess(r);
                            else
                                showMsg(r.error || '登录失败', true);
                        }
                        );

                        $id('archAuth-form-register').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            const username = $id('archAuth-reg-username').value.trim();
                            const password = $id('archAuth-reg-password').value;
                            const confirm = $id('archAuth-reg-confirm').value;

                            if (ssoRegisterToken) {
                                if (!username || !password || !confirm) {
                                    showMsg('请设置用户名和密码', true);
                                    return;
                                }
                                if (password !== confirm) {
                                    showMsg('两次输入的密码不一致', true);
                                    return;
                                }
                                const sbtn = $id('archAuth-btn-register');
                                sbtn.disabled = true;
                                const sr = await acctApi('sso_register', {
                                    sso_token: ssoRegisterToken,
                                    username,
                                    password,
                                    confirm
                                });
                                sbtn.disabled = false;
                                if (sr.success)
                                    await handleLoginSuccess(sr);
                                else
                                    showMsg(sr.error || '注册失败', true);
                                return;
                            }
                            let payload;
                            if (BDFZ_MODE) {
                                const name = $id('archAuth-reg-name').value.trim();
                                const usin = $id('archAuth-reg-usin').value.trim();
                                const phone = $id('archAuth-reg-phone').value.trim();
                                if (!name || !usin || !phone || !username || !password || !confirm) {
                                    showMsg('请完整填写所有注册信息', true);
                                    return;
                                }
                                if (!/^\d{4}$/.test(phone)) {
                                    showMsg('手机号后四位为 4 位数字', true);
                                    return;
                                }
                                payload = {
                                    name,
                                    usin,
                                    phone,
                                    username,
                                    password,
                                    confirm
                                };
                            } else {
                                const email = $id('archAuth-reg-email').value.trim();
                                const code = $id('archAuth-reg-code').value.trim();
                                if (!email || !code || !username || !password || !confirm) {
                                    showMsg('请完整填写邮箱、验证码、用户名和密码', true);
                                    return;
                                }
                                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                                    showMsg('请填写正确的邮箱地址', true);
                                    return;
                                }
                                if (!/@(126\.com|163\.com|qq\.com)$/i.test(email)) {
                                    showMsg('仅支持 126、163 或 QQ 邮箱注册', true);
                                    return;
                                }
                                if (!/^\d{6}$/.test(code)) {
                                    showMsg('验证码为 6 位数字', true);
                                    return;
                                }
                                payload = {
                                    email,
                                    code,
                                    username,
                                    password,
                                    confirm
                                };
                            }
                            if (password !== confirm) {
                                showMsg('两次输入的密码不一致', true);
                                return;
                            }
                            const btn = $id('archAuth-btn-register');
                            btn.disabled = true;
                            const r = await acctApi('register', payload);
                            btn.disabled = false;
                            if (r.success)
                                await handleLoginSuccess(r);
                            else
                                showMsg(r.error || '注册失败', true);
                        }
                        );

                        $id('archAuth-form-recover').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            let payload;
                            if (BDFZ_MODE) {
                                const name = $id('archAuth-rec-name').value.trim();
                                const usin = $id('archAuth-rec-usin').value.trim();
                                const phone = $id('archAuth-rec-phone').value.trim();
                                if (!name || !usin || !phone) {
                                    showMsg('请填写姓名、学工号和手机尾号', true);
                                    return;
                                }
                                if (!/^\d{4}$/.test(phone)) {
                                    showMsg('手机尾号为 4 位数字', true);
                                    return;
                                }
                                payload = {
                                    name,
                                    usin,
                                    phone
                                };
                            } else {
                                const email = $id('archAuth-rec-email').value.trim();
                                const code = $id('archAuth-rec-code').value.trim();
                                if (!email || !code) {
                                    showMsg('请填写邮箱和验证码', true);
                                    return;
                                }
                                if (!/^\d{6}$/.test(code)) {
                                    showMsg('验证码为 6 位数字', true);
                                    return;
                                }
                                payload = {
                                    email,
                                    code
                                };
                            }
                            const btn = $id('archAuth-btn-recover');
                            btn.disabled = true;
                            const r = await acctApi('recover', payload);
                            btn.disabled = false;
                            if (r.success) {
                                recoverToken = r.recover_token || '';
                                $id('archAuth-rr-name').textContent = r.username || '';
                                $id('archAuth-recover-panel').style.display = 'none';
                                $id('archAuth-recover-result-panel').style.display = '';
                                setAuthBack(null);
                                showMsg('身份核验通过', false);
                            } else {
                                showMsg(r.error || '核验失败', true);
                            }
                        }
                        );

                        $id('archAuth-rr-username-btn').addEventListener('click', function() {
                            $id('archAuth-rr-username-form').style.display = '';
                            $id('archAuth-rr-password-form').style.display = 'none';
                            if (this.parentElement)
                                this.parentElement.style.display = 'none';
                        });
                        $id('archAuth-rr-password-btn').addEventListener('click', function() {
                            $id('archAuth-rr-password-form').style.display = '';
                            $id('archAuth-rr-username-form').style.display = 'none';
                            if (this.parentElement)
                                this.parentElement.style.display = 'none';
                        });
                        $id('archAuth-rr-username-submit').addEventListener('click', async () => {
                            const username = $id('archAuth-rr-new-username').value.trim();
                            if (!username) {
                                showMsg('请输入新用户名', true);
                                return;
                            }
                            const btn = $id('archAuth-rr-username-submit');
                            btn.disabled = true;
                            const r = await acctApi('recover_update', {
                                type: 'username',
                                username,
                                recover_token: recoverToken
                            });
                            btn.disabled = false;
                            if (r.success)
                                await handleCredentialChangeSuccess(r, '用户名已修改，请重新登录');
                            else
                                showMsg(r.error || '修改失败', true);
                        }
                        );
                        $id('archAuth-rr-password-submit').addEventListener('click', async () => {
                            const newPassword = $id('archAuth-rr-new-password').value;
                            const confirm = $id('archAuth-rr-new-confirm').value;
                            if (!newPassword || !confirm) {
                                showMsg('请填写新密码与确认密码', true);
                                return;
                            }
                            if (newPassword.length < 6) {
                                showMsg('新密码至少 6 位', true);
                                return;
                            }
                            if (newPassword !== confirm) {
                                showMsg('两次输入的新密码不一致', true);
                                return;
                            }
                            const btn = $id('archAuth-rr-password-submit');
                            btn.disabled = true;
                            const r = await acctApi('recover_update', {
                                type: 'password',
                                new_password: newPassword,
                                confirm,
                                recover_token: recoverToken
                            });
                            btn.disabled = false;
                            if (r.success)
                                await handleCredentialChangeSuccess(r, '密码已修改，请重新登录');
                            else
                                showMsg(r.error || '修改失败', true);
                        }
                        );

                        $id('archAuth-btn-settings').addEventListener('click', () => {
                            showView('settings');
                        }
                        );
                        $id('archAuth-btn-settings-back').addEventListener('click', () => {
                            showUserView();
                        }
                        );
                        $id('archAuth-btn-settings-password').addEventListener('click', () => {
                            settingsMode = 'password';
                            $id('archAuth-settings-form-title').textContent = '修改密码';
                            $id('archAuth-vf-password-fields').style.display = '';
                            $id('archAuth-vf-username-fields').style.display = 'none';
                            showView('settings-form');
                            showSettingsChoice();
                        }
                        );
                        $id('archAuth-btn-settings-username').addEventListener('click', () => {
                            settingsMode = 'username';
                            $id('archAuth-settings-form-title').textContent = '修改用户名';
                            $id('archAuth-vf-password-fields').style.display = 'none';
                            $id('archAuth-vf-username-fields').style.display = '';
                            showView('settings-form');
                            showSettingsChoice();
                        }
                        );

                        function resetIdentityForm() {
                            settingsSsoToken = '';
                            ['archAuth-vf-name', 'archAuth-vf-usin', 'archAuth-vf-phone'].forEach(fid => {
                                const inp = $id(fid);
                                if (!inp)
                                    return;
                                inp.readOnly = false;
                                inp.required = true;
                                inp.style.display = '';
                                const lab = overlay.querySelector('label[for="' + fid + '"]');
                                if (lab)
                                    lab.style.display = '';
                            }
                            );
                            const svb = $id('archAuth-sso-verify');
                            if (svb)
                                svb.style.display = '';
                        }
                        $id('archAuth-form-identity').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            let payload, action;
                            if (BDFZ_MODE) {
                                const name = $id('archAuth-vf-name').value.trim();
                                const usin = $id('archAuth-vf-usin').value.trim();
                                const phone = $id('archAuth-vf-phone').value.trim();

                                if (!settingsSsoToken) {
                                    if (!name || !usin || !phone) {
                                        showMsg('请填写姓名、学工号和手机尾号进行身份核验', true);
                                        return;
                                    }
                                    if (!/^\d{4}$/.test(phone)) {
                                        showMsg('手机尾号为 4 位数字', true);
                                        return;
                                    }
                                }
                                if (settingsMode === 'username') {
                                    const username = $id('archAuth-vf-new-username').value.trim();
                                    if (!username) {
                                        showMsg('请输入新用户名', true);
                                        return;
                                    }
                                    action = 'change_username';
                                    payload = {
                                        name,
                                        usin,
                                        phone,
                                        username
                                    };
                                } else {
                                    const newPassword = $id('archAuth-vf-new-password').value;
                                    const confirm = $id('archAuth-vf-new-confirm').value;
                                    if (!newPassword || !confirm) {
                                        showMsg('请填写新密码与确认密码', true);
                                        return;
                                    }
                                    if (newPassword.length < 6) {
                                        showMsg('新密码至少 6 位', true);
                                        return;
                                    }
                                    if (newPassword !== confirm) {
                                        showMsg('两次输入的新密码不一致', true);
                                        return;
                                    }
                                    action = 'change_password';
                                    payload = {
                                        name,
                                        usin,
                                        phone,
                                        new_password: newPassword,
                                        confirm
                                    };
                                }
                                if (settingsSsoToken)
                                    payload.sso_token = settingsSsoToken;
                            } else {
                                const code = $id('archAuth-vf-code').value.trim();
                                if (!code) {
                                    showMsg('请填写邮箱验证码', true);
                                    return;
                                }
                                if (!/^\d{6}$/.test(code)) {
                                    showMsg('验证码为 6 位数字', true);
                                    return;
                                }
                                if (settingsMode === 'username') {
                                    const username = $id('archAuth-vf-new-username').value.trim();
                                    if (!username) {
                                        showMsg('请输入新用户名', true);
                                        return;
                                    }
                                    action = 'change_username';
                                    payload = {
                                        code,
                                        username
                                    };
                                } else {
                                    const newPassword = $id('archAuth-vf-new-password').value;
                                    const confirm = $id('archAuth-vf-new-confirm').value;
                                    if (!newPassword || !confirm) {
                                        showMsg('请填写新密码与确认密码', true);
                                        return;
                                    }
                                    if (newPassword.length < 6) {
                                        showMsg('新密码至少 6 位', true);
                                        return;
                                    }
                                    if (newPassword !== confirm) {
                                        showMsg('两次输入的新密码不一致', true);
                                        return;
                                    }
                                    action = 'change_password';
                                    payload = {
                                        code,
                                        new_password: newPassword,
                                        confirm
                                    };
                                }
                            }
                            const btn = $id('archAuth-btn-settings-submit');
                            btn.disabled = true;
                            const r = await acctApi(action, payload);
                            btn.disabled = false;
                            if (r.success)
                                await handleCredentialChangeSuccess(r, '修改成功，请重新登录');
                            else
                                showMsg(r.error || '修改失败', true);
                        }
                        );

                        $id('archAuth-btn-delete-account').addEventListener('click', () => {
                            showView('delete');
                        }
                        );
                        $id('archAuth-btn-delete-back').addEventListener('click', () => {
                            showUserView();
                        }
                        );
                        $id('archAuth-form-delete').addEventListener('submit', async (e) => {
                            e.preventDefault();
                            let payload;
                            if (BDFZ_MODE) {
                                const name = $id('archAuth-del-name').value.trim();
                                const usin = $id('archAuth-del-usin').value.trim();
                                const phone = $id('archAuth-del-phone').value.trim();
                                if (!name || !usin || !phone) {
                                    showMsg('请填写姓名、学工号和手机尾号进行身份核验', true);
                                    return;
                                }
                                if (!/^\d{4}$/.test(phone)) {
                                    showMsg('手机尾号为 4 位数字', true);
                                    return;
                                }
                                payload = {
                                    name,
                                    usin,
                                    phone
                                };
                            } else {
                                const code = $id('archAuth-del-code').value.trim();
                                if (!code) {
                                    showMsg('请填写邮箱验证码', true);
                                    return;
                                }
                                if (!/^\d{6}$/.test(code)) {
                                    showMsg('验证码为 6 位数字', true);
                                    return;
                                }
                                payload = {
                                    code
                                };
                            }
                            if (!confirm('确定要注销账号吗？此操作不可撤销。'))
                                return;
                            const btn = $id('archAuth-btn-delete-submit');
                            btn.disabled = true;
                            const r = await acctApi('delete_account', payload);
                            btn.disabled = false;
                            if (r.success)
                                await handleCredentialChangeSuccess(r, '账户已注销');
                            else
                                showMsg(r.error || '注销失败', true);
                        }
                        );

                        $id('archAuth-btn-logout').addEventListener('click', async () => {
                            await logout();
                            showAuthView();
                            showMsg('已退出登录', false);
                        }
                        );

                        $id('archAuth-close').addEventListener('click', closeAuthModal);
                        installAuthRecoveryControls(overlay, showMsg, showAuthView);

                        if (!csrf)
                            await refreshAccountState();
                        if (view === 'user' || view === 'settings') {
                            if (!user || typeof user.usin === 'undefined')
                                await refreshAccountState();
                            if (user) {
                                showUserView();
                                if (view === 'settings')
                                    showView('settings');
                            } else {
                                showAuthView();
                            }
                        } else {
                            showAuthView();
                        }

                        if (opts && opts.tab)
                            switchTab(opts.tab);

                        if (opts && opts.sso) {
                            switchTab('register');
                            showRegisterForm();
                            setAuthBack(null);
                            const ssoRegVals = {
                                'archAuth-reg-name': opts.sso.name || '',
                                'archAuth-reg-usin': opts.sso.usin || '',
                                'archAuth-reg-phone': opts.sso.phone || ''
                            };
                            Object.keys(ssoRegVals).forEach(fid => {
                                const inp = $id(fid);
                                if (!inp)
                                    return;
                                inp.value = ssoRegVals[fid];
                                inp.readOnly = true;
                                inp.required = false;
                                inp.style.display = 'none';
                                const lab = overlay.querySelector('label[for="' + fid + '"]');
                                if (lab)
                                    lab.style.display = 'none';
                            }
                            );
                            const regNote = overlay.querySelector('#archAuth-register-panel .arch-auth-register-note');
                            if (regNote)
                                regNote.style.display = 'none';
                            showMsg(opts.sso.message || '已通过 SSubITO 完成身份验证，请设置用户名和密码', false);
                        }

                        if (opts && opts.recover) {
                            switchTab('recover');
                            recoverToken = opts.recover.recover_token || '';
                            const rcN = $id('archAuth-rr-name');
                            if (rcN)
                                rcN.textContent = opts.recover.username || '';
                            const rcP = $id('archAuth-recover-panel');
                            if (rcP)
                                rcP.style.display = 'none';
                            const rcR = $id('archAuth-recover-result-panel');
                            if (rcR)
                                rcR.style.display = '';
                            showMsg('SSubITO 身份核验通过，可修改用户名或密码', false);
                        }

                        if (opts && opts.ssoVerify) {
                            settingsSsoToken = opts.ssoVerify.token || '';
                            settingsMode = (opts.ssoVerify.sub === 'username') ? 'username' : 'password';
                            $id('archAuth-settings-form-title').textContent = settingsMode === 'username' ? '修改用户名' : '修改密码';
                            $id('archAuth-vf-password-fields').style.display = settingsMode === 'username' ? 'none' : '';
                            $id('archAuth-vf-username-fields').style.display = settingsMode === 'username' ? '' : 'none';
                            const ssoVerifyVals = {
                                'archAuth-vf-name': opts.ssoVerify.name || '',
                                'archAuth-vf-usin': opts.ssoVerify.usin || '',
                                'archAuth-vf-phone': opts.ssoVerify.phone || ''
                            };
                            Object.keys(ssoVerifyVals).forEach(fid => {
                                const inp = $id(fid);
                                if (!inp)
                                    return;
                                inp.value = ssoVerifyVals[fid];
                                inp.readOnly = true;
                                inp.required = false;
                                inp.style.display = 'none';
                                const lab = overlay.querySelector('label[for="' + fid + '"]');
                                if (lab)
                                    lab.style.display = 'none';
                            }
                            );
                            const svb = $id('archAuth-sso-verify');
                            if (svb)
                                svb.style.display = 'none';
                            showView('settings-form');
                            showSettingsForm();
                            setAuthBack( () => showView('settings'));
                            showMsg('已通过 SSubITO 完成身份验证，请设置新' + (settingsMode === 'username' ? '用户名' : '密码'), false);
                        }
                    }

                    /* [14.09] 账户初始化与公开入口
                     * 刷新账户资料，绑定页面入口并公开客户端账户能力。
                     */
                    async function fetchAccountInfo() {

                        try {
                            const d = await refreshAccountState();
                            if (!d.success)
                                throw new Error(d.error || '账户初始化失败');
                            acctConnState = 'ok';
                        } catch (e) {
                            if (user) {
                                if (acctConnState === 'ok') {
                                    acctConnState = 'retrying';
                                    renderWidget();
                                    setTimeout( () => {
                                        fetchAccountInfo();
                                    }
                                    , 2000);
                                    return;
                                }
                                acctConnState = 'failed';
                            }
                        }
                        renderWidget();
                    }

                    async function init() {
                        if (archOfflineMode()) {
                            user = null;
                            token = '';
                            renderWidget();
                            return;
                        }
                        token = loadToken();
                        const urlToken = extractTokenFromUrl();
                        if (urlToken) {
                            token = urlToken;
                            saveToken(token);
                        }

                        const cached = readCache();
                        if (cached === 'expired') {
                            clearCache();
                            if (!token) {
                                setTimeout( () => {
                                    if (window.archInstance && archInstance.showTopPrompt)
                                        archInstance.showTopPrompt('登录已过期，请重新登录', true, 3000);
                                }
                                , 1200);
                            }
                        } else if (cached) {
                            user = {
                                username: cached.u,
                                email: cached.e || ''
                            };
                        }
                        renderWidget();

                        if (isNight()) {
                            setTimeout( () => {
                                if (!document.getElementById('night-alert-img')) {
                                    const img = document.createElement('img');
                                    img.id = 'night-alert-img';
                                    img.src = ACCT_BASE + '/nightalert.jpg';
                                    img.alt = '';
                                    img.style.position = 'fixed';
                                    img.style.left = '50%';
                                    img.style.top = '50%';
                                    img.style.transform = 'translate(-50%, -50%)';
                                    img.style.width = '50vw';
                                    img.style.height = 'auto';
                                    img.style.borderRadius = '15px';
                                    img.style.zIndex = '2147483647';
                                    img.style.cursor = 'pointer';
                                    img.addEventListener('click', function() {
                                        img.remove();
                                    });
                                    document.body.appendChild(img);
                                }
                            }
                            , 2000);
                        }

                        const aboutRetry = document.getElementById('about-acct-retry-btn');
                        if (aboutRetry)
                            aboutRetry.addEventListener('click', function() {
                                acctConnState = 'ok';
                                fetchAccountInfo();
                            });

                        setTimeout( () => {
                            fetchAccountInfo();
                        }
                        , 800);
                    }

                    window.ArchAccount = {
                        init,
                        isLoggedIn,
                        loginUrl,
                        logout,
                        getCsrf,
                        getToken,
                        openAuthModal,
                        openNoticeCenter,
                        openFeedback,
                        updateNoticeBadge,
                        get user() {
                            return user;
                        }
                    };
                    init();

                    processSsoReturn();
                    restoreAuthRefreshView();

                    setTimeout( () => {
                        updateNoticeBadge();
                    }
                    , 500);
                }
                )();
            
