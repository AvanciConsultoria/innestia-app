# INNESTIA web app — homologação — frontend

Frontend navegável conectado à API staging `http://127.0.0.1:8000`.

## Execução

```bash
npm run build
python3 -m http.server 4173 -d dist --bind 127.0.0.1
```

Abrir `http://127.0.0.1:4173`.

A API precisa estar disponível para login e dados reais. Se estiver indisponível, a interface mantém estado explícito de erro e não inventa dados. O deploy exige destino HTTPS separado autorizado e CORS da API permitindo a origem publicada.

## Fluxos implementados

- login/logout e sessão Bearer em memória;
- carregamento de `/auth/me` e `/workspaces`;
- seleção de workspace;
- dashboard com projetos e tarefas via `/workspaces/{id}/projects` e `/projects/{id}/tasks`;
- criação de projeto e tarefa;
- atualização de status/prioridade de tarefa;
- estados loading, vazio, erro, 401/403 e retry;
- navegação por dashboard, projetos, tarefas, prioridades e próximos passos.

## Limitações/bloqueios

- O backend local atualmente não inicia neste computador porque o `.env` do repositório contém uma `DATABASE_URL` que o SQLAlchemy não consegue interpretar; o frontend foi validado estaticamente e contra contrato do código FastAPI, mas os fluxos autenticados precisam de API staging acessível, CORS configurado e seed sintético disponível.
- O contrato atual não expõe endpoint agregado de dashboard/prioridades/próximos passos; a UI deriva o resumo de projetos/tarefas.
- Não implementar autenticação persistente nem dados reais no cliente.
