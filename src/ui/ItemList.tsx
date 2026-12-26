import type { KeyboardEvent, ReactNode } from 'react';
import { formatDate, repeatLabel } from '../todo/days';
import { type Event, isEvent, type Item, occursOn, spanOf } from '../todo/items';
import { formatClock, formatMinutes } from '../todo/time';
import { Icon } from './Icon';

/** 行の中の部品。フォーカスを移すときに、この id で探す */
export const nameButtonId = (itemId: string) => `name-${itemId}`;
export const deleteButtonId = (itemId: string) => `delete-${itemId}`;
const backButtonId = (itemId: string) => `back-${itemId}`;

/** 一覧に出す順。書いたものは新しい順、予定ははじまりの早い順 */
export function listOrder(items: Item[]): { wishes: Item[]; events: Event[] } {
  return {
    wishes: items.filter((item) => !isEvent(item)),
    events: items.filter(isEvent).sort((a, b) => a.content.start - b.content.start),
  };
}

interface ItemListProps {
  items: Item[];
  /** 今日の日付（`dayOf` の番号） */
  day: number;
  /** いま書いた項目。少しの間、目立たせる */
  newId: string | null;
  onEdit: (item: Item, openerId: string) => void;
  onDelete: (item: Item) => void;
  /** 今日だけ外した予定を戻す */
  onBack: (item: Item) => void;
  /** 一番上の行で ↑ を押した */
  onUp: () => void;
}

export function ItemList(props: ItemListProps) {
  const { items, day, newId, onEdit, onDelete, onBack, onUp } = props;
  const { wishes, events } = listOrder(items);
  const ids = [...wishes, ...events].map((item) => item.id);

  /** ↑↓ で、同じ部品のある隣の行へ移る */
  const moveFocus = (event: KeyboardEvent, id: string, idOf: (itemId: string) => string) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const isUp = event.key === 'ArrowUp';
    const index = ids.indexOf(id);
    const others = isUp ? ids.slice(0, index).reverse() : ids.slice(index + 1);
    for (const other of others) {
      const button = document.getElementById(idOf(other));
      if (!button) continue;
      button.focus();
      return;
    }
    if (isUp) onUp();
  };

  const row = (item: Item, className: string, lead: ReactNode, body: ReactNode) => {
    const { id, content } = item;
    return (
      <li key={id} data-id={id} className={`row ${className} ${id === newId ? 'new' : ''}`}>
        {lead}
        <button
          type="button"
          id={nameButtonId(id)}
          className="row-name"
          title="名前や時間を直す"
          aria-haspopup="dialog"
          onClick={() => onEdit(item, nameButtonId(id))}
          onKeyDown={(event) => moveFocus(event, id, nameButtonId)}
        >
          {body}
        </button>
        <button
          type="button"
          id={deleteButtonId(id)}
          className="delete"
          title="削除"
          aria-label={`${content.name}を削除`}
          onClick={() => onDelete(item)}
          onKeyDown={(event) => moveFocus(event, id, deleteButtonId)}
        >
          <Icon name="trash" />
        </button>
      </li>
    );
  };

  const wishRow = (item: Item) =>
    row(
      item,
      'wish',
      null,
      <>
        <span className="name">{item.content.name}</span>
        <span className="time">
          {item.content.estimated && <small>仮 </small>}
          {formatMinutes(item.content.minutes)}
        </span>
      </>,
    );

  const eventRow = (item: Event) => {
    const { id, content, today } = item;
    const { start, end } = spanOf(item);
    const isToday = occursOn(item, day);
    const isSkipped = isToday && today?.skippedOn === day;
    const note = isSkipped ? '今日は外した' : content.repeat && !isToday && '今日はない';
    // 過ぎた日の予定は、今日のものと見分けられるように、日付を出す
    const once = isToday || content.date === undefined ? '今日だけ' : formatDate(content.date);
    return row(
      item,
      'event',
      isSkipped ? (
        <button
          type="button"
          id={backButtonId(id)}
          className="button back"
          title="今日の時間割に戻す"
          aria-label={`${content.name}を今日に戻す`}
          onClick={() => onBack(item)}
          onKeyDown={(event) => moveFocus(event, id, backButtonId)}
        >
          戻す
        </button>
      ) : (
        <span className="lead">
          <Icon name="calendar" />
        </span>
      ),
      <>
        <span>
          <span className="name">{content.name}</span>
          <span className="when">
            {content.repeat && <Icon name="repeat" small />}
            {content.repeat ? repeatLabel(content.repeat) : once}
          </span>
        </span>
        <span className="time">
          {formatClock(start)}–{formatClock(end)}
          {note && <small>{note}</small>}
        </span>
      </>,
    );
  };

  return (
    <>
      {wishes.length > 0 ? (
        <ul aria-label="やりたいこと">{wishes.map(wishRow)}</ul>
      ) : (
        <div className="empty">
          <strong>思いついたことを、上に書いてください</strong>
          <p>
            今日やるかどうかは、後で選べます。時間が分かるなら「洗濯 40分」のように続けて書けます。
          </p>
        </div>
      )}
      {events.length > 0 && (
        <>
          <h2 className="events-head">時刻の決まった予定</h2>
          <ul aria-label="時刻の決まった予定">{events.map(eventRow)}</ul>
        </>
      )}
    </>
  );
}
