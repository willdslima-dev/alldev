# Grand Theft Auto VI — Leonida Interactive Map (MapGenie Style)

Mapa interativo completo do estado de **Leonida (GTA VI)** inspirado no layout e nas funcionalidades do [MapGenie](https://mapgenie.io/grand-theft-auto-6/maps/leonida), construído com **React 19 + Vite + Leaflet (`CRS.Simple`)** e totalmente responsivo para **Desktop e Smartphone**.

## Funcionalidades
- **Cartografia Vetorial Multicamadas de Leonida**: alterne em tempo real entre os modos **Atlas**, **Satellite** e **Vice Night** (Vice City, Leonida Keys, Grassrivers, Port Gellhorn, Ambrosia e Mount Kalaga).
- **26 Categorias e 75 Marcadores Georreferenciados**: Safehouses, Gun Stores, Mod Shops, Ahol Street Art, Hidden Packages, Stunt Jumps, Under the Bridge, Knife Flights, Meditation Spots, Strangers & Freaks e mais.
- **Filtros Estilo MapGenie**: `Show All`, `Hide All`, `Hide Found`, filtros por grupo e busca instantânea.
- **Progress Tracker (100% Checklist)**: marque itens como *Found*, acompanhe a porcentagem geral e por categoria, adicione notas pessoais e exporte/importe seu progresso em JSON.
- **Custom User Pins**: clique com o botão direito no mapa (ou toque em `+ Pin` no celular) para criar marcadores personalizados.
- **100% Otimizado para Smartphone**: suporte a *pinch-to-zoom* fluido, barra inferior estilo app nativo (`Map`, `Filters`, `Search`, `Tracker`, `+ Pin`) e *bottom sheets* deslizantes.

## Como rodar localmente

```bash
cd /Users/U004454/will/alldev/FE
npm install
npm run dev
```

## Como gerar o build e publicar no GitHub Pages

O `vite.config.js` já está configurado com `base: './'` (funciona em qualquer URL do GitHub Pages) e o workflow automático já está pronto em `.github/workflows/deploy.yml`.

```bash
# Gerar a pasta estática dist/
npm run build

# Subir para o seu repositório GitHub
git init
git add .
git commit -m "feat: GTA 6 Leonida interactive map"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPO.git
git push -u origin main
```

Depois, no GitHub, vá em **Settings → Pages → Build and deployment → Source** e selecione **GitHub Actions**.
