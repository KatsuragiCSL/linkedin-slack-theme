import { getChromeApi } from "./chrome-types.ts";
import {
  parseLinkedInDocument,
  triggerLikeOnDom,
  triggerLoadMoreOnDom,
  triggerSelectJobOnDom,
} from "./linkedin-parser.ts";
import { SlackShell } from "./slack-ui.ts";
import { BOOT_CACHE_KEY, DEFAULT_SETTINGS } from "./types.ts";
import type { BootCache, ChannelId, FeedPost, JobItem, Settings } from "./types.ts";

const SLACK_FAVICON_DATA_URL =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
      `<rect width="32" height="32" rx="7" fill="#4A154B"/>` +
      `<text x="16" y="23" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="22" fill="#FFFFFF">#</text>` +
      `</svg>`,
  );

let currentSettings: Settings = { ...DEFAULT_SETTINGS };
let shell: SlackShell | null = null;
let observer: MutationObserver | null = null;
let debounceTimer: number | null = null;
let lastHref = location.href;
let lastPathname = location.pathname;
const accumulatedPosts = new Map<string, FeedPost>();
const accumulatedJobs = new Map<string, JobItem>();
let lastJobDescription = "";
let originalTitle = document.title;
let originalFaviconHref: string | null = null;

function syncBootCache(settings: Settings): void {
  try {
    const cache: BootCache = { enabled: settings.enabled, theme: settings.theme };
    localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function applyTabCamouflage(channel: ChannelId): void {
  if (!currentSettings.enabled || !currentSettings.tabCamouflage) {
    restoreTabIdentity();
    return;
  }

  const ws = currentSettings.workspaceName || "Acme Engineering";
  document.title = `#${channel} | ${ws} - Slack`;

  let icon = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
  if (icon && originalFaviconHref === null && icon.href !== SLACK_FAVICON_DATA_URL) {
    originalFaviconHref = icon.href;
  }
  if (!icon) {
    icon = document.createElement("link");
    icon.rel = "icon";
    document.head.appendChild(icon);
  }
  if (icon.href !== SLACK_FAVICON_DATA_URL) {
    icon.href = SLACK_FAVICON_DATA_URL;
  }
}

function restoreTabIdentity(): void {
  if (originalTitle) {
    document.title = originalTitle;
  }
  if (originalFaviconHref) {
    const icon = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
    if (icon) icon.href = originalFaviconHref;
  }
}

function persistSettings(patch: Partial<Settings>): void {
  currentSettings = { ...currentSettings, ...patch };
  syncBootCache(currentSettings);
  const chromeApi = getChromeApi();
  chromeApi?.storage.sync.set(currentSettings);
  applySettingsState();
}

function refreshSnapshot(): void {
  if (!shell || !currentSettings.enabled) return;
  if (location.pathname !== lastPathname) {
    lastPathname = location.pathname;
    accumulatedPosts.clear();
    accumulatedJobs.clear();
    lastJobDescription = "";
  }

  const raw = parseLinkedInDocument(document, location.pathname);
  for (const post of raw.posts) {
    accumulatedPosts.set(post.id, post);
  }
  for (const job of raw.jobs) {
    const prev = accumulatedJobs.get(job.id);
    accumulatedJobs.set(job.id, {
      ...prev,
      ...job,
      description: job.description || prev?.description || "",
    });
  }
  if (raw.activeJobDescription) {
    lastJobDescription = raw.activeJobDescription;
  }

  shell.updateSnapshot({
    route: raw.route,
    posts: Array.from(accumulatedPosts.values()),
    jobs: Array.from(accumulatedJobs.values()),
    activeJobId: raw.activeJobId,
    activeJobDescription: raw.activeJobDescription || lastJobDescription,
  });
  applyTabCamouflage(shell.getActiveChannel());
}

function scheduleRefresh(): void {
  if (debounceTimer !== null) return;
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    refreshSnapshot();
  }, 180);
}

function startObserver(): void {
  if (observer) return;
  observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      const target = m.target as Element | null;
      if (target && target.closest?.("#lst-root")) continue;
      scheduleRefresh();
      return;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Catch late React SDUI hydration and SPA route transitions
  let warmupTicks = 0;
  window.setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      warmupTicks = 0;
      scheduleRefresh();
      return;
    }
    if (warmupTicks < 10) {
      warmupTicks++;
      scheduleRefresh();
    }
  }, 800);
}

function stopObserver(): void {
  observer?.disconnect();
  observer = null;
}

function applySettingsState(): void {
  syncBootCache(currentSettings);

  if (!currentSettings.enabled) {
    stopObserver();
    shell?.destroy();
    shell = null;
    restoreTabIdentity();
    return;
  }

  if (!shell) {
    shell = new SlackShell(currentSettings, {
      onNavigateChannel: (channel) => {
        if (channel === "jira-alerts" && !location.pathname.startsWith("/jobs")) {
          location.href = "https://www.linkedin.com/jobs/";
        } else if (channel === "general" && !location.pathname.startsWith("/feed")) {
          location.href = "https://www.linkedin.com/feed/";
        }
      },
      onLikePost: (postId) => {
        triggerLikeOnDom(document, postId);
        scheduleRefresh();
      },
      onSelectJob: (jobId) => {
        triggerSelectJobOnDom(document, jobId);
        window.setTimeout(refreshSnapshot, 350);
        window.setTimeout(refreshSnapshot, 950);
        window.setTimeout(refreshSnapshot, 1700);
      },
      onLoadMore: () => {
        triggerLoadMoreOnDom(window, document);
        window.setTimeout(refreshSnapshot, 450);
        window.setTimeout(refreshSnapshot, 1100);
        window.setTimeout(refreshSnapshot, 1900);
      },
      onSettingsChange: (patch) => {
        persistSettings(patch);
      },
      onChannelTitleChange: (channel) => {
        applyTabCamouflage(channel);
      },
    });
    shell.mount(document.body);
    startObserver();
  } else {
    shell.updateSettings(currentSettings);
  }

  refreshSnapshot();
}

function init(): void {
  originalTitle = document.title;
  const chromeApi = getChromeApi();

  if (chromeApi?.storage?.sync) {
    chromeApi.storage.sync.get(DEFAULT_SETTINGS as unknown as Record<string, unknown>, (items) => {
      currentSettings = { ...DEFAULT_SETTINGS, ...(items as Partial<Settings>) };
      applySettingsState();
    });

    chromeApi.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      const patch: Partial<Settings> = {};
      for (const [k, v] of Object.entries(changes)) {
        if (v && "newValue" in v) {
          (patch as Record<string, unknown>)[k] = v.newValue;
        }
      }
      currentSettings = { ...currentSettings, ...patch };
      applySettingsState();
    });

    chromeApi.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg.type === "TOGGLE_BOSS_KEY") {
        shell?.toggleBossKey();
        sendResponse({ ok: true });
        return true;
      }
      return false;
    });
  } else {
    applySettingsState();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}
