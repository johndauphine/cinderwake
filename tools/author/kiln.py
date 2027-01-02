"""Castings for the Kilnborn. Use a fresh Blender process, as for cast.py."""
import math
from pathlib import Path
import sys

import bpy
import bmesh

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def cast(name, rings, color, closed=False, bevel=0):
    """Solid casting around a series of matching contours, with rounded arrises."""
    n, m = len(rings[0]), len(rings)
    verts = [p for ring in rings for p in ring]
    faces = []
    for j in range(m if closed else m-1):
        a, b = j*n, ((j+1) % m)*n
        for k in range(n):
            l = (k+1) % n
            faces.append((a+k, a+l, b+l, b+k))
    if not closed:
        faces += [tuple(range(n)), tuple(range((m-1)*n, m*n))]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mesh.materials.append(mat)
    uv = mesh.uv_layers.new(name='Kiln')
    for loop in mesh.loops:
        x, y, z = verts[loop.vertex_index]
        uv.data[loop.index].uv = (x + z*.4, y-z*.3)
    for p in mesh.polygons:
        p.use_smooth = True
    if bevel:
        edge = obj.modifiers.new('Burnished rims', 'BEVEL')
        edge.width = bevel
        edge.segments = 1
        edge.angle_limit = math.radians(50)
        edge.harden_normals = True
    weight = obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
    weight.keep_sharp = True
    return obj


def vane():
    # Lantern. A fin folded back along its leading edge. The raised rib
    # turns and dwindles into the tip. The mounting rail runs at x = 0.
    section = [(-1, -.22), (-.99, .23), (-.63, .67), (-.38, .53),
               (.06, .97), (.24, .96), (.93, .16), (1, -.24),
               (.74, -.42), (-.24, -.13), (-.8, -.53)]
    path = [(-.253, -.08, -.09, .012, .009), (-.167, -.023, -.045, .049, .027),
            (-.07, .022, -.01, .066, .052), (.036, .037, 0, .084, .063),
            (.16, .061, -.026, .098, .061), (.246, .077, -.076, .082, .052),
            (.34, .107, -.16, .051, .034), (.426, .163, -.25, .029, .019),
            (.501, .244, -.34, .006, .009)]
    rings = []
    for y, x, z, w, h in path:
        rings.append([(x+u*w, y-.39*u*w, z+h*v-.65*y*u*w) for u,v in section])
    return cast('Lantern | swept celadon vane', rings, (.44, .64, .51))


def caulk():
    # Saint. The broad toe is flat at contact. A relieved web rises over
    # it to the knuckle, distributing the load over two raised cheeks.
    section = [(-.84, 0), (-1, .09), (-.96, .75), (-.75, .97),
               (-.48, 1), (-.36, .84), (.32, .84), (.45, 1),
               (.72, .99), (.97, .74), (1, .1), (.78, 0)]
    rings = []
    for z, w, lower, upper in [(.075, .077, .11, .36), (.185, .105, .058, .373),
                               (.231, .092, .018, .322), (.302, .076, 0, .193),
                               (.358, .081, 0, .138), (.421, .095, 0, .125),
                               (.454, .079, .015, .079)]:
        rings.append([(u*w, lower+v*(upper-lower), z+.018*(1-u*u)) for u,v in section])
    return cast('Saint | cleated toe', rings, (.16, .15, .135))


def chimney():
    # Bellows. The portable chimney draws through a flattened square
    # trumpet. Its rolled lip tapers down at the front to shed the rain.
    section = [(-1, -.61), (-.73, -1), (.72, -1), (1, -.63),
               (1, .63), (.74, 1), (-.71, 1), (-1, .62)]
    rings = []
    for y, r in [(-.122, .105), (-.105, .118), (-.087, .123), (-.082, .114),
                 (-.024, .118), (.052, .139), (.058, .15), (.094, .151),
                 (.103, .142), (.103, .118), (.082, .112), (-.022, .091),
                 (-.122, .084)]:
        rings.append([(u*r, y - v*max(0, y+.03)*.34, v*r*1.09) for u,v in section])
    return cast('Bellows | chimney cowl', rings, (.29, .21, .11), closed=True, bevel=.003)


def splinter():
    # Ceramic cleaved away from a furnace port. A glazed ridge survives
    # on the front face, while the back shears off at an oblique angle.
    section = [(-1, -.56), (-.97, .31), (-.75, .72), (-.23, 1.0),
               (.48, .88), (.92, .54), (1, -.42), (.7, -.85), (-.54, -.89)]
    rings = []
    for y, x, z, w, t, tilt in [(.02, .0, -.007, .069, .028, .004),
                               (-.017, -.003, .004, .078, .034, .003),
                               (-.053, .007, .009, .068, .032, -.009),
                               (-.091, -.002, .023, .055, .029, .009),
                               (-.115, .009, .035, .048, .027, .016),
                               (-.132, .013, .033, .044, .019, .018)]:
        rings.append([(x+u*w, y+u*tilt+v*tilt*.55, z+t*v) for u,v in section])
    return cast('Saint | sheared ceramic', rings, (.64, .59, .48), bevel=.002)


parts = {'vane': vane(), 'caulk': caulk(), 'chimney': chimney(), 'splinter': splinter()}
export('enemies/kiln.js', parts)
# Inspection layout after export. Y is up in the game and Z is up here.
for i, obj in enumerate(parts.values()):
    obj.rotation_euler.x = math.pi/2
    obj.location.x = (i-1.5)*.6
    obj.location.z = .12
    obj.select_set(True)
