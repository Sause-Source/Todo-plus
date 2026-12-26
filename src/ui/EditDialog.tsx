import { useRef, useState } from 'react';
import { type ContentInput, type Item, sameInput } from '../todo/items';
import { type Parts, partsOf, readParts, toInput } from '../todo/parts';
import { Dialog } from './Dialog';
import { ErrorText } from './ErrorText';
import { handleFormEnter, keepFocusOnPress } from './forms';
import { PartsFields } from './PartsFields';

const NAME_ERROR_ID = 'edit-name-error';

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
  const nameRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const saved = useRef<ContentInput>(original);
  const [name, setName] = useState(original.name);
  const [parts, setParts] = useState(() => partsOf(original));
  const [nameError, setNameError] = useState(false);
  const [wrong, setWrong] = useState<'time' | 'end' | null>(null);
  const reading = readParts(parts);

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
    <Dialog
      label="直す"
      className="edit"
      openerId={openerId}
      onOpen={(dialog) => {
        // 指で使う端末では、開いただけでキーボードを出さない
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
          const input = nameRef.current;
          input?.focus({ preventScroll: true });
          input?.setSelectionRange(input.value.length, input.value.length);
        } else {
          dialog.focus({ preventScroll: true });
        }
      }}
      onClose={close}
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
    </Dialog>
  );
}
