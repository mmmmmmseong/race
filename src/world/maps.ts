import type { Quat, Vec3 } from '../physics/types.ts';
import type { RouteData } from './route.ts';

export interface BoxObject {
  halfExtents: Vec3;
  position: Vec3;
  rotation?: Quat;
  /** 마찰 계수. 없으면 장애물 기본값 */
  friction?: number;
  /** 표시 색(0xRRGGBB). 없으면 기본 회색 */
  color?: number;
}

export interface MapData {
  /** 정사각형 바닥(높이 0)의 반 크기(m) */
  groundHalfSize: number;
  spawn: Vec3;
  /** 시작 방향(rad). 0이면 +X */
  spawnYaw: number;
  /** 충돌하는 상자(건물, 외곽 벽) */
  obstacles: BoxObject[];
  /** 충돌 없이 그리기만 하는 상자(인도, 공원 바닥) */
  decor?: BoxObject[];
  /** 바둑판 도로. 차선은 이 값으로 바닥 텍스처에 그린다 */
  roads?: RoadGrid;
  /** 기록 경기 경로 */
  route?: RouteData;
}

export interface RoadGrid {
  /** 도로 중심선 간격(m). 원점을 지나는 도로가 있다 */
  pitch: number;
  /** 도로 폭(m) */
  width: number;
  /** 도로 표시를 지우는 가운데 광장의 반 크기(m) */
  plazaHalfSize: number;
}

export const flatLot: MapData = {
  groundHalfSize: 500,
  spawn: { x: 0, y: 1.2, z: 0 },
  spawnYaw: 0,
  obstacles: [],
};

/** 시드 고정 난수(mulberry32). 매번 같은 도시가 만들어진다 */
function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 건물은 밝은 청회색 단일 계열. 어두운 바닥(도로·인도)과 명도로 구분된다 */
const BUILDING_COLORS = [0xc4d2e0, 0xcfdbe7, 0xd9e3ed, 0xe3eaf2, 0xecf1f6, 0xf5f8fb, 0xbac9d9];
const SIDEWALK_COLOR = 0x55585e;
const PARK_COLOR = 0x5f8f45;
const TREE_COLOR = 0x3f6b30;
const WALL_COLOR = 0x7a7f87;
const OUTLINE_COLOR = 0x3a3d44;
/** 건물 바닥 외곽선 폭(m) */
const OUTLINE_WIDTH = 0.8;

/**
 * 로우폴리 샌드박스 도심. 바둑판 구획마다 색이 다른 직육면체 건물을 놓고,
 * 넓은 도로(32m)와 가운데의 빈 광장에서 자유롭게 드리프트할 수 있다. 외곽은 벽으로 막는다.
 */
function lowPolyCity(): MapData {
  const BLOCKS = 10;
  const BLOCK = 64;
  const ROAD = 32;
  const PITCH = BLOCK + ROAD;
  const LOT = BLOCK / 2;
  const rand = seededRandom(7);
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];

  const obstacles: BoxObject[] = [];
  const decor: BoxObject[] = [];
  const mid = (BLOCKS - 1) / 2;

  for (let i = 0; i < BLOCKS; i++) {
    for (let j = 0; j < BLOCKS; j++) {
      // 가운데 2x2 구획은 드리프트용 광장으로 비운다
      if (Math.abs(i - mid) < 1 && Math.abs(j - mid) < 1) continue;
      const cx = (i - mid) * PITCH;
      const cz = (j - mid) * PITCH;
      const park = rand() < 0.12;
      decor.push({
        // 충돌이 없으므로 바퀴가 묻히지 않고 타이어 자국(지면 위 2cm)이 가려지지 않게 얇게 깐다
        halfExtents: { x: BLOCK / 2, y: 0.005, z: BLOCK / 2 },
        position: { x: cx, y: 0.005, z: cz },
        color: park ? PARK_COLOR : SIDEWALK_COLOR,
      });

      if (park) {
        for (let k = 0; k < 6; k++) {
          const s = 1.5 + rand() * 1.5;
          obstacles.push({
            halfExtents: { x: s, y: s * 1.5, z: s },
            position: { x: cx + (rand() - 0.5) * (BLOCK - 10), y: s * 1.5, z: cz + (rand() - 0.5) * (BLOCK - 10) },
            color: TREE_COLOR,
          });
        }
        continue;
      }

      // 구획을 2x2 필지로 나눠 필지마다 건물 하나를 세운다. 도심에 가까울수록 높고, 가끔 초고층이 솟는다
      const centrality = 1 - Math.hypot(i - mid, j - mid) / Math.hypot(mid, mid);
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (rand() < 0.08) continue;
        const hx = LOT / 2 - 1.5 - rand() * 3;
        const hz = LOT / 2 - 1.5 - rand() * 3;
        const tower = rand() < 0.12 ? 1.8 : 1;
        const h = (30 + rand() * (40 + 140 * centrality)) * tower;
        const x = cx + (ox * LOT) / 2;
        const z = cz + (oz * LOT) / 2;
        obstacles.push({
          halfExtents: { x: hx, y: h / 2, z: hz },
          position: { x, y: h / 2, z },
          color: pick(BUILDING_COLORS),
        });
        // 건물 밑동을 두르는 어두운 선으로 건물과 바닥을 구분한다. 인도 판(1cm)과 겹쳐 깜빡이지 않게 1.5cm로 깐다
        const w = OUTLINE_WIDTH / 2;
        for (const [dx, dz, ex, ez] of [[hx + w, 0, w, hz + 2 * w], [-hx - w, 0, w, hz + 2 * w], [0, hz + w, hx, w], [0, -hz - w, hx, w]]) {
          decor.push({ halfExtents: { x: ex, y: 0.0075, z: ez }, position: { x: x + dx, y: 0.0075, z: z + dz }, color: OUTLINE_COLOR });
        }
      }
    }
  }

  // 외곽 벽: 마지막 구획 바깥에 도로 한 줄을 남기고 막는다
  const edge = (BLOCKS / 2) * PITCH + ROAD / 2;
  for (const [x, z, hx, hz] of [[edge, 0, 1, edge], [-edge, 0, 1, edge], [0, edge, edge, 1], [0, -edge, edge, 1]]) {
    obstacles.push({ halfExtents: { x: hx, y: 4, z: hz }, position: { x, y: 4, z }, color: WALL_COLOR });
  }

  return {
    groundHalfSize: edge + 40,
    spawn: { x: 0, y: 1.2, z: 0 },
    spawnYaw: 0,
    obstacles,
    decor,
    roads: { pitch: PITCH, width: ROAD, plazaHalfSize: BLOCK + ROAD / 2 },
    // 광장에서 동쪽으로 나가 도심을 시계 반대 방향으로 한 바퀴 돈다. 꺾는 점은 교차로, 고리는 교차로 사이 구간 가운데에 둔다
    route: {
      gateRadius: 12,
      points: [
        { x: 30, z: 0, gate: true },
        { x: 2.5 * PITCH, z: 0, gate: true },
        { x: 3 * PITCH, z: 0 },
        { x: 3 * PITCH, z: -1.5 * PITCH, gate: true },
        { x: 3 * PITCH, z: -3 * PITCH },
        { x: 1.5 * PITCH, z: -3 * PITCH, gate: true },
        { x: -1.5 * PITCH, z: -3 * PITCH, gate: true },
        { x: -3 * PITCH, z: -3 * PITCH },
        { x: -3 * PITCH, z: -1.5 * PITCH, gate: true },
        { x: -3 * PITCH, z: 0.5 * PITCH, gate: true },
        { x: -3 * PITCH, z: 2 * PITCH },
        { x: -1.5 * PITCH, z: 2 * PITCH, gate: true },
        { x: 0.5 * PITCH, z: 2 * PITCH, gate: true },
        { x: PITCH, z: 2 * PITCH },
        { x: PITCH, z: 1.5 * PITCH, gate: true },
      ],
    },
  };
}

export const cityMap = lowPolyCity();
