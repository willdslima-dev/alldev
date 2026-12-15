import type {
  AppSettings,
  CaptionTemplate,
  ClipItem,
  CropMode,
  FontItem,
  LayoutPlanInfo,
  SplitNormBox,
  TaskItem,
} from './types';

export const FALLBACK_TEMPLATES: CaptionTemplate[] = [
  {
    id: 'hormozi',
    name: 'Hormozi Viral',
    description: 'Caixa verde vibrante na palavra ativa e destaque amarelo de impacto',
    font_file: 'Poppins-ExtraBold.ttf',
    font_size: 34,
    font_color: '#FFFFFF',
    highlight_color: '#FFFFFF',
    emphasis_color: '#FFE000',
    stroke_color: '#000000',
    stroke_width: 5,
    background: false,
    background_color: null,
    word_box: true,
    word_box_color: '#00C853',
    animation: 'karaoke',
    word_pop: true,
    uppercase: true,
    glow: false,
    max_words_per_line: 3,
    position_y: 0.75,
  },
  {
    id: 'mrbeast',
    name: 'MrBeast Impacto',
    description: 'Texto amarelo gigante com palavra ativa em vermelho explosivo',
    font_file: 'Anton-Regular.ttf',
    font_size: 38,
    font_color: '#FFE600',
    highlight_color: '#FF2A2A',
    emphasis_color: '#FFFFFF',
    stroke_color: '#000000',
    stroke_width: 6,
    background: false,
    background_color: null,
    word_box: false,
    word_box_color: null,
    animation: 'karaoke',
    word_pop: true,
    uppercase: true,
    glow: false,
    max_words_per_line: 3,
    position_y: 0.73,
  },
  {
    id: 'default',
    name: 'Supo Pop',
    description: 'Legendas dinâmicas palavra por palavra com destaque amarelo',
    font_file: 'Poppins-ExtraBold.ttf',
    font_size: 33,
    font_color: '#FFFFFF',
    highlight_color: '#FFE000',
    emphasis_color: '#38BDF8',
    stroke_color: '#000000',
    stroke_width: 5,
    background: false,
    background_color: null,
    word_box: false,
    word_box_color: null,
    animation: 'karaoke',
    word_pop: true,
    uppercase: false,
    glow: false,
    max_words_per_line: 4,
    position_y: 0.78,
  },
  {
    id: 'tiktok',
    name: 'TikTok Creator',
    description: 'Estilo TikTok com pílula rosa vibrante na fala',
    font_file: 'TikTokSans-Bold.ttf',
    font_size: 31,
    font_color: '#FFFFFF',
    highlight_color: '#FFFFFF',
    emphasis_color: '#25F4EE',
    stroke_color: '#000000',
    stroke_width: 4,
    background: false,
    background_color: null,
    word_box: true,
    word_box_color: '#FE2C55',
    animation: 'karaoke',
    word_pop: true,
    uppercase: false,
    glow: false,
    max_words_per_line: 4,
    position_y: 0.77,
  },
  {
    id: 'neon',
    name: 'Neon Glow',
    description: 'Brilho neon ciano e magenta ideal para cortes de games e lives',
    font_file: 'ArchivoBlack-Regular.ttf',
    font_size: 31,
    font_color: '#00F5FF',
    highlight_color: '#FF2EF5',
    emphasis_color: '#FFE600',
    stroke_color: '#090D24',
    stroke_width: 4,
    background: false,
    background_color: null,
    word_box: false,
    word_box_color: null,
    animation: 'karaoke',
    word_pop: true,
    uppercase: true,
    glow: true,
    max_words_per_line: 3,
    position_y: 0.76,
  },
  {
    id: 'podcast',
    name: 'Podcast Studio',
    description: 'Fundo translúcido elegante com destaque dourado',
    font_file: 'Montserrat-Variable-wght.ttf',
    font_size: 29,
    font_color: '#FFFFFF',
    highlight_color: '#FFB800',
    emphasis_color: '#FFB800',
    stroke_color: '#111111',
    stroke_width: 3,
    background: true,
    background_color: '#0F172ACC',
    word_box: false,
    word_box_color: null,
    animation: 'karaoke',
    word_pop: false,
    uppercase: false,
    glow: false,
    max_words_per_line: 5,
    position_y: 0.8,
  },
  {
    id: 'minimal',
    name: 'Minimal Clean',
    description: 'Legenda limpa e discreta com caixa suave',
    font_file: 'Inter.ttf',
    font_size: 27,
    font_color: '#F8FAFC',
    highlight_color: '#38BDF8',
    emphasis_color: '#38BDF8',
    stroke_color: null,
    stroke_width: 0,
    background: true,
    background_color: '#000000B0',
    word_box: false,
    word_box_color: null,
    animation: 'fade',
    word_pop: false,
    uppercase: false,
    glow: false,
    max_words_per_line: 5,
    position_y: 0.82,
  },
];

export const FALLBACK_FONTS: FontItem[] = [
  { id: 'Impact', name: 'Impact Bold', file: 'Impact' },
  { id: 'Arial Black', name: 'Arial Black', file: 'Arial Black' },
  { id: 'Inter', name: 'Inter Sans', file: 'Inter' },
  { id: 'Georgia', name: 'Georgia Editorial', file: 'Georgia' },
];

export const DEFAULT_BROWSER_SETTINGS: AppSettings = {
  transcription_provider: 'auto',
  whisper_model: 'base',
  transcription_language: 'pt',
  llm_provider: 'auto',
  ollama_base_url: 'http://localhost:11434',
  ollama_model: '',
  gemini_api_key: '',
  gemini_model: 'gemini-2.5-flash',
  groq_api_key: '',
  groq_model: 'llama-3.3-70b-versatile',
  openrouter_api_key: '',
  openrouter_model: 'meta-llama/llama-3.3-70b-instruct:free',
  openai_api_key: '',
  openai_model: 'gpt-4o-mini',
  default_caption_template: 'hormozi',
  default_crop_mode: 'auto_opus',
  output_resolution: '720p',
  default_clip_length: 'auto',
  max_clips: 4,
};

interface BrowserTaskEntry {
  task: TaskItem;
  file: File;
  sourceObjectUrl: string;
  frameCache: Record<string, string>;
  listeners: Set<(t: TaskItem) => void>;
}

const BROWSER_STORE = new Map<string, BrowserTaskEntry>();

function uid() {
  return Math.random().toString(36).slice(2, 12);
}

export function listBrowserTasks(): TaskItem[] {
  return Array.from(BROWSER_STORE.values())
    .map((e) => e.task)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function getBrowserTask(taskId: string): TaskItem | null {
  return BROWSER_STORE.get(taskId)?.task ?? null;
}

export function subscribeBrowserTask(
  taskId: string,
  cb: (t: TaskItem) => void,
): () => void {
  const entry = BROWSER_STORE.get(taskId);
  if (!entry) return () => {};
  entry.listeners.add(cb);
  cb(entry.task);
  return () => {
    entry.listeners.delete(cb);
  };
}

function notifyBrowserTask(entry: BrowserTaskEntry) {
  const snapshot: TaskItem = {
    ...entry.task,
    clips: [...(entry.task.clips || [])],
  };
  entry.task = snapshot;
  entry.listeners.forEach((fn) => fn(snapshot));
}

export function deleteBrowserTask(taskId: string) {
  const entry = BROWSER_STORE.get(taskId);
  if (entry) {
    URL.revokeObjectURL(entry.sourceObjectUrl);
    for (const c of entry.task.clips || []) {
      if (c.video_url.startsWith('blob:')) URL.revokeObjectURL(c.video_url);
    }
    BROWSER_STORE.delete(taskId);
  }
}

export function deleteBrowserClip(clipId: string) {
  for (const entry of BROWSER_STORE.values()) {
    const found = (entry.task.clips || []).find((c) => c.id === clipId);
    if (found) {
      if (found.video_url.startsWith('blob:')) URL.revokeObjectURL(found.video_url);
      entry.task.clips = (entry.task.clips || []).filter((c) => c.id !== clipId);
      entry.task.clip_count = entry.task.clips.length;
      notifyBrowserTask(entry);
      return;
    }
  }
}

export function getBrowserClipSourceFrame(clipId: string): string | null {
  for (const entry of BROWSER_STORE.values()) {
    if (entry.frameCache[clipId]) return entry.frameCache[clipId];
    const hasClip = (entry.task.clips || []).some((c) => c.id === clipId);
    if (hasClip && entry.task.thumbnail_url) return entry.task.thumbnail_url;
  }
  return null;
}

export function getBrowserClipLayoutPlan(clipId: string): LayoutPlanInfo {
  for (const entry of BROWSER_STORE.values()) {
    const clip = (entry.task.clips || []).find((c) => c.id === clipId);
    if (clip?.style?.last_layout) return clip.style.last_layout;
  }
  return {
    resolved_mode: 'split_top_bottom',
    sub_kind: 'browser_split',
    src_w: 1920,
    src_h: 1080,
    top_norm: { cx: 0.45, cy: 0.5, zoom: 1.05 },
    bot_norm: { cx: 0.82, cy: 0.22, zoom: 2.3 },
    shot_count: 1,
  };
}

async function probeVideoFile(
  url: string,
): Promise<{ duration: number; width: number; height: number; thumbDataUrl: string }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(1.5, Math.max(0.1, v.duration * 0.15));
    };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      const w = v.videoWidth || 1280;
      const h = v.videoHeight || 720;
      c.width = 640;
      c.height = Math.round((640 * h) / w);
      const ctx = c.getContext('2d');
      ctx?.drawImage(v, 0, 0, c.width, c.height);
      resolve({
        duration: v.duration || 10,
        width: w,
        height: h,
        thumbDataUrl: c.toDataURL('image/jpeg', 0.82),
      });
    };
    v.onerror = () => reject(new Error('Não foi possível decodificar o arquivo de vídeo no navegador.'));
  });
}

async function findAudioEnergyHighlights(
  file: File,
  duration: number,
  targetDur: number,
  maxClips: number,
): Promise<Array<{ start: number; end: number; score: number }>> {
  try {
    const arrayBuf = await file.slice(0, 65 * 1024 * 1024).arrayBuffer();
    const audioCtx = new AudioContext();
    const decoded = await audioCtx.decodeAudioData(arrayBuf);
    const ch = decoded.getChannelData(0);
    const sr = decoded.sampleRate;
    const totalSec = Math.min(duration, decoded.duration);

    const winSec = 1.0;
    const samplesPerWin = Math.max(1, Math.floor(sr * winSec));
    const numWins = Math.max(1, Math.floor(totalSec / winSec));
    const rms: number[] = [];
    for (let i = 0; i < numWins; i++) {
      let sum = 0;
      const startIdx = i * samplesPerWin;
      const step = Math.max(1, Math.floor(samplesPerWin / 400));
      let count = 0;
      for (let j = startIdx; j < Math.min(ch.length, startIdx + samplesPerWin); j += step) {
        sum += ch[j] * ch[j];
        count++;
      }
      rms.push(Math.sqrt(sum / Math.max(1, count)));
    }
    await audioCtx.close();

    const clipWin = Math.max(5, Math.min(Math.floor(totalSec), Math.round(targetDur)));
    const candidates: Array<{ start: number; end: number; energy: number }> = [];
    for (let s = 0; s <= Math.max(0, numWins - clipWin); s += 3) {
      let eSum = 0;
      for (let k = s; k < Math.min(numWins, s + clipWin); k++) eSum += rms[k];
      candidates.push({ start: s, end: Math.min(duration, s + clipWin), energy: eSum / clipWin });
    }
    candidates.sort((a, b) => b.energy - a.energy);
    const maxE = candidates[0]?.energy || 0.01;

    const picked: Array<{ start: number; end: number; score: number }> = [];
    for (const cand of candidates) {
      const overlaps = picked.some(
        (p) => Math.max(0, Math.min(p.end, cand.end) - Math.max(p.start, cand.start)) > clipWin * 0.35,
      );
      if (!overlaps) {
        const normScore = Math.min(97, Math.max(72, Math.round(70 + (cand.energy / maxE) * 26)));
        picked.push({ start: cand.start, end: cand.end, score: normScore });
      }
      if (picked.length >= maxClips) break;
    }
    if (picked.length > 0) return picked;
  } catch {
    // Fallback uniforme caso vídeo seja grande demais para decodeAudioData em RAM
  }

  const count = Math.min(maxClips, Math.max(1, Math.floor(duration / targetDur)));
  const step = Math.max(targetDur, duration / count);
  const fallback: Array<{ start: number; end: number; score: number }> = [];
  for (let i = 0; i < count; i++) {
    const st = Math.min(Math.max(0, duration - targetDur), Math.round(i * step));
    const en = Math.min(duration, st + targetDur);
    if (en - st >= 3) {
      fallback.push({ start: st, end: en, score: 88 - i * 3 });
    }
  }
  return fallback.length > 0 ? fallback : [{ start: 0, end: Math.min(duration, targetDur), score: 86 }];
}

function computeNormPixelRect(
  norm: SplitNormBox,
  slotAspect: number,
  srcW: number,
  srcH: number,
) {
  const zoom = Math.max(1, norm.zoom || 1.3);
  const srcAspect = srcW / Math.max(1, srcH);
  let maxW = srcW;
  let maxH = srcH;
  if (srcAspect > slotAspect) {
    maxH = srcH;
    maxW = srcH * slotAspect;
  } else {
    maxW = srcW;
    maxH = srcW / slotAspect;
  }
  const bw = Math.max(40, maxW / zoom);
  const bh = Math.max(40, maxH / zoom);
  const sx = Math.max(0, Math.min(srcW - bw, norm.cx * srcW - bw / 2));
  const sy = Math.max(0, Math.min(srcH - bh, norm.cy * srcH - bh / 2));
  return { sx, sy, sw: bw, sh: bh };
}

async function renderClipCanvasBlob(opts: {
  sourceUrl: string;
  startSec: number;
  endSec: number;
  cropMode: CropMode;
  topNorm: SplitNormBox;
  botNorm: SplitNormBox;
  splitRatio: number;
  topFit169: boolean;
  hookTitle: string;
  showHookTitle: boolean;
  template: CaptionTemplate;
}): Promise<{ blobUrl: string; thumbUrl: string; frame169Url: string }> {
  const outW = 540;
  const outH = 960;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;

  const video = document.createElement('video');
  video.src = opts.sourceUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.muted = false;
  video.volume = 0.0001;

  await new Promise<void>((res, rej) => {
    video.onloadedmetadata = () => res();
    video.onerror = () => rej(new Error('Falha ao abrir vídeo no renderizador Web.'));
  });

  video.currentTime = opts.startSec;
  await new Promise<void>((res) => {
    video.onseeked = () => res();
  });

  // Captura quadro 16:9 original p/ o Estúdio
  const fc = document.createElement('canvas');
  fc.width = 640;
  fc.height = Math.round((640 * (video.videoHeight || 720)) / (video.videoWidth || 1280));
  fc.getContext('2d')?.drawImage(video, 0, 0, fc.width, fc.height);
  const frame169Url = fc.toDataURL('image/jpeg', 0.82);

  const canvasStream = canvas.captureStream(30);
  // Tenta anexar trilha de áudio do elemento <video>
  const vidAny = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  const rawVidStream = vidAny.captureStream?.() || vidAny.mozCaptureStream?.();
  if (rawVidStream) {
    rawVidStream.getAudioTracks().forEach((t) => canvasStream.addTrack(t));
  }

  const mime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
    ? 'video/mp4;codecs=avc1'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  const chunks: BlobPart[] = [];
  const rec = new MediaRecorder(canvasStream, {
    mimeType: mime,
    videoBitsPerSecond: 3_500_000,
  });
  rec.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const srcW = video.videoWidth || 1280;
  const srcH = video.videoHeight || 720;
  const isSplit = opts.cropMode === 'split_top_bottom' || opts.cropMode === 'auto_opus';
  const topH = Math.round(outH * opts.splitRatio);
  const botH = outH - topH;

  let thumbUrl = '';

  const drawFrame = () => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, outW, outH);

    if (isSplit) {
      const tr = computeNormPixelRect(opts.topNorm, outW / topH, srcW, srcH);
      const br = computeNormPixelRect(opts.botNorm, outW / botH, srcW, srcH);
      if (opts.topFit169) {
        ctx.filter = 'blur(14px) brightness(0.6)';
        ctx.drawImage(video, tr.sx, tr.sy, tr.sw, tr.sh, 0, 0, outW, topH);
        ctx.filter = 'none';
        const fitH = Math.round((outW * srcH) / srcW);
        ctx.drawImage(video, 0, 0, srcW, srcH, 0, Math.round((topH - fitH) / 2), outW, fitH);
      } else {
        ctx.drawImage(video, tr.sx, tr.sy, tr.sw, tr.sh, 0, 0, outW, topH);
      }
      ctx.drawImage(video, br.sx, br.sy, br.sw, br.sh, 0, topH, outW, botH);
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(0, topH - 2, outW, 4);
    } else if (opts.cropMode === 'split_blur') {
      ctx.filter = 'blur(18px) brightness(0.65)';
      ctx.drawImage(video, 0, 0, srcW, srcH, -60, 0, outW + 120, outH);
      ctx.filter = 'none';
      const fgH = Math.round((outW * srcH) / srcW);
      ctx.drawImage(video, 0, 0, srcW, srcH, 0, Math.round((outH - fgH) / 2), outW, fgH);
    } else {
      const fullR = computeNormPixelRect({ cx: 0.5, cy: 0.45, zoom: 1.0 }, outW / outH, srcW, srcH);
      ctx.drawImage(video, fullR.sx, fullR.sy, fullR.sw, fullR.sh, 0, 0, outW, outH);
    }

    // Hook Title nos primeiros 3.5s
    const elapsed = video.currentTime - opts.startSec;
    if (opts.showHookTitle && opts.hookTitle && elapsed <= 3.6) {
      ctx.save();
      ctx.font = '900 30px Impact, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#000000';
      ctx.fillStyle = opts.template.highlight_color || '#FFE000';
      const txt = opts.template.uppercase ? opts.hookTitle.toUpperCase() : opts.hookTitle;
      ctx.strokeText(txt.slice(0, 32), outW / 2, 86, outW - 48);
      ctx.fillText(txt.slice(0, 32), outW / 2, 86, outW - 48);
      ctx.restore();
    }

    if (!thumbUrl && elapsed > 0.3) {
      thumbUrl = canvas.toDataURL('image/jpeg', 0.8);
    }
  };

  rec.start(250);
  video.volume = 1.0;
  await video.play();

  await new Promise<void>((resolve) => {
    const tick = () => {
      if (video.paused || video.ended || video.currentTime >= opts.endSec) {
        video.pause();
        resolve();
        return;
      }
      drawFrame();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await new Promise<void>((resolve) => {
    rec.onstop = () => resolve();
    rec.stop();
  });

  const finalBlob = new Blob(chunks, { type: mime });
  const blobUrl = URL.createObjectURL(finalBlob);
  return { blobUrl, thumbUrl: thumbUrl || frame169Url, frame169Url };
}

export async function createBrowserUploadTask(formData: FormData): Promise<TaskItem> {
  const file = formData.get('file') as File | null;
  if (!file) throw new Error('Selecione um arquivo de vídeo.');

  const captionTemplate = String(formData.get('caption_template') || 'hormozi');
  const cropMode = (String(formData.get('crop_mode') || 'auto_opus') as CropMode);
  const clipLength = String(formData.get('clip_length') || 'auto');
  const maxClips = Math.min(4, Math.max(1, Number(formData.get('max_clips') || 3)));
  const instructions = String(formData.get('instructions') || '');

  const id = uid();
  const now = new Date().toISOString();
  const sourceObjectUrl = URL.createObjectURL(file);

  const initialTask: TaskItem = {
    id,
    title: file.name.replace(/\.[^.]+$/, ''),
    source_type: 'upload',
    source_url: '',
    source_path: 'browser-local',
    source_video_url: sourceObjectUrl,
    thumbnail_url: '',
    source_duration: 0,
    status: 'processing',
    stage: 'download',
    progress: 10,
    message: 'Lendo vídeo diretamente no navegador (Modo GitHub Pages)...',
    caption_template: captionTemplate,
    crop_mode: cropMode,
    clip_length: clipLength,
    resolution: '720p',
    max_clips: maxClips,
    instructions,
    summary: 'Processado 100% no navegador (sem servidor backend). Para YouTube, Whisper e YuNet IA, conecte o motor local em IA & Voz.',
    key_topics: ['Modo Navegador', 'Cima & Baixo'],
    engine_used: 'web-canvas-local',
    error_message: '',
    clips: [],
    transcript_lines: [],
    created_at: now,
    updated_at: now,
  };

  const entry: BrowserTaskEntry = {
    task: initialTask,
    file,
    sourceObjectUrl,
    frameCache: {},
    listeners: new Set(),
  };
  BROWSER_STORE.set(id, entry);

  // Roda pipeline assíncrono no navegador
  (async () => {
    try {
      const meta = await probeVideoFile(sourceObjectUrl);
      entry.task.source_duration = meta.duration;
      entry.task.thumbnail_url = meta.thumbDataUrl;
      entry.task.stage = 'analyze';
      entry.task.progress = 35;
      entry.task.message = 'Analisando picos de energia de voz no áudio...';
      notifyBrowserTask(entry);

      const targetDur = clipLength === 'short' ? 12 : clipLength === 'long' ? 25 : 15;
      const highlights = await findAudioEnergyHighlights(file, meta.duration, targetDur, maxClips);
      const tpl = FALLBACK_TEMPLATES.find((t) => t.id === captionTemplate) || FALLBACK_TEMPLATES[0];

      for (let idx = 0; idx < highlights.length; idx++) {
        const hl = highlights[idx];
        entry.task.stage = 'render';
        entry.task.progress = 45 + Math.round((idx / highlights.length) * 50);
        entry.task.message = `Renderizando corte ${idx + 1}/${highlights.length} em tempo real no navegador (${(hl.end - hl.start).toFixed(0)}s)...`;
        notifyBrowserTask(entry);

        const clipId = uid();
        const topNorm = { cx: 0.45, cy: 0.5, zoom: 1.05 };
        const botNorm = { cx: 0.82, cy: 0.22, zoom: 2.3 };
        const hookTitle = instructions.trim()
          ? instructions.trim().slice(0, 36)
          : `Destaque #${idx + 1}`;

        const rendered = await renderClipCanvasBlob({
          sourceUrl: sourceObjectUrl,
          startSec: hl.start,
          endSec: hl.end,
          cropMode,
          topNorm,
          botNorm,
          splitRatio: 0.5,
          topFit169: false,
          hookTitle,
          showHookTitle: true,
          template: tpl,
        });

        entry.frameCache[clipId] = rendered.frame169Url;
        const clipItem: ClipItem = {
          id: clipId,
          task_id: id,
          clip_index: idx + 1,
          title: hookTitle,
          start_sec: hl.start,
          end_sec: hl.end,
          duration: hl.end - hl.start,
          text: 'Corte gerado por pico de energia sonora no Modo Navegador.',
          reasoning: 'Pico de intensidade vocal detectado localmente via Web Audio API.',
          virality: {
            hook_score: Math.min(25, Math.round(hl.score * 0.26)),
            engagement_score: Math.min(25, Math.round(hl.score * 0.25)),
            value_score: Math.min(25, Math.round(hl.score * 0.24)),
            shareability_score: Math.min(25, Math.round(hl.score * 0.25)),
            total_score: hl.score,
            hook_type: 'audio-peak',
          },
          words: [],
          style: {
            template_id: captionTemplate,
            crop_mode: cropMode,
            split_ratio: 0.5,
            swap_split: false,
            top_box_manual: topNorm,
            bottom_box_manual: botNorm,
            top_fit_16_9: false,
            last_layout: {
              resolved_mode: cropMode === 'split_blur' ? 'split_blur' : 'split_top_bottom',
              src_w: meta.width,
              src_h: meta.height,
              top_norm: topNorm,
              bot_norm: botNorm,
              shot_count: 1,
            },
            show_hook_title: true,
            include_captions: true,
            resolution: '720p',
          },
          file_rel: '',
          thumb_rel: '',
          video_url: rendered.blobUrl,
          thumbnail_url: rendered.thumbUrl,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        entry.task.clips = [...(entry.task.clips || []), clipItem];
        entry.task.clip_count = entry.task.clips.length;
        entry.task.top_score = Math.max(entry.task.top_score || 0, hl.score);
        notifyBrowserTask(entry);
      }

      entry.task.status = 'completed';
      entry.task.stage = 'done';
      entry.task.progress = 100;
      entry.task.message = 'Concluído no navegador!';
      notifyBrowserTask(entry);
    } catch (err) {
      entry.task.status = 'error';
      entry.task.stage = 'error';
      entry.task.progress = 100;
      entry.task.message = err instanceof Error ? err.message : 'Erro no render Web.';
      notifyBrowserTask(entry);
    }
  })();

  return initialTask;
}

export async function rerenderBrowserClip(
  clipId: string,
  payload: Record<string, unknown>,
): Promise<ClipItem> {
  for (const entry of BROWSER_STORE.values()) {
    const idx = (entry.task.clips || []).findIndex((c) => c.id === clipId);
    if (idx === -1) continue;
    const cur = entry.task.clips![idx];
    const startSec = Number(payload.start_sec ?? cur.start_sec);
    const endSec = Number(payload.end_sec ?? cur.end_sec);
    const cropMode = (payload.crop_mode as CropMode) || cur.style.crop_mode || 'split_top_bottom';
    const title = String(payload.title ?? cur.title);
    const splitRatio = Number(payload.split_ratio ?? cur.style.split_ratio ?? 0.5);
    const topFit169 = Boolean(payload.top_fit_16_9 ?? cur.style.top_fit_16_9);
    const showHookTitle = Boolean(payload.show_hook_title ?? cur.style.show_hook_title ?? true);
    const tplId = String(payload.template_id ?? cur.style.template_id ?? 'hormozi');
    const tpl = FALLBACK_TEMPLATES.find((t) => t.id === tplId) || FALLBACK_TEMPLATES[0];

    const topNorm =
      (payload.top_box_manual as SplitNormBox | null) ||
      cur.style.top_box_manual || { cx: 0.45, cy: 0.5, zoom: 1.05 };
    const botNorm =
      (payload.bottom_box_manual as SplitNormBox | null) ||
      cur.style.bottom_box_manual || { cx: 0.82, cy: 0.22, zoom: 2.3 };

    const rendered = await renderClipCanvasBlob({
      sourceUrl: entry.sourceObjectUrl,
      startSec,
      endSec,
      cropMode,
      topNorm,
      botNorm,
      splitRatio,
      topFit169,
      hookTitle: title,
      showHookTitle,
      template: tpl,
    });

    if (cur.video_url.startsWith('blob:')) URL.revokeObjectURL(cur.video_url);
    const updated: ClipItem = {
      ...cur,
      title,
      start_sec: startSec,
      end_sec: endSec,
      duration: endSec - startSec,
      video_url: rendered.blobUrl,
      thumbnail_url: rendered.thumbUrl,
      updated_at: new Date().toISOString(),
      style: {
        ...cur.style,
        template_id: tplId,
        crop_mode: cropMode,
        split_ratio: splitRatio,
        top_fit_16_9: topFit169,
        top_box_manual: topNorm,
        bottom_box_manual: botNorm,
        show_hook_title: showHookTitle,
      },
    };
    entry.task.clips![idx] = updated;
    notifyBrowserTask(entry);
    return updated;
  }
  throw new Error('Clipe não encontrado na sessão do navegador.');
}
