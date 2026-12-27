import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore } from '../../src/storage/store';
import { addItem } from '../../src/todo/items';
import { FakeStorage } from '../helpers/fakeStorage';
import { notifyOtherTabSaved, renderApp } from '../helpers/renderApp';

/** 一覧を描いた回数を数える。中身は本物のまま */
const listRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock('../../src/ui/ItemList', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/ui/ItemList')>();
  return {
    ...original,
    ItemList: (props: Parameters<typeof original.ItemList>[0]) => {
      listRenders.count++;
      return original.ItemList(props);
    },
  };
});

type User = ReturnType<typeof renderApp>['user'];

const textField = () => screen.getByRole('textbox', { name: 'やりたいことを書く' });
const timeField = () => screen.getByRole('textbox', { name: 'かかる時間（分）' });
const clockSwitch = () => screen.getByRole('switch', { name: '時刻を決める' });
const repeatSwitch = () => screen.getByRole('switch', { name: 'くり返す' });
const startField = () => screen.getByLabelText('はじまりの時刻');
const endField = () => screen.getByLabelText('おわりの時刻');
const dayStart = () => screen.getByLabelText('1日のはじまり');
const dayEnd = () => screen.getByLabelText('1日のおわり');
const setTime = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });
const dialog = () => screen.getByRole('dialog', { name: '直す' });
const toast = () => document.querySelector('.toast');
const button = (name: string | RegExp) => screen.getByRole('button', { name });

const rowsIn = (name: string) => {
  const list = screen.queryByRole('list', { name });
  return list ? within(list).getAllByRole('listitem') : [];
};
/** 一覧の行の、名前から時間までの文字 */
const eventRows = () =>
  rowsIn('時刻の決まった予定').map((row) => row.querySelector('.row-name')?.textContent);
const blocks = () =>
  rowsIn('時間割').map((row) => within(row).getAllByRole('button')[0]?.textContent);
const block = (name: string) => {
  const found = rowsIn('時間割').find((row) => row.textContent?.includes(name));
  if (!found) throw new Error(`${name}が時間割にない`);
  return found;
};
/** 空きの文字と「いま」の線の位置 */
const gaps = () => [...document.querySelectorAll('.gap')].map((gap) => gap.textContent);
const nowTop = () => parseFloat(document.querySelector<HTMLElement>('.now')?.style.top ?? 'NaN');

const write = (user: User, text: string) => user.type(textField(), `${text}{Enter}`);

/** 2026年6月10日の水曜、9:10 */
const setClock = (...time: [number, number, number, number]) =>
  vi.setSystemTime(new Date(2026, ...time));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setClock(5, 10, 9, 10);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('R3: 予定を書く', () => {
  test('時刻を続けて書くと予定になり、時間割と「時刻の決まった予定」に出る', async () => {
    const { user } = renderApp();
    await write(user, '歯医者 13:00-14:30');
    expect(blocks()).toEqual(['歯医者13:00–14:30']);
    expect(eventRows()).toEqual(['歯医者今日だけ13:00–14:30']);
    expect(rowsIn('やりたいこと')).toEqual([]);
    expect(toast()).toHaveTextContent('「歯医者」を今日の13:00に入れました');
    expect(textField()).toHaveFocus();
  });

  test('毎日の予定を、部品だけなら6手で登録できる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '昼食'); // 1
    expect(repeatSwitch()).not.toBeChecked();
    await user.click(clockSwitch()); // 2
    setTime(startField(), '12:00'); // 3
    setTime(endField(), '13:00'); // 4
    await user.click(repeatSwitch()); // 5
    expect(screen.getByText('この曜日の時間割に入ります')).toBeInTheDocument();
    await user.keyboard('{Enter}'); // 6

    expect(eventRows()).toEqual(['昼食毎日12:00–13:00']);
    expect(blocks()).toEqual(['昼食12:00–13:00']);
    expect(toast()).toHaveTextContent('「昼食」を今日の12:00に入れました');
  });

  test('今日の曜日でない予定は、時間割に出さず、いつの予定かを知らせる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '授業 9:30');
    await user.click(repeatSwitch());
    await user.click(button('曜日を選び直す'));
    expect(screen.getByText('曜日を選ばないと、今日だけの予定になります')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: '火曜日' }));
    await user.click(screen.getByRole('checkbox', { name: '月曜日' }));
    await user.keyboard('{Enter}');

    expect(blocks()).toEqual([]);
    expect(eventRows()).toEqual(['授業月・火9:30–10:00今日はない']);
    expect(toast()).toHaveTextContent('「授業」を月・火の9:30に入れました');
  });

  test('曜日を1つも選ばなければ、今日だけの予定になる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '授業 9:30');
    await user.click(repeatSwitch());
    await user.click(button('曜日を選び直す'));
    await user.click(button('毎日にする'));
    await user.click(button('曜日を選び直す'));
    await user.click(textField());
    await user.keyboard('{Enter}');
    expect(eventRows()).toEqual(['授業今日だけ9:30–10:00']);
  });

  test('「時刻を決める」を入れると、いま入る最も早い空きから始まる', async () => {
    const { user } = renderApp();
    await write(user, '朝会 9:10-10:00');
    await user.type(textField(), '歯医者 1h');
    await user.click(clockSwitch());
    expect(startField()).toHaveValue('10:00');
    expect(endField()).toHaveValue('11:00');
    setTime(startField(), '13:00');
    expect(endField()).toHaveValue('14:00');
  });

  test('空きがなければ、12:00から始まる', async () => {
    setClock(5, 10, 21, 50);
    const { user } = renderApp();
    await user.type(textField(), '歯医者');
    await user.click(clockSwitch());
    expect(startField()).toHaveValue('12:00');
  });

  test('部品の上の Enter は、時刻の欄でも、スイッチでも「追加」になる。Space で切り替わる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '会議');
    act(() => clockSwitch().focus());
    await user.keyboard(' ');
    expect(clockSwitch()).toBeChecked();
    await user.keyboard('{Enter}');
    expect(eventRows()).toHaveLength(1);

    await user.type(textField(), '授業 13:00');
    act(() => startField().focus());
    await user.keyboard('{Enter}');
    expect(eventRows()).toHaveLength(2);
  });

  test('時刻も1手で名前に戻せる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '映画 13:00 40分');
    await user.click(button('「13:00」を名前に戻す'));
    expect(textField()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(rowsIn('やりたいこと').map((row) => row.textContent)).toEqual(['映画 13:0040分']);
  });

  test('知らせの「元に戻す」で、書いた予定が消える', async () => {
    const { user } = renderApp();
    await write(user, '歯医者 13:00');
    await user.click(button('元に戻す'));
    expect(eventRows()).toEqual([]);
    expect(blocks()).toEqual([]);
    expect(textField()).toHaveFocus();
  });

  test('文を消して閉じると、時刻とくり返しも忘れる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '会議');
    await user.click(clockSwitch());
    setTime(startField(), '15:00');
    await user.click(repeatSwitch());
    await user.clear(textField());
    await user.keyboard('{Escape}');
    await write(user, '洗濯');
    expect(eventRows()).toEqual([]);
    expect(rowsIn('やりたいこと')).toHaveLength(1);

    await user.type(textField(), '会議');
    await user.click(clockSwitch());
    expect(startField()).not.toHaveValue('15:00');
    expect(repeatSwitch()).not.toBeChecked();
  });
});

describe('R3: 登録できないときは、理由を出す', () => {
  const REASON = 'おわりは、はじまりより後の時刻にしてください';

  test.each(['13:00', '12:30'])('部品のおわりが、はじまり以前（%s）', async (end) => {
    const { user } = renderApp();
    await user.type(textField(), '会議');
    await user.click(clockSwitch());
    setTime(startField(), '13:00');
    setTime(endField(), end);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(REASON);
    expect(endField()).toBeInvalid();
    expect(endField()).toHaveFocus();
    expect(eventRows()).toEqual([]);

    setTime(endField(), '14:00');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(eventRows()).toEqual(['会議今日だけ13:00–14:00']);
  });

  test('打っている途中には出さず、手を止めると、追加の前に出す', async () => {
    const { user } = renderApp();
    await user.type(textField(), '会議');
    await user.click(clockSwitch());
    setTime(startField(), '13:00');
    setTime(endField(), '01:00');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(REASON);
  });

  test('文に書いたおわりが、はじまり以前', async () => {
    const { user } = renderApp();
    await write(user, '会議 14:00-13:00');
    expect(screen.getByRole('alert')).toHaveTextContent(REASON);
    expect(textField()).toBeInvalid();
    expect(eventRows()).toEqual([]);
  });

  test('文に書いたおわりが24時以降なら追加せず、部品のおわりで直せる', async () => {
    const { user } = renderApp();
    await write(user, 'バイト 18時から24時');
    expect(screen.getByRole('alert')).toHaveTextContent('おわりは23:59までにしてください');
    expect(eventRows()).toEqual([]);
    expect(blocks()).toEqual([]);

    setTime(endField(), '23:00');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(eventRows()).toEqual(['バイト今日だけ18:00–23:00']);
  });

  test('おわりが23:59を過ぎる', async () => {
    const { user } = renderApp();
    await write(user, '会議 23:30 1h');
    expect(screen.getByRole('alert')).toHaveTextContent('おわりは23:59までにしてください');
    expect(eventRows()).toEqual([]);
  });
});

describe('R3: 予定を直す、削除する', () => {
  const open = async () => {
    const app = renderApp();
    await write(app.user, '歯医者 13:00-14:00');
    await app.user.click(within(block('歯医者')).getAllByRole('button')[0] as HTMLElement);
    return app;
  };

  test('時間割から開いて、名前、はじまり、おわりを変えられる。変えるとすぐ時間割に出る', async () => {
    const { user } = await open();
    await user.type(within(dialog()).getByRole('textbox', { name: '名前' }), '（検診）');
    setTime(startField(), '15:00');
    expect(blocks()).toEqual(['歯医者（検診）15:00–16:00']);
    setTime(endField(), '15:45');
    await user.keyboard('{Escape}');
    expect(eventRows()).toEqual(['歯医者（検診）今日だけ15:00–15:45']);
    expect(toast()).toHaveTextContent('「歯医者（検診）」を直しました');
    expect(within(block('歯医者')).getAllByRole('button')[0]).toHaveFocus();

    await user.click(button('元に戻す'));
    expect(eventRows()).toEqual(['歯医者今日だけ13:00–14:00']);
  });

  test('今日だけの予定を、くり返す予定に変えられる', async () => {
    const { user } = await open();
    await user.click(repeatSwitch());
    await user.click(screen.getByRole('checkbox', { name: '日曜日' }));
    await user.click(screen.getByRole('checkbox', { name: '土曜日' }));
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(eventRows()).toEqual(['歯医者平日13:00–14:00']);
  });

  test('使えないおわりは、Enter では理由を出し、Esc ならそれだけを捨てる', async () => {
    const { user } = await open();
    await user.type(within(dialog()).getByRole('textbox', { name: '名前' }), '2');
    setTime(endField(), '12:00');
    expect(blocks()).toEqual(['歯医者213:00–14:00']);
    await user.keyboard('{Enter}');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      'おわりは、はじまりより後の時刻にしてください',
    );
    expect(endField()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(eventRows()).toEqual(['歯医者2今日だけ13:00–14:00']);
    expect(toast()).toHaveTextContent(
      '「歯医者2」を直しました。おわりの時刻は使えない値だったので、前のままです',
    );
  });

  test('23:59を過ぎるはじまりは使えず、時刻は前のまま', async () => {
    const { user } = await open();
    setTime(startField(), '23:30');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      'おわりは23:59までにしてください',
    );
    expect(endField()).toHaveValue('');
    await user.keyboard('{Escape}');
    expect(eventRows()).toEqual(['歯医者今日だけ13:00–14:00']);
    expect(toast()).toHaveTextContent('「歯医者」の時刻は使えない値だったので、前のままです');
  });

  test('やりたいことと予定を、行き来できる。同じ編集の中で戻せば、前の時刻と曜日に戻る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    await user.click(button(/^洗濯 ?40分/));
    await user.click(clockSwitch());
    expect(blocks()).toEqual(['洗濯9:10–9:50']);
    setTime(startField(), '13:00');
    await user.click(repeatSwitch());
    await user.click(clockSwitch());
    // 毎日するやりたいことになり、今日やることに選ばれる
    expect(blocks()).toEqual(['9:10']);
    expect(eventRows()).toEqual([]);
    expect(rowsIn('やりたいこと')).toHaveLength(1);
    await user.click(clockSwitch());
    await user.keyboard('{Escape}');
    expect(eventRows()).toEqual(['洗濯毎日13:00–13:40']);
    expect(document.querySelector('.row-name')).toHaveFocus();
  });

  test('1手で削除でき、元に戻せる。削除の後は、次の行のごみ箱に進む', async () => {
    const { user } = renderApp();
    await write(user, '洗濯');
    await write(user, '昼食 12:00');
    await write(user, '朝会 9:30');
    await user.click(button('朝会を削除'));
    expect(eventRows()).toEqual(['昼食今日だけ12:00–12:30']);
    expect(blocks()).toEqual(['昼食12:00–12:30']);
    expect(button('昼食を削除')).toHaveFocus();
    await user.click(button('元に戻す'));
    expect(eventRows()).toEqual(['朝会今日だけ9:30–10:00', '昼食今日だけ12:00–12:30']);
    await user.click(button('昼食を削除'));
    await user.click(button('朝会を削除'));
    expect(button('洗濯を削除')).toHaveFocus();
  });
});

describe('R3: 今日だけ外す、戻す', () => {
  const daily = async (storage = new FakeStorage()) => {
    const app = renderApp(storage);
    await app.user.type(textField(), '昼食 12:00-13:00');
    await app.user.click(repeatSwitch());
    await app.user.keyboard('{Enter}');
    return app;
  };

  test('外すと時間割から消え、一覧に残る。1手で戻せる', async () => {
    const { user } = await daily();
    await user.click(button('昼食を今日から外す'));
    expect(blocks()).toEqual([]);
    expect(eventRows()).toEqual(['昼食毎日12:00–13:00今日は外した']);
    expect(toast()).toHaveTextContent('「昼食」を今日から外しました');
    expect(button('元に戻す')).toHaveFocus();

    await user.click(button('昼食を今日に戻す'));
    expect(blocks()).toEqual(['昼食12:00–13:00']);
    expect(eventRows()).toEqual(['昼食毎日12:00–13:00']);
    expect(toast()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '昼食を今日に戻す' })).not.toBeInTheDocument();
    expect(button(/^昼食 ?毎日/)).toHaveFocus();
  });

  test('「元に戻す」でも戻る', async () => {
    const { user } = await daily();
    await user.click(button('昼食を今日から外す'));
    await user.keyboard('{Enter}');
    expect(blocks()).toEqual(['昼食12:00–13:00']);
    expect(button('昼食を今日から外す')).toHaveFocus();
  });

  test('開き直しても外したまま。次の日には、触らなくてもまた出る', async () => {
    const storage = new FakeStorage();
    const { user, unmount } = await daily(storage);
    await user.click(button('昼食を今日から外す'));
    unmount();
    renderApp(storage);
    expect(eventRows()).toEqual(['昼食毎日12:00–13:00今日は外した']);
    setClock(5, 11, 8, 0);
    fireEvent.focus(window);
    expect(blocks()).toEqual(['昼食12:00–13:00']);
    expect(eventRows()).toEqual(['昼食毎日12:00–13:00']);
  });
});

describe('R3: 過ぎた日の、今日だけの予定', () => {
  test('時間割には出さず、一覧には日付を出して残す。ごみ箱で消せる', async () => {
    const { user } = renderApp();
    await write(user, '歯医者 13:00');
    setClock(5, 11, 8, 0);
    fireEvent.focus(window);
    expect(blocks()).toEqual([]);
    expect(eventRows()).toEqual(['歯医者6月10日13:00–13:30']);
    expect(screen.queryByRole('button', { name: /今日に戻す/ })).not.toBeInTheDocument();
    await user.click(button('歯医者を削除'));
    expect(eventRows()).toEqual([]);
  });

  test('名前だけを直しても日付は変わらず、時刻を直すと今日の予定になる', async () => {
    const { user } = renderApp();
    await write(user, '歯医者 13:00');
    setClock(5, 11, 8, 0);
    fireEvent.focus(window);
    await user.click(button(/^歯医者 ?6月10日/));
    await user.type(within(dialog()).getByRole('textbox', { name: '名前' }), '2');
    expect(blocks()).toEqual([]);
    setTime(startField(), '14:00');
    await user.keyboard('{Escape}');
    expect(eventRows()).toEqual(['歯医者2今日だけ14:00–14:30']);
  });
});

describe('R6: 使える時間', () => {
  const window_ = () => [dayStart(), dayEnd()].map((field) => (field as HTMLInputElement).value);

  test('初めは8:00から22:00。変えると、空きがすぐに変わり、開き直しても残る', () => {
    const { storage, unmount } = renderApp();
    expect(window_()).toEqual(['08:00', '22:00']);
    expect(gaps()).toEqual(['空き 12時間50分']);
    setTime(dayEnd(), '20:00');
    expect(gaps()).toEqual(['空き 10時間50分']);
    setTime(dayStart(), '10:00');
    expect(gaps()).toEqual(['空き 10時間']);
    unmount();
    renderApp(storage);
    expect(window_()).toEqual(['10:00', '20:00']);
  });

  test.each(['08:00', '07:00'])(
    'おわりが、はじまり以前（%s）なら変わらず、理由が出る',
    async (end) => {
      const { storage } = renderApp();
      setTime(dayEnd(), end);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'おわりは、はじまりより後の時刻にしてください',
      );
      expect(dayEnd()).toBeInvalid();
      expect(gaps()).toEqual(['空き 12時間50分']);
      expect(createStore(() => storage).getState().doc.day).toBeUndefined();

      setTime(dayEnd(), '18:00');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(gaps()).toEqual(['空き 8時間50分']);
    },
  );

  test('おわりを先に変えても、はじまりを直せば、両方が決まる', () => {
    renderApp();
    setTime(dayEnd(), '07:00');
    setTime(dayStart(), '05:00');
    expect(window_()).toEqual(['05:00', '07:00']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(gaps()).toEqual([]);
  });

  test('片方のタブで使える時間を変え、もう片方で項目を書いても、両方が残る', async () => {
    const { user, storage } = renderApp();
    const other = createStore(() => storage);
    setTime(dayEnd(), '20:00');
    other.change((doc) =>
      addItem(doc, { name: '別のタブ', minutes: 20, estimated: false }, Date.now(), 'x'),
    );
    notifyOtherTabSaved();
    expect(window_()).toEqual(['08:00', '20:00']);
    expect(rowsIn('やりたいこと')).toHaveLength(1);
    await write(user, '洗濯');
    other.sync();
    expect(other.getState().doc).toMatchObject({ day: { end: 1200 } });
    expect(other.getState().doc.items).toHaveLength(2);
  });
});

describe('R5: 予定どうしの重なり', () => {
  const lefts = () =>
    Object.fromEntries(
      rowsIn('時間割').map((row) => [
        row.querySelector('.name')?.textContent,
        Math.round(parseFloat(row.style.getPropertyValue('--left'))),
      ]),
    );

  test('後から置いたほうが右。早く始まるときも、時刻を変え直したときも同じ', async () => {
    const { user } = renderApp();
    await write(user, '昼食 12:00-13:00');
    await write(user, '来客 11:30-12:15');
    await write(user, '電話 11:25-12:05');
    expect(lefts()).toEqual({ 昼食: 0, 来客: 33, 電話: 67 });

    await user.click(within(block('来客')).getAllByRole('button')[0] as HTMLElement);
    setTime(startField(), '11:40');
    await user.keyboard('{Escape}');
    expect(lefts()).toEqual({ 昼食: 0, 電話: 33, 来客: 67 });
  });

  test('外した予定を戻すと、一番右になる。重ならなければ横に並べない', async () => {
    const { user } = renderApp();
    await write(user, '昼食 12:00-13:00');
    await write(user, '来客 11:30-12:15');
    await write(user, '散歩 17:00');
    await user.click(button('昼食を今日から外す'));
    expect(lefts()).toEqual({ 来客: 0, 散歩: 0 });
    await user.click(button('昼食を今日に戻す'));
    expect(lefts()).toEqual({ 来客: 0, 昼食: 50, 散歩: 0 });
  });
});

describe('R6: 時計', () => {
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const openAt = (...time: [number, number, number, number, number]) => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, ...time));
    return renderApp();
  };

  test('触らずに1分たつと、「いま」の線が動き、「空き」が1分減る', () => {
    openAt(5, 10, 9, 10, 30);
    const before = nowTop();
    expect(gaps()).toEqual(['空き 12時間50分']);
    pass(30_100);
    expect(nowTop()).toBeCloseTo(before + 1.1);
    expect(gaps()).toEqual(['空き 12時間49分']);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('1分ごとの更新で、一覧を描き直さない。日付が変わったら描き直す', () => {
    openAt(5, 10, 23, 57, 0);
    const before = listRenders.count;
    const line = nowTop();
    pass(2 * 60_100);
    expect(nowTop()).toBeGreaterThan(line);
    expect(listRenders.count).toBe(before);
    pass(60_100);
    expect(listRenders.count).toBeGreaterThan(before);
  });

  test('別のアプリから戻ると、すぐ合う', () => {
    openAt(5, 10, 9, 10, 0);
    const before = nowTop();
    vi.setSystemTime(new Date(2026, 5, 10, 11, 10, 0));
    fireEvent(document, new Event('visibilitychange'));
    expect(nowTop()).toBeCloseTo(before + 132);
  });

  test('書いている途中に1分たっても、日付をまたいでも、書きかけとカーソルは変わらない', () => {
    openAt(5, 10, 23, 58, 30);
    const field = textField() as HTMLInputElement;
    act(() => field.focus());
    fireEvent.change(field, { target: { value: '歯医者 13:00' } });
    field.setSelectionRange(2, 2);
    pass(60_000);
    pass(60_000);
    pass(60_000);
    expect(field).toHaveValue('歯医者 13:00');
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([2, 2]);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日（水）');
    // 終わると、すぐ新しい日になり、書いた予定は、その日の予定として残る
    fireEvent.submit(field.closest('form') as HTMLFormElement);
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日（木）');
    expect(blocks()).toEqual(['歯医者13:00–13:30']);
    expect(eventRows()).toEqual(['歯医者今日だけ13:00–13:30']);
  });

  test('編集の途中に日付をまたいでも同じ。閉じると、新しい日の予定になる', () => {
    openAt(5, 10, 23, 59, 30);
    fireEvent.change(textField(), { target: { value: '歯医者' } });
    fireEvent.submit(textField().closest('form') as HTMLFormElement);
    fireEvent.click(button(/^歯医者 ?仮/));
    fireEvent.click(clockSwitch());
    setTime(startField(), '13:00');
    pass(60_000);
    expect(startField()).toHaveValue('13:00');
    expect(blocks()).toEqual(['歯医者13:00–13:30']);
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日（木）');
    expect(eventRows()).toEqual(['歯医者今日だけ13:00–13:30']);
    expect(blocks()).toEqual(['歯医者13:00–13:30']);
  });
});

describe('R12: キーボードで、予定の行も動ける', () => {
  test('↑↓で、やりたいことと予定の間も移れる。「戻す」は、「戻す」のある行へ', async () => {
    const { user } = renderApp();
    await write(user, '洗濯');
    for (const text of ['朝会 9:30', '昼食 12:00', '夕食 19:00']) await write(user, text);
    await user.click(button('朝会を今日から外す'));
    await user.click(button('夕食を今日から外す'));
    act(() => button(/^洗濯 ?仮/).focus());
    await user.keyboard('{ArrowDown}');
    expect(button(/^朝会 ?今日だけ/)).toHaveFocus();
    act(() => button('朝会を今日に戻す').focus());
    await user.keyboard('{ArrowDown}');
    expect(button('夕食を今日に戻す')).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(textField()).toHaveFocus();
  });
});

test('予定の追加は、読み上げにも伝える', async () => {
  const { user } = renderApp();
  await write(user, '昼食 12:00');
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent('「昼食」を今日の12:00に入れました'),
  );
});

test('まだ動かない部品を置かない', async () => {
  const { user } = renderApp();
  await write(user, '洗濯');
  await write(user, '昼食 12:00');
  await user.type(textField(), '読書');
  expect(timeField()).toBeInTheDocument();
  expect(
    screen.queryByText(/確定|今日をリセット|空きに移す|完了|ログイン/),
  ).not.toBeInTheDocument();
});
