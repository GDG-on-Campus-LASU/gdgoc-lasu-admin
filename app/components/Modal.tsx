'use client';

/**
 * A modal built on the native <dialog>.
 *
 * `showModal()` is doing real work here that a div could not: it moves focus
 * into the dialog, traps it there, makes everything behind it inert, and wires
 * Escape — all the accessibility a hand-rolled overlay usually gets wrong.
 *
 * Closing is always routed through `onClose` rather than letting the element
 * close itself, so React state and the DOM cannot disagree about whether the
 * dialog is open.
 */
import { useCallback, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import styles from './Modal.module.css';

interface ModalProps {
  open: boolean;
  title: string;
  /** Shown under the title: who or what is being acted on. */
  subtitle?: string;
  onClose: () => void;
  /** False while a write is in flight, so a half-done action is not abandoned. */
  dismissable?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: 'narrow' | 'wide';
}

export default function Modal({
  open,
  title,
  subtitle,
  onClose,
  dismissable = true,
  children,
  footer,
  width = 'narrow',
}: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;

    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  // Escape fires `cancel`; intercept it so the parent decides.
  const onCancel = useCallback(
    (event: React.SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      if (dismissable) onClose();
    },
    [dismissable, onClose],
  );

  /**
   * A click on the backdrop lands on the dialog element itself — the content
   * sits in a child div, so anything that targets the dialog directly is
   * outside the visible panel.
   */
  const onClick = useCallback(
    (event: React.MouseEvent<HTMLDialogElement>) => {
      if (event.target === dialog.current && dismissable) onClose();
    },
    [dismissable, onClose],
  );

  return (
    <dialog
      ref={dialog}
      className={`${styles.dialog} ${width === 'wide' ? styles.wide : ''}`}
      onCancel={onCancel}
      onClick={onClick}
      aria-labelledby="modal-title"
    >
      <div className={styles.panel}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h2 id="modal-title" className={styles.title}>
              {title}
            </h2>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>

          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            disabled={!dismissable}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </header>

        <div className={styles.body}>{children}</div>

        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </dialog>
  );
}
