// Procedural Robber (parabolic jump + dark-purple aura), 3D Dice roll, and Golden Resource Burst + HUD flyer projection
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { TOPOLOGY } from '@catan/shared';
import { useStore } from '../store';
import {
  TILE_TOP,
  clamp01,
  dieFaceTexture,
  easeOutBounce,
  easeOutCubic,
  glowSpriteTexture,
} from './util';

// ============================================================
// 1. ROBBER PAWN & PARABOLIC JUMP
// ============================================================
const robberBaseGeo = new THREE.CylinderGeometry(0.11, 0.145, 0.08, 12);
const robberCloakGeo = new THREE.ConeGeometry(0.135, 0.34, 9);
const robberShouldersGeo = new THREE.DodecahedronGeometry(0.11, 0);
const robberHeadGeo = new THREE.SphereGeometry(0.075, 10, 8);
const robberHoodGeo = new THREE.ConeGeometry(0.085, 0.11, 7);
const robberEyeGeo = new THREE.SphereGeometry(0.013, 6, 6);
const auraRingGeo = new THREE.RingGeometry(0.16, 0.27, 28);
const auraDiscGeo = new THREE.CircleGeometry(0.26, 24);

const robberDarkMat = new THREE.MeshStandardMaterial({
  color: '#1f1b2e',
  roughness: 0.7,
  flatShading: true,
});
const robberBaseMat = new THREE.MeshStandardMaterial({
  color: '#120f1d',
  roughness: 0.5,
  metalness: 0.25,
});
const robberEyeMat = new THREE.MeshBasicMaterial({
  color: '#d8b4fe',
  toneMapped: false,
});

export function RobberFigure({ ghost = false }: { ghost?: boolean }) {
  const cloakMat = useMemo(
    () =>
      ghost
        ? new THREE.MeshStandardMaterial({
            color: '#7e22ce',
            emissive: '#9333ea',
            emissiveIntensity: 0.8,
            transparent: true,
            opacity: 0.48,
            flatShading: true,
            depthWrite: false,
          })
        : robberDarkMat,
    [ghost],
  );
  const baseMat = ghost ? cloakMat : robberBaseMat;

  return (
    <group>
      <mesh geometry={robberBaseGeo} material={baseMat} position={[0, 0.04, 0]} castShadow={!ghost} />
      <mesh geometry={robberCloakGeo} material={cloakMat} position={[0, 0.22, 0]} castShadow={!ghost} />
      <mesh geometry={robberShouldersGeo} material={cloakMat} position={[0, 0.29, 0]} scale={[1.1, 0.75, 0.9]} castShadow={!ghost} />
      <mesh geometry={robberHeadGeo} material={cloakMat} position={[0, 0.4, 0.01]} castShadow={!ghost} />
      <mesh geometry={robberHoodGeo} material={cloakMat} position={[0, 0.47, -0.01]} rotation={[-0.25, 0, 0]} castShadow={!ghost} />
      {!ghost && (
        <>
          <mesh geometry={robberEyeGeo} material={robberEyeMat} position={[-0.025, 0.405, 0.072]} />
          <mesh geometry={robberEyeGeo} material={robberEyeMat} position={[0.025, 0.405, 0.072]} />
        </>
      )}
    </group>
  );
}

/** Slight offset from tile center so the blocked number token remains readable underneath. */
export function robberOffsetPos(hexId: number): [number, number] {
  const h = TOPOLOGY.hexes[hexId];
  if (!h) return [0, 0];
  return [h.x + 0.22, h.z + 0.14];
}

export function RobberPawn({ robberHex }: { robberHex: number }) {
  const robberJump = useStore((s) => s.robberJump);
  const groupRef = useRef<THREE.Group>(null);
  const auraRef = useRef<THREE.Mesh>(null);
  const shockRef = useRef<THREE.Mesh>(null);

  const auraMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const discMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#581c87',
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  );
  const shockMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#c084fc',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useFrame(({ clock }) => {
    if (!groupRef.current || robberHex < 0) return;
    const [tx, tz] = robberOffsetPos(robberHex);
    const now = performance.now();
    const jumpDur = 0.72;

    if (robberJump && robberJump.to === robberHex) {
      const elapsed = (now - robberJump.start) / 1000;
      if (elapsed >= 0 && elapsed < jumpDur) {
        const t = clamp01(elapsed / jumpDur);
        const [fx, fz] = robberOffsetPos(robberJump.from >= 0 ? robberJump.from : robberHex);
        const x = THREE.MathUtils.lerp(fx, tx, easeOutCubic(t));
        const z = THREE.MathUtils.lerp(fz, tz, easeOutCubic(t));
        const arc = Math.sin(Math.PI * t) * 1.65;
        groupRef.current.position.set(x, TILE_TOP + arc, z);
        // Lean slightly in direction of travel
        const angle = Math.atan2(tx - fx, tz - fz);
        groupRef.current.rotation.set(Math.sin(Math.PI * t) * 0.32, angle, 0);
      } else {
        groupRef.current.position.set(tx, TILE_TOP, tz);
        groupRef.current.rotation.set(0, Math.sin(clock.elapsedTime * 0.8) * 0.2, 0);
      }
      // Landing purple shockwave ring
      const after = elapsed - jumpDur;
      if (shockRef.current) {
        if (after >= 0 && after < 0.6) {
          shockRef.current.visible = true;
          shockRef.current.position.set(tx, TILE_TOP + 0.025, tz);
          const p = after / 0.6;
          shockRef.current.scale.setScalar(1 + p * 2.4);
          shockMat.opacity = (1 - p) * 0.85;
        } else {
          shockRef.current.visible = false;
        }
      }
    } else {
      groupRef.current.position.set(tx, TILE_TOP, tz);
      groupRef.current.rotation.set(0, Math.sin(clock.elapsedTime * 0.8) * 0.2, 0);
      if (shockRef.current) shockRef.current.visible = false;
    }

    if (auraRef.current) {
      const pulse = 1 + Math.sin(clock.elapsedTime * 3.2) * 0.12;
      auraRef.current.scale.setScalar(pulse);
      auraMat.opacity = 0.5 + Math.sin(clock.elapsedTime * 3.2) * 0.22;
    }
  });

  if (robberHex < 0) return null;
  const [ix, iz] = robberOffsetPos(robberHex);

  return (
    <>
      <group ref={groupRef} position={[ix, TILE_TOP, iz]}>
        <RobberFigure />
        <mesh geometry={auraDiscGeo} material={discMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} />
        <mesh ref={auraRef} geometry={auraRingGeo} material={auraMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]} />
      </group>
      <mesh ref={shockRef} geometry={auraRingGeo} material={shockMat} rotation={[-Math.PI / 2, 0, 0]} visible={false} />
    </>
  );
}

// ============================================================
// 2. 3D TUMBLING DICE
// ============================================================
const dieGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);

/**
 * BoxGeometry face material indices: 0:+X, 1:-X, 2:+Y(top), 3:-Y(bottom), 4:+Z, 5:-Z
 * Materials ordered as [3, 4, 1, 6, 2, 5].
 * Returns Euler rotation so face `v` lands facing straight up (+Y).
 */
function targetRotationForDieValue(v: number): [number, number, number] {
  switch (v) {
    case 1:
      return [0, 0, 0];
    case 6:
      return [Math.PI, 0, 0];
    case 2:
      return [-Math.PI / 2, 0, 0];
    case 5:
      return [Math.PI / 2, 0, 0];
    case 3:
      return [0, 0, Math.PI / 2];
    case 4:
      return [0, 0, -Math.PI / 2];
    default:
      return [0, 0, 0];
  }
}

export function Dice3D() {
  const dice = useStore((s) => s.dice);
  const d1Ref = useRef<THREE.Mesh>(null);
  const d2Ref = useRef<THREE.Mesh>(null);
  const groupRef = useRef<THREE.Group>(null);

  const materials = useMemo(() => {
    const order = [3, 4, 1, 6, 2, 5];
    return order.map(
      (n) =>
        new THREE.MeshStandardMaterial({
          map: dieFaceTexture(n),
          roughness: 0.35,
          metalness: 0.05,
          transparent: true,
        }),
    );
  }, []);

  useFrame(() => {
    if (!groupRef.current || !d1Ref.current || !d2Ref.current) return;
    if (!dice) {
      groupRef.current.visible = false;
      return;
    }
    const elapsed = (performance.now() - dice.start) / 1000;
    const rollDur = 1.35;
    const holdDur = 3.3;

    if (elapsed < 0 || elapsed > holdDur) {
      groupRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;

    const fade = elapsed > holdDur - 0.5 ? clamp01((holdDur - elapsed) / 0.5) : 1;
    for (const m of materials) m.opacity = fade;

    const t = clamp01(elapsed / rollDur);
    const bounce = easeOutBounce(t);
    const slide = easeOutCubic(t);

    const [v1, v2] = dice.values;
    const r1 = targetRotationForDieValue(v1);
    const r2 = targetRotationForDieValue(v2);

    // Die 1 tossed from left-front toward center-left
    const y1 = TILE_TOP + 0.23 + (1 - bounce) * 2.3;
    d1Ref.current.position.set(THREE.MathUtils.lerp(-1.9, -0.34, slide), y1, THREE.MathUtils.lerp(1.8, 0.12, slide));
    const spin1 = (1 - slide) * Math.PI * 6;
    d1Ref.current.rotation.set(r1[0] + spin1, r1[1] + (1 - slide) * Math.PI * 4 + 0.25, r1[2] + spin1);
    d1Ref.current.scale.setScalar(fade);

    // Die 2 tossed slightly offset toward center-right
    const t2 = clamp01((elapsed - 0.06) / rollDur);
    const bounce2 = easeOutBounce(t2);
    const slide2 = easeOutCubic(t2);
    const y2 = TILE_TOP + 0.23 + (1 - bounce2) * 2.55;
    d2Ref.current.position.set(THREE.MathUtils.lerp(-1.3, 0.36, slide2), y2, THREE.MathUtils.lerp(2.1, -0.1, slide2));
    const spin2 = (1 - slide2) * Math.PI * 8;
    d2Ref.current.rotation.set(r2[0] - spin2, r2[1] - (1 - slide2) * Math.PI * 4 - 0.35, r2[2] + spin2);
    d2Ref.current.scale.setScalar(fade);
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={d1Ref} geometry={dieGeo} material={materials} castShadow />
      <mesh ref={d2Ref} geometry={dieGeo} material={materials} castShadow />
    </group>
  );
}

// ============================================================
// 3. GOLDEN RESOURCE BURST PILLARS + SCREEN FLYER DISPATCH
// ============================================================
const pillarGeo = new THREE.CylinderGeometry(0.42, 0.62, 2.6, 20, 1, true);
const burstRingGeo = new THREE.RingGeometry(0.32, 0.72, 28);
const SPARK_SEEDS = Array.from({ length: 14 }, (_, i) => ({
  angle: (i / 14) * Math.PI * 2 + (i % 3) * 0.3,
  radius: 0.18 + (i % 5) * 0.11,
  speed: 0.8 + (i % 4) * 0.35,
  offset: (i % 7) * 0.1,
}));

function HexGoldenPillar({ hexId, start }: { hexId: number; start: number }) {
  const info = TOPOLOGY.hexes[hexId];
  const groupRef = useRef<THREE.Group>(null);
  const pillarRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.Group>(null);
  const glowMap = useMemo(() => glowSpriteTexture(), []);

  const pillarMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const ringMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fde68a',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const sparkMat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: glowMap,
        color: '#fef08a',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [glowMap],
  );

  useFrame(() => {
    if (!groupRef.current) return;
    const elapsed = (performance.now() - start) / 1000;
    const dur = 1.75;
    if (elapsed < 0 || elapsed > dur) {
      groupRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;
    const p = elapsed / dur;
    const env = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;

    pillarMat.opacity = env * 0.42;
    if (pillarRef.current) {
      pillarRef.current.scale.set(1 - p * 0.2, 0.5 + easeOutCubic(Math.min(1, p * 2)) * 0.9, 1 - p * 0.2);
      pillarRef.current.rotation.y = elapsed * 1.5;
    }
    ringMat.opacity = (1 - p) * 0.75;
    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.8 + easeOutCubic(p) * 1.1);
    }
    if (sparksRef.current) {
      sparkMat.opacity = env * 0.95;
      sparksRef.current.children.forEach((sp, i) => {
        const s = SPARK_SEEDS[i];
        const a = s.angle + elapsed * 1.8;
        const y = ((elapsed * s.speed + s.offset) % 1.4) * 1.6;
        sp.position.set(Math.cos(a) * s.radius, 0.08 + y, Math.sin(a) * s.radius);
      });
    }
  });

  if (!info) return null;

  return (
    <group ref={groupRef} position={[info.x, TILE_TOP, info.z]} visible={false}>
      <mesh ref={pillarRef} geometry={pillarGeo} material={pillarMat} position={[0, 1.3, 0]} />
      <mesh ref={ringRef} geometry={burstRingGeo} material={ringMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} />
      <group ref={sparksRef}>
        {SPARK_SEEDS.map((_, i) => (
          <sprite key={i} material={sparkMat} scale={[0.18, 0.18, 0.18]} />
        ))}
      </group>
    </group>
  );
}

export function ResourceBurst() {
  const production = useStore((s) => s.production);
  const addFlyers = useStore((s) => s.addFlyers);
  const { camera, gl } = useThree();
  const dispatchedId = useRef<number>(-1);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    if (!production || dispatchedId.current === production.id) return;
    if (performance.now() < production.start) return;
    dispatchedId.current = production.id;

    const rect = gl.domElement.getBoundingClientRect();
    const flyers: { resource: typeof production.items[number]['resource']; x: number; y: number; playerId: string; delay: number }[] = [];
    let idx = 0;
    for (const item of production.items) {
      const h = TOPOLOGY.hexes[item.hexId];
      if (!h) continue;
      projVec.set(h.x, TILE_TOP + 0.45, h.z).project(camera);
      const sx = rect.left + ((projVec.x + 1) / 2) * rect.width;
      const sy = rect.top + ((-projVec.y + 1) / 2) * rect.height;
      for (let k = 0; k < item.amount; k++) {
        flyers.push({
          resource: item.resource,
          x: sx + (k - (item.amount - 1) / 2) * 18,
          y: sy,
          playerId: item.playerId,
          delay: idx * 95,
        });
        idx++;
      }
    }
    if (flyers.length) addFlyers(flyers);
  });

  // Reset guard if production clears
  useEffect(() => {
    if (!production) dispatchedId.current = -1;
  }, [production]);

  const hexIds = useMemo(() => {
    if (!production) return [];
    return [...new Set(production.items.map((i) => i.hexId))];
  }, [production]);

  if (!production) return null;

  return (
    <group>
      {hexIds.map((hid) => (
        <HexGoldenPillar key={`${production.id}-${hid}`} hexId={hid} start={production.start} />
      ))}
    </group>
  );
}
