import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Crop,
  Layers,
  Loader2,
  MousePointerClick,
  Palette,
  Scissors,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import { fetchClipLayoutPlan, rerenderClip, resolveClipSourceFrameUrl } from '../api';
import type {
  CaptionTemplate,
  ClipItem,
  ClipWord,
  CropMode,
  FontItem,
  SplitNormBox,
} from '../types';

interface Props {
  clip: ClipItem;
  sourceDuration: number;
  templates: CaptionTemplate[];
  fonts: FontItem[];
  onClose: () => void;
  onUpdated: (updated: ClipItem) => void;
}

function normToPercentRect(
  norm: SplitNormBox,
  slotAspect: number,
  srcAspect = 16 / 9,
) {
  const zoom = Math.max(1, norm.zoom || 1.3);
  let maxWFrac = 1;
  let maxHFrac = 1;
  if (srcAspect > slotAspect) {
    maxHFrac = 1;
    maxWFrac = slotAspect / srcAspect;
  } else {
    maxWFrac = 1;
    maxHFrac = srcAspect / slotAspect;
  }
  const wFrac = Math.min(1, maxWFrac / zoom);
  const hFrac = Math.min(1, maxHFrac / zoom);
  const left = Math.max(0, Math.min(1 - wFrac, norm.cx - wFrac / 2));
  const top = Math.max(0, Math.min(1 - hFrac, norm.cy - hFrac / 2));
  return {
    left: `${(left * 100).toFixed(1)}%`,
    top: `${(top * 100).toFixed(1)}%`,
    width: `${(wFrac * 100).toFixed(1)}%`,
    height: `${(hFrac * 100).toFixed(1)}%`,
  };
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
  const [cropMode, setCropMode] = useState<CropMode>(
    clip.style?.crop_mode || 'auto_opus',
  );

  // Controles Split-Screen Cima & Baixo (OpusClip)
  const [splitRatio, setSplitRatio] = useState<number>(
    clip.style?.split_ratio ?? 0.5,
  );
  const [swapSplit, setSwapSplit] = useState<boolean>(
    Boolean(clip.style?.swap_split),
  );
  const [topFit169, setTopFit169] = useState<boolean>(
    Boolean(clip.style?.top_fit_16_9),
  );
  const [useCustomSplitBoxes, setUseCustomSplitBoxes] = useState<boolean>(
    Boolean(clip.style?.top_box_manual || clip.style?.bottom_box_manual),
  );
  const [topBox, setTopBox] = useState<SplitNormBox>(
    clip.style?.top_box_manual ||
      clip.style?.last_layout?.top_norm || { cx: 0.45, cy: 0.5, zoom: 1.05 },
  );
  const [botBox, setBotBox] = useState<SplitNormBox>(
    clip.style?.bottom_box_manual ||
      clip.style?.last_layout?.bot_norm || { cx: 0.82, cy: 0.22, zoom: 2.4 },
  );
  const [activeTargetBox, setActiveTargetBox] = useState<'top' | 'bot'>('bot');
  const [srcAspect, setSrcAspect] = useState<number>(16 / 9);
  const [detectingFaces, setDetectingFaces] = useState(false);

  // Controles modo único
  const [useManualPan, setUseManualPan] = useState(
    clip.style?.manual_x_bias !== null && clip.style?.manual_x_bias !== undefined,
  );
  const [manualXBias, setManualXBias] = useState<number>(
    typeof clip.style?.manual_x_bias === 'number' ? clip.style.manual_x_bias : 0.5,
  );

  // Estilo de Legendas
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
  const [useCustomPosY, setUseCustomPosY] = useState<boolean>(
    clip.style?.position_y_override !== null &&
      clip.style?.position_y_override !== undefined,
  );
  const [posY, setPosY] = useState<number>(
    Math.round((clip.style?.position_y_override ?? 0.5) * 100),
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

  const [activeTab, setActiveTab] = useState<'split' | 'style' | 'trim' | 'words'>('split');
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState(clip.video_url);
  const frameImgRef = useRef<HTMLDivElement>(null);

  const boundsChanged =
    Math.abs(startSec - clip.start_sec) > 0.05 ||
    Math.abs(endSec - clip.end_sec) > 0.05;

  // Carrega plano automático de rostos ao abrir se ainda não tiver caixas salvas
  useEffect(() => {
    if (!clip.style?.top_box_manual && !clip.style?.bottom_box_manual) {
      fetchClipLayoutPlan(clip.id, 'split_top_bottom', swapSplit)
        .then((plan) => {
          if (plan.src_w && plan.src_h) {
            setSrcAspect(plan.src_w / plan.src_h);
          }
          if (plan.top_norm) setTopBox(plan.top_norm);
          if (plan.bot_norm) setBotBox(plan.bot_norm);
        })
        .catch(() => {});
    }
  }, [clip.id, clip.style?.bottom_box_manual, clip.style?.top_box_manual, swapSplit]);

  async function handleAutoDetectSplit(nextSwap = swapSplit) {
    setDetectingFaces(true);
    try {
      const plan = await fetchClipLayoutPlan(clip.id, 'split_top_bottom', nextSwap);
      if (plan.src_w && plan.src_h) setSrcAspect(plan.src_w / plan.src_h);
      if (plan.top_norm) setTopBox(plan.top_norm);
      if (plan.bot_norm) setBotBox(plan.bot_norm);
      setUseCustomSplitBoxes(false);
      setCropMode('split_top_bottom');
    } catch {
      // ignore
    } finally {
      setDetectingFaces(false);
    }
  }

  function handleFrameClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!frameImgRef.current) return;
    const rect = frameImgRef.current.getBoundingClientRect();
    const cx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const cy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    setCropMode('split_top_bottom');
    setUseCustomSplitBoxes(true);
    if (activeTargetBox === 'top') {
      setTopBox((prev) => ({ ...prev, cx: Number(cx.toFixed(3)), cy: Number(cy.toFixed(3)) }));
    } else {
      setBotBox((prev) => ({ ...prev, cx: Number(cx.toFixed(3)), cy: Number(cy.toFixed(3)) }));
    }
  }

  function handleInvertTopBottom() {
    const nextSwap = !swapSplit;
    setSwapSplit(nextSwap);
    setTopBox(botBox);
    setBotBox(topBox);
  }

  async function handleApply() {
    setRendering(true);
    setError(null);
    try {
      const isSplit = cropMode === 'split_top_bottom' || cropMode === 'auto_opus';
      const payload: Record<string, unknown> = {
        title,
        start_sec: Number(startSec),
        end_sec: Number(endSec),
        template_id: templateId,
        crop_mode: cropMode,
        manual_x_bias: !isSplit && useManualPan ? manualXBias : null,
        split_ratio: splitRatio,
        swap_split: swapSplit,
        top_fit_16_9: topFit169,
        top_box_manual:
          cropMode === 'split_top_bottom' && useCustomSplitBoxes ? topBox : null,
        bottom_box_manual:
          cropMode === 'split_top_bottom' && useCustomSplitBoxes ? botBox : null,
        show_hook_title: showHookTitle,
        include_captions: includeCaptions,
        resolution,
        font_override: fontOverride || null,
        font_size_override: fontSizeOverride,
        position_y_override: useCustomPosY ? posY / 100 : null,
        primary_color_override: primaryColor || null,
        highlight_color_override: highlightColor || null,
      };
      if (!boundsChanged) {
        payload.words = words;
      }
      const updated = await rerenderClip(clip.id, payload);
      setPreviewUrl(updated.video_url);
      setWords((updated.words || []).map((w) => ({ ...w })));
      if (updated.style?.last_layout?.top_norm && !useCustomSplitBoxes) {
        setTopBox(updated.style.last_layout.top_norm);
      }
      if (updated.style?.last_layout?.bot_norm && !useCustomSplitBoxes) {
        setBotBox(updated.style.last_layout.bot_norm);
      }
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao re-renderizar clipe.');
    } finally {
      setRendering(false);
    }
  }

  const topSlotAspect = (9 / 16) / splitRatio;
  const botSlotAspect = (9 / 16) / (1 - splitRatio);
  const topRectStyle = normToPercentRect(topBox, topSlotAspect, srcAspect);
  const botRectStyle = normToPercentRect(botBox, botSlotAspect, srcAspect);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-5 backdrop-blur-sm">
      <div className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h2 className="text-base font-bold text-white">
                Estúdio ClipesWill — Cortes Inteligentes Cima & Baixo (OpusClip)
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Posicione o conteúdo em cima e o rosto/facecam embaixo (ou 2 pessoas), customize legendas e renderize sem marca d&apos;água.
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
          <div className="flex flex-col items-center justify-center border-b border-zinc-800 bg-zinc-950 p-4 lg:col-span-4 lg:border-b-0 lg:border-r">
            <div className="relative aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-xl">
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
                    Renderizando 9:16...
                  </span>
                </div>
              )}
            </div>
            <div className="mt-2.5 text-center text-xs text-zinc-400">
              Duração: <span className="font-semibold text-zinc-200">{(endSec - startSec).toFixed(1)}s</span> •{' '}
              Modo:{' '}
              <span className="font-semibold text-emerald-400">
                {cropMode === 'auto_opus'
                  ? 'Auto OpusClip'
                  : cropMode === 'split_top_bottom'
                  ? 'Cima & Baixo'
                  : cropMode}
              </span>
            </div>
          </div>

          {/* Painel Direito */}
          <div className="flex flex-col lg:col-span-8">
            {/* Abas */}
            <div className="flex flex-wrap border-b border-zinc-800 bg-zinc-900/60 px-5 pt-2.5 gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('split')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-bold transition ${
                  activeTab === 'split'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Cima & Baixo (OpusClip)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('style')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-bold transition ${
                  activeTab === 'style'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                Legendas & Fontes
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('trim')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-bold transition ${
                  activeTab === 'trim'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Scissors className="h-3.5 w-3.5" />
                Tempo & Manchete
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('words')}
                className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-bold transition ${
                  activeTab === 'words'
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                Palavras ({words.length})
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* ABA 1: CIMA & BAIXO OPUSCLIP */}
              {activeTab === 'split' && (
                <div className="space-y-4">
                  {/* Seletor rápido de modo */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      {
                        id: 'auto_opus',
                        title: '✨ Diretor Dinâmico',
                        desc: 'Cima/Baixo + Tela Cheia nas pausas!',
                      },
                      {
                        id: 'split_top_bottom',
                        title: '📱 Cima & Baixo Fixo',
                        desc: 'Tela dividida o tempo todo + ajuste livre',
                      },
                      {
                        id: 'face_track',
                        title: '🎯 Rosto Cheio',
                        desc: '1 pessoa em 9:16 vertical',
                      },
                      {
                        id: 'split_blur',
                        title: '🎬 Cinema Blur',
                        desc: '16:9 central desfocado',
                      },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCropMode(m.id as CropMode)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          cropMode === m.id
                            ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/40'
                            : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                        }`}
                      >
                        <div className="text-xs font-bold text-white">{m.title}</div>
                        <div className="mt-0.5 text-[10px] text-zinc-400">{m.desc}</div>
                      </button>
                    ))}
                  </div>

                  {cropMode === 'auto_opus' &&
                    (clip.style?.last_layout?.segments?.length ?? 0) > 1 && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2">
                        <div className="text-xs font-bold text-emerald-300">
                          🎬 Roteiro Automático de Câmeras ({clip.style.last_layout?.segments?.length} cenas detectadas):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {clip.style.last_layout?.segments?.map((seg, idx) => (
                            <span
                              key={idx}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                seg.mode === 'split_top_bottom'
                                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                                  : 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                              }`}
                            >
                              {seg.start.toFixed(1)}s–{seg.end.toFixed(1)}s:{' '}
                              {seg.mode === 'split_top_bottom'
                                ? '📱 Cima & Baixo (React)'
                                : seg.mode === 'split_blur'
                                ? '🎬 16:9 Inteiro'
                                : '🎯 Tela Cheia (Pausa/Comentário)'}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Inspetor Visual 16:9 quando em Split ou Auto Opus */}
                  {(cropMode === 'split_top_bottom' || cropMode === 'auto_opus') && (
                    <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                          <MousePointerClick className="h-4 w-4 text-emerald-400" />
                          <span>
                            Clique no quadro 16:9 abaixo para posicionar:{' '}
                          </span>
                          <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5">
                            <button
                              type="button"
                              onClick={() => setActiveTargetBox('top')}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                                activeTargetBox === 'top'
                                  ? 'bg-sky-500 text-zinc-950'
                                  : 'text-sky-300 hover:bg-zinc-800'
                              }`}
                            >
                              Quadro de CIMA
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTargetBox('bot')}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                                activeTargetBox === 'bot'
                                  ? 'bg-emerald-500 text-zinc-950'
                                  : 'text-emerald-300 hover:bg-zinc-800'
                              }`}
                            >
                              Quadro de BAIXO (Facecam)
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={detectingFaces}
                            onClick={() => handleAutoDetectSplit(swapSplit)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                          >
                            {detectingFaces ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Wand2 className="h-3.5 w-3.5" />
                            )}
                            Auto-Focar IA
                          </button>

                          <button
                            type="button"
                            onClick={handleInvertTopBottom}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-700"
                          >
                            <ArrowUpDown className="h-3.5 w-3.5 text-emerald-400" />
                            Inverter Cima ⇅ Baixo
                          </button>
                        </div>
                      </div>

                      {/* Quadro 16:9 interativo com retângulos CIMA (Azul) e BAIXO (Verde) */}
                      <div
                        ref={frameImgRef}
                        onClick={handleFrameClick}
                        className="relative mx-auto aspect-video w-full max-w-xl cursor-crosshair overflow-hidden rounded-xl border border-zinc-700 bg-black select-none"
                      >
                        <img
                          src={resolveClipSourceFrameUrl(clip.id)}
                          alt="Quadro original 16:9"
                          className="h-full w-full object-cover"
                          draggable={false}
                        />

                        {/* Retângulo CIMA */}
                        {!topFit169 ? (
                          <div
                            style={topRectStyle}
                            className={`pointer-events-none absolute border-2 transition-all ${
                              activeTargetBox === 'top'
                                ? 'border-sky-400 bg-sky-400/15 shadow-[0_0_15px_rgba(56,189,248,0.4)]'
                                : 'border-sky-400/75 bg-sky-400/5'
                            }`}
                          >
                            <span className="absolute left-1 top-1 rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-950">
                              CIMA
                            </span>
                          </div>
                        ) : (
                          <div className="pointer-events-none absolute inset-0 border-2 border-dashed border-sky-400/80">
                            <span className="absolute left-1.5 top-1.5 rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-950">
                              CIMA (16:9 INTEIRO)
                            </span>
                          </div>
                        )}

                        {/* Retângulo BAIXO */}
                        <div
                          style={botRectStyle}
                          className={`pointer-events-none absolute border-2 transition-all ${
                            activeTargetBox === 'bot'
                              ? 'border-emerald-400 bg-emerald-400/20 shadow-[0_0_15px_rgba(52,211,153,0.5)]'
                              : 'border-emerald-400/80 bg-emerald-400/10'
                          }`}
                        >
                          <span className="absolute left-1 top-1 rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-950">
                            BAIXO
                          </span>
                        </div>
                      </div>

                      {/* Sliders de Zoom e Proporção */}
                      <div className="grid gap-4 sm:grid-cols-3 pt-1">
                        <div>
                          <label className="mb-1 flex justify-between text-xs text-sky-300">
                            <span>Zoom Quadro de CIMA</span>
                            <span className="font-bold">{topBox.zoom.toFixed(2)}x</span>
                          </label>
                          <input
                            type="range"
                            min={100}
                            max={360}
                            disabled={topFit169}
                            value={Math.round(topBox.zoom * 100)}
                            onChange={(e) => {
                              setCropMode('split_top_bottom');
                              setUseCustomSplitBoxes(true);
                              setTopBox((p) => ({ ...p, zoom: Number(e.target.value) / 100 }));
                            }}
                            className="w-full accent-sky-400 disabled:opacity-40"
                          />
                        </div>

                        <div>
                          <label className="mb-1 flex justify-between text-xs text-emerald-300">
                            <span>Zoom Quadro de BAIXO</span>
                            <span className="font-bold">{botBox.zoom.toFixed(2)}x</span>
                          </label>
                          <input
                            type="range"
                            min={100}
                            max={380}
                            value={Math.round(botBox.zoom * 100)}
                            onChange={(e) => {
                              setCropMode('split_top_bottom');
                              setUseCustomSplitBoxes(true);
                              setBotBox((p) => ({ ...p, zoom: Number(e.target.value) / 100 }));
                            }}
                            className="w-full accent-emerald-400"
                          />
                        </div>

                        <div>
                          <label className="mb-1 flex justify-between text-xs text-zinc-300">
                            <span>Divisão Topo / Baixo</span>
                            <span className="font-bold">
                              {Math.round(splitRatio * 100)}% / {Math.round((1 - splitRatio) * 100)}%
                            </span>
                          </label>
                          <input
                            type="range"
                            min={38}
                            max={62}
                            value={Math.round(splitRatio * 100)}
                            onChange={(e) => setSplitRatio(Number(e.target.value) / 100)}
                            className="w-full accent-emerald-500"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-3">
                        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={topFit169}
                            onChange={(e) => {
                              setTopFit169(e.target.checked);
                              setCropMode('split_top_bottom');
                            }}
                            className="accent-sky-400"
                          />
                          Encaixar vídeo 16:9 inteiro sem cortes no Quadro de Cima (ótimo p/ React com textos/imagens largas)
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Pan manual quando em tela cheia única */}
                  {cropMode === 'face_track' || cropMode === 'center' ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3.5 space-y-2">
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useManualPan}
                          onChange={(e) => setUseManualPan(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        <Crop className="h-3.5 w-3.5 text-emerald-400" />
                        Posição horizontal manual no modo tela cheia ({Math.round(manualXBias * 100)}%)
                      </label>
                      {useManualPan && (
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(manualXBias * 100)}
                          onChange={(e) => setManualXBias(Number(e.target.value) / 100)}
                          className="w-full accent-emerald-500"
                        />
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* ABA 2: ESTILO & LEGENDAS */}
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
                        Qualidade Final
                      </label>
                      <select
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="720p">720x1280 (HD Rápido)</option>
                        <option value="1080p">1080x1920 (Full HD)</option>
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
                      <label className="mb-1 flex items-center justify-between text-xs text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={useCustomPosY}
                            onChange={(e) => setUseCustomPosY(e.target.checked)}
                            className="accent-emerald-500"
                          />
                          Altura Manual (desmarcado = centro automático na divisa)
                        </span>
                        <span className="font-semibold text-white">{posY}%</span>
                      </label>
                      <input
                        type="range"
                        min={15}
                        max={88}
                        disabled={!useCustomPosY}
                        value={posY}
                        onChange={(e) => setPosY(Number(e.target.value))}
                        className="w-full accent-emerald-500 disabled:opacity-40"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">Cor Base</label>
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
                  </div>
                </>
              )}

              {/* ABA 3: TEMPO & MANCHETE */}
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
                </div>
              )}

              {/* ABA 4: PALAVRAS */}
              {activeTab === 'words' && (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-400">
                    Corrija qualquer palavra ou gíria mantendo o sincronismo exato:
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
            <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900/95 px-6 py-3.5">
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
