import { getLuminance, mix, parseToRgba, toHex } from "color2k";
import type { Theme } from "./common";

export function normalizeHexColor(hex: string): string | null {
  const cleaned = hex.trim().replace(/^#/, "");
  // Preserve support for hashless hex without accepting new color formats.
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleaned)) return null;
  return toHex(`#${cleaned}`);
}

function mixHex(base: string, target: string, weight: number): string {
  return toHex(mix(base, target, weight));
}

export function hexToRgbTriplet(hex: string): string {
  const [r, g, b] = parseToRgba(normalizeHexColor(hex) ?? "#0e0d20");
  return `${r}, ${g}, ${b}`;
}

export function buildWhatsAppThemeColorsCSS(colors: NonNullable<Theme["colors"]>): string {
  const bg = normalizeHexColor(colors.bg) ?? "#0e0d20";
  const fg = normalizeHexColor(colors.fg) ?? "#eef1fa";
  const ac = normalizeHexColor(colors.ac) ?? "#3a88d6";
  const isLight = getLuminance(bg) >= 0.25;
  const mixDir = isLight ? "#000000" : "#ffffff";
  const mixOpp = isLight ? "#ffffff" : "#000000";

  const bgDeep = isLight ? mixHex(bg, "#000000", 0.05) : mixHex(bg, "#000000", 0.24);
  const surfaceEmphasized = isLight ? mixHex(bg, "#ffffff", 0.55) : mixHex(bg, "#ffffff", 0.06);
  const surfaceElevated = isLight ? mixHex(bg, "#ffffff", 0.78) : mixHex(bg, "#ffffff", 0.11);
  const surfaceHover = isLight ? mixHex(bg, "#000000", 0.06) : mixHex(bg, "#ffffff", 0.09);
  const bubbleIncoming = isLight ? mixHex(bg, "#ffffff", 0.85) : mixHex(bg, "#ffffff", 0.09);
  const bubbleOutgoing = isLight ? mixHex(ac, "#ffffff", 0.78) : mixHex(ac, bg, 0.7);
  const contentSecondary = mixHex(fg, bg, 0.35);
  const contentDisabled = mixHex(fg, bg, 0.55);
  const contentOnAccent = getLuminance(ac) >= 0.204 ? "#1b173e" : "#ffffff";
  const accentEmphasized = mixHex(ac, "#ffffff", 0.18);
  const accentDeemphasized = isLight ? mixHex(ac, "#ffffff", 0.82) : mixHex(ac, bg, 0.78);
  const divider = mixHex(bg, mixDir, 0.13);

  const wdsToken = (name: string, hex: string) => {
    const rgb = hexToRgbTriplet(hex);
    return [
      `  --WDS-${name}: ${hex} !important;`,
      `  --WDS-${name}-RGB: ${rgb} !important;`,
      `  --WDS-${name}-rgb: ${rgb} !important;`,
    ].join("\n");
  };

  return `
:root:has(> body.custom),
body.custom,
body.custom.dark,
body.custom .color-refresh,
body.custom.color-refresh,
body.custom .app-wrapper-web,
body.custom.dark .app-wrapper-web {
  --bg: ${bg};
  --fg: ${fg};
  --ac: ${ac};
  --border: ${divider};

  /* Modern WhatsApp Web (WDS) tokens */
${wdsToken("accent", ac)}
${wdsToken("accent-emphasized", accentEmphasized)}
${wdsToken("accent-deemphasized", accentDeemphasized)}
${wdsToken("persistent-always-branded", ac)}
${wdsToken("content-default", fg)}
${wdsToken("content-deemphasized", contentSecondary)}
${wdsToken("content-disabled", contentDisabled)}
${wdsToken("content-on-accent", contentOnAccent)}
${wdsToken("content-action-default", ac)}
${wdsToken("content-action-emphasized", accentEmphasized)}
${wdsToken("content-external-link", accentEmphasized)}
${wdsToken("content-read", accentEmphasized)}
${wdsToken("content-inverse", bgDeep)}
${wdsToken("background-wash-inset", bgDeep)}
${wdsToken("background-wash-plain", bgDeep)}
${wdsToken("background-elevated-wash-plain", bgDeep)}
${wdsToken("background-elevated-wash-inset", bgDeep)}
${wdsToken("modal-backdrop-solid", bgDeep)}
${wdsToken("app-wash", bgDeep)}
${wdsToken("surface-default", bg)}
${wdsToken("surface-emphasized", surfaceEmphasized)}
${wdsToken("surface-elevated-default", surfaceElevated)}
${wdsToken("surface-elevated-emphasized", surfaceHover)}
${wdsToken("surface-highlight", surfaceHover)}
${wdsToken("surface-pressed", surfaceHover)}
${wdsToken("surface-inverse", fg)}
${wdsToken("lines-divider", divider)}
${wdsToken("lines-outline-default", divider)}
${wdsToken("lines-outline-deemphasized", divider)}
${wdsToken("components-surface-nav-bar", surfaceEmphasized)}
${wdsToken("systems-chat-background-wallpaper", bgDeep)}
${wdsToken("systems-chat-foreground-wallpaper", surfaceEmphasized)}
${wdsToken("systems-chat-surface-composer", surfaceEmphasized)}
${wdsToken("systems-chat-surface-tray", surfaceEmphasized)}
${wdsToken("systems-bubble-surface-incoming", bubbleIncoming)}
${wdsToken("systems-bubble-surface-outgoing", bubbleOutgoing)}
${wdsToken("systems-bubble-surface-overlay", surfaceElevated)}
${wdsToken("systems-bubble-surface-system", surfaceEmphasized)}
${wdsToken("systems-bubble-content-deemphasized", contentSecondary)}

  /* Legacy WhatsApp Web CSS variables */
  --app-background: ${bgDeep} !important;
  --navbar-background: ${surfaceEmphasized} !important;
  --navbar-border: ${divider} !important;
  --conversation-header-border: ${divider} !important;
  --border-list: ${divider} !important;
  --intro-background: ${bg} !important;
  --startup-background: ${bgDeep} !important;
  --status-background: ${bg} !important;
  --conversation-panel-background: ${bgDeep} !important;
  --background-default: ${bg} !important;
  --background-default-active: ${surfaceHover} !important;
  --background-default-hover: ${surfaceHover} !important;
  --background-lighter: ${surfaceEmphasized} !important;
  --background-lighter-active: ${surfaceElevated} !important;
  --background-lighter-hover: ${surfaceElevated} !important;
  --incoming-background: ${bubbleIncoming} !important;
  --incoming-background-deeper: ${surfaceEmphasized} !important;
  --outgoing-background: ${bubbleOutgoing} !important;
  --outgoing-background-deeper: ${mixHex(bubbleOutgoing, mixOpp, 0.12)} !important;
  --system-message-background: ${surfaceEmphasized} !important;
  --notification-e2e-background: ${surfaceEmphasized} !important;
  --notification-non-e2e-background: ${surfaceEmphasized} !important;
  --dropdown-background: ${surfaceElevated} !important;
  --dropdown-background-hover: ${surfaceHover} !important;
  --panel-header-background: ${surfaceEmphasized} !important;
  --panel-background-colored: ${surfaceEmphasized} !important;
  --filters-container-background: ${bg} !important;
  --filters-item-background: ${surfaceEmphasized} !important;
  --filters-item-active-background: ${accentDeemphasized} !important;
  --search-container-background: ${bg} !important;
  --search-input-container-background: ${bg} !important;
  --search-input-container-background-active: ${bg} !important;
  --search-input-background: ${surfaceEmphasized} !important;
  --compose-input-background: ${surfaceElevated} !important;
  --compose-input-border: ${divider} !important;
  --rich-text-panel-background: ${surfaceEmphasized} !important;
  --drawer-background: ${bg} !important;
  --drawer-section-background: ${bg} !important;
  --avatar-placeholder-background: ${surfaceElevated} !important;
  --butterbar-update-background: ${surfaceEmphasized} !important;
  --butterbar-update-icon: ${ac} !important;
  --drawer-background-deep: ${bgDeep} !important;
  --modal-background: ${surfaceElevated} !important;
  --modal-backdrop: color-mix(in srgb, ${bgDeep}, transparent 15%) !important;
  --icon-ack: ${accentEmphasized} !important;
  --checkbox-background: ${ac} !important;
  --app-background-stripe: ${ac} !important;
  --primary: ${fg} !important;
  --primary-strong: ${fg} !important;
  --message-primary: ${fg} !important;
  --secondary: ${contentSecondary} !important;
  --secondary-stronger: ${fg} !important;
  --chat-meta: ${contentSecondary} !important;
  --panel-header-icon: ${ac} !important;
  --archived-chat-marker: ${contentSecondary} !important;
  --text-secondary-emphasized: ${contentSecondary} !important;
  --filters-item-color: ${contentSecondary} !important;
  --icon: ${contentSecondary} !important;
  --icon-strong: ${fg} !important;
  --filters-item-active-color: ${fg} !important;
  --archived-chat-marker-background: ${surfaceEmphasized} !important;
  --archived-chat-marker-border: ${divider} !important;
  --round-icon-background: ${ac} !important;
  --teal: ${ac} !important;
}

@media (min-width: 1441px) {
  body.custom #app > div > [tabindex],
  body.custom [data-animate-status-v3-modal-background] > div:first-child {
    border: 1px solid ${divider};
    border-radius: 4px;
  }
}
`;
}

