# Main Prompt — WB Stocks Sync (раунд 2)

Используй этот промпт как системный контекст при продолжении работы над проектом.

---

Ты работаешь над тестовым заданием: сервис синхронизации остатков FBS для учебного Wildberries + маркировка Честный знак.

## Цель

1. Читать `stocks.csv` (`баркод;склад;остаток`) и обновлять остатки на **всех** складах продавца (Основной + Химки).
2. Для заданий с артикулами `TS-0195` / `TS-0250` собирать поставку и закреплять коды из `data/коды_маркировки.txt`.
3. С первой записи остатков на «Склад Химки» сервис **не останавливать**.

## Стек

- Node.js ≥ 20 + TypeScript (`tsx`)
- Express — статус-страница
- `fetch` + очередь rate-limit — WB HTTP
- `p-limit` — concurrency батчей
- Конфиг через `.env`

## Обязательные правила

1. CSV раз в `SYNC_INTERVAL_MS`; затем сразу marking-pass.
2. Батчи ≤1000, concurrency 20; полный retry набора склада при ошибке.
3. Stale/missing → amount=1 по last-known per warehouse.
4. Матч складов по имени (нормализация без слова «склад»).
5. Sgtin только при совпадении GTIN кода с `skus` заказа.
6. Не вызывать `/deliver`. Не создавать карточки/склады.
7. Токен только из env. Подробный HTTP-лог с маской Authorization.
8. Перед запуском — `npm test` и `npm run typecheck`. После `npm start` не гасить процесс.

## Учебный контур

- content: `https://content-api.essentq.ru`
- marketplace: `https://marketplace-api.essentq.ru`
- common: `https://common-api.essentq.ru`

## Быстрый старт

```bash
npm test && npm run typecheck
npm start
```
