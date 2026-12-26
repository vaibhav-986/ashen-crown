/* Lightweight cinematic pass: colour separation, restrained bloom,
   drifting ground mist, memory crystals and a world-space lock reticle.
   One extra full-screen pass; no CDN, textures or postprocessing dependency. */
(function (AC) {
  'use strict';
  const presets = {
    low: { pixelRatio: 1, shadow: 0, bloom: 0, mist: false },
    balanced: { pixelRatio: 1.35, shadow: 2048, bloom: 0.14, mist: true },
    high: { pixelRatio: 1.8, shadow: 4096, bloom: 0.24, mist: true },
  };
  const Graphics = {
    init(renderer, scene, camera, sun) {
      this.renderer = renderer; this.scene = scene; this.camera = camera; this.sun = sun;
      const T = window.THREE;
      this.T = T;
      this.target = new T.WebGLRenderTarget(1, 1, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: true });
      this.target.texture.encoding = T.sRGBEncoding;
      // The procedural scene is draw-call heavy. Keep the post target
      // single-sampled; supersampling via the quality pixel ratio avoids
      // multiplying its cost on software WebGL implementations.
      this.target.samples = 0;
      this.postScene = new T.Scene(); this.postCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.postMaterial = new T.ShaderMaterial({
        depthTest: false, depthWrite: false, toneMapped: false,
        uniforms: { image: { value: this.target.texture }, texel: { value: new T.Vector2(1, 1) }, bloom: { value: 0.14 }, warmth: { value: 0 }, hurt: { value: 0 } },
        vertexShader: 'varying vec2 uv0; void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: `uniform sampler2D image; uniform vec2 texel; uniform float bloom; uniform float warmth; uniform float hurt; varying vec2 uv0;
          vec3 bright(vec2 uv){ vec3 c=texture2D(image,clamp(uv,vec2(0.001),vec2(0.999))).rgb; return c*max(0.,max(c.r,max(c.g,c.b))-.78); }
          void main(){
            vec3 c=texture2D(image,uv0).rgb;
            vec2 d=texel*5.;
            vec3 glow=bright(uv0)*.2;
            glow+=(bright(uv0+vec2(d.x,0.))+bright(uv0-vec2(d.x,0.))+bright(uv0+vec2(0.,d.y))+bright(uv0-vec2(0.,d.y)))*.12;
            glow+=(bright(uv0+d)+bright(uv0-d)+bright(uv0+vec2(d.x,-d.y))+bright(uv0+vec2(-d.x,d.y)))*.08;
            c+=glow*bloom;
            float lum=dot(c,vec3(.2126,.7152,.0722));
            c=mix(vec3(lum),c,1.025);
            c+=vec3(.018,.005,-.015)*warmth*lum;
            c+=vec3(-.008,.005,.014)*(1.-warmth)*(1.-lum)*.35;
            vec2 q=uv0-.5; float edge=smoothstep(.12,.72,dot(q,q)*2.);
            c=mix(c,c*vec3(1.,.65,.65),edge*hurt*.6);
            gl_FragColor=vec4(clamp(c,0.,1.),1.);
          }`,
      });
      this.postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.postMaterial));
      this.mistMaterial = new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false,
        uniforms: { clock: { value: 0 }, opacity: { value: 0.11 }, tint: { value: new T.Color('#9b96b2') } },
        vertexShader: 'varying vec2 uv0; void main(){uv0=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform float clock; uniform float opacity; uniform vec3 tint; varying vec2 uv0;
          void main(){ vec2 p=uv0-.5; float edge=pow(max(0.,1.-dot(p*2.,p*2.)),2.);
          float wisps=.55+.2*sin(uv0.x*23.+sin(uv0.y*12.)+clock*.19)+.18*sin(uv0.y*29.-clock*.12);
          gl_FragColor=vec4(tint,edge*wisps*opacity); }`,
      });
      this.mist = new T.Group();
      const geometry = new T.PlaneGeometry(480, 290);
      for (let i = 0; i < 12; i++) {
        const mesh = new T.Mesh(geometry, this.mistMaterial);
        mesh.rotation.x = -Math.PI / 2; mesh.userData.index = i;
        this.mist.add(mesh);
      }
      scene.add(this.mist);
      this.memories = new T.Group(); scene.add(this.memories);
      this.memoryMat = new T.MeshStandardMaterial({ color: '#ffe4a2', emissive: '#d2a04d', emissiveIntensity: 1.5, roughness: 0.23, metalness: 0.35 });
      this.memoryGeometry = new T.OctahedronGeometry(7);
      this.lockRing = new T.Mesh(new T.RingGeometry(3.5, 4.1, 32), new T.MeshBasicMaterial({ color: '#ffe4a2', transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
      this.lockRing.renderOrder = 100; this.lockRing.visible = false; scene.add(this.lockRing);
      this.applyQuality();
    },
    preset() { return presets[AC.Options.values.quality] || presets.balanced; },
    applyQuality() {
      if (!this.renderer) return;
      this.dirty = true;
      const q = this.preset(), r = this.renderer;
      r.shadowMap.enabled = q.shadow > 0;
      if (q.shadow && this.sun.shadow.mapSize.x !== q.shadow) {
        this.sun.shadow.mapSize.set(q.shadow, q.shadow);
        if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
      }
      this.sun.castShadow = q.shadow > 0;
      r.shadowMap.needsUpdate = true;
      // Shadow enablement changes shader variants in Three r128.
      this.scene.traverse(o => {
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; });
      });
      this.postMaterial.uniforms.bloom.value = q.bloom;
      this.mist.visible = q.mist;
      if (AC.Render && AC.Render.resize) AC.Render.resize();
      this.resize();
    },
    pixelRatio() { return Math.min(window.devicePixelRatio || 1, this.preset().pixelRatio); },
    resize() {
      if (!this.renderer) return;
      this.dirty = true;
      const s = this.renderer.getDrawingBufferSize(new this.T.Vector2());
      this.target.setSize(s.x, s.y); this.postMaterial.uniforms.texel.value.set(1 / s.x, 1 / s.y);
    },
    update(game, dt, time) {
      if (!this.renderer) return;
      const p = game.player, weather = AC.Weather;
      if (AC.Chronicle.memories && !this.builtMemories) {
        this.builtMemories = true;
        for (const memory of AC.Chronicle.memories) {
          const crystal = new this.T.Mesh(this.memoryGeometry, this.memoryMat);
          crystal.userData.memory = memory; this.memories.add(crystal);
        }
      }
      for (const crystal of this.memories.children) {
        const m = crystal.userData.memory;
        crystal.visible = !!p && !AC.Chronicle.state.memories.includes(m.id);
        crystal.position.set(m.x, AC.World.terrainHeight(m.x, m.y) + 24 + Math.sin(time * 2 + m.x) * 4, m.y);
        crystal.rotation.y = time * .5; crystal.rotation.z = Math.sin(time) * .15;
      }
      const reduced = AC.Options.values.reducedMotion;
      this.mist.visible = this.preset().mist && !reduced && !!p;
      if (p && this.mist.visible) {
        this.mistMaterial.uniforms.clock.value = time;
        this.mistMaterial.uniforms.opacity.value = .035 + .045 * (1 - weather.daylight()) + weather.rain() * .035;
        const originX = Math.floor(p.x / 240) * 240, originY = Math.floor(p.y / 240) * 240;
        for (const mesh of this.mist.children) {
          const i = mesh.userData.index, x = originX + (i % 4 - 1.5) * 270, y = originY + (Math.floor(i / 4) - 1) * 300;
          mesh.position.set(x, AC.World.terrainHeight(x, y) + 12 + i % 3 * 2, y);
          mesh.rotation.z = i * 1.71;
        }
      }
      this.lockRing.visible = !!game.lockTarget && game.state === 'playing';
      if (this.lockRing.visible) {
        const e = game.lockTarget;
        this.lockRing.position.set(e.x, AC.World.terrainHeight(e.x, e.y) + Math.min(75, e.radius * 1.4 + 8), e.y);
        this.lockRing.quaternion.copy(this.camera.quaternion);
        const distance = this.camera.position.distanceTo(this.lockRing.position);
        this.lockRing.scale.setScalar(Math.max(0.15, distance * .01) * (1 + (reduced ? 0 : Math.sin(time * 3) * .04)));
      }
      this.postMaterial.uniforms.warmth.value = weather.daylight();
      this.postMaterial.uniforms.hurt.value = p && !reduced ? Math.min(1, (p.hurtFlash || 0) * 2) : 0;
    },
    render(scene, camera) {
      const r = this.renderer;
      if (AC.Options.values.quality === 'low') { r.setRenderTarget(null); r.render(scene, camera); return; }
      r.setRenderTarget(this.target); r.render(scene, camera);
      r.setRenderTarget(null); r.render(this.postScene, this.postCamera);
    },
  };
  AC.Graphics = Graphics;
})(window.AC);
