<script setup lang="ts">
import { computed } from 'vue'
import Icon from './ui/Icon.vue'
import type { LauncherApp } from '../types'

const props = defineProps<{ app: LauncherApp }>()
const emit = defineEmits<{ launch: []; edit: []; menu: [x: number, y: number] }>()

/** 没有图标时用名称派生的色相兜底：同一应用每次都是同一个颜色，且不用蓝紫渐变 */
const tone = computed(() => {
  let hash = 0
  for (const char of props.app.name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360
  return hash
})

const initial = computed(() => props.app.name.trim().charAt(0).toUpperCase() || '?')

const emblemStyle = computed(() => ({
  background: `hsl(${tone.value} 32% 24%)`,
  border: `1px solid hsl(${tone.value} 34% 38% / 0.6)`,
  color: `hsl(${tone.value} 62% 76%)`,
}))

/** 路径只留最后两段，够区分同名应用又不至于挤掉名称 */
const shortPath = computed(() => {
  const segments = props.app.executablePath.split(/[\\/]/).filter(Boolean)
  return segments.slice(-2).join('\\')
})

function onContextMenu(event: MouseEvent) {
  event.preventDefault()
  emit('menu', event.clientX, event.clientY)
}

function onMore(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('menu', rect.left - 150, rect.bottom + 4)
}
</script>

<template>
  <button
    type="button"
    class="card glass"
    :title="app.executablePath"
    @click="emit('launch')"
    @contextmenu="onContextMenu"
    @dblclick="emit('edit')"
    @keydown.f2.prevent="emit('edit')"
  >
    <span class="emblem" :style="emblemStyle">
      <img v-if="app.iconPath" :src="app.iconPath" alt="" />
      <template v-else>{{ initial }}</template>
    </span>

    <span class="card-body">
      <span class="card-name">{{ app.name }}</span>
      <span class="card-meta">
        <span class="mono">{{ shortPath }}</span>
      </span>
    </span>

    <span class="card-launch">
      <Icon name="play" :size="10" />
      启动
    </span>

    <span
      class="card-more"
      role="button"
      tabindex="-1"
      aria-label="更多操作"
      title="更多操作"
      @click.stop="onMore"
    >
      <Icon name="more" :size="15" />
    </span>
  </button>
</template>
