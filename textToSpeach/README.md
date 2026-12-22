# Voz Studio

Aplicação local em React para transformar texto em áudio com a API da ElevenLabs. Você pode selecionar uma voz da sua conta, informar um Voice ID ou criar um clone instantâneo a partir de um áudio de referência.

## Executar

Requer Node.js 20 ou superior.

```bash
npm install
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173). A aplicação não inclui nem armazena uma chave de API. Informe sua chave da ElevenLabs em **Configurar acesso**; ela fica apenas na memória da aba atual. O Voice ID selecionado é salvo localmente no navegador.

## Criar uma voz a partir de um áudio

1. Em **Configurar acesso**, informe uma chave de API válida da ElevenLabs.
2. Dê um nome para a voz e selecione o áudio de referência.
3. Confirme que você tem permissão para usar e replicar essa voz.
4. Crie a voz; depois, escreva o texto e clique em **Gerar áudio**.

Você também pode carregar as vozes da conta ou usar um Voice ID existente. Clonagem e síntese dependem dos recursos, limites e créditos disponíveis na sua conta ElevenLabs.

## Build de produção

```bash
npm run build
npm start
```

O servidor local encaminha as chamadas à API da ElevenLabs sem expor credenciais em arquivos do projeto. Áudios de referência e textos são enviados à ElevenLabs para realizar as operações solicitadas.
