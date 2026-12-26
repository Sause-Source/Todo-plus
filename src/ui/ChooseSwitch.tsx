interface ChooseSwitchProps {
  id?: string;
  /** 項目の名前 */
  name: string;
  checked: boolean;
  onSwitch: () => void;
}

/** 「今日やる」のスイッチ */
export function ChooseSwitch({ id, name, checked, onSwitch }: ChooseSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      className="switch choose"
      title="今日やる"
      aria-checked={checked}
      aria-label={`今日やる: ${name}`}
      onClick={onSwitch}
    >
      <span />
    </button>
  );
}
