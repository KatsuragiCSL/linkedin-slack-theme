import { getChromeApi } from "./chrome-types.ts";
import { DEFAULT_SETTINGS } from "./types.ts";
import type { MediaMode, Settings, SlackTheme } from "./types.ts";

const chromeApi = getChromeApi();

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function hydrate(settings: Settings): void {
  byId<HTMLInputElement>("enabled").checked = settings.enabled;
  byId<HTMLSelectElement>("theme").value = settings.theme;
  byId<HTMLSelectElement>("mediaMode").value = settings.mediaMode;
  byId<HTMLInputElement>("tabCamouflage").checked = settings.tabCamouflage;
  byId<HTMLInputElement>("bossKeyEnabled").checked = settings.bossKeyEnabled;
  byId<HTMLInputElement>("workspaceName").value = settings.workspaceName;
}

function readForm(): Settings {
  return {
    enabled: byId<HTMLInputElement>("enabled").checked,
    theme: byId<HTMLSelectElement>("theme").value as SlackTheme,
    mediaMode: byId<HTMLSelectElement>("mediaMode").value as MediaMode,
    tabCamouflage: byId<HTMLInputElement>("tabCamouflage").checked,
    bossKeyEnabled: byId<HTMLInputElement>("bossKeyEnabled").checked,
    workspaceName: byId<HTMLInputElement>("workspaceName").value.trim() || DEFAULT_SETTINGS.workspaceName,
  };
}

function save(): void {
  const next = readForm();
  chromeApi?.storage.sync.set(next);
}

document.addEventListener("DOMContentLoaded", () => {
  if (chromeApi?.storage?.sync) {
    chromeApi.storage.sync.get(DEFAULT_SETTINGS as unknown as Record<string, unknown>, (items) => {
      hydrate({ ...DEFAULT_SETTINGS, ...(items as Partial<Settings>) });
    });
  } else {
    hydrate(DEFAULT_SETTINGS);
  }

  for (const id of ["enabled", "theme", "mediaMode", "tabCamouflage", "bossKeyEnabled"]) {
    byId(id).addEventListener("change", save);
  }
  byId("workspaceName").addEventListener("input", save);

  byId("bossBtn").addEventListener("click", () => {
    chromeApi?.tabs?.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId !== undefined) {
        chromeApi.tabs?.sendMessage(tabId, { type: "TOGGLE_BOSS_KEY" });
      }
    });
  });
});
