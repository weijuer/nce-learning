<script setup lang="ts">
import { ref, onErrorCaptured } from 'vue'

const hasError = ref(false)

onErrorCaptured((err: Error, _instance, info) => {
  console.error('[ErrorBoundary] Captured error:', err, info)
  hasError.value = true
  return false
})

const handleRetry = () => {
  hasError.value = false
}

const handleGoHome = () => {
  hasError.value = false
  window.location.hash = '#/'
}
</script>

<template>
  <template v-if="hasError">
    <div class="eb-container" role="alert">
      <div class="eb-card">
        <div class="eb-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <h3 class="eb-title">页面暂时出了点小问题</h3>
        <p class="eb-message">请尝试重新加载当前页面，或返回首页继续学习。若问题持续，可刷新浏览器重试。</p>
        <div class="eb-actions">
          <button type="button" class="eb-btn eb-btn--primary" @click="handleRetry">重新加载</button>
          <button type="button" class="eb-btn eb-btn--ghost" @click="handleGoHome">返回首页</button>
        </div>
      </div>
    </div>
  </template>

  <slot v-else />
</template>

<style scoped>
.eb-container {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(1rem, 4vw, 2rem);
}

.eb-card {
  width: 100%;
  max-width: 400px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.9rem;
  padding: clamp(1.75rem, 5vw, 2.5rem) clamp(1.5rem, 4vw, 2rem);
  border-radius: 22px;
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur-heavy);
  -webkit-backdrop-filter: var(--glass-blur-heavy);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow-lg), var(--glass-highlight);
}

.eb-icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--w-color-warning);
  background: color-mix(in srgb, var(--w-color-warning) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--w-color-warning) 28%, transparent);
}

.eb-title {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.35;
  color: var(--color-text);
}

.eb-message {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.6;
  color: var(--color-text-dim);
}

.eb-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  width: 100%;
  margin-top: 0.5rem;
}

.eb-btn {
  flex: 1 1 120px;
  min-height: 42px;
  padding: 0 1.25rem;
  border-radius: 999px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.14s ease, background 0.18s ease, border-color 0.18s ease;

  &:active {
    transform: scale(0.96);
  }
}

.eb-btn--primary {
  border: none;
  color: #fff;
  background: var(--color-primary);
  box-shadow: 0 6px 16px color-mix(in srgb, var(--color-primary) 32%, transparent);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-secondary);
    }
  }
}

.eb-btn--ghost {
  color: var(--color-text);
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--color-primary);
      color: var(--color-primary);
    }
  }
}
</style>
