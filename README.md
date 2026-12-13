# linkedin-slack-theme

> **Disguise LinkedIn Feed & Jobs as a Slack workspace so you can browse and job-hunt at work without raising eyebrows.**

![LinkedIn Slack Theme Preview](assets/demo.png)

Inspired by [`threads-themes`](https://github.com/letaidowaht/threads-themes) — built as a **zero-dependency, 100% local Manifest V3 Chrome / Edge extension** with **zero network requests**.

---

## How LinkedIn Maps to Slack

| LinkedIn | Slack Camouflage |
|---|---|
| **Home Feed** (`/feed`) | `#general` — posts look like Slack messages; Like becomes 👍 reaction; comments/details open in the right **Thread** pane |
| **Jobs** (`/jobs`) | `#jira-alerts` — every job listing looks like an internal Jira Cloud ticket (`[ENG-4821] Senior Systems Engineer · Remote`); click to read the full JD in the Thread pane |
| **Boss Key (`Esc`)** | Instant switch to `#standup` — displays boring engineering standup chatter (`terraform plan`, Redis failover, CI build green) |
| **Tab Title & Favicon** | Rewritten to `#general \| Acme Engineering - Slack` with Slack's `#` favicon |
| **Media Privacy** | Collapse images into `📎 attachment-01.png` chips (default), blur until hover, or show normally |
| **Zero Flash** | `boot.js` runs synchronously at `document_start` using `localStorage` cache so LinkedIn never flashes for even 1 frame |

---

## Install in Chrome / Edge (Developer Mode)

1. Clone this repo (or download the latest release).
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.
4. Visit `https://www.linkedin.com/feed/` or `https://www.linkedin.com/jobs/`.

---

## Architecture & Privacy

- **Zero external dependencies** and **zero network requests**: all DOM parsing and UI rendering happen strictly inside your browser tab.
- **Data-shape-first separation**:
  - `src/boot.ts` — synchronous `document_start` anti-flash guard
  - `src/linkedin-parser.ts` — structural DOM-to-data parser (`FeedPost`, `JobItem`)
  - `src/slack-ui.ts` — Slack Dark & Light Aubergine renderer + Thread pane + Boss Key
  - `src/content.ts` — Chrome MV3 content script, `MutationObserver`, tab camouflage
  - `src/demo.ts` + `docs/index.html` — zero-install GitHub Pages interactive demo

---

## Development

Requires [Deno](https://deno.com/) 2.x (zero npm packages):

```bash
deno task check   # Type-check all TypeScript sources and tests
deno task test    # Run unit tests
deno task build   # Bundle extension/*.js, docs/demo.js, and verify manifest.json
```

---

## Disclaimer

This is an independent open-source UI theme project. It is not affiliated with, endorsed by, or connected to LinkedIn or Slack.

## License

MIT
