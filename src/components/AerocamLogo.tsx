import React from "react";

interface Props {
  className?: string;
}

export const AerocamLogo: React.FC<Props> = ({ className = "w-5 h-5" }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="29" fill="#0B0E14" stroke="#00F0FF" strokeWidth="3" />
    <circle cx="32" cy="32" r="24.5" stroke="#8B5CF6" strokeWidth="1.75" />
    <path
      d="M32 13L47 48H40.5L32 27.5L23.5 48H17L32 13Z"
      fill="#00F0FF"
    />
    <rect x="23" y="34.5" width="18" height="4.5" rx="2.25" fill="#00F0FF" />
    <circle cx="32" cy="36.75" r="3.5" fill="#0B0E14" stroke="#8B5CF6" strokeWidth="1.2" />
    <circle cx="32" cy="36.75" r="1.4" fill="#00F0FF" />
  </svg>
);
