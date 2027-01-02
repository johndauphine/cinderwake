"""CINDERWAKE gun fittings. Run in background Blender with --python weapons.py.

The shop drawings below are in millimetres in the game's Y-up coordinates.
Only the moving gun needs these profiles. Its stowed model uses the cheap ones.
"""
from math import cos, sin, pi, tau, hypot
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export


def part(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.scale = (0.001,) * 3
    for p in mesh.polygons:
        p.use_smooth = True
    return obj


def press(name, profile, x0, x1):
    """Extrude a counterclockwise side profile, viewed from the ejection port."""
    n = len(profile)
    pts = [(x, y, z) for x in (x0, x1) for z, y in profile]
    sides = [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    return part(name, pts, [tuple(range(n)), tuple(reversed(range(n, n * 2))), *sides])


def bevel(obj, name, radius, cuts, limit):
    b = obj.modifiers.new(name, 'BEVEL')
    b.width = radius
    b.segments = cuts
    b.limit_method = 'ANGLE'
    b.angle_limit = limit
    b.harden_normals = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=b.name)


def hammer_shoe():
    # A hollow milled into a smoothly rolled steel sled. The real lip and floor
    # hold their own specular bands when seen nearly edge-on over the shoulder.
    obj = press('Tidebreaker shoe', [
        (71, 146), (75, 143.5), (132.5, 143.5), (144.5, 148.5),
        (148, 154), (143, 159), (134, 161.5), (82, 161.5), (71, 156)
    ], -10.5, 10.5)
    bevel(obj, 'Roll shoulders', 2.7, 4, 0.12)
    path = [(z + cos(a) * 3.35, 152.6 + sin(a) * 3.35)
            for z, start in ((133, -pi / 2), (108, pi / 2))
            for a in (start + i * pi / 8 for i in range(9))]
    tool = press('End mill', path, -15, -7.7)
    mill = obj.modifiers.new('Oval grease pocket', 'BOOLEAN')
    mill.operation = 'DIFFERENCE'
    mill.object = tool
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mill.name)
    bpy.data.objects.remove(tool, do_unlink=True)
    bevel(obj, 'Break pocket edges', 0.42, 2, 0.84)
    return machine(obj)


def machine(obj):
    wn = obj.modifiers.new('Machined flats', 'WEIGHTED_NORMAL')
    wn.keep_sharp = True
    wn.weight = 42
    # Project the three tool planes at the same physical scratch scale.
    mesh = obj.data
    uv = mesh.uv_layers.new()
    for poly in mesh.polygons:
        axis = max(range(3), key=lambda j: abs(poly.normal[j]))
        for i in poly.loop_indices:
            x, y, z = mesh.vertices[mesh.loops[i].vertex_index].co * 0.001
            uv.data[i].uv = ((z, y), (z, x), (x, y))[axis]
    return obj


def toggle():
    """Pierced bronze pawl. Its heel rises clear of the sled, exposing the latch."""
    obj = press('Tidebreaker rocking pawl', [
        (63, 166), (80, 163.2), (119, 163.2), (130, 160), (138, 160),
        (142, 164), (142, 170), (138, 174), (127, 174), (88, 179),
        (81, 186), (65, 186), (60, 180), (60, 171)
    ], -7.8, 7.8)
    bevel(obj, 'Drop forged shoulder', 2.2, 3, 0.12)
    tool = press('Slot mill', [
        (85, 167), (118, 167), (120, 169), (117, 171),
        (84, 175), (82, 173), (82, 170)
    ], -12, 12)
    mill = obj.modifiers.new('Weight relief', 'BOOLEAN')
    mill.operation = 'DIFFERENCE'
    mill.object = tool
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mill.name)
    bpy.data.objects.remove(tool, do_unlink=True)
    bevel(obj, 'Lip highlights', 0.52, 2, 0.89)
    return machine(obj)


def iron():
    """Two swept barbs. The burnished secondary bevel meets a hollow grind."""
    # Each row follows half a contour from heel to point. The stone sweeps
    # obliquely across the barb, leaving a thinner land at the return.
    rows = [
        (.34, [(708, -6.8), (733, -11.6), (736, -13.8), (714, -33), (727, -31), (785, -11.2), (814, -4.45), (830, 0)]),
        (.93, [(708, -6.65), (733, -11.15), (737.1, -13.9), (717, -31.65), (727, -30.2), (785, -10.45), (814, -3.8), (827.2, 0)]),
        (3.5, [(708, -6.2), (734, -9.5), (741, -14), (723, -28), (729, -26.4), (785, -7.2), (809, -2.8), (819, 0)]),
        (4.25, [(708, -5.8), (734, -9), (743, -14.2), (726, -26.5), (729, -25.4), (785, -6.25), (808, -2.3), (815, 0)])
    ]
    pts = []
    for side in (-1, 1):
        for thick, path in rows[::side]:
            profile = path + [(z, -y) for z, y in reversed(path[:-1])]
            pts.extend((side * thick, y, z) for z, y in profile)
    n = 2 * len(path) - 1
    faces = [(i, i + n, i - j + (j + 1) % n + n, i - j + (j + 1) % n)
             for i in range(len(pts) - n) for j in [i % n]]
    obj = part('Deepline ground iron', pts, [
        tuple(range(n)), *faces, tuple(reversed(range(len(pts)-n, len(pts))))
    ])
    for edge in obj.data.edges:
        a, b = edge.vertices
        if a // n == b // n or a % n in (0, 2, 3, 7, 11, 12, 14):
            edge.use_edge_sharp = True
    return machine(obj)


def strip(rows, n):
    return [(i * n + j, i * n + (j + 1) % n,
             (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
            for i in range(rows - 1) for j in range(n)]


def crown():
    """One turned liner. Two relieved bands, countersunk face, continuous dark bore."""
    profile = [
        (548, 28), (551.4, 31.0), (552.8, 31.4), (556.2, 31.4),
        (556.9, 30.6), (558, 30.6), (558.7, 31.35), (567.3, 31.35),
        (568.0, 30.25), (569.5, 30.25), (570.4, 31.35), (572.5, 31.35),
        (573.4, 31.1), (577.35, 29.15), (578, 28.5), (578, 27.5),
        (577.2, 26.95), (577.2, 26.2), (578, 25.65), (578, 23.6),
        (577.3, 22.45), (573, 20.7), (571.5, 20.5), (530, 20.5),
        (490, 20.5), (450, 20.5), (420, 20.5), (420, 11)
    ]
    n = 40
    pts = [(r * cos(tau * i / n), r * sin(tau * i / n), z)
           for z, r in profile for i in range(n)]
    obj = part('Hullgate crown', pts, [*strip(len(profile), n), tuple(range(len(pts) - n, len(pts)))])
    mesh = obj.data
    uv = mesh.uv_layers.new()
    run = [0.0]
    for (z, r), (v, s) in zip(profile, profile[1:]):
        run.append(run[-1] + hypot(v - z, s - r))
    for p in mesh.polygons:
        for i in p.loop_indices:
            if p.index == len(mesh.polygons) - 1:
                x, y, _ = mesh.vertices[mesh.loops[i].vertex_index].co
                uv.data[i].uv = (.001 * x, .001 * y)
                continue
            row, col = divmod(mesh.loops[i].vertex_index, n)
            if col == 0 and p.index % n == n - 1:
                col += n
            uv.data[i].uv = (tau * 0.03 * col / n, 0.001 * run[row])
    for e in mesh.edges:
        a, b = (j // n for j in e.vertices)
        if a == b and a in (3, 6, 7, 10, 15, 18, 26):
            e.use_edge_sharp = True
    return obj


def line_point(d):
    # Leave the groove on a tangent. The slightly hooked tail lies in front
    # of the jib's crosshead, then goes back to the eye on the harpoon.
    radius, stop = 12.4, 1.04
    angle = max(0, min(stop, d / radius))
    descent = max(0, d - radius * stop)
    y = 175.5 + radius * cos(angle) - descent
    z = 853.5 + radius * sin(angle) + min(d, 0)
    t = descent / (60 - radius * stop)
    z += (874 - z) * t**2 * (3 - 2 * t) + t * (1 - t) * (27.6 - 17.0 * t)
    return Vector((0, y, z))


def cable(name, start, end, rows):
    # Three actual twisted yarns. Distances are continuous where the harpoon
    # takes the free end with it. Only that half of the line is skinned to it.
    n = 6
    pts, faces = [], []
    x = Vector((1, 0, 0))
    for k in range(3):
        offset = len(pts)
        for i in range(rows):
            d = start + (end - start) * i / (rows - 1)
            tangent = (line_point(d + .1) - line_point(d - .1)).normalized()
            radial = tangent.cross(x)
            a = tau * (k / 3 + d / 24)
            out = cos(a) * x + sin(a) * radial
            centre = line_point(d) + 1.62 * out
            for j in range(n):
                b = tau * j / n
                pts.append(centre + 1.7 * (cos(b) * out + sin(b) * tangent.cross(out)))
        faces.extend([tuple(offset + v for v in q) for q in strip(rows, n)])
    obj = part(name, pts, faces)
    mesh = obj.data
    uv = mesh.uv_layers.new()
    for p in mesh.polygons:
        for i in p.loop_indices:
            row, col = divmod(mesh.loops[i].vertex_index, n)
            if col == 0 and p.index % n == n - 1:
                col += n
            uv.data[i].uv = (tau * .0017 * col / n, .001 * (start + (end - start) * (row % rows) / (rows - 1)))
    return obj


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = {
        'shoe': hammer_shoe(), 'toggle': toggle(), 'iron': iron(), 'crown': crown(),
        'hawser': cable('Deepline fairlead', -70, 0, 32),
        'pendant': cable('Deepline fall', 0, 60, 29),
    }
    export('weapons/tooling.js', parts)

    # Keep the fittings together in the working scene.
    # The export above has their original gun-space origins.
    for key in ('shoe', 'toggle'):
        parts[key].location = (-.09, -.152, -.12)
    parts['iron'].location = (.09, -.051, -.79)
    parts['crown'].location = (0, 0, -.50)
    for key in ('hawser', 'pendant'):
        parts[key].location = (.09, -.16, -.84)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active.region_3d
            view.view_distance = .38
            view.view_location = (0, 0, 0)
            view.view_rotation = Vector((.6, -.24, -.6)).to_track_quat('-Z', 'Y')
    bpy.ops.object.select_all(action='DESELECT')
