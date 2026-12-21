import bundledRelease from "../../public/downloads/android-latest.json";

export interface AndroidReleaseInfo {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  latestUrl: string;
  sizeLabel: string;
  releaseDate: string;
  notes: string[];
}

export const ANDROID_LATEST_FALLBACK: AndroidReleaseInfo = bundledRelease;

function parseVersionParts(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => {
      const m = part.match(/^\d+/);
      return m ? Number(m[0]) : 0;
    });
}

/**
 * Returns true if `latest` is strictly newer than `current` (e.g. 1.0.1 -> 1.1.0).
 */
export function isNewerAndroidVersion(
  current: string | null | undefined,
  latest: string | null | undefined
): boolean {
  if (!current || !latest) return false;
  const curParts = parseVersionParts(current);
  const latParts = parseVersionParts(latest);
  const len = Math.max(curParts.length, latParts.length);
  for (let i = 0; i < len; i++) {
    const a = curParts[i] ?? 0;
    const b = latParts[i] ?? 0;
    if (b > a) return true;
    if (b < a) return false;
  }
  return false;
}

export function resolveAndroidDownloadUrl(apkUrl: string): string {
  if (/^https?:\/\//i.test(apkUrl)) return apkUrl;
  if (typeof window !== "undefined") {
    return `${window.location.origin}${apkUrl.startsWith("/") ? apkUrl : `/${apkUrl}`}`;
  }
  return `https://learnz.cc.cd${apkUrl.startsWith("/") ? apkUrl : `/${apkUrl}`}`;
}

export async function fetchLatestAndroidRelease(): Promise<AndroidReleaseInfo> {
  try {
    const res = await fetch(`/downloads/android-latest.json?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) return ANDROID_LATEST_FALLBACK;
    const data = (await res.json()) as Partial<AndroidReleaseInfo>;
    if (typeof data.versionName !== "string" || typeof data.apkUrl !== "string") {
      return ANDROID_LATEST_FALLBACK;
    }
    return {
      versionCode: typeof data.versionCode === "number" ? data.versionCode : ANDROID_LATEST_FALLBACK.versionCode,
      versionName: data.versionName,
      apkUrl: data.apkUrl,
      latestUrl: typeof data.latestUrl === "string" ? data.latestUrl : data.apkUrl,
      sizeLabel: typeof data.sizeLabel === "string" ? data.sizeLabel : ANDROID_LATEST_FALLBACK.sizeLabel,
      releaseDate: typeof data.releaseDate === "string" ? data.releaseDate : ANDROID_LATEST_FALLBACK.releaseDate,
      notes: Array.isArray(data.notes) && data.notes.length > 0 ? data.notes : ANDROID_LATEST_FALLBACK.notes,
    };
  } catch {
    return ANDROID_LATEST_FALLBACK;
  }
}
