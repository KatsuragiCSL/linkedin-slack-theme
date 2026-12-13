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

  // src/popup.ts
  var chromeApi = getChromeApi();
  function byId(id) {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing element #${id}`);
    return el;
  }
  function hydrate(settings) {
    byId("enabled").checked = settings.enabled;
    byId("theme").value = settings.theme;
    byId("mediaMode").value = settings.mediaMode;
    byId("tabCamouflage").checked = settings.tabCamouflage;
    byId("bossKeyEnabled").checked = settings.bossKeyEnabled;
    byId("workspaceName").value = settings.workspaceName;
  }
  function readForm() {
    return {
      enabled: byId("enabled").checked,
      theme: byId("theme").value,
      mediaMode: byId("mediaMode").value,
      tabCamouflage: byId("tabCamouflage").checked,
      bossKeyEnabled: byId("bossKeyEnabled").checked,
      workspaceName: byId("workspaceName").value.trim() || DEFAULT_SETTINGS.workspaceName
    };
  }
  function save() {
    const next = readForm();
    chromeApi?.storage.sync.set(next);
  }
  document.addEventListener("DOMContentLoaded", () => {
    if (chromeApi?.storage?.sync) {
      chromeApi.storage.sync.get(DEFAULT_SETTINGS, (items) => {
        hydrate({
          ...DEFAULT_SETTINGS,
          ...items
        });
      });
    } else {
      hydrate(DEFAULT_SETTINGS);
    }
    for (const id of [
      "enabled",
      "theme",
      "mediaMode",
      "tabCamouflage",
      "bossKeyEnabled"
    ]) {
      byId(id).addEventListener("change", save);
    }
    byId("workspaceName").addEventListener("input", save);
    byId("bossBtn").addEventListener("click", () => {
      chromeApi?.tabs?.query({
        active: true,
        currentWindow: true
      }, (tabs) => {
        const tabId = tabs[0]?.id;
        if (tabId !== void 0) {
          chromeApi.tabs?.sendMessage(tabId, {
            type: "TOGGLE_BOSS_KEY"
          });
        }
      });
    });
  });
})();
