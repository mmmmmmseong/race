import * as THREE from 'three';
import { routeArrows, routeGates, type RouteArrow, type RouteData } from '../world/route.ts';

const GATE_COLOR = 0x39ff6a;
const FINISH_COLOR = 0xffd84a;
/** 다음 고리 뒤에 있는 고리의 불투명도 */
const LATER_GATE_OPACITY = 0.3;
const ARROW_SPACING = 12;
const ARROW_NEXT_COLOR = new THREE.Color(0x39ff6a);
const ARROW_LATER_COLOR = new THREE.Color(0x1d6b34);

/** 경로 안내: 도로 위에 세운 반원 고리와 바닥 화살표. 지난 고리와 지난 구간 화살표는 감춘다 */
export class RaceView {
  readonly root = new THREE.Group();
  private readonly rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[];
  private readonly arrows: RouteArrow[];
  private readonly arrowMesh: THREE.InstancedMesh;

  constructor(route: RouteData) {
    const gates = routeGates(route);
    // 로우폴리 반원(위쪽 절반만). 양 끝이 바닥에 닿는다
    const ringGeo = new THREE.TorusGeometry(route.gateRadius, 0.5, 6, 20, Math.PI);
    this.rings = gates.map((g, i) => {
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: i === gates.length - 1 ? FINISH_COLOR : GATE_COLOR, transparent: true }),
      );
      ring.position.set(g.x, 0, g.z);
      ring.rotation.y = Math.atan2(g.dirX, g.dirZ); // 고리 면이 진행 방향을 바라보게 한다
      this.root.add(ring);
      return ring;
    });

    this.arrows = routeArrows(route, ARROW_SPACING);
    this.arrowMesh = new THREE.InstancedMesh(
      chevronGeometry(),
      new THREE.MeshBasicMaterial({
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      this.arrows.length,
    );
    this.arrowMesh.frustumCulled = false;
    this.root.add(this.arrowMesh);
    this.setProgress(0);
  }

  /** @param next 다음에 통과할 고리 번호. 고리 수와 같으면 완주 */
  setProgress(next: number): void {
    this.rings.forEach((ring, i) => {
      ring.visible = i >= next;
      ring.material.opacity = i === next ? 1 : LATER_GATE_OPACITY;
    });

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    let count = 0;
    for (const a of this.arrows) {
      if (a.leg < next) continue;
      q.setFromAxisAngle(up, Math.atan2(a.dirX, a.dirZ));
      this.arrowMesh.setMatrixAt(count, m.compose(pos.set(a.x, 0.03, a.z), q, one));
      // 출발 전에는 출발 고리 다음 구간을 바로 다음 구간으로 친다
      this.arrowMesh.setColorAt(count, a.leg === Math.max(next, 1) ? ARROW_NEXT_COLOR : ARROW_LATER_COLOR);
      count++;
    }
    this.arrowMesh.count = count;
    this.arrowMesh.instanceMatrix.needsUpdate = true;
    if (this.arrowMesh.instanceColor) this.arrowMesh.instanceColor.needsUpdate = true;
  }
}

/** 바닥에 눕힌 꺾쇠(>) 모양. +Z 쪽을 가리킨다 */
function chevronGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape([
    new THREE.Vector2(0, 3.5),
    new THREE.Vector2(4, -0.5),
    new THREE.Vector2(4, -3.5),
    new THREE.Vector2(0, 0.5),
    new THREE.Vector2(-4, -3.5),
    new THREE.Vector2(-4, -0.5),
  ]);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2); // 모양의 +Y를 +Z로 눕힌다
  return geo;
}
