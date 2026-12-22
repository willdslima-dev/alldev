# Voz Studio

Aplicação local para transformar texto em fala usando um modelo de clonagem de voz executado no próprio Mac. A amostra MP3 incluída no projeto é a referência padrão; um áudio personalizado pode substituí-la.

## Requisitos

- macOS em Apple Silicon
- Python 3.11 ou superior
- Node.js 20 ou superior
- Conexão com a internet na primeira configuração para instalar o motor e baixar os pesos do modelo

## Executar

```bash
npm install
npm run setup:tts
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173). Não é necessária uma chave da ElevenLabs. Na primeira geração, o Qwen3-TTS e o modelo local de transcrição são baixados; depois, o texto e o áudio de referência são processados localmente.

O modelo usa até 20 segundos do áudio de referência e transcreve esse trecho localmente para condicionar a clonagem. A voz gerada pode diferir da amostra original.

## Build de produção

```bash
npm run build
npm start
```
