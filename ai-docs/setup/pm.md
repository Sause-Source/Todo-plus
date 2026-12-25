# 開始前の環境確認（PM）

プロジェクトの開始時に、PM が質問を始める前に確認し、結果をこのファイルに書く。
足りないものは、下のコマンドをまとめてユーザーに渡して導入を頼む。1つずつ頼まない。

- **確認日**: 2026-12-25
- **結果**: 使える（使える / 一部使えない / 使えない）

## 必要なもの

| 必要なもの | 使う役 | 確認方法 | 結果 |
|---|---|---|---|
| Git for Windows | 全員 | `git --version` | ある（2.54.0） |
| Python 3 | designer、PM | `python --version`。なければ `python3 --version`、`py -3 --version` | ある（3.13.15、`python` で呼べる） |
| サブエージェント `designer` と `developer` | PM | 呼び出せるサブエージェントの一覧にある | ある |
| `product`、`ai-shipping`、`agent-teams` | PM | スキルの一覧に `product:propose`、`ai-shipping:code-review`、`agent-teams:delegation` がある | ある（e2e56378bf7b） |
| `impeccable` | designer、PM | スキルの一覧に `impeccable:impeccable` がある | ある（4.13.20） |
| `ui-ux-pro-max` | designer、PM | スキルの一覧に `ui-ux-pro-max:ui-ux-pro-max` がある | ある（2.15.0） |
| `superpowers` | developer、PM | スキルの一覧に `superpowers:test-driven-development` がある | ある（7.0.2） |

言語や実行環境は要件が決まってから、準備の工程で確認する。

## 導入方法（ユーザーが実行）

PowerShell で実行する。

```powershell
winget install Git.Git
winget install Python.Python.3.12
```

Claude Code の入力欄で、1行ずつ実行する。

```
/plugin marketplace add phuryn/product-engineering
/plugin install product@product-engineering
/plugin install ai-shipping@product-engineering
/plugin install agent-teams@product-engineering
/plugin marketplace add pbakaus/impeccable
/plugin install impeccable@impeccable
/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
/plugin install ui-ux-pro-max@ui-ux-pro-max-skill
/plugin install superpowers@claude-plugins-official
```

導入したら Claude Code を再起動し、「続きから始めて」と伝える。

## 使えないものがあるとき

- Git、サブエージェント、`impeccable`、`superpowers` のどれかがない: 導入されるまで始めない。
- それ以外がない: 影響をユーザーに伝え、了承を得たら「一部使えない」と書いて始める。
