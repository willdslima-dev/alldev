"""Templates de legendas animadas estilo OpusClip/SupoClip + suporte PT-BR e EN."""

from __future__ import annotations

import re
import unicodedata
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from .config import FONTS_DIR

CAPTION_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "hormozi": {
        "id": "hormozi",
        "name": "Hormozi Viral",
        "description": "Caixa verde vibrante na palavra ativa e destaque amarelo de impacto",
        "font_file": "Poppins-ExtraBold.ttf",
        "font_size": 34,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFFFFF",
        "emphasis_color": "#FFE000",
        "stroke_color": "#000000",
        "stroke_width": 5,
        "background": False,
        "background_color": None,
        "word_box": True,
        "word_box_color": "#00C853",
        "animation": "karaoke",
        "word_pop": True,
        "uppercase": True,
        "shadow": True,
        "glow": False,
        "max_words_per_line": 3,
        "position_y": 0.75,
    },
    "mrbeast": {
        "id": "mrbeast",
        "name": "MrBeast Impacto",
        "description": "Texto amarelo gigante com palavra ativa em vermelho explosivo",
        "font_file": "Anton-Regular.ttf",
        "font_size": 38,
        "font_color": "#FFE600",
        "highlight_color": "#FF2A2A",
        "emphasis_color": "#FFFFFF",
        "stroke_color": "#000000",
        "stroke_width": 6,
        "background": False,
        "background_color": None,
        "word_box": False,
        "word_box_color": None,
        "animation": "karaoke",
        "word_pop": True,
        "uppercase": True,
        "shadow": True,
        "glow": False,
        "max_words_per_line": 3,
        "position_y": 0.73,
    },
    "default": {
        "id": "default",
        "name": "Supo Pop",
        "description": "Legendas dinâmicas palavra por palavra com destaque amarelo",
        "font_file": "Poppins-ExtraBold.ttf",
        "font_size": 33,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFE000",
        "emphasis_color": "#38BDF8",
        "stroke_color": "#000000",
        "stroke_width": 5,
        "background": False,
        "background_color": None,
        "word_box": False,
        "word_box_color": None,
        "animation": "karaoke",
        "word_pop": True,
        "uppercase": False,
        "shadow": True,
        "glow": False,
        "max_words_per_line": 4,
        "position_y": 0.78,
    },
    "tiktok": {
        "id": "tiktok",
        "name": "TikTok Creator",
        "description": "Fonte TikTok Sans Bold com pílula rosa vibrante na fala",
        "font_file": "TikTokSans-Bold.ttf",
        "font_size": 31,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFFFFF",
        "emphasis_color": "#25F4EE",
        "stroke_color": "#000000",
        "stroke_width": 4,
        "background": False,
        "background_color": None,
        "word_box": True,
        "word_box_color": "#FE2C55",
        "animation": "karaoke",
        "word_pop": True,
        "uppercase": False,
        "shadow": True,
        "glow": False,
        "max_words_per_line": 4,
        "position_y": 0.77,
    },
    "neon": {
        "id": "neon",
        "name": "Neon Glow",
        "description": "Brilho neon ciano e magenta ideal para cortes de games e lives",
        "font_file": "ArchivoBlack-Regular.ttf",
        "font_size": 31,
        "font_color": "#00F5FF",
        "highlight_color": "#FF2EF5",
        "emphasis_color": "#FFE600",
        "stroke_color": "#090D24",
        "stroke_width": 4,
        "background": False,
        "background_color": None,
        "word_box": False,
        "word_box_color": None,
        "animation": "karaoke",
        "word_pop": True,
        "uppercase": True,
        "shadow": True,
        "glow": True,
        "max_words_per_line": 3,
        "position_y": 0.76,
    },
    "podcast": {
        "id": "podcast",
        "name": "Podcast Studio",
        "description": "Fundo translúcido elegante com destaque dourado estilo cortes de podcast",
        "font_file": "Montserrat-Variable-wght.ttf",
        "font_size": 29,
        "font_color": "#FFFFFF",
        "highlight_color": "#FFB800",
        "emphasis_color": "#FFB800",
        "stroke_color": "#111111",
        "stroke_width": 3,
        "background": True,
        "background_color": "#0F172ACC",
        "word_box": False,
        "word_box_color": None,
        "animation": "karaoke",
        "word_pop": False,
        "uppercase": False,
        "shadow": False,
        "glow": False,
        "max_words_per_line": 5,
        "position_y": 0.80,
    },
    "minimal": {
        "id": "minimal",
        "name": "Minimal Clean",
        "description": "Legenda limpa e discreta com caixa suave sem poluição visual",
        "font_file": "Inter.ttf",
        "font_size": 27,
        "font_color": "#F8FAFC",
        "highlight_color": "#38BDF8",
        "emphasis_color": "#38BDF8",
        "stroke_color": None,
        "stroke_width": 0,
        "background": True,
        "background_color": "#000000B0",
        "word_box": False,
        "word_box_color": None,
        "animation": "fade",
        "word_pop": False,
        "uppercase": False,
        "shadow": False,
        "glow": False,
        "max_words_per_line": 5,
        "position_y": 0.82,
    },
}

POWER_WORDS: Set[str] = {
    # Português
    "nunca", "sempre", "tudo", "nada", "todos", "ninguem", "melhor", "pior",
    "maior", "gigante", "unico", "unica", "primeiro", "ultimo", "gratis",
    "gratuito", "agora", "hoje", "imediato", "segredo", "verdade", "fato",
    "literalmente", "exatamente", "pare", "cuidado", "perigo", "critico",
    "importante", "erro", "errado", "certo", "perfeito", "absurdo", "insano",
    "incrivel", "chocante", "viral", "milhao", "milhoes", "bilhao", "dinheiro",
    "lucro", "riqueza", "rico", "sucesso", "meta", "foco", "poder", "impossivel",
    # Inglês
    "never", "always", "everything", "nothing", "everyone", "nobody",
    "best", "worst", "biggest", "huge", "massive", "only", "first", "free",
    "now", "today", "secret", "truth", "fact", "literally", "exactly", "stop",
    "warning", "mistake", "wrong", "perfect", "insane", "crazy", "incredible",
    "amazing", "shocking", "viral", "million", "billion", "money", "profit",
}

_STRIP_ACCENTS_MAP = str.maketrans(
    "áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ",
    "aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC",
)


def normalize_token(word: str) -> str:
    clean = (word or "").translate(_STRIP_ACCENTS_MAP).lower()
    return re.sub(r"[^a-z0-9%$]+", "", clean)


def is_power_word(word: str) -> bool:
    tok = normalize_token(word)
    if not tok:
        return False
    if any(ch.isdigit() for ch in tok):
        return True
    return tok in POWER_WORDS


def get_template(template_id: Optional[str]) -> Dict[str, Any]:
    if template_id and template_id in CAPTION_TEMPLATES:
        return dict(CAPTION_TEMPLATES[template_id])
    return dict(CAPTION_TEMPLATES["hormozi"])


def list_fonts() -> List[Dict[str, str]]:
    fonts = []
    if FONTS_DIR.exists():
        for path in sorted(FONTS_DIR.glob("*.ttf")):
            label = path.stem.replace("-Regular", "").replace("-Variable-wght", "")
            fonts.append({"id": path.name, "name": label, "file": path.name})
    return fonts


def resolve_font_path(font_name_or_file: Optional[str]) -> Optional[Path]:
    if not FONTS_DIR.exists():
        return None
    if font_name_or_file:
        direct = FONTS_DIR / font_name_or_file
        if direct.exists():
            return direct
        stem_target = font_name_or_file.lower().replace(".ttf", "")
        for candidate in FONTS_DIR.glob("*.ttf"):
            if candidate.stem.lower() == stem_target or stem_target in candidate.stem.lower():
                return candidate
    fallback = FONTS_DIR / "Poppins-ExtraBold.ttf"
    if fallback.exists():
        return fallback
    any_fonts = sorted(FONTS_DIR.glob("*.ttf"))
    return any_fonts[0] if any_fonts else None


def clip_duration_bounds(clip_length: str = "auto") -> Tuple[int, int, int, int]:
    """Returns (min_sec, ideal_min, ideal_max, max_sec)."""
    key = (clip_length or "auto").lower()
    if key in ("short", "<30s", "15-30"):
        return (12, 18, 28, 35)
    if key in ("medium", "30-60s", "30-60"):
        return (25, 32, 52, 62)
    if key in ("long", "60-90s", "60-90"):
        return (45, 55, 80, 95)
    return (15, 25, 50, 65)
