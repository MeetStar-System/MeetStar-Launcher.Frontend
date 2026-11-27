<script setup lang="ts">
import Icon from './ui/Icon.vue'

defineProps<{ count: number; theme: 'light' | 'dark' }>()
const emit = defineEmits<{ 'toggle-theme': [] }>()
</script>

<template>
  <footer class="statusbar">
    <span>{{ count }} 个应用</span>
    <template v-if="count">
      <span class="dot" />
      <span>右键应用可编辑</span>
    </template>
    <span class="spacer" />
    <button
      type="button"
      class="statusbar-action"
      :title="theme === 'light' ? '切换到深色' : '切换到浅色'"
      :aria-label="theme === 'light' ? '切换到深色' : '切换到浅色'"
      @click="emit('toggle-theme')"
    >
      <Icon :name="theme === 'light' ? 'moon' : 'sun'" :size="13" />
    </button>
  </footer>
</template>
