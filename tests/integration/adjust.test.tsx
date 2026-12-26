import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore } from '../../src/storage/store';
import { choose, deleteItem, isLockedOn, setLock, writeContent } from '../../src/todo/items';
import { arrange } from '../../src/todo/plan';
import { at, itemNamed, WEDNESDAY } from '../helpers/plans';
import { notifyOtherTabSaved, renderApp } from '../helpers/renderApp';

type User = ReturnType<typeof renderApp>['user'];

const textField = () => screen.getByRole('textbox', { name: 'やりたいことを書く' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const pick = (name: string) =>
  within(screen.getByRole('list', { name: 'やりたいこと' })).getByRole('switch', {
    name: `今日やる: ${name}`,
  });
const wishRows = () =>
  within(screen.getByRole('list', { name: 'やりたいこと' })).getAllByRole('listitem');
const blockRows = () => {
  const list = screen.queryByRole('list', { name: '時間割' });
  return list ? within(list).getAllByRole('listitem') : [];
};
const block = (name: string) => {
  const found = blockRows().find((row) => row.querySelector('.name')?.textContent === name);
  if (!found) throw new Error(`${name}が時間割にない`);
  return found;
};
/** 名前と、左の時刻 */
const times = () =>
  Object.fromEntries(
    blockRows().map((row) => [
      row.querySelector('.name')?.textContent,
      row.querySelector('.handle, .block-time')?.textContent,
    ]),
  );
const handle = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name}、.*時刻を変える$`) });
const check = (name: string) =>
  within(screen.getByRole('list', { name: '時間割' })).getByRole('checkbox', {
    name: `${name}を完了にする`,
  });
const verdict = () => screen.getByRole('region', { name: '今日中に終わるか' });
const toast = () => document.querySelector('.toast');
const status = () => screen.getByRole('status');
const dialog = () => screen.getByRole('dialog', { name: 'はじめる時刻' });
const timeField = () => within(dialog()).getByLabelText('はじめる時刻');
const enterTime = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });

const write = (user: User, ...texts: string[]) =>
  user.type(textField(), texts.map((text) => `${text}{Enter}`).join(''));
const open = async (...texts: string[]) => {
  const app = renderApp();
  await write(app.user, ...texts);
  for (const text of texts) {
    const [name = ''] = text.split(' ');
    if (!/\d:\d/.test(text)) await app.user.click(pick(name));
  }
  return app;
};
const goTo = (...time: [number, number, number, number]) => {
  vi.setSystemTime(new Date(2026, ...time));
  fireEvent.focus(window);
};

/** 引く。1分は1.1px（48pxに足りない短い項目の中だけは、伸びている） */
const press = (target: Element, y: number, pointerType = 'mouse') =>
  fireEvent.pointerDown(target, {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    pointerType,
    clientY: y,
  });
const dragTo = (y: number) => fireEvent.pointerMove(window, { pointerId: 1, clientY: y });
const release = (target: Element) => {
  fireEvent.pointerUp(window, { pointerId: 1 });
  fireEvent.click(target);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 10, 9, 10));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('R5: 左の時刻を押して、時刻を入れる', () => {
  test('入れるとすぐに動き、ほかが避ける。閉じると知らせが出て、1手で元に戻せる', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    await user.click(handle('洗濯'));
    expect(timeField()).toHaveFocus();
    expect(timeField()).toHaveValue('09:10');
    expect(within(dialog()).queryByRole('button', { name: '自動に戻す' })).not.toBeInTheDocument();
    enterTime(timeField(), '14:05');
    expect(times()).toEqual({ 読書: '9:10', 洗濯: '14:05' });
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(handle('洗濯')).toHaveFocus();
    expect(block('洗濯')).toHaveTextContent('手で動かした');
    expect(toast()).toHaveTextContent('「洗濯」を14:05に動かしました');
    await user.click(button('元に戻す'));
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '9:50' });
    expect(block('洗濯')).not.toHaveTextContent('手で動かした');
  });

  test('手で決めたものは、選ぶ、外す、時間を変えるでも動かず、「自動に戻す」で戻せる', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    await user.click(handle('洗濯'));
    enterTime(timeField(), '14:05');
    await user.keyboard('{Escape}');
    await write(user, '散歩 30分');
    await user.click(pick('散歩'));
    await user.click(pick('読書'));
    expect(times()).toEqual({ 散歩: '9:10', 洗濯: '14:05' });
    await user.click(handle('洗濯'));
    await user.click(within(dialog()).getByRole('button', { name: '自動に戻す' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(times()).toEqual({ 洗濯: '9:10', 散歩: '9:50' });
    expect(toast()).toHaveTextContent('「洗濯」を9:10に動かしました');
    await user.click(button('元に戻す'));
    expect(times()).toEqual({ 散歩: '9:10', 洗濯: '14:05' });
  });

  test('使える時間の外なら動かさず、理由を出す。途中で入った値も残さない', async () => {
    const { user } = await open('洗濯 40分');
    await user.click(handle('洗濯'));
    enterTime(timeField(), '21:00');
    expect(times()).toEqual({ 洗濯: '21:00' });
    enterTime(timeField(), '21:50');
    expect(times()).toEqual({ 洗濯: '9:10' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      '使える時間は 8:00〜22:00 です。21:20までの時刻にしてください',
    );
    expect(timeField()).toBeInvalid();
    await user.keyboard('{Escape}');
    expect(toast()).toHaveTextContent('「洗濯」の時刻は使えない値だったので、前のままです');
    expect(block('洗濯')).not.toHaveTextContent('手で動かした');
  });

  test('変えなければ、何も出さない', async () => {
    const { user } = await open('洗濯 40分');
    await user.click(handle('洗濯'));
    await user.click(document.querySelector('.veil') as Element);
    expect(toast()).not.toBeInTheDocument();
    expect(block('洗濯')).not.toHaveTextContent('手で動かした');
  });

  test('手で決めたものを一覧で外したときだけ、「元に戻す」を出す', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    await user.click(pick('読書'));
    expect(toast()).not.toBeInTheDocument();
    await user.click(handle('洗濯'));
    enterTime(timeField(), '14:05');
    await user.keyboard('{Enter}');
    await user.click(pick('洗濯'));
    expect(toast()).toHaveTextContent('「洗濯」を今日から外しました');
    await user.click(button('元に戻す'));
    expect(times()).toEqual({ 洗濯: '14:05' });
  });
});

describe('R5: 前の日に手で決めた時刻', () => {
  test('次の日に過ぎていて使わなくなったら、その次の日にも使わない', async () => {
    const { user } = await open('洗濯 40分');
    await user.click(handle('洗濯'));
    enterTime(timeField(), '10:00');
    await user.keyboard('{Enter}');
    expect(block('洗濯')).toHaveTextContent('手で動かした');
    goTo(5, 11, 15, 0);
    expect(times()).toEqual({ 洗濯: '15:00' });
    expect(block('洗濯')).not.toHaveTextContent('手で動かした');
    goTo(5, 12, 8, 0);
    expect(times()).toEqual({ 洗濯: '8:00' });
    expect(block('洗濯')).not.toHaveTextContent('手で動かした');
  });
});

describe('R5: 矢印キー', () => {
  test('5分ずつ、Shift で15分ずつ動く。続けて動かした分を、1回で元に戻せる', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    act(() => handle('洗濯').focus());
    await user.keyboard('{ArrowDown}{Shift>}{ArrowDown}{/Shift}{ArrowUp}{ArrowDown}');
    expect(times()['洗濯']).toBe('9:30');
    expect(handle('洗濯')).toHaveFocus();
    expect(toast()).toHaveTextContent('「洗濯」を9:30に動かしました');
    expect(status()).toHaveTextContent('「洗濯」を9:30に動かしました');
    await user.click(button('元に戻す'));
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '9:50' });
  });

  test('続けて動かした後の「元に戻す」は、自動で動いたほかのものも、最初の前の時刻に戻す', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    act(() => handle('読書').focus());
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}{ArrowUp}');
    expect(times()).toEqual({ 読書: '9:30', 洗濯: '10:30' });
    // 前の時刻は、もう過ぎている。並べ直すだけでは戻らない
    goTo(5, 10, 9, 12);
    await user.click(button('元に戻す'));
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '9:50' });
  });

  test('並び順が入れ替わっても、横に並んでも、端まで動かし続けられる', async () => {
    const { user } = await open('洗濯 40分', '読書 30分', '会議 10:30-11:00');
    enterTime(screen.getByLabelText('1日のおわり'), '12:30');
    act(() => handle('洗濯').focus());
    for (let i = 0; i < 13; i++) {
      await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
      expect(handle('洗濯')).toHaveFocus();
    }
    expect(times()['洗濯']).toBe('11:50');
    for (let i = 0; i < 17; i++) {
      await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
      expect(handle('洗濯')).toHaveFocus();
    }
    expect(times()['洗濯']).toBe('8:00');
  });
});

describe('R5: 引いて動かす', () => {
  test('左の時刻は、指でもマウスでも引ける。離しても、時刻の欄は開かない', async () => {
    for (const pointerType of ['touch', 'mouse']) {
      const { unmount } = await open('洗濯 60分');
      const target = handle('洗濯');
      press(target, 100, pointerType);
      dragTo(103);
      expect(document.querySelector('.dragged')).not.toBeInTheDocument();
      dragTo(100 + 66 * 2 + 4);
      expect(document.querySelector('.dragged')).toBeInTheDocument();
      expect(times()).toEqual({ 洗濯: '11:15' });
      release(target);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(times()).toEqual({ 洗濯: '11:15' });
      expect(block('洗濯')).toHaveTextContent('手で動かした');
      expect(toast()).toHaveTextContent('「洗濯」を11:15に動かしました');
      unmount();
      localStorage.clear();
    }
  });

  test('項目の本体は、マウスなら引ける。指では動かない。引いた後に編集は開かない', async () => {
    const { user } = await open('洗濯 60分');
    const body = button(/^洗濯 ?1時間$/);
    press(body, 100, 'touch');
    dragTo(200);
    release(document.body);
    expect(times()).toEqual({ 洗濯: '9:10' });
    press(body, 100);
    dragTo(166);
    release(body);
    expect(times()).toEqual({ 洗濯: '10:10' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // 引かずに押せば、編集が開く
    await user.click(body);
    expect(screen.getByRole('dialog', { name: '直す' })).toBeInTheDocument();
  });

  test('「外す」や四角の上からは引けない。使える時間の外には出ない', async () => {
    await open('洗濯 60分');
    press(button('洗濯を今日から外す'), 100);
    dragTo(200);
    release(document.body);
    expect(times()).toEqual({ 洗濯: '9:10' });
    press(handle('洗濯'), 100);
    dragTo(5000);
    expect(times()).toEqual({ 洗濯: '21:00' });
    dragTo(-5000);
    release(document.body);
    expect(times()).toEqual({ 洗濯: '8:00' });
  });

  test('Esc で、引く前に戻る。その後に動かしても、離しても、何も起きない', async () => {
    const { user } = await open('洗濯 60分');
    press(handle('洗濯'), 100);
    dragTo(300);
    expect(times()).not.toEqual({ 洗濯: '9:10' });
    await user.keyboard('{Escape}');
    expect(times()).toEqual({ 洗濯: '9:10' });
    dragTo(400);
    release(handle('洗濯'));
    expect(times()).toEqual({ 洗濯: '9:10' });
    expect(toast()).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('OS にポインターを取られたら、引く前に戻る。次に押したときは、ふつうに開く', async () => {
    const { user } = await open('洗濯 60分');
    press(handle('洗濯'), 100, 'touch');
    dragTo(300);
    fireEvent.pointerCancel(window, { pointerId: 1 });
    expect(times()).toEqual({ 洗濯: '9:10' });
    dragTo(400);
    expect(times()).toEqual({ 洗濯: '9:10' });
    expect(toast()).not.toBeInTheDocument();
    await user.click(handle('洗濯'));
    expect(dialog()).toBeInTheDocument();
  });

  test('引いている途中に時間が過ぎても、別のタブの変更が届いても、指の下に残る', async () => {
    const { storage } = await open('洗濯 60分', '読書 30分');
    press(handle('洗濯'), 100);
    dragTo(100 + 66 * 3);
    const top = () => (document.querySelector('.dragged') as HTMLElement).style.top;
    const [before, text] = [top(), verdict().textContent];
    const time = times()['洗濯'];
    goTo(5, 10, 10, 20);
    expect(top()).toBe(before);
    expect(verdict().textContent).toBe(text);

    const other = createStore(() => storage);
    other.change((doc) => {
      const item = itemNamed(doc, '読書');
      const longer = writeContent(doc, item, { ...item.content, minutes: 90 }, Date.now() + 1);
      return arrange(longer, WEDNESDAY, at(10, 20), Date.now() + 1);
    });
    notifyOtherTabSaved();
    expect(top()).toBe(before);
    expect(times()['洗濯']).toBe(time);
    release(handle('洗濯'));
    expect(times()['洗濯']).toBe(time);
    expect(block('読書')).toHaveTextContent('1時間30分');
    expect(verdict().textContent).not.toBe(text);
  });

  test('引いている途中に日付が変わったら、離してから新しい日になる', async () => {
    await open('洗濯 60分');
    press(handle('洗濯'), 100);
    dragTo(100 + 66 * 5);
    goTo(5, 11, 0, 10);
    expect(screen.getByRole('banner')).toHaveTextContent('6月10日');
    release(handle('洗濯'));
    expect(screen.getByRole('banner')).toHaveTextContent('6月11日');
    expect(times()).toEqual({ 洗濯: '14:10' });
    expect(button('元に戻す')).toBeInTheDocument();
  });

  test('引いている途中に別のタブで削除されていたら、動かさない', async () => {
    const { storage } = await open('洗濯 60分', '読書 30分');
    press(handle('洗濯'), 100);
    dragTo(300);
    createStore(() => storage).change((doc) =>
      deleteItem(doc, itemNamed(doc, '洗濯').id, Date.now() + 1),
    );
    notifyOtherTabSaved();
    expect(times()).toHaveProperty('洗濯');
    release(document.body);
    expect(times()).toEqual({ 読書: '9:10' });
    expect(toast()).not.toBeInTheDocument();
  });
});

describe('R5: 重なりと、使える時間の外', () => {
  test('重なりを知らせ、1手で空きに移し、1手で戻せる', async () => {
    const { user } = await open('洗濯 40分', '昼食 12:00-13:00');
    await user.click(handle('洗濯'));
    enterTime(timeField(), '11:30');
    await user.keyboard('{Enter}');
    expect(verdict()).toHaveTextContent('時間が重なっています「洗濯」と「昼食」');
    expect(block('洗濯')).toHaveTextContent('重なり');
    expect(block('洗濯')).toHaveTextContent('11:30–12:10');
    await user.click(button('空きに移す'));
    expect(times()['洗濯']).toBe('9:10');
    expect(toast()).toHaveTextContent('「洗濯」を9:10に移しました');
    expect(button('元に戻す')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(block('洗濯')).toHaveTextContent('11:30–12:10');
    expect(button('空きに移す')).toHaveFocus();
  });

  test('使える時間の外に出たものを知らせ、2件とも1手で移せる', async () => {
    const { user } = await open('洗濯 40分', '読書 30分');
    for (const [name, time] of [
      ['洗濯', '21:00'],
      ['読書', '20:30'],
    ] as const) {
      await user.click(handle(name));
      enterTime(timeField(), time);
      await user.keyboard('{Enter}');
    }
    enterTime(screen.getByLabelText('1日のおわり'), '20:00');
    expect(verdict()).toHaveTextContent('使える時間の外に出ています「洗濯」と「読書」');
    expect(block('洗濯')).toHaveTextContent('使える時間の外');
    expect(screen.queryByRole('list', { name: '入らないもの' })).not.toBeInTheDocument();
    await user.click(button('空きに移す'));
    expect(toast()).toHaveTextContent('2件を空きに移しました');
    expect(verdict()).toHaveTextContent('今日中に収まります');
  });

  test('移せる空きがなければ、外さないと収まらないと知らせる', async () => {
    const { user } = await open('洗濯 40分', '読書 40分');
    enterTime(screen.getByLabelText('1日のおわり'), '10:30');
    await user.click(handle('洗濯'));
    enterTime(timeField(), '09:50');
    await user.keyboard('{Enter}');
    await user.click(handle('読書'));
    enterTime(timeField(), '09:30');
    await user.keyboard('{Enter}');
    await user.click(button('空きに移す'));
    expect(toast()).toHaveTextContent('「洗濯」を外さないと収まりません');
    expect(verdict()).toHaveTextContent('今日中に入りきりません');
  });
});

describe('R7: 完了', () => {
  test('1手で完了にでき、もう一度押すと取り消せる。一覧では「完了」になる', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    await user.click(check('洗濯'));
    expect(check('洗濯')).toBeChecked();
    expect(check('洗濯')).toHaveFocus();
    // 空いた時間に次のものが入り、横に並ぶ
    expect(block('洗濯')).toHaveTextContent('9:10–9:50');
    expect(times()['読書']).toBe('9:10');
    expect(within(block('洗濯')).queryByRole('button', { name: /外す/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^洗濯、/ })).not.toBeInTheDocument();
    expect(wishRows()[1]).toHaveTextContent('完了洗濯40分');
    expect(screen.queryByRole('switch', { name: '今日やる: 洗濯' })).not.toBeInTheDocument();
    expect(screen.getByText('1/2 完了')).toBeInTheDocument();
    expect(toast()).not.toBeInTheDocument();
    expect(status()).toHaveTextContent('「洗濯」を完了にしました。 今日中に収まります');

    await user.click(check('読書'));
    expect(verdict()).toHaveTextContent('今日やることは全部終わりました空き');
    await user.click(check('読書'));
    await user.click(check('洗濯'));
    expect(check('洗濯')).not.toBeChecked();
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '9:50' });
    expect(pick('洗濯')).toBeChecked();
  });

  test('入らないものも、判定の中から完了にできる。フォーカスは同じ項目の四角に残る', async () => {
    const { user } = await open('大そうじ 13時間');
    const inVerdict = () => within(verdict()).getByRole('checkbox', { name: /大そうじ/ });
    await user.click(inVerdict());
    expect(verdict()).toHaveTextContent('全部終わりました');
    expect(times()).toEqual({ 大そうじ: '0:00' });
    expect(check('大そうじ')).toHaveFocus();
    await user.keyboard(' ');
    expect(inVerdict()).toHaveFocus();
    expect(verdict()).toHaveTextContent('入りきりません');
  });

  test('日付が変わると、時間割から外れ、一覧に「完了」で残る。ごみ箱で消せる', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    await user.click(check('洗濯'));
    goTo(5, 11, 8, 0);
    expect(times()).toEqual({ 読書: '8:00' });
    expect(wishRows()[1]).toHaveTextContent('完了洗濯40分');
    expect(wishRows()[1]).not.toHaveTextContent('入らない');
    expect(screen.getByText('0/1 完了')).toBeInTheDocument();
    await user.click(button('洗濯を削除'));
    expect(wishRows()).toHaveLength(1);
  });

  test('片方のタブで名前を直し、もう片方で完了にしたら、両方残る', async () => {
    const { user, storage } = await open('洗濯 40分');
    const other = createStore(() => storage);
    storage.blocked = true;
    other.change((doc) => {
      const item = itemNamed(doc, '洗濯');
      return writeContent(doc, item, { ...item.content, name: '洗濯2' }, Date.now() + 5);
    });
    storage.blocked = false;
    await user.click(check('洗濯'));
    other.sync();
    notifyOtherTabSaved();
    expect(wishRows()[0]).toHaveTextContent('完了洗濯240分');
  });
});

describe('R14: 確定', () => {
  test('1手で確定、1手で解除。どちらも元に戻せる。何も選んでいなければ、ボタンを出さない', async () => {
    const { user } = renderApp();
    expect(screen.queryByRole('button', { name: '予定を確定' })).not.toBeInTheDocument();
    await write(user, '洗濯 40分', '読書 1h');
    await user.click(pick('洗濯'));
    await user.click(pick('読書'));
    await user.click(button('予定を確定'));
    expect(screen.getByText('確定済み')).toBeInTheDocument();
    expect(button('確定を解除')).toHaveFocus();
    expect(toast()).toHaveTextContent(
      '予定を確定しました。選んだり完了にしたりしても、ほかの時刻は動きません',
    );
    await user.click(pick('洗濯'));
    expect(times()).toEqual({ 読書: '9:50' });
    await user.click(pick('洗濯'));
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '9:50' });
    await user.click(pick('洗濯'));

    await user.click(button('確定を解除'));
    expect(toast()).toHaveTextContent('確定を解除しました');
    expect(times()).toEqual({ 読書: '9:10' });
    await user.click(button('元に戻す'));
    expect(screen.getByText('確定済み')).toBeInTheDocument();
    expect(times()).toEqual({ 読書: '9:50' });
    // 全部外しても、確定していれば、解除のボタンは残る
    await user.click(pick('読書'));
    expect(button('確定を解除')).toBeInTheDocument();
    expect(screen.queryByText(/\d 完了/)).not.toBeInTheDocument();
  });

  test('引いても矢印キーでも動かず、理由と「確定を解除」が出る。時刻を入れれば変えられる', async () => {
    const { user } = await open('洗濯 60分', '読書 30分');
    await user.click(button('予定を確定'));
    const reason = '確定済みなので、動かしていません。時刻を押すと変えられます';
    const body = button(/^洗濯 ?1時間$/);
    for (const [target, type] of [
      [handle('洗濯'), 'touch'],
      [handle('洗濯'), 'mouse'],
      [body, 'mouse'],
    ] as const) {
      await user.click(button('閉じる'));
      press(target, 100, type);
      dragTo(106);
      expect(toast()).not.toBeInTheDocument();
      dragTo(108);
      expect(toast()).toHaveTextContent(reason);
      release(target);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(times()).toEqual({ 洗濯: '9:10', 読書: '10:10' });
    }
    await user.click(button('閉じる'));
    act(() => handle('洗濯').focus());
    await user.keyboard('{ArrowDown}');
    expect(toast()).toHaveTextContent(reason);
    expect(handle('洗濯')).toHaveFocus();
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '10:10' });

    await user.click(handle('洗濯'));
    enterTime(timeField(), '14:00');
    await user.keyboard('{Enter}');
    expect(times()).toEqual({ 読書: '10:10', 洗濯: '14:00' });
    act(() => handle('洗濯').focus());
    await user.keyboard('{ArrowDown}');
    await user.click(within(toast() as HTMLElement).getByRole('button', { name: '確定を解除' }));
    expect(times()).toEqual({ 読書: '9:10', 洗濯: '14:00' });
    expect(button('予定を確定')).toHaveFocus();
  });

  test('過ぎたものがあるときのボタンは「空きに移す」になり、ほかは動かさない', async () => {
    const { user } = await open('洗濯 40分', '読書 1h');
    await user.click(button('予定を確定'));
    goTo(5, 10, 9, 55);
    expect(verdict()).toHaveTextContent('1件が時間を過ぎています');
    await user.click(button('空きに移す'));
    expect(times()).toEqual({ 読書: '9:50', 洗濯: '10:50' });
    expect(toast()).toHaveTextContent('「洗濯」を10:50に移しました');
  });

  test('日付が変わると解除される', async () => {
    const { user } = await open('洗濯 40分');
    await user.click(button('予定を確定'));
    goTo(5, 11, 8, 0);
    expect(screen.queryByText('確定済み')).not.toBeInTheDocument();
    expect(button('予定を確定')).toBeInTheDocument();
    expect(times()).toEqual({ 洗濯: '8:00' });
  });

  test('開き直しても、別のタブでも、確定している。別のタブで選んでも動かない', async () => {
    const { user, storage, unmount } = await open('洗濯 40分', '読書 1h');
    await write(user, '散歩 5分');
    await user.click(button('予定を確定'));
    const other = createStore(() => storage);
    expect(isLockedOn(other.getState().doc, WEDNESDAY)).toBe(true);
    // 確定を知らないまま、別のタブが先に別のものを選んでいた
    storage.blocked = true;
    other.change((doc) =>
      arrange(
        choose(doc, itemNamed(doc, '散歩'), WEDNESDAY, Date.now() + 5),
        WEDNESDAY,
        at(9, 10),
        Date.now() + 5,
      ),
    );
    storage.blocked = false;
    other.sync();
    const setItem = vi.spyOn(storage, 'setItem');
    notifyOtherTabSaved();
    expect(times()).toEqual({ 洗濯: '9:10', 読書: '9:50', 散歩: '10:50' });
    notifyOtherTabSaved();
    expect(setItem).not.toHaveBeenCalled();
    other.change((doc) => setLock(doc, undefined, Date.now() + 9));
    notifyOtherTabSaved();
    expect(button('予定を確定')).toBeInTheDocument();
    unmount();
  });
});

test('書いた項目が光るのは、書いた直後の1回だけ', async () => {
  const { user } = renderApp();
  await write(user, '洗濯 40分');
  expect(document.querySelectorAll('.new')).toHaveLength(1);
  await user.click(pick('洗濯'));
  expect(document.querySelectorAll('.new')).toHaveLength(0);
  await write(user, '来客 13:00');
  expect(document.querySelectorAll('.new')).toHaveLength(2);
  vi.useRealTimers();
  await vi.waitFor(() => expect(document.querySelectorAll('.new')).toHaveLength(0), 3000);
});
