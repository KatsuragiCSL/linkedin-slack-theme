import { BOSS_STANDUP_MESSAGES } from "./boss-data.ts";
import { avatarColor, escapeHtml, initialsOf, sanitizeUrl } from "./html.ts";
import { collectDomDiagnostics } from "./linkedin-parser.ts";
import type {
  ChannelId,
  FeedPost,
  JobItem,
  MediaAttachment,
  ParsedSnapshot,
  Settings,
} from "./types.ts";

export interface SlackShellCallbacks {
  onNavigateChannel: (channel: ChannelId) => void;
  onLikePost: (postId: string) => void;
  onSelectJob: (jobId: string) => void;
  onLoadMore: () => void;
  onSettingsChange: (patch: Partial<Settings>) => void;
  onChannelTitleChange?: (channel: ChannelId) => void;
}

const CHANNEL_META: Record<ChannelId, { label: string; topic: string; count: string; hint: string }> = {
  general: {
    label: "general",
    topic: "Company-wide engineering updates and architecture notes",
    count: "142",
    hint: "LinkedIn Feed",
  },
  "jira-alerts": {
    label: "jira-alerts",
    topic: "Automated ticket triage & sprint backlog notifications (read-only)",
    count: "38",
    hint: "LinkedIn Jobs (disguised as Jira tickets)",
  },
  standup: {
    label: "standup",
    topic: "Async daily standup · Post yesterday / today / blockers by 10:00 AM",
    count: "24",
    hint: "Boss Key safe channel (Esc)",
  },
};

const FAKE_DMS = [
  { name: "Sarah Chen", online: true },
  { name: "Marcus Vance", online: true },
  { name: "DevOps Bot", online: true, isBot: true },
  { name: "Alex Rivera", online: false },
];

export class SlackShell {
  private root: HTMLElement | null = null;
  private settings: Settings;
  private callbacks: SlackShellCallbacks;
  private activeChannel: ChannelId = "general";
  private previousChannel: ChannelId = "general";
  private snapshot: ParsedSnapshot = {
    route: "feed",
    posts: [],
    jobs: [],
    activeJobId: null,
    activeJobDescription: "",
  };
  private searchQuery = "";
  private threadSelection: { kind: "post"; id: string } | { kind: "job"; id: string } | null = null;
  private expandedMedia = new Set<string>();
  private likedOverrides = new Map<string, boolean>();
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private lastMainHtml = "";
  private lastThreadHtml = "";

  constructor(settings: Settings, callbacks: SlackShellCallbacks) {
    this.settings = { ...settings };
    this.callbacks = callbacks;
  }

  public mount(container: HTMLElement = document.body): void {
    if (this.root) return;

    const root = document.createElement("div");
    root.id = "lst-root";
    root.className = "lst-shell";
    root.innerHTML = this.buildSkeletonHtml();
    container.appendChild(root);
    this.root = root;

    this.applyThemeClasses();
    this.bindEvents();
    this.renderAll();
  }

  public destroy(): void {
    if (this.keydownHandler) {
      window.removeEventListener("keydown", this.keydownHandler, true);
      this.keydownHandler = null;
    }
    this.root?.remove();
    this.root = null;
    this.lastMainHtml = "";
    this.lastThreadHtml = "";
    document.documentElement.classList.remove("lst-boot", "lst-active", "lst-theme-dark", "lst-theme-light");
  }

  public updateSettings(next: Settings): void {
    this.settings = { ...next };
    this.applyThemeClasses();
    this.renderHeader();
    this.renderSidebar();
    this.renderMessages(true);
    this.renderThread(true);
  }

  public updateSnapshot(snapshot: ParsedSnapshot): void {
    this.snapshot = snapshot;
    if (this.activeChannel !== "standup") {
      if (snapshot.route === "jobs" && this.activeChannel !== "jira-alerts") {
        this.activeChannel = "jira-alerts";
        this.callbacks.onChannelTitleChange?.(this.activeChannel);
      } else if (snapshot.route === "feed" && this.activeChannel !== "general") {
        this.activeChannel = "general";
        this.callbacks.onChannelTitleChange?.(this.activeChannel);
      }
    }
    this.renderSidebar();
    this.renderHeader();
    this.renderMessages(false);
    this.renderThread(false);
  }

  public setChannel(channel: ChannelId): void {
    if (channel !== "standup") {
      this.previousChannel = channel;
    }
    this.activeChannel = channel;
    this.threadSelection = null;
    this.callbacks.onChannelTitleChange?.(channel);
    this.renderSidebar();
    this.renderHeader();
    this.renderMessages(true);
    this.renderThread(true);
  }

  public toggleBossKey(): void {
    if (this.activeChannel === "standup") {
      this.setChannel(this.previousChannel === "standup" ? "general" : this.previousChannel);
    } else {
      this.previousChannel = this.activeChannel;
      this.setChannel("standup");
    }
  }

  public getActiveChannel(): ChannelId {
    return this.activeChannel;
  }

  private applyThemeClasses(): void {
    const html = document.documentElement;
    html.classList.remove("lst-boot", "lst-theme-dark", "lst-theme-light");
    html.classList.add("lst-active", `lst-theme-${this.settings.theme}`);
  }

  private buildSkeletonHtml(): string {
    return `
      <header class="lst-topbar">
        <div class="lst-topbar-left">
          <button class="lst-icon-btn" data-action="toggle-boss" title="Boss Key (Esc): Switch to #standup">Esc · Standup</button>
        </div>
        <div class="lst-search-wrap">
          <input class="lst-search-input" type="search" placeholder="Search messages, tickets, or people" aria-label="Search workspace" />
        </div>
        <div class="lst-topbar-right">
          <button class="lst-icon-btn" data-action="cycle-media" title="Toggle media privacy mode"></button>
          <button class="lst-icon-btn" data-action="toggle-theme" title="Switch Dark / Light Slack theme"></button>
          <button class="lst-icon-btn lst-exit-btn" data-action="disable-theme" title="Temporarily reveal original LinkedIn">Exit Stealth</button>
        </div>
      </header>
      <div class="lst-workspace">
        <aside class="lst-rail" aria-label="Workspaces">
          <div class="lst-rail-badge lst-rail-active" title="Current workspace">AE</div>
          <div class="lst-rail-badge" title="Ops & Infra">OP</div>
          <div class="lst-rail-badge lst-rail-add" title="Add workspace">+</div>
        </aside>
        <aside class="lst-sidebar" aria-label="Channels">
          <div class="lst-ws-header">
            <span class="lst-ws-name"></span>
            <span class="lst-ws-status">● Online</span>
          </div>
          <div class="lst-nav-scroll">
            <div class="lst-section-title">Channels</div>
            <div class="lst-channel-list"></div>
            <div class="lst-section-title">Direct messages</div>
            <div class="lst-dm-list"></div>
          </div>
          <div class="lst-sidebar-footer">
            <span>Press <kbd>Esc</kbd> for instant #standup</span>
          </div>
        </aside>
        <main class="lst-main">
          <div class="lst-channel-header"></div>
          <div class="lst-messages" role="log" aria-live="polite"></div>
          <div class="lst-composer-wrap">
            <div class="lst-composer">
              <span class="lst-composer-placeholder"></span>
              <button class="lst-load-more-btn" data-action="load-more">Load older messages</button>
            </div>
          </div>
        </main>
        <aside class="lst-thread lst-hidden" aria-label="Thread details"></aside>
      </div>
    `;
  }

  private bindEvents(): void {
    if (!this.root) return;

    this.root.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-action]");
      if (!target) return;
      const action = target.dataset.action;

      if (action === "switch-channel") {
        const ch = target.dataset.channel as ChannelId | undefined;
        if (ch) {
          this.setChannel(ch);
          if (ch !== "standup") {
            this.callbacks.onNavigateChannel(ch);
          }
        }
      } else if (action === "toggle-boss") {
        this.toggleBossKey();
      } else if (action === "toggle-theme") {
        const nextTheme = this.settings.theme === "dark" ? "light" : "dark";
        this.settings = { ...this.settings, theme: nextTheme };
        this.applyThemeClasses();
        this.renderHeader();
        this.callbacks.onSettingsChange({ theme: nextTheme });
      } else if (action === "cycle-media") {
        const order: Settings["mediaMode"][] = ["collapse", "blur", "show"];
        const nextMode = order[(order.indexOf(this.settings.mediaMode) + 1) % order.length];
        this.settings = { ...this.settings, mediaMode: nextMode };
        this.renderHeader();
        this.renderMessages(true);
        this.callbacks.onSettingsChange({ mediaMode: nextMode });
      } else if (action === "disable-theme") {
        this.callbacks.onSettingsChange({ enabled: false });
      } else if (action === "like-post") {
        const postId = target.dataset.postId;
        if (postId) {
          const current = this.isPostLiked(postId);
          this.likedOverrides.set(postId, !current);
          this.callbacks.onLikePost(postId);
          this.renderMessages(true);
        }
      } else if (action === "open-post-thread") {
        const postId = target.dataset.postId;
        if (postId) {
          this.threadSelection = { kind: "post", id: postId };
          this.renderThread(true);
        }
      } else if (action === "open-job-thread") {
        const jobId = target.dataset.jobId;
        if (jobId) {
          this.threadSelection = { kind: "job", id: jobId };
          this.callbacks.onSelectJob(jobId);
          this.renderThread(true);
        }
      } else if (action === "close-thread") {
        this.threadSelection = null;
        this.renderThread(true);
      } else if (action === "expand-media") {
        const key = target.dataset.mediaKey;
        if (key) {
          if (this.expandedMedia.has(key)) this.expandedMedia.delete(key);
          else this.expandedMedia.add(key);
          this.renderMessages(true);
        }
      } else if (action === "load-more") {
        const origLabel = target.textContent ?? "Load older messages";
        target.textContent = "Loading…";
        this.callbacks.onLoadMore();
        window.setTimeout(() => {
          if (target.isConnected) target.textContent = origLabel;
        }, 1200);
      } else if (action === "copy-diagnostics") {
        const diag = collectDomDiagnostics(document);
        navigator.clipboard?.writeText(diag).catch(() => {});
        target.textContent = "Copied DOM Diagnostics!";
      }
    });

    // Auto-load older messages when scrolling near the bottom of the Slack message list
    const msgList = this.root.querySelector<HTMLElement>(".lst-messages");
    let lastAutoLoad = 0;
    msgList?.addEventListener("scroll", () => {
      if (this.activeChannel === "standup") return;
      const nearBottom = msgList.scrollTop + msgList.clientHeight >= msgList.scrollHeight - 160;
      const now = Date.now();
      if (nearBottom && now - lastAutoLoad > 1800) {
        lastAutoLoad = now;
        this.callbacks.onLoadMore();
      }
    });

    const searchInput = this.root.querySelector<HTMLInputElement>(".lst-search-input");
    searchInput?.addEventListener("input", () => {
      this.searchQuery = searchInput.value.trim().toLowerCase();
      this.renderMessages(true);
    });

    this.keydownHandler = (e: KeyboardEvent) => {
      if (!this.settings.bossKeyEnabled) return;
      if (e.key === "Escape") {
        const activeTag = (document.activeElement?.tagName ?? "").toLowerCase();
        if (activeTag === "input" || activeTag === "textarea") {
          (document.activeElement as HTMLElement).blur();
        }
        e.preventDefault();
        e.stopPropagation();
        this.toggleBossKey();
      }
    };
    window.addEventListener("keydown", this.keydownHandler, true);
  }

  private renderAll(): void {
    this.renderHeader();
    this.renderSidebar();
    this.renderMessages(true);
    this.renderThread(true);
  }

  private renderHeader(): void {
    if (!this.root) return;
    const wsName = this.settings.workspaceName || "Acme Engineering";
    const railBadge = this.root.querySelector(".lst-rail-active");
    if (railBadge) railBadge.textContent = initialsOf(wsName);

    const wsEl = this.root.querySelector(".lst-ws-name");
    if (wsEl) wsEl.textContent = wsName;

    const mediaBtn = this.root.querySelector('[data-action="cycle-media"]');
    if (mediaBtn) {
      const labels: Record<Settings["mediaMode"], string> = {
        collapse: "Media: Hidden",
        blur: "Media: Blur",
        show: "Media: Visible",
      };
      mediaBtn.textContent = labels[this.settings.mediaMode];
    }

    const themeBtn = this.root.querySelector('[data-action="toggle-theme"]');
    if (themeBtn) {
      themeBtn.textContent = this.settings.theme === "dark" ? "Theme: Dark" : "Theme: Light";
    }

    const meta = CHANNEL_META[this.activeChannel];
    const chHeader = this.root.querySelector(".lst-channel-header");
    if (chHeader) {
      chHeader.innerHTML = `
        <div class="lst-ch-title-group">
          <span class="lst-ch-hash">#</span>
          <span class="lst-ch-name">${escapeHtml(meta.label)}</span>
          <span class="lst-ch-topic">${escapeHtml(meta.topic)}</span>
        </div>
        <div class="lst-ch-members">${escapeHtml(meta.count)} members</div>
      `;
    }

    const placeholder = this.root.querySelector(".lst-composer-placeholder");
    if (placeholder) {
      placeholder.textContent = `Message #${meta.label} (read-only mirror)`;
    }
  }

  private renderSidebar(): void {
    if (!this.root) return;
    const chList = this.root.querySelector(".lst-channel-list");
    if (chList) {
      const channels: Array<{ id: ChannelId; badge?: string }> = [
        { id: "general", badge: this.snapshot.posts.length > 0 ? String(this.snapshot.posts.length) : undefined },
        { id: "jira-alerts", badge: this.snapshot.jobs.length > 0 ? String(this.snapshot.jobs.length) : undefined },
        { id: "standup" },
      ];

      chList.innerHTML = channels
        .map(({ id, badge }) => {
          const active = id === this.activeChannel ? " lst-nav-active" : "";
          const badgeHtml = badge ? `<span class="lst-nav-badge">${escapeHtml(badge)}</span>` : "";
          return `
            <button class="lst-nav-item${active}" data-action="switch-channel" data-channel="${id}" title="${escapeHtml(CHANNEL_META[id].hint)}">
              <span class="lst-nav-hash">#</span>
              <span class="lst-nav-label">${escapeHtml(CHANNEL_META[id].label)}</span>
              ${badgeHtml}
            </button>
          `;
        })
        .join("");
    }

    const dmList = this.root.querySelector(".lst-dm-list");
    if (dmList) {
      dmList.innerHTML = FAKE_DMS.map((dm) => {
        const dotClass = dm.online ? "lst-dot-online" : "lst-dot-offline";
        const tag = dm.isBot ? `<span class="lst-app-pill">APP</span>` : "";
        return `
          <button class="lst-nav-item" data-action="switch-channel" data-channel="standup">
            <span class="lst-presence-dot ${dotClass}"></span>
            <span class="lst-nav-label">${escapeHtml(dm.name)}</span>
            ${tag}
          </button>
        `;
      }).join("");
    }
  }

  private isPostLiked(postId: string): boolean {
    if (this.likedOverrides.has(postId)) {
      return this.likedOverrides.get(postId) === true;
    }
    const post = this.snapshot.posts.find((p) => p.id === postId);
    return post?.isLiked ?? false;
  }

  private renderMessages(force: boolean): void {
    if (!this.root) return;
    const container = this.root.querySelector(".lst-messages");
    if (!container) return;

    let html = "";
    if (this.activeChannel === "standup") {
      html = this.renderStandupMessages();
    } else if (this.activeChannel === "jira-alerts") {
      html = this.renderJobMessages();
    } else {
      html = this.renderFeedMessages();
    }

    if (!force && html === this.lastMainHtml) return;
    this.lastMainHtml = html;
    container.innerHTML = html;
  }

  private renderStandupMessages(): string {
    const q = this.searchQuery;
    const items = BOSS_STANDUP_MESSAGES.filter(
      (m) => !q || m.author.toLowerCase().includes(q) || m.body.toLowerCase().includes(q),
    );
    return `
      <div class="lst-date-divider"><span>Today</span></div>
      ${items
        .map((m) => {
          const isBot = m.role === "APP";
          const color = avatarColor(m.author);
          const reactions = m.reactions
            .map((r) => `<span class="lst-reaction">${escapeHtml(r.emoji)} <span>${r.count}</span></span>`)
            .join("");
          return `
            <article class="lst-msg">
              <div class="lst-avatar" style="background:${color}">${escapeHtml(initialsOf(m.author))}</div>
              <div class="lst-msg-body">
                <div class="lst-msg-meta">
                  <span class="lst-author">${escapeHtml(m.author)}</span>
                  ${isBot ? `<span class="lst-app-pill">APP</span>` : `<span class="lst-role">${escapeHtml(m.role)}</span>`}
                  <span class="lst-time">${escapeHtml(m.timeText)}</span>
                </div>
                <div class="lst-text">${escapeHtml(m.body)}</div>
                <div class="lst-reactions">${reactions}</div>
              </div>
            </article>
          `;
        })
        .join("")}
    `;
  }

  private renderFeedMessages(): string {
    const q = this.searchQuery;
    const posts = this.snapshot.posts.filter((p) => {
      if (p.isPromoted) return false;
      if (!q) return true;
      return (
        p.author.toLowerCase().includes(q) ||
        p.headline.toLowerCase().includes(q) ||
        p.body.toLowerCase().includes(q)
      );
    });

    if (posts.length === 0) {
      return `
        <div class="lst-empty">
          <div class="lst-empty-title">#general is synced with LinkedIn Feed</div>
          <p>Waiting for LinkedIn feed posts to hydrate… Try clicking <strong>Load older messages</strong> below, or refresh on <code>linkedin.com/feed</code>.</p>
          <button class="lst-secondary-btn" data-action="copy-diagnostics">Copy DOM Diagnostics</button>
        </div>
      `;
    }

    return `
      <div class="lst-date-divider"><span>Today</span></div>
      ${posts.map((post) => this.renderPostCard(post)).join("")}
    `;
  }

  private renderPostCard(post: FeedPost): string {
    const color = avatarColor(post.author);
    const liked = this.isPostLiked(post.id);
    const mediaHtml = post.media.length > 0
      ? `<div class="lst-media-list">${post.media.map((m, i) => this.renderMedia(post.id, m, i)).join("")}</div>`
      : "";

    const reactions: string[] = [];
    if (post.likesCount || liked) {
      const activeCls = liked ? " lst-reaction-active" : "";
      const countText = post.likesCount || "1";
      reactions.push(
        `<button class="lst-reaction${activeCls}" data-action="like-post" data-post-id="${escapeHtml(post.id)}">👍 <span>${escapeHtml(countText)}</span></button>`,
      );
    }
    if (post.commentsCount) {
      reactions.push(
        `<button class="lst-reaction" data-action="open-post-thread" data-post-id="${escapeHtml(post.id)}">💬 <span>${escapeHtml(post.commentsCount)} replies</span></button>`,
      );
    }

    const avatarHtml = this.settings.mediaMode === "show" && post.avatarUrl
      ? `<img class="lst-avatar-img" src="${escapeHtml(post.avatarUrl)}" alt="" />`
      : `<div class="lst-avatar" style="background:${color}">${escapeHtml(initialsOf(post.author))}</div>`;

    return `
      <article class="lst-msg" data-post-id="${escapeHtml(post.id)}">
        ${avatarHtml}
        <div class="lst-msg-body">
          <div class="lst-msg-meta">
            <span class="lst-author">${escapeHtml(post.author)}</span>
            ${post.headline ? `<span class="lst-role">${escapeHtml(post.headline)}</span>` : ""}
            <span class="lst-time">${escapeHtml(post.timeText)}</span>
          </div>
          <div class="lst-text">${escapeHtml(post.body)}</div>
          ${mediaHtml}
          <div class="lst-reactions">
            ${reactions.join("")}
            <button class="lst-inline-link" data-action="open-post-thread" data-post-id="${escapeHtml(post.id)}">View thread</button>
          </div>
        </div>
        <div class="lst-hover-actions">
          <button class="lst-hover-btn" data-action="like-post" data-post-id="${escapeHtml(post.id)}" title="React 👍">👍</button>
          <button class="lst-hover-btn" data-action="open-post-thread" data-post-id="${escapeHtml(post.id)}" title="Open in thread">💬</button>
          ${post.postUrl ? `<a class="lst-hover-btn" href="${escapeHtml(post.postUrl)}" target="_blank" rel="noopener noreferrer" title="Open original post">↗</a>` : ""}
        </div>
      </article>
    `;
  }

  private renderMedia(postId: string, item: MediaAttachment, idx: number): string {
    const key = `${postId}:${idx}`;
    const safeSrc = sanitizeUrl(item.src);
    if (!safeSrc) return "";

    if (this.settings.mediaMode === "collapse" && !this.expandedMedia.has(key)) {
      return `
        <button class="lst-file-chip" data-action="expand-media" data-media-key="${escapeHtml(key)}">
          <span class="lst-file-icon">📎</span>
          <span class="lst-file-name">${escapeHtml(item.label)}</span>
          <span class="lst-file-meta">PNG · Click to preview</span>
        </button>
      `;
    }

    const blurCls = this.settings.mediaMode === "blur" ? " lst-img-blur" : "";
    const hideBtn = this.settings.mediaMode === "collapse"
      ? `<button class="lst-inline-link" data-action="expand-media" data-media-key="${escapeHtml(key)}">Collapse attachment</button>`
      : "";

    return `
      <div class="lst-media-card">
        <img class="lst-media-img${blurCls}" src="${escapeHtml(safeSrc)}" alt="${escapeHtml(item.alt)}" loading="lazy" />
        ${hideBtn}
      </div>
    `;
  }

  private renderJobMessages(): string {
    const q = this.searchQuery;
    const jobs = this.snapshot.jobs.filter((j) => {
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.ticketCode.toLowerCase().includes(q)
      );
    });

    if (jobs.length === 0) {
      return `
        <div class="lst-empty">
          <div class="lst-empty-title">#jira-alerts is synced with LinkedIn Jobs</div>
          <p>Waiting for LinkedIn job listings… Make sure you are on <code>linkedin.com/jobs</code> (clicking <strong>#jira-alerts</strong> in the sidebar opens it automatically).</p>
          <button class="lst-secondary-btn" data-action="copy-diagnostics">Copy DOM Diagnostics</button>
        </div>
      `;
    }

    return `
      <div class="lst-date-divider"><span>Open Tickets</span></div>
      ${jobs.map((job) => this.renderJobCard(job)).join("")}
    `;
  }

  private renderJobCard(job: JobItem): string {
    const selected = this.threadSelection?.kind === "job" && this.threadSelection.id === job.id;
    const selectedCls = selected ? " lst-msg-selected" : "";
    const metaParts = [job.company, job.location, job.salary].filter(Boolean);

    return `
      <article class="lst-msg${selectedCls}" data-job-id="${escapeHtml(job.id)}">
        <div class="lst-avatar lst-bot-avatar">JR</div>
        <div class="lst-msg-body">
          <div class="lst-msg-meta">
            <span class="lst-author">Jira Cloud</span>
            <span class="lst-app-pill">APP</span>
            <span class="lst-time">${escapeHtml(job.postedText)}</span>
          </div>
          <div class="lst-ticket-card" data-action="open-job-thread" data-job-id="${escapeHtml(job.id)}">
            <div class="lst-ticket-title">
              <span class="lst-ticket-code">[${escapeHtml(job.ticketCode)}]</span>
              <span>${escapeHtml(job.title)}</span>
            </div>
            <div class="lst-ticket-meta">${escapeHtml(metaParts.join(" · "))}</div>
            <div class="lst-ticket-tags">
              <span class="lst-tag">Priority: P2</span>
              ${job.isEasyApply ? `<span class="lst-tag lst-tag-green">Quick Triage</span>` : ""}
              <span class="lst-inline-link">Inspect ticket details →</span>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  private renderThread(force: boolean): void {
    if (!this.root) return;
    const pane = this.root.querySelector<HTMLElement>(".lst-thread");
    if (!pane) return;

    if (!this.threadSelection) {
      pane.classList.add("lst-hidden");
      this.lastThreadHtml = "";
      return;
    }

    let html = "";
    if (this.threadSelection.kind === "post") {
      const post = this.snapshot.posts.find((p) => p.id === this.threadSelection?.id);
      if (!post) {
        pane.classList.add("lst-hidden");
        return;
      }
      html = `
        <div class="lst-thread-header">
          <div>
            <div class="lst-thread-title">Thread</div>
            <div class="lst-thread-sub">#general</div>
          </div>
          <button class="lst-icon-btn" data-action="close-thread" title="Close thread">✕</button>
        </div>
        <div class="lst-thread-content">
          <div class="lst-msg-meta">
            <span class="lst-author">${escapeHtml(post.author)}</span>
            <span class="lst-time">${escapeHtml(post.timeText)}</span>
          </div>
          ${post.headline ? `<div class="lst-thread-role">${escapeHtml(post.headline)}</div>` : ""}
          <div class="lst-text lst-thread-body">${escapeHtml(post.body)}</div>
          <div class="lst-thread-actions">
            <button class="lst-primary-btn" data-action="like-post" data-post-id="${escapeHtml(post.id)}">
              ${this.isPostLiked(post.id) ? "👍 Reacted" : "👍 React"}
            </button>
            ${post.postUrl ? `<a class="lst-secondary-btn" href="${escapeHtml(post.postUrl)}" target="_blank" rel="noopener noreferrer">Open original ↗</a>` : ""}
          </div>
        </div>
      `;
    } else {
      const job = this.snapshot.jobs.find((j) => j.id === this.threadSelection?.id);
      if (!job) {
        pane.classList.add("lst-hidden");
        return;
      }
      const desc = job.description ||
        (this.snapshot.activeJobId === job.id ? this.snapshot.activeJobDescription : "") ||
        this.snapshot.activeJobDescription ||
        "Loading ticket specification from LinkedIn… Click 'Open ticket ↗' if LinkedIn hasn't loaded the detail pane yet.";

      html = `
        <div class="lst-thread-header">
          <div>
            <div class="lst-thread-title">${escapeHtml(job.ticketCode)}</div>
            <div class="lst-thread-sub">#jira-alerts</div>
          </div>
          <button class="lst-icon-btn" data-action="close-thread" title="Close thread">✕</button>
        </div>
        <div class="lst-thread-content">
          <div class="lst-thread-job-title">${escapeHtml(job.title)}</div>
          <div class="lst-thread-role">${escapeHtml([job.company, job.location, job.salary].filter(Boolean).join(" · "))}</div>
          <div class="lst-text lst-thread-body">${escapeHtml(desc)}</div>
          <div class="lst-thread-actions">
            ${job.jobUrl ? `<a class="lst-primary-btn" href="${escapeHtml(job.jobUrl)}" target="_blank" rel="noopener noreferrer">Open &amp; Apply ↗</a>` : ""}
          </div>
        </div>
      `;
    }

    pane.classList.remove("lst-hidden");
    if (!force && html === this.lastThreadHtml) return;
    this.lastThreadHtml = html;
    pane.innerHTML = html;
  }
}
