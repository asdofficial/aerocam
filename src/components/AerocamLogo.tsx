import React from "react";

interface Props {
  className?: string;
}

export const AerocamLogo: React.FC<Props> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.25"
      y="4.25"
      width="19.5"
      height="15.5"
      rx="4.25"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <circle cx="12" cy="12" r="4.25" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="1.65" fill="currentColor" />
    <circle cx="17.75" cy="8.25" r="1" fill="currentColor" />
  </svg>
);
