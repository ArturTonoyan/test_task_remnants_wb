# Карта проекта (wb-stocks-sync)

Сервис синхронизации остатков склада (FBS) → учебный Wildberries API + маркировка Честный знак.

## Дерево

```
test_task_remnants_wb/
├── src/
│   ├── index.ts                 # вход: once / цикл sync→marking + HTTP
│   ├── config/
│   │   └── index.ts             # env, пути, лимиты, marked articles
│   ├── domain/
│   │   ├── types.ts
│   │   ├── mapper.ts            # barcode → chrtId
│   │   ├── warehouse.ts         # матч имён складов CSV↔WB
│   │   └── errors.ru.ts
│   ├── services/
│   │   ├── sync.ts              # проход остатков по складам
│   │   ├── marking.ts           # поставка + sgtin
│   │   └── state.ts
│   ├── infra/
│   │   ├── logger.ts
│   │   ├── csv/parser.ts        # баркод;склад;остаток
│   │   ├── marks/codes.ts       # пул кодов ЧЗ
│   │   └── wb/
│   │       ├── client.ts        # warehouses, cards, PUT stocks
│   │       └── orders.ts        # orders/new, supplies, sgtin
│   └── web/
├── data/
│   ├── stocks.csv
│   └── коды_маркировки.txt
├── tests/
└── docs/
```

## Поток данных

```
stocks.csv
    │
    ▼
csv parser ──► warehouse match ──► mapper (chrtId)
    │
    ▼
sync: PUT stocks по каждому warehouseId
    │
    ▼
marking: GET orders/new → filter TS-* → supply → PUT sgtin
    │
    ▼
state + status page + http logs
```

## API

- `GET /api/v3/warehouses`
- `POST /content/v2/get/cards/list`
- `PUT /api/v3/stocks/{warehouseId}`
- `GET /api/v3/orders/new`
- `POST /api/v3/supplies`
- `PATCH /api/marketplace/v3/supplies/{id}/orders`
- `PUT /api/v3/orders/{orderId}/meta/sgtin`

Только остатки + сборка маркированных заданий. Карточки / склады не меняем.
