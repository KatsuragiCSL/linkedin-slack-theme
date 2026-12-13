import { getChromeApi } from "./chrome-types.ts";
import { DEFAULT_SETTINGS } from "./types.ts";

const chromeApi = getChromeApi();
chromeApi?.runtime.onInstalled.addListener(() => {
  chromeApi.storage.sync.get(null, (existing) => {
    const merged = { ...DEFAULT_SETTINGS, ...existing };
    chromeApi.storage.sync.set(merged);
  });
});
