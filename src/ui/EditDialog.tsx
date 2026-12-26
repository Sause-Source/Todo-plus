import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type ContentInput, type Item, sameInput } from '../todo/items';
import { type Parts, partsOf, readParts, toInput } from '../todo/parts';
import { ErrorText } from './ErrorText';
import { handleFormEnter, isComposing, keepFocusOnPress } from './forms';
import { PartsFields } from './PartsFields';
import { getVisibleArea, watchVisibleArea } from './visibleArea';

const NAME_ERROR_ID = 'edit-name-error';
const GAP = 8;

export interface EditResult {
  /** 閉じたときの内容。使えない値は、前の値に戻してある。日付は入れない */
  content: ContentInput;
  changed: boolean;
  /** 使えない値のままだった欄の名前 */
  unusable: string[];
}

interface EditDialogProps {
  /** 開いたときの項目。編集の途中に届いた変更では、差し替えない */
  item: Item;
  /** 押したボタンの id。PC では、その近くに開く */
  openerId: string;
  suggestStart: (minutes: number) => number;
  /** 変えるたびに呼ぶ。閉じる前にページが終わっても、内容が残るようにする */
  onChange: (content: ContentInput) => void;
  onClose: (result: EditResult) => void;
}

/** 日付を除いた、いまの内容 */
const inputOf = ({ content }: Item) => toInput(content.name, readParts(partsOf(content)));

export function EditDialog(props: EditDialogProps) {
  const { item, openerId, suggestStart, onChange, onClose } = props;
  const [original] = useState(() => inputOf(item));
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const saved = useRef<ContentInput>(original);
  const [name, setName] = useState(original.name);
  const [parts, setParts] = useState(() => partsOf(original));
  const [nameError, setNameError] = useState(false);
  const [wrong, setWrong] = useState<'time' | 'end' | null>(null);
  const reading = readParts(parts);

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
    const left = Math.max(GAP, Math.min(row.left, window.innerWidth - width - GAP));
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

  const update = (nextName: string, nextParts: Parts) => {
    setName(nextName);
    setParts(nextParts);
    const next = readParts(nextParts);
    let input = toInput(nextName.trim() || original.name, next);
    if (next.endError) {
      // 時刻が使えない間は、前の時刻と長さのままにする
      const { start, minutes, estimated } = saved.current;
      input = { ...input, start, minutes, estimated };
      if (start === undefined) delete input.repeat;
    }
    if (sameInput(input, saved.current)) return;
    saved.current = input;
    onChange(input);
  };

  /** 使えない値のままの、時刻か時間の欄の名前 */
  const unusableTiming = () => {
    if (!reading.endError) return [];
    if (parts.clock.end !== null) return ['おわりの時刻'];
    return [parts.clock.start === saved.current.start ? '時間' : '時刻'];
  };
  const close = () => {
    onClose({
      content: saved.current,
      changed: !sameInput(saved.current, original),
      unusable: [
        ...(nameRef.current?.value.trim() ? [] : ['名前']),
        ...(reading.error ? ['時間'] : unusableTiming()),
      ],
    });
  };

  const submit = () => {
    const emptyName = !name.trim();
    const wrongPart = reading.error ? 'time' : reading.endError ? 'end' : null;
    setNameError(emptyName);
    setWrong(wrongPart);
    if (emptyName) nameRef.current?.focus();
    else if (wrongPart) (wrongPart === 'time' ? timeRef : endRef).current?.focus();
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
                update(event.target.value, parts);
              }}
            />
            <button type="button" className="button sub" onClick={close}>
              閉じる
            </button>
          </div>
          {nameError && <ErrorText id={NAME_ERROR_ID} message="名前を書いてください" />}
          <PartsFields
            parts={parts}
            reading={reading}
            wrong={wrong}
            timeRef={timeRef}
            endRef={endRef}
            suggestStart={suggestStart}
            onTouch={(_, change) => {
              setWrong(null);
              update(name, change(parts));
            }}
            onLeaveWrongTime={() => setWrong('time')}
          />
        </form>
      </div>
    </>
  );
}
