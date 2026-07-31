import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("desktop window layout", () => {
  it("uses the standard canvas and required minimum window", () => {
    const config = JSON.parse(
      readFileSync(
        new URL("../src-tauri/tauri.conf.json", import.meta.url),
        "utf8",
      ),
    ) as {
      app: {
        windows: Array<{
          width: number;
          height: number;
          minWidth: number;
          minHeight: number;
        }>;
      };
    };
    expect(config.app.windows[0]).toMatchObject({
      width: 1440,
      height: 900,
      minWidth: 1024,
      minHeight: 680,
    });
  });

  it("keeps the records pane constrained without page-level horizontal scroll", () => {
    const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    expect(css).toContain("min-width: 320px");
    expect(css).toContain("min-width: 560px");
    expect(css).toContain("@media (max-width: 1199px)");
    expect(css).toContain('data-compact-pane="records"');
    expect(css).toContain("overflow: hidden");
    expect(css).toContain("grid-template-columns: 220px minmax(0, 1fr)");
  });
});
