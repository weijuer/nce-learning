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
      await ctx.resume()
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
    if (!audioContext.value || !isPlaying.value || isBuffering.value) return

    const now = audioContext.value.currentTime
    const elapsed = (now - startTime) * playbackRate.value + offset
    const maxPlayable = isStreamComplete
      ? duration.value
      : Math.min(duration.value, bufferedUntilTime || duration.value)
    currentTime.value = Math.min(elapsed, maxPlayable)

    updateCurrentLine(currentTime.value)

    animationId = requestAnimationFrame(updateTime)
  }

  const scheduleNextBufferCheck = (generation = playbackSession.current): void => {
    if (!playbackSession.isCurrent(generation) || isStreamComplete) return
    if (!isPlaying.value && !isBuffering.value) return

    const bufferAhead = bufferedUntilTime - currentTime.value
    const lowWatermark = 0.6
    const resumeWatermark = Math.min(config.bufferThreshold, 2.5)

    if (bufferAhead < lowWatermark && !isBuffering.value) {
      isBuffering.value = true
      state.value = StreamingPlayerState.BUFFERING
      if (audioContext.value && isPlaying.value) {
        const elapsed = (audioContext.value.currentTime - startTime) * playbackRate.value + offset
        offset = Math.min(elapsed, bufferedUntilTime || elapsed)
        currentTime.value = offset
      }
      stopCurrentSource(false)
      isPlaying.value = false
      if (animationId) {
        cancelAnimationFrame(animationId)
        animationId = null
      }
    }

    if (bufferAhead >= resumeWatermark && isBuffering.value) {
      isBuffering.value = false
      if (state.value === StreamingPlayerState.BUFFERING) {
        state.value = StreamingPlayerState.PLAYING
        resume()
      }
    }

    if (bufferCheckTimer) {
      clearTimeout(bufferCheckTimer)
    }
    bufferCheckTimer = setTimeout(() => scheduleNextBufferCheck(generation), 400)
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


    // 计算采样点
    const startSample = Math.floor(startOffset * buffer.sampleRate)
    const endSample = Math.floor(actualEnd * buffer.sampleRate)
    const sampleCount = endSample - startSample
    
    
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


    const source = ctx.createBufferSource()
    source.buffer = segmentBuffer
    source.playbackRate.value = playbackRate.value

    // 确保连接到音频输出
    if (gainNode.value) {
      source.connect(gainNode.value)
    } else {
      source.connect(ctx.destination)
    }

    source.onended = () => {

      if (!playbackSession.isCurrent(generation)) {
        return
      }
      
      if (!isPlaying.value) {
        return
      }

      if (settings.enableSentenceLoop && lrcLines.value.length > 0) {
        const idx =
          currentSentenceIndex >= 0
            ? currentSentenceIndex
            : lrcLines.value.findLastIndex(line => line.time <= startOffset + 0.05)
        const targetLine = idx >= 0 ? lrcLines.value[idx] : null

        if (targetLine) {
          const maxLoops = Math.max(1, settings.sentenceLoopCount || 1)
          sentenceLoopCount += 1

          if (sentenceLoopCount < maxLoops) {
            currentSentenceIndex = idx
            schedulePlayFrom(targetLine.time)
            return
          }

          // 达到本句循环次数后重置，再根据设置决定继续播放还是暂停
          sentenceLoopCount = 0
          currentSentenceIndex = -1
          if (!settings.continueAfterLoop) {
            isPlaying.value = false
            state.value = StreamingPlayerState.PAUSED
            offset = targetLine.time
            currentTime.value = targetLine.time
            if (animationId) {
              cancelAnimationFrame(animationId)
              animationId = null
            }
            return
          }
        }
      }

      if (!isStreamComplete) {
        const newOffset = startOffset + segmentDuration
        if (newOffset < bufferedUntilTime) {
          schedulePlayFrom(newOffset)
        } else if (!isBuffering.value) {
          offset = Math.min(newOffset, bufferedUntilTime || newOffset)
          currentTime.value = offset
          isBuffering.value = true
          isPlaying.value = false
          state.value = StreamingPlayerState.BUFFERING
          if (animationId) {
            cancelAnimationFrame(animationId)
            animationId = null
          }
          scheduleNextBufferCheck(generation)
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

    sourceNode.value = createSourceNode(fromTime, endOffset, generation)
    if (!sourceNode.value) {
      console.error('[useStreamingPlayer] schedulePlayFrom: failed to create source node')
      return
    }

    const ctx = audioContext.value
    startTime = ctx.currentTime
    offset = fromTime
    isBuffering.value = false
    
    sourceNode.value.start(0)

    animationId = requestAnimationFrame(updateTime)
  }

  const play = async (fromTime?: number): Promise<void> => {
    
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

    if (currentTime.value >= duration.value && duration.value > 0) {
      offset = 0
      currentTime.value = 0
      currentLineIndex.value = -1
      currentSentenceIndex = -1
      sentenceLoopCount = 0
    }

    const playTime = fromTime !== undefined ? fromTime : offset
    
    const nextSentenceIndex = lrcLines.value.findIndex(line => line.time > playTime)
    const endOffset = nextSentenceIndex >= 0 ? lrcLines.value[nextSentenceIndex].time : undefined

    sourceNode.value = createSourceNode(playTime, endOffset, generation)
    if (!sourceNode.value) {
      console.error('[useStreamingPlayer] Failed to create source node')
      return
    }

    startTime = ctx.currentTime
    isPlaying.value = true
    isBuffering.value = false
    state.value = StreamingPlayerState.PLAYING
    offset = playTime

    sourceNode.value.start(0)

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
    const wasPlaying = isPlaying.value || isBuffering.value

    if (isPlaying.value) {
      pause()
    }

    offset = newTime
    currentTime.value = newTime
    currentSentenceIndex = -1
    sentenceLoopCount = 0

    if (wasPlaying) {
      if (!isStreamComplete && audioBuffer.value && newTime >= bufferedUntilTime - 0.1) {
        isBuffering.value = true
        isPlaying.value = false
        state.value = StreamingPlayerState.BUFFERING
        scheduleNextBufferCheck(playbackSession.next())
      } else {
        play(newTime)
      }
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

    // 若目标句尚未缓冲到，则进入缓冲等待并在下载到达后自动续播
    if (!isStreamComplete && audioBuffer.value && line.time >= bufferedUntilTime - 0.1) {
      isBuffering.value = true
      isPlaying.value = false
      state.value = StreamingPlayerState.BUFFERING
      scheduleNextBufferCheck(playbackSession.current)
      return
    }

    void play(line.time)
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

    try {
      const exists = await fileExists(fileName)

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
      const response = await fetchWithRetry(url, {}, config.maxRetries, signal)
      const text = await response.text()
      const encoded = new TextEncoder().encode(text)
      const bufferForCache = encoded.buffer.slice(0)
      const bufferForReturn = encoded.buffer.slice(0)

      try {
        await cacheFile(fileName, bufferForCache)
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

  const streamAudio = async (
    url: string,
    fileName: string,
    signal?: AbortSignal,
    onFirstPlayable?: () => void
  ): Promise<void> => {
    await ensureContextRunning()
    let hasTriggeredPlayable = false
    const notifyFirstPlayable = () => {
      if (hasTriggeredPlayable || signal?.aborted) return
      hasTriggeredPlayable = true
      audioReady.value = true
      isLoading.value = false
      if (onFirstPlayable) {
        onFirstPlayable()
      }
    }

    try {
      const exists = await fileExists(fileName)

      if (exists) {
        const buffer = await readFile(fileName)
        if (signal?.aborted) return

        audioBuffer.value = await getContext().decodeAudioData(buffer)
        if (signal?.aborted) return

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
        notifyFirstPlayable()
        await updateCacheStats()

        return
      }
    } catch (cacheError) {
      console.error('[useStreamingPlayer] Error reading from cache:', cacheError)
    }

    mp3DownloadProgress.value = {
      status: DownloadStatus.DOWNLOADING,
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      fileName,
      retryCount: 0
    }

    const firstDecodeThreshold = 96 * 1024
    const progressiveDecodeStep = 256 * 1024
    const minStartPlaySeconds = Math.min(config.bufferThreshold, 3)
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
            break
          }

          downloadBuffer.push(value)
          totalDownloadedBytes += value.length

          mp3DownloadProgress.value.downloadedBytes = totalDownloadedBytes
          mp3DownloadProgress.value.progress = totalBytes
            ? Math.round((totalDownloadedBytes / totalBytes) * 100)
            : Math.min(99, (totalDownloadedBytes / 1024 / 1024) * 10)

          const requiredStep = hasTriggeredPlayable ? progressiveDecodeStep : firstDecodeThreshold
          if (totalDownloadedBytes - lastDecodedBytes >= requiredStep) {
            lastDecodedBytes = totalDownloadedBytes
            const totalBuffer = concatChunks(downloadBuffer, totalDownloadedBytes)

            try {
              const decoded = await getContext().decodeAudioData(totalBuffer.buffer.slice(0))
              if (signal?.aborted) return
              audioBuffer.value = decoded
              const ratio = totalBytes > 0 ? totalDownloadedBytes / totalBytes : 0
              // decoded.duration 就是当前已下载片段的真实可播时长
              bufferedUntilTime = decoded.duration
              if (totalBytes > 0 && ratio > 0.02) {
                duration.value = Math.max(decoded.duration, decoded.duration / ratio)
                bufferProgress.value = Math.min(100, ratio * 100)
              } else {
                duration.value = Math.max(duration.value, decoded.duration)
              }

              if (!hasTriggeredPlayable && bufferedUntilTime >= minStartPlaySeconds) {
                notifyFirstPlayable()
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
          notifyFirstPlayable()
        } catch (e) {
          console.warn('[useStreamingPlayer] Final decodeAudioData failed:', e)
        }

        try {
          await cacheFile(fileName, finalCacheBuffer)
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

    // 彻底清理旧资源，防止残留状态干扰
    if (isPlaying.value) {
      pause()
    }
    isPlaying.value = false
    audioBuffer.value = null
    stopCurrentSource()

    if (abortController) {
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


      currentLessonName = name
      currentVersion = version

      // 先行更新课程元信息，让播放器界面立刻渲染出来
      currentLesson.value = {
        name,
        version,
        title: name,
        albumName: version,
        duration: 0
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

      const basePath = `${config.basePath}/${version}`
      const files = {
        mp3: `${name}.mp3`,
        lrc: `${name}.lrc`
      }

      const urls = {
        mp3: `${basePath}/${name}.mp3`,
        lrc: `${basePath}/${name}.lrc`
      }

      const lrcBuffer = await downloadLRC(urls.lrc, files.lrc, signal)
      if (signal.aborted) return

      const lrcText = new TextDecoder('utf-8').decode(lrcBuffer)
      lrcLines.value = parseBilingualLRC(lrcText)
      // 字幕就绪立即结束 loading 状态，用户可先看课文，音频后台边下边播
      isLoading.value = false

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

      // 首段解码就绪立即开始播放，其余部分后台续传与缓存
      await streamAudio(urls.mp3, files.mp3, signal, () => {
        if (signal.aborted) return
        if (currentLesson.value) {
          currentLesson.value = { ...currentLesson.value, duration: duration.value }
        }
        play(0)
      })
      if (signal.aborted) return

      if (currentLesson.value) {
        currentLesson.value = { ...currentLesson.value, duration: duration.value }
      }
      audioReady.value = true

    } catch (err) {
      if (signal.aborted) return
      console.error('[useStreamingPlayer] loadLesson failed:', err)
      state.value = StreamingPlayerState.ERROR
      error.value = err instanceof Error ? err.message : '未知错误'
      throw err
    } finally {
      if (abortController === localAbortController) {
        isLoading.value = false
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
