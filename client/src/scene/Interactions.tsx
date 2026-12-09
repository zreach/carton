// 3D board highlights, Top-3 strategic recommendation beacons, hover ghost previews, and click handlers
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  TOPOLOGY,
  currentP,
  legalCityVertices,
  legalRobberHexes,
  legalRoadEdges,
  legalSettlementVertices,
} from '@catan/shared';
import { computeRecommendedHints, type HintItem, type HintMode } from '../recommend';
import { useStore } from '../store';
import { CityMesh, RoadMesh, SettlementMesh } from './Pieces';
import { RobberFigure, robberOffsetPos } from './RobberAndFx';
import { TILE_TOP, recommendBadgeTexture } from './util';

const vertexHitGeo = new THREE.SphereGeometry(0.26, 10, 10);
const vertexRingGeo = new THREE.RingGeometry(0.13, 0.21, 24);
const hintOuterRingGeo = new THREE.RingGeometry(0.22, 0.31, 28);
const vertexDiscGeo = new THREE.CircleGeometry(0.13, 20);
const hintBeamGeo = new THREE.CylinderGeometry(0.08, 0.16, 0.72, 14, 1, true);

const edgeHitGeo = new THREE.BoxGeometry(0.66, 0.22, 0.28);
const edgeBarGeo = new THREE.PlaneGeometry(0.54, 0.13);
const hintEdgeBarGeo = new THREE.PlaneGeometry(0.62, 0.22);

const robberHitGeo = new THREE.CylinderGeometry(0.82, 0.82, 0.24, 6);
const robberHexRingGeo = new THREE.RingGeometry(0.45, 0.58, 6);
const hintHexRingGeo = new THREE.RingGeometry(0.58, 0.72, 6);

const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });
const noopRaycast = () => {};

function HintBeacon({ hint, yOffset = 0.58 }: { hint: HintItem; yOffset?: number }) {
  const spriteRef = useRef<THREE.Sprite>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const badgeTex = useMemo(() => recommendBadgeTexture(hint.rank, hint.tag), [hint.rank, hint.tag]);

  const beamColor = hint.rank === 1 ? '#10b981' : hint.rank === 2 ? '#38bdf8' : '#a78bfa';
  const beamMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: beamColor,
        transparent: true,
        opacity: hint.rank === 1 ? 0.36 : 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [beamColor, hint.rank],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const bob = Math.sin(t * 3.6 + hint.rank) * 0.055;
    if (spriteRef.current) {
      spriteRef.current.position.y = yOffset + bob;
    }
    if (beamRef.current) {
      beamMat.opacity = (hint.rank === 1 ? 0.28 : 0.16) + 0.12 * (0.5 + 0.5 * Math.sin(t * 4.2));
    }
  });

  const scale = hint.rank === 1 ? 0.86 : 0.74;

  return (
    <group>
      <mesh
        ref={beamRef}
        raycast={noopRaycast}
        geometry={hintBeamGeo}
        material={beamMat}
        position={[0, 0.36, 0]}
      />
      <sprite
        ref={spriteRef}
        raycast={noopRaycast}
        position={[0, yOffset, 0]}
        scale={[scale, scale * 0.4, 1]}
      >
        <spriteMaterial map={badgeTex} transparent depthWrite={false} depthTest={false} />
      </sprite>
    </group>
  );
}

export function BoardInteractions() {
  const state = useStore((s) => s.state);
  const playerId = useStore((s) => s.playerId);
  const buildMode = useStore((s) => s.buildMode);
  const setBuildMode = useStore((s) => s.setBuildMode);
  const showHints = useStore((s) => s.showHints);
  const setShowHints = useStore((s) => s.setShowHints);
  const act = useStore((s) => s.act);
  const night = useStore((s) => s.night);

  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const pulseGroup = useRef<THREE.Group>(null);

  const pulseMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const innerMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fef08a',
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const purpleRingMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#c084fc',
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const hintRankMats = useMemo(
    () => ({
      1: new THREE.MeshBasicMaterial({
        color: '#34d399',
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
      2: new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
      3: new THREE.MeshBasicMaterial({
        color: '#a78bfa',
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    }),
    [],
  );

  const mode = useMemo<HintMode>(() => {
    if (!state || !playerId || (state.phase !== 'setup' && state.phase !== 'playing')) return 'none';
    if (currentP(state).id !== playerId) return 'none';
    if (state.stage === 'setupSettlement') return 'settlement';
    if (state.stage === 'setupRoad' || state.stage === 'roadBuilding') return 'road';
    if (state.stage === 'moveRobber') return 'robber';
    if (state.stage === 'main') {
      if (buildMode === 'settlement') return 'settlement';
      if (buildMode === 'road') return 'road';
      if (buildMode === 'city') return 'city';
    }
    return 'none';
  }, [state, playerId, buildMode]);

  useEffect(() => {
    setHoveredId(null);
    document.body.style.cursor = 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [mode, state?.setupStep, state?.turn]);

  const targets = useMemo(() => {
    if (!state || !playerId || mode === 'none') return [];
    if (mode === 'settlement') return legalSettlementVertices(state, playerId);
    if (mode === 'road') return legalRoadEdges(state, playerId);
    if (mode === 'city') return legalCityVertices(state, playerId);
    if (mode === 'robber') return legalRobberHexes(state, playerId);
    return [];
  }, [state, playerId, mode]);

  const hintMap = useMemo(() => {
    const m = new Map<number, HintItem>();
    if (!showHints || !state || !playerId || mode === 'none') return m;
    for (const h of computeRecommendedHints(state, playerId, mode)) {
      m.set(h.id, h);
    }
    return m;
  }, [showHints, state, playerId, mode]);

  const myColor = useMemo(
    () => state?.players.find((p) => p.id === playerId)?.color ?? '#fbbf24',
    [state, playerId],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const wave = 0.5 + 0.5 * Math.sin(t * 4.5);
    pulseMat.opacity = showHints ? 0.25 + wave * 0.2 : 0.45 + wave * 0.48;
    innerMat.opacity = showHints ? 0.1 + wave * 0.1 : 0.18 + wave * 0.25;
    purpleRingMat.opacity = showHints ? 0.22 + wave * 0.2 : 0.35 + wave * 0.45;
    hintRankMats[1].opacity = 0.72 + wave * 0.28;
    hintRankMats[2].opacity = 0.6 + wave * 0.28;
    hintRankMats[3].opacity = 0.52 + wave * 0.25;

    if (pulseGroup.current) {
      const s = 1 + Math.sin(t * 4.5) * 0.08;
      pulseGroup.current.children.forEach((ch) => {
        if (ch.userData.pulseRing) ch.scale.setScalar(s);
      });
    }
  });

  if (mode === 'none' || targets.length === 0) return null;

  const onEnter = (id: number) => {
    setHoveredId(id);
    document.body.style.cursor = 'pointer';
  };
  const onLeave = (id: number) => {
    setHoveredId((cur) => (cur === id ? null : cur));
    document.body.style.cursor = 'auto';
  };

  if (mode === 'settlement' || mode === 'city') {
    return (
      <group ref={pulseGroup}>
        {targets.map((vid) => {
          const v = TOPOLOGY.vertices[vid];
          const isHover = hoveredId === vid;
          const hint = hintMap.get(vid);
          const rotY = ((vid * 47) % 6) * (Math.PI / 3);
          return (
            <group key={vid} position={[v.x, TILE_TOP, v.z]}>
              <mesh
                raycast={noopRaycast}
                userData={{ pulseRing: true }}
                geometry={vertexRingGeo}
                material={hint ? hintRankMats[hint.rank] : pulseMat}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, 0.02, 0]}
                scale={isHover ? 1.3 : 1}
              />
              {hint && (
                <mesh
                  raycast={noopRaycast}
                  geometry={hintOuterRingGeo}
                  material={hintRankMats[hint.rank]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  position={[0, 0.024, 0]}
                  scale={isHover ? 1.18 : 1}
                />
              )}
              <mesh
                raycast={noopRaycast}
                geometry={vertexDiscGeo}
                material={innerMat}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, 0.018, 0]}
              />
              {hint && <HintBeacon hint={hint} yOffset={mode === 'city' ? 0.72 : 0.58} />}
              {isHover && (
                <group rotation={[0, rotY, 0]} position={[0, 0.02, 0]}>
                  {mode === 'city' ? (
                    <CityMesh color={myColor} night={night} ghost />
                  ) : (
                    <SettlementMesh color={myColor} night={night} ghost />
                  )}
                </group>
              )}
              <mesh
                geometry={vertexHitGeo}
                material={invisibleHitMat}
                position={[0, 0.12, 0]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onEnter(vid);
                }}
                onPointerOut={() => onLeave(vid)}
                onClick={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'auto';
                  setShowHints(false);
                  if (mode === 'city') {
                    act({ type: 'buildCity', vertexId: vid });
                    setBuildMode('none');
                  } else {
                    act({ type: 'placeSettlement', vertexId: vid });
                    if (state?.phase === 'playing') setBuildMode('none');
                  }
                }}
              />
            </group>
          );
        })}
      </group>
    );
  }

  if (mode === 'road') {
    return (
      <group ref={pulseGroup}>
        {targets.map((eid) => {
          const edge = TOPOLOGY.edges[eid];
          const isHover = hoveredId === eid;
          const hint = hintMap.get(eid);
          return (
            <group key={eid} position={[edge.x, TILE_TOP, edge.z]}>
              <group rotation={[0, edge.angle, 0]}>
                <mesh
                  raycast={noopRaycast}
                  geometry={hint ? hintEdgeBarGeo : edgeBarGeo}
                  material={hint ? hintRankMats[hint.rank] : pulseMat}
                  rotation={[-Math.PI / 2, 0, 0]}
                  position={[0, 0.02, 0]}
                  scale={isHover ? [1.08, 1.3, 1] : [1, 1, 1]}
                />
                {isHover && (
                  <group position={[0, 0.015, 0]}>
                    <RoadMesh color={myColor} ghost />
                  </group>
                )}
                <mesh
                  geometry={edgeHitGeo}
                  material={invisibleHitMat}
                  position={[0, 0.06, 0]}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    onEnter(eid);
                  }}
                  onPointerOut={() => onLeave(eid)}
                  onClick={(e) => {
                    e.stopPropagation();
                    document.body.style.cursor = 'auto';
                    setShowHints(false);
                    act({ type: 'placeRoad', edgeId: eid });
                    if (state?.phase === 'playing' && state?.stage === 'main') setBuildMode('none');
                  }}
                />
              </group>
              {hint && <HintBeacon hint={hint} yOffset={0.54} />}
            </group>
          );
        })}
      </group>
    );
  }

  // mode === 'robber'
  return (
    <group ref={pulseGroup}>
      {targets.map((hid) => {
        const h = TOPOLOGY.hexes[hid];
        const isHover = hoveredId === hid;
        const hint = hintMap.get(hid);
        const [rx, rz] = robberOffsetPos(hid);
        return (
          <group key={hid}>
            <mesh
              raycast={noopRaycast}
              geometry={robberHexRingGeo}
              material={hint ? hintRankMats[hint.rank] : purpleRingMat}
              position={[h.x, TILE_TOP + 0.022, h.z]}
              rotation={[-Math.PI / 2, 0, Math.PI / 6]}
              scale={isHover ? 1.12 : 1}
            />
            {hint && (
              <>
                <mesh
                  raycast={noopRaycast}
                  geometry={hintHexRingGeo}
                  material={hintRankMats[hint.rank]}
                  position={[h.x, TILE_TOP + 0.025, h.z]}
                  rotation={[-Math.PI / 2, 0, Math.PI / 6]}
                />
                <group position={[h.x, TILE_TOP, h.z]}>
                  <HintBeacon hint={hint} yOffset={0.68} />
                </group>
              </>
            )}
            {isHover && (
              <group position={[rx, TILE_TOP + 0.02, rz]}>
                <RobberFigure ghost />
              </group>
            )}
            <mesh
              geometry={robberHitGeo}
              material={invisibleHitMat}
              position={[h.x, TILE_TOP + 0.11, h.z]}
              onPointerOver={(e) => {
                e.stopPropagation();
                onEnter(hid);
              }}
              onPointerOut={() => onLeave(hid)}
              onClick={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'auto';
                setShowHints(false);
                act({ type: 'moveRobber', hexId: hid });
              }}
            />
          </group>
        );
      })}
    </group>
  );
}
