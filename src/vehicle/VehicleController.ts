import type { Quat, Vec3, VehiclePhysics, VehicleState } from '../physics/types.ts';
import type { VehicleConfig } from './config.ts';

export interface VehicleInput {
  accelerate: boolean;
  /** 감속, 정지 상태에서는 후진 */
  reverse: boolean;
  /** -1(왼쪽) ~ 1(오른쪽) */
  steer: number;
  /** 사이드브레이크 */
  brake: boolean;
}

/** 이 속도(m/s) 이하이면 정지로 보고 전진/후진을 전환한다 */
const STOP_SPEED = 0.5;
/** 입력이 없을 때 걸리는 엔진 브레이크 비율 */
const COAST_BRAKE = 0.05;
const GRAVITY = 9.81;

// 각도 부호: 위(+Y)에서 볼 때 반시계(왼쪽)가 양수. Rapier 조향각도 같은 부호다.

/**
 * 주행 제어. 드리프트는 아케이드식이다.
 * 브레이크·사이드를 톡 치고 조향하면 들어가고, 안쪽 조향을 유지하는 동안 목표 각을 유지하며 코너를 돈다.
 * 조향을 풀면 펴지며 빠져나오고, 카운터는 더 빨리 펴는 데 쓴다.
 */
export class VehicleController {
  private readonly physics: VehiclePhysics;
  private readonly config: VehicleConfig;
  private steering = 0;
  /** 플레이어 조향 입력에 따른 그립 주행 조향각 */
  private gripSteering = 0;
  private steerRatio = 0;
  private drifting = false;
  /** 드리프트 방향. 왼쪽 코너 +1, 오른쪽 코너 -1 */
  private driftDir = 0;
  private driftTime = 0;
  /** 목표 차체 각(rad, 크기). 입력에 따라 부드럽게 바뀐다 */
  private targetAngle = 0;
  /** 드리프트 중 유지하는 수평 속도(m/s) */
  private driftSpeed = 0;
  /** 브레이크나 사이드를 마지막으로 누른 뒤 지난 시간(s) */
  private sinceBrake = Infinity;
  /** 드리프트가 끝난 뒤 차체를 펴 주는 남은 시간(s) */
  private recoverTime = 0;
  private prevSlip = 0;
  /** 접지력 혼합. 1이면 평소, 0이면 드리프트 */
  private gripBlend = 1;
  /** 차체 기준 가속도(m/s², 하중 이동용으로 걸러 낸 값). 전방, 왼쪽이 양수 */
  private accelForward = 0;
  private accelLeft = 0;
  private prevVelocity: { x: number; z: number } | null = null;
  /** 바퀴별 하중 비율(정지 상태 1) */
  private readonly loadRatios: number[];

  /** 무게중심에서 조향 바퀴 축까지의 전방 거리(m) */
  private readonly frontAxleX: number;
  private readonly wheelbase: number;
  /** 좌우 바퀴 간격(m) */
  private readonly trackWidth: number;

  constructor(physics: VehiclePhysics, config: VehicleConfig) {
    this.physics = physics;
    this.config = config;
    const steered = config.wheels.filter((w) => w.steered);
    const fixed = config.wheels.filter((w) => !w.steered);
    const axleX = (wheels: typeof steered) => wheels.reduce((sum, w) => sum + w.position.x, 0) / wheels.length;
    this.frontAxleX = axleX(steered) - config.centerOfMass.x;
    this.wheelbase = axleX(steered) - axleX(fixed);
    this.loadRatios = config.wheels.map(() => 1);
    const zs = config.wheels.map((w) => w.position.z);
    this.trackWidth = Math.max(...zs) - Math.min(...zs);
  }

  /** 하중 이동용 차체 기준 가속도(m/s²). 전방, 왼쪽이 양수 */
  get bodyAccel(): { forward: number; left: number } {
    return { forward: this.accelForward, left: this.accelLeft };
  }

  /** 차체 각이 일정 이상인 채로 드리프트하는 중. 화면 효과에 쓴다 */
  get isDrifting(): boolean {
    return this.drifting && Math.abs(this.prevSlip) > this.config.drift.driftAngle;
  }

  /**
   * 핸들 표시용 조향량(-1 ~ 1, 왼쪽이 양수). 실제 조향각은 속도에 따라 작아지므로
   * 그때의 최대 조향각에 대한 비율로 준다. 드리프트 중에는 카운터 스티어가 반영된다.
   */
  get steerAmount(): number {
    return this.steerRatio;
  }

  update(input: VehicleInput, dt: number): void {
    const c = this.config;
    const d = c.drift;
    const state = this.physics.readState();
    const speed = state.forwardSpeed;
    const heading = headingOf(state.rotation);
    const v = state.linearVelocity;
    const planarSpeed = Math.hypot(v.x, v.z);
    /** 차체 방향 - 이동 방향. 양수면 차체가 이동 방향보다 왼쪽을 향한다 */
    const slip = planarSpeed > 1 && speed > 0 ? wrapAngle(heading - Math.atan2(-v.z, v.x)) : 0;

    const braking = input.brake || (input.reverse && speed > STOP_SPEED);
    this.sinceBrake = braking ? 0 : this.sinceBrake + dt;
    this.updateLoad(v, heading, dt);
    this.updateDrift(input, speed, planarSpeed, slip, dt);

    let engine = 0;
    let brake = 0;
    if (input.accelerate && !input.reverse) {
      if (speed < -STOP_SPEED) brake = c.maxBrake;
      // 저속에서 힘이 크고 최고 속도에 가까울수록 0으로 줄어든다
      else engine = c.maxEngineForce * Math.max(0, 1 - (speed / c.maxSpeed) ** 2);
    } else if (input.reverse && !input.accelerate) {
      if (speed > STOP_SPEED) brake = c.maxBrake;
      else if (speed > -c.maxReverseSpeed) engine = -c.maxReverseForce;
    } else {
      brake = c.maxBrake * COAST_BRAKE;
    }
    // 드리프트가 아닐 때 사이드는 뒷바퀴(고정 바퀴)만 잠근다
    const rearBrake = input.brake && !this.drifting ? Math.max(brake, d.handbrakeBrake) : brake;

    // 회전 반경 R = 축간거리 / tan(조향각), 횡가속 = v² / R
    const gripAngle = Math.atan((this.wheelbase * c.maxLateralAccel) / Math.max(speed * speed, 1));
    const steerLimit = Math.min(c.maxSteerAngle, gripAngle);
    const target = -input.steer * steerLimit;
    const returning = input.steer === 0 || Math.sign(target) !== Math.sign(this.gripSteering);
    const maxDelta = (returning ? c.steerReturnSpeed : c.steerSpeed) * dt;
    this.gripSteering += clamp(target - this.gripSteering, -maxDelta, maxDelta);
    this.steering = this.gripSteering;
    this.steerRatio = clamp(this.gripSteering / steerLimit, -1, 1);
    if (this.gripBlend < 1) {
      // 드리프트 중에는 앞바퀴를 바퀴 위치의 실제 이동 방향에 맞춰 카운터 스티어를 만든다.
      // 차체 회전으로 생기는 옆 속도(ω × 앞바퀴까지 거리)도 포함한다.
      // 차체 각이 커질수록 옮겨 가, 들어가는 순간 앞바퀴가 한 번에 꺾이지 않게 한다
      const forward = planarSpeed * Math.cos(slip);
      const left = -planarSpeed * Math.sin(slip) + state.angularVelocity.y * this.frontAxleX;
      const aligned = clamp(Math.atan2(left, Math.max(forward, 1)), -c.maxSteerAngle, c.maxSteerAngle);
      const blend = Math.min(1, Math.abs(slip) / d.alignAngle) * (1 - this.gripBlend);
      this.steering = lerp(this.gripSteering, aligned, blend);
      this.steerRatio = lerp(this.steerRatio, aligned / c.maxSteerAngle, blend);
    }

    const gripTarget = this.drifting ? 0 : 1;
    const gripRate = dt / (gripTarget < this.gripBlend ? d.gripDropTime : d.gripRecoverTime);
    this.gripBlend += clamp(gripTarget - this.gripBlend, -gripRate, gripRate);
    const rearSlip = c.frictionSlip * lerp(d.rearGrip, 1, this.gripBlend);
    const rearSide = c.rearSideFrictionStiffness * lerp(d.rearSideGrip, 1, this.gripBlend);
    const frontSide = c.sideFrictionStiffness * lerp(d.frontSideGrip, 1, this.gripBlend);

    const drivenCount = c.wheels.filter((w) => w.driven).length;
    c.wheels.forEach((wheel, i) => {
      this.physics.setWheelControl(
        i,
        wheel.driven ? engine / drivenCount : 0,
        wheel.steered ? brake : rearBrake,
        wheel.steered ? this.steering : 0,
      );
      // 하중이 실린 바퀴는 더 붙고 가벼운 바퀴는 덜 붙는다
      const load = this.loadRatios[i] ** c.loadTransfer.sensitivity;
      if (wheel.steered) this.physics.setWheelGrip(i, c.frictionSlip * load, frontSide * load);
      else this.physics.setWheelGrip(i, rearSlip * load, rearSide * load);
    });

    if (this.drifting) this.applyDriftAssist(state, input, slip, dt);
    // 끝난 직후 접지력이 돌아오는 동안 차체를 이동 방향으로 펴 스핀을 막는다
    else if (this.recoverTime > 0) this.applyRecovery(state, slip, dt);
    this.prevSlip = slip;
  }

  /**
   * 차체 가속도로 바퀴별 하중 비율을 구한다.
   * 가속하면 뒤로, 제동하면 앞으로, 코너에서는 바깥 바퀴로 하중이 옮겨진다
   */
  private updateLoad(v: Vec3, heading: number, dt: number): void {
    const c = this.config;
    const k = c.loadTransfer;
    if (this.prevVelocity) {
      const ax = (v.x - this.prevVelocity.x) / dt;
      const az = (v.z - this.prevVelocity.z) / dt;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      // 전방 (cos, -sin), 왼쪽 (-sin, -cos)
      const forward = ax * cos - az * sin;
      const left = -ax * sin - az * cos;
      const follow = 1 - Math.exp(-k.response * dt);
      this.accelForward += (forward - this.accelForward) * follow;
      this.accelLeft += (left - this.accelLeft) * follow;
    }
    this.prevVelocity = { x: v.x, z: v.z };

    const longShift = (2 * this.accelForward * k.cgHeight) / (GRAVITY * this.wheelbase);
    const latShift = (2 * this.accelLeft * k.cgHeight * k.lateralScale) / (GRAVITY * this.trackWidth);
    c.wheels.forEach((w, i) => {
      // 앞바퀴(x > 0)는 가속 때 가벼워지고, 오른쪽 바퀴(z > 0)는 왼쪽으로 돌 때 무거워진다
      const ratio = 1 - Math.sign(w.position.x) * longShift + Math.sign(w.position.z) * latShift;
      this.loadRatios[i] = clamp(ratio, k.minRatio, k.maxRatio);
    });
  }

  /** 드리프트 진입·유지·전환·종료와 목표 각을 갱신한다 */
  private updateDrift(input: VehicleInput, speed: number, planarSpeed: number, slip: number, dt: number): void {
    const d = this.config.drift;
    this.recoverTime = Math.max(0, this.recoverTime - dt);
    const tapped = this.sinceBrake <= d.entryWindow;

    if (!this.drifting) {
      if (speed > d.minSpeed && input.steer !== 0 && tapped) {
        this.drifting = true;
        this.driftDir = -Math.sign(input.steer);
        this.driftTime = 0;
        this.targetAngle = Math.max(0, slip * this.driftDir);
        this.driftSpeed = planarSpeed;
      }
      return;
    }

    this.driftTime += dt;
    let steerInto = input.steer * -this.driftDir;
    // 반대쪽으로 조향하며 브레이크·사이드를 톡 치면 반대 방향 드리프트로 넘어간다
    if (steerInto < 0 && tapped && this.driftTime > d.minDriftTime) {
      this.driftDir = -this.driftDir;
      this.driftTime = 0;
      this.targetAngle = Math.max(0, slip * this.driftDir);
      steerInto = 1;
    }

    let desired = 0;
    if (steerInto > 0) {
      desired = (input.accelerate ? d.angleThrottle : d.angleCoast) + (input.brake ? d.handbrakeExtra : 0);
      desired = Math.min(desired, d.maxAngle);
    }
    const rate = (steerInto < 0 ? d.counterRate : d.targetRate) * dt;
    this.targetAngle += clamp(desired - this.targetAngle, -rate, rate);

    const straightened =
      steerInto <= 0 && slip * this.driftDir < d.exitAngle && this.driftTime > d.minDriftTime;
    // 벽에 부딪혀 속도가 크게 줄면 보조 제어가 차를 벽으로 계속 밀지 않게 끝낸다
    const crashed = planarSpeed < this.driftSpeed - d.collisionLoss;
    if (straightened || crashed || speed < d.exitSpeed) {
      this.drifting = false;
      this.recoverTime = d.gripRecoverTime;
    } else if (Math.abs(slip) > d.spinAngle) {
      // 충돌 등으로 크게 돌아 버리면 물리에 맡긴다
      this.drifting = false;
    }
  }

  /**
   * 차체 각을 목표 각으로 끌어가고, 이동 방향을 차체 방향 쪽으로 돌려 코너를 돌게 한다.
   * 속도는 정해진 감속까지만 줄어들게 유지한다.
   */
  private applyDriftAssist(state: VehicleState, input: VehicleInput, slip: number, dt: number): void {
    const d = this.config.drift;
    const steerInto = input.steer * -this.driftDir;
    const targetSlip = this.driftDir * this.targetAngle;
    const slipRate = wrapAngle(slip - this.prevSlip) / dt;
    const w = state.angularVelocity;
    const yawRate = w.y + (d.angleGain * (targetSlip - slip) - d.angleDamping * slipRate) * dt;

    const v = state.linearVelocity;
    const traction = steerInto > 0 ? d.traction : d.releaseTraction;
    const turn = Math.sign(slip) * Math.min(traction * Math.abs(slip) * dt, Math.abs(slip));

    // 타이어가 옆으로 긁히며 잃은 속도를 되돌리되, 정해진 감속만 허용하고 충돌처럼 큰 손실은 되돌리지 않는다
    const current = Math.hypot(v.x, v.z);
    const loss = (input.accelerate ? d.speedLossThrottle : d.speedLoss) + (input.brake ? d.handbrakeDrag : 0);
    const allowed = Math.min(this.driftSpeed - loss * dt, current + d.maxSpeedRestore * dt);
    this.driftSpeed = Math.min(Math.max(allowed, input.brake ? 0 : current), this.config.maxSpeed);
    const keep = current > 1 ? this.driftSpeed / current : 1;

    this.setMotion(state, turn, keep, yawRate);
  }

  /** 드리프트가 끝난 뒤 접지력이 돌아오는 동안 차체를 이동 방향으로 편다 */
  private applyRecovery(state: VehicleState, slip: number, dt: number): void {
    const d = this.config.drift;
    const slipRate = wrapAngle(slip - this.prevSlip) / dt;
    const yawRate = state.angularVelocity.y + (-d.angleGain * slip - d.angleDamping * slipRate) * dt;
    const turn = Math.sign(slip) * Math.min(d.releaseTraction * Math.abs(slip) * dt, Math.abs(slip));
    this.setMotion(state, turn, 1, yawRate);
  }

  /** 수평 속도를 turn(rad)만큼 돌리고 keep배 하며, 요 각속도를 바꾼다 */
  private setMotion(state: VehicleState, turn: number, keep: number, yawRate: number): void {
    const v = state.linearVelocity;
    const w = state.angularVelocity;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    this.physics.setVelocity(
      { x: (v.x * cos + v.z * sin) * keep, y: v.y, z: (-v.x * sin + v.z * cos) * keep },
      { x: w.x, y: yawRate, z: w.z },
    );
  }
}

/** 차체 전방(+X)의 수평 방향각 */
function headingOf(q: Quat): number {
  const fx = 1 - 2 * (q.y * q.y + q.z * q.z);
  const fz = 2 * (q.x * q.z - q.w * q.y);
  return Math.atan2(-fz, fx);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clamp(x: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, x));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
