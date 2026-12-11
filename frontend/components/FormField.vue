<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue: string | number | null | undefined
    name: string
    label: string
    type?: string
    placeholder?: string
    hint?: string
    error?: string | null
    required?: boolean
    disabled?: boolean
    rows?: number
    min?: number
    max?: number
    step?: string | number
    autocomplete?: string
  }>(),
  {
    type: 'text',
    placeholder: '',
    hint: '',
    error: null,
    required: false,
    disabled: false,
    rows: 4,
    autocomplete: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [val: any]
  blur: []
}>()

const fieldId = computed(() => `field-${props.name}`)
const describedBy = computed(() => {
  const ids: string[] = []
  if (props.hint) ids.push(`${fieldId.value}-hint`)
  if (props.error) ids.push(`${fieldId.value}-error`)
  return ids.length ? ids.join(' ') : undefined
})

function onInput(e: Event) {
  const target = e.target as HTMLInputElement | HTMLTextAreaElement
  emit('update:modelValue', props.type === 'number' && target.value !== '' ? Number(target.value) : target.value)
}
</script>

<template>
  <div class="form-group">
    <label :for="fieldId" class="form-label">
      {{ label }}<span v-if="required" class="req" aria-hidden="true">*</span>
    </label>

    <textarea
      v-if="type === 'textarea'"
      :id="fieldId"
      :name="name"
      :rows="rows"
      :value="modelValue ?? ''"
      :placeholder="placeholder"
      :required="required"
      :disabled="disabled"
      :aria-invalid="Boolean(error)"
      :aria-describedby="describedBy"
      class="form-textarea"
      :class="{ 'is-invalid': Boolean(error) }"
      @input="onInput"
      @blur="emit('blur')"
    />

    <input
      v-else
      :id="fieldId"
      :name="name"
      :type="type"
      :value="modelValue ?? ''"
      :placeholder="placeholder"
      :required="required"
      :disabled="disabled"
      :min="min"
      :max="max"
      :step="type === 'number' ? step ?? 'any' : undefined"
      :autocomplete="autocomplete"
      :aria-invalid="Boolean(error)"
      :aria-describedby="describedBy"
      class="form-input"
      :class="{ 'is-invalid': Boolean(error) }"
      @input="onInput"
      @blur="emit('blur')"
    />

    <span v-if="hint" :id="`${fieldId}-hint`" class="form-hint">{{ hint }}</span>
    <span v-if="error" :id="`${fieldId}-error`" role="alert" class="form-error">{{ error }}</span>
  </div>
</template>
