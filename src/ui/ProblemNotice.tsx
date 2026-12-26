import type { Problem } from '../storage/store';
import { Icon } from './Icon';

export const PROBLEM_TEXT: Record<Problem, string> = {
  'save-failed':
    'この端末に保存できませんでした。ページを閉じると、最後の変更が消えます。ブラウザの設定で、このサイトのデータの保存を許可してください',
  unreadable: '保存した内容を読み込めませんでした。空の状態から始めます',
};

export function ProblemNotice({ problem }: { problem: Problem }) {
  return (
    <div className="problem">
      <Icon name="warn" />
      <p>{PROBLEM_TEXT[problem]}</p>
    </div>
  );
}
