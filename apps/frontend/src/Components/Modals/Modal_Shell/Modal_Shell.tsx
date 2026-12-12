import { useEffect, useRef, type ReactNode } from 'react';

interface Modal_Shell_Props {
  overlayClassName: string;
  className: string;
  onClose?: () => void;
  busy?: boolean;
  label?: string;
  labelledBy?: string;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openShells: HTMLDivElement[] = [];

const focusableInside = (panel: HTMLElement) =>
  Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.offsetParent !== null);

const keepTabInside = (event: KeyboardEvent, panel: HTMLElement) => {
  const items = focusableInside(panel);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (!panel.contains(active)) return;
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
};

const Modal_Shell = ({ overlayClassName, className, onClose, busy = false, label, labelledBy, children }: Modal_Shell_Props) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    closeRef.current = onClose && !busy ? onClose : null;
  });

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previous = document.activeElement as HTMLElement | null;
    openShells.push(panel);
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });

    const handleKey = (event: KeyboardEvent) => {
      if (openShells[openShells.length - 1] !== panel) return;
      if (event.key === 'Tab') keepTabInside(event, panel);
      if (event.key === 'Escape' && !event.defaultPrevented && closeRef.current) {
        event.preventDefault();
        closeRef.current();
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      openShells.splice(openShells.indexOf(panel), 1);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className={overlayClassName} onClick={() => closeRef.current?.()}>
      <div
        ref={panelRef}
        className={className}
        role='dialog'
        aria-modal='true'
        aria-label={label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};

export default Modal_Shell;
