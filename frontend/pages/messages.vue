<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useMessagesStore } from '~/stores/messages'
import { useCoursesStore } from '~/stores/courses'
import type { Message } from '~/types'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const msgStore = useMessagesStore()
const coursesStore = useCoursesStore()
const route = useRoute()
const toast = useToast()

interface ConversationThread {
  key: string
  partnerId: number
  partnerName: string
  partnerRole: string
  courseId: number | null
  courseCode: string | null
  messages: Message[]
  latestAt: string
  unreadCount: number
}

const threadSearch = ref('')
const activeThreadKey = ref<string | null>(null)
const quickReply = ref('')
const sendingQuick = ref(false)

const showCompose = ref(false)
const sending = ref(false)
const composeErr = ref<string[]>([])

const form = reactive({
  recipient_id: 0,
  course_id: '' as string | number,
  subject: '',
  body: '',
})

const threads = computed<ConversationThread[]>(() => {
  const meId = auth.user?.id
  if (!meId) return []
  const map = new Map<string, ConversationThread>()

  for (const m of msgStore.messages) {
    const isIncoming = m.recipient_id === meId
    const partnerId = isIncoming ? m.sender_id : m.recipient_id
    const partnerName = isIncoming
      ? m.sender_name || `User #${partnerId}`
      : m.recipient_name || `User #${partnerId}`
    const partnerRole = isIncoming ? m.sender_role || '' : m.recipient_role || ''
    const courseId = m.course_id ?? null
    const key = `${partnerId}:${courseId ?? 'general'}`

    let thread = map.get(key)
    if (!thread) {
      thread = {
        key,
        partnerId,
        partnerName,
        partnerRole,
        courseId,
        courseCode: m.course_code ?? null,
        messages: [],
        latestAt: m.sent_at,
        unreadCount: 0,
      }
      map.set(key, thread)
    }
    thread.messages.push(m)
    if (new Date(m.sent_at).getTime() > new Date(thread.latestAt).getTime()) {
      thread.latestAt = m.sent_at
    }
    if (isIncoming && !m.is_read) {
      thread.unreadCount++
    }
  }

  const q = threadSearch.value.trim().toLowerCase()
  return Array.from(map.values())
    .map((t) => ({
      ...t,
      messages: t.messages.slice().sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime()),
    }))
    .filter((t) => {
      if (!q) return true
      return (
        t.partnerName.toLowerCase().includes(q) ||
        (t.courseCode || '').toLowerCase().includes(q) ||
        t.messages.some((m) => m.subject.toLowerCase().includes(q) || m.body.toLowerCase().includes(q))
      )
    })
    .sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime())
})

const activeThread = computed(() => {
  if (!threads.value.length) return null
  return threads.value.find((t) => t.key === activeThreadKey.value) || threads.value[0]
})

async function selectThread(t: ConversationThread) {
  activeThreadKey.value = t.key
  const unread = t.messages.filter((m) => m.recipient_id === auth.user?.id && !m.is_read)
  for (const m of unread) {
    await msgStore.markRead(m.id).catch(() => {})
  }
}

onMounted(async () => {
  await Promise.all([
    msgStore.fetchMessages(),
    msgStore.fetchContacts(),
    coursesStore.fetchCourses(),
  ])
  if (threads.value.length) {
    await selectThread(threads.value[0])
  }
  if (route.query.to) {
    form.recipient_id = Number(route.query.to)
    form.course_id = route.query.courseId ? Number(route.query.courseId) : ''
    form.subject = route.query.subject ? String(route.query.subject) : ''
    form.body = ''
    showCompose.value = true
  }
})

const validRecipients = computed(() =>
  msgStore.contacts.filter((u) => {
    if (u.id === auth.user?.id) return false
    if (auth.isStudent) return u.role === 'INSTRUCTOR' || u.role === 'ADMIN'
    return u.is_active
  })
)

async function sendQuickReply() {
  if (!activeThread.value || quickReply.value.trim().length < 5) {
    toast.warning('Please enter at least 5 characters for your reply.')
    return
  }
  const latest = activeThread.value.messages[activeThread.value.messages.length - 1]
  const rawSub = latest?.subject || 'Course Follow-up'
  const subject = rawSub.startsWith('Re:') ? rawSub : `Re: ${rawSub}`

  sendingQuick.value = true
  try {
    await msgStore.sendMessage({
      recipient_id: activeThread.value.partnerId,
      course_id: activeThread.value.courseId,
      subject,
      body: quickReply.value.trim(),
    })
    quickReply.value = ''
    toast.success('Reply sent!')
  } catch (err) {
    toast.error(extractApiError(err)[0])
  } finally {
    sendingQuick.value = false
  }
}

async function handleSend() {
  composeErr.value = []
  if (!form.recipient_id) {
    composeErr.value = ['Please select a recipient.']
    return
  }
  sending.value = true
  try {
    const sent = await msgStore.sendMessage({
      recipient_id: Number(form.recipient_id),
      course_id: form.course_id ? Number(form.course_id) : null,
      subject: form.subject,
      body: form.body,
    })
    const key = `${sent.recipient_id}:${sent.course_id ?? 'general'}`
    activeThreadKey.value = key
    form.subject = ''
    form.body = ''
    form.course_id = ''
    showCompose.value = false
    toast.success('Message sent successfully!')
  } catch (err) {
    composeErr.value = extractApiError(err)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div>
    <section class="hero-banner">
      <div class="hero-row">
        <div>
          <h1>Academic Messages</h1>
          <p class="mt-1">
            Course-contextual conversation threads among Students, Course Instructors, and Administrators.
          </p>
        </div>
        <button type="button" class="btn btn-hero" @click="composeErr = []; showCompose = true">
          + New Conversation
        </button>
      </div>
    </section>

    <LoadingState v-if="msgStore.loading && !msgStore.messages.length" message="Loading conversations..." />

    <EmptyState
      v-else-if="!msgStore.messages.length"
      title="No conversations yet"
      description="Start a threaded conversation with your course instructor, student, or administrator."
    >
      <template #action>
        <button type="button" class="btn btn-primary btn-sm" @click="showCompose = true">
          + Compose Message
        </button>
      </template>
    </EmptyState>

    <div v-else class="msg-layout">
      <!-- Left: Thread List -->
      <aside class="card thread-sidebar">
        <input
          v-model="threadSearch"
          type="search"
          class="form-input mb-3"
          placeholder="Filter threads..."
        />
        <div class="thread-list">
          <button
            v-for="t in threads"
            :key="t.key"
            type="button"
            class="thread-item"
            :class="{ 'is-selected': activeThread?.key === t.key }"
            @click="selectThread(t)"
          >
            <div class="flex items-center justify-between gap-2">
              <strong class="text-sm">{{ t.partnerName }}</strong>
              <span v-if="t.unreadCount > 0" class="badge badge-accent">{{ t.unreadCount }}</span>
            </div>
            <div class="flex items-center gap-1 flex-wrap mt-1">
              <span class="badge badge-slate">{{ t.partnerRole }}</span>
              <span v-if="t.courseCode" class="badge badge-brand">{{ t.courseCode }}</span>
            </div>
            <div class="text-xs text-muted mt-1 thread-preview">
              {{ t.messages[t.messages.length - 1]?.subject }}
            </div>
          </button>
        </div>
      </aside>

      <!-- Right: Active Thread Conversation -->
      <section v-if="activeThread" class="card thread-detail">
        <div class="thread-head">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2>{{ activeThread.partnerName }}</h2>
              <span class="badge badge-slate">{{ activeThread.partnerRole }}</span>
              <span v-if="activeThread.courseCode" class="badge badge-brand">{{ activeThread.courseCode }}</span>
            </div>
            <p class="text-xs text-muted mt-1">{{ pluralize(activeThread.messages.length, 'message') }} in thread</p>
          </div>
        </div>

        <div class="bubbles-wrap">
          <article
            v-for="m in activeThread.messages"
            :key="m.id"
            class="msg-bubble"
            :class="m.sender_id === auth.user?.id ? 'is-mine' : 'is-theirs'"
          >
            <div class="flex items-center justify-between gap-2 flex-wrap mb-1">
              <strong class="text-xs">
                {{ m.sender_id === auth.user?.id ? 'You' : m.sender_name }}
              </strong>
              <span class="text-xs text-muted">{{ formatDateTime(m.sent_at) }}</span>
            </div>
            <div class="text-xs fw-700 mb-1" style="opacity: 0.85">{{ m.subject }}</div>
            <p class="text-sm">{{ m.body }}</p>
          </article>
        </div>

        <form class="quick-reply-form" @submit.prevent="sendQuickReply">
          <textarea
            v-model="quickReply"
            rows="2"
            class="form-textarea"
            placeholder="Write a quick reply in this thread (min 5 characters)..."
          />
          <button type="submit" class="btn btn-primary btn-sm" :disabled="sendingQuick">
            {{ sendingQuick ? 'Sending...' : 'Send Reply' }}
          </button>
        </form>
      </section>
    </div>

    <AppModal
      :open="showCompose"
      title="Compose Direct Message"
      subtitle="Students can message course instructors and administrators."
      @close="showCompose = false"
    >
      <AlertBanner v-if="composeErr.length" type="error" :messages="composeErr" />
      <form @submit.prevent="handleSend">
        <div class="form-group">
          <label for="msg-to" class="form-label">Recipient *</label>
          <select id="msg-to" v-model.number="form.recipient_id" class="form-select" required>
            <option :value="0" disabled>Select a recipient...</option>
            <option v-for="u in validRecipients" :key="u.id" :value="u.id">
              {{ u.profile.first_name }} {{ u.profile.last_name }} ({{ u.role }} · {{ u.email }})
            </option>
          </select>
        </div>

        <div class="form-group">
          <label for="msg-course" class="form-label">Course Context (Optional)</label>
          <select id="msg-course" v-model="form.course_id" class="form-select">
            <option value="">General / Administrative</option>
            <option v-for="c in coursesStore.courses" :key="c.id" :value="c.id">
              {{ c.course_code }} — {{ c.title }}
            </option>
          </select>
        </div>

        <FormField v-model="form.subject" name="msg_subject" label="Subject" required />
        <FormField v-model="form.body" name="msg_body" label="Message" type="textarea" :rows="4" required />

        <div class="flex justify-between mt-4">
          <button type="button" class="btn btn-ghost" @click="showCompose = false">Cancel</button>
          <button type="submit" class="btn btn-primary" :disabled="sending">
            {{ sending ? 'Sending...' : 'Send Message' }}
          </button>
        </div>
      </form>
    </AppModal>
  </div>
</template>

<style scoped>
.msg-layout {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1.25rem;
}
@media (min-width: 900px) {
  .msg-layout {
    grid-template-columns: 320px 1fr;
    align-items: start;
  }
}
.thread-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-height: 520px;
  overflow-y: auto;
}
.thread-item {
  text-align: left;
  width: 100%;
  padding: 0.75rem;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-subtle);
  border-radius: var(--radius-md);
  cursor: pointer;
  color: var(--text-primary);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.thread-item.is-selected {
  background: var(--brand-50);
  border-color: var(--brand-500);
}
.thread-preview {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.thread-head {
  padding-bottom: 0.85rem;
  border-bottom: 1px solid var(--border-subtle);
  margin-bottom: 1rem;
}
.bubbles-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: 440px;
  overflow-y: auto;
  margin-bottom: 1rem;
}
.msg-bubble {
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  max-width: 88%;
}
.msg-bubble.is-mine {
  align-self: flex-end;
  background: var(--brand-50);
  border-color: var(--brand-100);
}
.msg-bubble.is-theirs {
  align-self: flex-start;
  background: var(--bg-subtle);
}
.quick-reply-form {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  align-items: flex-end;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-subtle);
}
</style>
