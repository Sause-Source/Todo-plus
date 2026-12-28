# developer の環境構築

developer が準備の工程で上から順に行い、結果をこのファイルに書く。
使う技術は `ai-docs/requirements.md` の「機能を実現するための開発環境」で決まったものに従う。決まっていなければ、始めずに PM に返す。

- **確認日**: 2026-12-25
- **結果**: 使える（使える / 一部使えない / 使えない）

## 1. 必要なもの

| 必要なもの | 使う目的 | 確認方法 | 結果 |
|---|---|---|---|
| Git for Windows | 変更の管理、Claude Code の Bash ツール | `git --version` | ある（2.54.0） |
| `superpowers` のスキル | テスト駆動、デバッグ、完了前の確認 | Skill ツールで `superpowers:test-driven-development` を呼び出せる | 使える（7.0.2） |
| Node.js 24 以上 | 実行とビルド | `node --version` | ある（24.16.0） |
| npm | 依存パッケージの管理 | `npm --version` | ある（12.0.1） |
| Google Chrome | 画面のテスト（e2e） | `npm run test:e2e` でブラウザが起動する | ある |

足りないものは自分で導入せず、名前と導入方法を PM に返す。導入はユーザーの了承を得てから行う。Git と superpowers の導入方法は `ai-docs/setup/pm.md` にある。
プロジェクトの中だけに入る依存パッケージは、決まった技術に必要なものなら了承なしで入れてよい。

## 2. プロジェクトの初期化

1. 決まった技術で最小限の構成を作る。ルートにある既存のファイルを上書きしない。
2. 依存パッケージを入れる。バージョンを固定するファイル（lock ファイルなど）も残す。
3. テスト、lint、起動が動く状態にする。中身のない確認用テストを1つ通し、最初の本物のテストができたら消す。
4. 生成されるファイルを `.gitignore` に加える。
5. 秘密情報が必要なら、項目名だけを `.env.example` に書く。

## 3. コマンド

実際に動かして成功したものだけを書く。PM のレビューでもこの表を使う。

| 目的 | コマンド |
|---|---|
| 依存の導入 | `npm ci`（パッケージを足すときは `npm install <名前>`） |
| 起動 | `npm run dev`（表示された URL を開く。止めるときは Ctrl+C） |
| テスト（すべて） | `npm test`（unit と integration。画面のテストは含まない） |
| テスト（1ファイルだけ） | `npm test -- tests/unit/todo/readText.test.ts` |
| 画面のテスト（e2e） | `npm run test:e2e`（1ファイル、1つの画面幅だけなら `npm run test:e2e -- tests/e2e/layout.spec.ts --project=mobile`） |
| lint・型検査 | `npm run check`（ESLint、Prettier、`tsc` を順に実行。整形を直すのは `npm run format`） |
| ビルド | `npm run build`（`dist/` に出力） |

## 4. src と tests の使い分け

判断の基準は「利用者に届くか」。届くものは `src/`、確認のためだけのものは `tests/` に置く。

| 置くもの | 場所 |
|---|---|
| 製品のコード、画面、スタイル、画面で使う画像 | `src/` |
| 1つの関数や部品の確認 | `tests/unit/` |
| 複数の部品や保存処理をつないだ確認 | `tests/integration/` |
| 利用者の操作を画面で最初から最後まで確認 | `tests/e2e/` |
| テスト用のデータと補助コード | `tests/helpers/` |
| 設定ファイル（パッケージ、lint、テストなど） | ルート |

必要になったフォルダだけ作る。

### 守ること

- `src/` から `tests/` を読み込まない。逆はよい。
- テスト用のデータ、偽の処理、テストのときだけ動く分岐を `src/` に置かない。
- `tests/unit/` は `src/` と同じ階層にする。例: `src/todo/add.ts` のテストは `tests/unit/todo/add.test.ts`
- テストの名前に要件番号を入れる。例: `R1: 空のタイトルでは追加できない`
- 使う技術がファイルの場所を決めている場合（ルートの `index.html` など）は、そちらに従い、下の「この環境で分かったこと」に書く。

### どのテストを書くか

1. 要件の合格条件1つにつき、テストを1つ以上書く。
2. まず `tests/unit/` で確かめられないか考える。保存や部品の連携が関わるなら `tests/integration/`、画面を通さないと確かめられないものだけ `tests/e2e/` にする。
3. バグを直すときは、先にそのバグを再現するテストを書く。
4. 自動で確かめられない見た目などは、確認した手順と結果をタスクファイルに書く。

## この環境で分かったこと

次回も必要になる注意点だけを書く。

- ルートの `index.html` は Vite が場所を決めている。画面の入口は `src/main.tsx`。
- TypeScript は 6.0 系に固定している。`typescript-eslint` が 6.1 以上に対応していないため、対応するまで 7 に上げない。
- `npm run test:e2e` は、ビルドした画面をポート 4173 で開き、1440px（`pc`）と 360px（`mobile`）の2つの幅で Chrome を動かす。ポートが使われていると失敗する。専用ブラウザは入れない（`npx playwright install` は実行しない）。
- `npm run test:e2e` は、`npm test` や `npm run check` と同時に動かさない。Chrome の起動が時間切れになり、関係のないテストが落ちる。
- Vitest の `test` や `expect` は、使うファイルで `vitest` から読み込む。共通の準備は `tests/helpers/setup.ts` にある。
- 型の設定は、`src/` が `tsconfig.app.json`、テストと設定ファイルが `tsconfig.test.json`。`src/` では Node.js の機能を使うと型検査で失敗する。
- `src/` から `tests/` を読み込むと、ESLint が失敗する。
- Markdown と `ai-docs/` は Prettier の対象外。
- unit と integration では `tests/helpers/fakeStorage.ts` を保存先に使う。容量不足や、保存が使えない状態も作れる。画面は `tests/helpers/renderApp.tsx` で開く。同じ保存先を渡すと、開き直しや別のタブになる。
- jsdom には `matchMedia` がないので、`tests/helpers/setup.ts` で PC の幅として答えている。スマホの幅は e2e で確かめる。
- 画面のテストの並列は2に固定している（`playwright.config.ts` の `workers`）。全部で約4〜8分かかる。
- `npm run preview` を動かしたままだと、ポートが違っても `npm run test:e2e` は始まらない（Vite が二重の起動を止める）。先に止める。
- 時刻を決めて確かめるとき、e2e は `openWithEvents`（`tests/helpers/e2e.ts`）で6月10日（水）9:10 に開き、`page.clock.runFor` で進める。integration は `vi.useFakeTimers` を使う。
- 端末の時計のまま確かめると、夜は「入らない」が付いて落ちる。予定を使わないテストでも、時刻を9:10にそろえる（e2e は `page.clock.setFixedTime(NOW)`、integration は `vi.setSystemTime`）。
- 配置と判定の計算は、`tests/helpers/plans.ts` の補助で、画面と同じ順（変える、置き直す）に試せる。でたらめな組み合わせは種を固定してあるので、いつも同じ結果になる。
- 速さを測るテストは `*.speed.test.ts` に置く。`vite.config.ts` の `projects` で、ほかがすべて終わってから単独で動かす。ほかと同時に動くと、遅く出て落ちる。
- 項目が今日選ばれているかは、`item.today` を直接見ず、`itemOn(item, 日付)` の結果で見る。くり返しで選ばれた、外れたことは `content.byRepeat` にあり、`itemOn` が合わせる。
- 指やマウスで引く動きは、e2e の `grab`（`tests/e2e/adjust.spec.ts`）で確かめる。スマホの幅では、Chrome に本物の指の動きを送るので、スクロールと引く動きの見分けも試せる。画面の端から50px以内まで引くと、自動でスクロールして時刻が進み続ける。
- jsdom は大きさを測れず、`scrollIntoView` もない。時間割の高さ、重なり、スクロールの位置は e2e で確かめる。
- スマホのキーボードは、e2e の `showKeyboard`（`tests/helpers/e2e.ts`）で、`visualViewport` の高さだけを縮めて再現する。
- 内容を変える前には、必ず `startDay`（`src/todo/reset.ts`）を通す。新しい日の案内を出すかは、そこで決まる。画面では `App.tsx` の `operate` が行う。テストで日をまたぐときも、先に呼ぶ。
- 1日の最初のリセットと、リセットの「元に戻す」は、変えた時刻に「いま」ではなく、前の値のすぐ後を使う。古い内容の端末が、ほかの端末の変更に勝たないようにするため。`now` に直さない。
- 描き直しの前後で位置を保つときは、前の位置を `BeforeDraw`（`src/ui/BeforeDraw.ts`）で、描く直前に読む。描いた後では、中身が短くなった分だけ、ブラウザに位置を詰められている。`scroll` イベントで覚えた値は、届くのが遅れて古いことがある。
- 画面は、公開先と同じ `/PersonalizedTodo/` の下で動く（`vite.config.ts` の `base`）。e2e で開くときは `page.goto('./')` と書く。`'/'` では開けない。ビルドした画面は `npm run build && npm run preview` で開く。
- Service Worker は `src/offline/sw.ts`。型の設定だけ `tsconfig.sw.json` に分けてある。公開する全ファイルの名前と中身の値は、ビルドのときに `vite.config.ts` が書き込むので、ファイルを足しても手で直す所はない。
- Service Worker は `npm run dev` では動かない。`npm run preview` を自分のブラウザで開くと登録され、次からは1つ前にビルドしたものが先に出る。直したものは、もう一度開くと出る。
- 新しい版への切り替わり、通信なし、公開の途中は、`tests/helpers/site.ts` で確かめる。同じ設定で2つの版をビルドし、GitHub Pages と同じように配る。`npm run preview` は、ないファイルにも画面を返すので、404 は分からない。通信がないときの読み込みを確かめるときは `cache: 'reload'` を付ける。付けないと、ブラウザの10分のキャッシュが答えて、間違いを見落とす。
- アイコンの PNG は `ai-docs/design/app-icon.svg` から作る。元の絵を変えたら `npm run test:e2e -- tests/e2e/icons.spec.ts --project=pc --update-snapshots` で作り直す。ほかのテストは、絵を比べない。
- 端末の時計の帯、ホームバー、横向きの切り欠きの幅は、CSS の `--safe-top`、`--safe-bottom`、`--safe-left`、`--safe-right`（`tokens.css`）を使う。`getVisibleArea` は、それを除いた範囲を返す。`position: fixed` の部品は `.app` の余白が効かないので、自分で避ける。e2e では `setInsets` と `LANDSCAPE`（`tests/helpers/e2e.ts`）で試せる。
- 文字の幅は端末のフォントで変わる。折り返すかどうかを、このPCのフォントで測った数字で決めない（Actions の Noto Sans CJK JP は幅が広く、それで落ちた）。
- 横向きのスマホのような低い画面では、Playwright が押す前に自分でスクロールし、引く動きも端の自動スクロールに入りやすい。位置を比べるテストでは、部品を端から離しておく。
- GitHub Actions は `.github/workflows/publish.yml`。`CI` があると、e2e はビルドをせず、先に作った `dist/` を確かめる。手元で `CI` を付けて動かすときは、先に `npm run build` をする。
