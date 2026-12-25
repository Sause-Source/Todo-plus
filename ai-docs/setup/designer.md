# designer の環境構築

designer が準備の工程で上から順に確認し、結果をこのファイルに書く。
足りないものは自分で導入せず、PM に返す。導入はユーザーの了承を得てから行う。

- **確認日**: 2026-12-25
- **結果**: 使える（使える / 一部使えない / 使えない）

## 必要なもの

| 必要なもの | 使う目的 | 確認方法 | 結果 |
|---|---|---|---|
| Python 3 | ui-ux-pro-max の検索 | `python --version`。なければ `python3 --version`、`py -3 --version` | ある（3.13.15、`python` で呼べる。`python3` はない） |
| `impeccable:impeccable` | 設計の進め方と品質の基準 | Skill ツールで呼び出せる | 使える（4.13.20。付属の `context` と `shot` も動いた） |
| `ui-ux-pro-max:ui-ux-pro-max` | 配色、書体、UX 指針の調査 | Skill ツールで呼び出せる。続けて検索を1回実行し、結果が返る | 使える（2.15.0。`dragging movements` を `--domain ux` で検索し、2件返った） |

## 足りないとき

足りないものの名前を PM に返す。導入方法は `ai-docs/setup/pm.md` にある。

## 使えないものがあるとき

- ui-ux-pro-max だけ使えない: 結果を「一部使えない」とし、impeccable だけで進める。
- impeccable が使えない: 品質の基準がなくなるため、結果を「使えない」とし、止めて PM に返す。

## ファイルの置き場所

| 置くもの | 場所 |
|---|---|
| 画面ごとの仕様 | `ai-docs/design/<画面名>.md` |
| 画面のモック | `ai-docs/design/<画面名>.html`（ブラウザで直接開ける1ファイル） |
| 全画面に共通の見た目 | `DESIGN.md` |

## この環境で分かったこと

次回も必要になる注意点だけを書く。

- ui-ux-pro-max の検索は、スキルのフォルダの `scripts/search.py` を絶対パスで指定し、`python` で実行する。`--persist` は `design-system/` を作るため使わない。値は `DESIGN.md` に書く。
- モックの画面は、impeccable の `shot <ファイル> --viewport 360x740 --out <一時フォルダ>` で画像にして確かめられる。日本語も表示される。`--out` を省くと、実行した場所に `.impeccable/shots/` ができるので、必ず一時フォルダを指定する。
