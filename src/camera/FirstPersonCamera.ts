import * as THREE from 'three';
import type { Vec3 } from '../physics/types.ts';
import type { CockpitConfig } from '../vehicle/config.ts';
import type { DriftShake } from './DriftShake.ts';

const FOV = 70;
/** 머리 흔들림과 시선 돌림이 따라가는 빠르기(1/s) */
const SWAY_RATE = 6;
const LOOK_RATE = 5;
const UP = new THREE.Vector3(0, 1, 0);
/** 카메라 기본 시선(-Z)을 차량 전방(+X)으로 돌리는 회전 */
const FACE_FORWARD = new THREE.Quaternion().setFromAxisAngle(UP, -Math.PI / 2);

/**
 * 운전석 1인칭 카메라. 차체에 붙어 차체 회전을 따르고,
 * 가감속·횡G에 머리가 밀리며 회전하는 쪽으로 시선이 조금 돌아간다.
 * 드리프트 중에는 DriftShake로 화면이 흔들린다.
 */
export class FirstPersonCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cockpit: CockpitConfig;
  private readonly eye: THREE.Vector3;
  private readonly sway = new THREE.Vector3();
  private readonly swayTarget = new THREE.Vector3();
  private readonly prevVelocity = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();
  private readonly look = new THREE.Quaternion();
  private readonly shake: DriftShake;
  private sinceVelocityChange = 0;
  private lookYaw = 0;
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera, cockpit: CockpitConfig, shake: DriftShake) {
    this.camera = camera;
    this.cockpit = cockpit;
    this.shake = shake;
    this.eye = new THREE.Vector3(cockpit.eye.x, cockpit.eye.y, cockpit.eye.z);
  }

  /** 다른 시점에서 넘어올 때 지난 흔들림을 버린다 */
  reset(): void {
    this.initialized = false;
    this.sway.set(0, 0, 0);
    this.swayTarget.set(0, 0, 0);
    this.lookYaw = 0;
  }

  /** 흔들림(DriftShake)은 호출 전에 이번 프레임으로 갱신해 둔다 */
  update(target: THREE.Object3D, velocity: Vec3, angularVelocity: Vec3, dt: number): void {
    const k = this.cockpit;
    this.velocity.set(velocity.x, velocity.y, velocity.z);
    if (!this.initialized) {
      this.prevVelocity.copy(this.velocity);
      this.initialized = true;
    }

    // 속도는 물리 스텝마다만 바뀌므로, 바뀐 시점 사이의 시간으로 가속도를 구한다
    this.sinceVelocityChange += dt;
    if (!this.velocity.equals(this.prevVelocity) && this.sinceVelocityChange > 0) {
      this.inverse.copy(target.quaternion).invert();
      // 차체 기준 가속도의 반대로 머리가 밀린다
      this.swayTarget
        .subVectors(this.velocity, this.prevVelocity)
        .divideScalar(this.sinceVelocityChange)
        .applyQuaternion(this.inverse)
        .multiplyScalar(-k.headSway)
        .clampLength(0, k.maxHeadSway);
      this.swayTarget.y = 0;
      this.prevVelocity.copy(this.velocity);
      this.sinceVelocityChange = 0;
    }
    this.sway.lerp(this.swayTarget, 1 - Math.exp(-SWAY_RATE * dt));

    const lookTarget = THREE.MathUtils.clamp(angularVelocity.y * k.lookIntoTurn, -k.maxLookIntoTurn, k.maxLookIntoTurn);
    this.lookYaw += (lookTarget - this.lookYaw) * (1 - Math.exp(-LOOK_RATE * dt));

    target.updateMatrixWorld();
    this.camera.position.copy(this.eye).add(this.sway).applyMatrix4(target.matrixWorld);
    this.look.setFromAxisAngle(UP, this.lookYaw);
    this.camera.quaternion.copy(target.quaternion).multiply(this.look).multiply(FACE_FORWARD);
    this.shake.apply(this.camera);
    if (this.camera.fov !== FOV) {
      this.camera.fov = FOV;
      this.camera.updateProjectionMatrix();
    }
  }
}
