<script setup lang="ts">
import { computed } from 'vue'
import Icon from './ui/Icon.vue'
import type { LauncherApp } from '../types'

const props = defineProps<{ app: LauncherApp; busy?: boolean }>()
const emit = defineEmits<{ launch: []; edit: []; menu: [x: number, y: number] }>()

/* 没有图标时只显示首字，用中性表面而不是随机色相：
   颜色应该来自应用图标，占位块不该自己发明一种颜色 */
const initial = computed(() => props.app.name.trim().charAt(0).toUpperCase() || '?')

/** 副标题只放 exe 文件名：完整路径必然被截断，目录信息在编辑对话框里看 */
const exeName = computed(() => {
  const segments = props.app.executablePath.split(/[\\/]/).filter(Boolean)
  return segments.at(-1) ?? props.app.executablePath
})

function onContextMenu(event: MouseEvent) {
  event.preventDefault()
  emit('menu', event.clientX, event.clientY)
}

/** 菜单贴着按钮右下角展开；越界由 Menu 自己回收到窗口内 */
function onMore(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('menu', rect.right - 168, rect.bottom + 4)
}

function onLaunch() {
  if (props.busy) return
  emit('launch')
}
</script>

<template>
  <div class="card glass" :aria-busy="busy || undefined" @contextmenu="onContextMenu">
    <button
      type="button"
      class="card-main"
      :aria-label="`启动 ${app.name}`"
      @click="onLaunch"
      @dblclick="emit('edit')"
      @keydown.f2.prevent="emit('edit')"
    >
      <span class="emblem">
        <img v-if="app.iconPath" :src="app.iconPath" alt="" />
        <template v-else>{{ initial }}</template>

        <span v-if="busy" class="emblem-play">
          <span class="emblem-spinner" />
        </span>
        <span v-else class="emblem-play">
          <Icon name="play" :size="16" />
        </span>
      </span>

      <span class="card-body">
        <span class="card-name">{{ app.name }}</span>
        <span class="card-meta mono">{{ exeName }}</span>
      </span>
    </button>

    <button type="button" class="card-more" aria-label="更多操作" @click.stop="onMore">
      <Icon name="more" :size="15" />
    </button>
  </div>
</template>
