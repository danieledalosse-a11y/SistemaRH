# Fluxo Dev → Produção — SistemaRH

## Estrutura de pastas

```
SistemaRH/        ← produção (branch main) — o que está no ar no GitHub Pages
SistemaRH-dev/    ← desenvolvimento (branch fase2-build-pipeline)
```

São o **mesmo repositório Git** em pastas diferentes. O `SistemaRH-dev` é um clone local do `SistemaRH`.

---

## Como editar no dev e publicar

```
1. Abrir o arquivo em  SistemaRH-dev/modulos/<módulo>/src/app.js  (ou styles.css)
2. Fazer a alteração
3. Rodar o build para gerar o index.html:
       python "C:\Users\reves\SistemaRH-dev\modulos\<módulo>\_build.py" "C:\Users\reves\SistemaRH-dev\modulos\<módulo>"
4. Testar abrindo o index.html gerado no navegador
5. Avisar o Claude: "está validado, pode publicar"
6. Claude faz o merge dev → main e dá push
7. GitHub Pages publica em 1–3 minutos
```

---

## Como editar direto em produção (correções rápidas)

Para correções urgentes que não precisam de pipeline, edite diretamente em `SistemaRH/`.

Depois, avisar o Claude: "editei direto em produção, sincroniza o dev" — ele atualiza o `SistemaRH-dev` com `git pull` e re-extrai o `src/` do módulo afetado.

---

## Resumo rápido

| Situação | O que fazer |
|---|---|
| Feature nova ou mudança complexa | Editar no dev → testar → avisar Claude para publicar |
| Correção rápida/urgente | Editar direto em produção — sem problema |
| Após edição direta em produção | Avisar Claude para sincronizar o dev |

---

## Build por módulo

| Módulo | Comando de build |
|---|---|
| Parâmetros | `python SistemaRH-dev\modulos\parametros\_build.py SistemaRH-dev\modulos\parametros` |
| Colaborador | `python SistemaRH-dev\modulos\colaborador\_build.py SistemaRH-dev\modulos\colaborador` |
| Cadastro | `python SistemaRH-dev\modulos\cadastro\_build.py SistemaRH-dev\modulos\cadastro` |
| Desenvolvimento | `python SistemaRH-dev\modulos\desenvolvimento\_build.py SistemaRH-dev\modulos\desenvolvimento` |
| Workflow (Processos) | `python SistemaRH-dev\modulos\processos\_build.py SistemaRH-dev\modulos\processos` |
| Admissão (painel RH) | `python SistemaRH-dev\modulos\admissao\_build.py SistemaRH-dev\modulos\admissao` |
| Admissão Online (candidato) | `python SistemaRH-dev\_build_admissao_online.py` |
| Uniformes | `python SistemaRH-dev\modulos\uniformes\_build.py SistemaRH-dev\modulos\uniformes` |
| Férias | `python SistemaRH-dev\modulos\ferias\_build.py SistemaRH-dev\modulos\ferias` |

> Todos os caminhos acima são relativos a `C:\Users\reves\`. Use o caminho completo se rodar de outra pasta.
