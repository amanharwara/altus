#!/usr/bin/env sh
set -eu

# Altus Linux installer: downloads (or builds from source) and installs the
# Altus AppImage with CLI launcher and desktop integration.

REPO="${ALTUS_REPO:-amanharwara/altus}"
API_BASE="${ALTUS_API_BASE:-https://api.github.com}"
RAW_BASE="${ALTUS_RAW_BASE:-https://raw.githubusercontent.com}"
GIT_URL="${ALTUS_GIT_URL:-https://github.com/$REPO.git}"

SYSTEM=0 UNINSTALL=0 FROM_SOURCE=0 FORCE=0
VERSION="" LOCAL_FILE="" SOURCE_DIR="" TMP_DIR="" INSTALL_TMP=""
SCRIPT_PATH="${0:-}"

usage() {
  cat <<'EOF'
Altus Linux Installer

Usage: install.sh [options]

Options:
  -v, --version <ver>     Install a specific release (or git tag/branch with --from-source)
  -f, --file <path>       Install from a local .AppImage file
      --from-source[=dir] Build and install from source instead of a GitHub release
      --source-dir <dir>  Build from a local Altus checkout (implies --from-source)
      --force             Reinstall even if the target version is already installed
      --system            Install system-wide in /opt/altus and /usr/local (requires root)
      --uninstall         Remove installed AppImage, launcher, icon, and desktop entry
  -h, --help              Show this help message

Env: ALTUS_INSTALL_DIR, ALTUS_BIN_DIR, ALTUS_APPLICATIONS_DIR, ALTUS_ICONS_DIR,
     ALTUS_REPO, ALTUS_GIT_URL, GITHUB_TOKEN
EOF
}

log()  { printf '%s\n' "$*"; }
warn() { printf 'Warning: %s\n' "$*" >&2; }
die()  { printf 'Error: %s\n' "$*" >&2; exit 1; }

cleanup() {
  if [ -n "$INSTALL_TMP" ]; then rm -f "$INSTALL_TMP"; fi
  if [ -n "$TMP_DIR" ]; then rm -rf "$TMP_DIR"; fi
}
trap cleanup EXIT INT TERM

to_abs() { case "$1" in /*) printf '%s' "$1" ;; *) printf '%s/%s' "$PWD" "$1" ;; esac; }
is_altus_repo() { [ -f "$1/package.json" ] && [ -f "$1/forge.config.ts" ] && grep -q '"name"[[:space:]]*:[[:space:]]*"altus"' "$1/package.json"; }
pkg_version() { awk -F'"' '/"version"[[:space:]]*:/ { print $4; exit }' "$1/package.json" 2>/dev/null || true; }

fetch() {
  url="$1"; dest="${2:--}"
  if command -v curl >/dev/null 2>&1; then
    if [ "$dest" != "-" ] && [ -t 2 ]; then set -- -fL --progress-bar; else set -- -fsSL; fi
    set -- "$@" -H "User-Agent: altus-linux-installer"
    if [ "$dest" = "-" ]; then set -- "$@" -H "Accept: application/vnd.github+json"; fi
    if [ -n "${GITHUB_TOKEN:-}" ]; then set -- "$@" -H "Authorization: Bearer $GITHUB_TOKEN"; fi
    if [ "$dest" != "-" ]; then set -- "$@" -o "$dest"; fi
    curl "$@" "$url"
  elif command -v wget >/dev/null 2>&1; then
    set -- -q -O "$dest" --header="User-Agent: altus-linux-installer"
    if [ "$dest" = "-" ]; then set -- "$@" --header="Accept: application/vnd.github+json"; fi
    if [ -n "${GITHUB_TOKEN:-}" ]; then set -- "$@" --header="Authorization: Bearer $GITHUB_TOKEN"; fi
    wget "$@" "$url"
  else
    die "Either 'curl' or 'wget' is required to download Altus."
  fi
}

# Parse GitHub release JSON (pretty or minified) and pick the best AppImage for $1 (arch).
parse_release() {
  awk -v arch="$1" '
    function score_asset(n,   l) {
      l = tolower(n)
      if (arch == "x86_64") {
        if (l ~ /x86_64|amd64|x64/) return 2
        if (l ~ /arm64|aarch64|armv7|armhf|i386|i686|ia32/) return 0
        return 1
      }
      if (arch == "arm64") return (l ~ /arm64|aarch64/) ? 2 : 0
      return 0
    }
    {
      for (i = 1; i <= length($0); i++) {
        c = substr($0, i, 1)
        if (in_s) {
          if (esc) { buf = buf c; esc = 0 }
          else if (c == "\\") esc = 1
          else if (c == "\"") {
            in_s = 0
            if (want) {
              if (d == 1 && k == "tag_name") tag = buf
              else if (d == 2 && k == "browser_download_url") url = buf
              else if (d == 2 && k == "digest") dig = buf
              want = 0; k = ""
            } else last = buf
            buf = ""
          } else buf = buf c
          continue
        }
        if (c == "\"") { in_s = 1; buf = "" }
        else if (c == ":") { k = last; want = 1 }
        else if (c == "{") { d++; if (d == 2) { url = ""; dig = "" }; want = 0 }
        else if (c == "}") {
          if (d == 2 && tolower(url) ~ /\.appimage$/) {
            name = url; sub(/^.*\//, "", name)
            sc = score_asset(name)
            if (sc > best_sc) { best_sc = sc; best_name = name; best_url = url; best_dig = dig }
          }
          d--; want = 0
        } else if (c !~ /[ \t\r\n]/) want = 0
      }
    }
    END {
      printf "TAG\t%s\n", tag
      if (best_sc > 0) printf "ASSET\t%s\t%s\t%s\n", best_name, best_url, best_dig
    }
  '
}

verify_sha256() {
  file="$1"; digest="$2"
  case "$digest" in
    "") return 0 ;;
    sha256:*) expected="$(printf '%s' "${digest#sha256:}" | tr '[:upper:]' '[:lower:]')" ;;
    *) warn "Unsupported checksum format '$digest'; skipping verification."; return 0 ;;
  esac
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$file" | awk '{print tolower($1)}')"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "$file" | awk '{print tolower($1)}')"
  else
    warn "sha256sum/shasum not found; skipping SHA-256 verification."; return 0
  fi
  [ "$actual" = "$expected" ] || die "SHA-256 checksum mismatch (expected $expected, got $actual)."
  log "Verified SHA-256 checksum."
}

refresh_caches() {
  if command -v update-desktop-database >/dev/null 2>&1 && [ -d "$APP_DIR" ]; then
    update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
  fi
  theme_dir="$(dirname "$(dirname "$(dirname "$ICON_PATH")")")"
  if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -d "$theme_dir" ]; then
    gtk-update-icon-cache -f -t "$theme_dir" >/dev/null 2>&1 || true
  fi
}

install_icon() {
  appimage="$1"; tag="$2"; use_remote="$3"; src_root="$4"; dest="$5"
  ext_dir="$TMP_DIR/icon"; mkdir -p "$ext_dir"
  (
    cd "$ext_dir"
    "$appimage" --appimage-extract 'usr/share/icons/hicolor/256x256/apps/*.png' >/dev/null 2>&1 || true
    find -L squashfs-root -type f -name '*.png' 2>/dev/null | grep -q . || "$appimage" --appimage-extract 'usr/share/icons/hicolor/*/apps/*.png' >/dev/null 2>&1 || true
    find -L squashfs-root -type f -name '*.png' 2>/dev/null | grep -q . || "$appimage" --appimage-extract '*.png' >/dev/null 2>&1 || true
  ) >/dev/null 2>&1 || true
  found="$(find -L "$ext_dir/squashfs-root" -type f -name '*.png' 2>/dev/null | head -n 1 || true)"
  if [ -n "$found" ] && [ -s "$found" ]; then cp "$found" "$dest"; return 0; fi
  if [ -n "$src_root" ] && [ -f "$src_root/public/assets/icons/icon.png" ]; then cp "$src_root/public/assets/icons/icon.png" "$dest"; return 0; fi
  if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ]; then
    sdir="$(CDPATH='' cd -- "$(dirname "$SCRIPT_PATH")" 2>/dev/null && pwd || true)"
    if [ -n "$sdir" ] && [ -f "$sdir/../public/assets/icons/icon.png" ]; then cp "$sdir/../public/assets/icons/icon.png" "$dest"; return 0; fi
  fi
  if [ "$use_remote" -eq 1 ]; then
    ref="${tag:-master}"
    if fetch "$RAW_BASE/$REPO/$ref/public/assets/icons/icon.png" "$dest" 2>/dev/null && [ -s "$dest" ]; then return 0; fi
    if [ "$ref" != "master" ] && fetch "$RAW_BASE/$REPO/master/public/assets/icons/icon.png" "$dest" 2>/dev/null && [ -s "$dest" ]; then return 0; fi
  fi
  return 1
}

build_from_source() {
  dest="$1"
  if [ -n "$SOURCE_DIR" ]; then
    SOURCE_ROOT="$(to_abs "$SOURCE_DIR")"
    is_altus_repo "$SOURCE_ROOT" || die "Directory is not an Altus source checkout: $SOURCE_DIR"
  elif [ -z "$VERSION" ] && is_altus_repo "$PWD"; then
    SOURCE_ROOT="$PWD"
  elif [ -z "$VERSION" ] && [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ] &&
       cand="$(CDPATH='' cd -- "$(dirname "$SCRIPT_PATH")/.." 2>/dev/null && pwd || true)" &&
       [ -n "$cand" ] && is_altus_repo "$cand"; then
    SOURCE_ROOT="$cand"
  else
    command -v git >/dev/null 2>&1 || die "'git' is required to clone Altus when building from source."
    SOURCE_ROOT="$TMP_DIR/src"
    if [ -z "$VERSION" ]; then
      log "Cloning Altus source from $GIT_URL..."
      git clone --depth 1 "$GIT_URL" "$SOURCE_ROOT" || die "Failed to clone $GIT_URL."
    else
      ref="$VERSION"; case "$VERSION" in v[0-9]*) ref="${VERSION#v}" ;; esac
      log "Cloning Altus source ($ref) from $GIT_URL..."
      if ! git clone --depth 1 --branch "$ref" "$GIT_URL" "$SOURCE_ROOT" 2>/dev/null; then
        rm -rf "$SOURCE_ROOT"
        if [ "$ref" = "$VERSION" ] || ! git clone --depth 1 --branch "$VERSION" "$GIT_URL" "$SOURCE_ROOT" 2>/dev/null; then
          die "Could not clone git ref '$VERSION' from $GIT_URL."
        fi
      fi
    fi
  fi

  command -v node >/dev/null 2>&1 || die "Node.js (v22+) is required to build Altus from source."
  node_major="$(node -v 2>/dev/null | sed 's/^v//' | awk -F'.' '{print $1}')"
  if [ -n "$node_major" ] && [ "$node_major" -lt 22 ] 2>/dev/null; then
    warn "Node.js $(node -v) detected; Altus targets Node 22."
  fi
  if command -v corepack >/dev/null 2>&1; then use_cp=1
  elif command -v yarn >/dev/null 2>&1; then use_cp=0
  else die "Corepack or Yarn is required to build Altus from source."; fi

  RELEASE_TAG="$(pkg_version "$SOURCE_ROOT")"
  log "Building Altus${RELEASE_TAG:+ $RELEASE_TAG} from source ($SOURCE_ROOT)..."
  (
    cd "$SOURCE_ROOT"
    if [ "$use_cp" -eq 1 ]; then corepack yarn install --immutable && corepack yarn make --platform linux
    else yarn install --immutable && yarn make --platform linux; fi
  )
  # shellcheck disable=SC2012
  built="$(ls -t "$SOURCE_ROOT/out/make"/Altus-"${RELEASE_TAG}"*.AppImage 2>/dev/null | head -n 1 || true)"
  # shellcheck disable=SC2012
  if [ -z "$built" ]; then built="$(ls -t "$SOURCE_ROOT/out/make"/*.AppImage 2>/dev/null | head -n 1 || true)"; fi
  if [ -z "$built" ] || [ ! -f "$built" ]; then die "Build completed, but no .AppImage was found in $SOURCE_ROOT/out/make."; fi
  cp "$built" "$dest" && chmod 755 "$dest"
}

write_launcher_and_desktop() {
  escaped_app="$(printf '%s' "$APPIMAGE_PATH" | sed "s/'/'\\\\''/g")"
  mkdir -p "$BIN_DIR" "$APP_DIR"
  cat >"$TMP_DIR/altus" <<EOF
#!/usr/bin/env sh
set -eu
APPIMAGE='${escaped_app}'
if [ -z "\${APPIMAGE_EXTRACT_AND_RUN:-}" ]; then
  if [ ! -e /dev/fuse ]; then
    export APPIMAGE_EXTRACT_AND_RUN=1
  else
    ldc="\$(PATH="\$PATH:/sbin:/usr/sbin" command -v ldconfig 2>/dev/null || true)"
    if [ -n "\$ldc" ]; then
      cache="\$("\$ldc" -p 2>/dev/null || true)"
      if [ -n "\$cache" ] && ! printf '%s\n' "\$cache" | grep -q 'libfuse\.so\.2'; then
        export APPIMAGE_EXTRACT_AND_RUN=1
      fi
    fi
  fi
fi
exec "\$APPIMAGE" "\$@"
EOF
  chmod 755 "$TMP_DIR/altus" && mv -f "$TMP_DIR/altus" "$BIN_PATH"

  case "$BIN_PATH" in
    *[!A-Za-z0-9_./:+=-]*) exec_line="\"$(printf '%s' "$BIN_PATH" | sed 's/\\/\\\\/g; s/"/\\"/g; s/`/\\`/g; s/\$/\\$/g')\" %U" ;;
    *) exec_line="$BIN_PATH %U" ;;
  esac
  {
    printf '[Desktop Entry]\nName=Altus\nComment=Desktop client for WhatsApp Web with themes & multiple account support.\n'
    printf 'Exec=%s\nIcon=altus\nTerminal=false\nType=Application\n' "$exec_line"
    printf 'Categories=Network;InstantMessaging;\nMimeType=x-scheme-handler/whatsapp;\nStartupWMClass=Altus\n'
    if [ -n "$RELEASE_TAG" ]; then printf 'X-AppImage-Version=%s\n' "$RELEASE_TAG"; fi
  } >"$TMP_DIR/altus.desktop"
  chmod 644 "$TMP_DIR/altus.desktop" && mv -f "$TMP_DIR/altus.desktop" "$DESKTOP_PATH"
}

main() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      -v|--version) [ "$#" -ge 2 ] || die "Missing value for $1"; VERSION="$2"; shift 2 ;;
      --version=*) VERSION="${1#--version=}"; [ -n "$VERSION" ] || die "Missing value for --version"; shift ;;
      -f|--file) [ "$#" -ge 2 ] || die "Missing value for $1"; LOCAL_FILE="$2"; shift 2 ;;
      --file=*) LOCAL_FILE="${1#--file=}"; [ -n "$LOCAL_FILE" ] || die "Missing value for --file"; shift ;;
      --from-source) FROM_SOURCE=1; shift ;;
      --from-source=*) FROM_SOURCE=1; SOURCE_DIR="${1#--from-source=}"; [ -n "$SOURCE_DIR" ] || die "Missing value for --from-source"; shift ;;
      --source-dir) [ "$#" -ge 2 ] || die "Missing value for $1"; FROM_SOURCE=1; SOURCE_DIR="$2"; shift 2 ;;
      --source-dir=*) FROM_SOURCE=1; SOURCE_DIR="${1#--source-dir=}"; [ -n "$SOURCE_DIR" ] || die "Missing value for --source-dir"; shift ;;
      --force) FORCE=1; shift ;;
      --system) SYSTEM=1; shift ;;
      --uninstall) UNINSTALL=1; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "Unknown option: $1 (run with --help for usage)" ;;
    esac
  done
  if [ -n "$LOCAL_FILE" ] && [ -n "$VERSION" ]; then die "Cannot combine --file with --version."; fi
  if [ -n "$LOCAL_FILE" ] && [ "$FROM_SOURCE" -eq 1 ]; then die "Cannot combine --file with --from-source."; fi
  if [ -n "$SOURCE_DIR" ] && [ -n "$VERSION" ]; then die "Cannot combine --source-dir with --version."; fi

  os_name="$(uname -s 2>/dev/null || printf 'unknown')"
  [ "$os_name" = "Linux" ] || die "This installer is for Linux only (detected: $os_name)."

  if [ "$SYSTEM" -eq 1 ]; then
    [ "$(id -u)" -eq 0 ] || die "--system requires root privileges. Re-run with sudo, or omit --system for a user install."
    def_app="/opt/altus" def_bin="/usr/local/bin" def_desk="/usr/local/share/applications" def_icon="/usr/local/share/icons/hicolor/256x256/apps"
  else
    [ -n "${HOME:-}" ] || die "HOME environment variable is not set."
    data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
    def_app="$data_home/altus" def_bin="$HOME/.local/bin" def_desk="$data_home/applications" def_icon="$data_home/icons/hicolor/256x256/apps"
  fi
  APPIMAGE_DIR="$(to_abs "${ALTUS_INSTALL_DIR:-$def_app}")"
  BIN_DIR="$(to_abs "${ALTUS_BIN_DIR:-$def_bin}")"
  APP_DIR="$(to_abs "${ALTUS_APPLICATIONS_DIR:-$def_desk}")"
  ICON_DIR="$(to_abs "${ALTUS_ICONS_DIR:-$def_icon}")"
  APPIMAGE_PATH="$APPIMAGE_DIR/Altus.AppImage" BIN_PATH="$BIN_DIR/altus"
  DESKTOP_PATH="$APP_DIR/altus.desktop" ICON_PATH="$ICON_DIR/altus.png"

  if [ "$UNINSTALL" -eq 1 ]; then
    removed=0
    for f in "$APPIMAGE_PATH" "$BIN_PATH" "$DESKTOP_PATH" "$ICON_PATH"; do
      if [ -e "$f" ] || [ -L "$f" ]; then rm -f "$f"; log "Removed $f"; removed=1; fi
    done
    if [ -d "$APPIMAGE_DIR" ]; then rmdir "$APPIMAGE_DIR" 2>/dev/null || true; fi
    refresh_caches
    if [ "$removed" -eq 1 ]; then
      log "Altus has been uninstalled."
      log "Your configuration and account data (typically in ~/.config/Altus) were not removed."
    else
      log "Altus does not appear to be installed in the configured locations."
    fi
    exit 0
  fi

  was_installed=0; installed_ver=""
  if [ -f "$APPIMAGE_PATH" ]; then
    was_installed=1
    if [ -f "$DESKTOP_PATH" ]; then
      installed_ver="$(awk -F'=' '/^X-AppImage-Version=/ { print substr($0, index($0, "=") + 1); exit }' "$DESKTOP_PATH" 2>/dev/null || true)"
    fi
  fi

  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/altus-install.XXXXXX")"
  staged="$TMP_DIR/Altus.AppImage" RELEASE_TAG="" SOURCE_ROOT="" use_remote=0

  if [ -n "$LOCAL_FILE" ]; then
    [ -f "$LOCAL_FILE" ] || die "AppImage file not found: $LOCAL_FILE"
    log "Installing Altus from local file: $LOCAL_FILE"
    cp "$LOCAL_FILE" "$staged" && chmod 755 "$staged"
    base="$(basename "$LOCAL_FILE")"
    case "$base" in Altus-*.AppImage) RELEASE_TAG="${base#Altus-}"; RELEASE_TAG="${RELEASE_TAG%.AppImage}" ;; esac
  elif [ "$FROM_SOURCE" -eq 1 ]; then
    build_from_source "$staged"
  else
    use_remote=1
    raw_arch="$(uname -m 2>/dev/null || printf 'unknown')"
    case "$raw_arch" in x86_64|amd64) arch="x86_64" ;; aarch64|arm64) arch="arm64" ;; *) arch="$raw_arch" ;; esac
    log "Fetching Altus release metadata from GitHub ($REPO)..."
    if [ -n "$VERSION" ]; then
      clean="${VERSION#v}"
      json="$(fetch "$API_BASE/repos/$REPO/releases/tags/$clean" - 2>/dev/null || { [ "$clean" != "$VERSION" ] && fetch "$API_BASE/repos/$REPO/releases/tags/$VERSION" - 2>/dev/null; })" || \
        die "Could not find GitHub release '$VERSION' for $REPO. Check the version tag or set GITHUB_TOKEN if rate-limited."
    else
      json="$(fetch "$API_BASE/repos/$REPO/releases/latest" - 2>/dev/null)" || \
        die "Could not fetch the latest GitHub release for $REPO. Check your network connection or set GITHUB_TOKEN if rate-limited."
    fi

    parsed="$(printf '%s\n' "$json" | parse_release "$arch")"
    tab="$(printf '\t')"
    RELEASE_TAG="$(printf '%s\n' "$parsed" | awk -F'\t' '$1 == "TAG" { print $2; exit }')"
    asset_line="$(printf '%s\n' "$parsed" | awk -F'\t' '$1 == "ASSET" { print $0; exit }')"
    [ -n "$asset_line" ] || die "No Linux AppImage asset found for architecture '$arch' in release '${RELEASE_TAG:-unknown}'. Altus Linux releases currently provide x86_64 AppImages. You can also build locally with --from-source."

    rest="${asset_line#ASSET"$tab"}"; name="${rest%%"$tab"*}"
    rest="${rest#*"$tab"}"; url="${rest%%"$tab"*}"; digest="${rest#*"$tab"}"

    if [ "$was_installed" -eq 1 ] && [ -x "$BIN_PATH" ] && [ "$FORCE" -eq 0 ] && [ -n "$installed_ver" ] && [ "$installed_ver" = "$RELEASE_TAG" ]; then
      log "Altus $RELEASE_TAG is already installed and up to date (use --force to reinstall)."
      exit 0
    fi
    if [ "$was_installed" -eq 1 ] && [ -n "$installed_ver" ] && [ "$installed_ver" != "$RELEASE_TAG" ]; then
      log "Updating Altus from $installed_ver to $RELEASE_TAG ($name)..."
    elif [ "$was_installed" -eq 1 ]; then
      log "Reinstalling Altus ${RELEASE_TAG:-latest} ($name)..."
    else
      log "Downloading $name (${RELEASE_TAG:-latest})..."
    fi
    fetch "$url" "$staged"
    verify_sha256 "$staged" "$digest"
    chmod 755 "$staged"
  fi

  mkdir -p "$APPIMAGE_DIR"
  INSTALL_TMP="$APPIMAGE_DIR/.Altus.AppImage.tmp.$$"
  cp "$staged" "$INSTALL_TMP" && chmod 755 "$INSTALL_TMP" && mv -f "$INSTALL_TMP" "$APPIMAGE_PATH"
  INSTALL_TMP=""

  if install_icon "$APPIMAGE_PATH" "$RELEASE_TAG" "$use_remote" "$SOURCE_ROOT" "$TMP_DIR/altus.png"; then
    mkdir -p "$ICON_DIR" && chmod 644 "$TMP_DIR/altus.png" && mv -f "$TMP_DIR/altus.png" "$ICON_PATH"
  else
    warn "Could not extract or download application icon; desktop entry will still be installed."
  fi

  write_launcher_and_desktop
  refresh_caches

  log ""
  if [ "$was_installed" -eq 1 ]; then
    if [ -n "$installed_ver" ] && [ -n "$RELEASE_TAG" ] && [ "$installed_ver" != "$RELEASE_TAG" ]; then
      log "Altus has been updated from $installed_ver to $RELEASE_TAG!"
    elif [ -n "$installed_ver" ] && [ "$installed_ver" = "$RELEASE_TAG" ] && [ "$FROM_SOURCE" -eq 0 ]; then
      log "Altus $RELEASE_TAG has been reinstalled!"
    else
      log "Altus${RELEASE_TAG:+ $RELEASE_TAG} has been updated!"
    fi
  else
    log "Altus${RELEASE_TAG:+ $RELEASE_TAG} has been installed!"
  fi
  log "  AppImage:      $APPIMAGE_PATH"
  log "  Command:       $BIN_PATH"
  log "  Desktop entry: $DESKTOP_PATH"
  if [ -f "$ICON_PATH" ]; then log "  Icon:          $ICON_PATH"; fi
  if [ "$was_installed" -eq 1 ]; then log ""; log "If Altus is currently running, restart it to use the updated version."; fi

  case ":${PATH:-}:" in
    *":$BIN_DIR:"*) log ""; log "Run 'altus' from your terminal or launch Altus from your application menu." ;;
    *) log ""; log "Launch Altus from your application menu, or add '$BIN_DIR' to your PATH:"; log "  export PATH=\"$BIN_DIR:\$PATH\"" ;;
  esac
}

main "$@"
