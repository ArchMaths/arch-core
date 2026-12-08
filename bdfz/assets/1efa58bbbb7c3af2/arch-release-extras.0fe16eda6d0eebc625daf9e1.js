/* Arch Dev Tools 源码注释 · Arch 2.0.10 本地模块，资源路径 /assets/1efa58bbbb7c3af2/arch-release-extras.0fe16eda6d0eebc625daf9e1.js。 · SHA-256 0fe16eda6d0eebc625daf9e1f1a5503b4cf11b984b2001efb461c268c8de9758 */

if(new URL(location.href).searchParams.has('__arch_release')){const u=new URL(location.href);u.searchParams.delete('__arch_release');history.replaceState(history.state,'',u.pathname+u.search+u.hash);}
// Session-only diagnostics: never serialized into archives.
function initializeArchDeveloperMetrics(engine) {
    engine._developerTimes={compile:0,calculate:0};engine._developerCompileTotal=0;
    const compile=engine.recompileFunctions,recalculate=engine.recalculateAll;
    engine.recompileFunctions=function(...args){const start=performance.now();try{return compile.apply(this,args)}finally{this._developerCompileTotal+=performance.now()-start}};
    engine.recalculateAll=function(...args){const start=performance.now(),compiled=this._developerCompileTotal;try{return recalculate.apply(this,args)}finally{if(!this._asyncDrawing?.active){const compileTime=this._developerCompileTotal-compiled;this._developerTimes={compile:compileTime,calculate:Math.max(0,performance.now()-start-compileTime)};this.updateDeveloperStats()}}};
    const measurement=engine.updateGeometryMeasurementDisplay;
    engine.updateGeometryMeasurementDisplay=function(...args){try{return measurement.apply(this,args)}finally{this.updateDeveloperStats()}};
    engine.getDeveloperSamplingInfo=function(){
        const width=this.canvasContainer.clientWidth,height=this.canvasContainer.clientHeight;
        const asyncActive=!!this._asyncDrawing?.active;
        const effective=asyncActive ? this._asyncDrawing.playbackPrecision() : {
            explicit:this.explicitPrecisionStep,implicit:this.implicitPrecisionStep,
            reduced:!!(this.isUsingLowPrecisionBuffer || this.isAnimatingWithPerformanceMode || (this.isZooming && (this.explicitPrecisionStep!==this.originalExplicitPrecision || this.implicitPrecisionStep!==this.originalImplicitPrecision)))
        };
        const p=effective.explicit,d=effective.implicit;
        const configuredP=!asyncActive && effective.reduced?this.originalExplicitPrecision:this.explicitPrecisionStep;
        const configuredD=!asyncActive && effective.reduced?this.originalImplicitPrecision:this.implicitPrecisionStep;
        // These are primary sample/grid budgets, not triangle counts or counts of
        // evaluator calls. Derivatives, break checks and adaptive probes add work.
        const pixelStep=Math.max(.005,1/p),buffer=Math.max(50,Math.max(width,height)*.1);
        const unit=this.calculateGridStep(width,height,75,this.scaleX).unitStep;
        const unitY=unit*this.scaleX/this.scaleY;
        const columns=Math.max(0,Math.ceil((width-this.offset.x)/this.scaleX/unit)-Math.floor(-this.offset.x/this.scaleX/unit));
        const rows=Math.max(0,Math.ceil(this.offset.y/this.scaleY/unitY)-Math.floor((this.offset.y-height)/this.scaleY/unitY));
        const blockSide=Math.max(1,Math.ceil(unit*this.scaleX/d))+1;
        const surfaceSide=Math.max(10,Math.floor(15*p))+1;
        const implicitSide=Math.max(10,Math.min(160,Math.floor(200/d)))+1;
        const sliceSide=Math.max(10,Math.min(200,Math.floor(250/d)))+1;
        const parameterSide=Math.max(4,Math.min(60,Math.floor(62.5/d)))+1;
        return {
            width,height,dpr:window.devicePixelRatio || 1,asyncActive,effective,
            configured:{explicit:configuredP,implicit:configuredD},pixelStep,buffer,
            explicitX:Math.ceil((height+2*buffer)/pixelStep),
            explicitY:Math.ceil((width+2*buffer)/pixelStep),
            explicit3D:{side:surfaceSide,count:surfaceSide**2},
            implicit2D:{columns,rows,side:blockSide,perBlock:blockSide**2,count:columns*rows*blockSide**2},
            implicit3D:{side:implicitSide,count:implicitSide**3},
            slice3D:{side:sliceSide,count:sliceSide**2},
            parameter2D:Math.max(2,Math.min(100000,Math.floor(p*100)))+1,
            parameter3D:Math.max(100,Math.min(100000,Math.floor(p*200)))+1,
            parameterSurface:{side:parameterSide,count:parameterSide**2}
        };
    };
    engine.updateDeveloperStats=function(force=false){
        if(!this.developerMode)return;
        const parent=document.getElementById('geometry-measurement-display');if(!parent)return;
        let box=document.getElementById('arch-developer-stats');
        const now=performance.now(),elapsed=now-(this._developerStatsUpdatedAt || 0);
        // Diagnostics must not turn every pan/animation frame into a DOM update.
        if(!force && box && elapsed<200){
            if(!this._developerStatsTimer)this._developerStatsTimer=setTimeout(()=>{
                this._developerStatsTimer=null;this.updateDeveloperStats(true);
            },200-elapsed);
            return;
        }
        this._developerStatsUpdatedAt=now;
        if(!box){
            box=document.createElement('div');box.id='arch-developer-stats';
            box.style.cssText='white-space:pre-wrap;text-align:left;font-size:12px;line-height:1.5;max-width:min(540px,calc(100vw - 100px));overflow-wrap:anywhere;max-height:calc(80vh - 20px);overflow-y:auto;pointer-events:auto';
            box.addEventListener('pointerdown',event=>event.stopPropagation());
            box.addEventListener('wheel',event=>event.stopPropagation(),{passive:true});
            parent.append(box);
        }
        const info=this.getDeveloperSamplingInfo(),q=info.effective,c=info.configured;
        const count=value=>Math.round(value).toLocaleString('zh-CN');
        const number=value=>Number(value.toPrecision(6)).toString();
        const format=value=>value>1000?(value/1000).toFixed(3)+'s':Math.max(0,value).toFixed(1)+'ms';
        const times=this._developerTimes;
        const asyncStatus=info.asyncActive?'开启':this.asyncDrawingEnabled?'已开启，等待初始化':'关闭';
        const lowPrecision=this.lowPrecisionBufferEnabled?'开启':'关闭';
        const lines=[
            `Arch 2.1.03（测试版） · ${String(this.appVersion).padStart(5,'0')}`,
            `对象数：${this.entries.filter(e=>e.type!=='text').length}　上次编译：${format(times.compile)}　计算：${format(times.calculate)}`,
            `窗口：${window.innerWidth} × ${window.innerHeight} CSS px · DPR ${number(info.dpr)}`,
            `窗口像素：${Math.round(window.innerWidth*info.dpr)} × ${Math.round(window.innerHeight*info.dpr)} px`,
            `画布：${info.width} × ${info.height} CSS px / ${this.canvas.width} × ${this.canvas.height} px`,
            `顺序绘图：${this.orderedDrawingEnabled?'开启':'关闭'}　异步绘图：${asyncStatus}`,
            `低精度缓冲：${lowPrecision}（${q.reduced?'当前降精度':'当前正常精度'}）`,
            `显函数精度：${number(c.explicit)} → 当前 ${number(q.explicit)}`,
            `隐函数精度：${number(20/c.implicit)} → 当前 ${number(20/q.implicit)}（采样步长 ${number(q.implicit)} CSS px）`,
            '基础取点 / 每个对象（按当前生效精度）：',
            `2D x=f(y)：${count(info.explicitX)} 点（沿画布高度）`,
            `2D y=f(x)：${count(info.explicitY)} 点（沿画布宽度）`,
            `3D 显函数：${info.explicit3D.side}² = ${count(info.explicit3D.count)} 点`,
            `2D 隐函数：${info.implicit2D.columns} × ${info.implicit2D.rows} 块 × ${info.implicit2D.side}² = ${count(info.implicit2D.count)} 点`,
            `3D 隐函数：${info.implicit3D.side}³ = ${count(info.implicit3D.count)} 点`,
            `2D 参数曲线：${count(info.parameter2D)} 点`,
            `3D 参数曲线：${count(info.parameter3D)} 点`,
            `3D 参数曲面：${info.parameterSurface.side}² = ${count(info.parameterSurface.count)} 点`,
            `3D 切片：${info.slice3D.side}² = ${count(info.slice3D.count)} 点`,
            `2D 显函数步长 ${number(info.pixelStep)} CSS px，含两侧各 ${number(info.buffer)} CSS px 缓冲。`,
            `自适应：${this.adaptivePlottingEnabled?'开启':'关闭'}；基础数量不含断点、法线等额外采样。隐函数块边界重复计数。`
        ];
        const text=lines.join('\n');if(box.textContent!==text)box.textContent=text;
        parent.style.display='block';
    };
    const request=engine.requestDraw,resize=engine.resizeCanvas;
    engine.requestDraw=function(...args){const result=request.apply(this,args);if(this.developerMode)this.updateDeveloperStats();return result;};
    engine.resizeCanvas=function(...args){const result=resize.apply(this,args);if(this.developerMode)this.updateDeveloperStats();return result;};
}


window.ArchUpdates = (() => {
    let overlay = null, info = null, forced = false, checking = null, pending = null, pollTimer = null, lastCheckAt = -Infinity;
    let pendingWebBuild = 0;
    const isApp = () => Number(window.appmode) === 1;
    const mandatoryUpdate = data => !isApp() &&
        (data?._mandatory === true || Number(data?.force_min_version) > localVersion());
    const hasUpdateIcon = () => {
        const button = document.getElementById('fullscreen-btn');
        return Number(window.bdfzmode) !== -1 && button?.getClientRects().length &&
            getComputedStyle(button).visibility === 'visible' && document.getElementById('fullscreen-icon');
    };
    const shown = new Set();
    const updateUrl = () => (location.protocol === 'file:' || !location.hostname.includes('archmaths.cn') ? 'https://www.archmaths.cn' : '') + '/update.php' + (isApp() ? '' : '?channel=web');
    const localVersion = () => Number(window.archInstance?.appVersion) || 0;
    async function ready() {
        if(document.readyState==='loading') await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
        if (!window.archStartupFinished && document.getElementById('arch-startup-splash'))
            await new Promise(resolve => window.addEventListener('arch-startup-finished', resolve, {once:true}));
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if (document.getElementById('arch-app-guide')) await new Promise(resolve => {
            const observer = new MutationObserver(() => {
                if (!document.getElementById('arch-app-guide')) { observer.disconnect(); resolve(); }
            });
            observer.observe(document.body, {childList:true});
            if (!document.getElementById('arch-app-guide')) { observer.disconnect(); resolve(); }
        });
    }
    function close() {
        if (forced || !overlay) return;
        overlay.remove(); overlay = null;
    }
    async function show(data, mandatory = false, repeat = false) {
        const webBuild = data?.build;
        const web = isApp() && Number.isSafeInteger(webBuild) &&
            webBuild > Number(document.documentElement.dataset.archBuild);
        const version = Number(data?.version);
        if (!web && (!Number.isSafeInteger(version) || version <= 0)) return;
        mandatory = !isApp() && (!!mandatory || mandatoryUpdate(data));
        if (!web && version > localVersion()) remember(data,mandatory,true);
        await ready();
        mandatory = mandatory && !isApp();
        if (!web && !mandatory && version <= localVersion()) return;
        const key = web ? 'web:' + webBuild : version + ':' + mandatory;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if (!repeat && shown.has(key)) return;
        if (overlay) {
            if (forced) return;
            if (web && (!info.web || info.build > webBuild)) return;
            if (!web && !info.web && info.version > version) return;
        }
        if (isApp() && !web && repeat)
            window.ArchApp?.receiveUpdate({version,content:String(data.content||''),apkUrl:String(data.apkUrl||data.apk||''),deferDownload:false});
        if (overlay) overlay.remove();
        shown.add(key); forced = mandatory;
        info = {version, web, build:webBuild, content:String(data.content || ''), apkUrl:String(data.apkUrl || data.apk || '')};
        overlay = document.createElement('div'); overlay.id = 'arch-update-dialog';
        Object.assign(overlay.style, {position:'fixed',inset:'0',zIndex:'2147483647',background:document.documentElement.getAttribute('data-transparency-enabled') === 'false' ? 'transparent' : 'rgba(0,0,0,.35)',display:'flex',alignItems:'center',justifyContent:'center',padding:'24px',boxSizing:'border-box'});
        const card = document.createElement('section'); card.className = 'arch-update-card';
        card.setAttribute('role', forced ? 'alertdialog' : 'dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','arch-update-title');
        Object.assign(card.style,{background:'#fff',color:'#1d1d1f',borderRadius:'28px',padding:'clamp(24px,5vw,44px)',width:'640px',maxWidth:'100%',maxHeight:'88vh',boxSizing:'border-box',display:'flex',flexDirection:'column',gap:'18px',border:'1px solid rgba(0,0,0,.12)',boxShadow:'0 20px 80px rgba(0,0,0,.24)'});
        const title = document.createElement('h2');title.id='arch-update-title';title.textContent=web?'Arch 网页有新版本':'好东西就要来了';Object.assign(title.style,{fontSize:'clamp(24px,4vw,32px)',lineHeight:'1.25',margin:'0',color:'#1d1d1f'});
        const versionText = document.createElement('div');versionText.textContent=`版本 ${localVersion()} → ${version}`;Object.assign(versionText.style,{fontSize:'14px',color:'#666'});
        const caption = document.createElement('p');caption.textContent='更新 Arch，解锁更多新功能！';Object.assign(caption.style,{fontSize:'17px',margin:'0',color:'#333'});
        const notes = document.createElement('div');notes.id='arch-update-content';notes.textContent=info.content || '本次更新包含功能优化与问题修复。';
        Object.assign(notes.style,{whiteSpace:'pre-wrap',overflowWrap:'anywhere',overflowY:'auto',lineHeight:'1.75',fontSize:'15px',minHeight:'100px',maxHeight:'42vh',padding:'20px',background:'#f5f6f8',color:'#30343b',borderRadius:'16px',boxSizing:'border-box'});
        const status = document.createElement('div');status.id='arch-update-status';status.setAttribute('role','status');Object.assign(status.style,{fontSize:'14px',color:'#555',whiteSpace:'pre-wrap'});
        status.textContent=forced?'当前版本需要更新后继续使用。':'';
        const actions = document.createElement('div');Object.assign(actions.style,{display:'flex',justifyContent:'flex-end',gap:'12px',flexWrap:'wrap'});
        const button = document.createElement('button');button.id='arch-update-now';button.type='button';button.textContent=isApp()&&!web?'立即更新':'打开新版';
        Object.assign(button.style,{padding:'13px 26px',borderRadius:'24px',border:'0',cursor:'pointer',fontSize:'16px',fontWeight:'600',background:'#1765df',color:'#fff'});
        if (!forced) {
            const later = document.createElement('button');later.id='arch-update-later';later.type='button';later.textContent='稍后更新';
            Object.assign(later.style,{padding:'13px 22px',borderRadius:'24px',border:'1px solid #d6d9de',cursor:'pointer',fontSize:'16px',background:'#fff',color:'#444'});
            later.addEventListener('click',close);actions.append(later);
        }
        button.addEventListener('click', async () => {
            if (web) {
                const url = new URL(location.href);
                url.searchParams.set('_arch_build', String(webBuild));
                if (url.href === location.href) location.reload();
                else location.replace(url);
                return;
            }
            if (Number(window.appmode)!==1) {
                if (/^(www\.)?archmaths\.cn$/i.test(location.hostname)) location.reload();
                else location.assign('https://archmaths.cn/');
                return;
            }
            button.disabled=true;status.textContent='正在下载更新…';
            try {
                const ok=await window.ArchApp.requestApkDownload(info,false);
                status.textContent=window.ArchApp.getApkUpdateState().message || (ok?'已打开系统安装确认，请确认更新。':'更新未完成，可点击重试。');
            } catch (_) { status.textContent='下载失败，请检查网络后重试。'; }
            finally { button.disabled=['downloading','validating','ready','awaiting_permission','installing'].includes(window.ArchApp.getApkUpdateState().state); }
        });
        actions.append(button);
        if (web) {
            caption.textContent = '刷新当前页面即可使用新版。';
            card.append(title, caption, actions);
        } else {
            card.append(title,versionText,caption,notes,status,actions);
        }
        overlay.append(card);
        overlay.addEventListener('click',event=>{if(event.target===overlay)close();});document.body.append(overlay);button.focus();
        const current=window.ArchApp?.getApkUpdateState?.();if(!web && current?.state!=='idle' && current?.message){status.textContent=current.message;button.disabled=['downloading','validating','ready','awaiting_permission','installing'].includes(current.state);}
    }
    window.addEventListener('arch-apk-update',event=>{
        const state=event.detail;if(!state || !overlay || info.web)return;
        const status=overlay.querySelector('#arch-update-status'),button=overlay.querySelector('#arch-update-now');
        if(status)status.textContent=state.message || '';
        if(button)button.disabled=['downloading','validating','ready','awaiting_permission','installing'].includes(state.state);
    });
    document.addEventListener('keydown',event=>{
        if(!overlay)return;
        if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close();}
        if(event.key==='Tab'){
            const buttons=[...overlay.querySelectorAll('button:not(:disabled)')];
            if(!buttons.length){event.preventDefault();return;}
            const first=buttons[0],last=buttons[buttons.length-1];
            if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
            else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
        }
    },true);
    function remember(data, mandatory, deferred) {
        const version=Number(data.version);
        if(pending && pending.version>version)return;
        pending={version,content:String(data.content||''),apkUrl:String(data.apkUrl||data.apk||''),
            force_min_version:Number(data.force_min_version)||0,_mandatory:!!mandatory};
        window.ArchApp?.receiveUpdate({...pending,deferDownload:!!deferred});
        window.ArchAppTools?.syncButton();
    }
    function rememberWebBuild(build) {
        if (!isApp() || !Number.isSafeInteger(build) || build <= Number(document.documentElement.dataset.archBuild)) return false;
        if (build <= pendingWebBuild) return true;
        pendingWebBuild = build;
        window.ArchAppTools?.syncButton();
        if (!hasUpdateIcon() && !pending) void show({build});
        return true;
    }
    function check() {
        if(!window.archInstance)return Promise.resolve();
        if(checking)return checking;
        lastCheckAt=performance.now();
        checking=(async()=>{
            const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
            try{
                const response=await fetch(updateUrl(),{cache:'no-store',signal:controller.signal});if(!response.ok)return;
                const data=await response.json(),version=Number(data.version);
                if(!Number.isSafeInteger(version)||version<=localVersion())return;
                const mandatory=mandatoryUpdate(data);
                remember(data,mandatory,isApp());
                if(!isApp() || !hasUpdateIcon()) await show(data,mandatory);
            }catch(_){}finally{clearTimeout(timeout);}
        })().finally(()=>{checking=null;});
        return checking;
    }
    const getPending = () => pending ? {...pending} : pendingWebBuild ? {build:pendingWebBuild} : null;
    function openPending(){const update=getPending();return update ? show(update,mandatoryUpdate(update),true) : Promise.resolve();}
    function onAboutEnter(){if(isApp()&&getPending())void openPending();}
    const start=()=>{
        if(!window.archInstance){setTimeout(start,100);return;}
        void check();
        if(isApp()&&!pollTimer)pollTimer=setInterval(()=>{if(isApp())void check();},60000);
    };
    const resume=()=>{if(isApp()&&performance.now()-lastCheckAt>=60000)void check();};
    window.addEventListener('focus',resume);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume();});
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
    return {show,check,openPending,onAboutEnter,getPending,rememberWebBuild};
})();
// The legacy entry point retains the Web policy and uses optional updates in the app.
window.ArchForcedUpdate = {show:data=>window.ArchUpdates.show(data,true),check:()=>window.ArchUpdates.check()};


