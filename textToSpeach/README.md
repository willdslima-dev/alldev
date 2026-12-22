# Voz Studio

Aplicação estática de texto para fala com clonagem de voz. O texto, as gravações e as vozes salvas ficam no navegador; não é necessária uma chave da ElevenLabs nem um servidor de síntese.

O áudio incluído em `public/voz-referencia-padrao.mp3` é usado como voz padrão na primeira visita. Também é possível enviar ou gravar outra amostra. As vozes ficam salvas no armazenamento local do navegador.

O campo de texto permite escolher um limite de 1.000, 2.000 ou 5.000 palavras. A opção **Máximo (dispositivo)** remove o limite fixo do app; o limite real depende da memória e da GPU disponíveis e textos muito longos podem falhar, especialmente em celulares e tablets.

## Executar localmente

Requer Node.js 20 ou superior e um navegador com WebGPU (recomendado: Chrome ou Edge atual).

```bash
npm install
npm run dev
```

Abra o endereço local exibido pelo Vite. Na primeira geração, o navegador baixa os modelos do Hugging Face: cerca de 1,2 GB para fala ou até 2,7 GB com clonagem e transcrição. Depois do download, os modelos são reutilizados no dispositivo. Se a rede bloquear `huggingface.co` (por exemplo, com HTTP 403), libere o domínio e tente novamente. O app não usa uma API da ElevenLabs.

## Build estático

```bash
npm run build
npm run preview
```

O conteúdo pronto para hospedagem fica em `dist/` e pode ser publicado em GitHub Pages. Os pesos dos modelos não fazem parte do build; cada navegador precisa baixá-los uma vez. A síntese completa depende de WebGPU e de memória suficiente.

## Créditos e licenças

A interface e o runtime browser-only são derivados do [VocoLoco](https://github.com/Magkino/vocoloco_tts), sob Apache-2.0; veja `LICENSE-VocoLoco`. Os pesos OmniVoice são licenciados para uso não comercial (CC BY-NC). O encoder/decoder Higgs Audio v2 e as demais dependências mantêm seus próprios termos, descritos no aviso legal da aplicação. Verifique as licenças antes de usar ou distribuir áudio gerado comercialmente.
