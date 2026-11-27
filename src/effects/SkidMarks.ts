import * as THREE from 'three';
import type { VehicleState } from '../physics/types.ts';
import type { VehicleConfig } from '../vehicle/config.ts';

/** 한 번에 남길 수 있는 자국 조각 수. 넘으면 오래된 것부터 덮어쓴다 */
const MAX_SEGMENTS = 6000;
/** 자국 조각 최소 길이(m) */
const MIN_SEGMENT_LENGTH = 0.15;
/** 이 길이(m)보다 멀리 떨어지면 이어 그리지 않는다 */
const MAX_SEGMENT_LENGTH = 3;
/** 접촉점 옆미끄럼 속도(m/s)가 이 값부터 자국이 생겨 범위만큼 커지면 가장 진해진다 */
const SLIP_THRESHOLD = 5;
const SLIP_RANGE = 6;
/** 사이드브레이크로 잠긴 뒷바퀴 자국 세기와 최소 속도(m/s) */
const BRAKE_INTENSITY = 0.6;
const BRAKE_MIN_SPEED = 4;
const MAX_OPACITY = 0.85;
/** 지면과 겹쳐 깜빡이지 않도록 띄우는 높이(m) */
const LIFT = 0.02;
const VERTS_PER_SEGMENT = 6;

interface Trail {
  /** 직전 조각 끝의 좌우 가장자리. 없으면 새 자국을 시작한다 */
  left: THREE.Vector3 | null;
  right: THREE.Vector3 | null;
  last: THREE.Vector3 | null;
}

const MARK_COLOR = new THREE.Color(0.05, 0.05, 0.05);
const MARK_HIGHLIGHT_COLOR = new THREE.Color(0xc0392b);

/** 바퀴가 미끄러진 자리에 타이어 자국을 남긴다. 물리 상태 스냅샷만 읽는다. */
export class SkidMarks {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly halfWidth: number;
  private readonly trails: Trail[];
  /** 사이드브레이크가 잠그는 바퀴(조향하지 않는 바퀴) */
  private readonly locked: boolean[];
  private next = 0;
  private dirty = false;

  // 계산용 임시 객체
  private readonly rotation = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly spin = new THREE.Vector3();
  private readonly axle = new THREE.Vector3();
  private readonly point = new THREE.Vector3();

  constructor(config: VehicleConfig) {
    this.halfWidth = config.wheelWidth / 2;
    this.trails = config.wheels.map(() => ({ left: null, right: null, last: null }));
    this.locked = config.wheels.map((w) => !w.steered);

    this.positions = new Float32Array(MAX_SEGMENTS * VERTS_PER_SEGMENT * 3);
    this.colors = new Float32Array(MAX_SEGMENTS * VERTS_PER_SEGMENT * 4);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);

    this.mesh = new THREE.Mesh(
      this.geometry,
      // 정점 색은 흰색과 투명도만 담고, 자국 색은 재질 색으로 정한다
      new THREE.MeshBasicMaterial({
        color: MARK_COLOR,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    // 자국이 맵 전체에 흩어지므로 시야 판정을 하지 않는다
    this.mesh.frustumCulled = false;
  }

  /** 아스키 화면에서는 검은 자국이 공백으로 사라지므로 어두운 붉은색으로 그린다 */
  setHighlight(on: boolean): void {
    this.mesh.material.color.copy(on ? MARK_HIGHLIGHT_COLOR : MARK_COLOR);
  }

  /** 물리 스텝마다 호출한다. braking은 사이드브레이크 입력 여부 */
  update(state: VehicleState, braking: boolean): void {
    this.rotation.set(state.rotation.x, state.rotation.y, state.rotation.z, state.rotation.w);
    const w = state.angularVelocity;
    this.spin.set(w.x, w.y, w.z);
    const brakeSkid = braking && Math.abs(state.forwardSpeed) > BRAKE_MIN_SPEED ? BRAKE_INTENSITY : 0;

    state.wheels.forEach((wheel, i) => {
      const trail = this.trails[i];
      if (!wheel.contactPoint) {
        trail.left = trail.right = trail.last = null;
        return;
      }
      this.point.set(wheel.contactPoint.x, wheel.contactPoint.y + LIFT, wheel.contactPoint.z);

      // 접촉점 속도 = 차체 속도 + ω × (접촉점 - 차체 중심)
      this.offset.set(
        wheel.contactPoint.x - state.position.x,
        wheel.contactPoint.y - state.position.y,
        wheel.contactPoint.z - state.position.z,
      );
      this.velocity.crossVectors(this.spin, this.offset);
      this.velocity.x += state.linearVelocity.x;
      this.velocity.y += state.linearVelocity.y;
      this.velocity.z += state.linearVelocity.z;
      // 차축(+Z)을 조향각만큼 위 축으로 돌린 뒤 월드로 옮긴다
      this.axle.set(Math.sin(wheel.steering), 0, Math.cos(wheel.steering)).applyQuaternion(this.rotation);
      const slipSpeed = Math.abs(this.velocity.dot(this.axle));
      const lockSkid = this.locked[i] ? brakeSkid : 0;
      const intensity = Math.max(lockSkid, THREE.MathUtils.clamp((slipSpeed - SLIP_THRESHOLD) / SLIP_RANGE, 0, 1));

      if (intensity <= 0) {
        trail.left = trail.right = trail.last = null;
        return;
      }
      if (!trail.last) {
        trail.last = this.point.clone();
        return;
      }
      const length = trail.last.distanceTo(this.point);
      if (length < MIN_SEGMENT_LENGTH) return;
      if (length > MAX_SEGMENT_LENGTH) {
        trail.left = trail.right = null;
        trail.last.copy(this.point);
        return;
      }
      this.addSegment(trail, this.point, intensity * MAX_OPACITY);
    });
  }

  /** 렌더 직전에 호출해 바뀐 정점을 GPU로 올린다 */
  flush(): void {
    if (!this.dirty) return;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.dirty = false;
  }

  private addSegment(trail: Trail, end: THREE.Vector3, opacity: number): void {
    const start = trail.last!;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const len = Math.hypot(dx, dz) || 1;
    // 진행 방향의 왼쪽 수평 방향. 아래 삼각형 순서와 함께 면이 위(+Y)를 향하게 한다
    const sx = (dz / len) * this.halfWidth;
    const sz = (-dx / len) * this.halfWidth;

    const startLeft = trail.left ?? new THREE.Vector3(start.x + sx, start.y, start.z + sz);
    const startRight = trail.right ?? new THREE.Vector3(start.x - sx, start.y, start.z - sz);
    const endLeft = new THREE.Vector3(end.x + sx, end.y, end.z + sz);
    const endRight = new THREE.Vector3(end.x - sx, end.y, end.z - sz);

    const base = this.next * VERTS_PER_SEGMENT;
    [startLeft, startRight, endRight, startLeft, endRight, endLeft].forEach((v, k) => {
      this.positions.set([v.x, v.y, v.z], (base + k) * 3);
      this.colors.set([1, 1, 1, opacity], (base + k) * 4);
    });

    this.next = (this.next + 1) % MAX_SEGMENTS;
    const drawn = this.geometry.drawRange.count / VERTS_PER_SEGMENT;
    if (drawn < MAX_SEGMENTS) this.geometry.setDrawRange(0, (drawn + 1) * VERTS_PER_SEGMENT);
    this.dirty = true;

    trail.left = endLeft;
    trail.right = endRight;
    trail.last!.copy(end);
  }
}
