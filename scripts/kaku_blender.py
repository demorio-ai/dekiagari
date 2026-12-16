# kaku_blender.py ― Blender の立体を、手ごとのスクリプトの中身から描く（Blender の中で動かす）。kaku.mjs が起こす
#   blender -b -Y --factory-startup -P kaku_blender.py -- kamera <できあがりのスクリプト> <cam.json> <幅> <高さ>
#   blender -b -Y --factory-startup -P kaku_blender.py -- anime <できあがりのスクリプト> <出力フォルダ> <cam.json> <幅> <高さ> <eevee|workbench> <はじめのコマ> <終わりのコマ>
#   blender -b -Y --factory-startup -P kaku_blender.py -- mawasu <仕事の一覧.json> <cam.json> <幅> <高さ> <eevee|workbench>（--mawaru：コマごとの角度で描く）
#   blender -b -Y --factory-startup -P kaku_blender.py -- kaku <仕事の一覧.json> <答え.jsonl> <cam.json> <幅> <高さ> <eevee|workbench>
# カメラは、できあがりの場面で決めて全部の手で同じにする（場面のカメラがあればそれ、無ければ全部の物が入る斜め上から）
# 打ちかけで文法が通らない時は、通る所までの行を動かす。途中で止まっても、そこまでにできた物を描く
import bpy, sys, os, json, math, io, contextlib
from mathutils import Vector, Matrix
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kaku_workspace import prepare
sys.path.pop(0)

args = sys.argv[sys.argv.index('--') + 1:]
MODE = args[0]
# 作品からの保存・書き出し（描き出し・別の形式への出力）・Blender を閉じる操作は、何もしないで「済んだ」と返す（手ごとに何度も動くため）。
# Blender 5 の操作（bpy.ops.render.render など）は差しかえられない型なので、作品のコードを動かす間だけ、bpy と bpy.ops の「代わり」を
# sys.modules に置く（import bpy・import bpy.ops as O・from bpy import ops のどれでも代わりが届く）。こちらが描く時は本物を使う。
# 止められない物：Image.save・save_render など、データから直接書く物（Blender の中の関数で、差しかえが効かない）。下見の一覧に出る
import types
_real_bpy = sys.modules['bpy']; _real_ops = _real_bpy.ops
_TOME = {'render.render', 'render.opengl', 'wm.quit_blender', 'image.save', 'image.save_as', 'image.save_all_modified'}
def _tomeru(sub, name):
    s, n = sub.lower(), name.lower()
    return f'{s}.{n}' in _TOME or 'export' in s or 'export' in n or n.startswith('save')
class _Sub:
    def __init__(self, sub): self._sub = sub; self._real = getattr(_real_ops, sub)
    def __getattr__(self, name):
        if _tomeru(self._sub, name): return lambda *a, **k: {'FINISHED'}
        return getattr(self._real, name)
    def __dir__(self): return dir(self._real)
class _Ops(types.ModuleType):
    def __getattr__(self, sub): return _Sub(sub)
    def __dir__(self): return dir(_real_ops)
class _Bpy(types.ModuleType):
    def __getattr__(self, n): return getattr(_real_bpy, n)
    def __dir__(self): return dir(_real_bpy)
_ops_kawari = _Ops('bpy.ops'); _bpy_kawari = _Bpy('bpy'); _bpy_kawari.ops = _ops_kawari
# .blend をデータから書く（Python で書かれた関数なので差しかえが効く）
try: bpy.types.BlendDataLibraries.write = lambda *a, **k: None
except Exception: pass
def _render(**k):   # こちらが描く時は本物
    return _real_ops.render.render(**k)

def longest(src):
    lines = src.split('\n')
    for n in range(len(lines), 0, -1):
        try:
            return compile('\n'.join(lines[:n]) + '\n', '<dekiagari>', 'exec'), n
        except SyntaxError:
            continue
    return None, 0

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def run(path):
    entry = prepare(path)
    src = open(path, encoding='utf-8').read()
    code, n = longest(src); err = ''
    if code is None: return 0, 'no code'
    sys.modules['bpy'] = _bpy_kawari; sys.modules['bpy.ops'] = _ops_kawari
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(code, {'__name__': '__main__', '__file__': entry})
    except BaseException as e:
        err = (type(e).__name__ + ': ' + str(e))[:200]
    finally:
        sys.modules['bpy'] = _real_bpy; sys.modules['bpy.ops'] = _real_ops
    return n, err

def meshes():
    return [o for o in bpy.context.scene.objects if o.type in ('MESH', 'CURVE', 'FONT', 'SURFACE', 'META') and not o.hide_render]

def look_at(loc, target, lens, w, h):
    d = (target - loc).normalized()
    rot = d.to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    return (Matrix.Translation(loc) @ rot)

def orbit_margin(cam, cm, pivot, width, height):
    # カメラの横・縦の画角に対する必要距離を一周分測る。広い背景の板は除く。
    # 隅を回転させた軌跡は円。各画面端の法線に対する最大値を解析的に求める。
    rotation = cm.to_quaternion()
    loc = cm.to_translation()
    xlim = 0.46 * cam['sensor'] / cam['lens']
    ylim = xlim * height / width
    normals = [rotation @ Vector(v) for v in
               [(1/xlim,0,1),(-1/xlim,0,1),(0,1/ylim,1),(0,-1/ylim,1)]]
    reach = (loc-pivot).length * max(1.0, 4*xlim)
    back = 0.0
    for obj in meshes():
        sizes = sorted(obj.dimensions)
        if sizes[2] > reach and sizes[0] < 0.01*sizes[2]:
            continue
        for corner in obj.bound_box:
            p = obj.matrix_world @ Vector(corner) - pivot
            for n in normals:
                projected = n.dot(pivot-loc) + p.z*n.z + math.hypot(p.x,p.y)*math.hypot(n.x,n.y)
                back = max(back, projected)
    return back

def final_scene(script):
    reset()
    n, err = run(script)
    with open(script, encoding='utf-8') as f:
        if err or n != len(f.read().split('\n')):
            print('完成スクリプトの実行に失敗しました (行数 %d)' % n, file=sys.stderr)
            sys.exit(1)
    return bpy.context.scene

def has_motion(sc):
    def keyed(block):
        data = getattr(block, 'animation_data', None)
        return bool(data and (data.action or data.drivers or data.nla_tracks))
    if keyed(sc) or keyed(sc.world):
        return True
    for obj in sc.objects:
        data = getattr(obj, 'data', None)
        if keyed(obj) or keyed(data) or keyed(getattr(data, 'shape_keys', None)):
            return True
        for mat in getattr(data, 'materials', ()):
            if keyed(mat) or keyed(getattr(mat, 'node_tree', None)):
                return True
    return False

if MODE == 'kamera':
    script, out, W, H = args[1], args[2], int(args[3]), int(args[4])
    sc = final_scene(script)
    bpy.context.view_layer.update()   # 位置と向きを計算し直してから読む（しないと、向きを付ける前のカメラになる）
    has_light = any(o.type == 'LIGHT' for o in sc.objects)
    if sc.camera:
        c = sc.camera
        cam = {'matrix': [list(r) for r in c.matrix_world], 'lens': c.data.lens, 'sensor': c.data.sensor_width, 'clip': [c.data.clip_start, c.data.clip_end], 'from': 'scene'}
    else:
        pts = [o.matrix_world @ Vector(v) for o in meshes() for v in o.bound_box]
        if not pts: pts = [Vector((-1, -1, -1)), Vector((1, 1, 1))]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        center = (lo + hi) / 2; r = max((p - center).length for p in pts) or 1
        lens, sensor = 50, 36
        fov = 2 * math.atan(sensor / 2 / lens) * min(1, H / W)   # 縦の画角（横長の画面）
        dist = r / math.sin(fov / 2) * 1.05
        dirv = Vector((0.9, -1.25, 0.75)).normalized()
        m = look_at(center + dirv * dist, center, lens, W, H)
        cam = {'matrix': [list(r) for r in m], 'lens': lens, 'sensor': sensor, 'clip': [0.01, dist * 4 + r * 4], 'from': 'auto'}
    # 回るときの軸：カメラの向きの線の上、物たちの奥行きのまん中（中央値。大きな床や背景に引っぱられない）の点。そこを通る縦の線で回す
    cm = Matrix(cam['matrix']); loc = cm.to_translation(); fwd = (cm.to_3x3() @ Vector((0, 0, -1))).normalized()
    ds = sorted((sum((o.matrix_world @ Vector(v) for v in o.bound_box), Vector()) / 8 - loc).dot(fwd) for o in meshes())
    if ds:
        cam['pivot'] = list(loc + fwd * max(0.5, ds[len(ds) // 2]))
        cam['orbit_back'] = orbit_margin(cam, cm, Vector(cam['pivot']), W, H)
    cam['has_light'] = has_light
    # 動き：場面に動き（キー）があれば、できあがりの動きも描く（kaku.mjs が anime で）
    cam['keyed'] = has_motion(sc)
    cam['version'] = bpy.app.version_string
    if cam['keyed'] and sc.frame_end > sc.frame_start:
        cam['anim'] = {'f0': sc.frame_start, 'f1': sc.frame_end, 'fps': sc.render.fps / sc.render.fps_base,
                       'rate': sc.render.fps, 'base': sc.render.fps_base}
    json.dump(cam, open(out, 'w'))
    sys.exit(0)

def setup(cam, W, H, KAKI, own_cam=False):
    sc = bpy.context.scene
    # カメラはできあがりと同じ。動きを描く時は、場面のカメラ（動くカメラ）をそのまま使う
    if not (own_cam and sc.camera):
        cd = bpy.data.cameras.new('__dk_cam'); cd.lens = cam['lens']; cd.sensor_width = cam['sensor']; cd.clip_start, cd.clip_end = cam['clip']
        co = bpy.data.objects.new('__dk_cam', cd); sc.collection.objects.link(co); co.matrix_world = Matrix(cam['matrix']); sc.camera = co
    # まだ光が無い手でも形が見えるように、うすい空の光と、仮の日の光（できあがりに光が無い時だけ、ずっと）
    if sc.world is None:
        w = bpy.data.worlds.new('__dk_world')
        if w.node_tree is None:   # Blender 5 は初めから節（ノード）を使う。古い版だけ入れる（use_nodes は 6.0 でなくなる）
            import warnings
            with warnings.catch_warnings(): warnings.simplefilter('ignore'); w.use_nodes = True
        bg = w.node_tree.nodes.get('Background')
        if bg: bg.inputs[0].default_value = (0.32, 0.32, 0.34, 1); bg.inputs[1].default_value = 1.0
        sc.world = w
    if not any(o.type == 'LIGHT' for o in sc.objects):
        ld = bpy.data.lights.new('__dk_sun', 'SUN'); ld.energy = 3.0
        lo = bpy.data.objects.new('__dk_sun', ld); sc.collection.objects.link(lo); lo.rotation_euler = (math.radians(50), 0, math.radians(35))
    r = sc.render
    if KAKI == 'workbench':
        r.engine = 'BLENDER_WORKBENCH'
        sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'
        for m in bpy.data.materials:   # Principled の色を、Workbench の色へ
            try:
                b = m.node_tree.nodes.get('Principled BSDF') if m.use_nodes else None
                if b: m.diffuse_color = b.inputs['Base Color'].default_value
            except Exception: pass
    else:
        for e in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
            try: r.engine = e; break
            except Exception: pass
        try: sc.eevee.taa_render_samples = 16
        except Exception: pass
    r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
    r.film_transparent = False
    return sc

if MODE == 'anime':
    # できあがりの動きを、コマ f0〜f1 だけ描く（kaku.mjs が何組かに分けて同時に動かす）。JPEG で f0001.jpg …
    script, outdir, cam_path, W, H, KAKI, f0, f1 = args[1], args[2], args[3], int(args[4]), int(args[5]), args[6], int(args[7]), int(args[8])
    cam = json.load(open(cam_path))
    sc = final_scene(script)
    anim = cam['anim']
    if (sc.frame_start != anim['f0'] or sc.frame_end != anim['f1'] or
            sc.render.fps != anim['rate'] or sc.render.fps_base != anim['base'] or
            not (sc.frame_start <= f0 <= f1 <= sc.frame_end)):
        raise RuntimeError('完成場面の時間設定が撮影中に変わりました')
    sc = setup(cam, W, H, KAKI, own_cam=True)
    r = sc.render; r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 90
    for f in range(f0, f1 + 1):
        sc.frame_set(f); r.filepath = os.path.join(outdir, 'f%04d.jpg' % f)
        with contextlib.redirect_stdout(io.StringIO()):
            if 'FINISHED' not in _render(write_still=True):
                raise RuntimeError('コマ %d を描けませんでした' % f)
    sys.exit(0)

if MODE == 'mawasu':
    # --mawaru：作っている間の場面を、動画のコマごとの角度で描く（mawasu.mjs が起こす）。場面ごとにスクリプトは1回だけ動かし、角度だけ変えて何枚も描く
    # 仕事＝[{src, frames:[{yaw, out}]}]。回すのは、カメラの向きの線の上の点（cam.json の pivot）を通る縦の線のまわり
    # できあがりの動き（anime）は、frames に frame（コマの番号）が付く。そのコマの場面のカメラ（動くカメラ）に、角度を足して描く
    jobs, cam_path, W, H, KAKI = json.load(open(args[1], encoding='utf-8')), args[2], int(args[3]), int(args[4]), args[5]
    cam = json.load(open(cam_path)); pv = Vector(cam.get('pivot') or Matrix(cam['matrix']).to_translation())
    for job in jobs:
        reset(); run(job['src'])
        scam = bpy.context.scene.camera if job.get('anime') else None
        sc = setup(cam, W, H, KAKI)   # 描くのは __dk_cam（動きを持たないカメラ）
        r = sc.render; r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 90
        for fr in job['frames']:
            base = Matrix(cam['matrix'])
            if 'frame' in fr:
                sc.frame_set(fr['frame'])
                if scam: base = scam.matrix_world.copy()
            # 全角度で同じ距離を保ち、部品の追加ごとに画角が跳ねるのを防ぐ。
            retreat = cam.get('orbit_back', 0) if job.get('fit') else 0
            sc.camera.data.clip_end = cam['clip'][1] + retreat
            sc.camera.matrix_world = (Matrix.Translation(pv) @ Matrix.Rotation(math.radians(fr['yaw']), 4, 'Z')
                                      @ Matrix.Translation(-pv) @ base @ Matrix.Translation((0,0,retreat)))
            r.filepath = fr['out']
            with contextlib.redirect_stdout(io.StringIO()):
                _render(write_still=True)
    sys.exit(0)

# kaku：仕事を順に
jobs, res_path, cam_path, W, H, KAKI = args[1], args[2], args[3], int(args[4]), int(args[5]), args[6]
jobs = json.load(open(jobs, encoding='utf-8')); cam = json.load(open(cam_path))
res = open(res_path, 'a', encoding='utf-8')
for job in jobs:
    reset(); n, err = run(job['src'])
    sc = setup(cam, W, H, KAKI)
    r = sc.render
    r.image_settings.file_format = 'PNG'; r.filepath = job['out']
    ok = True
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            _render(write_still=True)
    except Exception as e:
        ok = False; err = err or ('描けない: ' + str(e)[:120])
    res.write(json.dumps({'id': job['id'], 'ok': ok, 'err': err, 'n': n}, ensure_ascii=False) + '\n'); res.flush()
res.close()
