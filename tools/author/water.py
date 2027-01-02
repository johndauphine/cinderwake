"""Sculpt the liquid column at first pinch and a detached bead.

Build a fluted, open liquid foot with slight asymmetry under compression.
The exported shape defines the curvature. The impact shader supplies the
time, launch velocity, breakup, contact and surface lighting.
"""
from pathlib import Path
from math import sin, cos, tau
import sys
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export

bpy.ops.wm.read_factory_settings(use_empty=True)


def column():
    # Elevation, mean radius, twist, depth of flutes. Widely spaced roots
    # feed the neck. Its last rings turn inward to close the surface.
    profile = [
        (-.006, .142, 0, .18), (.005, .116, .08, .24),
        (.017, .081, .25, .31), (.042, .061, .47, .23),
        (.089, .034, .63, .29), (.143, .024, .86, .13),
        (.185, .017, 1.3, .21), (.211, .009, 1.6, .17),
        (.239, .013, 1.8, .13), (.255, .011, 2.0, .06),
        (.263, .006, 2.1, .05),
    ]
    sides = 14
    vertices = []
    faces = []
    for j, (elevation, waist, twist, fluting) in enumerate(profile):
        h = elevation / profile[-1][0]
        for i in range(sides):
            a = i * tau / sides
            r = waist * (1 + fluting * (sin(a * 5 + twist)
                         + .6 * sin(3 * a - 2 * twist) - .37 * cos(2 * a - twist)))
            y = elevation + .0035 * sin(4 * a - twist) * (1 - h)
            x = r * cos(a) + .019 * h * h - .011 * sin(h * 5.5)
            z = r * sin(a) - .014 * h + .007 * sin(h * 7)
            vertices.append((x, y, z))
            if j:
                k, n = j * sides + i, j * sides + (i + 1) % sides
                faces.append((k - sides, k, n, n - sides))
    faces.append(tuple(range(len(vertices) - 1, len(vertices) - sides - 1, -1)))
    mesh = bpy.data.meshes.new('Cavity closure')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new('Returning jet', mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj.modifiers.new('Surface tension', 'SUBSURF').levels = 1
    return obj


jet = column()
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
bead = bpy.context.object
bead.name = 'Shedding bead'
for vertex in bead.data.vertices:
    v = vertex.co
    width = 1 + .095 * v.y - .08 * v.y ** 2
    v.x *= width
    v.z *= width
for face in bead.data.polygons:
    face.use_smooth = True
export('vfx/splash.js', {'jetMesh': jet, 'beadMesh': bead})
# Separate the unit bead for inspection in the source file.
bead.scale = (.016, .016, .016)
bead.location = (.028, .290, -.015)

# Present the parts upright when the authoring scene opens.
from mathutils import Vector
for obj in (jet, bead):
    obj.rotation_euler.x = tau / 4
bead.location = (.028, .015, .29)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        view = area.spaces.active.region_3d
        view.view_distance = .57
        view.view_location = (0, 0, .14)
        view.view_rotation = Vector((.35, 1, -.25)).to_track_quat('-Z', 'Y')
bpy.ops.object.select_all(action='DESELECT')
