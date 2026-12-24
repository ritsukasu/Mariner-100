"""
Mariner 100 - procedural dive watch generator for Blender 4.x / 5.x

Run it from the Scripting tab, or headless:
    blender --background --python build_mariner100.py
    blender --background --python build_mariner100.py -- --out ../public/models/mariner-100.glb --blend watch.blend

1 Blender unit = 1 mm. The dial faces +Z and 12 o'clock is +Y. Everything, lettering
included, is real mesh, so nothing goes soft in a macro shot and no image files are needed.
The export is scaled by 0.1 (1 glTF unit = 10 mm).
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

TAU = math.tau
try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.dirname(bpy.data.filepath) or os.getcwd()
if not os.path.isdir(os.path.join(HERE, "fonts")) and bpy.data.filepath:
    HERE = os.path.dirname(bpy.data.filepath)

FONT_PATH = os.path.join(HERE, "fonts", "Syne-Bold.ttf")  # Blender's built-in font is used if missing
EXPORT_SCALE = 0.1
DATE_NUMERAL = "5"
DATE_MAGNIFY = 1.15      # the numeral as seen through the lens
BRACELET_ROWS = 10       # per side
BRACELET_CURL = 0.09     # radians per link in the studio pose

ASSEMBLIES = (
    "Crystal_Assembly", "Bezel_Assembly", "Hands_Assembly", "Dial_Assembly",
    "Movement_Assembly", "Case_Assembly", "Caseback_Assembly", "Bracelet_Assembly",
)


# ---------------------------------------------------------------- geometry kernel

class Geo:
    """Vertices, faces and one UV per vertex. Hard edges come from unshared vertices."""

    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def add(self, other):
        n = len(self.v)
        self.v += other.v
        self.uv += other.uv
        self.f += [tuple(i + n for i in face) for face in other.f]
        return self

    def map(self, fn):
        self.v = [tuple(fn(*p)) for p in self.v]
        return self

    def xf(self, matrix):
        self.v = [tuple(matrix @ Vector(p)) for p in self.v]
        return self

    def move(self, x=0, y=0, z=0):
        return self.map(lambda a, b, c: (a + x, b + y, c + z))

    def rot(self, angle, axis="Z"):
        return self.xf(Matrix.Rotation(angle, 4, axis))

    def flip(self):
        """Turn a part built facing +Z so that it faces the caseback."""
        return self.rot(math.pi, "Y")


def loft(points, segs=192, uv="wrap"):
    """Sweep (radius, z) points around Z. A radius may be a function of the angle.
    One call is one smooth surface, so separate calls meet in a crisp edge."""
    g = Geo()
    n, along, prev = len(points), 0.0, None
    for r, z in points:
        r0 = r(0) if callable(r) else r
        if prev:
            along += math.hypot(r0 - prev[0], z - prev[1])
        prev = (r0, z)
        for i in range(segs):
            t = TAU * i / segs
            rad = r(t) if callable(r) else r
            x, y = rad * math.cos(t), rad * math.sin(t)
            g.v.append((x, y, z))
            g.uv.append((x / 10, y / 10) if uv == "planar" else (t * 4, along / 10))
    for j in range(n - 1):
        for i in range(segs):
            k = (i + 1) % segs
            g.f.append((j * segs + i, j * segs + k, (j + 1) * segs + k, (j + 1) * segs + i))
    return g


def inset(poly, d):
    out, n = [], len(poly)
    for i in range(n):
        (ax, ay), (bx, by), (cx, cy) = poly[i - 1], poly[i], poly[(i + 1) % n]
        n1 = Vector((ay - by, bx - ax)).normalized()
        n2 = Vector((by - cy, cx - bx)).normalized()
        m = n1 + n2
        s = d * 2 / max(m.length_squared, 1.0)
        out.append((bx + m.x * s, by + m.y * s))
    return out


def cap(loops, z, up=True):
    g = Geo()
    flat = [p for loop in loops for p in loop]
    g.v = [(x, y, z) for x, y in flat]
    g.uv = [(x / 10, y / 10) for x, y in flat]
    for a, b, c in tessellate_polygon([[Vector((x, y, 0)) for x, y in loop] for loop in loops]):
        (ax, ay), (bx, by), (cx, cy) = flat[a], flat[b], flat[c]
        ccw = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0
        g.f.append((a, b, c) if ccw == up else (a, c, b))
    return g


def wall(lower, z0, upper, z1, smooth=True):
    """Side skin between two loops with the same number of points."""
    g, n = Geo(), len(lower)
    if smooth:
        for loop, z in ((lower, z0), (upper, z1)):
            for i, (x, y) in enumerate(loop):
                g.v.append((x, y, z))
                g.uv.append((i / n * 4, z / 10))
        g.f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    else:
        for i in range(n):
            k, b = (i + 1) % n, len(g.v)
            g.v += [(*lower[i], z0), (*lower[k], z0), (*upper[k], z1), (*upper[i], z1)]
            g.uv += [(0, z0 / 10), (.4, z0 / 10), (.4, z1 / 10), (0, z1 / 10)]
            g.f.append((b, b + 1, b + 2, b + 3))
    return g


def prism(outline, z0, z1, bevel=0.0, holes=(), smooth=True, both=False, edges=None):
    """Extrude a counter-clockwise outline, with chamfered edges and holes.
    Pass a Geo as `edges` to collect the chamfers separately, so they can be polished."""
    g = Geo()
    rim = g if edges is None else edges
    inner = inset(outline, bevel) if bevel else outline
    low = z0 + bevel if both else z0
    g.add(wall(outline, low, outline, z1 - bevel, smooth))
    if bevel:
        rim.add(wall(outline, z1 - bevel, inner, z1, smooth))
        if both:
            rim.add(wall(inner, z0, outline, low, smooth))
    g.add(cap([inner, *holes], z1))
    g.add(cap([inner if both else outline, *holes], z0, up=False))
    for hole in holes:
        back = list(reversed(hole))
        g.add(wall(back, z0, back, z1, smooth))
    return g


def circle(r, segs=48, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(TAU * i / segs), cy + r * math.sin(TAU * i / segs)) for i in range(segs)]


def round_rect(w, h, r, segs=6):
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (r - w / 2, h / 2 - r, 1), (r - w / 2, r - h / 2, 2), (w / 2 - r, r - h / 2, 3)):
        for i in range(segs + 1):
            a = (a0 + i / segs) * math.pi / 2
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def soften(poly, times=3):
    """Chaikin corner cutting: turns a few control points into a sculpted outline."""
    for _ in range(times):
        out = []
        for i, (ax, ay) in enumerate(poly):
            bx, by = poly[(i + 1) % len(poly)]
            out += [(ax * .75 + bx * .25, ay * .75 + by * .25), (ax * .25 + bx * .75, ay * .25 + by * .75)]
        poly = out
    return poly


def gear(teeth, r, depth=0.55):
    out = []
    for i in range(teeth):
        for f, rad in ((0, r - depth), (.28, r - depth), (.42, r), (.62, r), (.78, r - depth)):
            a = TAU * (i + f) / teeth
            out.append((rad * math.cos(a), rad * math.sin(a)))
    return out


def polar_grid(r0, r1, d0, d1, z, inset_by=0.0, segs=64, rings=4, radial=False):
    """Flat annular sector meshed along radius and angle, so brushed UVs stay true.
    Angles are in degrees. `radial` runs the brushing outwards instead of round."""
    g = Geo()
    for j in range(rings + 1):
        r = r0 + inset_by + (r1 - r0 - 2 * inset_by) * j / rings
        trim = math.asin(min(inset_by / r, 1))
        a0, a1 = math.radians(d0) + trim, math.radians(d1) - trim
        for i in range(segs + 1):
            t = a0 + (a1 - a0) * i / segs
            g.v.append((r * math.cos(t), r * math.sin(t), z))
            g.uv.append((r / 10, t * 3) if radial else (t * 4, r / 10))
    n = segs + 1
    for j in range(rings):
        for i in range(segs):
            k = j * n + i
            g.f.append((k, k + n, k + n + 1, k + 1))
    return g


def ribbon(path, width, segs=10):
    """Closed, round-ended outline that follows a path: used for finger bridges and levers."""
    h, left, right = width / 2, [], []
    n = len(path)
    dirs = []
    for i in range(n):
        a, b = path[max(i - 1, 0)], path[min(i + 1, n - 1)]
        dirs.append(math.atan2(b[1] - a[1], b[0] - a[0]))
    for (x, y), d in zip(path, dirs):
        right.append((x + h * math.sin(d), y - h * math.cos(d)))
        left.append((x - h * math.sin(d), y + h * math.cos(d)))
    end = lambda p, d: [(p[0] + h * math.cos(d + math.pi * (i / segs - .5)), p[1] + h * math.sin(d + math.pi * (i / segs - .5))) for i in range(1, segs)]
    return right + end(path[-1], dirs[-1]) + left[::-1] + end(path[0], dirs[0] + math.pi)


def spline(points, steps=8):
    """Catmull-Rom curve through the given points."""
    p = [points[0], *points, points[-1]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(steps):
            t = k / steps
            out.append(tuple(.5 * (2 * p[i][c] + (p[i + 1][c] - p[i - 1][c]) * t + (2 * p[i - 1][c] - 5 * p[i][c] + 4 * p[i + 1][c] - p[i + 2][c]) * t * t
                                   + (3 * p[i][c] - p[i - 1][c] - 3 * p[i + 1][c] + p[i + 2][c]) * t ** 3) for c in (0, 1)))
    return out + [tuple(points[-1])]


def ccw(poly):
    area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, poly[1:] + poly[:1]))
    return poly if area > 0 else poly[::-1]


def lume_pad(outline, z0, z1, bevel=.04, soft=.3):
    """Lume filling. U runs from 0 at the rim to 1 inside, and the web shader dims the glow by it."""
    top = inset(outline, bevel)
    core = inset(outline, bevel + soft)
    g = Geo().add(wall(outline, z0, outline, z1 - bevel, False)).add(wall(outline, z1 - bevel, top, z1, False))
    g.uv = [(0, 0)] * len(g.v)
    band = wall(top, z1, core, z1)
    band.uv = [(0, 0)] * len(top) + [(1, 0)] * len(core)
    inner = cap([core], z1)
    inner.uv = [(1, 0)] * len(inner.v)
    return g.add(band).add(inner)


def sector(r0, r1, a0, a1, z):
    """Flat print between two radii and two clock angles, laid on a surface z(r)."""
    g, n = Geo(), max(1, int(abs(a1 - a0) / 0.03))
    for i in range(n + 1):
        a = math.pi / 2 - (a0 + (a1 - a0) * i / n)
        for r in (r0, r1):
            g.v.append((r * math.cos(a), r * math.sin(a), z(r)))
            g.uv.append((r / 10, a))
    g.f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)]
    return g


def radial_bar(r0, r1, width, minute, z):
    """Constant-width tick at a minute position."""
    g, h = Geo(), width / 2
    g.v = [(-h, r0, z(r0)), (h, r0, z(r0)), (h, r1, z(r1)), (-h, r1, z(r1))]
    g.uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    g.f = [(0, 1, 2, 3)]
    return g.rot(-TAU * minute / 60)


def stroke(points, width, z):
    g, h, n = Geo(), width / 2, len(points)
    for i, (x, y) in enumerate(points):
        a, b = points[max(i - 1, 0)], points[min(i + 1, n - 1)]
        d = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        g.v += [(x + d.y * h, y - d.x * h, z), (x - d.y * h, y + d.x * h, z)]
        g.uv += [(0, 0), (0, 1)]
    g.f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n - 1)]
    return g


_font = None


def text(body, size, z=0.0, spacing=1.0):
    """Lettering as flat mesh, centred on its own bounding box."""
    global _font
    if _font is None and os.path.exists(FONT_PATH):
        _font = bpy.data.fonts.load(FONT_PATH)
    curve = bpy.data.curves.new("txt", "FONT")
    curve.body, curve.size, curve.space_character, curve.resolution_u = body, size, spacing, 5
    if _font:
        curve.font = _font
    ob = bpy.data.objects.new("txt", curve)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    mesh = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    g = Geo()
    g.v = [tuple(v.co) for v in mesh.vertices]
    for p in mesh.polygons:
        idx = tuple(p.vertices)
        g.f.append(idx if p.normal.z > 0 else tuple(reversed(idx)))
    g.uv = [(0, 0)] * len(g.v)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(curve)
    xs, ys = [p[0] for p in g.v], [p[1] for p in g.v]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    return g.map(lambda x, y, _: (x - cx, y - cy, z))


def bend(g, r, clock, surface, upright=True):
    """Wrap centred lettering around radius r at a clock angle, onto a surface z(r)."""
    a0 = math.pi / 2 - clock

    def fn(x, y, _):
        rad = r + y if upright else r - y
        a = a0 - x / r if upright else a0 + x / r
        return rad * math.cos(a), rad * math.sin(a), surface(rad)
    return g.map(fn)


# ---------------------------------------------------------------- scene helpers

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    units = bpy.context.scene.unit_settings
    units.system, units.scale_length, units.length_unit = "METRIC", 0.001, "MILLIMETERS"


def make_material(name, base, metallic=0.0, rough=0.5, **extra):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgb = [int(base[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb]

    def put(socket, value):
        if socket in node.inputs:
            node.inputs[socket].default_value = value
    put("Base Color", (*linear, 1))
    put("Metallic", metallic)
    put("Roughness", rough)
    for socket, value in extra.items():
        put(socket.replace("_", " "), value)
    mat.diffuse_color = (*linear, 1)
    return mat


def make_materials():
    m = make_material
    m("Steel_Brushed", "#C9CDD1", 1.0, .28, Anisotropic=.6)
    m("Steel_Polished", "#DDE0E3", 1.0, .06)
    m("Bezel_Insert", "#046A4D", .85, .18, Coat_Weight=.6, Coat_Roughness=.08)
    m("Dial_Obsidian", "#0B0D0E", .08, .42)
    m("Lume_SuperLumiNova", "#DCEBE0", 0, .55, Emission_Color=(.168, .913, .392, 1), Emission_Strength=0.02)
    m("Crystal_Mineral", "#FFFFFF", 0, .015, Transmission_Weight=1.0, IOR=1.52)
    m("Date_Lens", "#FFFFFF", 0, .01, Transmission_Weight=1.0, IOR=1.5)
    m("Date_Wheel", "#F3F1EA", 0, .75)
    m("Steel_Dark", "#5B6168", 1.0, .24)
    m("Print_White", "#E9EDEE", 0, .5)
    m("Print_Black", "#0A0B0C", 0, .6)
    m("Accent_Crimson", "#D9232E", .1, .35)
    m("Engraving", "#24282C", .6, .6)
    m("Rubber", "#0E1012", 0, .7)
    m("Movement_Nickel", "#B9B4A8", 1.0, .34)
    m("Movement_Brass", "#C99A4B", 1.0, .26)
    m("Movement_Geneva", "#C4BFB3", 1.0, .3)
    m("Movement_Perlage", "#B8B6AE", 1.0, .32)
    m("Steel_Radial", "#B4B9BE", 1.0, .3, Anisotropic=.9)
    m("Rotor_Steel", "#BFC3C6", 1.0, .3, Anisotropic=.7)
    m("Screw_Blued", "#1B3F9A", 1.0, .14)
    m("Jewel_Ruby", "#C81047", 0, .06, Transmission_Weight=.4)
    m("Sapphire_Back", "#FFFFFF", 0, .01, Transmission_Weight=1.0, IOR=1.77)


class Watch:
    """Collects geometry per node and material, then writes one mesh object for each pair."""

    def __init__(self):
        self.root = bpy.data.objects.new("Watch_Root", None)
        bpy.context.scene.collection.objects.link(self.root)
        self.nodes, self.parts = {}, {}
        for name in ASSEMBLIES:
            self.node(name, self.root)

    def node(self, name, parent, loc=(0, 0, 0), matrix=None):
        ob = bpy.data.objects.new(name, None)
        ob.empty_display_size = 4
        ob.parent = self.nodes.get(parent, parent) if isinstance(parent, str) else parent
        ob.matrix_basis = matrix if matrix else Matrix.Translation(loc)
        bpy.context.scene.collection.objects.link(ob)
        self.nodes[name] = ob
        return name

    def add(self, node, material, geo):
        self.parts.setdefault((node, material), Geo()).add(geo)

    def mesh(self, node, material, geo):
        me = bpy.data.meshes.new(f"{node}__{material}")
        me.from_pydata(geo.v, [], geo.f)
        layer = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            us = [geo.uv[i][0] for i in poly.vertices]
            seam = max(us) - min(us) > 12  # last strip of a loft: carry on past 360 degrees
            for li, vi in zip(poly.loop_indices, poly.vertices):
                u, v = geo.uv[vi]
                layer.data[li].uv = (u + 4 * TAU if seam and u < 12 else u, v)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.materials.append(bpy.data.materials[material])
        me.validate()
        return me

    def link_mesh(self, name, me, parent):
        ob = bpy.data.objects.new(name, me)
        ob.parent = self.nodes[parent]
        bpy.context.scene.collection.objects.link(ob)

    def finish(self):
        for (node, material), geo in self.parts.items():
            self.link_mesh(f"{node}__{material}", self.mesh(node, material, geo), node)


# ---------------------------------------------------------------- the watch

CROWN_ANGLE = 0.0   # crown sits at 3 o'clock


CASE_R = 21.9


def build_crystal(w):
    a, m = "Crystal_Assembly", "Crystal_Mineral"
    w.add(a, m, loft([(0, 3.1), (16.5, 3.1)], 128, "planar"))
    w.add(a, m, loft([(16.5, 3.1), (16.5, 4.5)], 128))
    w.add(a, m, loft([(16.5, 4.5), (16.1, 4.9)], 128))
    w.add(a, m, loft([(16.1, 4.9), (0, 4.9)], 128, "planar"))


def bezel_edge(t):
    """Coin edge: 120 teeth, one for every click."""
    return 21.4 - .4 * (.5 + .5 * math.cos(120 * t)) ** .7


def build_bezel(w):
    a, n = "Bezel_Assembly", 1440
    pol, bru = "Steel_Polished", "Steel_Brushed"
    e = bezel_edge
    w.add(a, bru, loft([(16.6, 2.2), (lambda t: e(t) - .7, 2.2)], n))
    w.add(a, pol, loft([(lambda t: e(t) - .7, 2.2), (e, 2.8)], n))
    w.add(a, bru, loft([(e, 2.8), (e, 4.0)], n))
    w.add(a, pol, loft([(e, 4.0), (20.35, 4.9)], n))
    w.add(a, pol, loft([(20.35, 4.9), (19.95, 4.9)], 256))
    w.add(a, pol, loft([(19.95, 4.9), (19.95, 4.5)], 256))
    w.add(a, pol, loft([(17.05, 4.9), (16.95, 5.02), (16.7, 5.02), (16.6, 4.9), (16.6, 2.2)], 256))
    w.add(a, "Bezel_Insert", loft([(19.95, 4.6), (17.05, 4.95)], 256))

    top = lambda lift: (lambda r: 4.95 - (r - 17.05) * .1207 + lift)
    ink, knock, white = top(.02), top(.04), "Print_White"
    minute = TAU / 60
    for m in range(2, 15):
        if m % 5:
            w.add(a, white, radial_bar(18.5, 19.5, .2, m, ink))
    for m in range(5, 60, 5):
        if m % 15 == 0:
            w.add(a, white, bend(text(str(m), 2.35), 18.5, m * minute, ink))
        else:
            w.add(a, white, radial_bar(17.55, 19.5, .62, m, ink))
    # zero: a luminous triangle pointing at the dial, in a chamfered steel frame
    tri = lambda k: [(0, 17.32 - .45 * k), (1.62 + .52 * k, 19.62 + .22 * k), (-1.62 - .52 * k, 19.62 + .22 * k)]
    lower = lambda g: g.map(lambda x, y, z: (x, y, z - (y - 18.5) * .1207))   # lie on the sloped insert
    w.add(a, "Steel_Polished", lower(prism(tri(0), 4.6, 4.93, .1, [tri(-.62)], smooth=False)))
    w.add(a, "Lume_SuperLumiNova", lower(lume_pad(tri(-.64), 4.6, 4.89, .04, .3)))


def build_dial(w):
    a, pol, lume = "Dial_Assembly", "Steel_Polished", "Lume_SuperLumiNova"
    w.add(a, "Dial_Obsidian", loft([(15.55, .85), (0, .85)], 144))
    w.add(a, "Movement_Nickel", loft([(0, .35), (15.55, .35)], 96))
    w.add(a, "Movement_Nickel", loft([(15.55, .35), (15.55, .85)], 96))
    w.add(a, "Dial_Obsidian", loft([(16.45, 3.0), (15.5, .85)], 192))
    w.add(a, "Dial_Obsidian", loft([(15.5, .35), (16.45, 3.0)], 192))
    slope = lambda r: .85 + (r - 15.5) * 2.263 + .03
    for m in range(60):
        five = m % 5 == 0
        w.add(a, "Print_White", radial_bar(15.62 if five else 15.85, 16.35, .34 if five else .14, m, slope))

    def marker(outline, hour=0):
        turn = -TAU * hour / 12
        w.add(a, pol, prism(outline, .7, 1.4, .14, smooth=False).rot(turn))
        w.add(a, lume, lume_pad(inset(outline, .26), 1.25, 1.46).rot(turn))

    wedge = lambda w0, w1, y0, y1: [(-w0, y0), (w0, y0), (w1, y1), (-w1, y1)]
    for h in (1, 2, 4, 5, 7, 8, 10, 11):
        marker(wedge(.72, 1.2, 10.9, 14.5), h)
    for h in (6, 9):
        marker(wedge(1.0, 1.0, 9.6, 14.5), h)
    marker([(0, 8.7), (2.6, 14.4), (-2.6, 14.4)])

    # date window at 3 o'clock: matte wheel, dark steel collar, bevelled lens.
    # The lens tops out at z 1.60 and the minute hand passes at 2.07, so nothing touches.
    x = 12.0
    place = lambda poly: [(px + x, py) for px, py in poly]
    edge = Geo()
    w.add(a, "Steel_Dark", prism(place(round_rect(4.7, 3.7, .78, 8)), .7, 1.46, .2, [place(round_rect(3.9, 2.9, .5, 8))], edges=edge))
    w.add(a, pol, edge)
    w.add(a, "Date_Wheel", cap([place(round_rect(4.1, 3.1, .5, 8))], .93))
    w.node("Date_Numeral", a, (x, 0, .96))
    w.add("Date_Numeral", "Print_Black", text(DATE_NUMERAL, 2.3 * DATE_MAGNIFY))
    pane = round_rect(3.86, 2.86, .48, 8)
    lens = "Date_Lens"
    w.add(a, lens, cap([place(pane)], 1.2, up=False))
    w.add(a, lens, wall(place(pane), 1.2, place(pane), 1.36))
    w.add(a, lens, wall(place(pane), 1.36, place(inset(pane, .16)), 1.48, False))
    shoulder = inset(pane, .16)
    dome = [([(px * (1 - .2 * i), py * (1 - .2 * i)) for px, py in shoulder], 1.48 + .12 * (1 - (1 - i / 4) ** 2)) for i in range(5)]
    for (low, z0), (high, z1) in zip(dome, dome[1:]):
        w.add(a, lens, wall(place(low), z0, place(high), z1))
    w.add(a, lens, cap([place(dome[-1][0])], dome[-1][1]))

    w.add(a, "Print_White", text("MARINER", 1.6, .88, 1.22).move(0, 5.6))
    w.add(a, "Print_White", text("WR 200M", 1.0, .88, 1.1).move(0, -6.6))


def build_hands(w):
    a, bru, pol, lume = "Hands_Assembly", "Steel_Brushed", "Steel_Polished", "Lume_SuperLumiNova"

    def obelisk(name, z, half, shoulder, neck, tip):
        """Straight-sided hand with a ground point and a sunk lume channel."""
        w.node(name, a, (0, 0, z))
        right = [(.5, -2.6), (.58, shoulder - .7), (half, shoulder), (half, neck), (0, tip)]
        outline = right + [(-x, y) for x, y in reversed(right[:-1])]
        k = half - .34
        fill = [(k, shoulder + .5), (k, neck - .1), (0, tip - .85), (-k, neck - .1), (-k, shoulder + .5)]
        w.add(name, bru, prism(outline, 0, .36, .1, smooth=False))
        w.add(name, lume, lume_pad(fill, .3, .41, .03, .26))
        w.add(name, pol, prism(circle(1.35), -.05, .42, .1))
    obelisk("Hand_Hour", 1.62, 1.6, 3.4, 7.4, 9.6)
    obelisk("Hand_Minute", 2.12, 1.2, 3.9, 12.5, 14.5)

    s = w.node("Hand_Second", a, (0, 0, 2.62))
    w.add(s, bru, prism([(.17, -3.2), (.11, 11.6), (-.11, 11.6), (-.17, -3.2)], 0, .16, smooth=False))
    w.add(s, "Accent_Crimson", prism([(.11, 11.6), (.08, 14.9), (-.08, 14.9), (-.11, 11.6)], 0, .16, smooth=False))
    tail = lambda h, y0, y1: [(-h, y0), (h, y0), (h, y1), (-h, y1)]
    w.add(s, bru, prism(tail(.55, -6.2, -3.0), 0, .18, .04, smooth=False))
    w.add(s, lume, lume_pad(tail(.3, -5.9, -3.3), .1, .21, .02, .12))
    w.add(s, pol, loft([(.85, -.05), (.85, .22)], 40))
    w.add(s, pol, loft([(.85, .22), (.6, .34), (0, .38)], 40))


def build_movement(w):
    a = "Movement_Assembly"
    nickel, brass, pol = "Movement_Nickel", "Movement_Brass", "Steel_Polished"
    w.add(a, nickel, loft([(15.2, -1.0), (15.2, -.25), (15.05, -.1)], 160))
    w.add(a, nickel, loft([(15.05, -.1), (0, -.1)], 160))
    w.add(a, "Movement_Perlage", loft([(0, -1.0), (15.2, -1.0)], 160, "planar"))
    # date wheel, dial side
    w.add(a, "Print_White", prism(circle(14.2, 124), -.1, .12, holes=[circle(9.6, 96)]))
    for day in range(1, 32):
        clock = math.pi + TAU * (day - 1) / 31
        w.add(a, "Print_Black", bend(text(str(day), 1.35), 11.9, clock, lambda r: .14, upright=False))
    w.add(a, brass, prism(gear(62, 8.6), -.1, .1, holes=[circle(1.6, 24, 4.6 * math.cos(TAU * i / 6), 4.6 * math.sin(TAU * i / 6)) for i in range(6)], smooth=False))
    w.add(a, pol, loft([(1.1, 0), (1.1, 1.3), (.9, 1.5), (0, 1.5)], 32))

    # The rest is laid out as seen through the display back (X right, Y up), then flipped.
    def back(mat, geo):
        w.add(a, mat, geo.flip())

    def turning(name, x, y, z, angle=0.0):
        return w.node(name, a, matrix=Matrix.Rotation(math.pi, 4, "Y") @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(angle, 4, "Z"))

    def jewel(x, y, z, r=.72):
        back(brass, prism(circle(r, 32, x, y), z - .05, z + .1, .06, [circle(r * .62, 24, x, y)]))
        back("Jewel_Ruby", loft([(r * .62, z - .05), (r * .62, z + .07), (r * .34, z + .02), (0, z)], 24).move(x, y))

    def screw(x, y, z, r=.6, mat="Screw_Blued"):
        back(pol, loft([(r + .16, z + .01), (r + .02, z - .1)], 32).move(x, y))   # countersink
        back(mat, Geo().add(loft([(r, z - .2), (r, z + .1), (r - .1, z + .19)], 32)).add(loft([(r - .1, z + .19), (0, z + .19)], 32)).move(x, y))
        back("Engraving", prism(round_rect(r * 1.7, .16, .05, 2), z + .19, z + .2).rot(x * 1.7 + y).move(x, y))

    arc = lambda r, d0, d1, n=14, cx=0.0, cy=0.0: [(cx + r * math.cos(math.radians(d0 + (d1 - d0) * i / n)), cy + r * math.sin(math.radians(d0 + (d1 - d0) * i / n))) for i in range(n + 1)]
    window = lambda cx, cy, r0, r1, d0, d1: arc(r1, d0, d1, 14, cx, cy) + arc(r0, d1, d0, 8, cx, cy)
    striped = "Movement_Geneva"

    def bridge(outline, z0, z1, holes=(), bevel=.14, mat=striped):
        edge = Geo()
        back(mat, prism(ccw(outline), z0, z1, bevel, holes=holes, edges=edge))
        back(pol, edge)
        for hole in holes:     # polished bevel round every cut-out
            back(pol, wall(hole, z1 + .004, inset(hole, -.16), z1 + .004))

    # layer 1.5: going train, tucked under the bridges. Phased so that teeth meet gaps.
    module, phase, prev = .16, 0.0, None
    train = ((4.6, 1.6, 44), (5.66, 7.59, 32), (1.09, 8.4, 26), (-.47, 5.06, 20))
    for i, (x, y, teeth) in enumerate(train):
        if prev:
            px, py, pn = prev
            toward = math.atan2(y - py, x - px)
            mate = pn * (toward - phase) / TAU - .52
            phase = toward + math.pi - TAU * (.02 - mate) / teeth
        prev = (x, y, teeth)
        pitch = teeth * module / 2
        name = turning(f"Gear_{i + 1}", x, y, 1.05)
        hub, rim = pitch * .36, pitch * .76
        holes = [window(0, 0, hub, rim, 360 * (k + .1) / 5, 360 * (k + .9) / 5) for k in range(5)]
        w.add(name, brass, prism(gear(teeth, pitch + .14, .32), 0, .24, holes=holes, smooth=False).rot(phase))
        w.add(name, brass, prism(gear(9, .75, .22), .24, .36, smooth=False))
    barrel = Geo().add(prism(gear(56, 4.2, .32), 1.05, 1.32, smooth=False)).add(loft([(3.3, 1.32), (3.2, 1.38), (0, 1.38)], 64))
    back(brass, barrel.move(-6.4, -2.6))

    # escapement, sitting in the balance well
    esc = turning("Escape_Wheel", -1.6, 3.3, 1.42)
    club = [(r * math.cos(TAU * (i + f) / 15), r * math.sin(TAU * (i + f) / 15)) for i in range(15) for f, r in ((0, 1.28), (.5, 1.28), (.82, 1.8), (1.0, 1.72))]
    w.add(esc, pol, prism(club, 0, .16, holes=[circle(.3, 16, .78 * math.cos(TAU * k / 4), .78 * math.sin(TAU * k / 4)) for k in range(4)], smooth=False))
    fork = turning("Pallet_Fork", -3.3, 5.0, 1.46, math.radians(-135))
    w.add(fork, pol, prism(ribbon(spline([(-1.15, .75), (-.7, 1.0), (0, .55), (.7, 1.0), (1.15, .75)], 5), .34), 0, .14))
    w.add(fork, pol, prism(ribbon([(0, .7), (0, -1.5)], .3), .01, .15))
    for sx in (-1, 1):
        w.add(fork, "Jewel_Ruby", prism(round_rect(.26, .5, .05, 2), -.02, .18).move(sx * 1.15, .98))

    # balance at 11 o'clock
    bx, by = -4.6, 6.2
    bal = turning("Balance", bx, by, 2.42)
    w.add(bal, brass, prism(circle(3.45, 96), 0, .36, .07, [circle(2.92, 72)]))
    for k in range(3):
        w.add(bal, brass, prism(round_rect(3.1, .42, .1, 2), .08, .28, .04).move(1.5).rot(TAU * k / 3))
    for k in range(14):
        t = TAU * (k + .5) / 14
        w.add(bal, brass, loft([(.2, 0), (.2, .3), (.12, .36), (0, .36)], 14).rot(math.pi / 2, "Y").move(3.42, 0, .18).rot(t))
    w.add(bal, pol, loft([(.4, -1.0), (.4, .4), (0, .42)], 20))
    spring = w.node("Hairspring", "Balance")
    coil = [((.5 + 2.1 * i / 320) * math.cos(TAU * 8 * i / 320), (.5 + 2.1 * i / 320) * math.sin(TAU * 8 * i / 320)) for i in range(321)]
    w.add(spring, "Screw_Blued", stroke(coil, .08, -.14))

    # layer 2: a three-quarter plate with a well for the balance
    plate = arc(14.6, 165, 452, 72) + arc(4.15, 60, -165, 36, bx, by)
    bridge(plate, 1.45, 1.95)
    # layer 3: stepped bridges
    bridge(ribbon(spline([(13.4, 6.2), (9.5, 7.2), (5.66, 7.59), (1.09, 8.4), (.6, 12.8)], 8), 1.9), 1.95, 2.35)
    bridge(soften(arc(13.9, 197, 343, 20) + [(9.6, -1.5), (5.2, -1.7), (2.6, 1.2), (.4, 4.3), (-2.0, 4.5), (-3.0, 2.2), (-5.0, -.3), (-9.6, -1.4)], 2), 1.95, 2.4)
    # winding wheels
    for x, y, teeth in ((-6.6, -4.4, 40), (-1.84, -5.9, 22)):
        r = teeth * module / 2
        back(pol, prism(gear(teeth, r + .14, .32), 2.42, 2.66, .05, smooth=False).rot(.1).move(x, y))
        screw(x, y, 2.66, .7)
    for x, y in ((3.4, -4.4), (6.6, -4.0)):
        back(brass, prism(gear(24, 1.62, .28), 2.42, 2.62, holes=[circle(.34, 16, x0, y0) for x0, y0 in arc(.95, 0, 288, 4)], smooth=False).move(x, y))
        jewel(x, y, 2.62, .5)
    # curved balance cock with its shock-protected jewel
    back(nickel, prism(circle(1.7, 40, -11.2, 8.6), 1.0, 2.95))
    bridge(ribbon(spline([(-11.9, 8.0), (-9.6, 9.2), (-6.9, 8.6), (bx, by)], 8), 1.75), 2.93, 3.13, bevel=.08)
    jewel(bx, by, 3.12, .86)
    back(pol, prism(ribbon(spline([(bx - .62, by - .1), (bx, by + .2), (bx + .62, by - .1)], 5), .13), 3.2, 3.24))

    for x, y, z in ((4.6, 1.6, 1.95), (5.66, 7.59, 2.35), (1.09, 8.4, 2.35), (-1.45, 3.35, 2.4), (10.7, -.1, 1.95), (-10.6, .3, 1.95), (9.6, -4.9, 2.4), (3.6, -8.4, 2.4), (-2.4, 1.0, 2.4)):
        jewel(x, y, z)
    for x, y, z in ((8.7, 7.3, 2.35), (.75, 10.9, 2.35), (10.6, 3.2, 1.95), (3.3, 11.2, 1.95), (-9.6, 2.7, 1.95), (7.9, -2.6, 2.4), (-8.3, 9.1, 3.12)):
        screw(x, y, z)
    for x, y, z in ((8.7, 1.3, 1.95), (-11.2, -1.3, 1.95), (1.7, 3.0, 2.4), (-4.2, -1.5, 2.4), (.6, -9.6, 2.4), (11.0, -3.6, 2.4)):
        screw(x, y, z, .42, pol)

    # layer 4: solid rotor with a heavy rim; the weight hangs towards 6 o'clock
    rotor = w.node("Rotor", a, matrix=Matrix.Rotation(math.pi, 4, "Y") @ Matrix.Translation((0, 0, 3.28)))
    steel = "Rotor_Steel"

    def rotor_plate(r0, r1, d0, d1, z0, z1, bevel):
        outline = arc(r1, d0, d1, 72) + arc(r0, d1, d0, 48)
        top = inset(outline, bevel)
        w.add(rotor, steel, wall(outline, z0, outline, z1 - bevel, False))
        w.add(rotor, pol, wall(outline, z1 - bevel, top, z1, False))
        w.add(rotor, steel, polar_grid(r0, r1, d0, d1, z1, bevel, 96, 6, radial=True))
        w.add(rotor, nickel, cap([outline], z0, up=False))
    rotor_plate(3.0, 13.6, 181, 359, 0, .24, .08)
    rotor_plate(9.7, 13.6, 181.5, 358.5, .24, .56, .16)
    rotor_plate(4.2, 8.9, 187, 353, .24, .36, .1)
    w.add(rotor, steel, prism(circle(3.3, 64), 0, .245, .05))
    w.add(rotor, "Engraving", bend(text("24 JEWELS", .8, spacing=1.14), 10.72, math.pi, lambda r: .57, upright=False))
    # ball-bearing hub
    w.add(rotor, "Engraving", loft([(2.3, .27), (0, .27)], 48))
    w.add(rotor, pol, prism(circle(2.75, 64), .24, .52, .1, [circle(2.12, 56)]))
    w.add(rotor, pol, prism(circle(1.42, 48), .24, .5, .08))
    for k in range(12):
        t = TAU * k / 12
        w.add(rotor, pol, loft([(.29, .3), (.25, .42), (.14, .5), (0, .53)], 14).move(1.77 * math.cos(t), 1.77 * math.sin(t)))
    w.add(rotor, "Screw_Blued", loft([(1.0, .5), (1.0, .58), (.88, .66)], 32).add(loft([(.88, .66), (0, .66)], 32)))
    w.add(rotor, "Engraving", prism(round_rect(1.62, .22, .06, 2), .66, .67))
    w.add(a, pol, loft([(.7, 1.0), (.7, 3.3)], 24).flip())
    stem = loft([(.5, 9.0), (.5, 17.0)], 20).rot(math.pi / 2, "Y").rot(CROWN_ANGLE)
    w.add(a, pol, stem.move(0, 0, -.5))


def build_case(w):
    a, pol, bru = "Case_Assembly", "Steel_Polished", "Steel_Brushed"
    c = CASE_R
    w.add(a, bru, loft([(16.6, -4.2), (c - 1.4, -4.2)], 256))
    w.add(a, pol, loft([(c - 1.4, -4.2), (c, -3.0)], 256))
    w.add(a, bru, loft([(c, -3.0), (c, .9)], 256))
    w.add(a, pol, loft([(c, .9), (c - .9, 2.1)], 256))
    w.add(a, bru, loft([(c - .9, 2.1), (16.6, 2.1)], 256))
    w.add(a, pol, loft([(16.6, 2.1), (16.6, -4.2)], 192))
    w.add(a, nick := "Movement_Nickel", loft([(16.6, -1.2), (15.4, -1.2)], 192))
    w.add(a, nick, loft([(15.4, -1.2), (15.4, -1.8)], 192))
    w.add(a, nick, loft([(15.4, -1.8), (16.6, -1.8)], 192))

    # four lugs: a curved side profile swept across X
    profile = soften([(15, 1.75), (20, 1.7), (22.8, .4), (24.8, -2.4), (25.3, -4.9), (24.0, -5.8), (22.6, -4.6), (20.8, -3.9), (15, -3.9)], 3)[::-1]
    for sx in (-1, 1):
        for sy in (-1, 1):
            edge = Geo()
            body = prism(profile, 11.0, 14.8, .55, both=True, edges=edge)
            for mat, g in ((bru, body), (pol, edge)):
                g.map(lambda p, q, d: (d, p, q))
                if sx < 0:
                    g.move(-25.8)
                if sy < 0:
                    g.rot(math.pi)
                w.add(a, mat, g)
    # spring bar holes (the bars belong to the bracelet and leave with it)
    for sy in (-1, 1):
        for sx in (-1, 1):       # drilled lugs: a chamfered hole with the bar's end inside, and its mouth on the inner flank
            turn = lambda g: g.rot(sx * math.pi / 2, "Y").move(0, sy * 23.0, -3.0)
            w.add(a, pol, turn(loft([(1.0, 14.815), (.78, 14.76)], 32)))
            w.add(a, "Engraving", turn(loft([(.78, 14.81), (0, 14.81)], 32)))
            w.add(a, pol, turn(loft([(.5, 14.81), (.5, 14.84), (.4, 14.88), (0, 14.89)], 24)))
            w.add(a, "Engraving", loft([(0, 10.97), (.62, 10.97)], 32).rot(sx * math.pi / 2, "Y").move(0, sy * 23.4, -3.3))

    # shoulders that shield the crown
    guard = soften([(15.5, 3.75), (23.2, 3.75), (23.9, 4.4), (23.3, 6.0), (21.0, 8.8), (15.5, 11)], 3)
    for outline in (guard, [(x, -y) for x, y in reversed(guard)]):
        edge = Geo()
        w.add(a, bru, prism(outline, -3.7, 1.3, .5, both=True, edges=edge).rot(CROWN_ANGLE))
        w.add(a, pol, edge.rot(CROWN_ANGLE))

    # screw-down crown: local +Z points out of the case
    m = Matrix.Rotation(CROWN_ANGLE, 4, "Z") @ Matrix.Translation((22.7, 0, -1.1)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
    w.node("Crown", a, matrix=m)
    # 48 machined ridges around the barrel, a bevelled face and a stepped collar on the case tube
    flute = lambda t: 3.25 - .3 * (.5 + .5 * math.cos(48 * t)) ** 1.6
    w.add("Crown", pol, loft([(1.7, -3.2), (1.7, .5)], 48))
    w.add("Case_Assembly", pol, loft([(2.7, 20.6), (2.7, 21.95), (2.5, 22.15)], 64).add(loft([(2.5, 22.15), (1.75, 22.15)], 64)).rot(math.pi / 2, "Y").move(0, 0, -1.1))
    w.add("Case_Assembly", "Rubber", loft([(2.05, 22.1), (2.05, 22.45), (1.7, 22.45)], 48).rot(math.pi / 2, "Y").move(0, 0, -1.1))
    w.add("Crown", pol, loft([(1.7, .5), (2.75, .5), (2.9, .62)], 96))
    w.add("Crown", pol, loft([(2.9, .62), (flute, .95)], 576))
    w.add("Crown", bru, loft([(flute, .95), (flute, 3.3)], 576))
    w.add("Crown", pol, loft([(flute, 3.3), (2.6, 3.75)], 576))
    w.add("Crown", bru, loft([(2.6, 3.75), (1.6, 3.95), (0, 4.02)], 72))
    w.add("Crown", "Engraving", stroke([(1.5 * math.cos(TAU * i / 48), 1.5 * math.sin(TAU * i / 48)) for i in range(49)], .16, 4.0))
    for r in (.55, 1.0):
        w.add("Crown", "Engraving", stroke([(r * math.cos(TAU * i / 48), r * math.sin(TAU * i / 48)) for i in range(49)], .12, 4.03))


def build_caseback(w):
    a, pol, ring, ink = "Caseback_Assembly", "Steel_Polished", "Steel_Radial", "Engraving"

    def back(mat, geo):
        w.add(a, mat, geo.flip())
    back(ring, loft([(12.2, 4.0), (17.7, 4.0)], 192))
    back(ring, loft([(17.7, 4.0), (17.7, 4.75)], 192))
    back(pol, loft([(17.7, 4.75), (17.45, 4.95)], 192))
    back(ring, loft([(17.45, 4.95), (17.1, 4.95)], 192))
    back(pol, loft([(17.1, 4.95), (16.45, 5.85), (16.25, 6.0)], 192))          # thick outer chamfer
    # the outer band is cut into short patches round six countersunk holes
    seats = [(15.1 * math.cos(TAU * k / 6), 15.1 * math.sin(TAU * k / 6)) for k in range(6)]
    for k in range(6):
        mid, half = 60 * k, 5.0
        rim = [(16.25 * math.cos(math.radians(mid - half + i)), 16.25 * math.sin(math.radians(mid - half + i))) for i in range(11)]
        low = [(14.0 * math.cos(math.radians(mid + half - i)), 14.0 * math.sin(math.radians(mid + half - i))) for i in range(11)]
        patch = cap([rim + low, circle(.98, 40, *seats[k])], 6.0)
        patch.uv = [((math.radians(mid) + math.atan2(y * math.cos(math.radians(mid)) - x * math.sin(math.radians(mid)), x * math.cos(math.radians(mid)) + y * math.sin(math.radians(mid)))) * 4, math.hypot(x, y) / 10) for x, y, _ in patch.v]
        back(ring, patch)
        back(ring, polar_grid(14.0, 16.25, mid + half, mid + 60 - half, 6.0, segs=50))
    back(ring, polar_grid(13.0, 14.0, 0, 360, 6.0, segs=192, rings=2))
    # stepped opening: brushed slope, bright polished lip, then a dark gasket that grips the glass
    back(ring, loft([(13.0, 6.0), (12.62, 5.72)], 192))
    back(pol, loft([(12.62, 5.72), (12.5, 5.72)], 192))
    back(pol, loft([(12.5, 5.72), (12.28, 5.5)], 192))
    back(ring, loft([(12.28, 5.5), (12.28, 4.0)], 192))
    back("Rubber", loft([(12.28, 5.42), (12.1, 5.48), (11.92, 5.4), (11.9, 4.3)], 192))
    for k, (x, y) in enumerate(seats):
        back(pol, loft([(.98, 6.0), (.78, 5.78)], 40).move(x, y))
        back(ink, loft([(.78, 5.78), (.78, 5.5), (0, 5.5)], 40).move(x, y))
        back(pol, Geo().add(loft([(.7, 5.5), (.7, 5.82), (.6, 5.9)], 40)).add(loft([(.6, 5.9), (0, 5.9)], 40)).move(x, y))
        back(ink, prism(round_rect(1.2, .2, .05, 2), 5.9, 5.91).rot(k * 1.9 + .4).move(x, y))
    flat = lambda r: 6.012
    back(ink, bend(text("MARINER 100", .86, spacing=1.12), 13.5, 0, flat))
    back(ink, bend(text("STAINLESS STEEL   WR 200M", .86, spacing=1.12), 13.5, math.pi, flat, upright=False))
    # sapphire display window, bevelled and slightly domed
    glass = "Sapphire_Back"
    back(glass, loft([(0, 4.5), (11.9, 4.5)], 128, "planar"))
    back(glass, loft([(11.9, 4.5), (11.9, 5.2)], 128))
    back(glass, loft([(11.9, 5.2), (11.55, 5.5)], 128))
    back(glass, loft([(11.55 * (1 - i / 16), 5.5 + .42 * (1 - (1 - i / 16) ** 2)) for i in range(17)], 128, "planar"))
    w.node("Gasket", a)
    ring_section = [(16.6 + .32 * math.cos(TAU * i / 14), -4.0 + .32 * math.sin(TAU * i / 14)) for i in range(15)]
    w.add("Gasket", "Rubber", loft(ring_section, 144))


def link_pose(side, row, curl):
    """Matrix for bracelet row 1..n on side +1 (12 o'clock) or -1 (6 o'clock)."""
    pitch, phi, y, z = 3.95, .32, 24.6, -3.7
    for _ in range(row - 1):
        y += pitch / 2 * math.cos(phi)
        z -= pitch / 2 * math.sin(phi)
        phi += curl
        y += pitch / 2 * math.cos(phi)
        z -= pitch / 2 * math.sin(phi)
    return Matrix.Translation((0, side * y, z)) @ Matrix.Rotation(-side * phi, 4, "X")


def build_bracelet(w):
    a, pol, bru = "Bracelet_Assembly", "Steel_Polished", "Steel_Brushed"
    # Flat three-piece links, brushed with polished chamfers. The centre piece sits half a pitch towards
    # the case on both sides. In the first row the solid end link takes its place.
    def link(side, first):
        body, edge = Geo(), Geo()
        for x, y, width in ((-7.95, 0, 5.5), (0, -1.97 * side, 9.9), (7.95, 0, 5.5)):
            if first and x == 0:
                continue
            rim = Geo()
            body.add(prism(round_rect(width, 3.78, .25, 3), -1.3, 1.3, .28, both=True, edges=rim).move(x, y))
            edge.add(rim.move(x, y))
        return w.mesh("Link", bru, body), w.mesh("Link", pol, edge)

    def end_link(node, turn):
        """Solid end link: its inner edge follows the round case, so no gap is left between the lugs."""
        for x0, x1, reach in ((-10.85, -5.05, 22.68), (-4.95, 4.95, 24.5), (5.05, 10.85, 22.68)):
            fit = [(x1 + (x0 - x1) * i / 24, math.sqrt(21.94 ** 2 - (x1 + (x0 - x1) * i / 24) ** 2)) for i in range(25)]
            outline = ccw([(x0, reach), (x1, reach)] + fit)
            rim = Geo()
            body = prism(outline, -2.7, 0, .24, both=True, edges=rim, smooth=False)
            for mat, g in ((bru, body), (pol, rim)):
                w.add(node, mat, g.map(lambda x, y, z: (x, y, z + .55 - (y - 19) * .54)).rot(turn))
    for side, tag in ((1, "Top"), (-1, "Bottom")):
        end = w.node(f"End_Link_{tag}", a)
        end_link(end, 0 if side > 0 else math.pi)
        # the spring bar and its two collars come off together with the end link
        w.add(end, pol, loft([(.75, -11.0), (.75, 11.0)], 20).rot(math.pi / 2, "Y").move(0, side * 23.4, -3.3))
        for sx in (-1, 1):
            w.add(end, pol, loft([(1.05, 10.6), (1.05, 10.96)], 24).add(loft([(.75, 10.6), (1.05, 10.6)], 24)).rot(sx * math.pi / 2, "Y").move(0, side * 23.4, -3.3))
        first_link, plain_link = link(side, True), link(side, False)
        for row in range(1, BRACELET_ROWS + 1):
            body_me, edge_me = first_link if row == 1 else plain_link
            m = link_pose(side, row, BRACELET_CURL) @ Matrix.Scale(1 - .018 * (row - 1), 4, (1, 0, 0))
            name = w.node(f"Link_{tag}_{row:02d}", a, matrix=m)
            w.link_mesh(f"{name}__{bru}", body_me, name)
            w.link_mesh(f"{name}__{pol}", edge_me, name)
    # fold-over clasp
    m = link_pose(-1, BRACELET_ROWS + 1, BRACELET_CURL)
    c = w.node("Clasp", a, matrix=m)
    rim = Geo()
    w.add(c, bru, prism(round_rect(17.4, 19, .5, 3), -.9, 1.5, .4, both=True, edges=rim).move(0, -7.6))
    w.add(c, pol, rim.move(0, -7.6))
    w.add(c, pol, prism(round_rect(15.4, 4.6, .8), 1.3, 2.1, .3).move(0, -14.2))
    w.add(c, "Engraving", text("MARINER", 1.7, 1.52, 1.12).move(0, -6.4))
    for s in (-1, 1):
        w.add(c, pol, prism(round_rect(1.0, 3.2, .4), -.4, .9, .2, both=True).move(s * 8.9, -7.6))


# ---------------------------------------------------------------- studio and export

def build_studio():
    """Three area lights and a camera, for a first look inside Blender. Not exported."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs[0].default_value = (.004, .005, .006, 1)
    for name, loc, size, power in (("Key", (-60, 70, 90), 60, 1.4e5), ("Rim", (90, 30, -10), 50, 9e4), ("Fill", (30, -90, 60), 80, 5e4)):
        light = bpy.data.lights.new(name, "AREA")
        light.size, light.energy = size, power
        ob = bpy.data.objects.new(name, light)
        ob.location = loc
        ob.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(ob)
    cam = bpy.data.cameras.new("Camera")
    cam.lens, cam.clip_end = 70, 2000
    ob = bpy.data.objects.new("Camera", cam)
    ob.location = (-45, -35, 130)
    ob.rotation_euler = (-Vector(ob.location)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    scene.camera = ob


def export(root, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in (root, *root.children_recursive):
        ob.select_set(True)
    root.scale = (EXPORT_SCALE,) * 3
    bpy.context.view_layer.update()
    # export_yup=False keeps the dial on +Z and 12 o'clock on +Y, which is what three.js expects
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=False,
                              export_apply=True, export_materials="EXPORT", export_draco_mesh_compression_enable=False,
                              export_animations=False)
    root.scale = (1, 1, 1)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    option = lambda key, default: args[args.index(key) + 1] if key in args else default
    out = os.path.abspath(option("--out", os.path.join(HERE, "mariner-100.glb")))
    blend = option("--blend", None)

    reset()
    make_materials()
    w = Watch()
    for step in (build_crystal, build_bezel, build_hands, build_dial, build_movement, build_case, build_caseback, build_bracelet):
        step(w)
    w.finish()
    build_studio()
    export(w.root, out)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    print(f"Mariner 100: {len(meshes)} mesh objects, {tris:,} triangles")
    print("Assemblies:", ", ".join(o.name for o in w.root.children))
    print(f"Exported {out} ({os.path.getsize(out) / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
