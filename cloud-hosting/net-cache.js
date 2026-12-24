// Aynı anda birden çok modülün sorduğu durum uç noktalarını tek istekte birleştirir.
// Uçuştaki istek paylaşılır, yanıt 1,5 sn tekrar kullanılır; yazma işlemlerinden sonra önbellek boşaltılır.
(function () {
  const SHARED = /^\/api\/(status|trash|cache|sources|storage)$/;
  const TTL = 1500;
  const store = new Map();
  const orig = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      const method = (init && init.method) || (input instanceof Request ? input.method : 'GET');
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (method.toUpperCase() !== 'GET') {
        if (url.origin === location.origin && url.pathname.startsWith('/api/')) store.clear();
        return orig(input, init);
      }
      if (url.origin !== location.origin || !SHARED.test(url.pathname) || url.searchParams.has('refresh')) return orig(input, init);
      const key = url.pathname + url.search;
      const hit = store.get(key);
      if (hit && Date.now() - hit.t < TTL) return hit.p.then(r => r.clone());
      const p = orig(input, init).then(r => { if (!r.ok) store.delete(key); return r; }, e => { store.delete(key); throw e; });
      store.set(key, { t: Date.now(), p });
      return p.then(r => r.clone());
    } catch { return orig(input, init); }
  };
})();
