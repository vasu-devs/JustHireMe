import { invoke } from "@tauri-apps/api/core";

/**
 * Open a web URL in the user's default browser, but only if it is http(s).
 *
 * Lead URLs come from scraped listings (attacker-controlled), so a crafted
 * `file:`, `javascript:`, or other non-web scheme must never reach the OS
 * opener. Rust checks the scheme again before calling the OS.
 */
export async function openExternalUrl(url: string | null | undefined): Promise<void> {
  if (!url) return;
  let scheme: string;
  try {
    scheme = new URL(url).protocol;
  } catch {
    console.warn("[openExternal] refusing to open malformed URL:", url);
    return;
  }
  if (scheme !== "http:" && scheme !== "https:") {
    console.warn("[openExternal] refusing to open non-http(s) URL:", url);
    return;
  }
  await invoke<void>("open_web_url", { url });
}

// Only this webview can resolve the object URLs it made for PDF previews.
export function openDocumentPreview(url: string | null): void {
  if (url?.startsWith("blob:")) window.open(url, "_blank", "noopener,noreferrer");
}
