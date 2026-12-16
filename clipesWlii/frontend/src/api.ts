import {
  createBrowserUploadTask,
  DEFAULT_BROWSER_SETTINGS,
  deleteBrowserClip,
  deleteBrowserTask,
  FALLBACK_FONTS,
  FALLBACK_TEMPLATES,
  getBrowserClipLayoutPlan,
  getBrowserClipSourceFrame,
  getBrowserTask,
  listBrowserTasks,
  rerenderBrowserClip,
  subscribeBrowserTask,
} from './browserEngine';
import type {
  AppSettings,
  CaptionTemplate,
  ClipItem,
  CropMode,
  FontItem,
  LayoutPlanInfo,
  OllamaStatus,
  TaskItem,
} from './types';

const API_URL_STORAGE_KEY = 'clipeswill_api_url';
let _backendConnected = false;

export function getConfiguredApiBase(): string {
  const saved = (localStorage.getItem(API_URL_STORAGE_KEY) || '').trim();
  if (saved) return saved.replace(/\/+$/, '');
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'http://127.0.0.1:8000';
  }
  // Quando aberto pelo GitHub Pages (*.github.io), tenta conectar automaticamente ao motor local do Mac!
  return 'http://127.0.0.1:8000';
}

export function setConfiguredApiBase(url: string) {
  const clean = url.trim().replace(/\/+$/, '');
  if (!clean) {
    localStorage.removeItem(API_URL_STORAGE_KEY);
  } else {
    localStorage.setItem(API_URL_STORAGE_KEY, clean);
  }
}

export function isBackendOnline(): boolean {
  return _backendConnected;
}

export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('blob:') ||
    path.startsWith('data:')
  ) {
    return path;
  }
  const base = getConfiguredApiBase();
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function resolveClipSourceFrameUrl(clipId: string): string {
  if (!_backendConnected) {
    return getBrowserClipSourceFrame(clipId) || '';
  }
  return resolveApiUrl(`/api/clips/${clipId}/source-frame`);
}

async function checkJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Erro HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) msg = body.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

function normalizeTaskMediaUrls(task: TaskItem): TaskItem {
  return {
    ...task,
    thumbnail_url: task.thumbnail_url ? resolveApiUrl(task.thumbnail_url) : '',
    source_video_url: task.source_video_url ? resolveApiUrl(task.source_video_url) : undefined,
    clips: (task.clips || []).map((c) => ({
      ...c,
      video_url: resolveApiUrl(c.video_url),
      thumbnail_url: c.thumbnail_url ? resolveApiUrl(c.thumbnail_url) : '',
    })),
  };
}

export async function fetchHealth() {
  try {
    const res = await fetch(resolveApiUrl('/api/health'));
    const data = await checkJson<{
      status: string;
      app: string;
      free_unlimited: boolean;
      ffmpeg_path: string;
      ollama: OllamaStatus;
      settings: AppSettings;
    }>(res);
    _backendConnected = true;
    return { ...data, backendOnline: true };
  } catch {
    _backendConnected = false;
    return {
      status: 'browser_only',
      app: 'ClipesWill Web',
      free_unlimited: true,
      ffmpeg_path: 'browser-canvas',
      ollama: {
        installed: false,
        running: false,
        models: [],
        base_url: 'http://localhost:11434',
      },
      settings: DEFAULT_BROWSER_SETTINGS,
      backendOnline: false,
    };
  }
}

export async function fetchTemplates(): Promise<{
  templates: CaptionTemplate[];
  fonts: FontItem[];
}> {
  if (!_backendConnected) {
    return { templates: FALLBACK_TEMPLATES, fonts: FALLBACK_FONTS };
  }
  try {
    const res = await fetch(resolveApiUrl('/api/templates'));
    return await checkJson<{ templates: CaptionTemplate[]; fonts: FontItem[] }>(res);
  } catch {
    return { templates: FALLBACK_TEMPLATES, fonts: FALLBACK_FONTS };
  }
}

export async function previewUrl(url: string) {
  if (!_backendConnected) {
    throw new Error(
      'Links do YouTube exigem o Motor Local ligado (./iniciar.sh no Mac ou URL de Túnel em "IA & Voz"). No modo GitHub Pages puro, use a aba "Arquivo do Mac" para cortar vídeos direto no navegador!',
    );
  }
  const res = await fetch(resolveApiUrl('/api/url/preview'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return checkJson<{
    id: string;
    title: string;
    duration: number;
    thumbnail: string;
    uploader: string;
    webpage_url: string;
  }>(res);
}

export async function createUrlTask(payload: {
  url: string;
  title?: string;
  thumbnail_url?: string;
  caption_template: string;
  crop_mode: string;
  clip_length: string;
  resolution: string;
  max_clips: number;
  range_start?: number | null;
  range_end?: number | null;
  instructions: string;
}) {
  if (!_backendConnected) {
    throw new Error(
      'Para baixar do YouTube/Twitch/Kick no GitHub Pages, deixe o "./iniciar.sh" rodando no seu Mac (ou informe um túnel em "IA & Voz"), ou envie um vídeo local na aba "Arquivo do Mac"!',
    );
  }
  const res = await fetch(resolveApiUrl('/api/tasks/url'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const t = await checkJson<TaskItem>(res);
  return normalizeTaskMediaUrls(t);
}

export async function createUploadTask(formData: FormData) {
  if (!_backendConnected) {
    return createBrowserUploadTask(formData);
  }
  const res = await fetch(resolveApiUrl('/api/tasks/upload'), {
    method: 'POST',
    body: formData,
  });
  const t = await checkJson<TaskItem>(res);
  return normalizeTaskMediaUrls(t);
}

export async function fetchTasks(): Promise<{ tasks: TaskItem[] }> {
  if (!_backendConnected) {
    return { tasks: listBrowserTasks() };
  }
  try {
    const res = await fetch(resolveApiUrl('/api/tasks'));
    const data = await checkJson<{ tasks: TaskItem[] }>(res);
    return {
      tasks: [
        ...data.tasks.map(normalizeTaskMediaUrls),
        ...listBrowserTasks(),
      ],
    };
  } catch {
    return { tasks: listBrowserTasks() };
  }
}

export async function fetchTask(taskId: string): Promise<TaskItem> {
  const localBrowser = getBrowserTask(taskId);
  if (localBrowser) return localBrowser;

  const res = await fetch(resolveApiUrl(`/api/tasks/${taskId}`));
  const t = await checkJson<TaskItem>(res);
  return normalizeTaskMediaUrls(t);
}

export function openTaskProgressStream(
  taskId: string,
  onTaskUpdate: (t: TaskItem) => void,
): () => void {
  if (getBrowserTask(taskId) || !_backendConnected) {
    return subscribeBrowserTask(taskId, onTaskUpdate);
  }
  const es = new EventSource(resolveApiUrl(`/api/tasks/${taskId}/events`));
  es.onmessage = (ev) => {
    try {
      const data = JSON.parse(ev.data);
      if (data?.task) {
        onTaskUpdate(normalizeTaskMediaUrls(data.task));
      }
    } catch {
      // ignore
    }
  };
  return () => es.close();
}

export async function deleteTask(taskId: string) {
  if (getBrowserTask(taskId)) {
    deleteBrowserTask(taskId);
    return { deleted: taskId };
  }
  const res = await fetch(resolveApiUrl(`/api/tasks/${taskId}`), { method: 'DELETE' });
  return checkJson<{ deleted: string }>(res);
}

export async function retryTask(taskId: string) {
  const res = await fetch(resolveApiUrl(`/api/tasks/${taskId}/retry`), { method: 'POST' });
  const t = await checkJson<TaskItem>(res);
  return normalizeTaskMediaUrls(t);
}

export async function fetchClipLayoutPlan(
  clipId: string,
  cropMode: CropMode = 'split_top_bottom',
  swapSplit = false,
) {
  if (!_backendConnected || !clipId) {
    return getBrowserClipLayoutPlan(clipId);
  }
  const params = new URLSearchParams({
    crop_mode: cropMode,
    swap_split: String(swapSplit),
  });
  const res = await fetch(
    resolveApiUrl(`/api/clips/${clipId}/layout-plan?${params.toString()}`),
  );
  return checkJson<LayoutPlanInfo>(res);
}

export async function restyleAllTaskClips(
  taskId: string,
  payload: {
    crop_mode: CropMode;
    swap_split?: boolean;
    top_fit_16_9?: boolean;
    template_id?: string;
  },
) {
  if (getBrowserTask(taskId) || !_backendConnected) {
    const bt = getBrowserTask(taskId);
    if (!bt) throw new Error('Projeto não encontrado.');
    for (const c of bt.clips || []) {
      await rerenderBrowserClip(c.id, payload);
    }
    return getBrowserTask(taskId)!;
  }
  const res = await fetch(resolveApiUrl(`/api/tasks/${taskId}/restyle-all`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const t = await checkJson<TaskItem>(res);
  return normalizeTaskMediaUrls(t);
}

export async function rerenderClip(clipId: string, payload: Record<string, unknown>) {
  if (!_backendConnected) {
    return rerenderBrowserClip(clipId, payload);
  }
  const res = await fetch(resolveApiUrl(`/api/clips/${clipId}/rerender`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const c = await checkJson<ClipItem>(res);
  return {
    ...c,
    video_url: resolveApiUrl(c.video_url),
    thumbnail_url: c.thumbnail_url ? resolveApiUrl(c.thumbnail_url) : '',
  };
}

export async function createManualClip(
  taskId: string,
  payload: {
    title: string;
    start_sec: number;
    end_sec: number;
    template_id?: string;
    crop_mode?: string;
    resolution?: string;
    show_hook_title?: boolean;
    include_captions?: boolean;
  },
) {
  const res = await fetch(resolveApiUrl(`/api/tasks/${taskId}/clips/manual`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const c = await checkJson<ClipItem>(res);
  return {
    ...c,
    video_url: resolveApiUrl(c.video_url),
    thumbnail_url: c.thumbnail_url ? resolveApiUrl(c.thumbnail_url) : '',
  };
}

export async function deleteClip(clipId: string) {
  if (!_backendConnected) {
    deleteBrowserClip(clipId);
    return { deleted: clipId };
  }
  const res = await fetch(resolveApiUrl(`/api/clips/${clipId}`), { method: 'DELETE' });
  return checkJson<{ deleted: string }>(res);
}

export async function fetchSettings() {
  if (!_backendConnected) {
    return {
      settings: DEFAULT_BROWSER_SETTINGS,
      ollama: { installed: false, running: false, models: [], base_url: '' },
    };
  }
  const res = await fetch(resolveApiUrl('/api/settings'));
  return checkJson<{ settings: AppSettings; ollama: OllamaStatus }>(res);
}

export async function updateSettings(payload: Partial<AppSettings>) {
  if (!_backendConnected) {
    return {
      settings: { ...DEFAULT_BROWSER_SETTINGS, ...payload },
      ollama: { installed: false, running: false, models: [], base_url: '' },
    };
  }
  const res = await fetch(resolveApiUrl('/api/settings'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return checkJson<{ settings: AppSettings; ollama: OllamaStatus }>(res);
}

export async function startOllama() {
  const res = await fetch(resolveApiUrl('/api/ollama/start'), { method: 'POST' });
  return checkJson<{ ollama: OllamaStatus }>(res);
}

export async function pullOllamaModel(model: string) {
  const res = await fetch(resolveApiUrl('/api/ollama/pull'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  return checkJson<{ ollama: OllamaStatus; pulled: string }>(res);
}

export async function fetchCloneStatus() {
  const res = await fetch(resolveApiUrl('/api/clone/status'));
  return checkJson<{
    voice: { installed: boolean; model: string; device: string; message: string };
    video: { mode: string; lip_sync: boolean; message: string };
  }>(res);
}

export async function generateClonedVoice(formData: FormData) {
  const res = await fetch(resolveApiUrl('/api/clone/voice'), {
    method: 'POST',
    body: formData,
  });
  const result = await checkJson<{
    id: string;
    audio_url: string;
    engine: string;
    language: string;
  }>(res);
  return { ...result, audio_url: resolveApiUrl(result.audio_url) };
}

export async function generatePortraitVideo(formData: FormData) {
  const res = await fetch(resolveApiUrl('/api/clone/video'), {
    method: 'POST',
    body: formData,
  });
  const result = await checkJson<{
    id: string;
    audio_url: string;
    video_url: string;
    engine: string;
    lip_sync: boolean;
  }>(res);
  return {
    ...result,
    audio_url: resolveApiUrl(result.audio_url),
    video_url: resolveApiUrl(result.video_url),
  };
}

export function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
