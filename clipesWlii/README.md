# ClipesWill — Estúdio Pessoal de Cortes Virais 9:16 (100% Gratuito)

Engenharia reversa completa e recriação enxuta da arquitetura de vídeo e IA do **SupoClip**, projetada para rodar **nativamente no seu Mac (Apple Silicon)** sem Docker, sem PostgreSQL, sem Redis, sem login obrigatório, sem cotas pagas e **sem marca d'água**.

## O que foi extraído e aprimorado na engenharia reversa

| Camada no SupoClip SaaS | Como funciona no seu **ClipesWill** |
|---|---|
| **4 containers Docker + Postgres + Redis** | **Zero Docker**: FastAPI + SQLite (WAL) + Fila local assíncrona com SSE em tempo real |
| **AssemblyAI / Apify pagos por padrão** | **100% Gratuito**: `yt-dlp` direto + `faster-whisper` local (`int8` otimizado para Apple Silicon) com timestamps palavra por palavra + opção de legendas nativas do YouTube |
| **Planos Stripe / Limite de minutos** | **100% Destravado**: zero tela de login, zero limite de minutos ou quantidade de vídeos |
| **Seleção de Cortes & Virality Score** | Janelas sobrepostas + snapping em fronteiras de frase + placar `0–100` (Gancho, Retenção, Valor, Share). Suporta **Ollama Local** (`/Applications/Ollama.app`), **Gemini Free Tier**, **Groq Free**, **OpenRouter** e **Motor Heurístico Offline** (funciona até sem internet/chaves!) |
| **Enquadramento Vertical 9:16** | Detecção facial OpenCV (frontal + perfil) com ponderação área × confiança, rejeição de outliers e viés de terço superior, além do modo **Cinema Blur (16:9 íntegro)** |
| **Legendas Animadas & Hook Title** | Renderização em passe único via `FFmpeg + libass` embutido com medição real de glifos TrueType (22 fontes `.ttf` inclusas) e 7 templates (**Hormozi**, **MrBeast**, **Supo Pop**, **TikTok**, **Neon Glow**, **Podcast**, **Minimal**) |
| **Estúdio de Edição** | Re-render rápido ajustando início/fim, manchete inicial, template, fonte, tamanho, cor, altura `Y`, pan horizontal da câmera e correção individual de palavras |
| **Clone Voz & Vídeo** | XTTS-v2 local clona a voz a partir de uma amostra; o modo de vídeo monta um retrato vertical com a fala e movimento suave |

## Clone Voz & Vídeo

Na aba **Clone Voz + Vídeo**, envie uma gravação de referência e escreva o texto. O modelo XTTS-v2 roda localmente e pode ser baixado no primeiro uso. Para criar um vídeo, envie também uma foto: a versão atual combina a imagem com a voz em um MP4 vertical, mas **não faz sincronização neural dos lábios**. Essa etapa exige um modelo de lip-sync separado e hardware mais potente; o modo atual foi feito para também funcionar em CPU, embora a geração de voz possa demorar.

Use somente gravações e imagens próprias ou com autorização. As amostras são removidas depois da geração; os arquivos gerados ficam em `data/generated`.

## Como iniciar em 1 comando

```bash
./iniciar.sh
```

O script sobe automaticamente:
- **Interface ClipesWill:** http://localhost:5173
- **API & Docs Interativos:** http://127.0.0.1:8000/docs

---

> Baseado em SupoClip. [Original repository](https://github.com/FujiwaraChoki/supoclip) · [Official website](https://www.supoclip.com/)
