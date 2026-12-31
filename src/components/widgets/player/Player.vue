<template>
  <div class="player-container" :class="{ 'is-loading': isLoading, 'is-buffering': isBuffering, 'is-embedded': props.embedded }">
    <!-- 网络状态提示 -->
    <div v-if="!isOnline" class="network-warning offline">
      <span class="warning-icon">⚠️</span>
      <span>您已离线，请检查网络连接</span>
    </div>
    <div v-else-if="isSlowNetwork" class="network-warning slow">
      <span class="warning-icon">📶</span>
      <span>当前网络较慢，可能影响加载速度</span>
    </div>

    <!-- 加载状态 -->
    <div v-if="isLoading" class="loading-overlay">
      <div class="loading-content">
        <div class="loading-spinner">
          <div class="spinner-ring"></div>
        </div>
        <div class="loading-text">
          <h3>Loading Resources</h3>
          <p>Loading [{{ displayName }}]...</p>
        </div>

        <div class="download-progress-container">
          <div class="progress-item">
            <div class="progress-header">
              <span class="progress-label">Audio</span>
              <span class="progress-percentage">{{ mp3DownloadProgress.progress }}%</span>
            </div>
            <div class="progress-bar">
              <div
                class="progress-fill"
                :class="mp3DownloadProgress.status.toLowerCase()"
                :style="{ width: mp3DownloadProgress.progress + '%' }"
              ></div>
            </div>
            <span v-if="mp3DownloadProgress.status === 'retrying'" class="retry-text">
              {{ mp3DownloadProgress.error }}
            </span>
          </div>

          <div class="progress-item">
            <div class="progress-header">
              <span class="progress-label">Lyrics</span>
              <span class="progress-percentage">{{ lrcDownloadProgress.progress }}%</span>
            </div>
            <div class="progress-bar">
              <div
                class="progress-fill"
                :class="lrcDownloadProgress.status.toLowerCase()"
                :style="{ width: lrcDownloadProgress.progress + '%' }"
              ></div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 缓冲状态 -->
    <div v-if="isBuffering" class="buffering-overlay">
      <div class="buffering-content">
        <div class="buffering-spinner"></div>
        <span class="buffering-text">缓冲中... {{ Math.round(bufferProgress) }}%</span>
      </div>
    </div>

    <!-- 错误卡片 -->
    <div v-if="error" class="error-card">
      <div class="error-icon">⚠️</div>
      <div class="error-content">
        <h4>Loading Error</h4>
        <p>{{ error }}</p>
        <button class="retry-btn" @click="retryLoad">重试</button>
      </div>
    </div>

    <!-- 主内容区域 -->
    <div v-if="!isLoading && !error" class="player-content">
      <!-- 顶部工具栏：仅展示课程身份、状态、进度与设置 -->
      <div class="top-bar">
        <div class="lesson-info">
          <div class="lesson-info__meta">
            <span class="lesson-badge">{{ displayVersion }}</span>
            <span class="lesson-status-dot" :class="{ online: mp3DownloadProgress.status === 'completed' }">{{ resourceStatusText }}</span>
          </div>
          <span class="lesson-title">{{ lessonTitle }}</span>
        </div>

        <div class="top-bar__right">
          <div
            class="top-progress-ring"
            :style="{ '--progress-deg': `${Math.round(lineCompletionPercent * 3.6)}deg` }"
            :title="`学习进度 ${lineCompletionPercent}%`"
          >
            <div class="top-progress-ring__inner">
              <strong>{{ lineCompletionPercent }}%</strong>
            </div>
          </div>
          <button
            type="button"
            class="nav-btn settings-icon-btn"
            @click="showSettings = true"
            aria-label="播放器设置"
            title="播放器设置"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
          </button>
          <button
            v-if="props.embedded"
            type="button"
            class="nav-btn close-sheet-btn"
            @click="emit('close')"
            aria-label="收起播放器"
            title="收起播放器"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>
        </div>
      </div>

      <section class="learning-mode-bar" aria-label="学习模式">
        <div class="mode-segmented" role="tablist" aria-label="学习模式切换">
          <button
            v-for="mode in learningModes"
            :key="mode.id"
            type="button"
            role="tab"
            :aria-selected="studyMode === mode.id"
            class="mode-tab"
            :class="{ active: studyMode === mode.id }"
            @click="studyMode = mode.id"
          >
            <span>{{ mode.label }}</span>
            <small>{{ mode.description }}</small>
          </button>
        </div>
      </section>

      <!-- 播放器布局 -->
      <div class="player-layout">
        <aside class="layout-sidebar">
          <div class="album-panel">
            <div
              class="album-cover"
              @click="handleCoverClick"
              role="button"
              tabindex="0"
              :aria-label="isPlaying ? '暂停播放' : '开始播放'"
              @keydown.enter.prevent="handleCoverClick"
              @keydown.space.prevent="handleCoverClick"
            >
              <SoundVisualizer :is-playing="isPlaying" :mode="currentVizMode" :analyser="analyserNode" />
            </div>
            <div class="album-meta">
              <span class="album-version">{{ displayVersion }}</span>
              <span class="album-title">{{ lessonTitle }}</span>
            </div>
            <div class="viz-switcher" aria-label="音波效果切换">
              <button
                v-for="opt in vizOptions"
                :key="opt.id"
                type="button"
                class="viz-pill"
                :class="{ active: currentVizMode === opt.id }"
                :title="opt.label"
                @click="selectVizMode(opt.id)"
              >
                {{ opt.label }}
              </button>
              <button
                type="button"
                class="viz-pill"
                title="随机切换音波效果"
                @click="randomizeVizMode"
              >
                随机
              </button>
            </div>
          </div>

          <div class="progress-panel">
            <div
              class="study-ring"
              :style="{ '--progress-deg': `${Math.round(lineCompletionPercent * 3.6)}deg` }"
            >
              <div class="study-ring__inner">
                <strong>{{ lineCompletionPercent }}%</strong>
                <span>进度</span>
              </div>
            </div>
            <div class="stats-grid">
              <div class="cache-item">
                <span class="cache-label">跟读得分</span>
                <span class="cache-value">{{ lastPronunciationScore || '--' }}</span>
              </div>
              <div class="cache-item">
                <span class="cache-label">缓存状态</span>
                <span class="cache-value">{{ mp3DownloadProgress.status === 'completed' ? '已离线' : '在线' }}</span>
              </div>
            </div>
          </div>
        </aside>

        <div class="layout-main">
          <!-- 点词查词卡片 -->
          <WordLookupSheet
            :entry="lookupEntry"
            :loading="lookupLoading"
            :saved="lookupEntry ? isWordSaved(lookupEntry.word) : false"
            @close="closeWordLookup"
            @speak="entry => playWordAudio(entry.word, entry.audioUrl)"
            @toggle-save="entry => toggleSaveWord(entry, displayVersion, displayName)"
          />

          <!-- 仅在跟读/听写模式下显示大字聚焦句，精听/选读模式直接聚焦高亮列表行，避免重复 -->
          <div v-if="studyMode === 'shadowing' || studyMode === 'dictation'" class="current-lyric-panel" @click="handleLyricPanelClick">
            <div class="current-lyric-text">{{ displayCurrentLineText }}</div>
            <div v-if="showTranslation && currentLineTranslation && !blindListening && studyMode !== 'dictation'" class="current-lyric-translation">
              {{ currentLineTranslation }}
            </div>
            <div v-if="!isPlaying" class="tap-hint">点击此处或播放键开始学习</div>
          </div>

          <VocabPanel
            v-if="studyMode === 'vocab'"
            :version="displayVersion"
            :lesson-name="displayName"
            :lrc-lines="lrcLines"
            @lookup-word="handleLookupWord"
          />

          <!-- 模式快捷操作 / 训练面板 -->
          <section v-else-if="studyMode === 'shadowing'" class="training-panel" aria-label="跟读练习">
            <div class="training-header">
              <h3>逐句跟读</h3>
              <p>{{ speechRecognitionSupported ? '先听示范再跟读，录音时自动暂停原声，支持实时识别评分与回放对比。' : '当前浏览器不支持语音识别，已启用录音回放与自评模式。' }}</p>
            </div>
            <div class="training-actions">
              <button type="button" @click="playCurrentSentence">播放示范</button>
              <button type="button" class="primary-action" :class="{ recording: isRecording }" @click="toggleRecording">
                {{ isRecording ? '结束并评分' : '开始跟读' }}
              </button>
              <button v-if="recordedAudioUrl" type="button" @click="playRecordedAudio">
                {{ isPlayingRecording ? '停止回放' : '回放录音' }}
              </button>
            </div>
            <div v-if="!speechRecognitionSupported && recordedAudioUrl" class="self-score-bar" aria-label="朗读自评">
              <span>自评打分</span>
              <button v-for="score in [60, 75, 90, 100]" :key="score" type="button" class="quick-chip" @click="applyManualScore(score)">
                {{ score }} 分
              </button>
            </div>
            <div class="score-strip">
              <span>{{ isRecording ? '正在识别...' : '识别结果' }}</span>
              <strong>{{ recordingError || spokenTranscript || '点击「开始跟读」并朗读当前句' }}</strong>
              <b>{{ lastPronunciationScore || '--' }}</b>
            </div>
          </section>

          <section v-else-if="studyMode === 'reading'" class="training-panel" aria-label="选读朗读评分">
            <div class="training-header">
              <h3>选读与朗读评分</h3>
              <p>点击任意句子点读理解，或点击「朗读评分」对当前句进行发音检测与完成打卡。</p>
            </div>
            <div class="training-actions">
              <button type="button" @click="playCurrentSentence">点读当前句</button>
              <button type="button" class="primary-action" :class="{ recording: isRecording }" @click="toggleRecording">
                {{ isRecording ? '结束并评分' : '朗读评分' }}
              </button>
              <button v-if="recordedAudioUrl" type="button" @click="playRecordedAudio">
                {{ isPlayingRecording ? '停止回放' : '回放录音' }}
              </button>
            </div>
            <div v-if="!speechRecognitionSupported && recordedAudioUrl" class="self-score-bar" aria-label="朗读自评">
              <span>自评打分</span>
              <button v-for="score in [60, 75, 90, 100]" :key="score" type="button" class="quick-chip" @click="applyManualScore(score)">
                {{ score }} 分
              </button>
            </div>
            <div class="score-strip">
              <span>{{ isRecording ? '正在识别...' : '朗读评分' }}</span>
              <strong>{{ recordingError || spokenTranscript || '等待朗读评测' }}</strong>
              <b>{{ lastPronunciationScore || '--' }}</b>
            </div>
          </section>

          <section v-else-if="studyMode === 'dictation'" class="training-panel" aria-label="听写训练">
            <div class="training-header">
              <h3>听写训练</h3>
              <p>已隐藏原文，提交后即时比对当前句。</p>
            </div>
            <textarea v-model="dictationText" placeholder="输入你听到的这一句英文"></textarea>
            <div class="training-actions">
              <button type="button" @click="playCurrentSentence">重听本句</button>
              <button type="button" class="primary-action" @click="submitDictation">提交听写</button>
            </div>
            <div class="score-strip">
              <span>听写得分</span>
              <strong>{{ dictationFeedback || '完成后显示反馈' }}</strong>
              <b>{{ dictationScore || '--' }}</b>
            </div>
          </section>

          <div v-else class="quick-chip-bar" aria-label="学习快捷开关">
            <button
              type="button"
              class="quick-chip"
              :class="{ active: settings.enableSentenceLoop }"
              @click="settings.enableSentenceLoop = !settings.enableSentenceLoop"
            >
              单句循环
            </button>
            <button
              type="button"
              class="quick-chip"
              :class="{ active: showTranslation }"
              @click="showTranslation = !showTranslation"
            >
              双语字幕
            </button>
            <button
              type="button"
              class="quick-chip"
              :class="{ active: blindListening }"
              @click="blindListening = !blindListening"
            >
              盲听隐藏
            </button>
          </div>

          <!-- 歌词滚动区域 -->
          <div
            v-if="studyMode !== 'vocab'"
            class="lyrics-scroll"
            ref="lyricsContainerRef"
            :class="{ obscured: blindListening || studyMode === 'dictation' }"
          >
            <div
              v-for="(line, index) in lrcLines"
              :key="index"
              class="lyric-line"
              :class="{
                active: index === currentLineIndex,
                completed: currentProgress?.completedLines.includes(index)
              }"
              @click="handleLineClick(index)"
            >
              <span class="lyric-index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
              <div class="lyric-body">
                <div class="lyric-row-top">
                  <span v-if="blindListening || studyMode === 'dictation'" class="lyric-en">••••••••••</span>
                  <span v-else-if="studyMode === 'reading'" class="lyric-en lyric-en--interactive">
                    <template v-for="(token, tIdx) in tokenizeEnglishLine(line.textEn)" :key="tIdx">
                      <button
                        v-if="token.isWord"
                        type="button"
                        class="lyric-word-btn"
                        :class="{
                          'is-vocab': lessonVocabWordSet.has(token.cleanWord),
                          'is-saved': isWordSaved(token.cleanWord)
                        }"
                        @click.stop="handleLookupWord(token.cleanWord)"
                      >{{ token.text }}</button>
                      <template v-else>{{ token.text }}</template>
                    </template>
                  </span>
                  <span v-else class="lyric-en">
                    <template v-for="(token, tIdx) in tokenizeEnglishLine(line.textEn)" :key="tIdx">
                      <mark
                        v-if="token.isWord && (lessonVocabWordSet.has(token.cleanWord) || isWordSaved(token.cleanWord))"
                        class="lyric-vocab-highlight"
                        :class="{ 'is-saved': isWordSaved(token.cleanWord) }"
                        @click.stop="handleLookupWord(token.cleanWord)"
                      >{{ token.text }}</mark>
                      <template v-else>{{ token.text }}</template>
                    </template>
                  </span>
                  <span class="lyric-time" aria-hidden="true">{{ formatTime(line.time) }}</span>
                </div>
                <span v-if="showTranslation && line.textZh && !blindListening && studyMode !== 'dictation'" class="lyric-zh">{{ line.textZh }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部控制栏 -->
      <div class="bottom-bar">
        <div class="progress-section">
          <span class="time-display">{{ formattedCurrentTime }}</span>
          <div class="progress-bar-container" @click="handleProgressClick">
            <div class="progress-track">
              <div class="progress-buffered" :style="{ width: bufferProgress + '%' }"></div>
              <div class="progress-fill" :style="{ width: progress + '%' }"></div>
              <div class="progress-thumb" :style="{ left: progress + '%' }"></div>
            </div>
          </div>
          <span class="time-display">{{ formattedDuration }}</span>
        </div>

        <div class="controls-section">
          <div class="controls-group controls-group--left">
            <button
              type="button"
              class="control-btn"
              @click="cyclePlayMode"
              :aria-label="`播放模式：${PLAY_MODE_LABELS[playMode]}`"
              :title="PLAY_MODE_LABELS[playMode]"
            >
              <svg v-if="playMode === 'single-loop'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="17 1 21 5 17 9"></polyline>
                <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                <polyline points="7 23 3 19 7 15"></polyline>
                <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
                <text x="12" y="15" text-anchor="middle" font-size="8" fill="currentColor" stroke="none" font-weight="700">1</text>
              </svg>
              <svg v-else-if="playMode === 'shuffle'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="16 3 21 3 21 8"></polyline>
                <line x1="4" y1="20" x2="21" y2="3"></line>
                <polyline points="21 16 21 21 16 21"></polyline>
                <line x1="15" y1="15" x2="21" y2="21"></line>
                <line x1="4" y1="4" x2="9" y2="9"></line>
              </svg>
              <svg v-else-if="playMode === 'list-loop'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="17 1 21 5 17 9"></polyline>
                <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                <polyline points="7 23 3 19 7 15"></polyline>
                <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
              </svg>
              <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="13 6 19 12 13 18"></polyline>
              </svg>
            </button>
            <button
              type="button"
              class="control-btn"
              @click="toggleMute"
              :aria-label="isMuted ? '取消静音' : '静音'"
              :title="isMuted ? '取消静音' : '静音'"
            >
              <svg v-if="isMuted" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <line x1="1" y1="1" x2="23" y2="23"></line>
                <path d="M11 5L6 9H2v6h4l5 4V5z"></path>
              </svg>
              <svg v-else xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
              </svg>
            </button>
            <div class="volume-control">
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                :value="volume"
                aria-label="音量"
                @input="handleVolumeChange"
                class="volume-slider"
              />
            </div>
          </div>

          <div class="controls-group controls-group--center">
            <button
              type="button"
              class="control-btn"
              @click="prevLesson"
              :disabled="!hasPrevLesson"
              aria-label="上一课"
              title="上一课"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="19 20 9 12 19 4 19 20"></polygon>
                <rect x="5" y="4" width="3" height="16"></rect>
              </svg>
            </button>

            <button
              type="button"
              class="control-btn"
              @click="playCurrentSentence"
              aria-label="重听当前句"
              title="重听当前句"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="1 4 1 10 7 10"></polyline>
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
              </svg>
            </button>

            <button
              type="button"
              class="play-btn"
              @click="togglePlay"
              :aria-label="isPlaying ? '暂停' : '播放'"
            >
              <svg v-if="isPlaying" xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="4" width="4" height="16"></rect>
                <rect x="14" y="4" width="4" height="16"></rect>
              </svg>
              <svg v-else xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z"></path>
              </svg>
            </button>

            <button
              type="button"
              class="control-btn"
              @click="nextLesson"
              :disabled="!hasNextLesson"
              aria-label="下一课"
              title="下一课"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="5 4 15 12 5 20 5 4"></polygon>
                <rect x="16" y="4" width="3" height="16"></rect>
              </svg>
            </button>
          </div>

          <div class="controls-group controls-group--right">
            <button
              type="button"
              class="speed-pill-btn"
              @click="showSpeedMenu = !showSpeedMenu"
              aria-label="切换播放速度"
              title="播放速度"
            >
              {{ playbackRate }}x
            </button>
          </div>
        </div>

        <!-- 播放速度菜单 -->
        <div v-if="showSpeedMenu" class="speed-menu" role="menu">
          <button
            v-for="speed in playbackRates"
            :key="speed"
            type="button"
            role="menuitem"
            class="speed-option"
            :class="{ active: playbackRate === speed }"
            @click="setPlaybackRate(speed); showSpeedMenu = false"
          >
            {{ speed }}x
          </button>
        </div>
      </div>

      <!-- 设置抽屉 -->
      <w-drawer
        v-model="showSettings"
        position="right"
        width="clamp(280px, 80vw, 400px)"
        title="播放器设置"
        getContainer="body"
        close-on-click-overlay
      >
        <div class="settings-content">
          <!-- 训练设置 -->
          <section class="settings-section">
            <h3 class="settings-section-title">训练设置</h3>
            <label class="settings-item">
              <input type="checkbox" v-model="settings.enableSentenceLoop" />
              <span>句子循环播放</span>
            </label>
            <div v-if="settings.enableSentenceLoop" class="settings-item">
              <span>循环次数:</span>
              <select v-model="settings.sentenceLoopCount">
                <option :value="1">1次</option>
                <option :value="2">2次</option>
                <option :value="3">3次</option>
                <option :value="5">5次</option>
              </select>
            </div>
            <label v-if="settings.enableSentenceLoop" class="settings-item">
              <input type="checkbox" v-model="settings.continueAfterLoop" />
              <span>循环后继续播放</span>
            </label>
            <label class="settings-item">
              <input type="checkbox" v-model="blindListening" />
              <span>盲听模式隐藏字幕</span>
            </label>
          </section>

          <!-- 缓存管理 -->
          <section class="settings-section">
            <h3 class="settings-section-title">缓存管理</h3>
            <div class="cache-usage-box">
              <div class="cache-usage-header">
                <strong>{{ formatFileSize(cacheStats.usedSize) }}</strong>
                <span>上限 {{ formatFileSize(cacheStats.maxSize) }}</span>
              </div>
              <div class="cache-usage-bar" role="progressbar" :aria-valuenow="cacheUsagePercent" aria-valuemin="0" aria-valuemax="100">
                <span :style="{ width: `${cacheUsagePercent}%` }"></span>
              </div>
            </div>
            <div class="settings-item">
              <span class="settings-label">缓存上限</span>
              <select :value="learningSettings.cacheMaxSizeMB" @change="handleCacheLimitChange">
                <option :value="50">50 MB</option>
                <option :value="100">100 MB</option>
                <option :value="200">200 MB</option>
                <option :value="500">500 MB</option>
                <option :value="1024">1 GB</option>
              </select>
            </div>
            <div class="settings-item">
              <span class="settings-label">文件数量</span>
              <span class="settings-value">{{ cacheStats.fileCount }} 个</span>
            </div>
            <div class="settings-item">
              <span class="settings-label">当前课程</span>
              <span class="settings-value">{{ resourceStatusText }}</span>
            </div>
            <button
              type="button"
              class="clear-cache-btn"
              :disabled="isClearingCache"
              @click="handleClearCache"
            >
              {{ isClearingCache ? '正在清空...' : (cacheClearedMessage || '清空全部缓存') }}
            </button>
          </section>

          <!-- 快捷键说明 -->
          <section class="settings-section">
            <h3 class="settings-section-title">快捷键</h3>
            <div class="shortcuts-list">
              <div class="shortcut-item">
                <kbd>空格</kbd>
                <span>播放/暂停</span>
              </div>
              <div class="shortcut-item">
                <kbd>←</kbd>
                <kbd>→</kbd>
                <span>上一课/下一课</span>
              </div>
              <div class="shortcut-item">
                <kbd>↑</kbd>
                <kbd>↓</kbd>
                <span>音量增减</span>
              </div>
              <div class="shortcut-item">
                <kbd>M</kbd>
                <span>静音切换</span>
              </div>
              <div class="shortcut-item">
                <kbd>R</kbd>
                <span>切换播放速度</span>
              </div>
              <div class="shortcut-item">
                <kbd>Home</kbd>
                <span>跳到开头</span>
              </div>
              <div class="shortcut-item">
                <kbd>End</kbd>
                <span>跳到末尾</span>
              </div>
            </div>
          </section>
        </div>
      </w-drawer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { WDrawer } from '@/components/layouts'
import { useStreamingPlayer, PLAY_MODE_LABELS } from 'Composables/useStreamingPlayer'
import { scoreTextSimilarity, type LearningMode, useLearningProgress } from '@/composables/useLearningProgress'
import { formatTime } from '@/utils/common'
import { extractVocabFromLRC, tokenizeEnglishLine } from '@/utils/vocab-generator'
import { useVocab } from '@/composables/useVocab'
import type { VocabEntry } from '@/types'
import VocabPanel from './VocabPanel.vue'
import WordLookupSheet from './WordLookupSheet.vue'
import SoundVisualizer, { type VisualizerStyle } from './SoundVisualizer.vue'

interface Props {
  name?: string
  version?: string
  embedded?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  name: '',
  version: 'NCE1',
  embedded: false
})

const emit = defineEmits<{
  (e: 'lesson-change', payload: { name: string; version: string; title: string }): void
  (e: 'close'): void
}>()

const playbackRates = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0]
const showSpeedMenu = ref(false)
const showSettings = ref(false)
const studyMode = ref<LearningMode>('listening')
const blindListening = ref(false)
const showTranslation = ref(true)
const dictationText = ref('')
const dictationFeedback = ref('')
const dictationScore = ref(0)
const spokenTranscript = ref('')
const recordingError = ref('')
const isRecording = ref(false)
const lastPronunciationScore = ref(0)
const recordedAudioUrl = ref('')
const isPlayingRecording = ref(false)

interface SpeechRecognitionResultEvent {
  results?: ArrayLike<{
    isFinal?: boolean
    0?: { transcript?: string }
  }>
}

interface SpeechRecognitionErrorEvent {
  error?: string
}

interface SpeechRecognitionInstance {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: new () => SpeechRecognitionInstance
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance
}

const getSpeechRecognitionCtor = () => {
  if (typeof window === 'undefined') return undefined
  const win = window as WindowWithSpeechRecognition
  return win.SpeechRecognition || win.webkitSpeechRecognition
}

const speechRecognitionSupported = Boolean(getSpeechRecognitionCtor())
const mediaRecorder = ref<MediaRecorder | null>(null)
const recognition = ref<SpeechRecognitionInstance | null>(null)
let recordedChunks: Blob[] = []
let playbackAudio: HTMLAudioElement | null = null
let latestTranscript = ''
let recognitionPending = false
let scoreFinalized = false
let scoreFallbackTimer: ReturnType<typeof setTimeout> | null = null
let recordingLineIndex = 0
let lastProgressSaveAt = 0

const learningModes: Array<{ id: LearningMode; label: string; description: string }> = [
  { id: 'listening', label: '听读', description: '盲听/变速' },
  { id: 'shadowing', label: '跟读', description: '录音/评分' },
  { id: 'reading', label: '选读', description: '点词/查词' },
  { id: 'dictation', label: '听写', description: '原文比对' },
  { id: 'vocab', label: '单词', description: '词卡/练习' }
]

const vizOptions: Array<{ id: VisualizerStyle; label: string }> = [
  { id: 'bars', label: '柱状' },
  { id: 'ripple', label: '水波' },
  { id: 'wave', label: '声波' },
  { id: 'orbit', label: '光环' }
]
const VIZ_STORAGE_KEY = 'nce-viz-style-v1'
const savedViz = (() => {
  try {
    const val = localStorage.getItem(VIZ_STORAGE_KEY)
    if (val === 'bars' || val === 'ripple' || val === 'wave' || val === 'orbit') return val
  } catch {}
  return 'bars'
})()
const currentVizMode = ref<VisualizerStyle>(savedViz)

const selectVizMode = (mode: VisualizerStyle) => {
  currentVizMode.value = mode
  try {
    localStorage.setItem(VIZ_STORAGE_KEY, mode)
  } catch {}
}

const randomizeVizMode = () => {
  const candidates = vizOptions.map(o => o.id).filter(id => id !== currentVizMode.value)
  const next = candidates[Math.floor(Math.random() * candidates.length)] || 'bars'
  selectVizMode(next)
}

const lookupEntry = ref<VocabEntry | null>(null)
const lookupLoading = ref(false)
const { lookupWord, playWordAudio, isWordSaved, toggleSaveWord } = useVocab()

const lessonVocabWordSet = computed(() => {
  return new Set(extractVocabFromLRC(lrcLines.value, 16).map(item => item.word.toLowerCase()))
})

const handleLookupWord = async (word: string, localWords: VocabEntry[] = []) => {
  lookupLoading.value = true
  lookupEntry.value = null
  try {
    lookupEntry.value = await lookupWord(word, localWords)
  } finally {
    lookupLoading.value = false
  }
}

const closeWordLookup = () => {
  lookupEntry.value = null
  lookupLoading.value = false
}

const {
  clearAllCachedFlags,
  getProgress,
  markLineComplete,
  recordPronunciation,
  settings: learningSettings,
  touchLesson,
  updateLesson,
  updateSettings
} = useLearningProgress()

const isClearingCache = ref(false)
const cacheClearedMessage = ref('')

const {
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
  progress,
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
  togglePlay,
  seek,
  setVolume,
  toggleMute,
  setPlaybackRate,
  cyclePlayMode,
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
} = useStreamingPlayer({
  autoplay: false,
  loop: true,
  volume: 0.7,
  basePath: 'data',
  timeout: 30000,
  maxRetries: 3,
  retryDelay: 2000,
  enableSentenceLoop: true,
  sentenceLoopCount: 3,
  continueAfterLoop: true,
  bufferThreshold: 5,
  maxBufferSize: 5 * 1024 * 1024,
  cacheMaxSize: (learningSettings.value.cacheMaxSizeMB || 500) * 1024 * 1024
})

const cacheUsagePercent = computed(() => {
  if (!cacheStats.value.maxSize) return 0
  return Math.min(100, Math.round((cacheStats.value.usedSize / cacheStats.value.maxSize) * 100))
})

const handleCacheLimitChange = (e: Event) => {
  const mb = Number((e.target as HTMLSelectElement).value) || 500
  updateSettings({ cacheMaxSizeMB: mb })
  setCacheMaxSize(mb * 1024 * 1024)
}

const handleClearCache = async () => {
  if (isClearingCache.value) return
  isClearingCache.value = true
  cacheClearedMessage.value = ''
  try {
    await clearCache()
    clearAllCachedFlags()
    mp3DownloadProgress.value = {
      ...mp3DownloadProgress.value,
      status: 'idle',
      progress: 0,
      downloadedBytes: 0
    }
    lrcDownloadProgress.value = {
      ...lrcDownloadProgress.value,
      status: 'idle',
      progress: 0,
      downloadedBytes: 0
    }
    cacheClearedMessage.value = '已清空缓存'
    setTimeout(() => {
      cacheClearedMessage.value = ''
    }, 2000)
  } finally {
    isClearingCache.value = false
  }
}

const currentLineText = computed(() => {
  if (currentLineIndex.value >= 0 && currentLineIndex.value < lrcLines.value.length) {
    return lrcLines.value[currentLineIndex.value].textEn
  }
  return isPlaying.value ? '' : '点击播放开始学习'
})

const currentLineTranslation = computed(() => {
  if (currentLineIndex.value >= 0 && currentLineIndex.value < lrcLines.value.length) {
    return lrcLines.value[currentLineIndex.value].textZh || ''
  }
  return ''
})

const displayVersion = computed(() => currentLesson.value?.version || props.version)
const displayName = computed(() => currentLesson.value?.name || props.name)
const lessonTitle = computed(() => displayName.value.split('－')[1] || displayName.value)

const displayCurrentLineText = computed(() => {
  if (studyMode.value === 'dictation') {
    return currentLineIndex.value >= 0 ? '正在听写当前句，输入后提交比对' : currentLineText.value
  }
  if (blindListening.value) {
    return currentLineIndex.value >= 0 ? '盲听模式已隐藏原文' : currentLineText.value
  }
  return currentLineText.value
})

const currentProgress = computed(() => getProgress(displayVersion.value, displayName.value))

watch(currentLesson, lesson => {
  if (!lesson?.name) return
  const title = lesson.name.split('－')[1] || lesson.name
  lastPronunciationScore.value = getProgress(lesson.version, lesson.name)?.pronunciationScores.at(-1) || 0
  emit('lesson-change', { name: lesson.name, version: lesson.version, title })
})

const lineCompletionPercent = computed(() => {
  if (!lrcLines.value.length) return 0
  const completed = currentProgress.value?.completedLines.length || 0
  return Math.min(100, Math.round((completed / lrcLines.value.length) * 100))
})

const resourceStatusText = computed(() => {
  if (mp3DownloadProgress.value.status === 'completed' && lrcDownloadProgress.value.status === 'completed') {
    return '可离线学习'
  }
  if (mp3DownloadProgress.value.status === 'downloading') {
    return `边播边缓存 ${mp3DownloadProgress.value.progress}%`
  }
  if (!isOnline.value) {
    return '离线，仅可用已缓存资源'
  }
  return '等待加载'
})

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

const handleLineClick = (index: number) => {
  playSentence(index)
  markLineComplete(displayVersion.value, displayName.value, lessonTitle.value, index)
}

const handleLyricPanelClick = () => {
  if (!isPlaying.value) {
    play(0)
  }
}

const handleCoverClick = () => {
  togglePlay()
}

const handleProgressClick = (e: MouseEvent) => {
  const target = e.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  const x = e.clientX - rect.left
  const percent = x / rect.width
  seek(percent * duration.value)
}

const handleVolumeChange = (e: Event) => {
  const target = e.target as HTMLInputElement
  setVolume(parseFloat(target.value))
}

const playCurrentSentence = () => {
  const index = currentLineIndex.value >= 0 ? currentLineIndex.value : 0
  playSentence(index)
}

const revokeRecordedAudio = () => {
  if (playbackAudio) {
    playbackAudio.pause()
    playbackAudio = null
    isPlayingRecording.value = false
  }
  if (recordedAudioUrl.value) {
    URL.revokeObjectURL(recordedAudioUrl.value)
    recordedAudioUrl.value = ''
  }
}

const clearScoreFallbackTimer = () => {
  if (scoreFallbackTimer) {
    clearTimeout(scoreFallbackTimer)
    scoreFallbackTimer = null
  }
}

const applyManualScore = (score: number) => {
  const targetIndex = currentLineIndex.value >= 0 ? currentLineIndex.value : 0
  lastPronunciationScore.value = score
  spokenTranscript.value = `已完成自评（${score} 分）`
  recordingError.value = ''
  recordPronunciation(displayVersion.value, displayName.value, lessonTitle.value, score)
  if (targetIndex < lrcLines.value.length && score >= 60) {
    markLineComplete(displayVersion.value, displayName.value, lessonTitle.value, targetIndex)
  }
}

const finishRecordingScore = (transcript: string, targetIndex = recordingLineIndex) => {
  if (scoreFinalized) return
  scoreFinalized = true
  clearScoreFallbackTimer()

  const reference = lrcLines.value[targetIndex]?.textEn || ''
  if (!reference) {
    spokenTranscript.value = transcript || '暂无可评测句子'
    return
  }

  const trimmed = transcript.trim()
  if (!trimmed) {
    spokenTranscript.value = speechRecognitionSupported
      ? '未识别到清晰语音，可回放录音或重试'
      : '已保存录音，点击「回放录音」听对比或自评打分'
    return
  }

  const score = scoreTextSimilarity(reference, trimmed)
  spokenTranscript.value = trimmed
  recordingError.value = ''
  lastPronunciationScore.value = score
  recordPronunciation(displayVersion.value, displayName.value, lessonTitle.value, score)
  if (score >= 60) {
    markLineComplete(displayVersion.value, displayName.value, lessonTitle.value, targetIndex)
  }
}

const playRecordedAudio = () => {
  if (!recordedAudioUrl.value) return
  if (isPlayingRecording.value && playbackAudio) {
    playbackAudio.pause()
    isPlayingRecording.value = false
    return
  }

  if (isPlaying.value) pause()
  playbackAudio = new Audio(recordedAudioUrl.value)
  playbackAudio.onended = () => {
    isPlayingRecording.value = false
  }
  playbackAudio.onerror = () => {
    isPlayingRecording.value = false
    recordingError.value = '录音回放失败'
  }
  isPlayingRecording.value = true
  playbackAudio.play().catch(() => {
    isPlayingRecording.value = false
  })
}

const stopRecording = () => {
  if (!isRecording.value) return
  isRecording.value = false

  if (mediaRecorder.value && mediaRecorder.value.state !== 'inactive') {
    mediaRecorder.value.stop()
  }

  if (recognition.value && recognitionPending) {
    try {
      recognition.value.stop()
    } catch {}
    clearScoreFallbackTimer()
    scoreFallbackTimer = setTimeout(() => {
      finishRecordingScore(latestTranscript, recordingLineIndex)
    }, 1200)
  } else if (speechRecognitionSupported) {
    finishRecordingScore(latestTranscript, recordingLineIndex)
  } else {
    finishRecordingScore('', recordingLineIndex)
  }
}

const toggleRecording = async () => {
  if (isRecording.value) {
    stopRecording()
    return
  }

  if (!lrcLines.value.length) {
    recordingError.value = '请先等待字幕加载完成'
    return
  }

  // 录音前暂停原声，避免麦克风录入扬声器声音
  if (isPlaying.value) pause()
  revokeRecordedAudio()
  clearScoreFallbackTimer()

  recordingLineIndex = currentLineIndex.value >= 0 ? currentLineIndex.value : 0
  spokenTranscript.value = ''
  recordingError.value = ''
  latestTranscript = ''
  recordedChunks = []
  scoreFinalized = false
  recognitionPending = false

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前环境不支持麦克风录音，请使用 HTTPS 或 localhost 访问')
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) {
        recordedChunks.push(event.data)
      }
    }
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop())
      if (recordedChunks.length > 0) {
        const mimeType = recorder.mimeType || 'audio/webm'
        const blob = new Blob(recordedChunks, { type: mimeType })
        recordedAudioUrl.value = URL.createObjectURL(blob)
      }
    }
    mediaRecorder.value = recorder
    recorder.start()

    const RecognitionCtor = getSpeechRecognitionCtor()
    if (RecognitionCtor) {
      const speechRecognition = new RecognitionCtor()
      speechRecognition.lang = 'en-US'
      speechRecognition.interimResults = true
      speechRecognition.continuous = false
      speechRecognition.maxAlternatives = 1
      recognitionPending = true

      speechRecognition.onresult = (event: SpeechRecognitionResultEvent) => {
        if (!event.results) return
        const parts: string[] = []
        for (let i = 0; i < event.results.length; i++) {
          const text = event.results[i]?.[0]?.transcript
          if (text) parts.push(text)
        }
        latestTranscript = parts.join(' ').trim()
        spokenTranscript.value = latestTranscript
      }

      speechRecognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        recognitionPending = false
        const errorMap: Record<string, string> = {
          'not-allowed': '麦克风权限被拒绝，请在浏览器设置中允许访问',
          'no-speech': '未检测到语音，请靠近麦克风重试',
          network: '语音识别服务需要网络连接，可回放录音或自评打分'
        }
        if (event.error && event.error !== 'aborted') {
          recordingError.value = errorMap[event.error] || `识别失败：${event.error}`
        }
      }

      speechRecognition.onend = () => {
        recognitionPending = false
        if (!isRecording.value) {
          finishRecordingScore(latestTranscript, recordingLineIndex)
        }
      }

      recognition.value = speechRecognition
      try {
        speechRecognition.start()
      } catch {
        recognitionPending = false
      }
    }

    isRecording.value = true
  } catch (err) {
    recordingError.value = err instanceof Error ? err.message : '无法启动麦克风'
    isRecording.value = false
  }
}

const submitDictation = () => {
  const score = scoreTextSimilarity(currentLineText.value, dictationText.value)
  dictationScore.value = score
  dictationFeedback.value = score >= 85 ? '非常接近原句' : score >= 60 ? '核心意思正确，注意拼写和冠词' : '建议先精听，再逐词补全'
  updateLesson(displayVersion.value, displayName.value, lessonTitle.value, {
    dictationAttempts: (currentProgress.value?.dictationAttempts || 0) + 1,
    mode: 'dictation'
  })
  if (currentLineIndex.value >= 0 && score >= 70) {
    markLineComplete(displayVersion.value, displayName.value, lessonTitle.value, currentLineIndex.value)
  }
}

watch(
  () => props.name,
  newName => {
    if (!newName) return
    if (currentLesson.value?.name === newName && currentLesson.value?.version === props.version) {
      return
    }
    stopRecording()
    revokeRecordedAudio()
    spokenTranscript.value = ''
    recordingError.value = ''
    touchLesson(props.version, newName, newName.split('－')[1] || newName)
    lastPronunciationScore.value = getProgress(props.version, newName)?.pronunciationScores.at(-1) || 0
    loadLesson(newName, props.version)
  }
)

watch(studyMode, (mode, prevMode) => {
  updateLesson(displayVersion.value, displayName.value, lessonTitle.value, { mode })
  if (mode === 'dictation') {
    blindListening.value = true
  } else if (prevMode === 'dictation') {
    blindListening.value = false
  }
})

watch(currentLineIndex, index => {
  if (index >= 0 && studyMode.value === 'reading') {
    markLineComplete(displayVersion.value, displayName.value, lessonTitle.value, index)
  }
})

watch(currentTime, time => {
  if (!isPlaying.value) return
  const now = Date.now()
  if (now - lastProgressSaveAt < 5000) return
  lastProgressSaveAt = now
  updateLesson(displayVersion.value, displayName.value, lessonTitle.value, {
    lastPosition: time,
    totalStudySeconds: (currentProgress.value?.totalStudySeconds || 0) + 5
  })
})

watch(mp3DownloadProgress, progressState => {
  if (progressState.status === 'completed') {
    updateLesson(displayVersion.value, displayName.value, lessonTitle.value, { cached: true })
  }
}, { deep: true })

const handleSpeedMenuClickOutside = (e: MouseEvent) => {
  const target = e.target as HTMLElement
  if (!target.closest('.speed-menu') && !target.closest('.speed-pill-btn')) {
    showSpeedMenu.value = false
  }
}

watch(showSpeedMenu, newVal => {
  if (newVal) {
    document.addEventListener('click', handleSpeedMenuClickOutside)
  } else {
    document.removeEventListener('click', handleSpeedMenuClickOutside)
  }
})

const handleKeydown = (e: KeyboardEvent) => {
  const target = e.target as HTMLElement
  const isInput =
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  
  if (isInput) return

  switch (e.code) {
    case 'Space':
      e.preventDefault()
      togglePlay()
      break
    case 'ArrowLeft':
      e.preventDefault()
      if (hasPrevLesson.value) {
        prevLesson()
      }
      break
    case 'ArrowRight':
      e.preventDefault()
      if (hasNextLesson.value) {
        nextLesson()
      }
      break
    case 'ArrowUp':
      e.preventDefault()
      setVolume(Math.min(1, volume.value + 0.1))
      break
    case 'ArrowDown':
      e.preventDefault()
      setVolume(Math.max(0, volume.value - 0.1))
      break
    case 'KeyM':
      e.preventDefault()
      toggleMute()
      break
    case 'KeyR':
      e.preventDefault()
      const currentRateIndex = playbackRates.indexOf(playbackRate.value)
      const nextRateIndex = (currentRateIndex + 1) % playbackRates.length
      setPlaybackRate(playbackRates[nextRateIndex])
      break
    case 'Home':
      e.preventDefault()
      seek(0)
      break
    case 'End':
      e.preventDefault()
      seek(duration.value)
      break
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
  if (props.name) {
    touchLesson(props.version, props.name, lessonTitle.value)
    loadLesson(props.name, props.version)
  }
})

watch(
  lyricsContainerRef,
  (el, prevEl) => {
    if (prevEl) unbindScrollPause(prevEl)
    if (el) bindScrollPause(el)
  },
  { flush: 'post' }
)

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('click', handleSpeedMenuClickOutside)
  unbindScrollPause(lyricsContainerRef.value)
  stopRecording()
  clearScoreFallbackTimer()
  revokeRecordedAudio()
  updateLesson(displayVersion.value, displayName.value, lessonTitle.value, {
    lastPosition: currentTime.value
  })
})
</script>

<style>
/* Player 使用全局 CSS 变量以支持主题切换 */
.player-container {
  position: relative;
  container-type: inline-size;
  container-name: player;
  min-height: 100%;
  background: var(--color-bg);
  color: var(--color-text);
  box-sizing: border-box;

  &.is-embedded {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: transparent;

    .player-content {
      flex: 1;
      height: 100%;
      min-height: 0;
      border: none;
      border-radius: 0;
      background: transparent;
      overflow: hidden;
    }

    .player-layout {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    .layout-main {
      height: 100%;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-bottom: 4px;
    }

    .lyrics-scroll {
      flex: 1 1 0%;
      min-height: 180px;
      max-height: none;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
  }
}

/* ===== 网络状态 ===== */
.network-warning {
  position: sticky;
  top: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  gap: clamp(6px, 1vw, 10px);
  padding: clamp(8px, 1.5vw, 12px) clamp(12px, 2vw, 16px);
  font-size: clamp(0.75rem, 1.5vw, 0.875rem);

  &.offline {
    background: var(--w-color-danger);
    color: white;
  }
  &.slow {
    background: var(--w-color-warning);
    color: white;
  }
}

/* ===== 加载状态 ===== */
.loading-overlay {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--color-bg) 95%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.loading-content {
  text-align: center;
  padding: clamp(20px, 4vw, 40px);
}

.loading-spinner {
  position: relative;
  width: clamp(40px, 8vw, 60px);
  height: clamp(40px, 8vw, 60px);
  margin: 0 auto clamp(16px, 2vw, 24px);
}

.spinner-ring {
  width: 100%;
  height: 100%;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top: 3px solid var(--color-accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.loading-text h3 {
  font-size: clamp(1.1rem, 2.5vw, 1.5rem);
  font-weight: 600;
  margin-bottom: clamp(4px, 0.5vw, 8px);
}

.loading-text p {
  color: var(--color-text-dim);
}

.download-progress-container {
  margin-top: clamp(20px, 3vw, 32px);
  padding: clamp(12px, 1.5vw, 16px);
  background: rgba(255, 255, 255, 0.05);
  border-radius: 12px;
}

.progress-item:not(:last-child) {
  margin-bottom: clamp(12px, 1.5vw, 16px);
}

.progress-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
}

.progress-label {
  font-size: clamp(0.75rem, 1.2vw, 0.875rem);
  color: var(--color-text-dim);
}

.progress-percentage {
  font-size: clamp(0.75rem, 1.2vw, 0.875rem);
  color: var(--color-secondary);
  font-weight: 600;
}

.progress-bar {
  position: relative;
  height: 6px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 3px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  transition:
    width 0.3s ease,
    background-color 0.3s ease;
  border-radius: 3px;

  &.downloading {
    background: linear-gradient(90deg, var(--color-primary), var(--color-secondary));
  }
  &.retrying {
    background: linear-gradient(90deg, var(--w-color-warning), #f59e0b);
    animation: pulse 1s ease-in-out infinite;
  }
  &.completed {
    background: var(--color-primary);
  }
  &.failed {
    background: var(--w-color-danger);
  }
}

.retry-text {
  display: block;
  margin-top: 8px;
  font-size: 0.75rem;
  color: var(--w-color-warning);
}

/* ===== 缓冲状态 ===== */
.buffering-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 900;
  backdrop-filter: blur(5px);
}

.buffering-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}

.buffering-spinner {
  width: 50px;
  height: 50px;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top: 3px solid var(--color-accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.buffering-text {
  font-size: 1rem;
  color: var(--color-text-dim);
}

/* ===== 错误卡片 ===== */
.error-card {
  margin: clamp(12px, 2vw, 16px);
  padding: clamp(12px, 2vw, 16px);
  background: color-mix(in srgb, var(--w-color-danger) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--w-color-danger) 30%, transparent);
  border-radius: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.error-icon {
  font-size: 1.5rem;
}
.error-content h4 {
  font-weight: 600;
  color: var(--w-color-danger);
  margin-bottom: 4px;
}
.error-content p {
  color: color-mix(in srgb, var(--w-color-danger) 80%, transparent);
  margin-bottom: 12px;
}

.retry-btn {
  background: var(--w-color-danger);
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
}

/* ===== 主内容区域 ===== */
.player-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--color-border);
  border-radius: clamp(12px, 2vw, 18px);
  background: var(--color-bg);
  overflow: hidden;
  padding-bottom: 0;
}

/* ===== 顶部工具栏 ===== */
.top-bar {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 6px clamp(12px, 2.5vw, 18px) 10px;
  background: transparent;
  border-bottom: none;
  flex-shrink: 0;
  z-index: 50;
}

.top-bar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.top-progress-ring {
  --progress-deg: 0deg;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: conic-gradient(var(--color-primary) var(--progress-deg), var(--color-border) 0deg);
  display: grid;
  place-items: center;
  padding: 3px;
  flex-shrink: 0;
}

.top-progress-ring__inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--color-bg);
  display: grid;
  place-items: center;

  strong {
    font-size: 0.64rem;
    line-height: 1;
    color: var(--color-text);
    font-variant-numeric: tabular-nums;
  }
}

.nav-btn {
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight);
  border-radius: 12px;
  color: var(--color-text);
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s, color 0.18s, transform 0.12s;
  flex-shrink: 0;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      border-color: var(--color-primary);
      color: var(--color-primary);
    }
  }
  &:active:not(:disabled) {
    transform: scale(0.95);
  }
  &:disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }
}

.lesson-info {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 0;
  text-align: left;
}

.lesson-info__meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.lesson-badge {
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1;
  padding: 3px 8px;
  color: #fff;
  background: var(--color-primary);
  border-radius: 999px;
  flex-shrink: 0;
}

.lesson-status-dot {
  font-size: 0.7rem;
  color: var(--color-text-dim);

  &.online {
    color: var(--w-color-success);
  }
}

.lesson-title {
  font-size: clamp(0.85rem, 2vw, 0.98rem);
  font-weight: 600;
  color: var(--color-text);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ===== 学习模式分段控件 ===== */
.learning-mode-bar {
  padding: 2px clamp(12px, 2.5vw, 18px) 10px;
  background: transparent;
  border-bottom: 1px solid var(--glass-border-subtle);
  flex-shrink: 0;
}

.mode-segmented {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 3px;
  padding: 4px;
  border-radius: 14px;
  background: var(--glass-bg-subtle);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight);
}

.mode-tab {
  min-height: 38px;
  padding: 6px 8px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--color-text-dim);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  cursor: pointer;
  transition: background 0.18s, color 0.18s, box-shadow 0.18s;

  span {
    font-size: clamp(0.78rem, 1.8vw, 0.88rem);
    font-weight: 600;
    color: inherit;
    white-space: nowrap;
  }

  small {
    display: none;
    color: var(--color-text-dim);
    font-size: 0.7rem;
    white-space: nowrap;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.active) {
      color: var(--color-text);
    }
  }

  &.active {
    background: var(--glass-bg-strong);
    color: var(--color-primary);
    box-shadow: var(--glass-highlight), 0 2px 10px light-dark(rgba(15, 23, 42, 0.08), rgba(0, 0, 0, 0.3));
  }
}

/* ===== 播放器主体布局 ===== */
.player-layout {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: clamp(10px, 2vw, 18px);
  padding: clamp(10px, 2.2vw, 18px);
  min-height: 0;
}

/* 窄屏/抽屉模式隐藏重复侧边栏，所有课程信息统一在顶部栏展示 */
.layout-sidebar {
  display: none;
}

.album-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: none;
  border-radius: 16px;
}

.viz-switcher {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  margin-top: 2px;
}

.viz-pill {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg-subtle);
  color: var(--color-text-dim);
  font-size: 0.72rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.16s, border-color 0.16s, color 0.16s;

  &.active {
    border-color: color-mix(in srgb, var(--color-primary) 50%, transparent);
    background: color-mix(in srgb, var(--color-primary) 14%, var(--glass-bg));
    color: var(--color-primary);
  }
}

.album-cover {
  width: 48px;
  height: 48px;
  aspect-ratio: 1;
  flex-shrink: 0;
}

.album-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
}

.album-version {
  display: inline-block;
  align-self: flex-start;
  font-size: 0.68rem;
  font-weight: 600;
  padding: 2px 7px;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  border-radius: 999px;
}

.album-title {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.progress-panel {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.study-ring {
  --progress-deg: 0deg;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: conic-gradient(var(--color-primary) var(--progress-deg), var(--color-border) 0deg);
  display: grid;
  place-items: center;
  padding: 4px;
  flex-shrink: 0;
}

.study-ring__inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--color-surface);
  display: grid;
  place-content: center;
  text-align: center;

  strong {
    font-size: 0.72rem;
    line-height: 1;
    color: var(--color-text);
    font-variant-numeric: tabular-nums;
  }

  span {
    display: none;
    color: var(--color-text-dim);
    font-size: 0.68rem;
  }
}

.stats-grid {
  display: none;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.cache-item {
  display: flex;
  justify-content: space-between;
  font-size: 0.84rem;
}

.cache-label {
  color: var(--color-text-dim);
}

.cache-value {
  font-weight: 600;
  color: var(--color-text);
}

/* ===== 主区域 ===== */
.layout-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: clamp(10px, 1.8vw, 14px);
  min-height: 0;
}

.current-lyric-panel {
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  border-radius: 14px;
  padding: clamp(14px, 3vw, 24px) clamp(14px, 3vw, 28px);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  flex-shrink: 0;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--color-primary);
    }
  }
}

.current-lyric-text {
  font-size: clamp(1.1rem, 2.8vw, 1.65rem);
  font-weight: 600;
  line-height: 1.45;
  color: var(--color-text);
  margin-bottom: 4px;
}

.current-lyric-translation {
  font-size: clamp(0.88rem, 1.8vw, 1.05rem);
  color: var(--color-text-dim);
  line-height: 1.5;
}

.tap-hint {
  margin-top: 8px;
  font-size: 0.78rem;
  color: var(--color-primary);
  animation: hint-pulse 2s ease-in-out infinite;
}

/* ===== 快捷操作条 ===== */
.quick-chip-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.quick-chip {
  min-height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  box-shadow: var(--glass-highlight);
  color: var(--color-text-dim);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s, color 0.18s;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--color-primary);
      color: var(--color-primary);
    }
  }

  &.active {
    border-color: color-mix(in srgb, var(--color-primary) 50%, transparent);
    background: color-mix(in srgb, var(--color-primary) 14%, var(--glass-bg));
    color: var(--color-primary);
  }
}

/* ===== 训练面板 ===== */
.training-panel {
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight);
  border-radius: 16px;
  padding: clamp(12px, 2vw, 16px);
  display: grid;
  gap: 10px;
  flex-shrink: 0;

  h3 {
    margin: 0 0 2px;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-text);
  }

  p {
    margin: 0;
    font-size: 0.82rem;
    color: var(--color-text-dim);
  }

  textarea {
    width: 100%;
    min-height: 80px;
    resize: vertical;
    border: 1px solid var(--color-border);
    border-radius: 10px;
    padding: 0.7rem 0.8rem;
    color: var(--color-text);
    background: var(--color-bg);
    font: inherit;
    font-size: 16px;
  }
}

.training-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  button {
    min-height: 40px;
    border: 1px solid var(--color-border);
    border-radius: 10px;
    padding: 0 1rem;
    color: var(--color-text);
    background: var(--color-bg);
    font-size: 0.88rem;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 0.18s, background 0.18s;
  }

  .primary-action {
    border-color: var(--color-primary);
    background: var(--color-primary);
    color: #fff;
  }

  .recording {
    border-color: var(--w-color-danger);
    background: var(--w-color-danger);
    color: #fff;
  }
}

.self-score-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
  color: var(--color-text-dim);
}

.score-strip {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);

  span {
    color: var(--color-text-dim);
    font-size: 0.76rem;
  }

  strong {
    min-width: 0;
    color: var(--color-text);
    font-size: 0.86rem;
    overflow-wrap: anywhere;
  }

  b {
    color: var(--color-primary);
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
  }
}

/* ===== 歌词滚动列表 ===== */
.lyrics-scroll {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
  max-height: clamp(300px, 54dvh, 520px);
  padding: 12px 4px 18px 0;
  scroll-behavior: smooth;
  overscroll-behavior: contain;
  mask-image: linear-gradient(to bottom, transparent 0%, #000 18px, #000 calc(100% - 22px), transparent 100%);
  -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 18px, #000 calc(100% - 22px), transparent 100%);

  &.obscured .lyric-line {
    min-height: 52px;
  }
}

.lyric-line {
  display: grid;
  grid-template-columns: 26px 1fr;
  align-items: start;
  gap: 10px;
  padding: 11px 14px;
  border-radius: 14px;
  margin-bottom: 6px;
  cursor: pointer;
  border: 1px solid var(--glass-border);
  background: var(--glass-bg);
  box-shadow: var(--glass-highlight);
  transition: background 0.18s, border-color 0.18s, transform 0.14s;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--glass-bg-strong);
      border-color: color-mix(in srgb, var(--color-primary) 30%, var(--glass-border));
    }
  }

  &.completed .lyric-index::after {
    content: '';
    display: block;
    width: 5px;
    height: 5px;
    margin-top: 4px;
    border-radius: 50%;
    background: var(--w-color-success);
  }

  &.active {
    background: color-mix(in srgb, var(--color-primary) 14%, var(--glass-bg-strong));
    border-color: color-mix(in srgb, var(--color-primary) 42%, var(--glass-border));
    border-left: 3px solid var(--color-primary);

    .lyric-index {
      color: var(--color-primary);
    }

    .lyric-en {
      color: var(--color-text);
      font-weight: 600;
    }
  }
}

.lyric-row-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.lyric-time {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--color-text-dim);
  opacity: 0.75;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.lyric-index {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  line-height: 1.6;
  color: var(--color-text-dim);
  font-variant-numeric: tabular-nums;
  user-select: none;
}

.lyric-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.lyric-en {
  font-size: clamp(0.92rem, 1.9vw, 1.02rem);
  font-weight: 500;
  line-height: 1.45;
  color: var(--color-text);
}

.lyric-word-btn {
  display: inline;
  padding: 0 2px;
  margin: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background 0.14s, color 0.14s;

  &.is-vocab {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 11%, transparent);
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--color-primary) 45%, transparent);
    text-underline-offset: 3px;
  }

  &.is-saved {
    color: #d97706;
    background: color-mix(in srgb, #d97706 14%, transparent);
    text-decoration-color: color-mix(in srgb, #d97706 55%, transparent);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-primary) 20%, transparent);
      color: var(--color-primary);
    }
  }
}

.lyric-vocab-highlight {
  padding: 0 2px;
  border-radius: 5px;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  cursor: pointer;
  transition: background 0.14s, color 0.14s;

  &.is-saved {
    color: #d97706;
    background: color-mix(in srgb, #d97706 14%, transparent);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-primary) 20%, transparent);
    }
  }
}

.lyric-zh {
  font-size: clamp(0.8rem, 1.5vw, 0.88rem);
  color: var(--color-text-dim);
  line-height: 1.45;
}

/* ===== 底部控制栏（固定底部 · 液态玻璃） ===== */
.bottom-bar {
  position: relative;
  flex-shrink: 0;
  z-index: 60;
  background: transparent;
  padding: 8px clamp(12px, 2.5vw, 20px) calc(12px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--glass-border-subtle);
}

.progress-section {
  display: flex;
  align-items: center;
  gap: clamp(8px, 1.5vw, 12px);
  margin-bottom: 8px;
}

.time-display {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--color-text-dim);
  min-width: 40px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.progress-bar-container {
  flex: 1;
  cursor: pointer;
  padding-block: 10px;
  touch-action: none;
}

.progress-track {
  position: relative;
  width: 100%;
  height: 5px;
  background: var(--color-border);
  border-radius: 999px;
  overflow: visible;
}

.progress-buffered {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  background: color-mix(in srgb, var(--color-text-dim) 35%, transparent);
  border-radius: 999px;
}

.progress-fill {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  background: linear-gradient(90deg, var(--color-primary), var(--color-accent));
  border-radius: 999px;
  transition: width 0.1s linear;
}

.progress-thumb {
  position: absolute;
  top: 50%;
  width: 14px;
  height: 14px;
  background: var(--color-primary);
  border: 2px solid var(--color-bg);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  box-shadow: var(--w-shadow-sm);
  opacity: 1;
  transition: transform 0.15s;
}

@media (hover: hover) and (pointer: fine) {
  .progress-thumb {
    opacity: 0;
  }
  .progress-bar-container:hover .progress-thumb {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.1);
  }
}

.controls-section {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
}

.controls-group {
  display: flex;
  align-items: center;
  gap: clamp(4px, 1.5vw, 10px);
}

.controls-group--left {
  justify-content: flex-start;
}

.controls-group--center {
  justify-content: center;
}

.controls-group--right {
  justify-content: flex-end;
}

.control-btn {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: 50%;
  color: var(--color-text);
  cursor: pointer;
  transition: background 0.18s, color 0.18s, transform 0.12s;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: var(--color-surface);
      color: var(--color-primary);
    }
  }
  &:active:not(:disabled) {
    transform: scale(0.94);
  }
  &:disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }
}

.play-btn {
  width: clamp(48px, 8vw, 54px);
  height: clamp(48px, 8vw, 54px);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-primary);
  border-radius: 50%;
  border: none;
  color: #fff;
  cursor: pointer;
  transition: background 0.18s, transform 0.15s;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--color-primary) 35%, transparent);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-secondary);
      transform: scale(1.05);
    }
  }
  &:active {
    transform: scale(0.95);
  }
}

.volume-control {
  display: none;
  width: 82px;
  align-items: center;
}

.volume-slider {
  width: 100%;
  height: 4px;
  -webkit-appearance: none;
  appearance: none;
  background: var(--color-border);
  border-radius: 999px;
  cursor: pointer;
  accent-color: var(--color-primary);

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 12px;
    height: 12px;
    background: var(--color-primary);
    border-radius: 50%;
    cursor: pointer;
    box-shadow: var(--w-shadow-sm);
  }

  &::-moz-range-thumb {
    width: 12px;
    height: 12px;
    background: var(--color-primary);
    border-radius: 50%;
    cursor: pointer;
    border: none;
    box-shadow: var(--w-shadow-sm);
  }
}

.speed-pill-btn {
  min-width: 50px;
  height: 36px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.18s, color 0.18s;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--color-primary);
      color: var(--color-primary);
    }
  }
}

/* 播放速度菜单 */
.speed-menu {
  position: absolute;
  bottom: calc(100% + 6px);
  right: clamp(12px, 2.5vw, 20px);
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 6px;
  display: grid;
  grid-template-columns: repeat(3, minmax(52px, 1fr));
  gap: 4px;
  z-index: 100;
  box-shadow: var(--w-shadow-lg);
}

.speed-option {
  padding: 8px 10px;
  background: transparent;
  border: none;
  color: var(--color-text-dim);
  font-family: var(--font-mono);
  font-size: 0.84rem;
  cursor: pointer;
  border-radius: 8px;
  text-align: center;
  transition: background 0.15s, color 0.15s;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-surface);
      color: var(--color-text);
    }
  }

  &.active {
    background: var(--color-primary);
    color: #fff;
  }
}

/* ===== 容器查询 - 响应式布局 ===== */
@container player (min-width: 520px) {
  .volume-control {
    display: flex;
  }

  .mode-tab small {
    display: block;
  }
}

@container player (min-width: 680px) {
  .top-progress-ring {
    display: none;
  }

  .player-layout {
    display: grid;
    grid-template-columns: clamp(210px, 28%, 250px) 1fr;
    align-items: stretch;
    gap: clamp(16px, 2.5vw, 22px);
    min-height: 0;
  }

  .layout-sidebar {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    background: transparent;
    border: none;
    gap: 12px;
    overflow-y: auto;
  }

  .album-panel {
    flex-direction: column;
    align-items: center;
    padding: 18px 14px;
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--glass-border);
    border-radius: 18px;
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    gap: 12px;
  }

  .album-cover {
    width: clamp(118px, 15vw, 146px);
    height: auto;
    cursor: pointer;
  }

  .album-meta {
    align-items: center;
    text-align: center;
  }

  .album-version {
    align-self: center;
  }

  .progress-panel {
    flex-direction: column;
    padding: 16px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 14px;
    gap: 14px;
  }

  .study-ring {
    width: 96px;
    height: 96px;
    padding: 7px;
  }

  .study-ring__inner {
    strong {
      font-size: 1.25rem;
    }

    span {
      display: block;
    }
  }

  .stats-grid {
    display: flex;
  }

  .bottom-bar {
    position: relative;
  }
}

@container player (max-width: 560px) {
  .self-score-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
  color: var(--color-text-dim);
}

.score-strip {
    grid-template-columns: 1fr auto;

    span {
      grid-column: 1 / -1;
    }
  }
}

/* ===== 动画 ===== */
@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.6;
  }
}

@keyframes hint-pulse {
  0%,
  100% {
    opacity: 0.4;
  }
  50% {
    opacity: 1;
  }
}

@keyframes sound-wave {
  0%,
  100% {
    transform: scaleY(0.3);
  }
  50% {
    transform: scaleY(1);
  }
}

/* ===== 设置抽屉内容样式（统一液态玻璃卡片） ===== */
.settings-content {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--color-text);
}

.settings-section {
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight), var(--glass-shadow);
}

.settings-section-title {
  font-size: 0.9rem;
  font-weight: 600;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--glass-border-subtle);
  color: var(--color-text);
}

.cache-usage-box {
  margin-bottom: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--glass-bg-subtle);
  border: 1px solid var(--glass-border-subtle);
}

.cache-usage-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;

  strong {
    font-size: 1rem;
    font-weight: 700;
    color: var(--color-text);
    font-variant-numeric: tabular-nums;
  }

  span {
    font-size: 0.76rem;
    color: var(--color-text-dim);
  }
}

.cache-usage-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--color-border);
  overflow: hidden;

  span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--color-primary), var(--color-accent));
    transition: width 0.25s ease;
  }
}

.settings-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  font-size: 0.88rem;
  color: var(--color-text-dim);

  &:not(:last-child) {
    border-bottom: 1px solid var(--glass-border-subtle);
  }

  input[type="checkbox"] {
    width: 17px;
    height: 17px;
    cursor: pointer;
    accent-color: var(--color-primary);
  }

  select {
    padding: 6px 10px;
    border: 1px solid var(--glass-border);
    border-radius: 10px;
    background: var(--glass-bg-strong);
    color: var(--color-text);
    font-size: 0.84rem;
    cursor: pointer;

    &:focus {
      outline: 2px solid var(--color-primary);
      outline-offset: 1px;
    }
  }
}

.settings-label {
  color: var(--color-text-dim);
}

.settings-value {
  font-weight: 600;
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
}

.settings-content .clear-cache-btn {
  width: 100%;
  min-height: 40px;
  margin-top: 12px;
  padding: 0 16px;
  background: color-mix(in srgb, var(--w-color-danger) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--w-color-danger) 28%, transparent);
  border-radius: 12px;
  color: var(--w-color-danger);
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s, opacity 0.2s;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--w-color-danger) 22%, transparent);
    }
  }

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
}

/* 快捷键列表 */
.shortcuts-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.shortcut-item {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 0.85rem;
  color: var(--color-text-dim);

  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 24px;
    padding: 0 6px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 4px;
    font-size: 0.75rem;
    font-family: monospace;
    color: var(--color-text);
    box-shadow: var(--w-shadow-sm);
  }

  span {
    flex: 1;
  }
}
</style>
