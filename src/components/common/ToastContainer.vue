<script setup lang="ts">
import { useToast } from '@/composables/useToast'

defineOptions({ name: 'ToastContainer' })

const { toasts, removeToast } = useToast()
</script>

<template>
  <Teleport to="body">
    <div class="toast-viewport" aria-live="polite" aria-atomic="true">
      <TransitionGroup name="toast-pop" tag="div" class="toast-stack">
        <div
          v-for="item in toasts"
          :key="item.id"
          class="toast-card"
          :class="`is-${item.type}`"
          role="status"
          @click="removeToast(item.id)"
        >
          <span class="toast-icon" aria-hidden="true">
            <svg v-if="item.type === 'success'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="m9 12 2 2 4-4"></path>
            </svg>
            <svg v-else-if="item.type === 'error'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="15" y1="9" x2="9" y2="15"></line>
              <line x1="9" y1="9" x2="15" y2="15"></line>
            </svg>
            <svg v-else-if="item.type === 'warning'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
          </span>

          <div class="toast-body">
            <strong class="toast-title">{{ item.title }}</strong>
            <p v-if="item.description" class="toast-desc">{{ item.description }}</p>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-viewport {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  left: 0;
  right: 0;
  z-index: 9999;
  display: flex;
  justify-content: center;
  padding-inline: 16px;
  pointer-events: none;
}

.toast-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  max-width: 380px;
}

.toast-card {
  pointer-events: auto;
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 16px;
  border-radius: 18px;
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur-heavy);
  -webkit-backdrop-filter: var(--glass-blur-heavy);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow-lg), var(--glass-highlight);
  cursor: pointer;
}

.toast-icon {
  margin-top: 1px;
  flex-shrink: 0;
  color: var(--color-text);
  display: flex;
}

.toast-card.is-warning .toast-icon {
  color: var(--w-color-warning);
}

.toast-card.is-error .toast-icon {
  color: var(--w-color-danger);
}

.toast-card.is-success .toast-icon {
  color: var(--w-color-success);
}

.toast-card.is-info .toast-icon {
  color: var(--color-primary);
}

.toast-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.toast-title {
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--color-text);
}

.toast-desc {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--color-text-dim);
}

.toast-pop-enter-active,
.toast-pop-leave-active {
  transition:
    opacity 0.24s ease,
    transform 0.32s cubic-bezier(0.32, 0.72, 0, 1);
}

.toast-pop-enter-from {
  opacity: 0;
  transform: translateY(-18px) scale(0.94);
}

.toast-pop-leave-to {
  opacity: 0;
  transform: translateY(-12px) scale(0.94);
}
</style>
