import { afterEach, describe, expect, it, vi } from "vitest";
import { isShowcaseModeArgv } from "../src/utils/cli";
import {
  createAvatarDataUri,
  createMediaPlaceholderDataUri,
  createShowcaseMode,
  obfuscateMessageText,
  obfuscateName,
  obfuscateSubtitle,
} from "../src/utils/webview/showcaseMode";

describe("showcase mode CLI flag parsing", () => {
  it("recognizes --showcase and --showcase-mode flags", () => {
    expect(isShowcaseModeArgv(["Altus"])).toBe(false);
    expect(isShowcaseModeArgv(["Altus", "--showcase"])).toBe(true);
    expect(isShowcaseModeArgv(["Altus", "--showcase-mode"])).toBe(true);
    expect(isShowcaseModeArgv(["Altus", "--user-data-dir=/tmp/x", "--showcase"])).toBe(true);
  });
});

describe("showcase mode text and image obfuscators", () => {
  it("deterministically obfuscates names to neutral two-word dummy text", () => {
    const a1 = obfuscateName("Alice Johnson");
    const a2 = obfuscateName("Alice Johnson");
    expect(a1).toBe(a2);
    expect(a1.split(" ")).toHaveLength(2);
    expect(a1).not.toContain("Alice");
    expect(a1).not.toContain("Johnson");

    // Different-length real names map to the same 2-word shape so length does not leak
    expect(obfuscateName("Al").split(" ")).toHaveLength(2);
    expect(obfuscateName("Christopher Montgomery").split(" ")).toHaveLength(2);
  });

  it("obfuscates messages into coarse length buckets without leaking reactions or senders", () => {
    const secret = "My bank PIN is 4829 and address is 42 Wallaby Way";
    const obfuscated = obfuscateMessageText(secret);
    expect(obfuscated).not.toContain("4829");
    expect(obfuscated).not.toContain("Wallaby");
    expect(obfuscateMessageText(secret)).toBe(obfuscated);
    expect(obfuscated.split(" ")).toHaveLength(9);

    const shortMsg = obfuscateMessageText("ok");
    expect(shortMsg.split(" ")).toHaveLength(3);

    const longMsg = obfuscateMessageText("x".repeat(140));
    expect(longMsg.split(" ")).toHaveLength(18);

    const reaction = obfuscateMessageText('Reacted 👍 to: "secret password"');
    expect(reaction).not.toContain("secret password");
    expect(reaction).not.toContain("Reacted");

    const groupPreview = obfuscateMessageText("Bob Smith: Can you send the contract?");
    expect(groupPreview).not.toContain("Bob");
    expect(groupPreview).not.toContain("contract");
  });

  it("preserves benign status subtitles while obfuscating participant lists and phone numbers", () => {
    expect(obfuscateSubtitle("online")).toBe("online");
    expect(obfuscateSubtitle("Message yourself")).toBe("Message yourself");
    expect(obfuscateSubtitle("last seen today at 10:15")).toBe("last seen today at 10:15");

    const groupMembers = obfuscateSubtitle("Alice, Bob, You");
    expect(groupMembers.split(" ")).toHaveLength(4);
    expect(groupMembers).not.toContain("Alice");
    expect(groupMembers).not.toContain("Bob");

    const phone = obfuscateSubtitle("+1 415 555 9876");
    expect(phone).not.toContain("415");
    expect(phone).not.toContain("9876");
  });

  it("generates valid SVG data URIs for silhouette avatars and media placeholders", () => {
    const avatar = createAvatarDataUri("seed-1");
    expect(avatar).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(avatar)).toContain("<circle");

    const media = createMediaPlaceholderDataUri("photo-1");
    expect(media).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });
});

describe("createShowcaseMode DOM obfuscation", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  it("obfuscates chat list, chat header, messages, avatars and media while leaving emojis, composer and QR untouched", () => {
    document.body.innerHTML = `
      <div id="app">
        <nav>
          <img id="own-avatar" src="https://pps.whatsapp.net/v/own-photo.jpg" alt="My Photo" />
        </nav>
        <div id="pane-side">
          <div role="listitem">
            <img id="row-avatar" src="https://pps.whatsapp.net/v/alice.jpg" alt="Alice" />
            <div data-testid="cell-frame-title">
              <span title="Alice RealName" dir="auto">Alice RealName</span>
            </div>
            <div data-testid="cell-frame-secondary">
              <span title="Secret preview text" dir="ltr">Secret preview text</span>
            </div>
            <span>1:53 am</span>
          </div>
        </div>
        <div id="main">
          <header>
            <img id="header-avatar" src="https://pps.whatsapp.net/v/alice.jpg" alt="Alice" />
            <span data-testid="conversation-info-header-chat-title" title="Alice RealName">Alice RealName</span>
            <span data-testid="conversation-info-header-chat-subtitle" title="Alice RealName, Bob RealName, You">Alice RealName, Bob RealName, You</span>
          </header>
          <div class="message-in">
            <span data-testid="author">Bob RealName</span>
            <div class="copyable-text" data-pre-plain-text="[1:52 am, 12/8/2026] Bob RealName: ">
              <span class="selectable-text">Confidential project launch details</span>
              <img id="emoji-img" class="emoji" data-plain-text="🔥" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
            </div>
            <img id="msg-photo" src="https://mmg.whatsapp.net/v/personal-photo.jpg" alt="Vacation" />
          </div>
          <footer>
            <div contenteditable="true" role="textbox">
              <span class="selectable-text">Draft untouched</span>
            </div>
          </footer>
        </div>
        <div data-ref="qr-login">
          <canvas id="qr-canvas" aria-label="Scan this QR code"></canvas>
        </div>
      </div>
    `;

    const showcase = createShowcaseMode(document, window);
    showcase.start();

    try {
      const styleEl = document.getElementById("altus-showcase-style");
      expect(styleEl).toBeInTheDocument();
      expect(styleEl?.textContent).toContain("data-altus-showcase-redacted");
      expect(styleEl?.textContent).toContain("blur(");

      // Chat list name & header name match deterministically, hide real name, and are marked blurred
      const expectedName = obfuscateName("Alice RealName");
      const rowTitle = document.querySelector('[data-testid="cell-frame-title"] span')!;
      const headerTitle = document.querySelector('[data-testid="conversation-info-header-chat-title"]')!;
      expect(rowTitle.textContent).toBe(expectedName);
      expect(rowTitle.getAttribute("title")).toBe(expectedName);
      expect(rowTitle.getAttribute("data-altus-showcase-redacted")).toBe("1");
      expect(headerTitle.textContent).toBe(expectedName);
      expect(headerTitle.getAttribute("data-altus-showcase-redacted")).toBe("1");

      // Subtitle obfuscates group participants and marks it blurred
      const subtitle = document.querySelector('[data-testid="conversation-info-header-chat-subtitle"]')!;
      expect(subtitle.textContent).not.toContain("Alice");
      expect(subtitle.textContent).not.toContain("Bob");
      expect(subtitle.getAttribute("data-altus-showcase-redacted")).toBe("1");

      // Chat list preview obfuscated and blurred
      const preview = document.querySelector('[data-testid="cell-frame-secondary"] span')!;
      expect(preview.textContent).not.toContain("Secret preview");
      expect(preview.getAttribute("data-altus-showcase-redacted")).toBe("1");

      // Conversation message body, author and data-pre-plain-text obfuscated and blurred
      const msgText = document.querySelector(".message-in .selectable-text")!;
      expect(msgText.textContent).not.toContain("Confidential");
      expect(msgText.getAttribute("data-altus-showcase-redacted")).toBe("1");
      const author = document.querySelector('[data-testid="author"]')!;
      expect(author.textContent).not.toContain("Bob");
      expect(author.getAttribute("data-altus-showcase-redacted")).toBe("1");
      const prePlain = document.querySelector(".copyable-text")!.getAttribute("data-pre-plain-text")!;
      expect(prePlain).not.toContain("Bob RealName");

      // Profile photos (own avatar, sidebar avatar, header avatar) replaced with SVG avatars
      for (const id of ["own-avatar", "row-avatar", "header-avatar"]) {
        const img = document.getElementById(id) as HTMLImageElement;
        expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
        expect(img.getAttribute("data-altus-showcase-avatar")).toBe("1");
      }

      // In-chat photo replaced with media placeholder
      const msgPhoto = document.getElementById("msg-photo") as HTMLImageElement;
      expect(msgPhoto.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
      expect(msgPhoto.getAttribute("data-altus-showcase-media")).toBe("1");

      // Emojis, composer draft and QR login canvas remain untouched
      const emoji = document.getElementById("emoji-img") as HTMLImageElement;
      expect(emoji.getAttribute("src")).toMatch(/^data:image\/gif/);
      expect(document.querySelector('footer [contenteditable="true"]')?.textContent?.trim()).toBe("Draft untouched");
      expect(document.getElementById("qr-canvas")).toBeInTheDocument();

      // Running again is idempotent (does not double-hash already obfuscated names)
      showcase.runOnce();
      expect(rowTitle.textContent).toBe(expectedName);

      // Updating a virtualized row with new real PII gets re-obfuscated
      rowTitle.textContent = "Charlie Secret";
      rowTitle.setAttribute("title", "Charlie Secret");
      showcase.runOnce();
      expect(rowTitle.textContent).toBe(obfuscateName("Charlie Secret"));
      expect(rowTitle.textContent).not.toContain("Charlie");

      // Reusing a redacted subtitle for a benign status clears the blur marker
      subtitle.textContent = "online";
      subtitle.setAttribute("title", "online");
      showcase.runOnce();
      expect(subtitle.textContent).toBe("online");
      expect(subtitle.getAttribute("data-altus-showcase-redacted")).toBeNull();
    } finally {
      showcase.stop();
    }

    expect(document.getElementById("altus-showcase-style")).not.toBeInTheDocument();
    expect(document.querySelector("[data-altus-showcase-redacted]")).toBeNull();
  });

  it("obfuscates navbar profile photos across WhatsApp CDN hosts, blob/data URLs, SVG <image>, and background-image while preserving static UI icons", () => {
    document.body.innerHTML = `
      <div id="app">
        <header>
          <button aria-label="Meta AI">
            <img id="meta-ai-icon" src="https://static.whatsapp.net/rsrc.php/v3/meta-ai.png" alt="Meta AI" />
          </button>
          <button aria-label="Profile">
            <img id="cdn-navbar-avatar" src="https://media-bom2-1.cdn.whatsapp.net/v/t61.24694-24/123456_n.jpg?ccb=11-4" alt="" />
          </button>
        </header>
        <div class="plain-navbar">
          <img id="blob-navbar-avatar" src="blob:https://web.whatsapp.com/a1b2c3d4-0000-4000-8000-000000000000" alt="" />
          <button aria-label="Profile">
            <img id="data-navbar-avatar" src="data:image/jpeg;base64,/9j/4AAQSkZJRg==" alt="" />
          </button>
          <svg>
            <image id="svg-navbar-avatar" href="https://media-bom2-1.cdn.whatsapp.net/v/t61.24694-24/svg-avatar.jpg" />
          </svg>
          <div id="bg-navbar-avatar" style="background-image: url('https://media.fdel1-2.fna.whatsapp.net/v/t61.24694-24/bg-avatar.jpg')"></div>
        </div>
        <div id="main">
          <div class="message-in">
            <img id="group-sender-avatar" src="https://media-bom2-1.cdn.whatsapp.net/v/t61.24694-24/sender.jpg" alt="" />
          </div>
        </div>
        <img id="static-asset" src="https://web.whatsapp.com/img/bg-chat-tile-dark.png" alt="" />
      </div>
    `;

    const showcase = createShowcaseMode(document, window);
    showcase.start();

    try {
      for (const id of [
        "cdn-navbar-avatar",
        "blob-navbar-avatar",
        "data-navbar-avatar",
        "group-sender-avatar",
      ]) {
        const img = document.getElementById(id) as HTMLImageElement;
        expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
        expect(img.getAttribute("data-altus-showcase-avatar")).toBe("1");
      }

      const svgAvatar = document.getElementById("svg-navbar-avatar")!;
      expect(svgAvatar.getAttribute("href")).toMatch(/^data:image\/svg\+xml/);
      expect(svgAvatar.getAttribute("data-altus-showcase-avatar")).toBe("1");

      const bgAvatar = document.getElementById("bg-navbar-avatar") as HTMLElement;
      expect(bgAvatar.style.backgroundImage).toContain("data:image/svg+xml");
      expect(bgAvatar.getAttribute("data-altus-showcase-avatar")).toBe("1");

      // Static UI icons and assets remain untouched
      const metaAi = document.getElementById("meta-ai-icon") as HTMLImageElement;
      expect(metaAi.getAttribute("src")).toBe(
        "https://static.whatsapp.net/rsrc.php/v3/meta-ai.png"
      );
      const staticAsset = document.getElementById("static-asset") as HTMLImageElement;
      expect(staticAsset.getAttribute("src")).toBe(
        "https://web.whatsapp.com/img/bg-chat-tile-dark.png"
      );
    } finally {
      showcase.stop();
    }
  });

  it("obfuscates messages with nested mentions/sibling spans and group system notices while keeping dates, timestamps, and emojis intact", () => {
    document.body.innerHTML = `
      <div id="app">
        <div id="main">
          <div class="message-out">
            <div class="copyable-text">
              <span id="mention-msg" class="selectable-text" dir="ltr">
                <span class="matched-mention"><span class="selectable-text">@SecretPerson</span></span>
                <span id="trailing-text"> meeting at 5:30 near the station</span>
              </span>
            </div>
            <span id="msg-time">4:22 pm</span>
          </div>
          <div role="row">
            <span id="date-divider" dir="auto">Sunday</span>
          </div>
          <div role="row">
            <span id="numeric-date" dir="auto">12/11/2026</span>
          </div>
          <div role="row">
            <span id="left-notice" dir="auto">Alice RealName left.</span>
          </div>
          <div role="row">
            <span id="history-notice" dir="auto">
              <span>Alice RealName</span> sent <span>Bob RealName</span> message history that starts on 7 Nov 2026. <a href="#">Learn more</a>
            </span>
          </div>
          <div id="reaction-pill"><span>👍</span></div>
        </div>
      </div>
    `;

    const showcase = createShowcaseMode(document, window);
    showcase.start();

    try {
      const mentionMsg = document.getElementById("mention-msg")!;
      expect(mentionMsg.textContent).not.toContain("SecretPerson");
      expect(mentionMsg.textContent).not.toContain("5:30");
      expect(mentionMsg.textContent).not.toContain("station");
      expect(mentionMsg.querySelector("[data-altus-showcase-redacted='1']")).not.toBeNull();

      const leftNotice = document.getElementById("left-notice")!;
      expect(leftNotice.textContent).not.toContain("Alice");
      expect(leftNotice.textContent).not.toContain("RealName");
      expect(leftNotice.getAttribute("data-altus-showcase-redacted")).toBe("1");

      const historyNotice = document.getElementById("history-notice")!;
      expect(historyNotice.textContent).not.toContain("Alice");
      expect(historyNotice.textContent).not.toContain("Bob");
      expect(historyNotice.querySelector("[data-altus-showcase-redacted='1']") ?? historyNotice.getAttribute("data-altus-showcase-redacted")).toBeTruthy();

      // Safe UI elements stay crisp and unredacted
      expect(document.getElementById("msg-time")!.textContent).toBe("4:22 pm");
      expect(document.getElementById("msg-time")!.getAttribute("data-altus-showcase-redacted")).toBeNull();
      expect(document.getElementById("date-divider")!.textContent).toBe("Sunday");
      expect(document.getElementById("date-divider")!.getAttribute("data-altus-showcase-redacted")).toBeNull();
      expect(document.getElementById("numeric-date")!.textContent).toBe("12/11/2026");
      expect(document.getElementById("reaction-pill")!.textContent).toBe("👍");
      expect(document.getElementById("reaction-pill")!.querySelector("[data-altus-showcase-redacted='1']")).toBeNull();
    } finally {
      showcase.stop();
    }
  });

  it("redacts numeric PII in messages and chat rows, reused system notices, nested titles, and restored srcset/picture sources", () => {
    document.body.innerHTML = `
      <div id="app">
        <div id="pane-side">
          <div role="listitem">
            <picture>
              <source id="pic-source" srcset="https://media-bom2-1.cdn.whatsapp.net/v/t61.24694-24/pic-real.jpg" />
              <img id="pic-fallback" src="https://web.whatsapp.com/img/default-avatar.png" alt="Contact" />
            </picture>
            <div data-testid="cell-frame-title">
              <span id="numeric-title" title="919876543210" dir="auto">919876543210</span>
            </div>
            <div data-testid="cell-frame-secondary">
              <span id="numeric-preview" title="482910" dir="ltr">482910</span>
            </div>
            <span id="unread-badge" dir="auto">12</span>
          </div>
        </div>
        <div id="main">
          <div class="message-in">
            <div class="copyable-text">
              <span id="numeric-msg" class="selectable-text" dir="ltr">919876543210</span>
            </div>
          </div>
          <div class="message-out">
            <div class="copyable-text">
              <span id="link-msg" class="selectable-text" dir="ltr">
                <a id="nested-link" href="https://example.test" title="Private house address">Click here</a>
              </span>
            </div>
          </div>
          <div role="row">
            <span id="reused-notice" dir="auto">Alice RealName left.</span>
          </div>
        </div>
      </div>
    `;

    const showcase = createShowcaseMode(document, window);
    showcase.start();

    try {
      // 1. Numeric PII in message bodies, titles, and previews is redacted; unread badge stays crisp
      for (const [id, secret] of [
        ["numeric-msg", "919876543210"],
        ["numeric-title", "919876543210"],
        ["numeric-preview", "482910"],
      ]) {
        const el = document.getElementById(id)!;
        expect(el.textContent).not.toContain(secret);
        expect(el.getAttribute("data-altus-showcase-redacted")).toBe("1");
      }
      expect(document.getElementById("unread-badge")!.textContent).toBe("12");
      expect(document.getElementById("unread-badge")!.getAttribute("data-altus-showcase-redacted")).toBeNull();

      // 2. Reused system notice gets overwritten before blurring
      const reusedNotice = document.getElementById("reused-notice")!;
      expect(reusedNotice.textContent).not.toContain("Alice");
      reusedNotice.textContent = "Bob NewSecret left.";
      showcase.runOnce();
      expect(reusedNotice.textContent).not.toContain("Bob");
      expect(reusedNotice.textContent).not.toContain("NewSecret");
      expect(reusedNotice.getAttribute("data-altus-showcase-redacted")).toBe("1");

      // 3. Nested title attributes and attribute-only updates are sanitized
      const nestedLink = document.getElementById("nested-link")!;
      expect(nestedLink.getAttribute("title")).not.toContain("Private house address");
      nestedLink.setAttribute("title", "Updated secret address");
      showcase.runOnce();
      expect(nestedLink.getAttribute("title")).not.toContain("Updated secret address");

      // 4. <picture><source srcset> with static fallback img.src is obfuscated,
      // and restored srcset/source attributes are stripped even when img.src matches placeholder
      const picImg = document.getElementById("pic-fallback") as HTMLImageElement;
      const picSource = document.getElementById("pic-source")!;
      expect(picImg.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
      expect(picSource.hasAttribute("srcset")).toBe(false);

      picImg.setAttribute("srcset", "https://media-bom2-1.cdn.whatsapp.net/v/t61.24694-24/restored.jpg 2x");
      picSource.setAttribute("srcset", "https://media-bom2-1.cdn.whatsapp.net/v/t61.24694-24/restored-source.jpg");
      showcase.runOnce();
      expect(picImg.hasAttribute("srcset")).toBe(false);
      expect(picSource.hasAttribute("srcset")).toBe(false);
    } finally {
      showcase.stop();
    }

    // After stop(), the reused notice still contains dummy text, not "Bob NewSecret"
    expect(document.getElementById("reused-notice")!.textContent).not.toContain("Bob");
  });

  it("settles without looping when data-pre-plain-text attributes are observed", async () => {
    document.body.innerHTML = `
      <div id="app">
        <div id="main">
          <div class="message-in">
            <div id="meta-el" class="copyable-text" data-pre-plain-text="[1:52 am, 12/8/2026] Bob RealName: ">
              <span class="selectable-text">Hello secret</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const rafSpy = vi.spyOn(window, "requestAnimationFrame");
    const showcase = createShowcaseMode(document, window);
    showcase.start();

    try {
      const metaEl = document.getElementById("meta-el")!;
      const initialSanitized = metaEl.getAttribute("data-pre-plain-text")!;
      expect(initialSanitized).not.toContain("Bob RealName");

      // Trigger one external attribute update and verify observer settles cleanly
      rafSpy.mockClear();
      metaEl.setAttribute("data-pre-plain-text", "[1:55 am, 12/8/2026] Alice Secret: ");
      await new Promise((resolve) => setTimeout(resolve, 120));

      const afterUpdate = metaEl.getAttribute("data-pre-plain-text")!;
      expect(afterUpdate).not.toContain("Alice Secret");
      // Should schedule at most 2 frames (one for the external change, one after our own write) and then stop
      expect(rafSpy.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      showcase.stop();
      rafSpy.mockRestore();
    }
  });
});

describe("whatsapp preload notification showcase synchronization", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("electron");
  });

  it("updates page-world Notification redaction when set-showcase-mode IPC toggles at runtime", async () => {
    const ipcListeners = new Map<string, (...args: unknown[]) => void>();
    const executedScripts: string[] = [];

    vi.doMock("electron", () => ({
      ipcRenderer: {
        sendSync: vi.fn(() => false),
        on: vi.fn((channel: string, listener: (...args: unknown[]) => void) => {
          ipcListeners.set(channel, listener);
        }),
        send: vi.fn(),
      },
      webFrame: {
        executeJavaScript: vi.fn(async (code: string) => {
          executedScripts.push(code);
          // Execute the injected script against window to verify runtime Notification behavior
          new Function(code)();
        }),
      },
    }));

    const nativeCalls: Array<{ title: string; options?: NotificationOptions }> = [];
    const OriginalNotification = window.Notification;
    class FakeNativeNotification extends EventTarget {
      constructor(title: string, options?: NotificationOptions) {
        super();
        nativeCalls.push({ title, options });
      }
    }
    Object.defineProperty(window, "Notification", {
      configurable: true,
      writable: true,
      value: FakeNativeNotification,
    });

    try {
      vi.resetModules();
      await import("../src/whatsapp.preload");

      // Before enabling showcase mode, notifications pass through unchanged
      new window.Notification("Alice RealName", {
        body: "Secret message",
        icon: "https://pps.whatsapp.net/alice.jpg",
      });
      expect(nativeCalls.at(-1)).toEqual({
        title: "Alice RealName",
        options: {
          body: "Secret message",
          icon: "https://pps.whatsapp.net/alice.jpg",
        },
      });

      // Enable showcase mode via IPC (second-instance flow)
      const listener = ipcListeners.get("set-showcase-mode");
      expect(listener).toBeDefined();
      listener?.({}, true);

      new window.Notification("Alice RealName", {
        body: "Secret message",
        icon: "https://pps.whatsapp.net/alice.jpg",
      });
      expect(nativeCalls.at(-1)).toEqual({
        title: "New Message",
        options: {
          body: "You have a new message",
          icon: undefined,
        },
      });
    } finally {
      ipcListeners.get("set-showcase-mode")?.({}, false);
      Object.defineProperty(window, "Notification", {
        configurable: true,
        writable: true,
        value: OriginalNotification,
      });
    }
  });
});
