"use client";

/** Modal window on the native <dialog>: focus trap, Esc and backdrop included. */

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { IconButton } from "./controls";

/** Mount it to open it; unmounting closes it. */
export function Dialog({
  title,
  onClose,
  actions,
  className = "",
  children,
}: {
  title: string;
  onClose: () => void;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className={`panel m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-none overflow-hidden p-0 text-zinc-100 backdrop:bg-black/60 open:flex open:flex-col ${className}`}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-line py-1.5 pl-4 pr-1.5">
        <h2 className="mr-auto text-base font-semibold text-white">{title}</h2>
        {actions}
        <IconButton icon={X} label="Close" onClick={onClose} />
      </header>
      {children}
    </dialog>
  );
}
