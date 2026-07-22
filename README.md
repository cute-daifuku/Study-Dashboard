# Study-Dashboard

予備試験対策の学習進捗を記録・可視化するための静的Webアプリです。

## 機能

- 科目別（憲法・行政法・刑法・刑事訴訟法・民法・会社法・民訴法）の短答正答率（◯／△／×）と基礎問周回率の記録
- ×を記録すると自動で「要復習リスト」に積み上がる
- 時間帯別（朝／通勤中／昼／帰宅中／夜）の学習時間ログと、1日の目標時間（デフォルト3時間）に対する達成度表示
- 連続学習日数（継続日）のスタンプ表示
- 集計ページ：直近14日間の日次グラフ、週次・月次の学習時間サマリー
- メール＋パスワードでのログイン（Supabase Auth）。ログイン後のみダッシュボードを利用可能
- データはSupabase（PostgreSQL）に保存され、同じアカウントでログインすればPC・iPhoneなど端末を問わず同じ記録が見える

## ディレクトリ構成

```
.
├── index.html       画面のマークアップ
├── css/style.css    スタイル
├── js/supabaseClient.js  Supabaseクライアントの初期化（URL・匿名キー）
├── js/app.js        アプリのロジック（認証・状態管理・描画）
├── supabase/schema.sql   Supabase側で1回だけ実行するテーブル作成SQL
└── .github/workflows/pages.yml  GitHub Pagesへの自動デプロイ
```

## Supabaseのセットアップ（初回のみ）

1. Supabaseプロジェクトの SQL Editor で `supabase/schema.sql` の内容を1回実行し、`study_data` テーブルとRLS（行レベルセキュリティ）ポリシーを作成する。
2. Authentication → Providers → Email の設定を確認する。個人利用でメール確認を省略したい場合は「Confirm email」をオフにする（オンのままでも、サインアップ後にメール内のリンクを開けば通常どおり使える）。
3. `js/supabaseClient.js` の `SUPABASE_URL` / `SUPABASE_ANON_KEY` は既にこのプロジェクト用の値が設定済み。別のSupabaseプロジェクトを使う場合はここを差し替える。
4. 初回アクセス時に「新規登録」からアカウントを1つ作成する。2台目以降の端末（PC・iPhoneなど）では同じメール・パスワードで「ログイン」すれば同じデータが表示される。

`sb_publishable_...` は公開しても問題のない匿名キーで、アクセス制御はテーブルのRLSポリシー（`auth.uid() = user_id`）で行われる。

## ローカルで動かす

ビルド不要の静的サイトです。任意の静的サーバーで `index.html` を配信してください。

```bash
npx serve .
# もしくは
python3 -m http.server 8080
```

## デプロイ

`main` ブランチへの push で GitHub Actions が自動的に GitHub Pages にデプロイします。
リポジトリの Settings → Pages で Source を「GitHub Actions」に設定してください。

## 注意

- 動作にはインターネット接続が必要です（Supabaseへの通信を都度行うため、オフラインでは利用できません）。
- `sb_publishable_...` キーはクライアントに公開される前提のキーです。実際のアクセス制御はSupabase側のRLSポリシーが担っています。
