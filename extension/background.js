(() => {
  // src/chrome-types.ts
  function getChromeApi() {
    const g = globalThis;
    return g.chrome ?? null;
  }

  // src/types.ts
  var DEFAULT_SETTINGS = {
    enabled: true,
    theme: "dark",
    workspaceName: "Acme Engineering",
    mediaMode: "collapse",
    tabCamouflage: true,
    bossKeyEnabled: true
  };

  // src/background.ts
  var chromeApi = getChromeApi();
  chromeApi?.runtime.onInstalled.addListener(() => {
    chromeApi.storage.sync.get(null, (existing) => {
      const merged = {
        ...DEFAULT_SETTINGS,
        ...existing
      };
      chromeApi.storage.sync.set(merged);
    });
  });
})();
