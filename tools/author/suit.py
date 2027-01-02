"""Insulated jacket and rolled exchanger vanes, in the Warden's Y-up bind frame."""
import sys
from math import sin, cos, pi, exp, copysign, tau
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cwmesh import export


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)


def make(name, verts, faces, uv, colour):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*colour, 1)
    mesh.materials.append(mat)
    layer = mesh.uv_layers.new(name="Pattern, metres")
    for loop in mesh.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    for p in mesh.polygons:
        p.use_smooth = True
    return obj


def curve(keys, t):
    """Catmull-Rom through the bind cage, including its eased ends."""
    i = next(i for i in range(len(keys) - 1) if t <= keys[i + 1][0])
    a, b, c, d = keys[max(0, i - 1)], keys[i], keys[i+1], keys[min(len(keys)-1, i+2)]
    f = (t - b[0]) / (c[0] - b[0])
    return [q + 0.5*f*(r-p + f*(2*p-5*q+4*r-s + f*(3*q-p-3*r+s)))
            for p, q, r, s in list(zip(a, b, c, d))[1:]]


def fade(lo, hi, x):
    q = min(1, max(0, (x-lo)/(hi-lo)))
    return q*q*(3-2*q)


def pad(u, v):
    # The same bias-cut pattern as the stitch map, with a softer shoulder
    # on the silhouette. A strand of yarn pulls down both adjacent panels.
    a, b = (u+v)*pi/.11, (u-v)*pi/.11
    return .011 * (abs(sin(a)*sin(b))**.57 - .28)


def panel(name, n, rows, sample, closed=False):
    verts, faces, uv = [], [], []
    for j, t in enumerate(rows):
        for i in range(n+1):
            p, q = sample(i/n, t)
            verts.append(p)
            uv.append(q)
            if j and i:
                k = len(verts)-1
                a, b, c = k-n-2, k-n-1, k-1
                # Follow the low line of a fold, keeping the peaks plump.
                if (i+j) % 2:
                    faces.extend(((a,c,b), (b,c,k)))
                else:
                    faces.extend(((a,c,k), (a,k,b)))
    if closed:
        k = len(verts)-1
        verts.append((-.01,.061,0))
        uv.append((.275,.38))
        for i in range(k-n, k):
            faces.append((i,k+1,i+1))
    return make(name, verts, faces, uv, (.31,.25,.16))


# Width across the arm, front, back, centre. Tight rows where the band
# compresses the loft. The elbow gathers below it on a slight bias.
arm = [(0,-.285,.057,.062,.062,0),(.32,-.18,.0785,.0837,.085,0),
       (.62,-.08,.0889,.0927,.0953,0),(.85,0,.0927,.1005,.103,-.002),
       (1,.055,.0644,.0773,.0799,-.01)]


def sleeve(u, t):
    y, width, front, back, x = curve(arm, t)
    a = (u-.5)*tau
    d = abs(y+.1468)
    loose = fade(.012,.023,d)
    # Directional creases radiating from the buckle under tension.
    bias = sin(2*a+.4) * .012 + sin(3*a-1.3)*.005
    s = .55*u + .006*sin(24*t+2*a)
    h = y+.299 + loose*(.54*bias + .005*sin(31*t+a))
    hem = .009*exp(-((d-.028-.45*bias)/.012)**2)
    fold = .005*sin(132*y+120*bias) - .008*exp(-((y+.213-bias)/.007)**2)
    r = -.003 + loose * (.004 + pad(s,h) + hem + fold) * fade(.25,.21,abs(y))
    return (x+(width+r)*cos(a),y,((front if sin(a)>0 else back)+r)*sin(a)), (s,h)


# Cuirass station, height, fore-aft offset, half-width, front/back radii,
# exponent. Leave the edge inside the steel and raise only the open flank.
cage = [(0,1.17,-.004,.2215,.1675,.1654,2.7),(.35,1.3,-.006,.284,.21,.1944,2.8),
        (.68,1.42,-.008,.292,.206,.1987,2.8),(1,1.54,-.006,.222,.155,.1594,2.4)]


def side(u, t):
    y, z, width, front, back, n = curve(cage, t)
    a = (u-.5)*124*pi/180
    d = min(abs(y-1.235),abs(y-1.315))
    loose = fade(.014,.027,d)
    s = .485*u + .011*sin(3*a+16*t)
    h = y-1.158 + .016*sin(5*a+t*4)*loose
    roll = .006*exp(-((d-.031)/.013)**2) + .004*sin(118*h+s*23)
    r = -.004 + loose*(.005 + roll + pad(s,h))*fade(1.02,.68,abs(a))
    return ((width+r)*cos(a)**(2/n),y,z+copysign((front if a>0 else back)+r,a)*abs(sin(a))**(2/n)),(s,h)


def vane():
    # A stamped copper heat sink with a folded leading edge. +X outboard.
    # The crown breaks into a flattened outer ear to key into the side rail.
    profile = [(-.051,.043),(.048,.043),(.053,.033),(.053,-.038),(.045,-.053),
               (.028,-.063),(-.018,-.067),(-.043,-.059),(-.052,-.044)]
    verts, faces, uv = [], [], []
    n = len(profile)
    for j, (rise, shrink) in enumerate([(-.003,.94),(-.002,1),(.002,1),(.003,.94)]):
        for i,(x,z) in enumerate(profile):
            y = rise + .13*min(0,z+.036) + .032*x
            verts.append((shrink*x,y,shrink*z))
            uv.append((x,z))
            if j:
                a = i + n*(j-1)
                b = (i+1)%n + n*(j-1)
                faces.append((a,b,b+n,a+n))
    faces.extend([tuple(reversed(range(n))), tuple(range(n*3,n*4))])
    return make("Copper return", verts, faces, uv, (.65,.29,.085))


upper = panel("Tensioned sleeve",40,[0,.1,.145,.18,.21,.245,.28,.312,.338,.36,.379,.398,
              .42,.442,.46,.48,.5,.525,.56,.595,.63,.665,.71,.755,.8,.85,.9,.95,1],sleeve,True)
flank = panel("Gusset",22,[.02,.062,.096,.121,.14,.176,.21,.232,.256,.284,.31,.334,
              .355,.391,.429,.452,.48,.519,.56,.605,.65,.7,.75,.805,.86],side)
fin = vane()
export('player/suit.js', dict(jacketSleeve=upper, jacketFlank=flank, copperVane=fin))

# Arrange the swatches and the vanes after export for inspection.
upper.location = (-.23,.1,0)
flank.location = (-.2,-1.335,0)
flank.rotation_euler.y = -1.2
for i in range(11):
    o = fin if i == 0 else fin.copy()
    if i:
        bpy.context.collection.objects.link(o)
    o.location = (.285,.023*(i-5),0)
    o.rotation_euler.x = .22
for obj in bpy.context.scene.objects:
    obj.select_set(False)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        area.spaces.active.region_3d.view_distance = 1.05
        area.spaces.active.shading.color_type = 'MATERIAL'
