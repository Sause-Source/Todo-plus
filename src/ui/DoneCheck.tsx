import { Icon } from './Icon';

interface DoneCheckProps {
  id: string;
  /** 項目の名前 */
  name: string;
  checked: boolean;
  onSwitch: () => void;
}

/** 完了の四角 */
export function DoneCheck({ id, name, checked, onSwitch }: DoneCheckProps) {
  return (
    <button
      type="button"
      role="checkbox"
      id={id}
      className="check"
      title={checked ? '完了を取り消す' : '完了にする'}
      aria-checked={checked}
      aria-label={`${name}を完了にする`}
      onClick={onSwitch}
    >
      <span>
        <Icon name="check" small />
      </span>
    </button>
  );
}
