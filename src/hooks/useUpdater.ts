import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "latest"
  | "available"
  | "downloading"
  | "confirm_unsigned"
  | "error";

export interface UpdateCheckResult {
  available: boolean;
  current_version: string;
  latest_version: string;
  installer_name: string | null;
  has_sha256_sidecar: boolean;
  release_url: string | null;
}

export interface PreparedUpdateInfo {
  version: string;
  installer_name: string;
  sha256: string;
  authenticode_status: string;
  requires_unsigned_confirmation: boolean;
}

export function getShortVersion(raw: string): string {
  const cleaned = raw.split("|")[0].trim().replace(/^v/i, "");
  return cleaned || "0.0.0";
}

export function useUpdater(currentVersion: string) {
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [latestVersion, setLatestVersion] = useState<string>("");
  const [hasSha256Sidecar, setHasSha256Sidecar] = useState<boolean>(false);
  const [preparedInfo, setPreparedInfo] = useState<PreparedUpdateInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const autoCheckedRef = useRef(false);

  const checkForUpdate = useCallback(
    async (silent = false) => {
      if (status === "checking" || status === "downloading") return;
      if (!silent) setStatus("checking");
      setErrorMsg("");

      try {
        const res = await invoke<UpdateCheckResult>("check_for_update");
        if (res.available) {
          setLatestVersion(getShortVersion(res.latest_version));
          setHasSha256Sidecar(res.has_sha256_sidecar);
          setStatus("available");
        } else if (!silent) {
          setStatus("latest");
          setTimeout(() => {
            setStatus((prev) => (prev === "latest" ? "idle" : prev));
          }, 3000);
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
          setStatus("error");
        }
      }
    },
    [status]
  );

  const installUpdate = useCallback(async () => {
    if (status === "downloading") return;
    setStatus("downloading");
    setErrorMsg("");
    try {
      const prepared = await invoke<PreparedUpdateInfo>("prepare_update");
      setPreparedInfo(prepared);
      if (prepared.requires_unsigned_confirmation) {
        setStatus("confirm_unsigned");
      } else {
        await invoke("launch_prepared_update", { allowUnsigned: false });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  }, [status]);

  const confirmUnsignedInstall = useCallback(async () => {
    if (!preparedInfo) return;
    setStatus("downloading");
    setErrorMsg("");
    try {
      await invoke("launch_prepared_update", { allowUnsigned: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  }, [preparedInfo]);

  const cancelUnsignedInstall = useCallback(() => {
    setPreparedInfo(null);
    setStatus("available");
  }, []);

  useEffect(() => {
    if (autoCheckedRef.current || !currentVersion) return;
    const t = setTimeout(() => {
      autoCheckedRef.current = true;
      void checkForUpdate(true);
    }, 2500);
    return () => clearTimeout(t);
  }, [currentVersion, checkForUpdate]);

  return {
    status,
    currentVersion: getShortVersion(currentVersion),
    latestVersion,
    hasSha256Sidecar,
    preparedInfo,
    errorMsg,
    checkForUpdate,
    installUpdate,
    confirmUnsignedInstall,
    cancelUnsignedInstall,
  };
}
