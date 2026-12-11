<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useMessagesStore } from '~/stores/messages'
import { useCoursesStore } from '~/stores/courses'

definePageMeta({ middleware: ['auth'] })

const auth = useAuthStore()
const msgStore = useMessagesStore()
const coursesStore = useCoursesStore()
const toast = useToast()

const activeBox = ref<'inbox' | 'sent'>('inbox')
const showCompose = ref(false)
const sending = ref(false)
const composeErr = ref<string[]>([])

const form = reactive({
  recipient_id: 0,
  course_id: '' as string | number,
  subject: '',
  body: '',
})

function openReply(m: any) {
  composeErr.value = []
  form.recipient_id = m.sender_id
  form.course_id = m.course_id || ''
  form.subject = m.subject.startsWith('Re:') ? m.subject : `Re: ${m.subject}`
  form.body = ''
  showCompose.value = true
}

onMounted(async () => {
  await Promise.all([
    msgStore.fetchMessages(),
    msgStore.fetchContacts(),
    coursesStore.fetchCourses(),
  ])
})

const validRecipients = computed(() =>
  msgStore.contacts.filter((u) => {
    if (u.id === auth.user?.id) return false
    if (auth.isStudent) return u.role === 'INSTRUCTOR' || u.role === 'ADMIN'
    return true
  })
)

const displayedMessages = computed(() =>
  msgStore.messages.filter((m) =>
    activeBox.value === 'inbox' ? m.recipient_id === auth.user?.id : m.sender_id === auth.user?.id
  )
)

async function openMessage(msgId: number, isRead: boolean, recipientId: number) {
  if (!isRead && recipientId === auth.user?.id) {
    await msgStore.markRead(msgId).catch(() => {})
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
    await msgStore.sendMessage({
      recipient_id: Number(form.recipient_id),
      course_id: form.course_id ? Number(form.course_id) : null,
      subject: form.subject,
      body: form.body,
    })
    form.subject = ''
    form.body = ''
    form.course_id = ''
    showCompose.value = false
    toast.success('Message sent successfully!')
    activeBox.value = 'sent'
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
            Structured three-role communication channel among Students, Course Instructors, and Administrators.
          </p>
        </div>
        <button type="button" class="btn btn-hero" @click="composeErr = []; showCompose = true">
          + Compose Message
        </button>
      </div>
    </section>

    <div class="tabs-bar">
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeBox === 'inbox' }"
        @click="activeBox = 'inbox'"
      >
        Inbox ({{ msgStore.messages.filter((m) => m.recipient_id === auth.user?.id).length }})
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeBox === 'sent' }"
        @click="activeBox = 'sent'"
      >
        Sent ({{ msgStore.messages.filter((m) => m.sender_id === auth.user?.id).length }})
      </button>
    </div>

    <LoadingState v-if="msgStore.loading" message="Loading messages..." />

    <EmptyState
      v-else-if="!displayedMessages.length"
      :title="activeBox === 'inbox' ? 'Your inbox is empty' : 'No sent messages yet'"
      description="Start a conversation with your course instructor or system administrator."
    />

    <div v-else class="stack">
      <article
        v-for="m in displayedMessages"
        :key="m.id"
        class="card msg-card"
        :class="{ 'is-unread': !m.is_read && m.recipient_id === auth.user?.id }"
        @click="openMessage(m.id, m.is_read, m.recipient_id)"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap mb-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span v-if="!m.is_read && m.recipient_id === auth.user?.id" class="badge badge-accent">Unread</span>
            <span v-if="m.course_code" class="badge badge-brand">{{ m.course_code }}</span>
            <h3>{{ m.subject }}</h3>
          </div>
          <span class="text-xs text-muted">{{ formatDateTime(m.sent_at) }}</span>
        </div>
        <p class="text-sm">{{ m.body }}</p>
        <div class="flex items-center justify-between gap-2 flex-wrap mt-3 text-xs text-muted">
          <span>
            <template v-if="activeBox === 'inbox'">
              From: <strong>{{ m.sender_name }}</strong> ({{ m.sender_role }})
            </template>
            <template v-else>
              To: <strong>{{ m.recipient_name }}</strong> ({{ m.recipient_role }})
            </template>
          </span>
          <div class="flex items-center gap-2">
            <span v-if="m.is_read && activeBox === 'inbox'">Read</span>
            <button
              v-if="activeBox === 'inbox'"
              type="button"
              class="btn btn-outline btn-sm"
              @click.stop="openReply(m)"
            >
              Reply
            </button>
          </div>
        </div>
      </article>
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
.msg-card {
  cursor: pointer;
}
.msg-card.is-unread {
  border-left: 4px solid var(--accent-600);
  background: var(--accent-50);
}
</style>
