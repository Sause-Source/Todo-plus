import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  type Draft,
  draftError,
  isDirty,
  keepWordAsName,
  leaveDraftField,
  readDraft,
  stepDraft,
  typeDraftField,
  typeDraftText,
} from '../todo/draft';
import type { ContentInput } from '../todo/items';
import { ErrorText } from './ErrorText';
import { handleFormEnter, isComposing, keepFocusOnPress } from './forms';
import { TimeField } from './TimeField';
import { useIsPhone } from './useIsPhone';
import { getVisibleArea, watchVisibleArea } from './visibleArea';

const ERROR_ID = 'add-error';
const MIN_PANEL_HEIGHT = 96;

interface AddFormProps {
  draft: Draft;
  /** 部品が開いているか */
  open: boolean;
  textRef: RefObject<HTMLInputElement | null>;
  onDraft: (draft: Draft) => void;
  onOpen: (open: boolean) => void;
  onAdd: (input: ContentInput) => void;
  /** 欄が空のときに ↓ を押した */
  onDown: () => void;
}

export function AddForm(props: AddFormProps) {
  const { draft, open, textRef, onDraft, onOpen, onAdd, onDown } = props;
  const isPhone = useIsPhone();
  const formRef = useRef<HTMLFormElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const focusTime = useRef(false);
  const [showErrors, setShowErrors] = useState(false);

  const reading = readDraft(draft);
  const { word } = reading;
  const error = showErrors ? draftError(draft) : null;
  const panelOpen = open && isDirty(draft);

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
    if (focusTime.current) {
      focusTime.current = false;
      timeRef.current?.focus();
    }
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
      onAdd({ name: reading.name, minutes: reading.minutes, estimated: reading.estimated });
      return;
    }
    setShowErrors(true);
    onOpen(true);
    if (found.where === 'text') textRef.current?.focus();
    else focusTime.current = true;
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
            {draft.text.slice(0, word?.start)}
            {word && <mark>{word.text}</mark>}
            {word && draft.text.slice(word.end)}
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
          <TimeField
            field={draft.time.field}
            reading={reading}
            showError={error?.where === 'time'}
            inputRef={timeRef}
            onType={(text) => change(typeDraftField(draft, text))}
            onLeave={() => {
              if (draft.time.field === null) return;
              onDraft(leaveDraftField(draft));
              if (reading.error) setShowErrors(true);
            }}
            onStep={(direction) => change(stepDraft(draft, direction))}
          />
          {word && (
            <div className="restore">
              名前に戻す
              <button
                type="button"
                className="button plain"
                aria-label={`「${word.text}」を名前に戻す`}
                onClick={() => {
                  change(keepWordAsName(draft));
                  textRef.current?.focus();
                }}
              >
                <span>{word.text}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
