# ClipesWill — Build Pronto para GitHub Pages

Esta pasta já contém o build estático de produção (`index.html`, `404.html`, `.nojekyll`, `assets/` e GitHub Actions) pronto para publicar no **GitHub Pages**.

## Como publicar no GitHub Pages

```bash
cd /Users/U004454/will/alldev/clipeDeploy
git init
git add .
git commit -m "Deploy ClipesWill"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPO.git
git push -u origin main
```

Depois, no GitHub do repositório:
1. Vá em **Settings → Pages**.
2. Em **Build and deployment → Source**, escolha **Deploy from a branch** (`main` / `/ (root)`) **ou** **GitHub Actions** (ambos já estão configurados!).

## Como funcionam os 2 modos no GitHub Pages

1. **Modo GitHub Pages Puro (100% no Navegador, sem servidor):**
   - Basta abrir o link `https://seu-usuario.github.io/seu-repo/`, enviar qualquer arquivo `.mp4`/`.mov` na aba **Arquivo do Mac**, e ele detecta os picos de áudio e renderiza cortes `9:16` (incluindo **Cima & Baixo**) direto no navegador!
2. **Modo Turbo Conectado (YouTube + Whisper + Diretor Neural YuNet + FFmpeg):**
   - Quando o `./iniciar.sh` estiver ligado no seu Mac (`http://127.0.0.1:8000`), o site aberto no GitHub Pages se conecta automaticamente a ele no seu computador!
   - Ou, para acessar de qualquer lugar/celular, clique em **IA & Voz** no topo e cole a URL de um túnel (ex: `cloudflared tunnel --url http://127.0.0.1:8000`).

---
> Baseado em SupoClip. [Original repository](https://github.com/FujiwaraChoki/supoclip) · [Official website](https://www.supoclip.com/)
