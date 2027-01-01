# Altus

**Altus** is an Electron-based WhatsApp client with themes and multiple account support, available for Windows, Mac and Linux!

## Installation

### Windows

- Download one of the `.exe` files from the [latest release](https://github.com/amanharwara/altus/releases/latest)
  - For most PCs, download the regular `.exe` file
  - If your PC has an Arm processor (e.g. Snapdragon), download the `-arm64.exe` file
- Run the file and follow the setup wizard

If you see a "Windows protected your PC" error, it's because Altus is not signed. If you have doubts you can verify the file is safe using something like VirusTotal or any other antivirus software.
To continue with the installation,

- Click on "More info"
- Click "Run anyway"

### macOS

- Download one of the `.dmg` files from [latest release](https://github.com/amanharwara/altus/releases/latest)
  - If you're on an Intel mac, download the regular `.dmg` file
  - If you're on an M-series mac, download the `-arm64.dmg` file
- Open the dmg file
- Drag the `Altus` icon onto the `Applications` icon as instructed

If you're on an M-series (i.e. arm) macOS, you'll need to run the following command, otherwise you'll get a `Altus is damaged and cannot be opened.` error.

```console
sudo xattr -d com.apple.quarantine /Applications/Altus.app
```

### Linux

#### Install script (recommended)

Run the install script to download the latest AppImage, verify its checksum, install the `altus` command, and create a desktop menu launcher and icon (no `sudo` required):

```console
curl -fsSL https://raw.githubusercontent.com/amanharwara/altus/master/scripts/install.sh | sh
```

- **Update:** Re-run the command above to update an existing installation in place (skips downloading if you are already on the latest version; pass `--force` to reinstall).
- **Install a specific version:** `curl -fsSL https://raw.githubusercontent.com/amanharwara/altus/master/scripts/install.sh | sh -s -- --version 5.11.0`
- **Build and install from source:** `curl -fsSL https://raw.githubusercontent.com/amanharwara/altus/master/scripts/install.sh | sh -s -- --from-source` (requires Node 22, Corepack/Yarn, and Git; inside a local checkout, run `./scripts/install.sh --from-source`, or specify a directory with `--source-dir <path>`)
- **System-wide install:** `curl -fsSL https://raw.githubusercontent.com/amanharwara/altus/master/scripts/install.sh | sudo sh -s -- --system`
- **Uninstall:** `curl -fsSL https://raw.githubusercontent.com/amanharwara/altus/master/scripts/install.sh | sh -s -- --uninstall` (your settings and account data in `~/.config/Altus` are kept)

#### Manual AppImage installation

- Download the `.AppImage` file from the [latest release](https://github.com/amanharwara/altus/releases/latest)
- Make sure it is executable by running `chmod +x ./Altus-*.AppImage` in the same directory
- Run the AppImage by either double-clicking it or running `./Altus-*.AppImage`

There are separate tools like [AppImageLauncher](https://github.com/TheAssassin/AppImageLauncher) that make it easier to run the file and integrate it into your DE.

## Features

**Altus** uses the GitHub-produced Electron framework to wrap around WhatsApp Web and add extra features to it.

- **Multiple Account Support**: As of v2.0, you can use multiple WhatsApp accounts simultaneously!
- **Native notification support** for all of the platforms. Clicking the notification opens that specific chat!
- **Online Indicator**: Shows an indicator at the bottom-left corner of the chats that are online!
- **Dark mode** for when you need to chill out your eyes in the night (or even in the day)
- **Custom Theme Support**: Write your own CSS theme for WhatsApp or use the in-built Theme Customizer to create a new one just by picking colors!
- **Available for desktop platforms** including Windows 10 or newer, Linux, and macOS 13 or newer.
- **Tray icon** so you can minimize the app completely and still receive notifications.

## Development and verification

Use Node 22 and Corepack. Run `corepack yarn install --immutable`, then
`corepack yarn verify` for type checking, lint and offline tests.
See [Testing and verification](docs/testing.md) for coverage, focused test runs,
packaging checks and manual integration checks. No WhatsApp account is needed.

## Feature Requests

In order to submit a feature request, create a [new issue](https://github.com/amanharwara/altus/issues/new) with the label `enhancement`.

Please make sure that you provide a helpful description of your feature request. If possible, try implementing the feature yourself by forking this repository and then creating a pull request.

## Screenshots

### Chat

![Altus chat view in dark mode](docs/screenshots/chat.png)

### Settings

![Altus settings with customizable keyboard shortcuts](docs/screenshots/settings.png)

### Theme Editor

![Altus theme editor with preset and custom color options](docs/screenshots/theme-editor.png)

### Tab Settings

![Altus tab settings for account name, theme, notifications and permissions](docs/screenshots/tab-settings.png)

## Acknowledgements

Below is the list of the dependencies that helped me greatly to create this app.

#### Dark-Whatsapp [(vednoc/dark-whatsapp)](https://github.com/vednoc/dark-whatsapp) - used as the base for the dark theme. A really cool project, you should definitely check it out!

---

#### Inter [rsms/inter](https://github.com/rsms/inter) - The font used in Altus.

---

#### electron-store [(sindresorhus/electron-store)](https://github.com/sindresorhus/electron-store) - used to store information of settings, tabs and themes

## Contributors

Below is the list of contributors who have contributed to Altus by creating a feature or helping fix an issue.

#### [Melvin-Abraham](https://github.com/Melvin-Abraham) - Helped fix issues #55, #53

#### [Dylan McDougall](https://github.com/dmcdo) - PR #10 (Added feature - Confirmation Dialog on close)

#### [Dafnik](https://github.com/Dafnik) - PR #5 (Helped fix issue #4)

#### [Marcelo Zapatta](https://github.com/MarceloZapatta) - PR #77 (Fixed #23 by adding tray icon support on Linux)

#### [Maicol Battistini](https://github.com/maicol07) - PR #153 (Added Italian translation)

#### [Nicolás González Meneses](https://github.com/ngmoviedo) - PR #163 (Added Spanish translation)

#### [Hugo Rocha de Moura](https://github.com/hugorochaffs) - PR #185 (Added Portuguese(pt) translation)
