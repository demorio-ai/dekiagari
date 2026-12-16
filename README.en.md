# dekiagari ― a build-up video from your Claude Code session

[日本語](README.md)

Forgot to record your screen? Turn Claude Code's saved Write and Edit history into an MP4 of your code and project taking shape together.

**[GitHub](#github) · [pip](#pip) · [Download ZIP](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari.zip)**

[Requirements](#requirements) · [Where to extract the ZIP](#zip) · [Beta release](https://github.com/demorio-ai/dekiagari/releases/tag/v0.2.0-beta.1)

**Hoshi Hero** · Capture once and export both landscape and portrait videos.

![A pixel world takes shape and a fox turns into a hero mid-jump. Landscape and portrait excerpts side by side.](docs/mihon.gif)

[Portrait MP4](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv-portrait.mp4) · [Landscape MP4](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-pv.mp4) (30 seconds each, silent)

For this demo, we converted 26 real saves into replay data and customized the captions, scene selection, character switch and tracking in the portrait view. The distributed skill reads Claude Code Write and Edit history.

**Public beta · Tested on Windows.** Only use projects and logs you trust. Capturing a replay runs page scripts or historical Python code. Keep the work folder private. It contains unmasked source code and prompts.

A Claude Code skill that replays the creation of a page, diagram, chart or 3D scene. If the first edit includes the original file, the replay starts with that version.

- Left: the code being typed, top to bottom
- Right: the result at that moment, updating live (pages at PC and phone width; Blender scenes with an orbiting camera)
- A band on top ("Building" / "Finished"), the real working time and the speed-up at the bottom

It does not record your screen. It replays the order of every write **from Claude Code's session logs** (`~/.claude/projects/**/*.jsonl`), rebuilding the files at each step and opening them again. No recording setup is needed: you can make the video after the work is done, as long as the logs still exist. Files that never appear in the logs (images you added yourself, for example) are taken from the project folder as they are now.

> An unofficial tool made by an individual. Not affiliated with Anthropic.

## What it can show

| Entry file | Right panel |
| --- | --- |
| `.html` (plain pages, canvas, three.js) | The page at PC and phone width |
| `.svg`, `.mmd` (Mermaid), `.dot` (Graphviz) | The diagram |
| `.py` (matplotlib) | The chart |
| `.py` (Blender `bpy`) | The 3D scene (the camera can orbit) |

## Requirements

- Claude Code
- Node.js 22+ (no npm packages to install)
- ffmpeg on PATH, able to encode H.264 (libx264)
- Chrome or Edge
- Blender for Blender scenes; Python + matplotlib for charts
- Mermaid and Graphviz diagrams load their renderers (pinned versions) from a CDN

Missing tools are checked right at the start, so it does not fail halfway through.

**Tested on**: Windows 11, Node.js 24, Claude Code 2.1.334–2.1.335, Blender 5.1, Chrome. Not yet tested on macOS or Linux.

## Install

Choose one method. Back up and move any previous installation first to preserve your settings. All three methods require the tools listed above.

### ZIP

[Download dekiagari.zip](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari.zip), extract it and place the enclosed `dekiagari` folder in `~/.claude/skills` (Windows: `%USERPROFILE%\.claude\skills`). Create the directory if needed. Verify that `SKILL.md` is directly inside `dekiagari`.

### pip

Run these two commands with Python 3.10+. The first downloads the installer from [PyPI](https://pypi.org/project/dekiagari/). The second copies the skill to your personal Claude Code skills directory. No Git client or GitHub login is required.

```shell
python -m pip install dekiagari==0.2.0b1
python -m dekiagari install
```

When you see `Installed:` and the path to `SKILL.md`, start a new Claude Code session and ask for a replay of the page you just built.

Use the same interpreter for both commands, e.g. `py` on Windows or `python3` on macOS and Linux. Uninstalling the Python package leaves your installed skill in place.

The [same wheel is available on GitHub](https://github.com/demorio-ai/dekiagari/releases/download/v0.2.0-beta.1/dekiagari-0.2.0b1-py3-none-any.whl).

### GitHub

With Git installed, run in PowerShell or bash.

```shell
git clone --branch v0.2.0-beta.1 --depth 1 https://github.com/demorio-ai/dekiagari.git "$HOME/.claude/skills/dekiagari"
```

Start a new Claude Code session after installation.

## Use

Just ask Claude Code:

> Make a 30-second promo of this project in both landscape and portrait. Show the finished animation in full.

The skill checks prerequisites and previews both layouts from one capture. **Personal information visible in the project itself is not masked.** Watch the entire video before sharing. You need Claude Code Write / Edit logs for the original project location.

> Make a build-up video of the page we just made

> Make it 30 seconds, in English, without the phone view

> Show the Blender scene with the camera going around three times

Or run it yourself:

```
# macOS / Linux
node ~/.claude/skills/dekiagari/scripts/tsukuru.mjs --moto <project folder> --entry index.html --lang en

# Windows (PowerShell; quote paths that contain spaces)
node "$env:USERPROFILE\.claude\skills\dekiagari\scripts\tsukuru.mjs" --moto "C:\work\my page" --entry index.html --lang en
```

- The video is written to `~/dekiagari/<folder>/dekiagari.mp4` (if another project with the same folder name already uses that work folder, it becomes `<folder>-<6 characters>`)
- Change them with `--out <work folder>` and `--mp4 <video path>`. The work folder must be empty or one this tool used before (it contains `.dekiagari-work.json`). The video never overwrites a file this tool did not write (add `--uwagaki` to allow it)
- Other options: `--kiroku <log folder>`, `--settei <settings file>`, `--blender <path>`, `--python <path>`, `--nosumaho`, `--offline`, `--heiretsu <parallel jobs>`, `--kara <stage>`, `--shitami`, `--ugokasu`
- Environment variables: `CHROME` (the Chrome executable; on macOS the file inside the `.app`, `Contents/MacOS/Google Chrome`), `BLENDER`, `DK_CHROME_MS` (how long to wait for a page to load, in ms; default 60000), `DK_NO_SANDBOX` (see Troubleshooting)

## Automatically edit portrait and landscape promo videos

Add `--mode pv --zentai 30 --fps 24` to the usual command. The default output is `dekiagari-pv.mp4`. To reuse existing captures, keep the same project, entry, work folder and capture scope and add `--kara kumitate`. Web capture follows the same scope as `miseru`. Leave `mawaru` at zero.

The promo opens on early sustained motion when available, shows the build and plays the complete saved ending. If the requested duration is too short, the tool reports the minimum. Explicit `chapters` take priority over edited `midashi.txt` labels and automatic headings. Review captions and sensitive information visible in the screenshots before sharing. Use `--format portrait` for a 1080×1920 MP4, `--format landscape` for 1920×1080 (default), or `--format both` for both from one capture. The portrait video keeps the overview above a code excerpt and uses a moving detail crop during playback when motion is detected. Review this crop when several elements move at once.

With `--format both --mp4 demo.mp4`, the files are `demo.mp4` and `demo-portrait.mp4`. To add or retry just the portrait output, keep the other settings and use `--kara henshu --format portrait`. For a single output, `--mp4` is the exact filename. To review portrait frames use `node scripts/henshu2.mjs --out "<work folder>" --format portrait --mihon auto` and open `mihon-portrait/ichiran.jpg`.

### Capture from the project history

Run without `--kara` to start from the logs. Use `--mode pv --capture motion` when a moving result is required. The default `--capture auto` accepts static work and shows its final image for two seconds.

Blender uses the scene camera, the inclusive frame range and effective frame rate. Check the camera, keyframes and render errors if a sequence fails, then retry with `--kara kaku`. Motion without animation data may go undetected.

Web capture lasts four seconds by default. Adjust `--matsu` in milliseconds for loading and `--ugoki_byo` in seconds for playback. Retry with `--kara toru`. For a trusted local project with a known playback-only button, `--start-button "#play"` clicks that one visible button once in an offline desktop viewport. Never specify controls with side effects such as purchases or form submissions. Review the result because visual changes can also come from loading indicators or camera motion.

### Optional manual checks

Claude Code can run these steps for you. To try them yourself, append these options to the `tsukuru.mjs` command above.

1. Use `--doctor` to check tools and the log directory without running the project. Matching edits are checked during replay.
2. Use `--mode pv --format both --zentai 30 --fps 24 --preview` to capture and inspect `mihon/ichiran.jpg` and `mihon-portrait/ichiran.jpg`. Add `--capture motion` if the result must move. For Python or Blender, run a separate `--shitami` review first.
3. Keep the same settings, remove `--preview` and any `--start-button`, and add `--kara henshu` to export both MP4s without recapturing. Omit `--preview` from the outset for a direct export.

## Things to know

- **Python and Blender works are run many times with your permissions.** Each half-written version from the logs is actually run (up to a few hundred times), including lines that were later deleted. Before running, the tool scans every version for risky-looking lines (starting other programs, network access, deleting or writing files, reading environment variables, …). **If it finds any, it lists them and stops.** Read the list; if it is fine to run, run the same command again with `--ugokasu` (this cannot be set in a settings file). `--shitami` only shows the list
  - What is protected: the code runs inside a copy in the work folder; environment variables with secret-like names are not passed on; `plt.savefig` only writes the tool's own picture; Blender save / export / quit operators (`bpy.ops`) do nothing; steps that stop making progress are cut off (60 s for charts, 180 s for Blender; `jikan`)
  - **What is not protected**: reading or writing files by absolute path, network access, starting other programs, Blender's `Image.save`, and so on. The scan matches patterns and can miss things. **Only use this on work you trust**
- **Web capture runs the page scripts.** External connections are possible by default. `--offline` restricts browser networking. It allows the local preview, does not guarantee full isolation and does not apply to Python or Blender.
- **Do not use it on logs you received from someone else (`--kiroku`).** It replays what is in them and, for `.py` files, runs it
- **The original edit history is required.** Deleted logs cannot be replayed.
- **The log format is internal to Claude Code** and may change between versions, which can break this tool
- **Review network use before capture.** Mermaid and Graphviz load remote libraries. Page scripts and Python code can transmit data. Keep confidential projects and untrusted code out of the replay.
- **The work folder keeps unmasked copies of your code and your prompts.** Don't share it; delete it when you are done

## Settings

Put a `dekiagari.json` with only the keys you want to change in the project folder, the current folder, or the work folder (`~/dekiagari/<folder>/`), searched in that order. Lines starting with `//` are comments. `blender` and `python` in a settings file inside the project folder are ignored (the folder may have come from someone else).

Keys can also be given on the command line (`--zentai 30`), which wins over the file. For `fuseru` and `kotoba`, give JSON (`--kotoba '{"kansei":"Done"}'`). Numbers are checked against their allowed range at the start.

```json
{
  "zentai": 30,
  "lang": "en",
  "sumaho": false,
  "mawaru": 1080,
  "kotoba": { "hajime": "From an empty file to this page" }
}
```

| Key | Default | Meaning | Rebuild from |
| --- | --- | --- | --- |
| `lang` | `"ja"` | On-screen words: `"ja"` or `"en"` | `kumitate` |
| `mode` | `"kiroku"` | Standard replay, `"miseru"` for visual highlights or `"pv"` for portrait or landscape previews | `toru` for web, otherwise `kumitate` |
| `format` | `"landscape"` | PV layout. Use `"portrait"` or `"both"` to include vertical video | `henshu` |
| `capture` | `"auto"` | Use `"motion"` to require visible movement in PV mode | `toru` for web, `kaku` for Blender |
| `matsu` | `80` | Web capture wait in milliseconds (0–30000) | `toru` |
| `scope` | `"linked"` | Follow recorded web links in miseru mode. `"all"` uses a fixed entry and includes all files | `toru` |
| `chapters` | `{}` | In miseru mode, set titles by zero-based step, e.g. `{"0":"Build the ramp","12":"Add the ball"}` | `kumitate` |
| `zentai` | `0` | Length of the whole video in seconds (first and last screens, prompt bands and motion included). `0` = off. Short or long work may not reach it; the log says why | `kumitate` |
| `nagasa` | `0` | Seconds of typing and deleting only. `0` = from the amount of code (28–60 s; with many steps, the minimum time per step can make it longer) | `kumitate` |
| `fps` | `30` | Frames per second | `kumitate` |
| `sumaho` | `true` | For pages, also show the phone view | `toru` |
| `offline` | `false` | Restrict browser network access during capture | `toru` |
| `tomete` | `0` | Capture motion with a frozen clock at this many frames per second (`24` is smooth for canvas / three.js; no effect on CSS animations or setTimeout) | `toru` |
| `ugoki_byo` | `0` | Seconds to wait after opening the finished page (`0` ≈ 2 s, then a scroll down). Keyframed Blender scenes use the scene's frame range | `toru` |
| `mawaru` | `0` | Camera orbit in degrees for Blender and three.js (`1080` = 3 turns). The phone view does not orbit | `mawasu` |
| `made` | `"owari"` | Where the orbit ends: `"owari"` end of video / `"kansei"` start of the finished shot | `mawasu` |
| `gyou` / `maxte` | `3` / `60` | Minimum lines per step / max steps per write | `uchi` |
| `tesuu` | `400` | Target number of typing steps; big jobs use more lines per step (delete steps and edits far apart stay) | `uchi` |
| `kaki` | `"eevee"` | Blender renderer (`"eevee"`, `"workbench"`) | `kaku` |
| `blender` | `""` | Path to Blender (searched if empty). In the work folder's settings or on the command line | `kaku` |
| `jikan` | `0` | Seconds without progress before a run of your Python / Blender code is cut off (`0` = 60 for charts, 180 for Blender). Pages use `DK_CHROME_MS` | `kaku` |
| `crf` | `24` | Quality (lower = better, bigger file) | `henshu` |
| `fuseru` | see below | Masking | `uchi` |
| `kotoba` | `{}` | Override on-screen words one by one (table below) | `kumitate` |

To show a prompt in the top band, write the text next to its number in `midashi.txt` in the work folder (tab or spaces). Left empty, the band shows only "Building" and "Finished". If the number of prompts changes later (you continued the work and rebuilt), the tool warns that the numbers may have shifted (delete `midashi.txt` to regenerate it).

After changing settings, add `--kara <stage>` to the same command to rebuild from that stage. The stages, in order: `saigen` (read logs) → `uchi` (split into steps) → `kaku` (pre-render) → `toru` (capture) → `kumitate` (timetable) → `mawasu` (camera orbit) → `henshu` (export). If you changed several, rebuild from the earliest stage in the table.

### On-screen words (`kotoba`)

`{n}` and the like are filled with numbers.

| Name | English | Where |
| --- | --- | --- |
| `hajime` | From a blank page to this | First screen |
| `seisaku` / `kansei` | Building / Finished | Top band |
| `tanomi_bango` | Prompt {i}/{n} | Top band, left (when showing a prompt) |
| `ima` | Now: | Label above the current step |
| `gyo` | lines | Line counter |
| `sokudo` | ~{n}× speed | Bottom right |
| `jikoku` | Real time {ima} / {zentai} | Bottom, working-time clock |
| `utteiru` / `keshiteiru` / `kesu` | Typing / Deleting / Delete: | Bottom left / current step |
| `tanomi` | Prompt | Bottom left, between prompts |
| `ugoki` / `ugoki_setsumei` | Motion / On load, and scrolling down | When motion is shown |
| `ugokasu` / `dekiagari` | Trying it out / Finished | Bottom left |
| `owari_1` | {tanomi} prompts · {kaki} edits | Last screen, line 1 |
| `owari_2` | Real time: {fun} min | Last screen, line 2 |
| `owari_3` | ~{n}× faster | Last screen, line 3 |
| `owari_4` | Rebuilt from the session log | Last screen, line 4 |
| `view_web` / `view_sp` | PC / Phone | Under the screens |
| `view_svg` / `view_mermaid` / `view_dot` | Diagram | Under the screen |
| `view_python` / `view_blender` | Chart / Blender | Under the screen |
| `cat_hone` / `cat_mitame` / `cat_ugoki` / `cat_shikumi` | Structure / Style / Motion / Logic | Kind of the current step |
| `cat_code` / `cat_zu` | Code / Diagram | Kind of the current step |
| `cat_katachi` / `cat_iro` / `cat_hikari` | Shape / Color / Light & camera | Kind of the current step (3D) |

An empty `owari_1`–`owari_4` hides that line.

## Masking

Before anything reaches the video, the code panel, the "Now" line, the band text (including text you wrote by hand), the file-name label and the on-screen words are masked (your files are not changed):

- Key- and token-shaped strings (`sk-…`, `ghp_…`, `AKIA…`, `ASIA…`, `AIza…`, `sk_live_…`, `whsec_…`, `hf_…`, `npm_…`, `SG.…`, Slack / Discord webhooks, JWTs, `Bearer …`, …)
- Values with secret-like names: `password = "…"`, `api_key: …`, `API_KEY=…`, `- POSTGRES_PASSWORD=…`, `spring.datasource.password=…`, `X-API-Key: …`, … (names such as `author`, `max_tokens` or `tokenType` are left alone)
- Passwords inside URLs and connection strings (`postgres://user:password@…`, `Password=…;`) and `?api_key=…` / `?token=…` in URLs
- Every value in `.env`, `.npmrc` and similar files
- Private keys (from `-----BEGIN … PRIVATE KEY-----` to END, however many lines; PGP included)
- Your home folder (`C:\Users\name`, `/Users/name`, `/home/name`, `/mnt/c/Users/name`) and user name
- Email addresses and phone numbers (Japanese format such as `090-1234-5678`)
- Extra words you add with `"fuseru": { "kotoba": ["…"] }` (longest first; words made only of letters and digits are not masked inside other words)

Turn a part off with e.g. `"fuseru": { "home": false }` (`kagi`, `home`, `mail`, `denwa`). If a settings file inside the project folder turns any off, the log says so.

**Masking works by matching patterns, so some things will slip through** (a name and its value on different lines, a key passed as a plain function argument, …). **What the page, chart or scene itself shows on the right cannot be masked.** While capturing, the tool reports the steps where the page's own text contains something it would have masked. Before you publish, run

```
node ~/.claude/skills/dekiagari/scripts/henshu2.mjs --out <work folder> --mihon auto
```

to get `mihon/ichiran.jpg`, a sheet of up to 32 timestamped frames including motion and the final result. Review flagged times and the whole video. Source metadata is stripped, but masked file names appear on screen.

## Troubleshooting

| What happened | Try |
| --- | --- |
| "No logs found for this folder" (このフォルダを直した記録が見つかりません) | The logs were deleted, or the files were not written with Claude Code's Write / Edit. Moving or renaming the folder also breaks the link. You can point to the logs with `--kiroku <folder>` |
| "Entry file not found" (見せるファイルがありません) | Set `--entry` to one of the listed candidates |
| It stopped with a list of risky lines (危ない形の行) | Read the lines. If it is fine to run, add `--ugokasu` and run again (`--kara kaku` continues from there) |
| "The work folder has files that are not this tool's" (このスキルの物でないファイルがあります) | Use an empty or new folder for `--out` |
| "… already exists (not written by this tool)" (このスキルが書いた物ではありません) | Use another `--mp4`, or `--uwagaki` to overwrite |
| "Blender not found" (Blender が見つかりません) | `--blender <path>`, `"blender"` in the work folder's settings, or the `BLENDER` environment variable |
| "matplotlib is not installed" / the chart stays blank | Point `--python <path>` to a Python that has matplotlib (a venv or conda python is fine) |
| "Chrome (or Edge) not found" | Set `CHROME` to the executable (on macOS, inside the `.app`: `Contents/MacOS/…`; on Linux, `/usr/bin/microsoft-edge` is also searched) |
| "ffmpeg not found" / libx264 | Install an ffmpeg with libx264 and put it on PATH (check `ffmpeg -encoders`) |
| The right panel stays blank | The page could not load something from a CDN. Turn `offline` off. Behind a company proxy, Mermaid / Graphviz may fail to load |
| The total length differs from `zentai` | Read the reason in the log (too little work to stretch / the first and last screens, bands and motion can't be shortened) |
| Text shows as boxes (Linux) | Install a CJK font (e.g. Noto Sans CJK) |
| Chrome does not start (Linux as root / Docker) | Run as a non-root user first. Only if you must run as root, set `DK_NO_SANDBOX=1` (this turns off Chrome's sandbox; trusted work only) |
| Heavy scenes keep showing the previous picture | Raise `"jikan"` |

## Limits

- Only Write and Edit tool results in the logs are replayed. Files written by hand, by Bash or by MultiEdit appear in their final form
- A later write does not change earlier steps
- Python and Blender use current copies of unrecorded assets. Historical binaries and installed package versions are not restored.
- The three.js orbit works only with `three` loaded through an import map, and only after three has loaded
- Progress messages are in Japanese

## Editing highlights

Web highlights follow local links and recorded CSS and JS references. Check linked pages before capture because their code also runs. Shared assets favor the active page. The finale and camera orbit use the entry page. Review `file` and `page` in the plan. The original step numbers may have gaps. The local server tracks actual desktop and phone requests during still capture, including computed imports, fetches and dependencies reached through unrecorded files. Newly discovered edits are captured and inserted in chronological order. For delayed requests, try `--matsu 600 --kara toru`. No clicks are synthesized. If no matching edits are found the full history is used. Use `--scope all --kara toru` to include every file with a fixed entry.

Python and Blender restore recorded local modules and text data for each step, even when the entry script stays unchanged. Without entry history, the current script is used. Relative paths start at a worker copy of the project root. Imports can also use the entry directory. Unrecorded assets use current copies under the existing limits (under 200 MB per file and up to 2 GB total per copy). Use `--heiretsu 1` to limit scratch disk usage. Installed libraries, binary histories, external services and absolute paths outside the project are not restored. Worker copies are not a sandbox. Inspect historical dependencies with `--shitami` before running.

Linked capture samples repeated single-line replacements up to `maxte` per run, preserving endpoints and custom headings. Web highlights without orbit shorten unchanged runs to eight steps between changes, warnings or headings. Use `--mode kiroku` for all steps. The preview stays still during replacement deletions and incomplete long JS expressions. Rebuild older jobs from scratch to use the compact history format.

Add `--mode miseru` for automatic category titles. To choose your own titles, add `--plan` on the first run. This runs the capture stages, including project code, then writes a local `chapters.json` guide and stops before encoding. Use `--shitami` for Python inspection only. Pick step numbers from the guide's `k` field and put the titles in `dekiagari.json` under `chapters`. Remove `--plan` and resume with `--kara kumitate`. Prompt text in `midashi.txt` takes precedence. Recheck custom titles if you change language or step grouping.

For older caches, start over to recover pre-edit content, resume from `toru` to detect plain backgrounds, or from `kaku` for Blender orbit framing. The camera margin uses the final scene bounds and excludes oversized flat surfaces. Check moving objects visually. Detected final rendering errors stop export. If logged changes do not match the current files, the video labels the last recorded state.

## License

MIT ([LICENSE](LICENSE))
