"""一つの描画プロセスで、指定された工程のローカル依存だけを見せる。"""
import bisect
import hashlib
import importlib
import json
import os
from pathlib import Path
import sys

_root = Path(os.environ['DK_ROOT']).resolve()
_manifest = Path(os.environ['DK_MANIFEST'])
_data = json.loads(_manifest.read_text(encoding='utf-8'))
_path = sys.path.copy()
_current = {}


def _local(p):
    try:
        return bool(p) and os.path.normcase(os.path.abspath(p)).startswith(os.path.normcase(str(_root) + os.sep))
    except (ValueError, OSError, TypeError, RuntimeError):
        return False


def _target(name):
    p = _root / name
    if not _local(p) or p.resolve() != p or _root not in p.parents:
        raise ValueError('Invalid project path')
    return p


def prepare(script):
    os.chdir(_root)
    # 同じ名前、同じサイズ、同じ秒の編集でも前のモジュールを再利用しない。
    stale = []
    for name, mod in list(sys.modules.items()):
        ns = vars(mod) if isinstance(mod, type(sys)) else {}
        if _local(ns.get('__file__')) or any(_local(p) for p in ns.get('__path__', ()) or ()):
            stale.append(name)
    for name in stale:
        sys.modules.pop(name, None)
    sys.dont_write_bytecode = True
    entry = _target(_data['entry'])
    sys.path[:] = [str(entry.parent), str(_root)] + _path
    step = _data['frames'][Path(script).stem]
    for name, versions in _data['history']:
        i = bisect.bisect_right(versions, [step + 1]) - 1
        version = versions[i][1] if i >= 0 else None
        target = _target(name)
        if version is None:
            if target.is_file():
                target.unlink()
            _current.pop(name, None)
            continue
        if name in _current and target.is_file():
            st = target.stat()
            if _current[name] == (version, st.st_mtime_ns, st.st_size):
                continue
        data = (_manifest.parent / 'data' / version).read_bytes()
        if hashlib.sha256(data).hexdigest() != version:
            raise ValueError('Damaged dependency')
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        st = target.stat()
        _current[name] = (version, st.st_mtime_ns, st.st_size)
    entry.parent.mkdir(parents=True, exist_ok=True)
    entry.write_bytes(Path(script).read_bytes())
    importlib.invalidate_caches()
    return str(entry)
