import { afterEach, describe, expect, it } from "vitest";
import { isShowcaseModeArgv } from "../src/utils/cli";
import {
  createAvatarDataUri,
  createMediaPlaceholderDataUri,
  createShowcaseMode,
  obfuscateMessageText,
  obfuscateName,
  obfuscatePhoneNumbers,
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
  it("deterministically obfuscates names to 'Person <number>' while preserving (You) suffix", () => {
    const a1 = obfuscateName("Alice Johnson");
    const a2 = obfuscateName("Alice Johnson");
    expect(a1).toBe(a2);
    expect(a1).toMatch(/^Person \d+$/);
    expect(a1).not.toContain("Alice");
    expect(a1).not.toContain("Johnson");

    const self = obfuscateName("Alice Johnson (You)");
    expect(self).toBe(`${a1} (You)`);
  });

  it("obfuscates messages, reactions, group sender prefixes and phone numbers", () => {
    const secret = "My bank PIN is 4829 and address is 42 Wallaby Way";
    const obfuscated = obfuscateMessageText(secret);
    expect(obfuscated).not.toContain("4829");
    expect(obfuscated).not.toContain("Wallaby");
    expect(obfuscateMessageText(secret)).toBe(obfuscated);

    const reaction = obfuscateMessageText('Reacted 👍 to: "secret password"');
    expect(reaction).toMatch(/^Reacted 👍 to: ".+"$/);
    expect(reaction).not.toContain("secret password");

    const groupPreview = obfuscateMessageText("Bob Smith: Can you send the contract?");
    expect(groupPreview).toContain(": ");
    expect(groupPreview).not.toContain("Bob");
    expect(groupPreview).not.toContain("contract");

    const phone = obfuscatePhoneNumbers("Call +1 415 555 9876 tonight");
    expect(phone).not.toContain("415");
    expect(phone).not.toContain("9876");
    expect(phone).toContain("+1 555-");
  });

  it("preserves benign status subtitles while obfuscating participant lists", () => {
    expect(obfuscateSubtitle("online")).toBe("online");
    expect(obfuscateSubtitle("Message yourself")).toBe("Message yourself");
    expect(obfuscateSubtitle("last seen today at 10:15")).toBe("last seen today at 10:15");

    const groupMembers = obfuscateSubtitle("Alice, Bob, You");
    expect(groupMembers).toMatch(/, You$/);
    expect(groupMembers).not.toContain("Alice");
    expect(groupMembers).not.toContain("Bob");
  });

  it("generates valid SVG data URIs for avatars and media placeholders", () => {
    const avatar = createAvatarDataUri("seed-1", "Person 8");
    expect(avatar).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(avatar)).toContain("P8");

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
      expect(document.getElementById("altus-showcase-style")).toBeInTheDocument();

      // Chat list name & header name match deterministically and hide real name
      const expectedName = obfuscateName("Alice RealName");
      const rowTitle = document.querySelector('[data-testid="cell-frame-title"] span')!;
      const headerTitle = document.querySelector('[data-testid="conversation-info-header-chat-title"]')!;
      expect(rowTitle.textContent).toBe(expectedName);
      expect(rowTitle.getAttribute("title")).toBe(expectedName);
      expect(headerTitle.textContent).toBe(expectedName);

      // Subtitle obfuscates group participants while preserving "You"
      const subtitle = document.querySelector('[data-testid="conversation-info-header-chat-subtitle"]')!;
      expect(subtitle.textContent).not.toContain("Alice");
      expect(subtitle.textContent).not.toContain("Bob");
      expect(subtitle.textContent).toContain("You");

      // Chat list preview obfuscated
      const preview = document.querySelector('[data-testid="cell-frame-secondary"] span')!;
      expect(preview.textContent).not.toContain("Secret preview");

      // Conversation message body, author and data-pre-plain-text obfuscated
      const msgText = document.querySelector(".message-in .selectable-text")!;
      expect(msgText.textContent).not.toContain("Confidential");
      const author = document.querySelector('[data-testid="author"]')!;
      expect(author.textContent).not.toContain("Bob");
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
    } finally {
      showcase.stop();
    }

    expect(document.getElementById("altus-showcase-style")).not.toBeInTheDocument();
  });
});
