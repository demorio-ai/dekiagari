# dekiagari

Claude Code の Write / Edit 履歴から、コードと作品ができていく様子を MP4 にするスキルです。1回の撮影で縦型と横型の両方を作れます。

[GitHub・使い方](https://github.com/demorio-ai/dekiagari)　｜　[English](https://github.com/demorio-ai/dekiagari/blob/v0.2.0-beta.1/README.en.md)　｜　[ZIP](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari.zip)

## 星渡りの勇者

[縦型PVをダウンロード](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv-portrait.mp4)　｜　[横型PVをダウンロード](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv.mp4)（各30秒・無音）

『星渡りの勇者』は実際の保存履歴26回分をスキル用に変換した作例です。見出し、場面の選択、主人公の交代と縦画面の追従は作品用に調整しました。配布版は Claude Code の Write / Edit 履歴に対応しています。

## インストール

Windowsで検証したベータ版です。Claude Code、Python 3.10以上、Node.js 22以上、FFmpeg（libx264）、ChromeまたはEdgeが必要です。更新時は既存の `~/.claude/skills/dekiagari` を別の場所に退避してください。

```shell
python -m pip install dekiagari==0.2.0b1
python -m dekiagari install
```

Claude Code の新しいセッションで「この作品ができるまでを30秒のPVにして。縦と横の両方で、最後は動くところも見せて」と頼んでください。

撮影時には以前のコードを実行します。信頼できる作品と履歴に限って使い、公開前に映り込みを確認してください。会話やソースコードが残る作業フォルダは共有しないでください。

## English

Turn Claude Code Write and Edit history into landscape and portrait MP4s. Run both commands above, then ask Claude Code to make a 30-second video in both formats. Only replay trusted projects. The skill executes earlier code. Keep the working directory private and review the video before sharing.

[Portrait MP4](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv-portrait.mp4) · [Landscape MP4](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv.mp4)

For this demo, we converted 26 real saves into replay data and customized the captions, scene selection, character switch and tracking in the portrait view. The distributed skill reads Claude Code Write and Edit history.
