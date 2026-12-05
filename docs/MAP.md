# Карта проекта (wb-stocks-sync)

Сервис синхронизации остатков склада (FBS) → учебный Wildberries API.

## Дерево

```
test_task_remnants_wb/
├── src/
│   ├── index.ts                 # вход: once / цикл + HTTP
│   ├── config/
│   │   └── index.ts             # env, пути, лимиты
│   ├── domain/
│   │   ├── types.ts             # StockRow, RunSnapshot, Warehouse…
│   │   └── mapper.ts            # barcode → chrtId, fallback amount=1
│   ├── services/
│   │   ├── sync.ts              # один проход: CSV → WB + retry
│   │   └── state.ts             # снимок последнего прохода
│   ├── infra/
│   │   ├── logger.ts            # INFO/ERROR + HTTP-лог (токен маскируется)
│   │   ├── csv/
│   │   │   └── parser.ts        # stocks.csv: баркод;остаток
│   │   └── wb/
│   │       └── client.ts        # warehouses, cards/list, PUT stocks
│   └── web/
│       ├── server.ts            # Express: /, /health, /api/status
│       └── statusPage.ts        # HTML статуса
├── data/
│   └── stocks.csv               # рабочая выгрузка обмена
├── tests/                       # vitest: csv, mapper, state, sync, web, chunk
├── docs/
│   ├── ЗАДАНИЕ.md               # исходное тестовое задание
│   ├── tz.md                    # наше ТЗ
│   ├── MAP.md                   # эта карта
│   ├── MAIN_PROMPT.md           # промпт для продолжения работы
│   └── stocks.csv               # пример выгрузки из задания
├── logs/                        # http-YYYY-MM-DD.log (gitignored)
├── .env                         # секреты (gitignored)
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

## Поток данных

```
stocks.csv
    │
    ▼
infra/csv/parser ──► domain/mapper (+ Content API barcode→chrtId)
    │
    ▼
services/sync ──► infra/wb/client ──► marketplace PUT /api/v3/stocks/{id}
    │                                      ▲
    │                                      │ rate-limit queue + 429 retry
    ▼
services/state ──► web/statusPage ──► http://localhost:3000
                 └► logs/http-*.log
```

## Слои

| Слой | Зачем |
|---|---|
| `config` | Только настройки из env |
| `domain` | Чистая логика/типы без HTTP и файлов |
| `services` | Оркестрация прохода и состояние |
| `infra` | Внешний мир: CSV, WB API, логи |
| `web` | Статус для человека/бота |

## Ключевые команды

```bash
npm install
npm test             # unit-тесты (vitest)
npm start            # цикл раз в минуту + UI
npm run start:once   # один проход (сдача / «Проверка»)
npm run typecheck
```

## Env (кратко)

| Ключ | Роль |
|---|---|
| `WB_TOKEN` | JWT продавца |
| `WB_*_API` | базы учебного контура essentq.ru |
| `STOCKS_CSV_PATH` | путь к файлу обмена |
| `CONCURRENCY` / `BATCH_SIZE` | 20 потоков / до 1000 в батче |
| `REQUEST_INTERVAL_MS` | пауза между HTTP (анти-429) |
| `ONCE` | один проход и exit |

## API, которые трогаем

- `GET /api/v3/warehouses`
- `POST /content/v2/get/cards/list`
- `PUT /api/v3/stocks/{warehouseId}`

Только остатки. Карточки / склады / заказы не меняем.

## Связанные доки

- [ЗАДАНИЕ.md](./ЗАДАНИЕ.md) — что просили
- [tz.md](./tz.md) — как решили делать
- [MAIN_PROMPT.md](./MAIN_PROMPT.md) — промпт для агента/продолжения
- [../README.md](../README.md) — запуск и сдача
