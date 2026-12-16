import { useEffect, useState } from 'react';
import { Download, Loader2, Mic, Sparkles, Upload, Video } from 'lucide-react';
import {
  fetchCloneStatus,
  generateClonedVoice,
  generatePortraitVideo,
} from '../api';

type StudioTab = 'voice' | 'video';
type CloneStatus = Awaited<ReturnType<typeof fetchCloneStatus>>;

interface Props {
  backendOnline: boolean;
}

const fieldClass =
  'w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none';

export function CloneStudio({ backendOnline }: Props) {
  const [tab, setTab] = useState<StudioTab>('voice');
  const [referenceAudio, setReferenceAudio] = useState<File | null>(null);
  const [portrait, setPortrait] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('pt');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<CloneStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!backendOnline) return;
    fetchCloneStatus()
      .then(setStatus)
      .catch((err: unknown) => {
        setStatusError(err instanceof Error ? err.message : 'Não foi possível consultar o motor local.');
      });
  }, [backendOnline]);

  async function handleGenerate() {
    setError(null);
    setAudioUrl(null);
    setVideoUrl(null);
    if (!backendOnline) {
      setError('Ligue o Motor Local para gerar voz e vídeo.');
      return;
    }
    if (!referenceAudio) {
      setError('Envie uma gravação de referência da voz.');
      return;
    }
    if (!text.trim()) {
      setError('Digite o texto que será falado.');
      return;
    }
    if (!consent) {
      setError('Confirme que tem autorização para usar a voz e a imagem enviadas.');
      return;
    }
    if (tab === 'video' && !portrait) {
      setError('Envie uma foto para montar o vídeo.');
      return;
    }

    const formData = new FormData();
    formData.append('reference_audio', referenceAudio);
    formData.append('text', text);
    formData.append('language', language);
    formData.append('consent', 'true');
    setLoading(true);
    try {
      if (tab === 'voice') {
        const result = await generateClonedVoice(formData);
        setAudioUrl(result.audio_url);
      } else {
        formData.append('portrait', portrait!);
        const result = await generatePortraitVideo(formData);
        setAudioUrl(result.audio_url);
        setVideoUrl(result.video_url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar a mídia.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-fuchsia-300">
          <Sparkles className="h-3.5 w-3.5" />
          Estúdio local de voz e vídeo
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-white">
          Clone Voz &amp; Vídeo
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Grave uma amostra, escreva seu roteiro e gere a fala usando o motor local.
        </p>
      </div>

      <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1">
        <button
          type="button"
          onClick={() => setTab('voice')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition ${
            tab === 'voice' ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Mic className="h-4 w-4" />
          Clone Voz
        </button>
        <button
          type="button"
          onClick={() => setTab('video')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition ${
            tab === 'video' ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Video className="h-4 w-4" />
          Clone Vídeo
        </button>
      </div>

      <section className="space-y-5 rounded-3xl border border-zinc-800 bg-gradient-to-b from-zinc-900 to-zinc-900/60 p-5 shadow-xl sm:p-7">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-zinc-200">Gravação de referência</span>
            <span className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/70 px-4 text-center hover:border-emerald-500/60">
              <Upload className="mb-2 h-6 w-6 text-emerald-400" />
              <span className="text-xs font-medium text-white">
                {referenceAudio?.name || 'Escolha áudio da sua voz'}
              </span>
              <span className="mt-1 text-[11px] text-zinc-500">WAV, MP3, M4A, OGG ou FLAC</span>
              <input
                type="file"
                accept="audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/flac,.m4a"
                className="hidden"
                onChange={(event) => setReferenceAudio(event.target.files?.[0] || null)}
              />
            </span>
            <span className="block text-[11px] text-zinc-500">
              Use uma gravação limpa, sem música ou ruído, com pelo menos alguns segundos de fala.
            </span>
          </label>

          {tab === 'video' ? (
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-zinc-200">Foto para o vídeo</span>
              <span className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/70 px-4 text-center hover:border-emerald-500/60">
                <Video className="mb-2 h-6 w-6 text-emerald-400" />
                <span className="text-xs font-medium text-white">
                  {portrait?.name || 'Escolha uma foto sua'}
                </span>
                <span className="mt-1 text-[11px] text-zinc-500">JPG, PNG ou WEBP</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(event) => setPortrait(event.target.files?.[0] || null)}
                />
              </span>
              <span className="block text-[11px] text-zinc-500">
                A versão local cria um retrato vertical com sua voz e movimento suave; não faz sincronização neural da boca.
              </span>
            </label>
          ) : (
            <div className="flex flex-col justify-center rounded-2xl border border-zinc-800 bg-zinc-950/50 p-4">
              <div className="text-sm font-semibold text-white">Processamento privado</div>
              <p className="mt-2 text-xs leading-5 text-zinc-400">
                A gravação é usada localmente como referência e removida após a geração. O modelo XTTS-v2 pode ser baixado no primeiro uso.
              </p>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <label className="space-y-2">
            <span className="text-sm font-semibold text-zinc-200">Texto para falar</span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={2500}
              rows={7}
              placeholder="Escreva aqui o que você quer falar..."
              className={`${fieldClass} resize-y`}
            />
            <span className="block text-right text-[11px] text-zinc-500">{text.length}/2500</span>
          </label>
          <label className="space-y-2">
            <span className="text-sm font-semibold text-zinc-200">Idioma da fala</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className={fieldClass}
            >
              <option value="pt">Português</option>
              <option value="en">Inglês</option>
              <option value="es">Espanhol</option>
            </select>
            <p className="text-[11px] leading-5 text-zinc-500">
              A voz é sintetizada com base no áudio de referência enviado.
            </p>
          </label>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-xs leading-5 text-zinc-300">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-1 accent-emerald-500"
          />
          Confirmo que a voz e, quando aplicável, a imagem são minhas ou que tenho autorização para usá-las.
        </label>

        {status && !status.voice.installed && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-5 text-amber-200">
            {status.voice.message} Instale o motor com <code>python -m pip install -r backend/requirements.txt</code> e reinicie a API.
          </div>
        )}
        {statusError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {statusError}
          </div>
        )}
        {!backendOnline && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            Conecte o Motor Local para usar os modelos de voz e vídeo.
          </div>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading || !backendOnline}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-6 py-3.5 text-sm font-extrabold text-zinc-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {loading ? 'Gerando localmente... pode levar alguns minutos' : tab === 'voice' ? 'Gerar áudio com minha voz' : 'Gerar vídeo com minha foto'}
        </button>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {audioUrl && (
          <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <div className="text-sm font-bold text-emerald-300">
              {tab === 'voice' ? 'Áudio gerado' : 'Voz do vídeo'}
            </div>
            <audio controls src={audioUrl} className="w-full" />
            <a
              href={audioUrl}
              download="clipeswill-voz.wav"
              className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300 hover:text-white"
            >
              <Download className="h-4 w-4" />
              Baixar áudio
            </a>
            {videoUrl && (
              <div className="space-y-3 border-t border-zinc-800 pt-4">
                <video controls src={videoUrl} className="mx-auto max-h-[70vh] rounded-xl bg-black" />
                <a
                  href={videoUrl}
                  download="clipeswill-video.mp4"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300 hover:text-white"
                >
                  <Download className="h-4 w-4" />
                  Baixar vídeo MP4
                </a>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
