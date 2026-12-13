import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function StudioDialog({
  title,
  children,
  onClose,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'studio-dialog no-print ' + className}
      aria-labelledby={id}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button className="studio-tool" aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

// Position from the trigger even when it sits inside a scrollable toolbar.
export function StudioMenu({
  label,
  trigger,
  children,
  className = '',
  testId,
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const panel = menu.current!;
    const rect = anchor.current!.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, rect.left)) + 'px';
    panel.style.top = rect.bottom + 6 + 'px';
    panel.style.maxHeight = 'calc(100dvh - ' + (rect.bottom + 14) + 'px)';
    Array.from(panel.querySelectorAll('button'))
      .find((button) => button.offsetWidth > 0)
      ?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  return (
    <div
      ref={root}
      className={'studio-menu ' + className}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          setOpen(false);
          anchor.current?.focus();
          e.stopPropagation();
        }
        if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          const items = Array.from(menu.current!.querySelectorAll('button:not(:disabled)')).filter(
            (item) => (item as HTMLElement).offsetWidth > 0,
          ) as HTMLButtonElement[];
          items[
            (items.indexOf(document.activeElement as HTMLButtonElement) +
              (e.key === 'ArrowDown' ? 1 : -1) +
              items.length) %
              items.length
          ]?.focus();
        }
      }}
    >
      <button
        ref={anchor}
        className="studio-tool"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-testid={testId}
        title={label}
        aria-label={label}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          className="studio-pop"
          role="group"
          aria-label={label}
          onClick={(e) => {
            if ((e.target as Element).closest('button')) setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
