/** localStorage の代わり。容量不足と、使えない状態を作れる。 */
export class FakeStorage implements Storage {
  private readonly values = new Map<string, string>();
  /** 保存できる文字数の合計 */
  capacity = Infinity;
  /** true の間、読むことも書くこともできない */
  blocked = false;

  private check() {
    if (this.blocked) throw new DOMException('blocked', 'SecurityError');
  }

  get length() {
    this.check();
    return this.values.size;
  }

  key(index: number) {
    this.check();
    return [...this.values.keys()][index] ?? null;
  }

  getItem(key: string) {
    this.check();
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.check();
    let used = key.length + value.length;
    for (const [k, v] of this.values) if (k !== key) used += k.length + v.length;
    if (used > this.capacity) throw new DOMException('full', 'QuotaExceededError');
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.check();
    this.values.delete(key);
  }

  clear() {
    this.check();
    this.values.clear();
  }

  entries() {
    return [...this.values];
  }
}
