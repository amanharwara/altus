import { describe, expect, it } from "vitest";
import { buildWhatsAppThemeColorsCSS, hexToRgbTriplet, normalizeHexColor } from "../src/stores/themes/whatsapp-colors";

const dark = { bg: "#0e0d20", fg: "#eef1fa", ac: "#3a88d6" };

describe("WhatsApp color theme CSS", () => {
  it("overrides modern wrapper tokens and legacy variables with RGB variants", () => {
    const css = buildWhatsAppThemeColorsCSS(dark);
    expect(css).toContain("body.custom .color-refresh");
    expect(css).toContain("body.custom .app-wrapper-web");
    expect(css).toContain("--WDS-surface-default: #0e0d20 !important;");
    expect(css).toContain("--WDS-surface-default-RGB: 14, 13, 32 !important;");
    expect(css).toContain("--WDS-surface-default-rgb: 14, 13, 32 !important;");
    expect(css).toContain("--WDS-accent: #3a88d6 !important;");
    expect(css).toContain("--WDS-accent-RGB: 58, 136, 214 !important;");
    expect(css).toContain("--background-default: #0e0d20 !important;");
    expect(css).toContain("--outgoing-background: #1b3257 !important;");
    expect(css).toContain("--WDS-systems-bubble-surface-outgoing: #1b3257 !important;");
  });

  it("derives light surfaces and accent-tinted outgoing bubbles", () => {
    const css = buildWhatsAppThemeColorsCSS({ bg: "#ffffff", fg: "#111111", ac: "#0000ff" });
    expect(css).toContain("--WDS-content-default: #111111 !important;");
    expect(css).toContain("--WDS-systems-bubble-surface-incoming: #ffffff !important;");
    expect(css).toContain("--WDS-systems-bubble-surface-outgoing: #c7c7ff !important;");
    expect(css).toContain("--outgoing-background: #c7c7ff !important;");
  });

  it("normalizes accepted hex forms before emitting CSS", () => {
    expect(normalizeHexColor(" #AbC ")).toBe("#aabbcc");
    expect(normalizeHexColor("invalid")).toBeNull();
    expect(normalizeHexColor("red")).toBeNull();
    expect(normalizeHexColor("#abcd")).toBeNull();
    expect(normalizeHexColor("FFFFFF")).toBe("#ffffff");
    expect(hexToRgbTriplet(" AbC ")).toBe("170, 187, 204");
    expect(hexToRgbTriplet("invalid")).toBe("14, 13, 32");
    expect(buildWhatsAppThemeColorsCSS({ bg: " 0e0d20 ", fg: "eef1fa", ac: "3a88d6" })).toBe(buildWhatsAppThemeColorsCSS(dark));
  });
});
