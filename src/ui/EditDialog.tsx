import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { leaveTimeField, readTime, stepTime, type TimeDraft } from '../todo/draft';
import { type ContentInput, type Item, sameInput } from '../todo/items';
import { ErrorText } from './ErrorText';
import { handleFormEnter, isComposing, keepFocusOnPress } from './forms';
import { nameButtonId } from './ItemList';
import { TimeField } from './TimeField';
import { getVisibleArea, watchVisibleArea } from './visibleArea';

const NAME_ERROR_ID = 'edit-name-error';
const GAP = 8;

export interface EditResult {
  /** 閉じたときの内容。使えない値は、前の値に戻してある */
  content: ContentInput;
  changed: boolean;
  /** 使えない値のままだった欄の名前 */
  unusable: string[];
}

interface EditDialogProps {
  /** 開いたときの項目。編集の途中に届いた変更では、差し替えない */
  item: Item;
  /** 変えるたびに呼ぶ。閉じる前にページが終わっても、内容が残るようにする */
  onChange: (content: ContentInput) => void;
  onClose: (result: EditResult) => void;
}

export function EditDialog({ item, onChange, onClose }: EditDialogProps) {
  const original = item.content;
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const saved = useRef<ContentInput>(original);
  const [name, setName] = useState(original.name);
  const [time, setTime] = useState<TimeDraft>({
    minutes: original.estimated ? null : original.minutes,
    field: null,
  });
  const [nameError, setNameError] = useState(false);
  const [showTimeError, setShowTimeError] = useState(false);
  const reading = readTime(time);

  // PC では、押した行のすぐ近くに置く。スマホの位置は CSS が決める。
  // 行の場所は開いたときのものを使い、直している間に行の高さが変わっても動かさない
  const rowRect = useRef<DOMRect>(undefined);
  const findRow = useCallback(() => {
    rowRect.current = document.getElementById(nameButtonId(item.id))?.getBoundingClientRect();
  }, [item.id]);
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
    const top = [below, above].find((y) => y >= highest && y <= lowest);
    const left = Math.max(GAP, Math.min(row.left, window.innerWidth - width - GAP));
    dialog.style.setProperty('--left', `${left}px`);
    dialog.style.setProperty('--top', `${top ?? Math.max(highest, lowest)}px`);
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
  useLayoutEffect(() => {
    // 指で使う端末では、開いただけでキーボードを出さない
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const input = nameRef.current;
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(input.value.length, input.value.length);
    } else {
      dialogRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const update = (nextName: string, nextTime: TimeDraft) => {
    setName(nextName);
    setTime(nextTime);
    const { minutes, estimated } = readTime(nextTime);
    const content = { name: nextName.trim() || original.name, minutes, estimated };
    if (sameInput(content, saved.current)) return;
    saved.current = content;
    onChange(content);
  };
  const changeTime = (next: TimeDraft) => {
    setShowTimeError(false);
    update(name, next);
  };

  const close = () => {
    const { name, minutes, estimated } = saved.current;
    onClose({
      content: { name, minutes, estimated },
      changed: !sameInput(saved.current, original),
      unusable: [
        ...(nameRef.current?.value.trim() ? [] : ['名前']),
        ...(reading.error ? ['時間'] : []),
      ],
    });
  };

  const submit = () => {
    const emptyName = !name.trim();
    setNameError(emptyName);
    setShowTimeError(reading.error !== null);
    if (emptyName) nameRef.current?.focus();
    else if (reading.error) timeRef.current?.focus();
    else close();
  };

  return (
    <>
      <div className="veil" onClick={close} />
      <div
        ref={dialogRef}
        className="panel edit"
        role="dialog"
        aria-modal="true"
        aria-label="直す"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key === 'Escape') close();
          if (event.key !== 'Tab') return;
          const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('input, button')];
          const index = stops.indexOf(document.activeElement as HTMLElement);
          const leaving = event.shiftKey ? index <= 0 : index === stops.length - 1;
          if (!leaving) return;
          event.preventDefault();
          stops.at(event.shiftKey ? -1 : 0)?.focus();
        }}
      >
        <form
          noValidate
          onKeyDown={handleFormEnter}
          onMouseDown={keepFocusOnPress}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="edit-line">
            <input
              ref={nameRef}
              className="input"
              maxLength={140}
              autoComplete="off"
              enterKeyHint="done"
              aria-label="名前"
              aria-invalid={nameError}
              aria-describedby={nameError ? NAME_ERROR_ID : undefined}
              value={name}
              onChange={(event) => {
                setNameError(false);
                update(event.target.value, time);
              }}
            />
            <button type="button" className="button sub" onClick={close}>
              閉じる
            </button>
          </div>
          {nameError && <ErrorText id={NAME_ERROR_ID} message="名前を書いてください" />}
          <TimeField
            field={time.field}
            reading={reading}
            showError={showTimeError}
            inputRef={timeRef}
            onType={(field) => changeTime({ ...time, field })}
            onLeave={() => {
              setTime(leaveTimeField(time));
              if (reading.error) setShowTimeError(true);
            }}
            onStep={(direction) => changeTime(stepTime(time, direction))}
          />
        </form>
      </div>
    </>
  );
}
