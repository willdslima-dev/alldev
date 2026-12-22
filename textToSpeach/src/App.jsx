import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  FileAudio,
  KeyRound,
  LoaderCircle,
  Mic2,
  Music2,
  Plus,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  X,
} from "lucide-react";

const MODELS = [
  { id: "eleven_multilingual_v2", name: "Eleven Multilingual v2", detail: "Mais natural" },
  { id: "eleven_turbo_v2_5", name: "Eleven Turbo v2.5", detail: "Mais rápido" },
  { id: "eleven_flash_v2_5", name: "Eleven Flash v2.5", detail: "Baixa latência" },
];

const INITIAL_SETTINGS = {
  stability: 0.5,
  similarity_boost: 0.75,
  style: 0,
  use_speaker_boost: true,
};

function getSavedVoice() {
  try {
    const savedVoice = localStorage.getItem("voz-studio.voice");
    return savedVoice ? JSON.parse(savedVoice) : null;
  } catch {
    return null;
  }
}

async function readError(response) {
  try {
    const body = await response.json();
    const detail = body.detail;
    if (typeof detail === "string") return detail;
    if (detail?.message) return detail.message;
    if (body.message) return body.message;
  } catch {
    return "Não foi possível concluir a solicitação.";
  }
  return "Não foi possível concluir a solicitação.";
}

function App() {
  const [text, setText] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [selectedVoice, setSelectedVoice] = useState(getSavedVoice);
  const [voices, setVoices] = useState([]);
  const [modelId, setModelId] = useState(MODELS[0].id);
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cloneName, setCloneName] = useState("");
  const [sampleFile, setSampleFile] = useState(null);
  const [hasConsent, setHasConsent] = useState(false);
  const [manualVoiceId, setManualVoiceId] = useState("");
  const [manualVoiceName, setManualVoiceName] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  function chooseVoice(voice) {
    setSelectedVoice(voice);
    localStorage.setItem("voz-studio.voice", JSON.stringify(voice));
    setNotice(`Voz “${voice.name}” selecionada.`);
    setError("");
  }

  async function loadVoices() {
    if (!apiKey.trim()) {
      setError("Adicione sua chave de API antes de carregar as vozes.");
      return;
    }

    setLoadingVoices(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/voices", {
        headers: { "xi-api-key": apiKey.trim() },
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json();
      setVoices(data.voices ?? []);
      setNotice(`${data.voices?.length ?? 0} vozes carregadas da sua conta.`);
    } catch (requestError) {
      setError(requestError.message || "Não foi possível carregar suas vozes.");
    } finally {
      setLoadingVoices(false);
    }
  }

  async function createVoiceClone(event) {
    event.preventDefault();
    if (!apiKey.trim()) {
      setError("Informe sua chave de API para criar uma voz.");
      return;
    }
    if (!sampleFile || !cloneName.trim() || !hasConsent) {
      setError("Preencha o nome, escolha um áudio e confirme que pode usar essa voz.");
      return;
    }

    setCloning(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("name", cloneName.trim());
      formData.append("files", sampleFile);
      const response = await fetch("/api/voices/clone", {
        method: "POST",
        headers: { "xi-api-key": apiKey.trim() },
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json();
      if (!data.voice_id) throw new Error("A API não retornou o identificador da voz.");

      const voice = { voice_id: data.voice_id, name: cloneName.trim() };
      chooseVoice(voice);
      setVoices((currentVoices) => [voice, ...currentVoices]);
      setCloneName("");
      setSampleFile(null);
      setHasConsent(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice("Voz criada e selecionada. Você já pode gerar seu áudio.");
    } catch (requestError) {
      setError(requestError.message || "Não foi possível criar a voz.");
    } finally {
      setCloning(false);
    }
  }

  function saveManualVoice(event) {
    event.preventDefault();
    if (!manualVoiceId.trim()) {
      setError("Informe o Voice ID da voz que deseja usar.");
      return;
    }
    chooseVoice({
      voice_id: manualVoiceId.trim(),
      name: manualVoiceName.trim() || "Minha voz",
    });
    setManualVoiceId("");
    setManualVoiceName("");
  }

  async function generateAudio() {
    if (!apiKey.trim()) {
      setError("Configure sua chave de API antes de gerar o áudio.");
      setSettingsOpen(true);
      return;
    }
    if (!selectedVoice?.voice_id) {
      setError("Selecione uma voz ou crie um clone para continuar.");
      setSettingsOpen(true);
      return;
    }
    if (!text.trim()) {
      setError("Escreva ou cole o texto que deseja narrar.");
      return;
    }

    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/speech/${encodeURIComponent(selectedVoice.voice_id)}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "xi-api-key": apiKey.trim(),
          },
          body: JSON.stringify({
            text: text.trim(),
            model_id: modelId,
            voice_settings: settings,
          }),
        },
      );
      if (!response.ok) throw new Error(await readError(response));
      const newAudioUrl = URL.createObjectURL(await response.blob());
      setAudioUrl(newAudioUrl);
      setNotice("Áudio pronto para ouvir e baixar.");
    } catch (requestError) {
      setError(requestError.message || "Não foi possível gerar o áudio.");
    } finally {
      setGenerating(false);
    }
  }

  const selectedModel = MODELS.find((model) => model.id === modelId) ?? MODELS[0];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Voz Studio início">
          <span className="brand-mark"><AudioLines size={21} strokeWidth={2.4} /></span>
          <span>voz<span className="brand-light">studio</span></span>
        </a>

        <div className="workspace-switcher">
          <span className="workspace-avatar">V</span>
          <span className="workspace-copy"><strong>Meu estúdio</strong><small>Plano pessoal</small></span>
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
          <span>Minhas vozes</span>
          <span className="nav-count">{voices.length || (selectedVoice ? 1 : 0)}</span>
        </button>

        <div className="sidebar-voices">
          <div className="sidebar-voices-heading">
            <span>SUAS VOZES</span>
            <button type="button" aria-label="Adicionar voz" onClick={() => setSettingsOpen(true)}>
              <Plus size={15} />
            </button>
          </div>
          {selectedVoice ? (
            <button className="voice-list-item" type="button" onClick={() => setSettingsOpen(true)}>
              <span className="voice-avatar"><Volume2 size={15} /></span>
              <span className="voice-list-copy"><strong>{selectedVoice.name}</strong><small>Voz selecionada</small></span>
              <span className="voice-dot" />
            </button>
          ) : (
            <button className="add-voice-hint" type="button" onClick={() => setSettingsOpen(true)}>
              <span className="add-voice-icon"><Plus size={15} /></span>
              <span>Adicione ou clone uma voz</span>
            </button>
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="credits-card">
            <div className="credits-top"><Sparkles size={15} /><span>Seu estúdio</span></div>
            <p>Use sua voz para criar narrações com qualidade profissional.</p>
            <button type="button" onClick={() => setSettingsOpen(true)}>Configurar voz <span>→</span></button>
          </div>
          <button className="profile-row" type="button" onClick={() => setSettingsOpen(true)}>
            <span className="profile-avatar">W</span>
            <span><strong>Workspace pessoal</strong><small>{apiKey ? "API conectada nesta sessão" : "Conecte sua conta"}</small></span>
            <Settings2 size={16} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Estúdio</span><span className="crumb-separator">/</span><strong>Text to Speech</strong></div>
          <div className="topbar-actions">
            <span className={`connection-pill ${apiKey ? "connected" : ""}`}>
              <span className="connection-dot" />
              {apiKey ? "Conectado" : "Não conectado"}
            </span>
            <button className="icon-button" type="button" aria-label="Configurações" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={18} />
            </button>
            <button className="profile-avatar top-avatar" type="button" onClick={() => setSettingsOpen(true)} aria-label="Configurar conta">W</button>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> VOZES QUE CONTAM HISTÓRIAS</div>
              <h1>Text to Speech</h1>
              <p>Transforme suas palavras em uma narração natural, pronta para seus vídeos.</p>
            </div>
            <button className="secondary-button help-button" type="button" onClick={() => setSettingsOpen(true)}>
              <KeyRound size={15} /> Configurar acesso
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

              {audioUrl && (
                <div className="generated-audio">
                  <div className="generated-heading">
                    <div className="generated-icon"><AudioLines size={17} /></div>
                    <div><strong>Sua narração está pronta</strong><span>{selectedVoice?.name} · MP3</span></div>
                    <a className="download-button" href={audioUrl} download="voz-studio-narracao.mp3">
                      <Download size={16} /> Baixar áudio
                    </a>
                  </div>
                  <audio controls src={audioUrl}>Seu navegador não suporta reprodução de áudio.</audio>
                </div>
              )}

              <div className="editor-actions">
                <div className="editor-action-note">
                  <ShieldCheck size={16} />
                  <span>Seu texto é enviado à ElevenLabs para gerar o áudio.</span>
                </div>
                <button
                  className="generate-button"
                  type="button"
                  onClick={generateAudio}
                  disabled={generating}
                >
                  {generating ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={17} />}
                  {generating ? "Gerando narração..." : "Gerar áudio"}
                  {!generating && <span className="button-arrow">→</span>}
                </button>
              </div>
            </section>

            <aside className="settings-column">
              <section className="control-card voice-control-card">
                <div className="control-card-heading">
                  <div><span className="control-label">SUA VOZ</span><h2>Voz escolhida</h2></div>
                  <button className="small-icon-button" type="button" aria-label="Configurar voz" onClick={() => setSettingsOpen(true)}><Settings2 size={16} /></button>
                </div>
                {selectedVoice ? (
                  <button className="selected-voice" type="button" onClick={() => setSettingsOpen(true)}>
                    <span className="selected-voice-icon"><AudioLines size={20} /></span>
                    <span className="selected-voice-copy"><strong>{selectedVoice.name}</strong><small>Voz pronta para narrar</small></span>
                    <ChevronDown size={16} />
                  </button>
                ) : (
                  <button className="empty-voice" type="button" onClick={() => setSettingsOpen(true)}>
                    <span className="empty-voice-icon"><Mic2 size={18} /></span>
                    <span><strong>Escolha uma voz</strong><small>Conecte sua conta para começar</small></span>
                    <span className="empty-voice-plus"><Plus size={16} /></span>
                  </button>
                )}
                <button className="voice-library-link" type="button" onClick={() => setSettingsOpen(true)}>
                  <Plus size={14} /> Gerenciar vozes
                </button>
              </section>

              <section className="control-card model-card">
                <div className="control-card-heading">
                  <div><span className="control-label">MODELO</span><h2>Qualidade de voz</h2></div>
                  <SlidersHorizontal size={16} className="muted-icon" />
                </div>
                <label className="select-label" htmlFor="model-select">Modelo de síntese</label>
                <div className="select-wrap">
                  <select id="model-select" value={modelId} onChange={(event) => setModelId(event.target.value)}>
                    {MODELS.map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}
                  </select>
                  <ChevronDown size={15} />
                </div>
                <div className="model-note"><span className="model-status" />{selectedModel.detail} · Português</div>
              </section>

              <section className="control-card tuning-card">
                <div className="control-card-heading">
                  <div><span className="control-label">AJUSTES</span><h2>Como deve soar?</h2></div>
                  <Volume2 size={17} className="muted-icon" />
                </div>
                <SliderControl
                  label="Estabilidade"
                  description="Mais expressiva"
                  value={settings.stability}
                  onChange={(value) => setSettings((current) => ({ ...current, stability: value }))}
                />
                <SliderControl
                  label="Semelhança"
                  description="Mais fiel à voz"
                  value={settings.similarity_boost}
                  onChange={(value) => setSettings((current) => ({ ...current, similarity_boost: value }))}
                />
                <SliderControl
                  label="Estilo"
                  description="Mais natural"
                  value={settings.style}
                  onChange={(value) => setSettings((current) => ({ ...current, style: value }))}
                />
                <label className="boost-toggle">
                  <span><strong>Realce de voz</strong><small>Preserva a presença da voz</small></span>
                  <input
                    type="checkbox"
                    checked={settings.use_speaker_boost}
                    onChange={(event) => setSettings((current) => ({ ...current, use_speaker_boost: event.target.checked }))}
                  />
                  <span className="toggle-track" />
                </label>
              </section>

              <div className="privacy-note"><ShieldCheck size={15} /><span>A chave da API fica apenas nesta sessão e não é salva no projeto.</span></div>
            </aside>
          </div>
          <footer className="page-footer"><span>Feito para dar voz às suas ideias.</span><span>Voz Studio <span className="footer-dot">·</span> powered by ElevenLabs API</span></footer>
        </div>
      </main>

      {settingsOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSettingsOpen(false);
        }}>
          <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <header className="modal-header">
              <div><span className="modal-icon"><Mic2 size={18} /></span><div><h2 id="settings-title">Configure sua voz</h2><p>Conecte sua conta ou adicione um Voice ID.</p></div></div>
              <button className="icon-button" type="button" onClick={() => setSettingsOpen(false)} aria-label="Fechar"><X size={18} /></button>
            </header>
            <div className="modal-body">
              {error && <div className="feedback feedback-error modal-feedback" role="alert"><CircleAlert size={16} /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Fechar"><X size={14} /></button></div>}
              {notice && !error && <div className="feedback feedback-success modal-feedback" role="status"><Check size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Fechar"><X size={14} /></button></div>}
              <label className="field-label" htmlFor="api-key">Chave de API da ElevenLabs</label>
              <div className="api-key-row">
                <KeyRound size={16} />
                <input
                  id="api-key"
                  type="password"
                  autoComplete="off"
                  placeholder="Cole sua chave de API"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                />
                <span className={apiKey ? "key-state ready" : "key-state"}>{apiKey ? "Pronta" : "Necessária"}</span>
              </div>
              <p className="field-help">A chave é mantida somente na memória desta aba. <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">Onde encontro minha chave? ↗</a></p>
              <button className="load-voices-button" type="button" onClick={loadVoices} disabled={loadingVoices || !apiKey.trim()}>
                {loadingVoices ? <LoaderCircle className="spin" size={16} /> : <AudioLines size={16} />}
                {loadingVoices ? "Carregando vozes..." : "Carregar vozes da minha conta"}
              </button>

              {voices.length > 0 && (
                <div className="voice-picker">
                  <label className="field-label" htmlFor="voice-select">Vozes da sua conta</label>
                  <div className="select-wrap">
                    <select
                      id="voice-select"
                      value={selectedVoice?.voice_id ?? ""}
                      onChange={(event) => {
                        const voice = voices.find((item) => item.voice_id === event.target.value);
                        if (voice) chooseVoice(voice);
                      }}
                    >
                      <option value="" disabled>Selecione uma voz</option>
                      {voices.map((voice) => <option key={voice.voice_id} value={voice.voice_id}>{voice.name}</option>)}
                    </select>
                    <ChevronDown size={15} />
                  </div>
                </div>
              )}

              <div className="modal-divider"><span>OU USE UMA VOZ QUE JÁ TEM</span></div>
              <form className="manual-voice-form" onSubmit={saveManualVoice}>
                <div className="manual-fields">
                  <label className="field-label">Voice ID<input value={manualVoiceId} onChange={(event) => setManualVoiceId(event.target.value)} placeholder="Ex.: 21m00Tcm4TlvDq8ikWAM" /></label>
                  <label className="field-label">Nome para exibição<input value={manualVoiceName} onChange={(event) => setManualVoiceName(event.target.value)} placeholder="Minha voz" /></label>
                </div>
                <button className="outline-button full-button" type="submit"><Check size={15} /> Usar este Voice ID</button>
              </form>

              <div className="modal-divider"><span>OU CRIE UM CLONE DE VOZ</span></div>
              <form className="clone-form" onSubmit={createVoiceClone}>
                <label className="field-label">Nome da voz<input value={cloneName} onChange={(event) => setCloneName(event.target.value)} placeholder="Ex.: Voz dos meus vídeos" /></label>
                <label className={`upload-zone ${sampleFile ? "has-file" : ""}`}>
                  <input ref={fileInputRef} type="file" accept="audio/*" onChange={(event) => setSampleFile(event.target.files?.[0] ?? null)} />
                  {sampleFile ? <FileAudio size={19} /> : <Upload size={19} />}
                  <span><strong>{sampleFile ? sampleFile.name : "Escolha o áudio de referência"}</strong><small>{sampleFile ? `${(sampleFile.size / 1024 / 1024).toFixed(1)} MB · Clique para trocar` : "MP3, WAV ou outro formato de áudio · até 25 MB"}</small></span>
                </label>
                <label className="consent-row">
                  <input type="checkbox" checked={hasConsent} onChange={(event) => setHasConsent(event.target.checked)} />
                  <span>Confirmo que tenho direito e consentimento para criar uma réplica desta voz.</span>
                </label>
                <button className="clone-button" type="submit" disabled={cloning}>
                  {cloning ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}
                  {cloning ? "Criando sua voz..." : "Criar voz a partir do áudio"}
                </button>
              </form>
              <div className="modal-security"><ShieldCheck size={15} /><span>O áudio é enviado à sua conta ElevenLabs para criar uma voz instantânea. Uso sujeito aos limites e custos da sua conta.</span></div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function SliderControl({ label, description, value, onChange }) {
  return (
    <label className="slider-control">
      <span className="slider-label-row"><strong>{label}</strong><span>{Math.round(value * 100)}%</span></span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.01"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="slider-description">{description}</span>
    </label>
  );
}

export default App;
