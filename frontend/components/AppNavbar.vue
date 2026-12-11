<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useAuthStore } from '~/stores/auth'
import { useMessagesStore } from '~/stores/messages'
import { useCoursesStore } from '~/stores/courses'
import { useSubmissionsStore } from '~/stores/submissions'

const auth = useAuthStore()
const msgStore = useMessagesStore()
const coursesStore = useCoursesStore()
const subStore = useSubmissionsStore()
const { theme, toggle: toggleTheme } = useTheme()
const route = useRoute()
const router = useRouter()

const menuOpen = ref(false)
const notifOpen = ref(false)

onMounted(() => {
  if (auth.isAuthenticated) {
    msgStore.fetchMessages().catch(() => {})
    coursesStore.fetchEnrollments().catch(() => {})
    subStore.fetchMine().catch(() => {})
  }
  window.addEventListener('click', onWindowClick)
})

async function markAllMessagesRead() {
  const unread = msgStore.messages.filter((m) => m.recipient_id === auth.user?.id && !m.is_read)
  for (const m of unread) {
    await msgStore.markRead(m.id).catch(() => {})
  }
}

async function onNotifClick(n: { id: string; messageId?: number }) {
  if (n.messageId) {
    await msgStore.markRead(n.messageId).catch(() => {})
  }
  closeMenu()
}

onBeforeUnmount(() => {
  window.removeEventListener('click', onWindowClick)
})

function onWindowClick(e: MouseEvent) {
  const target = e.target as HTMLElement | null
  if (!target?.closest('.notif-wrap')) {
    notifOpen.value = false
  }
}

const notifications = computed(() => {
  const items: { id: string; messageId?: number; title: string; subtitle: string; to: string; badge: string; tone: string }[] = []

  // Unread messages
  msgStore.messages
    .filter((m) => m.recipient_id === auth.user?.id && !m.is_read)
    .slice(0, 4)
    .forEach((m) => {
      items.push({
        id: `msg-${m.id}`,
        messageId: m.id,
        title: m.subject,
        subtitle: `From ${m.sender_name} (${m.sender_role})`,
        to: '/messages',
        badge: 'Unread Message',
        tone: 'badge-accent',
      })
    })

  // Pending enrollment requests for Instructor / Admin
  if (!auth.isStudent) {
    coursesStore.enrollments
      .filter((e) => e.enrollment_status === 'PENDING')
      .slice(0, 3)
      .forEach((e) => {
        items.push({
          id: `enr-${e.id}`,
          title: `Enrollment request: ${e.student_name}`,
          subtitle: `${e.course_code} · Awaiting review`,
          to: `/courses/${e.course_id}?tab=roster`,
          badge: 'Pending',
          tone: 'badge-warning',
        })
      })
  } else {
    // Graded or returned rubrics for Student
    subStore.mine
      .filter((s) => s.submission_status === 'GRADED' || s.submission_status === 'RETURNED')
      .slice(0, 3)
      .forEach((s) => {
        items.push({
          id: `sub-${s.id}`,
          title: `${s.assignment_title}`,
          subtitle:
            s.submission_status === 'GRADED'
              ? `Graded ${s.raw_score}/${s.assignment_max_score} (${s.percentage_score}%)`
              : 'Returned for revision',
          to: `/assignments/${s.assignment_id}`,
          badge: s.submission_status === 'GRADED' ? 'Graded' : 'Returned',
          tone: s.submission_status === 'GRADED' ? 'badge-success' : 'badge-warning',
        })
      })
  }

  return items
})

const notifCount = computed(() => {
  const unreadMsgs = msgStore.unreadCount
  const pendingEnr = !auth.isStudent
    ? coursesStore.enrollments.filter((e) => e.enrollment_status === 'PENDING').length
    : 0
  return unreadMsgs + pendingEnr
})

async function handleSignOut() {
  menuOpen.value = false
  notifOpen.value = false
  await auth.logout()
  await router.push('/login')
}

function closeMenu() {
  menuOpen.value = false
  notifOpen.value = false
}
</script>

<template>
  <header class="navbar">
    <div class="container nav-inner">
      <NuxtLink to="/dashboard" class="nav-brand" @click="closeMenu">
        <img src="/logo.svg" alt="" class="nav-logo-img" width="38" height="38" />
        <span class="nav-title">AcademiaSync</span>
      </NuxtLink>

      <div class="nav-mobile-actions">
        <button
          type="button"
          class="icon-btn"
          :aria-label="theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
          :title="theme === 'dark' ? 'Light mode' : 'Dark mode'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'dark'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
          <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        </button>

        <button
          type="button"
          class="nav-toggle"
          :aria-expanded="menuOpen"
          aria-controls="primary-nav"
          @click="menuOpen = !menuOpen"
        >
          {{ menuOpen ? 'Close' : 'Menu' }}
        </button>
      </div>

      <nav id="primary-nav" aria-label="Main navigation" class="nav-links" :class="{ 'is-open': menuOpen }">
        <NuxtLink to="/dashboard" class="nav-link" :class="{ active: route.path === '/dashboard' }" @click="closeMenu">
          Dashboard
        </NuxtLink>
        <NuxtLink to="/courses" class="nav-link" :class="{ active: route.path.startsWith('/courses') }" @click="closeMenu">
          Courses
        </NuxtLink>
        <NuxtLink to="/messages" class="nav-link" :class="{ active: route.path.startsWith('/messages') }" @click="closeMenu">
          Messages
          <span v-if="msgStore.unreadCount > 0" class="unread-pill" :aria-label="`${msgStore.unreadCount} unread messages`">
            {{ msgStore.unreadCount }}
          </span>
        </NuxtLink>
        <NuxtLink
          v-if="auth.isAdmin"
          to="/admin/users"
          class="nav-link"
          :class="{ active: route.path.startsWith('/admin') }"
          @click="closeMenu"
        >
          Users
        </NuxtLink>

        <div class="nav-divider" aria-hidden="true" />

        <!-- Desktop Theme Toggle -->
        <button
          type="button"
          class="icon-btn desktop-only"
          :aria-label="theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
          :title="theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'dark'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
          <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        </button>

        <!-- Notification Bell Popover -->
        <div class="notif-wrap">
          <button
            type="button"
            class="icon-btn"
            aria-label="Notifications"
            :aria-expanded="notifOpen"
            @click.stop="notifOpen = !notifOpen"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            <span v-if="notifCount > 0" class="bell-badge">{{ notifCount }}</span>
          </button>

          <div v-if="notifOpen" class="notif-popover animate-in" role="region" aria-label="Recent notifications">
            <div class="notif-head">
              <strong>Notifications</strong>
              <div class="flex items-center gap-2">
                <button
                  v-if="msgStore.unreadCount > 0"
                  type="button"
                  class="text-xs fw-600 notif-mark-btn"
                  @click.stop="markAllMessagesRead"
                >
                  Mark read
                </button>
                <NuxtLink to="/messages" class="text-xs fw-600" @click="closeMenu">Inbox →</NuxtLink>
              </div>
            </div>
            <div v-if="!notifications.length" class="notif-empty text-sm text-muted">
              You're all caught up! No new alerts.
            </div>
            <div v-else class="notif-list">
              <NuxtLink
                v-for="n in notifications"
                :key="n.id"
                :to="n.to"
                class="notif-item"
                @click="onNotifClick(n)"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="badge" :class="n.tone">{{ n.badge }}</span>
                </div>
                <div class="notif-title">{{ n.title }}</div>
                <div class="text-xs text-muted">{{ n.subtitle }}</div>
              </NuxtLink>
            </div>
          </div>
        </div>

        <NuxtLink to="/profile" class="nav-user" :class="{ active: route.path === '/profile' }" @click="closeMenu">
          <span class="user-avatar" aria-hidden="true">{{ getInitials(auth.fullName) }}</span>
          <span class="user-meta">
            <span class="user-name">{{ auth.fullName }}</span>
            <span class="user-role">{{ auth.role }}</span>
          </span>
        </NuxtLink>

        <button type="button" class="nav-signout" @click="handleSignOut">
          Sign out
        </button>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.navbar {
  background: linear-gradient(90deg, #17153b 0%, #312e81 70%, #134e4a 100%);
  color: #ffffff;
  position: sticky;
  top: 0;
  z-index: 40;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.22);
}
.nav-inner {
  min-height: 66px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding-top: 0.5rem;
  padding-bottom: 0.5rem;
}
.nav-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  color: #ffffff !important;
  text-decoration: none !important;
}
.nav-logo-img {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: block;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.22);
}
.nav-title {
  font-family: var(--font-display);
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.nav-mobile-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.icon-btn {
  position: relative;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease;
}
.icon-btn:hover {
  background: rgba(255, 255, 255, 0.18);
}
.desktop-only {
  display: none;
}
.bell-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: var(--radius-full);
  background: #14b8a6;
  color: #0f172a;
  font-size: 0.68rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.notif-wrap {
  position: relative;
}
.notif-popover {
  position: absolute;
  right: 0;
  top: calc(100% + 10px);
  width: 320px;
  max-width: calc(100vw - 2rem);
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  z-index: 60;
}
.notif-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.8rem 1rem;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-subtle);
}
.notif-mark-btn {
  border: none;
  background: transparent;
  color: var(--accent-700);
  cursor: pointer;
  padding: 0;
}
.notif-mark-btn:hover {
  text-decoration: underline;
}
.notif-empty {
  padding: 1.4rem 1rem;
  text-align: center;
}
.notif-list {
  display: flex;
  flex-direction: column;
  max-height: 320px;
  overflow-y: auto;
}
.notif-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--text-primary) !important;
  text-decoration: none !important;
  transition: background 0.14s ease;
}
.notif-item:last-child { border-bottom: none; }
.notif-item:hover { background: var(--brand-50); }
.notif-title {
  font-size: 0.86rem;
  font-weight: 600;
}
.nav-toggle {
  min-height: 40px;
  padding: 0 0.9rem;
  border-radius: var(--radius-sm);
  border: 1.5px solid rgba(255, 255, 255, 0.45);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-weight: 600;
  cursor: pointer;
}
.nav-links {
  display: none;
  width: 100%;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.5rem 0 0.75rem;
}
.nav-links.is-open {
  display: flex;
}
.nav-link {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 42px;
  padding: 0.4rem 0.85rem;
  border-radius: var(--radius-sm);
  color: rgba(255, 255, 255, 0.88) !important;
  font-weight: 600;
  font-size: 0.9rem;
  text-decoration: none !important;
  transition: background 0.15s ease, color 0.15s ease;
}
.nav-link:hover,
.nav-link.active {
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff !important;
}
.unread-pill {
  background: #14b8a6;
  color: #0f172a;
  font-size: 0.72rem;
  font-weight: 800;
  padding: 0.1rem 0.48rem;
  border-radius: var(--radius-full);
}
.nav-divider {
  display: none;
}
.nav-user {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 42px;
  padding: 0.3rem 0.65rem;
  border-radius: var(--radius-sm);
  color: #ffffff !important;
  text-decoration: none !important;
}
.nav-user:hover,
.nav-user.active {
  background: rgba(255, 255, 255, 0.14);
}
.user-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgba(20, 184, 166, 0.25);
  border: 1.5px solid #14b8a6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.78rem;
  font-weight: 800;
}
.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}
.user-name {
  font-size: 0.86rem;
  font-weight: 600;
}
.user-role {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #ccfbf1;
}
.nav-signout {
  min-height: 40px;
  padding: 0.35rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: transparent;
  color: #ffffff;
  font-weight: 600;
  font-size: 0.86rem;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s ease;
}
.nav-signout:hover {
  background: rgba(255, 255, 255, 0.16);
}

@media (min-width: 1024px) {
  .nav-mobile-actions {
    display: none;
  }
  .desktop-only {
    display: inline-flex;
  }
  .nav-links {
    display: flex;
    width: auto;
    flex-direction: row;
    align-items: center;
    padding: 0;
    gap: 0.35rem;
  }
  .nav-divider {
    display: block;
    width: 1px;
    height: 24px;
    background: rgba(255, 255, 255, 0.22);
    margin: 0 0.25rem;
  }
  .nav-signout {
    text-align: center;
  }
}
</style>
