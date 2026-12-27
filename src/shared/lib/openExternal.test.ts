import { afterEach, describe, expect, it, vi } from "vitest";
import { openDocumentPreview, openExternalUrl } from "./openExternal";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("desktop links", () => {
  it("sends only HTTP and HTTPS links to the native command", async () => {
    const invoke = vi.fn();
    vi.stubGlobal("window", { __TAURI_INTERNALS__: { invoke } });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const url of [null, "", "invalid", "file:///tmp/doc", "blob:local", "javascript:void(0)"]) {
      await openExternalUrl(url);
    }
    expect(invoke).not.toHaveBeenCalled();

    for (const url of ["https://jobs.example.org/role?q=rust", "http://localhost:9000/"]) {
      await openExternalUrl(url);
      expect(invoke).toHaveBeenLastCalledWith("open_web_url", { url }, undefined);
    }
  });

  it("keeps generated PDFs inside the browser and rejects ordinary links as previews", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    openDocumentPreview(null);
    openDocumentPreview("https://jobs.example.org/role");
    openDocumentPreview("blob:http://localhost/document");
    expect(open).toHaveBeenCalledExactlyOnceWith("blob:http://localhost/document", "_blank", "noopener,noreferrer");
  });
});
