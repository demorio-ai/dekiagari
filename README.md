# dekiagari ― 出来上がっていく動画

[English](README.en.md)

画面を録画し忘れても、Claude Code の Write / Edit 履歴が残っていれば、コードと作品ができていく様子をあとから MP4 にできます。

**[GitHubから入れる](#githubから入れる)　·　[pipで入れる](#pip)　·　[ZIPをダウンロード](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari.zip)**

[必要なツール](#いるもの)　｜　[ZIPの展開先](#zipで入れる)　｜　[ベータ版の配布ページ](https://github.com/demorio-ai/dekiagari/releases/tag/v0.2.0-beta.1)

**星渡りの勇者**　1回の撮影から縦横2本のPVを出力できます。

![ドット絵の空と足場ができ、ジャンプ中にキツネが勇者に交代する。左は横版、右は縦版の抜粋](docs/mihon.gif)

[縦型PVをダウンロード](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv-portrait.mp4)　｜　[横型PVをダウンロード](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv.mp4)（各30秒・無音）

『星渡りの勇者』は実際の保存履歴26回分をスキル用に変換した作例です。見出し、場面の選択、主人公の交代と縦画面の追従は作品用に調整しました。配布版は Claude Code の Write / Edit 履歴に対応しています。

**公開ベータ版・Windowsで動作確認済み**　自分で内容を確認できる作品と記録に使ってください。ページや過去のPythonコードを実行します。作業フォルダには元のコードと会話が残るので共有しないでください。

Claude Code でページ・図・グラフ・3D の場面が**出来上がっていく様子**を動画にします。最初の編集に元の内容があれば、変更前の状態から始めます。

- 左で、コードが上から打たれていく
- 右で、その時点の画面がその場で変わっていく（ページは PC とスマホの幅で。Blender の場面はカメラがぐるぐる回る）
- 上の帯に「制作中」「完成形」、下に実際の作業の時刻と早回しの速さ

画面を録画するのではありません。**Claude Code の会話の記録（`~/.claude/projects` の .jsonl）**から書きこみの順を1手ずつ再現して、その時点のファイルを毎回開き直して撮ります。録画の準備は要らず、記録が残っているあいだなら作業のあとで作れます。記録に無いファイル（作り手が置いた画像など）は、作ったフォルダの今の物を使います。

> Anthropic とは関係のない、個人が作った非公式の道具です。

## 使える物

| 見せるファイル | 右に出る物 |
| --- | --- |
| `.html`（ふつうのページ・canvas・three.js） | PC とスマホの幅で開いた画面 |
| `.svg`・`.mmd`（Mermaid）・`.dot`（Graphviz） | 図 |
| `.py`（matplotlib） | グラフ |
| `.py`（Blender の `bpy`） | 3D の場面（カメラを回せる） |

## いるもの

- Claude Code
- Node.js 22 以上（npm で入れる部品は要りません）
- ffmpeg（PATH が通っていて、H.264＝libx264 で書き出せる物）
- Chrome か Edge
- Blender の場面なら Blender、グラフなら Python と matplotlib
- Mermaid・Graphviz の図は、ネットから描く部品（版を固定）を読みます

足りない物は、動かしてすぐに確かめて止まります（途中まで動いてから止まりません）。

**確かめた環境**：Windows 11・Node.js 24・Claude Code 2.1.334〜2.1.335・Blender 5.1・Chrome。Mac と Linux では、まだ確かめていません。

## 入れ方

次の3通りから1つ選んでください。どれも同じスキルが入ります。既に入れている場合は、設定を残すために元のフォルダを別の場所へ移してから進めてください。

### ZIPで入れる

1. [dekiagari.zip をダウンロード](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari.zip)して展開します。
2. 中の `dekiagari` フォルダを、Windowsでは `%USERPROFILE%\.claude\skills`、macOS・Linuxでは `~/.claude/skills` に置きます。保存先がなければ作成してください。
3. `dekiagari` の直下に `SKILL.md` があれば準備完了です。

<a id="pipで入れる"></a>

### pip

Python 3.10以上で次の2行を実行してください。1行目で[PyPIからインストーラーを取得](https://pypi.org/project/dekiagari/)し、2行目でClaude Codeの個人用フォルダにスキルを配置します。GitのインストールやGitHubへのログインは不要です。

```shell
python -m pip install dekiagari==0.2.0b1
python -m dekiagari install
```

`Installed:` に続いて `dekiagari/SKILL.md` の保存先が表示されたら完了です。Claude Codeの新しいセッションで「さっき作ったページができていく様子を動画にして」と頼んでください。

`python` の代わりにWindowsで `py`、macOS・Linuxで `python3` を使う場合は両方の行で変更してください。pipでインストーラーを削除しても配置済みのスキルは残ります。

[GitHubの同じ配布ファイル](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-0.2.0b1-py3-none-any.whl)も利用できます。

### GitHubから入れる

Gitが使える場合はPowerShellまたはbashで実行します。

```shell
git clone --branch v0.2.0-beta.1 --depth 1 https://github.com/demorio-ai/dekiagari.git "$HOME/.claude/skills/dekiagari"
```

どの方法でも、上の「いるもの」は別途用意してください。新しいClaude Codeセッションで試せます。

## 使い方

Claude Code に頼むだけです。

> この作品ができるまでを30秒のPVにして。横と縦の両方で、最後は実際に動くところまで見せて。

初回はスキルが必要なソフトを調べ、撮影した素材から横と縦の見本を作ります。**作品の画面に写った個人情報は自動では隠せません。** 共有する前に動画全体を確認してください。作品を作った場所に対応するClaude Codeの Write / Edit 履歴が必要です。

> さっき作ったページの、出来上がっていく動画を作って

> 30秒にして。スマホの画面はいらない

> Blender の場面を、3周回しながら見せて

自分で動かすときは：

```
# Mac・Linux
node ~/.claude/skills/dekiagari/scripts/tsukuru.mjs --moto <作ったフォルダ> --entry index.html

# Windows（PowerShell。空白の入った場所は "" でくくる）
node "$env:USERPROFILE\.claude\skills\dekiagari\scripts\tsukuru.mjs" --moto "C:\work\my page" --entry index.html
```

- 動画は `~/dekiagari/<フォルダ名>/dekiagari.mp4` にできます（同じ名前の別のフォルダの作業があると、作業フォルダは `<フォルダ名>-<6字>` になります）
- `--out <作業フォルダ>`・`--mp4 <動画の場所>` で変えられます。作業フォルダは、空のフォルダか、このスキルが前に使ったフォルダ（`.dekiagari-work.json` がある）だけ。動画は、このスキルが書いたのでないファイルを上書きしません（上書きしてよい時は `--uwagaki`）
- そのほかのコマンドの名前：`--kiroku <記録のフォルダ>`・`--settei <設定ファイル>`・`--blender <場所>`・`--python <場所>`・`--nosumaho`・`--offline`・`--heiretsu <同時に動かす数>`・`--kara <段>`・`--shitami`・`--ugokasu`
- 環境変数：`CHROME`（Chrome の実行ファイル。Mac は `.app` の中の `Contents/MacOS/Google Chrome`）・`BLENDER`・`DK_CHROME_MS`（ページを開くのを待つミリ秒。初めは 60000）・`DK_NO_SANDBOX`（下の「困ったとき」）

## 縦型・横型PVを自動編集する

「この作品ができるまでを30秒のPVにして」と頼むか、通常のコマンドに `--mode pv --zentai 30 --fps 24` を追加します。作業フォルダに `dekiagari-pv.mp4` ができます。撮影済みなら、元と同じ作品・入口・作業フォルダ・撮影範囲を指定して `--kara kumitate` を追加すると再撮影を省けます。Webの撮影範囲は魅せるモードと同じです。追加のカメラ回転は使えません。

完成映像の前半から動き出しを探し、制作工程を挟んで、撮影した完成映像を最初から最後まで流します。動きが見つからなければ冒頭の予告を省きます。指定の秒数に収まらない場合は必要な秒数を表示します。

### 縦型にする・両方作る

`--mode pv` と組み合わせます。撮影した画像、見出し、タイミングを共有します。

| 指定 | サイズ | 既定の出力 |
|---|---|---|
| `--format landscape`（既定） | 1920×1080 | `dekiagari-pv.mp4` |
| `--format portrait` | 1080×1920 | `dekiagari-pv-portrait.mp4` |
| `--format both` | 横・縦 | 上記の2本 |

両方を作るときは通常のコマンドに `--mode pv --format both --zentai 30 --fps 24` を追加します。両方に `--mp4 demo.mp4` を指定すると、横は `demo.mp4`、縦は `demo-portrait.mp4` です。時間割があれば、同じ設定に `--kara henshu --format portrait` を付けて縦だけ作れます。単独出力のときの `--mp4` には保存したいファイル名をそのまま指定します。

縦版では全景と見出しの下に短いコードを置きます。冒頭と完成時は動きの集まる場所を自動で拡大します。複数箇所が同時に動く場合やカメラが大きく動く場合は意図と違う場所を追うことがあります。出力前の見本は `node scripts/henshu2.mjs --out "<作業フォルダ>" --format portrait --mihon auto` で `mihon-portrait/ichiran.jpg` に作れます。

### 撮影から作る

初回は `--kara` を付けずに実行します。動きが映らない場合に処理を止めたいときは `--capture motion` を付けてください。静止画も扱う場合は既定の `--capture auto` で、静止作品の完成画面は2秒です。

```sh
node scripts/tsukuru.mjs --moto "<作品フォルダ>" --entry scene.py --mode pv --capture motion --fps 24 --zentai 30
```

- **Blender** はキーフレームを調べ、作品のカメラと実効fpsで開始から終了までを撮ります。欠落や復号エラーが出たら原因を確認し、同じ設定で `--kara kaku` から再試行してください。物理演算だけの動きなどは検出できないことがあります。
- **Web** は読み込み後の画面を既定で4秒間撮ります。必要に応じて `--matsu 500`（待ち時間、ミリ秒）や `--ugoki_byo 9`（撮影秒数）を指定します。撮り直しは `--kara toru` からです。静止画と動作の判定は画面の変化によるため、読み込み表示やカーソルが動作扱いになる場合があります。
- **再生ボタン** は自分で動作を確認したローカル作品でのみ `--start-button "#play"` のようにIDを1つ指定します。オフラインのPC幅で、表示中の通常のボタンを1回だけ押します。フォーム・リンクは使えません。ボタンの処理に購入・送信などが含まれる場合は指定しないでください。

見出しは `chapters`、手入力の `midashi.txt`、自動生成の順に優先します。日本語のBlender作品では節コメントから部品名などを拾います。公開前に見出しと映像の対応、作品画面内の個人情報を確認してください。

### 初回の確認を手元で試す

Claude Code に頼む場合は、次の操作をスキルが行います。手動で試す場合は上の `tsukuru.mjs` のコマンドに次の指定を加えます。

1. `--doctor` で前提ソフトと記録フォルダを確認します。作品は実行しません。履歴が一致するかは作成時に調べます。
2. `--mode pv --format both --zentai 30 --fps 24 --preview` で撮影し、`mihon/ichiran.jpg` と `mihon-portrait/ichiran.jpg` を確認します。動作が必須なら `--capture motion` を加えます。Python・Blenderは先に `--shitami` で下見してください。
3. 同じ設定で `--preview` と再生ボタンの指定を外し、`--kara henshu` を加えると、再撮影せずに2本を書き出せます。見本が不要なら最初から `--preview` を省けます。

## 変わったところを大きく見せる

「魅せるモードで作って」と頼むか、いつものコマンドに `--mode miseru` を付けます。通常は従来の記録モードです。

画面があまり変わらない作業を早く送り、見た目が変わる手に時間を配ります。最初と最後は作品を大きく映します。Blender で回転を指定した場合は、完成時の物の範囲からカメラを引く距離も計算します。大きな床などは計算から外します。動く物が画角に収まるかは見本で確かめてください。

Web では `--entry` のページから、記録内のリンクや CSS・JS の参照をたどります。別ページの編集時はそのページを開き、共通の CSS や JS を直す間は使用中のページを優先します。最後は入口に戻ります。リンク先のコードもブラウザで実行するため、実行前に確認してください。回転撮影では入口を固定します。

- `--plan` の一覧では `file` が編集中のファイル、`page` が表示中のページです。番号 `k` は元の工程番号なので飛ぶことがあります。
- 撮影中の PC とスマホが要求したファイルを、静的な参照に加えます。動的な `import()`、`fetch()`、未記録の中継ファイルを通じた読み込みも、実際にローカルの記録対象へリクエストが届けば追加撮影します。クリックが必要な操作は自動実行しません。遅延読み込みが間に合わない場合は `--matsu 600 --kara toru` のように待ち時間を延ばしてください。該当する編集が一つもなければ全履歴を使います。必要な編集が抜けるときは `--scope all --kara toru` で全ファイルを対象にして入口を固定できます。
- 同じ行の連続置換は linked で原則 `maxte` 回まで撮ります。最初と最後と指定見出しを残します。Web の魅せるモードでは同じ絵が続く区間を最大8手ずつに短縮し、警告と見出しは別に残します。回転撮影では短縮しません。全工程を見せるときは `--mode kiroku` を使います。
- 置換途中の削除や長い JS の未完成部分はコード欄だけを進めます。大きなファイルは変更行と周辺の行だけを手ごとに持ち、撮影時に元の内容を復元します。旧版の作業フォルダでは初回は最初から作り直してください。

**Python・Blender の外部ファイル**　作品フォルダ内で、履歴のある Python モジュール・JSON・CSV などのテキストを、各工程の内容に戻します。作成前にはそのファイルを置きません。入口の編集履歴がないときは現在の入口を使用します。入口の下のフォルダと作品ルートからモジュールを検索し、作業ディレクトリは作品ルートの写しです。入口と同じ場所のデータを読むには `Path(__file__).parent` を使えます。

並列描画ではプロセスごとに写しを作ります。大きな素材が多い場合は `--heiretsu 1` で一時容量を抑えられます。記録にない素材は現在版をコピーします（1ファイル200MB未満、合計2GB以内、隠しファイル・リンク・仮想環境などは除外）。過去のバイナリ・外部サービス・インストール済みパッケージ・作品外への絶対パスは復元しません。写しは実行を隔離する仕組みではありません。依存コードも事前に `--shitami` で確認してください。

見出しは作業の種類から決まります。具体的な言葉を付けるには、最初の実行に `--plan` を足します。撮影まで実行し、動画を書き出す前に作業フォルダの `chapters.json` で止まります。作品のコードは実行されるので、下見だけの `--shitami` とは用途が異なります。

一覧の `k` を見て、見出しを替えたい手だけ `dekiagari.json` に書きます。次は `--plan` を外して `--kara kumitate` から再開します。

```json
{
  "mode": "miseru",
  "chapters": { "0": "坂を組む", "12": "赤い玉をのせる" }
}
```

番号は0から始まり、コードの分け方で変わります。見出しは次の番号まで続きます。`midashi.txt` の依頼文を指定した区間ではその文が優先です。手の分け方や言語を替えたら手動の見出しも見直してください。古い作業フォルダを使う場合、変更前の復元は最初から、背景の判定は `--kara toru`、Blender の画角補正は `--kara kaku` から作り直します。

最終描画の失敗を検出したら書き出しを止めます。記録と現在のファイルに差があれば、動画には「記録に残る最後の姿」と表示します。絵の正しさや記録にない変更まで自動で保証する機能ではありません。

## 気をつけること

- **.py の作品は、あなたの権限で何度も動かします。** 記録の書きかけの形を、手の数だけ（多いと数百回）本当に動かします。今は消えた昔の行も動きます。動かす前に、記録の全部の版から危ない形の行（ほかのプログラムを動かす・ネット・ファイルを消す／書く・環境変数を読む など）を探し、**見つかったら一覧を出して止まります**。読んで、動かしてよければ `--ugokasu` を付けてもう一度動かします（設定ファイルには書けません）。一覧だけ見たい時は `--shitami`
  - 守っている物：作業フォルダの写しの中で動かす／鍵らしい名前の環境変数は渡さない／`plt.savefig` は決まった絵にだけ書く／Blender の保存・書き出し・終了（`bpy.ops`）は何もしない／進まない手は止める（グラフ 60秒・Blender 180秒、`jikan`）
  - **守れない物**：絶対パスへのファイルの読み書き・ネット・ほかのプログラム・Blender の `Image.save` など。形で探すので、見落としもあります。**信頼できる作品にだけ使ってください**
- **Webの撮影ではページのコードも実行されます。** 既定では外部通信が可能です。`--offline` はブラウザの通信を制限しますが、完全な隔離は保証しません。ローカルのプレビューには接続します。Python・Blenderには適用されません。
- **人から受け取った記録（`--kiroku`）には使わないでください。** 記録の中身を再現し、.py なら動かします
- **対象の編集履歴が必要です。** 記録がすでに削除されている場合は再現できません。
- **記録の形は Claude Code の内部の物です。** Claude Code の版が変わると、読めなくなることがあります
- **通信と公開範囲を確認してください。** Mermaid・Graphvizは外部の描画ライブラリを利用します。ページやPythonコードがデータを送る可能性があります。機密情報を含む作品や信頼できないコードは使わないでください。
- **作業フォルダには、伏せる前のコードの写しと頼みの文が残ります。** 人に渡さないでください。要らなければ消してかまいません

## 設定

`dekiagari.json` に、変えたい項目だけ書きます。置き場所は、作ったフォルダ・今いるフォルダ・作業フォルダ（`~/dekiagari/<フォルダ名>/`）のどれか（この順に探します）。`//` で始まる行は説明として読み飛ばします。作ったフォルダの設定の `blender`・`python` は読みません（人から受け取ったフォルダかもしれないため）。

コマンドに `--zentai 30` のように書いても同じです（設定ファイルより優先）。`fuseru`・`kotoba` をコマンドで書く時は JSON にします（`--kotoba '{"kansei":"できた"}'`）。数の値は、使える範囲かを最初に確かめます。

```json
{
  "zentai": 30,
  "lang": "en",
  "sumaho": false,
  "mawaru": 1080,
  "kotoba": { "hajime": "白紙から、このページができるまで" }
}
```

| 項目 | 初めの値 | 中身 | 作り直す段 |
| --- | --- | --- | --- |
| `lang` | `"ja"` | 画面の言葉。`"ja"` か `"en"` | `kumitate` |
| `mode` | `"kiroku"` | 従来の記録。見せ場重視は `"miseru"`、縦型・横型PVは `"pv"` | Web は `toru`、ほかは `kumitate` |
| `format` | `"landscape"` | PVの向き。縦は `"portrait"`、両方は `"both"` | `henshu` |
| `capture` | `"auto"` | PVの完成動作が必須なら `"motion"` | Web は `toru`、Blender は `kaku` |
| `matsu` | `80` | Web 撮影時の待ち時間（ミリ秒、0〜30000） | `toru` |
| `scope` | `"linked"` | Web の魅せるモードで関連ページを追う。`"all"` で入口固定・全ファイル対象 | `toru` |
| `chapters` | `{}` | 魅せるモードの手の番号と見出し | `kumitate` |
| `zentai` | `0` | 動画全体の秒（最初と最後の画面・頼みの帯・動きもふくめて合わせる）。`0` は使わない。作業が短い・長いと届かないことがあり、その時はログに理由が出る | `kumitate` |
| `nagasa` | `0` | 打つ・消す所の合計の秒。`0` は書いた字の量から決める（28〜60秒。手が多いと、1手のいちばん短い時間の合計でこれより長くなる） | `kumitate` |
| `fps` | `30` | 1秒のコマ数 | `kumitate` |
| `sumaho` | `true` | ページのとき、スマホの画面も並べるか | `toru` |
| `offline` | `false` | ブラウザの外部通信を制限する | `toru` |
| `tomete` | `0` | 動きを、時計を止めて1秒に何コマ撮るか（canvas・three.js は `24` がなめらか。CSS の動き・setTimeout には効かない） | `toru` |
| `ugoki_byo` | `0` | できあがりの動きを撮る秒（ページを開いてから待つ秒。`0` は約2秒＋下へ流す所）。キーのある Blender は場面のコマの範囲 | `toru` |
| `mawaru` | `0` | Blender・three.js で、カメラを回す角度（度）。`1080` で3周。スマホの枠は回らない | `mawasu` |
| `made` | `"owari"` | 回し終える所。`"owari"` 動画の終わり／`"kansei"` できあがりの画面の頭 | `mawasu` |
| `gyou` / `maxte` | `3` / `60` | 1手で打つ最小の行数／1つの書きこみを何手までに分けるか | `uchi` |
| `tesuu` | `400` | 打つ手の数の目安。大きな作業は1手の行数を増やして収める（消す手・離れた所の直しは残る） | `uchi` |
| `kaki` | `"eevee"` | Blender の描き方（`"eevee"`・`"workbench"`） | `kaku` |
| `blender` | `""` | Blender の場所（空なら探します）。作業フォルダの設定か、コマンドで | `kaku` |
| `jikan` | `0` | .py の作品が進まないとき、何秒で切り上げるか（`0` はグラフ 60・Blender 180）。ページには効かない（`DK_CHROME_MS`） | `kaku` |
| `crf` | `24` | 画質（小さいほどきれいで大きい） | `henshu` |
| `fuseru` | 下の節 | 伏せる物 | `uchi` |
| `kotoba` | `{}` | 画面の言葉を1つずつ変える（下の表） | `kumitate` |

上の帯に頼みの文を出したいときは、作業フォルダの `midashi.txt` の番号の右に、出したい文を書きます（タブでも空白でも区切れます）。何も書かなければ「制作中」「完成形」だけです。続きを作って頼みの数が変わると、ずれを知らせます（`midashi.txt` を消すと作り直します）。

設定を変えたら、同じコマンドに `--kara <段>` を足すと、その段から作り直せます。段は順に `saigen`（記録を読む）→ `uchi`（打つ手に分ける）→ `kaku`（先に描く）→ `toru`（画面を撮る）→ `kumitate`（時間割）→ `mawasu`（カメラを回す）→ `henshu`（書き出し）。いくつか変えたときは、表の中で一番前の段から作り直します。

### 画面の言葉（`kotoba`）

`{n}` などの `{ }` には数が入ります。

| 名前 | 日本語 | English |
| --- | --- | --- |
| `hajime` | まっさらからこれが出来るまで | From a blank page to this |
| `seisaku` / `kansei` | 制作中 / 完成形 | Building / Finished |
| `tanomi_bango` | 頼み {i}/{n} | Prompt {i}/{n} |
| `ima` | いま： | Now: |
| `gyo` | 行 | lines |
| `sokudo` | 約{n}倍速 | ~{n}× speed |
| `jikoku` | 実際の作業 {ima} / {zentai} | Real time {ima} / {zentai} |
| `utteiru` / `keshiteiru` / `kesu` | 打っている / 消している / 消す： | Typing / Deleting / Delete: |
| `tanomi` | 頼み | Prompt |
| `ugoki` / `ugoki_setsumei` | 動き / 開いた時と下へ流した時 | Motion / On load, and scrolling down |
| `ugokasu` / `dekiagari` | 動かしてみる / できあがり | Trying it out / Finished |
| `owari_1` | 頼み {tanomi}回・書きこみ {kaki}回 | {tanomi} prompts · {kaki} edits |
| `owari_2` | 実際は {fun}分 | Real time: {fun} min |
| `owari_3` | 約{n}倍の早回し | ~{n}× faster |
| `owari_4` | 作業の記録から再現した画面 | Rebuilt from the session log |
| `view_web` / `view_sp` | PC / スマホ | PC / Phone |
| `view_svg` / `view_mermaid` / `view_dot` | 図 | Diagram |
| `view_python` / `view_blender` | グラフ / Blender | Chart / Blender |
| `cat_hone` / `cat_mitame` / `cat_ugoki` / `cat_shikumi` | 骨組み / 見た目 / 動き / しくみ | Structure / Style / Motion / Logic |
| `cat_code` / `cat_zu` | コード / 図 | Code / Diagram |
| `cat_katachi` / `cat_iro` / `cat_hikari` | 形 / 色 / 光とカメラ | Shape / Color / Light & camera |

`owari_1`〜`owari_4` は最後の画面の4行です。空にすると、その行を出しません。

## 伏せる物

動画に出す前に、コードの欄・「いま」の行・上の帯の文（手で書いた文も）・ファイル名の札・画面の言葉から、次を伏せます（ファイルそのものは変えません）。

- 鍵やトークンの形の文字列（`sk-…`・`ghp_…`・`AKIA…`・`ASIA…`・`AIza…`・`sk_live_…`・`whsec_…`・`hf_…`・`npm_…`・`SG.…`・Slack や Discord の Webhook・JWT・`Bearer …` など）
- 秘密らしい名前の値：`password = "…"`・`api_key: …`・`API_KEY=…`・`- POSTGRES_PASSWORD=…`・`spring.datasource.password=…`・`X-API-Key: …` など（`author`・`max_tokens`・`tokenType` のような名前は伏せません）
- URL・接続文字列の中のパスワード（`postgres://user:パスワード@…`・`Password=…;`）と、URL の `?api_key=…`・`?token=…`
- `.env`・`.npmrc` などは、値を全部
- 秘密鍵（`-----BEGIN … PRIVATE KEY-----` から END まで、何行あっても。PGP もふくむ）
- ホームフォルダ（`C:\Users\名前`・`/Users/名前`・`/home/名前`・`/mnt/c/Users/名前`）とユーザー名
- メールアドレス・電話番号（`090-1234-5678` の形）
- `"fuseru": { "kotoba": ["社名", "…"] }` で足した言葉（長い物から先に。英数字だけの言葉は、ほかの言葉の一部では伏せません）

切るときは `"fuseru": { "home": false }` のように書きます（`kagi`・`home`・`mail`・`denwa`）。作ったフォルダの設定で切っている時は、ログに知らせます。

**形で見つける方式なので、抜けは残ります**（名前と値が別の行・関数の引数で渡す鍵など）。**右の画面（ページ・グラフ・場面が自分で表示する物）は伏せられません。** 撮る時に、ページの字に伏せる形の物があれば、出た手をログに出します。公開する前に：

```
node ~/.claude/skills/dekiagari/scripts/henshu2.mjs --out <作業フォルダ> --mihon auto
```

で、変化した手・動き・最後の画面を時刻つきで並べた `mihon/ichiran.jpg` を作り、見てください。最大32枚です。ログで「要確認」と出た時刻と、動画の全編も確認してください。元ファイルのメタデータは除きますが、画面には伏せた後のファイル名が映ります。

## 困ったとき

| こうなった | ためすこと |
| --- | --- |
| 「このフォルダを直した記録が見つかりません」 | 記録がすでに消えたか、Claude Code の Write・Edit で書いていない。フォルダを動かした・名前を変えた時も見つからない。`--kiroku <記録のフォルダ>` で場所を教えることもできる |
| 「見せるファイルがありません」 | `--entry` に、出てきた候補のどれかを書く |
| 「危ない形の行 …」と出て止まった | 一覧の行を読む。動かしてよければ `--ugokasu` を付けて、もう一度（`--kara kaku` で続きから） |
| 「作業フォルダ … に、このスキルの物でないファイルがあります」 | 空のフォルダか、まだ無い場所を `--out` にする |
| 「… はもうあります（このスキルが書いた物ではありません）」 | 別の `--mp4` にするか、上書きしてよければ `--uwagaki` |
| 「Blender が見つかりません」 | `--blender <blender の場所>`・作業フォルダの設定の `"blender"`・環境変数 `BLENDER` |
| 「matplotlib が入っていません」・グラフが白い | matplotlib の入った Python を `--python <場所>` で教える（venv・conda の python でもよい） |
| 「Chrome（または Edge）が見つかりません」 | 環境変数 `CHROME` に実行ファイルの場所（Mac は `.app` の中の `Contents/MacOS/…`。Linux の Edge は `/usr/bin/microsoft-edge` も探す） |
| 「ffmpeg が見つかりません」「libx264」 | libx264 の入った ffmpeg を入れて、PATH を通す（`ffmpeg -encoders` に libx264 があるか） |
| 右の画面が白いまま | ページが外の物（CDN）を読めていない。`offline` を切る。会社のプロキシの中では Mermaid・Graphviz が読めないことがある |
| 全体の秒が設定と合わない | ログの理由を見る（作業が短いとのばせない／最初と最後の画面・帯・動きのぶん縮められない） |
| 字が □ になる（Linux） | 日本語の字体を入れる（例：Noto Sans CJK） |
| Chrome が起きない（Linux の root・Docker） | まずは root でない利用者で動かす。どうしても root の時だけ、環境変数 `DK_NO_SANDBOX=1`（Chrome の囲いを外すので、信頼できる作品だけ） |
| 重い場面で、途中の絵が前のまま | `"jikan"` を大きくする |

## できないこと

- 記録に残る Write・Edit の書きこみだけを再現します。手で書いた・Bash で書いた・MultiEdit のファイルは、最後の形のまま出ます
- あとの書きこみは、前の手の画面を変えません
- Python・Blenderの依存ファイルのうち、記録のない素材は現在版を使います。過去の画像・バイナリ・ライブラリの版は復元できません。
- three.js のカメラを回すのは、import map で読む `three` だけです。three を読む前の手は回りません
- 作っている間に出る文（ログ）は日本語です

## ライセンス

MIT（[LICENSE](LICENSE)）
