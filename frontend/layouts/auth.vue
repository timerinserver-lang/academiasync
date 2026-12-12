<template>
  <div class="auth-stage-wrap">
    <!-- Animated Cosmic Background Layer -->
    <div class="auth-bg-stage" aria-hidden="true">
      <div class="nebula-orb orb-teal" />
      <div class="nebula-orb orb-violet" />
      <div class="nebula-orb orb-blue" />

      <!-- Large Slow-Rotating Orbital Ring + Orbiting Satellites -->
      <div class="orbit-ring orbit-main">
        <span class="orbit-node node-a" />
        <span class="orbit-node node-b" />
      </div>
      <div class="orbit-ring orbit-outer" />

      <!-- Twinkling Gold & Cyan Sparkle Stars -->
      <svg class="sparkle s1" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1 14.8 9.2 23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z" />
      </svg>
      <svg class="sparkle s2" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1 14.8 9.2 23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z" />
      </svg>
      <svg class="sparkle s3" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1 14.8 9.2 23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z" />
      </svg>
      <svg class="sparkle s4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1 14.8 9.2 23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z" />
      </svg>
      <svg class="sparkle s5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1 14.8 9.2 23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z" />
      </svg>
      <svg class="sparkle s6" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1 14.8 9.2 23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z" />
      </svg>
      <span class="star-dot d1" />
      <span class="star-dot d2" />
      <span class="star-dot d3" />
      <span class="star-dot d4" />
      <span class="star-dot d5" />

      <!-- Floating Left Visuals -->
      <div class="float-asset asset-cap">
        <img src="/auth-cap.jpg" alt="" class="masked-3d" />
      </div>

      <div class="float-glass glass-chart">
        <svg viewBox="0 0 116 92" class="chart-svg">
          <defs>
            <linearGradient id="barGrad1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#38bdf8" />
              <stop offset="100%" stop-color="#6366f1" />
            </linearGradient>
            <linearGradient id="barGrad2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#a78bfa" />
              <stop offset="100%" stop-color="#4f46e5" />
            </linearGradient>
            <linearGradient id="trendGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#38bdf8" />
              <stop offset="100%" stop-color="#2dd4bf" />
            </linearGradient>
          </defs>
          <path
            d="M16 44 L44 31 L66 36 L98 15"
            fill="none"
            stroke="url(#trendGrad)"
            stroke-width="3.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M89 14 L99 14 L98 24"
            fill="none"
            stroke="#2dd4bf"
            stroke-width="3.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <rect x="16" y="55" width="13" height="23" rx="4" fill="url(#barGrad2)" class="anim-bar b1" />
          <rect x="38" y="46" width="13" height="32" rx="4" fill="url(#barGrad1)" class="anim-bar b2" />
          <rect x="60" y="51" width="13" height="27" rx="4" fill="url(#barGrad2)" class="anim-bar b3" />
          <rect x="82" y="34" width="13" height="44" rx="4" fill="url(#barGrad1)" class="anim-bar b4" />
        </svg>
      </div>

      <div class="float-glass glass-dash">
        <div class="gd-sidebar">
          <span class="gd-sb-dot active" />
          <span class="gd-sb-dot" />
          <span class="gd-sb-dot" />
          <span class="gd-sb-dot" />
        </div>
        <div class="gd-main">
          <div class="gd-title">Dashboard</div>
          <div class="gd-tiles">
            <div class="gd-tile">
              <span class="gd-avatar av-teal" />
              <div class="gd-lines">
                <span class="gd-line w75" />
                <span class="gd-line w50" />
              </div>
            </div>
            <div class="gd-tile">
              <span class="gd-avatar av-amber" />
              <div class="gd-lines">
                <span class="gd-line w75" />
                <span class="gd-line w40" />
              </div>
            </div>
          </div>
          <div class="gd-sub">Student Progress</div>
          <div class="gd-track"><span class="gd-fill fill-violet" /></div>
          <div class="gd-track"><span class="gd-fill fill-teal" /></div>
        </div>
      </div>

      <!-- Floating Right Visuals -->
      <div class="float-asset asset-book">
        <img src="/auth-book.jpg" alt="" class="masked-3d" />
      </div>

      <div class="float-asset asset-globe">
        <img src="/auth-globe.jpg" alt="" class="masked-3d" />
      </div>

      <svg class="constellation" viewBox="0 0 180 120" fill="none">
        <g stroke="rgba(165, 180, 252, 0.28)" stroke-width="1.2">
          <line x1="26" y1="30" x2="62" y2="54" />
          <line x1="62" y1="54" x2="108" y2="26" />
          <line x1="108" y1="26" x2="148" y2="56" />
          <line x1="62" y1="54" x2="96" y2="90" />
          <line x1="96" y1="90" x2="148" y2="56" />
          <line x1="26" y1="30" x2="48" y2="86" />
        </g>
        <circle cx="26" cy="30" r="3" fill="#93c5fd" class="c-node cn1" />
        <circle cx="62" cy="54" r="3.5" fill="#c4b5fd" class="c-node cn2" />
        <circle cx="108" cy="26" r="4" fill="#a5b4fc" class="c-node cn3" />
        <circle cx="148" cy="56" r="3" fill="#67e8f9" class="c-node cn4" />
        <circle cx="96" cy="90" r="3" fill="#93c5fd" class="c-node cn1" />
        <circle cx="48" cy="86" r="2.5" fill="#c4b5fd" class="c-node cn2" />
      </svg>
    </div>

    <!-- Centered Foreground Content -->
    <div class="auth-foreground">
      <header class="auth-header">
        <div class="auth-brand">
          <div class="brand-logo-badge">
            <img src="/logo.svg" alt="AcademiaSync" class="brand-logo-img" width="32" height="32" />
          </div>
          <div>
            <div class="brand-name">AcademiaSync</div>
            <p class="brand-tagline">Outcomes-Based Education Portal</p>
          </div>
        </div>

        <h1 class="hero-headline">Elevate Your Learning Journey</h1>
        <p class="hero-sub">
          Track courses, assess rubrics, and master outcomes effortlessly.
        </p>
      </header>

      <main class="auth-main">
        <div class="auth-card animate-in">
          <slot />
        </div>
      </main>

      <footer class="auth-footer">
        Outcomes-Based Education Portal · Compliant with RA 10173
      </footer>
    </div>
  </div>
</template>

<style scoped>
.auth-stage-wrap {
  min-height: 100vh;
  position: relative;
  overflow-x: hidden;
  background: linear-gradient(135deg, #0b102b 0%, #151442 46%, #241d67 82%, #1d2268 100%);
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 1.5rem 1rem;
}

.auth-bg-stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 0;
}

.nebula-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.48;
  will-change: transform, opacity;
}
.orb-teal {
  width: 520px;
  height: 520px;
  top: -110px;
  left: -90px;
  background: radial-gradient(circle, rgba(20, 184, 166, 0.6) 0%, rgba(56, 189, 248, 0.2) 55%, transparent 72%);
  animation: nebulaDriftA 18s ease-in-out infinite alternate;
}
.orb-violet {
  width: 560px;
  height: 560px;
  bottom: -140px;
  right: -100px;
  background: radial-gradient(circle, rgba(139, 92, 246, 0.65) 0%, rgba(99, 102, 241, 0.25) 55%, transparent 72%);
  animation: nebulaDriftB 21s ease-in-out infinite alternate;
}
.orb-blue {
  width: 420px;
  height: 420px;
  top: 32%;
  right: 12%;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.36) 0%, transparent 70%);
  animation: nebulaDriftA 25s ease-in-out infinite alternate-reverse;
}

.orbit-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  border-radius: 50%;
  border: 1px solid rgba(196, 181, 253, 0.16);
  transform: translate(-50%, -50%);
}
.orbit-main {
  width: min(86vw, 980px);
  height: min(86vw, 980px);
  box-shadow: inset 0 0 60px rgba(99, 102, 241, 0.08);
  animation: orbitSpin 72s linear infinite;
}
.orbit-outer {
  width: min(108vw, 1280px);
  height: min(108vw, 1280px);
  border-color: rgba(56, 189, 248, 0.08);
  border-style: dashed;
  animation: orbitSpin 110s linear infinite reverse;
}
.orbit-node {
  position: absolute;
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.node-a {
  top: 12%;
  left: 16%;
  background: #67e8f9;
  box-shadow: 0 0 14px #67e8f9;
}
.node-b {
  bottom: 16%;
  right: 13%;
  background: #c4b5fd;
  box-shadow: 0 0 14px #c4b5fd;
}

.sparkle {
  position: absolute;
  color: #fbbf24;
  filter: drop-shadow(0 0 8px rgba(251, 191, 36, 0.65));
  animation: twinkle 4.2s ease-in-out infinite;
}
.s1 { width: 16px; height: 16px; top: 18%; left: 26%; color: #67e8f9; filter: drop-shadow(0 0 8px rgba(103, 232, 249, 0.65)); animation-delay: 0.4s; }
.s2 { width: 22px; height: 22px; top: 13%; right: 17%; animation-delay: 1.1s; }
.s3 { width: 24px; height: 24px; top: 37%; right: 20%; animation-delay: 2.3s; }
.s4 { width: 16px; height: 16px; bottom: 26%; left: 27%; color: #a78bfa; filter: drop-shadow(0 0 8px rgba(167, 139, 250, 0.65)); animation-delay: 1.7s; }
.s5 { width: 18px; height: 18px; bottom: 32%; right: 12%; color: #67e8f9; filter: drop-shadow(0 0 8px rgba(103, 232, 249, 0.65)); animation-delay: 2.9s; }
.s6 { width: 13px; height: 13px; top: 32%; left: 10%; animation-delay: 0.8s; }

.star-dot {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: rgba(224, 231, 255, 0.7);
  box-shadow: 0 0 8px rgba(165, 180, 252, 0.7);
  animation: twinkle 3.6s ease-in-out infinite;
}
.d1 { top: 22%; left: 32%; animation-delay: 0.3s; }
.d2 { top: 48%; left: 6%; animation-delay: 1.5s; }
.d3 { top: 24%; right: 28%; animation-delay: 2.1s; }
.d4 { bottom: 20%; right: 31%; animation-delay: 0.9s; }
.d5 { bottom: 14%; left: 31%; animation-delay: 2.7s; }

/* Floating Assets & Glass Cards (visible on desktop/tablet flanks) */
.float-asset,
.float-glass,
.constellation {
  position: absolute;
  display: none;
}

@media (min-width: 1024px) {
  .float-asset,
  .float-glass,
  .constellation {
    display: block;
  }
}

.masked-3d {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  mix-blend-mode: lighten;
  -webkit-mask-image: radial-gradient(circle, #000 45%, rgba(0, 0, 0, 0.55) 60%, transparent 74%);
  mask-image: radial-gradient(circle, #000 45%, rgba(0, 0, 0, 0.55) 60%, transparent 74%);
}

.asset-cap {
  width: clamp(160px, 15vw, 220px);
  height: clamp(160px, 15vw, 220px);
  top: 7%;
  left: max(2%, calc(50% - 560px));
  animation: floatTiltA 7.5s ease-in-out infinite;
}

.glass-chart {
  width: 126px;
  padding: 12px 10px 10px;
  top: 40%;
  left: max(2%, calc(50% - 590px));
  border-radius: 18px;
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.04));
  border: 1px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(12px);
  box-shadow: 0 20px 40px rgba(8, 7, 32, 0.45);
  animation: floatB 8.2s ease-in-out infinite;
}
.chart-svg {
  width: 100%;
  display: block;
}
.anim-bar {
  transform-box: fill-box;
  transform-origin: bottom;
  animation: barPulse 4.5s ease-in-out infinite;
}
.b2 { animation-delay: 0.4s; }
.b3 { animation-delay: 0.8s; }
.b4 { animation-delay: 1.2s; }

.glass-dash {
  width: 196px;
  padding: 11px;
  bottom: 7%;
  left: max(2%, calc(50% - 535px));
  border-radius: 16px;
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.04));
  border: 1px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(12px);
  box-shadow: 0 22px 44px rgba(8, 7, 32, 0.48);
  display: none;
  gap: 9px;
  animation: floatA 9s ease-in-out infinite;
}
@media (min-width: 1024px) {
  .glass-dash {
    display: flex;
  }
}
.gd-sidebar {
  width: 18px;
  padding: 4px 0;
  border-right: 1px solid rgba(255, 255, 255, 0.12);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.gd-sb-dot {
  width: 7px;
  height: 7px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.28);
}
.gd-sb-dot.active {
  background: #a78bfa;
}
.gd-main {
  flex: 1;
  min-width: 0;
}
.gd-title {
  font-size: 9px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.9);
  margin-bottom: 6px;
}
.gd-tiles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-bottom: 8px;
}
.gd-tile {
  background: rgba(255, 255, 255, 0.12);
  border-radius: 7px;
  padding: 5px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.gd-avatar {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex-shrink: 0;
}
.av-teal { background: #38bdf8; }
.av-amber { background: #fbbf24; }
.gd-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.gd-line {
  height: 2.5px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.55);
}
.gd-line.w75 { width: 85%; }
.gd-line.w50 { width: 55%; opacity: 0.65; }
.gd-line.w40 { width: 45%; opacity: 0.65; }
.gd-sub {
  font-size: 7.5px;
  font-weight: 600;
  color: rgba(224, 231, 255, 0.8);
  margin-bottom: 4px;
}
.gd-track {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
  margin-bottom: 4px;
}
.gd-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
}
.fill-violet {
  width: 78%;
  background: linear-gradient(90deg, #6366f1, #a78bfa);
}
.fill-teal {
  width: 62%;
  background: linear-gradient(90deg, #0ea5e9, #2dd4bf);
}

.asset-book {
  width: clamp(165px, 16vw, 230px);
  height: clamp(165px, 16vw, 230px);
  top: 7%;
  right: max(2%, calc(50% - 565px));
  animation: floatTiltB 8s ease-in-out infinite;
}

.asset-globe {
  width: clamp(175px, 17vw, 240px);
  height: clamp(175px, 17vw, 240px);
  top: 39%;
  right: max(2%, calc(50% - 600px));
  animation: floatTiltA 9.2s ease-in-out infinite reverse;
}

.constellation {
  width: 190px;
  height: 120px;
  bottom: 7%;
  right: max(2%, calc(50% - 540px));
  animation: floatB 10s ease-in-out infinite;
}
.c-node {
  animation: twinkle 3.8s ease-in-out infinite;
}
.cn2 { animation-delay: 0.8s; }
.cn3 { animation-delay: 1.5s; }
.cn4 { animation-delay: 2.2s; }

/* Foreground Auth Stack */
.auth-foreground {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.auth-header {
  margin-bottom: 1.15rem;
  color: #ffffff;
}

.auth-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  text-align: left;
  margin-bottom: 0.75rem;
}

.brand-logo-badge {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, #7c3aed 0%, #4f46e5 55%, #06b6d4 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 22px rgba(56, 189, 248, 0.3);
}

.brand-logo-img {
  border-radius: 7px;
  display: block;
}

.brand-name {
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 800;
  color: #ffffff;
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.brand-tagline {
  font-size: 0.76rem;
  color: rgba(226, 232, 240, 0.85);
}

.hero-headline {
  font-family: var(--font-display);
  font-size: clamp(1.45rem, 2.8vw, 2.05rem);
  font-weight: 800;
  color: #ffffff;
  line-height: 1.15;
  letter-spacing: -0.025em;
  text-shadow: 0 4px 18px rgba(8, 7, 32, 0.55);
}

.hero-sub {
  margin-top: 0.35rem;
  font-size: 0.9rem;
  color: rgba(226, 232, 240, 0.84);
}

.auth-main {
  width: 100%;
  display: flex;
  justify-content: center;
}

.auth-card {
  width: 100%;
  max-width: 444px;
  text-align: left;
  background: var(--bg-surface);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 20px;
  padding: 1.75rem 1.85rem;
  box-shadow: 0 28px 60px rgba(7, 6, 28, 0.55), 0 0 0 1px rgba(165, 180, 252, 0.14);
}

.auth-footer {
  margin-top: 1.05rem;
  font-size: 0.78rem;
  color: rgba(226, 232, 240, 0.76);
}

/* Smooth Cosmic Animations */
@keyframes nebulaDriftA {
  0% { transform: translate(0, 0) scale(1); opacity: 0.44; }
  100% { transform: translate(42px, 28px) scale(1.1); opacity: 0.6; }
}
@keyframes nebulaDriftB {
  0% { transform: translate(0, 0) scale(1); opacity: 0.46; }
  100% { transform: translate(-38px, -28px) scale(1.08); opacity: 0.64; }
}
@keyframes orbitSpin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@keyframes floatA {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-13px); }
}
@keyframes floatB {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-10px); }
}
@keyframes floatTiltA {
  0%, 100% { transform: translateY(0px) rotate(-2deg); }
  50% { transform: translateY(-14px) rotate(2.5deg); }
}
@keyframes floatTiltB {
  0%, 100% { transform: translateY(0px) rotate(2deg); }
  50% { transform: translateY(-12px) rotate(-2.5deg); }
}
@keyframes twinkle {
  0%, 100% { opacity: 0.35; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.18); }
}
@keyframes barPulse {
  0%, 100% { transform: scaleY(0.92); }
  50% { transform: scaleY(1.06); }
}

@media (prefers-reduced-motion: reduce) {
  .nebula-orb,
  .orbit-ring,
  .sparkle,
  .star-dot,
  .float-asset,
  .float-glass,
  .constellation,
  .c-node,
  .anim-bar {
    animation: none !important;
  }
}
</style>
