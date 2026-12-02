// Small helper to merge many simple shapes into one BufferGeometry (few draw calls).
import * as THREE from 'three';

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
export const UNIT_SPHERE = new THREE.SphereGeometry(1, 12, 8).toNonIndexed();
export const UNIT_HEMI = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
export const UNIT_ICO = new THREE.IcosahedronGeometry(1, 1);
const cylCache = new Map();
export function unitCyl(seg = 10, top = 1) {
  const k = seg + '_' + top;
  if (!cylCache.has(k)) cylCache.set(k, new THREE.CylinderGeometry(top, 1, 1, seg).toNonIndexed());
  return cylCache.get(k);
}
let half;
export function halfCyl() {
  if (!half) half = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true, 0, Math.PI).toNonIndexed();
  return half;
}

const _m = new THREE.Matrix4(), _nm = new THREE.Matrix3(), _q = new THREE.Quaternion();
const _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const _c = new THREE.Color();
const flat = new WeakMap();
const col = (c) => (c instanceof THREE.Color ? c : _c.set(c));

export class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  get empty() { return this.p.length === 0; }

  // a,b,c,d counter-clockwise seen from the front
  quad(a, b, c, d, uv, color) {
    const k = col(color);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [a, b, c, a, c, d], U = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]];
    for (let i = 0; i < 6; i++) {
      this.p.push(P[i][0], P[i][1], P[i][2]); this.n.push(nx, ny, nz);
      this.u.push(U[i][0], U[i][1]); this.c.push(k.r, k.g, k.b);
    }
  }
  // vertical wall from (x0,z0) to (x1,z1), seen from outside left->right
  wall(x0, z0, x1, z1, y0, y1, u0, u1, v0, v1, color = '#fff') {
    this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], color);
  }
  // quad with a colour per corner
  quadC(a, b, c, d, uv, ca, cb, cc, cd) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [a, b, c, a, c, d], U = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]], C = [ca, cb, cc, ca, cc, cd];
    for (let i = 0; i < 6; i++) {
      this.p.push(P[i][0], P[i][1], P[i][2]); this.n.push(nx, ny, nz);
      this.u.push(U[i][0], U[i][1]); this.c.push(C[i].r, C[i].g, C[i].b);
    }
  }
  // wall darkened toward the ground (fake ambient occlusion)
  // also darkens the top (roof-line rain stains); dirt = 0..1
  wallAO(x0, z0, x1, z1, y0, y1, u0, u1, v0, v1, color, ao = 0.55, aoH = 2.5, dirt = 0.3) {
    const base = new THREE.Color(color), bot = base.clone().multiplyScalar(ao), roof = base.clone().multiplyScalar(1 - 0.45 * dirt);
    const H = y1 - y0, vAt = (y) => v0 + ((y - y0) / H) * (v1 - v0);
    const ys = [y0, Math.min(y1, y0 + aoH)];
    const topH = Math.min(H * 0.5, 3 + 4 * dirt);
    if (y1 - topH > ys[1] + 0.01) ys.push(y1 - topH);
    if (y1 > ys[ys.length - 1] + 0.01) ys.push(y1);
    const colAt = (y) => {
      if (y <= y0 + aoH) return bot.clone().lerp(base, Math.min(1, (y - y0) / aoH));
      if (y >= y1 - topH) return base.clone().lerp(roof, (y - (y1 - topH)) / topH);
      return base.clone();
    };
    for (let i = 1; i < ys.length; i++) {
      const a = ys[i - 1], b = ys[i], ca = colAt(a), cb = colAt(b);
      this.quadC([x0, a, z0], [x1, a, z1], [x1, b, z1], [x0, b, z0], [[u0, vAt(a)], [u1, vAt(a)], [u1, vAt(b)], [u0, vAt(b)]], ca, ca, cb, cb);
    }
  }
  // copy a finished (non-indexed, coloured) geometry in, transformed
  append(g, x, y, z, ry = 0, rx = 0) {
    _e.set(rx, ry, 0, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(1, 1, 1);
    _m.compose(_p, _q, _s); _nm.getNormalMatrix(_m);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyNormalMatrix(_nm); this.n.push(_v.x, _v.y, _v.z);
      this.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      this.c.push(C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1);
    }
  }
  // up-facing rectangle with world-space UVs
  floor(x0, z0, x1, z1, y, color = '#fff', s = 0.25) {
    this.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0],
      [[x0 * s, z0 * s], [x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s]], color);
  }
  geom(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, order = 'XYZ') {
    if (g.index) { if (!flat.has(g)) flat.set(g, g.toNonIndexed()); g = flat.get(g); }
    _e.set(rx, ry, rz, order); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s); _nm.getNormalMatrix(_m);
    const k = col(color), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyNormalMatrix(_nm); this.n.push(_v.x, _v.y, _v.z);
      this.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); this.c.push(k.r, k.g, k.b);
    }
  }
  box(w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
    this.geom(UNIT_BOX, color, x, y, z, rx, ry, rz, w, h, d, order);
  }
  // down-facing triangle
  triDown(A, B, C, color) {
    const ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
    if (ny > 0) { const t = B; B = C; C = t; }
    this.quad(A, B, C, C, [[0, 0], [0, 0], [0, 0], [0, 0]], color);
  }
  // thin horizontal slab sticking out of a wall: top, bottom, front. (cx,cz) on the wall, d = along wall, n = outward
  slab(cx, y, cz, dx, dz, nx, nz, w, depth, thick, color) {
    const P = (a, o) => [cx + dx * a + nx * o, 0, cz + dz * a + nz * o];
    const c = [P(-w / 2, 0), P(w / 2, 0), P(w / 2, depth), P(-w / 2, depth)];
    const at = (p, yy) => [p[0], yy, p[2]];
    this.tri(at(c[0], y + thick), at(c[1], y + thick), at(c[2], y + thick), color); this.tri(at(c[0], y + thick), at(c[2], y + thick), at(c[3], y + thick), color);
    this.triDown(at(c[0], y), at(c[1], y), at(c[2], y), color); this.triDown(at(c[0], y), at(c[2], y), at(c[3], y), color);
    this.panel(cx + nx * depth, y + thick / 2, cz + nz * depth, dx, dz, w, thick, color);
  }
  // vertical rectangle centred at (cx,cy,cz), width along d, facing n = (-dz, dx); twoSided adds the back
  panel(cx, cy, cz, dx, dz, w, h, color, twoSided = false) {
    const x0 = cx - dx * w / 2, z0 = cz - dz * w / 2, x1 = cx + dx * w / 2, z1 = cz + dz * w / 2;
    this.wall(x0, z0, x1, z1, cy - h / 2, cy + h / 2, 0, 0, 0, 0, color);
    if (twoSided) this.wall(x1, z1, x0, z0, cy - h / 2, cy + h / 2, 0, 0, 0, 0, color);
  }
  // up-facing triangle regardless of input winding; uv = world xz * s
  tri(A, B, C, color, s = 0.25) {
    const ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
    if (ny < 0) { const t = B; B = C; C = t; }
    this.quad(A, B, C, C, [[A[0] * s, A[2] * s], [B[0] * s, B[2] * s], [C[0] * s, C[2] * s], [C[0] * s, C[2] * s]], color);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(this.n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(this.u), 2));
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(this.c), 3));
    g.computeBoundingSphere();
    return g;
  }
}
