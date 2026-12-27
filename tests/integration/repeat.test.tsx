import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore } from '../../src/storage/store';
import { setDone, tasksOf, writeContent } from '../../src/todo/items';
import { arrange } from '../../src/todo/plan';
import { FakeStorage } from '../helpers/fakeStorage';
import { at, itemNamed, WEDNESDAY } from '../helpers/plans';
import { notifyOtherTabSaved, renderApp } from '../helpers/renderApp';

type User = ReturnType<typeof renderApp>['user'];

const textField = () => screen.getByRole('textbox', { name: 'やりたいことを書く' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const repeatSwitch = () => screen.getByRole('switch', { name: 'くり返す' });
const clockSwitch = () => screen.getByRole('switch', { name: '時刻を決める' });
const weekday = (name: string) => screen.getByRole('checkbox', { name: `${name}曜日` });
const checkedDays = () =>
  screen
    .getAllByRole('checkbox', { name: /曜日$/, checked: true })
    .map((box) => box.textContent)
    .join('');
const pick = (name: string) => screen.getByRole('switch', { name: `今日やる: ${name}` });
const rowsIn = (name: string) => {
  const list = screen.queryByRole('list', { name });
  return list ? within(list).getAllByRole('listitem') : [];
};
/** 一覧の行の、名前から時間までの文字 */
const wishes = () =>
  rowsIn('やりたいこと').map((row) => row.querySelector('.row-name')?.textContent);
const events = () =>
  rowsIn('時刻の決まった予定').map((row) => row.querySelector('.row-name')?.textContent);
const blocks = () => rowsIn('時間割').map((row) => row.textContent);
const verdict = () => screen.getByRole('region', { name: '今日中に終わるか' });
const status = () => screen.getByRole('status');
const toast = () => document.querySelector('.toast');
const write = (user: User, ...texts: string[]) =>
  user.type(textField(), texts.map((text) => `${text}{Enter}`).join(''));
/** 一覧の項目の編集を開く */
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 10, 9, 10));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('R2・R12: くり返すことを書く', () => {
  test('毎日することを、部品なら3手、続けて書けば2手で書ける。すぐに今日やることに入る', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯'); // 1
    expect(repeatSwitch()).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: /曜日$/ })).not.toBeInTheDocument();
    await user.click(repeatSwitch()); // 2
    expect(textField()).toHaveFocus();
    expect(checkedDays()).toBe('月火水木金土日');
    expect(screen.getByText('この曜日に、自動で選ばれます')).toBeInTheDocument();
    await user.keyboard('{Enter}'); // 3
    expect(wishes()).toEqual(['洗濯毎日仮 30分9:10から']);
    expect(pick('洗濯')).toBeChecked();

    await write(user, 'ストレッチ 15分 毎日');
    expect(wishes()[0]).toBe('ストレッチ毎日15分9:40から');
    expect(blocks()).toEqual(['9:10洗濯仮 30分外す', '9:40ストレッチ15分外す']);
    expect(verdict()).toHaveTextContent('今日中に収まります空き 12時間5分');
  });

  test('知らせは出さず、読み上げで、選ばれたことと判定を続ける', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分 平日');
    expect(toast()).not.toBeInTheDocument();
    expect(status()).toHaveTextContent(
      '「洗濯」を書きました。今日やることに選びました。 今日中に収まります。空き 12時間10分',
    );
    await write(user, '掃除 土日');
    expect(status().textContent).toBe('「掃除」を書きました');
  });

  test('違う曜日と、曜日なしは選ばれない。一覧に、くり返しが出る', async () => {
    const { user } = renderApp();
    await write(user, '読書', '掃除 土日', '植木の水やり 毎週土曜', '勉強 平日', '料理 水土');
    await user.type(textField(), '買い物');
    await user.click(repeatSwitch());
    await user.click(button('曜日を選び直す'));
    expect(screen.getByText('終わっても一覧に残ります。自動では選ばれません')).toBeInTheDocument();
    await user.click(textField());
    await user.keyboard('{Enter}');
    expect(wishes()).toEqual([
      '買い物終わっても残す仮 30分',
      '料理水・土仮 30分9:40から',
      '勉強平日仮 30分9:10から',
      '植木の水やり毎週土曜仮 30分',
      '掃除土・日仮 30分',
      '読書仮 30分',
    ]);
    expect(document.body).not.toHaveTextContent('くり返さない');
  });

  test('読み取ったくり返しは、部品に出て、1手で名前に戻せる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '日記 月〜金 20分');
    expect(repeatSwitch()).toBeChecked();
    expect(checkedDays()).toBe('月火水木金');
    await user.click(button('「月〜金」を名前に戻す'));
    expect(repeatSwitch()).not.toBeChecked();
    await user.keyboard('{Enter}');
    expect(wishes()).toEqual(['日記 月〜金20分']);
  });

  test('部品を触ると、文の中の言葉が消えて、部品の値になる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯 毎日 40分');
    await user.click(weekday('水'));
    expect(textField()).toHaveValue('洗濯 40分');
    await user.keyboard('{Enter}');
    expect(wishes()).toEqual(['洗濯月・火・木・金・土・日40分']);
  });

  test('文を消して閉じると、くり返しも忘れる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    await user.click(repeatSwitch());
    await user.click(button('曜日を選び直す'));
    await user.clear(textField());
    await user.keyboard('{Escape}');
    await write(user, '読書');
    expect(wishes()).toEqual(['読書仮 30分']);
  });

  test('「もう書いてあるもの」にも、くり返しが出る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分 土日', '洗濯機の掃除');
    await user.type(textField(), '洗濯');
    expect(rowsIn('もう書いてあるもの').map((row) => row.textContent)).toEqual([
      '洗濯40分・土・日',
      '洗濯機の掃除仮 30分',
    ]);
  });

  test('毎日の予定も、続けて書ける', async () => {
    const { user } = renderApp();
    await write(user, '昼食 12:00-13:00 毎日', '授業 9:30-11:00 火木');
    expect(events()).toEqual(['授業火・木9:30–11:00今日はない', '昼食毎日12:00–13:00']);
    expect(wishes()).toEqual([]);
    expect(toast()).toHaveTextContent('「授業」を火・木の9:30に入れました');
  });
});

describe('R2・R12: 書いてあるものを、くり返すものにする', () => {
  test('一覧から2手で毎日になり、閉じる前に時間割に入る。1手で元に戻せる', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('読書'));
    await open(user, '洗濯'); // 1
    await user.click(repeatSwitch()); // 2
    expect(wishes()).toEqual(['読書1時間9:10から', '洗濯毎日40分10:10から']);
    expect(blocks()).toHaveLength(2);
    await user.keyboard('{Escape}');
    expect(toast()).toHaveTextContent('「洗濯」を直しました');
    expect(status()).toHaveTextContent(
      '「洗濯」を直しました。今日やることに選びました。 今日中に収まります。空き 11時間10分',
    );
    await user.click(button('元に戻す'));
    expect(wishes()).toEqual(['読書1時間9:10から', '洗濯40分']);
    expect(blocks()).toHaveLength(1);
  });

  test('今日の曜日を消すと外れ、元に戻すと、手で決めた時刻も戻る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分 毎日', '読書 1h 毎日');
    await user.click(button(/^洗濯、.*時刻を変える$/));
    fireEvent.change(screen.getByLabelText('はじめる時刻', { selector: 'input' }), {
      target: { value: '15:00' },
    });
    await user.keyboard('{Enter}');
    const before = [wishes(), blocks()];
    await open(user, '洗濯');
    await user.click(weekday('水'));
    expect(pick('洗濯')).not.toBeChecked();
    expect(blocks()).toHaveLength(1);
    await user.keyboard('{Escape}');
    expect(status()).toHaveTextContent('「洗濯」を直しました。今日やることから外れました。');
    await user.click(button('元に戻す'));
    expect([wishes(), blocks()]).toEqual(before);
  });

  test('確定した後、編集の途中で外れて空いた所に、ほかのものが入っても、入れ直せば元に戻る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 5時間 毎日', '読書 5時間', '映画 5時間');
    await user.click(pick('読書'));
    await user.click(pick('映画'));
    await user.click(button('予定を確定'));
    const before = wishes();
    expect(before).toEqual(['映画5時間入らない', '読書5時間14:10から', '洗濯毎日5時間9:10から']);
    await open(user, '洗濯');
    await user.click(button('曜日を選び直す'));
    expect(wishes()).toEqual([
      '映画5時間9:10から',
      '読書5時間14:10から',
      '洗濯終わっても残す5時間入らない',
    ]);
    await user.click(weekday('水'));
    expect(wishes()).toEqual([
      '映画5時間入らない',
      '読書5時間14:10から',
      '洗濯毎週水曜5時間9:10から',
    ]);
    await user.keyboard('{Escape}');
    await user.click(button('元に戻す'));
    expect(wishes()).toEqual(before);
  });

  test('名前だけを直しても、外したものは選び直さない', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分 毎日');
    await user.click(pick('洗濯'));
    expect(wishes()).toEqual(['洗濯毎日40分']);
    await open(user, '洗濯');
    await user.type(screen.getByRole('textbox', { name: '名前' }), '物{Enter}');
    expect(wishes()).toEqual(['洗濯物毎日40分']);
    expect(status()).not.toHaveTextContent('選びました');
  });

  test('くり返す予定の時刻を切ると、曜日が残り、今日やることに選ばれる', async () => {
    const { user } = renderApp();
    await write(user, '昼食 12:00-13:00 毎日');
    await open(user, '昼食');
    await user.click(clockSwitch());
    expect(checkedDays()).toBe('月火水木金土日');
    expect(events()).toEqual([]);
    expect(wishes()).toEqual(['昼食毎日1時間9:10から']);
    await user.click(clockSwitch());
    expect(events()).toEqual(['昼食毎日12:00–13:00']);
    expect(wishes()).toEqual([]);
  });

  test('時刻が使えない間に曜日を変えても、曜日は残る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    await open(user, '洗濯');
    await user.click(clockSwitch());
    fireEvent.change(screen.getByLabelText('はじまりの時刻'), { target: { value: '23:50' } });
    await user.click(repeatSwitch());
    await user.keyboard('{Escape}');
    expect(events()).toEqual(['洗濯毎日9:10–9:50']);
  });
});

describe('R2・R4: 選ぶ、完了、次の日', () => {
  test('選んでも完了しても一覧に残り、次の日にまた選べる。くり返さないものは完了のまま', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分 水曜', '買い物 45分');
    await user.click(pick('買い物'));
    await user.click(screen.getByRole('checkbox', { name: '洗濯を完了にする' }));
    await user.click(screen.getByRole('checkbox', { name: '買い物を完了にする' }));
    const rowClasses = () => rowsIn('やりたいこと').map((row) => row.classList.contains('done'));
    expect(rowClasses()).toEqual([true, true]);
    expect(wishes()[1]).toBe('洗濯毎週水曜40分');

    goTo(5, 11, 8, 0);
    expect(rowClasses()).toEqual([true, false]);
    expect(blocks()).toEqual([]);
    expect(pick('洗濯')).not.toBeChecked();
    await user.click(pick('洗濯'));
    expect(wishes()).toEqual(['買い物45分', '洗濯毎週水曜40分8:00から']);
  });

  test('日付が変わっただけでは、その日の曜日の項目を選ばない', async () => {
    const { user } = renderApp();
    await write(user, 'ごみ 木曜');
    goTo(5, 11, 8, 0);
    expect(pick('ごみ')).not.toBeChecked();
  });

  test('編集の途中に日付が変わったら、閉じたときに、新しい日の曜日で決まる', async () => {
    const { user } = renderApp();
    await write(user, 'ごみ 5分');
    vi.setSystemTime(new Date(2026, 5, 10, 23, 50));
    fireEvent.focus(window);
    await open(user, 'ごみ');
    await user.click(repeatSwitch());
    await user.click(button('曜日を選び直す'));
    await user.click(weekday('木'));
    expect(pick('ごみ')).not.toBeChecked();
    goTo(5, 11, 0, 5);
    expect(pick('ごみ')).not.toBeChecked();
    await user.keyboard('{Escape}');
    expect(pick('ごみ')).toBeChecked();
    await user.click(button('元に戻す'));
    expect(pick('ごみ')).not.toBeChecked();
  });
});

describe('R9: 保存と、ほかのタブ', () => {
  test('開き直しても、くり返しと選ばれたことが残る。書き直さない', async () => {
    const { user, storage, unmount } = renderApp();
    await write(user, '洗濯 40分 毎日', '掃除 土日');
    const before = wishes();
    unmount();
    const setItem = vi.spyOn(storage, 'setItem');
    renderApp(storage);
    expect(wishes()).toEqual(before);
    expect(setItem).not.toHaveBeenCalled();
  });

  test('前の版で名前に書いた「毎日」は、直しても書き換えない', async () => {
    const storage = new FakeStorage();
    const content = { at: 1, name: '洗濯 毎日', minutes: 40, estimated: false };
    storage.setItem(
      'todo-plus',
      JSON.stringify({ version: 1, items: [{ id: 'a', createdAt: 1, content }], deleted: {} }),
    );
    const { user } = renderApp(storage);
    expect(wishes()).toEqual(['洗濯 毎日40分']);
    expect(pick('洗濯 毎日')).not.toBeChecked();
    await open(user, '洗濯 毎日');
    await user.click(button('長くする'));
    await user.keyboard('{Enter}');
    expect(wishes()).toEqual(['洗濯 毎日45分']);
  });

  test('別のタブで完了にした後に、曜日を消しても、完了が残る', async () => {
    const { user, storage } = renderApp();
    await write(user, '洗濯 40分 毎日');
    await open(user, '洗濯');
    const other = createStore(() => storage);
    other.change((doc) => {
      const [task] = tasksOf(doc.items, WEDNESDAY);
      if (!task) throw new Error('選ばれていない');
      return setDone(doc, task, { day: WEDNESDAY, start: at(9, 10) }, Date.now());
    });
    notifyOtherTabSaved();
    await user.click(repeatSwitch());
    await user.keyboard('{Escape}');
    expect(wishes()).toEqual(['洗濯40分']);
    expect(rowsIn('やりたいこと')[0]).toHaveClass('done');
  });

  test('別のタブで曜日を入れると、触らなくても選ばれる', async () => {
    const { user, storage } = renderApp();
    await write(user, '洗濯 40分');
    createStore(() => storage).change((doc) => {
      const item = itemNamed(doc, '洗濯');
      const content = { name: '洗濯', minutes: 40, estimated: false, repeat: [2] };
      const changed = writeContent(doc, item, content, Date.now(), WEDNESDAY);
      return arrange(changed, WEDNESDAY, at(9, 10), Date.now());
    });
    notifyOtherTabSaved();
    expect(wishes()).toEqual(['洗濯毎週水曜40分9:10から']);
  });
});
