import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { SSRPass } from 'three/addons/postprocessing/SSRPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export class ReflectionRenderer {
  private composer: EffectComposer | null = null;
  private ssr: SSRPass | null = null;
  private output: OutputPass | null = null;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.Camera) {}

  setEnabled(enabled: boolean): void {
    if (!enabled) { this.dispose(); return; }
    if (this.composer) return;
    this.composer = new EffectComposer(this.renderer);
    this.ssr = new SSRPass({
      renderer: this.renderer, scene: this.scene, camera: this.camera,
      width: 640, height: 360, selects: null, groundReflector: null
    });
    this.ssr.opacity = 0.24;
    this.ssr.maxDistance = 12;
    this.ssr.thickness = 0.12;
    this.ssr.fresnel = true;
    this.output = new OutputPass();
    this.composer.addPass(this.ssr);
    this.composer.addPass(this.output);
    this.resize();
  }

  resize(): void {
    if (!this.composer || !this.ssr) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    // Render the ray-march at a capped resolution, then upscale to the canvas.
    const scale = Math.min(0.75, 1280 / size.x, 720 / size.y);
    this.composer.setPixelRatio(1);
    this.composer.setSize(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)));
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.ssr?.dispose();
    this.output?.dispose();
    this.composer?.dispose();
    this.ssr = null; this.output = null; this.composer = null;
  }
}
