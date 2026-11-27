import * as THREE from 'three';
import type { VehicleState } from '../physics/types.ts';
import type { VehicleConfig } from '../vehicle/config.ts';
import { Cockpit } from './Cockpit.ts';

/** 물리 상태 스냅샷을 받아 차량 모델을 갱신한다. 물리 엔진에는 의존하지 않는다. */
export class VehicleView {
  readonly root = new THREE.Group();
  private readonly config: VehicleConfig;
  private readonly wheels: { pivot: THREE.Group; spin: THREE.Object3D }[] = [];
  private readonly prevPos = new THREE.Vector3();
  private readonly currPos = new THREE.Vector3();
  private readonly prevRot = new THREE.Quaternion();
  private readonly currRot = new THREE.Quaternion();
  private state: VehicleState | null = null;
  private readonly cockpit: Cockpit;
  /** 하중 이동에 따라 기우는 차체(바퀴 제외) */
  private readonly body = new THREE.Group();
  private readonly bodyMat = new THREE.MeshStandardMaterial({ color: 0xb02a2a, roughness: 0.5 });
  private readonly cabinMat = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.3 });

  /** 어두운 면이 공백으로 사라지는 아스키 화면에서도 차가 보이도록 스스로 빛나게 한다 */
  setHighlight(on: boolean): void {
    this.bodyMat.emissive.setHex(on ? 0x992222 : 0);
    this.cabinMat.emissive.setHex(on ? 0x4a6a8a : 0);
  }

  constructor(config: VehicleConfig) {
    this.config = config;
    this.cockpit = new Cockpit(config);
    const h = config.chassisHalfExtents;
    const k = config.cockpit;

    // 외형 차체 밑면은 바퀴 윗부분 높이에 둬 바퀴가 보이게 한다. 충돌 박스와는 별개다
    const bodyBottom = config.wheels[0].position.y - config.wheelRadius * 0.4;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(h.x * 2, h.y - bodyBottom, h.z * 2),
      this.bodyMat,
    );
    body.position.y = (h.y + bodyBottom) / 2;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(k.cabinFrontX - k.cabinRearX, k.roofY - h.y, h.z * 1.8),
      this.cabinMat,
    );
    cabin.position.set((k.cabinFrontX + k.cabinRearX) / 2, (k.roofY + h.y) / 2, 0);
    for (const m of [body, cabin]) {
      m.castShadow = true;
      this.body.add(m);
    }
    this.root.add(this.body);

    const wheelGeo = new THREE.CylinderGeometry(config.wheelRadius, config.wheelRadius, config.wheelWidth, 20);
    wheelGeo.rotateX(Math.PI / 2); // 원통 축을 차축(Z)에 맞춘다
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
    const hubGeo = new THREE.BoxGeometry(config.wheelRadius * 1.2, config.wheelRadius * 0.25, config.wheelWidth * 1.05);
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x999999 });

    for (const w of config.wheels) {
      const pivot = new THREE.Group();
      pivot.position.set(w.position.x, w.position.y, w.position.z);
      const spin = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, wheelMat);
      tire.castShadow = true;
      spin.add(tire, new THREE.Mesh(hubGeo, hubMat)); // 허브는 회전을 보이게 한다
      pivot.add(spin);
      this.root.add(pivot);
      this.wheels.push({ pivot, spin });
    }

    this.root.add(this.cockpit.group);
    this.cockpit.group.visible = false;
  }

  /** 1인칭에서만 보이는 실내 요소를 켜고 끈다 */
  setCockpitVisible(visible: boolean): void {
    this.cockpit.group.visible = visible;
  }

  /** @param amount 조향량(-1 ~ 1, 왼쪽이 양수) */
  updateCockpit(amount: number, speed: number, dt: number): void {
    this.cockpit.update(amount, speed, dt);
  }

  /**
   * 하중 이동을 차체 기울기로 보여 준다. 가속하면 앞이 들리고 제동하면 숙이며, 코너에서는 바깥으로 기운다.
   * @param forward 전방 가속도(m/s²)
   * @param left 왼쪽 가속도(m/s²)
   */
  setBodyTilt(forward: number, left: number): void {
    const k = this.config.loadTransfer;
    this.body.rotation.z = THREE.MathUtils.clamp(forward * k.visualPitch, -k.maxVisualTilt, k.maxVisualTilt);
    this.body.rotation.x = THREE.MathUtils.clamp(left * k.visualRoll, -k.maxVisualTilt, k.maxVisualTilt);
  }

  /** 물리 스텝 직후 호출한다 */
  pushState(state: VehicleState): void {
    if (!this.state) {
      this.currPos.copy(state.position);
      this.currRot.copy(state.rotation);
    }
    this.prevPos.copy(this.currPos);
    this.prevRot.copy(this.currRot);
    this.currPos.copy(state.position);
    this.currRot.copy(state.rotation);
    this.state = state;
  }

  /** 렌더 직전에 이전/현재 물리 상태 사이를 보간한다 */
  update(alpha: number): void {
    if (!this.state) return;
    this.root.position.lerpVectors(this.prevPos, this.currPos, alpha);
    this.root.quaternion.slerpQuaternions(this.prevRot, this.currRot, alpha);

    this.state.wheels.forEach((ws, i) => {
      const { pivot, spin } = this.wheels[i];
      const base = this.config.wheels[i].position;
      pivot.position.y = base.y - ws.suspensionLength;
      pivot.rotation.y = ws.steering;
      spin.rotation.z = -ws.rotation;
    });
  }
}

