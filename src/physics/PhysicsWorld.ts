import RAPIER from '@dimforge/rapier3d-compat';
import type { Quat, Vec3, VehiclePhysics, VehicleState } from './types.ts';
import type { VehicleConfig } from '../vehicle/config.ts';

// Rapier API는 이 모듈 밖으로 노출하지 않는다.

const SUSPENSION_DIR: Vec3 = { x: 0, y: -1, z: 0 };
const AXLE: Vec3 = { x: 0, y: 0, z: 1 };

class RapierVehicle implements VehiclePhysics {
  readonly wheelCount: number;
  private readonly body: RAPIER.RigidBody;
  private readonly controller: RAPIER.DynamicRayCastVehicleController;

  constructor(body: RAPIER.RigidBody, controller: RAPIER.DynamicRayCastVehicleController) {
    this.body = body;
    this.controller = controller;
    this.wheelCount = controller.numWheels();
  }

  setWheelControl(index: number, engineForce: number, brake: number, steering: number): void {
    this.controller.setWheelEngineForce(index, engineForce);
    this.controller.setWheelBrake(index, brake);
    this.controller.setWheelSteering(index, steering);
  }

  setWheelGrip(index: number, frictionSlip: number, sideFrictionStiffness: number): void {
    this.controller.setWheelFrictionSlip(index, frictionSlip);
    this.controller.setWheelSideFrictionStiffness(index, sideFrictionStiffness);
  }

  setVelocity(linear: Vec3, angular: Vec3): void {
    this.body.setLinvel(linear, true);
    this.body.setAngvel(angular, true);
  }

  reset(position: Vec3, rotation: Quat): void {
    this.body.setTranslation(position, false);
    this.body.setRotation(rotation, false);
    this.setVelocity({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  }

  forwardSpeed(): number {
    return this.controller.currentVehicleSpeed();
  }

  update(dt: number): void {
    this.controller.updateVehicle(dt);
  }

  readState(): VehicleState {
    const c = this.controller;
    const wheels = [];
    for (let i = 0; i < this.wheelCount; i++) {
      const inContact = c.wheelIsInContact(i);
      const contact = inContact ? c.wheelContactPoint(i) : null;
      wheels.push({
        steering: c.wheelSteering(i) ?? 0,
        rotation: c.wheelRotation(i) ?? 0,
        suspensionLength: c.wheelSuspensionLength(i) ?? 0,
        inContact,
        contactPoint: contact ? copyVec(contact) : null,
      });
    }
    return {
      position: copyVec(this.body.translation()),
      rotation: copyQuat(this.body.rotation()),
      linearVelocity: copyVec(this.body.linvel()),
      angularVelocity: copyVec(this.body.angvel()),
      forwardSpeed: c.currentVehicleSpeed(),
      wheels,
    };
  }
}

export class PhysicsWorld {
  private readonly world: RAPIER.World;
  private readonly vehicles: RapierVehicle[] = [];

  private constructor(world: RAPIER.World) {
    this.world = world;
  }

  static async create(timestep: number): Promise<PhysicsWorld> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = timestep;
    return new PhysicsWorld(world);
  }

  addStaticBox(halfExtents: Vec3, position: Vec3, friction = 1, rotation: Quat = { x: 0, y: 0, z: 0, w: 1 }): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(position.x, position.y, position.z).setRotation(rotation),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z).setFriction(friction),
      body,
    );
  }

  /** 삼각형 메시 지면. vertices는 [x, y, z, ...], indices는 삼각형마다 세 개 */
  addStaticMesh(vertices: number[], indices: number[], friction = 1): void {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices)).setFriction(friction),
      body,
    );
  }

  createVehicle(config: VehicleConfig, position: Vec3, rotation: Quat = { x: 0, y: 0, z: 0, w: 1 }): VehiclePhysics {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(rotation)
        .setLinearDamping(config.linearDamping)
        .setAngularDamping(config.angularDamping)
        .setCanSleep(false)
        // 고속에서 얇은 벽을 뚫고 지나가지 않게 한다
        .setCcdEnabled(true),
    );

    const h = config.chassisHalfExtents;
    const m = config.mass;
    // 균일한 박스의 관성 모멘트
    const inertia = {
      x: (m / 3) * (h.y * h.y + h.z * h.z),
      y: (m / 3) * (h.x * h.x + h.z * h.z),
      z: (m / 3) * (h.x * h.x + h.y * h.y),
    };
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z)
        .setMassProperties(m, config.centerOfMass, inertia, { x: 0, y: 0, z: 0, w: 1 })
        .setFriction(0.3),
      body,
    );

    const controller = this.world.createVehicleController(body);
    controller.indexUpAxis = 1;
    controller.setIndexForwardAxis = 0;
    config.wheels.forEach((wheel, i) => {
      controller.addWheel(wheel.position, SUSPENSION_DIR, AXLE, config.suspensionRestLength, config.wheelRadius);
      controller.setWheelMaxSuspensionTravel(i, config.maxSuspensionTravel);
      controller.setWheelSuspensionStiffness(i, config.suspensionStiffness);
      controller.setWheelSuspensionCompression(i, config.suspensionCompression);
      controller.setWheelSuspensionRelaxation(i, config.suspensionRelaxation);
      controller.setWheelMaxSuspensionForce(i, config.maxSuspensionForce);
      controller.setWheelFrictionSlip(i, config.frictionSlip);
      controller.setWheelSideFrictionStiffness(i, wheel.steered ? config.sideFrictionStiffness : config.rearSideFrictionStiffness);
    });

    const vehicle = new RapierVehicle(body, controller);
    this.vehicles.push(vehicle);
    return vehicle;
  }

  step(): void {
    for (const v of this.vehicles) v.update(this.world.timestep);
    this.world.step();
  }
}

function copyVec(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function copyQuat(q: Quat): Quat {
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}
