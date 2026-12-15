import { useState } from 'react';
import {
  Check,
  Crop,
  Loader2,
  Palette,
  Scissors,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { rerenderClip } from '../api';
import type { CaptionTemplate, ClipItem, ClipWord, FontItem } from '../types';

interface Props {
  clip: ClipItem;
  sourceDuration: number;
  templates: CaptionTemplate[];
  fonts: FontItem[];
  onClose: () => void;
  onUpdated: (updated: ClipItem) => void;
}

export function ClipStudioModal({
  clip,
  sourceDuration,
  templates,
  fonts,
  onClose,
  onUpdated,
}: Props) {
  const [title, setTitle] = useState(clip.title);
  const [startSec, setStartSec] = useState(clip.start_sec);
  const [endSec, setEndSec] = useState(clip.end_sec);
  const [templateId, setTemplateId] = useState(clip.style?.template_id || 'hormozi');
  const [cropMode, setCropMode] = useState<'face_track' | 'split_blur' | 'center'>(
    clip.style?.crop_mode || 'face_track',
  );
  const [useManualPan, setUseManualPan] = useState(
    clip.style?.manual_x_bias !== null && clip.style?.manual_x_bias !== undefined,
  );
  const [manualXBias, setManualXBias] = useState<number>(
    typeof clip.style?.manual_x_bias === 'number' ? clip.style.manual_x_bias : 0.5,
  );
  const [showHookTitle, setShowHookTitle] = useState(
    clip.style?.show_hook_title !== false,
  );
  const [includeCaptions, setIncludeCaptions] = useState(
    clip.style?.include_captions !== false,
  );
  const [resolution, setResolution] = useState<'720p' | '1080p'>(
    clip.style?.resolution || '720p',
  );
  const [fontOverride, setFontOverride] = useState<string>(
    clip.style?.font_override || '',
  );
  const [fontSizeOverride, setFontSizeOverride] = useState<number>(
    clip.style?.font_size_override || 34,
  );
  const [posY, setPosY] = useState<number>(
    Math.round((clip.style?.position_y_override ?? 0.76) * 100),
  );
  const [primaryColor, setPrimaryColor] = useState<string>(
    clip.style?.primary_color_override || '',
  );
  const [highlightColor, setHighlightColor] = useState<string>(
    clip.style?.highlight_color_override || '',
  );
  const [words, setWords] = useState<ClipWord[]>(
    (clip.words || []).map((w) => ({ ...w })),
  );
  const [activeTab, setActiveTab] = useState<'style' | 'trim' | 'words'>('style');
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState(clip.video_url);

  const boundsChanged =
    Math.abs(startSec - clip.start_sec) > 0.05 ||
    Math.abs(endSec - clip.end_sec) > 0.05;

  async function handleApply() {
    setRendering(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        title,
        start_sec: Number(startSec),
        end_sec: Number(endSec),
        template_id: templateId,
        crop_mode: cropMode,
        manual_x_bias: useManualPan ? manualXBias : null,
        show_hook_title: showHookTitle,
        include_captions: includeCaptions,
        resolution,
        font_override: fontOverride || null,
        font_size_override: fontSizeOverride,
        position_y_override: posY / 100,
        primary_color_override: primaryColor || null,
        highlight_color_override: highlightColor || null,
      };
      if (!boundsChanged) {
        payload.words = words;
      }
      const updated = await rerenderClip(clip.id, payload);
      setPreviewUrl(updated.video_url);
      setWords((updated.words || []).map((w) => ({ ...w })));
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao re-renderizar clipe.');
    } finally {
      setRendering(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-sm">
      <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h2 className="text-base font-bold text-white">
                Estúdio ClipesWill — Editor de Corte 9:16
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Ajuste manchete, estilo das legendas, enquadramento ou texto sincronizado e re-renderize sem marca d&apos;água.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Preview 9:16 */}
          <div className="flex flex-col items-center justify-center border-b border-zinc-800 bg-zinc-950 p-5 lg:col-span-5 lg:border-b-0 lg:border-r">
            <div className="relative aspect-[9/16] w-full max-w-[270px] overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-xl">
              <video
                key={previewUrl}
                src={previewUrl}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
              {rendering && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 backdrop-blur-xs">
                  <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                  <span className="text-xs font-semibold text-white">
                    Renderizando novo MP4 9:16...
                  </span>
                </div>
              )}
            </div>
            <div className="mt-3 text-center text-xs text-zinc-400">
              Duração: <span className="font-semibold text-zinc-200">{(endSec - startSec).toFixed(1)}s</span> •{' '}
              Resolução: <span className="font-semibold text-emerald-400">{resolution}</span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-col lg:col-span-7">
            {/* Tabs */}
            <div className="flex border-b border-zinc-800 bg-zinc-900/60 px-6 pt-3 gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('style')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition ${
                  activeTab === 'style'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                Estilo & Enquadramento
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('trim')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition ${
                  activeTab === 'trim'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Scissors className="h-3.5 w-3.5" />
                Corte & Manchete
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('words')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition ${
                  activeTab === 'words'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                Palavras ({words.length})
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {activeTab === 'style' && (
                <>
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Template de Legenda Dinâmica
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {templates.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTemplateId(t.id)}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            templateId === t.id
                              ? 'border-emerald-500 bg-emerald-500/10'
                              : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                          }`}
                        >
                          <div className="text-xs font-bold text-white">{t.name}</div>
                          <div className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                            {t.description}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-400">
                        Fonte Personalizada (22 fontes inclusas)
                      </label>
                      <select
                        value={fontOverride}
                        onChange={(e) => setFontOverride(e.target.value)}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="">Padrão do Template</option>
                        {fonts.map((f) => (
                          <option key={f.id} value={f.file}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-400">
                        Modo de Enquadramento 9:16
                      </label>
                      <select
                        value={cropMode}
                        onChange={(e) =>
                          setCropMode(e.target.value as 'face_track' | 'split_blur' | 'center')
                        }
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="face_track">Rastreamento Facial IA (9:16 Cheio)</option>
                        <option value="split_blur">Cinema Blur (Quadro 16:9 Inteiro)</option>
                        <option value="center">Corte Centralizado Clássico</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 flex justify-between text-xs text-zinc-400">
                        <span>Tamanho da Legenda</span>
                        <span className="font-semibold text-white">{fontSizeOverride}px</span>
                      </label>
                      <input
                        type="range"
                        min={20}
                        max={52}
                        value={fontSizeOverride}
                        onChange={(e) => setFontSizeOverride(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 flex justify-between text-xs text-zinc-400">
                        <span>Altura da Legenda (Y)</span>
                        <span className="font-semibold text-white">{posY}%</span>
                      </label>
                      <input
                        type="range"
                        min={20}
                        max={88}
                        value={posY}
                        onChange={(e) => setPosY(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">Cor Base (Opcional)</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={primaryColor || '#ffffff'}
                          onChange={(e) => setPrimaryColor(e.target.value)}
                          className="h-8 w-10 cursor-pointer rounded border border-zinc-700 bg-zinc-950"
                        />
                        {primaryColor && (
                          <button
                            type="button"
                            onClick={() => setPrimaryColor('')}
                            className="text-[11px] text-zinc-400 underline"
                          >
                            Resetar
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">
                        Cor Destaque Ativo
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={highlightColor || '#ffe000'}
                          onChange={(e) => setHighlightColor(e.target.value)}
                          className="h-8 w-10 cursor-pointer rounded border border-zinc-700 bg-zinc-950"
                        />
                        {highlightColor && (
                          <button
                            type="button"
                            onClick={() => setHighlightColor('')}
                            className="text-[11px] text-zinc-400 underline"
                          >
                            Resetar
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">Qualidade Final</label>
                      <select
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                      >
                        <option value="720p">720x1280 (HD Rápido)</option>
                        <option value="1080p">1080x1920 (Full HD)</option>
                      </select>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3.5 space-y-2">
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useManualPan}
                        onChange={(e) => setUseManualPan(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <Crop className="h-3.5 w-3.5 text-emerald-400" />
                      Ajustar posição horizontal da câmera manualmente
                    </label>
                    {useManualPan && (
                      <div className="pt-1">
                        <div className="flex justify-between text-[11px] text-zinc-400">
                          <span>Esquerda (0%)</span>
                          <span>Centro ({Math.round(manualXBias * 100)}%)</span>
                          <span>Direita (100%)</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(manualXBias * 100)}
                          onChange={(e) => setManualXBias(Number(e.target.value) / 100)}
                          className="w-full accent-emerald-500"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'trim' && (
                <div className="space-y-5">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                      Manchete de Gancho no Topo (Hook Title nos primeiros segundos)
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap gap-5">
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showHookTitle}
                        onChange={(e) => setShowHookTitle(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Exibir Manchete no Topo (Hook Title)
                    </label>

                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeCaptions}
                        onChange={(e) => setIncludeCaptions(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Queimar Legendas Sincronizadas no Vídeo
                    </label>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-400">
                        Início no Vídeo Original (segundos)
                      </label>
                      <input
                        type="number"
                        step="0.2"
                        min={0}
                        max={Math.max(0, endSec - 1)}
                        value={startSec}
                        onChange={(e) => setStartSec(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-400">
                        Fim no Vídeo Original (máx {sourceDuration.toFixed(1)}s)
                      </label>
                      <input
                        type="number"
                        step="0.2"
                        min={startSec + 1}
                        max={sourceDuration > 0 ? sourceDuration : 99999}
                        value={endSec}
                        onChange={(e) => setEndSec(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                  {boundsChanged && (
                    <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                      Ao alterar o intervalo de tempo, as palavras sincronizadas serão recarregadas automaticamente da transcrição em cache.
                    </p>
                  )}
                </div>
              )}

              {activeTab === 'words' && (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-400">
                    Corrija qualquer palavra ou gíria mantendo o sincronismo exato em milissegundos:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {words.map((w, idx) => (
                      <div
                        key={`${idx}-${w.start}`}
                        className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1"
                      >
                        <span className="mr-1.5 text-[10px] text-zinc-500">
                          {w.start.toFixed(1)}s
                        </span>
                        <input
                          type="text"
                          value={w.text}
                          onChange={(e) => {
                            const copy = [...words];
                            copy[idx] = { ...copy[idx], text: e.target.value };
                            setWords(copy);
                          }}
                          style={{ width: `${Math.max(3, w.text.length + 1)}ch` }}
                          className="bg-transparent text-xs font-medium text-white focus:text-emerald-300 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900/95 px-6 py-4">
              <a
                href={previewUrl}
                download={`${title.replace(/[^a-z0-9]/gi, '_').slice(0, 40) || 'clip'}.mp4`}
                className="text-xs font-medium text-emerald-400 hover:underline"
              >
                Baixar MP4 Atual
              </a>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={rendering}
                  onClick={handleApply}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {rendering ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Aplicar & Re-renderizar
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
