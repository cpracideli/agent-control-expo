# Agent Control (Expo)

App nativo (iOS/Android/Web) em Expo + React Native que reescreve o painel web **Agent Control**.
Fala com a mesma API (`<servidor>/api/...`, sessão por cookie `acp_session`).

## Rodar
```bash
npm install
npx expo start          # escaneie o QR no Expo Go
```
Na primeira abertura informe a URL do seu servidor Agent Control e a senha.

## Estrutura
- `src/app/` rotas (Expo Router): `login`, `(app)/(tabs)` (Chat, Hoje, Board, Mais) e uma rota por tela.
- `src/screens/<Nome>.tsx` implementação de cada tela (equivalente a `pages/<Nome>.jsx` do painel web).
- `src/lib/` cliente da API (`api.ts`), auth, storage seguro, registro de telas.
- `src/components/ui.tsx` kit de UI; `src/constants/theme.ts` tokens de tema.

Nada de segredos no repositório: URL e sessão ficam no SecureStore do aparelho.
