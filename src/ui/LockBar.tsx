import { Icon } from './Icon';

export const LOCK_BUTTON_ID = 'lock';

interface LockBarProps {
  isLocked: boolean;
  doneCount: number;
  /** 今日やることの件数。完了したものを含む */
  count: number;
  /** スマホでは、見出しを読み上げだけにする。タブに同じ文字がある */
  isPhone: boolean;
  onLock: (isLocked: boolean) => void;
}

/** 確定の行。いくつ終わったかと、予定を確定しているか */
export function LockBar({ isLocked, doneCount, count, isPhone, onLock }: LockBarProps) {
  return (
    <div className="lock-bar">
      <h2 className={isPhone ? 'visually-hidden' : undefined}>今日やること</h2>
      <p>
        {isLocked && (
          <strong>
            <Icon name="lock" small />
            確定済み
          </strong>
        )}
        {count > 0 && (
          <span>
            {doneCount}/{count} 完了
          </span>
        )}
      </p>
      {(isLocked || count > 0) && (
        <button
          type="button"
          id={LOCK_BUTTON_ID}
          className="button line"
          title={
            isLocked
              ? 'ほかを選んだときに、自動で並べ直すようにします'
              : 'いまの時刻のまま、動かないようにします'
          }
          onClick={() => onLock(!isLocked)}
        >
          {!isLocked && <Icon name="lock" small />}
          {isLocked ? '確定を解除' : '予定を確定'}
        </button>
      )}
    </div>
  );
}
