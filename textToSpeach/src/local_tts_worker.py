import contextlib
import json
import os
import sys
import tempfile
import traceback
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from huggingface_hub.errors import HfHubHTTPError
from mlx_audio.audio_io import read as read_audio
from mlx_audio.audio_io import write as write_audio
from mlx_audio.stt import load as load_stt_model
from mlx_audio.tts.generate import generate_audio
from mlx_audio.tts.utils import load_model


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_REFERENCE = PROJECT_ROOT / (
    "ElevenLabs_2026-12-22T19_17_09_André - Natural excitement_pvc_s50_sim75_v4.mp3"
)
MODEL_ID = "mlx-community/Qwen3-TTS-12Hz-0.6B-Base-bf16"
STT_MODEL_ID = "mlx-community/whisper-large-v3-turbo-asr-fp16"
PORT = int(os.environ.get("LOCAL_TTS_PORT", "5174"))
MAX_TEXT_CHARS = 10000
REFERENCE_SECONDS = 20

tts_model = None
stt_model = None
transcripts = {}


def find_hugging_face_error(error):
    seen = set()
    current = error
    while current is not None and id(current) not in seen:
        if isinstance(current, HfHubHTTPError):
            return current
        seen.add(id(current))
        current = current.__cause__ or current.__context__
    return None


def load_models():
    global tts_model, stt_model

    with contextlib.redirect_stdout(sys.stderr):
        if tts_model is None:
            print(f"Loading local TTS model: {MODEL_ID}", file=sys.stderr)
            tts_model = load_model(MODEL_ID)
        if stt_model is None:
            print(f"Loading local transcription model: {STT_MODEL_ID}", file=sys.stderr)
            stt_model = load_stt_model(STT_MODEL_ID)


def get_reference_transcript(reference_path, reference_audio):
    stat = reference_path.stat()
    cache_key = (str(reference_path), stat.st_size, stat.st_mtime_ns)
    if cache_key not in transcripts:
        with contextlib.redirect_stdout(sys.stderr):
            result = stt_model.generate(reference_audio)
        transcript = result.text.strip()
        if not transcript:
            raise ValueError("Não foi possível reconhecer fala no áudio de referência.")
        transcripts[cache_key] = transcript
    return transcripts[cache_key]


def synthesize(data):
    text = data.get("text")
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Digite um texto antes de gerar o áudio.")
    if len(text) > MAX_TEXT_CHARS:
        raise ValueError(f"O texto não pode ultrapassar {MAX_TEXT_CHARS} caracteres.")

    speed = float(data.get("speed", 1.0))
    if not 0.75 <= speed <= 1.25:
        raise ValueError("A velocidade deve ficar entre 0,75x e 1,25x.")

    reference_path = Path(data.get("reference_audio") or DEFAULT_REFERENCE).resolve()
    default_reference = DEFAULT_REFERENCE.resolve()
    temporary_root = Path(tempfile.gettempdir()).resolve()
    if reference_path != default_reference and not reference_path.is_relative_to(temporary_root):
        raise ValueError("O áudio de referência precisa ser enviado pelo aplicativo local.")
    if not reference_path.is_file():
        raise FileNotFoundError("O áudio de referência não foi encontrado.")

    load_models()
    reference_audio, sample_rate = read_audio(
        str(reference_path),
        dtype="float32",
        sample_rate=tts_model.sample_rate,
        nchannels=1,
        duration=REFERENCE_SECONDS,
    )
    if len(reference_audio) < sample_rate * 3:
        raise ValueError("O áudio de referência precisa conter pelo menos 3 segundos de fala.")

    reference_text = get_reference_transcript(reference_path, reference_audio)
    output_name = f"voz-studio-{uuid.uuid4().hex}"
    with tempfile.TemporaryDirectory(prefix="voz-studio-") as output_directory:
        clipped_reference_path = Path(output_directory) / "referencia.wav"
        output_path = Path(output_directory) / f"{output_name}.wav"
        write_audio(clipped_reference_path, reference_audio, sample_rate, format="WAV")
        with contextlib.redirect_stdout(sys.stderr):
            generated = generate_audio(
                text=text.strip(),
                model=tts_model,
                ref_audio=str(clipped_reference_path),
                ref_text=reference_text,
                lang_code="Portuguese",
                speed=speed,
                output_path=output_directory,
                file_prefix=output_name,
                join_audio=True,
                audio_format="wav",
                stt_model=None,
                verbose=False,
            )
        if not generated or not output_path.is_file():
            raise RuntimeError("O modelo local não produziu um arquivo de áudio.")
        return output_path.read_bytes()


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"ok": True, "model_loaded": tts_model is not None})
            return
        self._send_json(404, {"detail": "Rota local não encontrada."})

    def do_POST(self):
        if self.path != "/synthesize":
            self._send_json(404, {"detail": "Rota local não encontrada."})
            return
        try:
            content_length = int(self.headers.get("content-length", "0"))
            if content_length <= 0 or content_length > 1_000_000:
                raise ValueError("A solicitação de síntese é inválida.")
            data = json.loads(self.rfile.read(content_length))
            audio = synthesize(data)
            self.send_response(200)
            self.send_header("content-type", "audio/wav")
            self.send_header("content-length", str(len(audio)))
            self.end_headers()
            self.wfile.write(audio)
        except Exception as error:
            traceback.print_exc(file=sys.stderr)
            hub_error = find_hugging_face_error(error)
            if hub_error:
                status = hub_error.response.status_code
                if status == 403:
                    detail = (
                        "A rede bloqueou o acesso ao Hugging Face (HTTP 403). "
                        "Libere huggingface.co para baixar os modelos locais e tente "
                        "novamente. Não é necessária uma chave da ElevenLabs."
                    )
                else:
                    detail = (
                        "Não foi possível baixar os modelos do Hugging Face. "
                        "Verifique a conexão e as permissões de leitura e tente novamente."
                    )
                self._send_json(503, {"detail": detail})
                return
            self._send_json(500, {"detail": str(error) or "Falha na síntese local."})

    def log_message(self, format_string, *args):
        print(f"local-tts: {format_string % args}", file=sys.stderr)


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
