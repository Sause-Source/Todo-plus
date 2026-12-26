import { describe, expect, test, vi } from 'vitest';
import { STORAGE_KEY, type Store, createStore } from '../../../src/storage/store';
import {
  addItem,
  dayWindow,
  deleteItem,
  setDayWindow,
  writeContent,
} from '../../../src/todo/items';
import { FakeStorage } from '../../helpers/fakeStorage';

let clock = 1000;
const open = (storage: FakeStorage) => createStore(() => storage);
const add = (store: Store, name: string) => {
  clock += 1;
  const id = `${name}-${clock}`;
  store.change((doc) => addItem(doc, { name, minutes: 30, estimated: true }, clock, id));
  return id;
};
const names = (store: Store) => store.getState().doc.items.map((item) => item.content.name);
const backups = (storage: FakeStorage) =>
  storage
    .entries()
    .filter(([key]) => key !== STORAGE_KEY)
    .map(([, value]) => value);

describe('R9: 端末への保存', () => {
  test('開き直しても、内容が残っている', () => {
    const storage = new FakeStorage();
    const first = open(storage);
    add(first, '洗濯');
    add(first, '読書');

    expect(names(open(storage))).toEqual(['読書', '洗濯']);
  });

  test('変えたら、変わったことを伝える', () => {
    const store = open(new FakeStorage());
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    add(store, '洗濯');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    add(store, '読書');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('開いただけでは、何も書き込まない', () => {
    const storage = new FakeStorage();
    expect(open(storage).getState().problem).toBeNull();
    expect(storage.entries()).toEqual([]);
  });
});

describe('R9: 保存できないとき', () => {
  test('容量が足りなければ知らせ、画面の内容も保存済みの内容も消さない', () => {
    const storage = new FakeStorage();
    const store = open(storage);
    add(store, '洗濯');
    storage.capacity = 0;
    add(store, '読書');

    expect(store.getState().problem).toBe('save-failed');
    expect(names(store)).toEqual(['読書', '洗濯']);
    expect(names(open(storage))).toEqual(['洗濯']);
  });

  test('保存できるようになったら、残りも保存して知らせを消す', () => {
    const storage = new FakeStorage();
    const store = open(storage);
    storage.capacity = 0;
    add(store, '洗濯');
    storage.capacity = Infinity;
    store.sync();

    expect(store.getState().problem).toBeNull();
    expect(names(open(storage))).toEqual(['洗濯']);
  });

  test('保存が使えないブラウザでは、開いたときから知らせ、書くことはできる', () => {
    const storage = new FakeStorage();
    storage.blocked = true;
    const store = open(storage);
    expect(store.getState().problem).toBe('save-failed');
    add(store, '洗濯');
    expect(names(store)).toEqual(['洗濯']);
  });

  test('開いたときに読めなかった内容は、後で使えるようになっても上書きしない', () => {
    const storage = new FakeStorage();
    add(open(storage), '前の内容');
    storage.blocked = true;
    const store = open(storage);
    storage.blocked = false;
    add(store, '洗濯');

    expect(names(open(storage))).toEqual(['洗濯', '前の内容']);
  });
});

describe('R9: 保存した内容が読めないとき', () => {
  const valid = JSON.stringify({ version: 1, items: [], deleted: {} });
  test.each([
    ['JSON でない', '{"version":1,"items":[{"id'],
    ['形が違う', '{"version":1,"items":"なし","deleted":{}}'],
    ['項目が壊れている', '{"version":1,"items":[{"id":"a"}],"deleted":{}}'],
    ['知らない版', valid.replace('1', '99')],
    ['空の文字', ''],
  ])('%s: 別の名前で残してから空で始め、知らせる', (_, raw) => {
    const storage = new FakeStorage();
    storage.setItem(STORAGE_KEY, raw);
    const store = open(storage);

    expect(names(store)).toEqual([]);
    expect(store.getState().problem).toBe('unreadable');
    expect(backups(storage)).toEqual([raw]);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);

    add(store, '洗濯');
    expect(store.getState().problem).toBeNull();
    expect(names(open(storage))).toEqual(['洗濯']);
    expect(backups(storage)).toEqual([raw]);
  });

  test('開き直しても、同じ控えを増やさない', () => {
    const storage = new FakeStorage();
    storage.setItem(STORAGE_KEY, '壊れた');
    open(storage);
    open(storage);
    expect(backups(storage)).toEqual(['壊れた']);
  });

  test('控えを残せないなら、元の内容を上書きせず、保存できないと知らせる', () => {
    const storage = new FakeStorage();
    const raw = '壊れた'.repeat(20);
    storage.setItem(STORAGE_KEY, raw);
    storage.capacity = 80;
    const store = open(storage);
    expect(store.getState().problem).toBe('unreadable');
    add(store, '洗濯');

    expect(store.getState().problem).toBe('save-failed');
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(names(store)).toEqual(['洗濯']);

    // 控えを残せない間は、知らせも消さない。残せるようになったら保存する
    store.sync();
    expect(store.getState().problem).toBe('save-failed');
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    storage.capacity = Infinity;
    store.sync();
    expect(store.getState().problem).toBeNull();
    expect(names(open(storage))).toEqual(['洗濯']);
    expect(backups(storage)).toEqual([raw]);
  });

  test('読めないと知らせた後に戻ってきても、書くまでは知らせを消さない', () => {
    const storage = new FakeStorage();
    storage.setItem(STORAGE_KEY, '壊れた');
    const store = open(storage);
    store.sync();
    expect(store.getState().problem).toBe('unreadable');
    expect(storage.getItem(STORAGE_KEY)).toBe('壊れた');
  });

  test('使えなかった保存が使えるようになり、内容が読めないと分かったら、そう知らせる', () => {
    const storage = new FakeStorage();
    storage.setItem(STORAGE_KEY, '壊れた');
    storage.blocked = true;
    const store = open(storage);
    storage.blocked = false;
    store.sync();
    expect(store.getState().problem).toBe('unreadable');
    expect(backups(storage)).toEqual(['壊れた']);
  });
});

describe('R9: 同じアプリを2つのタブで開いたとき', () => {
  test('知らせが届く前に両方で書いても、両方が残る', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    const right = open(storage);
    add(left, '左');
    add(right, '右');

    expect(names(open(storage))).toEqual(['右', '左']);
    left.sync();
    expect(names(left)).toEqual(['右', '左']);
  });

  test('知らせが届く前でも、もう片方が保存した内容を見てから変える', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    const right = open(storage);
    add(left, '左');
    let seen: string[] = [];
    right.change((doc) => {
      seen = doc.items.map((item) => item.content.name);
      return doc;
    });
    expect(seen).toEqual(['左']);
    expect(names(right)).toEqual(['左']);
  });

  test('片方で直し、もう片方で別のものを削除しても、両方の結果が残る', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    const a = add(left, '洗濯');
    const b = add(left, '読書');
    const right = open(storage);
    left.change((doc) => deleteItem(doc, b, 5000));
    right.change((doc) => {
      const item = doc.items.find((i) => i.id === a);
      if (!item) throw new Error('項目がない');
      return writeContent(doc, item, { name: '洗濯と乾燥', minutes: 60, estimated: false }, 5001);
    });

    expect(names(right)).toEqual(['洗濯と乾燥']);
    expect(names(open(storage))).toEqual(['洗濯と乾燥']);
  });

  test('片方で使える時間を変え、もう片方で項目を書いても、両方が残る', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    const right = open(storage);
    left.change((doc) => setDayWindow(doc, 540, 1200, 5000));
    add(right, '右');
    add(left, '左');
    right.sync();
    for (const store of [left, right, open(storage)]) {
      expect(dayWindow(store.getState().doc)).toMatchObject({ start: 540, end: 1200 });
      expect(names(store)).toEqual(['左', '右']);
    }
  });

  test('使える時間を両方で変えたら、後の変更が残る', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    const right = open(storage);
    // 互いの変更を見ないうちに変える
    storage.blocked = true;
    right.change((doc) => setDayWindow(doc, 600, 1260, 6000));
    left.change((doc) => setDayWindow(doc, 540, 1200, 5000));
    storage.blocked = false;
    right.sync();
    left.sync();
    expect(dayWindow(left.getState().doc)).toMatchObject({ start: 600, end: 1260 });
  });

  test('ほぼ同時の保存で片方が上書きされても、次に合わせたときに戻る', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    add(left, '左');
    storage.removeItem(STORAGE_KEY);
    const right = open(storage);
    add(right, '右');
    left.sync();

    expect(names(open(storage))).toEqual(['右', '左']);
  });

  test('合わせた後は、互いに書き込み続けない', () => {
    const storage = new FakeStorage();
    const left = open(storage);
    const right = open(storage);
    add(left, '左');
    add(right, '右');
    left.sync();
    right.sync();
    const write = vi.spyOn(storage, 'setItem');
    left.sync();
    right.sync();
    expect(write).not.toHaveBeenCalled();
  });

  test('別のタブが読めない内容を書いても、操作するまでは上書きしない', () => {
    const storage = new FakeStorage();
    const store = open(storage);
    add(store, '洗濯');
    storage.setItem(STORAGE_KEY, '新しい版の内容');
    store.sync();

    expect(names(store)).toEqual(['洗濯']);
    expect(storage.getItem(STORAGE_KEY)).toBe('新しい版の内容');
    add(store, '読書');
    expect(backups(storage)).toEqual(['新しい版の内容']);
    expect(names(open(storage))).toEqual(['読書', '洗濯']);
  });
});
