import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Film,
  Flame,
  FolderOpen,
  Link2,
  Loader2,
  Scissors,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  createUploadTask,
  createUrlTask,
  deleteTask,
  fetchHealth,
  fetchTasks,
  fetchTemplates,
  formatSeconds,
  previewUrl,
} from './api';
import { SettingsModal } from './components/SettingsModal';
import { CloneStudio } from './components/CloneStudio';
import { TaskDetailView } from './components/TaskDetailView';
import type {
  AppSettings,
  CaptionTemplate,
  CropMode,
  FontItem,
  OllamaStatus,
  TaskItem,
} from './types';

export default function App() {
  const [templates, setTemplates] = useState<CaptionTemplate[]>([]);
  const [fonts, setFonts] = useState<FontItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [ollama, setOllama] = useState<OllamaStatus>({
    installed: false,
    running: false,
    models: [],
    base_url: 'http://localhost:11434',
  });
  const [backendOnline, setBackendOnline] = useState<boolean>(true);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<'clips' | 'clone'>('clips');

  // Composer state
  const [inputMode, setInputMode] = useState<'url' | 'upload'>('url');
  const [videoUrl, setVideoUrl] = useState('');
  const [urlPreview, setUrlPreview] = useState<{
    title: string;
    duration: number;
    thumbnail: string;
    uploader: string;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [useRangeTrim, setUseRangeTrim] = useState(false);
  const [rangeStartMin, setRangeStartMin] = useState('00:00');
  const [rangeEndMin, setRangeEndMin] = useState('15:00');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [captionTemplate, setCaptionTemplate] = useState('hormozi');
  const [cropMode, setCropMode] = useState<CropMode>('auto_opus');
  const [clipLength, setClipLength] = useState('auto');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [maxClips, setMaxClips] = useState(6);
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function refreshAll() {
    try {
      const healthRes = await fetchHealth();
      setBackendOnline(healthRes.backendOnline);
      setSettings(healthRes.settings);
      setOllama(healthRes.ollama);
      if (!healthRes.backendOnline) {
        setInputMode('upload');
      }
      const [tplRes, tasksRes] = await Promise.all([
        fetchTemplates(),
        fetchTasks(),
      ]);
      setTemplates(tplRes.templates);
      setFonts(tplRes.fonts);
      setTasks(tasksRes.tasks);
    } catch {
      // ignore initial boot race
    }
  }

  useEffect(() => {
    refreshAll();
  }, []);

  // Poll leve para atualizar status na galeria de projetos quando na home
  useEffect(() => {
    if (selectedTaskId) return;
    const hasRunning = tasks.some(
      (t) => t.status === 'queued' || t.status === 'processing',
    );
    if (!hasRunning) return;
    const id = setInterval(() => {
      fetchTasks()
        .then((r) => setTasks(r.tasks))
        .catch(() => {});
    }, 3000);
    return () => clearInterval(id);
  }, [selectedTaskId, tasks]);

  function parseMmSs(val: string): number | null {
    const parts = val.trim().split(':').map(Number);
    if (parts.some((n) => Number.isNaN(n))) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] ?? null;
  }

  async function handleInspectUrl() {
    if (!videoUrl.trim()) return;
    setLoadingPreview(true);
    setFormError(null);
    try {
      const meta = await previewUrl(videoUrl.trim());
      setUrlPreview(meta);
      if (meta.duration > 0) {
        setRangeEndMin(formatSeconds(Math.min(meta.duration, 1200)));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Link inválido.');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      if (inputMode === 'url') {
        if (!videoUrl.trim()) {
          throw new Error('Cole um link do YouTube, Twitch, Kick ou vídeo direto.');
        }
        const rs = useRangeTrim ? parseMmSs(rangeStartMin) : null;
        const re = useRangeTrim ? parseMmSs(rangeEndMin) : null;
        const created = await createUrlTask({
          url: videoUrl.trim(),
          title: urlPreview?.title,
          thumbnail_url: urlPreview?.thumbnail,
          caption_template: captionTemplate,
          crop_mode: cropMode,
          clip_length: clipLength,
          resolution,
          max_clips: maxClips,
          range_start: rs,
          range_end: re,
          instructions,
        });
        setTasks((prev) => [created, ...prev]);
        setSelectedTaskId(created.id);
        setVideoUrl('');
        setUrlPreview(null);
      } else {
        if (!uploadFile) {
          throw new Error('Selecione um arquivo de vídeo (.mp4, .mov, .mkv, .webm).');
        }
        const fd = new FormData();
        fd.append('file', uploadFile);
        fd.append('caption_template', captionTemplate);
        fd.append('crop_mode', cropMode);
        fd.append('clip_length', clipLength);
        fd.append('resolution', resolution);
        fd.append('max_clips', String(maxClips));
        fd.append('instructions', instructions);
        const created = await createUploadTask(fd);
        setTasks((prev) => [created, ...prev]);
        setSelectedTaskId(created.id);
        setUploadFile(null);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Falha ao iniciar processamento.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteProject(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    if (!confirm('Excluir este projeto e todos os seus clipes?')) return;
    await deleteTask(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setSelectedTaskId(null);
              setActivePage('clips');
              fetchTasks().then((r) => setTasks(r.tasks));
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-zinc-950 shadow-lg shadow-emerald-500/20">
              <Scissors className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-white">
                  ClipesWill
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400 border border-emerald-500/30">
                  100% Grátis • Sem Limites
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Seu Estúdio Pessoal de Cortes Virais 9:16 • Zero Marca d&apos;Água
              </p>
            </div>
          </button>

          <div className="flex items-center gap-3">
            <nav className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedTaskId(null);
                  setActivePage('clips');
                }}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activePage === 'clips'
                    ? 'bg-zinc-700 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Cortes
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedTaskId(null);
                  setActivePage('clone');
                }}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activePage === 'clone'
                    ? 'bg-fuchsia-500/20 text-fuchsia-200'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Clone Voz + Vídeo
              </button>
            </nav>
            <div className="hidden items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs text-zinc-300 sm:flex">
              <CheckCircle2
                className={`h-3.5 w-3.5 ${
                  backendOnline ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span>
                {backendOnline
                  ? `Motor Turbo Conectado (${settings?.whisper_model || 'base'})`
                  : 'Modo Navegador (GitHub Pages)'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Settings className="h-4 w-4 text-emerald-400" />
              <span>IA & Voz</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {selectedTaskId ? (
          <TaskDetailView
            taskId={selectedTaskId}
            templates={templates}
            fonts={fonts}
            onBack={() => {
              setSelectedTaskId(null);
              fetchTasks().then((r) => setTasks(r.tasks));
            }}
          />
        ) : activePage === 'clone' ? (
          <CloneStudio backendOnline={backendOnline} />
        ) : (
          <div className="space-y-10">
            {/* Hero Composer */}
            <form
              onSubmit={handleSubmit}
              className="rounded-3xl border border-zinc-800/90 bg-gradient-to-b from-zinc-900/90 to-zinc-900/50 p-6 sm:p-8 shadow-2xl space-y-6"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                    Transforme vídeos longos em cortes virais 9:16
                  </h1>
                  <p className="mt-1 text-sm text-zinc-400">
                    Transcrição sincronizada palavra por palavra, rastreamento facial automático, manchetes de gancho e zero mensalidade.
                  </p>
                </div>

                {/* Seletor URL vs Upload */}
                <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1 self-start">
                  <button
                    type="button"
                    onClick={() => setInputMode('url')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      inputMode === 'url'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Link (YouTube / Live)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('upload')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      inputMode === 'upload'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Arquivo do Mac
                  </button>
                </div>
              </div>

              {/* Input Fonte */}
              {inputMode === 'url' ? (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <input
                      type="url"
                      placeholder="Cole o link do YouTube, Twitch, Kick ou MP4 direto..."
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      onBlur={() => {
                        if (videoUrl.trim() && !urlPreview) handleInspectUrl();
                      }}
                      className="flex-1 rounded-xl border border-zinc-700/80 bg-zinc-950 px-4 py-3.5 text-sm text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={loadingPreview || !videoUrl.trim()}
                      onClick={handleInspectUrl}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                    >
                      {loadingPreview ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Film className="h-4 w-4 text-emerald-400" />
                      )}
                      Ler Vídeo
                    </button>
                  </div>

                  {urlPreview && (
                    <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3.5 sm:flex-row sm:items-center">
                      {urlPreview.thumbnail && (
                        <img
                          src={urlPreview.thumbnail}
                          alt={urlPreview.title}
                          className="h-20 w-36 rounded-lg object-cover"
                        />
                      )}
                      <div className="flex-1 space-y-1">
                        <div className="text-sm font-bold text-white line-clamp-1">
                          {urlPreview.title}
                        </div>
                        <div className="text-xs text-zinc-400">
                          {urlPreview.uploader} • Duração: {formatSeconds(urlPreview.duration)}
                        </div>
                        <label className="inline-flex items-center gap-2 pt-1 text-xs text-emerald-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={useRangeTrim}
                            onChange={(e) => setUseRangeTrim(e.target.checked)}
                            className="accent-emerald-500"
                          />
                          Processar apenas um trecho específico do vídeo longo
                        </label>
                      </div>

                      {useRangeTrim && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={rangeStartMin}
                            onChange={(e) => setRangeStartMin(e.target.value)}
                            placeholder="00:00"
                            className="w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-center font-mono text-xs text-white"
                          />
                          <span className="text-xs text-zinc-500">até</span>
                          <input
                            type="text"
                            value={rangeEndMin}
                            onChange={(e) => setRangeEndMin(e.target.value)}
                            placeholder="15:00"
                            className="w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-center font-mono text-xs text-white"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/60 px-6 py-8 text-center transition hover:border-emerald-500/60 hover:bg-zinc-950">
                  <Upload className="mb-2 h-8 w-8 text-emerald-400" />
                  {uploadFile ? (
                    <div>
                      <p className="text-sm font-bold text-emerald-300">{uploadFile.name}</p>
                      <p className="text-xs text-zinc-400">
                        {(uploadFile.size / (1024 * 1024)).toFixed(1)} MB — Clique para trocar
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Arraste seu vídeo ou clique para escolher do Mac
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        MP4, MOV, MKV ou WEBM • Sem limite de duração
                      </p>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="video/*,.mkv"
                    className="hidden"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  />
                </label>
              )}

              {/* Seletor Visual de Templates de Legenda */}
              <div>
                <label className="mb-2.5 block text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Estilo das Legendas Animadas
                </label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                  {templates.map((tpl) => {
                    const selected = captionTemplate === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setCaptionTemplate(tpl.id)}
                        className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400/50'
                            : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                        }`}
                      >
                        <div className="mb-2 flex h-11 items-center justify-center rounded-lg bg-zinc-900 px-1.5 text-center">
                          <span
                            className="text-xs font-black tracking-tight"
                            style={{
                              color: tpl.font_color,
                              textTransform: tpl.uppercase ? 'uppercase' : 'none',
                              textShadow: tpl.glow
                                ? `0 0 10px ${tpl.highlight_color}`
                                : '0 1px 3px rgba(0,0,0,0.9)',
                            }}
                          >
                            VAI{' '}
                            <span
                              style={{
                                color: tpl.highlight_color,
                                backgroundColor: tpl.word_box
                                  ? tpl.word_box_color || '#00C853'
                                  : 'transparent',
                                padding: tpl.word_box ? '1px 4px' : '0',
                                borderRadius: '4px',
                              }}
                            >
                              BOMBAR
                            </span>
                          </span>
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">{tpl.name}</div>
                          <div className="line-clamp-1 text-[10px] text-zinc-400">
                            {tpl.max_words_per_line} palavras/linha
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Opções de Corte, Duração e Instrução IA */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Enquadramento Inteligente 9:16
                  </label>
                  <select
                    value={cropMode}
                    onChange={(e) => setCropMode(e.target.value as CropMode)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="auto_opus">✨ Auto OpusClip (Cima & Baixo / Rosto)</option>
                    <option value="split_top_bottom">📱 Dividido: Cima & Baixo (React / Podcast)</option>
                    <option value="face_track">🎯 Rosto Tela Cheia (9:16)</option>
                    <option value="split_blur">🎬 Cinema Blur (16:9 Inteiro)</option>
                    <option value="center">📐 Centro Clássico (9:16)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Duração de Cada Corte
                  </label>
                  <select
                    value={clipLength}
                    onChange={(e) => setClipLength(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="auto">Automático Ideal (25s – 50s)</option>
                    <option value="short">Curto Rápido (&lt; 30s)</option>
                    <option value="medium">Médio Storytelling (30s – 60s)</option>
                    <option value="long">Longo Completo (60s – 90s)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Máximo de Clipes
                  </label>
                  <select
                    value={maxClips}
                    onChange={(e) => setMaxClips(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {[1, 3, 5, 6, 8, 10, 12].map((n) => (
                      <option key={n} value={n}>
                        Até {n} {n === 1 ? 'clipe' : 'clipes'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Qualidade de Exportação
                  </label>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="720p">720p HD (Render Rápido)</option>
                    <option value="1080p">1080p Full HD (Máxima Nitidez)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  placeholder="Instrução opcional para a IA (ex: 'Foque nas partes mais engraçadas ou dicas de dinheiro')"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-7 py-3.5 text-sm font-extrabold text-zinc-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Wand2 className="h-4 w-4" />
                  )}
                  Gerar Cortes Virais Grátis
                </button>
              </div>

              {formError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
                  {formError}
                </div>
              )}
            </form>

            {/* Projetos Recentes */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-bold text-white">
                    Seus Projetos ({tasks.length})
                  </h2>
                </div>
              </div>

              {tasks.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/30 py-14 text-center">
                  <Sparkles className="mx-auto mb-2.5 h-7 w-7 text-zinc-600" />
                  <p className="text-sm font-medium text-zinc-400">
                    Nenhum projeto ainda. Cole um link ou envie um vídeo acima para criar seus primeiros cortes!
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {tasks.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTaskId(t.id)}
                      className="group cursor-pointer overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70 transition hover:border-emerald-500/50 hover:bg-zinc-900"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
                        {t.thumbnail_url ? (
                          <img
                            src={t.thumbnail_url}
                            alt={t.title}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-zinc-700">
                            <Film className="h-10 w-10" />
                          </div>
                        )}
                        <div className="absolute right-2.5 top-2.5">
                          {t.status === 'completed' ? (
                            <span className="rounded-full bg-emerald-500/90 px-2.5 py-0.5 text-[10px] font-extrabold text-zinc-950">
                              {t.clip_count || 0} CORTES
                            </span>
                          ) : t.status === 'error' ? (
                            <span className="rounded-full bg-red-500/90 px-2.5 py-0.5 text-[10px] font-bold text-white">
                              ERRO
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[10px] font-extrabold text-zinc-950">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              {Math.round(t.progress)}%
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-2">
                        <h3 className="line-clamp-1 text-sm font-bold text-white group-hover:text-emerald-300">
                          {t.title}
                        </h3>
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {formatSeconds(t.source_duration)}
                            </span>
                            {(t.top_score ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-emerald-400 font-semibold">
                                <Flame className="h-3.5 w-3.5" />
                                {t.top_score}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteProject(e, t.id)}
                            className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
                            title="Excluir projeto"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Footer Attribution */}
      <footer className="border-t border-zinc-900 py-5 text-center text-xs text-zinc-500">
        <p>
          <strong>ClipesWill</strong> — Uso Pessoal 100% Gratuito & Local • Baseado em{' '}
          <a
            href="https://github.com/FujiwaraChoki/supoclip"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-400 underline hover:text-emerald-400"
          >
            SupoClip
          </a>{' '}
          (
          <a
            href="https://www.supoclip.com/"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-400 underline hover:text-emerald-400"
          >
            supoclip.com
          </a>
          )
        </p>
      </footer>

      {showSettings && settings && (
        <SettingsModal
          settings={settings}
          ollama={ollama}
          onClose={() => setShowSettings(false)}
          onSaved={(newSet, newOl) => {
            setSettings(newSet);
            setOllama(newOl);
            refreshAll();
          }}
        />
      )}
    </div>
  );
}
