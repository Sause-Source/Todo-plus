import { useEffect, useState } from 'react';
import { Icon } from './Icon';

const TOAST_MS = 10_000;
export const UNDO_BUTTON_ID = 'undo';

interface ToastProps {
  message: string;
  onUndo?: () => void;
  /** 「元に戻す」のほかに出すボタン */
  action?: { label: string; run: () => void };
  onClose: () => void;
}

/** 操作の結果と「元に戻す」。読み上げは、App の role="status" で伝える */
export function Toast({ message, onUndo, action, onClose }: ToastProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(onClose, TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [paused, onClose]);

  return (
    <div
      className="toast"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <p>{message}</p>
      {onUndo && (
        <button type="button" id={UNDO_BUTTON_ID} className="button undo" onClick={onUndo}>
          元に戻す
        </button>
      )}
      {action && (
        <button type="button" className="button undo" onClick={action.run}>
          {action.label}
        </button>
      )}
      <button type="button" className="button" aria-label="閉じる" onClick={onClose}>
        <Icon name="x" small />
      </button>
    </div>
  );
}
