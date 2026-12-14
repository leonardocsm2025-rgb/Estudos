# Especificação de Segurança do Firestore — Estudos TRT 4.0

## Invariantes de Dados

1. Todo documento de estudo pertence exclusivamente a um único usuário verificado (`/users/{uid}` com `request.auth.token.email_verified == true` e `request.auth.uid == uid`).
2. Todo documento em subcoleções exige `ownerId == request.auth.uid` imutável e vínculo ao documento pai `/users/{uid}` (`exists` ou `existsAfter` em transações atômicas).
3. Eventos do diário (`diaryEvents/{eventId}`) são estritamente imutáveis após criação (`update` e `delete` negados), garantindo trilha auditável e idempotência via `idempotencyKey`.
4. Campos temporais `createdAt` e `updatedAt` são validados pelo servidor via `request.time`.
5. Nenhum campo não previsto no esquema (`shadow field`) pode ser gravado graças às checagens `keys().hasAll(...) && keys().hasOnly(...)` e `affectedKeys().hasOnly(...)`.
6. Identificadores de documentos passam por regex e limite máximo de tamanho (`<= 128`, ou `<= 32` para `Mxxx.yy`).

## Dirty Dozen (12 Payloads Adversariais Bloqueados)

1. Leitura de `/users/{outroUid}` por usuário autenticado diferente → `PERMISSION_DENIED`.
2. Criação de `/users/{uid}` com `request.auth.token.email_verified == false` → `PERMISSION_DENIED`.
3. Criação de `diaryEvents/{id}` com `ownerId` pertencente a outro usuário → `PERMISSION_DENIED`.
4. Shadow update em `/users/{uid}` tentando injetar campo extra `isAdmin: true` → `PERMISSION_DENIED`.
5. Update em `diaryEvents/{eventId}` tentando alterar minutos ou apagar evento → `PERMISSION_DENIED`.
6. Exclusão de `diaryEvents/{eventId}` → `PERMISSION_DENIED`.
7. Criação de `topicStates/{topicId}` com `topicId` contendo 2 KB de caracteres inválidos → `PERMISSION_DENIED`.
8. Atualização de `frontCursors/{frontId}` alterando `ownerId` ou `createdAt` → `PERMISSION_DENIED`.
9. Envio de `createdAt` falsificado no futuro/passado em vez de `request.time` → `PERMISSION_DENIED`.
10. Gravação de `activeFronts` com mais de 8 disciplinas em `/users/{uid}` → `PERMISSION_DENIED`.
11. Consulta `list` na raiz `/users` tentando listar outros usuários → `PERMISSION_DENIED`.
12. Tentativa de alterar `bodyText` de redação acima de 12.000 caracteres ou `summary` do diário acima de 2.000 caracteres → `PERMISSION_DENIED`.
