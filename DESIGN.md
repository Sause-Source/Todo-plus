---
name: Todo+
description: 1日の時間に、やることが収まるかが見える、自分専用の TODO
colors:
  ink: "#37352F"
  ink-2: "#5F5D57"
  ink-hover: "#55524A"
  bg: "#FFFFFF"
  bg-2: "#F7F7F5"
  bg-3: "#EFEFED"
  bg-3-hover: "#E3E3E0"
  line: "#E9E9E7"
  control: "#8C8A85"
  busy: "#A5A39D"
  busy-done: "#C9C8C4"
  accent: "#1D6AB8"
  accent-strong: "#17568F"
  accent-press: "#124573"
  accent-bg: "#E8F1FA"
  accent-line: "#BBD3EC"
  selected: "#F4F8FC"
  selection: "#CFE2F5"
  ok: "#2B6E4F"
  warn: "#855000"
  warn-bg: "#FBF1DC"
  warn-line: "#DDBE7A"
  ng: "#B42D26"
  ng-bg: "#FDECEB"
typography:
  verdict:
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "22px"
  input:
    fontSize: "16px"
    fontWeight: 400
  title:
    fontSize: "15px"
    fontWeight: 700
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', Meiryo, 'Noto Sans JP', sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  button:
    fontSize: "14px"
    fontWeight: 600
  sub:
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  caption:
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
rounded:
  s: "4px"
  m: "6px"
  l: "10px"
spacing:
  xs: "4px"
  s: "8px"
  m: "12px"
  l: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.bg}"
    typography: "{typography.button}"
    rounded: "{rounded.m}"
    padding: "0 12px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-strong}"
  button-line:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.m}"
    padding: "0 12px"
    height: "44px"
  button-sub:
    backgroundColor: "{colors.bg-3}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.m}"
    padding: "0 12px"
    height: "44px"
  button-plain:
    textColor: "{colors.ink-2}"
    typography: "{typography.button}"
    rounded: "{rounded.m}"
    padding: "0 12px"
    height: "44px"
  input:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.m}"
    padding: "0 10px"
    height: "44px"
  row-selected:
    backgroundColor: "{colors.selected}"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bg}"
    rounded: "{rounded.m}"
---

# Design System: Todo+

全画面に共通の見た目を決める。配置と動作は `ai-docs/design/app.md`、動く見本は `ai-docs/design/app.html` にある。
上の値が正。実装では CSS の変数にし、部品の中に色の値を直接書かない。

## Overview

**Creative North Star: 「書き込む前の、白い予定表」**

白い面に濃い灰色の文字を置き、細い線で区切る。色は意味があるときだけ使う。ユーザーの指定は「シンプルで Notion のテーマに合った UI」で、明るい表示だけを用意する（ダーク表示は作らない）。

**Key Characteristics:**

- 面は白。影は、画面に重なるものだけに付ける
- 青は「今日の分」と、主なボタンだけ。設定のスイッチと曜日は灰色、予定も灰色
- 緑、黄、赤は、判定と問題の知らせだけ
- 1行の高さは44px前後。余白で飾らず、一度に多くの項目が見えるようにする

## Colors

### Primary

- **accent**: 主なボタン、「今日やる」のスイッチ、フォーカスの枠、1日の帯のタスク。ホバーは `accent-strong`、押している間は `accent-press`
- **accent-bg / accent-line**: 時間割のタスクの面と枠。**selected**: 一覧の、選んだ行の面

### Neutral

- **ink**: 本文。知らせの面。**ink-2**: 補足、アイコン、入れた設定のスイッチと曜日。これより薄い文字は使わない
- **bg / bg-2 / bg-3**: 白い面 / 案内と共有の知らせの面 / 予定、控えめなボタン、ホバーの面
- **line**: 区切り線だけに使う。**control**: 入力欄、枠のボタン、切のスイッチの枠。文字には使わない（ごみ箱の印には使う）
- **busy / busy-done**: 1日の帯の予定と完了。**selection**: 選択した文字の背景

### 状態

- **ok**: 収まる。**warn**: 重なり、時間を過ぎた、共有の問題。**ng**: 入りきらない、入力の間違い、削除のホバー、いまの線

### コントラスト（計算した値）

| 文字の色 | bg | bg-2 | bg-3 | selected | accent-bg | warn-bg | ng-bg |
|---|---|---|---|---|---|---|---|
| ink | 12.26 | 11.43 | 10.65 | 11.49 | 10.74 | 10.93 | 10.73 |
| ink-2 | 6.58 | 6.14 | 5.72 | 6.17 | 5.77 | 5.87 | 5.76 |
| ok | 6.09 | - | - | - | - | - | - |
| warn | 6.68 | - | - | 6.26 | - | 5.95 | - |
| ng | 6.28 | - | - | 5.88 | - | - | 5.49 |

白い文字は、`accent` の上で 5.52、`ink` の上で 12.26、`ng` の上で 6.28。`control` は白の上で 3.45、`bg-3` の上で 3.00。

**色だけにしない規則**: 状態を表す色には、必ずアイコンか文字を添える。

## Typography

端末に入っている書体だけを使い、外部のフォントは読み込まない。大きさは12、13、14、15、16px の5つ。12px より小さい文字は使わない。

- 入力欄は16px。小さいと、iPhone で入力時に画面が拡大する（PC の横に並べた「時間」の欄だけ15px）
- 数字は `font-variant-numeric: tabular-nums` で桁をそろえる
- 太さは 400、600、700 だけ
- 知らせと説明の文は `word-break: auto-phrase` で、言葉の切れ目で折り返す（効かないブラウザでは、そのまま）

## Layout

- 余白は 4、8、12、16、24px から選ぶ。細かい調整は 2px 刻み。左右の余白は、スマホ12px、PC20px
- 切り替えは1か所。899px 以下は1列、900px 以上は2列
- 押す部品は、PC でもスマホでも 44px 四方以上。見た目が小さい部品（スイッチ、四角）も、押せる範囲を44pxにする

## Elevation & Depth

普段の面に影はない。重なるもの（書く部品、編集、共有、知らせ、ドラッグ中のタスク）だけに `0 8px 28px rgba(15,15,15,.16), 0 1px 3px rgba(15,15,15,.12)` を付ける。スマホで編集と共有を開いたときの後ろの幕は `rgba(15,15,15,.32)`。PC では幕を見せない。

重なりの順（下から）: 本文、上と下に固定した帯、知らせ、幕、編集と共有。

動きは、時間割の位置が変わる200ms、スイッチとホバーの色の150ms（`cubic-bezier(.2,.8,.2,1)`）、書いた行が薄い青から戻る1.2秒だけ。`prefers-reduced-motion: reduce` のときは、すべて止める。

## Shapes

角の丸みは、小さな印が `s`、ボタン、入力欄、タスクが `m`、重ねて出す面が `l`。面の片側だけに色の帯を付けない。

アイコンは20px の枠に、太さ1.75の線で描く（文字に添える小さいものは14px、太さ2。ごみ箱は18px、太さ1.5）。線の端と角は丸くする。絵文字は使わない。形は `app.html` の `PATHS` にある。Google の印だけは、決められた色と形のまま使う。

アプリのアイコンは、`ink` の面に、白いチェックと小さなプラス。元の絵は `ai-docs/design/app-icon.svg`。

## Components

すべてに共通の状態:

| 状態 | 見た目 |
|---|---|
| フォーカス | `accent` の2pxの枠を、内側に付ける。主なボタンは2px外側。知らせの中は白い枠 |
| ホバー | 面が `bg-3`、文字が `ink`。枠のある部品は、枠が `ink-2` |
| 押している間 | 面が `bg-3-hover` |
| 無効 | 面は `bg-3`、文字は `ink-2`、枠なし。`disabled` を付ける |

- **主なボタン**（`button-primary`）: 1画面に1つだけ
- **枠のボタン**（`button-line`）: `control` の1pxの枠。確定、勧めの「外す」、ログイン
- **控えめなボタン**（`button-sub`）: 「閉じる」、書いていないときの「追加」
- **文字だけのボタン**（`button-plain`）: 普段は面なし。「今日をリセット」「外す」「曜日を選び直す」。時間割の中の「外す」は13px、太さ400
- **ごみ箱**: 44px 四方。印は `control`。ホバーで面が `ng-bg`、印が `ng`
- **スイッチ**: 34×20px、枠1.5px、丸11px。切は白い面に `control`、入は「今日やる」が `accent`、設定が `ink-2`、丸は白
- **四角**: 完了は20px、枠は `ink-2`。曜日は18px、枠は `control`、上に曜日の文字。どちらも、入れると面が `ink-2`、印が白
- **入力欄**: `control` の1pxの枠。ホバーで `ink-2`、フォーカスで `accent` の2px。間違いのときは枠が `ng`、面が `ng-bg` になり、すぐ下に警告の印と理由を13pxで出す
- **時間の増減**: 高さ46px の1つの枠に、「−」44px、欄100px（PC で横に並べるときは84px）、「＋」44px
- **読み取った言葉**: 欄の中で `bg-3` の面と、`ink-2` の太さ2pxの下線
- **時間割の項目**: 予定は `bg-3` で枠なし。タスクは `accent-bg` と `accent-line`、完了は白と `line`、時間を過ぎたは `warn-bg` と `warn-line`、重なりは `ng-bg` と `ng`
- **知らせ**: `ink` の面に白い14px。「元に戻す」は下線付きで、ホバーは `ink-hover`

## Do's and Don'ts

### Do:

- **Do** 文字のコントラストを 4.5:1 以上にする
- **Do** 影は、重なるものだけに付ける
- **Do** 長い名前は折り返して、全文を見せる

### Don't:

- **Don't** Notion のロゴや名前を使う
- **Don't** 外部のフォントや画像を読み込む
- **Don't** ダーク表示を作る
- **Don't** 青、緑、黄、赤を飾りに使う
- **Don't** 選択肢のボタンを並べて、時間、くり返し、時刻を選ばせる
