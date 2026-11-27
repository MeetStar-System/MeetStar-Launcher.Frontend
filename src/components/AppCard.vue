<script setup lang="ts">
import { computed } from 'vue'
import { MiuixCard } from 'miuix-vue'
import type { LauncherApp } from '../types'

const props = defineProps<{ app: LauncherApp }>()
const emit = defineEmits<{ launch: []; edit: [] }>()

const initial = computed(() => props.app.name.charAt(0).toUpperCase())
const shortPath = computed(() =>
  props.app.executablePath.length > 40
    ? `...${props.app.executablePath.slice(-38)}`
    : props.app.executablePath,
)
</script>

<template>
  <MiuixCard class="app-card" @click="emit('launch')">
    <div class="card-body">
      <img v-if="app.iconPath" class="app-icon" :src="app.iconPath" alt="" />
      <span v-else class="app-icon fallback">{{ initial }}</span>
      <div class="app-info">
        <span class="app-name">{{ app.name }}</span>
        <span class="app-path" :title="app.executablePath">{{ shortPath }}</span>
      </div>
      <button class="edit-btn" title="编辑" @click.stop="emit('edit')">
        <svg width="14" height="14" viewBox="0 0 16 16">
          <path
            d="M11.3 1.7a1.6 1.6 0 0 1 2.3 2.3l-8.5 8.5-3 .7.7-3 8.5-8.5z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>
  </MiuixCard>
</template>

<style scoped>
.app-card {
  cursor: pointer;
}

.card-body {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}

.app-icon {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 9px;
  object-fit: cover;
}

.app-icon.fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #378add, #7f77dd);
  color: #fff;
  font-size: 16px;
  font-weight: 500;
}

.app-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.app-name {
  font-size: 14px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-path {
  font-size: 11px;
  opacity: 0.5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.edit-btn {
  flex: none;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.45;
  cursor: pointer;
  border-radius: 6px;
}

.edit-btn:hover {
  opacity: 1;
  background: rgba(128, 128, 128, 0.15);
}
</style>
