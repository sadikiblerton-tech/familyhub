// Fullscreen triangle pass helper.
import * as THREE from 'three';

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const scene = new THREE.Scene();
const mesh = new THREE.Mesh(geo); mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;

export class Fx {
  readonly material: THREE.ShaderMaterial;
  constructor(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, unknown> = {}) {
    this.material = new THREE.ShaderMaterial({
      uniforms, defines, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    });
  }
  get uniforms() { return this.material.uniforms; }
  render(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, clear = false) {
    mesh.material = this.material;
    const auto = gl.autoClear, sh = gl.shadowMap.autoUpdate;
    gl.autoClear = clear; gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(target); gl.render(scene, cam);
    gl.autoClear = auto; gl.shadowMap.autoUpdate = sh;
  }
}
