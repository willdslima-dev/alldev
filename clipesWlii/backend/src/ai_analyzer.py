"""Motor de Seleção de Cortes Virais e Virality Score (0-100).

Engenharia reversa do SupoClip `ai.py`:
- Análise em janelas sobrepostas (12 min + 2 min overlap)
- Snapping exato em fronteiras de sentenças do transcript
- Deduplicação por sobreposição (1/3 ratio)
- Suporte 100% gratuito: Ollama local, Google Gemini API (free tier), Groq, OpenRouter (:free), OpenAI
- Fallback Heurístico Inteligente Offline (funciona mesmo sem chave de API e sem modelo baixado no Ollama!)
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import httpx

from .config import load_settings
from .templates import clip_duration_bounds, is_power_word
from .transcriber import format_ms_to_mmss, parse_mmss_to_seconds

WINDOW_SECONDS = 12 * 60
WINDOW_OVERLAP_SECONDS = 2 * 60
DEDUPE_OVERLAP_RATIO = 1 / 3

HOOK_PATTERNS_PT_EN = [
    (re.compile(r"\?"), "question", 6),
    (re.compile(r"\b(\d+%?|\$?\d+\s*(mil|milh[õo]es|k|m|anos|dias|reais|d[óo]lares))\b", re.I), "statistic", 6),
    (re.compile(r"\b(segredo|verdade|ningu[ée]m|erro|nunca|jamais|pare|cuidado|secret|truth|never|mistake|nobody)\b", re.I), "contrast", 7),
    (re.compile(r"\b(quando eu|uma vez|aconteceu|hist[óo]ria|lembro|when i|story|once)\b", re.I), "story", 5),
    (re.compile(r"\b(como|por que|porque|motivo|raz[ãa]o|jeito|how|why|reason)\b", re.I), "statement", 4),
]


def detect_ollama_status(base_url: Optional[str] = None) -> Dict[str, Any]:
    """Verifica se o Ollama local está rodando e lista os modelos disponíveis."""
    url = (base_url or load_settings().get("ollama_base_url") or "http://localhost:11434").rstrip("/")
    ollama_app_bin = Path("/Applications/Ollama.app/Contents/Resources/ollama")
    installed = ollama_app_bin.exists()
    try:
        resp = httpx.get(f"{url}/api/tags", timeout=2.5)
        if resp.status_code == 200:
            data = resp.json()
            models = [
                m.get("name")
                for m in (data.get("models") or [])
                if m.get("name") and "embed" not in m.get("name", "").lower()
            ]
            return {"installed": True, "running": True, "models": models, "base_url": url}
    except Exception:
        pass
    return {"installed": installed, "running": False, "models": [], "base_url": url}


def ensure_ollama_running() -> Dict[str, Any]:
    status = detect_ollama_status()
    if status["running"]:
        return status
    ollama_bin = Path("/Applications/Ollama.app/Contents/Resources/ollama")
    if ollama_bin.exists():
        try:
            subprocess.Popen(
                [str(ollama_bin), "serve"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            import time
            for _ in range(8):
                time.sleep(0.5)
                status = detect_ollama_status()
                if status["running"]:
                    return status
        except Exception:
            pass
    return status


def _build_system_prompt(min_s: int, ideal_min: int, ideal_max: int, max_s: int, max_clips: int) -> str:
    return f"""Você é um editor sênior de vídeos curtos virais (Reels, TikTok, Shorts).
Sua função é analisar a transcrição com timestamps [MM:SS - MM:SS] e escolher até {max_clips} cortes autossuficientes com maior potencial viral.

REGRAS DE OURO:
1. Retorne APENAS JSON válido, sem markdown nem texto fora do JSON.
2. Formato exato do JSON:
{{
  "summary": "Resumo curto do vídeo no mesmo idioma da fala",
  "key_topics": ["tópico 1", "tópico 2"],
  "segments": [
    {{
      "start_time": "MM:SS",
      "end_time": "MM:SS",
      "hook_title": "Título curto e impactante (3 a 8 palavras, mesmo idioma do vídeo, sem emojis/hashtags)",
      "reasoning": "Por que este trecho funciona sozinho e prende a atenção",
      "hook_type": "question|statement|statistic|story|contrast",
      "hook_score": 22,
      "engagement_score": 21,
      "value_score": 20,
      "shareability_score": 21,
      "total_score": 84
    }}
  ]
}}
3. Cada corte deve ter entre {min_s} e {max_s} segundos (ideal: {ideal_min} a {ideal_max} segundos).
4. Comece no início exato de uma frase forte (gancho) e termine após a conclusão da ideia (payoff). Nunca corte no meio de um raciocínio.
5. Os scores individuais (hook_score, engagement_score, value_score, shareability_score) vão de 0 a 25, e total_score é a soma (0 a 100)."""


def _extract_json_object(raw_text: str) -> Dict[str, Any]:
    cleaned = raw_text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.I)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def _call_llm_json(
    system_prompt: str,
    user_prompt: str,
    settings: Dict[str, Any],
) -> Tuple[Optional[Dict[str, Any]], str]:
    """Tenta chamar o provedor LLM configurado (Ollama, Gemini, Groq, OpenRouter, OpenAI)."""
    provider_pref = (settings.get("llm_provider") or "auto").lower()

    providers_to_try: List[str] = []
    if provider_pref == "auto":
        providers_to_try = ["ollama", "gemini", "groq", "openrouter", "openai"]
    elif provider_pref == "heuristic":
        return None, "heuristic"
    else:
        providers_to_try = [provider_pref]

    for prov in providers_to_try:
        try:
            if prov == "ollama":
                st = ensure_ollama_running()
                if not st["running"] or not st["models"]:
                    continue
                chosen_model = settings.get("ollama_model") or st["models"][0]
                if chosen_model not in st["models"]:
                    chosen_model = st["models"][0]
                resp = httpx.post(
                    f"{st['base_url']}/api/chat",
                    json={
                        "model": chosen_model,
                        "format": "json",
                        "stream": False,
                        "options": {"temperature": 0.3},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                    timeout=180.0,
                )
                resp.raise_for_status()
                content = resp.json().get("message", {}).get("content", "")
                return _extract_json_object(content), f"ollama:{chosen_model}"

            if prov == "gemini" and settings.get("gemini_api_key"):
                model = settings.get("gemini_model") or "gemini-2.5-flash"
                key = settings["gemini_api_key"].strip()
                resp = httpx.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}",
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {
                            "temperature": 0.3,
                            "responseMimeType": "application/json",
                        },
                    },
                    timeout=120.0,
                )
                resp.raise_for_status()
                candidates = resp.json().get("candidates") or []
                text = candidates[0]["content"]["parts"][0]["text"]
                return _extract_json_object(text), f"gemini:{model}"

            if prov == "groq" and settings.get("groq_api_key"):
                model = settings.get("groq_model") or "llama-3.3-70b-versatile"
                resp = httpx.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings['groq_api_key'].strip()}"},
                    json={
                        "model": model,
                        "temperature": 0.3,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                    timeout=90.0,
                )
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"]
                return _extract_json_object(text), f"groq:{model}"

            if prov == "openrouter" and settings.get("openrouter_api_key"):
                model = settings.get("openrouter_model") or "meta-llama/llama-3.3-70b-instruct:free"
                resp = httpx.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings['openrouter_api_key'].strip()}"},
                    json={
                        "model": model,
                        "temperature": 0.3,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                    timeout=120.0,
                )
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"]
                return _extract_json_object(text), f"openrouter:{model}"

            if prov == "openai" and settings.get("openai_api_key"):
                model = settings.get("openai_model") or "gpt-4o-mini"
                resp = httpx.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings['openai_api_key'].strip()}"},
                    json={
                        "model": model,
                        "temperature": 0.3,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                    timeout=120.0,
                )
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"]
                return _extract_json_object(text), f"openai:{model}"
        except Exception:
            continue

    return None, "heuristic"


def _snap_to_lines(
    lines: List[Dict[str, Any]],
    start_sec: float,
    end_sec: float,
    min_sec: int,
    max_sec: int,
) -> Optional[Tuple[float, float, str]]:
    if not lines:
        return None
    start_line_idx = min(
        range(len(lines)),
        key=lambda i: abs(lines[i]["start_sec"] - start_sec),
    )
    end_candidates = [i for i in range(start_line_idx, len(lines)) if lines[i]["end_sec"] > lines[start_line_idx]["start_sec"]]
    if not end_candidates:
        return None
    end_line_idx = min(
        end_candidates,
        key=lambda i: abs(lines[i]["end_sec"] - end_sec),
    )

    s_val = float(lines[start_line_idx]["start_sec"])
    e_val = float(lines[end_line_idx]["end_sec"])

    # Ajusta caso fique curto demais estendendo sentenças seguintes
    while e_val - s_val < min_sec and end_line_idx + 1 < len(lines):
        next_end = float(lines[end_line_idx + 1]["end_sec"])
        if next_end - s_val > max_sec + 5:
            break
        end_line_idx += 1
        e_val = next_end

    # Ajusta caso passe do limite máximo recuando sentenças finais
    while e_val - s_val > max_sec + 6 and end_line_idx > start_line_idx:
        end_line_idx -= 1
        e_val = float(lines[end_line_idx]["end_sec"])

    text = " ".join(lines[i]["text"] for i in range(start_line_idx, end_line_idx + 1)).strip()
    return (round(s_val, 2), round(e_val, 2), text)


def _make_clean_hook_title(text: str, instructions: Optional[str] = None) -> str:
    """Gera um título de gancho enxuto (4 a 8 palavras) baseado na abertura do trecho."""
    sentences = [s.strip() for s in re.split(r"[.!?]+", (text or "").strip()) if s.strip()]
    collected: List[str] = []
    for sent in sentences:
        tokens = [w.strip(",;:—–\"'()") for w in sent.split() if w.strip(",;:—–\"'()")]
        collected.extend(tokens)
        if len(collected) >= 5:
            break
    if instructions and len(collected) < 3:
        return instructions.strip()[:56]
    selected = collected[:7]
    title = " ".join(selected).strip()
    if not title:
        return "Momento em destaque"
    return title[0].upper() + title[1:]


def _heuristic_select_segments(
    lines: List[Dict[str, Any]],
    source_duration: float,
    clip_length: str,
    max_clips: int,
    instructions: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Motor local heurístico de viralidade: pontua janelas por ganchos, números, perguntas, ritmo e palavras de impacto."""
    min_s, ideal_min, ideal_max, max_s = clip_duration_bounds(clip_length)
    target_dur = (ideal_min + ideal_max) / 2.0

    if not lines:
        if source_duration <= 0:
            return []
        end = min(source_duration, float(max_s))
        return [{
            "start_sec": 0.0,
            "end_sec": round(end, 2),
            "start_time": "00:00",
            "end_time": format_ms_to_mmss(int(end * 1000)),
            "text": "",
            "hook_title": "Destaque principal",
            "reasoning": "Trecho selecionado automaticamente a partir da duração do vídeo.",
            "virality": {
                "hook_score": 19,
                "engagement_score": 19,
                "value_score": 18,
                "shareability_score": 19,
                "total_score": 75,
                "hook_type": "statement",
            },
        }]

    # Se o vídeo já é curto (menor ou igual a max_s + 5s), transforma o vídeo inteiro em um corte polido!
    if 0 < source_duration <= max_s + 5:
        s_sec = float(lines[0]["start_sec"])
        e_sec = min(source_duration, max(s_sec + 1.0, float(lines[-1]["end_sec"])))
        full_txt = " ".join(ln["text"] for ln in lines)
        return [{
            "start_sec": round(s_sec, 2),
            "end_sec": round(e_sec, 2),
            "start_time": format_ms_to_mmss(int(s_sec * 1000)),
            "end_time": format_ms_to_mmss(int(e_sec * 1000)),
            "text": full_txt,
            "hook_title": _make_clean_hook_title(full_txt, instructions),
            "reasoning": "Fonte curta convertida integralmente com enquadramento 9:16 e legendas dinâmicas.",
            "virality": {
                "hook_score": 22,
                "engagement_score": 21,
                "value_score": 21,
                "shareability_score": 21,
                "total_score": 85,
                "hook_type": "statement",
            },
        }]

    instruction_terms = {
        w.lower() for w in re.findall(r"\w{3,}", instructions or "")
    }

    candidates: List[Dict[str, Any]] = []
    for i in range(len(lines)):
        s_sec = float(lines[i]["start_sec"])
        best_j = i
        best_dist = 9999.0
        for j in range(i, len(lines)):
            dur = float(lines[j]["end_sec"]) - s_sec
            if dur < min_s:
                best_j = j
                continue
            if dur > max_s:
                break
            dist = abs(dur - target_dur)
            if dist < best_dist:
                best_dist = dist
                best_j = j

        e_sec = float(lines[best_j]["end_sec"])
        dur = e_sec - s_sec
        if dur < min(min_s, source_duration * 0.6):
            continue

        span_lines = lines[i : best_j + 1]
        opening_text = span_lines[0]["text"]
        full_text = " ".join(ln["text"] for ln in span_lines)
        words_list = full_text.split()
        wps = len(words_list) / max(1.0, dur)

        hook_score = 14
        hook_type = "statement"
        for rx, h_type, bonus in HOOK_PATTERNS_PT_EN:
            if rx.search(opening_text):
                hook_score = min(25, hook_score + bonus)
                hook_type = h_type
                break

        power_hits = sum(1 for w in words_list if is_power_word(w))
        engagement_score = min(25, 13 + min(8, power_hits * 2) + (3 if 2.0 <= wps <= 4.2 else 0))
        value_score = min(25, 14 + (4 if any(ch.isdigit() for ch in full_text) else 0) + min(6, len(span_lines)))
        share_score = min(25, 13 + (4 if "!" in full_text or "?" in opening_text else 1) + min(6, power_hits))

        if instruction_terms:
            lower_full = full_text.lower()
            topic_hits = sum(1 for term in instruction_terms if term in lower_full)
            if topic_hits > 0:
                value_score = min(25, value_score + min(6, topic_hits * 3))
                hook_score = min(25, hook_score + 2)

        total = min(98, hook_score + engagement_score + value_score + share_score)
        candidates.append({
            "start_sec": round(s_sec, 2),
            "end_sec": round(e_sec, 2),
            "start_time": format_ms_to_mmss(int(s_sec * 1000)),
            "end_time": format_ms_to_mmss(int(e_sec * 1000)),
            "text": full_text,
            "hook_title": _make_clean_hook_title(opening_text, instructions),
            "reasoning": f"Gancho '{hook_type}' forte na abertura, ritmo de {wps:.1f} palavras/seg e {power_hits} termos de alto impacto.",
            "virality": {
                "hook_score": hook_score,
                "engagement_score": engagement_score,
                "value_score": value_score,
                "shareability_score": share_score,
                "total_score": total,
                "hook_type": hook_type,
            },
        })

    return _dedupe_and_rank(candidates, max_clips)


def _dedupe_and_rank(candidates: List[Dict[str, Any]], max_clips: int) -> List[Dict[str, Any]]:
    ordered = sorted(
        candidates,
        key=lambda c: c.get("virality", {}).get("total_score", 0),
        reverse=True,
    )
    selected: List[Dict[str, Any]] = []
    for cand in ordered:
        s1, e1 = float(cand["start_sec"]), float(cand["end_sec"])
        dur1 = max(0.1, e1 - s1)
        overlaps = False
        for kept in selected:
            s2, e2 = float(kept["start_sec"]), float(kept["end_sec"])
            dur2 = max(0.1, e2 - s2)
            inter = max(0.0, min(e1, e2) - max(s1, s2))
            if inter / min(dur1, dur2) > DEDUPE_OVERLAP_RATIO:
                overlaps = True
                break
        if not overlaps:
            selected.append(cand)
        if len(selected) >= max_clips:
            break
    return selected


def analyze_transcript_for_clips(
    transcript_data: Dict[str, Any],
    source_duration: float,
    *,
    clip_length: str = "auto",
    max_clips: int = 6,
    instructions: Optional[str] = None,
    llm_provider_override: Optional[str] = None,
    progress_cb: Optional[Callable[[float, str], None]] = None,
) -> Dict[str, Any]:
    """Seleciona os melhores cortes virais via LLM (Ollama/Gemini/Groq/OpenRouter/OpenAI) ou motor heurístico local."""
    settings = load_settings()
    if llm_provider_override:
        settings = {**settings, "llm_provider": llm_provider_override}

    lines: List[Dict[str, Any]] = transcript_data.get("lines") or []
    min_s, ideal_min, ideal_max, max_s = clip_duration_bounds(clip_length)

    if 0 < source_duration <= max_s + 5:
        if progress_cb:
            progress_cb(100.0, "Vídeo curto detectado — preparando corte completo otimizado!")
        segs = _heuristic_select_segments(lines, source_duration, clip_length, 1, instructions)
        return {
            "segments": segs,
            "summary": "Vídeo curto otimizado para formato vertical 9:16.",
            "key_topics": ["Destaque"],
            "engine_used": "short-video-direct",
        }

    # Divide transcrições longas em janelas de 12 min (como no SupoClip)
    windows: List[List[Dict[str, Any]]] = []
    if source_duration <= 15 * 60 or not lines:
        windows = [lines]
    else:
        win_start = 0.0
        while win_start < source_duration:
            win_end = win_start + WINDOW_SECONDS
            slice_lines = [ln for ln in lines if win_start <= ln["start_sec"] < win_end]
            if slice_lines:
                windows.append(slice_lines)
            if win_end >= source_duration:
                break
            win_start += WINDOW_SECONDS - WINDOW_OVERLAP_SECONDS

    sys_prompt = _build_system_prompt(min_s, ideal_min, ideal_max, max_s, max_clips)
    llm_candidates: List[Dict[str, Any]] = []
    summaries: List[str] = []
    topics: List[str] = []
    engine_used = "heuristic"

    for w_idx, win_lines in enumerate(windows):
        if not win_lines:
            continue
        if progress_cb:
            pct = 15.0 + (w_idx / max(1, len(windows))) * 70.0
            progress_cb(pct, f"Analisando momentos virais com IA (janela {w_idx + 1}/{len(windows)})...")

        formatted = "\n".join(f"[{ln['start_time']} - {ln['end_time']}] {ln['text']}" for ln in win_lines)
        instr_block = f"\nINSTRUÇÕES DO CRIADOR: {instructions.strip()}\n" if instructions and instructions.strip() else ""
        user_prompt = f"Escolha os melhores cortes virais desta transcrição.{instr_block}\nTRANSCRIÇÃO:\n{formatted}"

        parsed, used_name = _call_llm_json(sys_prompt, user_prompt, settings)
        if not parsed:
            break
        engine_used = used_name
        if parsed.get("summary"):
            summaries.append(str(parsed["summary"]))
        for tp in parsed.get("key_topics") or []:
            if str(tp) not in topics:
                topics.append(str(tp))

        for seg in parsed.get("segments") or parsed.get("most_relevant_segments") or []:
            raw_s = parse_mmss_to_seconds(seg.get("start_time", "00:00"))
            raw_e = parse_mmss_to_seconds(seg.get("end_time", "00:30"))
            snapped = _snap_to_lines(lines, raw_s, raw_e, min_s, max_s)
            if not snapped:
                continue
            s_sec, e_sec, grounded_text = snapped
            vir = seg.get("virality") if isinstance(seg.get("virality"), dict) else seg
            hs = max(0, min(25, int(vir.get("hook_score", 20))))
            es = max(0, min(25, int(vir.get("engagement_score", 20))))
            vs = max(0, min(25, int(vir.get("value_score", 20))))
            ss = max(0, min(25, int(vir.get("shareability_score", 20))))
            tot = max(0, min(100, int(vir.get("total_score") or (hs + es + vs + ss))))
            h_title = (seg.get("hook_title") or "").strip() or _make_clean_hook_title(grounded_text, instructions)

            llm_candidates.append({
                "start_sec": s_sec,
                "end_sec": e_sec,
                "start_time": format_ms_to_mmss(int(s_sec * 1000)),
                "end_time": format_ms_to_mmss(int(e_sec * 1000)),
                "text": grounded_text,
                "hook_title": h_title,
                "reasoning": str(seg.get("reasoning") or "Selecionado pela IA pelo forte gancho e retenção."),
                "virality": {
                    "hook_score": hs,
                    "engagement_score": es,
                    "value_score": vs,
                    "shareability_score": ss,
                    "total_score": tot,
                    "hook_type": str(vir.get("hook_type") or seg.get("hook_type") or "statement"),
                },
            })

    if llm_candidates:
        final_segments = _dedupe_and_rank(llm_candidates, max_clips)
    else:
        if progress_cb:
            progress_cb(75.0, "Pontuando ganchos, ritmo e retenção com motor local...")
        final_segments = _heuristic_select_segments(lines, source_duration, clip_length, max_clips, instructions)
        engine_used = "heuristic-local"

    if progress_cb:
        progress_cb(100.0, f"{len(final_segments)} cortes virais selecionados!")

    return {
        "segments": final_segments,
        "summary": " ".join(summaries[:2]) if summaries else "Análise automática de momentos de maior impacto e retenção.",
        "key_topics": topics[:6] if topics else ["Destaques", "Cortes Virais"],
        "engine_used": engine_used,
    }
