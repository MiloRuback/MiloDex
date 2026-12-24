# Relatório de Correções — Android, Capas no PC e GitHub Actions (v1.0.3)

**Data:** 24/12/2026  
**Versão anterior:** `1.0.2`  
**Nova versão:** `1.0.3`

---

## 1. Diagnóstico

1. **Erro no Android (celular não encontrava mangás)**
   - Na WebView do Android (`https://localhost`), `fetch()` envia obrigatoriamente o `User-Agent` da WebView (`Android ... Chrome/... Mobile Safari/537.36`) e `Origin: https://localhost`.
   - `api.mangadex.org` e `uploads.mangadex.org` rejeitam esse `User-Agent` com **HTTP `403`** (`Bot challenge not passed`).
   - Como o plugin nativo `CapacitorHttp` não estava habilitado nem usado em `milodexMobile.ts`, todas as chamadas de busca, destaques, capítulos e capas falhavam no Android.
   - Além disso, `MangaCover.tsx` bloqueava o fallback `getImageDataUrl` quando `platform === 'mobile'`.

2. **Capas pontuais escuras no PC (ex.: *Tensei Shitara Slime* / *One Punch-Man*)**
   - Em `MangaCover.tsx`, o uso de `loading="lazy"` combinado com `opacity: 0` até o disparo de `onLoad` fazia com que imagens decodificadas do cache síncrono ou que sofriam throttling ficassem presas invisíveis sobre o fundo escuro, sem disparar `onLoad` nem `onError`.
   - `mangadex:getImageDataUrl` também não fazia retry automático em falhas transitórias (`429` / `5xx` / timeout).

3. **Avisos no GitHub Actions (job Android APK)**
   - O workflow `.github/workflows/release.yml` emitia avisos de depreciação para `actions/setup-java@v4` e ações em Node.js 20 (`checkout@v4`, `setup-node@v4`, `upload-artifact@v4`, `download-artifact@v4`).
   - `android/app/build.gradle` ainda estava com `versionCode 1` e `versionName "1.0"`.

---

## 2. Correções Aplicadas

- **`capacitor.config.ts`**: habilitado `plugins.CapacitorHttp.enabled = true`.
- **`src/renderer/src/mobile/milodexMobile.ts`**:
  - `apiGet`, `getChapterImages`, `getImageDataUrl` e `downloadChapter` agora usam `CapacitorHttp.get` na plataforma nativa Android, enviando `User-Agent: MiloDex/1.0.3` e `Referer: https://mangadex.org/` via `HttpURLConnection` nativo (sem bloqueio de CORS nem `403` da WebView).
- **`src/renderer/src/components/MangaCover.tsx`**:
  - Carregamento `eager` por padrão, verificação síncrona de `imgRef.current.complete && naturalWidth > 0`, timeout de segurança de 6s para fallback automático via bridge (`getImageDataUrl`) e suporte ao fallback nativo também no mobile.
- **`src/main/ipc/handlers.ts`**: adicionado retry com backoff (até 3 tentativas) em `mangadex:getImageDataUrl`.
- **`.github/workflows/release.yml`**: atualizadas as actions para `checkout@v6`, `setup-node@v6`, `setup-java@v5`, `upload-artifact@v6` e `download-artifact@v6`.
- **`android/app/build.gradle`, `package.json`, `Settings.tsx`, `README.md`**: atualizados para `1.0.3` (`versionCode 3`).
