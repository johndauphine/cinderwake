"""Game-space (Y up) master parts for the Warden and the Crucible Saint."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def part(name, verts, faces, color, tex=None, level=0, bevel=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    mesh.materials.append(material)
    if tex:
        layer = mesh.uv_layers.new(name='Cut')
        for loop in mesh.loops:
            layer.data[loop.index].uv = tex[loop.vertex_index]
    for p in mesh.polygons:
        p.use_smooth = True
    if level:
        smooth = obj.modifiers.new('Tooling curvature', 'SUBSURF')
        smooth.levels = level
        smooth.render_levels = level
        smooth.uv_smooth = 'PRESERVE_BOUNDARIES'
    if bevel:
        edge = obj.modifiers.new('Rolled edge', 'BEVEL')
        edge.width = bevel
        edge.segments = 2
        edge.limit_method = 'ANGLE'
        edge.angle_limit = math.radians(33)
        edge.harden_normals = True
        weight = obj.modifiers.new('Broad highlights', 'WEIGHTED_NORMAL')
        weight.keep_sharp = True
    return obj


def panel(width, height, closed=False):
    n = width if closed else width - 1
    return [(r * width + i, r * width + (i+1) % width,
             (r+1) * width + (i+1) % width, (r+1) * width + i)
            for r in range(height-1) for i in range(n)]


def pressure_glass():
    # The shell opening is a flattened oval, with the brow shallower than
    # the nose. Crown both axes and bury the outer glass in the gasket.
    verts, tex = [], []
    for j in range(6):
        v = j / 5
        k = 2*v - 1
        for i in range(21):
            u = i / 20
            a = (2*u - 1) * math.radians(69)
            x = math.copysign(abs(math.sin(a)) ** .776, a)
            radius = 1 - .033 * k*k
            y = 1.802 + .021*k - .0015*x*x
            z = .006 + (.162 - .0015*k) * math.cos(a) ** .776 * radius
            verts.append((.129 * x * radius, y, z))
            tex.append((u, v))
    return part('Voss / pressure glass', verts, panel(21, 6), (.31, .102, .03), tex, level=1)


# Longitudinal stations at the centre of the left runner. Positive section
# depth points away from the fins. The other shoe is mirrored at assembly.
PATH = [
    (1.171, -.284), (1.169, -.314), (1.180, -.347), (1.210, -.383),
    (1.257, -.406), (1.322, -.417), (1.387, -.419), (1.452, -.413),
    (1.514, -.392), (1.554, -.356), (1.570, -.321), (1.570, -.286),
]


def skid(name, shape, color, start, stop, level):
    verts, tex = [], []
    stations = PATH[start:stop]
    distance = 0
    for j, (y, z) in enumerate(stations):
        i = j + start
        a = Vector(PATH[max(0, i-1)])
        b = Vector(PATH[min(len(PATH)-1, i+1)])
        if i:
            distance += (Vector(PATH[i])-a).length
        dy, dz = (b-a).normalized()
        # Flare near the mounting feet to spread the load.
        flare = 1 + .18 * (abs(i - 5.5) / 5.5) ** 3
        for x, out in shape:
            verts.append((.144 + x * flare, y + dz*out, z - dy*out))
            tex.append((x + out * .6, distance))
    n = len(shape)
    faces = panel(n, len(stations), True)
    faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))])
    return part(name, verts, faces, color, tex, level=level)


# Wide ears flank a recessed brass strip. The outer flanges, not the strip,
# take the blow and show long streaks of wear.
runner = skid('Voss / roll frame',
              [(-.021, -.017), (.021, -.017), (.024, -.009), (.021, .015),
               (.013, .021), (.009, .020), (.008, .009), (-.008, .009),
               (-.009, .020), (-.013, .021), (-.021, .015), (-.024, -.009)],
              (.06, .08, .095), 0, 12, 1)
inlay = skid('Voss / brass liner',
             [(-.008, .008), (.008, .008), (.007, .015), (-.007, .015)],
             (.38, .22, .07), 1, 11, 0)

def handwheel():
    # A sand-cast valve handle. Ten finger scallops below the bead, five
    # swept spokes that flatten at the stem, one dent on the outer rim.
    vertices, faces, tex = [], [], []
    section = [(.0077, 0), (.006, .0053), (.003, .007), (-.003, .007),
               (-.0068, .0048), (-.0075, -.001), (-.005, -.007),
               (0, -.008), (.0054, -.006)]
    rings = 60
    for i in range(rings+1):
        a = math.tau * i/rings
        dent = math.exp(-((a-2.41)/.122)**2)
        scallop = math.cos(a*10)
        for x, y in section:
            r = .059 + x + .0014*scallop - .0036*dent
            h = .043 + y - .0014*dent + (.0019*scallop if y < 0 else 0)
            vertices.append((r*math.cos(a), h, r*math.sin(a)))
            tex.append((.059*a, math.atan2(y, x)*.008))
    faces.extend(panel(len(section), rings+1, True))

    # Each section gives radius, centre height, half width and half depth.
    stations = [(.009, .043, .009, .0057),
                (.019, .040, .0083, .005),
                (.034, .038, .0058, .0037),
                (.047, .040, .0061, .0043),
                (.056, .042, .010, .0058)]
    for i in range(5):
        first = len(vertices)
        for r, h, w, d in stations:
            a = math.tau*i/5 - .155*math.sin((r-.009)/.047*math.pi)
            for j in range(8):
                b = math.tau*j/8
                t = w*math.cos(b)
                vertices.append((r*math.cos(a)-t*math.sin(a),
                                 h-d*math.sin(b), r*math.sin(a)+t*math.cos(a)))
                tex.append((t, r))
        faces.extend(tuple(first+j for j in f) for f in panel(8, len(stations), True))
    return part('Voss / scalloped wheel', vertices, faces, (.13, .09, .055), tex)


export('player/plates.js', {'pressureGlass': pressure_glass(), 'runner': runner,
                            'liner': inlay, 'handwheel': handwheel()})


def pendant():
    # Thick fired shield, suspended from the iron pin at y=0. Two flutes
    # climb the flared clay into the hinge. The chipped end curls in.
    # y, half width, offset of ridge, depth, relief
    rows = [(-.922, .018, .017, -.046, .19),
            (-.873, .065, .016, -.024, .33),
            (-.778, .093, .009, .006, .52),
            (-.741, .124, -.006, .018, .68),
            (-.586, .171, -.012, .053, .94),
            (-.412, .208, -.019, .071, 1),
            (-.255, .195, -.014, .068, .96),
            (-.177, .144, -.009, .048, .78),
            (-.109, .104, .0, .027, .45),
            (-.014, .099, .0, .016, .21),
            (.025, .092, .0, .014, .13)]
    # Cross-section wound across the front, returning along a hollow back.
    profile = [(-1, -.025), (-.99, .008), (-.89, .039), (-.76, .018),
               (-.52, .015), (-.15, .084), (0, .09), (.15, .084), (.52, .015),
               (.76, .018), (.89, .039), (.99, .008), (1, -.025), (.86, -.043),
               (.67, -.048), (.1, .018), (-.1, .018), (-.67, -.048), (-.86, -.043)]
    verts, tex = [], []
    for i, (y, span, offset, z, relief) in enumerate(rows):
        for u, d in profile:
            x = offset + span*u
            yy = y + .041*u * math.sin(.64*i) - (.027 if i == 2 and u > .75 else 0)
            # Flatten the crown towards the pin. Preserve wall thickness
            # down the hollow as the flutes die out.
            depth = d * relief if d > 0 else d
            if abs(u) == .1:
                depth = .09 * relief - .072
            verts.append((x, yy, z + depth))
            tex.append((x, yy))
    n = len(profile)
    faces = panel(n, len(rows), True)
    faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))])
    return part('Saint / fluted apron', verts, faces, (.36, .52, .43), tex, bevel=.006)


def jaw():
    # One side of the iron clevis. The upright tail seats in the fixed
    # skirt. The narrow throat behind the pin leaves the clay free to tip.
    yz = [(.175, -.224), (.205, -.152), (.127, -.08), (.061, .024),
          (.028, .059), (-.032, .059), (-.069, .017), (-.067, -.046),
          (-.024, -.114), (.014, -.213)]
    n = len(yz)
    vertices = [(x, y, z) for x in (-.025, .025) for y, z in yz]
    faces = panel(n, 2, True)
    faces += [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    obj = part('Saint / clevis', vertices, faces, (.085, .061, .043),
               bevel=.007)
    # Project the cut profile onto the finished forging. Applying the bevel
    # before UV projection avoids thread-dependent UV interpolation at the rim.
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier='Rolled edge')
    mesh = obj.data
    layer = mesh.uv_layers.new(name='Cut')
    for loop in mesh.loops:
        layer.data[loop.index].uv = mesh.vertices[loop.vertex_index].co.yz
    return obj


export('enemies/molds.js', {'pendant': pendant(), 'clevis': jaw()})
