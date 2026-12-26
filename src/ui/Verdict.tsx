import type { Item } from '../todo/items';
import type { Plan, PlannedTask, Verdict as Judged } from '../todo/plan';
import type { Span } from '../todo/schedule';
import { formatMinutes } from '../todo/time';
import { type Clock, useMinute } from './clock';
import { Icon, type IconName } from './Icon';

export const RELAY_BUTTON_ID = 'relay';
const ADVICE_BUTTON_ID = 'advice';
const unfitNameId = (itemId: string) => `unfit-name-${itemId}`;
const unfitDropId = (itemId: string) => `unfit-drop-${itemId}`;

const ICONS: Record<Judged['kind'], IconName> = {
  unfit: 'warn',
  late: 'clock',
  overlap: 'warn',
  empty: 'clock',
  fits: 'ok',
};

/** 1日の帯。使える時間の中での、予定、タスク、いまの位置 */
function DayStrip({ plan, now }: { plan: Plan; now: number }) {
  const { usable, blocks } = plan;
  const percent = (time: number) =>
    (Math.min(Math.max(time - usable.start, 0), usable.end - usable.start) /
      (usable.end - usable.start)) *
    100;
  const place = ({ start, end }: Span) => ({
    left: `${percent(start)}%`,
    width: `${percent(end) - percent(start)}%`,
  });
  return (
    <div className="strip" aria-hidden="true">
      {/* 重なっていたら、予定を上に出す */}
      {[...blocks]
        .sort((a, b) => Number(!a.task) - Number(!b.task))
        .map((block) => (
          <span
            key={block.item.id}
            className={block.task ? 'strip-task' : 'strip-event'}
            style={place(block)}
          />
        ))}
      <span className="strip-now" style={{ left: `min(${percent(now)}%, 100% - 2px)` }} />
    </div>
  );
}

interface VerdictProps {
  clock: Clock;
  day: number;
  planAt: (now: number) => Plan;
  /** スマホの「やりたいこと」。入らないものは並べず、勧めと1日の帯を出す */
  isCompact: boolean;
  /** 書いている間は、「追加」だけを青く塗る */
  isWriting: boolean;
  onEdit: (item: Item, openerId: string) => void;
  /** 今日から外す。`buttonId` は、押したボタン */
  onDrop: (items: Item[], buttonId: string) => void;
  onRelay: () => void;
}

/** 選んだものが今日中に収まるか */
export function Verdict(props: VerdictProps) {
  const { clock, day, planAt, isCompact, isWriting, onEdit, onDrop, onRelay } = props;
  const now = useMinute(clock, day);
  const plan = planAt(now);
  const { kind, headline, detail, unfit, advice, lateCount } = plan.verdict;
  const [first] = advice;
  const only = advice.length === 1 ? first : undefined;
  const listed = isCompact ? [] : unfit;
  // 1件だけの勧めは、並べた行の中にあれば、そこに書く
  const showsAdvice = advice.length > 1 || (only && !listed.includes(only));

  const unfitRow = (task: PlannedTask) => {
    const { id, content } = task.item;
    return (
      <li key={id}>
        <button
          type="button"
          id={unfitNameId(id)}
          className="unfit-name"
          title="名前や時間を直す"
          aria-haspopup="dialog"
          onClick={() => onEdit(task.item, unfitNameId(id))}
        >
          <span className="name">{content.name}</span>
          <small>
            {formatMinutes(content.minutes)}
            {task === only && '・外すと収まります'}
          </small>
        </button>
        <button
          type="button"
          id={unfitDropId(id)}
          className="button plain"
          title="今日から外す。一覧には残ります"
          aria-label={`${content.name}を今日から外す`}
          onClick={() => onDrop([task.item], unfitDropId(id))}
        >
          外す
        </button>
      </li>
    );
  };

  return (
    <section className={`verdict verdict-${kind}`} aria-label="今日中に終わるか">
      <div className="verdict-line">
        <Icon name={ICONS[kind]} />
        <p>
          <strong>{headline}</strong>
          <span>{detail}</span>
        </p>
        {lateCount > 0 && (
          <button
            type="button"
            id={RELAY_BUTTON_ID}
            className={isWriting ? 'button line' : 'button primary'}
            onClick={onRelay}
          >
            いまから並べ直す
          </button>
        )}
      </div>
      {listed.length > 0 && (
        <ul className="unfit" aria-label="入らないもの">
          {listed.map(unfitRow)}
        </ul>
      )}
      {showsAdvice && (
        <div className="advice">
          <p>
            {only
              ? `「${only.item.content.name}」${formatMinutes(only.item.content.minutes)}`
              : `入らない${advice.length}件`}
            を外すと収まります
          </p>
          <button
            type="button"
            id={ADVICE_BUTTON_ID}
            className="button line"
            title="今日から外す。一覧には残ります"
            aria-label={
              only
                ? `${only.item.content.name}を今日から外す`
                : `入らない${advice.length}件を今日から外す`
            }
            onClick={() =>
              onDrop(
                advice.map(({ item }) => item),
                ADVICE_BUTTON_ID,
              )
            }
          >
            外す
          </button>
        </div>
      )}
      {isCompact && <DayStrip plan={plan} now={now} />}
    </section>
  );
}
