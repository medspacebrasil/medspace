#!/usr/bin/env bash
# Suite inteira do MedSpace num comando so: tipos + testes (unitarios e integracao).
# Sem paralelismo entre arquivos: com a maquina sob carga, workers paralelos ja
# derrubaram processos por falta de memoria (ver REGRESSOES.md).
# E2E (Playwright) fica fora: precisa de banco e servidor no ar.
set -euo pipefail
cd "$(dirname "$0")"

echo "== tsc --noEmit"
npx tsc --noEmit

echo "== vitest"
npx vitest run --no-file-parallelism "$@"
