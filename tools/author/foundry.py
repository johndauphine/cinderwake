"""Foundry set. Run from the root with Blender in background mode.

Model in the game's Y-up frame, then arrange the editable sources upright
after export. All positions and UV distances are metres.
"""
from math import sin, cos, pi, tau
from pathlib import Path
from random import Random
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export


bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def part(name, mesh, tint):
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*tint, 1)
    obj.data.materials.append(mat)
    return obj


def spall(name, seed, length, cuts):
    """Cut corners on coarse-fired refractory bricks, leaving exposed angular ends."""
    rng = Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= length
        v.co.y *= .11
        v.co.z *= .17
    for side, up, front, depth in cuts:
        plane = Vector((side * length * .5, up * .055, front * .085))
        n = Vector((side * rng.uniform(.55, 1.15), up * rng.uniform(.8, 1.3),
                    front * rng.uniform(.57, 1.25))).normalized()
        cut = bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                                     plane_co=plane - n * depth, plane_no=n,
                                     dist=1e-6, clear_outer=True)
        edges = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.holes_fill(bm, edges=edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_length() > .107],
                    offset=.005, segments=1, clamp_overlap=True, affect='EDGES')
    for v in bm.verts:
        v.co += Vector(tuple(rng.uniform(-.0018, .0018) for _ in range(3)))
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return part(name, mesh, (.31, .14, .067))


def stack():
    """Inclined strata sheared by two deep joints. Sculpt the ledges and
    collapsed apron as separate wedges reaching down through the surf."""
    rng = Random(537)
    verts, faces = [], []
    # Position, half-widths, crest height and tilt of each buttress.
    for cx, cz, rx, rz, h, lean in [
        (-.8, -.9, 2.65, 2.5, 15.7, .136), (2.2, -.17, 2.28, 2.05, 8.1, .31),
        (-3.5, -.9, 1.91, 2.39, 10.4, -.055), (-1.15, 2.31, 2.43, 1.8, 6.2, -.13),
        (3.9, 1.5, 1.62, 2.04, 5.41, .18), (1.39, 2.78, 2.16, 1.64, 4.26, .33),
        (-4.3, 2.18, 1.75, 2.43, 3.83, -.09), (.25, .04, 6.3, 4.96, 1.37, 0),
    ]:
        n = 14 if h < 2 else 10
        ring = []
        for i in range(n):
            a = tau * (i + rng.uniform(-.18, .18)) / n
            radius = rng.uniform(.81, 1.12)
            ring.append((cos(a) * radius, sin(a) * radius, rng.uniform(-.4, .4)))
        layers = [(-2.8, 1.68), (.52, 1.44), (min(.57 * h, 1.1), 1.16)]
        y = 2.4 + rng.random() * 2
        while y < h - 2:
            k = 1.15 - .27 * y / h
            layers.extend([(y - .27, k * .9), (y, k * 1.17), (y + .29, k)])
            y += rng.uniform(2.2, 3.9)
        layers.extend([(h * .9, .83), (h, .65)])
        start = len(verts)
        for j, (y, spread) in enumerate(layers):
            for i, (a, b, c) in enumerate(ring):
                k = spread * rng.uniform(.89, 1.12)
                x, z = cx + a * k * rx + y * lean, cz + b * k * rz
                t = .11 * (-x + .6 * z) + c + rng.uniform(-.07, .07)
                if j == len(layers) - 1:
                    rake = 1.26 if h > 13 else -.84 if cx > 0 else .35
                    t += max(-.07 * h, min(h / 6, 1) * (rake * a + .52 * b + c * 2))
                verts.append((x, y + t, z))
                if j:
                    p, q = start + (j - 1) * n + i, start + (j - 1) * n + (i + 1) % n
                    faces.append((p, p + n, q + n, q))
        head = len(verts)
        verts.append((cx + h * lean, h + .32, cz))
        for i in range(n):
            faces.append((head, head - n + (i + 1) % n, head - n + i))
    mesh = bpy.data.meshes.new('Split stack')
    mesh.from_pydata(verts, [], faces)
    return part('Split stack', mesh, (.073, .089, .095))


def roof(name, cuts, seed):
    """A storm ripped each strip to a different length and curled its end.
    The cut follows the trough of a corrugation back towards a fixed seam."""
    rng = Random(seed)
    verts, faces, uv = [], [], []
    last, ribs = 0, 26
    for end, loss, curl, bias in cuts:
        start = len(verts)
        for j in range(last, end + 1):
            z = (j / ribs - .5) * 1.9
            t = (j - last) / (end - last) - .5
            ripple = -.021 * (1 if j % 2 else -1)
            length = 2.34 - loss + rng.uniform(-.075, .075) + t * bias
            turn = curl * (1 + .14 * t)
            for u in [-1, 0, .25, .54, .79, 1]:
                if u < 0:
                    x, y, d = 2.125, ripple, z
                else:
                    a = turn * u
                    arc = length / turn
                    x, y = .21 - (arc - ripple) * sin(a), arc * (1 - cos(a)) + ripple * cos(a)
                    d = z - .095 * u * u * sin(t * 2 + turn)
                verts.append((x, y, d))
                uv.append((z, .21 - u * length if u >= 0 else x))
                if j > last and u > -1:
                    k = len(verts) - 1
                    faces.append((k - 7, k - 6, k, k - 1))
        last = end
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    tex = mesh.uv_layers.new(name='Unfolded')
    for loop in mesh.loops:
        tex.data[loop.index].uv = uv[loop.vertex_index]
    obj = part(name, mesh, (.23, .184, .15))
    shell = obj.modifiers.new('Folded steel', 'SOLIDIFY')
    shell.thickness = .006
    shell.offset = 0
    return obj


parts = {
    'outcrop': stack(),
    'roofCurl': roof('Peeled corner', [
        (6, .05, -.17, .04), (12, .34, -.62, -.44), (14, 1.18, .38, -.34),
        (18, .03, -1.62, .14), (20, .5, -.81, .33), (24, .31, 2.51, -.34),
        (26, .93, 2.17, .35),
    ], 50),
    'roofSplit': roof('Blown ribs', [
        (2, .8, 1.1, -.25), (12, .11, -.16, .11), (16, 1.31, -.8, .3),
        (20, .75, .87, .6), (26, .17, -.32, -.07),
    ], 20),
    'fireBrick': spall('Worn firebrick', 13, .337, [
        (-1, 1, 1, .024), (1, -1, -1, .012), (1, -1, 1, .018),
    ]),
    'brokenBrick': spall('Burst face', 72, .287, [
        (-1, 1, 1, .061), (-1, 1, -1, .019), (1, -1, 1, .048),
        (1, -1, -1, .021), (1, 1, -1, .035),
    ]),
    'halfBrick': spall('Spalled half', 21, .174, [
        (-1, 1, 1, .013), (1, 1, 1, .055), (1, -1, -1, .041), (-1, -1, 1, .021),
    ]),
}
export('world/foundry.js', parts)

# Separate the pieces for inspection. These transforms don't enter the game.
for obj, at in zip(parts.values(), [
    (-14, 0, 2.8), (0, 1.8, 1.86), (0, -1.8, 1.86),
    (-.48, 0, .06), (0, 0, .06), (.46, 0, .06),
]):
    obj.rotation_euler.x = pi / 2
    obj.location = at
