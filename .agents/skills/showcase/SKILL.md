---
name: showcase
description: >-
  Launch Altus in showcase mode (with WhatsApp PII obfuscated) to take
  screenshots or record demos of the app safely. Use whenever capturing
  screenshots, videos, or UI demos of Altus.
---

# Showcase Mode (Screenshots & Recordings)

Use this skill whenever you need to screenshot, record, or visually demonstrate
Altus with WhatsApp Web loaded.

## Non-Negotiable Safety Rules

1. **NEVER send, edit, or delete messages** in WhatsApp.
   - Do **not** type into and submit the message composer, click Send, press
     Enter in a chat input, edit an existing message, delete a message, react to
     a message, forward messages, archive/delete chats, or mutate any WhatsApp
     account/chat state.
   - Treat the logged-in WhatsApp session as strictly **read-only**.
2. **ALWAYS launch Altus with `--showcase`** (or `--showcase-mode`) before
   capturing any screenshot or recording.
   - Showcase mode runs an obfuscation script in the WhatsApp webview preload
     that replaces chat names, profile photos, message previews, conversation
     messages, and in-chat media with deterministic fake placeholders so no real
     PII is exposed.
3. **ALWAYS verify every capture** (screenshots and representative video frames)
   before sharing or committing it to ensure no real names, phone numbers,
   profile photos, or message contents leaked.

## Procedure

### 1. Launch Altus in Showcase Mode

Make sure Node 22 (`.nvmrc`) is active and dependencies are installed, then
launch Altus with the `--showcase` CLI flag:

- **Development run (Electron Forge):**
  ```sh
  corepack yarn start -- --showcase
  ```
- **Packaged executable (after `corepack yarn package` or `corepack yarn make`):**
  ```sh
  # Linux
  ./out/Altus-linux-x64/Altus --showcase
  # macOS
  ./out/Altus-darwin-arm64/Altus.app/Contents/MacOS/Altus --showcase
  # Windows
  .\out\Altus-win32-x64\Altus.exe --showcase
  ```
- **Automated capture via Playwright Core:**
  Pass `"--showcase"` in `_electron.launch({ executablePath, args: ["--showcase", ...] })`.
  Do **not** commit or leave behind temporary user-data directories containing
  real WhatsApp credentials.

> If Altus is already running without showcase mode, close it first (or launch
> with `--showcase` so showcase mode is enabled in all webviews) before taking
> any captures.

### 2. Check Login State & Prompt the User

1. Wait for the Altus window and the WhatsApp WebView to finish loading.
2. Check whether WhatsApp Web is already logged in or showing the QR code login
   screen:
   - Showcase mode deliberately leaves the login QR code intact so the user can
     link their device.
   - **If not logged in**, pause and **prompt the user to scan the QR code and
     log into WhatsApp**, then wait until they confirm (or the chat list
     appears).
   - Never ask the user for passwords, verification codes, or session files in
     chat — let the user scan the QR code directly in the visible Altus window.

### 3. Perform Showcase Actions (Read-Only)

Once WhatsApp Web is loaded and obfuscation is visibly active:

- Navigate read-only to set up the desired view:
  - Open Altus dialogs (Theme Manager, Theme Editor, Settings, Tab Settings,
    etc.).
  - Select an existing chat in the sidebar to display an obfuscated conversation
    (without typing, sending, editing, or deleting any messages).
  - Resize the window to a clean aspect ratio (e.g. `1280×800` or `1440×900`)
    for crisp README/doc assets.
- Capture screenshots or recordings using the appropriate tool:
  - Playwright Electron `window.screenshot({ path })` / `recordVideo`
  - Or desktop capture utilities targeting the Altus window (e.g., `grim`,
    `scrot`, `import`, `ffmpeg` on Linux; `screencapture` on macOS).

### 4. Inspect Captures for PII & Clean Up

1. Open and visually inspect every generated screenshot (or key frames of any
   recording) to verify:
   - Chat names, group names, and active chat headers are obfuscated.
   - All profile photos (chat list, chat header, navigation rail, drawers) and
     in-chat photos are replaced/obfuscated.
   - Message previews and conversation messages contain only placeholder text.
2. If any real PII is visible, discard the capture immediately, improve the
   obfuscator in `src/utils/webview/showcaseMode.ts`, and re-capture.
3. Close the showcase Altus process cleanly when finished.
