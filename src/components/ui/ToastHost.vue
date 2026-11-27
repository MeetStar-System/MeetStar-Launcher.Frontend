<script setup lang="ts">
import { dismiss, toasts } from './toast'
</script>

<template>
  <Teleport to="body">
    <div class="snackbar-host" aria-live="polite">
      <div v-for="item in toasts" :key="item.id" class="snackbar">
        <span class="snackbar-message">{{ item.message }}</span>
        <button
          v-if="item.dismissible"
          type="button"
          class="snackbar-action"
          @click="dismiss(item.id)"
        >
          知道了
        </button>
      </div>
    </div>
  </Teleport>
</template>
