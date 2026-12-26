import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore, STORAGE_KEY } from '../../src/storage/store';
import { choose, isTask, writeContent } from '../../src/todo/items';
import { arrange } from '../../src/todo/plan';
import { at, itemNamed, WEDNESDAY } from '../helpers/plans';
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
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const wishes = () => screen.getByRole('list', { name: 'やりたいこと' });
const rows = () => within(wishes()).getAllByRole('listitem');
const rowTexts = () => rows().map((row) => row.querySelector('.row-name')?.textContent);
const pick = (name: string) => within(wishes()).getByRole('switch', { name: `今日やる: ${name}` });
const blocks = () => {
  const list = screen.queryByRole('list', { name: '時間割' });
  return list
    ? within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent)
    : [];
};
const verdict = () => screen.getByRole('region', { name: '今日中に終わるか' });
const unfit = () => {
  const list = within(verdict()).queryByRole('list', { name: '入らないもの' });
  return list
    ? within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent)
    : [];
};
const toast = () => document.querySelector('.toast');
const gaps = () => [...document.querySelectorAll('.gap')].map((gap) => gap.textContent);
const dialog = () => screen.getByRole('dialog', { name: '直す' });
const setTime = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const write = (user: User, ...texts: string[]) =>
  user.type(textField(), texts.map((text) => `${text}{Enter}`).join(''));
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

describe('R4: 選ぶ', () => {
  test('1手で時間割に並び、判定が変わる。一覧の並びは変わらない', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分', '読書 1h', '買い物');
    expect(verdict()).toHaveTextContent('まだ何も選んでいません');
    expect(verdict()).toHaveTextContent('22:00までに使える時間 12時間50分');

    await user.click(pick('洗濯'));
    expect(pick('洗濯')).toBeChecked();
    expect(pick('洗濯')).toHaveFocus();
    expect(blocks()).toEqual(['9:10洗濯40分外す']);
    expect(verdict()).toHaveTextContent('今日中に収まります空き 12時間10分');
    await user.click(pick('買い物'));
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50買い物仮 30分外す']);
    expect(rowTexts()).toEqual(['買い物仮 30分9:50から', '読書1時間', '洗濯40分9:10から']);
    expect(verdict()).toHaveTextContent('空き 11時間40分（1件は仮の30分で計算）');
    expect(gaps()).toEqual(['空き 11時間40分']);
    expect(toast()).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      '「買い物」を選びました。 今日中に収まります。空き 11時間40分',
    );

    await user.click(pick('洗濯'));
    expect(pick('洗濯')).not.toBeChecked();
    expect(blocks()).toEqual(['9:10買い物仮 30分外す']);
    expect(rowTexts()).toEqual(['買い物仮 30分9:10から', '読書1時間', '洗濯40分']);
    expect(toast()).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('「洗濯」を外しました');
  });

  test('いまの空きに入らないものは、選ぶ前に分かる。選んだ結果と同じ', async () => {
    const { user } = renderApp();
    await write(user, '大そうじ 11時間', '映画 2時間', '読書 1h');
    expect(rowTexts()).toEqual(['読書1時間', '映画2時間', '大そうじ11時間']);
    await user.click(pick('大そうじ'));
    expect(rowTexts()).toEqual(['読書1時間', '映画2時間入らない', '大そうじ11時間9:10から']);
    await user.click(pick('映画'));
    expect(rowTexts()[1]).toBe('映画2時間入らない');
    expect(pick('映画')).toBeChecked();
    expect(blocks()).toHaveLength(1);
  });

  test('開き直しても、選んだものと時刻が残る', async () => {
    const { user, storage, unmount } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('洗濯'));
    await user.click(pick('読書'));
    unmount();
    vi.setSystemTime(new Date(2026, 5, 10, 9, 30));
    const setItem = vi.spyOn(storage, 'setItem');
    renderApp(storage);
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書1時間外す']);
    expect(setItem).not.toHaveBeenCalled();
  });

  test('選んだものがあっても、リセットや共有など、まだ動かない部品を置かない', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 11時間', '読書 3h');
    await user.click(pick('洗濯'));
    await user.click(pick('読書'));
    await user.type(textField(), '洗濯');
    expect(
      screen.queryByText(/今日をリセット|新しい日|ログイン|共有|くり返す/),
    ).not.toBeInTheDocument();
  });
});

describe('R4: 外す', () => {
  test('時間割から1手で外せる。一覧に残り、元に戻せる', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('洗濯'));
    await user.click(pick('読書'));
    await user.click(button('洗濯を今日から外す'));
    expect(blocks()).toEqual(['9:10読書1時間外す']);
    expect(rowTexts()).toEqual(['読書1時間9:10から', '洗濯40分']);
    expect(toast()).toHaveTextContent('「洗濯」を今日から外しました');
    expect(button('元に戻す')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書1時間外す']);
    expect(button('洗濯を今日から外す')).toHaveFocus();
  });

  test('判定から1手で外せて、収まる', async () => {
    const { user } = renderApp();
    await write(user, '大そうじ 11時間', '読書 1h', '映画 2時間');
    for (const name of ['大そうじ', '読書', '映画']) await user.click(pick(name));
    expect(verdict()).toHaveTextContent('今日中に入りきりません続けて空いているのは最長 50分');
    expect(unfit()).toEqual(['映画2時間・外すと収まります外す']);
    await user.click(within(verdict()).getByRole('button', { name: '映画を今日から外す' }));
    expect(verdict()).toHaveTextContent('今日中に収まります空き 50分');
    expect(toast()).toHaveTextContent('「映画」を今日から外しました');
    await user.keyboard('{Enter}');
    expect(unfit()).toHaveLength(1);
  });

  test('勧めが、入らないものの中にないときと、2件のとき', async () => {
    const { user } = renderApp();
    await write(user, '大そうじ 11時間', '読書 1h', '映画 90分', '散歩 90分');
    for (const name of ['大そうじ', '読書', '映画', '散歩']) await user.click(pick(name));
    expect(unfit()).toEqual(['映画1時間30分外す', '散歩1時間30分外す']);
    expect(verdict()).toHaveTextContent('「大そうじ」11時間を外すと収まります');

    await user.click(pick('散歩'));
    await write(user, '長い 700分');
    await user.click(pick('長い'));
    expect(verdict()).toHaveTextContent('入らない2件を外すと収まります');
    await user.click(button('入らない2件を今日から外す'));
    expect(toast()).toHaveTextContent('2件を今日から外しました');
    expect(verdict()).toHaveTextContent('今日中に収まります');
    await user.click(button('元に戻す'));
    expect(unfit()).toHaveLength(2);
  });

  test('削除しても、判定と時間割が変わり、元に戻せる', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('洗濯'));
    await user.click(pick('読書'));
    await user.click(button('洗濯を削除'));
    expect(blocks()).toEqual(['9:10読書1時間外す']);
    await user.click(button('元に戻す'));
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書1時間外す']);
  });
});

describe('R6: 変えると、判定がすぐに変わる', () => {
  test('時間、予定、使える時間', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    await user.click(pick('洗濯'));
    await user.click(within(verdict()).queryByRole('button') ?? button(/^洗濯 ?40分 ?9:10/));
    await user.click(within(dialog()).getByRole('button', { name: '長くする' }));
    expect(verdict()).toHaveTextContent('空き 12時間5分');
    await user.keyboard('{Escape}');
    await user.click(button('元に戻す'));
    expect(verdict()).toHaveTextContent('空き 12時間10分');

    await write(user, '来客 9:00-10:00');
    expect(blocks()).toEqual(['9:00来客9:00–10:00外す', '10:00洗濯40分外す']);
    expect(verdict()).toHaveTextContent('空き 11時間20分');
    setTime('1日のおわり', '10:30');
    expect(verdict()).toHaveTextContent('今日中に入りきりません');
    expect(unfit()).toEqual(['洗濯40分・外すと収まります外す']);
  });

  test('入らないものの名前を押すと編集が開き、短くすれば収まる', async () => {
    const { user } = renderApp();
    await write(user, '大そうじ 13時間');
    await user.click(pick('大そうじ'));
    await user.click(within(verdict()).getByRole('button', { name: /^大そうじ ?13時間/ }));
    const time = screen.getByRole('textbox', { name: 'かかる時間（分）' });
    await user.clear(time);
    await user.type(time, '60{Enter}');
    expect(verdict()).toHaveTextContent('今日中に収まります');
    expect(button(/^大そうじ ?1時間 ?9:10から/)).toHaveFocus();
  });

  test('始まったタスクに予定を重ねると、重なりが出て、「空きに移す」で直せる', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    await user.click(pick('洗濯'));
    goTo(5, 10, 9, 20);
    await write(user, '来客 9:30-10:00');
    expect(verdict()).toHaveTextContent('時間が重なっています「洗濯」と「来客」');
    expect(blocks()[0]).toContain('重なり');
    await user.click(within(verdict()).getByRole('button', { name: '空きに移す' }));
    expect(verdict()).toHaveTextContent('今日中に収まります');
    expect(rowTexts()[0]).toBe('洗濯40分10:00から');
  });
});

describe('R6: 時間を過ぎたもの', () => {
  const openLate = async () => {
    const app = renderApp();
    await write(app.user, '洗濯 40分', '読書 1h');
    await app.user.click(pick('洗濯'));
    await app.user.click(pick('読書'));
    goTo(5, 10, 9, 55);
    return app;
  };

  test('触らなくても知らせ、「収まります」と出さない。1手で並べ直せて、1手で戻せる', async () => {
    const { user } = await openLate();
    expect(verdict()).toHaveTextContent('1件が時間を過ぎています未完了のまま残っています');
    expect(verdict()).not.toHaveTextContent('収まります');
    expect(rowTexts()).toEqual(['読書1時間9:50から', '洗濯40分過ぎました']);
    expect(blocks()[0]).toBe('9:10洗濯40分時間を過ぎました外す');

    await user.click(button('いまから並べ直す'));
    expect(blocks()).toEqual(['9:55洗濯40分外す', '10:35読書1時間外す']);
    expect(verdict()).toHaveTextContent('今日中に収まります');
    expect(toast()).toHaveTextContent('終わっていないものを、いまから並べ直しました');
    expect(button('元に戻す')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(rowTexts()).toEqual(['読書1時間9:50から', '洗濯40分過ぎました']);
    expect(button('いまから並べ直す')).toHaveFocus();
  });

  test('入らないものがあるときも、過ぎたものがあれば並べ直せる', async () => {
    const { user } = await openLate();
    await write(user, '長い 20時間');
    await user.click(pick('長い'));
    expect(verdict()).toHaveTextContent('今日中に入りきりません');
    expect(unfit()).toEqual(['長い20時間外す']);
    await user.click(button('いまから並べ直す'));
    expect(unfit()).toEqual(['長い20時間・外すと収まります外す']);
  });

  test('時計の合図が遅れていても、押したときの時刻より前には置かない', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    vi.setSystemTime(new Date(2026, 5, 10, 11, 2));
    await user.click(pick('洗濯'));
    expect(blocks()).toEqual(['11:05洗濯40分外す']);
  });

  test('並べ直して入らなくなったものは、件数を知らせる', async () => {
    const { user } = await openLate();
    setTime('1日のおわり', '11:00');
    await user.click(button('いまから並べ直す'));
    expect(toast()).toHaveTextContent(
      '終わっていないものを、いまから並べ直しました。1件は入りません',
    );
  });

  test('青く塗るボタンは1つ。書いている間は「追加」', async () => {
    const { user } = await openLate();
    const primary = () => [...document.querySelectorAll('.primary')].map((b) => b.textContent);
    expect(primary()).toEqual(['いまから並べ直す']);
    await user.type(textField(), '買い物');
    expect(primary()).toEqual(['追加']);
  });
});

describe('R1: 書いている途中に、もう書いてあるものを選ぶ', () => {
  const written = () => screen.queryByRole('list', { name: 'もう書いてあるもの' });
  const names = () =>
    written()
      ? within(written() as HTMLElement)
          .getAllByRole('listitem')
          .map((row) => row.textContent)
      : [];
  const open = async () => {
    const app = renderApp();
    await write(app.user, '買い物メモの整理', '夜の買い物 45分', '買い物', '洗濯', '買い物 13:00');
    return app;
  };

  test('名前が2文字以上なら、同じ名前、始まり、含むの順に2件まで出す。予定は出さない', async () => {
    const { user } = await open();
    await user.type(textField(), '買');
    expect(written()).not.toBeInTheDocument();
    await user.type(textField(), 'い');
    expect(names()).toEqual(['買い物仮 30分', '買い物メモの整理仮 30分']);
    await user.type(textField(), '物 朝');
    expect(names()).toEqual([]);
    await user.type(textField(), '{Backspace}{Backspace}');
    expect(names()).toEqual(['買い物仮 30分', '買い物メモの整理仮 30分']);
    await user.type(textField(), 'メモ 40分');
    expect(names()).toEqual(['買い物メモの整理仮 30分']);
  });

  test('選ぶと書きかけが消えて閉じる。「元に戻す」で、選んだことと書きかけの両方が戻る', async () => {
    const { user } = await open();
    await user.type(textField(), '夜の買い 20分');
    await user.click(within(written() as HTMLElement).getByRole('switch'));
    expect(textField()).toHaveValue('');
    expect(textField()).toHaveFocus();
    expect(written()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '長くする' })).not.toBeInTheDocument();
    expect(pick('夜の買い物')).toBeChecked();
    expect(rows()).toHaveLength(4);
    expect(toast()).toHaveTextContent('一覧の「夜の買い物」を選びました');

    await user.click(button('元に戻す'));
    expect(pick('夜の買い物')).not.toBeChecked();
    expect(textField()).toHaveValue('夜の買い 20分');
    expect(textField()).toHaveFocus();
  });

  test('選んだ後に書き始めた文は、「元に戻す」で消えない', async () => {
    const { user } = await open();
    await user.type(textField(), '夜の買い');
    await user.click(within(written() as HTMLElement).getByRole('switch'));
    await user.type(textField(), '新しい文');
    await user.click(button('元に戻す'));
    expect(pick('夜の買い物')).not.toBeChecked();
    expect(textField()).toHaveValue('新しい文');
  });

  test('スイッチの上の Enter は「追加」、Space は切り替え', async () => {
    const { user } = await open();
    await user.type(textField(), '洗濯');
    act(() =>
      within(written() as HTMLElement)
        .getByRole('switch')
        .focus(),
    );
    await user.keyboard('{Enter}');
    expect(rows()).toHaveLength(5);
    await user.type(textField(), '夜の買い');
    act(() =>
      within(written() as HTMLElement)
        .getByRole('switch')
        .focus(),
    );
    await user.keyboard(' ');
    expect(pick('夜の買い物')).toBeChecked();
    expect(rows()).toHaveLength(5);
  });

  test('もう選んであるものを外すときは、書きかけを消さない', async () => {
    const { user } = await open();
    await user.click(pick('夜の買い物'));
    await user.type(textField(), '夜の買い');
    await user.click(within(written() as HTMLElement).getByRole('switch'));
    expect(pick('夜の買い物')).not.toBeChecked();
    expect(textField()).toHaveValue('夜の買い');
    expect(written()).toBeInTheDocument();
  });
});

describe('R4: 時刻を決めて予定に変える', () => {
  test('「今日やる」はなくなり、同じ編集の中で戻せば、元に戻る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('洗濯'));
    await user.click(pick('読書'));
    await user.click(button(/^読書 ?1時間 ?9:50/));
    const clock = within(dialog()).getByRole('switch', { name: '時刻を決める' });
    await user.click(clock);
    // いま置いてある時刻から始まる
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書9:50–10:50外す']);
    expect(screen.queryByRole('switch', { name: '今日やる: 読書' })).not.toBeInTheDocument();
    expect(verdict()).toHaveTextContent('今日中に収まります');
    await user.click(clock);
    expect(pick('読書')).toBeChecked();
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書1時間外す']);

    await user.click(clock);
    await user.keyboard('{Escape}');
    await user.click(button('元に戻す'));
    expect(pick('読書')).toBeChecked();
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書1時間外す']);
  });
});

describe('R12: 手数', () => {
  test('思いついたことを今日やるまで3手。5件書いて3件選び、判定まで13手', async () => {
    const { user } = renderApp();
    let steps = 0;
    const step = async (work: Promise<void>) => {
      steps++;
      await work;
    };
    for (const text of ['洗濯 40分', '読書', '買い物', '掃除', '散歩']) {
      await step(user.type(textField(), text));
      await step(user.keyboard('{Enter}'));
    }
    await step(user.click(pick('散歩')));
    expect(pick('散歩')).toBeChecked();
    for (const name of ['読書', '洗濯']) await step(user.click(pick(name)));
    expect(steps).toBe(13);
    expect(verdict()).toHaveTextContent('今日中に収まります空き 11時間10分');
  });

  test('↑↓ で「今日やる」の間を動き、Space で続けて選べる', async () => {
    const { user } = renderApp();
    await write(user, '洗濯', '読書', '朝会 13:00');
    act(() => pick('読書').focus());
    await user.keyboard(' {ArrowDown} ');
    expect(pick('読書')).toBeChecked();
    expect(pick('洗濯')).toBeChecked();
    expect(pick('洗濯')).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(textField()).toHaveFocus();
  });
});

describe('R9: 別のタブ', () => {
  const NOW = at(9, 10);

  test('別々の項目を選んでも、両方が選ばれ、重ならずに並ぶ。書き込みは続かない', async () => {
    const { user, storage } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    const other = createStore(() => storage);
    // もう片方は、まだ保存できていない
    storage.blocked = true;
    other.change((doc) =>
      arrange(
        choose(doc, itemNamed(doc, '読書'), WEDNESDAY, Date.now() + 5),
        WEDNESDAY,
        NOW,
        Date.now(),
      ),
    );
    storage.blocked = false;
    await user.click(pick('洗濯'));
    other.sync();
    notifyOtherTabSaved();
    expect(blocks()).toEqual(['9:10洗濯40分外す', '9:50読書1時間外す']);

    other.sync();
    expect(other.getState().doc.items.filter(isTask)).toHaveLength(2);
    const setItem = vi.spyOn(storage, 'setItem');
    notifyOtherTabSaved();
    other.sync();
    notifyOtherTabSaved();
    expect(setItem).not.toHaveBeenCalled();
  });

  test('2つの画面を開いたままでも、書き直し合わずに落ち着く', async () => {
    const { user, storage } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    renderApp(storage);
    const setItem = vi.spyOn(storage, 'setItem');
    const [mine, theirs] = screen.getAllByRole('switch', { name: '今日やる: 洗濯' });
    await user.click(mine as HTMLElement);
    for (let i = 0; i < 5; i++) notifyOtherTabSaved();
    expect(theirs).toBeChecked();
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  test('「元に戻す」は、その間に別のタブで直した内容を消さない', async () => {
    const { user, storage } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('洗濯'));
    await user.click(button('洗濯を今日から外す'));
    const other = createStore(() => storage);
    other.change((doc) => {
      const item = itemNamed(doc, '読書');
      return writeContent(doc, item, { ...item.content, name: '読書会' }, Date.now() + 1000);
    });
    notifyOtherTabSaved();
    await user.click(button('元に戻す'));
    expect(rowTexts()).toEqual(['読書会1時間', '洗濯40分9:10から']);
  });
});

describe('日付が変わったとき', () => {
  test('選んだまま、いまから後に並び直る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('読書'));
    await user.click(pick('洗濯'));
    goTo(5, 11, 7, 30);
    expect(blocks()).toEqual(['8:00読書1時間外す', '9:00洗濯40分外す']);
    expect(verdict()).toHaveTextContent('今日中に収まります');
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日（木）');
  });

  test('次の日に開き直しても同じ', async () => {
    const { user, storage, unmount } = renderApp();
    await write(user, '洗濯 40分');
    await user.click(pick('洗濯'));
    unmount();
    vi.setSystemTime(new Date(2026, 5, 11, 10, 3));
    renderApp(storage);
    expect(blocks()).toEqual(['10:05洗濯40分外す']);
  });

  test('編集の途中なら、閉じてから並び直る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    await user.click(pick('洗濯'));
    await user.click(button(/^洗濯 ?40分 ?9:10/));
    goTo(5, 11, 8, 30);
    await user.type(within(dialog()).getByRole('textbox', { name: '名前' }), '2');
    expect(verdict()).toHaveTextContent('時間を過ぎています');
    expect(blocks()).toEqual(['9:10洗濯240分時間を過ぎました外す']);
    await user.keyboard('{Escape}');
    expect(blocks()).toEqual(['8:30洗濯240分外す']);
    await user.click(button('元に戻す'));
    expect(blocks()).toEqual(['8:30洗濯40分外す']);
  });

  test('書いている途中なら、書き終わってから並び直る', async () => {
    const { user } = renderApp();
    await write(user, '洗濯 40分');
    await user.click(pick('洗濯'));
    await user.type(textField(), '読書');
    goTo(5, 11, 8, 30);
    expect(verdict()).toHaveTextContent('時間を過ぎています');
    await user.keyboard('{Enter}');
    expect(blocks()).toEqual(['8:30洗濯40分外す']);
  });
});

test('1分ごとの更新で、変わるものがなければ、一覧を描き直さない', async () => {
  vi.useRealTimers();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 10, 9, 10));
  const { storage, unmount } = renderApp();
  fireEvent.change(textField(), { target: { value: '洗濯 5分' } });
  fireEvent.submit(textField().closest('form') as HTMLFormElement);
  fireEvent.click(pick('洗濯'));
  expect(storage.getItem(STORAGE_KEY)).toContain('洗濯');
  const pass = () => act(() => void vi.advanceTimersByTime(60_100));
  const before = listRenders.count;
  pass();
  expect(verdict()).toHaveTextContent('空き 12時間45分');
  for (let i = 0; i < 3; i++) pass();
  expect(listRenders.count).toBe(before);
  pass();
  expect(verdict()).toHaveTextContent('1件が時間を過ぎています');
  expect(rowTexts()).toEqual(['洗濯5分過ぎました']);
  expect(listRenders.count).toBe(before + 1);
  expect(screen.getByRole('status')).not.toHaveTextContent('過ぎて');
  unmount();
});
