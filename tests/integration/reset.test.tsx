import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore } from '../../src/storage/store';
import { choose, setLock } from '../../src/todo/items';
import { arrange } from '../../src/todo/plan';
import { FakeStorage } from '../helpers/fakeStorage';
import { at, itemNamed, WEDNESDAY } from '../helpers/plans';
import { notifyOtherTabSaved, renderApp } from '../helpers/renderApp';

type User = ReturnType<typeof renderApp>['user'];

const THURSDAY = WEDNESDAY + 1;
const textField = () => screen.getByRole('textbox', { name: 'やりたいことを書く' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const pick = (name: string) => screen.getByRole('switch', { name: `今日やる: ${name}` });
const rowsIn = (name: string) => {
  const list = screen.queryByRole('list', { name });
  return list ? within(list).getAllByRole('listitem') : [];
};
const wishes = () =>
  rowsIn('やりたいこと').map(
    (row) =>
      `${row.classList.contains('done') ? '完了 ' : ''}${row.querySelector('.row-name')?.textContent}`,
  );
const events = () =>
  rowsIn('時刻の決まった予定').map((row) => row.querySelector('.row-name')?.textContent);
const blocks = () => rowsIn('時間割').map((row) => row.textContent);
const notice = () => screen.queryByRole('region', { name: '新しい日' });
const headerReset = () => screen.queryByRole('button', { name: '今日をリセット' });
const toast = () => document.querySelector('.toast p')?.textContent;
const write = (user: User, ...texts: string[]) =>
  user.type(textField(), texts.map((text) => `${text}{Enter}`).join(''));
const open = (user: User, name: string) => {
  const names = [...document.querySelectorAll<HTMLElement>('.row-name')];
  const found = names.find((row) => row.querySelector('.name')?.textContent === name);
  if (!found) throw new Error(`${name}が一覧にない`);
  return user.click(found);
};
const goTo = (...time: [number, number, number, number]) => {
  vi.setSystemTime(new Date(2026, ...time));
  fireEvent.focus(window);
};
const screenNow = () => [
  wishes(),
  events(),
  blocks(),
  notice()?.textContent,
  headerReset() !== null,
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 10, 9, 10));
});
afterEach(() => {
  vi.useRealTimers();
});

/** 水曜に、いくつか選んで、1件を完了にする */
const spendWednesday = async (user: User) => {
  await write(user, '洗濯 40分 平日', 'ごみ 10分 木曜', '読書 1h', '電話 5分', '手紙 20分');
  await user.click(pick('読書'));
  await user.click(pick('電話'));
  await user.click(screen.getByRole('checkbox', { name: '電話を完了にする' }));
};

describe('R8・R12: 新しい日の案内と、最初のリセット', () => {
  test('1手で、前の日の分が片付き、その曜日のくり返す項目が並ぶ。確認画面はない', async () => {
    const { user } = renderApp();
    await spendWednesday(user);
    expect(notice()).not.toBeInTheDocument();
    goTo(5, 11, 8, 0);
    expect(notice()).toHaveTextContent(
      '新しい日です。リセットすると、前の日に選んだものだけが空になり、くり返す2件が選ばれます。',
    );
    expect(headerReset()).not.toBeInTheDocument();
    expect(button('リセット')).toHaveClass('primary');

    await user.click(button('リセット'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
    expect(wishes()).toEqual([
      '手紙20分',
      '読書1時間',
      'ごみ毎週木曜10分8:00から',
      '洗濯平日40分8:10から',
    ]);
    const text = 'リセットしました。完了した1件を片付けました。くり返す2件を選んであります';
    expect(toast()).toBe(text);
    expect(screen.getByRole('status')).toHaveTextContent(`${text}。 今日中に収まります。空き`);
    expect(headerReset()).toHaveAttribute(
      'title',
      '選んだものを空にして、くり返す2件を選び直します',
    );
    expect(button('元に戻す')).toHaveFocus();
  });

  test('選んでからリセットしても、さっき選んだものは残る。2回目は、くり返す項目だけになる', async () => {
    const { user } = renderApp();
    await spendWednesday(user);
    goTo(5, 11, 8, 0);
    await user.click(pick('手紙'));
    await user.click(pick('読書'));
    await user.click(pick('読書'));
    await user.click(button('リセット'));
    expect(wishes().filter((row) => row.includes('から'))).toEqual([
      '手紙20分8:00から',
      '読書1時間8:20から',
      'ごみ毎週木曜10分9:20から',
      '洗濯平日40分9:30から',
    ]);
    await user.click(button('今日をリセット'));
    expect(wishes()).toEqual([
      '手紙20分',
      '読書1時間',
      'ごみ毎週木曜10分8:00から',
      '洗濯平日40分8:10から',
    ]);
    expect(toast()).toBe('リセットしました。くり返す2件を選んであります');
  });

  test('外したくり返す項目は数えず、リセットで戻らない。案内の文は、0件なら短くなる', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分 平日', '読書');
    goTo(5, 11, 8, 0);
    const space = notice()?.querySelector('p')?.dataset.longest;
    await user.click(pick('洗濯'));
    expect(notice()).toHaveTextContent(
      '新しい日です。リセットすると、前の日に選んだものだけが空になります。',
    );
    // 高さを決める文は、数が変わっても同じ
    expect(notice()?.querySelector('p')?.dataset.longest).toBe(space);
    await user.click(button('リセット'));
    expect(pick('洗濯')).not.toBeChecked();
    expect(toast()).toBe('リセットしました');
  });

  test('手で全部片付けても、開き直しても、リセットするまで案内が残る', async () => {
    const { user, storage, unmount } = renderApp();
    await write(user, '読書');
    await user.click(pick('読書'));
    goTo(5, 11, 8, 0);
    await user.click(pick('読書'));
    await user.click(button('読書を削除'));
    expect(notice()).toBeInTheDocument();
    unmount();
    const { unmount: close } = renderApp(storage);
    expect(notice()).toBeInTheDocument();
    await user.click(button('リセット'));
    close();
    renderApp(storage);
    expect(notice()).not.toBeInTheDocument();
    expect(headerReset()).not.toBeInTheDocument();
  });

  test('予定: 過ぎた「今日だけ」は消え、外した予定は外したまま。2回目で時間割に戻る', async () => {
    const { user } = renderApp();
    await write(user, '歯医者 15時', '昼食 12:00-13:00 毎日');
    goTo(5, 11, 8, 0);
    await user.click(button('昼食を今日から外す'));
    await user.click(button('リセット'));
    expect(events()).toEqual(['昼食毎日12:00–13:00今日は外した']);
    await write(user, '読書');
    await user.click(pick('読書'));
    await user.click(button('今日をリセット'));
    expect(blocks()).toEqual(
      ['12:00–13:00昼食12:00–13:00外す'].map(() => expect.stringContaining('昼食')),
    );
  });
});

describe('R8: 案内が出ない日のリセット', () => {
  test('初めて使う日。毎日の項目を書いても案内は出ず、選んだものは全部片付く', async () => {
    const { user } = renderApp();
    expect(headerReset()).not.toBeInTheDocument();
    await write(user, '読書', '洗濯 40分 毎日');
    expect(notice()).not.toBeInTheDocument();
    await user.click(pick('読書'));
    await user.click(button('今日をリセット'));
    expect(pick('読書')).not.toBeChecked();
    expect(pick('洗濯')).toBeChecked();
  });

  test('片付けるものがなければ、ボタンも出ない。選ぶと出て、くり返す項目がなければ「空にします」', async () => {
    const { user } = renderApp();
    await write(user, '読書');
    goTo(5, 11, 8, 0);
    expect(notice()).not.toBeInTheDocument();
    expect(headerReset()).not.toBeInTheDocument();
    await user.click(pick('読書'));
    expect(headerReset()).toHaveAttribute('title', '選んだものを空にします');
    await user.click(button('今日をリセット'));
    expect(pick('読書')).not.toBeChecked();
    expect(headerReset()).not.toBeInTheDocument();
  });
});

describe('R8: 元に戻す', () => {
  test('最初のリセットも、2回目も、消えたもの、時刻、完了、確定、案内が元に戻る', async () => {
    const { user } = renderApp();
    await spendWednesday(user);
    await write(user, '歯医者 15時');
    goTo(5, 11, 8, 0);
    await user.click(screen.getByRole('checkbox', { name: '洗濯を完了にする' }));
    await user.click(pick('手紙'));
    await user.click(button(/^手紙、.*時刻を変える$/));
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('はじめる時刻'), {
      target: { value: '16:00' },
    });
    await user.keyboard('{Enter}');
    await user.click(button('予定を確定'));
    for (const name of ['リセット', '今日をリセット']) {
      const before = screenNow();
      await user.click(button(name));
      expect(screenNow()).not.toEqual(before);
      expect(button('予定を確定')).toBeInTheDocument();
      await user.click(button('元に戻す'));
      expect(screenNow()).toEqual(before);
      expect(button(name)).toHaveFocus();
      await user.click(button(name));
      await user.click(button('予定を確定'));
    }
  });
});

describe('R8: 途中に日付をまたいだとき', () => {
  test('書いている途中と、編集の途中は案内を出さず、終わるとすぐ出す', async () => {
    const { user } = renderApp();
    await spendWednesday(user);
    await user.type(textField(), '散歩');
    goTo(5, 11, 0, 5);
    expect(notice()).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(notice()).toBeInTheDocument();
    goTo(5, 12, 8, 0);
    await user.click(button('リセット'));
    await open(user, '散歩');
    goTo(5, 13, 0, 5);
    expect(notice()).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(notice()).toBeInTheDocument();
  });

  test('ほかのタブが先に新しい日になっても、途中の間は案内を出さない', async () => {
    const { user, storage } = renderApp();
    await spendWednesday(user);
    await open(user, '読書');
    vi.setSystemTime(new Date(2026, 5, 11, 0, 5));
    const other = renderApp(storage);
    other.unmount();
    notifyOtherTabSaved();
    expect(notice()).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(notice()).toBeInTheDocument();
  });
});

describe('R9・R13: ほかのタブ', () => {
  const spent = async () => {
    const { user, storage } = renderApp();
    await spendWednesday(user);
    goTo(5, 11, 8, 0);
    return { user, storage };
  };

  test('片方でリセットしたら、もう片方の案内も消える', async () => {
    const { user, storage } = await spent();
    const { unmount } = renderApp(storage);
    const [, second] = screen.getAllByRole('button', { name: 'リセット' });
    await user.click(second as HTMLElement);
    unmount();
    expect(notice()).toBeInTheDocument();
    notifyOtherTabSaved();
    expect(notice()).not.toBeInTheDocument();
    expect(pick('ごみ')).toBeChecked();
  });

  test('元に戻しても、その間に別のタブで選んだことと、確定したことは残る', async () => {
    const { user, storage } = await spent();
    await user.click(button('リセット'));
    createStore(() => storage).change((doc) => {
      const picked = choose(doc, itemNamed(doc, '手紙'), THURSDAY, Date.now());
      return arrange(setLock(picked, THURSDAY, Date.now()), THURSDAY, at(8), Date.now());
    });
    notifyOtherTabSaved();
    await user.click(button('元に戻す'));
    expect(pick('手紙')).toBeChecked();
    expect(pick('読書')).toBeChecked();
    expect(wishes()).toContain('完了 電話5分');
    expect(button('確定を解除')).toBeInTheDocument();
    expect(notice()).toBeInTheDocument();
  });
});

describe('主なボタンと、キーボード', () => {
  test('青いボタンは1つ。書いている間は「追加」、過ぎたものがあれば「いまから並べ直す」が先', async () => {
    const { user } = renderApp();
    const primary = () =>
      [...document.querySelectorAll('.primary')].map((element) => element.textContent);
    await spendWednesday(user);
    goTo(5, 11, 8, 0);
    expect(primary()).toEqual(['リセット']);
    await user.type(textField(), '散歩');
    expect(primary()).toEqual(['追加']);
    await user.clear(textField());
    await user.keyboard('{Escape}');
    act(() => goTo(5, 11, 9, 50));
    await waitFor(() => expect(primary()).toEqual(['いまから並べ直す']));
    expect(button('リセット')).toHaveClass('line');
    await user.click(button('いまから並べ直す'));
    expect(primary()).toEqual(['リセット']);
  });

  test('キーボードだけで、リセットと「元に戻す」ができる', async () => {
    const { user } = renderApp();
    await spendWednesday(user);
    goTo(5, 11, 8, 0);
    const before = screenNow();
    (document.activeElement as HTMLElement).blur();
    await user.tab();
    expect(button('リセット')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(notice()).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screenNow()).toEqual(before);
    expect(button('リセット')).toHaveFocus();
  });
});

describe('R9: 前の版の内容と、保存できない内容', () => {
  const content = (name: string) => ({ at: 1, name, minutes: 40, estimated: false });

  test('T5 までの内容を開いても、失わずに読め、前の日の分があれば案内が出る', async () => {
    const storage = new FakeStorage();
    const chosen = { day: WEDNESDAY - 1, order: 2 };
    storage.setItem(
      'todo-plus',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'a',
            createdAt: 2,
            content: content('洗濯'),
            today: { at: 2, placedAt: 2, chosen },
          },
          { id: 'b', createdAt: 1, content: content('読書') },
        ],
        deleted: {},
      }),
    );
    const { user } = renderApp(storage);
    expect(wishes()).toEqual(['洗濯40分9:10から', '読書40分']);
    await user.click(button('リセット'));
    expect(wishes()).toEqual(['洗濯40分', '読書40分']);
  });

  test('読めない内容があるときは、開いただけで上書きしない', () => {
    const storage = new FakeStorage();
    storage.setItem('todo-plus', '壊れた');
    renderApp(storage);
    expect(storage.getItem('todo-plus')).toBe('壊れた');
    expect(document.querySelector('.problem')).toHaveTextContent('読み込めませんでした');
  });
});
