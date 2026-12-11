/**
 * ADS Pro チーム向けアンケート（Google フォーム）を1回で作成する。
 *
 * 使い方は apps-script-howto.md を参照。
 * 実行関数: createTeamSurveyForm
 */
function createTeamSurveyForm() {
  const form = FormApp.create('ADS Pro チームアンケート（チーム委員）');

  form.setDescription(
    'チームをよりよくするための短いアンケートです。\n' +
      '回答はチーム委員（中山・濱田）が施策検討に使います。\n' +
      '所要はおよそ2〜3分です。'
  );
  form.setCollectEmail(false);
  form.setAllowResponseEdits(true);
  form.setProgressBar(true);
  form.setConfirmationMessage('回答ありがとうございます。結果を見て、もくもく会などの企画を進めます。');

  // 任意: 誰の回答か分かるように
  form
    .addTextItem()
    .setTitle('お名前（ニックネーム可）')
    .setRequired(true);

  // 1. 自己紹介URL
  form
    .addTextItem()
    .setTitle('自己紹介ページのURL')
    .setHelpText(
      'ADS 等で作った自己紹介ページがあれば貼ってください。残っていれば更新版でもOK。なければ空欄で大丈夫です。'
    )
    .setRequired(false);

  // 2. オフ会
  form
    .addMultipleChoiceItem()
    .setTitle('オフ会をやりたいですか？')
    .setChoiceValues([
      'やりたい',
      'どちらかというとやりたい',
      'どちらでもよい',
      'あまりやりたくない',
      'やりたくない',
    ])
    .setRequired(true);

  form
    .addMultipleChoiceItem()
    .setTitle('オフ会をやるなら参加しますか？')
    .setChoiceValues([
      '参加する',
      '日程次第で参加する',
      'わからない',
      '参加しない',
    ])
    .setRequired(true);

  // 3. 講義前後の感想共有
  form
    .addMultipleChoiceItem()
    .setTitle('講義の前後で、短い感想共有ができそうですか？')
    .setHelpText('金曜夜など、講義後は帰宅などで厳しい場合もある前提です。')
    .setChoiceValues([
      'できそう',
      'たまにならできそう',
      '難しそう',
      'わからない',
    ])
    .setRequired(true);

  form
    .addMultipleChoiceItem()
    .setTitle('感想共有に参加したいですか？')
    .setChoiceValues([
      '参加したい',
      '内容次第で参加したい',
      'どちらでもよい',
      'あまり参加したくない',
      '参加したくない',
    ])
    .setRequired(true);

  form
    .addMultipleChoiceItem()
    .setTitle('感想共有は、講義の前と後どちらがよいですか？')
    .setChoiceValues(['講義の前', '講義の後', 'どちらでもよい', '参加しない'])
    .setRequired(true);

  // 4. もくもく会
  form
    .addCheckboxItem()
    .setTitle('もくもく会をやるなら、参加しやすい曜日は？（複数可）')
    .setChoiceValues([
      '月曜',
      '火曜',
      '水曜',
      '木曜',
      '金曜',
      '土曜',
      '日曜',
      '参加が難しそう',
    ])
    .setRequired(true);

  form
    .addCheckboxItem()
    .setTitle('もくもく会をやるなら、参加しやすい時間帯は？（複数可）')
    .setChoiceValues([
      '朝（〜9時）',
      '昼（12〜14時）',
      '夕方（17〜19時）',
      '夜前半（19〜21時）',
      '夜後半（21時〜）',
      '週末の昼間',
      '参加が難しそう',
    ])
    .setRequired(true);

  // 5. 悩み
  form
    .addCheckboxItem()
    .setTitle('いま詰まっていること・悩みはありますか？（複数可）')
    .setChoiceValues([
      '時間がとれない',
      '講義・課題が難しい',
      '受講費をどう回収するか（マネタイズ）のアイデアが欲しい',
      '特にない',
      'その他（次の欄に記入）',
    ])
    .setRequired(true);

  form
    .addParagraphTextItem()
    .setTitle('悩み・詰まっているところ（自由記述）')
    .setHelpText('任意です。書ける範囲で大丈夫です。')
    .setRequired(false);

  // 6. やってみたいこと
  form
    .addCheckboxItem()
    .setTitle('やってみたいことはありますか？（複数可）')
    .setChoiceValues([
      '講義以外でも会う（オフライン）',
      '朝活',
      'もくもく会で課題を一緒に進める',
      '作ったものを見せ合う／触ってもらう',
      'アイデアを壁打ちする',
      '特にない',
      'その他（次の欄に記入）',
    ])
    .setRequired(true);

  form
    .addParagraphTextItem()
    .setTitle('フリー入力：やってみたいこと・要望')
    .setHelpText('例: 課外で〇〇したい、雑談ルームで△△したい など。自由にどうぞ。')
    .setRequired(false);

  const publishedUrl = form.getPublishedUrl();
  const editUrl = form.getEditUrl();

  Logger.log('=== 作成完了 ===');
  Logger.log('回答用URL: ' + publishedUrl);
  Logger.log('編集用URL: ' + editUrl);

  return {
    publishedUrl: publishedUrl,
    editUrl: editUrl,
  };
}
