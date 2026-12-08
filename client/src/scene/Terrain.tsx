// Procedural low-poly terrain decorations (no external assets)
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Terrain } from '@catan/shared';
import { mulberry32, scatter } from './util';

const flat = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra });

// ---------- shared geometries ----------
const G = {
  trunk: new THREE.CylinderGeometry(0.022, 0.03, 0.12, 5),
  cone1: new THREE.ConeGeometry(0.13, 0.2, 6),
  cone2: new THREE.ConeGeometry(0.1, 0.17, 6),
  cone3: new THREE.ConeGeometry(0.065, 0.13, 6),
  mound: new THREE.IcosahedronGeometry(0.22, 0),
  brick: new THREE.BoxGeometry(0.07, 0.035, 0.035),
  sheepBody: new THREE.IcosahedronGeometry(0.075, 0),
  sheepHead: new THREE.BoxGeometry(0.045, 0.045, 0.05),
  sheepLeg: new THREE.CylinderGeometry(0.008, 0.008, 0.04, 4),
  tuft: new THREE.ConeGeometry(0.03, 0.08, 4),
  wheat: new THREE.ConeGeometry(0.018, 0.13, 4),
  millBody: new THREE.CylinderGeometry(0.06, 0.09, 0.32, 7),
  millRoof: new THREE.ConeGeometry(0.085, 0.12, 7),
  blade: new THREE.BoxGeometry(0.02, 0.2, 0.005),
  peak: new THREE.ConeGeometry(0.34, 0.6, 5),
  peakSmall: new THREE.ConeGeometry(0.24, 0.4, 5),
  snow: new THREE.ConeGeometry(0.135, 0.2, 5),
  snowSmall: new THREE.ConeGeometry(0.095, 0.135, 5),
  rock: new THREE.DodecahedronGeometry(0.06, 0),
  cactus: new THREE.CylinderGeometry(0.03, 0.035, 0.22, 6),
  cactusArm: new THREE.CylinderGeometry(0.018, 0.02, 0.09, 6),
  dune: new THREE.SphereGeometry(0.28, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  kiln: new THREE.CylinderGeometry(0.06, 0.08, 0.12, 6),
};

const M = {
  trunk: flat('#6b4a2b'),
  pine1: flat('#2f6b33'),
  pine2: flat('#3d8a3f'),
  pine3: flat('#4fa54a'),
  mound: flat('#b4562e'),
  brick: flat('#9c3b24'),
  wool: flat('#f6f4ee', { roughness: 1 }),
  sheepHead: flat('#2d2a28'),
  tuft: flat('#6fb34a'),
  wheat: flat('#f2cf5b'),
  wheatDark: flat('#d9a93a'),
  millBody: flat('#f3ede1'),
  millRoof: flat('#b4442f'),
  blade: flat('#8a6a43'),
  rock: flat('#7b7f88'),
  rockDark: flat('#6a6e77'),
  snow: flat('#ffffff', { roughness: 0.5, emissive: '#bcd3ff', emissiveIntensity: 0.12 }),
  cactus: flat('#4f9a4a'),
  sand: flat('#e3c886'),
  desertRock: flat('#c79e63'),
  kiln: flat('#8a4b2e'),
};

function Pine({ x, z, s, rot }: { x: number; z: number; s: number; rot: number }) {
  return (
    <group position={[x, 0, z]} scale={s} rotation={[0, rot, 0]}>
      <mesh geometry={G.trunk} material={M.trunk} position={[0, 0.06, 0]} castShadow />
      <mesh geometry={G.cone1} material={M.pine1} position={[0, 0.2, 0]} castShadow />
      <mesh geometry={G.cone2} material={M.pine2} position={[0, 0.3, 0]} castShadow />
      <mesh geometry={G.cone3} material={M.pine3} position={[0, 0.39, 0]} castShadow />
    </group>
  );
}

function Forest({ seed }: { seed: number }) {
  const pts = useMemo(() => scatter(seed, 9, { rMin: 0.38, rMax: 0.8, minDist: 0.19 }), [seed]);
  return (
    <>
      {pts.map((p, i) => (
        <Pine key={i} {...p} />
      ))}
    </>
  );
}

function Hills({ seed }: { seed: number }) {
  const mounds = useMemo(() => scatter(seed, 3, { rMin: 0.45, rMax: 0.7, minDist: 0.38, back: true }), [seed]);
  const bricks = useMemo(() => scatter(seed + 7, 3, { rMin: 0.45, rMax: 0.75, minDist: 0.22 }), [seed]);
  return (
    <>
      {mounds.map((p, i) => (
        <mesh key={i} geometry={G.mound} material={M.mound} position={[p.x, 0.02, p.z]} scale={[p.s, p.s * 0.55, p.s]} rotation={[0, p.rot, 0]} castShadow receiveShadow />
      ))}
      {bricks.map((p, i) => (
        <group key={'b' + i} position={[p.x, 0, p.z]} rotation={[0, p.rot, 0]}>
          {[0, 1, 2].map((row) =>
            [0, 1].map((col) => (
              <mesh key={`${row}-${col}`} geometry={G.brick} material={M.brick} position={[(col - 0.5) * 0.075 + (row % 2) * 0.02, 0.018 + row * 0.036, 0]} castShadow />
            )),
          )}
        </group>
      ))}
      <mesh geometry={G.kiln} material={M.kiln} position={[0.15, 0.06, 0.55]} castShadow />
    </>
  );
}

function Sheep({ x, z, s, rot, phase }: { x: number; z: number; s: number; rot: number; phase: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      const t = clock.elapsedTime + phase;
      ref.current.position.y = Math.max(0, Math.sin(t * 2.2)) * 0.012;
      ref.current.rotation.y = rot + Math.sin(t * 0.4) * 0.4;
    }
  });
  return (
    <group ref={ref} position={[x, 0, z]} scale={s * 0.95}>
      <mesh geometry={G.sheepBody} material={M.wool} position={[0, 0.085, 0]} scale={[1.25, 0.95, 1]} castShadow />
      <mesh geometry={G.sheepHead} material={M.sheepHead} position={[0.1, 0.1, 0]} castShadow />
      {[
        [0.04, 0.04],
        [-0.04, 0.04],
        [0.04, -0.04],
        [-0.04, -0.04],
      ].map(([lx, lz], i) => (
        <mesh key={i} geometry={G.sheepLeg} material={M.sheepHead} position={[lx, 0.02, lz]} />
      ))}
    </group>
  );
}

function Pasture({ seed }: { seed: number }) {
  const sheep = useMemo(() => scatter(seed, 4, { rMin: 0.42, rMax: 0.72, minDist: 0.24 }), [seed]);
  const tufts = useMemo(() => scatter(seed + 3, 12, { rMin: 0.36, rMax: 0.85, minDist: 0.1 }), [seed]);
  return (
    <>
      {sheep.map((p, i) => (
        <Sheep key={i} {...p} phase={i * 1.7 + seed} />
      ))}
      {tufts.map((p, i) => (
        <mesh key={'t' + i} geometry={G.tuft} material={M.tuft} position={[p.x, 0.04, p.z]} scale={p.s} castShadow />
      ))}
    </>
  );
}

function Windmill({ x, z }: { x: number; z: number }) {
  const blades = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (blades.current) blades.current.rotation.z += dt * 1.6;
  });
  return (
    <group position={[x, 0, z]} rotation={[0, 0.5, 0]}>
      <mesh geometry={G.millBody} material={M.millBody} position={[0, 0.16, 0]} castShadow />
      <mesh geometry={G.millRoof} material={M.millRoof} position={[0, 0.38, 0]} castShadow />
      <group ref={blades} position={[0, 0.3, 0.095]}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} geometry={G.blade} material={M.blade} rotation={[0, 0, (i * Math.PI) / 2]} position={[Math.sin((i * Math.PI) / 2) * -0.1, Math.cos((i * Math.PI) / 2) * 0.1, 0]} castShadow />
        ))}
      </group>
    </group>
  );
}

function Fields({ seed }: { seed: number }) {
  const rng = useMemo(() => mulberry32(seed), [seed]);
  const transforms = useMemo(() => {
    const arr: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    // rows of wheat on the front/side half of the tile
    for (let row = -3; row <= 3; row++) {
      for (let col = -4; col <= 4; col++) {
        const x = col * 0.12 + (row % 2) * 0.06;
        const z = row * 0.11 + 0.05;
        const d = Math.hypot(x, z);
        if (d < 0.38 || d > 0.8) continue;
        if (Math.hypot(x + 0.38, z + 0.38) < 0.25) continue; // windmill spot
        const s = 0.8 + rng() * 0.5;
        m.compose(
          new THREE.Vector3(x + (rng() - 0.5) * 0.03, 0.065 * s, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.25, 0, (rng() - 0.5) * 0.25)),
          new THREE.Vector3(s, s, s),
        );
        arr.push(m.clone());
      }
    }
    return arr;
  }, [rng]);
  const sway = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (sway.current) sway.current.rotation.z = Math.sin(clock.elapsedTime * 1.3 + seed) * 0.03;
  });
  return (
    <>
      <group ref={sway}>
        <instancedMesh
          ref={(im: THREE.InstancedMesh | null) => {
            if (im) {
              transforms.forEach((t, i) => im.setMatrixAt(i, t));
              im.instanceMatrix.needsUpdate = true;
            }
          }}
          args={[G.wheat, M.wheat, transforms.length]}
          castShadow
        />
      </group>
      <Windmill x={-0.4} z={-0.4} />
    </>
  );
}

function Mountains({ seed }: { seed: number }) {
  const rng = useMemo(() => mulberry32(seed), [seed]);
  const peaks = useMemo(
    () => [
      { x: -0.12, z: -0.5, big: true, r: rng() },
      { x: 0.42, z: -0.32, big: false, r: rng() },
      { x: -0.55, z: -0.1, big: false, r: rng() },
    ],
    [rng],
  );
  const rocks = useMemo(() => scatter(seed + 5, 5, { rMin: 0.4, rMax: 0.8, minDist: 0.15 }), [seed]);
  return (
    <>
      {peaks.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]} rotation={[0, p.r * Math.PI, 0]}>
          <mesh geometry={p.big ? G.peak : G.peakSmall} material={i % 2 ? M.rockDark : M.rock} position={[0, p.big ? 0.3 : 0.2, 0]} castShadow receiveShadow />
          <mesh geometry={p.big ? G.snow : G.snowSmall} material={M.snow} position={[0, p.big ? 0.513 : 0.343, 0]} castShadow />
        </group>
      ))}
      {rocks.map((p, i) => (
        <mesh key={'r' + i} geometry={G.rock} material={M.rockDark} position={[p.x, 0.03, p.z]} scale={p.s} rotation={[p.rot, p.rot, 0]} castShadow />
      ))}
    </>
  );
}

function Cactus({ x, z, s, rot }: { x: number; z: number; s: number; rot: number }) {
  return (
    <group position={[x, 0, z]} scale={s} rotation={[0, rot, 0]}>
      <mesh geometry={G.cactus} material={M.cactus} position={[0, 0.11, 0]} castShadow />
      <mesh geometry={G.cactusArm} material={M.cactus} position={[0.05, 0.13, 0]} rotation={[0, 0, -0.9]} castShadow />
      <mesh geometry={G.cactusArm} material={M.cactus} position={[0.075, 0.18, 0]} castShadow />
      <mesh geometry={G.cactusArm} material={M.cactus} position={[-0.045, 0.09, 0]} rotation={[0, 0, 0.9]} castShadow />
      <mesh geometry={G.cactusArm} material={M.cactus} position={[-0.068, 0.13, 0]} scale={0.8} castShadow />
    </group>
  );
}

function Desert({ seed }: { seed: number }) {
  const cacti = useMemo(() => scatter(seed, 3, { rMin: 0.45, rMax: 0.75, minDist: 0.3 }), [seed]);
  const rocks = useMemo(() => scatter(seed + 9, 4, { rMin: 0.4, rMax: 0.8, minDist: 0.15 }), [seed]);
  return (
    <>
      <mesh geometry={G.dune} material={M.sand} position={[-0.35, -0.02, -0.4]} scale={[1.2, 0.35, 0.8]} receiveShadow castShadow />
      <mesh geometry={G.dune} material={M.sand} position={[0.45, -0.02, 0.3]} scale={[0.8, 0.28, 0.6]} receiveShadow castShadow />
      {cacti.map((p, i) => (
        <Cactus key={i} {...p} />
      ))}
      {rocks.map((p, i) => (
        <mesh key={'r' + i} geometry={G.rock} material={M.desertRock} position={[p.x, 0.02, p.z]} scale={p.s * 0.8} castShadow />
      ))}
    </>
  );
}

export function TerrainDecor({ terrain, seed }: { terrain: Terrain; seed: number }) {
  switch (terrain) {
    case 'forest':
      return <Forest seed={seed} />;
    case 'hills':
      return <Hills seed={seed} />;
    case 'pasture':
      return <Pasture seed={seed} />;
    case 'fields':
      return <Fields seed={seed} />;
    case 'mountains':
      return <Mountains seed={seed} />;
    case 'desert':
      return <Desert seed={seed} />;
  }
}
