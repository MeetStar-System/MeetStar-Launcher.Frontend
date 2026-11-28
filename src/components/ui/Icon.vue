<script setup lang="ts">
import { computed } from 'vue'
import { Icon as IconifyIcon } from '@iconify/vue'

/**
 * 图标：Tabler 子集（离线注册于 main.ts），走 currentColor。
 * 旧 sprite 名自动映射到 Tabler 等价物，存量调用点无需改名；
 * 新代码可直接传 'tabler:xxx' 或写子集里的裸名。
 * 加新图标后跑 `node scripts/gen-icons.mjs` 重新生成子集。
 */
const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 16 })

/** 旧 sprite 名 → Tabler 名 */
const LEGACY: Record<string, string> = {
  mark: 'tabler:star-filled',
  apps: 'tabler:apps',
  user: 'tabler:user',
  folder: 'tabler:folder',
  search: 'tabler:search',
  sliders: 'tabler:adjustments-horizontal',
  plus: 'tabler:plus',
  play: 'tabler:player-play-filled',
  more: 'tabler:dots',
  close: 'tabler:x',
  chevron: 'tabler:chevron-right',
  inbox: 'tabler:inbox',
  edit: 'tabler:pencil',
  trash: 'tabler:trash',
  sun: 'tabler:sun-filled',
  moon: 'tabler:moon-filled',
  check: 'tabler:check',
  link: 'tabler:link',
  shield: 'tabler:shield',
  gamepad: 'tabler:device-gamepad-2',
  footer: 'tabler:external-link',
  register: 'tabler:circle-check',
}

const icon = computed(() => {
  const name = props.name
  if (name.startsWith('tabler:')) return name
  return LEGACY[name] ?? `tabler:${name}`
})
</script>

<template>
  <IconifyIcon :icon="icon" :width="size" :height="size" aria-hidden="true" />
</template>
