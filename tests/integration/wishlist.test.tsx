import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore } from '../../src/storage/store';
import { addItem, deleteItem, writeContent } from '../../src/todo/items';
import { FakeStorage } from '../helpers/fakeStorage';
import { notifyOtherTabSaved, renderApp } from '../helpers/renderApp';

const textField = () => screen.getByRole('textbox', { name: 'やりたいことを書く' });
const timeField = () => screen.getByRole('textbox', { name: 'かかる時間（分）' });
const rows = () =>
  within(screen.getByRole('main'))
    .queryAllByRole('listitem')
    .map((row) => within(row).getAllByRole('button')[0]?.textContent);
const editButton = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name}(?!.*を削除$)`) });
const dialog = () => screen.getByRole('dialog', { name: '直す' });
const toast = () => document.querySelector('.toast');
const nameField = () => within(dialog()).getByRole('textbox', { name: '名前' });

// 夜に試すと「入らない」が付くので、時刻をそろえる
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 10, 9, 10));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('R1: 書く', () => {
  test('名前と時間を続けて書いて Enter を押すと、一番上に入り、そのまま次を書ける', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯 40分{Enter}');
    expect(textField()).toHaveValue('');
    expect(textField()).toHaveFocus();
    await user.keyboard('読書 1h{Enter}');

    expect(rows()).toEqual(['読書1時間', '洗濯40分']);
  });

  test('時間を書かなければ、仮の30分だと分かる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯{Enter}');
    expect(rows()).toEqual(['洗濯仮 30分']);
  });

  test('何も書いていないときの部品は、欄と「追加」だけ', () => {
    renderApp();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['追加']);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.queryByText(/今日をリセット|ログイン|くり返す/)).not.toBeInTheDocument();
  });

  test('部品だけでも時間を決められ、部品の上の Enter も「追加」になる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    const longer = screen.getByRole('button', { name: '長くする' });
    await user.click(longer);
    expect(textField()).toHaveFocus();
    act(() => longer.focus());
    await user.keyboard('{Enter}');

    expect(rows()).toEqual(['洗濯45分']);
    expect(textField()).toHaveFocus();
  });

  test('時間の欄に入れると、読んだ値が追加の前に見え、Enter で追加できる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    await user.click(timeField());
    await user.clear(timeField());
    await user.type(timeField(), '150');
    expect(screen.getByRole('group', { name: '時間' }).parentElement).toHaveTextContent(
      '2時間30分',
    );
    await user.keyboard('{Enter}');
    expect(rows()).toEqual(['洗濯2時間30分']);
  });

  test('時間の欄の ↑↓ で、刻みの分だけ増減する', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    await user.click(timeField());
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowDown}');
    expect(timeField()).toHaveValue('45分');
  });

  test('押し続けると、続けて増える。離すと止まる', async () => {
    vi.useFakeTimers();
    try {
      renderApp();
      fireEvent.change(textField(), { target: { value: '洗濯' } });
      const longer = screen.getByRole('button', { name: '長くする' });
      fireEvent.pointerDown(longer);
      act(() => void vi.advanceTimersByTime(450));
      expect(timeField()).toHaveValue('45分');
      act(() => void vi.advanceTimersByTime(110));
      act(() => void vi.advanceTimersByTime(110));
      expect(timeField()).toHaveValue('1時間15分');
      fireEvent.pointerUp(longer);
      fireEvent.click(longer, { detail: 1 });
      act(() => void vi.advanceTimersByTime(1000));
      expect(timeField()).toHaveValue('1時間15分');
    } finally {
      vi.useRealTimers();
    }
  });

  test('読み取った時間は、1手で名前に戻せる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '映画の感想 40分');
    expect(timeField()).toHaveValue('40分');
    await user.click(screen.getByRole('button', { name: '「40分」を名前に戻す' }));
    expect(textField()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(rows()).toEqual(['映画の感想 40分仮 30分']);
  });

  test('Esc と外を押すと部品だけが閉じ、書きかけは残る。欄を押すとまた開く', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: '長くする' })).not.toBeInTheDocument();
    expect(textField()).toHaveValue('洗濯');
    await user.click(textField());
    expect(screen.getByRole('button', { name: '長くする' })).toBeInTheDocument();
    await user.click(screen.getByRole('main'));
    expect(screen.queryByRole('button', { name: '長くする' })).not.toBeInTheDocument();
    expect(textField()).toHaveValue('洗濯');
  });

  describe('時間を決めてから文を消したとき', () => {
    const startAndErase = async () => {
      const { user } = renderApp();
      await user.type(textField(), '前からある{Enter}長押し');
      await user.click(screen.getByRole('button', { name: '長くする' }));
      await user.clear(textField());
      expect(timeField()).toHaveValue('45分');
      return user;
    };
    type User = Awaited<ReturnType<typeof startAndErase>>;

    test.each([
      ['Esc を押す', (user: User) => user.keyboard('{Escape}')],
      ['外を押す', (user: User) => user.click(screen.getByRole('main'))],
      [
        'フォーカスが外へ移る',
        () => act(() => screen.getByRole('button', { name: '前からあるを削除' }).focus()),
      ],
    ])('%sと部品が閉じ、次に書くものに前の時間が付かない', async (_, close) => {
      const user = await startAndErase();
      await close(user);
      expect(screen.queryByRole('button', { name: '長くする' })).not.toBeInTheDocument();
      await user.type(textField(), '次{Enter}');
      expect(rows()).toEqual(['次仮 30分', '前からある仮 30分']);
    });

    test('時間の欄に入力した後で閉じても、前の時間が付かない', async () => {
      const user = await startAndErase();
      await user.clear(timeField());
      await user.type(timeField(), '90');
      act(() => screen.getByRole('button', { name: '前からあるを削除' }).focus());
      await user.type(textField(), '次{Enter}');
      expect(rows()).toEqual(['次仮 30分', '前からある仮 30分']);
    });

    test('部品を閉じずに名前を打ち直すだけなら、時間は残る', async () => {
      const user = await startAndErase();
      await user.type(textField(), '打ち直し{Enter}');
      expect(rows()).toEqual(['打ち直し45分', '前からある仮 30分']);
    });
  });

  test('文が残っていれば、部品を閉じても、決めた時間は残る', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    await user.click(screen.getByRole('button', { name: '長くする' }));
    await user.keyboard('{Escape}{Enter}');
    expect(rows()).toEqual(['洗濯45分']);
  });

  test('日本語の変換を確定する Enter では追加しない', () => {
    renderApp();
    const field = textField();
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: '洗濯' } });
    // Chrome は変換中の Enter を isComposing、Safari は確定した後の keyCode 229 で送る
    // どちらも既定の動き（フォームの送信）を止める
    expect(fireEvent.keyDown(field, { key: 'Enter', isComposing: true, keyCode: 229 })).toBe(false);
    fireEvent.compositionEnd(field);
    expect(fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 })).toBe(false);
    expect(field).toHaveValue('洗濯');
    expect(rows()).toEqual([]);

    fireEvent.submit(field.closest('form') as HTMLFormElement);
    expect(rows()).toEqual(['洗濯仮 30分']);
  });

  test('書いたものは名前としてそのまま出し、HTML として扱わない', async () => {
    const { user } = renderApp();
    await user.type(textField(), '<b>本</b> & "傘"{Enter}');
    expect(rows()).toEqual(['<b>本</b> & "傘"仮 30分']);
  });
});

describe('R1: 追加できないときは、理由を出す', () => {
  test('名前が空', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByRole('alert')).toHaveTextContent('名前を書いてください');
    expect(textField()).toBeInvalid();
    expect(textField()).toHaveFocus();
    expect(rows()).toEqual([]);

    await user.keyboard('本');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('文に書いた時間が0分', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯 0分{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('時間は1分以上にしてください');
    expect(rows()).toEqual([]);
    expect(textField()).toHaveValue('洗濯 0分');
  });

  test('時間の欄が0分。閉じた部品も開いて、間違いを見せる', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯');
    await user.click(timeField());
    await user.clear(timeField());
    await user.type(timeField(), '0');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.keyboard('{Escape}{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('時間は1分以上にしてください');
    expect(timeField()).toBeInvalid();
    expect(timeField()).toHaveFocus();
    expect(rows()).toEqual([]);
  });
});

describe('R1: 直す', () => {
  const start = async (text = '靴を磨く 20分') => {
    const app = renderApp();
    await app.user.type(textField(), `${text}{Enter}`);
    await app.user.click(editButton('靴を磨く'));
    return app;
  };

  test.each([
    ['Enter', (user: ReturnType<typeof renderApp>['user']) => user.keyboard('{Enter}')],
    ['Esc', (user: ReturnType<typeof renderApp>['user']) => user.keyboard('{Escape}')],
    [
      '「閉じる」',
      (user: ReturnType<typeof renderApp>['user']) =>
        user.click(within(dialog()).getByRole('button', { name: '閉じる' })),
    ],
    [
      '外を押す',
      (user: ReturnType<typeof renderApp>['user']) =>
        user.click(document.querySelector('.veil') as Element),
    ],
  ])('%s で閉じても、変えた名前と時間が残り、1手で元に戻せる', async (_, close) => {
    const { user } = await start();
    expect(nameField()).toHaveFocus();
    await user.type(nameField(), '（黒）');
    await user.click(screen.getByRole('button', { name: '長くする' }));
    await close(user);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rows()).toEqual(['靴を磨く（黒）25分']);
    expect(editButton('靴を磨く')).toHaveFocus();
    expect(toast()).toHaveTextContent('「靴を磨く（黒）」を直しました');

    await user.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(rows()).toEqual(['靴を磨く20分']);
    expect(screen.queryByRole('button', { name: '元に戻す' })).not.toBeInTheDocument();
  });

  test('変えなければ、何も出さない', async () => {
    const { user } = await start();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: '元に戻す' })).not.toBeInTheDocument();
  });

  test('仮の時間は、時間を触るまで仮のまま', async () => {
    const { user } = await start('靴を磨く');
    await user.type(nameField(), '夜{Enter}');
    expect(rows()).toEqual(['靴を磨く夜仮 30分']);
  });

  test('Enter では、名前が空なら閉じずに理由を出す。Esc なら使えない名前だけを捨てる', async () => {
    const { user } = await start();
    await user.clear(nameField());
    await user.keyboard('{Enter}');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('名前を書いてください');
    expect(nameField()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(rows()).toEqual(['靴を磨く20分']);
    expect(toast()).toHaveTextContent('「靴を磨く」の名前は使えない値だったので、前のままです');
  });

  test('時間が0分のとき、Enter では理由を出し、Esc なら時間だけが前のままになる', async () => {
    const { user } = await start();
    await user.type(nameField(), '夜');
    await user.clear(timeField());
    await user.type(timeField(), '0{Enter}');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('時間は1分以上にしてください');
    await user.keyboard('{Escape}');
    expect(rows()).toEqual(['靴を磨く夜20分']);
    expect(toast()).toHaveTextContent(
      '「靴を磨く夜」を直しました。時間は使えない値だったので、前のままです',
    );
  });

  test('変えた内容は、閉じる前に保存される', async () => {
    const { user, storage, unmount } = await start();
    await user.type(nameField(), '夜');
    unmount();
    renderApp(storage);
    expect(rows()).toEqual(['靴を磨く夜20分']);
  });

  test('変換中の Esc と Enter では閉じない', async () => {
    await start();
    fireEvent.keyDown(nameField(), { key: 'Escape', isComposing: true, keyCode: 229 });
    fireEvent.keyDown(nameField(), { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(dialog()).toBeInTheDocument();
  });

  test('Tab は、編集の中で輪になる', async () => {
    const { user } = await start();
    await user.tab({ shift: true });
    expect(screen.getByRole('switch', { name: '時刻を決める' })).toHaveFocus();
    await user.tab();
    expect(nameField()).toHaveFocus();
  });
});

describe('R1: 削除', () => {
  test('1手で消え、次の行に進む。元に戻すと同じ場所に戻る', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯{Enter}読書{Enter}買い物{Enter}');
    await user.click(screen.getByRole('button', { name: '読書を削除' }));

    expect(rows()).toEqual(['買い物仮 30分', '洗濯仮 30分']);
    expect(screen.getByRole('button', { name: '洗濯を削除' })).toHaveFocus();
    expect(toast()).toHaveTextContent('「読書」を削除しました');
    await user.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(rows()).toEqual(['買い物仮 30分', '読書仮 30分', '洗濯仮 30分']);
  });

  test('最後の行なら前の行、1つもなくなれば書く欄に進む', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯{Enter}読書{Enter}');
    await user.click(screen.getByRole('button', { name: '洗濯を削除' }));
    expect(screen.getByRole('button', { name: '読書を削除' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '読書を削除' }));
    expect(textField()).toHaveFocus();
    expect(screen.getByText('思いついたことを、上に書いてください')).toBeInTheDocument();
  });

  test('知らせは10秒で消える。マウスがある間は消えない。次に何かを変えると消える', async () => {
    vi.useFakeTimers();
    try {
      renderApp();
      const write = (text: string) => {
        fireEvent.change(textField(), { target: { value: text } });
        fireEvent.submit(textField().closest('form') as HTMLFormElement);
      };
      const undo = () => screen.queryByRole('button', { name: '元に戻す' });
      write('洗濯');
      write('読書');
      fireEvent.click(screen.getByRole('button', { name: '洗濯を削除' }));
      const toast = undo()?.parentElement as HTMLElement;
      fireEvent.mouseEnter(toast);
      act(() => void vi.advanceTimersByTime(20_000));
      expect(undo()).toBeInTheDocument();
      fireEvent.mouseLeave(toast);
      act(() => void vi.advanceTimersByTime(9_900));
      expect(undo()).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(200));
      expect(undo()).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '読書を削除' }));
      write('買い物');
      expect(undo()).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('知らせにフォーカスがある間は消えない。離れると10秒で消える', () => {
    vi.useFakeTimers();
    try {
      renderApp();
      fireEvent.change(textField(), { target: { value: '洗濯' } });
      fireEvent.submit(textField().closest('form') as HTMLFormElement);
      fireEvent.click(screen.getByRole('button', { name: '洗濯を削除' }));
      act(() => screen.getByRole('button', { name: '元に戻す' }).focus());
      act(() => void vi.advanceTimersByTime(20_000));
      expect(toast()).toBeInTheDocument();
      act(() => textField().focus());
      act(() => void vi.advanceTimersByTime(9_900));
      expect(toast()).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(200));
      expect(toast()).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('R12: キーボードだけで使える', () => {
  test('書く欄と一覧の間、行と行の間を ↑↓ で動ける', async () => {
    const { user } = renderApp();
    await user.type(textField(), '洗濯{Enter}読書{Enter}');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('switch', { name: '今日やる: 読書' })).toHaveFocus();
    await user.tab();
    expect(editButton('読書')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(editButton('洗濯')).toHaveFocus();
    await user.tab();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('button', { name: '読書を削除' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(textField()).toHaveFocus();
  });
});

describe('R9: 保存', () => {
  const notice = () => document.querySelector('.problem');

  test('開き直しても、名前、時間、仮の印、並びが残っている', async () => {
    const { user, storage, unmount } = renderApp();
    await user.type(textField(), '洗濯 40分{Enter}読書{Enter}');
    unmount();
    renderApp(storage);
    expect(rows()).toEqual(['読書仮 30分', '洗濯40分']);
  });

  test('保存できないときは知らせ、書いたものは画面に残す。保存できたら消す', async () => {
    const { user, storage } = renderApp();
    storage.capacity = 0;
    await user.type(textField(), '洗濯{Enter}');
    expect(rows()).toEqual(['洗濯仮 30分']);
    expect(notice()).toHaveTextContent(
      'この端末に保存できませんでした。ページを閉じると、最後の変更が消えます。',
    );
    expect(screen.getByRole('status')).toHaveTextContent('この端末に保存できませんでした');

    storage.capacity = Infinity;
    fireEvent.focus(window);
    expect(notice()).not.toBeInTheDocument();
    expect(createStore(() => storage).getState().doc.items).toHaveLength(1);
  });

  test('保存した内容が読めないときは、そう知らせて空で始める', () => {
    const storage = new FakeStorage();
    storage.setItem('todo-plus', '壊れた');
    renderApp(storage);
    expect(notice()).toHaveTextContent('保存した内容を読み込めませんでした。空の状態から始めます');
    expect(rows()).toEqual([]);
  });
});

describe('R9: 別のタブで変えた内容', () => {
  const setup = async () => {
    const app = renderApp();
    await app.user.type(textField(), '洗濯 20分{Enter}');
    const other = createStore(() => app.storage);
    const item = other.getState().doc.items[0];
    if (!item) throw new Error('項目がない');
    return { ...app, other, item };
  };
  const later = () => Date.now() + 60_000;
  const input = (name: string) => ({ name, minutes: 20, estimated: false });

  test('操作しなくても出て、書きかけは消えない', async () => {
    const { user, other } = await setup();
    await user.type(textField(), '書きかけ');
    other.change((doc) => addItem(doc, input('別のタブ'), later(), 'x'));
    notifyOtherTabSaved();
    expect(rows()).toEqual(['別のタブ20分', '洗濯20分']);
    expect(textField()).toHaveValue('書きかけ');
    expect(textField()).toHaveFocus();
  });

  test('編集中の文字は変わらない。自分も変えていれば自分の変更、なければ届いた内容になる', async () => {
    const { user, other, item } = await setup();
    await user.click(editButton('洗濯'));
    await user.type(nameField(), '（自分）');
    other.change((doc) => writeContent(doc, item, input('洗濯（別のタブ）'), later()));
    notifyOtherTabSaved();
    expect(nameField()).toHaveValue('洗濯（自分）');
    await user.keyboard('{Escape}');
    expect(rows()).toEqual(['洗濯（自分）20分']);

    await user.click(editButton('洗濯'));
    other.sync();
    other.change((doc) => writeContent(doc, item, input('洗濯（届いた）'), later()));
    notifyOtherTabSaved();
    expect(nameField()).toHaveValue('洗濯（自分）');
    await user.keyboard('{Escape}');
    expect(rows()).toEqual(['洗濯（届いた）20分']);
  });

  test('編集中に別のタブで削除されても、変えていれば残る', async () => {
    const { user, other, item } = await setup();
    await user.click(editButton('洗濯'));
    await user.type(nameField(), 'と乾燥');
    other.change((doc) => deleteItem(doc, item.id, later()));
    notifyOtherTabSaved();
    expect(dialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(rows()).toEqual(['洗濯と乾燥20分']);
  });

  test('「元に戻す」は、その間に届いたほかの項目を消さない', async () => {
    const { user, other } = await setup();
    await user.click(screen.getByRole('button', { name: '洗濯を削除' }));
    other.change((doc) => addItem(doc, input('別のタブ'), later(), 'x'));
    notifyOtherTabSaved();
    await user.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(rows()).toEqual(['別のタブ20分', '洗濯20分']);
    other.sync();
    expect(other.getState().doc.items).toHaveLength(2);
  });
});

describe('上の帯の日付', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const openAt = (...time: [number, number, number, number, number, number]) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(...time));
    renderApp();
  };
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  test('開いたまま日をまたぐと、触らなくても変わる', () => {
    openAt(2026, 5, 10, 23, 58, 30);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日（水）');
    pass(60_000);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日（水）');
    pass(31_000);
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日（木）');
  });

  test('別のアプリから戻ると、すぐ合う', () => {
    openAt(2026, 11, 31, 12, 0, 0);
    vi.setSystemTime(new Date(2027, 0, 1, 9, 0, 0));
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByRole('banner')).toHaveTextContent('1月1日（金）');
  });

  test('書いている途中は変えず、終わるとすぐ変える', () => {
    openAt(2026, 5, 10, 23, 59, 30);
    fireEvent.change(textField(), { target: { value: '洗濯' } });
    pass(60_000);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日（水）');
    expect(textField()).toHaveValue('洗濯');
    fireEvent.submit(textField().closest('form') as HTMLFormElement);
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日（木）');
  });

  test('編集の途中も変えず、閉じるとすぐ変える', () => {
    openAt(2026, 5, 10, 23, 59, 30);
    fireEvent.change(textField(), { target: { value: '洗濯' } });
    fireEvent.submit(textField().closest('form') as HTMLFormElement);
    fireEvent.click(editButton('洗濯'));
    pass(60_000);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日（水）');
    fireEvent.keyDown(nameField(), { key: 'Escape' });
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日（木）');
  });

  test('端末の日付が前の日に戻っても、日付は戻さない', () => {
    openAt(2026, 5, 10, 0, 30, 0);
    vi.setSystemTime(new Date(2026, 5, 9, 17, 0, 0));
    fireEvent.focus(window);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日（水）');
  });
});

test('結果は、読み上げにも1か所で伝える', async () => {
  const { user } = renderApp();
  await user.type(textField(), '洗濯{Enter}');
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('「洗濯」を書きました'));
});
