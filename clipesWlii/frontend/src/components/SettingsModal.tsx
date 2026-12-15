import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  Globe,
  KeyRound,
  Loader2,
  Mic,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchHealth,
  getConfiguredApiBase,
  pullOllamaModel,
  setConfiguredApiBase,
  startOllama,
  updateSettings,
} from '../api';
import type { AppSettings, OllamaStatus } from '../types';

interface Props {
  settings: AppSettings;
  ollama: OllamaStatus;
  onClose: () => void;
  onSaved: (settings: AppSettings, ollama: OllamaStatus) => void;
}

export function SettingsModal({ settings, ollama, onClose, onSaved }: Props) {
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const [apiUrl, setApiUrl] = useState<string>(getConfiguredApiBase());
  const [ollamaState, setOllamaState] = useState<OllamaStatus>(ollama);
  const [saving, setSaving] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [startingOllama, setStartingOllama] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setStatusMsg(null);
    try {
      setConfiguredApiBase(apiUrl);
      await fetchHealth();
      const res = await updateSettings(form);
      setOllamaState(res.ollama);
      onSaved(res.settings, res.ollama);
      setStatusMsg('Configurações salvas com sucesso!');
      setTimeout(() => onClose(), 600);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStartOllama() {
    setStartingOllama(true);
    try {
      const res = await startOllama();
      setOllamaState(res.ollama);
      setStatusMsg(
        res.ollama.running
          ? 'Servidor Ollama local iniciado!'
          : 'Não foi possível iniciar o Ollama automaticamente.',
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Falha ao iniciar Ollama.');
    } finally {
      setStartingOllama(false);
    }
  }

  async function handlePullModel(modelName: string) {
    setPulling(true);
    setStatusMsg(`Baixando modelo gratuito ${modelName} no seu Mac... Isso pode levar alguns minutos.`);
    try {
      const res = await pullOllamaModel(modelName);
      setOllamaState(res.ollama);
      setForm((f) => ({ ...f, ollama_model: res.pulled, llm_provider: 'ollama' }));
      setStatusMsg(`Modelo ${res.pulled} instalado e selecionado!`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Erro ao baixar modelo.');
    } finally {
      setPulling(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-800 bg-zinc-900/95 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-emerald-400" />
            <h2 className="text-lg font-bold text-white">
              Motor Local & IA Gratuita — ClipesWill
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {/* Conexão GitHub Pages / Servidor Local */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
              <Globe className="h-4 w-4" />
              <span>Conexão do Servidor (GitHub Pages ↔ Motor Turbo)</span>
            </div>
            <p className="text-xs text-zinc-400">
              No GitHub Pages, o ClipesWill tenta conectar automaticamente ao seu Mac (<code>http://127.0.0.1:8000</code>) ou a qualquer URL de túnel/API (Cloudflare Tunnel, ngrok, Render). Sem servidor, o upload de vídeos roda 100% no próprio navegador!
            </p>
            <input
              type="text"
              placeholder="Ex: http://127.0.0.1:8000 ou https://seu-tunel.trycloudflare.com"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </section>

          {/* Transcrição */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
              <Mic className="h-4 w-4" />
              <span>Transcrição Palavra por Palavra (100% Grátis no seu Mac)</span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Provedor de Transcrição
                </label>
                <select
                  value={form.transcription_provider}
                  onChange={(e) => setForm({ ...form, transcription_provider: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="auto">Whisper Local (Precisão Máxima)</option>
                  <option value="youtube_captions">Legendas Rápidas do YouTube</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Tamanho do Whisper Local
                </label>
                <select
                  value={form.whisper_model}
                  onChange={(e) => setForm({ ...form, whisper_model: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="tiny">Tiny (Ultra-rápido)</option>
                  <option value="base">Base (Recomendado / Rápido)</option>
                  <option value="small">Small (Alta Precisão)</option>
                  <option value="medium">Medium (Estúdio Pesado)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Idioma da Fala
                </label>
                <select
                  value={form.transcription_language}
                  onChange={(e) => setForm({ ...form, transcription_language: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">Detectar Automaticamente</option>
                  <option value="pt">Português (PT-BR)</option>
                  <option value="en">Inglês (EN)</option>
                  <option value="es">Espanhol (ES)</option>
                </select>
              </div>
            </div>
          </section>

          {/* Motor de IA */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                <Sparkles className="h-4 w-4" />
                <span>Seleção de Cortes Virais & Títulos</span>
              </div>
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300 border border-emerald-500/20">
                Funciona mesmo sem chaves!
              </span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-400">
                Motor de Inteligência
              </label>
              <select
                value={form.llm_provider}
                onChange={(e) => setForm({ ...form, llm_provider: e.target.value })}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="auto">Automático (Tenta Ollama / Chaves / Heurístico Local)</option>
                <option value="ollama">Ollama Local no Mac (100% Privado & Gratuito)</option>
                <option value="gemini">Google Gemini API (Camada Gratuita AI Studio)</option>
                <option value="groq">Groq Cloud (Camada Gratuita Ultra-Rápida)</option>
                <option value="openrouter">OpenRouter (Modelos :free)</option>
                <option value="openai">OpenAI (GPT-4o-mini)</option>
                <option value="heuristic">Motor Heurístico Offline (Instantâneo / Zero LLM)</option>
              </select>
            </div>

            {/* Painel Ollama */}
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-zinc-300">
                  <span className="font-semibold text-white">Ollama.app no seu Mac: </span>
                  {ollamaState.running ? (
                    <span className="text-emerald-400">
                      Rodando ({ollamaState.models.length} modelo(s) instalado(s))
                    </span>
                  ) : ollamaState.installed ? (
                    <span className="text-amber-400">Instalado (parado no momento)</span>
                  ) : (
                    <span className="text-zinc-500">Não detectado</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {ollamaState.installed && !ollamaState.running && (
                    <button
                      type="button"
                      disabled={startingOllama}
                      onClick={handleStartOllama}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
                    >
                      {startingOllama ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      Iniciar Ollama
                    </button>
                  )}
                  {ollamaState.installed && (
                    <button
                      type="button"
                      disabled={pulling}
                      onClick={() => handlePullModel('llama3.2:3b')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/30 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30 disabled:opacity-50"
                    >
                      {pulling ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      Baixar llama3.2:3b (~2GB)
                    </button>
                  )}
                </div>
              </div>

              {ollamaState.models.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Modelo Ollama Ativo</label>
                  <select
                    value={form.ollama_model || ollamaState.models[0]}
                    onChange={(e) => setForm({ ...form, ollama_model: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                  >
                    {ollamaState.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Chaves Opcionais Gratuitas */}
            <details className="group rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <summary className="flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-300">
                <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
                Chaves de API Opcionais (Gemini Free Tier / Groq Free / OpenRouter)
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Google Gemini API Key</label>
                  <input
                    type="password"
                    placeholder="AIzaSy..."
                    value={form.gemini_api_key}
                    onChange={(e) => setForm({ ...form, gemini_api_key: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Groq API Key (Grátis)</label>
                  <input
                    type="password"
                    placeholder="gsk_..."
                    value={form.groq_api_key}
                    onChange={(e) => setForm({ ...form, groq_api_key: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">OpenRouter API Key</label>
                  <input
                    type="password"
                    placeholder="sk-or-..."
                    value={form.openrouter_api_key}
                    onChange={(e) => setForm({ ...form, openrouter_api_key: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">OpenAI API Key</label>
                  <input
                    type="password"
                    placeholder="sk-..."
                    value={form.openai_api_key}
                    onChange={(e) => setForm({ ...form, openai_api_key: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            </details>
          </section>

          {statusMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-zinc-800 bg-zinc-900/95 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar Configurações
          </button>
        </div>
      </div>
    </div>
  );
}
