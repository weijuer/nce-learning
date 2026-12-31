<script name="Home" setup lang="ts">
import { useRouter } from 'vue-router'

defineOptions({
  name: 'Home'
})

const router = useRouter()

const goGetStarted = () => {
  router.push('/books')
}
</script>

<template>
  <div class="home">
    <section class="home-hero">
      <span class="home-badge">新概念英语 1–4 册</span>
      <h1>NCE Learning</h1>
      <p class="home-subtitle">点句即读 · 双语字幕 · 跟读评分 · 离线缓存</p>
      <div class="home-actions">
        <button type="button" class="btn btn-primary home-cta" @click="goGetStarted">
          开始学习
        </button>
      </div>
    </section>

    <section class="home-features" aria-label="核心特性">
      <div class="feature-card">
        <strong>点句精听</strong>
        <span>点击任意句子即刻定位播放，支持变速与单句循环。</span>
      </div>
      <div class="feature-card">
        <strong>跟读听写</strong>
        <span>内置语音识别评分、录音回放与听写对比反馈。</span>
      </div>
      <div class="feature-card">
        <strong>本地离线</strong>
        <span>音频与字幕自动缓存至 OPFS，弱网离线也能学。</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: clamp(2rem, 5vw, 3.5rem);
  min-height: calc(100dvh - 12rem);
  padding-block: clamp(1.5rem, 4vw, 3rem);
}

.home-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 1rem;

  h1 {
    font-size: clamp(2rem, 6vw, 3.4rem);
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.1;
    color: var(--color-text);
  }
}

.home-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.3rem 0.85rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-primary) 25%, transparent);
}

.home-subtitle {
  max-width: 520px;
  font-size: clamp(0.95rem, 2.2vw, 1.12rem);
  color: var(--color-text-dim);
  line-height: 1.6;
}

.home-actions {
  margin-top: 0.5rem;
}

.home-cta {
  min-height: 44px;
  padding-inline: 2rem;
  border-radius: 999px;
  font-weight: 600;
}

.home-features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: clamp(0.75rem, 2vw, 1rem);
}

.feature-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: clamp(1rem, 2.5vw, 1.35rem);
  border-radius: 14px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);

  strong {
    font-size: 1rem;
    font-weight: 600;
    color: var(--color-text);
  }

  span {
    font-size: 0.88rem;
    line-height: 1.55;
    color: var(--color-text-dim);
  }
}
</style>
