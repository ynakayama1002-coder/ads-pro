export function suggestPoseFromText(text) {
  const value = String(text || "");
  if (/すごいね|やったね|ぱちぱち|拍手|うれしいね/.test(value)) return "clap";
  if (
    /いい質問|いいね|そのとおり|よく気づ|すばらしい|せいかい|できたね|ほめ/.test(
      value,
    )
  ) {
    return "thumbsup";
  }
  if (/みて|ずかい|たとえば|指|ここを|絵で/.test(value)) return "point";
  if (/こんにちは|はじめまして|きいてね|今日は何が/.test(value)) return "wave";
  return "teach";
}
