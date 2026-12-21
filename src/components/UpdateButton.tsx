import React from "react";
import { AlertCircle, Check, Download, RefreshCw } from "lucide-react";
import type { UpdateStatus } from "../hooks/useUpdater";

interface Props {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string;
  errorMsg?: string;
  compact?: boolean;
  onCheck: () => void;
  onInstall: () => void;
}

export const UpdateButton: React.FC<Props> = ({
  status,
  currentVersion,
  latestVersion,
  errorMsg,
  compact = false,
  onCheck,
  onInstall,
}) => {
  if (status === "available") {
    return (
      <button
        onClick={onInstall}
        title={`Download and install Aerocam v${latestVersion}`}
        className={`flex items-center gap-1.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-300 font-semibold cursor-pointer transition ${
          compact ? "p-1.5" : "px-2.5 py-1 text-xs"
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        {!compact && <span>Update v{latestVersion}</span>}
      </button>
    );
  }

  if (status === "downloading") {
    return (
      <button
        disabled
        className={`flex items-center gap-1.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-300 font-medium cursor-wait ${
          compact ? "p-1.5" : "px-2.5 py-1 text-xs"
        }`}
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        {!compact && <span>Updating...</span>}
      </button>
    );
  }

  if (status === "checking") {
    return (
      <button
        disabled
        className={`flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 text-slate-300 ${
          compact ? "p-1.5" : "px-2.5 py-1 text-xs"
        }`}
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
        {!compact && <span>Checking</span>}
      </button>
    );
  }

  if (status === "latest") {
    return (
      <button
        onClick={onCheck}
        title="You are on the latest version"
        className={`flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 cursor-pointer ${
          compact ? "p-1.5" : "px-2.5 py-1 text-xs"
        }`}
      >
        <Check className="w-3.5 h-3.5" />
        {!compact && <span>Latest</span>}
      </button>
    );
  }

  if (status === "error") {
    return (
      <button
        onClick={onCheck}
        title={errorMsg || "Update check failed. Click to retry."}
        className={`flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 cursor-pointer ${
          compact ? "p-1.5" : "px-2.5 py-1 text-xs"
        }`}
      >
        <AlertCircle className="w-3.5 h-3.5" />
        {!compact && <span>Retry</span>}
      </button>
    );
  }

  return (
    <button
      onClick={onCheck}
      title="Check for updates"
      className={`flex items-center gap-1.5 rounded-full bg-black/50 hover:bg-white/10 backdrop-blur-md border border-white/10 text-slate-300 hover:text-white cursor-pointer transition ${
        compact ? "p-1.5" : "px-2.5 py-1 text-xs font-mono"
      }`}
    >
      <RefreshCw className="w-3 h-3 text-sky-400" />
      {!compact && <span>v{currentVersion}</span>}
    </button>
  );
};
