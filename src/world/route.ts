/** 경주 경로. 점을 잇는 꺾은선을 따라 달리며, gate로 표시한 점마다 통과 고리를 세운다. 첫 고리가 출발, 마지막 고리가 결승이다 */
export interface RouteData {
  points: { x: number; z: number; gate?: boolean }[];
  /** 고리 반지름(m). 이 안으로 지나야 통과로 친다 */
  gateRadius: number;
}

export interface Gate {
  x: number;
  z: number;
  /** 진행 방향 단위 벡터(수평) */
  dirX: number;
  dirZ: number;
  /** 경로 시작부터 이 고리까지 거리(m) */
  distance: number;
}

export interface RouteArrow {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  /** 이 화살표가 향하는 고리 번호 */
  leg: number;
}

/** 고리는 직선 구간 위에 두므로 그 구간의 방향을 진행 방향으로 쓴다 */
export function routeGates(route: RouteData): Gate[] {
  const pts = route.points;
  const gates: Gate[] = [];
  let distance = 0;
  pts.forEach((p, i) => {
    const [a, b] = i + 1 < pts.length ? [p, pts[i + 1]] : [pts[i - 1], p];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (p.gate) gates.push({ x: p.x, z: p.z, dirX: (b.x - a.x) / len, dirZ: (b.z - a.z) / len, distance });
    if (i + 1 < pts.length) distance += len;
  });
  return gates;
}

/** 경로를 따라 일정 간격으로 바닥 화살표 자리를 잡는다 */
export function routeArrows(route: RouteData, spacing: number): RouteArrow[] {
  const gates = routeGates(route);
  const pts = route.points;
  const arrows: RouteArrow[] = [];
  let start = 0;
  let s = spacing;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const dirX = (b.x - a.x) / len;
    const dirZ = (b.z - a.z) / len;
    for (; s < start + len; s += spacing) {
      const t = s - start;
      const leg = gates.filter((g) => g.distance <= s).length;
      arrows.push({ x: a.x + dirX * t, z: a.z + dirZ * t, dirX, dirZ, leg });
    }
    start += len;
  }
  return arrows;
}
