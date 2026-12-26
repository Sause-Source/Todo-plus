import type { KeyboardEvent } from 'react';
import type { Item } from '../todo/items';
import { formatMinutes } from '../todo/time';
import { Icon } from './Icon';

interface ItemListProps {
  items: Item[];
  /** いま書いた項目。少しの間、目立たせる */
  newId: string | null;
  onEdit: (item: Item) => void;
  onDelete: (item: Item) => void;
  /** 一番上の行で ↑ を押した */
  onUp: () => void;
}

/** 行の中の部品。フォーカスを移すときに、この id で探す */
export const nameButtonId = (itemId: string) => `name-${itemId}`;
export const deleteButtonId = (itemId: string) => `delete-${itemId}`;

export function ItemList({ items, newId, onEdit, onDelete, onUp }: ItemListProps) {
  const moveFocus = (event: KeyboardEvent, index: number, idOf: (itemId: string) => string) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const next = items[index + (event.key === 'ArrowUp' ? -1 : 1)];
    if (next) document.getElementById(idOf(next.id))?.focus();
    else if (event.key === 'ArrowUp') onUp();
  };

  return (
    <ul aria-label="やりたいこと">
      {items.map((item, index) => {
        const { name, minutes, estimated } = item.content;
        return (
          <li key={item.id} data-id={item.id} className={item.id === newId ? 'row new' : 'row'}>
            <button
              type="button"
              id={nameButtonId(item.id)}
              className="row-name"
              title="名前や時間を直す"
              aria-haspopup="dialog"
              onClick={() => onEdit(item)}
              onKeyDown={(event) => moveFocus(event, index, nameButtonId)}
            >
              <span className="name">{name}</span>
              <span className="time">
                {estimated && <small>仮 </small>}
                {formatMinutes(minutes)}
              </span>
            </button>
            <button
              type="button"
              id={deleteButtonId(item.id)}
              className="delete"
              title="削除"
              aria-label={`${name}を削除`}
              onClick={() => onDelete(item)}
              onKeyDown={(event) => moveFocus(event, index, deleteButtonId)}
            >
              <Icon name="trash" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
