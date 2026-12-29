import * as THREE from 'three';
import type { CircuitDefinition } from '../core/types.ts';

/** Creates a lightweight, theme-matched equirectangular environment for PBR reflections. */
export function createCircuitEnvironment(theme: CircuitDefinition['theme']): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create the circuit environment canvas');

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, theme.skyTop);
  sky.addColorStop(0.40, theme.skyTop);
  sky.addColorStop(0.54, theme.skyBottom);
  sky.addColorStop(1, theme.horizonFog);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  let seed = 0x6d2b79f5;
  for (const char of `${theme.skyTop}${theme.skyBottom}${theme.horizonFog}`) {
    seed = (Math.imul(seed, 33) + char.charCodeAt(0)) >>> 0;
  }
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  ctx.save();
  ctx.filter = 'blur(16px)';
  for (let i = 0; i < 26; i++) {
    const x = random() * width;
    const y = 74 + random() * 122;
    const rx = 24 + random() * 72;
    const ry = 8 + random() * 19;
    ctx.fillStyle = `rgba(255,255,255,${0.025 + random() * 0.045})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const sun = new THREE.Vector3(...theme.sunPosition).normalize();
  const sunX = (0.5 + Math.atan2(sun.z, sun.x) / (Math.PI * 2)) * width;
  const sunY = Math.acos(THREE.MathUtils.clamp(sun.y, -1, 1)) / Math.PI * height;
  const glow = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 74);
  glow.addColorStop(0, 'rgba(255,246,220,0.92)');
  glow.addColorStop(0.10, 'rgba(255,230,180,0.50)');
  glow.addColorStop(1, 'rgba(255,222,170,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 74, sunY - 74, 148, 148);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}
