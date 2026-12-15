# Segurança e privacidade (LGPD)

## Princípios aplicados

- **Nenhum segredo no app.** O pacote distribuído não contém chaves, senhas, tokens nem URLs privadas. `mobile/.env.example` só tem variáveis públicas (`EXPO_PUBLIC_APP_ENV`, `APP_VARIANT`) e o id opcional do projeto EAS. `.env` está no `.gitignore`.
- **Dados ficam no aparelho.** Projetos e fotos são gravados no armazenamento privado do app (sandbox do Android/iOS). Nada é enviado a servidores. Não há telemetria, anúncios nem rastreamento.
- **Permissões mínimas e sob demanda.**
  - Câmera e galeria: pedidas só quando o usuário toca em "Tirar foto" ou "Escolher da galeria", com textos em português explicando o motivo.
  - Microfone, localização e áudio: **bloqueados** explicitamente (`blockedPermissions`, `microphonePermission: false`).
- **Compartilhamento é sempre ação do usuário.** Exportar usa a folha nativa do sistema; o app não escolhe destino.
- **Importação validada.** Todo arquivo importado passa pelo esquema Zod e pelas migrações; ids são regenerados; arquivo inválido é rejeitado com mensagem clara, sem gravar nada.
- **Criptografia de exportação:** `ITSAppUsesNonExemptEncryption: false` (o app não usa criptografia própria).

## LGPD

A tela **Sobre** explica, em linguagem simples, que dados são guardados, onde ficam, como exportar e como apagar (excluir projeto remove também as fotos; desinstalar o app remove tudo). Como não há coleta nem tratamento por terceiros, não há operador nem compartilhamento a declarar.

## Itens não aplicáveis

Autenticação, SecureStore, biometria, certificate pinning e proteção de API não se aplicam porque não existe backend nem conta. Se forem criados, os tokens devem ir para `expo-secure-store` e nunca para AsyncStorage/SQLite.

## Lojas

- Google Play: preencher "Segurança dos dados" como **nenhum dado coletado nem compartilhado**.
- App Store: rótulo de privacidade **Data Not Collected**.
