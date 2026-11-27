<script setup lang="ts">
import Icon from './ui/Icon.vue'
import Tooltip from './ui/Tooltip.vue'

/**
 * 左侧图标栏：只有"去处"（应用 / 账户）放在这里，
 * 动作（打开配置目录）压在底部，不和导航抢位置。
 */
defineProps<{ accountActive: boolean; configDisabled: boolean }>()
const emit = defineEmits<{ apps: []; account: []; config: [] }>()
</script>

<template>
  <nav class="rail" aria-label="主导航">
    <Tooltip content="应用" side="right">
      <button
        type="button"
        class="rail-item"
        :aria-current="accountActive ? undefined : 'page'"
        aria-label="应用"
        @click="emit('apps')"
      >
        <Icon name="apps" :size="20" />
      </button>
    </Tooltip>

    <Tooltip content="账户" side="right">
      <button
        type="button"
        class="rail-item"
        :aria-current="accountActive ? 'page' : undefined"
        aria-label="账户"
        @click="emit('account')"
      >
        <Icon name="user" :size="20" />
      </button>
    </Tooltip>

    <span class="rail-spacer" />
    <span class="rail-divider" />

    <Tooltip :content="configDisabled ? '仅桌面端可用' : '打开配置目录'" side="right">
      <button
        type="button"
        class="rail-item"
        aria-label="打开配置目录"
        :disabled="configDisabled"
        @click="emit('config')"
      >
        <Icon name="folder" :size="19" />
      </button>
    </Tooltip>
  </nav>
</template>
