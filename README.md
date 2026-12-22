# Agent Control (Expo)

App nativo (iOS/Android/Web) em Expo + React Native para o **Agent Control**.
Fala diretamente com o **bridge** (`<url-do-bridge>/api/...`), sem depender do servidor web do painel.

## Autenticação (somente bridge)

O app usa sessão por token Bearer (`Authorization: Bearer <token>`) armazenado no `SecureStore` do aparelho (ou `localStorage` na web), sem depender de `Set-Cookie`.

### Fluxo principal — Entrar com Google
1. Na tela de login, informe a URL pública HTTPS do seu bridge e toque em **Entrar com Google**.
2. O app abre `GET <bridge>/api/auth/google?app_redirect=<uri>` via `expo-web-browser` (`openAuthSessionAsync`), usando o scheme `agentcontrol://auth` (ou `exp://` em desenvolvimento).
3. Após validar a conta Google contra `ALLOWED_AUTH_EMAILS` no bridge, o callback redireciona de volta ao app com `?code=<codigo-unico>`.
4. O app envia `POST /api/auth/exchange` com `{ code }`, recebe o token assinado (`{ ok, token, email, name, picture }`) e o salva no `SecureStore`.

### Alternativa — Senha
- Opcionalmente, expanda **"ou entrar com senha"** na tela de login para autenticar via `POST /api/login` (`{ password } -> { ok, token }`), quando `ADMIN_PASSWORD` estiver configurado no bridge.

### Chamadas, SSE, WebViews e WebSockets
- Requisições REST, downloads, imagens/mídia e SSE usam o header `Authorization: Bearer <token>` (`authHeaders()` em `src/lib/api.ts`).
- WebSockets (ex.: noVNC em `/api/bridge/computer/ws`) recebem o token na query string (`?token=<token>`).
- WebViews autenticadas (`ComputerViewer`, `PagePreview`, `ArtifactViewer`) enviam `Authorization: Bearer <token>` no documento principal e injetam o token para chamadas `fetch` e `WebSocket` same-origin.

## Rodar
```bash
npm install
npx expo start          # escaneie o QR no Expo Go
```

## Estrutura
- `src/app/` rotas (Expo Router): `login`, `auth` (retorno OAuth), `(app)/(tabs)` (Chat, Hoje, Board, Mais) e uma rota por tela.
- `src/screens/<Nome>.tsx` implementação de cada tela.
- `src/lib/` cliente da API (`api.ts`), auth (`auth.tsx`), storage seguro (`storage.ts`), registro de telas.
- `src/components/ui.tsx` kit de UI; `src/constants/theme.ts` tokens de tema.

Nada de segredos ou domínios reais no repositório: a URL do servidor e o token de sessão ficam salvos apenas no aparelho.
