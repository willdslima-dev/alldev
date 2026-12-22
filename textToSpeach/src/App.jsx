import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  FileAudio,
  LoaderCircle,
  Mic2,
  Music2,
  Settings2,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import defaultVoiceAudioUrl from "../ElevenLabs_2026-12-22T19_17_09_André - Natural excitement_pvc_s50_sim75_v4.mp3";

const DEFAULT_VOICE_AUDIO_NAME =
  "ElevenLabs_2026-12-22T19_17_09_André - Natural excitement_pvc_s50_sim75_v4.mp3";

async function readError(response) {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
    if (body.detail?.message) return body.detail.message;
  } catch {
    return "Não foi possível concluir a geração local.";
  }
  return "Não foi possível concluir a geração local.";
}

function App() {
  const [text, setText] = useState("");
  const [referenceFile, setReferenceFile] = useState(null);
  const [referencePreviewUrl, setReferencePreviewUrl] = useState("");
  const [speed, setSpeed] = useState(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!referenceFile) {
      setReferencePreviewUrl("");
      return undefined;
    }
    const previewUrl = URL.createObjectURL(referenceFile);
    setReferencePreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [referenceFile]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const referenceUrl = referencePreviewUrl || defaultVoiceAudioUrl;
  const referenceName = referenceFile?.name || DEFAULT_VOICE_AUDIO_NAME;

  async function generateAudio() {
    if (!text.trim()) {
      setError("Escreva ou cole o texto que deseja narrar.");
      return;
    }

    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("text", text.trim());
      formData.append("speed", String(speed));
      if (referenceFile) formData.append("reference_audio", referenceFile);

      const response = await fetch("/api/speech", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const newAudioUrl = URL.createObjectURL(await response.blob());
      setAudioUrl(newAudioUrl);
      setNotice("Áudio gerado localmente. Você já pode ouvir e baixar.");
    } catch (requestError) {
      setError(requestError.message || "Não foi possível gerar o áudio local.");
    } finally {
      setGenerating(false);
    }
  }

  function chooseReferenceFile(event) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    if (!/\.(mp3|wav|flac)$/i.test(file.name)) {
      setError("Escolha um arquivo de áudio MP3, WAV ou FLAC.");
      event.target.value = "";
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("O áudio de referência não pode ultrapassar 25 MB.");
      event.target.value = "";
      return;
    }
    setReferenceFile(file);
    setAudioUrl("");
    setError("");
    setNotice("Áudio de referência atualizado.");
  }

  function useDefaultReference() {
    setReferenceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setAudioUrl("");
    setError("");
    setNotice("Áudio padrão da voz selecionado.");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Voz Studio início">
          <span className="brand-mark"><AudioLines size={21} strokeWidth={2.4} /></span>
          <span>voz<span className="brand-light">studio</span></span>
        </a>

        <div className="workspace-switcher">
          <span className="workspace-avatar">V</span>
          <span className="workspace-copy"><strong>Meu estúdio</strong><small>Processamento local</small></span>
          <ChevronDown size={15} />
        </div>

        <div className="nav-label">ESTÚDIO</div>
        <button className="nav-item active" type="button">
          <AudioLines size={17} />
          <span>Text to Speech</span>
          <span className="nav-shortcut">⌘ 1</span>
        </button>
        <button className="nav-item" type="button" onClick={() => setSettingsOpen(true)}>
          <Mic2 size={17} />
          <span>Áudio de referência</span>
          <span className="nav-count">1</span>
        </button>

        <div className="sidebar-voices">
          <div className="sidebar-voices-heading">
            <span>SUA VOZ</span>
            <button type="button" aria-label="Trocar áudio de referência" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={15} />
            </button>
          </div>
          <button className="voice-list-item" type="button" onClick={() => setSettingsOpen(true)}>
            <span className="voice-avatar"><Volume2 size={15} /></span>
            <span className="voice-list-copy"><strong>{referenceFile ? "Áudio personalizado" : "Voz padrão"}</strong><small>Referência local</small></span>
            <span className="voice-dot" />
          </button>
        </div>

        <div className="sidebar-bottom">
          <div className="credits-card">
            <div className="credits-top"><Sparkles size={15} /><span>Motor local</span></div>
            <p>Seu áudio de referência é usado direto no seu Mac, sem enviar para uma API.</p>
            <button type="button" onClick={() => setSettingsOpen(true)}>Trocar áudio <span>→</span></button>
          </div>
          <div className="profile-row">
            <span className="profile-avatar">W</span>
            <span><strong>Execução no Mac</strong><small>Sem chave de API</small></span>
            <ShieldCheck size={16} />
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Estúdio</span><span className="crumb-separator">/</span><strong>Text to Speech</strong></div>
          <div className="topbar-actions">
            <span className="connection-pill connected"><span className="connection-dot" />Local · sem API</span>
            <button className="icon-button" type="button" aria-label="Áudio de referência" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={18} />
            </button>
            <button className="profile-avatar top-avatar" type="button" onClick={() => setSettingsOpen(true)} aria-label="Trocar áudio de referência">W</button>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> SUA VOZ, PROCESSADA LOCALMENTE</div>
              <h1>Text to Speech</h1>
              <p>Transforme seu roteiro em uma narração usando o áudio de referência no seu Mac.</p>
            </div>
            <button className="secondary-button help-button" type="button" onClick={() => setSettingsOpen(true)}>
              <Music2 size={15} /> Áudio de referência
            </button>
          </section>

          {!settingsOpen && error && <div className="feedback feedback-error" role="alert"><CircleAlert size={17} /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Fechar"><X size={15} /></button></div>}
          {!settingsOpen && notice && !error && <div className="feedback feedback-success" role="status"><Check size={17} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Fechar"><X size={15} /></button></div>}

          <div className="workspace-grid">
            <section className="editor-card">
              <div className="editor-card-header">
                <div className="section-title-wrap">
                  <div className="section-icon"><Music2 size={17} /></div>
                  <div><h2>Seu roteiro</h2><p>Escreva o texto da sua narração</p></div>
                </div>
                <button className="text-action" type="button" onClick={() => setText("")} disabled={!text}>
                  Limpar texto
                </button>
              </div>

              <div className="text-editor-wrap">
                <textarea
                  aria-label="Texto para narração"
                  placeholder="Digite ou cole aqui o texto que deseja transformar em voz...&#10;&#10;Dica: escreva como você falaria. Pontuação e parágrafos ajudam a voz a soar mais natural."
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                <div className="editor-footer">
                  <div className="editor-hint"><span className="hint-dot" /> A pontuação ajuda a criar pausas naturais</div>
                  <span className="character-count">{text.length.toLocaleString("pt-BR")} caracteres</span>
                </div>
              </div>

              <div className={`generated-audio ${audioUrl ? "" : "sample-preview"}`}>
                {audioUrl ? (
                  <div className="generated-heading">
                    <div className="generated-icon"><AudioLines size={17} /></div>
                    <div><strong>Sua narração está pronta</strong><span>Qwen3-TTS local · WAV</span></div>
                    <a className="download-button" href={audioUrl} download="voz-studio-narracao.wav">
                      <Download size={16} /> Baixar áudio
                    </a>
                  </div>
                ) : (
                  <div className="generated-heading">
                    <div className="generated-icon"><AudioLines size={17} /></div>
                    <div><strong>{referenceFile ? "Sua amostra de voz" : "Amostra da voz padrão"}</strong><span>Ouça o áudio de referência</span></div>
                    <a className="download-button" href={referenceUrl} download={referenceName}>
                      <Download size={16} /> Baixar amostra
                    </a>
                  </div>
                )}
                <audio controls preload="none" src={audioUrl || referenceUrl}>
                  Seu navegador não suporta reprodução de áudio.
                </audio>
              </div>

              <div className="editor-actions">
                <div className="editor-action-note">
                  <ShieldCheck size={16} />
                  <span>Texto e referência são processados localmente no Mac.</span>
                </div>
                <button className="generate-button" type="button" onClick={generateAudio} disabled={generating}>
                  {generating ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={17} />}
                  {generating ? "Carregando modelo e gerando..." : "Gerar áudio"}
                  {!generating && <span className="button-arrow">→</span>}
                </button>
              </div>
            </section>

            <aside className="settings-column">
              <section className="control-card voice-control-card">
                <div className="control-card-heading">
                  <div><span className="control-label">SUA VOZ</span><h2>Áudio de referência</h2></div>
                  <button className="small-icon-button" type="button" aria-label="Trocar áudio" onClick={() => setSettingsOpen(true)}><Settings2 size={16} /></button>
                </div>
                <button className="selected-voice" type="button" onClick={() => setSettingsOpen(true)}>
                  <span className="selected-voice-icon"><AudioLines size={20} /></span>
                  <span className="selected-voice-copy"><strong>{referenceFile ? "Áudio personalizado" : "Voz padrão"}</strong><small>{referenceFile ? referenceFile.name : "Incluída no projeto"}</small></span>
                  <ChevronDown size={16} />
                </button>
                <button className="voice-library-link" type="button" onClick={() => setSettingsOpen(true)}>
                  <Music2 size={14} /> Trocar áudio de referência
                </button>
              </section>

              <section className="control-card model-card">
                <div className="control-card-heading">
                  <div><span className="control-label">MODELO LOCAL</span><h2>Qwen3-TTS · 0,6B Base</h2></div>
                  <AudioLines size={16} className="muted-icon" />
                </div>
                <div className="local-model-badge"><span className="model-status" />Clonagem de voz · Português</div>
                <p className="model-description">O modelo e o transcritor são baixados automaticamente na primeira geração.</p>
              </section>

              <section className="control-card tuning-card">
                <div className="control-card-heading">
                  <div><span className="control-label">AJUSTES</span><h2>Velocidade da fala</h2></div>
                  <Volume2 size={17} className="muted-icon" />
                </div>
                <SliderControl
                  label="Ritmo"
                  value={speed}
                  min={0.75}
                  max={1.25}
                  step={0.05}
                  onChange={setSpeed}
                />
              </section>

              <div className="privacy-note"><ShieldCheck size={15} /><span>Depois de baixar os modelos, texto e áudio permanecem no computador.</span></div>
            </aside>
          </div>
          <footer className="page-footer"><span>Feito para dar voz às suas ideias.</span><span>Voz Studio <span className="footer-dot">·</span> Qwen3-TTS local</span></footer>
        </div>
      </main>

      {settingsOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSettingsOpen(false);
        }}>
          <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <header className="modal-header">
              <div><span className="modal-icon"><Mic2 size={18} /></span><div><h2 id="settings-title">Áudio de referência</h2><p>Escolha qual gravação o modelo vai imitar.</p></div></div>
              <button className="icon-button" type="button" onClick={() => setSettingsOpen(false)} aria-label="Fechar"><X size={18} /></button>
            </header>
            <div className="modal-body">
              {error && <div className="feedback feedback-error modal-feedback" role="alert"><CircleAlert size={16} /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Fechar"><X size={14} /></button></div>}
              {notice && !error && <div className="feedback feedback-success modal-feedback" role="status"><Check size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Fechar"><X size={14} /></button></div>}
              <label className={`upload-zone ${referenceFile ? "has-file" : ""}`}>
                <input ref={fileInputRef} type="file" accept=".mp3,.wav,.flac,audio/mpeg,audio/wav,audio/flac" onChange={chooseReferenceFile} />
                {referenceFile ? <FileAudio size={19} /> : <AudioLines size={19} />}
                <span><strong>{referenceFile ? referenceFile.name : "Áudio padrão da voz selecionado"}</strong><small>{referenceFile ? `${(referenceFile.size / 1024 / 1024).toFixed(1)} MB · MP3, WAV ou FLAC` : "Será usado automaticamente enquanto nenhum outro áudio for escolhido"}</small></span>
                {!referenceFile && <Upload size={17} />}
              </label>
              {referenceFile && <button className="use-default-button" type="button" onClick={useDefaultReference}>Voltar ao áudio padrão</button>}
              <div className="reference-audio-preview">
                <span className="field-label">Prévia do áudio selecionado</span>
                <audio controls preload="none" src={referenceUrl}>Seu navegador não suporta reprodução de áudio.</audio>
              </div>
              <div className="modal-security"><ShieldCheck size={15} /><span>A amostra não é enviada a uma API. Na primeira geração, os modelos são baixados; depois, a síntese e a transcrição são executadas localmente. Use somente uma voz que você tem permissão para reproduzir.</span></div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function SliderControl({ label, value, min, max, step, onChange }) {
  return (
    <label className="slider-control">
      <span className="slider-label-row"><strong>{label}</strong><span>{value.toFixed(2).replace(".", ",")}×</span></span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="slider-description">Mais lento <span className="speed-divider">·</span> Mais rápido</span>
    </label>
  );
}

export default App;
