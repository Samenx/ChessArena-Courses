# The classroom for the Teach page. blender -b -P room.py -- out.png W H samples [flip] [tired]
import bpy, math, sys, re, random
from mathutils import Vector
a = sys.argv[sys.argv.index('--')+1:]
OUT, W, H, SAMPLES = a[0], int(a[1]), int(a[2]), int(a[3]); FLIP = -1 if 'flip' in a else 1; TIRED = 'tired' in a; TALL = 'tall' in a
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; random.seed(4)
def mat(name, color, rough=.4, metal=0, coat=0, sss=0, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .12
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (.12, .07, .03)
    if emit: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = emit
    return m
IVORY = mat('ivory', (.80, .69, .50), .27, coat=.35, sss=.12); EBONY = mat('ebony', (.014, .012, .011), .24, coat=.5)
BRASS = mat('brass', (.83, .56, .2), .2, metal=1); CREAM = mat('cream', (.60, .47, .27), .5); GREEN = mat('green', (.045, .15, .085), .5)
ARROW = mat('arrow', (1, .36, .03), .3, emit=1.1); FLATW = mat('flatw', (.95, .92, .84), .35, emit=.12); FLATB = mat('flatb', (.012, .012, .012), .35)
WALL = mat('wall', (.022, .088, .056), .8); WOOD = mat('wood', (.09, .04, .018), .3, coat=.25); TRIM = mat('trim', (.016, .064, .041), .5)
def noise(m, scale, stretch, lo, hi, bump=0):
    n = m.node_tree; L = n.links; b = n.nodes['Principled BSDF']; tc = n.nodes.new('ShaderNodeTexCoord'); mp = n.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
    t = n.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = 8; r = n.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].color = (*lo, 1); r.color_ramp.elements[1].color = (*hi, 1); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .7
    L.new(tc.outputs['Object'], mp.inputs[0]); L.new(mp.outputs[0], t.inputs['Vector']); L.new(t.outputs['Fac'] if 'Fac' in t.outputs else t.outputs[0], r.inputs[0]); L.new(r.outputs[0], b.inputs['Base Color'])
    if bump: u = n.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; L.new(t.outputs[0], u.inputs['Height']); L.new(u.outputs[0], b.inputs['Normal'])
noise(WOOD, 2.2, (.5, 9, 9), (.035, .014, .007), (.15, .068, .03), .05); noise(WALL, 1.3, (1, 1, 1), (.017, .07, .045), (.028, .105, .068), .06)
def link(o, m=None):
    sc.collection.objects.link(o)
    if m: o.data.materials.append(m)
    return o
def box(x, y, z, w, d, h, m, bevel=.01):
    me = bpy.data.meshes.new('b'); v = [(sx*w/2, sy*d/2, sz*h/2) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    me.from_pydata(v, [], [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]); o = link(bpy.data.objects.new('b', me), m); o.location = (x, y, z)
    if bevel: q = o.modifiers.new('v', 'BEVEL'); q.width = bevel; q.segments = 3
    return o
BASE = [(0,0),(.42,0),(.44,.04),(.43,.09),(.38,.12),(.36,.16),(.39,.19),(.37,.23),(.3,.26)]
PROF = {'p': BASE[:7]+[(.3,.23),(.2,.32),(.15,.5),(.13,.62),(.22,.65),(.22,.68),(.12,.71),(.17,.76),(.2,.84),(.19,.93),(.14,1.0),(.07,1.03),(0,1.04)],
        'k': BASE+[(.25,.48),(.16,1.15),(.3,1.22),(.3,1.26),(.17,1.3),(.2,1.38),(.3,1.62),(.285,1.67),(.12,1.72),(0,1.74)]}
def smooth(p, n=7):
    out = []; q = [p[0]]+p+[p[-1]]
    for i in range(1, len(q)-2):
        for k in range(n):
            t = k/n; c = []
            for j in (0, 1):
                m1 = (q[i+1][j]-q[i-1][j])*.32; m2 = (q[i+2][j]-q[i][j])*.32
                c.append((2*t**3-3*t*t+1)*q[i][j]+(t**3-2*t*t+t)*m1+(-2*t**3+3*t*t)*q[i+1][j]+(t**3-t*t)*m2)
            out.append((max(c[0], 0), c[1]))
    return out+[p[-1]]
MESH = {}
def piece(kind, x, y, s, m, z=0):
    if (kind, m.name) not in MESH:
        pr = smooth(PROF[kind]); N = 72; v = []; f = []
        for r, h in pr: v += [(r*math.cos(2*math.pi*i/N), r*math.sin(2*math.pi*i/N), h) for i in range(N)]
        for j in range(len(pr)-1): f += [(j*N+i, j*N+(i+1)%N, (j+1)*N+(i+1)%N, (j+1)*N+i) for i in range(N)]
        if kind == 'k':
            def add(w, d, h, cz):
                k = len(v); v.extend([(sx*w/2, sy*d/2, cz+sz*h/2) for sx in (-1,1) for sy in (-1,1) for sz in (-1,1)])
                f.extend([tuple(k+i for i in q) for q in ((0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3))])
            add(.085, .07, .34, 1.87); add(.24, .062, .085, 1.9)
        me = bpy.data.meshes.new(kind); me.from_pydata(v, [], f); me.validate(); me.materials.append(m)
        for i, pl in enumerate(me.polygons): pl.use_smooth = i < (len(pr)-1)*N
        MESH[kind, m.name] = me
    o = link(bpy.data.objects.new(kind, MESH[kind, m.name])); o.location = (x, y, z); o.scale = (s, s, s); o.rotation_euler.z = random.random()*.1; return o
# flat pieces on the demonstration board, from the site's own drawings
src = open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '../../src/puzzles/Art.jsx')).read()
def ball(x, y, r): return f'M{x-r} {y}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z'
def stem(n, top): return f'M-23 -13H23C21 -26 {n+2} -30 {n} {top}H{-n}C{-n-2} -30 -21 -26 -23 -13Z'
FOOT = re.search(r"FOOT = '([^']*)'", src)[1]; SH = {}
for name in ('pawn','rook','knight','bishop','queen','king'):
    row = re.search(rf"  {name}: \[(.*)\],", src)[1]; SH[name] = []
    for tok in re.finditer(r"FOOT|stem\(([^)]*)\)|ball\(([^)]*)\)|'([^']*)'", row):
        SH[name].append(FOOT if tok[0] == 'FOOT' else stem(*map(float, tok[1].split(','))) if tok[1] else ball(*map(float, tok[2].split(','))) if tok[2] else tok[3])
def polys(d):
    T = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d); i = 0; out = []; cur = []; x = y = 0; cmd = ''
    def num():
        nonlocal i; i += 1; return float(T[i-1])
    while i < len(T):
        if T[i].isalpha(): cmd = T[i]; i += 1
        if cmd == 'Z': out.append(cur); cur = []; continue
        if cmd == 'M': x, y = num(), num(); cur = [(x, y)]; cmd = 'L'; continue
        if cmd == 'L': x, y = num(), num(); cur.append((x, y))
        elif cmd == 'H': x = num(); cur.append((x, y))
        elif cmd == 'V': y = num(); cur.append((x, y))
        elif cmd in 'QC':
            P = [(x, y)]+[(num(), num()) for _ in range(2 if cmd == 'Q' else 3)]
            for k in range(1, 11):
                t = k/10; q = P
                while len(q) > 1: q = [((1-t)*q[j][0]+t*q[j+1][0], (1-t)*q[j][1]+t*q[j+1][1]) for j in range(len(q)-1)]
                cur.append(q[0])
            x, y = P[-1]
        elif cmd == 'a':
            r, _, _, _, _, dx, dy = [num() for _ in range(7)]; cx = x+dx/2; s0 = math.pi if dx > 0 else 0
            for k in range(1, 15): an = s0-math.pi*k/14; cur.append((cx+abs(dx)/2*math.cos(an), y-abs(dx)/2*math.sin(an)))
            x += dx
    return out
def flat(ps, m, loc, scale, depth, bev):
    cu = bpy.data.curves.new('f', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = depth; cu.bevel_depth = bev
    for p in ps:
        sp = cu.splines.new('POLY'); sp.points.add(len(p)-1); sp.use_cyclic_u = True
        for k, (px, py) in enumerate(p): sp.points[k].co = (px*scale, -py*scale, 0, 1)
    o = link(bpy.data.objects.new('f', cu), m); o.location = loc; o.rotation_euler.x = math.pi/2; return o
X = lambda x: x*FLIP
BX, BY, BZ, S = X(2.7), 5.7, 3.55, .6
box(0, 6.1, 5, 60, .3, 14, WALL, 0); box(0, -6, -.15, 60, 30, .3, WOOD, 0); box(0, 5.9, .2, 60, .1, .4, TRIM, .02); box(0, 5.92, 1.06, 60, .07, .07, TRIM, .02)
box(BX, BY+.06, BZ, 8*S+.5, .12, 8*S+.5, WOOD, .04); box(BX, BY-.01, BZ, 8*S+.1, .05, 8*S+.1, BRASS, .01)
for f in range(8):
    for r in range(8): box(BX+(f-3.5)*S, BY-.05, BZ+(r-3.5)*S, S, .04, S, CREAM if (f+r) % 2 else GREEN, 0)
sq = lambda f, r: (BX+('abcdefgh'.index(f)-3.5)*S, BZ+(r-4.5)*S)
FEN = 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R'; NM = dict(p='pawn', r='rook', n='knight', b='bishop', q='queen', k='king')
for ri, row in enumerate(FEN.split('/')):
    f = 0
    for ch in row:
        if ch.isdigit(): f += int(ch); continue
        cx, cz = sq('abcdefgh'[f], 8-ri); f += 1; k = .0049*(S/.6)
        if ch.isupper():
            for j, d in enumerate(SH[NM[ch.lower()]]): flat([polys(d)[0]], FLATB, (cx, BY-.085, cz-.235*S/.6), k, .008, .02)
        for j, d in enumerate(SH[NM[ch.lower()]]): flat(polys(d), FLATW if ch.isupper() else FLATB, (cx, BY-.11-.001*j, cz-.235*S/.6), k, .018, .006)
(x1, z1), (x2, z2) = sq('f', 3), sq('e', 5); dx, dz = x2-x1, z2-z1; L = math.hypot(dx, dz); ux, uz = dx/L, dz/L; w = .055
pt = lambda al, sd: (al*ux-sd*uz, -(al*uz+sd*ux))
flat([[pt(.2, w), pt(L-.34, w), pt(L-.34, .17), pt(L-.02, 0), pt(L-.34, -.17), pt(L-.34, -w), pt(.2, -w)]], ARROW, (x1, BY-.2, z1), 1, .012, .005)
# the coach and the class
if TIRED:
    k = piece('k', X(-.2), 2.5, 1.75, IVORY, z=.77); k.rotation_euler = (math.radians(90), 0, math.radians(68*FLIP)); k.location.x = X(1.4)
else: piece('k', X(6.15), 4.25, 2.0, IVORY)
if not TIRED:
    for row, (y, n, off) in enumerate([(2.0, 5, .1), (.45, 6, -.1), (-1.15, 6, .5)]):
        for i in range(n):
            x = .3+off+i*1.32+random.uniform(-.07, .07)
            m = BRASS if (row, i) == (1, 2) else EBONY if (row, i) in ((0, 3), (1, 5), (2, 0), (2, 3)) else IVORY
            piece('p', X(x), y+random.uniform(-.08, .08), 1.08, m)
def area(loc, to, size, power, color, spot=None):
    l = bpy.data.lights.new('l', 'SPOT' if spot else 'AREA'); l.energy = power; l.color = color
    if spot: l.spot_size = math.radians(spot); l.spot_blend = .6; l.shadow_soft_size = size
    else: l.size = size
    o = link(bpy.data.objects.new('l', l)); o.location = loc; o.rotation_euler = (Vector(to)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
K = .8 if TIRED else 1
area((X(4.2), .2, 10.5), (X(3.7), 5.6, 2.9), .6, 2700*K, (1, .8, .55), 50)          # the lamp on the board and the coach
area((X(-5), -3.5, 6.5), (X(3), .5, .6), 2.5, 430*K, (1, .74, .46))
area((X(3.5), 1, 9), (X(3.5), .3, 0), 3, 230*K, (1, .76, .5))                           # warm, across the class
area((X(11), -3, 5), (X(4), 2, 1), 4, 260, (.45, .75, .8))                              # cool edge from the far side
w_ = bpy.data.worlds.new('w'); sc.world = w_; w_.use_nodes = True; w_.node_tree.nodes['Background'].inputs[0].default_value = (.05, .11, .09, 1); w_.node_tree.nodes['Background'].inputs[1].default_value = .4
cam = bpy.data.cameras.new('c'); co = link(bpy.data.objects.new('c', cam)); sc.camera = co
if TALL: co.location = (X(3), -13.5, 4.7); aim = (X(3.85), 5, 2.1); cam.lens = 61
else: co.location = (X(-.2), -11.4, 4.5); aim = (X(.45), 5, 2.45); cam.lens = 36
co.rotation_euler = (Vector(aim)-co.location).to_track_quat('-Z', 'Y').to_euler(); cam.dof.use_dof = True; cam.dof.focus_distance = 16; cam.dof.aperture_fstop = .9
sc.render.engine = 'CYCLES'; c = sc.cycles; c.samples = SAMPLES; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = True; c.max_bounces = 6; c.caustics_reflective = c.caustics_refractive = False
sc.render.threads_mode = 'FIXED'; sc.render.threads = 9
sc.render.resolution_x, sc.render.resolution_y = W, H; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .25
sc.render.filepath = OUT; sc.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
