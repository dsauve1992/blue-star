import { useEffect, useRef, useState } from "react";
import { MoreVertical } from "lucide-react";

interface MemberActionMenuProps {
  ticker: string;
  disabled: boolean;
  onRemove: () => void;
}

export function MemberActionMenu({
  ticker,
  disabled,
  onRemove,
}: MemberActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node))
        setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative ml-auto shrink-0">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-label={`More actions for ${ticker}`}
        onClick={() => setIsOpen((open) => !open)}
        className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-600/50 dark:hover:text-slate-100"
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {isOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1 w-44 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg dark:border-slate-600/50 dark:bg-slate-900"
        >
          <button
            type="button"
            role="menuitem"
            disabled={disabled}
            onClick={() => {
              onRemove();
              setIsOpen(false);
            }}
            className="w-full px-3 py-2 text-left text-sm text-danger-700 transition-colors hover:bg-danger-50 disabled:opacity-50 dark:text-danger-400 dark:hover:bg-danger-950"
          >
            Remove from cluster
          </button>
        </div>
      )}
    </div>
  );
}
