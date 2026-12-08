// Main 3D Canvas: camera, orbit controls, bloom post-processing, board, pieces, robber, dice & environment
import { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import { generateBoard } from '@catan/shared';
import { useStore } from '../store';
import { Island } from './Board';
import { ChibiWorld } from './ChibiWorkers';
import { Atmosphere, Clouds, Fireflies, Ocean } from './Environment';
import { BoardInteractions } from './Interactions';
import { BoardPieces } from './Pieces';
import { Dice3D, ResourceBurst, RobberPawn } from './RobberAndFx';
import { mulberry32 } from './util';

const PREVIEW_BOARD = generateBoard(mulberry32(1024));

export function GameCanvas() {
  const state = useStore((s) => s.state);
  const night = useStore((s) => s.night);

  const inLobby = !state || state.phase === 'lobby' || !state.board;
  const board = state?.board ?? PREVIEW_BOARD;

  const playerColors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of state?.players ?? []) map[p.id] = p.color;
    return map;
  }, [state?.players]);

  return (
    <div className="fixed inset-0 z-0">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 7.6, 8.6], fov: 42, near: 0.1, far: 120 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <Suspense fallback={null}>
          <Atmosphere night={night} />
          <Ocean night={night} />
          <Clouds night={night} />
          <Fireflies night={night} />

          <Island board={board} />

          {!inLobby && state && state.board && (
            <>
              <BoardPieces
                buildings={state.buildings}
                roads={state.roads}
                playerColors={playerColors}
                night={night}
              />
              <ChibiWorld
                board={state.board}
                buildings={state.buildings}
                players={state.players}
                robberHex={state.robberHex}
              />
              <RobberPawn robberHex={state.robberHex} />
              <BoardInteractions />
              <Dice3D />
              <ResourceBurst />
            </>
          )}

          <OrbitControls
            makeDefault
            target={[0, 0.2, 0]}
            enableDamping
            dampingFactor={0.07}
            autoRotate={inLobby}
            autoRotateSpeed={0.55}
            minDistance={4.8}
            maxDistance={17.5}
            minPolarAngle={0.32}
            maxPolarAngle={Math.PI / 2.24}
            maxAzimuthAngle={Infinity}
            panSpeed={0.65}
          />

          <EffectComposer multisampling={0}>
            <Bloom
              mipmapBlur
              luminanceThreshold={night ? 0.65 : 0.92}
              luminanceSmoothing={0.25}
              intensity={night ? 0.72 : 0.32}
            />
          </EffectComposer>
        </Suspense>
      </Canvas>
    </div>
  );
}
