import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as shaders from './shaders.js';

const TAU = Math.PI * 2;
const PALETTES = [
  { color: '#e99b4d', hot: '#ffe2ae', metal: '#827055', rim: '#83b8b9', accent: '#dfb38a' },
  { color: '#61b8db', hot: '#d2f9ff', metal: '#567f8b', rim: '#639cd4', accent: '#9bcbd6' },
  { color: '#d5d3a0', hot: '#f8ffe0', metal: '#808a6b', rim: '#77bfa1', accent: '#c7d5a9' },
];

function randomGenerator(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export class Universe {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas; this.callbacks = callbacks;
    this.random = randomGenerator(8139);
    this.time = 0; this.elapsed = 0; this.flow = 1; this.energy = 0;
    this.epoch = 0; this.warp = null; this.pulses = []; this.tick = 0;
    this.lowQuality = false; this.hidden = false; this.immersed = false;
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.flow = this.reducedMotion ? 0 : 1;
    this.color = new THREE.Color(PALETTES[0].color); this.hot = new THREE.Color(PALETTES[0].hot);
    this.targetColor = this.color.clone(); this.targetHot = this.hot.clone();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor('#080e11');
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      console.error('Shader compilation failed:', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
      this.callbacks.onError?.(new Error('Shader compilation failed'));
    };
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false; this.controls.minDistance = 8; this.controls.maxDistance = 46;
    this.controls.rotateSpeed = 0.45; this.controls.zoomSpeed = 0.65;
    this.controls.minPolarAngle = 0.15; this.controls.maxPolarAngle = Math.PI - 0.15;
    this.controls.autoRotate = !this.reducedMotion; this.controls.autoRotateSpeed = 0.12;
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; this.callbacks.onInteract?.(); });
    this.uniforms = { uTime: { value: 0 }, uColor: { value: this.color }, uHot: { value: this.hot }, uEnergy: { value: 0 }, uPixelRatio: { value: 1 } };
    this.buildLight(); this.buildSky(); this.buildCore(); this.buildRelic(); this.buildDust(); this.buildDebris();
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.58, 0.55, 0.9);
    this.composer.addPass(this.bloom);
    this.finish = new ShaderPass(shaders.finishShader); this.composer.addPass(this.finish);
    this.composer.addPass(new OutputPass());
    this.raycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2();
    this.resize = this.resize.bind(this); window.addEventListener('resize', this.resize);
    this.resize(); this.resetView(false);
    this.lastFrame = performance.now(); this.fpsSamples = []; this.fps = 60;
    this.animate = this.animate.bind(this);
    this.renderer.setAnimationLoop(this.animate);
  }

  buildLight() {
    const generator = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = generator.fromScene(room, 0.025);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.4;
    room.dispose(); generator.dispose();
    this.scene.add(new THREE.AmbientLight('#819f9e', 0.2));
    const light = new THREE.PointLight('#ffb870', 95, 42, 2); light.position.set(0, 1, 0);
    this.scene.add(light); this.coreLight = light;
    const rim = new THREE.DirectionalLight('#89c0cc', 2.8); rim.position.set(4, 9, -5); this.scene.add(rim); this.rimLight = rim;
    const key = new THREE.DirectionalLight('#e8c69a', 1.5); key.position.set(-5, 2, 8); this.scene.add(key);
  }

  buildSky() {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(210, 32, 24), new THREE.ShaderMaterial({
      vertexShader: shaders.skyVertex, fragmentShader: shaders.skyFragment,
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false,
    }));
    sky.renderOrder = -10; this.scene.add(sky);
    const count = 4800, positions = new Float32Array(count * 3), colors = new Float32Array(count * 3), sizes = new Float32Array(count);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const theta = this.random() * TAU, cosPhi = this.random() * 2 - 1, r = 80 + this.random() * 115;
      const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
      positions.set([r * sinPhi * Math.cos(theta), r * cosPhi, r * sinPhi * Math.sin(theta)], i * 3);
      color.setHSL(this.random() < 0.25 ? 0.10 : 0.52, 0.12 + this.random() * 0.35, 0.4 + this.random() * 0.38);
      colors.set([color.r, color.g, color.b], i * 3);
      sizes[i] = this.random() < 0.025 ? 3 + this.random() * 2.5 : 0.8 + this.random() * 1.6;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: shaders.starVertex, fragmentShader: shaders.starFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.scene.add(this.stars);
  }

  buildCore() {
    this.core = new THREE.Mesh(new THREE.SphereGeometry(2.16, 96, 64), new THREE.ShaderMaterial({
      vertexShader: shaders.coreVertex, fragmentShader: shaders.coreFragment, uniforms: this.uniforms,
    }));
    this.scene.add(this.core);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
      vertexShader: shaders.diskVertex, fragmentShader: shaders.haloFragment, uniforms: this.uniforms,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.scene.add(this.halo);
    this.accretion = new THREE.Group(); this.accretion.rotation.set(0.08, 0, -0.19); this.scene.add(this.accretion);
    this.disk = new THREE.Mesh(new THREE.RingGeometry(2.24, 7.3, 256, 24), new THREE.ShaderMaterial({
      vertexShader: shaders.diskVertex, fragmentShader: shaders.diskFragment, uniforms: this.uniforms,
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
    }));
    this.disk.rotation.x = -Math.PI / 2; this.accretion.add(this.disk);
    // A second, faint surface gives the plasma disk thickness when seen edge-on.
    const lowerDisk = this.disk.clone(); lowerDisk.position.y = -0.035; lowerDisk.rotation.z = 0.8;
    this.accretion.add(lowerDisk);
  }

  buildRelic() {
    this.relic = new THREE.Group(); this.relic.rotation.set(0.58, -0.30, -0.34); this.scene.add(this.relic);
    this.metal = new THREE.MeshStandardMaterial({ color: PALETTES[0].metal, metalness: 0.92, roughness: 0.32, envMapIntensity: 0.85 });
    this.darkMetal = new THREE.MeshStandardMaterial({ color: '#253638', metalness: 0.88, roughness: 0.48 });
    this.inlay = new THREE.MeshBasicMaterial({ color: '#d9b780', transparent: true, opacity: 0.58 });
    this.ringGroups = [];
    const radii = [7.65, 8.03];
    radii.forEach((radius, layer) => {
      const group = new THREE.Group(); this.relic.add(group); this.ringGroups.push(group);
      const segments = layer ? 12 : 15;
      for (let i = 0; i < segments; i++) {
        if ((i === 2 || i === 3 || i === 10) && layer === 0) continue;
        if ((i === 4 || i === 9) && layer === 1) continue;
        const start = i / segments * TAU + (layer ? 0.15 : 0), length = TAU / segments * (0.68 + this.random() * 0.24);
        const shape = new THREE.Shape();
        const thickness = layer ? 0.07 : 0.19;
        shape.absarc(0, 0, radius + thickness, start, start + length, false);
        shape.absarc(0, 0, radius, start + length, start, true); shape.closePath();
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: layer ? 0.045 : 0.1, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.014, bevelSegments: 1, steps: 1, curveSegments: 48 });
        const arc = new THREE.Mesh(geometry, this.metal); arc.position.z = (this.random() - 0.5) * (layer ? 0.18 : 0.34); group.add(arc);
        const line = new THREE.Mesh(new THREE.TorusGeometry(radius + thickness * 0.5, 0.008, 4, 72, length), this.inlay);
        line.rotation.z = start; line.position.z = 0.135 + arc.position.z; group.add(line);
      }
    });
    const tickCount = 180;
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.metal, tickCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tickCount; i++) {
      const a = i / tickCount * TAU; const major = i % 5 === 0;
      const r = 7.42;
      dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.07);
      dummy.rotation.set(0, 0, a); dummy.scale.set(major ? 0.23 : 0.08, major ? 0.023 : 0.014, 0.023);
      dummy.updateMatrix(); ticks.setMatrixAt(i, dummy.matrix);
    }
    this.relic.add(ticks);
    // Sparse architectural struts are part of the relic, not a solid enclosing sphere.
    this.meridian = new THREE.Group(); this.meridian.rotation.set(-0.46, 0.92, 0.25); this.scene.add(this.meridian);
    [0.1, 2.2, 4.0].forEach((start, i) => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(8.7, 0.032, 6, 100, 1.5), this.darkMetal);
      arc.rotation.z = start; this.meridian.add(arc);
      const accent = new THREE.Mesh(new THREE.TorusGeometry(8.72, 0.007, 4, 80, 1.05), this.inlay);
      accent.rotation.z = start + 0.2; this.meridian.add(accent);
      const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), this.metal);
      pin.position.set(Math.cos(start) * 8.7, Math.sin(start) * 8.7, 0); this.meridian.add(pin);
    });
    this.addNumerals();
  }

  addNumerals() {
    const labels = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    labels.forEach((label, i) => {
      const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 64;
      const ctx = canvas.getContext('2d'); ctx.font = '30px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#c4a982'; ctx.fillText(label, 64, 33);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
      const a = Math.PI / 2 - i / 12 * TAU;
      mesh.position.set(Math.cos(a) * 7.06, Math.sin(a) * 7.06, 0.15);
      mesh.rotation.z = a - Math.PI / 2; this.relic.add(mesh);
    });
  }

  buildDust() {
    const count = 42000, orbit = new Float32Array(count * 4), size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const dense = i < 32000;
      const r = dense ? 2.45 + Math.pow(this.random(), 1.6) * 6.6 : 7 + this.random() * 10;
      const angle = this.random() * TAU;
      const height = (this.random() - 0.5) * (dense ? 0.13 + (r - 2.4) * 0.032 : 2.7);
      orbit.set([r, angle, height, (dense ? 0.19 : 0.08) / Math.pow(r * 0.25, 1.5)], i * 4);
      size[i] = (0.12 + this.random() * 0.36) * (dense ? 1 : 0.8);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4)); geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.dust = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms: this.uniforms,
      vertexShader: shaders.dustVertex, fragmentShader: shaders.dustFragment, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false; this.accretion.add(this.dust);
  }

  buildDebris() {
    this.debrisGroup = new THREE.Group(); this.scene.add(this.debrisGroup);
    this.debrisData = []; this.debrisCount = 160;
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    this.debris = new THREE.InstancedMesh(geometry, this.darkMetal, this.debrisCount);
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const random = this.random;
    for (let i = 0; i < this.debrisCount; i++) {
      const a = random() * TAU, r = 8.5 + Math.pow(random(), 1.8) * 8;
      this.debrisData.push({ angle: a, radius: r, height: (random() - 0.5) * 5, scale: 0.045 + Math.pow(random(), 3) * 0.38, rotation: new THREE.Vector3(random() * TAU, random() * TAU, random() * TAU), speed: (0.003 + random() * 0.009) * (i % 2 ? 1 : -1) });
    }
    this.debrisGroup.add(this.debris); this.dummy = new THREE.Object3D(); this.updateDebris();
    const distant = new THREE.Group(); this.scene.add(distant);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + 0.6, r = 10.5 + random() * 4;
      const mesh = new THREE.Mesh(new THREE.TetrahedronGeometry(0.22 + random() * 0.26), this.metal);
      mesh.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.55, (random() - 0.5) * 5);
      mesh.scale.set(1, 3.5, 0.45); mesh.rotation.set(random(), random(), a);
      distant.add(mesh);
    }
  }

  updateDebris() {
    const d = this.dummy;
    this.debrisData.forEach((data, i) => {
      const a = data.angle + this.time * data.speed;
      const r = data.radius + this.energy * 0.4;
      d.position.set(Math.cos(a) * r, data.height + Math.sin(a * 2) * 0.6, Math.sin(a) * r * 0.8);
      d.rotation.set(data.rotation.x + this.time * 0.025, data.rotation.y + this.time * data.speed, data.rotation.z);
      d.scale.set(data.scale, data.scale * 0.65, data.scale * 2.6); d.updateMatrix();
      this.debris.setMatrixAt(i, d.matrix);
    });
    this.debris.instanceMatrix.needsUpdate = true;
  }

  setEpoch(index) {
    this.epoch = index;
    this.targetColor.set(PALETTES[index].color); this.targetHot.set(PALETTES[index].hot);
    this.metal.color.set(PALETTES[index].metal); this.rimLight.color.set(PALETTES[index].rim);
    this.callbacks.onEpoch?.(index, PALETTES[index].accent);
  }

  pulse() {
    if (this.warp || this.pulses.length >= 5) return false;
    this.energy = 1.1;
    const material = new THREE.MeshBasicMaterial({ color: this.color.clone().multiplyScalar(1.6), transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(2.45, 2.475, 192), material);
    mesh.rotation.copy(this.disk.rotation); this.accretion.add(mesh);
    this.pulses.push({ mesh, age: 0 }); this.callbacks.onPulse?.(); return true;
  }

  journey() {
    if (this.warp) return false;
    this.pulse();
    this.warp = { elapsed: 0, start: this.camera.position.clone(), changed: false };
    this.controls.enabled = false; this.callbacks.onJourney?.(true); return true;
  }

  updateJourney(dt) {
    const w = this.warp; if (!w) return;
    w.elapsed += dt;
    const t = Math.min(w.elapsed / 6.6, 1);
    const intensity = Math.pow(Math.sin(t * Math.PI), 4);
    this.camera.position.copy(w.start).multiplyScalar(1 - intensity * 0.69);
    this.camera.lookAt(0, 0, 0);
    this.energy = intensity * 2.8;
    this.finish.uniforms.uWarp.value = intensity;
    this.bloom.strength = 0.58 + intensity * 1.6;
    if (t > 0.51 && !w.changed) { this.setEpoch((this.epoch + 1) % 3); w.changed = true; }
    if (t >= 1) {
      this.camera.position.copy(w.start); this.warp = null; this.controls.enabled = true;
      this.finish.uniforms.uWarp.value = 0; this.bloom.strength = 0.58;
      this.callbacks.onJourney?.(false);
    }
  }

  pick(clientX, clientY) {
    if (this.warp) return false;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.raycaster.intersectObject(this.core).length) return this.pulse();
    return false;
  }

  resetView(smooth = true) {
    if (this.warp) return;
    const distance = this.mobile ? 49 : 23.8;
    const target = new THREE.Vector3(0, this.mobile ? 16 : 7.6, distance);
    this.controls.target.set(0, 0, 0);
    if (smooth) this.resetTarget = target;
    else { this.camera.position.copy(target); this.camera.lookAt(0, 0, 0); this.controls.update(); }
  }

  setQuality(low) {
    this.lowQuality = low;
    this.dust.geometry.setDrawRange(0, low ? 20000 : 42000);
    this.resize();
  }

  resize() {
    const width = window.innerWidth, height = window.innerHeight;
    const previousMobile = this.mobile;
    this.mobile = width <= 760;
    this.controls.maxDistance = this.mobile ? 72 : 46;
    const dpr = Math.min(window.devicePixelRatio || 1, this.lowQuality ? 1 : this.mobile ? 1.3 : 1.6);
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr); this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, this.mobile || this.immersed ? 0 : -width * 0.12, this.mobile && !this.immersed ? -height * 0.01 : 0, width, height);
    this.camera.updateProjectionMatrix();
    this.uniforms.uPixelRatio.value = dpr; this.finish.uniforms.uMobile.value = this.mobile || this.immersed ? 1 : 0;
    if (previousMobile !== undefined && previousMobile !== this.mobile) this.resetView(false);
  }

  animate(now) {
    const rawDt = (now - this.lastFrame) / 1000;
    const dt = Math.min(rawDt, 0.05); this.lastFrame = now;
    if (this.hidden) return;
    this.elapsed += dt; this.time += dt * this.flow;
    this.uniforms.uTime.value = this.time; this.finish.uniforms.uTime.value = this.elapsed;
    const blend = 1 - Math.exp(-dt * 2.2);
    this.color.lerp(this.targetColor, blend); this.hot.lerp(this.targetHot, blend);
    this.coreLight.color.copy(this.color);
    this.energy *= Math.exp(-dt * 1.1); this.uniforms.uEnergy.value = this.energy;
    this.relic.rotation.z = -0.34 + this.time * 0.009;
    this.ringGroups[1].rotation.z = -this.time * 0.013;
    this.meridian.rotation.y = 0.92 + this.time * 0.018;
    this.stars.rotation.y = this.time * 0.0006;
    if (this.tick % 2 === 0) this.updateDebris();
    this.pulses = this.pulses.filter(pulse => {
      pulse.age += dt;
      const scale = 1 + pulse.age * 4;
      pulse.mesh.scale.setScalar(scale); pulse.mesh.material.opacity = Math.max(0, 0.8 * (1 - pulse.age / 3.4));
      if (pulse.age < 3.4) return true;
      pulse.mesh.removeFromParent(); pulse.mesh.geometry.dispose(); pulse.mesh.material.dispose(); return false;
    });
    if (this.resetTarget && !this.warp) {
      this.camera.position.lerp(this.resetTarget, 1 - Math.exp(-dt * 4));
      if (this.camera.position.distanceTo(this.resetTarget) < 0.015) this.resetTarget = null;
    }
    if (!this.warp) {
      this.controls.autoRotateSpeed = 0.12 * this.flow;
      this.controls.update(dt);
    }
    this.updateJourney(dt);
    this.halo.quaternion.copy(this.camera.quaternion);
    this.composer.render(); this.tick++;
    if (this.tick === 3) this.callbacks.onReady?.();
    if (rawDt > 0) this.fpsSamples.push(rawDt);
    if (this.fpsSamples.length >= 90) {
      this.fps = Math.round(this.fpsSamples.length / this.fpsSamples.reduce((a, b) => a + b, 0));
      this.fpsSamples.length = 0;
      this.callbacks.onStats?.({ fps: this.fps, frame: this.tick, time: this.time.toFixed(3), flow: this.flow, epoch: this.epoch, camera: this.camera.position.toArray().map(n => n.toFixed(3)).join(','), particles: this.lowQuality ? 20000 : 42000, journey: Boolean(this.warp), pulses: this.pulses.length });
    }
  }

  dispose() {
    this.renderer.setAnimationLoop(null); window.removeEventListener('resize', this.resize); this.controls.dispose();
    const geometries = new Set(), materials = new Set(), textures = new Set();
    this.scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => materials.add(m));
    });
    materials.forEach(material => { for (const value of Object.values(material)) if (value?.isTexture) textures.add(value); material.dispose(); });
    geometries.forEach(geometry => geometry.dispose()); textures.forEach(texture => texture.dispose());
    this.environment.dispose(); this.composer.passes.forEach(pass => pass.dispose?.()); this.composer.dispose(); this.renderer.dispose();
  }
}
