import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const scriptPath = path.resolve(__dirname, "..", "scripts", "install.sh");

interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function sha256(content: Buffer | string): string {
  return createHash("sha256").update(content).digest("hex");
}

function createFakeAppImage(options: {
  marker: string;
  extractIconContent?: string;
}): Buffer {
  const extractBlock = options.extractIconContent
    ? `
if [ "\${1:-}" = "--appimage-extract" ]; then
  mkdir -p squashfs-root/usr/share/icons/hicolor/256x256/apps
  printf '%s' '${options.extractIconContent}' > squashfs-root/usr/share/icons/hicolor/256x256/apps/altus.png
  exit 0
fi
`
    : `
if [ "\${1:-}" = "--appimage-extract" ]; then
  exit 1
fi
`;

  return Buffer.from(
    `#!/usr/bin/env sh
set -eu
${extractBlock}
printf 'MARKER=%s EXTRACT=%s ARGS=%s\\n' '${options.marker}' "\${APPIMAGE_EXTRACT_AND_RUN:-unset}" "$*"
`,
    "utf8"
  );
}

function runCommand(
  command: string,
  args: string[],
  options: {
    env?: NodeJS.ProcessEnv;
    input?: Buffer | string;
    cwd?: string;
  } = {}
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: options.env,
      cwd: options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
    if (options.input !== undefined) {
      child.stdin.write(options.input);
    }
    child.stdin.end();
  });
}

async function startFixtureServer(
  handler: (req: IncomingMessage, res: ServerResponse, baseUrl: string) => void
) {
  let baseUrl = "";
  const server = createServer((req, res) => handler(req, res, baseUrl));
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

describe.skipIf(process.platform !== "linux")("Linux install script", () => {
  const tempDirs: string[] = [];
  const servers: Array<{ close: () => Promise<void> }> = [];

  async function createSandbox(prefix = "altus-install-test-") {
    const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(async () => {
    while (servers.length > 0) {
      const server = servers.pop();
      if (server) await server.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  });

  it("downloads the latest release, verifies SHA-256, installs desktop integration, and forwards launcher args", async () => {
    const home = await createSandbox();
    const appImage = createFakeAppImage({
      marker: "v5.11.0",
      extractIconContent: "PNG-EXTRACTED-ICON",
    });
    const digest = `sha256:${sha256(appImage)}`;

    const server = await startFixtureServer((req, res, baseUrl) => {
      if (req.url === "/repos/amanharwara/altus/releases/latest") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify(
            {
              tag_name: "5.11.0",
              author: { login: "github-actions[bot]" },
              assets: [
                {
                  name: "Altus-5.11.0-arm64.dmg",
                  uploader: { login: "github-actions[bot]", name: "ignored" },
                  digest: "sha256:deadbeef",
                  browser_download_url: `${baseUrl}/downloads/Altus-5.11.0-arm64.dmg`,
                },
                {
                  name: "Altus-5.11.0.AppImage",
                  uploader: { login: "github-actions[bot]", name: "ignored" },
                  digest,
                  browser_download_url: `${baseUrl}/downloads/Altus-5.11.0.AppImage`,
                },
                {
                  name: "Altus-Setup-5.11.0.exe",
                  uploader: { login: "github-actions[bot]" },
                  digest: "sha256:deadbeef",
                  browser_download_url: `${baseUrl}/downloads/Altus-Setup-5.11.0.exe`,
                },
              ],
            },
            null,
            2
          )
        );
        return;
      }
      if (req.url === "/downloads/Altus-5.11.0.AppImage") {
        res.writeHead(200, { "content-type": "application/octet-stream" });
        res.end(appImage);
        return;
      }
      res.writeHead(404);
      res.end("not found");
    });
    servers.push(server);

    const result = await runCommand("sh", [scriptPath], {
      env: {
        ...process.env,
        HOME: home,
        XDG_DATA_HOME: path.join(home, ".local", "share"),
        ALTUS_API_BASE: server.baseUrl,
        ALTUS_RAW_BASE: server.baseUrl,
      },
    });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain("Verified SHA-256 checksum.");
    expect(result.stdout).toContain("Altus 5.11.0 has been installed!");

    const installedAppImage = path.join(home, ".local", "share", "altus", "Altus.AppImage");
    const installedBin = path.join(home, ".local", "bin", "altus");
    const installedDesktop = path.join(home, ".local", "share", "applications", "altus.desktop");
    const installedIcon = path.join(
      home,
      ".local",
      "share",
      "icons",
      "hicolor",
      "256x256",
      "apps",
      "altus.png"
    );

    expect((await stat(installedAppImage)).mode & 0o111).toBeTruthy();
    expect((await stat(installedBin)).mode & 0o111).toBeTruthy();
    expect(await readFile(installedIcon, "utf8")).toBe("PNG-EXTRACTED-ICON");

    const desktopContent = await readFile(installedDesktop, "utf8");
    expect(desktopContent).toContain("[Desktop Entry]");
    expect(desktopContent).toContain("Name=Altus");
    expect(desktopContent).toContain(`Exec=${installedBin} %U`);
    expect(desktopContent).toContain("Icon=altus");
    expect(desktopContent).toContain("Categories=Network;InstantMessaging;");
    expect(desktopContent).toContain("MimeType=x-scheme-handler/whatsapp;");
    expect(desktopContent).toContain("StartupWMClass=Altus");
    expect(desktopContent).toContain("X-AppImage-Version=5.11.0");

    const launch = await execFileAsync(installedBin, ["--demo", "whatsapp://send"], {
      env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "0" },
    });
    expect(launch.stdout.trim()).toBe("MARKER=v5.11.0 EXTRACT=0 ARGS=--demo whatsapp://send");
  });

  it("supports piped stdin execution, minified release JSON without digest, and raw GitHub icon fallback", async () => {
    const home = await createSandbox();
    const appImage = createFakeAppImage({ marker: "piped-5.10.0" });
    const scriptContent = await readFile(scriptPath, "utf8");

    const server = await startFixtureServer((req, res, baseUrl) => {
      if (req.url === "/repos/amanharwara/altus/releases/tags/5.10.0") {
        res.writeHead(200, { "content-type": "application/json" });
        // Minified JSON with null digest and tag_name after assets.
        res.end(
          JSON.stringify({
            assets: [
              {
                name: "Altus-5.10.0.AppImage",
                digest: null,
                browser_download_url: `${baseUrl}/downloads/Altus-5.10.0.AppImage`,
              },
            ],
            tag_name: "5.10.0",
          })
        );
        return;
      }
      if (req.url === "/downloads/Altus-5.10.0.AppImage") {
        res.writeHead(200);
        res.end(appImage);
        return;
      }
      if (req.url === "/amanharwara/altus/5.10.0/public/assets/icons/icon.png") {
        res.writeHead(200, { "content-type": "image/png" });
        res.end("PNG-REMOTE-FALLBACK");
        return;
      }
      res.writeHead(404);
      res.end("not found");
    });
    servers.push(server);

    const result = await runCommand("sh", ["-s", "--", "--version", "v5.10.0"], {
      input: scriptContent,
      env: {
        ...process.env,
        HOME: home,
        XDG_DATA_HOME: path.join(home, ".local", "share"),
        ALTUS_API_BASE: server.baseUrl,
        ALTUS_RAW_BASE: server.baseUrl,
      },
    });

    expect(result.code, result.stderr).toBe(0);
    const installedIcon = path.join(
      home,
      ".local",
      "share",
      "icons",
      "hicolor",
      "256x256",
      "apps",
      "altus.png"
    );
    expect(await readFile(installedIcon, "utf8")).toBe("PNG-REMOTE-FALLBACK");
  });

  it("aborts without overwriting an existing installation on SHA-256 mismatch", async () => {
    const home = await createSandbox();
    const existingDir = path.join(home, ".local", "share", "altus");
    const existingAppImage = path.join(existingDir, "Altus.AppImage");
    await mkdir(existingDir, { recursive: true });
    await writeFile(existingAppImage, "EXISTING-GOOD-BINARY", "utf8");

    const badPayload = createFakeAppImage({ marker: "corrupted" });
    const server = await startFixtureServer((req, res, baseUrl) => {
      if (req.url === "/repos/amanharwara/altus/releases/latest") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            tag_name: "5.11.0",
            assets: [
              {
                name: "Altus-5.11.0.AppImage",
                digest: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
                browser_download_url: `${baseUrl}/downloads/Altus-5.11.0.AppImage`,
              },
            ],
          })
        );
        return;
      }
      if (req.url === "/downloads/Altus-5.11.0.AppImage") {
        res.writeHead(200);
        res.end(badPayload);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    servers.push(server);

    const result = await runCommand("sh", [scriptPath], {
      env: {
        ...process.env,
        HOME: home,
        XDG_DATA_HOME: path.join(home, ".local", "share"),
        ALTUS_API_BASE: server.baseUrl,
        ALTUS_RAW_BASE: server.baseUrl,
      },
    });

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("SHA-256 checksum mismatch");
    expect(await readFile(existingAppImage, "utf8")).toBe("EXISTING-GOOD-BINARY");
  });

  it("installs from a local --file into paths with spaces, enables FUSE fallback when libfuse2 is absent, and cleanly uninstalls", async () => {
    const sandbox = await createSandbox();
    const homeWithSpaces = path.join(sandbox, "My Home Dir");
    const configDir = path.join(homeWithSpaces, ".config", "Altus");
    await mkdir(configDir, { recursive: true });
    await writeFile(path.join(configDir, "settings.json"), '{"keep":true}', "utf8");

    const localAppImage = path.join(sandbox, "Altus-5.12.0.AppImage");
    await writeFile(
      localAppImage,
      createFakeAppImage({
        marker: "local-5.12.0",
        extractIconContent: "LOCAL-ICON",
      })
    );

    const env = {
      ...process.env,
      HOME: homeWithSpaces,
      XDG_DATA_HOME: path.join(homeWithSpaces, ".local", "share"),
    };

    const installResult = await runCommand("sh", [scriptPath, "--file", localAppImage], { env });
    expect(installResult.code, installResult.stderr).toBe(0);

    const installedBin = path.join(homeWithSpaces, ".local", "bin", "altus");
    const installedDesktop = path.join(
      homeWithSpaces,
      ".local",
      "share",
      "applications",
      "altus.desktop"
    );
    const desktopContent = await readFile(installedDesktop, "utf8");
    expect(desktopContent).toContain(`Exec="${installedBin}" %U`);
    expect(desktopContent).toContain("X-AppImage-Version=5.12.0");

    // Simulate a system (like Ubuntu 24.04) where ldconfig reports libfuse3 but not libfuse.so.2.
    const shimDir = path.join(sandbox, "shim-bin");
    await mkdir(shimDir, { recursive: true });
    const fakeLdconfig = path.join(shimDir, "ldconfig");
    await writeFile(
      fakeLdconfig,
      "#!/usr/bin/env sh\nprintf '\\tlibfuse3.so.3 (libc6,x86-64) => /lib/x86_64-linux-gnu/libfuse3.so.3\\n'\n"
    );
    await chmod(fakeLdconfig, 0o755);

    const launcherEnv: NodeJS.ProcessEnv = {
      ...env,
      PATH: `${shimDir}:${process.env.PATH ?? ""}`,
    };
    delete launcherEnv.APPIMAGE_EXTRACT_AND_RUN;

    const launchWithoutFuse2 = await execFileAsync(installedBin, ["hello world"], {
      env: launcherEnv,
    });
    expect(launchWithoutFuse2.stdout.trim()).toBe("MARKER=local-5.12.0 EXTRACT=1 ARGS=hello world");

    const uninstallResult = await runCommand("sh", [scriptPath, "--uninstall"], { env });
    expect(uninstallResult.code, uninstallResult.stderr).toBe(0);
    expect(uninstallResult.stdout).toContain("Altus has been uninstalled.");

    await expect(stat(installedBin)).rejects.toThrow();
    await expect(stat(installedDesktop)).rejects.toThrow();
    await expect(
      stat(path.join(homeWithSpaces, ".local", "share", "altus", "Altus.AppImage"))
    ).rejects.toThrow();
    // User settings are preserved.
    expect(await readFile(path.join(configDir, "settings.json"), "utf8")).toBe('{"keep":true}');

    // Uninstall is idempotent.
    const secondUninstall = await runCommand("sh", [scriptPath, "--uninstall"], { env });
    expect(secondUninstall.code, secondUninstall.stderr).toBe(0);
    expect(secondUninstall.stdout).toContain("does not appear to be installed");
  });

  it("rejects non-Linux OS and unsupported release architectures clearly", async () => {
    const sandbox = await createSandbox();
    const shimDir = path.join(sandbox, "shims");
    await mkdir(shimDir, { recursive: true });
    const fakeUname = path.join(shimDir, "uname");

    // Non-Linux OS check
    await writeFile(fakeUname, "#!/usr/bin/env sh\necho Darwin\n");
    await chmod(fakeUname, 0o755);

    const darwinResult = await runCommand("sh", [scriptPath], {
      env: {
        ...process.env,
        HOME: sandbox,
        PATH: `${shimDir}:${process.env.PATH ?? ""}`,
      },
    });
    expect(darwinResult.code).not.toBe(0);
    expect(darwinResult.stderr).toContain("for Linux only");

    // Linux arm64 when release only has x86_64 AppImage
    await writeFile(
      fakeUname,
      '#!/usr/bin/env sh\nif [ "${1:-}" = "-s" ]; then echo Linux; else echo aarch64; fi\n'
    );
    await chmod(fakeUname, 0o755);

    const server = await startFixtureServer((req, res, baseUrl) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          tag_name: "5.11.0",
          assets: [
            {
              name: "Altus-5.11.0.AppImage",
              browser_download_url: `${baseUrl}/downloads/Altus-5.11.0.AppImage`,
            },
          ],
        })
      );
    });
    servers.push(server);

    const arm64Result = await runCommand("sh", [scriptPath], {
      env: {
        ...process.env,
        HOME: sandbox,
        XDG_DATA_HOME: path.join(sandbox, ".local", "share"),
        PATH: `${shimDir}:${process.env.PATH ?? ""}`,
        ALTUS_API_BASE: server.baseUrl,
        ALTUS_RAW_BASE: server.baseUrl,
      },
    });
    expect(arm64Result.code).not.toBe(0);
    expect(arm64Result.stderr).toContain("No Linux AppImage asset found for architecture 'arm64'");
  });

  it("handles updating existing installations, skips up-to-date downloads, and supports --force reinstall", async () => {
    const home = await createSandbox();
    const configDir = path.join(home, ".config", "Altus");
    await mkdir(configDir, { recursive: true });
    await writeFile(path.join(configDir, "settings.json"), '{"keep":true}', "utf8");

    const v510 = createFakeAppImage({ marker: "v5.10.0", extractIconContent: "ICON-510" });
    const v511 = createFakeAppImage({ marker: "v5.11.0", extractIconContent: "ICON-511" });
    let currentRelease = { version: "5.10.0", payload: v510 };
    let downloadCount = 0;

    const server = await startFixtureServer((req, res, baseUrl) => {
      if (req.url === "/repos/amanharwara/altus/releases/latest") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            tag_name: currentRelease.version,
            assets: [
              {
                name: `Altus-${currentRelease.version}.AppImage`,
                digest: `sha256:${sha256(currentRelease.payload)}`,
                browser_download_url: `${baseUrl}/downloads/Altus-${currentRelease.version}.AppImage`,
              },
            ],
          })
        );
        return;
      }
      if (req.url === `/downloads/Altus-${currentRelease.version}.AppImage`) {
        downloadCount += 1;
        res.writeHead(200);
        res.end(currentRelease.payload);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    servers.push(server);

    const env = {
      ...process.env,
      HOME: home,
      XDG_DATA_HOME: path.join(home, ".local", "share"),
      ALTUS_API_BASE: server.baseUrl,
      ALTUS_RAW_BASE: server.baseUrl,
    };

    // 1. Fresh install of 5.10.0
    const first = await runCommand("sh", [scriptPath], { env });
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout).toContain("Altus 5.10.0 has been installed!");
    expect(downloadCount).toBe(1);

    // 2. Re-run when already on 5.10.0 skips downloading
    const upToDate = await runCommand("sh", [scriptPath], { env });
    expect(upToDate.code, upToDate.stderr).toBe(0);
    expect(upToDate.stdout).toContain("Altus 5.10.0 is already installed and up to date");
    expect(downloadCount).toBe(1);

    // 3. Re-run with --force downloads and reinstalls
    const forced = await runCommand("sh", [scriptPath, "--force"], { env });
    expect(forced.code, forced.stderr).toBe(0);
    expect(forced.stdout).toContain("Altus 5.10.0 has been reinstalled!");
    expect(downloadCount).toBe(2);

    // 4. New release 5.11.0 updates in place
    currentRelease = { version: "5.11.0", payload: v511 };
    const updated = await runCommand("sh", [scriptPath], { env });
    expect(updated.code, updated.stderr).toBe(0);
    expect(updated.stdout).toContain("Updating Altus from 5.10.0 to 5.11.0");
    expect(updated.stdout).toContain("Altus has been updated from 5.10.0 to 5.11.0!");
    expect(updated.stdout).toContain("restart it to use the updated version");
    expect(downloadCount).toBe(3);

    const installedBin = path.join(home, ".local", "bin", "altus");
    const installedDesktop = path.join(home, ".local", "share", "applications", "altus.desktop");
    const installedIcon = path.join(
      home,
      ".local",
      "share",
      "icons",
      "hicolor",
      "256x256",
      "apps",
      "altus.png"
    );
    expect(await readFile(installedDesktop, "utf8")).toContain("X-AppImage-Version=5.11.0");
    expect(await readFile(installedIcon, "utf8")).toBe("ICON-511");
    expect(await readFile(path.join(configDir, "settings.json"), "utf8")).toBe('{"keep":true}');

    const launch = await execFileAsync(installedBin, [], {
      env: { ...env, APPIMAGE_EXTRACT_AND_RUN: "0" },
    });
    expect(launch.stdout.trim()).toBe("MARKER=v5.11.0 EXTRACT=0 ARGS=");
  });

  it("builds and updates from a local source checkout with --from-source", async () => {
    const sandbox = await createSandbox();
    const home = path.join(sandbox, "home");
    const sourceRepo = path.join(sandbox, "altus-src");
    const shimDir = path.join(sandbox, "shims");
    const buildLog = path.join(sandbox, "corepack.log");
    await mkdir(path.join(sourceRepo, "public", "assets", "icons"), { recursive: true });
    await mkdir(shimDir, { recursive: true });

    await writeFile(
      path.join(sourceRepo, "package.json"),
      JSON.stringify({ name: "altus", version: "5.12.0" }, null, 2)
    );
    await writeFile(path.join(sourceRepo, "forge.config.ts"), "export default {};\n");
    await writeFile(path.join(sourceRepo, "public", "assets", "icons", "icon.png"), "SOURCE-REPO-ICON");

    const buildCounterFile = path.join(sandbox, "build-counter");
    await writeFile(buildCounterFile, "0");

    const fakeCorepack = path.join(shimDir, "corepack");
    await writeFile(
      fakeCorepack,
      `#!/usr/bin/env sh
set -eu
printf '%s\\n' "$*" >> '${buildLog}'
if [ "$1" = "yarn" ] && [ "$2" = "make" ]; then
  count="$(cat '${buildCounterFile}')"
  count=$((count + 1))
  printf '%s' "$count" > '${buildCounterFile}'
  mkdir -p out/make
  cat > out/make/Altus-5.12.0.AppImage <<APPIMAGE
#!/usr/bin/env sh
if [ "\\\${1:-}" = "--appimage-extract" ]; then exit 1; fi
printf 'MARKER=source-build-%s EXTRACT=%s ARGS=%s\\n' "$count" "\\\${APPIMAGE_EXTRACT_AND_RUN:-unset}" "\\$*"
APPIMAGE
  chmod 755 out/make/Altus-5.12.0.AppImage
fi
`
    );
    await chmod(fakeCorepack, 0o755);

    const env = {
      ...process.env,
      HOME: home,
      XDG_DATA_HOME: path.join(home, ".local", "share"),
      PATH: `${shimDir}:${process.env.PATH ?? ""}`,
    };

    // 1. Fresh install from local checkout detected via PWD
    const first = await runCommand("sh", [scriptPath, "--from-source"], {
      cwd: sourceRepo,
      env,
    });
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout).toContain("Building Altus 5.12.0 from source");
    expect(first.stdout).toContain("Altus 5.12.0 has been installed!");

    const logged = (await readFile(buildLog, "utf8")).trim().split("\n");
    expect(logged).toEqual([
      "yarn install --immutable",
      "yarn make --platform linux",
    ]);

    const installedBin = path.join(home, ".local", "bin", "altus");
    const installedIcon = path.join(
      home,
      ".local",
      "share",
      "icons",
      "hicolor",
      "256x256",
      "apps",
      "altus.png"
    );
    expect(await readFile(installedIcon, "utf8")).toBe("SOURCE-REPO-ICON");

    const launch1 = await execFileAsync(installedBin, [], {
      env: { ...env, APPIMAGE_EXTRACT_AND_RUN: "0" },
    });
    expect(launch1.stdout.trim()).toBe("MARKER=source-build-1 EXTRACT=0 ARGS=");

    // 2. Re-running --from-source always rebuilds and updates in place even with same version
    const second = await runCommand("sh", [scriptPath, "--source-dir", sourceRepo], {
      cwd: sandbox,
      env,
    });
    expect(second.code, second.stderr).toBe(0);
    expect(second.stdout).toContain("Altus 5.12.0 has been updated!");

    const launch2 = await execFileAsync(installedBin, [], {
      env: { ...env, APPIMAGE_EXTRACT_AND_RUN: "0" },
    });
    expect(launch2.stdout.trim()).toBe("MARKER=source-build-2 EXTRACT=0 ARGS=");
  });

  it("clones and builds a requested version with piped --from-source --version", async () => {
    const sandbox = await createSandbox();
    const home = path.join(sandbox, "home");
    const gitRepo = path.join(sandbox, "remote-altus.git");
    const shimDir = path.join(sandbox, "shims");
    await mkdir(path.join(gitRepo, "public", "assets", "icons"), { recursive: true });
    await mkdir(shimDir, { recursive: true });

    await writeFile(
      path.join(gitRepo, "package.json"),
      JSON.stringify({ name: "altus", version: "5.11.0" }, null, 2)
    );
    await writeFile(path.join(gitRepo, "forge.config.ts"), "export default {};\n");
    await writeFile(path.join(gitRepo, "public", "assets", "icons", "icon.png"), "CLONED-ICON");

    const gitEnv = {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    };
    await execFileAsync("git", ["init", "-q"], { cwd: gitRepo, env: gitEnv });
    await execFileAsync("git", ["add", "."], { cwd: gitRepo, env: gitEnv });
    await execFileAsync("git", ["commit", "-q", "-m", "v5.11.0"], { cwd: gitRepo, env: gitEnv });
    await execFileAsync("git", ["tag", "-a", "5.11.0", "-m", "v5.11.0"], { cwd: gitRepo, env: gitEnv });

    const fakeCorepack = path.join(shimDir, "corepack");
    await writeFile(
      fakeCorepack,
      `#!/usr/bin/env sh
set -eu
if [ "$1" = "yarn" ] && [ "$2" = "make" ]; then
  mkdir -p out/make
  cat > out/make/Altus-5.11.0.AppImage <<'APPIMAGE'
#!/usr/bin/env sh
if [ "\${1:-}" = "--appimage-extract" ]; then exit 1; fi
printf 'MARKER=cloned-5.11.0\\n'
APPIMAGE
  chmod 755 out/make/Altus-5.11.0.AppImage
fi
`
    );
    await chmod(fakeCorepack, 0o755);

    const scriptContent = await readFile(scriptPath, "utf8");
    const env = {
      ...process.env,
      HOME: home,
      XDG_DATA_HOME: path.join(home, ".local", "share"),
      ALTUS_GIT_URL: `file://${gitRepo}`,
      PATH: `${shimDir}:${process.env.PATH ?? ""}`,
    };

    const result = await runCommand("sh", ["-s", "--", "--from-source", "--version", "v5.11.0"], {
      cwd: sandbox,
      input: scriptContent,
      env,
    });
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain("Cloning Altus source (5.11.0)");
    expect(result.stdout).toContain("Altus 5.11.0 has been installed!");

    const installedBin = path.join(home, ".local", "bin", "altus");
    const launch = await execFileAsync(installedBin, [], {
      env: { ...env, APPIMAGE_EXTRACT_AND_RUN: "0" },
    });
    expect(launch.stdout.trim()).toBe("MARKER=cloned-5.11.0");

    // Reject invalid flag combinations
    const invalidCombo = await runCommand("sh", [scriptPath, "--file", "a.AppImage", "--from-source"], {
      env,
    });
    expect(invalidCombo.code).not.toBe(0);
    expect(invalidCombo.stderr).toContain("Cannot combine --file with --from-source");

    const invalidSrc = await runCommand("sh", [scriptPath, "--source-dir", sandbox], { env });
    expect(invalidSrc.code).not.toBe(0);
    expect(invalidSrc.stderr).toContain("not an Altus source checkout");
  });
});
