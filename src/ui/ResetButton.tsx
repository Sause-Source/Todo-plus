import { Icon } from './Icon';

/** 上の帯と、新しい日の案内のどちらでも同じ。どちらか1つだけを出す */
export const RESET_BUTTON_ID = 'reset';

interface ResetButtonProps {
  /** リセットの後に選ばれている、くり返す項目の数 */
  count: number;
  hasIcon: boolean;
  onReset: () => void;
}

/** 上の帯の「今日をリセット」 */
export function ResetButton({ count, hasIcon, onReset }: ResetButtonProps) {
  return (
    <button
      type="button"
      id={RESET_BUTTON_ID}
      className="button reset"
      title={
        count ? `選んだものを空にして、くり返す${count}件を選び直します` : '選んだものを空にします'
      }
      onClick={onReset}
    >
      {hasIcon && <Icon name="reset" small />}
      今日をリセット
    </button>
  );
}
