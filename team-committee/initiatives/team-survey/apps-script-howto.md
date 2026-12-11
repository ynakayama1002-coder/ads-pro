# Google フォームを Apps Script で更新する手順

所要: およそ2〜3分。設問の手直しは Forms 画面ではなく、このスクリプトを実行する。

## 普段の修正（既存フォームを更新）

1. ブラウザで [https://script.google.com](https://script.google.com) を開く
2. プロジェクト「BlackTeam アンケート」等を開く（なければ新規作成）
3. `コード.gs` を [`create-form.gs`](create-form.gs) の内容で置き換えて保存
4. 関数選択で **`updateTeamSurveyForm`** を選ぶ
5. **実行** → 初回のみ権限許可
6. ログに `更新完了` とURLが出ればOK
7. 編集用URLを開いて内容を確認

既存の回答がある場合、設問を作り直すと **過去回答との対応が崩れる** ことがある。配布前の修正向き。

## 新規作成が必要なときだけ

関数 **`createTeamSurveyForm`** を実行する。新しいフォームが増えるので、普段は使わない。  
作ったあと、ログの `FORM_ID` を `TEAM_SURVEY_FORM_ID` に書き換えてから `updateTeamSurveyForm` を使う。

## うまくいかないとき

| 症状 | 対処 |
| --- | --- |
| 権限エラー | フォーム所有者の Google アカウントで実行しているか確認 |
| `No item with the given ID` / openById 失敗 | `TEAM_SURVEY_FORM_ID` が今のフォームか確認 |
| 設問が残ったまま増えた | `updateTeamSurveyForm` を再実行（先頭で全削除してから再構築する） |
| フォームが二重にできる | `createTeamSurveyForm` を誤実行していないか確認。不要分はドライブから削除 |
