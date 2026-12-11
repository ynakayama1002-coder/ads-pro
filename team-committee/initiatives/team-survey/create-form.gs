/**
 * ADS Pro blackチーム アンケート（Google フォーム）を更新する。
 *
 * 使い方は apps-script-howto.md を参照。
 * 実行関数: updateTeamSurveyForm
 *
 * 既存フォームを開いて設問を作り直す（新規フォームは増やさない）。
 */
var TEAM_SURVEY_FORM_ID = '1oTgnDIFjvByG82BwEdwdiqxwtto5CZ34_XtjEws53BU';

function updateTeamSurveyForm() {
  var form = FormApp.openById(TEAM_SURVEY_FORM_ID);
  clearFormItems_(form);
  applyTeamSurveyContent_(form);

  Logger.log('=== 更新完了 ===');
  Logger.log('回答用URL: ' + form.getPublishedUrl());
  Logger.log('編集用URL: ' + form.getEditUrl());

  return {
    publishedUrl: form.getPublishedUrl(),
    editUrl: form.getEditUrl(),
  };
}

/**
 * 新規作成が必要なときだけ使う。普段は updateTeamSurveyForm を使う。
 */
function createTeamSurveyForm() {
  var form = FormApp.create('ADS Pro blackチーム アンケート（チーム委員）');
  applyTeamSurveyContent_(form);

  Logger.log('=== 新規作成完了 ===');
  Logger.log('FORM_ID: ' + form.getId());
  Logger.log('回答用URL: ' + form.getPublishedUrl());
  Logger.log('編集用URL: ' + form.getEditUrl());
  Logger.log('TEAM_SURVEY_FORM_ID を上記 FORM_ID に書き換えてから update を使ってください。');

  return {
    formId: form.getId(),
    publishedUrl: form.getPublishedUrl(),
    editUrl: form.getEditUrl(),
  };
}

function clearFormItems_(form) {
  var items = form.getItems();
  for (var i = items.length - 1; i >= 0; i--) {
    form.deleteItem(items[i]);
  }
}

function applyTeamSurveyContent_(form) {
  form.setTitle('ADS Pro blackチーム アンケート（チーム委員）');
  form.setDescription(
    'オンライン中心でお互いのことを知る機会が少ないため、負担の少ない形で気軽に交流・相談できる場をつくりたいと考えています。\n' +
      '無理に参加をお願いするものではなく、みんなの温度感や興味を知るためのアンケートです。\n' +
      '回答はチーム委員（中山・濱田）が施策検討に活用します。所要時間はおよそ2分です。'
  );
  form.setCollectEmail(false);
  form.setAllowResponseEdits(true);
  form.setProgressBar(true);
  form.setConfirmationMessage(
    '回答ありがとうございます。結果を見て、もくもく会などの企画を進めます。'
  );

  // 1. お名前（任意）
  form
    .addTextItem()
    .setTitle('お名前（ニックネーム可）')
    .setRequired(false);

  // 2. 自己紹介URL（任意）
  form
    .addTextItem()
    .setTitle('自己紹介ページのURL')
    .setHelpText(
      'ADS等で作った自己紹介ページがあれば貼ってください（更新版でもOK）。なければ空欄で大丈夫です。'
    )
    .setRequired(false);

  // 3. 講義前後の感想共有（必須）
  form
    .addMultipleChoiceItem()
    .setTitle('講義の前後に「5〜10分ほどの軽い感想共有」があれば参加したいですか？')
    .setHelpText(
      'かしこまったディスカッションではなく、「ここよかったね」「ここ難しかったね」と軽く話すイメージです。毎回でなくても大丈夫なので、参加できそうな目安で気軽に選んでください。'
    )
    .setChoiceValues([
      '講義の前なら参加したい',
      '講義の後なら参加したい',
      '前後どちらでも参加したい',
      'たまになら参加できそう',
      '参加は難しそう',
    ])
    .setRequired(true);

  // 4. オフ会（必須）
  form
    .addMultipleChoiceItem()
    .setTitle('オフ会（懇親会・課外活動など）があったら参加したいですか？')
    .setHelpText('まずは参加できるメンバーで気軽に集まるイメージです。')
    .setChoiceValues([
      'ぜひ参加したい',
      '日程や内容次第で参加したい',
      '興味はあるが参加は難しそう',
      '参加しない',
    ])
    .setRequired(true);

  // 5. もくもく会（チェックボックスグリッド・任意）
  form
    .addCheckboxGridItem()
    .setTitle('もくもく会をやるなら、参加しやすい曜日と時間帯は？（複数可）')
    .setHelpText(
      '各自で課題を進めつつ、詰まったら気軽に相談できる場をイメージしています。興味がある方のみ、参加しやすい曜日と時間帯の組み合わせにチェックしてください。'
    )
    .setRows(['月曜', '火曜', '水曜', '木曜', '金曜', '土曜', '日曜'])
    .setColumns([
      '朝（〜9時）',
      '日中（9〜17時）',
      '夕方（17〜19時）',
      '夜前半（19〜21時）',
      '夜後半（21時〜）',
    ])
    .setRequired(false);

  // 6. 悩み（必須）
  form
    .addCheckboxItem()
    .setTitle('いま詰まっていること・悩みはありますか？（複数可）')
    .setChoiceValues([
      '時間がとれない',
      '講義・課題が難しい',
      'AIドリルの量・進め方',
      '受講費の回収（マネタイズ）のアイデアが欲しい',
      '特にない',
      'その他（下の自由記述へ）',
    ])
    .setRequired(true);

  // 7. やってみたいこと（必須）
  form
    .addCheckboxItem()
    .setTitle('やってみたいこと・興味がある企画はありますか？（複数可）')
    .setChoiceValues([
      '朝活',
      '作ったものを見せ合う・触ってもらう',
      'アイデアを壁打ちする',
      '雑談ルームでゆるく交流する',
      '課外で遊ぶ・イベントをする',
      '特にない',
      'その他（下の自由記述へ）',
    ])
    .setRequired(true);

  // 8. 自由記述（任意）
  form
    .addParagraphTextItem()
    .setTitle('自由記述（悩み・やってみたいこと・要望など）')
    .setHelpText(
      '「こんなテーマで話したい」「雑談ルームで〇〇したい」など、思いつく範囲で自由にどうぞ。'
    )
    .setRequired(false);
}
