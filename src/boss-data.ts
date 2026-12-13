import type { StandupMessage } from "./types.ts";

export const BOSS_STANDUP_MESSAGES: StandupMessage[] = [
  {
    id: "boss-1",
    author: "Sarah Chen",
    role: "Staff Infrastructure Engineer",
    timeText: "09:31 AM",
    body:
      "Morning all! Yesterday: finished rolling out Redis cluster failover checks in staging (`us-east-1`). Today: reviewing PR #1482 for connection pool backoff and pairing on the p99 latency spike. No blockers.",
    reactions: [
      { emoji: "👍", count: 4 },
      { emoji: "🚀", count: 2 },
    ],
  },
  {
    id: "boss-2",
    author: "Marcus Vance",
    role: "Backend Lead",
    timeText: "09:34 AM",
    body:
      "Quick heads-up: `terraform plan` on `prod-billing` shows an unexpected IAM policy diff after last night's module bump. Holding the deploy until @devops-bot finishes the drift audit.",
    reactions: [{ emoji: "👀", count: 5 }],
  },
  {
    id: "boss-3",
    author: "DevOps Bot",
    role: "APP",
    timeText: "09:36 AM",
    body:
      "[CI] Pipeline `main-release-2026.12.13` passed (418/418 tests, 0 flakes, 3m 42s). Artifact SHA `9c4e1b0` ready for canary promotion.",
    reactions: [{ emoji: "✅", count: 3 }],
  },
  {
    id: "boss-4",
    author: "Priya Nair",
    role: "Product Engineering",
    timeText: "09:42 AM",
    body:
      "Yesterday: closed out the CSV export pagination fix and updated the Q4 SLA dashboard queries. Today: triaging customer webhook retries and prepping sprint retro notes.",
    reactions: [{ emoji: "🙌", count: 2 }],
  },
  {
    id: "boss-5",
    author: "Alex Rivera",
    role: "Engineering Manager",
    timeText: "09:48 AM",
    body:
      "Reminder: architecture review starts at 2:00 PM in Zoom Room B. Please drop any open RFC comments into the doc before noon so we can keep the sync under 30 mins.",
    reactions: [
      { emoji: "📅", count: 6 },
      { emoji: "👍", count: 5 },
    ],
  },
];
