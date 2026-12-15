import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Archive,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Flame,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  createManualClip,
  deleteClip,
  fetchTask,
  formatSeconds,
  restyleAllTaskClips,
  retryTask,
} from '../api';
import type { CaptionTemplate, ClipItem, FontItem, TaskItem } from '../types';
import { ClipStudioModal } from './ClipStudioModal';

interface Props {
  taskId: string;
  templates: CaptionTemplate[];
  fonts: FontItem[];
  onBack: () => void;
}

const STAGES = [
  { key: 'download', label: '1. Vídeo Fonte' },
  { key: 'transcribe', label: '2. Transcrição Local' },
  { key: 'analyze', label: '3. Viral Score IA' },
  { key: 'render', label: '4. Render 9:16' },
];

export function TaskDetailView({ taskId, templates, fonts, onBack }: Props) {
  const [task, setTask] = useState<TaskItem | null>(null);
  const [tab, setTab] = useState<'clips' | 'transcript'>('clips');
  const [editingClip, setEditingClip] = useState<ClipItem | null>(null);

  // Criador de corte manual
  const [manualStart, setManualStart] = useState(0);
  const [manualEnd, setManualEnd] = useState(30);
  const [manualTitle, setManualTitle] = useState('Corte Manual');
  const [creatingManual, setCreatingManual] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [restylingAll, setRestylingAll] = useState(false);
  const [batchTopFit169, setBatchTopFit169] = useState(false);

  useEffect(() => {
    let closed = false;
    fetchTask(taskId)
      .then((t) => {
        if (!closed) {
          setTask(t);
          if (t.source_duration > 0) {
            setManualEnd(Math.min(35, Math.floor(t.source_duration)));
          }
        }
      })
      .catch(() => {});

    const es = new EventSource(`/api/tasks/${taskId}/events`);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data?.task && !closed) {
          setTask((prev) => ({
            ...prev,
            ...data.task,
            transcript_lines: data.task.transcript_lines ?? prev?.transcript_lines,
            source_video_url: data.task.source_video_url ?? prev?.source_video_url,
          }));
          if (data.task.status === 'completed') {
            fetchTask(taskId).then((full) => !closed && setTask(full));
          }
        }
      } catch {
        // ignore
      }
    };
    return () => {
      closed = true;
      es.close();
    };
  }, [taskId]);

  async function handleDeleteClip(clipId: string) {
    if (!confirm('Remover este clipe?')) return;
    await deleteClip(clipId);
    setTask((prev) =>
      prev ? { ...prev, clips: (prev.clips || []).filter((c) => c.id !== clipId) } : prev,
    );
  }

  async function handleBatchSplitScreen() {
    if (!task) return;
    setRestylingAll(true);
    try {
      const updated = await restyleAllTaskClips(task.id, {
        crop_mode: 'auto_opus',
        top_fit_16_9: batchTopFit169,
      });
      setTask((prev) => ({
        ...prev,
        ...updated,
        transcript_lines: prev?.transcript_lines,
        source_video_url: prev?.source_video_url,
      }));
    } finally {
      setRestylingAll(false);
    }
  }

  async function handleCreateManual() {
    if (!task) return;
    setCreatingManual(true);
    setManualError(null);
    try {
      const created = await createManualClip(task.id, {
        title: manualTitle || 'Corte Personalizado',
        start_sec: manualStart,
        end_sec: manualEnd,
        template_id: task.caption_template,
        crop_mode: task.crop_mode,
        resolution: task.resolution,
      });
      setTask((prev) =>
        prev ? { ...prev, clips: [...(prev.clips || []), created] } : prev,
      );
      setTab('clips');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Erro ao criar corte manual.');
    } finally {
      setCreatingManual(false);
    }
  }

  if (!task) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
      </div>
    );
  }

  const clips = task.clips || [];
  const activeStageIdx = STAGES.findIndex((s) => s.key === task.stage);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-700 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar aos Projetos
        </button>

        {clips.length > 0 && (
          <a
            href={`/api/tasks/${task.id}/zip`}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
          >
            <Archive className="h-4 w-4" />
            Baixar Todos os Clipes (.ZIP)
          </a>
        )}
      </div>

      {/* Header Card & Pipeline Progress */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-xl space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 border border-emerald-500/25">
                {task.caption_template.toUpperCase()}
              </span>
              <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-300">
                {task.crop_mode === 'auto_opus'
                  ? '✨ Auto OpusClip (Cima & Baixo)'
                  : task.crop_mode === 'split_top_bottom'
                  ? '📱 Dividido Cima & Baixo'
                  : task.crop_mode === 'face_track'
                  ? '9:16 Rastreio Facial'
                  : task.crop_mode === 'split_blur'
                  ? '9:16 Cinema Blur'
                  : '9:16 Centro'}
              </span>
              {task.source_duration > 0 && (
                <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                  <Clock className="h-3.5 w-3.5" />
                  Fonte: {formatSeconds(task.source_duration)}
                </span>
              )}
              {task.engine_used && (
                <span className="text-xs text-zinc-500">• Motor: {task.engine_used}</span>
              )}
            </div>
            <h1 className="text-xl font-bold text-white">{task.title}</h1>
            {task.summary && (
              <p className="max-w-3xl text-xs leading-relaxed text-zinc-400">
                {task.summary}
              </p>
            )}
          </div>
        </div>

        {/* Barra de progresso quando processando */}
        {task.status !== 'completed' && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-medium text-white">
                {task.status === 'error' ? (
                  <AlertTriangle className="h-4 w-4 text-red-400" />
                ) : (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                )}
                <span>{task.message}</span>
              </div>
              <span className="font-mono font-bold text-emerald-400">
                {Math.round(task.progress)}%
              </span>
            </div>

            {task.status === 'error' && (
              <div>
                <button
                  type="button"
                  onClick={async () => {
                    const retried = await retryTask(task.id);
                    setTask((prev) => ({ ...prev, ...retried }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retomar Processamento (Sem Baixar Novamente)
                </button>
              </div>
            )}

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full transition-all duration-300 ${
                  task.status === 'error' ? 'bg-red-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(3, task.progress))}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
              {STAGES.map((st, idx) => {
                const done = activeStageIdx > idx || task.stage === 'done';
                const current = st.key === task.stage;
                return (
                  <div
                    key={st.key}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                      current
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : done
                        ? 'bg-zinc-900 text-zinc-300'
                        : 'bg-zinc-900/40 text-zinc-600'
                    }`}
                  >
                    {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                    <span>{st.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Abas Cortes vs Transcrição + Conversão Rápida Cima & Baixo OpusClip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('clips')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === 'clips'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Cortes Virais ({clips.length})
            </button>

            <button
              type="button"
              onClick={() => setTab('transcript')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === 'transcript'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Transcrição & Corte Manual
            </button>
          </div>

          {clips.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchTopFit169}
                  onChange={(e) => setBatchTopFit169(e.target.checked)}
                  className="accent-emerald-500"
                />
                16:9 Inteiro no Topo
              </label>
              <button
                type="button"
                disabled={restylingAll}
                onClick={handleBatchSplitScreen}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {restylingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                {restylingAll
                  ? 'Aplicando Diretor Inteligente nos cortes...'
                  : '✨ Aplicar Diretor Inteligente (Cima/Baixo + Tela Cheia nas Pausas)'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Lista de Clipes */}
      {tab === 'clips' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {clips.map((clip) => {
            const score = clip.virality?.total_score ?? 80;
            return (
              <div
                key={clip.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80 shadow-lg sm:flex-row"
              >
                {/* Player 9:16 */}
                <div className="relative aspect-[9/16] w-full shrink-0 bg-black sm:w-52">
                  <video
                    key={clip.video_url}
                    src={clip.video_url}
                    poster={clip.thumbnail_url || undefined}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-contain"
                  />
                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-xs font-extrabold text-emerald-400 backdrop-blur">
                    <Flame className="h-3.5 w-3.5 fill-emerald-400" />
                    {score}/100
                  </div>
                </div>

                {/* Detalhes + Virality Score */}
                <div className="flex flex-1 flex-col justify-between p-4 space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span className="font-mono">
                        {formatSeconds(clip.start_sec)} – {formatSeconds(clip.end_sec)} (
                        {clip.duration.toFixed(0)}s)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(clip.style?.last_layout?.shot_count ?? 0) > 1 && (
                          <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/25">
                            {clip.style.last_layout?.shot_count} cenas auto
                          </span>
                        )}
                        {clip.virality?.hook_type && (
                          <span className="rounded bg-zinc-800 px-2 py-0.5 uppercase tracking-wider text-[10px] text-zinc-300">
                            {clip.virality.hook_type}
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-sm font-bold leading-snug text-white">
                      {clip.title}
                    </h3>

                    {/* Barras de Viralidade */}
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-2.5 text-[11px]">
                      {[
                        { label: 'Gancho', val: clip.virality?.hook_score ?? 20 },
                        { label: 'Retenção', val: clip.virality?.engagement_score ?? 20 },
                        { label: 'Valor', val: clip.virality?.value_score ?? 20 },
                        { label: 'Share', val: clip.virality?.shareability_score ?? 20 },
                      ].map((m) => (
                        <div key={m.label}>
                          <div className="flex justify-between text-zinc-400">
                            <span>{m.label}</span>
                            <span className="font-semibold text-zinc-200">{m.val}/25</span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${Math.min(100, (m.val / 25) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {clip.reasoning && (
                      <p className="text-xs text-zinc-400 line-clamp-2">{clip.reasoning}</p>
                    )}

                    {clip.text && (
                      <p className="rounded-lg bg-zinc-950/50 p-2 text-[11px] italic text-zinc-400 line-clamp-3">
                        &ldquo;{clip.text}&rdquo;
                      </p>
                    )}
                  </div>

                  {/* Ações */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/80">
                    <a
                      href={clip.video_url}
                      download={`${clip.title.replace(/[^a-z0-9]/gi, '_').slice(0, 40) || 'corte'}.mp4`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Baixar MP4
                    </a>

                    <button
                      type="button"
                      onClick={() => setEditingClip(clip)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-700"
                    >
                      <Sliders className="h-3.5 w-3.5 text-emerald-400" />
                      Estúdio
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteClip(clip.id)}
                      className="rounded-lg border border-zinc-800 p-2 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                      title="Excluir corte"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Aba Transcrição & Corte Manual */}
      {tab === 'transcript' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Painel Corte Manual */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 space-y-4 lg:col-span-5 h-fit">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Scissors className="h-4 w-4 text-emerald-400" />
              <span>Criar Novo Corte Manual 9:16</span>
            </div>
            <p className="text-xs text-zinc-400">
              Clique em uma frase da transcrição ao lado para preencher o início ou escolha os segundos exatos:
            </p>

            <div>
              <label className="mb-1 block text-xs text-zinc-400">Manchete do Corte</label>
              <input
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Início (seg)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={manualStart}
                  onChange={(e) => setManualStart(Number(e.target.value))}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Fim (seg)</label>
                <input
                  type="number"
                  step="0.5"
                  min={manualStart + 1}
                  value={manualEnd}
                  onChange={(e) => setManualEnd(Number(e.target.value))}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {manualError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                {manualError}
              </div>
            )}

            <button
              type="button"
              disabled={creatingManual}
              onClick={handleCreateManual}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {creatingManual ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Renderizar Corte Manual 9:16
            </button>
          </div>

          {/* Linhas da Transcrição */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 lg:col-span-7">
            <h3 className="mb-3 text-sm font-bold text-white">
              Transcrição Completa Sincronizada ({task.transcript_lines?.length || 0} blocos)
            </h3>
            <div className="max-h-[520px] space-y-2 overflow-y-auto pr-2">
              {(task.transcript_lines || []).map((ln, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setManualStart(ln.start_sec);
                    setManualEnd(
                      Math.min(
                        task.source_duration || ln.start_sec + 35,
                        Math.max(ln.end_sec + 15, ln.start_sec + 25),
                      ),
                    );
                    setManualTitle(ln.text.split(/[.!?]/)[0].slice(0, 48));
                  }}
                  className="flex w-full items-start gap-3 rounded-xl border border-zinc-800/60 bg-zinc-950/60 p-3 text-left transition hover:border-emerald-500/50 hover:bg-zinc-950"
                >
                  <span className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-emerald-400">
                    {ln.start_time}
                  </span>
                  <span className="text-xs leading-relaxed text-zinc-300">{ln.text}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {editingClip && (
        <ClipStudioModal
          clip={editingClip}
          sourceDuration={task.source_duration}
          templates={templates}
          fonts={fonts}
          onClose={() => setEditingClip(null)}
          onUpdated={(upd) => {
            setEditingClip(upd);
            setTask((prev) =>
              prev
                ? {
                    ...prev,
                    clips: (prev.clips || []).map((c) => (c.id === upd.id ? upd : c)),
                  }
                : prev,
            );
          }}
        />
      )}
    </div>
  );
}
