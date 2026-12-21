import {
  Color, DepthTexture, LinearFilter, LinearSRGBColorSpace, ShaderChunk, ShaderMaterial,
  SRGBColorSpace, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, CustomBlending,
  SrcAlphaFactor, OneMinusSrcAlphaFactor, ZeroFactor, OneFactor,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ACES_GLSL, EXPOSURE, VOGEL } from './lens.js';

// Classic three-pass HD-2D frame, built for weak iGPUs:
//   1. Courtyard  -> sRGB8 target. Materials tone-map in-shader; alpha stores view depth.
//   2. Half-res depth-aware bokeh gather from that single texture (one fetch per tap).
//   3. Full-res bilateral composite straight to the canvas.
// Billboards then draw directly on the canvas in one sorted pass; each sprite blurs
// itself in its own fragment shader, so there are no per-character render targets.
const DEFAULT_DEPTH_RANGE = 40;

const lensGLSL = /* glsl */`
  uniform float focus;
  uniform float depthRange;
  uniform float nearClear;
  uniform float farClear;
  uniform float nearRange;
  uniform float farRange;
  uniform float nearBlur;
  uniform float farBlur;
  uniform vec2 viewport;
  float decodeDepth(float a) { return a * a * depthRange; }
  float radiusAt(float depth) {
    float n = smoothstep(nearClear, nearClear + nearRange, focus - depth);
    float f = smoothstep(farClear, farClear + farRange, depth - focus);
    return nearBlur * n + farBlur * f;
  }
  float compatibleDepth(float a, float b) {
    return 1.0 - smoothstep(0.4, 1.6, abs(a - b));
  }
`;

const vertexShader = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const blurFragment = /* glsl */`
  ${lensGLSL}
  varying vec2 vUv;
  uniform sampler2D tWorld;
  void main() {
    vec4 center = texture2D(tWorld, vUv);
    float depth = decodeDepth(center.a);
    float radius = radiusAt(depth);
    vec3 sum = center.rgb;
    float total = 1.0;
    if (radius > 0.35) {
      vec2 stepUv = radius / viewport;
      vec4 tap; float w;
      ${VOGEL.map(([x, y]) => `
      tap = texture2D(tWorld, vUv + vec2(${x}, ${y}) * stepUv);
      w = compatibleDepth(depth, decodeDepth(tap.a));
      sum += tap.rgb * w; total += w;`).join('')}
    }
    gl_FragColor = vec4(sum / total, center.a);
  }
`;

const compositeFragment = /* glsl */`
  ${ACES_GLSL}
  ${lensGLSL}
  varying vec2 vUv;
  uniform sampler2D tWorld;
  uniform sampler2D tBlur;
  uniform vec2 blurSize;
  void main() {
    vec4 sharp = texture2D(tWorld, vUv);
    float depth = decodeDepth(sharp.a);
    float radius = radiusAt(depth);
    vec3 color = sharp.rgb;
    if (radius > 0.35) {
      // One hardware bilinear fetch suffices wherever the 2x2 neighborhood is on
      // the same surface (|dDepth| < 0.35m => all compatibleDepth weights == 1).
      vec4 fast = texture2D(tBlur, vUv);
      vec3 blurred = fast.rgb;
      if (abs(fast.a - sharp.a) > 0.01) {
        vec2 pixel = vUv * blurSize - 0.5;
        vec2 base = floor(pixel);
        vec2 f = fract(pixel);
        vec4 s00 = texture2D(tBlur, (base + 0.5) / blurSize);
        vec4 s10 = texture2D(tBlur, (base + vec2(1.5, 0.5)) / blurSize);
        vec4 s01 = texture2D(tBlur, (base + vec2(0.5, 1.5)) / blurSize);
        vec4 s11 = texture2D(tBlur, (base + 1.5) / blurSize);
        vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y)
          * vec4(compatibleDepth(depth, decodeDepth(s00.a)), compatibleDepth(depth, decodeDepth(s10.a)),
                 compatibleDepth(depth, decodeDepth(s01.a)), compatibleDepth(depth, decodeDepth(s11.a)));
        blurred = (s00.rgb * w.x + s10.rgb * w.y + s01.rgb * w.z + s11.rgb * w.w + color * 0.0001)
          / (w.x + w.y + w.z + w.w + 0.0001);
      }
      color = mix(color, blurred, smoothstep(0.35, 1.5, radius));
    }
    gl_FragColor = vec4(fastSRGB(color), 1.0);
  }
`;

// Convex-hull early-out PCF: test the 4 outer corners of [-1,+1]^2 first. When all
// 4 agree (99.2% of pixels: full sun or umbra), skip the remaining 13 shadow fetches.
const fastPCFChunk = (() => {
  const src = ShaderChunk.shadowmap_pars_fragment;
  const start = src.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
  const end = src.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  if (start < 0 || end <= start) return src;
  return `${src.slice(0, start)}#if defined( SHADOWMAP_TYPE_PCF )
    vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
    float dx0 = - texelSize.x * shadowRadius;
    float dy0 = - texelSize.y * shadowRadius;
    float dx1 = + texelSize.x * shadowRadius;
    float dy1 = + texelSize.y * shadowRadius;
    float corners =
      texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
      texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
      texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
      texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z );
    if ( corners == 0.0 || corners == 4.0 ) {
      shadow = corners * 0.25;
    } else {
      float dx2 = dx0 * 0.5, dy2 = dy0 * 0.5, dx3 = dx1 * 0.5, dy3 = dy1 * 0.5;
      shadow = ( corners +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +
        texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z )
      ) * ( 1.0 / 17.0 );
    }
  ${src.slice(end)}`;
})();

export function acesFilmic(color, exposure) {
  const c = [color.r, color.g, color.b].map(v => v * exposure / 0.6);
  const m = [[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]];
  const o = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
  const v = m.map(r => r[0] * c[0] + r[1] * c[1] + r[2] * c[2])
    .map(x => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081));
  const out = o.map(r => Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
  return new Color().setRGB(out[0], out[1], out[2], LinearSRGBColorSpace);
}

export class HD2DRenderer {
  constructor(renderer, scene, camera, params = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.exposure = EXPOSURE;
    this.blurScale = params.blurScale ?? 0.4;
    this.characters = [];
    this.worldTarget = new WebGLRenderTarget(1, 1, {
      colorSpace: SRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter,
      generateMipmaps: false, depthTexture: new DepthTexture(1, 1, UnsignedIntType),
    });
    this.blurTarget = new WebGLRenderTarget(1, 1, {
      colorSpace: SRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter,
      generateMipmaps: false, depthBuffer: false,
    });
    this.lens = {
      focus: { value: params.focus ?? 12 },
      depthRange: { value: params.depthRange ?? DEFAULT_DEPTH_RANGE },
      nearClear: { value: 1.8 }, farClear: { value: 2.4 },
      nearRange: { value: 4 }, farRange: { value: 9 },
      nearBlur: { value: 2.5 }, farBlur: { value: 6 },
      viewport: { value: new Vector2(1, 1) },
    };
    const material = (fragmentShader, extra) => new ShaderMaterial({
      vertexShader, fragmentShader, depthTest: false, depthWrite: false,
      uniforms: { ...this.lens, ...extra },
    });
    this.blurQuad = new FullScreenQuad(material(blurFragment, { tWorld: { value: this.worldTarget.texture } }));
    this.compositeQuad = new FullScreenQuad(material(compositeFragment, {
      tWorld: { value: this.worldTarget.texture }, tBlur: { value: this.blurTarget.texture },
      blurSize: { value: new Vector2(1, 1) },
    }));
    this.clearColor = acesFilmic(params.background ?? new Color('#393c43'), this.exposure);
    this.depthUniform = { value: this.worldTarget.depthTexture };
    this.sizeUniform = { value: new Vector2(1, 1) };
    this._point = new Vector3();
    this._oldClear = new Color();
    scene.background = null;
    scene.traverse(object => {
      if (object.material) for (const m of [].concat(object.material)) this.prepareWorldMaterial(m);
    });
  }

  // Tone-map after fog exactly like the old OutputPass did, then let the sRGB8
  // attachment encode. Alpha carries sqrt-encoded view depth for the bokeh passes.
  prepareWorldMaterial(material) {
    if (material.userData.hd2dWorld) return;
    material.userData.hd2dWorld = true;
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      previous?.call(material, shader, renderer);
      shader.uniforms.uHd2dDepthRange = this.lens.depthRange;
      shader.fragmentShader = `${material.transparent ? '#define HD2D_TRANSPARENT\n' : ''}uniform float uHd2dDepthRange;\n${ACES_GLSL}\n${shader.fragmentShader}`
        .replace('#include <shadowmap_pars_fragment>', fastPCFChunk)
        .replace('#include <fog_fragment>', `#include <fog_fragment>
            gl_FragColor.rgb = hd2dACES(gl_FragColor.rgb);
          #if defined( USE_FOG ) && !defined( HD2D_TRANSPARENT )
            gl_FragColor.a = sqrt(clamp(vFogDepth / uHd2dDepthRange, 0.0, 1.0));
          #endif
        `);
    };
    const key = material.customProgramCacheKey;
    material.customProgramCacheKey = () => `${key.call(material)}|hd2d-world-v3`;
    if (material.transparent) {
      // Blend colour only; keep the opaque surface's encoded depth in alpha.
      Object.assign(material, {
        blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      });
    }
    material.needsUpdate = true;
  }

  addCharacter(character) {
    this.characters.push({ character, depth: 0 });
    character.group.layers.disable(0);
    character.group.layers.enable(1);
    character.plane.layers.set(1);
    character.useCourtyardDepth(this.depthUniform, this.sizeUniform);
    this.prepareWorldMaterial(character.shadow.material);
  }

  _radius(depth) {
    const u = this.lens;
    const difference = depth - u.focus.value;
    const near = difference < 0;
    const start = near ? u.nearClear.value : u.farClear.value;
    const range = near ? u.nearRange.value : u.farRange.value;
    const t = Math.max(0, Math.min(1, (Math.abs(difference) - start) / range));
    return t * t * (3 - 2 * t) * (near ? u.nearBlur.value : u.farBlur.value);
  }

  render() {
    const { renderer, scene, camera } = this;
    renderer.getClearColor(this._oldClear);
    const oldAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    const oldLayers = camera.layers.mask;
    const oldMatrixAutoUpdate = scene.matrixWorldAutoUpdate;
    try {
      camera.layers.set(0);
      renderer.autoClear = true;
      renderer.setClearColor(this.clearColor, 1);
      renderer.setRenderTarget(this.worldTarget);
      renderer.render(scene, camera);
      scene.matrixWorldAutoUpdate = false;
      renderer.setRenderTarget(this.blurTarget);
      this.blurQuad.render(renderer);
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      this.compositeQuad.render(renderer);
      // Per-sprite lens: radius (CSS px) converted to billboard units at its depth.
      const pixelsPerUnit = this.lens.viewport.value.y / (2 * Math.tan(camera.fov * Math.PI / 360));
      for (const entry of this.characters) {
        this._point.setFromMatrixPosition(entry.character.plane.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        entry.depth = Math.max(camera.near, -this._point.z);
      }
      this.characters.sort((a, b) => b.depth - a.depth);
      for (let i = 0; i < this.characters.length; i++) {
        const { character, depth } = this.characters[i];
        const radius = this._radius(depth);
        character.plane.renderOrder = i;
        character.setLens(radius, radius * depth / pixelsPerUnit);
      }
      camera.layers.set(1);
      renderer.render(scene, camera);
    } finally {
      scene.matrixWorldAutoUpdate = oldMatrixAutoUpdate;
      camera.layers.mask = oldLayers;
      renderer.autoClear = oldAutoClear;
      renderer.setClearColor(this._oldClear, oldAlpha);
    }
  }

  setViewport(width, height) { this.lens.viewport.value.set(width, height); }
  setFocus(depth) { this.lens.focus.value = Math.max(this.camera.near, Math.min(this.camera.far, depth)); }

  setSize(width, height) {
    this.sizeUniform.value.set(width, height);
    this.worldTarget.setSize(width, height);
    const blurWidth = Math.max(1, Math.floor(width * this.blurScale));
    const blurHeight = Math.max(1, Math.floor(height * this.blurScale));
    this.blurTarget.setSize(blurWidth, blurHeight);
    this.compositeQuad.material.uniforms.blurSize.value.set(blurWidth, blurHeight);
  }

  dispose() {
    this.worldTarget.dispose();
    this.blurTarget.dispose();
    this.blurQuad.dispose();
    this.compositeQuad.dispose();
    this.blurQuad.material.dispose();
    this.compositeQuad.material.dispose();
  }
}
