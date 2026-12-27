import { type KeyboardEvent, memo, type ReactNode, useSyncExternalStore } from 'react';
import { formatDate, repeatLabel } from '../todo/days';
import { type Event, isEvent, isTask, type Item, occursOn, spanOf } from '../todo/items';
import type { Plan } from '../todo/plan';
import { formatClock, formatMinutes } from '../todo/time';
import { ChooseSwitch } from './ChooseSwitch';
import { type Clock, minuteOn } from './clock';
import { Icon, type IconName } from './Icon';

/** 行の中の部品。フォーカスを移すときに、この id で探す */
export const chooseSwitchId = (itemId: string) => `choose-${itemId}`;
export const nameButtonId = (itemId: string) => `name-${itemId}`;
export const deleteButtonId = (itemId: string) => `delete-${itemId}`;
const backButtonId = (itemId: string) => `back-${itemId}`;
const PART_IDS = [chooseSwitchId, nameButtonId, deleteButtonId, backButtonId];

/** 一覧に出す順。書いたものは新しい順、予定ははじまりの早い順 */
export function listOrder(items: Item[]): { wishes: Item[]; events: Event[] } {
  return {
    wishes: items.filter((item) => !isEvent(item)),
    events: items.filter(isEvent).sort((a, b) => a.content.start - b.content.start),
  };
}

/** 時間の下に出す、今日の時間割での様子 */
interface Note {
  text: string;
  tone: 'plain' | 'unfit' | 'late';
}
const NOTE_ICONS: Partial<Record<Note['tone'], IconName>> = { unfit: 'warn', late: 'clock' };

function notesOf(wishes: Item[], { tasks, room }: Plan): (Note | null)[] {
  const planned = new Map(tasks.map((task) => [task.item.id, task]));
  return wishes.map((item) => {
    const task = planned.get(item.id);
    // 選ぶ前でも、いまの空きに入らないと分かるようにする
    if (item.today?.done) return null;
    if (!task) return item.content.minutes > room ? { text: '入らない', tone: 'plain' } : null;
    if (task.start === null) return { text: '入らない', tone: 'unfit' };
    if (task.state === 'late') return { text: '過ぎました', tone: 'late' };
    return { text: `${formatClock(task.start)}から`, tone: 'plain' };
  });
}

interface RowActions {
  onChoose: (item: Item) => void;
  onEdit: (item: Item, openerId: string) => void;
  onDelete: (item: Item) => void;
  /** 今日だけ外した予定を戻す */
  onBack: (item: Item) => void;
}

interface RowProps extends Pick<RowActions, 'onEdit' | 'onDelete'> {
  item: Item;
  className: string;
  lead: ReactNode;
  children: ReactNode;
}

function Row({ item, className, lead, children, onEdit, onDelete }: RowProps) {
  const { id, content } = item;
  return (
    <li data-id={id} className={`row ${className}`}>
      {lead}
      <button
        type="button"
        id={nameButtonId(id)}
        className="row-name"
        title="名前や時間を直す"
        aria-haspopup="dialog"
        onClick={() => onEdit(item, nameButtonId(id))}
      >
        {children}
      </button>
      <button
        type="button"
        id={deleteButtonId(id)}
        className="delete"
        title="削除"
        aria-label={`${content.name}を削除`}
        onClick={() => onDelete(item)}
      >
        <Icon name="trash" />
      </button>
    </li>
  );
}

const RepeatMark = ({ weekdays }: { weekdays: number[] }) => (
  <>
    <Icon name="repeat" small />
    {repeatLabel(weekdays)}
  </>
);

interface WishRowProps extends Pick<RowActions, 'onChoose' | 'onEdit' | 'onDelete'> {
  item: Item;
  isChosen: boolean;
  isDone: boolean;
  isNew: boolean;
  note: string | undefined;
  tone: Note['tone'] | undefined;
}

/** 1分ごとの更新で、変わらない行を描き直さない */
const WishRow = memo(function WishRow(props: WishRowProps) {
  const { item, isChosen, isDone, isNew, note, tone, onChoose, onEdit, onDelete } = props;
  const { id, content } = item;
  const icon = tone && NOTE_ICONS[tone];
  return (
    <Row
      item={item}
      className={`wish ${isDone ? 'done' : isChosen ? 'chosen' : ''} ${isNew ? 'new' : ''}`}
      onEdit={onEdit}
      onDelete={onDelete}
      lead={
        isDone ? (
          <span className="lead">完了</span>
        ) : (
          <ChooseSwitch
            id={chooseSwitchId(id)}
            name={content.name}
            checked={isChosen}
            onSwitch={() => onChoose(item)}
          />
        )
      }
    >
      <span>
        <span className="name">{content.name}</span>
        {content.repeat && (
          <span className="when">
            <RepeatMark weekdays={content.repeat} />
          </span>
        )}
      </span>
      <span className="time">
        {content.estimated && <small>仮 </small>}
        {formatMinutes(content.minutes)}
        {note && (
          <span className={`note ${tone}`}>
            {icon && <Icon name={icon} small />}
            {note}
          </span>
        )}
      </span>
    </Row>
  );
});

interface ItemListProps extends RowActions {
  /** `day` の項目（`itemOn`） */
  items: Item[];
  /** 今日の日付（`dayOf` の番号） */
  day: number;
  clock: Clock;
  planAt: (now: number) => Plan;
  /** いま書いた項目。少しの間、目立たせる */
  newId: string | null;
  /** 一番上の行で ↑ を押した */
  onUp: () => void;
}

export function ItemList(props: ItemListProps) {
  const { items, day, clock, planAt, newId, onChoose, onEdit, onDelete, onBack, onUp } = props;
  const { wishes, events } = listOrder(items);
  const ids = [...wishes, ...events].map((item) => item.id);
  // 時刻が進んでも、出す文字が変わったときだけ描き直す
  const notes = JSON.parse(
    useSyncExternalStore(clock.subscribe, () =>
      JSON.stringify(notesOf(wishes, planAt(minuteOn(clock, day)))),
    ),
  ) as (Note | null)[];

  /** ↑↓ で、同じ部品のある隣の行へ移る */
  const moveFocus = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const { id } = event.target as HTMLElement;
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id ?? '';
    const idOf = PART_IDS.find((idOf) => idOf(row) === id);
    if (!idOf) return;
    event.preventDefault();
    const isUp = event.key === 'ArrowUp';
    const index = ids.indexOf(row);
    const others = isUp ? ids.slice(0, index).reverse() : ids.slice(index + 1);
    for (const other of others) {
      const button = document.getElementById(idOf(other));
      if (!button) continue;
      button.focus();
      return;
    }
    if (isUp) onUp();
  };

  const eventRow = (item: Event) => {
    const { id, content, today } = item;
    const { start, end } = spanOf(item);
    const isToday = occursOn(item, day);
    const isSkipped = isToday && today?.skippedOn === day;
    const note = isSkipped ? '今日は外した' : content.repeat && !isToday && '今日はない';
    // 過ぎた日の予定は、今日のものと見分けられるように、日付を出す
    const once = isToday || content.date === undefined ? '今日だけ' : formatDate(content.date);
    return (
      <Row
        key={id}
        item={item}
        className={`event ${id === newId ? 'new' : ''}`}
        onEdit={onEdit}
        onDelete={onDelete}
        lead={
          isSkipped ? (
            <button
              type="button"
              id={backButtonId(id)}
              className="button back"
              title="今日の時間割に戻す"
              aria-label={`${content.name}を今日に戻す`}
              onClick={() => onBack(item)}
            >
              戻す
            </button>
          ) : (
            <span className="lead">
              <Icon name="calendar" />
            </span>
          )
        }
      >
        <span>
          <span className="name">{content.name}</span>
          <span className="when">
            {content.repeat ? <RepeatMark weekdays={content.repeat} /> : once}
          </span>
        </span>
        <span className="time">
          {formatClock(start)}–{formatClock(end)}
          {note && <small>{note}</small>}
        </span>
      </Row>
    );
  };

  return (
    <div onKeyDown={moveFocus}>
      {wishes.length > 0 ? (
        <ul aria-label="やりたいこと">
          {wishes.map((item, i) => (
            <WishRow
              key={item.id}
              item={item}
              isChosen={isTask(item)}
              isDone={item.today?.done !== undefined}
              isNew={item.id === newId}
              note={notes[i]?.text}
              tone={notes[i]?.tone}
              onChoose={onChoose}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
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
    </div>
  );
}
