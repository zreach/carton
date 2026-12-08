// 3D Q-Chibi Kessoku Band Workers & Port Sailors:
// - 4 distinct chibi models (Bocchi, Nijika with Dorito ahoge, Ryo, Kita)
// - Terrain-specific labor props & animations (forest axe, hills brick, pasture shepherd + lamb, fields sickle, mountains pickaxe)
// - Harvest celebration (collective high jumps + raised arms + golden star burst)
// - Robber invasion panic (crouching/shrinking down + covering head + rapid shivering + sweat drop)
// - Port maritime trade (wooden sailboat with chibi merchant sailing out to sea and returning to pier)
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  TERRAIN_RESOURCE,
  TOPOLOGY,
  getCharacterByColor,
  type Board,
  type Building,
  type CharacterId,
  type Player,
  type Port,
  type Terrain,
} from '@catan/shared';
import { useStore } from '../store';
import { TILE_TOP, glowSpriteTexture } from './util';

// ============================================================
// SHARED GEOMETRIES & MATERIALS
// ============================================================
const headGeo = new THREE.SphereGeometry(0.056, 12, 10);
const hairCapGeo = new THREE.SphereGeometry(0.06, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
const longHairBackGeo = new THREE.BoxGeometry(0.1, 0.1, 0.045);
const sideLockGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.075, 6);
const cubeClipGeo = new THREE.BoxGeometry(0.022, 0.022, 0.022);
const doritoGeo = new THREE.ConeGeometry(0.024, 0.052, 3);
const ponyPuffGeo = new THREE.SphereGeometry(0.03, 8, 8);
const pinBarGeo = new THREE.BoxGeometry(0.026, 0.007, 0.01);

const eyeGeo = new THREE.SphereGeometry(0.0085, 6, 6);
const blushGeo = new THREE.SphereGeometry(0.009, 6, 6);
const bodyGeo = new THREE.ConeGeometry(0.052, 0.11, 8);
const armGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.07, 6);
const footGeo = new THREE.SphereGeometry(0.016, 6, 6);

// Tool geometries
const shaftGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.11, 5);
const axeBladeGeo = new THREE.BoxGeometry(0.036, 0.028, 0.01);
const heldBrickGeo = new THREE.BoxGeometry(0.055, 0.028, 0.032);
const staffGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.17, 5);
const staffHookGeo = new THREE.TorusGeometry(0.018, 0.005, 5, 10, Math.PI * 1.35);
const sickleGeo = new THREE.TorusGeometry(0.032, 0.005, 5, 10, Math.PI * 1.15);
const pickHeadGeo = new THREE.BoxGeometry(0.068, 0.013, 0.013);
const miniLambGeo = new THREE.IcosahedronGeometry(0.032, 0);
const sweatGeo = new THREE.ConeGeometry(0.016, 0.038, 6);

// Boat geometries
const hullGeo = new THREE.CylinderGeometry(0.14, 0.09, 0.09, 6);
const mastGeo = new THREE.CylinderGeometry(0.01, 0.012, 0.34, 6);
const sailGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.18, 0.04);
  s.lineTo(0, 0.24);
  s.closePath();
  return new THREE.ShapeGeometry(s);
})();
const crateGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
const wakeRingGeo = new THREE.RingGeometry(0.15, 0.24, 18);

const skinMat = new THREE.MeshStandardMaterial({ color: '#ffe4d0', roughness: 0.75 });
const eyeMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
const blushMat = new THREE.MeshBasicMaterial({ color: '#fb7185' });
const shoeMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });
const woodToolMat = new THREE.MeshStandardMaterial({ color: '#78502b', roughness: 0.85, flatShading: true });
const ironToolMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.45, roughness: 0.4, flatShading: true });
const goldToolMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.35, roughness: 0.4, flatShading: true });
const brickToolMat = new THREE.MeshStandardMaterial({ color: '#b44328', roughness: 0.85, flatShading: true });
const lambWoolMat = new THREE.MeshStandardMaterial({ color: '#fafaf9', roughness: 0.95, flatShading: true });
const blueClipMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.4 });
const yellowClipMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.4 });
const redBowMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.5 });
const sweatMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.9, toneMapped: false });
const hullMat = new THREE.MeshStandardMaterial({ color: '#7c5330', roughness: 0.85, flatShading: true });
const crateMat = new THREE.MeshStandardMaterial({ color: '#b47b44', roughness: 0.85, flatShading: true });

const charMatCache = new Map<string, { hair: THREE.Material; outfit: THREE.Material }>();
function getCharMats(hairColor: string, outfitColor: string) {
  const key = `${hairColor}|${outfitColor}`;
  let hit = charMatCache.get(key);
  if (!hit) {
    hit = {
      hair: new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.65, flatShading: true }),
      outfit: new THREE.MeshStandardMaterial({ color: outfitColor, roughness: 0.72, flatShading: true }),
    };
    charMatCache.set(key, hit);
  }
  return hit;
}

// ============================================================
// 1. CHIBI 3D FIGURE (BOCCHI / NIJIKA / RYO / KITA)
// ============================================================
function ToolMesh({ terrain }: { terrain: Terrain | 'sailor' }) {
  switch (terrain) {
    case 'forest':
      // Woodcutter axe
      return (
        <group position={[0, -0.04, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh geometry={shaftGeo} material={woodToolMat} />
          <mesh geometry={axeBladeGeo} material={ironToolMat} position={[0, 0.04, 0.015]} />
        </group>
      );
    case 'hills':
      // Clay brick
      return <mesh geometry={heldBrickGeo} material={brickToolMat} position={[-0.03, -0.04, 0.035]} />;
    case 'pasture':
      // Shepherd's crook
      return (
        <group position={[0, -0.02, 0.025]}>
          <mesh geometry={staffGeo} material={woodToolMat} />
          <mesh geometry={staffHookGeo} material={woodToolMat} position={[0, 0.09, 0.012]} rotation={[0, Math.PI / 2, 0]} />
        </group>
      );
    case 'fields':
      // Golden harvesting sickle
      return (
        <group position={[0, -0.04, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh geometry={shaftGeo} material={woodToolMat} scale={[1, 0.7, 1]} />
          <mesh geometry={sickleGeo} material={goldToolMat} position={[0.02, 0.045, 0]} rotation={[0, 0, -0.4]} />
        </group>
      );
    case 'mountains':
      // Miner's pickaxe
      return (
        <group position={[0, -0.04, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh geometry={shaftGeo} material={woodToolMat} />
          <mesh geometry={pickHeadGeo} material={ironToolMat} position={[0, 0.048, 0]} rotation={[0, Math.PI / 2, 0]} />
        </group>
      );
    default:
      return null;
  }
}

function HairAccessories({ id, hairMat }: { id: CharacterId; hairMat: THREE.Material }) {
  switch (id) {
    case 'bocchi':
      return (
        <>
          <mesh geometry={longHairBackGeo} material={hairMat} position={[0, -0.02, -0.032]} />
          <mesh geometry={sideLockGeo} material={hairMat} position={[-0.048, -0.022, 0.02]} />
          <mesh geometry={sideLockGeo} material={hairMat} position={[0.048, -0.022, 0.02]} />
          {/* Blue & Yellow Cube Hairclips! */}
          <mesh geometry={cubeClipGeo} material={blueClipMat} position={[0.048, 0.012, 0.038]} rotation={[0.2, 0.3, -0.2]} />
          <mesh geometry={cubeClipGeo} material={yellowClipMat} position={[0.045, -0.01, 0.042]} rotation={[-0.1, 0.2, 0.2]} />
        </>
      );
    case 'nijika':
      return (
        <>
          {/* Iconic Dorito Triangular Ahoge on top! */}
          <mesh geometry={doritoGeo} material={hairMat} position={[0.005, 0.082, 0.005]} rotation={[0, 0, -0.12]} />
          {/* Side ponytail + red ribbon */}
          <mesh geometry={ponyPuffGeo} material={hairMat} position={[0.062, -0.018, -0.005]} />
          <mesh geometry={cubeClipGeo} material={redBowMat} position={[0.052, 0.004, 0.01]} scale={[0.8, 0.55, 0.8]} />
        </>
      );
    case 'ryo':
      return (
        <>
          <mesh geometry={sideLockGeo} material={hairMat} position={[0.05, -0.018, 0.018]} />
          <mesh geometry={pinBarGeo} material={yellowClipMat} position={[-0.038, 0.018, 0.046]} rotation={[0, -0.3, 0.25]} />
        </>
      );
    case 'kita':
      return (
        <>
          <mesh geometry={longHairBackGeo} material={hairMat} position={[0, -0.015, -0.03]} scale={[0.92, 0.85, 0.9]} />
          {/* Side loop ponytail */}
          <mesh geometry={ponyPuffGeo} material={hairMat} position={[0.064, 0.008, -0.005]} scale={[0.9, 1.1, 0.9]} />
        </>
      );
  }
}

// ============================================================
// 2. HEX WORKER INSTANCE (LABOR / CHEER / ROBBER FEAR)
// ============================================================
interface WorkerSpec {
  key: string;
  hexId: number;
  terrain: Terrain;
  playerId: string;
  color: string;
  playerIndex: number;
  localX: number;
  localZ: number;
  facing: number;
  phaseOffset: number;
}

function HexChibiWorker({
  spec,
  robberOnHex,
}: {
  spec: WorkerSpec;
  robberOnHex: boolean;
}) {
  const ch = getCharacterByColor(spec.color, spec.playerIndex);
  const { hair, outfit } = useMemo(() => getCharMats(ch.hairColor, ch.outfitColor), [ch.hairColor, ch.outfitColor]);
  const glowMap = useMemo(() => glowSpriteTexture(), []);
  const cheerStarMat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: glowMap,
        color: '#fde047',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [glowMap],
  );

  const rootRef = useRef<THREE.Group>(null);
  const bodyWrapRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const sweatRef = useRef<THREE.Mesh>(null);
  const starRef = useRef<THREE.Sprite>(null);
  const lambRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!rootRef.current || !bodyWrapRef.current || !leftArmRef.current || !rightArmRef.current) return;

    const t = clock.elapsedTime + spec.phaseOffset;
    const st = useStore.getState();
    const now = performance.now();

    // Check if robber is effectively invading right now (wait for parabolic landing if jumping here)
    const jumpingHere =
      st.robberJump && st.robberJump.to === spec.hexId && (now - st.robberJump.start) / 1000 < 0.55;
    const isScared = robberOnHex && !jumpingHere;

    // Check if this worker just harvested resources!
    const prod = st.production;
    const prodElapsed = prod ? (now - prod.start) / 1000 : -1;
    const isCheering =
      !isScared &&
      !!prod &&
      prodElapsed >= 0 &&
      prodElapsed <= 2.35 &&
      prod.items.some((it) => it.hexId === spec.hexId && it.playerId === spec.playerId);

    if (sweatRef.current) sweatRef.current.visible = isScared;
    if (starRef.current) starRef.current.visible = isCheering;

    // 1. ROBBER INVASION: shrink/cower down + cover head + shiver rapidly!
    if (isScared) {
      const shiver = Math.sin(t * 45) * 0.013;
      rootRef.current.position.set(spec.localX + shiver, 0, spec.localZ + Math.cos(t * 39) * 0.008);
      rootRef.current.rotation.set(0, spec.facing, Math.sin(t * 36) * 0.08);
      bodyWrapRef.current.scale.set(1.14, 0.66, 1.14);
      bodyWrapRef.current.rotation.set(0.38, 0, 0);
      leftArmRef.current.rotation.set(-2.5, 0, 0.45);
      rightArmRef.current.rotation.set(-2.5, 0, -0.45);
      if (sweatRef.current) {
        sweatRef.current.position.y = 0.22 + Math.sin(t * 8) * 0.015;
      }
      return;
    }

    bodyWrapRef.current.scale.set(1, 1, 1);

    // 2. HARVEST CELEBRATION: jump high together + cheer with both arms up + spin!
    if (isCheering) {
      const jump = Math.abs(Math.sin(prodElapsed * 11 + spec.phaseOffset)) * 0.25;
      rootRef.current.position.set(spec.localX, jump, spec.localZ);
      rootRef.current.rotation.set(0, spec.facing + prodElapsed * 5.2, Math.sin(prodElapsed * 14) * 0.12);
      bodyWrapRef.current.rotation.set(-0.12, 0, 0);
      leftArmRef.current.rotation.set(-2.7, 0, -0.35);
      rightArmRef.current.rotation.set(-2.7, 0, 0.35);
      if (starRef.current) {
        starRef.current.position.y = 0.28 + Math.sin(prodElapsed * 16) * 0.03;
      }
      return;
    }

    // 3. TERRAIN-SPECIFIC LABOR ANIMATION
    switch (spec.terrain) {
      case 'forest': {
        // Chopping wood with axe
        const chop = Math.sin(t * 4.8);
        rootRef.current.position.set(spec.localX, Math.max(0, chop) * 0.012, spec.localZ);
        rootRef.current.rotation.set(0, spec.facing, 0);
        bodyWrapRef.current.rotation.set(chop > 0 ? chop * 0.22 : 0, chop * 0.18, 0);
        rightArmRef.current.rotation.set(-0.9 + chop * 1.05, 0, -0.15);
        leftArmRef.current.rotation.set(-0.35 + chop * 0.25, 0, 0.2);
        break;
      }
      case 'hills': {
        // Squatting to mold & carry clay bricks
        const lift = 0.5 + 0.5 * Math.sin(t * 3.0);
        rootRef.current.position.set(spec.localX, 0, spec.localZ);
        rootRef.current.rotation.set(0, spec.facing + Math.sin(t * 1.5) * 0.45, 0);
        bodyWrapRef.current.scale.set(1, 0.86 + lift * 0.16, 1);
        bodyWrapRef.current.rotation.set((1 - lift) * 0.28, 0, 0);
        rightArmRef.current.rotation.set(-0.85 - lift * 0.45, 0, -0.15);
        leftArmRef.current.rotation.set(-0.85 - lift * 0.45, 0, 0.15);
        break;
      }
      case 'pasture': {
        // Strolling & waving shepherd's crook beside hopping lamb
        const walk = Math.sin(t * 2.6);
        rootRef.current.position.set(
          spec.localX + Math.cos(t * 1.2) * 0.035,
          Math.abs(walk) * 0.015,
          spec.localZ + Math.sin(t * 1.2) * 0.035,
        );
        rootRef.current.rotation.set(0, spec.facing + Math.sin(t * 1.2) * 0.5, walk * 0.06);
        bodyWrapRef.current.rotation.set(0, 0, 0);
        rightArmRef.current.rotation.set(-0.55 + Math.sin(t * 3.2) * 0.3, 0, -0.15);
        leftArmRef.current.rotation.set(walk * 0.4, 0, 0.22);
        if (lambRef.current) {
          lambRef.current.position.y = 0.03 + Math.abs(Math.sin(t * 4.2)) * 0.035;
        }
        break;
      }
      case 'fields': {
        // Sweeping harvesting sickle across wheat
        const sweep = Math.sin(t * 3.8);
        rootRef.current.position.set(spec.localX, 0, spec.localZ);
        rootRef.current.rotation.set(0, spec.facing + sweep * 0.45, 0);
        bodyWrapRef.current.rotation.set(0.22, sweep * 0.25, 0);
        rightArmRef.current.rotation.set(-0.8, sweep * 0.7, -0.35);
        leftArmRef.current.rotation.set(-0.3, -sweep * 0.3, 0.25);
        break;
      }
      case 'mountains': {
        // Overhead mining swing with pickaxe
        const strike = Math.sin(t * 4.4);
        rootRef.current.position.set(spec.localX, Math.max(0, -strike) * 0.016, spec.localZ);
        rootRef.current.rotation.set(0, spec.facing, 0);
        bodyWrapRef.current.rotation.set(strike > 0 ? strike * 0.32 : -0.12, 0, 0);
        rightArmRef.current.rotation.set(-1.35 + strike * 1.25, 0, -0.1);
        leftArmRef.current.rotation.set(-0.5 + strike * 0.35, 0, 0.2);
        break;
      }
      default:
        break;
    }
  });

  return (
    <group ref={rootRef} position={[spec.localX, 0, spec.localZ]} rotation={[0, spec.facing, 0]} scale={1.18}>
      <group ref={bodyWrapRef}>
        {/* Feet */}
        <mesh geometry={footGeo} material={shoeMat} position={[-0.022, 0.014, 0.008]} />
        <mesh geometry={footGeo} material={shoeMat} position={[0.022, 0.014, 0.008]} />
        {/* Chibi tunic body */}
        <mesh geometry={bodyGeo} material={outfit} position={[0, 0.072, 0]} castShadow />
        {/* Articulated Left Arm */}
        <group ref={leftArmRef} position={[-0.048, 0.105, 0]}>
          <mesh geometry={armGeo} material={outfit} position={[0, -0.028, 0]} />
        </group>
        {/* Articulated Right Arm + Labor Tool */}
        <group ref={rightArmRef} position={[0.048, 0.105, 0]}>
          <mesh geometry={armGeo} material={outfit} position={[0, -0.028, 0]} />
          <ToolMesh terrain={spec.terrain} />
        </group>
        {/* Big Chibi Head */}
        <group position={[0, 0.172, 0]}>
          <mesh geometry={headGeo} material={skinMat} castShadow />
          <mesh geometry={hairCapGeo} material={hair} rotation={[-0.14, 0, 0]} castShadow />
          <HairAccessories id={ch.id} hairMat={hair} />
          {/* Cute eyes & rosy cheeks */}
          <mesh geometry={eyeGeo} material={eyeMat} position={[-0.02, -0.004, 0.05]} />
          <mesh geometry={eyeGeo} material={eyeMat} position={[0.02, -0.004, 0.05]} />
          <mesh geometry={blushGeo} material={blushMat} position={[-0.032, -0.016, 0.044]} />
          <mesh geometry={blushGeo} material={blushMat} position={[0.032, -0.016, 0.044]} />
        </group>
      </group>

      {/* Companion mini-lamb when herding sheep */}
      {spec.terrain === 'pasture' && !robberOnHex && (
        <mesh ref={lambRef} geometry={miniLambGeo} material={lambWoolMat} position={[0.095, 0.03, 0.03]} castShadow />
      )}

      {/* Panic sweat-drop when robber invades */}
      <mesh ref={sweatRef} geometry={sweatGeo} material={sweatMat} position={[0.055, 0.23, 0.03]} visible={false} />

      {/* Golden celebration sparkle when harvesting */}
      <sprite ref={starRef} material={cheerStarMat} position={[0, 0.28, 0]} scale={[0.16, 0.16, 0.16]} visible={false} />
    </group>
  );
}

// ============================================================
// 3. PORT SAILING TRADE BOAT + CHIBI MERCHANT
// ============================================================
function PortTradeSailboat({
  port,
  color,
  playerIndex,
}: {
  port: Port;
  color: string;
  playerIndex: number;
}) {
  const slot = useMemo(() => TOPOLOGY.portSlots.find((s) => s.edgeId === port.edgeId)!, [port.edgeId]);
  const edge = TOPOLOGY.edges[port.edgeId];
  const ch = getCharacterByColor(color, playerIndex);
  const { hair, outfit } = useMemo(() => getCharMats(ch.hairColor, ch.outfitColor), [ch.hairColor, ch.outfitColor]);

  const sailMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: ch.color,
        roughness: 0.6,
        side: THREE.DoubleSide,
        flatShading: true,
      }),
    [ch.color],
  );
  const wakeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  );

  const boatRef = useRef<THREE.Group>(null);
  const wakeRef = useRef<THREE.Mesh>(null);
  const armRef = useRef<THREE.Group>(null);

  const dockX = edge.x + slot.nx * 0.55;
  const dockZ = edge.z + slot.nz * 0.55;
  const outHeading = Math.atan2(slot.nx, slot.nz);

  useFrame(({ clock }) => {
    if (!boatRef.current) return;
    const t = clock.elapsedTime * 0.55 + port.id * 1.9;
    // Smooth back-and-forth voyage: u in [0, 1]
    const u = 0.5 - 0.5 * Math.cos(t);
    const goingOut = Math.sin(t) >= 0;
    const dist = 0.42 + u * 1.25; // sails out from pier into the open ocean and back!
    const x = dockX + slot.nx * dist;
    const z = dockZ + slot.nz * dist;
    const bob = Math.sin(clock.elapsedTime * 2.4 + port.id) * 0.025;

    boatRef.current.position.set(x, 0.065 + bob, z);
    // Smoothly turn boat around at each end of the trade route
    const targetYaw = goingOut ? outHeading : outHeading + Math.PI;
    boatRef.current.rotation.set(
      Math.sin(clock.elapsedTime * 2.1 + port.id) * 0.06,
      targetYaw,
      Math.cos(clock.elapsedTime * 1.8 + port.id) * 0.07,
    );

    if (armRef.current) {
      // Chibi merchant waves happily while sailing!
      armRef.current.rotation.set(-2.2 + Math.sin(clock.elapsedTime * 5) * 0.35, 0, -0.35);
    }
    if (wakeRef.current) {
      wakeRef.current.position.set(x, 0.035, z);
      const pulse = 1 + 0.18 * Math.sin(clock.elapsedTime * 3.4 + port.id);
      wakeRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group>
      <mesh ref={wakeRef} geometry={wakeRingGeo} material={wakeMat} rotation={[-Math.PI / 2, 0, 0]} />
      <group ref={boatRef} position={[dockX + slot.nx * 0.6, 0.065, dockZ + slot.nz * 0.6]}>
        {/* Wooden boat hull (elongated along Z) */}
        <mesh geometry={hullGeo} material={hullMat} scale={[0.85, 1, 1.65]} castShadow />
        {/* Mast & colored trade sail */}
        <mesh geometry={mastGeo} material={woodToolMat} position={[0, 0.19, -0.02]} castShadow />
        <mesh geometry={sailGeo} material={sailMat} position={[0, 0.09, -0.02]} rotation={[0, Math.PI / 2, 0]} castShadow />
        {/* Trade cargo crates */}
        <mesh geometry={crateGeo} material={crateMat} position={[-0.03, 0.07, -0.1]} castShadow />
        <mesh geometry={crateGeo} material={goldToolMat} position={[0.035, 0.065, -0.09]} scale={0.82} castShadow />

        {/* Chibi Captain standing at the bow! */}
        <group position={[0, 0.045, 0.085]} scale={0.9}>
          <mesh geometry={bodyGeo} material={outfit} position={[0, 0.072, 0]} castShadow />
          <group position={[-0.048, 0.105, 0]}>
            <mesh geometry={armGeo} material={outfit} position={[0, -0.028, 0]} />
          </group>
          <group ref={armRef} position={[0.048, 0.105, 0]}>
            <mesh geometry={armGeo} material={outfit} position={[0, -0.028, 0]} />
          </group>
          <group position={[0, 0.172, 0]}>
            <mesh geometry={headGeo} material={skinMat} castShadow />
            <mesh geometry={hairCapGeo} material={hair} rotation={[-0.14, 0, 0]} castShadow />
            <HairAccessories id={ch.id} hairMat={hair} />
            <mesh geometry={eyeGeo} material={eyeMat} position={[-0.02, -0.004, 0.05]} />
            <mesh geometry={eyeGeo} material={eyeMat} position={[0.02, -0.004, 0.05]} />
            <mesh geometry={blushGeo} material={blushMat} position={[-0.032, -0.016, 0.044]} />
            <mesh geometry={blushGeo} material={blushMat} position={[0.032, -0.016, 0.044]} />
          </group>
        </group>
      </group>
    </group>
  );
}

// ============================================================
// 4. TOP-LEVEL CHIBI WORLD ORCHESTRATOR
// ============================================================
export function ChibiWorld({
  board,
  buildings,
  players,
  robberHex,
}: {
  board: Board;
  buildings: Record<number, Building>;
  players: Player[];
  robberHex: number;
}) {
  const playerMap = useMemo(() => {
    const m = new Map<string, { color: string; idx: number }>();
    players.forEach((p, idx) => m.set(p.id, { color: p.color, idx }));
    return m;
  }, [players]);

  // Compute chibi workers on every resource-producing hex where players own adjacent buildings
  const workersByHex = useMemo(() => {
    const out: { hexId: number; x: number; z: number; workers: WorkerSpec[] }[] = [];

    for (const hex of board.hexes) {
      if (!TERRAIN_RESOURCE[hex.terrain]) continue;
      const info = TOPOLOGY.hexes[hex.id];

      // Tally potential income weight per player on this hex
      const weights = new Map<string, number>();
      for (const vid of info.vertices) {
        const b = buildings[vid];
        if (!b) continue;
        weights.set(b.owner, (weights.get(b.owner) ?? 0) + (b.type === 'city' ? 2 : 1));
      }
      if (weights.size === 0) continue;

      // Expand into individual chibi workers (2 workers for 1 settlement, 3 for city, capped at 6 per hex)
      const owners: string[] = [];
      for (const [pid, w] of weights.entries()) {
        const count = w >= 2 ? 3 : 2;
        for (let k = 0; k < count; k++) owners.push(pid);
      }
      const capped = owners.slice(0, 6);

      // Position workers neatly on the front/side arc of the tile (avoiding center token & robber offset [0.22, 0.14])
      const specs: WorkerSpec[] = capped.map((pid, idx) => {
        const pInfo = playerMap.get(pid) ?? { color: '#ec4899', idx: 0 };
        // Spread angles across the visible front arc (+Z side, 12°..168°) so chibis are never hidden behind back mountains
        const spanStart = 0.22;
        const spanEnd = Math.PI - 0.22;
        const baseAngle =
          capped.length === 1
            ? Math.PI * 0.65
            : spanStart + (idx / (capped.length - 1)) * (spanEnd - spanStart) + ((hex.id + idx) % 2 ? 0.06 : -0.06);
        const r = 0.45 + (idx % 2) * 0.08;
        const lx = Math.cos(baseAngle) * r;
        const lz = Math.sin(baseAngle) * r;
        return {
          key: `${hex.id}-${pid}-${idx}`,
          hexId: hex.id,
          terrain: hex.terrain,
          playerId: pid,
          color: pInfo.color,
          playerIndex: pInfo.idx,
          localX: lx,
          localZ: lz,
          facing: Math.atan2(-lx, 0.35 - lz), // face slightly toward viewer / work area
          phaseOffset: idx * 1.37 + hex.id * 0.71,
        };
      });

      out.push({ hexId: hex.id, x: info.x, z: info.z, workers: specs });
    }
    return out;
  }, [board.hexes, buildings, playerMap]);

  // Compute occupied ports -> maritime trade sailboats
  const occupiedPorts = useMemo(() => {
    const list: { port: Port; color: string; playerIndex: number }[] = [];
    for (const port of board.ports) {
      const b = buildings[port.vertices[0]] ?? buildings[port.vertices[1]];
      if (!b) continue;
      const pInfo = playerMap.get(b.owner) ?? { color: '#ec4899', idx: 0 };
      list.push({ port, color: pInfo.color, playerIndex: pInfo.idx });
    }
    return list;
  }, [board.ports, buildings, playerMap]);

  return (
    <group>
      {workersByHex.map((group) => (
        <group key={group.hexId} position={[group.x, TILE_TOP, group.z]}>
          {group.workers.map((w) => (
            <HexChibiWorker key={w.key} spec={w} robberOnHex={robberHex === group.hexId} />
          ))}
        </group>
      ))}

      {occupiedPorts.map((item) => (
        <PortTradeSailboat
          key={item.port.id}
          port={item.port}
          color={item.color}
          playerIndex={item.playerIndex}
        />
      ))}
    </group>
  );
}
