export interface ChromeStorageArea {
  get(
    keys: string[] | object | null,
    callback: (items: Record<string, unknown>) => void,
  ): void;
  set(items: object, callback?: () => void): void;
}

export interface ChromeTab {
  id?: number;
  url?: string;
}

export interface ChromeRuntime {
  onInstalled: {
    addListener(callback: () => void): void;
  };
  onMessage: {
    addListener(
      callback: (
        message: Record<string, unknown>,
        sender: unknown,
        sendResponse: (response?: unknown) => void,
      ) => boolean | void,
    ): void;
  };
}

export interface ChromeApi {
  storage: {
    sync: ChromeStorageArea;
    onChanged: {
      addListener(
        callback: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void,
      ): void;
    };
  };
  runtime: ChromeRuntime;
  tabs?: {
    query(queryInfo: { active?: boolean; currentWindow?: boolean }, callback: (tabs: ChromeTab[]) => void): void;
    sendMessage(tabId: number, message: Record<string, unknown>, callback?: (res?: unknown) => void): void;
  };
}

export function getChromeApi(): ChromeApi | null {
  const g = globalThis as unknown as { chrome?: ChromeApi };
  return g.chrome ?? null;
}
