import { parseLinkedInDocument, triggerLikeOnDom } from "./linkedin-parser.ts";
import { SlackShell } from "./slack-ui.ts";
import { DEFAULT_SETTINGS } from "./types.ts";
import type { ChannelId, Settings } from "./types.ts";

let settings: Settings = { ...DEFAULT_SETTINGS, enabled: true };
let shell: SlackShell | null = null;
let demoRoute: "/feed/" | "/jobs/" = "/feed/";

function updateTitle(channel: ChannelId): void {
  if (!settings.enabled) {
    document.title = "Feed | LinkedIn (Demo)";
    return;
  }
  document.title = `#${channel} | ${settings.workspaceName} - Slack`;
}

function mountShell(): void {
  if (shell) return;
  const restoreBar = document.getElementById("demo-restore-bar");
  restoreBar?.classList.add("demo-hidden");

  shell = new SlackShell(settings, {
    onNavigateChannel: (ch) => {
      demoRoute = ch === "jira-alerts" ? "/jobs/" : "/feed/";
      syncSnapshot();
    },
    onLikePost: (postId) => {
      triggerLikeOnDom(document, postId);
      syncSnapshot();
    },
    onSelectJob: (_jobId) => {
      syncSnapshot();
    },
    onLoadMore: () => {
      const feed = document.getElementById("mock-feed-list");
      if (!feed) return;
      const count = feed.querySelectorAll("article[data-lst-post]").length + 1;
      const article = document.createElement("article");
      article.setAttribute("data-lst-post", "");
      article.setAttribute("data-urn", `urn:li:activity:990000${count}`);
      article.innerHTML = `
        <span data-lst-author>Jordan Kim</span>
        <span data-lst-headline>Principal Engineer · Distributed Systems</span>
        <span data-lst-time>${count + 2}h</span>
        <div data-lst-body>Unpopular opinion: most microservices should have stayed a well-structured modular monolith with one Postgres database and a boring deploy script.</div>
        <span data-lst-likes>${120 + count * 17}</span>
        <span data-lst-comments>${14 + count * 3}</span>
        <button data-lst-like-btn aria-pressed="false">Like</button>
      `;
      feed.appendChild(article);
      syncSnapshot();
    },
    onSettingsChange: (patch) => {
      settings = { ...settings, ...patch };
      if (!settings.enabled) {
        unmountShell();
      } else {
        shell?.updateSettings(settings);
        if (shell) updateTitle(shell.getActiveChannel());
      }
    },
    onChannelTitleChange: (ch) => updateTitle(ch),
  });

  shell.mount(document.body);
  syncSnapshot();
  updateTitle(shell.getActiveChannel());
}

function unmountShell(): void {
  shell?.destroy();
  shell = null;
  document.title = "Feed | LinkedIn (Demo)";
  const restoreBar = document.getElementById("demo-restore-bar");
  restoreBar?.classList.remove("demo-hidden");
}

function syncSnapshot(): void {
  if (!shell) return;
  const snapshot = parseLinkedInDocument(document, demoRoute);
  shell.updateSnapshot(snapshot);
}

document.addEventListener("DOMContentLoaded", () => {
  const enableBtn = document.getElementById("demo-enable-btn");
  enableBtn?.addEventListener("click", () => {
    settings = { ...settings, enabled: true };
    mountShell();
  });

  // Wire mock like buttons so clicking them updates aria-pressed cleanly
  document.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-lst-like-btn]");
    if (!btn) return;
    const pressed = btn.getAttribute("aria-pressed") === "true";
    btn.setAttribute("aria-pressed", pressed ? "false" : "true");
  });

  mountShell();
});
