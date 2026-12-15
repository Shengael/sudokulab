import { useId, useRef, type ReactNode } from "react";

export function Popup({ title, disabled, children, onOpenChange, icon, primary }: {
  title: string;
  disabled?: boolean;
  primary?: boolean;
  onOpenChange?: (open: boolean) => void;
  icon?: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  function close() { panel.current?.close(); }

  return <>
    <button className={primary ? "primary" : undefined} ref={trigger} type="button" aria-haspopup="dialog" disabled={disabled} onClick={() => { panel.current?.showModal(); onOpenChange?.(true); }}>
      {icon}{title}
    </button>
    <dialog ref={panel} className="popup" aria-labelledby={titleId} onClose={() => { trigger.current?.focus(); onOpenChange?.(false); }}>
      <div className="popup-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" onClick={close}>Fermer</button>
      </div>
      {children(close)}
    </dialog>
  </>;
}
