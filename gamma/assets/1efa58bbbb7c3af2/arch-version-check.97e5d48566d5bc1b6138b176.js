(() => {
  const local = Number(document.documentElement.dataset.archBuild);
  if (!Number.isSafeInteger(local) || local <= 0 || window.ArchAndroid) return;
  let checkedAt = -Infinity, pending = false, prompted = 0;

  async function check() {
    if (pending || document.hidden || performance.now() - checkedAt < 15000) return;
    checkedAt = performance.now();
    pending = true;
    try {
      const response = await fetch('/arch-web-version.json', {
        cache: 'no-store', signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined
      });
      if (!response.ok) return;
      const {build} = await response.json();
      if (!Number.isSafeInteger(build) || build <= local || build <= prompted) return;
      if (document.hidden || document.getElementById('arch-update-dialog')) return;
      prompted = build;
      if (window.confirm('Arch 网页已有新版本。是否重新加载当前页面？')) {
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