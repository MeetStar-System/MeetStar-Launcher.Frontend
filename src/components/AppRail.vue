<script setup lang="ts">
import Icon from './ui/Icon.vue'

/**
 * 左侧图标栏：只有"去处"（应用 / 账户）放在这里，
 * 动作（打开配置目录）压在底部，不和导航抢位置。
 */
defineProps<{ accountActive: boolean; configDisabled: boolean }>()
const emit = defineEmits<{ apps: []; account: []; config: [] }>()
</script>

<template>
  <nav class="rail" aria-label="主导航">
    <button type="button" class="rail-item" aria-current="page" title="应用" @click="emit('apps')">
      <Icon name="apps" :size="20" />
    </button>
    <button
      type="button"
      class="rail-item"
      :aria-current="accountActive ? 'page' : undefined"
      title="账户"
      @click="emit('account')"
    >
      <Icon name="user" :size="20" />
    </button>

    <span class="rail-spacer" />
    <span class="rail-divider" />
    <button
      type="button"
      class="rail-item"
      title="打开配置目录"
      :disabled="configDisabled"
      :style="configDisabled ? { opacity: 0.4, pointerEvents: 'none' } : undefined"
      @click="emit('config')"
    >
      <Icon name="folder" :size="19" />
    </button>
  </nav>
</template>
