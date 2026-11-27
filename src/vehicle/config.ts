import type { Vec3 } from '../physics/types.ts';

// 차량 로컬 좌표: +X 전방, +Y 위, +Z 오른쪽

export interface WheelConfig {
  /** 차체 기준 서스펜션 부착 위치 */
  position: Vec3;
  steered: boolean;
  driven: boolean;
}

export interface VehicleConfig {
  mass: number;
  /** 차체 충돌 박스 반 크기 */
  chassisHalfExtents: Vec3;
  /** 차체 기준 무게중심 */
  centerOfMass: Vec3;
  wheels: WheelConfig[];
  wheelRadius: number;
  wheelWidth: number;
  suspensionRestLength: number;
  maxSuspensionTravel: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxSuspensionForce: number;
  frictionSlip: number;
  /** 옆미끄럼을 막는 세기. 낮을수록 코너에서 차가 바깥으로 흐르며 미끄러진다. 앞(조향)과 뒤를 따로 둔다 */
  sideFrictionStiffness: number;
  rearSideFrictionStiffness: number;
  linearDamping: number;
  angularDamping: number;
  /** 정지 상태에서 구동륜 전체에 나뉘어 걸리는 구동력(N). 최고 속도에 가까울수록 줄어든다 */
  maxEngineForce: number;
  maxReverseForce: number;
  /** 바퀴당 최대 제동값 */
  maxBrake: number;
  /** 저속 최대 조향각(rad) */
  maxSteerAngle: number;
  /**
   * 조향으로 낼 목표 횡가속(m/s²). 속도가 오르면 이 횡가속에 필요한 각까지만 꺾는다.
   * 접지력 한계보다 크면 앞바퀴가 옆으로 긁히며 언더스티어가 난다.
   */
  maxLateralAccel: number;
  /** 조향 각 변화 속도(rad/s) */
  steerSpeed: number;
  /** 조향을 놓았을 때 중앙으로 돌아오는 속도(rad/s) */
  steerReturnSpeed: number;
  maxSpeed: number;
  maxReverseSpeed: number;
  drift: DriftConfig;
  cockpit: CockpitConfig;
  driftShake: DriftShakeConfig;
  loadTransfer: LoadTransferConfig;
}

/** 가감속·코너링에 따른 하중 이동 */
export interface LoadTransferConfig {
  /** 무게중심 높이(m). 클수록 하중이 많이 옮겨진다 */
  cgHeight: number;
  /** 좌우 하중 이동 배율. 횡가속이 실제 차보다 커서 그대로 쓰면 안쪽 바퀴가 들리므로 줄여 쓴다 */
  lateralScale: number;
  /** 하중 비율이 접지력에 반영되는 지수. 1보다 작으면 하중이 늘어도 접지력은 덜 늘어난다(타이어 하중 민감도) */
  sensitivity: number;
  /** 하중이 가속도를 따라가는 빠르기(1/s). 서스펜션이 눌리는 시간을 흉내 낸다 */
  response: number;
  /** 바퀴 하중 비율(정지 상태 1)의 범위 */
  minRatio: number;
  maxRatio: number;
  /** 화면용 차체 기울기. 가속도(m/s²)당 앞뒤·좌우 기울기(rad)와 최대 기울기 */
  visualPitch: number;
  visualRoll: number;
  maxVisualTilt: number;
}

/** 드리프트 중 카메라 흔들림. 1인칭과 3인칭이 함께 쓴다 */
export interface DriftShakeConfig {
  /** 최대 회전(rad)과 위치(m) 진폭. 속도에 비례하며 fullSpeed(m/s)에서 최대가 된다 */
  angle: number;
  offset: number;
  fullSpeed: number;
  /** 진입 순간 최대 세기에서 이즈아웃으로 유지 세기(비율)까지 약해지는 시간(s) */
  entryTime: number;
  sustain: number;
  /** 드리프트가 끝난 뒤 이즈아웃으로 사라지는 시간(s) */
  releaseTime: number;
}

/** 캐빈과 운전석 시점 배치. 차체 기준 좌표(+X 전방, +Y 위, +Z 오른쪽) */
export interface CockpitConfig {
  /** 캐빈 앞·뒤 끝 X와 지붕 높이 Y. 외형 캐빈과 실내가 함께 쓴다 */
  cabinFrontX: number;
  cabinRearX: number;
  roofY: number;
  /** 앞유리 위쪽 끝(지붕이 시작되는 곳) X */
  windshieldTopX: number;
  /** 대시보드 윗면 높이와 운전석 쪽 끝 X */
  dashboardTopY: number;
  dashboardRearX: number;
  /** 옆 창문 아래 끝(도어 윗면) 높이 */
  windowSillY: number;
  eye: Vec3;
  /** 가속도(m/s²)당 머리가 밀리는 거리(m)와 최대 거리 */
  headSway: number;
  maxHeadSway: number;
  /** 회전 각속도(rad/s)당 코너 안쪽으로 시선을 돌리는 각(rad)과 최대 각 */
  lookIntoTurn: number;
  maxLookIntoTurn: number;
  steeringWheel: Vec3;
  steeringWheelRadius: number;
  /** 핸들 면이 위로 기운 각(rad) */
  steeringWheelTilt: number;
  /** 조향량 1일 때 핸들 회전각(rad) */
  steeringWheelMaxAngle: number;
  /** 핸들이 중앙에서 돌 수 있는 최대 각속도(rad/s). 한계각에 가까울수록 줄어든다 */
  steeringWheelSpeed: number;
  /** 한계각에서 떨리는 최대 진폭(rad) */
  steeringWheelBuzz: number;
}

export interface DriftConfig {
  /** 이 속도(m/s) 이상에서 브레이크·사이드를 톡 치고 조향하면 드리프트에 들어간다 */
  minSpeed: number;
  /** 이 속도(m/s) 아래로 떨어지면 끝난다 */
  exitSpeed: number;
  /** 브레이크·사이드를 뗀 뒤 이 시간(s) 안에 조향해도 들어간다 */
  entryWindow: number;
  /**
   * 안쪽으로 조향하는 동안의 목표 차체 각(rad). 가속하면 angleThrottle, 아니면 angleCoast이고
   * 사이드를 당기면 handbrakeExtra만큼 깊어진다. maxAngle을 넘지 않는다
   */
  angleThrottle: number;
  angleCoast: number;
  handbrakeExtra: number;
  maxAngle: number;
  /** 목표 각이 바뀌는 빠르기(rad/s). 카운터 중에는 counterRate로 빠르게 줄어든다 */
  targetRate: number;
  counterRate: number;
  /** 차체 각을 목표로 끌어가는 세기(1/s²)와 감쇠(1/s) */
  angleGain: number;
  angleDamping: number;
  /** 조향을 풀거나 카운터 중에 차체 각이 이 각(rad)보다 작아지면 끝난다 */
  exitAngle: number;
  /** 진입 직후 이 시간(s) 동안은 펴짐으로 끝나지 않는다 */
  minDriftTime: number;
  /** 충돌 등으로 차체 각이 이 각(rad)을 넘으면 드리프트를 끝내고 물리에 맡긴다 */
  spinAngle: number;
  /** 드리프트 중 접지력 배율. 차체 각과 진행 경로는 보조 제어가 맡으므로 낮게 둔다 */
  rearGrip: number;
  rearSideGrip: number;
  frontSideGrip: number;
  /** 끝난 뒤 접지력이 돌아오며 차체를 펴 주는 시간(s) */
  gripRecoverTime: number;
  /** 들어갈 때 접지력이 빠지는 시간(s). 짧으면 톡 치는 순간 차체가 확 꺾인다 */
  gripDropTime: number;
  /** 한 스텝에 속도가 이만큼(m/s) 넘게 줄면 벽에 부딪힌 것으로 보고 드리프트를 끝낸다 */
  collisionLoss: number;
  /**
   * 이동 방향이 차체 방향 쪽으로 돌아가는 빠르기(1/s). 클수록 코너를 작게 돈다.
   * 안쪽 조향 중에는 traction, 조향을 풀거나 카운터 중에는 releaseTraction을 쓴다
   */
  traction: number;
  releaseTraction: number;
  /** 드리프트 중 허용하는 최대 감속(m/s²). 타이어가 긁히며 잃는 속도를 이 값까지만 허용한다 */
  speedLoss: number;
  speedLossThrottle: number;
  /** 사이드를 당기는 동안 추가 감속(m/s²) */
  handbrakeDrag: number;
  /** 한 번에 되돌리는 속도의 상한(m/s²). 충돌로 줄어든 속도까지 되살리지 않는다 */
  maxSpeedRestore: number;
  /** 드리프트가 아닐 때 사이드가 뒷바퀴에 거는 제동값 */
  handbrakeBrake: number;
  /** 앞바퀴는 차체 각이 이 각(rad)에 이를 때까지 플레이어 조향에서 카운터 스티어로 옮겨 간다 */
  alignAngle: number;
  /** 이 차체 각(rad) 이상일 때를 드리프트로 본다(화면 효과용) */
  driftAngle: number;
}

const wheelX = 1.35;
const wheelY = 0;
const wheelZ = 0.82;

export const defaultCar: VehicleConfig = {
  mass: 1200,
  chassisHalfExtents: { x: 2.1, y: 0.35, z: 0.9 },
  centerOfMass: { x: 0, y: -0.25, z: 0 },
  wheels: [
    { position: { x: wheelX, y: wheelY, z: -wheelZ }, steered: true, driven: false },
    { position: { x: wheelX, y: wheelY, z: wheelZ }, steered: true, driven: false },
    { position: { x: -wheelX, y: wheelY, z: -wheelZ }, steered: false, driven: true },
    { position: { x: -wheelX, y: wheelY, z: wheelZ }, steered: false, driven: true },
  ],
  wheelRadius: 0.35,
  wheelWidth: 0.25,
  suspensionRestLength: 0.35,
  maxSuspensionTravel: 0.25,
  suspensionStiffness: 30,
  suspensionCompression: 4.4,
  suspensionRelaxation: 2.3,
  maxSuspensionForce: 50000,
  frictionSlip: 2.2,
  sideFrictionStiffness: 0.15,
  rearSideFrictionStiffness: 0.12,
  linearDamping: 0.05,
  angularDamping: 0.5,
  maxEngineForce: 14000,
  maxReverseForce: 6000,
  maxBrake: 90,
  maxSteerAngle: 0.6,
  maxLateralAccel: 15,
  steerSpeed: 5,
  steerReturnSpeed: 8,
  maxSpeed: 65,
  maxReverseSpeed: 12,
  drift: {
    minSpeed: 12,
    exitSpeed: 6,
    entryWindow: 0.35,
    angleThrottle: 0.7,
    angleCoast: 0.5,
    handbrakeExtra: 0.3,
    maxAngle: 1,
    targetRate: 1.8,
    counterRate: 4,
    angleGain: 50,
    angleDamping: 12,
    exitAngle: 0.08,
    minDriftTime: 0.25,
    spinAngle: 1.4,
    rearGrip: 0.4,
    rearSideGrip: 0.02,
    frontSideGrip: 0.05,
    gripRecoverTime: 0.35,
    gripDropTime: 0.25,
    collisionLoss: 5,
    traction: 2.2,
    releaseTraction: 0.8,
    speedLoss: 4,
    speedLossThrottle: 1,
    handbrakeDrag: 3,
    maxSpeedRestore: 10,
    handbrakeBrake: 30,
    alignAngle: 0.25,
    driftAngle: 0.12,
  },
  cockpit: {
    cabinFrontX: 0.84,
    cabinRearX: -1.3,
    roofY: 0.92,
    windshieldTopX: -0.05,
    dashboardTopY: 0.52,
    dashboardRearX: 0.3,
    windowSillY: 0.58,
    eye: { x: -0.45, y: 0.74, z: -0.4 },
    headSway: 0.004,
    maxHeadSway: 0.05,
    lookIntoTurn: 0.06,
    maxLookIntoTurn: 0.1,
    steeringWheel: { x: 0.08, y: 0.55, z: -0.4 },
    steeringWheelRadius: 0.16,
    steeringWheelTilt: 0.45,
    steeringWheelMaxAngle: 2.2,
    steeringWheelSpeed: 10,
    steeringWheelBuzz: 0.025,
  },
  loadTransfer: {
    cgHeight: 0.4,
    lateralScale: 0.5,
    sensitivity: 0.8,
    response: 8,
    minRatio: 0.2,
    maxRatio: 1.8,
    visualPitch: 0.006,
    visualRoll: 0.004,
    maxVisualTilt: 0.07,
  },
  driftShake: {
    angle: 0.0012,
    offset: 0.002,
    fullSpeed: 55,
    entryTime: 0.8,
    sustain: 0.35,
    releaseTime: 0.5,
  },
};
