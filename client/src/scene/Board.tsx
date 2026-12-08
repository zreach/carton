// Island: beach, 19 rising hex tiles with decorations, number tokens and ports
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Board, HexTile, Port } from '@catan/shared';
import { TOPOLOGY } from '@catan/shared';
import { TerrainDecor } from './Terrain';
import {
  INTRO_RISE,
  INTRO_STAGGER,
  TERRAIN_COLOR,
  TERRAIN_SIDE,
  TILE_RADIUS,
  TILE_TOP,
  easeOutBack,
  easeOutCubic,
  easeOutElastic,
  introClock,
  numberTokenTexture,
  portLabelTexture,
} from './util';

const TILE_H = 0.34;
const tileGeo = new THREE.CylinderGeometry(TILE_RADIUS, TILE_RADIUS * 1.03, TILE_H, 6, 1);
const tokenGeo = new THREE.CylinderGeometry(0.235, 0.25, 0.045, 28);
const tokenSide = new THREE.MeshStandardMaterial({ color: '#d8c39a', roughness: 0.7 });

const matCache = new Map<string, THREE.Material>();
function terrainMat(color: string, rough = 0.95) {
  const k = color + rough;
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
    matCache.set(k, m);
  }
  return m;
}

/** Shared timing for the opening animation (seconds since board mount). */
export function introProgress(order: number, elapsed: number) {
  const t = elapsed - introClock.start - 0.35 - order * INTRO_STAGGER;
  return t;
}

function Tile({ hex, order }: { hex: HexTile; order: number }) {
  const info = TOPOLOGY.hexes[hex.id];
  const group = useRef<THREE.Group>(null);
  const decor = useRef<THREE.Group>(null);
  const token = useRef<THREE.Group>(null);
  const materials = useMemo(
    () => [terrainMat(TERRAIN_SIDE[hex.terrain]), terrainMat(TERRAIN_COLOR[hex.terrain], 0.9), terrainMat(TERRAIN_SIDE[hex.terrain])],
    [hex.terrain],
  );
  const tokenMats = useMemo(
    () =>
      hex.number
        ? [tokenSide, new THREE.MeshStandardMaterial({ map: numberTokenTexture(hex.number), roughness: 0.6 }), tokenSide]
        : null,
    [hex.number],
  );

  useFrame(({ clock }) => {
    if (introClock.start < 0) introClock.start = clock.elapsedTime;
    const t = introProgress(order, clock.elapsedTime);
    const rise = t <= 0 ? 0 : easeOutElastic(t / INTRO_RISE);
    if (group.current) {
      group.current.position.y = -1.8 * (1 - rise);
      group.current.rotation.y = (1 - Math.min(1, rise)) * 0.6;
    }
    const g = Math.max(0.0001, easeOutBack((t - INTRO_RISE * 0.55) / 0.7));
    if (decor.current) {
      decor.current.scale.set(g, g, g);
      decor.current.visible = t > INTRO_RISE * 0.5;
    }
    if (token.current) {
      const k = Math.max(0.0001, easeOutCubic((t - INTRO_RISE * 0.8) / 0.4));
      token.current.scale.set(k, k, k);
    }
  });

  return (
    <group ref={group} position={[info.x, -1.8, info.z]}>
      <mesh geometry={tileGeo} material={materials} position={[0, TILE_TOP - TILE_H / 2, 0]} receiveShadow castShadow />
      <group ref={decor} position={[0, TILE_TOP, 0]}>
        <TerrainDecor terrain={hex.terrain} seed={hex.id * 97 + 13} />
      </group>
      {tokenMats && (
        <group ref={token} position={[0, TILE_TOP + 0.0225, 0]} rotation={[0, Math.PI / 2, 0]}>
          <mesh geometry={tokenGeo} material={tokenMats} castShadow receiveShadow />
        </group>
      )}
    </group>
  );
}

const plankMat = new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.9, flatShading: true });
const postMat = new THREE.MeshStandardMaterial({ color: '#5e4128', roughness: 0.9, flatShading: true });
const plankGeo = new THREE.BoxGeometry(0.5, 0.04, 0.32);
const pierGeo = new THREE.BoxGeometry(1, 0.03, 0.08);
const postGeo = new THREE.CylinderGeometry(0.025, 0.03, 0.34, 6);

function PortDock({ port }: { port: Port }) {
  const slot = TOPOLOGY.portSlots.find((s) => s.edgeId === port.edgeId)!;
  const edge = TOPOLOGY.edges[port.edgeId];
  const dockX = edge.x + slot.nx * 0.55;
  const dockZ = edge.z + slot.nz * 0.55;
  const angle = -Math.atan2(slot.nz, slot.nx);
  const label = useMemo(() => portLabelTexture(port.type, port.ratio), [port.type, port.ratio]);
  const sprite = useRef<THREE.Sprite>(null);
  useFrame(({ clock }) => {
    if (sprite.current) sprite.current.position.y = 0.62 + Math.sin(clock.elapsedTime * 1.5 + port.id) * 0.04;
  });
  return (
    <group>
      {/* piers from the two port vertices to the dock */}
      {edge.v.map((vid) => {
        const v = TOPOLOGY.vertices[vid];
        const dx = dockX - v.x;
        const dz = dockZ - v.z;
        const len = Math.hypot(dx, dz);
        return (
          <mesh
            key={vid}
            geometry={pierGeo}
            material={plankMat}
            position={[(v.x + dockX) / 2, 0.16, (v.z + dockZ) / 2]}
            rotation={[0, -Math.atan2(dz, dx), 0]}
            scale={[len, 1, 1]}
            castShadow
          />
        );
      })}
      <group position={[dockX, 0.16, dockZ]} rotation={[0, angle, 0]}>
        <mesh geometry={plankGeo} material={plankMat} castShadow receiveShadow />
        {[
          [0.22, 0.14],
          [0.22, -0.14],
          [-0.22, 0.14],
          [-0.22, -0.14],
        ].map(([x, z], i) => (
          <mesh key={i} geometry={postGeo} material={postMat} position={[x, -0.05, z]} castShadow />
        ))}
      </group>
      <sprite ref={sprite} position={[dockX, 0.62, dockZ]} scale={[0.5, 0.5, 0.5]}>
        <spriteMaterial map={label} depthWrite={false} transparent />
      </sprite>
    </group>
  );
}

const beachGeo = new THREE.CylinderGeometry(5.3, 5.75, 0.36, 6, 1, false, Math.PI / 6);
const beachMat = new THREE.MeshStandardMaterial({ color: '#e7cf96', roughness: 1, flatShading: true });
const shallowGeo = new THREE.CircleGeometry(7.2, 6, Math.PI / 6 + Math.PI / 2);
const shallowMat = new THREE.MeshBasicMaterial({ color: '#7fe3e0', transparent: true, opacity: 0.28, depthWrite: false });

export function Island({ board }: { board: Board }) {
  const orderOf = useMemo(() => {
    const m = new Map<number, number>();
    TOPOLOGY.spiralOrder.forEach((id, i) => m.set(id, i));
    return m;
  }, []);
  const beach = useRef<THREE.Group>(null);

  const boardSig = useMemo(
    () => board.hexes.map((h) => `${h.terrain[0]}${h.number ?? ''}`).join(''),
    [board],
  );

  useEffect(() => {
    introClock.start = -1; // restart the opening animation only when a new board layout starts
  }, [boardSig]);

  useFrame(({ clock }) => {
    if (!beach.current || introClock.start < 0) return;
    const t = clock.elapsedTime - introClock.start;
    beach.current.position.y = -0.5 * (1 - easeOutCubic(t / 0.6));
  });

  return (
    <group>
      <group ref={beach}>
        <mesh geometry={beachGeo} material={beachMat} position={[0, -0.04, 0]} receiveShadow />
      </group>
      <mesh geometry={shallowGeo} material={shallowMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} />
      {board.hexes.map((h) => (
        <Tile key={h.id} hex={h} order={orderOf.get(h.id) ?? 0} />
      ))}
      {board.ports.map((p) => (
        <PortDock key={p.id} port={p} />
      ))}
    </group>
  );
}
