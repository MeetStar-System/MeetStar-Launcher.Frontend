<script setup lang="ts">
import Icon from './ui/Icon.vue'
import Tooltip from './ui/Tooltip.vue'

defineProps<{ count: number; theme: 'light' | 'dark' }>()
const emit = defineEmits<{ 'toggle-theme': [] }>()
</script>

<template>
  <footer class="statusbar">
    <span>{{ count }} 个游戏</span>
    <template v-if="count">
      <span class="dot" />
      <span>右键编辑</span>
    </template>

    <span class="spacer" />

    <span class="statusbar-hint"><kbd class="kbd">Enter</kbd> 启动</span>

    <Tooltip :content="theme === 'light' ? '深色外观' : '浅色外观'" side="top">
      <button
        type="button"
        class="statusbar-action"
        :aria-label="theme === 'light' ? '切换到深色' : '切换到浅色'"
        @click="emit('toggle-theme')"
      >
        <Icon :name="theme === 'light' ? 'moon-filled' : 'sun-filled'" :size="13" />
      </button>
    </Tooltip>
  </footer>
</template>
