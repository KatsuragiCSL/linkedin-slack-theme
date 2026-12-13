export type SlackTheme = "dark" | "light";
export type MediaMode = "collapse" | "blur" | "show";
export type ChannelId = "general" | "jira-alerts" | "standup";
export type LinkedInRoute = "feed" | "jobs" | "other";

export interface Settings {
  enabled: boolean;
  theme: SlackTheme;
  workspaceName: string;
  mediaMode: MediaMode;
  tabCamouflage: boolean;
  bossKeyEnabled: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  theme: "dark",
  workspaceName: "Acme Engineering",
  mediaMode: "collapse",
  tabCamouflage: true,
  bossKeyEnabled: true,
};

export const BOOT_CACHE_KEY = "lst_boot_cache_v1";

export interface BootCache {
  enabled: boolean;
  theme: SlackTheme;
}

export interface MediaAttachment {
  src: string;
  alt: string;
  label: string;
}

export interface FeedPost {
  id: string;
  author: string;
  headline: string;
  avatarUrl: string;
  timeText: string;
  body: string;
  postUrl: string;
  likesCount: string;
  commentsCount: string;
  media: MediaAttachment[];
  isLiked: boolean;
  isPromoted: boolean;
}

export interface JobItem {
  id: string;
  ticketCode: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  postedText: string;
  jobUrl: string;
  description: string;
  isEasyApply: boolean;
}

export interface StandupMessage {
  id: string;
  author: string;
  role: string;
  timeText: string;
  body: string;
  reactions: Array<{ emoji: string; count: number }>;
}

export interface ParsedSnapshot {
  route: LinkedInRoute;
  posts: FeedPost[];
  jobs: JobItem[];
  activeJobId: string | null;
  activeJobDescription: string;
}
