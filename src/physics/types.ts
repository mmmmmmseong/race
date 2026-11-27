// 물리 엔진과 무관한 순수 데이터 타입. 게임 로직과 렌더러는 이 타입만 사용한다.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface WheelState {
  steering: number;
  /** 누적 회전각(rad) */
  rotation: number;
  suspensionLength: number;
  inContact: boolean;
  /** 지면 접촉점(월드 좌표). 접촉하지 않으면 null */
  contactPoint: Vec3 | null;
}

export interface VehicleState {
  position: Vec3;
  rotation: Quat;
  linearVelocity: Vec3;
  angularVelocity: Vec3;
  /** 차체 전방 기준 속도(m/s). 후진이면 음수 */
  forwardSpeed: number;
  wheels: WheelState[];
}

/** 차량 컨트롤러가 사용하는 물리 인터페이스 */
export interface VehiclePhysics {
  readonly wheelCount: number;
  setWheelControl(index: number, engineForce: number, brake: number, steering: number): void;
  setWheelGrip(index: number, frictionSlip: number, sideFrictionStiffness: number): void;
  setVelocity(linear: Vec3, angular: Vec3): void;
  forwardSpeed(): number;
  readState(): VehicleState;
  /** 위치와 자세를 옮기고 움직임을 멈춘다(재시작용) */
  reset(position: Vec3, rotation: Quat): void;
}
