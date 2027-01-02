"""West sluice, with an aerated sheet, a recurved splash and the cast stop valve.

Y is up, +Z runs into the room on the gate model. On the valve model,
-Z faces the room from the south wall. Flow coordinates follow the fall
in fractions of its flight time, for the pressure fronts in world/fx.js.
"""
from pathlib import Path
from math import cos, sin, tau
import sys
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export

bpy.ops.wm.read_factory_settings(use_empty=True)


def part(name, vertices, faces, path=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if path:
        uv = mesh.uv_layers.new(name='Flight')
        for loop in mesh.loops:
            uv.data[loop.index].uv = path[loop.vertex_index]
    for face in mesh.polygons:
        face.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def sheet(name, cols, rows, point):
    vertices, faces, path = [], [], []
    for j in range(rows + 1):
        for i in range(cols + 1):
            u, t = 2 * i / cols - 1, j / rows
            path.append((u, t))
            vertices.append(point(u, t))
            if j and i:
                k = j * (cols + 1) + i
                faces.append((k - cols - 2, k - 1, k, k - cols - 1))
    return part(name, vertices, faces, path)


def curtain(u, t):
    # Pressure is highest either side of the middle set of bent bars.
    # The curled selvages and narrow pleats lag the fast water.
    pleat = sin(23 * u - 1.3 * t + sin(9 * u)) + .58 * sin(47 * u + 4 * t)
    edge = u ** 8
    head = .86 + .10 * sin(5.7 * u - 1.4) + .09 * pleat - .22 * edge
    x = u * (1.72 - .19 * t * t) + (.07 * sin(6.2 * u + 1.6 * t) + .024 * pleat) * t
    y = 2.607 - 2.575 * t * t
    z = .025 + head * t - .076 * edge
    return (x, y, z)


def fan(u, t):
    # Thin shell around a hollow splash. Teeth on the rolled lip stretch
    # into the spray. Base and tip overlap the standing wave on the paving.
    a = u * 1.43 + .14 * sin(5 * u) * t
    ray = .82 + .18 * sin(4 * u + .6) + .2 * sin(12 * u + 1.6) + .1 * cos(19 * u)
    radius = .07 + t * (.54 + .15 * ray + .06 * sin(8 * u))
    y = .016 + 1.35 * t * (1 - t) * ray * (1 - .51 * u * u)
    return (radius * sin(a), y, radius * cos(a))


def valve():
    vertices, faces = [], []

    def lathe(profile, axis='y', sides=12, offset=(0, 0, 0), scallop=0):
        # Pairs of height, radius, around Y or the outward spindle -Z.
        start = len(vertices)
        for j, (h, r) in enumerate(profile):
            for i in range(sides):
                a = i * tau / sides
                d = r + scallop * cos(6 * a)
                p = Vector((d * cos(a), h, d * sin(a)))
                if axis == 'front':
                    p = Vector((p.x, p.z, -p.y))
                vertices.append(p + Vector(offset))
                if j:
                    k = start + j * sides + i
                    n = start + j * sides + (i + 1) % sides
                    faces.append((k - sides, k, n, n - sides))

    # Two raised collars, bulbous chamber and stepped bonnet.
    lathe([(-.48, .134), (-.46, .224), (-.38, .224), (-.36, .163),
           (-.26, .172), (-.14, .285), (0, .32), (.15, .282),
           (.27, .17), (.36, .163), (.38, .224), (.46, .224), (.48, .134)])
    lathe([(-1.23, .254), (-1.08, .254), (-1.05, .12), (.265, .156),
           (.301, .207), (.369, .207), (.393, .121), (.48, .084), (.48, 0)], 'front')
    for i in range(6):
        x = .167 * cos(i * tau / 6)
        y = .167 * sin(i * tau / 6)
        lathe([(.355, .032), (.406, .032), (.41, 0)], 'front', 6, (x, y, 0))
    casting = part('Flanged stop valve and retaining socket', vertices, faces)
    vertices, faces = [], []
    lathe([(.443, .047), (.587, .047), (.59, .083), (.698, .083), (.718, 0)], 'front', 8)
    lathe([(.68 + .036 * sin(i * tau / 5), .344 + .036 * cos(i * tau / 5)) for i in range(6)],
          'front', 18, scallop=.012)
    for j in range(4):
        for k, r in enumerate((.048, .20, .34)):
            for i in range(4):
                a = i * tau / 4
                p = Vector((r, (.049 - .049 * r) * cos(a), -.625 - .15 * r + .028 * sin(a)))
                p.rotate(Matrix.Rotation(j * tau / 4, 3, 'Z'))
                vertices.append(p)
            if k:
                start = len(vertices) - 4
                for i in range(4):
                    a, b = start + i, start + (i + 1) % 4
                    faces.append((a - 4, b - 4, b, a))
    wheel = part('Dished four spoke wheel', vertices, faces)
    return casting, wheel


fall = sheet('Sluice 3 curtain', 46, 17, curtain)
splash = sheet('Hollow splash', 10, 4, fan)
casting, wheel = valve()
export('world/sluice.js', {'sluiceSheet': fall, 'splashFan': splash,
                          'valveCase': casting, 'valveWheel': wheel})

for obj in (fall, splash, casting, wheel):
    obj.rotation_euler.x = tau / 4
splash.location = (.62, -.85, 0)
for obj in (casting, wheel):
    obj.rotation_euler.z = tau / 2
    obj.location = (2.55, -.3, 1.2)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        view = area.spaces.active.region_3d
        view.view_distance = 5.5
        view.view_location = (.51, -.5, 1.3)
        view.view_rotation = Vector((.36, 1, -.35)).to_track_quat('-Z', 'Y')
bpy.ops.object.select_all(action='DESELECT')
