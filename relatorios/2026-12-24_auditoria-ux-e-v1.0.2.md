# Auditoria Rigorosa de UX e Correções — MiloDex v1.0.2

**Data:** 24/12/2026  
**Versão anterior:** `1.0.1`  
**Nova versão:** `1.0.2`

---

## 1. Problema Relatado

> "Quando eu pesquiso um mangá no programa ele aparece por um instante alguns, porém, ele não sustenta aqueles mangás ali e imediatamente eles somem, assim não podendo utilizar o programa."

## 2. Reprodução ao Vivo (MiloDex v1.0.1 via CDP)

Ao inspecionar o `MiloDex.exe` (`v1.0.1`) em execução via Chrome DevTools Protocol:

| Momento | Resultado medido |
| --- | --- |
| Home (após carga) | **12/12** capas retornaram **HTTP `403`** · **12/12** cards com **`height: 0px`** (tela vazia) |
| Busca `"one piece"` (`t = 600ms`) | **11/11** cards visíveis (`height: 244px`, placeholders escuros com títulos) |
| Busca `"one piece"` (`t = 1200ms–4500ms`) | **11/11** capas retornaram **HTTP `403`** · **11/11** cards colapsaram para **`height: 0px`** (`grid.h = 16px`, tela preta) |

### Causa Raiz Dupla

1. **HTTP `403` em `uploads.mangadex.org` por causa do `User-Agent` padrão do Electron**
   - O processo renderer envia `Mozilla/5.0 ... Chrome/126.0.6478.234 Electron/31.7.7 Safari/537.36` em tags `<img>`.
   - `uploads.mangadex.org` respondeu **`403 Bot challenge not passed, refresh this page.`** para **todos** os requests com `User-Agent` de navegador/Electron sem cookie de desafio.
   - Com o `User-Agent` oficial de aplicação (`MiloDex/1.0.2 (https://github.com/MiloRuback/MiloDex)`), 100% das capas retornaram **HTTP `200 OK`**.

2. **Colapso total dos cards no erro de imagem (Zero tolerância a falhas)**
   - `Home.tsx`, `Search.tsx` e `MangaCard.tsx` faziam `onError={(e) => { e.target.style.display = 'none' }}` sem exibir placeholder.
   - `.manga-card` não tinha `aspect-ratio: 2/3` e `.manga-card-overlay` (onde fica o título) usa `position: absolute`.
   - Ao ocultar o `<img>`, o card colapsava para **`height: 0px`**, e `overflow: hidden` apagava até mesmo o título do mangá.

---

## 3. Auditoria de UX — Problemas Encontrados e Corrigidos

### Críticos (Bloqueiam o uso)
| # | Problema | Onde | Correção |
| --- | --- | --- | --- |
| 1 | 100% das capas retornam HTTP `403` no Electron | `src/main/index.ts` | Configurado `session.defaultSession.webRequest.onBeforeSendHeaders` para enviar o `User-Agent` oficial `MiloDex/<versão>` e `Referer: https://mangadex.org/` aos domínios do MangaDex. |
| 2 | Cards desaparecem (`height: 0px`) quando capa falha | `MangaCover.tsx`, `index.css`, `Home.tsx`, `Search.tsx`, `MangaCard.tsx`, `Library.tsx` | Criado componente resiliente `MangaCover` (shimmer de carregamento, cache + fallback IPC via `getImageDataUrl`, placeholder visual com ícone) e adicionado `aspect-ratio: 2/3` em `.manga-card`. |
| 3 | Banner hero do modal de detalhes encolhia de `200px` para `~60px`, cortando título e capa | `Search.tsx` | Adicionado `flexShrink: 0` no banner hero e `overflowY: 'auto', flex: 1, minHeight: 0` no corpo do modal. |

### Alta Severidade (Confusão / Inconsistência / Erros silenciosos)
| # | Problema | Onde | Correção |
| --- | --- | --- | --- |
| 4 | Race condition em buscas rápidas e troca de modais (resposta antiga sobrescreve nova) | `Search.tsx` | Adicionados contadores `searchReqIdRef` e `chaptersReqIdRef`. |
| 5 | Falha ao carregar capítulos mostrava `"Nenhuma versão legível"` em vez de erro de rede | `Search.tsx` | Criado estado `chaptersError` separado com botão **"Tentar novamente"**. |
| 6 | Falha na busca dependia apenas de toast fugaz de 3,5s | `Search.tsx` | Adicionado banner de erro inline com botão **"Tentar novamente"**. |
| 7 | Mudar filtros (Status / Demografia / Idioma) não atualizava os resultados visíveis | `Search.tsx` | Adicionado re-disparo automático da busca ao alterar filtros quando uma busca já foi feita. |
| 8 | Sem como explorar mangás sem digitar um termo | `Search.tsx` | Busca vazia lista populares + botão **"Explorar populares"** no estado inicial. |
| 9 | Estado vazio não orientava o usuário quando o filtro de idioma zerava resultados | `Search.tsx` | Ações diretas **"Buscar em todos os idiomas"** e **"Limpar filtros"**. |
| 10 | Configurações listavam apenas 5 idiomas em vez de todos os 17 | `Settings.tsx` | Reutilizado `MANGADEX_LANGUAGE_FILTERS` de `helpers.ts`. |
| 11 | Badge `API: Online` era fixo (hardcoded) mesmo offline | `Settings.tsx` | Checagem real (`Verificando...` / `Online` / `Offline`). |
| 12 | Menu de contexto da Biblioteca podia vazar para fora da janela | `Library.tsx` | Posição limitada com `Math.min(..., window.innerWidth/Height - margin)`. |

### Média / Baixa Severidade (Acabamento, Acessibilidade e Animações)
| # | Problema | Onde | Correção |
| --- | --- | --- | --- |
| 13 | Sublinhado vermelho de corretor ortográfico em títulos de mangá (`"one piece"`) | `Search.tsx` | Adicionado `spellCheck={false}` e `autoComplete="off"`. |
| 14 | Conflito de `transition: transform` no CSS vs `whileHover` do Framer Motion | `index.css` | Mantida apenas transição de `box-shadow` no CSS; Framer Motion controla `transform`. |
| 15 | Propriedade CSS inválida `group: manga-card` e botão play que nunca aparecia | `index.css` | Removida propriedade inválida e adicionado `.manga-card:hover .play-btn-hover { opacity: 1 !important }`. |
| 16 | Ícone literal `?` no estado vazio da busca e botão `"..."` ao buscar | `Search.tsx` | Substituídos por `<SearchIcon />` e `<Loader2 /> Buscando...`. |
| 17 | Falta de badge indicando filtros ativos e chip de idioma visível nos resultados | `Search.tsx` | Adicionado contador no botão de filtros + pill `Idioma: ...` clicável acima da grade. |
| 18 | Botão `"Ler primeira versão do filtro"` confuso e linha de capítulo com dados duplicados | `Search.tsx` | CTA dinâmico (`Ler Cap. X`) e linha limpa (`Cap. X — Título · Grupo`). |
| 19 | Modal não fechava com `Esc` e limpeza de busca não devolvia foco ao input | `Search.tsx` | Handler `Escape` para fechar modal e `inputRef.current?.focus()` ao limpar. |
| 20 | `text-shadow` ausente em títulos sobre capas claras | `index.css` | Adicionado `text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85)`. |
| 21 | Falta de `aria-label` em botões só de ícone e `title` nos cards | `TitleBar.tsx`, `Library.tsx`, `Search.tsx`, `Home.tsx`, `MangaCard.tsx` | Adicionados `aria-label` e tooltips `title`. |
| 22 | Tela de loading/erro do leitor ignorava `settings.reader_bg` e não tinha retry | `Reader.tsx` | Aplicado `settings.reader_bg` e adicionado botão **"Tentar novamente"**. |

---

## 4. Verificação Pós-Correção (MiloDex v1.0.2 via CDP)

- **Home**: `12/12` cards visíveis · `0` colapsados · `12/12` capas `200 OK` · `0` erros `403`.
- **Busca (`"one piece"`)**: `11/11` cards visíveis · `0` colapsados · `11/11` capas `200 OK` · `0` erros `403` · sem sublinhado ortográfico.
- **Modal (`One Piece`)**: banner hero e capa `2/2` carregados · `61` capítulos carregados · CTA `"Ler Cap. 1"` · título e capa integralmente visíveis sem corte.
- **Build & TypeScript**: `npm run build` (`0`), `tsc -p tsconfig.node.json` (`0`), `tsc -p tsconfig.web.json` (`0`).

## 5. Melhorias Futuras Recomendadas (Backlog)

- Tornar a versão exibida em `Settings.tsx` dinâmica a partir de `app.getVersion()`.
- Implementar visualizador interno real de **PDF** e **EPUB**.
- Adicionar barra de progresso visual durante o download de capítulos em CBZ.
- Paginação automática quando um mangá tiver mais de 500 capítulos no feed do MangaDex.
- Histórico de buscas recentes e filtro por gênero (tags) na tela de Busca.
