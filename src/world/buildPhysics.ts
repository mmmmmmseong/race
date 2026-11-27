import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { MapData } from './maps.ts';

const GROUND_THICKNESS = 0.5;
const OBSTACLE_FRICTION = 0.2;

export function buildMapPhysics(physics: PhysicsWorld, map: MapData): void {
  const s = map.groundHalfSize;
  physics.addStaticBox({ x: s, y: GROUND_THICKNESS, z: s }, { x: 0, y: -GROUND_THICKNESS, z: 0 });
  // 벽에 닿아도 차가 긁으며 미끄러지도록 마찰을 낮춘다
  for (const o of map.obstacles) physics.addStaticBox(o.halfExtents, o.position, o.friction ?? OBSTACLE_FRICTION, o.rotation);
}
