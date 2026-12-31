import { ref, computed, shallowRef, reactive } from 'vue'
import type { Ref } from 'vue'
import { useOPFS } from './useOPFS'
import { parseBilingualLRC } from '../utils/lrc-parser'
import { NCE_JSON } from '../utils/nce-data'
import { summarizeCacheFiles } from '../utils/cache-stats'
import { createPlaybackSession } from '../utils/playback-session'
import { formatTime } from '../utils/common'
import type { LRCLine } from '../types'

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext
}

interface NetworkInformation extends EventTarget {
  effectiveType?: string
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformation
}

function concatChunks(chunks: Uint8Array[], totalBytes: number): Uint8Array<ArrayBuffer> {
  const merged = new Uint8Array(new ArrayBuffer(totalBytes))
  let writeOffset = 0
  for (const chunk of chunks) {
    merged.set(chunk, writeOffset)
    writeOffset += chunk.length
  }
  return merged
}

export const StreamingPlayerState = {
  IDLE: 'idle',
  LOADING: 'loading',
  BUFFERING: 'buffering',
  PLAYING: 'playing',
  PAUSED: 'paused',
  ENDED: 'ended',
  ERROR: 'error'
} as const

export type StreamingPlayerState = (typeof StreamingPlayerState)[keyof typeof StreamingPlayerState]

export const DownloadStatus = {
  IDLE: 'idle',
  DOWNLOADING: 'downloading',
  COMPLETED: 'completed',
  FAILED: 'failed',
  RETRYING: 'retrying'
} as const

export type DownloadStatus = (typeof DownloadStatus)[keyof typeof DownloadStatus]

export const PlayMode = {
  SEQUENTIAL: 'sequential',
  LIST_LOOP: 'list-loop',
  SINGLE_LOOP: 'single-loop',
  SHUFFLE: 'shuffle'
} as const

export type PlayMode = (typeof PlayMode)[keyof typeof PlayMode]

export const PLAY_MODE_ORDER: PlayMode[] = [
  PlayMode.SEQUENTIAL,
  PlayMode.LIST_LOOP,
  PlayMode.SINGLE_LOOP,
  PlayMode.SHUFFLE
]

export const PLAY_MODE_LABELS: Record<PlayMode, string> = {
  [PlayMode.SEQUENTIAL]: '顺序播放',
  [PlayMode.LIST_LOOP]: '列表循环',
  [PlayMode.SINGLE_LOOP]: '单曲循环',
  [PlayMode.SHUFFLE]: '随机播放'
}

export interface LessonInfo {
  name: string
  version: string
  title?: string
  albumName?: string
  albumCover?: string
  duration?: number
}

export interface PlayerOptions {
  autoplay?: boolean
  loop?: boolean
  volume?: number
  playbackRate?: number
  basePath?: string
  timeout?: number
  maxRetries?: number
  retryDelay?: number
  enableSentenceLoop?: boolean
  sentenceLoopCount?: number
  continueAfterLoop?: boolean
  bufferThreshold?: number
  maxBufferSize?: number
  cacheMaxSize?: number
}

export interface DownloadProgress {
  status: DownloadStatus
  progress: number
  downloadedBytes: number
  totalBytes: number
  fileName: string
  error?: string
  retryCount: number
}

export interface CacheStats {
  usedSize: number
  maxSize: number
  fileCount: number
  files: Array<{
    name: string
    size: number
    lastAccessed: number
  }>
}

export interface StreamingPlayerReturn {
  state: Ref<StreamingPlayerState>
  currentTime: Ref<number>
  duration: Ref<number>
  isPlaying: Ref<boolean>
  isLoading: Ref<boolean>
  isBuffering: Ref<boolean>
  error: Ref<string>
  volume: Ref<number>
  isMuted: Ref<boolean>
  playbackRate: Ref<number>
  playMode: Ref<PlayMode>
  analyserNode: Ref<AnalyserNode | null>
  lrcLines: Ref<LRCLine[]>
  currentLineIndex: Ref<number>
  currentLine: Ref<LRCLine | null>
  progress: Ref<number>
  audioReady: Ref<boolean>
  formattedCurrentTime: Ref<string>
  formattedDuration: Ref<string>
  mp3DownloadProgress: Ref<DownloadProgress>
  lrcDownloadProgress: Ref<DownloadProgress>
  isOnline: Ref<boolean>
  isSlowNetwork: Ref<boolean>
  currentLesson: Ref<LessonInfo | null>
  hasNextLesson: Ref<boolean>
  hasPrevLesson: Ref<boolean>
  bufferProgress: Ref<number>
  cacheStats: Ref<CacheStats>
  play: (fromTime?: number) => void
  pause: () => void
  resume: () => void
  seek: (time: number) => void
  togglePlay: () => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  setPlaybackRate: (rate: number) => void
  setPlayMode: (mode: PlayMode) => void
  cyclePlayMode: () => PlayMode
  destroy: () => void
  loadLesson: (name: string, version: string) => Promise<void>
  retryLoad: () => void
  nextLesson: () => void
  prevLesson: () => void
  playSentence: (lineIndex: number) => void
  clearCache: () => Promise<void>
  setCacheMaxSize: (bytes: number) => void
  settings: {
    enableSentenceLoop: boolean
    sentenceLoopCount: number
    continueAfterLoop: boolean
  }
  lyricsContainerRef: Ref<HTMLElement | null>
  bindScrollPause: (el: HTMLElement | null) => void
  unbindScrollPause: (el: HTMLElement | null) => void
}

let playerInstance: StreamingPlayerReturn | null = null

function createStreamingPlayer(options: PlayerOptions): StreamingPlayerReturn {
  const config = {
    autoplay: false,
    loop: false,
    volume: 0.7,
    playbackRate: 1.0,
    basePath: 'data',
    timeout: 30000,
    maxRetries: 3,
    retryDelay: 2000,
    enableSentenceLoop: false,
    sentenceLoopCount: 3,
    continueAfterLoop: true,
    bufferThreshold: 5,
    maxBufferSize: 5 * 1024 * 1024,
    cacheMaxSize: 500 * 1024 * 1024,
    ...options
  }

  const audioContext = shallowRef<AudioContext | null>(null)
  const gainNode = shallowRef<GainNode | null>(null)
  const analyserNode = shallowRef<AnalyserNode | null>(null)
  const sourceNode = shallowRef<AudioBufferSourceNode | null>(null)
  const audioBuffer = shallowRef<AudioBuffer | null>(null)

  let startTime = 0
  let offset = 0
  let animationId: number | null = null
  let abortController: AbortController | null = null
  let currentSentenceIndex = -1
  let sentenceLoopCount = 0
  let currentLessonName = ''
  let currentVersion = ''
  let pendingRetry: ReturnType<typeof setTimeout> | null = null
  let streamReader: ReadableStreamDefaultReader<Uint8Array> | null = null
  let downloadBuffer: Uint8Array[] = []
  let totalDownloadedBytes = 0
  let isStreamComplete = false
  let bufferedUntilTime = 0
  const playbackSession = createPlaybackSession()
  let bufferCheckTimer: ReturnType<typeof setTimeout> | null = null

  const state = ref<StreamingPlayerState>(StreamingPlayerState.IDLE)
  const isPlaying = ref(false)
  const isBuffering = ref(false)
  const currentTime = ref(0)
  const duration = ref(0)
  const volume = ref(config.volume)
  const isMuted = ref(false)
  const playbackRate = ref(config.playbackRate)
  const playMode = ref<PlayMode>(config.loop ? PlayMode.LIST_LOOP : PlayMode.SEQUENTIAL)
  const isLoading = ref(false)
  const error = ref('')
  const audioReady = ref(false)
  const lrcLines = ref<LRCLine[]>([])
  const currentLineIndex = ref(-1)
  const bufferProgress = ref(0)

  const isOnline = ref(navigator.onLine)
  const isSlowNetwork = ref(false)

  const currentLesson = ref<LessonInfo | null>(null)
  const hasNextLesson = ref(false)
  const hasPrevLesson = ref(false)

  const cacheStats = ref<CacheStats>({
    usedSize: 0,
    maxSize: config.cacheMaxSize,
    fileCount: 0,
    files: []
  })

  const mp3DownloadProgress = ref<DownloadProgress>({
    status: DownloadStatus.IDLE,
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    fileName: '',
    retryCount: 0
  })

  const lrcDownloadProgress = ref<DownloadProgress>({
    status: DownloadStatus.IDLE,
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    fileName: '',
    retryCount: 0
  })

  const settings = reactive({
    enableSentenceLoop: config.enableSentenceLoop,
    sentenceLoopCount: config.sentenceLoopCount,
    continueAfterLoop: config.continueAfterLoop
  })

  const lyricsContainerRef = ref<HTMLElement | null>(null)
  let isUserScrollingLyrics = false
  let isProgrammaticScroll = false
  let userScrollResumeTimer: ReturnType<typeof setTimeout> | null = null
  let programmaticScrollTimer: ReturnType<typeof setTimeout> | null = null

  const { cacheFile, readFile, fileExists, listFiles, clearCache: opfsClearCache, terminate: terminateOPFS } = useOPFS()

  const currentLine = computed(() =>
    currentLineIndex.value >= 0 ? lrcLines.value[currentLineIndex.value] : null
  )

  const progress = computed(() => (duration.value ? (currentTime.value / duration.value) * 100 : 0))

  const formattedCurrentTime = computed(() => formatTime(currentTime.value))
  const formattedDuration = computed(() => formatTime(duration.value))

  const getContext = (): AudioContext => {
    if (!audioContext.value) {
      const AudioCtor = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext
      if (!AudioCtor) {
        throw new Error('当前浏览器不支持 Web Audio API')
      }
      audioContext.value = new AudioCtor()
    }
    return audioContext.value
  }

  const ensureContextRunning = async (): Promise<void> => {
    const ctx = getContext()
    if (ctx.state === 'suspended') {
      console.log('[useStreamingPlayer] AudioContext was suspended, resuming...')
      await ctx.resume()
      console.log('[useStreamingPlayer] AudioContext resumed, state:', ctx.state)
    }
  }

  const stopCurrentSource = (invalidateSession = true): void => {
    if (invalidateSession) {
      playbackSession.invalidate()
    }
    if (sourceNode.value) {
      try {
        sourceNode.value.onended = null
        sourceNode.value.stop()
      } catch {}
      sourceNode.value.disconnect()
      sourceNode.value = null
    }
  }

  const scrollToCurrentLine = async (): Promise<void> => {
    if (isUserScrollingLyrics) return
    await new Promise(resolve => requestAnimationFrame(resolve))
    const container = lyricsContainerRef.value
    if (!container) return

    const activeLine = container.querySelector('.lyric-line.active') as HTMLElement | null
    if (!activeLine) return

    const containerRect = container.getBoundingClientRect()
    const lineRect = activeLine.getBoundingClientRect()
    const delta = lineRect.top - containerRect.top - containerRect.height / 2 + lineRect.height / 2
    const targetTop = Math.max(0, container.scrollTop + delta)

    if (Math.abs(targetTop - container.scrollTop) < 4) return

    isProgrammaticScroll = true
    if (programmaticScrollTimer) clearTimeout(programmaticScrollTimer)
    programmaticScrollTimer = setTimeout(() => {
      isProgrammaticScroll = false
    }, 650)

    container.scrollTo({
      top: targetTop,
      behavior: 'smooth'
    })
  }

    const handleUserScrollStart = () => {
      if (isProgrammaticScroll) return
      isUserScrollingLyrics = true
      if (userScrollResumeTimer) {
        clearTimeout(userScrollResumeTimer)
      }
      userScrollResumeTimer = setTimeout(() => {
        isUserScrollingLyrics = false
        if (currentLineIndex.value >= 0) {
          scrollToCurrentLine()
        }
      }, 2200)
    }

    const bindScrollPause = (el: HTMLElement | null) => {
      if (!el) return
      el.addEventListener('wheel', handleUserScrollStart, { passive: true })
      el.addEventListener('touchstart', handleUserScrollStart, { passive: true })
      el.addEventListener('touchmove', handleUserScrollStart, { passive: true })
      el.addEventListener('scroll', handleUserScrollStart, { passive: true })
    }

    const unbindScrollPause = (el: HTMLElement | null) => {
      if (!el) return
      el.removeEventListener('wheel', handleUserScrollStart)
      el.removeEventListener('touchstart', handleUserScrollStart)
      el.removeEventListener('touchmove', handleUserScrollStart)
      el.removeEventListener('scroll', handleUserScrollStart)
    }

  const updateCurrentLine = (time: number): void => {
    const idx = lrcLines.value.findLastIndex(line => line.time <= time)
    if (idx !== currentLineIndex.value) {
      currentLineIndex.value = idx
      if (idx >= 0 && !isUserScrollingLyrics) {
        scrollToCurrentLine()
      }
    }
  }

  const updateTime = (): void => {
    if (!audioContext.value || !isPlaying.value) return

    const now = audioContext.value.currentTime
    const elapsed = (now - startTime) * playbackRate.value + offset
    currentTime.value = Math.min(elapsed, duration.value)

    updateCurrentLine(currentTime.value)
    checkSentenceEnd()

    animationId = requestAnimationFrame(updateTime)
  }

  const checkSentenceEnd = (): void => {
    if (!settings.enableSentenceLoop || currentSentenceIndex < 0) return

    const currentSentence = lrcLines.value[currentSentenceIndex]
    if (!currentSentence) return

    const nextSentence = lrcLines.value[currentSentenceIndex + 1]
    const sentenceEndTime = nextSentence ? nextSentence.time : duration.value

    if (currentTime.value >= sentenceEndTime - 0.1) {
      sentenceLoopCount++

      if (sentenceLoopCount < settings.sentenceLoopCount) {
        seek(currentSentence.time)
      } else {
        currentSentenceIndex = -1
        sentenceLoopCount = 0

        if (!settings.continueAfterLoop) {
          pause()
        }
      }
    }
  }

  const scheduleNextBufferCheck = (generation = playbackSession.current): void => {
    if (!playbackSession.isCurrent(generation) || isStreamComplete) return
    if (!isPlaying.value && !isBuffering.value) return

    const bufferAhead = bufferedUntilTime - currentTime.value

    if (bufferAhead < config.bufferThreshold && !isBuffering.value) {
      isBuffering.value = true
      state.value = StreamingPlayerState.BUFFERING
      if (audioContext.value && isPlaying.value) {
        const elapsed = (audioContext.value.currentTime - startTime) * playbackRate.value + offset
        offset = Math.min(elapsed, duration.value)
        currentTime.value = offset
      }
      stopCurrentSource(false)
      isPlaying.value = false
      if (animationId) {
        cancelAnimationFrame(animationId)
        animationId = null
      }
    }

    if (bufferAhead >= config.bufferThreshold && isBuffering.value) {
      isBuffering.value = false
      if (state.value === StreamingPlayerState.BUFFERING) {
        state.value = StreamingPlayerState.PLAYING
        resume()
      }
    }

    if (bufferCheckTimer) {
      clearTimeout(bufferCheckTimer)
    }
    bufferCheckTimer = setTimeout(() => scheduleNextBufferCheck(generation), 500)
  }

  const createSourceNode = (
    startOffset: number,
    endOffset?: number,
    generation = playbackSession.current
  ): AudioBufferSourceNode | null => {
    if (!audioContext.value || !audioBuffer.value) {
      console.warn('[useStreamingPlayer] Cannot create source node: missing context or buffer')
      return null
    }

    const ctx = audioContext.value
    const buffer = audioBuffer.value
    
    const actualEnd = endOffset && endOffset < buffer.duration ? endOffset : buffer.duration
    const segmentDuration = actualEnd - startOffset

    if (segmentDuration <= 0) {
      console.warn('[useStreamingPlayer] Invalid segment duration:', segmentDuration)
      return null
    }

    console.log('[useStreamingPlayer] Creating source node:', { startOffset, actualEnd, segmentDuration })

    // 计算采样点
    const startSample = Math.floor(startOffset * buffer.sampleRate)
    const endSample = Math.floor(actualEnd * buffer.sampleRate)
    const sampleCount = endSample - startSample
    
    console.log('[useStreamingPlayer] Sample calculation:', { 
      startSample, endSample, sampleCount, 
      bufferDuration: buffer.duration,
      bufferLength: buffer.length 
    })
    
    // 边界检查
    if (startSample < 0) {
      console.warn('[useStreamingPlayer] startSample out of bounds:', startSample)
      return null
    }
    if (endSample > buffer.length) {
      console.warn('[useStreamingPlayer] endSample exceeds buffer length:', { endSample, bufferLength: buffer.length })
      return null
    }
    if (sampleCount <= 0) {
      console.warn('[useStreamingPlayer] Invalid sample count:', sampleCount)
      return null
    }

    // 创建音频片段缓冲区（使用实际的采样点数量）
    const segmentBuffer = ctx.createBuffer(
      buffer.numberOfChannels,
      sampleCount,
      buffer.sampleRate
    )

    // 复制音频数据
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const sourceData = buffer.getChannelData(channel)
      const targetData = segmentBuffer.getChannelData(channel)
      
      // 确保复制的数据长度匹配目标数组长度
      const sourceSlice = sourceData.subarray(startSample, endSample)
      if (sourceSlice.length !== targetData.length) {
        console.warn('[useStreamingPlayer] Data length mismatch:', {
          sourceLength: sourceSlice.length,
          targetLength: targetData.length
        })
        // 如果长度不匹配，只复制有效部分
        const minLength = Math.min(sourceSlice.length, targetData.length)
        targetData.set(sourceSlice.subarray(0, minLength))
      } else {
        targetData.set(sourceSlice)
      }
    }

    console.log('[useStreamingPlayer] Segment buffer created:', {
      channels: segmentBuffer.numberOfChannels,
      duration: segmentBuffer.duration,
      sampleRate: segmentBuffer.sampleRate
    })

    const source = ctx.createBufferSource()
    source.buffer = segmentBuffer
    source.playbackRate.value = playbackRate.value

    // 确保连接到音频输出
    if (gainNode.value) {
      console.log('[useStreamingPlayer] Connecting to gain node')
      source.connect(gainNode.value)
    } else {
      console.log('[useStreamingPlayer] Connecting directly to destination')
      source.connect(ctx.destination)
    }

    source.onended = () => {
      console.log('[useStreamingPlayer] Source node ended')

      if (!playbackSession.isCurrent(generation)) {
        console.log('[useStreamingPlayer] Ignoring stale source ended callback')
        return
      }
      
      if (!isPlaying.value) {
        console.log('[useStreamingPlayer] Source ended but not playing, skipping')
        return
      }

      if (!isStreamComplete) {
        const newOffset = startOffset + segmentDuration
        if (newOffset < bufferedUntilTime) {
          schedulePlayFrom(newOffset)
        } else if (!isBuffering.value) {
          isBuffering.value = true
          state.value = StreamingPlayerState.BUFFERING
        }
      } else {
        const newOffset = startOffset + segmentDuration
        if (newOffset < duration.value) {
          schedulePlayFrom(newOffset)
        } else {
          handleTrackEnded()
        }
      }
    }

    return source
  }

  const schedulePlayFrom = (fromTime: number): void => {
    console.log('[useStreamingPlayer] schedulePlayFrom called with:', fromTime)
    
    if (!audioContext.value || !isPlaying.value) {
      console.warn('[useStreamingPlayer] schedulePlayFrom: context or playing state missing')
      return
    }

    const generation = playbackSession.next()
    stopCurrentSource(false)
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }

    const nextSentenceIndex = lrcLines.value.findIndex(line => line.time > fromTime)
    const endOffset = nextSentenceIndex >= 0 ? lrcLines.value[nextSentenceIndex].time : undefined
    console.log('[useStreamingPlayer] schedulePlayFrom:', { fromTime, endOffset, nextSentenceIndex })

    sourceNode.value = createSourceNode(fromTime, endOffset, generation)
    if (!sourceNode.value) {
      console.error('[useStreamingPlayer] schedulePlayFrom: failed to create source node')
      return
    }

    const ctx = audioContext.value
    startTime = ctx.currentTime
    offset = fromTime
    isBuffering.value = false
    
    console.log('[useStreamingPlayer] schedulePlayFrom: starting source node')
    sourceNode.value.start(0)

    animationId = requestAnimationFrame(updateTime)
  }

  const play = async (fromTime?: number): Promise<void> => {
    console.log('[useStreamingPlayer] play called, fromTime:', fromTime)
    
    if (!audioBuffer.value) {
      console.warn('[useStreamingPlayer] No audio buffer, isLoading:', isLoading.value)
      if (isLoading.value) {
        return
      }
      return
    }

    const generation = playbackSession.next()
    stopCurrentSource(false)
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }

    await ensureContextRunning()
    if (!playbackSession.isCurrent(generation)) return

    const ctx = getContext()
    console.log('[useStreamingPlayer] AudioContext state:', ctx.state)

    if (currentTime.value >= duration.value && duration.value > 0) {
      offset = 0
      currentTime.value = 0
      currentLineIndex.value = -1
      currentSentenceIndex = -1
      sentenceLoopCount = 0
    }

    const playTime = fromTime !== undefined ? fromTime : offset
    console.log('[useStreamingPlayer] Starting playback from:', playTime)
    
    const nextSentenceIndex = lrcLines.value.findIndex(line => line.time > playTime)
    const endOffset = nextSentenceIndex >= 0 ? lrcLines.value[nextSentenceIndex].time : undefined
    console.log('[useStreamingPlayer] End offset:', endOffset)

    sourceNode.value = createSourceNode(playTime, endOffset, generation)
    if (!sourceNode.value) {
      console.error('[useStreamingPlayer] Failed to create source node')
      return
    }

    console.log('[useStreamingPlayer] Starting source node, gain:', gainNode.value?.gain?.value)
    startTime = ctx.currentTime
    isPlaying.value = true
    isBuffering.value = false
    state.value = StreamingPlayerState.PLAYING
    offset = playTime

    sourceNode.value.start(0)
    console.log('[useStreamingPlayer] sourceNode.start() called successfully')

    animationId = requestAnimationFrame(updateTime)
    scheduleNextBufferCheck(generation)
  }

  const pause = (): void => {
    if (!audioContext.value || !isPlaying.value) return

    const elapsed = (audioContext.value.currentTime - startTime) * playbackRate.value + offset
    offset = Math.min(elapsed, duration.value)
    currentTime.value = offset

    stopCurrentSource()
    isPlaying.value = false
    state.value = StreamingPlayerState.PAUSED
    isBuffering.value = false

    if (bufferCheckTimer) {
      clearTimeout(bufferCheckTimer)
      bufferCheckTimer = null
    }

    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }
  }

  const resume = (): void => {
    if (!isPlaying.value && audioBuffer.value) {
      play(offset)
    }
  }

  const togglePlay = (): void => {
    if (isPlaying.value) {
      pause()
    } else {
      play(offset)
    }
  }

  const seek = (time: number): void => {
    const newTime = Math.min(Math.max(0, time), duration.value)
    const wasPlaying = isPlaying.value

    if (wasPlaying) {
      pause()
    }

    offset = newTime
    currentTime.value = newTime

    if (wasPlaying) {
      play(newTime)
    } else {
      stopCurrentSource()
    }

    updateCurrentLine(currentTime.value)
  }

  const setVolume = (value: number): void => {
    volume.value = Math.min(1, Math.max(0, value))
    if (gainNode.value) {
      gainNode.value.gain.value = isMuted.value ? 0 : volume.value
    }
  }

  const toggleMute = (): void => {
    isMuted.value = !isMuted.value
    if (gainNode.value) {
      gainNode.value.gain.value = isMuted.value ? 0 : volume.value
    }
  }

  const setPlaybackRate = (rate: number): void => {
    if (audioContext.value && isPlaying.value) {
      const now = audioContext.value.currentTime
      offset = Math.min((now - startTime) * playbackRate.value + offset, duration.value)
      startTime = now
      currentTime.value = offset
    }
    playbackRate.value = rate
    if (sourceNode.value) {
      sourceNode.value.playbackRate.value = rate
    }
  }

  const setPlayMode = (mode: PlayMode): void => {
    playMode.value = mode
  }

  const cyclePlayMode = (): PlayMode => {
    const idx = PLAY_MODE_ORDER.indexOf(playMode.value)
    const next = PLAY_MODE_ORDER[(idx + 1) % PLAY_MODE_ORDER.length]
    playMode.value = next
    return next
  }

  const handleTrackEnded = (): void => {
    const lessons = getBookLessons(currentVersion)
    const currentIndex = lessons.findIndex(lesson => lesson.fileName === currentLessonName)

    if (playMode.value === PlayMode.SINGLE_LOOP) {
      seek(0)
      return
    }

    if (playMode.value === PlayMode.SHUFFLE && lessons.length > 1) {
      let randomIndex = currentIndex
      while (randomIndex === currentIndex) {
        randomIndex = Math.floor(Math.random() * lessons.length)
      }
      loadLesson(lessons[randomIndex].fileName, currentVersion)
      return
    }

    if (playMode.value === PlayMode.LIST_LOOP && lessons.length > 0) {
      const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % lessons.length : 0
      loadLesson(lessons[nextIndex].fileName, currentVersion)
      return
    }

    if (playMode.value === PlayMode.SEQUENTIAL && currentIndex >= 0 && currentIndex < lessons.length - 1) {
      loadLesson(lessons[currentIndex + 1].fileName, currentVersion)
      return
    }

    isPlaying.value = false
    state.value = StreamingPlayerState.ENDED
  }

  const playSentence = (lineIndex: number): void => {
    if (lineIndex < 0 || lineIndex >= lrcLines.value.length) return

    const line = lrcLines.value[lineIndex]
    if (!line) return

    if (settings.enableSentenceLoop) {
      currentSentenceIndex = lineIndex
      sentenceLoopCount = 0
    } else {
      currentSentenceIndex = -1
      sentenceLoopCount = 0
    }

    const wasPlaying = isPlaying.value
    playbackSession.next()
    stopCurrentSource(false)
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }

    offset = line.time
    currentTime.value = line.time
    currentLineIndex.value = lineIndex
    isBuffering.value = false

    if (wasPlaying) {
      void play(line.time)
    } else {
      state.value = StreamingPlayerState.PAUSED
    }
  }

  const fetchWithRetry = async (
    url: string,
    options: RequestInit = {},
    retries: number = config.maxRetries,
    externalSignal?: AbortSignal
  ): Promise<Response> => {
    const controller = new AbortController()
    const onExternalAbort = () => controller.abort(externalSignal?.reason)
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort(externalSignal.reason)
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true })
      }
    }
    const timeoutId = setTimeout(() => controller.abort(), config.timeout)

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      return response
    } catch (err) {
      if (externalSignal?.aborted) {
        throw err
      }
      if (retries > 0) {
        await new Promise(resolve => setTimeout(resolve, config.retryDelay))
        return fetchWithRetry(url, options, retries - 1, externalSignal)
      }

      throw err
    } finally {
      clearTimeout(timeoutId)
      externalSignal?.removeEventListener('abort', onExternalAbort)
    }
  }

  const downloadLRC = async (url: string, fileName: string, signal?: AbortSignal): Promise<ArrayBuffer> => {
    console.log('[useStreamingPlayer] downloadLRC started:', { url, fileName })

    try {
      const exists = await fileExists(fileName)
      console.log('[useStreamingPlayer] LRC file exists in cache:', exists)

      if (exists) {
        const buffer = await readFile(fileName)
        lrcDownloadProgress.value = {
          status: DownloadStatus.COMPLETED,
          progress: 100,
          downloadedBytes: buffer.byteLength,
          totalBytes: buffer.byteLength,
          fileName,
          retryCount: 0
        }
        console.log('[useStreamingPlayer] LRC file found in cache')
        return buffer
      }
    } catch (cacheError) {
      console.error('[useStreamingPlayer] Error checking LRC cache:', cacheError)
    }

    lrcDownloadProgress.value = {
      status: DownloadStatus.DOWNLOADING,
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      fileName,
      retryCount: 0
    }

    try {
      console.log('[useStreamingPlayer] Fetching LRC from network:', url)
      const response = await fetchWithRetry(url, {}, config.maxRetries, signal)
      const text = await response.text()
      const encoded = new TextEncoder().encode(text)
      const bufferForCache = encoded.buffer.slice(0)
      const bufferForReturn = encoded.buffer.slice(0)

      console.log('[useStreamingPlayer] Caching LRC file:', fileName)
      try {
        await cacheFile(fileName, bufferForCache)
        console.log('[useStreamingPlayer] LRC file cached successfully')
      } catch (cacheErr) {
        console.warn('[useStreamingPlayer] Failed to cache LRC file:', cacheErr)
      }

      lrcDownloadProgress.value = {
        status: DownloadStatus.COMPLETED,
        progress: 100,
        downloadedBytes: bufferForReturn.byteLength,
        totalBytes: bufferForReturn.byteLength,
        fileName,
        retryCount: 0
      }
      console.log('[useStreamingPlayer] downloadLRC completed successfully')
      return bufferForReturn
    } catch (err) {
      console.error('[useStreamingPlayer] downloadLRC failed:', err)
      lrcDownloadProgress.value = {
        status: DownloadStatus.FAILED,
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        fileName,
        error: err instanceof Error ? err.message : '下载失败',
        retryCount: config.maxRetries + 1
      }
      throw err
    }
  }

  const streamAudio = async (url: string, fileName: string, signal?: AbortSignal): Promise<void> => {
    console.log('[useStreamingPlayer] streamAudio started:', { url, fileName })
    await ensureContextRunning()

    try {
      console.log('[useStreamingPlayer] Checking if file exists in cache:', fileName)
      const exists = await fileExists(fileName)
      console.log('[useStreamingPlayer] File exists in cache:', exists)

      if (exists) {
        console.log('[useStreamingPlayer] Reading file from cache:', fileName)
        const buffer = await readFile(fileName)
        if (signal?.aborted) return
        console.log('[useStreamingPlayer] File read from cache, size:', buffer.byteLength)

        console.log('[useStreamingPlayer] Decoding audio data...')
        audioBuffer.value = await getContext().decodeAudioData(buffer)
        if (signal?.aborted) return
        console.log('[useStreamingPlayer] Audio data decoded, duration:', audioBuffer.value.duration)

        duration.value = audioBuffer.value.duration
        bufferedUntilTime = duration.value
        isStreamComplete = true
        bufferProgress.value = 100

        mp3DownloadProgress.value = {
          status: DownloadStatus.COMPLETED,
          progress: 100,
          downloadedBytes: buffer.byteLength,
          totalBytes: buffer.byteLength,
          fileName,
          retryCount: 0
        }
        await updateCacheStats()

        console.log('[useStreamingPlayer] streamAudio completed from cache')
        return
      }
    } catch (cacheError) {
      console.error('[useStreamingPlayer] Error reading from cache:', cacheError)
      console.log('[useStreamingPlayer] Falling back to network download')
    }

    mp3DownloadProgress.value = {
      status: DownloadStatus.DOWNLOADING,
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      fileName,
      retryCount: 0
    }

    const progressiveDecodeStep = 256 * 1024
    let retries = config.maxRetries
    let lastError: Error | null = null

    while (retries >= 0) {
      try {
        const response = await fetchWithRetry(url, {}, config.maxRetries, signal)

        const contentLength = response.headers.get('content-length')
        const totalBytes = contentLength ? parseInt(contentLength, 10) : 0
        mp3DownloadProgress.value.totalBytes = totalBytes

        if (totalBytes > 0) {
          const durationSeconds = totalBytes / (44.1 * 1024)
          duration.value = durationSeconds
        }

        streamReader = response.body?.getReader() || null
        if (!streamReader) {
          throw new Error('无法获取响应流')
        }

        downloadBuffer = []
        totalDownloadedBytes = 0
        let lastDecodedBytes = 0

        while (true) {
          if (signal?.aborted) {
            await streamReader.cancel()
            streamReader = null
            return
          }

          const { done, value } = await streamReader.read()

          if (done) {
            isStreamComplete = true
            console.log('[useStreamingPlayer] Stream complete, total downloaded:', totalDownloadedBytes)
            break
          }

          downloadBuffer.push(value)
          totalDownloadedBytes += value.length

          mp3DownloadProgress.value.downloadedBytes = totalDownloadedBytes
          mp3DownloadProgress.value.progress = totalBytes
            ? Math.round((totalDownloadedBytes / totalBytes) * 100)
            : Math.min(99, (totalDownloadedBytes / 1024 / 1024) * 10)

          if (totalDownloadedBytes - lastDecodedBytes >= progressiveDecodeStep) {
            lastDecodedBytes = totalDownloadedBytes
            const totalBuffer = concatChunks(downloadBuffer, totalDownloadedBytes)

            try {
              const decoded = await getContext().decodeAudioData(totalBuffer.buffer.slice(0))
              if (signal?.aborted) return
              audioBuffer.value = decoded
              const ratio = totalDownloadedBytes / (totalBytes || totalDownloadedBytes)
              bufferedUntilTime = decoded.duration * ratio
              bufferProgress.value = ratio * 100

              if (!audioReady.value && bufferedUntilTime >= config.bufferThreshold) {
                audioReady.value = true
                state.value = StreamingPlayerState.IDLE
                isLoading.value = false
                console.log('[useStreamingPlayer] Audio ready, triggering autoplay')

                if (config.autoplay) {
                  play(0)
                }
              }
            } catch (e) {
              console.warn('[useStreamingPlayer] decodeAudioData failed:', e)
            }
          }
        }

        streamReader = null
        if (signal?.aborted) return

        const finalBuffer = concatChunks(downloadBuffer, totalDownloadedBytes)
        const finalDecodeBuffer = finalBuffer.buffer.slice(0)
        const finalCacheBuffer = finalBuffer.buffer.slice(0)

        try {
          const decoded = await getContext().decodeAudioData(finalDecodeBuffer)
          if (signal?.aborted) return
          audioBuffer.value = decoded
          duration.value = decoded.duration
          bufferedUntilTime = decoded.duration
        } catch (e) {
          console.warn('[useStreamingPlayer] Final decodeAudioData failed:', e)
        }

        console.log('[useStreamingPlayer] Caching final file, size:', finalCacheBuffer.byteLength)
        try {
          await cacheFile(fileName, finalCacheBuffer)
          console.log('[useStreamingPlayer] Final file cached successfully')
        } catch (cacheErr) {
          console.warn('[useStreamingPlayer] Failed to cache final file:', cacheErr)
        }

        mp3DownloadProgress.value = {
          status: DownloadStatus.COMPLETED,
          progress: 100,
          downloadedBytes: totalDownloadedBytes,
          totalBytes: totalBytes || totalDownloadedBytes,
          fileName,
          retryCount: 0
        }

        bufferProgress.value = 100
        await updateCacheStats()

        return
      } catch (err) {
        if (signal?.aborted) return
        lastError = err instanceof Error ? err : new Error('下载失败')
        retries--

        if (retries >= 0) {
          mp3DownloadProgress.value = {
            status: DownloadStatus.RETRYING,
            progress: mp3DownloadProgress.value.progress,
            downloadedBytes: mp3DownloadProgress.value.downloadedBytes,
            totalBytes: mp3DownloadProgress.value.totalBytes,
            fileName,
            error: `重试中 (${config.maxRetries - retries}/${config.maxRetries})`,
            retryCount: config.maxRetries - retries
          }

          await new Promise(resolve => setTimeout(resolve, config.retryDelay))
        } else {
          mp3DownloadProgress.value = {
            status: DownloadStatus.FAILED,
            progress: mp3DownloadProgress.value.progress,
            downloadedBytes: mp3DownloadProgress.value.downloadedBytes,
            totalBytes: mp3DownloadProgress.value.totalBytes,
            fileName,
            error: lastError.message,
            retryCount: config.maxRetries + 1
          }

          throw lastError
        }
      }
    }

    throw lastError || new Error('下载失败')
  }

  const getBookLessons = (version: string) => NCE_JSON[version] || []

  const loadLesson = async (name: string, version: string) => {
    console.log('[useStreamingPlayer] loadLesson started:', { name, version })

    // 彻底清理旧资源，防止残留状态干扰
    if (isPlaying.value) {
      pause()
    }
    isPlaying.value = false
    audioBuffer.value = null
    stopCurrentSource()

    if (abortController) {
      console.log('[useStreamingPlayer] Aborting previous load')
      abortController.abort()
    }
    const localAbortController = new AbortController()
    abortController = localAbortController
    const { signal } = localAbortController

    try {
      state.value = StreamingPlayerState.LOADING
      isLoading.value = true
      error.value = ''
      audioReady.value = false
      isStreamComplete = false
      downloadBuffer = []
      totalDownloadedBytes = 0
      bufferProgress.value = 0
      bufferedUntilTime = 0
      lrcLines.value = []

      console.log('[useStreamingPlayer] State set to LOADING, isLoading:', isLoading.value)

      currentLessonName = name
      currentVersion = version

      const basePath = `${config.basePath}/${version}`
      const files = {
        mp3: `${name}.mp3`,
        lrc: `${name}.lrc`
      }

      const urls = {
        mp3: `${basePath}/${name}.mp3`,
        lrc: `${basePath}/${name}.lrc`
      }

      console.log('[useStreamingPlayer] Starting LRC download:', urls.lrc)
      const lrcBuffer = await downloadLRC(urls.lrc, files.lrc, signal)
      if (signal.aborted) return

      const lrcText = new TextDecoder('utf-8').decode(lrcBuffer)
      lrcLines.value = parseBilingualLRC(lrcText)
      console.log('[useStreamingPlayer] LRC parsed, lines count:', lrcLines.value.length)

      const ctx = getContext()
      if (gainNode.value) {
        gainNode.value.disconnect()
      }
      if (analyserNode.value) {
        analyserNode.value.disconnect()
      }
      const nextGain = ctx.createGain()
      const nextAnalyser = ctx.createAnalyser()
      nextAnalyser.fftSize = 64
      nextAnalyser.smoothingTimeConstant = 0.78
      nextGain.gain.value = isMuted.value ? 0 : volume.value
      nextGain.connect(nextAnalyser)
      nextAnalyser.connect(ctx.destination)
      gainNode.value = nextGain
      analyserNode.value = nextAnalyser

      console.log('[useStreamingPlayer] Starting audio stream:', urls.mp3)
      await streamAudio(urls.mp3, files.mp3, signal)
      if (signal.aborted) return

      const decodedBuffer = audioBuffer.value as AudioBuffer | null
      if (!isStreamComplete && decodedBuffer) {
        const ratio = mp3DownloadProgress.value.totalBytes
          ? mp3DownloadProgress.value.downloadedBytes / mp3DownloadProgress.value.totalBytes
          : 1
        duration.value = decodedBuffer.duration * ratio
      }

      currentLesson.value = {
        name,
        version,
        title: name,
        albumName: version,
        duration: duration.value
      }

      const currentBookLessons = getBookLessons(version)
      const currentIndex = currentBookLessons.findIndex(lesson => lesson.fileName === name)
      hasPrevLesson.value = currentIndex > 0
      hasNextLesson.value = currentIndex >= 0 && currentIndex < currentBookLessons.length - 1

      offset = 0
      currentTime.value = 0
      currentLineIndex.value = -1
      currentSentenceIndex = -1
      sentenceLoopCount = 0

      // 标记音频就绪并自动播放
      audioReady.value = true
      play()

      console.log('[useStreamingPlayer] loadLesson completed successfully')
    } catch (err) {
      if (signal.aborted) return
      console.error('[useStreamingPlayer] loadLesson failed:', err)
      state.value = StreamingPlayerState.ERROR
      error.value = err instanceof Error ? err.message : '未知错误'
      throw err
    } finally {
      if (abortController === localAbortController) {
        isLoading.value = false
        console.log('[useStreamingPlayer] loadLesson finished, isLoading:', isLoading.value, 'state:', state.value)
        abortController = null
      }
    }
  }

  const retryLoad = (): void => {
    if (currentLessonName && currentVersion) {
      loadLesson(currentLessonName, currentVersion)
    }
  }

  const nextLesson = (): void => {
    if (!currentLessonName) return

    const lessons = getBookLessons(currentVersion)
    const currentIndex = lessons.findIndex(lesson => lesson.fileName === currentLessonName)
    if (currentIndex >= 0 && currentIndex < lessons.length - 1) {
      loadLesson(lessons[currentIndex + 1].fileName, currentVersion)
    }
  }

  const prevLesson = (): void => {
    if (!currentLessonName) return

    const lessons = getBookLessons(currentVersion)
    const currentIndex = lessons.findIndex(lesson => lesson.fileName === currentLessonName)
    if (currentIndex > 0) {
      loadLesson(lessons[currentIndex - 1].fileName, currentVersion)
    }
  }

  const updateCacheStats = async (): Promise<void> => {
    try {
      const files = await listFiles()
      cacheStats.value = summarizeCacheFiles(files, config.cacheMaxSize)
    } catch (err) {
      console.error('[useStreamingPlayer] Failed to update cache stats:', err)
    }
  }

  const clearCache = async (): Promise<void> => {
    try {
      await opfsClearCache()
      cacheStats.value = {
        usedSize: 0,
        maxSize: config.cacheMaxSize,
        fileCount: 0,
        files: []
      }
      console.log('[useStreamingPlayer] Cache cleared successfully')
    } catch (err) {
      console.error('[useStreamingPlayer] Failed to clear cache:', err)
      throw err
    }
  }

  const setCacheMaxSize = (bytes: number): void => {
    config.cacheMaxSize = bytes
    cacheStats.value = {
      ...cacheStats.value,
      maxSize: bytes
    }
  }

  const slowTypes = ['slow-2g', '2g', '3g']
  let networkConnection: NetworkInformation | null = null

  const handleConnectionChange = (): void => {
    const effectiveType = networkConnection?.effectiveType ?? ''
    isSlowNetwork.value = slowTypes.includes(effectiveType)
  }

  const handleOnline = (): void => {
    isOnline.value = true
  }

  const handleOffline = (): void => {
    isOnline.value = false
  }

  const checkNetworkStatus = (): void => {
    isOnline.value = navigator.onLine

    const nav = navigator as NavigatorWithConnection
    if (nav.connection) {
      networkConnection = nav.connection
      handleConnectionChange()
      networkConnection.addEventListener('change', handleConnectionChange)
    }
  }

  const destroy = (): void => {
    if (isPlaying.value) pause()
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }
    if (bufferCheckTimer) {
      clearTimeout(bufferCheckTimer)
      bufferCheckTimer = null
    }
    if (sourceNode.value) stopCurrentSource()
    if (gainNode.value) {
      gainNode.value.disconnect()
      gainNode.value = null
    }
    if (analyserNode.value) {
      analyserNode.value.disconnect()
      analyserNode.value = null
    }
    if (streamReader) {
      streamReader.cancel()
      streamReader = null
    }
    if (audioContext.value) {
      audioContext.value.close()
      audioContext.value = null
    }
    if (abortController) {
      abortController.abort()
      abortController = null
    }
    if (pendingRetry) {
      clearTimeout(pendingRetry)
      pendingRetry = null
    }
    if (userScrollResumeTimer) {
      clearTimeout(userScrollResumeTimer)
      userScrollResumeTimer = null
    }
    if (programmaticScrollTimer) {
      clearTimeout(programmaticScrollTimer)
      programmaticScrollTimer = null
    }
    unbindScrollPause(lyricsContainerRef.value)
    terminateOPFS()
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    networkConnection?.removeEventListener('change', handleConnectionChange)
    networkConnection = null
    playerInstance = null
  }

  checkNetworkStatus()

  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)

  return {
    state,
    currentTime,
    duration,
    isPlaying,
    isLoading,
    isBuffering,
    error,
    volume,
    isMuted,
    playbackRate,
    playMode,
    analyserNode,
    lrcLines,
    currentLineIndex,
    currentLine,
    progress,
    audioReady,
    formattedCurrentTime,
    formattedDuration,
    mp3DownloadProgress,
    lrcDownloadProgress,
    isOnline,
    isSlowNetwork,
    currentLesson,
    hasNextLesson,
    hasPrevLesson,
    bufferProgress,
    cacheStats,
    play,
    pause,
    resume,
    seek,
    togglePlay,
    setVolume,
    toggleMute,
    setPlaybackRate,
    setPlayMode,
    cyclePlayMode,
    destroy,
    loadLesson,
    retryLoad,
    nextLesson,
    prevLesson,
    playSentence,
    clearCache,
    setCacheMaxSize,
    settings,
    lyricsContainerRef,
    bindScrollPause,
    unbindScrollPause
  }
}

export function useStreamingPlayer(options: PlayerOptions = {}): StreamingPlayerReturn {
  if (!playerInstance) {
    playerInstance = createStreamingPlayer(options)
  }
  return playerInstance
}
