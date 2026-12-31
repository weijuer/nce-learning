<template>
  <transition name="mini-morph" mode="out-in">
    <!-- 悬浮气泡小圆球模式（Home / About 或手动收起） -->
    <button
      v-if="minimized"
      key="orb"
      type="button"
      class="mini-orb"
      :class="{ 'is-playing': isPlaying }"
      :style="{ '--orb-deg': `${Math.round(progress * 3.6)}deg` }"
      :aria-label="currentLessonName ? `展开播放器：${currentLessonName}` : '展开迷你播放器'"
      :title="currentLessonName || '展开迷你播放器'"
      @click="emit('expand')"
    >
      <span class="mini-orb__inner">
        <span class="mini-orb__bars" aria-hidden="true">
          <i></i><i></i><i></i>
        </span>
      </span>
    </button>

    <!-- 完整简洁播放器模式 -->
    <div v-else key="bar" class="mini-player active" :class="{ 'is-playing': isPlaying }" role="region" aria-label="迷你播放器">
    <div class="mini-player__progress" aria-hidden="true">
      <div class="mini-player__progress-fill" :style="{ width: progress + '%' }"></div>
    </div>

    <div class="mini-player-content">
      <button type="button" class="mini-main-area" @click="toggleDrawer" aria-label="展开播放器详情">
        <div class="mini-cover" :class="{ 'is-playing': isPlaying }">
          <svg viewBox="0 0 100 100" class="mini-icon" aria-hidden="true">
            <circle cx="50" cy="50" r="46" fill="url(#miniGradient)" />
            <path
              d="M35 36 L35 64 M45 34 L45 62 M55 32 L55 68 M65 38 L65 58"
              stroke="white"
              stroke-width="3.5"
              stroke-linecap="round"
              fill="none"
            />
            <defs>
              <radialGradient id="miniGradient" cx="50%" cy="40%" r="60%">
                <stop offset="0%" style="stop-color: var(--color-primary)" />
                <stop offset="100%" style="stop-color: var(--color-secondary)" />
              </radialGradient>
            </defs>
          </svg>
        </div>

        <div class="mini-info">
          <div class="mini-title-row">
            <span
              v-if="currentLessonVersion"
              class="mini-book-badge"
              :title="`定位到 ${currentLessonVersion}`"
              @click.stop="emit('locate', currentLessonVersion)"
            >{{ currentLessonVersion }}</span>
            <span class="mini-title">{{ currentLessonName || '未选择课程' }}</span>
            <span class="mini-time">{{ formattedCurrentTime }} / {{ formattedDuration }}</span>
          </div>
          <div class="mini-subtitle" :title="currentSubtitleText">
            <transition name="mini-lyric-fade" mode="out-in">
              <span :key="currentSubtitleText" class="mini-subtitle-text">{{ currentSubtitleText }}</span>
            </transition>
          </div>
        </div>
      </button>

      <div class="mini-controls">
        <button
          type="button"
          class="mini-icon-btn mini-mode-btn"
          :aria-label="`播放模式：${PLAY_MODE_LABELS[playMode]}`"
          :title="PLAY_MODE_LABELS[playMode]"
          @click.stop="cyclePlayMode"
        >
          <svg v-if="playMode === 'single-loop'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="17 1 21 5 17 9"></polyline>
            <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
            <polyline points="7 23 3 19 7 15"></polyline>
            <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
            <text x="12" y="15" text-anchor="middle" font-size="8" fill="currentColor" stroke="none" font-weight="700">1</text>
          </svg>
          <svg v-else-if="playMode === 'shuffle'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="16 3 21 3 21 8"></polyline>
            <line x1="4" y1="20" x2="21" y2="3"></line>
            <polyline points="21 16 21 21 16 21"></polyline>
            <line x1="15" y1="15" x2="21" y2="21"></line>
            <line x1="4" y1="4" x2="9" y2="9"></line>
          </svg>
          <svg v-else-if="playMode === 'list-loop'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="17 1 21 5 17 9"></polyline>
            <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
            <polyline points="7 23 3 19 7 15"></polyline>
            <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
          </svg>
          <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="13 6 19 12 13 18"></polyline>
          </svg>
        </button>

        <button
          type="button"
          class="mini-icon-btn mini-skip-btn"
          :disabled="!hasPrevLesson"
          aria-label="上一课"
          title="上一课"
          @click.stop="prevLesson"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <polygon points="19 20 9 12 19 4 19 20"></polygon>
            <rect x="5" y="4" width="3" height="16"></rect>
          </svg>
        </button>

        <button
          type="button"
          class="mini-play-btn"
          :aria-label="isPlaying ? '暂停播放' : '开始播放'"
          @click.stop="togglePlay"
        >
          <svg v-if="!isPlaying" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
          <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
          </svg>
        </button>

        <button
          type="button"
          class="mini-icon-btn mini-skip-btn"
          :disabled="!hasNextLesson"
          aria-label="下一课"
          title="下一课"
          @click.stop="nextLesson"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <polygon points="5 4 15 12 5 20 5 4"></polygon>
            <rect x="16" y="4" width="3" height="16"></rect>
          </svg>
        </button>

        <div class="mini-volume">
          <button
            type="button"
            class="mini-icon-btn"
            :aria-label="isMuted ? '取消静音' : '静音'"
            :title="isMuted ? '取消静音' : '静音'"
            @click.stop="toggleMute"
          >
            <svg v-if="isMuted" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="1" y1="1" x2="23" y2="23"></line>
              <path d="M11 5L6 9H2v6h4l5 4V5z"></path>
            </svg>
            <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
            </svg>
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            :value="isMuted ? 0 : volume"
            :style="{ '--vol-pct': `${Math.round((isMuted ? 0 : volume) * 100)}%` }"
            aria-label="音量"
            class="mini-volume-slider"
            @input="handleVolumeInput"
          />
        </div>

        <button
          type="button"
          class="mini-icon-btn mini-collapse-btn"
          aria-label="收起为悬浮气泡"
          title="收起为气泡"
          @click.stop="emit('collapse')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>

        <button
          type="button"
          class="mini-close-btn"
          aria-label="收起播放器"
          title="暂停并收起"
          @click.stop="closePlayer"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useStreamingPlayer, PLAY_MODE_LABELS } from 'Composables/useStreamingPlayer'

interface Props {
  minimized?: boolean
}

withDefaults(defineProps<Props>(), {
  minimized: false
})

const emit = defineEmits<{
  (e: 'open-drawer'): void
  (e: 'close'): void
  (e: 'locate', version: string): void
  (e: 'expand'): void
  (e: 'collapse'): void
}>()

const {
  isPlaying,
  currentLesson,
  currentLine,
  progress,
  volume,
  isMuted,
  playMode,
  hasPrevLesson,
  hasNextLesson,
  formattedCurrentTime,
  formattedDuration,
  togglePlay,
  prevLesson,
  nextLesson,
  toggleMute,
  setVolume,
  cyclePlayMode
} = useStreamingPlayer()

const currentLessonVersion = computed(() => currentLesson.value?.version || '')

const currentLessonName = computed(() => {
  const title = currentLesson.value?.title
  if (!title) return ''
  return title.split('－')[1] || title
})

const currentSubtitleText = computed(() => {
  if (currentLine.value?.textEn) return currentLine.value.textEn
  return '点击展开字幕与跟读训练'
})

const handleVolumeInput = (e: Event) => {
  const target = e.target as HTMLInputElement
  setVolume(parseFloat(target.value))
}

const toggleDrawer = () => {
  emit('open-drawer')
}

const closePlayer = () => {
  if (isPlaying.value) {
    togglePlay()
  }
  emit('close')
}
</script>

<style scoped>
.mini-player {
  position: fixed;
  left: clamp(10px, 3vw, 20px);
  right: clamp(10px, 3vw, 20px);
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  max-width: 960px;
  margin-inline: auto;
  z-index: 150;
  border-radius: 18px;
  overflow: hidden;
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur-heavy);
  -webkit-backdrop-filter: var(--glass-blur-heavy);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow-lg), var(--glass-highlight);
  transform: translateY(calc(100% + 28px));
  opacity: 0;
  pointer-events: none;
  transition:
    transform 0.35s cubic-bezier(0.32, 0.72, 0, 1),
    opacity 0.25s ease;
}

.mini-player.active {
  transform: translateY(0);
  opacity: 1;
  pointer-events: auto;
}

.mini-player__progress {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2.5px;
  background: color-mix(in srgb, var(--color-border) 50%, transparent);
  pointer-events: none;
}

.mini-player__progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--color-primary), var(--color-accent));
  transition: width 0.15s linear;
}

.mini-player-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(8px, 2vw, 14px);
  padding: 10px clamp(10px, 2vw, 14px) 8px;
}

.mini-main-area {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  padding: 0;
  text-align: left;
  cursor: pointer;
}

.mini-cover {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 4px 12px color-mix(in srgb, var(--color-primary) 28%, transparent);
  animation: mini-spin 16s linear infinite;
  animation-play-state: paused;

  &.is-playing {
    animation-play-state: running;
  }
}

.mini-icon {
  width: 100%;
  height: 100%;
  display: block;
}

.mini-info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mini-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.mini-book-badge {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  font-weight: 700;
  line-height: 1;
  padding: 3px 6px;
  border-radius: 999px;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-primary) 26%, transparent);
  flex-shrink: 0;
}

.mini-title {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-time {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--color-text-dim);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.mini-subtitle {
  min-width: 0;
  overflow: hidden;
  font-size: 0.76rem;
  line-height: 1.3;
  color: var(--color-primary);
}

.mini-subtitle-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-lyric-fade-enter-active,
.mini-lyric-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.mini-lyric-fade-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.mini-lyric-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.mini-controls {
  display: flex;
  align-items: center;
  gap: clamp(2px, 1vw, 6px);
  flex-shrink: 0;
}

.mini-icon-btn,
.mini-close-btn {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: 50%;
  color: var(--color-text-dim);
  cursor: pointer;
  transition: background 0.18s, color 0.18s, transform 0.12s;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--color-surface) 80%, transparent);
      color: var(--color-text);
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.92);
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
}

.mini-close-btn {
  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--w-color-danger) 15%, transparent);
      color: var(--w-color-danger);
    }
  }
}

.mini-play-btn {
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-primary);
  border: none;
  border-radius: 50%;
  color: #fff;
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: 0 4px 14px color-mix(in srgb, var(--color-primary) 38%, transparent);
  transition: transform 0.15s, background 0.18s;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-secondary);
      transform: scale(1.06);
    }
  }

  &:active {
    transform: scale(0.94);
  }
}

.mini-volume {
  display: none;
  align-items: center;
  gap: 4px;
}

.mini-volume-slider {
  --vol-pct: 70%;
  width: 68px;
  height: 5px;
  appearance: none;
  -webkit-appearance: none;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--color-primary) 0%,
    var(--color-primary) var(--vol-pct),
    color-mix(in srgb, var(--color-text-dim) 28%, transparent) var(--vol-pct),
    color-mix(in srgb, var(--color-text-dim) 28%, transparent) 100%
  );
  accent-color: var(--color-primary);
  cursor: pointer;

  &::-webkit-slider-thumb {
    appearance: none;
    -webkit-appearance: none;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: var(--color-primary);
    cursor: pointer;
  }
}

@media (min-width: 640px) {
  .mini-volume {
    display: flex;
  }
}

@media (max-width: 520px) {
  .mini-time,
  .mini-mode-btn {
    display: none;
  }
}

@media (max-width: 480px) {
  .mini-skip-btn {
    display: none;
  }
}

@keyframes mini-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* 悬浮气泡小圆球 */
.mini-orb {
  --orb-deg: 0deg;
  position: fixed;
  right: clamp(1rem, 3.5vw, 1.75rem);
  bottom: calc(1.25rem + env(safe-area-inset-bottom, 0px));
  z-index: 160;
  width: 50px;
  height: 50px;
  padding: 2.5px;
  border: none;
  border-radius: 50%;
  background: conic-gradient(var(--color-primary) var(--orb-deg), var(--glass-border) 0deg);
  box-shadow:
    0 10px 28px color-mix(in srgb, var(--color-primary) 30%, transparent),
    var(--glass-shadow);
  cursor: pointer;
  transition: transform 0.2s cubic-bezier(0.32, 0.72, 0, 1), box-shadow 0.2s ease;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      transform: scale(1.08);
    }
  }

  &:active {
    transform: scale(0.92);
  }
}

.mini-orb__inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--glass-bg-strong);
  backdrop-filter: var(--glass-blur-heavy);
  -webkit-backdrop-filter: var(--glass-blur-heavy);
  box-shadow: var(--glass-highlight);
  display: flex;
  align-items: center;
  justify-content: center;
}

.mini-orb__bars {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 16px;

  i {
    display: block;
    width: 3px;
    height: 100%;
    border-radius: 999px;
    background: var(--color-primary);
    transform: scaleY(0.45);
    animation: orb-bar-pulse 0.85s ease-in-out infinite;
    animation-play-state: paused;

    &:nth-child(2) {
      animation-delay: -0.25s;
      transform: scaleY(0.8);
    }

    &:nth-child(3) {
      animation-delay: -0.5s;
    }
  }
}

.mini-orb.is-playing .mini-orb__bars i {
  animation-play-state: running;
}

@keyframes orb-bar-pulse {
  0%, 100% {
    transform: scaleY(0.32);
  }
  50% {
    transform: scaleY(1);
  }
}

.mini-morph-enter-active,
.mini-morph-leave-active {
  transition: opacity 0.2s ease, transform 0.26s cubic-bezier(0.32, 0.72, 0, 1);
}

.mini-morph-enter-from,
.mini-morph-leave-to {
  opacity: 0;
  transform: scale(0.82) translateY(10px);
}
</style>
