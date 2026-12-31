<script name="BackToTop" setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'

defineOptions({ name: 'BackToTop' })

const isVisible = ref(false)
const scrollPercent = ref(0)

const updateScrollState = () => {
  const scrollTop = window.scrollY || document.documentElement.scrollTop
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight
  isVisible.value = scrollTop > 220
  scrollPercent.value = maxScroll > 0 ? Math.min(100, Math.round((scrollTop / maxScroll) * 100)) : 0
}

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(() => {
  updateScrollState()
  window.addEventListener('scroll', updateScrollState, { passive: true })
  window.addEventListener('resize', updateScrollState, { passive: true })
})

onUnmounted(() => {
  window.removeEventListener('scroll', updateScrollState)
  window.removeEventListener('resize', updateScrollState)
})
</script>

<template>
  <transition name="btt-pop">
    <button
      v-if="isVisible"
      type="button"
      class="back-to-top"
      :style="{ '--scroll-deg': `${Math.round(scrollPercent * 3.6)}deg` }"
      aria-label="返回顶部"
      title="返回顶部"
      @click="scrollToTop"
    >
      <span class="back-to-top__inner">
        <svg
          class="back-to-top__icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 19V5"></path>
          <polyline points="6 11 12 5 18 11"></polyline>
        </svg>
      </span>
    </button>
  </transition>
</template>

<style scoped>
.back-to-top {
  --scroll-deg: 0deg;
  position: fixed;
  bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px));
  right: clamp(1rem, 3.5vw, 1.75rem);
  z-index: 200;
  width: 44px;
  height: 44px;
  padding: 2.5px;
  border: none;
  border-radius: 50%;
  background: conic-gradient(
    var(--color-primary) var(--scroll-deg),
    var(--glass-border) 0deg
  );
  box-shadow: var(--glass-shadow);
  cursor: pointer;
  transition: transform 0.2s cubic-bezier(0.32, 0.72, 0, 1), box-shadow 0.2s ease;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      transform: translateY(-3px) scale(1.04);
      box-shadow: var(--glass-shadow-lg);

      .back-to-top__icon {
        transform: translateY(-2px);
        color: var(--color-primary);
      }
    }
  }

  &:active {
    transform: scale(0.92);
  }
}

.back-to-top__inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  box-shadow: var(--glass-highlight);
  display: flex;
  align-items: center;
  justify-content: center;
}

.back-to-top__icon {
  width: 18px;
  height: 18px;
  color: var(--color-text);
  transition: transform 0.2s ease, color 0.18s ease;
}

.btt-pop-enter-active,
.btt-pop-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.28s cubic-bezier(0.32, 0.72, 0, 1);
}

.btt-pop-enter-from,
.btt-pop-leave-to {
  opacity: 0;
  transform: translateY(14px) scale(0.78);
}
</style>
