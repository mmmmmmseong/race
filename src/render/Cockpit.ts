import * as THREE from 'three';
import type { VehicleConfig } from '../vehicle/config.ts';

/** 핸들 스프링 세기(1/s²)와 감쇠비. 목표각을 부드럽게 따라가며 한계각에서 끊기지 않게 멈춘다 */
const WHEEL_STIFFNESS = 200;
const WHEEL_DAMPING_RATIO = 0.85;
/** 한계각 근처에서 바깥쪽 최대 각속도가 줄어드는 비율 */
const WHEEL_SLOWDOWN_NEAR_LOCK = 0.75;
/** 중앙으로 돌아올 때의 각속도 배율 */
const WHEEL_RETURN_SPEED_SCALE = 1.3;
/** 이 조향량 이상이면 한계각으로 보고 떨림을 준다 */
const BUZZ_THRESHOLD = 0.97;
/** 이 속도(m/s)에서 떨림이 최대가 된다 */
const BUZZ_FULL_SPEED = 8;
/** 떨림이 켜지고 꺼지는 빠르기(1/s) */
const BUZZ_RATE = 6;
const SUBSTEP = 1 / 240;

const DASH_COLOR = 0x3a3b40;
const TRIM_COLOR = 0x2c2d31;
const HEADLINER_COLOR = 0x9a9893;
const DOOR_COLOR = 0x45464b;
const FLOOR_COLOR = 0x1e1f22;

/** 1인칭에서만 보이는 실내(대시보드, 필러, 지붕, 도어, 룸미러)와 핸들 */
export class Cockpit {
  readonly group = new THREE.Group();
  private readonly config: VehicleConfig;
  private readonly wheel: THREE.Group;
  private angle = 0;
  private velocity = 0;
  private buzz = 0;
  private time = 0;

  constructor(config: VehicleConfig) {
    this.config = config;
    const k = config.cockpit;
    const floorY = config.chassisHalfExtents.y;
    const sideZ = config.chassisHalfExtents.z - 0.08;
    const dash = new THREE.MeshStandardMaterial({ color: DASH_COLOR, roughness: 0.8 });
    const trim = new THREE.MeshStandardMaterial({ color: TRIM_COLOR, roughness: 0.9 });
    const door = new THREE.MeshStandardMaterial({ color: DOOR_COLOR, roughness: 0.85 });
    const headliner = new THREE.MeshStandardMaterial({ color: HEADLINER_COLOR, roughness: 1 });
    const floor = new THREE.MeshStandardMaterial({ color: FLOOR_COLOR, roughness: 1 });

    this.group.add(
      box(dash, [k.dashboardRearX, k.cabinFrontX], [floorY, k.dashboardTopY], [-sideZ, sideZ]),
      // 계기판 덮개
      box(dash, [k.dashboardRearX, k.dashboardRearX + 0.18], [k.dashboardTopY, k.dashboardTopY + 0.06],
        [k.steeringWheel.z - 0.2, k.steeringWheel.z + 0.2]),
      box(floor, [k.cabinRearX, k.dashboardRearX], [floorY, floorY + 0.02], [-sideZ, sideZ]),
      box(headliner, [k.cabinRearX, k.windshieldTopX], [k.roofY - 0.04, k.roofY], [-sideZ - 0.04, sideZ + 0.04]),
      box(door, [k.cabinRearX, k.cabinFrontX], [floorY, k.windowSillY], [-sideZ - 0.06, -sideZ]),
      box(door, [k.cabinRearX, k.cabinFrontX], [floorY, k.windowSillY], [sideZ, sideZ + 0.06]),
    );
    for (const z of [-sideZ, sideZ]) {
      this.group.add(beam(trim, new THREE.Vector3(k.cabinFrontX, k.dashboardTopY, z),
        new THREE.Vector3(k.windshieldTopX, k.roofY - 0.02, z), 0.07));
    }
    // 룸미러
    const mirrorX = k.windshieldTopX + 0.08;
    this.group.add(
      box(dash, [mirrorX - 0.015, mirrorX + 0.015], [k.roofY - 0.16, k.roofY - 0.1], [-0.11, 0.11]),
      box(dash, [mirrorX - 0.01, mirrorX + 0.01], [k.roofY - 0.1, k.roofY - 0.04], [-0.01, 0.01]),
    );

    // 기울기(위로) → 운전석 쪽(-X)을 향하도록 회전 → 핸들 자체 회전(wheel.rotation.z)
    this.wheel = createSteeringWheel(k.steeringWheelRadius);
    const tilt = new THREE.Group();
    tilt.position.set(k.steeringWheel.x, k.steeringWheel.y, k.steeringWheel.z);
    tilt.rotation.z = -k.steeringWheelTilt;
    const facing = new THREE.Group();
    facing.rotation.y = -Math.PI / 2;
    facing.add(this.wheel);
    tilt.add(facing);
    this.group.add(tilt);
  }

  /**
   * @param amount 조향량(-1 ~ 1, 왼쪽이 양수)
   * @param speed 차량 속도(m/s). 한계각 떨림 세기에 쓴다
   */
  update(amount: number, speed: number, dt: number): void {
    const k = this.config.cockpit;
    const max = k.steeringWheelMaxAngle;
    const target = amount * max;
    const damping = 2 * Math.sqrt(WHEEL_STIFFNESS) * WHEEL_DAMPING_RATIO;

    for (let t = 0; t < dt; t += SUBSTEP) {
      const h = Math.min(SUBSTEP, dt - t);
      this.velocity += (WHEEL_STIFFNESS * (target - this.angle) - damping * this.velocity) * h;
      // 바깥으로 돌 때는 한계각에 가까울수록 느려지고, 중앙으로 돌아올 때는 빠르다
      const outward = this.velocity * this.angle > 0;
      const ratio = Math.min(Math.abs(this.angle) / max, 1);
      const limit = outward
        ? k.steeringWheelSpeed * (1 - WHEEL_SLOWDOWN_NEAR_LOCK * ratio * ratio)
        : k.steeringWheelSpeed * WHEEL_RETURN_SPEED_SCALE;
      this.velocity = THREE.MathUtils.clamp(this.velocity, -limit, limit);
      this.angle += this.velocity * h;
    }

    const buzzTarget = Math.abs(amount) >= BUZZ_THRESHOLD ? Math.min(Math.abs(speed) / BUZZ_FULL_SPEED, 1) : 0;
    this.buzz += (buzzTarget - this.buzz) * (1 - Math.exp(-BUZZ_RATE * dt));
    this.time += dt;
    const t = this.time;
    const noise = (Math.sin(t * 47) + 0.6 * Math.sin(t * 83 + 1.3) + 0.3 * Math.sin(t * 131 + 0.7)) / 1.9;
    this.wheel.rotation.z = this.angle + noise * this.buzz * k.steeringWheelBuzz;
  }
}

/** [최소, 최대] 범위로 정한 축 정렬 상자 */
function box(material: THREE.Material, x: number[], y: number[], z: number[]): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]), material);
  mesh.position.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return mesh;
}

/** 두 점을 잇는 정사각 단면의 막대 */
function beam(material: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, thickness: number): THREE.Mesh {
  const dir = to.clone().sub(from);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(dir.length(), thickness, thickness), material);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
  return mesh;
}

/** 로컬 XY 평면에 놓이고 +Z를 향하는 핸들. 림, 허브, 스포크 3개 */
function createSteeringWheel(radius: number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.7 });
  const tube = radius * 0.13;
  group.add(new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 12, 40), mat));

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, tube * 2, 20), mat);
  hub.rotation.x = Math.PI / 2;
  group.add(hub);

  // 좌, 우, 아래 스포크. 위쪽이 비어 있어 회전이 눈에 보인다
  for (const angle of [0, Math.PI, -Math.PI / 2]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius, tube * 1.2, tube * 0.8), mat);
    spoke.position.set((Math.cos(angle) * radius) / 2, (Math.sin(angle) * radius) / 2, 0);
    spoke.rotation.z = angle;
    group.add(spoke);
  }
  return group;
}
