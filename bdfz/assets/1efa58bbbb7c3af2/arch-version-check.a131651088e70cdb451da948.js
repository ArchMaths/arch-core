/* Arch Dev Tools 源码注释 · Arch 2.0.10 本地模块，资源路径 /assets/1efa58bbbb7c3af2/arch-version-check.97e5d48566d5bc1b6138b176.js。 · SHA-256 97e5d48566d5bc1b6138b17606bea4d6ef772b6a36731af0afd1d175f4882667 */
(() => {
  const local = Number(document.documentElement.dataset.archBuild);
  if (!Number.isSafeInteger(local) || local <= 0 || !/^https?:$/.test(location.protocol)) return;
  let checkedAt = -Infinity, pending = false, prompted = 0;

  async function check() {
    if (pending || document.hidden || performance.now() - checkedAt < 15000) return;
    checkedAt = performance.now();
    pending = true;
    try {
      const response = await fetch('/bdfz/arch-web-version.json', {
        cache: 'no-store', signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined
      });
      if (!response.ok) return;
      const {build} = await response.json();
      if (!Number.isSafeInteger(build) || build <= local || build <= prompted) return;
      if (Number(window.appmode) === 1) {
        if (window.ArchUpdates?.rememberWebBuild(build)) prompted = build;
        return;
      }
      if (document.hidden || document.getElementById('arch-update-dialog')) return;
      prompted = build;
      if (await window.ArchDialogs.confirm('Arch 网页已有新版本。是否重新加载当前页面？', {
        title: 'Arch 网页有新版本',
        confirmText: '重新加载'
      })) {
        const url = new URL(location.href);
        url.searchParams.set('_arch_build', String(build));
        if (url.href === location.href) location.reload();
        else location.replace(url);
      }
    } catch (_) {
      // Keep the current build available while the version endpoint is unreachable.
    } finally {
      pending = false;
    }
  }

  if (new URLSearchParams(location.search).get('_arch_build') === String(local)) {
    const url = new URL(location.href);
    url.searchParams.delete('_arch_build');
    history.replaceState(history.state, '', url);
  }

  window.addEventListener('pageshow', event => {
    if (event.persisted) checkedAt = -Infinity;
    void check();
  });
  function resume() {
    if (!document.hidden) void check();
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', resume);
  window.addEventListener('online', () => { checkedAt = -Infinity; void check(); });
  setInterval(check, 60000);
  void check();
})();
