import * as React from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Points, PointMaterial } from "@react-three/drei";
import * as THREE from "three";

function Starfield(props: { count?: number; size?: number; opacity?: number; color?: string; onReady?: (ready: boolean) => void }) {
  const ref = React.useRef<THREE.Points>(null!);
  const firstFrame = React.useRef<number | null>(null);
  React.useEffect(() => () => {
    if (firstFrame.current !== null) cancelAnimationFrame(firstFrame.current);
  }, []);
  const count = props.count ?? 1800;
  const size = props.size ?? 0.006;
  const opacity = props.opacity ?? 0.85;
  const color = props.color ?? "#ffd780";

  const positions = React.useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = Math.random() * 1.8 + 0.2;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);
      arr[i * 3 + 0] = x;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = z;
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.03;
    ref.current.rotation.x += delta * 0.01;
    if (firstFrame.current === null) {
      // useFrame runs before drawing. Notify on the next frame so the seed
      // cannot disappear while the new canvas is still empty.
      firstFrame.current = requestAnimationFrame(() => props.onReady?.(true));
    }
  });

  return (
    <group>
      <Points key={count} ref={ref} positions={positions} stride={3}>
        <PointMaterial
          transparent
          color={color}
          size={size}
          sizeAttenuation
          depthWrite={false}
          opacity={opacity}
        />
      </Points>
    </group>
  );
}

/**
 * The stars turn very slowly (about 1.7° a second), so 10 frames a second
 * looks the same as 60 — about a pixel per frame on a phone — and leaves the
 * main thread free. At 15 the field cost about 14% of the main thread on a
 * screen at rest. They also hold still for a moment while the person is
 * touching or scrolling, so taps never wait on a frame.
 */
function GentleFrames() {
  const invalidate = useThree((s) => s.invalidate);
  React.useEffect(() => {
    let holdUntil = 0;
    const hold = () => {
      holdUntil = performance.now() + 450;
    };
    const timer = window.setInterval(() => {
      if (document.hidden || performance.now() < holdUntil) return;
      invalidate();
    }, 100);
    window.addEventListener("pointerdown", hold, { passive: true });
    window.addEventListener("scroll", hold, { passive: true });
    window.addEventListener("keydown", hold);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", hold);
      window.removeEventListener("scroll", hold);
      window.removeEventListener("keydown", hold);
    };
  }, [invalidate]);
  return null;
}

export default function NoorStarfield(props: { mobile?: boolean; color?: string; onReady?: (ready: boolean) => void }) {
  const [enabled, setEnabled] = React.useState(true);
  const mobile = props.mobile === true;

  if (!enabled) return null;

  return (
    <Canvas
      frameloop="demand"
      dpr={mobile ? [0.8, 1.1] : [1, 1.5]}
      camera={{ position: [0, 0, 3], fov: 60 }}
      style={{ position: "absolute", inset: 0 }}
      gl={{ antialias: false, alpha: true, powerPreference: mobile ? "low-power" : "high-performance" }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        const onLost = () => { setEnabled(false); props.onReady?.(false); };
        canvas.addEventListener("webglcontextlost", onLost, { once: true });
      }}
    >
      <GentleFrames />
      <ambientLight intensity={0.7} />
      <Starfield count={mobile ? 900 : 1800} size={mobile ? 0.009 : 0.006} opacity={mobile ? 0.95 : 0.85} color={props.color} onReady={props.onReady} />
    </Canvas>
  );
}
