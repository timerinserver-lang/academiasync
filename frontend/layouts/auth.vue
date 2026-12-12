<template>
  <div class="auth-split">
    <!-- Left Cosmic Visual Showcase -->
    <aside class="auth-hero" aria-label="AcademiaSync overview">
      <div class="auth-hero-art" aria-hidden="true" />
      <div class="auth-hero-scrim" aria-hidden="true" />

      <div class="auth-hero-inner">
        <div class="auth-brand">
          <div class="brand-logo-badge">
            <img src="/logo.svg" alt="AcademiaSync" class="brand-logo-img" width="38" height="38" />
          </div>
          <div>
            <div class="brand-name">AcademiaSync</div>
            <p class="brand-tagline">Outcomes-Based Education Portal</p>
          </div>
        </div>

        <div class="hero-copy">
          <h1 class="hero-headline">
            Elevate Your<br />Learning Journey.
          </h1>
          <p class="hero-sub">
            Track courses, assess rubrics, and master outcomes effortlessly.
          </p>
        </div>

        <p class="hero-footer">
          Outcomes-Based Education Portal · Compliant with RA 10173
        </p>
      </div>
    </aside>

    <!-- Right Sign-In / Registration Panel -->
    <main class="auth-panel">
      <div class="auth-card animate-in">
        <slot />
      </div>
    </main>
  </div>
</template>

<style scoped>
.auth-split {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1fr;
  background: var(--bg-canvas);
}

@media (min-width: 960px) {
  .auth-split {
    grid-template-columns: 1fr 1fr;
  }
}

.auth-hero {
  position: relative;
  min-height: 360px;
  background: linear-gradient(155deg, #0d122f 0%, #191645 48%, #26206c 100%);
  color: #ffffff;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

@media (min-width: 960px) {
  .auth-hero {
    min-height: 100vh;
  }
}

.auth-hero-art {
  position: absolute;
  inset: 0;
  background-image: url('/auth-hero-art.jpg');
  background-size: cover;
  background-position: center;
  opacity: 0.92;
  pointer-events: none;
}

.auth-hero-scrim {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 50%, rgba(16, 14, 46, 0.56) 0%, rgba(16, 14, 46, 0.12) 55%, rgba(12, 10, 38, 0.35) 100%);
  pointer-events: none;
}

.auth-hero-inner {
  position: relative;
  z-index: 1;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  text-align: center;
  padding: 2.25rem 2rem;
}

.auth-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;
  text-align: left;
}

.brand-logo-badge {
  width: 46px;
  height: 46px;
  border-radius: 13px;
  background: linear-gradient(135deg, rgba(124, 58, 237, 0.9), rgba(14, 165, 233, 0.85));
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 24px rgba(56, 189, 248, 0.25);
}

.brand-logo-img {
  border-radius: 8px;
  display: block;
}

.brand-name {
  font-family: var(--font-display);
  font-size: 1.35rem;
  font-weight: 800;
  color: #ffffff;
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.brand-tagline {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.82);
}

.hero-copy {
  max-width: 390px;
  margin: 2rem auto;
}

.hero-headline {
  font-family: var(--font-display);
  font-size: clamp(1.9rem, 3.2vw, 2.65rem);
  font-weight: 800;
  color: #ffffff;
  line-height: 1.15;
  letter-spacing: -0.03em;
  text-shadow: 0 4px 20px rgba(10, 8, 35, 0.65);
}

.hero-sub {
  margin-top: 0.85rem;
  font-size: 0.96rem;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.88);
  text-shadow: 0 2px 12px rgba(10, 8, 35, 0.55);
}

.hero-footer {
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.72);
}

.auth-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2.25rem 1.25rem;
  background: #f8fafc;
}

.auth-card {
  width: 100%;
  max-width: 452px;
  background: var(--bg-surface);
  border: 1px solid #e2e8f0;
  border-radius: 20px;
  padding: 2.1rem 1.95rem;
  box-shadow: 0 20px 45px -15px rgba(15, 23, 42, 0.12), 0 4px 14px -4px rgba(15, 23, 42, 0.05);
}

:global([data-theme='dark']) .auth-panel {
  background: #0b1120;
}

:global([data-theme='dark']) .auth-card {
  border-color: #1f2937;
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.48);
}
</style>
