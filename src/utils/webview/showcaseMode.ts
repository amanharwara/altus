const SHOWCASE_STYLE_ID = "altus-showcase-style";
const REDACTED_ATTR = "data-altus-showcase-redacted";

// Neutral filler words used only to produce natural blurred text shapes.
// Real text is always overwritten before blurring so it cannot be recovered.
const REDACTED_WORDS = [
  "lorem",
  "ipsum",
  "dolor",
  "amet",
  "consectetur",
];

const AVATAR_COLORS = [
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#f59e0b",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#6366f1",
  "#14b8a6",
  "#f97316",
  "#84cc16",
  "#a855f7",
];

const SAFE_UI_STATUSES = new Set([
  "online",
  "typing...",
  "typing…",
  "recording audio...",
  "recording audio…",
  "message yourself",
  "click here for contact info",
  "click here for group info",
  "archived",
  "pinned",
  "muted",
  "today",
  "yesterday",
  "draft",
  "photo",
  "video",
  "sticker",
  "gif",
  "audio",
  "voice message",
  "document",
  "contact",
  "location",
  "poll",
  "missed voice call",
  "missed video call",
  "voice call",
  "video call",
  "you",
]);

const TIMESTAMP_RE =
  /^(?:\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:\d{1,2}\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{1,2})?(?:,?\s+\d{4})?|\d+(?:\.\d+)?\s*(?:b|kb|mb|gb)|monday|tuesday|wednesday|thursday|friday|saturday|sunday|yesterday|today)$/i;

const SMALL_COUNTER_RE = /^\d{1,3}$/;

const SAFE_MAIN_UI_PHRASES = new Set([
  "click here to get older messages from your phone.",
  "load earlier messages",
  "learn more",
  "forwarded",
  "forwarded many times",
  "edited",
  "this message was deleted",
  "you deleted this message",
  "messages and calls are end-to-end encrypted.",
]);

const SAFE_MAIN_UI_PREFIXES = [
  "messages and calls are end-to-end encrypted",
  "use whatsapp on your phone to see older",
];

const UNREAD_DIVIDER_RE = /^\d+\s+unread\s+messages?$/i;
const HAS_LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u;

export function hashShowcaseSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildDummyText(
  seedInput: string,
  wordCount: number,
  capitalizeAll = false
): string {
  let state = hashShowcaseSeed(seedInput) || 1;
  const words: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    state = Math.imul(state ^ (state >>> 15), 2246822519) >>> 0;
    const raw = REDACTED_WORDS[state % REDACTED_WORDS.length];
    const shouldCap = capitalizeAll || i === 0;
    words.push(shouldCap ? raw[0].toUpperCase() + raw.slice(1) : raw);
  }
  return words.join(" ");
}

export function obfuscateName(original: string): string {
  const trimmed = original.trim();
  if (!trimmed) return original;
  return buildDummyText(`name:${trimmed.toLowerCase()}`, 2, true);
}

export function obfuscateMessageText(original: string): string {
  const trimmed = original.trim();
  if (!trimmed) return original;

  // Map to coarse length buckets so neither real content nor exact length leaks.
  const wordCount = trimmed.length <= 28 ? 3 : trimmed.length <= 90 ? 9 : 18;
  return buildDummyText(`msg:${trimmed}`, wordCount, false);
}

export function obfuscateSubtitle(original: string): string {
  const trimmed = original.trim();
  if (!trimmed) return original;
  const lower = trimmed.toLowerCase();

  if (
    SAFE_UI_STATUSES.has(lower) ||
    lower.startsWith("last seen ") ||
    lower.startsWith("online")
  ) {
    return original;
  }

  return buildDummyText(`sub:${trimmed}`, trimmed.includes(",") ? 4 : 2, true);
}

export function createAvatarDataUri(seed: string): string {
  const hash = hashShowcaseSeed(seed || "avatar");
  const bg = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="${bg}"/><circle cx="48" cy="36" r="14" fill="rgba(255,255,255,0.88)"/><path d="M22 82c4-15 15-23 26-23s22 8 26 23" fill="rgba(255,255,255,0.88)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createMediaPlaceholderDataUri(seed: string): string {
  const hash = hashShowcaseSeed(seed || "media");
  const c1 = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const c2 = AVATAR_COLORS[(hash + 3) % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}" stop-opacity="0.75"/><stop offset="100%" stop-color="${c2}" stop-opacity="0.75"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><circle cx="105" cy="72" r="22" fill="rgba(255,255,255,0.45)"/><path d="M40 165 L125 95 L185 145 L225 112 L285 165 Z" fill="rgba(255,255,255,0.35)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function isEmojiImage(img: HTMLImageElement): boolean {
  if (img.classList.contains("emoji")) return true;
  if (img.hasAttribute("data-plain-text")) return true;
  const src = img.getAttribute("src") ?? "";
  if (src.includes("/emoji") || src.includes("emoji-")) return true;
  return false;
}

function isBrandIconImage(img: HTMLImageElement): boolean {
  if (/meta\s*ai/i.test(img.alt ?? "")) return true;
  return Boolean(
    img.closest('[aria-label*="meta ai" i], [title*="meta ai" i]')
  );
}

function parseUrlHostname(src: string): string | null {
  try {
    return new URL(src, "https://web.whatsapp.com").hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isStaticAssetUrl(src: string): boolean {
  const lower = src.trim().toLowerCase();
  if (!lower) return true;
  if (lower.startsWith("data:image/svg+xml")) return true;
  if (lower.startsWith("data:image/gif;base64,r0lgodlhaqab")) return true;
  if (lower.startsWith("blob:") || lower.startsWith("data:")) return false;

  const hostname = parseUrlHostname(src);
  if (!hostname) return false;
  if (hostname === "static.whatsapp.net" || hostname.startsWith("static.")) {
    return true;
  }
  if (hostname === "web.whatsapp.com" && lower.includes("/img/")) {
    return true;
  }
  return false;
}

function isWhatsAppProfilePhotoUrl(src: string): boolean {
  if (isStaticAssetUrl(src)) return false;
  const hostname = parseUrlHostname(src);
  if (!hostname) return false;
  if (hostname === "pps.whatsapp.net") return true;
  if (hostname === "mmg.whatsapp.net") return false;
  if (
    (hostname.endsWith(".whatsapp.net") || hostname.endsWith(".fbcdn.net")) &&
    src.includes("/t61.")
  ) {
    return true;
  }
  return false;
}

function isWhatsAppUserContentUrl(src: string): boolean {
  if (isStaticAssetUrl(src)) return false;
  const lower = src.trim().toLowerCase();
  if (lower.startsWith("blob:")) return true;
  const hostname = parseUrlHostname(src);
  if (!hostname) return false;
  return (
    hostname === "pps.whatsapp.net" ||
    hostname === "mmg.whatsapp.net" ||
    hostname.endsWith(".whatsapp.net") ||
    hostname.endsWith(".fbcdn.net")
  );
}

function parseFirstSrcsetUrl(srcset: string | null): string {
  const trimmed = srcset?.trim();
  if (!trimmed) return "";
  return trimmed.split(",")[0]?.trim().split(/\s+/)[0] ?? "";
}

function getPictureSourceUrl(img: HTMLImageElement): string {
  const parent = img.parentElement;
  if (!parent || parent.tagName !== "PICTURE") return "";
  const sources = parent.querySelectorAll("source[srcset]");
  for (const source of sources) {
    const candidate = parseFirstSrcsetUrl(source.getAttribute("srcset"));
    if (candidate && !isStaticAssetUrl(candidate)) {
      return candidate;
    }
  }
  return "";
}

function getImageSource(img: HTMLImageElement): string {
  const srcsetUrl = parseFirstSrcsetUrl(img.getAttribute("srcset"));
  if (srcsetUrl && !isStaticAssetUrl(srcsetUrl)) return srcsetUrl;

  const pictureUrl = getPictureSourceUrl(img);
  if (pictureUrl) return pictureUrl;

  const src = img.getAttribute("src")?.trim();
  if (src) return src;

  return srcsetUrl;
}

const AVATAR_CONTAINER_SELECTOR = [
  "header",
  "nav",
  "aside",
  '[role="navigation"]',
  "[data-navbar-item]",
  '[data-testid*="avatar"]',
  '[data-testid*="drawer"]',
  '[data-testid*="profile"]',
  '[aria-label*="profile" i]',
  '[title*="profile" i]',
].join(", ");

function isInsideLoginQr(el: Element): boolean {
  return Boolean(
    el.closest('[data-ref], [data-testid="qrcode"], .landing-wrapper')
  );
}

function isSafeNonPiiText(
  text: string,
  options: { allowSmallCounter?: boolean } = {}
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (!HAS_LETTER_OR_DIGIT_RE.test(trimmed)) return true;
  if (options.allowSmallCounter && SMALL_COUNTER_RE.test(trimmed)) return true;
  if (TIMESTAMP_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  if (SAFE_UI_STATUSES.has(lower)) return true;
  if (SAFE_MAIN_UI_PHRASES.has(lower)) return true;
  if (UNREAD_DIVIDER_RE.test(trimmed)) return true;
  if (SAFE_MAIN_UI_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return true;
  }
  return false;
}

export type ShowcaseController = {
  start: () => void;
  stop: () => void;
  runOnce: () => void;
  isActive: () => boolean;
};

export function createShowcaseMode(
  doc: Document = document,
  win: Window = window
): ShowcaseController {
  let active = false;
  let observer: MutationObserver | null = null;
  let scheduled = false;
  let isProcessing = false;

  // Tracks the last obfuscated string written to a text node / element so React
  // updates with new real content are re-obfuscated without infinite loops.
  const writtenNodeText = new WeakMap<Node, string>();
  const writtenTitleAttr = new WeakMap<Element, string>();
  const writtenPrePlainText = new WeakMap<Element, string>();
  const writtenImgSrc = new WeakMap<HTMLImageElement, string>();
  const writtenSvgHref = new WeakMap<Element, string>();
  const writtenBgImage = new WeakMap<HTMLElement, string>();

  const injectFailSafeCss = () => {
    if (doc.getElementById(SHOWCASE_STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = SHOWCASE_STYLE_ID;
    style.textContent = `
      [${REDACTED_ATTR}="1"] {
        filter: blur(4.5px) !important;
        user-select: none !important;
      }
      img[src*="pps.whatsapp.net"]:not([data-altus-showcase-avatar="1"]),
      img[src*="cdn.whatsapp.net"]:not([data-altus-showcase-avatar="1"]):not([data-altus-showcase-media="1"]),
      img[src*="fna.whatsapp.net"]:not([data-altus-showcase-avatar="1"]):not([data-altus-showcase-media="1"]),
      img[src*="mmg.whatsapp.net"]:not([data-altus-showcase-media="1"]),
      img[src*="fbcdn.net"]:not([src*="static."]):not([data-altus-showcase-avatar="1"]):not([data-altus-showcase-media="1"]) {
        visibility: hidden !important;
      }
      #main video {
        filter: blur(20px) !important;
      }
    `;
    (doc.head ?? doc.documentElement).appendChild(style);
  };

  const clearRedactedMark = (container: Element) => {
    container.removeAttribute(REDACTED_ATTR);
    container
      .querySelectorAll(`[${REDACTED_ATTR}]`)
      .forEach((el) => el.removeAttribute(REDACTED_ATTR));
  };

  const sanitizeTitleAttr = (
    el: Element,
    transform: (original: string) => string
  ) => {
    if (el.classList.contains("emoji") || el.hasAttribute("data-plain-text")) {
      return;
    }
    const titleAttr = el.getAttribute("title");
    if (!titleAttr || writtenTitleAttr.get(el) === titleAttr) return;
    if (!HAS_LETTER_OR_DIGIT_RE.test(titleAttr)) return;
    const fakeTitle = transform(titleAttr);
    writtenTitleAttr.set(el, fakeTitle);
    if (fakeTitle !== titleAttr) {
      el.setAttribute("title", fakeTitle);
    }
  };

  const replaceLeafText = (
    container: Element,
    transform: (original: string) => string
  ): string | null => {
    if (isInsideLoginQr(container)) return null;
    if (container.closest('[data-altus-picker="true"]')) return null;

    // Sanitize title attributes on the container and any nested elements
    // (e.g. links or mentions inside messages) so hover tooltips never leak PII.
    sanitizeTitleAttr(container, transform);
    container.querySelectorAll("[title]").forEach((el) => {
      sanitizeTitleAttr(el, transform);
    });

    // Walk direct/descendant text nodes while keeping inline icons/emojis intact.
    const textNodes: Text[] = [];
    const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      if (node.nodeValue && node.nodeValue.trim().length > 0) {
        textNodes.push(node as Text);
      }
      node = walker.nextNode();
    }

    if (textNodes.length === 0) return null;

    // Pick a plain (non-mention/non-link) text node when multiple nodes exist
    // so dummy text inherits normal message styling instead of mention accent color.
    let targetIndex = 0;
    if (textNodes.length > 1) {
      const plainIdx = textNodes.findIndex(
        (n) =>
          !n.parentElement?.closest(
            'a, [data-mention-jid], .matched-mention, [role="button"]'
          )
      );
      if (plainIdx >= 0) {
        targetIndex = plainIdx;
      }
    }

    const blurTarget = textNodes[targetIndex].parentElement ?? container;

    // If all text nodes still hold our exact obfuscated strings, ensure blur stays applied.
    const allUnchanged = textNodes.every(
      (textNode) => writtenNodeText.get(textNode) === textNode.nodeValue
    );
    if (allUnchanged) {
      blurTarget.setAttribute(REDACTED_ATTR, "1");
      return textNodes.map((n) => n.nodeValue ?? "").join(" ").trim();
    }

    // Combine non-empty text across nodes so multi-span text is hashed coherently.
    const combinedOriginal = textNodes
      .map((n) => n.nodeValue ?? "")
      .join("")
      .trim();
    if (!combinedOriginal) return null;

    const fake = transform(combinedOriginal);
    if (fake === combinedOriginal) {
      clearRedactedMark(container);
      return combinedOriginal;
    }

    for (let i = 0; i < textNodes.length; i++) {
      const value = i === targetIndex ? fake : "";
      writtenNodeText.set(textNodes[i], value);
      textNodes[i].nodeValue = value;
    }
    blurTarget.setAttribute(REDACTED_ATTR, "1");
    return fake;
  };

  const redactIfUnsafe = (
    el: Element,
    transform: (original: string) => string,
    options?: { allowSmallCounter?: boolean; readTitle?: boolean }
  ): string | null => {
    const raw =
      (options?.readTitle ? el.getAttribute("title") : null) ??
      el.textContent ??
      "";
    if (!isSafeNonPiiText(raw, options)) {
      return replaceLeafText(el, transform);
    }
    clearRedactedMark(el);
    return null;
  };

  const clearPictureSources = (img: HTMLImageElement) => {
    const parent = img.parentElement;
    if (parent && parent.tagName === "PICTURE") {
      parent.querySelectorAll("source[srcset]").forEach((source) => {
        source.removeAttribute("srcset");
      });
    }
  };

  const obfuscateImage = (
    img: HTMLImageElement,
    kind: "avatar" | "media",
    seed?: string
  ) => {
    if (
      isEmojiImage(img) ||
      isInsideLoginQr(img) ||
      (kind === "avatar" && isBrandIconImage(img))
    ) {
      return;
    }
    const currentSrc = getImageSource(img);
    if (!currentSrc || isStaticAssetUrl(currentSrc)) return;
    if (writtenImgSrc.get(img) === currentSrc) {
      clearPictureSources(img);
      if (img.hasAttribute("srcset")) {
        img.removeAttribute("srcset");
      }
      return;
    }

    const fakeUri =
      kind === "avatar"
        ? createAvatarDataUri(seed || currentSrc)
        : createMediaPlaceholderDataUri(currentSrc);
    writtenImgSrc.set(img, fakeUri);
    clearPictureSources(img);
    img.setAttribute("src", fakeUri);
    img.removeAttribute("srcset");
    img.setAttribute(
      kind === "avatar"
        ? "data-altus-showcase-avatar"
        : "data-altus-showcase-media",
      "1"
    );
    if (img.alt) {
      img.alt = kind === "avatar" ? "Profile photo" : "Shared photo";
    }
  };

  const obfuscateChatList = () => {
    const sideRoot =
      doc.querySelector("#pane-side") ?? doc.querySelector("#side");
    if (!sideRoot) return;

    const rows = sideRoot.querySelectorAll('[role="listitem"], [role="row"]');
    rows.forEach((row, index) => {
      let fakeRowName: string | undefined;

      // 1. Chat name (primary title in the chat list item)
      const explicitTitle =
        row.querySelector('[data-testid="cell-frame-title"] span[title]') ??
        row.querySelector('[data-testid="cell-frame-title"] span[dir="auto"]') ??
        row.querySelector('span[dir="auto"][title]') ??
        row.querySelector("span[title]");

      if (explicitTitle) {
        fakeRowName =
          redactIfUnsafe(explicitTitle, obfuscateName, { readTitle: true }) ??
          undefined;
      }

      // 2. Last message preview (secondary text in the chat list item)
      const explicitSecondary =
        row.querySelector('[data-testid="last-msg-status"]') ??
        row.querySelector('[data-testid="cell-frame-secondary"] span[title]') ??
        row.querySelector('[data-testid="cell-frame-secondary"]');

      let obfuscatedPreview = false;
      if (explicitSecondary && explicitSecondary !== explicitTitle) {
        obfuscatedPreview = Boolean(
          redactIfUnsafe(explicitSecondary, obfuscateMessageText, {
            readTitle: true,
          })
        );
      }

      const isDistinctFromTitle = (el: Element) =>
        el !== explicitTitle &&
        !explicitTitle?.contains(el) &&
        !el.contains(explicitTitle as Node);

      if (!obfuscatedPreview) {
        // Fallback for WhatsApp markup without data-testid: find secondary preview spans
        for (const span of Array.from(row.querySelectorAll("span[title]")).filter(
          isDistinctFromTitle
        )) {
          if (redactIfUnsafe(span, obfuscateMessageText, { readTitle: true })) {
            obfuscatedPreview = true;
          }
        }
      }

      if (!obfuscatedPreview) {
        const dirSpans = Array.from(
          row.querySelectorAll('span[dir="ltr"], span[dir="auto"]')
        ).filter(
          (el) =>
            isDistinctFromTitle(el) &&
            !el.querySelector('span[dir="ltr"], span[dir="auto"]')
        );
        for (const span of dirSpans) {
          redactIfUnsafe(span, obfuscateMessageText, {
            allowSmallCounter: true,
          });
        }
      }

      // 3. Row profile photo
      row.querySelectorAll("img").forEach((img) => {
        obfuscateImage(img, "avatar", fakeRowName ?? `chat-row-${index}`);
      });
    });
  };

  const obfuscateConversationHeader = () => {
    const header = doc.querySelector("#main header");
    if (!header) return;

    let fakeHeaderName: string | undefined;

    const titleEl =
      header.querySelector('[data-testid="conversation-info-header-chat-title"]') ??
      header.querySelector('span[dir="auto"][title]') ??
      header.querySelector("span[title]") ??
      header.querySelector('span[dir="auto"]');

    if (titleEl) {
      fakeHeaderName =
        redactIfUnsafe(titleEl, obfuscateName, { readTitle: true }) ??
        undefined;
    }

    // Subtitle / group participant list
    header
      .querySelectorAll(
        '[data-testid="conversation-info-header-chat-subtitle"], span[title]'
      )
      .forEach((el) => {
        if (el !== titleEl) {
          redactIfUnsafe(el, obfuscateSubtitle, { readTitle: true });
        }
      });

    header.querySelectorAll("img").forEach((img) => {
      obfuscateImage(img, "avatar", fakeHeaderName ?? "active-chat-header");
    });
  };

  const obfuscateConversationMessages = () => {
    const main = doc.querySelector("#main");
    if (!main) return;

    // Sanitize data-pre-plain-text metadata attributes (contain real sender names).
    main.querySelectorAll("[data-pre-plain-text]").forEach((el) => {
      const attr = el.getAttribute("data-pre-plain-text");
      if (!attr || writtenPrePlainText.get(el) === attr) return;
      const match = /^(\[[^\]]+\]\s*)(.+?)(:\s*)$/.exec(attr);
      const nextAttr = match
        ? `${match[1]}${obfuscateName(match[2])}${match[3]}`
        : "[Showcase] ";
      writtenPrePlainText.set(el, nextAttr);
      if (nextAttr !== attr) {
        el.setAttribute("data-pre-plain-text", nextAttr);
      }
    });

    // Obfuscate message text bodies (never touch the message composer in footer).
    // Process outermost .selectable-text containers as a whole so mentions and
    // adjacent sibling spans inside a message are never partially skipped.
    // Always redact user-authored messages (including numeric PINs/OTPs/phone numbers).
    const messageBodies = main.querySelectorAll(
      ".selectable-text, [data-testid='msg-text'], .copyable-text span[dir='ltr'], .copyable-text span[dir='rtl']"
    );
    messageBodies.forEach((el) => {
      if (el.closest('footer, [contenteditable="true"], [role="textbox"]')) {
        return;
      }
      if (el.parentElement?.closest(".selectable-text")) return;
      if (
        !el.classList.contains("selectable-text") &&
        el.querySelector(".selectable-text")
      ) {
        return;
      }
      const raw = el.textContent ?? "";
      if (HAS_LETTER_OR_DIGIT_RE.test(raw)) {
        replaceLeafText(el, obfuscateMessageText);
      } else {
        clearRedactedMark(el);
      }
    });

    // Catch-all for remaining text inside #main (group authors, quoted replies,
    // system notices like "<Name> left.", message history notices, link previews).
    // Check writtenNodeText instead of excluding redacted ancestors so recycled
    // DOM nodes whose text changed are always overwritten before blurring.
    const MAIN_EXCLUDED_SELECTOR =
      'header, footer, [contenteditable="true"], [role="textbox"], [data-altus-picker="true"]';
    const walker = doc.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    const remainingContainers = new Set<Element>();
    let textNode = walker.nextNode();
    while (textNode) {
      const value = textNode.nodeValue ?? "";
      if (value.trim().length > 0 && writtenNodeText.get(textNode) !== value) {
        const parent = textNode.parentElement;
        if (parent && !parent.closest(MAIN_EXCLUDED_SELECTOR)) {
          const container =
            parent.closest('[role="row"] span[dir="auto"], span[dir="auto"], p') ??
            parent;
          if (!container.closest(MAIN_EXCLUDED_SELECTOR)) {
            remainingContainers.add(container);
          }
        }
      }
      textNode = walker.nextNode();
    }

    remainingContainers.forEach((container) => {
      redactIfUnsafe(container, obfuscateMessageText, {
        allowSmallCounter: true,
      });
    });

    // Obfuscate in-chat images (photos, stickers, link preview images)
    const msgContainers = main.querySelectorAll(
      ".message-in, .message-out, [data-id]"
    );
    msgContainers.forEach((msg) => {
      msg.querySelectorAll("img").forEach((img) => {
        const src = getImageSource(img);
        if (!src || isStaticAssetUrl(src)) return;
        if (
          isWhatsAppProfilePhotoUrl(src) ||
          Boolean(img.closest('[data-testid*="avatar"]'))
        ) {
          obfuscateImage(img, "avatar", src);
        } else if (
          isWhatsAppUserContentUrl(src) ||
          src.startsWith("data:image/")
        ) {
          obfuscateImage(img, "media");
        }
      });
    });
  };

  const obfuscateGlobalProfilePhotos = () => {
    // Catch ALL remaining profile photos anywhere on the page (including the
    // user's own avatar in the left navigation rail and info drawers).
    doc.querySelectorAll("img").forEach((img) => {
      if (img.closest('[data-altus-picker="true"]')) return;
      const src = getImageSource(img);
      if (!src || isStaticAssetUrl(src)) return;

      if (src.includes("mmg.whatsapp.net")) {
        obfuscateImage(img, "media");
      } else if (
        isWhatsAppUserContentUrl(src) ||
        Boolean(img.closest(AVATAR_CONTAINER_SELECTOR))
      ) {
        obfuscateImage(img, "avatar", src);
      }
    });

    // Catch SVG-masked avatars (<svg><image href="..." /></svg>) used in navbars/drawers.
    const XLINK_NS = "http://www.w3.org/1999/xlink";
    doc.querySelectorAll("image").forEach((el) => {
      if (isInsideLoginQr(el) || el.closest('[data-altus-picker="true"]')) {
        return;
      }
      const href =
        el.getAttribute("href") ??
        el.getAttributeNS(XLINK_NS, "href") ??
        el.getAttribute("xlink:href") ??
        "";
      if (!href || writtenSvgHref.get(el) === href || isStaticAssetUrl(href)) {
        return;
      }
      if (
        isWhatsAppUserContentUrl(href) ||
        Boolean(el.closest(AVATAR_CONTAINER_SELECTOR))
      ) {
        const fakeUri = createAvatarDataUri(href);
        writtenSvgHref.set(el, fakeUri);
        el.setAttribute("href", fakeUri);
        if (el.hasAttributeNS(XLINK_NS, "href")) {
          el.setAttributeNS(XLINK_NS, "xlink:href", fakeUri);
        }
        if (el.hasAttribute("xlink:href")) {
          el.setAttribute("xlink:href", fakeUri);
        }
        el.setAttribute("data-altus-showcase-avatar", "1");
      }
    });

    // Catch profile photos rendered via inline CSS background / background-image.
    doc
      .querySelectorAll<HTMLElement>('[style*="background"]')
      .forEach((el) => {
        if (isInsideLoginQr(el) || el.closest('[data-altus-picker="true"]')) {
          return;
        }
        const bg = el.style.backgroundImage || el.style.background;
        if (!bg || bg === "none" || writtenBgImage.get(el) === bg) return;
        const urlMatch = /url\(["']?([^"')]+)["']?\)/i.exec(bg);
        if (!urlMatch) return;
        const url = urlMatch[1];
        if (!url || isStaticAssetUrl(url)) return;
        if (
          isWhatsAppUserContentUrl(url) ||
          Boolean(el.closest(AVATAR_CONTAINER_SELECTOR))
        ) {
          const fakeUri = createAvatarDataUri(url);
          el.style.backgroundImage = `url("${fakeUri}")`;
          writtenBgImage.set(el, el.style.backgroundImage);
          el.setAttribute("data-altus-showcase-avatar", "1");
        }
      });
  };

  const runOnce = () => {
    if (isProcessing) return;
    isProcessing = true;
    try {
      injectFailSafeCss();
      obfuscateChatList();
      obfuscateConversationHeader();
      obfuscateConversationMessages();
      obfuscateGlobalProfilePhotos();
    } finally {
      isProcessing = false;
    }
  };

  const scheduleRun = () => {
    if (!active || scheduled) return;
    scheduled = true;
    const flush = () => {
      scheduled = false;
      if (active) runOnce();
    };
    if (typeof win.requestAnimationFrame === "function") {
      win.requestAnimationFrame(flush);
    } else {
      win.setTimeout(flush, 16);
    }
  };

  const start = () => {
    if (active) return;
    active = true;
    runOnce();

    if (typeof MutationObserver !== "undefined" && doc.documentElement) {
      observer = new MutationObserver((mutations) => {
        const relevant = mutations.some((mutation) => {
          if (
            mutation.type !== "attributes" ||
            mutation.attributeName !== "style"
          ) {
            return true;
          }
          const target = mutation.target as HTMLElement;
          return Boolean(target.style?.backgroundImage);
        });
        if (relevant) {
          scheduleRun();
        }
      });
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          "src",
          "srcset",
          "href",
          "xlink:href",
          "style",
          "title",
          "data-pre-plain-text",
        ],
      });
    }
  };

  const stop = () => {
    if (!active) return;
    active = false;
    observer?.disconnect();
    observer = null;
    doc.getElementById(SHOWCASE_STYLE_ID)?.remove();
    doc
      .querySelectorAll(`[${REDACTED_ATTR}]`)
      .forEach((el) => el.removeAttribute(REDACTED_ATTR));
  };

  return {
    start,
    stop,
    runOnce,
    isActive: () => active,
  };
}
