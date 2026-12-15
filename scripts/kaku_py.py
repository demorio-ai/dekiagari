# kaku_py.py ― Python のグラフ（matplotlib）を、手ごとの中身から描く。kaku.mjs が1組に1つ起こし、仕事を1行ずつ渡す
# 1行の仕事: {"id": ..., "src": スクリプトの場所, "out": 絵の場所}  → 1行の答え: {"id", "ok", "err", "n"（動かせた行の数）}
# 打ちかけで文法が通らない時は、通る所までの行を動かす。途中で止まっても、そこまでに描けた図を残す
import sys, os, json, io, contextlib
os.environ.setdefault('MPLBACKEND', 'Agg')
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

from matplotlib.figure import Figure

DPI = 130
_state = {'saved': False, 'out': None}
_sf = Figure.savefig

def _save(*a, **k):
    nums = plt.get_fignums()
    if nums and _state['out']:
        _sf(plt.figure(nums[-1]), _state['out'], dpi=DPI, facecolor='white')
        _state['saved'] = True

def _savefig(self, *a, **k):
    # 作品の savefig は、作品の行き先には書かず、こちらの絵にする（書きかけで何度も動くため。savefig のあと close する作品も描ける）
    if _state['out']:
        _sf(self, _state['out'], dpi=DPI, facecolor='white'); _state['saved'] = True

plt.show = _save   # 画面に出す代わりに絵にする
Figure.savefig = _savefig
from kaku_workspace import prepare

def longest(src):
    lines = src.split('\n')
    for n in range(len(lines), 0, -1):
        try:
            return compile('\n'.join(lines[:n]) + '\n', '<dekiagari>', 'exec'), n
        except SyntaxError:
            continue
    return None, 0

for line in sys.stdin:
    job = json.loads(line)
    src = open(job['src'], encoding='utf-8').read()
    plt.close('all'); matplotlib.rcdefaults(); plt.show = _save
    _state.update(saved=False, out=job['out'])
    if os.path.exists(job['out']): os.remove(job['out'])
    entry = prepare(job['src'])
    code, n = longest(src); err = ''
    if code is not None:
        g = {'__name__': '__main__', '__file__': entry}
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                exec(code, g)
        except BaseException as e:   # SystemExit もふくめて止めない
            err = (type(e).__name__ + ': ' + str(e))[:200]
    if not _state['saved'] and plt.get_fignums():
        _save()
    print(json.dumps({'id': job['id'], 'ok': _state['saved'], 'err': err, 'n': n}, ensure_ascii=False), flush=True)
