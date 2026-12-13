import { formatTicketCode, normalizeWhitespace, sanitizeUrl, simpleHash } from "./html.ts";
import type { FeedPost, JobItem, LinkedInRoute, MediaAttachment, ParsedSnapshot } from "./types.ts";

export function detectLinkedInRoute(pathname: string): LinkedInRoute {
  const path = pathname.toLowerCase();
  if (path.startsWith("/jobs")) return "jobs";
  if (path === "/" || path.startsWith("/feed") || path.startsWith("/posts")) return "feed";
  return "other";
}

function isInsideOverlay(el: Element): boolean {
  return el.closest("#lst-root") !== null;
}

function textOf(el: Element | null | undefined): string {
  if (!el) return "";
  return normalizeWhitespace(el.textContent ?? "");
}

const BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "SECTION",
  "ARTICLE",
  "UL",
  "OL",
  "BLOCKQUOTE",
  "TR",
  "PRE",
]);

const HEADING_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);

export function structuredTextOf(root: Node | null | undefined): string {
  if (!root) return "";
  const chunks: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      // Text node
      const val = (node.nodeValue ?? "").replace(/\s+/g, " ");
      if (val) chunks.push(val);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return;
    if (tag === "BR") {
      chunks.push("\n");
      return;
    }
    if (tag === "LI") {
      chunks.push("\n• ");
      for (const child of Array.from(el.childNodes)) walk(child);
      chunks.push("\n");
      return;
    }
    if (HEADING_TAGS.has(tag)) {
      chunks.push("\n\n");
      for (const child of Array.from(el.childNodes)) walk(child);
      chunks.push("\n");
      return;
    }
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) chunks.push("\n");
    for (const child of Array.from(el.childNodes)) walk(child);
    if (isBlock) chunks.push("\n");
  };

  walk(root);

  return chunks
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\s*(?:\.\.\.|…)\s*(?:see\s+)?more\s*$/i, "")
    .trim();
}

function firstMatch(root: ParentNode, selectors: string[]): Element | null {
  for (const sel of selectors) {
    const el = root.querySelector(sel);
    if (el) return el;
  }
  return null;
}

function firstText(root: ParentNode, selectors: string[]): string {
  for (const sel of selectors) {
    const el = root.querySelector(sel);
    if (el) {
      const txt = textOf(el);
      if (txt) return txt;
    }
  }
  return "";
}

function extractPostId(card: Element, fallbackSeed: string): string {
  const compKey = card.getAttribute("componentkey") ?? "";
  if (compKey) return compKey;

  const urn = card.getAttribute("data-urn") ??
    card.getAttribute("data-id") ??
    card.querySelector("[data-urn]")?.getAttribute("data-urn") ??
    card.querySelector("[data-id*='urn:li:activity']")?.getAttribute("data-id") ??
    "";
  if (urn) return urn;

  const link = card.querySelector('a[href*="/feed/update/"], a[href*="/posts/"]');
  const href = link?.getAttribute("href") ?? "";
  if (href) return href.split("?")[0];

  return `post-${Math.abs(simpleHash(fallbackSeed))}`;
}

function cleanAuthorName(raw: string): string {
  const firstLine = raw.split("\n")[0]?.trim() ?? "";
  return firstLine
    .replace(/\s*[•·]\s*(1st|2nd|3rd\+?|Following|Follow|Verified).*$/i, "")
    .replace(/^View\s+/i, "")
    .replace(/['’]s\s+profile$/i, "")
    .trim();
}

function extractSduiAuthor(card: Element): { author: string; headline: string; timeText: string } {
  let author = firstText(card, [
    ".update-components-actor__name span[aria-hidden='true']",
    ".update-components-actor__title span[aria-hidden='true']",
    ".feed-shared-actor__name span[aria-hidden='true']",
    "[data-lst-author]",
  ]);

  let headline = firstText(card, [
    ".update-components-actor__description span[aria-hidden='true']",
    ".feed-shared-actor__description span[aria-hidden='true']",
    "[data-lst-headline]",
  ]);

  let timeText = firstText(card, [
    ".update-components-actor__sub-description span[aria-hidden='true']",
    ".feed-shared-actor__sub-description span[aria-hidden='true']",
    "[data-lst-time]",
    "time",
  ]).replace(/\s*[•·].*$/, "").trim();

  // Modern LinkedIn 2025/2026 React SDUI fallback: inspect profile/company anchor blocks
  if (!author) {
    const profileLinks = Array.from(
      card.querySelectorAll('a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]'),
    );
    for (const a of profileLinks) {
      const raw = textOf(a);
      if (!raw) continue;
      // Often contains "Name • 2nd \n Headline \n 3h •" or just "Name"
      const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
      const candidate = cleanAuthorName(lines[0] ?? "");
      if (candidate.length >= 2 && candidate.length <= 80 && !/^(like|comment|repost|send|follow)$/i.test(candidate)) {
        author = candidate;
        if (!headline && lines[1] && !/^\d+\s*[smhdw]|^(promoted|edited)/i.test(lines[1])) {
          headline = lines[1];
        }
        if (!timeText) {
          const timeLine = lines.find((l) => /^\d+\s*(s|m|h|d|w|mo|yr)\b/i.test(l));
          if (timeLine) timeText = timeLine.replace(/\s*[•·].*$/, "").trim();
        }
        break;
      }
    }
  }

  // Fallback via aria-label on post menu/hide buttons
  if (!author) {
    const menuBtn = card.querySelector(
      'button[aria-label*="post by " i], button[aria-label^="Hide post by " i]',
    );
    const label = menuBtn?.getAttribute("aria-label") ?? "";
    const match = label.match(/post by\s+(.+?)(?:\s*$|\.)/i);
    if (match?.[1]) author = cleanAuthorName(match[1]);
  }

  // Fallback time scan inside top header spans/paragraphs
  if (!timeText) {
    const shortNodes = Array.from(card.querySelectorAll("span, p")).slice(0, 24);
    for (const node of shortNodes) {
      const txt = textOf(node);
      if (/^\d+\s*(s|m|h|d|w|mo|yr)\b(\s*[•·].*)?$/i.test(txt)) {
        timeText = txt.replace(/\s*[•·].*$/, "").trim();
        break;
      }
    }
  }

  return { author, headline, timeText };
}

function extractBody(card: Element): string {
  const directEl = firstMatch(card, [
    '[data-testid="expandable-text-box"]',
    ".update-components-text",
    ".feed-shared-update-v2__description",
    ".feed-shared-text",
    "[data-lst-body]",
  ]);
  if (directEl) {
    const formatted = structuredTextOf(directEl);
    if (formatted) return formatted;
  }

  // Structural fallback: pick the longest meaningful paragraph/div inside the card
  const blocks = Array.from(card.querySelectorAll("p, span[dir='ltr'], div[dir='ltr']"));
  let best = "";
  for (const el of blocks) {
    if (el.closest("button, nav, footer")) continue;
    const txt = structuredTextOf(el);
    if (txt.length > best.length && txt.length >= 24) {
      best = txt;
    }
  }
  return best;
}

function extractMedia(card: Element): MediaAttachment[] {
  const imgs = Array.from(
    card.querySelectorAll(
      ".update-components-image img, .feed-shared-image img, [data-test-id='feed-image'] img, img[data-lst-media], img[src*='media.licdn.com/dms/image']",
    ),
  );
  const seen = new Set<string>();
  const media: MediaAttachment[] = [];

  for (const img of imgs) {
    const src = sanitizeUrl(img.getAttribute("src") ?? "");
    if (!src || seen.has(src)) continue;
    // Skip profile avatars & tiny company logos
    if (/profile-displayphoto|company-logo|shrink_100|shrink_200/i.test(src)) continue;
    const w = Number(img.getAttribute("width") ?? "0");
    if (w > 0 && w < 80) continue;
    seen.add(src);
    const idx = media.length + 1;
    media.push({
      src,
      alt: (img.getAttribute("alt") ?? "").trim(),
      label: `attachment-0${idx}.png`,
    });
  }
  return media;
}

function findLikeButton(card: Element): HTMLButtonElement | null {
  const byAria = card.querySelector<HTMLButtonElement>(
    'button[aria-label*="Like" i], button[aria-label*="React" i], button[data-lst-like-btn]',
  );
  if (byAria) return byAria;
  for (const btn of Array.from(card.querySelectorAll<HTMLButtonElement>("button"))) {
    if (/^like$/i.test(textOf(btn))) return btn;
  }
  return null;
}

function collectFeedCards(doc: Document): Element[] {
  const primarySelectors = [
    '[role="listitem"][componentkey*="FeedType_MAIN_FEED"]',
    '[componentkey*="FeedType_MAIN_FEED"]',
    '[data-view-name="feed-full-update"]',
    '[data-urn*="urn:li:activity"]',
    '[data-id*="urn:li:activity"]',
    ".feed-shared-update-v2",
    "article[data-lst-post]",
  ];

  const rawCards: Element[] = [];
  const seenNodes = new Set<Element>();

  const addIfUnique = (el: Element) => {
    if (isInsideOverlay(el) || seenNodes.has(el)) return;
    if (rawCards.some((existing) => existing.contains(el))) return;
    seenNodes.add(el);
    rawCards.push(el);
  };

  for (const sel of primarySelectors) {
    for (const el of Array.from(doc.querySelectorAll(sel))) {
      addIfUnique(el);
    }
  }

  // Structural fallback for newer LinkedIn SDUI builds without FeedType_MAIN_FEED
  if (rawCards.length === 0) {
    const mainRoot = doc.querySelector('main, [role="main"]') ?? doc.body;
    if (mainRoot) {
      for (const el of Array.from(mainRoot.querySelectorAll('[role="listitem"], article'))) {
        if (isInsideOverlay(el)) continue;
        const hasBody = el.querySelector('[data-testid="expandable-text-box"]') !== null;
        const hasActorAndAction =
          el.querySelector('a[href*="/in/"], a[href*="/company/"]') !== null &&
          findLikeButton(el) !== null;
        if (hasBody || hasActorAndAction) {
          addIfUnique(el);
        }
      }
    }
  }

  return rawCards;
}

export function parseFeedPosts(doc: Document): FeedPost[] {
  const rawCards = collectFeedCards(doc);
  const posts: FeedPost[] = [];
  const seenIds = new Set<string>();

  for (const card of rawCards) {
    const { author, headline, timeText } = extractSduiAuthor(card);
    const body = extractBody(card);

    if (!author && !body) continue;

    const fullCardHead = `${headline} ${timeText}`;
    const isPromoted = /\bpromoted\b/i.test(fullCardHead);
    const id = extractPostId(card, `${author}:${body.slice(0, 80)}`);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const avatarImg = card.querySelector(
      ".update-components-actor__avatar img, .feed-shared-actor__avatar img, img[data-lst-avatar], img[src*='profile-displayphoto'], img[src*='company-logo']",
    );
    const avatarUrl = sanitizeUrl(avatarImg?.getAttribute("src") ?? "");

    const linkEl = card.querySelector('a[href*="/feed/update/"], a[href*="/posts/"], a[data-lst-url]');
    const rawHref = linkEl?.getAttribute("href") ?? "";
    const postUrl = rawHref.startsWith("/")
      ? `https://www.linkedin.com${rawHref}`
      : sanitizeUrl(rawHref);

    const likesCount = firstText(card, [
      ".social-details-social-counts__reactions-count",
      "[data-lst-likes]",
    ]);
    const commentsCount = firstText(card, [
      ".social-details-social-counts__comments",
      "[data-lst-comments]",
    ]).replace(/\s*comments?/i, "").trim();

    const likeBtn = findLikeButton(card);
    const isLiked = likeBtn?.getAttribute("aria-pressed") === "true";

    posts.push({
      id,
      author: author || "LinkedIn Member",
      headline,
      avatarUrl,
      timeText: timeText || "now",
      body: body || "(Shared media or article)",
      postUrl,
      likesCount,
      commentsCount,
      media: extractMedia(card),
      isLiked,
      isPromoted,
    });
  }

  return posts;
}

function extractNumericJobIdFromText(raw: string): string {
  const viewMatch = raw.match(/\/jobs\/view\/(\d{6,})/);
  if (viewMatch) return viewMatch[1];
  const paramMatch = raw.match(/[?&]currentJobId=(\d{6,})/);
  if (paramMatch) return paramMatch[1];
  const urnMatch = raw.match(/jobPosting:(\d{6,})/i);
  if (urnMatch) return urnMatch[1];
  return "";
}

function extractJobId(card: Element): string {
  const attrCandidates = [
    card.getAttribute("data-occludable-job-id"),
    card.getAttribute("data-job-id"),
    card.getAttribute("data-entity-urn"),
    card.getAttribute("componentkey"),
    card.querySelector("[data-job-id]")?.getAttribute("data-job-id"),
    card.querySelector("[data-entity-urn]")?.getAttribute("data-entity-urn"),
  ];
  for (const val of attrCandidates) {
    if (!val) continue;
    const trimmed = val.trim();
    if (/^\d{6,}$/.test(trimmed)) return trimmed;
    const extracted = extractNumericJobIdFromText(trimmed);
    if (extracted) return extracted;
  }

  const ownHref = card.getAttribute("href");
  if (ownHref) {
    const extracted = extractNumericJobIdFromText(ownHref);
    if (extracted) return extracted;
  }

  for (const a of Array.from(card.querySelectorAll("a[href]"))) {
    const extracted = extractNumericJobIdFromText(a.getAttribute("href") ?? "");
    if (extracted) return extracted;
  }

  return `job-${Math.abs(simpleHash(textOf(card).slice(0, 80)))}`;
}

export function resolveJobUrl(rawHref: string, jobId: string): string {
  // Always prefer the canonical, permanent /jobs/view/<id>/ URL when we have a real numeric job ID
  // (avoids ephemeral /jobs/search-results/?eBP=... links that break in new tabs)
  if (/^\d{6,}$/.test(jobId)) {
    return `https://www.linkedin.com/jobs/view/${jobId}/`;
  }
  const trimmed = rawHref.trim();
  if (trimmed) {
    const extracted = extractNumericJobIdFromText(trimmed);
    if (extracted) return `https://www.linkedin.com/jobs/view/${extracted}/`;
    if (trimmed.startsWith("/")) return `https://www.linkedin.com${trimmed}`;
    return sanitizeUrl(trimmed);
  }
  return "";
}

function countDistinctJobIds(container: Element): number {
  const ids = new Set<string>();
  for (const a of Array.from(container.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'))) {
    const id = extractNumericJobIdFromText(a.getAttribute("href") ?? "");
    if (id) ids.add(id);
  }
  return ids.size;
}

function findSingleJobCardContainer(link: Element): Element {
  // Walk up at most 4 levels while staying scoped to a single job ID (never climb to a page-wide wrapper!)
  let best: Element = link;
  let cur: Element | null = link.parentElement;
  for (let depth = 0; depth < 4 && cur && cur !== document.body; depth++) {
    if (isInsideOverlay(cur)) break;
    if (countDistinctJobIds(cur) > 1) break;
    best = cur;
    if (cur.tagName === "LI" || cur.tagName === "ARTICLE" || cur.getAttribute("role") === "listitem") {
      break;
    }
    cur = cur.parentElement;
  }
  return best;
}

export function parseJobListings(doc: Document): {
  jobs: JobItem[];
  activeJobId: string | null;
  activeJobDescription: string;
} {
  const cardSelectors = [
    "[data-occludable-job-id]",
    "[data-job-id]",
    '[data-view-name="search-result-lockup"]',
    '[data-view-name*="job-card"]',
    ".job-card-container",
    ".jobs-search-results__list-item",
    "[data-lst-job]",
  ];

  const rawCards: Element[] = [];
  const seenNodes = new Set<Element>();

  const addCard = (el: Element) => {
    if (isInsideOverlay(el) || seenNodes.has(el)) return;
    if (rawCards.some((existing) => existing.contains(el))) return;
    seenNodes.add(el);
    rawCards.push(el);
  };

  for (const sel of cardSelectors) {
    for (const el of Array.from(doc.querySelectorAll(sel))) {
      addCard(el);
    }
  }

  // Structural fallback for modern LinkedIn /jobs/ SDUI pages: anchor directly on each /jobs/view/ or currentJobId= link
  if (rawCards.length === 0) {
    const jobLinks = Array.from(
      doc.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'),
    );
    for (const link of jobLinks) {
      if (isInsideOverlay(link)) continue;
      addCard(findSingleJobCardContainer(link));
    }
  }

  const jobs: JobItem[] = [];
  const seenIds = new Set<string>();
  let activeJobId: string | null = null;

  for (const card of rawCards) {
    let title = firstText(card, [
      'a[data-view-name*="title"]',
      ".job-card-list__title--link span[aria-hidden='true']",
      ".job-card-list__title",
      ".job-card-container__link strong",
      'a[href*="/jobs/view/"] strong',
      'a[href*="/jobs/view/"] span[aria-hidden="true"]',
      'a[href*="currentJobId="] strong',
      'a[href*="currentJobId="]',
      'a[href*="/jobs/view/"]',
      "[data-lst-job-title]",
    ]);
    if (!title && card.tagName === "A") {
      title = textOf(card);
    }
    // Strip duplicated LinkedIn screen-reader text (e.g. "Senior Engineer Senior Engineer with verification")
    if (title.includes("\n")) {
      title = title.split("\n")[0]?.trim() ?? title;
    }

    let company = firstText(card, [
      ".artdeco-entity-lockup__subtitle",
      ".job-card-container__primary-description",
      ".job-card-container__company-name",
      "[data-lst-job-company]",
    ]);

    let location = firstText(card, [
      ".job-card-container__metadata-wrapper li",
      ".artdeco-entity-lockup__caption",
      "[data-lst-job-location]",
    ]);

    // Structural line-based fallback for SDUI job cards
    if (!company || !location) {
      const cardLines = textOf(card)
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length > 1 && l !== title && !/^(save|dismiss|easy apply|promoted)$/i.test(l));
      if (!company && cardLines[0]) company = cardLines[0];
      if (!location && cardLines[1]) location = cardLines[1];
    }

    if (!title && !company) continue;

    const id = extractJobId(card);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const salary = firstText(card, [
      ".job-card-container__metadata-wrapper li:nth-child(2)",
      "[data-lst-job-salary]",
    ]);

    const postedText = firstText(card, [
      "time",
      ".job-card-container__listed-time",
      "[data-lst-job-time]",
    ]) || "recently";

    const linkEl = card.matches?.('a[href*="/jobs/view/"], a[href*="currentJobId="]')
      ? card
      : firstMatch(card, [
        'a[href*="/jobs/view/"]',
        'a[href*="currentJobId="]',
        'a[data-view-name*="title"]',
        "a[data-lst-job-url]",
      ]);
    const rawHref = linkEl?.getAttribute("href") ?? "";
    const jobUrl = resolveJobUrl(rawHref, id);

    // Skip non-job navigation links (e.g. "My jobs", "Preferences") that have no real job ID or job link
    const hasExplicitJobAttr = card.hasAttribute("data-occludable-job-id") ||
      card.hasAttribute("data-job-id") ||
      card.hasAttribute("data-lst-job");
    if (!hasExplicitJobAttr && !/^\d{6,}$/.test(id) && !/\/jobs\/view\/|currentJobId=/i.test(jobUrl)) {
      continue;
    }

    const cardText = textOf(card);
    const isEasyApply = /easy apply/i.test(cardText);
    const inlineDesc = firstText(card, ["[data-lst-job-desc]"]);

    const isSelected = card.classList.contains("jobs-search-results-list__list-item--active") ||
      card.querySelector(".jobs-search-results-list__list-item--active") !== null ||
      card.getAttribute("aria-current") === "true" ||
      card.getAttribute("data-lst-selected") === "true";

    if (isSelected && !activeJobId) {
      activeJobId = id;
    }

    jobs.push({
      id,
      ticketCode: formatTicketCode(id),
      title: title || "Software Role",
      company: company || "Confidential",
      location,
      salary,
      postedText,
      jobUrl,
      description: inlineDesc,
      isEasyApply,
    });
  }

  const containsJobList = (el: Element): boolean =>
    el.querySelector('a[href*="currentJobId="], a[href*="/jobs/view/"]') !== null;

  const detailSelectors = [
    "#job-details",
    ".jobs-box__html-content",
    ".jobs-description-content__text",
    ".jobs-description__content",
    ".jobs-description__container",
    '[data-view-name="job-details"]',
    '[data-testid="job-details"]',
    '[data-testid="expandable-text-box"]',
    "[data-lst-job-detail]",
  ];

  let activeJobDescription = "";
  for (const sel of detailSelectors) {
    const candidates = Array.from(doc.querySelectorAll(sel));
    for (const el of candidates) {
      if (isInsideOverlay(el) || containsJobList(el)) continue;
      const txt = structuredTextOf(el);
      if (txt.length > 40) {
        activeJobDescription = txt;
        break;
      }
    }
    if (activeJobDescription) break;
  }

  // Structural fallback: locate "About the job" section heading in right-hand pane
  if (!activeJobDescription) {
    const headings = Array.from(doc.querySelectorAll("h1, h2, h3"));
    for (const h of headings) {
      if (isInsideOverlay(h)) continue;
      if (/about the job/i.test(textOf(h))) {
        let cur: Element | null = h.parentElement;
        for (let depth = 0; depth < 3 && cur; depth++) {
          if (containsJobList(cur)) break;
          const txt = structuredTextOf(cur);
          if (txt.length > 80) {
            activeJobDescription = txt;
            break;
          }
          cur = cur.parentElement;
        }
        if (activeJobDescription) break;
      }
    }
  }

  // Single-job view page (/jobs/view/<numericId>/) fallback
  const pathJobMatch = typeof location !== "undefined"
    ? location.pathname.match(/^\/jobs\/view\/(\d{6,})/)
    : null;
  if (jobs.length === 0 && pathJobMatch && activeJobDescription) {
    const id = pathJobMatch[1];
    const h1 = firstText(doc, ["h1"]);
    const company = firstText(doc, ['a[href*="/company/"]', ".job-details-jobs-unified-top-card__company-name"]);
    jobs.push({
      id,
      ticketCode: formatTicketCode(id),
      title: h1 || "LinkedIn Job Posting",
      company: company || "LinkedIn",
      location: "",
      salary: "",
      postedText: "now",
      jobUrl: `https://www.linkedin.com/jobs/view/${id}/`,
      description: activeJobDescription,
      isEasyApply: /easy apply/i.test(textOf(doc.body)),
    });
    activeJobId = id;
  }

  return { jobs, activeJobId, activeJobDescription };
}

export function parseLinkedInDocument(doc: Document, pathname: string): ParsedSnapshot {
  const route = detectLinkedInRoute(pathname);
  const posts = parseFeedPosts(doc);
  const { jobs, activeJobId, activeJobDescription } = parseJobListings(doc);
  return { route, posts, jobs, activeJobId, activeJobDescription };
}

export function collectDomDiagnostics(doc: Document): string {
  const main = doc.querySelector('main, [role="main"]') ?? doc.body;
  const viewNames = Array.from(
    new Set(
      Array.from((main ?? doc).querySelectorAll("[data-view-name]"))
        .filter((el) => !isInsideOverlay(el))
        .map((el) => el.getAttribute("data-view-name") ?? "")
        .filter(Boolean),
    ),
  ).slice(0, 20);
  const jobHrefPatterns = Array.from(
    new Set(
      Array.from((main ?? doc).querySelectorAll('a[href*="/jobs"]'))
        .filter((el) => !isInsideOverlay(el))
        .map((el) => (el.getAttribute("href") ?? "").replace(/\d+/g, "<ID>").slice(0, 60))
        .filter(Boolean),
    ),
  ).slice(0, 15);

  const counts = {
    urlPath: typeof location !== "undefined" ? location.pathname : "",
    feedTypeMainFeed: doc.querySelectorAll('[componentkey*="FeedType_MAIN_FEED"]').length,
    roleListitemInMain: main ? main.querySelectorAll('[role="listitem"]').length : 0,
    expandableTextBox: doc.querySelectorAll('[data-testid="expandable-text-box"]').length,
    jobCards: doc.querySelectorAll('[data-occludable-job-id], [data-job-id], [data-view-name="search-result-lockup"], .job-card-container').length,
    jobViewLinks: doc.querySelectorAll('a[href*="/jobs/view/"]').length,
    currentJobIdLinks: doc.querySelectorAll('a[href*="currentJobId="]').length,
    viewNames,
    jobHrefPatterns,
  };
  return JSON.stringify(counts, null, 2);
}

function findScrollableAncestor(el: Element | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = globalThis.getComputedStyle?.(cur);
    if (
      style &&
      (style.overflowY === "auto" || style.overflowY === "scroll" || style.overflowY === "overlay") &&
      cur.scrollHeight > cur.clientHeight + 20
    ) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

function clickButtonMatching(root: ParentNode, pattern: RegExp): boolean {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>("button"));
  for (const btn of buttons) {
    if (isInsideOverlay(btn) || btn.disabled) continue;
    const text = textOf(btn);
    const aria = btn.getAttribute("aria-label") ?? "";
    if (pattern.test(text) || pattern.test(aria)) {
      btn.click();
      return true;
    }
  }
  return false;
}

export function triggerLoadMoreOnDom(win: Window, doc: Document): void {
  const route = detectLinkedInRoute(typeof location !== "undefined" ? location.pathname : "");
  const main = doc.querySelector('main, [role="main"]') ?? doc.body;

  if (route === "jobs") {
    // 1. Find the actual scrollable job-list pane via any real job card or currentJobId/view link
    const jobEls = Array.from(
      doc.querySelectorAll(
        '[data-occludable-job-id], [data-job-id], .job-card-container, a[href*="currentJobId="], a[href*="/jobs/view/"]',
      ),
    ).filter((el) => !isInsideOverlay(el));
    const lastJobEl = jobEls[jobEls.length - 1] ?? null;
    const scroller = findScrollableAncestor(lastJobEl);

    if (scroller) {
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 24;
      if (!atBottom) {
        scroller.scrollTop += Math.max(450, Math.round(scroller.clientHeight * 0.85));
        return;
      }
      // Reached bottom of current page -> click Next page pagination button if present
      if (main && clickButtonMatching(main, /^(next|view next page|show more results|load more)$/i)) {
        return;
      }
    }

    // Fallback for /jobs/ home page (window-scrolled)
    if (main && clickButtonMatching(main, /show more|load more|view next page|^next$/i)) {
      return;
    }
    win.scrollBy({ top: Math.max(700, Math.round(win.innerHeight * 0.9)), behavior: "instant" as ScrollBehavior });
    return;
  }

  // Feed (/feed/): click "Show more feed updates" if present, AND scroll to bottom sentinel
  // (Safe because content.ts accumulates parsed posts in a Map across scrolls)
  if (main) {
    clickButtonMatching(main, /show more feed updates|load more updates|show more results/i);
  }

  const feedCards = collectFeedCards(doc);
  const lastFeedCard = feedCards[feedCards.length - 1] ?? null;
  if (lastFeedCard && !isInsideOverlay(lastFeedCard)) {
    lastFeedCard.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "end" });
    const scroller = findScrollableAncestor(lastFeedCard);
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }

  const maxY = Math.max(doc.documentElement?.scrollHeight ?? 0, doc.body?.scrollHeight ?? 0);
  win.scrollTo({ top: maxY, behavior: "instant" as ScrollBehavior });
}

export function triggerLikeOnDom(doc: Document, postId: string): boolean {
  const cards = collectFeedCards(doc);
  for (const card of cards) {
    const id = extractPostId(card, "");
    if (
      id === postId ||
      card.getAttribute("componentkey") === postId ||
      card.getAttribute("data-urn") === postId ||
      card.getAttribute("data-id") === postId
    ) {
      const btn = findLikeButton(card);
      if (btn) {
        btn.click();
        return true;
      }
    }
  }
  return false;
}

export function triggerSelectJobOnDom(doc: Document, jobId: string): boolean {
  const escaped = CSS.escape(jobId);
  const selectors = [
    `[data-occludable-job-id="${escaped}"] a`,
    `[data-occludable-job-id="${escaped}"]`,
    `[data-job-id="${escaped}"] a`,
    `[data-job-id="${escaped}"]`,
    `a[href*="currentJobId=${escaped}"]`,
    `a[href*="/jobs/view/${escaped}"]`,
    `[data-lst-job="${escaped}"]`,
  ];
  for (const sel of selectors) {
    const el = doc.querySelector<HTMLElement>(sel);
    if (el && !isInsideOverlay(el)) {
      el.click();
      return true;
    }
  }
  return false;
}
