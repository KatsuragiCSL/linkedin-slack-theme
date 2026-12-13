(() => {
  // src/chrome-types.ts
  function getChromeApi() {
    const g = globalThis;
    return g.chrome ?? null;
  }

  // src/html.ts
  var ESCAPE_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  function escapeHtml(input) {
    return input.replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch] ?? ch);
  }
  function sanitizeUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("/")) return trimmed;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
    } catch {
      return "";
    }
    return "";
  }
  function initialsOf(name) {
    const parts = name.trim().split(/\s+/).filter((p) => p.length > 0);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  var AVATAR_PALETTE = [
    "#1264A3",
    "#2BAC76",
    "#E01E5A",
    "#ECB22E",
    "#6B46C1",
    "#D97706",
    "#0F766E",
    "#BE185D"
  ];
  function avatarColor(seed) {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash << 5) - hash + seed.charCodeAt(i) | 0;
    }
    return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
  }
  function formatTicketCode(jobId) {
    const digits = jobId.replace(/\D/g, "");
    const suffix = digits.length >= 4 ? digits.slice(-4) : String(Math.abs(simpleHash(jobId)) % 9e3 + 1e3);
    return `ENG-${suffix}`;
  }
  function simpleHash(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash | 0;
  }
  function normalizeWhitespace(text) {
    return text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }

  // src/linkedin-parser.ts
  function detectLinkedInRoute(pathname) {
    const path = pathname.toLowerCase();
    if (path.startsWith("/jobs")) return "jobs";
    if (path === "/" || path.startsWith("/feed") || path.startsWith("/posts")) return "feed";
    return "other";
  }
  function isInsideOverlay(el) {
    return el.closest("#lst-root") !== null;
  }
  function textOf(el) {
    if (!el) return "";
    return normalizeWhitespace(el.textContent ?? "");
  }
  var BLOCK_TAGS = /* @__PURE__ */ new Set([
    "P",
    "DIV",
    "SECTION",
    "ARTICLE",
    "UL",
    "OL",
    "BLOCKQUOTE",
    "TR",
    "PRE"
  ]);
  var HEADING_TAGS = /* @__PURE__ */ new Set([
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6"
  ]);
  function structuredTextOf(root) {
    if (!root) return "";
    const chunks = [];
    const walk = (node) => {
      if (node.nodeType === 3) {
        const val = (node.nodeValue ?? "").replace(/\s+/g, " ");
        if (val) chunks.push(val);
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node;
      const tag = el.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return;
      if (tag === "BR") {
        chunks.push("\n");
        return;
      }
      if (tag === "LI") {
        chunks.push("\n\u2022 ");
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
    return chunks.join("").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/\s*(?:\.\.\.|…)\s*(?:see\s+)?more\s*$/i, "").trim();
  }
  function firstMatch(root, selectors) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }
  function firstText(root, selectors) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) {
        const txt = textOf(el);
        if (txt) return txt;
      }
    }
    return "";
  }
  function extractPostId(card, fallbackSeed) {
    const compKey = card.getAttribute("componentkey") ?? "";
    if (compKey) return compKey;
    const urn = card.getAttribute("data-urn") ?? card.getAttribute("data-id") ?? card.querySelector("[data-urn]")?.getAttribute("data-urn") ?? card.querySelector("[data-id*='urn:li:activity']")?.getAttribute("data-id") ?? "";
    if (urn) return urn;
    const link = card.querySelector('a[href*="/feed/update/"], a[href*="/posts/"]');
    const href = link?.getAttribute("href") ?? "";
    if (href) return href.split("?")[0];
    return `post-${Math.abs(simpleHash(fallbackSeed))}`;
  }
  function cleanAuthorName(raw) {
    const firstLine = raw.split("\n")[0]?.trim() ?? "";
    return firstLine.replace(/\s*[•·]\s*(1st|2nd|3rd\+?|Following|Follow|Verified).*$/i, "").replace(/^View\s+/i, "").replace(/['’]s\s+profile$/i, "").trim();
  }
  function extractSduiAuthor(card) {
    let author = firstText(card, [
      ".update-components-actor__name span[aria-hidden='true']",
      ".update-components-actor__title span[aria-hidden='true']",
      ".feed-shared-actor__name span[aria-hidden='true']",
      "[data-lst-author]"
    ]);
    let headline = firstText(card, [
      ".update-components-actor__description span[aria-hidden='true']",
      ".feed-shared-actor__description span[aria-hidden='true']",
      "[data-lst-headline]"
    ]);
    let timeText = firstText(card, [
      ".update-components-actor__sub-description span[aria-hidden='true']",
      ".feed-shared-actor__sub-description span[aria-hidden='true']",
      "[data-lst-time]",
      "time"
    ]).replace(/\s*[•·].*$/, "").trim();
    if (!author) {
      const profileLinks = Array.from(card.querySelectorAll('a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]'));
      for (const a of profileLinks) {
        const raw = textOf(a);
        if (!raw) continue;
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
    if (!author) {
      const menuBtn = card.querySelector('button[aria-label*="post by " i], button[aria-label^="Hide post by " i]');
      const label = menuBtn?.getAttribute("aria-label") ?? "";
      const match = label.match(/post by\s+(.+?)(?:\s*$|\.)/i);
      if (match?.[1]) author = cleanAuthorName(match[1]);
    }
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
    return {
      author,
      headline,
      timeText
    };
  }
  function extractBody(card) {
    const directEl = firstMatch(card, [
      '[data-testid="expandable-text-box"]',
      ".update-components-text",
      ".feed-shared-update-v2__description",
      ".feed-shared-text",
      "[data-lst-body]"
    ]);
    if (directEl) {
      const formatted = structuredTextOf(directEl);
      if (formatted) return formatted;
    }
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
  function extractMedia(card) {
    const imgs = Array.from(card.querySelectorAll(".update-components-image img, .feed-shared-image img, [data-test-id='feed-image'] img, img[data-lst-media], img[src*='media.licdn.com/dms/image']"));
    const seen = /* @__PURE__ */ new Set();
    const media = [];
    for (const img of imgs) {
      const src = sanitizeUrl(img.getAttribute("src") ?? "");
      if (!src || seen.has(src)) continue;
      if (/profile-displayphoto|company-logo|shrink_100|shrink_200/i.test(src)) continue;
      const w = Number(img.getAttribute("width") ?? "0");
      if (w > 0 && w < 80) continue;
      seen.add(src);
      const idx = media.length + 1;
      media.push({
        src,
        alt: (img.getAttribute("alt") ?? "").trim(),
        label: `attachment-0${idx}.png`
      });
    }
    return media;
  }
  function findLikeButton(card) {
    const byAria = card.querySelector('button[aria-label*="Like" i], button[aria-label*="React" i], button[data-lst-like-btn]');
    if (byAria) return byAria;
    for (const btn of Array.from(card.querySelectorAll("button"))) {
      if (/^like$/i.test(textOf(btn))) return btn;
    }
    return null;
  }
  function collectFeedCards(doc) {
    const primarySelectors = [
      '[role="listitem"][componentkey*="FeedType_MAIN_FEED"]',
      '[componentkey*="FeedType_MAIN_FEED"]',
      '[data-view-name="feed-full-update"]',
      '[data-urn*="urn:li:activity"]',
      '[data-id*="urn:li:activity"]',
      ".feed-shared-update-v2",
      "article[data-lst-post]"
    ];
    const rawCards = [];
    const seenNodes = /* @__PURE__ */ new Set();
    const addIfUnique = (el) => {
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
    if (rawCards.length === 0) {
      const mainRoot = doc.querySelector('main, [role="main"]') ?? doc.body;
      if (mainRoot) {
        for (const el of Array.from(mainRoot.querySelectorAll('[role="listitem"], article'))) {
          if (isInsideOverlay(el)) continue;
          const hasBody = el.querySelector('[data-testid="expandable-text-box"]') !== null;
          const hasActorAndAction = el.querySelector('a[href*="/in/"], a[href*="/company/"]') !== null && findLikeButton(el) !== null;
          if (hasBody || hasActorAndAction) {
            addIfUnique(el);
          }
        }
      }
    }
    return rawCards;
  }
  function parseFeedPosts(doc) {
    const rawCards = collectFeedCards(doc);
    const posts = [];
    const seenIds = /* @__PURE__ */ new Set();
    for (const card of rawCards) {
      const { author, headline, timeText } = extractSduiAuthor(card);
      const body = extractBody(card);
      if (!author && !body) continue;
      const fullCardHead = `${headline} ${timeText}`;
      const isPromoted = /\bpromoted\b/i.test(fullCardHead);
      const id = extractPostId(card, `${author}:${body.slice(0, 80)}`);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const avatarImg = card.querySelector(".update-components-actor__avatar img, .feed-shared-actor__avatar img, img[data-lst-avatar], img[src*='profile-displayphoto'], img[src*='company-logo']");
      const avatarUrl = sanitizeUrl(avatarImg?.getAttribute("src") ?? "");
      const linkEl = card.querySelector('a[href*="/feed/update/"], a[href*="/posts/"], a[data-lst-url]');
      const rawHref = linkEl?.getAttribute("href") ?? "";
      const postUrl = rawHref.startsWith("/") ? `https://www.linkedin.com${rawHref}` : sanitizeUrl(rawHref);
      const likesCount = firstText(card, [
        ".social-details-social-counts__reactions-count",
        "[data-lst-likes]"
      ]);
      const commentsCount = firstText(card, [
        ".social-details-social-counts__comments",
        "[data-lst-comments]"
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
        isPromoted
      });
    }
    return posts;
  }
  function extractNumericJobIdFromText(raw) {
    const viewMatch = raw.match(/\/jobs\/view\/(\d{6,})/);
    if (viewMatch) return viewMatch[1];
    const paramMatch = raw.match(/[?&]currentJobId=(\d{6,})/);
    if (paramMatch) return paramMatch[1];
    const urnMatch = raw.match(/jobPosting:(\d{6,})/i);
    if (urnMatch) return urnMatch[1];
    return "";
  }
  function extractJobId(card) {
    const attrCandidates = [
      card.getAttribute("data-occludable-job-id"),
      card.getAttribute("data-job-id"),
      card.getAttribute("data-entity-urn"),
      card.getAttribute("componentkey"),
      card.querySelector("[data-job-id]")?.getAttribute("data-job-id"),
      card.querySelector("[data-entity-urn]")?.getAttribute("data-entity-urn")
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
  function resolveJobUrl(rawHref, jobId) {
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
  function countDistinctJobIds(container) {
    const ids = /* @__PURE__ */ new Set();
    for (const a of Array.from(container.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'))) {
      const id = extractNumericJobIdFromText(a.getAttribute("href") ?? "");
      if (id) ids.add(id);
    }
    return ids.size;
  }
  function findSingleJobCardContainer(link) {
    let best = link;
    let cur = link.parentElement;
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
  function parseJobListings(doc) {
    const cardSelectors = [
      "[data-occludable-job-id]",
      "[data-job-id]",
      '[data-view-name="search-result-lockup"]',
      '[data-view-name*="job-card"]',
      ".job-card-container",
      ".jobs-search-results__list-item",
      "[data-lst-job]"
    ];
    const rawCards = [];
    const seenNodes = /* @__PURE__ */ new Set();
    const addCard = (el) => {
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
    if (rawCards.length === 0) {
      const jobLinks = Array.from(doc.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'));
      for (const link of jobLinks) {
        if (isInsideOverlay(link)) continue;
        addCard(findSingleJobCardContainer(link));
      }
    }
    const jobs = [];
    const seenIds = /* @__PURE__ */ new Set();
    let activeJobId = null;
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
        "[data-lst-job-title]"
      ]);
      if (!title && card.tagName === "A") {
        title = textOf(card);
      }
      if (title.includes("\n")) {
        title = title.split("\n")[0]?.trim() ?? title;
      }
      let company = firstText(card, [
        ".artdeco-entity-lockup__subtitle",
        ".job-card-container__primary-description",
        ".job-card-container__company-name",
        "[data-lst-job-company]"
      ]);
      let location1 = firstText(card, [
        ".job-card-container__metadata-wrapper li",
        ".artdeco-entity-lockup__caption",
        "[data-lst-job-location]"
      ]);
      if (!company || !location1) {
        const cardLines = textOf(card).split("\n").map((l) => l.trim()).filter((l) => l.length > 1 && l !== title && !/^(save|dismiss|easy apply|promoted)$/i.test(l));
        if (!company && cardLines[0]) company = cardLines[0];
        if (!location1 && cardLines[1]) location1 = cardLines[1];
      }
      if (!title && !company) continue;
      const id = extractJobId(card);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const salary = firstText(card, [
        ".job-card-container__metadata-wrapper li:nth-child(2)",
        "[data-lst-job-salary]"
      ]);
      const postedText = firstText(card, [
        "time",
        ".job-card-container__listed-time",
        "[data-lst-job-time]"
      ]) || "recently";
      const linkEl = card.matches?.('a[href*="/jobs/view/"], a[href*="currentJobId="]') ? card : firstMatch(card, [
        'a[href*="/jobs/view/"]',
        'a[href*="currentJobId="]',
        'a[data-view-name*="title"]',
        "a[data-lst-job-url]"
      ]);
      const rawHref = linkEl?.getAttribute("href") ?? "";
      const jobUrl = resolveJobUrl(rawHref, id);
      const hasExplicitJobAttr = card.hasAttribute("data-occludable-job-id") || card.hasAttribute("data-job-id") || card.hasAttribute("data-lst-job");
      if (!hasExplicitJobAttr && !/^\d{6,}$/.test(id) && !/\/jobs\/view\/|currentJobId=/i.test(jobUrl)) {
        continue;
      }
      const cardText = textOf(card);
      const isEasyApply = /easy apply/i.test(cardText);
      const inlineDesc = firstText(card, [
        "[data-lst-job-desc]"
      ]);
      const isSelected = card.classList.contains("jobs-search-results-list__list-item--active") || card.querySelector(".jobs-search-results-list__list-item--active") !== null || card.getAttribute("aria-current") === "true" || card.getAttribute("data-lst-selected") === "true";
      if (isSelected && !activeJobId) {
        activeJobId = id;
      }
      jobs.push({
        id,
        ticketCode: formatTicketCode(id),
        title: title || "Software Role",
        company: company || "Confidential",
        location: location1,
        salary,
        postedText,
        jobUrl,
        description: inlineDesc,
        isEasyApply
      });
    }
    const containsJobList = (el) => el.querySelector('a[href*="currentJobId="], a[href*="/jobs/view/"]') !== null;
    const detailSelectors = [
      "#job-details",
      ".jobs-box__html-content",
      ".jobs-description-content__text",
      ".jobs-description__content",
      ".jobs-description__container",
      '[data-view-name="job-details"]',
      '[data-testid="job-details"]',
      '[data-testid="expandable-text-box"]',
      "[data-lst-job-detail]"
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
    if (!activeJobDescription) {
      const headings = Array.from(doc.querySelectorAll("h1, h2, h3"));
      for (const h of headings) {
        if (isInsideOverlay(h)) continue;
        if (/about the job/i.test(textOf(h))) {
          let cur = h.parentElement;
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
    const pathJobMatch = typeof location !== "undefined" ? location.pathname.match(/^\/jobs\/view\/(\d{6,})/) : null;
    if (jobs.length === 0 && pathJobMatch && activeJobDescription) {
      const id = pathJobMatch[1];
      const h1 = firstText(doc, [
        "h1"
      ]);
      const company = firstText(doc, [
        'a[href*="/company/"]',
        ".job-details-jobs-unified-top-card__company-name"
      ]);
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
        isEasyApply: /easy apply/i.test(textOf(doc.body))
      });
      activeJobId = id;
    }
    return {
      jobs,
      activeJobId,
      activeJobDescription
    };
  }
  function parseLinkedInDocument(doc, pathname) {
    const route = detectLinkedInRoute(pathname);
    const posts = parseFeedPosts(doc);
    const { jobs, activeJobId, activeJobDescription } = parseJobListings(doc);
    return {
      route,
      posts,
      jobs,
      activeJobId,
      activeJobDescription
    };
  }
  function collectDomDiagnostics(doc) {
    const main = doc.querySelector('main, [role="main"]') ?? doc.body;
    const viewNames = Array.from(new Set(Array.from((main ?? doc).querySelectorAll("[data-view-name]")).filter((el) => !isInsideOverlay(el)).map((el) => el.getAttribute("data-view-name") ?? "").filter(Boolean))).slice(0, 20);
    const jobHrefPatterns = Array.from(new Set(Array.from((main ?? doc).querySelectorAll('a[href*="/jobs"]')).filter((el) => !isInsideOverlay(el)).map((el) => (el.getAttribute("href") ?? "").replace(/\d+/g, "<ID>").slice(0, 60)).filter(Boolean))).slice(0, 15);
    const counts = {
      urlPath: typeof location !== "undefined" ? location.pathname : "",
      feedTypeMainFeed: doc.querySelectorAll('[componentkey*="FeedType_MAIN_FEED"]').length,
      roleListitemInMain: main ? main.querySelectorAll('[role="listitem"]').length : 0,
      expandableTextBox: doc.querySelectorAll('[data-testid="expandable-text-box"]').length,
      jobCards: doc.querySelectorAll('[data-occludable-job-id], [data-job-id], [data-view-name="search-result-lockup"], .job-card-container').length,
      jobViewLinks: doc.querySelectorAll('a[href*="/jobs/view/"]').length,
      currentJobIdLinks: doc.querySelectorAll('a[href*="currentJobId="]').length,
      viewNames,
      jobHrefPatterns
    };
    return JSON.stringify(counts, null, 2);
  }
  function findScrollableAncestor(el) {
    let cur = el?.parentElement ?? null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const style = globalThis.getComputedStyle?.(cur);
      if (style && (style.overflowY === "auto" || style.overflowY === "scroll" || style.overflowY === "overlay") && cur.scrollHeight > cur.clientHeight + 20) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }
  function clickButtonMatching(root, pattern) {
    const buttons = Array.from(root.querySelectorAll("button"));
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
  function triggerLoadMoreOnDom(win, doc) {
    const route = detectLinkedInRoute(typeof location !== "undefined" ? location.pathname : "");
    const main = doc.querySelector('main, [role="main"]') ?? doc.body;
    if (route === "jobs") {
      const jobEls = Array.from(doc.querySelectorAll('[data-occludable-job-id], [data-job-id], .job-card-container, a[href*="currentJobId="], a[href*="/jobs/view/"]')).filter((el) => !isInsideOverlay(el));
      const lastJobEl = jobEls[jobEls.length - 1] ?? null;
      const scroller = findScrollableAncestor(lastJobEl);
      if (scroller) {
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 24;
        if (!atBottom) {
          scroller.scrollTop += Math.max(450, Math.round(scroller.clientHeight * 0.85));
          return;
        }
        if (main && clickButtonMatching(main, /^(next|view next page|show more results|load more)$/i)) {
          return;
        }
      }
      if (main && clickButtonMatching(main, /show more|load more|view next page|^next$/i)) {
        return;
      }
      win.scrollBy({
        top: Math.max(700, Math.round(win.innerHeight * 0.9)),
        behavior: "instant"
      });
      return;
    }
    if (main) {
      clickButtonMatching(main, /show more feed updates|load more updates|show more results/i);
    }
    const feedCards = collectFeedCards(doc);
    const lastFeedCard = feedCards[feedCards.length - 1] ?? null;
    if (lastFeedCard && !isInsideOverlay(lastFeedCard)) {
      lastFeedCard.scrollIntoView({
        behavior: "instant",
        block: "end"
      });
      const scroller = findScrollableAncestor(lastFeedCard);
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
      }
    }
    const maxY = Math.max(doc.documentElement?.scrollHeight ?? 0, doc.body?.scrollHeight ?? 0);
    win.scrollTo({
      top: maxY,
      behavior: "instant"
    });
  }
  function triggerLikeOnDom(doc, postId) {
    const cards = collectFeedCards(doc);
    for (const card of cards) {
      const id = extractPostId(card, "");
      if (id === postId || card.getAttribute("componentkey") === postId || card.getAttribute("data-urn") === postId || card.getAttribute("data-id") === postId) {
        const btn = findLikeButton(card);
        if (btn) {
          btn.click();
          return true;
        }
      }
    }
    return false;
  }
  function triggerSelectJobOnDom(doc, jobId) {
    const escaped = CSS.escape(jobId);
    const selectors = [
      `[data-occludable-job-id="${escaped}"] a`,
      `[data-occludable-job-id="${escaped}"]`,
      `[data-job-id="${escaped}"] a`,
      `[data-job-id="${escaped}"]`,
      `a[href*="currentJobId=${escaped}"]`,
      `a[href*="/jobs/view/${escaped}"]`,
      `[data-lst-job="${escaped}"]`
    ];
    for (const sel of selectors) {
      const el = doc.querySelector(sel);
      if (el && !isInsideOverlay(el)) {
        el.click();
        return true;
      }
    }
    return false;
  }

  // src/boss-data.ts
  var BOSS_STANDUP_MESSAGES = [
    {
      id: "boss-1",
      author: "Sarah Chen",
      role: "Staff Infrastructure Engineer",
      timeText: "09:31 AM",
      body: "Morning all! Yesterday: finished rolling out Redis cluster failover checks in staging (`us-east-1`). Today: reviewing PR #1482 for connection pool backoff and pairing on the p99 latency spike. No blockers.",
      reactions: [
        {
          emoji: "\u{1F44D}",
          count: 4
        },
        {
          emoji: "\u{1F680}",
          count: 2
        }
      ]
    },
    {
      id: "boss-2",
      author: "Marcus Vance",
      role: "Backend Lead",
      timeText: "09:34 AM",
      body: "Quick heads-up: `terraform plan` on `prod-billing` shows an unexpected IAM policy diff after last night's module bump. Holding the deploy until @devops-bot finishes the drift audit.",
      reactions: [
        {
          emoji: "\u{1F440}",
          count: 5
        }
      ]
    },
    {
      id: "boss-3",
      author: "DevOps Bot",
      role: "APP",
      timeText: "09:36 AM",
      body: "[CI] Pipeline `main-release-2026.12.13` passed (418/418 tests, 0 flakes, 3m 42s). Artifact SHA `9c4e1b0` ready for canary promotion.",
      reactions: [
        {
          emoji: "\u2705",
          count: 3
        }
      ]
    },
    {
      id: "boss-4",
      author: "Priya Nair",
      role: "Product Engineering",
      timeText: "09:42 AM",
      body: "Yesterday: closed out the CSV export pagination fix and updated the Q4 SLA dashboard queries. Today: triaging customer webhook retries and prepping sprint retro notes.",
      reactions: [
        {
          emoji: "\u{1F64C}",
          count: 2
        }
      ]
    },
    {
      id: "boss-5",
      author: "Alex Rivera",
      role: "Engineering Manager",
      timeText: "09:48 AM",
      body: "Reminder: architecture review starts at 2:00 PM in Zoom Room B. Please drop any open RFC comments into the doc before noon so we can keep the sync under 30 mins.",
      reactions: [
        {
          emoji: "\u{1F4C5}",
          count: 6
        },
        {
          emoji: "\u{1F44D}",
          count: 5
        }
      ]
    }
  ];

  // src/slack-ui.ts
  var CHANNEL_META = {
    general: {
      label: "general",
      topic: "Company-wide engineering updates and architecture notes",
      count: "142",
      hint: "LinkedIn Feed"
    },
    "jira-alerts": {
      label: "jira-alerts",
      topic: "Automated ticket triage & sprint backlog notifications (read-only)",
      count: "38",
      hint: "LinkedIn Jobs (disguised as Jira tickets)"
    },
    standup: {
      label: "standup",
      topic: "Async daily standup \xB7 Post yesterday / today / blockers by 10:00 AM",
      count: "24",
      hint: "Boss Key safe channel (Esc)"
    }
  };
  var FAKE_DMS = [
    {
      name: "Sarah Chen",
      online: true
    },
    {
      name: "Marcus Vance",
      online: true
    },
    {
      name: "DevOps Bot",
      online: true,
      isBot: true
    },
    {
      name: "Alex Rivera",
      online: false
    }
  ];
  var SlackShell = class {
    root = null;
    settings;
    callbacks;
    activeChannel = "general";
    previousChannel = "general";
    snapshot = {
      route: "feed",
      posts: [],
      jobs: [],
      activeJobId: null,
      activeJobDescription: ""
    };
    searchQuery = "";
    threadSelection = null;
    expandedMedia = /* @__PURE__ */ new Set();
    likedOverrides = /* @__PURE__ */ new Map();
    keydownHandler = null;
    lastMainHtml = "";
    lastThreadHtml = "";
    constructor(settings, callbacks) {
      this.settings = {
        ...settings
      };
      this.callbacks = callbacks;
    }
    mount(container = document.body) {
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
    destroy() {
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
    updateSettings(next) {
      this.settings = {
        ...next
      };
      this.applyThemeClasses();
      this.renderHeader();
      this.renderSidebar();
      this.renderMessages(true);
      this.renderThread(true);
    }
    updateSnapshot(snapshot) {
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
    setChannel(channel) {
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
    toggleBossKey() {
      if (this.activeChannel === "standup") {
        this.setChannel(this.previousChannel === "standup" ? "general" : this.previousChannel);
      } else {
        this.previousChannel = this.activeChannel;
        this.setChannel("standup");
      }
    }
    getActiveChannel() {
      return this.activeChannel;
    }
    applyThemeClasses() {
      const html = document.documentElement;
      html.classList.remove("lst-boot", "lst-theme-dark", "lst-theme-light");
      html.classList.add("lst-active", `lst-theme-${this.settings.theme}`);
    }
    buildSkeletonHtml() {
      return `
      <header class="lst-topbar">
        <div class="lst-topbar-left">
          <button class="lst-icon-btn" data-action="toggle-boss" title="Boss Key (Esc): Switch to #standup">Esc \xB7 Standup</button>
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
            <span class="lst-ws-status">\u25CF Online</span>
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
    bindEvents() {
      if (!this.root) return;
      this.root.addEventListener("click", (event) => {
        const target = event.target?.closest("[data-action]");
        if (!target) return;
        const action = target.dataset.action;
        if (action === "switch-channel") {
          const ch = target.dataset.channel;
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
          this.settings = {
            ...this.settings,
            theme: nextTheme
          };
          this.applyThemeClasses();
          this.renderHeader();
          this.callbacks.onSettingsChange({
            theme: nextTheme
          });
        } else if (action === "cycle-media") {
          const order = [
            "collapse",
            "blur",
            "show"
          ];
          const nextMode = order[(order.indexOf(this.settings.mediaMode) + 1) % order.length];
          this.settings = {
            ...this.settings,
            mediaMode: nextMode
          };
          this.renderHeader();
          this.renderMessages(true);
          this.callbacks.onSettingsChange({
            mediaMode: nextMode
          });
        } else if (action === "disable-theme") {
          this.callbacks.onSettingsChange({
            enabled: false
          });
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
            this.threadSelection = {
              kind: "post",
              id: postId
            };
            this.renderThread(true);
          }
        } else if (action === "open-job-thread") {
          const jobId = target.dataset.jobId;
          if (jobId) {
            this.threadSelection = {
              kind: "job",
              id: jobId
            };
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
          target.textContent = "Loading\u2026";
          this.callbacks.onLoadMore();
          window.setTimeout(() => {
            if (target.isConnected) target.textContent = origLabel;
          }, 1200);
        } else if (action === "copy-diagnostics") {
          const diag = collectDomDiagnostics(document);
          navigator.clipboard?.writeText(diag).catch(() => {
          });
          target.textContent = "Copied DOM Diagnostics!";
        }
      });
      const msgList = this.root.querySelector(".lst-messages");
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
      const searchInput = this.root.querySelector(".lst-search-input");
      searchInput?.addEventListener("input", () => {
        this.searchQuery = searchInput.value.trim().toLowerCase();
        this.renderMessages(true);
      });
      this.keydownHandler = (e) => {
        if (!this.settings.bossKeyEnabled) return;
        if (e.key === "Escape") {
          const activeTag = (document.activeElement?.tagName ?? "").toLowerCase();
          if (activeTag === "input" || activeTag === "textarea") {
            document.activeElement.blur();
          }
          e.preventDefault();
          e.stopPropagation();
          this.toggleBossKey();
        }
      };
      window.addEventListener("keydown", this.keydownHandler, true);
    }
    renderAll() {
      this.renderHeader();
      this.renderSidebar();
      this.renderMessages(true);
      this.renderThread(true);
    }
    renderHeader() {
      if (!this.root) return;
      const wsName = this.settings.workspaceName || "Acme Engineering";
      const railBadge = this.root.querySelector(".lst-rail-active");
      if (railBadge) railBadge.textContent = initialsOf(wsName);
      const wsEl = this.root.querySelector(".lst-ws-name");
      if (wsEl) wsEl.textContent = wsName;
      const mediaBtn = this.root.querySelector('[data-action="cycle-media"]');
      if (mediaBtn) {
        const labels = {
          collapse: "Media: Hidden",
          blur: "Media: Blur",
          show: "Media: Visible"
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
    renderSidebar() {
      if (!this.root) return;
      const chList = this.root.querySelector(".lst-channel-list");
      if (chList) {
        const channels = [
          {
            id: "general",
            badge: this.snapshot.posts.length > 0 ? String(this.snapshot.posts.length) : void 0
          },
          {
            id: "jira-alerts",
            badge: this.snapshot.jobs.length > 0 ? String(this.snapshot.jobs.length) : void 0
          },
          {
            id: "standup"
          }
        ];
        chList.innerHTML = channels.map(({ id, badge }) => {
          const active = id === this.activeChannel ? " lst-nav-active" : "";
          const badgeHtml = badge ? `<span class="lst-nav-badge">${escapeHtml(badge)}</span>` : "";
          return `
            <button class="lst-nav-item${active}" data-action="switch-channel" data-channel="${id}" title="${escapeHtml(CHANNEL_META[id].hint)}">
              <span class="lst-nav-hash">#</span>
              <span class="lst-nav-label">${escapeHtml(CHANNEL_META[id].label)}</span>
              ${badgeHtml}
            </button>
          `;
        }).join("");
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
    isPostLiked(postId) {
      if (this.likedOverrides.has(postId)) {
        return this.likedOverrides.get(postId) === true;
      }
      const post = this.snapshot.posts.find((p) => p.id === postId);
      return post?.isLiked ?? false;
    }
    renderMessages(force) {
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
    renderStandupMessages() {
      const q = this.searchQuery;
      const items = BOSS_STANDUP_MESSAGES.filter((m) => !q || m.author.toLowerCase().includes(q) || m.body.toLowerCase().includes(q));
      return `
      <div class="lst-date-divider"><span>Today</span></div>
      ${items.map((m) => {
        const isBot = m.role === "APP";
        const color = avatarColor(m.author);
        const reactions = m.reactions.map((r) => `<span class="lst-reaction">${escapeHtml(r.emoji)} <span>${r.count}</span></span>`).join("");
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
      }).join("")}
    `;
    }
    renderFeedMessages() {
      const q = this.searchQuery;
      const posts = this.snapshot.posts.filter((p) => {
        if (p.isPromoted) return false;
        if (!q) return true;
        return p.author.toLowerCase().includes(q) || p.headline.toLowerCase().includes(q) || p.body.toLowerCase().includes(q);
      });
      if (posts.length === 0) {
        return `
        <div class="lst-empty">
          <div class="lst-empty-title">#general is synced with LinkedIn Feed</div>
          <p>Waiting for LinkedIn feed posts to hydrate\u2026 Try clicking <strong>Load older messages</strong> below, or refresh on <code>linkedin.com/feed</code>.</p>
          <button class="lst-secondary-btn" data-action="copy-diagnostics">Copy DOM Diagnostics</button>
        </div>
      `;
      }
      return `
      <div class="lst-date-divider"><span>Today</span></div>
      ${posts.map((post) => this.renderPostCard(post)).join("")}
    `;
    }
    renderPostCard(post) {
      const color = avatarColor(post.author);
      const liked = this.isPostLiked(post.id);
      const mediaHtml = post.media.length > 0 ? `<div class="lst-media-list">${post.media.map((m, i) => this.renderMedia(post.id, m, i)).join("")}</div>` : "";
      const reactions = [];
      if (post.likesCount || liked) {
        const activeCls = liked ? " lst-reaction-active" : "";
        const countText = post.likesCount || "1";
        reactions.push(`<button class="lst-reaction${activeCls}" data-action="like-post" data-post-id="${escapeHtml(post.id)}">\u{1F44D} <span>${escapeHtml(countText)}</span></button>`);
      }
      if (post.commentsCount) {
        reactions.push(`<button class="lst-reaction" data-action="open-post-thread" data-post-id="${escapeHtml(post.id)}">\u{1F4AC} <span>${escapeHtml(post.commentsCount)} replies</span></button>`);
      }
      const avatarHtml = this.settings.mediaMode === "show" && post.avatarUrl ? `<img class="lst-avatar-img" src="${escapeHtml(post.avatarUrl)}" alt="" />` : `<div class="lst-avatar" style="background:${color}">${escapeHtml(initialsOf(post.author))}</div>`;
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
          <button class="lst-hover-btn" data-action="like-post" data-post-id="${escapeHtml(post.id)}" title="React \u{1F44D}">\u{1F44D}</button>
          <button class="lst-hover-btn" data-action="open-post-thread" data-post-id="${escapeHtml(post.id)}" title="Open in thread">\u{1F4AC}</button>
          ${post.postUrl ? `<a class="lst-hover-btn" href="${escapeHtml(post.postUrl)}" target="_blank" rel="noopener noreferrer" title="Open original post">\u2197</a>` : ""}
        </div>
      </article>
    `;
    }
    renderMedia(postId, item, idx) {
      const key = `${postId}:${idx}`;
      const safeSrc = sanitizeUrl(item.src);
      if (!safeSrc) return "";
      if (this.settings.mediaMode === "collapse" && !this.expandedMedia.has(key)) {
        return `
        <button class="lst-file-chip" data-action="expand-media" data-media-key="${escapeHtml(key)}">
          <span class="lst-file-icon">\u{1F4CE}</span>
          <span class="lst-file-name">${escapeHtml(item.label)}</span>
          <span class="lst-file-meta">PNG \xB7 Click to preview</span>
        </button>
      `;
      }
      const blurCls = this.settings.mediaMode === "blur" ? " lst-img-blur" : "";
      const hideBtn = this.settings.mediaMode === "collapse" ? `<button class="lst-inline-link" data-action="expand-media" data-media-key="${escapeHtml(key)}">Collapse attachment</button>` : "";
      return `
      <div class="lst-media-card">
        <img class="lst-media-img${blurCls}" src="${escapeHtml(safeSrc)}" alt="${escapeHtml(item.alt)}" loading="lazy" />
        ${hideBtn}
      </div>
    `;
    }
    renderJobMessages() {
      const q = this.searchQuery;
      const jobs = this.snapshot.jobs.filter((j) => {
        if (!q) return true;
        return j.title.toLowerCase().includes(q) || j.company.toLowerCase().includes(q) || j.location.toLowerCase().includes(q) || j.ticketCode.toLowerCase().includes(q);
      });
      if (jobs.length === 0) {
        return `
        <div class="lst-empty">
          <div class="lst-empty-title">#jira-alerts is synced with LinkedIn Jobs</div>
          <p>Waiting for LinkedIn job listings\u2026 Make sure you are on <code>linkedin.com/jobs</code> (clicking <strong>#jira-alerts</strong> in the sidebar opens it automatically).</p>
          <button class="lst-secondary-btn" data-action="copy-diagnostics">Copy DOM Diagnostics</button>
        </div>
      `;
      }
      return `
      <div class="lst-date-divider"><span>Open Tickets</span></div>
      ${jobs.map((job) => this.renderJobCard(job)).join("")}
    `;
    }
    renderJobCard(job) {
      const selected = this.threadSelection?.kind === "job" && this.threadSelection.id === job.id;
      const selectedCls = selected ? " lst-msg-selected" : "";
      const metaParts = [
        job.company,
        job.location,
        job.salary
      ].filter(Boolean);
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
            <div class="lst-ticket-meta">${escapeHtml(metaParts.join(" \xB7 "))}</div>
            <div class="lst-ticket-tags">
              <span class="lst-tag">Priority: P2</span>
              ${job.isEasyApply ? `<span class="lst-tag lst-tag-green">Quick Triage</span>` : ""}
              <span class="lst-inline-link">Inspect ticket details \u2192</span>
            </div>
          </div>
        </div>
      </article>
    `;
    }
    renderThread(force) {
      if (!this.root) return;
      const pane = this.root.querySelector(".lst-thread");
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
          <button class="lst-icon-btn" data-action="close-thread" title="Close thread">\u2715</button>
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
              ${this.isPostLiked(post.id) ? "\u{1F44D} Reacted" : "\u{1F44D} React"}
            </button>
            ${post.postUrl ? `<a class="lst-secondary-btn" href="${escapeHtml(post.postUrl)}" target="_blank" rel="noopener noreferrer">Open original \u2197</a>` : ""}
          </div>
        </div>
      `;
      } else {
        const job = this.snapshot.jobs.find((j) => j.id === this.threadSelection?.id);
        if (!job) {
          pane.classList.add("lst-hidden");
          return;
        }
        const desc = job.description || (this.snapshot.activeJobId === job.id ? this.snapshot.activeJobDescription : "") || this.snapshot.activeJobDescription || "Loading ticket specification from LinkedIn\u2026 Click 'Open ticket \u2197' if LinkedIn hasn't loaded the detail pane yet.";
        html = `
        <div class="lst-thread-header">
          <div>
            <div class="lst-thread-title">${escapeHtml(job.ticketCode)}</div>
            <div class="lst-thread-sub">#jira-alerts</div>
          </div>
          <button class="lst-icon-btn" data-action="close-thread" title="Close thread">\u2715</button>
        </div>
        <div class="lst-thread-content">
          <div class="lst-thread-job-title">${escapeHtml(job.title)}</div>
          <div class="lst-thread-role">${escapeHtml([
          job.company,
          job.location,
          job.salary
        ].filter(Boolean).join(" \xB7 "))}</div>
          <div class="lst-text lst-thread-body">${escapeHtml(desc)}</div>
          <div class="lst-thread-actions">
            ${job.jobUrl ? `<a class="lst-primary-btn" href="${escapeHtml(job.jobUrl)}" target="_blank" rel="noopener noreferrer">Open &amp; Apply \u2197</a>` : ""}
          </div>
        </div>
      `;
      }
      pane.classList.remove("lst-hidden");
      if (!force && html === this.lastThreadHtml) return;
      this.lastThreadHtml = html;
      pane.innerHTML = html;
    }
  };

  // src/types.ts
  var DEFAULT_SETTINGS = {
    enabled: true,
    theme: "dark",
    workspaceName: "Acme Engineering",
    mediaMode: "collapse",
    tabCamouflage: true,
    bossKeyEnabled: true
  };
  var BOOT_CACHE_KEY = "lst_boot_cache_v1";

  // src/content.ts
  var SLACK_FAVICON_DATA_URL = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#4A154B"/><text x="16" y="23" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="22" fill="#FFFFFF">#</text></svg>`);
  var currentSettings = {
    ...DEFAULT_SETTINGS
  };
  var shell = null;
  var observer = null;
  var debounceTimer = null;
  var lastHref = location.href;
  var lastPathname = location.pathname;
  var accumulatedPosts = /* @__PURE__ */ new Map();
  var accumulatedJobs = /* @__PURE__ */ new Map();
  var lastJobDescription = "";
  var originalTitle = document.title;
  var originalFaviconHref = null;
  function syncBootCache(settings) {
    try {
      const cache = {
        enabled: settings.enabled,
        theme: settings.theme
      };
      localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify(cache));
    } catch {
    }
  }
  function applyTabCamouflage(channel) {
    if (!currentSettings.enabled || !currentSettings.tabCamouflage) {
      restoreTabIdentity();
      return;
    }
    const ws = currentSettings.workspaceName || "Acme Engineering";
    document.title = `#${channel} | ${ws} - Slack`;
    let icon = document.querySelector('link[rel*="icon"]');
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
  function restoreTabIdentity() {
    if (originalTitle) {
      document.title = originalTitle;
    }
    if (originalFaviconHref) {
      const icon = document.querySelector('link[rel*="icon"]');
      if (icon) icon.href = originalFaviconHref;
    }
  }
  function persistSettings(patch) {
    currentSettings = {
      ...currentSettings,
      ...patch
    };
    syncBootCache(currentSettings);
    const chromeApi = getChromeApi();
    chromeApi?.storage.sync.set(currentSettings);
    applySettingsState();
  }
  function refreshSnapshot() {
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
        description: job.description || prev?.description || ""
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
      activeJobDescription: raw.activeJobDescription || lastJobDescription
    });
    applyTabCamouflage(shell.getActiveChannel());
  }
  function scheduleRefresh() {
    if (debounceTimer !== null) return;
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      refreshSnapshot();
    }, 180);
  }
  function startObserver() {
    if (observer) return;
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        const target = m.target;
        if (target && target.closest?.("#lst-root")) continue;
        scheduleRefresh();
        return;
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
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
  function stopObserver() {
    observer?.disconnect();
    observer = null;
  }
  function applySettingsState() {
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
        }
      });
      shell.mount(document.body);
      startObserver();
    } else {
      shell.updateSettings(currentSettings);
    }
    refreshSnapshot();
  }
  function init() {
    originalTitle = document.title;
    const chromeApi = getChromeApi();
    if (chromeApi?.storage?.sync) {
      chromeApi.storage.sync.get(DEFAULT_SETTINGS, (items) => {
        currentSettings = {
          ...DEFAULT_SETTINGS,
          ...items
        };
        applySettingsState();
      });
      chromeApi.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        const patch = {};
        for (const [k, v] of Object.entries(changes)) {
          if (v && "newValue" in v) {
            patch[k] = v.newValue;
          }
        }
        currentSettings = {
          ...currentSettings,
          ...patch
        };
        applySettingsState();
      });
      chromeApi.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg.type === "TOGGLE_BOSS_KEY") {
          shell?.toggleBossKey();
          sendResponse({
            ok: true
          });
          return true;
        }
        return false;
      });
    } else {
      applySettingsState();
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
