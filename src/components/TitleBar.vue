<script setup lang="ts">
import { ref } from 'vue'
import Icon from './ui/Icon.vue'
import { isDesktop, minimizeWindow, toggleMaximizeWindow, closeWindow } from '../api/bridge'

const props = defineProps<{
  accountLabel: string
  accountAvailable: boolean
  accountInitial: string
}>()
const emit = defineEmits<{ account: [] }>()

const maximized = ref(false)
const desktop = isDesktop()

async function onToggleMaximize() {
  maximized.value = (await toggleMaximizeWindow()) === 'maximized'
}
</script>

<template>
  <header class="titlebar">
    <div class="brand">
      <Icon class="brand-mark" name="mark" :size="18" />
      <span class="brand-name">MeetStar</span>
    </div>
    <span class="brand-sep" />
    <span class="brand-sub">LAUNCHER</span>

    <div class="titlebar-right">
      <button
        type="button"
        class="title-account"
        :title="accountAvailable ? '账户' : '账户模块不可用'"
        @click="emit('account')"
      >
        <span class="avatar" :class="{ muted: !accountAvailable }">
          <template v-if="accountInitial">{{ accountInitial }}</template>
          <Icon v-else name="user" :size="11" />
        </span>
        <span class="account-text">{{ accountLabel }}</span>
      </button>

      <div v-if="desktop" class="win-controls">
        <button type="button" class="win-btn" aria-label="最小化" @click="minimizeWindow()">
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 5h8" stroke="currentColor" stroke-width="1.1" fill="none" />
          </svg>
        </button>
        <button
          type="button"
          class="win-btn"
          :aria-label="maximized ? '还原' : '最大化'"
          @click="onToggleMaximize"
        >
          <svg v-if="!maximized" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <rect
              x="1.2"
              y="1.2"
              width="7.6"
              height="7.6"
              rx="0.6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.1"
            />
          </svg>
          <svg v-else width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <rect
              x="1.2"
              y="3.2"
              width="5.6"
              height="5.6"
              rx="0.6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.1"
            />
            <path
              d="M3.2 3.2V1.2h5.6v5.6h-2"
              fill="none"
              stroke="currentColor"
              stroke-width="1.1"
            />
          </svg>
        </button>
        <button type="button" class="win-btn close" aria-label="关闭" @click="closeWindow()">
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path
              d="M1.4 1.4l7.2 7.2M8.6 1.4L1.4 8.6"
              stroke="currentColor"
              stroke-width="1.1"
              fill="none"
            />
          </svg>
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.brand {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}

.brand-mark {
  color: var(--accent);
}

.brand-name {
  font-family: var(--font-display);
  font-size: 12.5px;
  letter-spacing: 0.2px;
}

.brand-sep {
  width: 1px;
  height: 12px;
  background: var(--line);
}

.brand-sub {
  font-size: var(--fs-meta);
  color: var(--ink-3);
  letter-spacing: 0.4px;
}

.title-account {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 26px;
  max-width: 200px;
  padding: 0 8px 0 4px;
  border-radius: 999px;
  color: var(--ink-2);
  transition:
    background var(--dur-fast) var(--ease),
    color var(--dur-fast) var(--ease);
}

.title-account:hover {
  background: var(--face-hover);
  color: var(--ink);
}

.avatar {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 600;
  background: var(--accent-soft);
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
}

.avatar.muted {
  color: var(--ink-3);
  background: var(--face-active);
  border-color: var(--line);
}

.account-text {
  font-size: var(--fs-sm);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
