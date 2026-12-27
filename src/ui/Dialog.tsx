import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { isComposing } from './forms';
import { getVisibleArea, watchVisibleArea } from './visibleArea';

const GAP = 8;

interface DialogProps {
  label: string;
  className: string;
  /** 押したボタンの id。PC では、その近くに開く */
  openerId: string;
  /** 描く前に、フォーカスを移す。渡された要素は、この枠 */
  onOpen: (dialog: HTMLElement) => void;
  onClose: () => void;
  children: ReactNode;
}

/** 押した部品のすぐ近くに開く枠。Esc と、外を押すで閉じ、Tab は中で輪になる */
export function Dialog({ label, className, openerId, onOpen, onClose, children }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  // PC では、押した行のすぐ近くに置く。スマホの位置は CSS が決める。
  // 行の場所は開いたときのものを使い、直している間に行の高さが変わっても動かさない
  const rowRect = useRef<DOMRect>(undefined);
  const lastTop = useRef<number>(undefined);
  const findRow = useCallback(() => {
    rowRect.current = document.getElementById(openerId)?.getBoundingClientRect();
    lastTop.current = undefined;
  }, [openerId]);
  const place = useCallback(() => {
    const dialog = dialogRef.current;
    const row = rowRect.current;
    if (!dialog || !row) return;
    const { offsetWidth: width, offsetHeight: height } = dialog;
    const below = row.bottom + GAP / 2;
    const above = row.top - height - GAP / 2;
    const visible = getVisibleArea();
    const highest = visible.top + GAP;
    const lowest = visible.bottom - height - GAP;
    // 部品が開いて高くなっても、はみ出す分だけしか動かさない
    const wanted = lastTop.current ?? [below, above].find((y) => y >= highest && y <= lowest);
    const top = Math.max(highest, Math.min(wanted ?? lowest, lowest));
    lastTop.current = top;
    const left = Math.max(visible.left + GAP, Math.min(row.left, visible.right - width - GAP));
    dialog.style.setProperty('--left', `${left}px`);
    dialog.style.setProperty('--top', `${top}px`);
  }, []);
  useLayoutEffect(findRow, [findRow]);
  useLayoutEffect(place);
  useEffect(
    () =>
      watchVisibleArea(() => {
        findRow();
        place();
      }),
    [findRow, place],
  );

  // 描く前にフォーカスを移し、開いてすぐ打った文字を落とさない
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current || !dialogRef.current) return;
    opened.current = true;
    onOpen(dialogRef.current);
  }, [onOpen]);

  return (
    <>
      <div className="veil" onClick={onClose} />
      <div
        ref={dialogRef}
        className={`panel dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key === 'Escape') onClose();
          if (event.key !== 'Tab') return;
          const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('input, button')];
          const index = stops.indexOf(document.activeElement as HTMLElement);
          const leaving = event.shiftKey ? index <= 0 : index === stops.length - 1;
          if (!leaving) return;
          event.preventDefault();
          stops.at(event.shiftKey ? -1 : 0)?.focus();
        }}
      >
        {children}
      </div>
    </>
  );
}
