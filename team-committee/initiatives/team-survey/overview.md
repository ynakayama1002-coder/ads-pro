# 施策: チーム向けアンケート（Google フォーム）

チーム内のニーズを先に汲み取り、オフ会・感想共有・もくもく会などを決めるためのアンケート。  
出典: [`../../meetings/brainstorm1st/minutes.md`](../../meetings/brainstorm1st/minutes.md)

## 目的

- オンライン中心でも、負担の少ない交流・相談の場の温度感を知る
- 「やりたいこと」を当てずっぽうで決めず、希望ベースで施策を選ぶ

## 運用

| 項目 | 内容 |
| --- | --- |
| タイトル | ADS Pro blackチーム アンケート（チーム委員） |
| 手段 | Google フォーム（Apps Script で更新） |
| 作成・配布 | 中山 |
| 配布先 | チームの雑談ルーム等（完成後に委員チャンネルへも共有） |
| 所要 | およそ2分 |
| 更新手順 | [`apps-script-howto.md`](apps-script-howto.md) / スクリプト [`create-form.gs`](create-form.gs) |

## 設問（現行）

スクリプト `applyTeamSurveyContent_` が正本。要約のみ。

1. お名前（ニックネーム可）… 記述・任意
2. 自己紹介ページのURL … 記述・任意
3. 講義前後の軽い感想共有への参加意向 … 単一選択・必須
4. オフ会への参加意向 … 単一選択・必須
5. もくもく会の希望曜日×時間帯 … チェックボックスグリッド・任意
6. いま詰まっていること・悩み … 複数選択・必須
7. やってみたいこと・興味がある企画 … 複数選択・必須
8. 自由記述 … 段落・任意

## フォームURL

| 種別 | URL | 誰が開けるか |
| --- | --- | --- |
| 回答用（配布はこちら） | https://docs.google.com/forms/d/e/1FAIpQLSclRC0FzqDWO942eR0TAznT5Mm41FppxPG9F6GmQXz0NYucVA/viewform | リンクを知っている人（フォームの共有設定による） |
| 編集用（管理者用） | https://docs.google.com/forms/d/1oTgnDIFjvByG82BwEdwdiqxwtto5CZ34_XtjEws53BU/edit | オーナー（中山）および編集権限を共有した人のみ |

メンバーへの配布は **回答用** を使う。編集用を雑談ルームに貼らない。

## 結果の扱い

回答の正本は [`responses.md`](responses.md)。  
回収後、`brainstorm1st` のアクション候補（雑談ルーム活発化・もくもく会等）の優先度を決める。

ニーズと施策案のスライド: [`slides/index.html`](slides/index.html)  
公開 URL: https://ads-pro-black-survey.surge.sh/
