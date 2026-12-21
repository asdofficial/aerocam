import React, { useEffect } from "react";
import { LayoutGrid, X } from "lucide-react";
import { UI_PRESET_META, type UiPreset } from "../types";

interface Props {
  current: UiPreset;
  onSelect: (preset: UiPreset) => void;
  onClose: () => void;
}

export const LayoutSwitcherModal: React.FC<Props> = ({ current, onSelect, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Choose UI Layout"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#121318] border border-white/15 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <LayoutGrid className="w-4 h-4 text-sky-400" />
            <span>Choose UI Layout</span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close layout switcher"
            title="Close (Esc)"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          {UI_PRESET_META.map((item, idx) => {
            const active = current === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between cursor-pointer ${
                  active
                    ? "bg-sky-500/15 border-sky-400/60 text-white"
                    : "bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]"
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">{item.name}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{item.desc}</div>
                </div>
                <kbd className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/40 border border-white/10 text-slate-400">
                  Ctrl+{idx + 1}
                </kbd>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
