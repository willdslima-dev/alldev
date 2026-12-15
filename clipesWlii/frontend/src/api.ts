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

export async function fetchHealth() {
  const res = await fetch('/api/health');
  return checkJson<{
    status: string;
    app: string;
    free_unlimited: boolean;
    ffmpeg_path: string;
    ollama: OllamaStatus;
    settings: AppSettings;
  }>(res);
}

export async function fetchTemplates() {
  const res = await fetch('/api/templates');
  return checkJson<{ templates: CaptionTemplate[]; fonts: FontItem[] }>(res);
}

export async function previewUrl(url: string) {
  const res = await fetch('/api/url/preview', {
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
  const res = await fetch('/api/tasks/url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return checkJson<TaskItem>(res);
}

export async function createUploadTask(formData: FormData) {
  const res = await fetch('/api/tasks/upload', {
    method: 'POST',
    body: formData,
  });
  return checkJson<TaskItem>(res);
}

export async function fetchTasks() {
  const res = await fetch('/api/tasks');
  return checkJson<{ tasks: TaskItem[] }>(res);
}

export async function fetchTask(taskId: string) {
  const res = await fetch(`/api/tasks/${taskId}`);
  return checkJson<TaskItem>(res);
}

export async function deleteTask(taskId: string) {
  const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
  return checkJson<{ deleted: string }>(res);
}

export async function retryTask(taskId: string) {
  const res = await fetch(`/api/tasks/${taskId}/retry`, { method: 'POST' });
  return checkJson<TaskItem>(res);
}

export async function fetchClipLayoutPlan(
  clipId: string,
  cropMode: CropMode = 'split_top_bottom',
  swapSplit = false,
) {
  const params = new URLSearchParams({
    crop_mode: cropMode,
    swap_split: String(swapSplit),
  });
  const res = await fetch(`/api/clips/${clipId}/layout-plan?${params.toString()}`);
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
  const res = await fetch(`/api/tasks/${taskId}/restyle-all`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return checkJson<TaskItem>(res);
}

export async function rerenderClip(clipId: string, payload: Record<string, unknown>) {
  const res = await fetch(`/api/clips/${clipId}/rerender`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return checkJson<ClipItem>(res);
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
  const res = await fetch(`/api/tasks/${taskId}/clips/manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return checkJson<ClipItem>(res);
}

export async function deleteClip(clipId: string) {
  const res = await fetch(`/api/clips/${clipId}`, { method: 'DELETE' });
  return checkJson<{ deleted: string }>(res);
}

export async function fetchSettings() {
  const res = await fetch('/api/settings');
  return checkJson<{ settings: AppSettings; ollama: OllamaStatus }>(res);
}

export async function updateSettings(payload: Partial<AppSettings>) {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return checkJson<{ settings: AppSettings; ollama: OllamaStatus }>(res);
}

export async function startOllama() {
  const res = await fetch('/api/ollama/start', { method: 'POST' });
  return checkJson<{ ollama: OllamaStatus }>(res);
}

export async function pullOllamaModel(model: string) {
  const res = await fetch('/api/ollama/pull', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  return checkJson<{ ollama: OllamaStatus; pulled: string }>(res);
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
