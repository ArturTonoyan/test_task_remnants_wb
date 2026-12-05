# WB Stocks Sync

Сервис синхронизации остатков склада (FBS) с учебным API Wildberries.

Раз в минуту читает `stocks.csv`, маппит баркоды в `chrtId` через Content API и обновляет остатки через Marketplace API параллельно (20 потоков / батчи). Есть статус-страница и подробный HTTP-лог.

## Быстрый старт

```bash
cp .env.example .env
# впиши WB_TOKEN в .env

mkdir -p data
cp docs/stocks.csv data/stocks.csv   # или свой файл обмена

npm install
npm test           # unit-тесты
npm start
```

Статус / live-дашборд: http://localhost:3000  
Там видно: OK/ERROR, сколько обновлено, ленту HTTP-запросов, историю проходов и список проблем — страница сама обновляется раз в 2 секунды.

### Один проход (для бота «Проверка»)

```bash
npm run start:once
```

Процесс выполнит один sync и завершится с кодом `0` при успехе или `1` при ошибке. Подтверждений в stdin не ждёт.

## Env

См. `.env.example`. Обязателен только `WB_TOKEN`. Базы API по умолчанию — учебный контур `*.essentq.ru`.

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `STOCKS_CSV_PATH` | `data/stocks.csv` | Файл обмена |
| `CONCURRENCY` | `20` | Параллельные HTTP-запросы |
| `BATCH_SIZE` | `1000` | Размер батча (макс. 1000) |
| `REQUEST_INTERVAL_MS` | `250` | Мин. пауза между HTTP-запросами |
| `STALE_FILE_HOURS` | `1` | Если файл старше — всем остаток `1` |
| `WAREHOUSE_ID` | авто | Иначе первый FBS-склад из API |

## Что сделано

- Чтение CSV `баркод;остаток` раз в минуту
- Маппинг barcode → `chrtId` через `/content/v2/get/cards/list`
- Обновление остатков `PUT /api/v3/stocks/{warehouseId}` батчами, concurrency 20
- Очередь HTTP + `REQUEST_INTERVAL_MS` и retry на 429 (учебный контур легко банит burst)
- Fallback на поле `sku`, если учебный API отвергает `chrtId` (HTTP 400)
- Файл отсутствует / старше часа → всем известным товарам `amount = 1`
- Ошибка любого батча → полный retry всего набора с backoff
- HTTP-лог запрос/ответ с маскированием `Authorization` → `logs/http-YYYY-MM-DD.log`
- Страница статуса `/`, JSON `/api/status`, health `/health`
- Режим `start:once` для сдачи

## Допущения

- Невалидные строки CSV (`н/д`, отрицательные, пустые) получают `amount = 0` и попадают в отчёт на статусе.
- «Мгновенно, секунда в секунду» реализовано как опрос раз в 60с + немедленный полный sync; file-watch не используем, чтобы поведение было предсказуемым для проверки.
- Токен в логах не пишется открытым текстом (маска `***`).
- Карточки, склады и заказы сервис не создаёт и не меняет — только остатки.

## Структура

```
src/
  index.ts                 # точка входа
  config/                  # env и пути
  domain/                  # типы и маппинг barcode → chrtId
  services/                # sync-воркер и состояние прохода
  infra/
    csv/                   # парсер выгрузки
    wb/                    # HTTP-клиент WB API
    logger.ts              # консоль + HTTP-лог
  web/                     # Express: статус, health, JSON API
data/stocks.csv
docs/
  ЗАДАНИЕ.md      # исходное задание
  tz.md           # ТЗ
  MAP.md          # карта проекта
  MAIN_PROMPT.md  # промпт для продолжения работы с ИИ
```

## Сдача

1. Положить выданный файл прогона в `data/stocks.csv` (или путь из `STOCKS_CSV_PATH`).
2. `npm run start:once`
3. Упаковать проект в zip **с папкой `.git`**, до 20 МБ (без `node_modules`).
