<script setup lang="ts">
/**
 * 图标：统一从 index.html 的 sprite 取用。
 * 只暴露名字和尺寸，避免在业务里散落 path。
 */
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 16 })
</script>

<template>
  <svg :width="size" :height="size" aria-hidden="true">
    <use :href="`#i-${name}`" />
  </svg>
</template>
