import { Component } from 'react';

/**
 * 画面を描き直す直前に、いまの画面を測る。描いた後では、中身が短くなった分だけ、ブラウザが
 * スクロールの位置を詰めてしまう。`scroll` イベントは遅れて届くので、覚えておく形にはしない。
 * 同じことができるフックは、React にない。
 */
export class BeforeDraw extends Component<{ onMeasure: () => void }> {
  override getSnapshotBeforeUpdate() {
    this.props.onMeasure();
    return null;
  }
  // getSnapshotBeforeUpdate を使うには、これも要る
  override componentDidUpdate() {}
  override render() {
    return null;
  }
}
