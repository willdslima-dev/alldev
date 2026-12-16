/* Estúdio Clone — Controlador Frontend (100% Português Brasil) */

const state = {
  voices: [],
  avatars: [],
  history: [],
  settings: {},
  hardware: {},
  voiceCaptureMode: "upload", // "upload" | "mic"
  recordedBlob: null,
  mediaRecorder: null,
  micStream: null,
  micSeconds: 0,
  micInterval: null,
  selectedAvatarId: "",
  videoSourceMode: "text",     // "text" | "audio"
  subAudioMode: "history_audio", // "history_audio" | "upload_audio"
  blurIntensity: "medio",      // "leve" | "medio" | "forte"
  historyFilter: "all",        // "all" | "audio" | "video"
  activeNarrationJobId: null,
  activeVideoJobId: null,
  ws: null,
  keysVisible: false,
};

/* =========================================================================
   UTILITÁRIOS E NOTIFICAÇÕES
   ========================================================================= */
function showToast(msg, type = "info") {
  const container = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 220);
  }, 3800);
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r > 0 ? `${m}m ${r}s` : `${m}m`;
}

function formatDate(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === tabId);
  });
  if (tabId === "tab4") {
    loadHistory();
  }
}

/* =========================================================================
   WEBSOCKET + POLLING DE PROGRESSO EM TEMPO REAL
   ========================================================================= */
function connectWebSocket() {
  try {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws/progress`);
    state.ws = ws;

    ws.onmessage = (ev) => {
      try {
        const job = JSON.parse(ev.data);
        handleJobUpdate(job);
      } catch (_) {}
    };

    ws.onclose = () => {
      setTimeout(connectWebSocket, 2500);
    };
  } catch (_) {}
}

function pollJobUntilDone(jobId) {
  const timer = setInterval(async () => {
    try {
      const r = await fetch(`/api/jobs/${jobId}`);
      if (!r.ok) {
        clearInterval(timer);
        return;
      }
      const job = await r.json();
      handleJobUpdate(job);
      if (job.status === "completed" || job.status === "failed") {
        clearInterval(timer);
      }
    } catch (_) {}
  }, 950);
}

function handleJobUpdate(job) {
  if (!job || !job.id) return;

  // Job da Aba 2 (Narração)
  if (job.id === state.activeNarrationJobId) {
    const box = document.getElementById("narrationProgressBox");
    box.style.display = "block";
    document.getElementById("narrationProgressStage").textContent = job.stage || "Processando...";
    document.getElementById("narrationProgressPct").textContent = `${job.progress || 0}%`;
    document.getElementById("narrationProgressBar").style.width = `${job.progress || 0}%`;
    document.getElementById("narrationProgressDetail").textContent = job.detail || "";

    if (job.status === "completed" && job.result) {
      state.activeNarrationJobId = null;
      document.getElementById("generateNarrationBtn").disabled = false;
      document.getElementById("generateNarrationBtn").textContent = "🎙️ Gerar Narração";
      renderNarrationResult(job.result);
      showToast("Narração gerada com sucesso!", "success");
      loadHistory();
    } else if (job.status === "failed") {
      state.activeNarrationJobId = null;
      document.getElementById("generateNarrationBtn").disabled = false;
      document.getElementById("generateNarrationBtn").textContent = "🎙️ Gerar Narração";
      showToast(job.error || "Falha ao gerar narração.", "error");
      document.getElementById("narrationProgressDetail").textContent = `Erro: ${job.error || ""}`;
    }
  }

  // Job da Aba 3 (Vídeo Sincronizado)
  if (job.id === state.activeVideoJobId) {
    const box = document.getElementById("videoProgressBox");
    box.style.display = "block";
    const stageTxt = job.stage || "Processando...";
    document.getElementById("videoProgressStage").textContent = stageTxt;
    document.getElementById("videoProgressPct").textContent = `${job.progress || 0}%`;
    document.getElementById("videoProgressBar").style.width = `${job.progress || 0}%`;
    document.getElementById("videoProgressDetail").textContent = job.detail || "";

    const s1 = document.getElementById("vStep1");
    const s2 = document.getElementById("vStep2");
    const s3 = document.getElementById("vStep3");
    s1.className = "step-pill";
    s2.className = "step-pill";
    s3.className = "step-pill";

    if (stageTxt.startsWith("1/3")) {
      s1.classList.add("active");
    } else if (stageTxt.startsWith("2/3")) {
      s1.classList.add("done");
      s2.classList.add("active");
    } else if (stageTxt.startsWith("3/3")) {
      s1.classList.add("done");
      s2.classList.add("done");
      s3.classList.add("active");
    } else if (job.progress >= 100) {
      s1.classList.add("done");
      s2.classList.add("done");
      s3.classList.add("done");
    }

    if (job.status === "completed" && job.result) {
      state.activeVideoJobId = null;
      document.getElementById("generateVideoBtn").disabled = false;
      document.getElementById("generateVideoBtn").textContent = "🎬 Gerar Vídeo do Clone (1080p)";
      renderVideoResult(job.result);
      showToast("Vídeo 1080p sincronizado com sucesso!", "success");
      loadHistory();
    } else if (job.status === "failed") {
      state.activeVideoJobId = null;
      document.getElementById("generateVideoBtn").disabled = false;
      document.getElementById("generateVideoBtn").textContent = "🎬 Gerar Vídeo do Clone (1080p)";
      showToast(job.error || "Falha ao gerar vídeo.", "error");
      document.getElementById("videoProgressDetail").textContent = `Erro: ${job.error || ""}`;
    }
  }
}

/* =========================================================================
   CARREGAMENTO INICIAL DE SISTEMA, CLONES E HISTÓRICO
   ========================================================================= */
async function loadSystemAndSettings() {
  const r = await fetch("/api/system");
  const data = await r.json();
  state.hardware = data.hardware || {};
  state.settings = data.settings || {};

  renderHardwareDiagnostic();
  syncSettingsUI();
}

function renderHardwareDiagnostic() {
  const hw = state.hardware;
  const grid = document.getElementById("hwSummaryGrid");
  const rec = document.getElementById("hwRecommendationText");

  grid.innerHTML = `
    <span class="badge">SO: ${escapeHtml(hw.os || "Detectado")}</span>
    <span class="badge">Processador: ${escapeHtml(hw.cpu || "CPU")} (${hw.ram_gb || "?"} GB RAM)</span>
    <span class="badge">Python ${escapeHtml(hw.python || "3.x")}</span>
    <span class="badge ${hw.ffmpeg_ok ? "badge-green" : ""}">FFmpeg: ${hw.ffmpeg_ok ? "Ativo" : "Pendente"}</span>
    <span class="badge ${hw.strong_nvidia ? "badge-green" : "badge-purple"}">
      GPU: ${escapeHtml(hw.gpu_name || "CPU")}
    </span>
  `;
  rec.textContent = hw.recommendation_label || "";
}

function syncSettingsUI() {
  const s = state.settings;
  const isApi = s.EXECUTION_MODE === "api";

  document.getElementById("modeCardLocal").classList.toggle("selected", !isApi);
  document.getElementById("modeCardApi").classList.toggle("selected", isApi);

  const dot = document.getElementById("headerModeDot");
  const lbl = document.getElementById("headerModeLabel");
  if (isApi) {
    dot.style.background = "#a855f7";
    lbl.textContent = "Modo API (Nuvem)";
  } else {
    dot.style.background = "#10b981";
    lbl.textContent = "Modo Local Leve (CPU)";
  }

  document.getElementById("apiVoiceProviderSelect").value = s.API_VOICE_PROVIDER || "elevenlabs";
  document.getElementById("apiLipsyncProviderSelect").value = s.API_LIPSYNC_PROVIDER || "synclabs";
  document.getElementById("keyElevenLabs").value = s.ELEVENLABS_API_KEY || "";
  document.getElementById("keyFishAudio").value = s.FISH_AUDIO_API_KEY || "";
  document.getElementById("keySyncLabs").value = s.SYNCLABS_API_KEY || "";
  document.getElementById("keyHeyGen").value = s.HEYGEN_API_KEY || "";
}

async function selectExecutionMode(mode) {
  state.settings.EXECUTION_MODE = mode;
  syncSettingsUI();
  await persistSettings(true);
}

async function persistSettings(showFeedback = false) {
  const payload = {
    EXECUTION_MODE: state.settings.EXECUTION_MODE || "local",
    API_VOICE_PROVIDER: document.getElementById("apiVoiceProviderSelect").value,
    API_LIPSYNC_PROVIDER: document.getElementById("apiLipsyncProviderSelect").value,
    ELEVENLABS_API_KEY: document.getElementById("keyElevenLabs").value.trim(),
    FISH_AUDIO_API_KEY: document.getElementById("keyFishAudio").value.trim(),
    SYNCLABS_API_KEY: document.getElementById("keySyncLabs").value.trim(),
    HEYGEN_API_KEY: document.getElementById("keyHeyGen").value.trim(),
  };

  const r = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (r.ok) {
    const d = await r.json();
    state.settings = d.settings || payload;
    syncSettingsUI();
    if (showFeedback) {
      showToast("Configurações salvas automaticamente em .env!", "success");
    }
  }
}

function toggleShowApiKeys() {
  state.keysVisible = !state.keysVisible;
  const t = state.keysVisible ? "text" : "password";
  ["keyElevenLabs", "keyFishAudio", "keySyncLabs", "keyHeyGen"].forEach((id) => {
    document.getElementById(id).type = t;
  });
}

/* =========================================================================
   ABA 1 — MINHA VOZ (UPLOAD + GRAVAÇÃO PELO MICROFONE)
   ========================================================================= */
function setVoiceCaptureMode(mode) {
  state.voiceCaptureMode = mode;
  document.getElementById("voiceSrcUploadBtn").classList.toggle("active", mode === "upload");
  document.getElementById("voiceSrcMicBtn").classList.toggle("active", mode === "mic");
  document.getElementById("voiceUploadBox").style.display = mode === "upload" ? "block" : "none";
  document.getElementById("voiceMicBox").style.display = mode === "mic" ? "block" : "none";
}

function onVoiceFileChosen(input) {
  if (input.files && input.files[0]) {
    document.getElementById("voiceFileLabel").textContent = `Selecionado: ${input.files[0].name}`;
  }
}

async function toggleMicRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state === "recording") {
    state.mediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.micStream = stream;

    const mimeCandidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", ""];
    let chosenMime = "";
    for (const m of mimeCandidates) {
      if (!m || (window.MediaRecorder && MediaRecorder.isTypeSupported(m))) {
        chosenMime = m;
        break;
      }
    }

    const chunks = [];
    const rec = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
    state.mediaRecorder = rec;

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    rec.onstop = () => {
      clearInterval(state.micInterval);
      if (state.micStream) {
        state.micStream.getTracks().forEach((t) => t.stop());
      }
      const ext = (rec.mimeType || "").includes("mp4") ? "m4a" : "webm";
      state.recordedBlob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      state.recordedExt = ext;

      const url = URL.createObjectURL(state.recordedBlob);
      const audioEl = document.getElementById("micPreviewAudio");
      audioEl.src = url;
      document.getElementById("micPreviewWrap").style.display = "block";

      document.getElementById("micBtnIcon").textContent = "⏺️";
      document.getElementById("micBtnText").textContent = "Gravar Novamente";
      document.getElementById("micTimerBadge").style.display = "none";
      showToast("Gravação capturada! Clique em 'Salvar Perfil de Voz'.", "success");
    };

    rec.start();
    state.micSeconds = 0;
    document.getElementById("micBtnIcon").textContent = "⏹️";
    document.getElementById("micBtnText").textContent = "Parar Gravação";
    document.getElementById("micTimerBadge").style.display = "inline-flex";
    document.getElementById("micTimerText").textContent = "00:00";

    state.micInterval = setInterval(() => {
      state.micSeconds += 1;
      const mm = String(Math.floor(state.micSeconds / 60)).padStart(2, "0");
      const ss = String(state.micSeconds % 60).padStart(2, "0");
      document.getElementById("micTimerText").textContent = `${mm}:${ss}`;
    }, 1000);
  } catch (err) {
    showToast("Não foi possível acessar o microfone. Verifique a permissão do navegador.", "error");
  }
}

async function saveVoiceProfile() {
  const name = document.getElementById("voiceNameInput").value.trim() || "Minha Voz";
  const fd = new FormData();
  fd.append("name", name);

  if (state.voiceCaptureMode === "upload") {
    const fileInput = document.getElementById("voiceFileInput");
    if (!fileInput.files || !fileInput.files[0]) {
      showToast("Escolha um arquivo MP3, WAV ou M4A primeiro.", "error");
      return;
    }
    fd.append("file", fileInput.files[0]);
  } else {
    if (!state.recordedBlob) {
      showToast("Grave sua voz pelo microfone antes de salvar.", "error");
      return;
    }
    fd.append("file", state.recordedBlob, `gravacao.${state.recordedExt || "webm"}`);
  }

  const btn = document.getElementById("saveVoiceBtn");
  btn.disabled = true;
  btn.textContent = "Processando e limpando amostra...";

  try {
    const r = await fetch("/api/voices", { method: "POST", body: fd });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Falha ao salvar voz.");

    showToast(`Perfil '${data.voice.name}' salvo com sucesso!`, "success");
    document.getElementById("voiceFileInput").value = "";
    document.getElementById("voiceFileLabel").textContent = "Clique ou arraste um arquivo MP3, WAV ou M4A";
    state.recordedBlob = null;
    document.getElementById("micPreviewWrap").style.display = "none";
    await loadVoices();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Salvar Perfil de Voz";
  }
}

async function loadVoices() {
  const r = await fetch("/api/voices");
  const data = await r.json();
  state.voices = data.voices || [];

  document.getElementById("voiceCountBadge").textContent = `${state.voices.length} ${state.voices.length === 1 ? "perfil" : "perfis"}`;

  const listEl = document.getElementById("voicesListContainer");
  if (!state.voices.length) {
    listEl.innerHTML = `<div style="font-size:0.84rem; color:var(--text-muted); padding:8px 0;">Nenhuma voz salva ainda. Envie um áudio ou grave pelo microfone acima.</div>`;
  } else {
    listEl.innerHTML = state.voices
      .map(
        (v) => `
      <div class="card-subtle" style="padding:12px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div>
          <div style="font-weight:600; font-size:0.92rem;">${escapeHtml(v.name)}</div>
          <div style="font-size:0.76rem; color:var(--text-muted);">Amostra limpa • ${formatDuration(v.duration_sec)}</div>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn-secondary" style="padding:7px 12px; font-size:0.82rem;" onclick="playQuickAudio('${escapeHtml(v.audio_url)}')">▶ Ouvir</button>
          <button type="button" class="btn-danger-ghost" onclick="removeVoice('${escapeHtml(v.id)}')">Excluir</button>
        </div>
      </div>
    `
      )
      .join("");
  }

  // Atualiza selects das Abas 2 e 3
  const optionsHtml = state.voices.length
    ? state.voices.map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)} (${formatDuration(v.duration_sec)})</option>`).join("")
    : `<option value="">— Cadastre sua voz na Aba 1 primeiro —</option>`;

  document.getElementById("narrationVoiceSelect").innerHTML = optionsHtml;
  document.getElementById("videoVoiceSelect").innerHTML = optionsHtml;
}

function playQuickAudio(url) {
  if (!url) return;
  const player = document.getElementById("quickPreviewAudio");
  player.src = url;
  player.play().catch(() => {});
}

function previewSelectedVoice(selectId) {
  const id = document.getElementById(selectId).value;
  const v = state.voices.find((x) => x.id === id);
  if (!v) {
    showToast("Cadastre um perfil de voz na Aba 1 primeiro.", "error");
    return;
  }
  playQuickAudio(v.audio_url);
}

async function removeVoice(id) {
  if (!confirm("Deseja excluir este perfil de voz?")) return;
  await fetch(`/api/voices/${id}`, { method: "DELETE" });
  showToast("Perfil de voz removido.");
  await loadVoices();
}

/* =========================================================================
   ABA 1 — MEU VÍDEO BASE (AVATAR)
   ========================================================================= */
function onAvatarFileChosen(input) {
  if (input.files && input.files[0]) {
    document.getElementById("avatarFileLabel").textContent = `Selecionado: ${input.files[0].name}`;
  }
}

async function saveAvatarProfile() {
  const fileInput = document.getElementById("avatarFileInput");
  if (!fileInput.files || !fileInput.files[0]) {
    showToast("Selecione um vídeo seu (MP4 ou MOV) primeiro.", "error");
    return;
  }
  const name = document.getElementById("avatarNameInput").value.trim() || "Meu Vídeo Base";
  const fd = new FormData();
  fd.append("name", name);
  fd.append("file", fileInput.files[0]);

  const btn = document.getElementById("saveAvatarBtn");
  btn.disabled = true;
  btn.textContent = "Padronizando vídeo e gerando miniatura...";

  try {
    const r = await fetch("/api/avatars", { method: "POST", body: fd });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Erro ao salvar vídeo base.");

    showToast(`Avatar '${data.avatar.name}' salvo com sucesso!`, "success");
    fileInput.value = "";
    document.getElementById("avatarFileLabel").textContent = "Clique ou arraste um vídeo seu (MP4 ou MOV)";
    await loadAvatars();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Salvar Vídeo Base";
  }
}

async function loadAvatars() {
  const r = await fetch("/api/avatars");
  const data = await r.json();
  state.avatars = data.avatars || [];

  document.getElementById("avatarCountBadge").textContent = `${state.avatars.length} ${state.avatars.length === 1 ? "perfil" : "perfis"}`;

  if (state.avatars.length && !state.avatars.some((a) => a.id === state.selectedAvatarId)) {
    state.selectedAvatarId = state.avatars[0].id;
  }

  const listEl = document.getElementById("avatarsListContainer");
  if (!state.avatars.length) {
    listEl.innerHTML = `<div style="font-size:0.84rem; color:var(--text-muted); grid-column:1/-1;">Nenhum vídeo base salvo ainda. Envie um vídeo curto seu acima.</div>`;
  } else {
    listEl.innerHTML = state.avatars
      .map(
        (a) => `
      <div class="card-subtle" style="padding:10px; display:flex; flex-direction:column; gap:8px;">
        <div style="position:relative; border-radius:10px; overflow:hidden; aspect-ratio:16/10; background:#000; cursor:pointer;" onclick="openPreviewModal('${escapeHtml(a.video_url)}', '${escapeHtml(a.name)}')">
          <img src="${escapeHtml(a.thumb_url)}" alt="${escapeHtml(a.name)}" style="width:100%; height:100%; object-fit:cover;" />
          <span class="badge" style="position:absolute; bottom:6px; right:6px; background:rgba(0,0,0,0.75); color:#fff;">▶ ${formatDuration(a.duration_sec)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div style="font-size:0.88rem; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(a.name)}</div>
          <button type="button" class="btn-danger-ghost" style="padding:5px 9px;" onclick="removeAvatar('${escapeHtml(a.id)}')">Excluir</button>
        </div>
      </div>
    `
      )
      .join("");
  }

  renderVideoAvatarSelector();
}

function renderVideoAvatarSelector() {
  const grid = document.getElementById("videoAvatarSelectorGrid");
  if (!state.avatars.length) {
    grid.innerHTML = `
      <div class="card-subtle" style="grid-column:1/-1; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <span style="font-size:0.88rem; color:var(--text-secondary);">Você ainda não cadastrou um Vídeo Base.</span>
        <button type="button" class="btn-secondary" onclick="switchTab('tab1')">Ir para Aba 1 • Cadastrar Vídeo</button>
      </div>
    `;
    return;
  }

  grid.innerHTML = state.avatars
    .map(
      (a) => `
    <div class="avatar-select-card ${a.id === state.selectedAvatarId ? "selected" : ""}" onclick="selectAvatarForVideo('${escapeHtml(a.id)}')">
      <div style="aspect-ratio:16/10; background:#000; position:relative;">
        <img src="${escapeHtml(a.thumb_url)}" alt="${escapeHtml(a.name)}" style="width:100%; height:100%; object-fit:cover;" />
        <span class="badge" style="position:absolute; bottom:6px; right:6px; background:rgba(0,0,0,0.72); color:#fff;">${formatDuration(a.duration_sec)}</span>
      </div>
      <div style="padding:10px 12px; font-size:0.88rem; font-weight:600; display:flex; justify-content:space-between; align-items:center;">
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(a.name)}</span>
        ${a.id === state.selectedAvatarId ? `<span style="color:var(--accent);">●</span>` : ""}
      </div>
    </div>
  `
    )
    .join("");
}

function selectAvatarForVideo(id) {
  state.selectedAvatarId = id;
  renderVideoAvatarSelector();
}

async function removeAvatar(id) {
  if (!confirm("Deseja excluir este perfil de avatar?")) return;
  await fetch(`/api/avatars/${id}`, { method: "DELETE" });
  showToast("Avatar removido.");
  await loadAvatars();
}

function openPreviewModal(videoUrl, title) {
  const modal = document.getElementById("videoPreviewModal");
  const player = document.getElementById("modalVideoPlayer");
  document.getElementById("modalVideoTitle").textContent = title || "Prévia";
  player.src = videoUrl;
  modal.style.display = "flex";
  player.play().catch(() => {});
}

function closePreviewModal() {
  const modal = document.getElementById("videoPreviewModal");
  const player = document.getElementById("modalVideoPlayer");
  player.pause();
  player.src = "";
  modal.style.display = "none";
}

/* =========================================================================
   ABA 2 — GERAR NARRAÇÃO (TEXTO -> MINHA VOZ)
   ========================================================================= */
function updateSpeedLabel(rangeId, labelId) {
  const val = Number(document.getElementById(rangeId).value).toFixed(2);
  let desc = "Natural";
  if (val < 0.96) desc = "Mais pausada";
  else if (val > 1.04) desc = "Mais dinâmica";
  document.getElementById(labelId).textContent = `${val}x (${desc})`;
}

function updateTextStats(textareaId, statsId) {
  const txt = document.getElementById(textareaId).value.trim();
  if (!txt) {
    document.getElementById(statsId).textContent = "0 palavras • ~0s estimados";
    return;
  }
  const words = txt.split(/\s+/).filter(Boolean).length;
  const estSec = Math.max(2, Math.round((words / 145) * 60));
  const chunks = Math.max(1, Math.ceil(txt.length / 230));
  document.getElementById(statsId).textContent = `${words} palavras • ${chunks} ${chunks === 1 ? "bloco" : "blocos"} • ~${formatDuration(estSec)} estimados`;
}

async function startNarrationGeneration() {
  const voiceId = document.getElementById("narrationVoiceSelect").value;
  const text = document.getElementById("narrationTextInput").value.trim();
  const speed = parseFloat(document.getElementById("narrationSpeedRange").value || "1.0");

  if (!voiceId) {
    showToast("Cadastre e escolha um perfil de voz primeiro (Aba 1).", "error");
    switchTab("tab1");
    return;
  }
  if (!text) {
    showToast("Digite ou cole o texto para gerar a narração.", "error");
    return;
  }

  const btn = document.getElementById("generateNarrationBtn");
  btn.disabled = true;
  btn.textContent = "⏳ Gerando narração...";

  document.getElementById("narrationResultBox").style.display = "none";
  document.getElementById("narrationProgressBox").style.display = "block";
  document.getElementById("narrationProgressBar").style.width = "3%";
  document.getElementById("narrationProgressPct").textContent = "3%";
  document.getElementById("narrationProgressStage").textContent = "Iniciando clonagem de voz...";
  document.getElementById("narrationProgressDetail").textContent = "";

  try {
    const r = await fetch("/api/narrations/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voice_id: voiceId, text, speed }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Falha ao iniciar geração.");

    state.activeNarrationJobId = data.job_id;
    pollJobUntilDone(data.job_id);
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "🎙️ Gerar Narração";
    showToast(err.message, "error");
  }
}

function renderNarrationResult(item) {
  const box = document.getElementById("narrationResultBox");
  box.style.display = "block";
  document.getElementById("narrationResultTitle").textContent = `${item.title} (${formatDuration(item.duration_sec)})`;
  const audio = document.getElementById("narrationResultAudio");
  audio.src = `${item.mp3_url}?t=${Date.now()}`;
  document.getElementById("narrationDownloadMp3").href = item.mp3_download;
  document.getElementById("narrationDownloadWav").href = item.wav_download;
}

/* =========================================================================
   ABA 3 — GERAR VÍDEO DO CLONE (1080P + FUNDO DESFOCADO + LIP-SYNC)
   ========================================================================= */
function setVideoSourceMode(mode) {
  state.videoSourceMode = mode;
  document.getElementById("vidInputTextBtn").classList.toggle("active", mode === "text");
  document.getElementById("vidInputAudioBtn").classList.toggle("active", mode === "audio");
  document.getElementById("videoSourceTextPanel").style.display = mode === "text" ? "block" : "none";
  document.getElementById("videoSourceAudioPanel").style.display = mode === "audio" ? "block" : "none";
}

function setSubAudioMode(sub) {
  state.subAudioMode = sub;
  document.getElementById("subAudioHistBtn").classList.toggle("active", sub === "history_audio");
  document.getElementById("subAudioUpBtn").classList.toggle("active", sub === "upload_audio");
  document.getElementById("subAudioHistoryBox").style.display = sub === "history_audio" ? "block" : "none";
  document.getElementById("subAudioUploadBox").style.display = sub === "upload_audio" ? "block" : "none";
}

function onVideoAudioFileChosen(input) {
  if (input.files && input.files[0]) {
    document.getElementById("videoAudioUploadLabel").textContent = `Arquivo selecionado: ${input.files[0].name}`;
  }
}

function toggleBlurSelector() {
  const enabled = document.getElementById("blurEnabledCheck").checked;
  document.getElementById("blurIntensityGroup").style.opacity = enabled ? "1" : "0.4";
  document.getElementById("blurIntensityGroup").style.pointerEvents = enabled ? "auto" : "none";
}

function selectBlurIntensity(level) {
  state.blurIntensity = level;
  document.querySelectorAll("[data-blur]").forEach((b) => {
    b.classList.toggle("active", b.dataset.blur === level);
  });
}

async function startVideoGeneration() {
  if (!state.selectedAvatarId) {
    showToast("Cadastre e escolha um Vídeo Base (Avatar) primeiro.", "error");
    switchTab("tab1");
    return;
  }

  const fd = new FormData();
  fd.append("avatar_id", state.selectedAvatarId);
  fd.append("blur_enabled", document.getElementById("blurEnabledCheck").checked ? "true" : "false");
  fd.append("blur_intensity", state.blurIntensity);

  if (state.videoSourceMode === "text") {
    const voiceId = document.getElementById("videoVoiceSelect").value;
    const txt = document.getElementById("videoTextInput").value.trim();
    const speed = document.getElementById("videoSpeedRange").value || "1.0";
    if (!voiceId) {
      showToast("Cadastre um perfil de voz na Aba 1 primeiro.", "error");
      return;
    }
    if (!txt) {
      showToast("Digite o texto para o seu clone narrar no vídeo.", "error");
      return;
    }
    fd.append("source_type", "text");
    fd.append("voice_id", voiceId);
    fd.append("text", txt);
    fd.append("speed", speed);
  } else {
    if (state.subAudioMode === "history_audio") {
      const histId = document.getElementById("videoHistoryAudioSelect").value;
      if (!histId) {
        showToast("Gere uma narração na Aba 2 primeiro ou envie um arquivo MP3/WAV.", "error");
        return;
      }
      fd.append("source_type", "history_audio");
      fd.append("history_audio_id", histId);
    } else {
      const fInput = document.getElementById("videoAudioUploadInput");
      if (!fInput.files || !fInput.files[0]) {
        showToast("Selecione um arquivo MP3 ou WAV para enviar.", "error");
        return;
      }
      fd.append("source_type", "upload_audio");
      fd.append("audio_file", fInput.files[0]);
    }
  }

  const btn = document.getElementById("generateVideoBtn");
  btn.disabled = true;
  btn.textContent = "⏳ Produzindo vídeo do clone...";

  document.getElementById("videoResultBox").style.display = "none";
  document.getElementById("videoProgressBox").style.display = "block";
  document.getElementById("videoProgressBar").style.width = "3%";
  document.getElementById("videoProgressPct").textContent = "3%";
  document.getElementById("videoProgressStage").textContent = "1/3 Gerando voz...";
  document.getElementById("videoProgressDetail").textContent = "";

  try {
    const r = await fetch("/api/videos/generate", { method: "POST", body: fd });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Falha ao iniciar vídeo.");

    state.activeVideoJobId = data.job_id;
    pollJobUntilDone(data.job_id);
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "🎬 Gerar Vídeo do Clone (1080p)";
    showToast(err.message, "error");
  }
}

function renderVideoResult(item) {
  const box = document.getElementById("videoResultBox");
  box.style.display = "block";
  document.getElementById("videoResultTitle").textContent = `${item.title} • ${formatDuration(item.duration_sec)}`;
  const player = document.getElementById("videoResultPlayer");
  player.src = `${item.mp4_url}?t=${Date.now()}`;
  document.getElementById("videoDownloadMp4").href = item.mp4_download;
}

/* =========================================================================
   ABA 4 — HISTÓRICO VISUAL (/output)
   ========================================================================= */
async function loadHistory() {
  const r = await fetch("/api/history");
  const data = await r.json();
  state.history = data.items || [];

  // Atualiza dropdown de áudios salvos na Aba 3
  const audioItems = state.history.filter((x) => x.wav_file);
  const histSelect = document.getElementById("videoHistoryAudioSelect");
  if (!audioItems.length) {
    histSelect.innerHTML = `<option value="">— Nenhum áudio gerado ainda na Aba 2 —</option>`;
  } else {
    histSelect.innerHTML = audioItems
      .map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.title)} (${formatDuration(a.duration_sec)} • ${formatDate(a.created_at)})</option>`)
      .join("");
  }

  renderHistoryGrid();
}

function filterHistory(filterVal) {
  state.historyFilter = filterVal;
  document.querySelectorAll("[data-hfilter]").forEach((b) => {
    b.classList.toggle("active", b.dataset.hfilter === filterVal);
  });
  renderHistoryGrid();
}

function renderHistoryGrid() {
  const grid = document.getElementById("historyGridContainer");
  const filtered = state.history.filter((item) => {
    if (state.historyFilter === "all") return true;
    return item.kind === state.historyFilter;
  });

  if (!filtered.length) {
    grid.innerHTML = `<div class="card-subtle" style="grid-column:1/-1; text-align:center; color:var(--text-muted); padding:28px;">Nenhum item gerado ainda. Suas narrações e vídeos aparecerão aqui automaticamente!</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const isVideo = item.kind === "video";
      return `
      <div class="card-subtle" style="display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <span class="badge ${isVideo ? "badge-purple" : "badge-green"}">${isVideo ? "🎬 Vídeo 1080p" : "🎙️ Narração"}</span>
            <span style="font-size:0.75rem; color:var(--text-muted);">${formatDate(item.created_at)} • ${formatDuration(item.duration_sec)}</span>
          </div>
          <div style="font-weight:600; font-size:0.96rem; margin-bottom:4px;">${escapeHtml(item.title)}</div>
          <div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:10px;">${escapeHtml(item.mode_used || "")}</div>

          ${
            isVideo
              ? `<video controls preload="metadata" poster="${escapeHtml(item.thumb_url)}" src="${escapeHtml(item.mp4_url)}" style="max-height:260px;"></video>`
              : `<audio controls preload="metadata" src="${escapeHtml(item.mp3_url)}"></audio>`
          }
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; pt:4px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${
              isVideo
                ? `<a href="${escapeHtml(item.mp4_download)}" class="btn-primary" style="padding:8px 14px; font-size:0.82rem; text-decoration:none;">⬇ Baixar MP4 (1080p)</a>`
                : `
                  <a href="${escapeHtml(item.mp3_download)}" class="btn-primary" style="padding:8px 14px; font-size:0.82rem; text-decoration:none;">⬇ MP3</a>
                  <a href="${escapeHtml(item.wav_download)}" class="btn-secondary" style="padding:8px 14px; font-size:0.82rem;">⬇ WAV</a>
                `
            }
          </div>
          <button type="button" class="btn-danger-ghost" onclick="removeHistoryItem('${escapeHtml(item.id)}')">Excluir</button>
        </div>
      </div>
    `;
    })
    .join("");
}

async function removeHistoryItem(id) {
  if (!confirm("Excluir este item da pasta /output?")) return;
  await fetch(`/api/history/${id}`, { method: "DELETE" });
  showToast("Arquivo removido do histórico.");
  await loadHistory();
}

async function openOutputFolder() {
  const r = await fetch("/api/open-output-folder", { method: "POST" });
  if (r.ok) showToast("Pasta /output aberta no Finder!");
}

/* =========================================================================
   DRAG & DROP E INICIALIZAÇÃO
   ========================================================================= */
function setupDropzone(zoneId, inputId, callback) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  if (!zone || !input) return;

  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("dragover");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      input.files = e.dataTransfer.files;
      callback(input);
    }
  });
}

window.addEventListener("DOMContentLoaded", async () => {
  setupDropzone("voiceDropzone", "voiceFileInput", onVoiceFileChosen);
  setupDropzone("avatarDropzone", "avatarFileInput", onAvatarFileChosen);
  connectWebSocket();
  await Promise.all([loadSystemAndSettings(), loadVoices(), loadAvatars(), loadHistory()]);
});
