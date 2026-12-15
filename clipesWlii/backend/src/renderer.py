"""Renderizador de Clipes 9:16 com Diretor Multi-Cena Estilo OpusClip.

Alterna automaticamente DENTRO DO MESMO CORTE entre:
- **Split-Screen Cima & Baixo** (enquanto o vídeo rola com facecam PiP ou há 2 pessoas) -> legendas na divisa (50%)
- **Tela Cheia 9:16 no Criador** (quando ele pausa o vídeo ou corta para câmera cheia para comentar!) -> legendas no terço inferior (76%)
- **Cinema Blur 16:9** (quando entra mapa, texto largo ou cena sem rosto)
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import ImageFont

from .config import FONTS_DIR
from .ffmpeg_utils import (
    extract_thumbnail,
    ffmpeg_escape_filter_path,
    probe_video,
    run_ffmpeg,
)
from .reframer import plan_clip_layout
from .templates import get_template, is_power_word, resolve_font_path

SENTENCE_END_RE = re.compile(r"[.!?…。！？][\"'”’)\]]*$")


def ass_timestamp(seconds: float) -> str:
    sec = max(0.0, float(seconds))
    hours = int(sec // 3600)
    minutes = int((sec % 3600) // 60)
    rem = sec - (hours * 3600) - (minutes * 60)
    return f"{hours}:{minutes:02d}:{rem:05.2f}"


def hex_to_ass_color(hex_str: Optional[str], fallback: str = "#FFFFFF") -> str:
    val = (hex_str or fallback).strip().lstrip("#")
    alpha = 0
    if len(val) == 8:
        css_alpha = int(val[6:8], 16)
        alpha = 255 - css_alpha
        val = val[:6]
    if len(val) != 6:
        val = fallback.lstrip("#")[:6]
    r, g, b = val[0:2], val[2:4], val[4:6]
    return f"&H{alpha:02X}{b.upper()}{g.upper()}{r.upper()}&"


def escape_ass_text(text: str) -> str:
    return (
        str(text)
        .replace("\\", "\\\\")
        .replace("{", "\\{")
        .replace("}", "\\}")
        .replace("\n", " ")
        .replace("\r", " ")
        .strip()
    )


def _font_family_and_measurer(font_file: Optional[str], font_px: int):
    font_path = resolve_font_path(font_file)
    if font_path and font_path.exists():
        try:
            pil_font = ImageFont.truetype(str(font_path), font_px)
            family, _style = pil_font.getname()
            family_name = family or font_path.stem
            return family_name, lambda s: float(pil_font.getlength(s))
        except Exception:
            return font_path.stem, lambda s: len(s) * font_px * 0.60
    return "Arial", lambda s: len(s) * font_px * 0.60


def _extract_clip_words(
    transcript_data: Optional[Dict[str, Any]],
    start_sec: float,
    end_sec: float,
    custom_words: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    if custom_words is not None:
        result = []
        for w in custom_words:
            txt = str(w.get("text", "")).strip()
            if not txt:
                continue
            ws = max(0.0, float(w.get("start", 0.0)))
            we = max(ws + 0.06, float(w.get("end", ws + 0.25)))
            result.append({"text": txt, "start": round(ws, 3), "end": round(we, 3)})
        return result

    if not transcript_data or not transcript_data.get("words"):
        return []

    start_ms = int(round(start_sec * 1000))
    end_ms = int(round(end_sec * 1000))
    clip_dur = max(0.1, end_sec - start_sec)

    extracted: List[Dict[str, Any]] = []
    for w in transcript_data["words"]:
        w_start_ms = int(w.get("start", 0))
        w_end_ms = int(w.get("end", w_start_ms + 120))
        if w_end_ms <= start_ms + 30 or w_start_ms >= end_ms - 30:
            continue
        rel_s = max(0.0, (w_start_ms - start_ms) / 1000.0)
        rel_e = min(clip_dur, max(rel_s + 0.06, (w_end_ms - start_ms) / 1000.0))
        txt = str(w.get("text", "")).strip()
        if txt:
            extracted.append({"text": txt, "start": round(rel_s, 3), "end": round(rel_e, 3)})
    return extracted


def _group_words_into_chunks(
    words: List[Dict[str, Any]],
    max_words_per_line: int,
    uppercase: bool,
    measure_fn,
    max_width_px: float,
) -> List[Tuple[int, int, float]]:
    if not words:
        return []

    raw_groups: List[Tuple[int, int]] = []
    cur_start = 0
    for i in range(len(words)):
        count = i - cur_start + 1
        w_txt = str(words[i]["text"]).strip()
        is_last = i == len(words) - 1
        pause_after = (float(words[i + 1]["start"]) - float(words[i]["end"])) if not is_last else 0.0
        sentence_end = bool(SENTENCE_END_RE.search(w_txt))

        if is_last or count >= max_words_per_line or pause_after > 0.85 or (sentence_end and count >= 2):
            raw_groups.append((cur_start, i + 1))
            cur_start = i + 1

    space_w = measure_fn(" ")
    final_chunks: List[Tuple[int, int, float]] = []

    def _split_fit(a: int, b: int) -> None:
        disp_words = [words[k]["text"].upper() if uppercase else words[k]["text"] for k in range(a, b)]
        widths = [measure_fn(dw) for dw in disp_words]
        total_w = sum(widths) + space_w * max(0, len(widths) - 1)
        if b - a <= 1 or total_w <= max_width_px:
            scale = min(1.0, max_width_px / total_w) if total_w > 0 else 1.0
            final_chunks.append((a, b, scale))
            return
        mid = min(
            range(a + 1, b),
            key=lambda cut: max(
                sum(widths[: cut - a]),
                sum(widths[cut - a :]),
            ),
        )
        _split_fit(a, mid)
        _split_fit(mid, b)

    for g_start, g_stop in raw_groups:
        _split_fit(g_start, g_stop)

    return final_chunks


def _balance_hook_lines(title: str, max_chars: int = 24) -> List[str]:
    words = title.split()
    if len(title) <= max_chars or len(words) < 2:
        return [title]
    best = [title]
    best_max = len(title)
    for i in range(1, len(words)):
        l1 = " ".join(words[:i])
        l2 = " ".join(words[i:])
        m = max(len(l1), len(l2))
        if m < best_max:
            best_max = m
            best = [l1, l2]
    return best


def _resolve_chunk_y_px(
    chunk_mid_sec: float,
    video_height: int,
    default_y_frac: float,
    position_y_override: Optional[float],
    auto_seam_y: Optional[float],
    caption_zones: Optional[List[Dict[str, float]]],
) -> int:
    if position_y_override is not None:
        return int(video_height * max(0.12, min(0.90, float(position_y_override))))
    if caption_zones:
        for z in caption_zones:
            if float(z["start"]) - 0.05 <= chunk_mid_sec <= float(z["end"]) + 0.05:
                y_frac = float(z["y_frac"])
                if abs(y_frac - 0.77) < 0.02:
                    y_frac = default_y_frac
                return int(video_height * max(0.12, min(0.90, y_frac)))
    if auto_seam_y is not None:
        return int(video_height * max(0.12, min(0.90, float(auto_seam_y))))
    return int(video_height * max(0.12, min(0.90, default_y_frac)))


def generate_ass_file(
    output_ass_path: Path,
    *,
    words: List[Dict[str, Any]],
    clip_duration: float,
    video_width: int,
    video_height: int,
    template_id: str = "hormozi",
    hook_title: Optional[str] = None,
    show_hook_title: bool = True,
    include_captions: bool = True,
    font_override: Optional[str] = None,
    font_size_override: Optional[int] = None,
    position_y_override: Optional[float] = None,
    auto_seam_y: Optional[float] = None,
    caption_zones: Optional[List[Dict[str, float]]] = None,
    primary_color_override: Optional[str] = None,
    highlight_color_override: Optional[str] = None,
) -> bool:
    """Gera `.ass` com legendas que se movem dinamicamente entre a divisa (50%) e o terço inferior (76%) conforme a cena."""
    tpl = get_template(template_id)
    font_file = font_override or tpl.get("font_file")
    base_size = int(font_size_override or tpl.get("font_size", 32))
    font_px = max(28, min(124, round(base_size * (video_width / 540.0))))

    font_family, measure_fn = _font_family_and_measurer(font_file, font_px)
    uppercase = bool(tpl.get("uppercase", False))
    word_box = bool(tpl.get("word_box", False))
    word_pop = bool(tpl.get("word_pop", True))
    glow = bool(tpl.get("glow", False))
    animation = str(tpl.get("animation", "karaoke"))

    primary_col = hex_to_ass_color(primary_color_override or tpl.get("font_color"), "#FFFFFF")
    highlight_col = hex_to_ass_color(highlight_color_override or tpl.get("highlight_color"), "#FFE000")
    emphasis_col = hex_to_ass_color(tpl.get("emphasis_color") or tpl.get("highlight_color"), "#FFE000")
    stroke_col = hex_to_ass_color(tpl.get("stroke_color") or "#000000", "#000000")
    back_col = hex_to_ass_color(tpl.get("background_color"), "#00000099")
    box_col = hex_to_ass_color(tpl.get("word_box_color") or tpl.get("highlight_color"), "#00C853")

    base_stroke = int(tpl.get("stroke_width", 4) or 0)
    outline_px = max(base_stroke, round(font_px * base_stroke / 28)) if base_stroke > 0 else 0
    shadow_px = max(2, font_px // 18) if tpl.get("shadow") else 0
    box_bord = max(outline_px + 4, font_px // 5)

    border_style = 3 if (tpl.get("background") and tpl.get("background_color")) else 1
    style_outline = back_col if border_style == 3 else stroke_col
    style_bord = max(outline_px, font_px // 6) if border_style == 3 else outline_px

    default_y_frac = float(tpl.get("position_y", 0.76))
    center_x = video_width // 2

    hook_px = min(80, max(font_px + 2, int(round(font_px * 1.12))))
    hook_margin_v = max(54, int(video_height * 0.06))
    hook_outline_px = max(4, round(hook_px * 0.09))

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {video_width}
PlayResY: {video_height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font_family},{font_px},{primary_col},&H000000FF,{style_outline},{back_col},1,0,0,0,100,100,0,0,{border_style},{style_bord},{shadow_px},5,48,48,48,1
Style: Glow,{font_family},{font_px},{highlight_col},&H000000FF,{highlight_col},&H00000000,1,0,0,0,100,100,0,0,1,{max(6, outline_px + 4)},0,5,48,48,48,1
Style: Hook,{font_family},{hook_px},&H00FFFFFF&,&H000000FF,&H00000000&,&H80000000&,1,0,0,0,100,100,0,0,1,{hook_outline_px},3,8,56,56,{hook_margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: List[str] = []

    clean_hook = (hook_title or "").strip()
    if show_hook_title and clean_hook and clip_duration >= 2.0:
        h_text = clean_hook.upper() if uppercase else clean_hook
        max_chars = max(14, int((video_width * 0.84) / (hook_px * 0.54)))
        h_lines = _balance_hook_lines(h_text, max_chars=max_chars)
        longest = max(len(ln) for ln in h_lines)
        fit_px = min(hook_px, max(28, int((video_width * 0.84) / max(1, longest * 0.54))))

        rendered_h_lines: List[str] = []
        hook_accent = emphasis_col if emphasis_col != primary_col else hex_to_ass_color("#FFE000")
        for ln in h_lines:
            spans = []
            for w in ln.split():
                col = hook_accent if is_power_word(w) else "&H00FFFFFF&"
                spans.append(f"{{\\c{col}}}{escape_ass_text(w)}")
            rendered_h_lines.append(" ".join(spans))
        joined_hook = "\\N".join(rendered_h_lines)
        h_start = 0.08
        h_end = min(3.8, max(1.8, clip_duration * 0.35))
        events.append(
            f"Dialogue: 3,{ass_timestamp(h_start)},{ass_timestamp(h_end)},Hook,,0,0,0,,"
            f"{{\\fs{fit_px}\\fad(140,220)\\fscx90\\fscy90\\t(0,150,\\fscx100\\fscy100)}}{joined_hook}"
        )

    if include_captions and words:
        max_w_px = video_width * 0.86 - 2 * (max(style_bord, box_bord if word_box else 0) + shadow_px)
        chunks = _group_words_into_chunks(
            words,
            max_words_per_line=max(1, int(tpl.get("max_words_per_line", 4))),
            uppercase=uppercase,
            measure_fn=measure_fn,
            max_width_px=max(220.0, max_w_px),
        )

        for c_idx, (c_start, c_stop, c_scale) in enumerate(chunks):
            chunk_words = words[c_start:c_stop]
            raw_end = float(chunk_words[-1]["end"])
            if c_idx + 1 < len(chunks):
                next_start = float(words[chunks[c_idx + 1][0]]["start"])
                chunk_end = min(next_start, max(raw_end, float(chunk_words[0]["start"]) + 0.38))
                if 0 < next_start - chunk_end <= 0.25:
                    chunk_end = next_start
            else:
                chunk_end = min(clip_duration, max(raw_end, float(chunk_words[0]["start"]) + 0.45))

            chunk_mid = (float(chunk_words[0]["start"]) + raw_end) * 0.5
            center_y = _resolve_chunk_y_px(
                chunk_mid,
                video_height=video_height,
                default_y_frac=default_y_frac,
                position_y_override=position_y_override,
                auto_seam_y=auto_seam_y,
                caption_zones=caption_zones,
            )

            s_pct = max(55, round(100 * c_scale))
            s_small = max(50, round(92 * c_scale))
            pos_tag = f"\\pos({center_x},{center_y})"
            scale_tag = f"\\fscx{s_pct}\\fscy{s_pct}" if c_scale < 0.99 else ""

            if animation == "karaoke":
                for local_i, w_obj in enumerate(chunk_words):
                    ev_s = float(w_obj["start"])
                    ev_e = (
                        float(chunk_words[local_i + 1]["start"])
                        if local_i + 1 < len(chunk_words)
                        else chunk_end
                    )
                    if ev_e <= ev_s:
                        ev_e = ev_s + 0.06

                    spans: List[str] = []
                    plain_words: List[str] = []
                    for local_j, other in enumerate(chunk_words):
                        raw_t = str(other["text"])
                        disp_t = escape_ass_text(raw_t.upper() if uppercase else raw_t)
                        plain_words.append(disp_t)
                        if local_j == local_i:
                            if word_box:
                                spans.append(
                                    f"{{\\c{highlight_col}\\3c{box_col}\\bord{box_bord}\\shad0}}{disp_t}"
                                )
                            else:
                                spans.append(f"{{\\c{highlight_col}}}{disp_t}")
                        else:
                            idle_c = emphasis_col if is_power_word(raw_t) else primary_col
                            if word_box:
                                spans.append(
                                    f"{{\\c{idle_c}\\3c{stroke_col}\\bord{outline_px}\\shad{shadow_px}}}{disp_t}"
                                )
                            else:
                                spans.append(f"{{\\c{idle_c}}}{disp_t}")

                    entrance = (
                        f"\\fscx{s_small}\\fscy{s_small}\\t(0,130,\\fscx{s_pct}\\fscy{s_pct})"
                        if (word_pop and local_i == 0)
                        else scale_tag
                    )
                    line_body = " ".join(spans)
                    if glow:
                        plain_body = " ".join(plain_words)
                        events.append(
                            f"Dialogue: 1,{ass_timestamp(ev_s)},{ass_timestamp(ev_e)},Glow,,0,0,0,,"
                            f"{{{pos_tag}{entrance}\\blur6\\alpha&H60&}}{plain_body}"
                        )
                    events.append(
                        f"Dialogue: 2,{ass_timestamp(ev_s)},{ass_timestamp(ev_e)},Default,,0,0,0,,"
                        f"{{{pos_tag}{entrance}}}{line_body}"
                    )
            else:
                ev_s = float(chunk_words[0]["start"])
                ev_e = max(ev_s + 0.08, chunk_end)
                spans = []
                for other in chunk_words:
                    raw_t = str(other["text"])
                    disp_t = escape_ass_text(raw_t.upper() if uppercase else raw_t)
                    col = emphasis_col if is_power_word(raw_t) else primary_col
                    spans.append(f"{{\\c{col}}}{disp_t}")
                fade = "\\fad(110,110)" if animation == "fade" else ""
                events.append(
                    f"Dialogue: 2,{ass_timestamp(ev_s)},{ass_timestamp(ev_e)},Default,,0,0,0,,"
                    f"{{{pos_tag}{scale_tag}{fade}}}{' '.join(spans)}"
                )

    if not events:
        return False

    output_ass_path.parent.mkdir(parents=True, exist_ok=True)
    output_ass_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return True


def _build_dynamic_timeline_filter_complex(
    segments: List[Dict[str, Any]],
    *,
    out_w: int,
    out_h: int,
    th_out: int,
    bh_out: int,
    top_fit_16_9: bool,
    ass_filter: str,
) -> str:
    """Constrói filter_complex de múltiplos cortes de câmera (Split-Screen <-> Tela Cheia) num único passe."""
    n = len(segments)
    split_outs = "".join(f"[s{i}]" for i in range(n))
    parts: List[str] = [f"[0:v]split={n}{split_outs}"]

    for i, seg in enumerate(segments):
        st = max(0.0, float(seg["start"]))
        en = max(st + 0.08, float(seg["end"]))
        mode = seg["mode"]
        parts.append(f"[s{i}]trim=start={st:.3f}:end={en:.3f},setpts=PTS-STARTPTS[tr{i}]")

        if mode == "split_top_bottom":
            tb = seg["top_box"]
            bb = seg["bot_box"]
            if top_fit_16_9:
                parts.append(
                    f"[tr{i}]split=3[vt_bg{i}][vt_fg{i}][vb{i}];"
                    f"[vt_bg{i}]crop={tb['w']}:{tb['h']}:{tb['x']}:{tb['y']},scale={out_w}:{th_out}:flags=fast_bilinear,boxblur=20:3,eq=brightness=-0.12[tbg{i}];"
                    f"[vt_fg{i}]scale={out_w}:{th_out}:force_original_aspect_ratio=decrease:flags=lanczos[tfg{i}];"
                    f"[tbg{i}][tfg{i}]overlay=(W-w)/2:(H-h)/2,setsar=1[top{i}];"
                    f"[vb{i}]crop={bb['w']}:{bb['h']}:{bb['x']}:{bb['y']},scale={out_w}:{bh_out}:flags=lanczos,setsar=1[bot{i}];"
                    f"[top{i}][bot{i}]vstack=inputs=2,"
                    f"drawbox=x=0:y={max(0, th_out - 2)}:w={out_w}:h=4:color=black@0.85:t=fill,"
                    f"fps=30,format=yuv420p,setsar=1[vseg{i}]"
                )
            else:
                parts.append(
                    f"[tr{i}]split=2[vt{i}][vb{i}];"
                    f"[vt{i}]crop={tb['w']}:{tb['h']}:{tb['x']}:{tb['y']},scale={out_w}:{th_out}:flags=lanczos,setsar=1[top{i}];"
                    f"[vb{i}]crop={bb['w']}:{bb['h']}:{bb['x']}:{bb['y']},scale={out_w}:{bh_out}:flags=lanczos,setsar=1[bot{i}];"
                    f"[top{i}][bot{i}]vstack=inputs=2,"
                    f"drawbox=x=0:y={max(0, th_out - 2)}:w={out_w}:h=4:color=black@0.85:t=fill,"
                    f"fps=30,format=yuv420p,setsar=1[vseg{i}]"
                )
        elif mode == "split_blur":
            bx = seg["box"]
            parts.append(
                f"[tr{i}]split=2[vbg{i}][vfg{i}];"
                f"[vbg{i}]crop={bx['w']}:{bx['h']}:{bx['x']}:{bx['y']},scale={out_w}:{out_h}:flags=fast_bilinear,boxblur=24:4,eq=brightness=-0.10:saturation=1.15[bg{i}];"
                f"[vfg{i}]scale={out_w}:-2:flags=lanczos[fg{i}];"
                f"[bg{i}][fg{i}]overlay=(W-w)/2:(H-h)/2,fps=30,format=yuv420p,setsar=1[vseg{i}]"
            )
        else:
            bx = seg["box"]
            parts.append(
                f"[tr{i}]crop={bx['w']}:{bx['h']}:{bx['x']}:{bx['y']},scale={out_w}:{out_h}:flags=lanczos,fps=30,format=yuv420p,setsar=1[vseg{i}]"
            )

    concat_ins = "".join(f"[vseg{i}]" for i in range(n))
    parts.append(f"{concat_ins}concat=n={n}:v=1:a=0,setpts=PTS-STARTPTS{ass_filter}[vout]")
    return ";".join(parts)


def render_vertical_clip(
    source_video: Path,
    output_mp4: Path,
    *,
    start_sec: float,
    end_sec: float,
    transcript_data: Optional[Dict[str, Any]] = None,
    custom_words: Optional[List[Dict[str, Any]]] = None,
    template_id: str = "hormozi",
    crop_mode: str = "auto_opus",
    manual_x_bias: Optional[float] = None,
    split_ratio: float = 0.50,
    swap_split: bool = False,
    top_box_manual: Optional[Dict[str, float]] = None,
    bottom_box_manual: Optional[Dict[str, float]] = None,
    top_fit_16_9: bool = False,
    hook_title: Optional[str] = None,
    show_hook_title: bool = True,
    include_captions: bool = True,
    resolution: str = "720p",
    font_override: Optional[str] = None,
    font_size_override: Optional[int] = None,
    position_y_override: Optional[float] = None,
    primary_color_override: Optional[str] = None,
    highlight_color_override: Optional[str] = None,
) -> Dict[str, Any]:
    """Renderiza um corte vertical 9:16 completo com suporte a Diretor Dinâmico Multi-Cena."""
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    meta = probe_video(source_video)
    duration = max(0.5, float(end_sec) - float(start_sec))

    out_w, out_h = (1080, 1920) if resolution == "1080p" else (720, 1280)
    words = _extract_clip_words(transcript_data, start_sec, end_sec, custom_words=custom_words)

    layout = plan_clip_layout(
        source_video,
        start_sec,
        end_sec,
        crop_mode=crop_mode,
        out_w=out_w,
        out_h=out_h,
        manual_x_bias=manual_x_bias,
        split_ratio=split_ratio,
        swap_split=swap_split,
        top_box_manual=top_box_manual,
        bottom_box_manual=bottom_box_manual,
        top_fit_16_9=top_fit_16_9,
    )

    resolved_mode = layout["resolved_mode"]
    auto_seam_y = layout.get("recommended_caption_y")
    caption_zones = layout.get("caption_zones")

    ass_path = output_mp4.with_suffix(".ass")
    has_ass = generate_ass_file(
        ass_path,
        words=words,
        clip_duration=duration,
        video_width=out_w,
        video_height=out_h,
        template_id=template_id,
        hook_title=hook_title,
        show_hook_title=show_hook_title,
        include_captions=include_captions,
        font_override=font_override,
        font_size_override=font_size_override,
        position_y_override=position_y_override,
        auto_seam_y=auto_seam_y,
        caption_zones=caption_zones,
        primary_color_override=primary_color_override,
        highlight_color_override=highlight_color_override,
    )

    ass_escaped = ffmpeg_escape_filter_path(ass_path)
    fonts_escaped = ffmpeg_escape_filter_path(FONTS_DIR)
    ass_filter = f",ass=filename='{ass_escaped}':fontsdir='{fonts_escaped}'" if has_ass else ""

    tmp_mp4 = output_mp4.with_name(f".{output_mp4.stem}.tmp.mp4")

    if resolved_mode == "dynamic_timeline":
        filter_complex = _build_dynamic_timeline_filter_complex(
            layout["segments"],
            out_w=out_w,
            out_h=out_h,
            th_out=int(layout["top_out_h"]),
            bh_out=int(layout["bot_out_h"]),
            top_fit_16_9=bool(top_fit_16_9),
            ass_filter=ass_filter,
        )
        vf_args = ["-filter_complex", filter_complex, "-map", "[vout]"]
    elif resolved_mode == "split_top_bottom":
        tb = layout["top_box"]
        bb = layout["bot_box"]
        th_out = int(layout["top_out_h"])
        bh_out = int(layout["bot_out_h"])

        if top_fit_16_9:
            filter_complex = (
                f"[0:v]split=3[vt_bg][vt_fg][vb];"
                f"[vt_bg]crop={tb['w']}:{tb['h']}:{tb['x']}:{tb['y']},scale={out_w}:{th_out}:flags=fast_bilinear,boxblur=20:3,eq=brightness=-0.12[tbg];"
                f"[vt_fg]scale={out_w}:{th_out}:force_original_aspect_ratio=decrease:flags=lanczos[tfg];"
                f"[tbg][tfg]overlay=(W-w)/2:(H-h)/2,setsar=1[top];"
                f"[vb]crop={bb['w']}:{bb['h']}:{bb['x']}:{bb['y']},scale={out_w}:{bh_out}:flags=lanczos,setsar=1[bot];"
                f"[top][bot]vstack=inputs=2,"
                f"drawbox=x=0:y={max(0, th_out - 2)}:w={out_w}:h=4:color=black@0.85:t=fill"
                f"{ass_filter}[vout]"
            )
        else:
            filter_complex = (
                f"[0:v]split=2[vt][vb];"
                f"[vt]crop={tb['w']}:{tb['h']}:{tb['x']}:{tb['y']},scale={out_w}:{th_out}:flags=lanczos,setsar=1[top];"
                f"[vb]crop={bb['w']}:{bb['h']}:{bb['x']}:{bb['y']},scale={out_w}:{bh_out}:flags=lanczos,setsar=1[bot];"
                f"[top][bot]vstack=inputs=2,"
                f"drawbox=x=0:y={max(0, th_out - 2)}:w={out_w}:h=4:color=black@0.85:t=fill"
                f"{ass_filter}[vout]"
            )
        vf_args = ["-filter_complex", filter_complex, "-map", "[vout]"]
    elif resolved_mode == "split_blur":
        cx, cy, cw, ch = layout["x"], layout["y"], layout["w"], layout["h"]
        fg_chain = f"scale={out_w}:-2:flags=lanczos"
        bg_chain = (
            f"crop={cw}:{ch}:{cx}:{cy},"
            f"scale={out_w}:{out_h}:flags=fast_bilinear,"
            f"boxblur=24:4,eq=brightness=-0.10:saturation=1.15"
        )
        filter_complex = (
            f"[0:v]split=2[vbg][vfg];"
            f"[vbg]{bg_chain}[bg];"
            f"[vfg]{fg_chain}[fg];"
            f"[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1{ass_filter}[vout]"
        )
        vf_args = ["-filter_complex", filter_complex, "-map", "[vout]"]
    else:
        cx, cy, cw, ch = layout["x"], layout["y"], layout["w"], layout["h"]
        vf_chain = f"crop={cw}:{ch}:{cx}:{cy},scale={out_w}:{out_h}:flags=lanczos,setsar=1{ass_filter}"
        vf_args = ["-vf", vf_chain, "-map", "0:v:0"]

    audio_args: List[str] = []
    if meta.get("has_audio"):
        audio_args = [
            "-map", "0:a:0?",
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a", "aac",
            "-b:a", "192k",
            "-ar", "44100",
        ]
    else:
        audio_args = ["-an"]

    ffmpeg_args = [
        "-y",
        "-ss", f"{max(0.0, start_sec):.3f}",
        "-t", f"{duration:.3f}",
        "-i", str(source_video),
        *vf_args,
        "-c:v", "libx264",
        "-preset", "superfast",
        "-crf", "21",
        "-pix_fmt", "yuv420p",
        "-r", "30",
        *audio_args,
        "-movflags", "+faststart",
        str(tmp_mp4),
    ]

    res = run_ffmpeg(ffmpeg_args, timeout=900)
    if res.returncode != 0 or not tmp_mp4.exists():
        err_tail = (res.stderr or "")[-800:]
        tmp_mp4.unlink(missing_ok=True)
        raise RuntimeError(f"Falha ao renderizar clipe com FFmpeg: {err_tail}")

    tmp_mp4.replace(output_mp4)
    thumb_path = output_mp4.with_suffix(".jpg")
    extract_thumbnail(output_mp4, thumb_path, timestamp_sec=min(1.0, duration * 0.25))

    return {
        "clip_path": output_mp4,
        "thumbnail_path": thumb_path if thumb_path.exists() else None,
        "words": words,
        "layout": layout,
        "duration": round(duration, 2),
        "width": out_w,
        "height": out_h,
    }
