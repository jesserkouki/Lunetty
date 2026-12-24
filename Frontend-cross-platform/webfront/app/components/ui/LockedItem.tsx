"use client";

import { LockKeyhole } from "lucide-react";
import { useState, type ReactNode } from "react";

export function LockedItem({
  children,
  ownerOnly = false,
  className = "",
}: {
  children: ReactNode;
  ownerOnly?: boolean;
  className?: string;
}) {
  const [messageVisible, setMessageVisible] = useState(false);
  const message = ownerOnly
    ? "Accès réservé au propriétaire"
    : "Droit non accordé";

  return (
    <div
      aria-disabled="true"
      className={`locked-item ${className}`}
      onBlur={() => setMessageVisible(false)}
      onClick={() => setMessageVisible(true)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setMessageVisible(true);
        }
      }}
      onMouseEnter={() => setMessageVisible(true)}
      onMouseLeave={() => setMessageVisible(false)}
      role="button"
      tabIndex={0}
    >
      <LockKeyhole aria-hidden="true" className="locked-item-icon" size={14} />
      {children}
      {messageVisible && (
        <span className="locked-item-message" role="status">
          {message}
        </span>
      )}
    </div>
  );
}
