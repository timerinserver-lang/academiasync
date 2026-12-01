<template>
  <div class="auth-shell">
    <div class="auth-backdrop" />
    <main class="auth-main">
      <div class="auth-brand">
        <img src="/logo.svg" alt="AcademiaSync" class="brand-logo-img" width="54" height="54" />
        <div>
          <h1 class="brand-name">AcademiaSync</h1>
          <p class="brand-tagline">Courses, Rubrics, Submissions & OBE Course Outcomes</p>
        </div>
      </div>
      <div class="auth-card animate-in">
        <slot />
      </div>
      <p class="auth-footer">
        BSIT – AIEM1 · Outcomes-Based Education Portal · Compliant with RA 10173
      </p>
    </main>
  </div>
</template>

<style scoped>
.auth-shell {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
  position: relative;
  background: linear-gradient(145deg, #17153b 0%, #312e81 50%, #0f766e 100%);
}
.auth-backdrop {
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(circle at 20% 20%, rgba(20, 184, 166, 0.22), transparent 40%),
    radial-gradient(circle at 80% 80%, rgba(99, 102, 241, 0.28), transparent 45%);
  pointer-events: none;
}
.auth-main {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 470px;
}
.auth-brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.85rem;
  margin-bottom: 1.5rem;
  color: #fff;
}
.brand-logo-img {
  width: 54px;
  height: 54px;
  border-radius: 14px;
  display: block;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
}
.brand-name {
  font-size: 1.55rem;
  color: #fff;
  line-height: 1.15;
}
.brand-tagline {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.82);
}
.auth-card {
  background: var(--bg-surface);
  border-radius: var(--radius-xl);
  padding: 2rem 1.75rem;
  box-shadow: 0 24px 48px rgba(15, 23, 42, 0.35);
}
.auth-footer {
  margin-top: 1.25rem;
  text-align: center;
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.78);
}
</style>
