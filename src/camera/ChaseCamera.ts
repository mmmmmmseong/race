import * as THREE from 'three';
import type { Vec3 } from '../physics/types.ts';
import type { DriftShake } from './DriftShake.ts';

// 3인칭 추적 카메라. 1인칭(FirstPersonCamera)과 V 키로 전환한다.

const BASE_DISTANCE = 7;
const HIGH_SPEED_DISTANCE = 9.5;
const BASE_HEIGHT = 3;
const HIGH_SPEED_HEIGHT = 2.2;
const LOOK_AHEAD = 4;
const LOOK_HEIGHT = 1;
const BASE_FOV = 68;
const HIGH_SPEED_FOV = 90;
/** 이 속도(m/s)에서 속도 반응이 최대가 된다 */
const REACTION_SPEED = 55;
/** 속도 반응(FOV, 거리)이 따라가는 빠르기(1/s) */
const SPEED_RATE = 3;
/** 회전이 차량 방향을 따라가는 빠르기(1/s). 작을수록 부드럽고 늦다 */
const YAW_RATE = 8;
/** 차체 방향 대신 이동 방향을 바라보는 비율. 미끄러질 때 차체가 비스듬히 보인다 */
const VELOCITY_HEADING_WEIGHT = 0.35;
/** 이 전진 속도(m/s) 이상에서만 이동 방향을 반영한다 */
const VELOCITY_HEADING_MIN_SPEED = 3;
/** 가속도(m/s²)당 카메라가 뒤로 밀리는 거리(m). 감속하면 앞으로 쏠린다 */
const ACCEL_PUSH = 0.08;
const MAX_ACCEL_PUSH = 1.5;
const ACCEL_RATE = 4;
/** 최고 반응 속도에서의 흔들림 진폭(m) */
const SHAKE_AMPLITUDE = 0.008;

export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly forward = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private yaw = 0;
  private speedFactor = 0;
  private accelPush = 0;
  private pushTarget = 0;
  private readonly prevVelocity = new THREE.Vector3();
  private sinceVelocityChange = 0;
  private time = 0;
  private initialized = false;

  private readonly shake: DriftShake;

  constructor(camera: THREE.PerspectiveCamera, shake: DriftShake) {
    this.camera = camera;
    this.shake = shake;
  }

  /** 다른 시점에서 돌아올 때 지난 회전·가속 상태를 버리고 차량 뒤에서 바로 시작한다 */
  reset(): void {
    this.initialized = false;
    this.accelPush = this.pushTarget = 0;
  }

  /** 흔들림(DriftShake)은 호출 전에 이번 프레임으로 갱신해 둔다 */
  update(target: THREE.Object3D, velocity: Vec3, dt: number): void {
    // 차체 롤/피치는 무시하고 요(yaw)만 따라간다
    this.forward.set(1, 0, 0).applyQuaternion(target.quaternion);
    const carYaw = Math.atan2(-this.forward.z, this.forward.x);
    const v = new THREE.Vector3(velocity.x, 0, velocity.z);

    if (!this.initialized) {
      this.yaw = carYaw;
      this.prevVelocity.copy(v);
      this.initialized = true;
    }

    let targetYaw = carYaw;
    const forwardSpeed = v.x * Math.cos(carYaw) - v.z * Math.sin(carYaw);
    if (forwardSpeed > VELOCITY_HEADING_MIN_SPEED) {
      const velocityYaw = Math.atan2(-v.z, v.x);
      targetYaw += wrapAngle(velocityYaw - carYaw) * VELOCITY_HEADING_WEIGHT;
    }
    this.yaw += wrapAngle(targetYaw - this.yaw) * smoothing(YAW_RATE, dt);

    const speedTarget = Math.min(v.length() / REACTION_SPEED, 1);
    this.speedFactor += (speedTarget - this.speedFactor) * smoothing(SPEED_RATE, dt);

    // 속도는 물리 스텝마다만 바뀌므로, 바뀐 시점 사이의 시간으로 가속도를 구한다
    this.sinceVelocityChange += dt;
    if (!v.equals(this.prevVelocity) && this.sinceVelocityChange > 0) {
      const accel = (forwardSpeed - this.prevForwardSpeed(carYaw)) / this.sinceVelocityChange;
      this.pushTarget = THREE.MathUtils.clamp(accel * ACCEL_PUSH, -MAX_ACCEL_PUSH, MAX_ACCEL_PUSH);
      this.prevVelocity.copy(v);
      this.sinceVelocityChange = 0;
    }
    this.accelPush += (this.pushTarget - this.accelPush) * smoothing(ACCEL_RATE, dt);

    const s = this.speedFactor;
    const distance = THREE.MathUtils.lerp(BASE_DISTANCE, HIGH_SPEED_DISTANCE, s) + this.accelPush;
    const height = THREE.MathUtils.lerp(BASE_HEIGHT, HIGH_SPEED_HEIGHT, s);
    const fx = Math.cos(this.yaw);
    const fz = -Math.sin(this.yaw);

    this.time += dt;
    const shake = SHAKE_AMPLITUDE * s * s;
    const t = this.time;
    this.camera.position.set(
      target.position.x - fx * distance + shake * Math.sin(t * 37) * fz,
      target.position.y + height + shake * (Math.sin(t * 43) + Math.sin(t * 29)) * 0.5,
      target.position.z - fz * distance - shake * Math.sin(t * 37) * fx,
    );
    this.look.set(
      target.position.x + fx * LOOK_AHEAD,
      target.position.y + LOOK_HEIGHT,
      target.position.z + fz * LOOK_AHEAD,
    );
    this.camera.lookAt(this.look);
    this.shake.apply(this.camera);

    const fov = THREE.MathUtils.lerp(BASE_FOV, HIGH_SPEED_FOV, s);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private prevForwardSpeed(carYaw: number): number {
    return this.prevVelocity.x * Math.cos(carYaw) - this.prevVelocity.z * Math.sin(carYaw);
  }
}

/** 프레임레이트와 무관한 지수 보간 계수 */
function smoothing(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
