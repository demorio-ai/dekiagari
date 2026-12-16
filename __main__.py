"""Install only the bundled skill, without running project code."""
import argparse
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory


def install(root: Path) -> Path:
    source = Path(__file__).resolve().parent
    target = root / "dekiagari"
    root.mkdir(parents=True, exist_ok=True)
    if target.exists() or target.is_symlink():
        raise FileExistsError(f"Already exists. Back up and move the existing skill first: {target}")
    files = [Path(name) for name in (
        "SKILL.md", "settei.json", "README.md", "README.en.md", "LICENSE", "docs/mihon.gif"
    )]
    files.extend(Path("scripts") / p.name for p in (source / "scripts").iterdir()
                 if p.is_file() and p.suffix in {".py", ".mjs", ".html"})
    with TemporaryDirectory(dir=root) as tmp:
        stage = Path(tmp) / "dekiagari"
        for name in files:
            (stage / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source / name, stage / name)
        for name in ("tsukuru.mjs", "stage2.html", "kaku_workspace.py", "pv.mjs", "portrait.mjs",
                     "capture.mjs", "web_capture.mjs"):
            if not (stage / "scripts" / name).is_file():
                raise FileNotFoundError(f"Incomplete package: {name}")
        stage.rename(target)
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["install"], help="Install into ~/.claude/skills")
    parser.parse_args()
    try:
        path = install(Path.home() / ".claude" / "skills")
    except OSError as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"Installed: {path / 'SKILL.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
