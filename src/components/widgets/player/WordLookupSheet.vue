<script setup lang="ts">
import type { VocabEntry } from '@/types'

defineOptions({ name: 'WordLookupSheet' })

interface Props {
  entry: VocabEntry | null
  loading?: boolean
  saved?: boolean
}

withDefaults(defineProps<Props>(), {
  loading: false,
  saved: false
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'speak', entry: VocabEntry): void
  (e: 'toggle-save', entry: VocabEntry): void
}>()
</script>

<template>
  <transition name="lookup-slide">
    <div v-if="loading || entry" class="word-lookup-card" role="dialog" aria-label="单词释义">
      <div v-if="loading" class="lookup-loading">
        <span class="lookup-spinner" aria-hidden="true"></span>
        <span>正在查词...</span>
      </div>

      <template v-else-if="entry">
        <div class="lookup-header">
          <div class="lookup-word-group">
            <strong class="lookup-word">{{ entry.word }}</strong>
            <span v-if="entry.phonetic" class="lookup-phonetic">{{ entry.phonetic }}</span>
            <span v-if="entry.partOfSpeech" class="lookup-pos">{{ entry.partOfSpeech }}</span>
            <span class="lookup-source">{{
              entry.source === 'local' ? '本地词库' : entry.source === 'dictionary' ? '在线词典' : '字幕'
            }}</span>
          </div>
          <button type="button" class="lookup-close" aria-label="关闭查词" @click="emit('close')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <p v-if="entry.meaningZh" class="lookup-meaning-zh">{{ entry.meaningZh }}</p>
        <p class="lookup-meaning" :class="{ secondary: Boolean(entry.meaningZh) }">{{ entry.meaning }}</p>
        <p v-if="entry.example" class="lookup-example">{{ entry.example }}</p>

        <div class="lookup-actions">
          <button type="button" class="lookup-btn" @click="emit('speak', entry)">
            🔊 朗读发音
          </button>
          <button
            type="button"
            class="lookup-btn"
            :class="{ active: saved }"
            @click="emit('toggle-save', entry)"
          >
            {{ saved ? '★ 已收藏' : '☆ 加入生词本' }}
          </button>
        </div>
      </template>
    </div>
  </transition>
</template>

<style scoped>
.word-lookup-card {
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur-heavy);
  -webkit-backdrop-filter: var(--glass-blur-heavy);
  border: 1px solid color-mix(in srgb, var(--color-primary) 35%, var(--glass-border));
  box-shadow: var(--glass-highlight), var(--glass-shadow);
  flex-shrink: 0;
}

.lookup-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.86rem;
  color: var(--color-text-dim);
}

.lookup-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-primary);
  animation: lookup-spin 0.7s linear infinite;
}

.lookup-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.lookup-word-group {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 8px;
}

.lookup-word {
  font-size: 1.08rem;
  font-weight: 700;
  color: var(--color-text);
}

.lookup-phonetic {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--color-primary);
}

.lookup-pos {
  font-size: 0.72rem;
  font-style: italic;
  color: var(--color-text-dim);
}

.lookup-source {
  font-size: 0.68rem;
  padding: 2px 6px;
  border-radius: 999px;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.lookup-close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: none;
  background: var(--glass-bg-subtle);
  color: var(--color-text-dim);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
}

.lookup-meaning-zh {
  margin: 6px 0 0;
  font-size: 0.96rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--color-text);
}

.lookup-meaning {
  margin: 6px 0 0;
  font-size: 0.88rem;
  line-height: 1.5;
  color: var(--color-text);

  &.secondary {
    margin-top: 3px;
    font-size: 0.8rem;
    color: var(--color-text-dim);
  }
}

.lookup-example {
  margin: 4px 0 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--color-text-dim);
}

.lookup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.lookup-btn {
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  color: var(--color-text);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.16s, background 0.16s, color 0.16s;

  &.active {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 14%, var(--glass-bg));
    color: var(--color-primary);
  }
}

.lookup-slide-enter-active,
.lookup-slide-leave-active {
  transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.32, 0.72, 0, 1);
}

.lookup-slide-enter-from,
.lookup-slide-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@keyframes lookup-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
