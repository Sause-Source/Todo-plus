import { describe, expect, test } from 'vitest';
import {
  EMPTY_DOC,
  type Doc,
  addItem,
  deleteItem,
  mergeDocs,
  sameDoc,
  writeContent,
} from '../../../src/todo/items';

const input = (name: string, minutes = 30) => ({ name, minutes, estimated: false });
const names = (doc: Doc) => doc.items.map((item) => item.content.name);
const itemOf = (doc: Doc, id: string) => {
  const item = doc.items.find((i) => i.id === id);
  if (!item) throw new Error(`${id} がない`);
  return item;
};

const two = addItem(addItem(EMPTY_DOC, input('洗濯'), 100, 'a'), input('読書'), 200, 'b');

describe('R1: 項目の追加、変更、削除', () => {
  test('新しいものが一番上に入る。時計が戻っていても同じ', () => {
    expect(names(two)).toEqual(['読書', '洗濯']);
    expect(names(addItem(two, input('買い物'), 50, 'c'))).toEqual(['買い物', '読書', '洗濯']);
  });

  test('変えても並びは変わらず、変えた時刻が進む', () => {
    const doc = writeContent(two, itemOf(two, 'a'), input('洗濯と乾燥', 60), 50);
    expect(names(doc)).toEqual(['読書', '洗濯と乾燥']);
    expect(itemOf(doc, 'a').content.at).toBeGreaterThan(100);
  });

  test('削除すると一覧から消え、内容は残さず、削除した時刻だけを残す', () => {
    const doc = deleteItem(two, 'a', 300);
    expect(names(doc)).toEqual(['読書']);
    expect(doc.deleted).toEqual({ a: 300 });
  });

  test('削除したものを書き直すと、元の場所に戻る', () => {
    const doc = writeContent(deleteItem(two, 'b', 300), itemOf(two, 'b'), input('読書'), 301);
    expect(names(doc)).toEqual(['読書', '洗濯']);
  });
});

describe('R9: 別々に変えた内容を合わせる', () => {
  const both = (a: Doc, b: Doc) => {
    const merged = mergeDocs(a, b);
    expect(sameDoc(merged, mergeDocs(b, a))).toBe(true);
    return merged;
  };

  test('別々に追加したものは、両方が残る', () => {
    const merged = both(addItem(two, input('左'), 300, 'l'), addItem(two, input('右'), 400, 'r'));
    expect(names(merged)).toEqual(['右', '左', '読書', '洗濯']);
  });

  test('同じ項目は、後の変更が残る', () => {
    const merged = both(
      writeContent(two, itemOf(two, 'a'), input('先'), 300),
      writeContent(two, itemOf(two, 'a'), input('後'), 400),
    );
    expect(names(merged)).toEqual(['読書', '後']);
  });

  test('同じ時刻の変更は、どちらから合わせても同じ結果になる', () => {
    both(
      writeContent(two, itemOf(two, 'a'), input('左'), 300),
      writeContent(two, itemOf(two, 'a'), input('右'), 300),
    );
  });

  test('片方で削除したものは、もう片方に残っていても戻らない', () => {
    expect(names(both(deleteItem(two, 'a', 300), two))).toEqual(['読書']);
  });

  test('削除の後に変えたものは残り、変えた後に削除したものは消える', () => {
    const edited = writeContent(two, itemOf(two, 'a'), input('直した'), 400);
    expect(names(both(deleteItem(two, 'a', 300), edited))).toEqual(['読書', '直した']);
    expect(names(both(deleteItem(two, 'a', 500), edited))).toEqual(['読書']);
  });

  test('あとの版が足した、知らない値を消さない', () => {
    const newer = {
      ...two,
      day: { start: 480 },
      items: two.items.map((item) => ({ ...item, today: { at: 1 } })),
    } as Doc;
    const merged = both(two, newer);
    expect(merged).toMatchObject({ day: { start: 480 } });
    expect(writeContent(merged, itemOf(two, 'a'), input('直した'), 500).items).toMatchObject([
      { id: 'b', today: { at: 1 } },
      { id: 'a', today: { at: 1 }, content: { name: '直した' } },
    ]);
  });
});
