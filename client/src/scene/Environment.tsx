// Procedural Ocean shader, drifting low-poly clouds, day/night lighting, stars, and firefly particles
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import * as THREE from 'three';
import { TILE_TOP, glowSpriteTexture, mulberry32 } from './util';

// ============================================================
// 1. PROCEDURAL WAVE SHADER OCEAN
// ============================================================
const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying float vWave;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float d = length(wp.xz);
    float w1 = sin(wp.x * 1.35 + uTime * 1.45) * cos(wp.z * 1.2 - uTime * 1.1);
    float w2 = sin((wp.x * 0.7 - wp.z * 0.9) * 2.1 + uTime * 2.0) * 0.5;
    float amp = smoothstep(4.6, 8.0, d) * 0.085 + 0.015;
    float h = (w1 + w2) * amp;
    wp.y += h;
    vWorld = wp.xyz;
    vWave = w1 + w2;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  varying vec3 vWorld;
  varying float vWave;

  void main() {
    float d = length(vWorld.xz);

    vec3 shallowDay = vec3(0.24, 0.78, 0.82);
    vec3 deepDay    = vec3(0.07, 0.38, 0.62);
    vec3 shallowNit = vec3(0.07, 0.24, 0.36);
    vec3 deepNit    = vec3(0.02, 0.07, 0.16);

    vec3 shallow = mix(shallowDay, shallowNit, uNight);
    vec3 deep    = mix(deepDay, deepNit, uNight);

    float depthMix = smoothstep(4.8, 15.0, d);
    vec3 col = mix(shallow, deep, depthMix);

    // Gentle shoreline foam rings around the island beach
    float shore = abs(d - (5.65 + sin(uTime * 1.4 + atan(vWorld.z, vWorld.x) * 6.0) * 0.14));
    float foam = (1.0 - smoothstep(0.0, 0.22, shore)) * (1.0 - smoothstep(5.2, 7.2, d));
    float ripple2 = 1.0 - smoothstep(0.0, 0.14, abs(d - (6.25 + sin(uTime * 1.2) * 0.18)));
    float crest = smoothstep(0.95, 1.45, vWave) * 0.35;

    vec3 foamCol = mix(vec3(0.92, 0.98, 1.0), vec3(0.45, 0.68, 0.88), uNight);
    col = mix(col, foamCol, clamp(foam * 0.65 + ripple2 * 0.28 + crest, 0.0, 0.85));

    // Sparkle glints
    float glint = pow(max(0.0, sin(vWorld.x * 5.2 + uTime * 2.4) * cos(vWorld.z * 5.7 - uTime * 2.1)), 14.0);
    vec3 glintCol = mix(vec3(1.0, 0.96, 0.82), vec3(0.65, 0.82, 1.0), uNight);
    col += glintCol * glint * (1.0 - depthMix * 0.5) * 0.55;

    // Fade into horizon fog
    vec3 horizon = mix(vec3(0.58, 0.84, 0.97), vec3(0.03, 0.06, 0.13), uNight);
    float fogFactor = smoothstep(22.0, 46.0, d);
    col = mix(col, horizon, fogFactor);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function Ocean({ night }: { night: boolean }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uNight: { value: night ? 1 : 0 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame(({ clock }, dt) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime.value = clock.elapsedTime;
    const target = night ? 1 : 0;
    matRef.current.uniforms.uNight.value = THREE.MathUtils.damp(
      matRef.current.uniforms.uNight.value,
      target,
      4,
      dt,
    );
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
      <planeGeometry args={[96, 96, 110, 110]} />
      <shaderMaterial ref={matRef} vertexShader={OCEAN_VERT} fragmentShader={OCEAN_FRAG} uniforms={uniforms} />
    </mesh>
  );
}

// ============================================================
// 2. DRIFTING LOW-POLY CLOUDS
// ============================================================
const puffGeo = new THREE.IcosahedronGeometry(0.45, 0);

interface CloudSeed {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  scale: number;
}

export function Clouds({ night }: { night: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.95,
        flatShading: true,
        transparent: true,
        opacity: 0.88,
      }),
    [],
  );

  const clouds = useMemo<CloudSeed[]>(() => {
    const rng = mulberry32(2026);
    return Array.from({ length: 9 }, (_, i) => ({
      angle: (i / 9) * Math.PI * 2 + rng() * 0.4,
      radius: 9.2 + rng() * 5.5,
      y: 4.3 + rng() * 1.9,
      speed: 0.022 + rng() * 0.018,
      scale: 0.8 + rng() * 0.55,
    }));
  }, []);

  const targetCol = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }, dt) => {
    targetCol.set(night ? '#3b4c73' : '#ffffff');
    mat.color.lerp(targetCol, 1 - Math.exp(-4 * dt));
    mat.opacity = THREE.MathUtils.damp(mat.opacity, night ? 0.45 : 0.88, 4, dt);

    if (!groupRef.current) return;
    const t = clock.elapsedTime;
    groupRef.current.children.forEach((ch, i) => {
      const c = clouds[i];
      const a = c.angle + t * c.speed;
      ch.position.set(Math.cos(a) * c.radius, c.y + Math.sin(t * 0.6 + i) * 0.12, Math.sin(a) * c.radius);
      ch.rotation.y = -a + Math.PI / 2;
    });
  });

  return (
    <group ref={groupRef}>
      {clouds.map((c, i) => (
        <group key={i} scale={c.scale}>
          <mesh geometry={puffGeo} material={mat} position={[0, 0, 0]} scale={[1.35, 0.8, 1]} />
          <mesh geometry={puffGeo} material={mat} position={[0.45, -0.06, 0.06]} scale={[0.9, 0.65, 0.85]} />
          <mesh geometry={puffGeo} material={mat} position={[-0.45, -0.08, -0.05]} scale={[0.85, 0.62, 0.8]} />
          <mesh geometry={puffGeo} material={mat} position={[0.12, 0.2, -0.1]} scale={[0.75, 0.65, 0.75]} />
        </group>
      ))}
    </group>
  );
}

// ============================================================
// 3. NIGHT FIREFLIES
// ============================================================
export function Fireflies({ night }: { night: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const glowMap = useMemo(() => glowSpriteTexture(), []);
  const seeds = useMemo(() => {
    const rng = mulberry32(777);
    return Array.from({ length: 52 }, () => {
      const r = Math.sqrt(rng()) * 4.4;
      const a = rng() * Math.PI * 2;
      return {
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        y: TILE_TOP + 0.15 + rng() * 0.85,
        phase: rng() * Math.PI * 2,
        speed: 0.7 + rng() * 0.9,
        size: 0.09 + rng() * 0.07,
      };
    });
  }, []);

  const materials = useMemo(
    () =>
      seeds.map(
        (_, i) =>
          new THREE.SpriteMaterial({
            map: glowMap,
            color: i % 3 === 0 ? '#fde047' : '#bef264',
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    [glowMap, seeds],
  );

  const fadeRef = useRef(0);

  useFrame(({ clock }, dt) => {
    fadeRef.current = THREE.MathUtils.damp(fadeRef.current, night ? 1 : 0, 3.5, dt);
    if (!groupRef.current) return;
    if (fadeRef.current < 0.01) {
      groupRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;
    const t = clock.elapsedTime;
    groupRef.current.children.forEach((sp, i) => {
      const s = seeds[i];
      const wobble = t * s.speed + s.phase;
      sp.position.set(
        s.x + Math.sin(wobble) * 0.28,
        s.y + Math.sin(wobble * 1.4) * 0.16,
        s.z + Math.cos(wobble * 0.9) * 0.28,
      );
      const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.6 + s.phase * 2));
      materials[i].opacity = fadeRef.current * blink * 0.95;
    });
  });

  return (
    <group ref={groupRef} visible={false}>
      {seeds.map((s, i) => (
        <sprite key={i} material={materials[i]} scale={[s.size, s.size, s.size]} />
      ))}
    </group>
  );
}

// ============================================================
// 4. DAY / NIGHT SKY, FOG & LIGHTING
// ============================================================
const DAY_SKY = new THREE.Color('#93d5f6');
const NIGHT_SKY = new THREE.Color('#070d1c');
const DAY_SUN = new THREE.Color('#fff5dc');
const NIGHT_MOON = new THREE.Color('#9bbcff');

export function Atmosphere({ night }: { night: boolean }) {
  const { scene } = useThree();
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const ambRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);

  const bgCol = useMemo(() => new THREE.Color(night ? NIGHT_SKY : DAY_SKY), []);
  const fog = useMemo(() => new THREE.Fog('#93d5f6', 20, 48), []);

  useFrame((_, dt) => {
    const k = 1 - Math.exp(-3.5 * dt);
    bgCol.lerp(night ? NIGHT_SKY : DAY_SKY, k);
    scene.background = bgCol;
    fog.color.copy(bgCol);
    scene.fog = fog;

    if (dirRef.current) {
      dirRef.current.color.lerp(night ? NIGHT_MOON : DAY_SUN, k);
      dirRef.current.intensity = THREE.MathUtils.damp(dirRef.current.intensity, night ? 0.75 : 2.1, 3.5, dt);
    }
    if (ambRef.current) {
      ambRef.current.intensity = THREE.MathUtils.damp(ambRef.current.intensity, night ? 0.28 : 0.62, 3.5, dt);
    }
    if (hemiRef.current) {
      hemiRef.current.intensity = THREE.MathUtils.damp(hemiRef.current.intensity, night ? 0.32 : 0.72, 3.5, dt);
    }
  });

  return (
    <>
      <ambientLight ref={ambRef} intensity={0.62} />
      <hemisphereLight ref={hemiRef} args={['#bfe8ff', '#5b4832', 0.72]} />
      <directionalLight
        ref={dirRef}
        position={[7, 11, 6]}
        intensity={2.1}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0005}
      />
      {night && <Stars radius={42} depth={25} count={1800} factor={3.2} saturation={0.2} fade speed={0.8} />}
    </>
  );
}
