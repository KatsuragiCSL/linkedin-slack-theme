import { BOOT_CACHE_KEY } from "./types.ts";
import type { BootCache } from "./types.ts";

// Runs synchronously at document_start to prevent any 1-frame flash of LinkedIn.
(() => {
  try {
    const raw = localStorage.getItem(BOOT_CACHE_KEY);
    if (!raw) {
      // Default to enabled dark theme on first visit so LinkedIn doesn't flash.
      document.documentElement.classList.add("lst-boot", "lst-theme-dark");
      return;
    }
    const parsed = JSON.parse(raw) as Partial<BootCache>;
    if (parsed.enabled === false) return;
    const theme = parsed.theme === "light" ? "light" : "dark";
    document.documentElement.classList.add("lst-boot", `lst-theme-${theme}`);
  } catch {
    document.documentElement.classList.add("lst-boot", "lst-theme-dark");
  }
})();
