const SHOWCASE_STYLE_ID = "altus-showcase-style";

const SHORT_MESSAGES = [
  "Sounds good!",
  "On my way now",
  "Got it, thanks!",
  "See you at 3",
  "Looks great to me",
  "Sure thing!",
  "Will do shortly",
  "Thanks for the update",
  "Almost ready",
  "Let's do it!",
];

const MEDIUM_MESSAGES = [
  "Just shared the updated notes — let me know what you think.",
  "Are we still meeting up later this afternoon?",
  "The new theme colors look super clean in dark mode.",
  "I checked the schedule and Friday morning works best for me.",
  "Thanks for sending that over, I will review it after lunch.",
  "Can you take a quick look at the draft before we wrap up?",
  "Everything is set up on my end, ready whenever you are.",
  "That worked on the first try, really appreciate the help!",
];

const LONG_MESSAGES = [
  "I put together a quick summary of the plan for next week so everyone can review it ahead of time and add any comments before Monday.",
  "Thanks for walking through all the details earlier. I updated the layout, double-checked the checklist, and everything looks ready to go.",
  "Let's catch up tomorrow once things settle down a bit — I have a couple of ideas we can try out that should make this much smoother.",
  "Just finished testing the latest build across a few different setups and it is running smoothly with no issues so far.",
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

const TIMESTAMP_OR_COUNTER_RE =
  /^(?:\d{1,2}:\d{2}(?:\s*[ap]m)?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d+|monday|tuesday|wednesday|thursday|friday|saturday|sunday|yesterday|today)$/i;

const PHONE_NUMBER_RE = /\+?\d[\d\s().-]{6,}\d/g;

export function hashShowcaseSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function obfuscateName(original: string): string {
  const trimmed = original.trim();
  if (!trimmed) return original;

  const youSuffixMatch = /(\s*\(You\))$/i.exec(trimmed);
  const core = youSuffixMatch
    ? trimmed.slice(0, -youSuffixMatch[1].length).trim()
    : trimmed;

  if (!core) return original;

  const hash = hashShowcaseSeed(core.toLowerCase());
  const number = (hash % 99) + 1;
  const baseName = `Person ${number}`;
  return youSuffixMatch ? `${baseName}${youSuffixMatch[1]}` : baseName;
}

export function obfuscatePhoneNumbers(text: string): string {
  return text.replace(PHONE_NUMBER_RE, (match) => {
    const hash = hashShowcaseSeed(match);
    const line = String(100 + (hash % 900)).padStart(4, "0");
    return `+1 555-${line}`;
  });
}

export function obfuscateMessageText(original: string): string {
  const trimmed = original.trim();
  if (!trimmed) return original;

  // Handle "Reacted <emoji> to: \"...\"" preview pattern without leaking message text.
  const reactionMatch = /^(Reacted\s+\S+\s+to:\s*)"?(.+?)"?$/i.exec(trimmed);
  if (reactionMatch) {
    const fakeQuoted =
      SHORT_MESSAGES[hashShowcaseSeed(reactionMatch[2]) % SHORT_MESSAGES.length];
    return `${reactionMatch[1]}"${fakeQuoted}"`;
  }

  // Handle "Sender: preview message" in group chat list previews.
  const senderPrefixMatch = /^([^:]{1,40}):\s+(.+)$/.exec(trimmed);
  if (
    senderPrefixMatch &&
    !/^https?$/i.test(senderPrefixMatch[1].trim()) &&
    !SAFE_UI_STATUSES.has(senderPrefixMatch[1].trim().toLowerCase())
  ) {
    const fakeSender = obfuscateName(senderPrefixMatch[1]);
    const fakeBody = obfuscateMessageText(senderPrefixMatch[2]);
    return `${fakeSender}: ${fakeBody}`;
  }

  const hash = hashShowcaseSeed(trimmed);
  if (trimmed.length <= 28) {
    return SHORT_MESSAGES[hash % SHORT_MESSAGES.length];
  }
  if (trimmed.length <= 90) {
    return MEDIUM_MESSAGES[hash % MEDIUM_MESSAGES.length];
  }
  return LONG_MESSAGES[hash % LONG_MESSAGES.length];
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

  // Group chat participant list ("Alice, Bob, Charlie, You")
  if (trimmed.includes(",")) {
    return trimmed
      .split(",")
      .map((part) => {
        const clean = part.trim();
        if (!clean) return clean;
        if (clean.toLowerCase() === "you") return clean;
        return obfuscateName(clean);
      })
      .join(", ");
  }

  if (PHONE_NUMBER_RE.test(trimmed)) {
    PHONE_NUMBER_RE.lastIndex = 0;
    return obfuscatePhoneNumbers(trimmed);
  }

  return obfuscateName(trimmed);
}

function getInitials(name: string): string {
  const clean = name.replace(/\s*\(You\)$/i, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function createAvatarDataUri(seed: string, displayName?: string): string {
  const hash = hashShowcaseSeed(seed || "avatar");
  const bg = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const initials = displayName ? getInitials(displayName) : "";

  const inner = initials
    ? `<text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="36" font-weight="600">${initials}</text>`
    : `<circle cx="48" cy="36" r="14" fill="rgba(255,255,255,0.88)"/><path d="M22 82c4-15 15-23 26-23s22 8 26 23" fill="rgba(255,255,255,0.88)"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="${bg}"/>${inner}</svg>`;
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

function isInsideLoginQr(el: Element): boolean {
  return Boolean(
    el.closest('[data-ref], [data-testid="qrcode"], .landing-wrapper')
  );
}

function isSafeNonPiiText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (TIMESTAMP_OR_COUNTER_RE.test(trimmed)) return true;
  if (SAFE_UI_STATUSES.has(trimmed.toLowerCase())) return true;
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
  const writtenImgSrc = new WeakMap<HTMLImageElement, string>();

  const injectFailSafeCss = () => {
    if (doc.getElementById(SHOWCASE_STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = SHOWCASE_STYLE_ID;
    style.textContent = `
      img[src*="pps.whatsapp.net"]:not([data-altus-showcase-avatar="1"]),
      img[src*="mmg.whatsapp.net"]:not([data-altus-showcase-media="1"]) {
        visibility: hidden !important;
      }
      #main video {
        filter: blur(20px) !important;
      }
    `;
    (doc.head ?? doc.documentElement).appendChild(style);
  };

  const replaceLeafText = (
    container: Element,
    transform: (original: string) => string
  ): string | null => {
    if (isInsideLoginQr(container)) return null;
    if (container.closest('[data-altus-picker="true"]')) return null;

    // Update title attribute if present and not already written by us.
    const titleAttr = container.getAttribute("title");
    if (titleAttr && writtenTitleAttr.get(container) !== titleAttr) {
      const fakeTitle = transform(titleAttr);
      writtenTitleAttr.set(container, fakeTitle);
      container.setAttribute("title", fakeTitle);
    }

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

    // If all text nodes still hold our exact obfuscated strings, skip.
    const allUnchanged = textNodes.every(
      (textNode) => writtenNodeText.get(textNode) === textNode.nodeValue
    );
    if (allUnchanged) {
      return textNodes.map((n) => n.nodeValue ?? "").join(" ").trim();
    }

    // Combine non-empty text across nodes so multi-span text is hashed coherently.
    const combinedOriginal = textNodes
      .map((n) => n.nodeValue ?? "")
      .join("")
      .trim();
    if (!combinedOriginal) return null;

    const fake = transform(combinedOriginal);
    writtenNodeText.set(textNodes[0], fake);
    textNodes[0].nodeValue = fake;
    for (let i = 1; i < textNodes.length; i++) {
      writtenNodeText.set(textNodes[i], "");
      textNodes[i].nodeValue = "";
    }
    return fake;
  };

  const obfuscateAvatarImage = (
    img: HTMLImageElement,
    seed: string,
    displayName?: string
  ) => {
    if (isEmojiImage(img) || isInsideLoginQr(img)) return;
    const currentSrc = img.getAttribute("src") ?? "";
    if (!currentSrc) return;
    if (writtenImgSrc.get(img) === currentSrc) return;

    const fakeUri = createAvatarDataUri(seed || currentSrc, displayName);
    writtenImgSrc.set(img, fakeUri);
    img.setAttribute("src", fakeUri);
    img.removeAttribute("srcset");
    img.setAttribute("data-altus-showcase-avatar", "1");
    if (img.alt) {
      img.alt = displayName ?? "Profile photo";
    }
  };

  const obfuscateMediaImage = (img: HTMLImageElement) => {
    if (isEmojiImage(img) || isInsideLoginQr(img)) return;
    const currentSrc = img.getAttribute("src") ?? "";
    if (!currentSrc) return;
    if (writtenImgSrc.get(img) === currentSrc) return;

    const fakeUri = createMediaPlaceholderDataUri(currentSrc);
    writtenImgSrc.set(img, fakeUri);
    img.setAttribute("src", fakeUri);
    img.removeAttribute("srcset");
    img.setAttribute("data-altus-showcase-media", "1");
    if (img.alt) {
      img.alt = "Shared photo";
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
        const raw =
          explicitTitle.getAttribute("title") ?? explicitTitle.textContent ?? "";
        if (!isSafeNonPiiText(raw)) {
          fakeRowName =
            replaceLeafText(explicitTitle, obfuscateName) ?? undefined;
        }
      }

      // 2. Last message preview (secondary text in the chat list item)
      const explicitSecondary =
        row.querySelector('[data-testid="last-msg-status"]') ??
        row.querySelector('[data-testid="cell-frame-secondary"] span[title]') ??
        row.querySelector('[data-testid="cell-frame-secondary"]');

      let obfuscatedPreview = false;
      if (explicitSecondary && explicitSecondary !== explicitTitle) {
        const raw =
          explicitSecondary.getAttribute("title") ??
          explicitSecondary.textContent ??
          "";
        if (!isSafeNonPiiText(raw)) {
          replaceLeafText(explicitSecondary, obfuscateMessageText);
          obfuscatedPreview = true;
        }
      }

      if (!obfuscatedPreview) {
        // Fallback for WhatsApp markup without data-testid: find secondary preview spans
        const titledSpans = Array.from(row.querySelectorAll("span[title]")).filter(
          (el) =>
            el !== explicitTitle &&
            !explicitTitle?.contains(el) &&
            !el.contains(explicitTitle as Node)
        );
        for (const span of titledSpans) {
          const raw = span.getAttribute("title") ?? span.textContent ?? "";
          if (!isSafeNonPiiText(raw)) {
            replaceLeafText(span, obfuscateMessageText);
            obfuscatedPreview = true;
          }
        }
      }

      if (!obfuscatedPreview) {
        const dirSpans = Array.from(
          row.querySelectorAll('span[dir="ltr"], span[dir="auto"]')
        ).filter(
          (el) =>
            el !== explicitTitle &&
            !explicitTitle?.contains(el) &&
            !el.contains(explicitTitle as Node) &&
            !el.querySelector('span[dir="ltr"], span[dir="auto"]')
        );
        for (const span of dirSpans) {
          const raw = span.textContent ?? "";
          if (!isSafeNonPiiText(raw)) {
            replaceLeafText(span, obfuscateMessageText);
          }
        }
      }

      // 3. Row profile photo
      const avatars = row.querySelectorAll("img");
      avatars.forEach((img) => {
        obfuscateAvatarImage(
          img,
          fakeRowName ?? `chat-row-${index}`,
          fakeRowName
        );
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
      const raw = titleEl.getAttribute("title") ?? titleEl.textContent ?? "";
      if (!isSafeNonPiiText(raw)) {
        fakeHeaderName = replaceLeafText(titleEl, obfuscateName) ?? undefined;
      }
    }

    // Subtitle / group participant list
    const subtitleCandidates = header.querySelectorAll(
      '[data-testid="conversation-info-header-chat-subtitle"], span[title]'
    );
    subtitleCandidates.forEach((el) => {
      if (el === titleEl) return;
      const raw = el.getAttribute("title") ?? el.textContent ?? "";
      if (!isSafeNonPiiText(raw)) {
        replaceLeafText(el, obfuscateSubtitle);
      }
    });

    header.querySelectorAll("img").forEach((img) => {
      obfuscateAvatarImage(
        img,
        fakeHeaderName ?? "active-chat-header",
        fakeHeaderName
      );
    });
  };

  const obfuscateConversationMessages = () => {
    const main = doc.querySelector("#main");
    if (!main) return;

    // Sanitize data-pre-plain-text metadata attributes (contain real sender names).
    main.querySelectorAll("[data-pre-plain-text]").forEach((el) => {
      const attr = el.getAttribute("data-pre-plain-text");
      if (!attr || attr.includes("[Showcase]")) return;
      const match = /^(\[[^\]]+\]\s*)(.+?)(:\s*)$/.exec(attr);
      if (match) {
        el.setAttribute(
          "data-pre-plain-text",
          `${match[1]}${obfuscateName(match[2])}${match[3]}`
        );
      } else {
        el.setAttribute("data-pre-plain-text", "[Showcase] ");
      }
    });

    // Obfuscate message text bodies (never touch the message composer in footer)
    const messageBodies = main.querySelectorAll(
      ".selectable-text, [data-testid='msg-text'], .copyable-text span[dir='ltr'], .copyable-text span[dir='rtl']"
    );
    messageBodies.forEach((el) => {
      if (el.closest('footer, [contenteditable="true"], [role="textbox"]')) {
        return;
      }
      // Skip elements that contain nested selectable-text children to avoid double-processing.
      if (el.querySelector(".selectable-text")) return;
      const raw = el.textContent ?? "";
      if (!isSafeNonPiiText(raw)) {
        replaceLeafText(el, obfuscateMessageText);
      }
    });

    // Obfuscate group sender names and quoted message authors/bodies
    const authorElements = main.querySelectorAll(
      '[data-testid="author"], [data-testid="quoted-message"] span[dir="auto"]'
    );
    authorElements.forEach((el) => {
      if (el.closest(".selectable-text")) return;
      const raw = el.textContent ?? "";
      if (!isSafeNonPiiText(raw)) {
        replaceLeafText(el, obfuscateName);
      }
    });

    // Obfuscate in-chat images (photos, stickers, link preview images)
    const msgContainers = main.querySelectorAll(
      ".message-in, .message-out, [data-id]"
    );
    msgContainers.forEach((msg) => {
      msg.querySelectorAll("img").forEach((img) => {
        const src = img.getAttribute("src") ?? "";
        if (src.includes("pps.whatsapp.net")) {
          obfuscateAvatarImage(img, src);
        } else if (
          src.startsWith("blob:") ||
          src.includes("mmg.whatsapp.net") ||
          (src.startsWith("data:image/") && !src.startsWith("data:image/svg+xml"))
        ) {
          obfuscateMediaImage(img);
        }
      });
    });
  };

  const obfuscateGlobalProfilePhotos = () => {
    // Catch ALL remaining profile photos anywhere on the page (including the
    // user's own avatar in the left navigation rail and info drawers).
    doc.querySelectorAll("img").forEach((img) => {
      if (isEmojiImage(img) || isInsideLoginQr(img)) return;
      const src = img.getAttribute("src") ?? "";
      if (!src || writtenImgSrc.get(img) === src) return;

      if (src.includes("pps.whatsapp.net")) {
        obfuscateAvatarImage(img, src);
      } else if (src.includes("mmg.whatsapp.net")) {
        obfuscateMediaImage(img);
      } else if (
        img.closest("header, nav, [data-testid*='avatar'], [data-testid*='drawer']") &&
        (src.startsWith("blob:") ||
          (src.startsWith("data:image/") && !src.startsWith("data:image/svg+xml")))
      ) {
        obfuscateAvatarImage(img, src);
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
      observer = new MutationObserver(() => {
        scheduleRun();
      });
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["src", "title", "data-pre-plain-text"],
      });
    }
  };

  const stop = () => {
    if (!active) return;
    active = false;
    observer?.disconnect();
    observer = null;
    doc.getElementById(SHOWCASE_STYLE_ID)?.remove();
  };

  return {
    start,
    stop,
    runOnce,
    isActive: () => active,
  };
}
