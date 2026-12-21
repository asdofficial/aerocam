import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "latest"
  | "available"
  | "downloading"
  | "error";

const RELEASES_API = "https://api.github.com/repos/asdofficial/aerocam/releases/latest";

function parseSemver(raw: string): [number, number, number] {
  const clean = raw.split("|")[0].trim().replace(/^v/i, "");
  const parts = clean.split(".").map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewer(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

export function getShortVersion(raw: string): string {
  return raw.split("|")[0].trim().replace(/^v/i, "") || "1.0.5";
}

interface ReleaseAsset {
  name?: string;
  browser_download_url?: string;
  digest?: string;
}

export function useUpdater(currentVersion: string) {
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [latestVersion, setLatestVersion] = useState<string>("");
  const [downloadUrl, setDownloadUrl] = useState<string>("");
  const [expectedSha256, setExpectedSha256] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const autoCheckedRef = useRef(false);

  const checkForUpdate = useCallback(
    async (silent = false) => {
      if (status === "checking" || status === "downloading") return;
      if (!silent) setStatus("checking");
      setErrorMsg("");

      try {
        const res = await fetch(RELEASES_API, {
          headers: { Accept: "application/vnd.github+json" },
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const tag = String(data.tag_name || "");
        const assets: ReleaseAsset[] = Array.isArray(data.assets) ? data.assets : [];
        const installer =
          assets.find((a) => a.name?.toLowerCase().endsWith("-setup.exe")) ||
          assets.find((a) => a.name?.toLowerCase().endsWith(".exe"));

        if (tag && installer?.browser_download_url && isNewer(tag, currentVersion)) {
          setLatestVersion(getShortVersion(tag));
          setDownloadUrl(installer.browser_download_url);
          setExpectedSha256(
            typeof installer.digest === "string" && installer.digest.startsWith("sha256:")
              ? installer.digest.slice(7)
              : null
          );
          setStatus("available");
        } else if (!silent) {
          setStatus("latest");
          setTimeout(() => {
            setStatus((prev) => (prev === "latest" ? "idle" : prev));
          }, 3000);
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : "Check failed");
          setStatus("error");
        }
      }
    },
    [currentVersion, status]
  );

  const installUpdate = useCallback(async () => {
    if (!downloadUrl || status === "downloading") return;
    setStatus("downloading");
    setErrorMsg("");
    try {
      await invoke("install_update", { downloadUrl, expectedSha256 });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed");
      setStatus("error");
    }
  }, [downloadUrl, expectedSha256, status]);

  useEffect(() => {
    if (autoCheckedRef.current || !currentVersion) return;
    autoCheckedRef.current = true;
    const t = setTimeout(() => {
      checkForUpdate(true);
    }, 2000);
    return () => clearTimeout(t);
  }, [currentVersion, checkForUpdate]);

  return {
    status,
    currentVersion: getShortVersion(currentVersion),
    latestVersion,
    errorMsg,
    checkForUpdate,
    installUpdate,
  };
}
