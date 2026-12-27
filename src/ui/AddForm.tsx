import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { repeatLabel } from '../todo/days';
import {
  type Draft,
  draftError,
  isDirty,
  keepWordAsName,
  readDraft,
  touchParts,
  typeDraftText,
} from '../todo/draft';
import { type ContentInput, findWritten, type Item, isTask } from '../todo/items';
import { toInput } from '../todo/parts';
import { formatMinutes } from '../todo/time';
import { ChooseSwitch } from './ChooseSwitch';
import { ErrorText } from './ErrorText';
import { handleFormEnter, isComposing, keepFocusOnPress } from './forms';
import { PartsFields } from './PartsFields';
import { useIsPhone } from './useIsPhone';
import { getVisibleArea, watchVisibleArea } from './visibleArea';

const ERROR_ID = 'add-error';
const MIN_PANEL_HEIGHT = 96;

interface AddFormProps {
  draft: Draft;
  items: Item[];
  /** 部品が開いているか */
  open: boolean;
  textRef: RefObject<HTMLInputElement | null>;
  onDraft: (draft: Draft) => void;
  onOpen: (open: boolean) => void;
  onAdd: (input: ContentInput) => void;
  /** もう書いてあるものの「今日やる」を切り替えた */
  onChoose: (item: Item) => void;
  /** 「時刻を決める」を初めて入れたときのはじまり */
  suggestStart: (minutes: number) => number;
  /** 欄が空のときに ↓ を押した */
  onDown: () => void;
}

export function AddForm(props: AddFormProps) {
  const { draft, items, open, textRef, onDraft, onOpen, onAdd, onChoose } = props;
  const { suggestStart, onDown } = props;
  const isPhone = useIsPhone();
  const formRef = useRef<HTMLFormElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const focusNext = useRef<'time' | 'end' | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const reading = readDraft(draft);
  const error = showErrors ? draftError(draft) : null;
  const panelOpen = open && isDirty(draft);
  const written = panelOpen ? findWritten(items, reading.name) : [];

  // 部品を、見えている範囲に収める
  const fitPanel = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const room = getVisibleArea().bottom - panel.getBoundingClientRect().top - 8;
    panel.style.maxHeight = `${Math.max(MIN_PANEL_HEIGHT, room)}px`;
  }, []);
  useLayoutEffect(() => {
    fitPanel();
    if (highlightRef.current && textRef.current) {
      highlightRef.current.scrollLeft = textRef.current.scrollLeft;
    }
    if (focusNext.current) (focusNext.current === 'time' ? timeRef : endRef).current?.focus();
    focusNext.current = null;
  });
  useEffect(() => watchVisibleArea(fitPanel), [fitPanel]);

  useEffect(() => {
    if (!panelOpen) return;
    const closeIfOutside = (event: Event) => {
      if (!formRef.current?.contains(event.target as Node)) onOpen(false);
    };
    document.addEventListener('pointerdown', closeIfOutside);
    document.addEventListener('focusin', closeIfOutside);
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside);
      document.removeEventListener('focusin', closeIfOutside);
    };
  }, [panelOpen, onOpen]);

  const change = (next: Draft) => {
    setShowErrors(false);
    onDraft(next);
  };

  const submit = () => {
    const found = draftError(draft);
    if (!found) {
      setShowErrors(false);
      onAdd(toInput(reading.name, reading));
      return;
    }
    setShowErrors(true);
    onOpen(true);
    if (found.where === 'text') textRef.current?.focus();
    else focusNext.current = found.where;
  };

  const invalidText = error?.where === 'text';
  return (
    <form
      ref={formRef}
      className="add"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onMouseDown={keepFocusOnPress}
      onKeyDown={(event) => {
        handleFormEnter(event);
        if (event.key === 'Escape' && !isComposing(event) && panelOpen) {
          onOpen(false);
          textRef.current?.focus();
        }
      }}
    >
      <div className="add-line">
        <div className="add-box">
          <div className="highlight" aria-hidden="true" ref={highlightRef}>
            {reading.words.map((word, i) => (
              <Fragment key={word.from}>
                {draft.text.slice(reading.words[i - 1]?.to ?? 0, word.from)}
                <mark>{word.text}</mark>
              </Fragment>
            ))}
            {draft.text.slice(reading.words.at(-1)?.to ?? 0)}
          </div>
          <input
            ref={textRef}
            className="input"
            maxLength={140}
            autoComplete="off"
            enterKeyHint="done"
            aria-label="やりたいことを書く"
            aria-invalid={invalidText}
            aria-describedby={invalidText ? ERROR_ID : undefined}
            placeholder={isPhone ? 'やりたいことを書く' : 'やりたいことを書く　例: 洗濯 40分'}
            value={draft.text}
            onChange={(event) => {
              change(typeDraftText(draft, event.target.value));
              onOpen(true);
            }}
            onClick={() => onOpen(true)}
            onScroll={(event) => {
              if (highlightRef.current) {
                highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && !isComposing(event) && !isDirty(draft)) {
                event.preventDefault();
                onDown();
              }
            }}
          />
        </div>
        <button type="submit" className={draft.text ? 'button primary' : 'button sub'}>
          追加
        </button>
      </div>
      {invalidText && <ErrorText id={ERROR_ID} message={error.message} />}
      {panelOpen && (
        <div className="panel" ref={panelRef}>
          <PartsFields
            parts={reading.parts}
            reading={reading}
            wrong={error?.where ?? null}
            timeRef={timeRef}
            endRef={endRef}
            suggestStart={suggestStart}
            onTouch={(kind, update) => change(touchParts(draft, kind, update))}
            onLeaveWrongTime={() => setShowErrors(true)}
          />
          {reading.words.length > 0 && (
            <div className="restore">
              名前に戻す
              {reading.words.map((word) => (
                <button
                  key={word.from}
                  type="button"
                  className="button plain"
                  aria-label={`「${word.text}」を名前に戻す`}
                  onClick={() => {
                    change(keepWordAsName(draft, word));
                    textRef.current?.focus();
                  }}
                >
                  <span>{word.text}</span>
                </button>
              ))}
            </div>
          )}
          {written.length > 0 && (
            <div className="written" data-enter-submits>
              <span id="written">もう書いてあるもの</span>
              <ul aria-labelledby="written">
                {written.map((item) => (
                  <li key={item.id}>
                    <ChooseSwitch
                      name={item.content.name}
                      checked={isTask(item)}
                      onSwitch={() => onChoose(item)}
                    />
                    <span>
                      {item.content.name}
                      <small>
                        {item.content.estimated && '仮 '}
                        {formatMinutes(item.content.minutes)}
                        {item.content.repeat && `・${repeatLabel(item.content.repeat)}`}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
