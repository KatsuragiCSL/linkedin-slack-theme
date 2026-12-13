import { BOSS_STANDUP_MESSAGES } from "../src/boss-data.ts";
import {
  avatarColor,
  escapeHtml,
  formatTicketCode,
  initialsOf,
  sanitizeUrl,
} from "../src/html.ts";
import { detectLinkedInRoute, resolveJobUrl } from "../src/linkedin-parser.ts";

function assertEquals<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) {
    throw new Error(msg ?? `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assert(condition: boolean, msg: string): void {
  if (!condition) throw new Error(msg);
}

Deno.test("escapeHtml neutralizes HTML injection characters", () => {
  assertEquals(
    escapeHtml(`<img src="x" onerror='alert(1)'> & "test"`),
    "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; &quot;test&quot;",
  );
});

Deno.test("sanitizeUrl allows https, http, and relative paths, rejects javascript:", () => {
  assertEquals(sanitizeUrl("https://www.linkedin.com/jobs/view/123/"), "https://www.linkedin.com/jobs/view/123/");
  assertEquals(sanitizeUrl("/feed/update/urn:li:activity:1"), "/feed/update/urn:li:activity:1");
  assertEquals(sanitizeUrl("javascript:alert(1)"), "");
  assertEquals(sanitizeUrl("data:text/html,<script>alert(1)</script>"), "");
});

Deno.test("initialsOf and avatarColor produce deterministic Slack avatars", () => {
  assertEquals(initialsOf("Elena Rostova"), "ER");
  assertEquals(initialsOf("DevOps"), "DE");
  assertEquals(initialsOf(""), "?");
  assertEquals(avatarColor("Elena Rostova"), avatarColor("Elena Rostova"));
  assert(avatarColor("Elena Rostova").startsWith("#"), "Expected hex color");
});

Deno.test("formatTicketCode creates Jira-style ENG codes from numeric and non-numeric IDs", () => {
  assertEquals(formatTicketCode("40194821"), "ENG-4821");
  assert(/^ENG-\d{4}$/.test(formatTicketCode("custom-job-key")), "Expected ENG-XXXX format");
});

Deno.test("detectLinkedInRoute maps feed, jobs, and other routes cleanly", () => {
  assertEquals(detectLinkedInRoute("/feed/"), "feed");
  assertEquals(detectLinkedInRoute("/"), "feed");
  assertEquals(detectLinkedInRoute("/jobs/collections/recommended/"), "jobs");
  assertEquals(detectLinkedInRoute("/in/someone/"), "other");
});

Deno.test("resolveJobUrl canonicalizes numeric job IDs and never fabricates 404 URLs", () => {
  assertEquals(
    resolveJobUrl("/jobs/search-results/?currentJobId=4436216265&eBP=abc", "4436216265"),
    "https://www.linkedin.com/jobs/view/4436216265/",
  );
  assertEquals(resolveJobUrl("", "40194821"), "https://www.linkedin.com/jobs/view/40194821/");
  assertEquals(resolveJobUrl("", "job-1538955228"), "");
});

Deno.test("boss standup messages are populated and non-empty", () => {
  assert(BOSS_STANDUP_MESSAGES.length >= 4, "Expected realistic standup messages");
  for (const m of BOSS_STANDUP_MESSAGES) {
    assert(m.author.length > 0 && m.body.length > 20, "Each standup message must have author and body");
  }
});
