(function (root) {
  'use strict';

  const Defender = (root.Defender = root.Defender || {});
  const C = Defender.CONSTANTS || (typeof require === 'function' ? require('./constants') : {});
  const M = Defender.Math || (typeof require === 'function' ? require('./math') : {});

  const WORLD_WIDTH = C.WORLD_WIDTH || 4800;
  const MAX_PARTICLES = 420;

  function createParticleSystem() {
    const particles = [];
    const shockwaves = [];
    const floatingTexts = [];

    function spawnBurst(x, y, count, colors, speedMin, speedMax, lifeMin, lifeMax, size) {
      for (let i = 0; i < count; i++) {
        if (particles.length >= MAX_PARTICLES) {
          particles.shift();
        }
        const angle = Math.random() * Math.PI * 2;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const life = lifeMin + Math.random() * (lifeMax - lifeMin);
        particles.push({
          x: M.wrapX(x, WORLD_WIDTH),
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          maxLife: life,
          color: colors[i % colors.length],
          size: size || (Math.random() > 0.5 ? 3 : 2),
        });
      }
    }

    function spawnThrustSpark(x, y, dirX) {
      if (particles.length >= MAX_PARTICLES) return;
      particles.push({
        x: M.wrapX(x, WORLD_WIDTH),
        y: y + (Math.random() - 0.5) * 6,
        vx: -dirX * (160 + Math.random() * 140),
        vy: (Math.random() - 0.5) * 60,
        life: 0.14 + Math.random() * 0.12,
        maxLife: 0.26,
        color: Math.random() > 0.45 ? '#ffe600' : '#ff6a00',
        size: 3,
      });
    }

    function spawnShockwave(x, y, maxRadius, color, duration, lineWidth) {
      shockwaves.push({
        x: M.wrapX(x, WORLD_WIDTH),
        y,
        radius: 6,
        maxRadius,
        color,
        life: duration,
        maxLife: duration,
        lineWidth: lineWidth || 3,
      });
    }

    function spawnFloatingText(x, y, text, color, duration) {
      floatingTexts.push({
        x: M.wrapX(x, WORLD_WIDTH),
        y,
        text,
        color: color || '#ffe600',
        life: duration || 1.1,
        maxLife: duration || 1.1,
      });
    }

    function update(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x = M.wrapX(p.x + p.vx * dt, WORLD_WIDTH);
        p.y += p.vy * dt;
        p.vx *= 0.98;
        p.vy *= 0.98;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const s = shockwaves[i];
        s.life -= dt;
        const progress = 1 - Math.max(0, s.life) / s.maxLife;
        s.radius = 8 + (s.maxRadius - 8) * progress;
        if (s.life <= 0) shockwaves.splice(i, 1);
      }

      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const f = floatingTexts[i];
        f.y -= 28 * dt;
        f.life -= dt;
        if (f.life <= 0) floatingTexts.splice(i, 1);
      }
    }

    function clear() {
      particles.length = 0;
      shockwaves.length = 0;
      floatingTexts.length = 0;
    }

    return {
      particles,
      shockwaves,
      floatingTexts,
      spawnBurst,
      spawnThrustSpark,
      spawnShockwave,
      spawnFloatingText,
      update,
      clear,
    };
  }

  Defender.Particles = {
    createParticleSystem,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Defender.Particles;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
