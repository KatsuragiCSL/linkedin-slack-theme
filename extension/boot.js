(() => {
  // src/types.ts
  var BOOT_CACHE_KEY = "lst_boot_cache_v1";

  // src/boot.ts
  (() => {
    try {
      const raw = localStorage.getItem(BOOT_CACHE_KEY);
      if (!raw) {
        document.documentElement.classList.add("lst-boot", "lst-theme-dark");
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed.enabled === false) return;
      const theme = parsed.theme === "light" ? "light" : "dark";
      document.documentElement.classList.add("lst-boot", `lst-theme-${theme}`);
    } catch {
      document.documentElement.classList.add("lst-boot", "lst-theme-dark");
    }
  })();
})();
