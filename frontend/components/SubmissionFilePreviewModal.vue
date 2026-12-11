<script setup lang="ts">
interface PreviewableFile {
  file_name: string
  file_url: string
  file_type?: string | null
}

const props = defineProps<{
  open: boolean
  file: PreviewableFile | null
}>()

const emit = defineEmits<{ close: [] }>()

const api = useApi()
const textContent = ref('')
const loadingText = ref(false)
const textError = ref('')

const ext = computed(() => {
  const name = props.file?.file_name || ''
  const dotIdx = name.lastIndexOf('.')
  if (dotIdx !== -1) return name.slice(dotIdx).toLowerCase()
  const ft = props.file?.file_type?.toLowerCase()
  return ft ? `.${ft}` : ''
})

const isUploadedLocalFile = computed(() => isUploadedLocalFileUrl(props.file?.file_url))

const normalizedExternalUrl = computed(() => normalizeExternalUrl(props.file?.file_url))

const isExternalLink = computed(
  () =>
    Boolean(normalizedExternalUrl.value) &&
    /^https?:\/\//i.test(normalizedExternalUrl.value) &&
    !isUploadedLocalFile.value
)

const previewMode = computed<'pdf' | 'image' | 'text' | 'external' | 'binary'>(() => {
  if (!props.file) return 'binary'
  if (isExternalLink.value) return 'external'
  if (ext.value === '.pdf') return 'pdf'
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(ext.value)) return 'image'
  if (
    [
      '.sql',
      '.json',
      '.txt',
      '.md',
      '.csv',
      '.js',
      '.ts',
      '.vue',
      '.py',
      '.java',
      '.c',
      '.cpp',
      '.html',
      '.css',
    ].includes(ext.value)
  ) {
    return 'text'
  }
  return 'binary'
})

const viewUrl = computed(() => {
  if (!props.file) return '#'
  if (isExternalLink.value) return normalizedExternalUrl.value || '#'
  return api.resolveFileUrl(props.file.file_url, { name: props.file.file_name })
})

const downloadUrl = computed(() =>
  props.file
    ? api.resolveFileUrl(props.file.file_url, { download: true, name: props.file.file_name })
    : '#'
)

watch(
  () => [props.open, props.file] as const,
  async ([open, file]) => {
    textContent.value = ''
    textError.value = ''
    if (!open || !file || previewMode.value !== 'text') return
    loadingText.value = true
    try {
      const raw = await $fetch<string>(viewUrl.value, { responseType: 'text' })
      textContent.value = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2)
    } catch {
      textError.value = 'Unable to load inline text preview. You can still download or open the file in a new tab.'
    } finally {
      loadingText.value = false
    }
  }
)
</script>

<template>
  <AppModal
    :open="open"
    :wide="true"
    :title="file?.file_name || 'Submission File Preview'"
    :subtitle="file?.file_type ? `File Type: ${file.file_type}` : 'Submitted Deliverable'"
    @close="emit('close')"
  >
    <div v-if="file" class="preview-shell">
      <div class="preview-toolbar mb-3">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="badge badge-brand">{{ file.file_type || 'FILE' }}</span>
          <span class="text-sm fw-600">{{ file.file_name }}</span>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <a
            :href="viewUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-outline btn-sm"
          >
            Open in New Tab
          </a>
          <a
            v-if="previewMode !== 'external'"
            :href="downloadUrl"
            :download="file.file_name"
            class="btn btn-primary btn-sm"
          >
            Download File
          </a>
        </div>
      </div>

      <!-- PDF Preview -->
      <iframe
        v-if="previewMode === 'pdf'"
        :src="viewUrl"
        class="preview-frame"
        :title="`Preview of ${file.file_name}`"
      />

      <!-- Image Preview -->
      <div v-else-if="previewMode === 'image'" class="preview-img-wrap">
        <img :src="viewUrl" :alt="file.file_name" class="preview-img" />
      </div>

      <!-- Text / SQL / JSON / Code Preview -->
      <div v-else-if="previewMode === 'text'" class="preview-text-wrap">
        <LoadingState v-if="loadingText" message="Loading file contents..." />
        <AlertBanner v-else-if="textError" type="warning" :messages="textError" />
        <pre v-else class="preview-code"><code>{{ textContent }}</code></pre>
      </div>

      <!-- External URL -->
      <div v-else-if="previewMode === 'external'" class="preview-binary-card">
        <p class="text-sm fw-600">External Resource Link</p>
        <p class="text-xs text-muted mt-1">{{ normalizedExternalUrl || file.file_url }}</p>
        <a :href="normalizedExternalUrl || file.file_url" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm mt-3">
          Open External Link
        </a>
      </div>

      <!-- Archives / Office Docs -->
      <div v-else class="preview-binary-card">
        <p class="text-sm fw-600">Ready to Download</p>
        <p class="text-xs text-muted mt-1">
          Inline preview is not available for {{ file.file_type || 'this' }} archives or Office packages. Use Download File to open it locally.
        </p>
        <a :href="downloadUrl" :download="file.file_name" class="btn btn-primary btn-sm mt-3">
          Download {{ file.file_name }}
        </a>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.65rem 0.85rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.preview-frame {
  width: 100%;
  height: 62vh;
  min-height: 420px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: #ffffff;
}
.preview-img-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 1rem;
  max-height: 65vh;
  overflow: auto;
}
.preview-img {
  max-width: 100%;
  max-height: 58vh;
  border-radius: var(--radius-sm);
  object-fit: contain;
}
.preview-text-wrap {
  max-height: 60vh;
  overflow: auto;
}
.preview-code {
  margin: 0;
  padding: 1rem;
  background: #0f172a;
  color: #e2e8f0;
  border-radius: var(--radius-md);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.84rem;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-word;
}
.preview-binary-card {
  padding: 1.5rem;
  text-align: center;
  background: var(--bg-subtle);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
}
</style>
