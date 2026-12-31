<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue'

defineOptions({ name: 'SoundVisualizer' })

export type VisualizerStyle = 'bars' | 'ripple' | 'wave' | 'orbit'

interface Props {
  isPlaying?: boolean
  mode?: VisualizerStyle
  analyser?: AnalyserNode | null
}

const props = withDefaults(defineProps<Props>(), {
  isPlaying: false,
  mode: 'bars',
  analyser: null
})

const BAR_COUNT = 7
const barLevels = ref<number[]>(Array(BAR_COUNT).fill(0.18))
const bassLevel = ref(0)
const midLevel = ref(0)
const wavePath = ref('M8,60 L112,60')
const orbitAngle = ref(0)

let rafId: number | null = null
let freqData: Uint8Array<ArrayBuffer> | null = null
let timeData: Uint8Array<ArrayBuffer> | null = null

const stopLoop = () => {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

const resetVisuals = () => {
  barLevels.value = Array(BAR_COUNT).fill(0.18)
  bassLevel.value = 0
  midLevel.value = 0
  wavePath.value = 'M8,60 L112,60'
}

const buildWavePath = (samples: Uint8Array<ArrayBuffer>) => {
  const stepX = 104 / Math.max(1, samples.length - 1)
  let d = ''
  for (let i = 0; i < samples.length; i++) {
    const x = 8 + i * stepX
    const normalized = (samples[i] - 128) / 128
    const y = 60 + normalized * 34
    d += i === 0 ? `M${x.toFixed(1)},${y.toFixed(1)}` : ` L${x.toFixed(1)},${y.toFixed(1)}`
  }
  return d
}

const tick = () => {
  if (!props.isPlaying) {
    resetVisuals()
    rafId = null
    return
  }

  const analyser = props.analyser
  if (analyser) {
    const binCount = analyser.frequencyBinCount
    if (!freqData || freqData.length !== binCount) {
      freqData = new Uint8Array(new ArrayBuffer(binCount))
    }
    if (!timeData || timeData.length !== analyser.fftSize) {
      timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize))
    }

    analyser.getByteFrequencyData(freqData)
    analyser.getByteTimeDomainData(timeData)

    // 7 柱频段采样（重点覆盖人声频段）
    const nextBars: number[] = []
    const usefulBins = Math.max(BAR_COUNT, Math.floor(binCount * 0.85))
    for (let i = 0; i < BAR_COUNT; i++) {
      const start = Math.floor((i * usefulBins) / BAR_COUNT)
      const end = Math.max(start + 1, Math.floor(((i + 1) * usefulBins) / BAR_COUNT))
      let sum = 0
      for (let j = start; j < end && j < binCount; j++) {
        sum += freqData[j]
      }
      const avg = sum / Math.max(1, end - start)
      nextBars.push(Math.max(0.14, Math.min(1, avg / 210)))
    }
    barLevels.value = nextBars

    // 低频/中频能量
    const bassBins = Math.max(1, Math.floor(binCount * 0.25))
    let bassSum = 0
    for (let i = 0; i < bassBins; i++) bassSum += freqData[i]
    bassLevel.value = bassSum / (bassBins * 255)

    let midSum = 0
    for (let i = bassBins; i < Math.floor(binCount * 0.7); i++) midSum += freqData[i]
    const midCount = Math.max(1, Math.floor(binCount * 0.7) - bassBins)
    midLevel.value = midSum / (midCount * 255)

    // 实时波形
    wavePath.value = buildWavePath(timeData)

    // 轨道随能量微加速旋转
    orbitAngle.value = (orbitAngle.value + 0.6 + bassLevel.value * 4.5) % 360
  } else {
    resetVisuals()
  }

  rafId = requestAnimationFrame(tick)
}

const startLoop = () => {
  stopLoop()
  if (props.isPlaying) {
    rafId = requestAnimationFrame(tick)
  } else {
    resetVisuals()
  }
}

watch(
  () => [props.isPlaying, props.analyser],
  () => {
    startLoop()
  },
  { immediate: true }
)

onUnmounted(() => {
  stopLoop()
})
</script>

<template>
  <div class="sound-viz" :class="[`viz--${mode}`, { 'is-playing': isPlaying }]">
    <!-- 1. 实时频率柱状 -->
    <div v-if="mode === 'bars'" class="viz-bars" aria-hidden="true">
      <span
        v-for="(level, idx) in barLevels"
        :key="idx"
        class="viz-bar"
        :style="{ transform: `scaleY(${level.toFixed(3)})` }"
      ></span>
    </div>

    <!-- 2. 实时低频水波扩散 -->
    <div v-else-if="mode === 'ripple'" class="viz-ripple" aria-hidden="true">
      <span
        class="viz-ring"
        :style="{
          transform: `scale(${(0.75 + bassLevel * 1.15).toFixed(3)})`,
          opacity: (0.28 + bassLevel * 0.72).toFixed(3)
        }"
      ></span>
      <span
        class="viz-ring viz-ring--mid"
        :style="{
          transform: `scale(${(0.55 + midLevel * 1.05).toFixed(3)})`,
          opacity: (0.24 + midLevel * 0.65).toFixed(3)
        }"
      ></span>
      <span
        class="viz-ring viz-ring--inner"
        :style="{
          transform: `scale(${(0.4 + bassLevel * 0.6).toFixed(3)})`,
          opacity: (0.35 + bassLevel * 0.5).toFixed(3)
        }"
      ></span>
    </div>

    <!-- 3. 实时时域波形 -->
    <svg v-else-if="mode === 'wave'" class="viz-wave" viewBox="0 0 120 120" aria-hidden="true">
      <path class="viz-wave__line" :d="wavePath" />
    </svg>

    <!-- 4. 实时能量光环 -->
    <div v-else class="viz-orbit" aria-hidden="true">
      <span
        class="viz-orbit__track"
        :style="{
          transform: `rotate(${orbitAngle.toFixed(1)}deg) scale(${(0.86 + bassLevel * 0.28).toFixed(3)})`
        }"
      >
        <i class="viz-dot viz-dot--1"></i>
        <i class="viz-dot viz-dot--2"></i>
        <i class="viz-dot viz-dot--3"></i>
      </span>
      <span
        class="viz-orbit__track viz-orbit__track--inner"
        :style="{
          transform: `rotate(${(-orbitAngle * 1.4).toFixed(1)}deg) scale(${(0.84 + midLevel * 0.3).toFixed(3)})`
        }"
      >
        <i class="viz-dot viz-dot--4"></i>
      </span>
    </div>

    <!-- 固定不旋转的播放/暂停按钮 -->
    <div class="viz-center-btn" :class="{ 'is-paused': !isPlaying }" aria-hidden="true">
      <svg v-if="isPlaying" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <rect x="6" y="4" width="4" height="16" rx="1"></rect>
        <rect x="14" y="4" width="4" height="16" rx="1"></rect>
      </svg>
      <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5v14l11-7z" />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.sound-viz {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(
    circle at 38% 30%,
    color-mix(in srgb, var(--color-primary) 92%, #fff),
    var(--color-secondary) 75%
  );
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  box-shadow:
    0 12px 28px color-mix(in srgb, var(--color-primary) 34%, transparent),
    inset 0 1px 0 rgba(255, 255, 255, 0.38);
}

.viz-center-btn {
  position: relative;
  z-index: 3;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.4);
  transition: opacity 0.2s ease, transform 0.18s ease, background 0.18s ease;
  opacity: 0;
}

.viz-center-btn.is-paused,
.sound-viz:hover .viz-center-btn {
  opacity: 1;
}

.sound-viz:hover .viz-center-btn {
  transform: scale(1.06);
  background: rgba(255, 255, 255, 0.3);
}

.viz-bars {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding-inline: 22px;
}

.viz-bar {
  width: 5px;
  height: 62%;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  transform-origin: center;
  transition: transform 0.05s linear;
  will-change: transform;
}

.viz-ripple {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.viz-ring {
  position: absolute;
  width: 46%;
  height: 46%;
  border-radius: 50%;
  border: 2.5px solid rgba(255, 255, 255, 0.8);
  transition: transform 0.06s linear, opacity 0.08s linear;
  will-change: transform, opacity;
}

.viz-ring--mid {
  border-width: 2px;
  border-color: rgba(255, 255, 255, 0.65);
}

.viz-ring--inner {
  background: rgba(255, 255, 255, 0.16);
}

.viz-wave {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.viz-wave__line {
  fill: none;
  stroke: rgba(255, 255, 255, 0.92);
  stroke-width: 2.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.viz-orbit {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.viz-orbit__track {
  position: absolute;
  width: 72%;
  height: 72%;
  border-radius: 50%;
  border: 1.5px dashed rgba(255, 255, 255, 0.48);
  will-change: transform;
}

.viz-orbit__track--inner {
  width: 48%;
  height: 48%;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.36);
}

.viz-dot {
  position: absolute;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 8px rgba(255, 255, 255, 0.95);
}

.viz-dot--1 { top: -3.5px; left: 50%; transform: translateX(-50%); }
.viz-dot--2 { bottom: 12%; right: 4%; }
.viz-dot--3 { bottom: 12%; left: 4%; }
.viz-dot--4 { top: -3.5px; left: 50%; transform: translateX(-50%); width: 6px; height: 6px; }
</style>
