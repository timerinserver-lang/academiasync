<script setup lang="ts">
const { init } = useTheme()
onMounted(() => init())
</script>

<template>
  <div class="app-shell">
    <a href="#main-content" class="skip-link">Skip to main content</a>
    <AppNavbar />
    <main id="main-content" tabindex="-1" class="app-main">
      <div class="container animate-in">
        <slot />
      </div>
    </main>
    <ToastContainer />
    <footer class="app-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          <strong>AcademiaSync</strong> · Outcomes-Based Education (OBE) Academic Management Platform
        </div>
        <div class="footer-meta">
          Formative CO Attainment Tracking Only (Excludes Official Registrar Class Records) · RA 10173 Compliant
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.app-main {
  flex: 1;
  padding: 1.75rem 0 3rem;
}
.app-footer {
  background: var(--bg-surface);
  border-top: 1px solid var(--border-subtle);
  padding: 1.25rem 0;
  font-size: 0.82rem;
  color: var(--text-secondary);
}
.footer-inner {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
@media (min-width: 768px) {
  .footer-inner {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
.footer-brand strong {
  color: var(--brand-800);
}
</style>
