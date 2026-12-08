// 3D board highlights, hover ghost previews, and click handlers for building & robber movement
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  TOPOLOGY,
  currentP,
  legalCityVertices,
  legalRoadEdges,
  legalSettlementVertices,
} from '@catan/shared';
import { useStore } from '../store';
import { CityMesh, RoadMesh, SettlementMesh } from './Pieces';
import { RobberFigure, robberOffsetPos } from './RobberAndFx';
import { TILE_TOP } from './util';

const vertexHitGeo = new THREE.SphereGeometry(0.24, 10, 10);
const vertexRingGeo = new THREE.RingGeometry(0.13, 0.21, 24);
const vertexDiscGeo = new THREE.CircleGeometry(0.13, 20);

const edgeHitGeo = new THREE.BoxGeometry(0.64, 0.2, 0.26);
const edgeBarGeo = new THREE.PlaneGeometry(0.54, 0.13);

const robberHitGeo = new THREE.CylinderGeometry(0.8, 0.8, 0.22, 6);
const robberHexRingGeo = new THREE.RingGeometry(0.45, 0.58, 6);

const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });

export function BoardInteractions() {
  const state = useStore((s) => s.state);
  const playerId = useStore((s) => s.playerId);
  const buildMode = useStore((s) => s.buildMode);
  const setBuildMode = useStore((s) => s.setBuildMode);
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

  const mode = useMemo<'none' | 'settlement' | 'road' | 'city' | 'robber'>(() => {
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
    if (mode === 'robber') return TOPOLOGY.hexes.filter((h) => h.id !== state.robberHex).map((h) => h.id);
    return [];
  }, [state, playerId, mode]);

  const myColor = useMemo(
    () => state?.players.find((p) => p.id === playerId)?.color ?? '#fbbf24',
    [state, playerId],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const wave = 0.5 + 0.5 * Math.sin(t * 4.5);
    pulseMat.opacity = 0.45 + wave * 0.48;
    innerMat.opacity = 0.18 + wave * 0.25;
    purpleRingMat.opacity = 0.35 + wave * 0.45;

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
          const rotY = ((vid * 47) % 6) * (Math.PI / 3);
          return (
            <group key={vid} position={[v.x, TILE_TOP, v.z]}>
              <mesh
                userData={{ pulseRing: true }}
                geometry={vertexRingGeo}
                material={pulseMat}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, 0.02, 0]}
                scale={isHover ? 1.3 : 1}
              />
              <mesh geometry={vertexDiscGeo} material={innerMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]} />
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
                position={[0, 0.1, 0]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onEnter(vid);
                }}
                onPointerOut={() => onLeave(vid)}
                onClick={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'auto';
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
          return (
            <group key={eid} position={[edge.x, TILE_TOP, edge.z]} rotation={[0, edge.angle, 0]}>
              <mesh
                geometry={edgeBarGeo}
                material={pulseMat}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, 0.018, 0]}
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
                  act({ type: 'placeRoad', edgeId: eid });
                  if (state?.phase === 'playing' && state?.stage === 'main') setBuildMode('none');
                }}
              />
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
        const [rx, rz] = robberOffsetPos(hid);
        return (
          <group key={hid}>
            <mesh
              geometry={robberHexRingGeo}
              material={purpleRingMat}
              position={[h.x, TILE_TOP + 0.022, h.z]}
              rotation={[-Math.PI / 2, 0, Math.PI / 6]}
              scale={isHover ? 1.12 : 1}
            />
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
                act({ type: 'moveRobber', hexId: hid });
              }}
            />
          </group>
        );
      })}
    </group>
  );
}
