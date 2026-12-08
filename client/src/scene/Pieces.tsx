// Procedural 3D pieces: Settlements, Cities, Roads + drop-in bounce & white dust particles
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TOPOLOGY, type Building } from '@catan/shared';
import { useStore } from '../store';
import { TILE_TOP, clamp01, easeOutBounce, easeOutCubic } from './util';

// ---------- shared geometries ----------
const houseBaseGeo = new THREE.BoxGeometry(0.19, 0.14, 0.16);
const houseRoofGeo = (() => {
  // Triangular prism roof along X
  const shape = new THREE.Shape();
  shape.moveTo(-0.115, 0);
  shape.lineTo(0.115, 0);
  shape.lineTo(0, 0.11);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
  g.translate(0, 0, -0.1);
  g.rotateY(Math.PI / 2);
  return g;
})();
const chimneyGeo = new THREE.BoxGeometry(0.035, 0.09, 0.035);
const windowGeo = new THREE.BoxGeometry(0.036, 0.04, 0.012);
const doorGeo = new THREE.BoxGeometry(0.038, 0.068, 0.012);

const cityHallGeo = new THREE.BoxGeometry(0.24, 0.16, 0.18);
const cityTowerGeo = new THREE.BoxGeometry(0.13, 0.3, 0.13);
const citySpireGeo = new THREE.ConeGeometry(0.105, 0.14, 4);
const cityRoofGeo = (() => {
  const shape = new THREE.Shape();
  shape.moveTo(-0.1, 0);
  shape.lineTo(0.1, 0);
  shape.lineTo(0, 0.095);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
  g.translate(0, 0, -0.125);
  g.rotateY(Math.PI / 2);
  return g;
})();

const roadGeo = new THREE.BoxGeometry(0.56, 0.055, 0.095);
const roadTrimGeo = new THREE.BoxGeometry(0.58, 0.03, 0.115);
const dustGeo = new THREE.DodecahedronGeometry(0.045, 0);

function darken(hex: string, factor = 0.72): string {
  const c = new THREE.Color(hex).multiplyScalar(factor);
  return '#' + c.getHexString();
}

const windowDayMat = new THREE.MeshStandardMaterial({
  color: '#334155',
  roughness: 0.4,
});
const windowNightMat = new THREE.MeshStandardMaterial({
  color: '#ffe4a0',
  emissive: '#ff9e2c',
  emissiveIntensity: 2.6,
  roughness: 0.2,
  toneMapped: false,
});
const doorMat = new THREE.MeshStandardMaterial({ color: '#4a2e19', roughness: 0.9 });
const dustBaseMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  roughness: 1,
  transparent: true,
  opacity: 0.85,
  depthWrite: false,
});

// ---------- Dust puff particles when a piece drops onto the board ----------
const DUST_DIRS = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2;
  return { dx: Math.cos(a), dz: Math.sin(a), s: 0.75 + (i % 3) * 0.2 };
});

function DropAndDust({
  builtAt,
  children,
}: {
  builtAt?: number;
  children: React.ReactNode;
}) {
  const dropRef = useRef<THREE.Group>(null);
  const dustGroup = useRef<THREE.Group>(null);
  const dustMat = useMemo(() => dustBaseMat.clone(), []);

  useFrame(() => {
    if (!builtAt) {
      if (dropRef.current) dropRef.current.position.y = 0;
      if (dustGroup.current) dustGroup.current.visible = false;
      return;
    }
    const elapsed = (performance.now() - builtAt) / 1000;
    const dropDur = 0.52;
    if (dropRef.current) {
      if (elapsed < dropDur) {
        const b = easeOutBounce(elapsed / dropDur);
        dropRef.current.position.y = (1 - b) * 1.45;
      } else {
        dropRef.current.position.y = 0;
      }
    }
    // Dust puff triggers right around first impact (~0.19s) and expands for 0.55s
    if (dustGroup.current) {
      const dt = (elapsed - 0.17) / 0.55;
      if (dt > 0 && dt < 1) {
        dustGroup.current.visible = true;
        const p = easeOutCubic(dt);
        dustMat.opacity = (1 - clamp01(dt)) * 0.82;
        dustGroup.current.children.forEach((child, i) => {
          const d = DUST_DIRS[i];
          const r = 0.08 + p * 0.34;
          child.position.set(d.dx * r, 0.03 + Math.sin(p * Math.PI) * 0.09, d.dz * r);
          const sc = d.s * (1 - dt * 0.55);
          child.scale.setScalar(Math.max(0.01, sc));
        });
      } else {
        dustGroup.current.visible = false;
      }
    }
  });

  return (
    <group>
      <group ref={dropRef}>{children}</group>
      <group ref={dustGroup} visible={false}>
        {DUST_DIRS.map((_, i) => (
          <mesh key={i} geometry={dustGeo} material={dustMat} />
        ))}
      </group>
    </group>
  );
}

export function SettlementMesh({
  color,
  night,
  ghost = false,
}: {
  color: string;
  night: boolean;
  ghost?: boolean;
}) {
  const { wallMat, roofMat } = useMemo(() => {
    const baseOpts: THREE.MeshStandardMaterialParameters = ghost
      ? { transparent: true, opacity: 0.55, emissive: color, emissiveIntensity: 0.45, depthWrite: false }
      : {};
    return {
      wallMat: new THREE.MeshStandardMaterial({
        color,
        roughness: 0.65,
        flatShading: true,
        ...baseOpts,
      }),
      roofMat: new THREE.MeshStandardMaterial({
        color: darken(color, 0.68),
        roughness: 0.75,
        flatShading: true,
        ...baseOpts,
      }),
    };
  }, [color, ghost]);

  const winMat = night && !ghost ? windowNightMat : windowDayMat;

  return (
    <group>
      <mesh geometry={houseBaseGeo} material={wallMat} position={[0, 0.07, 0]} castShadow={!ghost} receiveShadow={!ghost} />
      <mesh geometry={houseRoofGeo} material={roofMat} position={[0, 0.14, 0]} castShadow={!ghost} />
      <mesh geometry={chimneyGeo} material={roofMat} position={[0.055, 0.205, -0.035]} castShadow={!ghost} />
      {!ghost && (
        <>
          <mesh geometry={doorGeo} material={doorMat} position={[0, 0.035, 0.082]} />
          <mesh geometry={windowGeo} material={winMat} position={[-0.055, 0.085, 0.082]} />
          <mesh geometry={windowGeo} material={winMat} position={[0.055, 0.085, 0.082]} />
          <mesh geometry={windowGeo} material={winMat} position={[0, 0.085, -0.082]} />
        </>
      )}
      {night && !ghost && <pointLight position={[0, 0.16, 0]} color="#ffa94d" intensity={0.35} distance={1.1} decay={2} />}
    </group>
  );
}

export function CityMesh({
  color,
  night,
  ghost = false,
}: {
  color: string;
  night: boolean;
  ghost?: boolean;
}) {
  const { wallMat, roofMat } = useMemo(() => {
    const baseOpts: THREE.MeshStandardMaterialParameters = ghost
      ? { transparent: true, opacity: 0.55, emissive: color, emissiveIntensity: 0.45, depthWrite: false }
      : {};
    return {
      wallMat: new THREE.MeshStandardMaterial({
        color,
        roughness: 0.6,
        flatShading: true,
        ...baseOpts,
      }),
      roofMat: new THREE.MeshStandardMaterial({
        color: darken(color, 0.62),
        roughness: 0.72,
        flatShading: true,
        ...baseOpts,
      }),
    };
  }, [color, ghost]);

  const winMat = night && !ghost ? windowNightMat : windowDayMat;

  return (
    <group>
      {/* Main hall */}
      <mesh geometry={cityHallGeo} material={wallMat} position={[-0.03, 0.08, 0.02]} castShadow={!ghost} receiveShadow={!ghost} />
      <mesh geometry={cityRoofGeo} material={roofMat} position={[-0.03, 0.16, 0.02]} castShadow={!ghost} />
      {/* Keep tower */}
      <mesh geometry={cityTowerGeo} material={wallMat} position={[0.09, 0.15, -0.04]} castShadow={!ghost} receiveShadow={!ghost} />
      <mesh
        geometry={citySpireGeo}
        material={roofMat}
        position={[0.09, 0.37, -0.04]}
        rotation={[0, Math.PI / 4, 0]}
        castShadow={!ghost}
      />
      {!ghost && (
        <>
          <mesh geometry={doorGeo} material={doorMat} position={[-0.05, 0.035, 0.112]} />
          <mesh geometry={windowGeo} material={winMat} position={[-0.1, 0.095, 0.112]} />
          <mesh geometry={windowGeo} material={winMat} position={[0.02, 0.095, 0.112]} />
          <mesh geometry={windowGeo} material={winMat} position={[0.09, 0.22, 0.027]} />
          <mesh geometry={windowGeo} material={winMat} position={[0.157, 0.22, -0.04]} rotation={[0, Math.PI / 2, 0]} />
          <mesh geometry={windowGeo} material={winMat} position={[-0.03, 0.095, -0.072]} />
        </>
      )}
      {night && !ghost && <pointLight position={[0.04, 0.25, 0]} color="#ffb347" intensity={0.55} distance={1.4} decay={2} />}
    </group>
  );
}

export function RoadMesh({
  color,
  ghost = false,
}: {
  color: string;
  ghost?: boolean;
}) {
  const { mainMat, trimMat } = useMemo(() => {
    const baseOpts: THREE.MeshStandardMaterialParameters = ghost
      ? { transparent: true, opacity: 0.55, emissive: color, emissiveIntensity: 0.5, depthWrite: false }
      : {};
    return {
      mainMat: new THREE.MeshStandardMaterial({ color, roughness: 0.65, flatShading: true, ...baseOpts }),
      trimMat: new THREE.MeshStandardMaterial({ color: darken(color, 0.6), roughness: 0.85, flatShading: true, ...baseOpts }),
    };
  }, [color, ghost]);

  return (
    <group>
      <mesh geometry={roadTrimGeo} material={trimMat} position={[0, 0.015, 0]} receiveShadow={!ghost} />
      <mesh geometry={roadGeo} material={mainMat} position={[0, 0.032, 0]} castShadow={!ghost} receiveShadow={!ghost} />
    </group>
  );
}

export function BoardPieces({
  buildings,
  roads,
  playerColors,
  night,
}: {
  buildings: Record<number, Building>;
  roads: Record<number, string>;
  playerColors: Record<string, string>;
  night: boolean;
}) {
  const recentBuilds = useStore((s) => s.recentBuilds);

  return (
    <group>
      {Object.entries(roads).map(([eidStr, owner]) => {
        const eid = Number(eidStr);
        const e = TOPOLOGY.edges[eid];
        if (!e) return null;
        const color = playerColors[owner] ?? '#ffffff';
        return (
          <group key={'r-' + eid} position={[e.x, TILE_TOP, e.z]} rotation={[0, e.angle, 0]}>
            <DropAndDust builtAt={recentBuilds['e:' + eid]}>
              <RoadMesh color={color} />
            </DropAndDust>
          </group>
        );
      })}

      {Object.entries(buildings).map(([vidStr, b]) => {
        const vid = Number(vidStr);
        const v = TOPOLOGY.vertices[vid];
        if (!v) return null;
        const color = playerColors[b.owner] ?? '#ffffff';
        // Deterministic slight rotation so settlements feel organic
        const rotY = ((vid * 47) % 6) * (Math.PI / 3);
        return (
          <group key={'b-' + vid} position={[v.x, TILE_TOP, v.z]} rotation={[0, rotY, 0]}>
            <DropAndDust builtAt={recentBuilds['v:' + vid]}>
              {b.type === 'city' ? (
                <CityMesh color={color} night={night} />
              ) : (
                <SettlementMesh color={color} night={night} />
              )}
            </DropAndDust>
          </group>
        );
      })}
    </group>
  );
}
