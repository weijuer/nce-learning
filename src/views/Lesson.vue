<script name="Lesson" setup lang="ts">
import { computed } from 'vue'
import { Player } from 'Widgets'

defineOptions({
  name: 'Lesson'
})

const props = defineProps({
  name: {
    type: String,
    default: ''
  },
  version: {
    type: String,
    default: ''
  }
})

const title = computed(() => {
  return props.name.split('－')[1]
})

const description = computed(() => {
  const versions = {
    NCE1: '新概念英语（一）',
    NCE2: '新概念英语（二）',
    NCE3: '新概念英语（三）',
    NCE4: '新概念英语（四）'
  }

  return `${versions[props.version as keyof typeof versions]}· MP3 同步字幕版（美音）`
})
</script>

<template>
  <div class="Lesson">
    <header class="page-hero">
      <h1>{{ title }}</h1>
      <p>{{ description }}</p>
    </header>

    <Player :name="name" :version="version" />
  </div>
</template>

<style scoped>
.page-hero {
  padding-block: clamp(0.6rem, 2vw, 1rem);
  margin-bottom: clamp(0.75rem, 2.5vw, 1.5rem);
  position: sticky;
  top: calc(clamp(3.5rem, 10vw, 4rem) + env(safe-area-inset-top, 0px));
  z-index: 100;
  background: color-mix(in srgb, var(--color-bg) 85%, transparent);
  backdrop-filter: blur(10px);
}
</style>
