import { nativeImage, type NativeImage } from "electron";
import { readFile, stat } from "node:fs/promises";

const maxIconBytes = 5 * 1024 * 1024;

// Store a small PNG copy, so a chosen file can be moved or deleted afterward.
export async function importTrayIcon(filePath: string): Promise<string> {
  if ((await stat(filePath)).size > maxIconBytes) {
    throw new Error("Tray icon is too large");
  }
  const bytes = await readFile(filePath);
  if (bytes.length > maxIconBytes) throw new Error("Tray icon is too large");
  let image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) throw new Error("Invalid tray icon image");
  const { width, height } = image.getSize();
  const scale = Math.min(1, 256 / Math.max(width, height));
  if (scale < 1) {
    image = image.resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    });
  }
  return image.toDataURL();
}

function loadCustomTrayIcon(customDataUrl: string): NativeImage | null {
  if (
    typeof customDataUrl === "string" &&
    customDataUrl.startsWith("data:image/png;base64,") &&
    customDataUrl.length <= maxIconBytes * 2
  ) {
    try {
      const custom = nativeImage.createFromDataURL(customDataUrl);
      if (!custom.isEmpty()) return custom;
    } catch {
      // Invalid saved images must never make the tray inaccessible.
    }
  }
  return null;
}

export function addNotificationBadge(image: NativeImage): NativeImage {
  const { width, height } = image.getSize();
  if (width <= 0 || height <= 0) return image;
  const source = image.toBitmap();
  if (source.length < width * height * 4) return image;

  const bitmap = Buffer.from(source);
  const minDim = Math.min(width, height);
  const radius = Math.min(minDim / 2, Math.max(2, minDim * 0.2));
  const margin = Math.max(1, Math.round(minDim * 0.03));
  const cx = width - radius - margin;
  const cy = radius + margin;

  const minX = Math.max(0, Math.floor(cx - radius - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + 1));
  const minY = Math.max(0, Math.floor(cy - radius - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + 1));

  // Bright red notification dot in premultiplied BGRA (matching tray-notification.png).
  const dotB = 35;
  const dotG = 35;
  const dotR = 239;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const coverage = Math.max(0, Math.min(1, radius + 0.5 - dist));
      if (coverage <= 0) continue;

      const idx = (y * width + x) * 4;
      const inv = 1 - coverage;
      const dstA = bitmap[idx + 3] / 255;
      const outA = coverage + dstA * inv;

      bitmap[idx] = Math.round(dotB * coverage + bitmap[idx] * inv);
      bitmap[idx + 1] = Math.round(dotG * coverage + bitmap[idx + 1] * inv);
      bitmap[idx + 2] = Math.round(dotR * coverage + bitmap[idx + 2] * inv);
      bitmap[idx + 3] = Math.round(outA * 255);
    }
  }

  const badged = nativeImage.createFromBitmap(bitmap, { width, height });
  return badged.isEmpty() ? image : badged;
}

export function resolveTrayIcon(
  customDataUrl: string,
  fallback: NativeImage,
  platform: NodeJS.Platform,
  badgeFallbackDataUrl = ""
): NativeImage {
  let image = loadCustomTrayIcon(customDataUrl);
  if (!image && badgeFallbackDataUrl) {
    const baseCustom = loadCustomTrayIcon(badgeFallbackDataUrl);
    if (baseCustom) image = addNotificationBadge(baseCustom);
  }
  const resolved = image ?? fallback;
  return platform === "darwin" ? resolved.resize({ width: 16, height: 16 }) : resolved;
}
