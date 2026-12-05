# ТЗ: сервис синхронизации остатков WB (FBS)

## 1. Цель

Сервис автоматически читает выгрузку остатков склада (`stocks.csv`) и обновляет остатки товаров на Wildberries (учебный контур), чтобы менеджер не выставлял остатки вручную.

## 2. Стек

- Node.js + TypeScript
- Express — HTTP-страница статуса
- Встроенный `fetch` — запросы к WB API
- Один процесс: фоновый sync-воркер + веб-сервер
- Конфиг через `.env`

## 3. Конфигурация (env)

| Переменная | Обязательно | По умолчанию | Описание |
|---|---|---|---|
| `WB_TOKEN` | да | — | JWT токен продавца |
| `WB_CONTENT_API` | нет | `https://content-api.essentq.ru` | База Content API |
| `WB_MARKETPLACE_API` | нет | `https://marketplace-api.essentq.ru` | База Marketplace API |
| `WB_COMMON_API` | нет | `https://common-api.essentq.ru` | База Common API |
| `STOCKS_CSV_PATH` | нет | `data/stocks.csv` | Путь к файлу обмена |
| `SYNC_INTERVAL_MS` | нет | `60000` | Интервал опроса файла |
| `CONCURRENCY` | нет | `20` | Параллельных HTTP-запросов |
| `BATCH_SIZE` | нет | `1000` | Размер батча остатков (≤1000) |
| `REQUEST_INTERVAL_MS` | нет | `250` | Мин. интервал между HTTP-запросами |
| `WAREHOUSE_ID` | нет | авто | ID склада; иначе первый FBS из API |
| `STALE_FILE_HOURS` | нет | `1` | Порог «устаревшего» файла |
| `MAX_RETRIES` | нет | `10` | Макс. полных retry файла за проход |
| `PORT` | нет | `3000` | Порт статус-страницы |
| `ONCE` | нет | `false` | Один проход и выход (`true` / `1`) |

## 4. Входной файл

Формат CSV (разделитель `;`):

```
баркод;остаток
2000144244467;42
```

Правила разбора:

- Пустые строки пропускаются.
- Остаток должен быть целым числом ≥ 0.
- Невалидные значения (`н/д`, пусто, отрицательные, нечисло) → `amount = 0`, строка попадает в отчёт `invalidRows` на статусе.
- Дубликаты баркода: побеждает последнее значение в файле.

## 5. Поток данных одного прохода

1. Определить режим файла:
   - **missing** — файла нет;
   - **stale** — `mtime` старше `STALE_FILE_HOURS`;
   - **normal** — файл свежий.
2. Собрать payload остатков:
   - `normal` — из CSV;
   - `missing` / `stale` — всем известным товарам `amount = 1` (список из кэша последнего успешного CSV или из карты barcode→chrtId Content API).
3. Получить `warehouseId` (env или `GET /api/v3/warehouses`, предпочтительно `deliveryType = 1` FBS).
4. Построить карту barcode → `chrtId` через Content API (`POST /content/v2/get/cards/list` с пагинацией).
5. Смапить позиции; баркоды без `chrtId` — в failed на статусе, в WB не слать.
6. Нарезать на батчи размера `BATCH_SIZE`.
7. Отправить `PUT /api/v3/stocks/{warehouseId}` с concurrency `CONCURRENCY`.
8. Если любой батч завершился ошибкой — повторить **весь** набор батчей с экспоненциальным backoff, до успеха или `MAX_RETRIES`.
9. Обновить состояние прохода для статус-страницы и записать HTTP-лог.

### Payload к WB

Предпочтительно (актуальный API):

```json
{ "stocks": [{ "chrtId": 12345678, "amount": 42 }] }
```

Fallback: если учебный контур отвечает 400 на `chrtId`, повторить тот же батч с полем `sku` (баркод) вместо `chrtId`.

## 6. Параллелизм и retry

- Параллельность — на уровне HTTP-батчей, не «по одному SKU = один поток».
- Пул concurrency=20; фактический темп ограничивает `REQUEST_INTERVAL_MS` (глобальный слот), чтобы не ловить 429 на учебном контуре.
- `BATCH_SIZE=1000` при ~3000 товарах даёт ~3 PUT-запроса.
- На HTTP 429 — локальный retry батча с backoff / Retry-After, затем полный retry файла.
- Ошибка любого батча → полный retry всего файла (требование задания).
- Между полными retry — backoff до 60с; после серии 429 — доп. пауза 30с.
- В режиме `ONCE` после исчерпания retry процесс завершается с ненулевым кодом, если проход неуспешен.

## 7. API-методы (учебный контур)

- `GET {WB_MARKETPLACE_API}/api/v3/warehouses`
- `POST {WB_CONTENT_API}/content/v2/get/cards/list`
- `PUT {WB_MARKETPLACE_API}/api/v3/stocks/{warehouseId}`
- При необходимости проверки: `POST {WB_MARKETPLACE_API}/api/v3/stocks/{warehouseId}` с `chrtIds`

Заголовок: `Authorization: {WB_TOKEN}` (как в документации WB).

Ограничения: менять только остатки. Карточки, склады и заказы не создавать и не менять.

## 8. Логирование

На каждый HTTP-запрос в `logs/http-YYYY-MM-DD.log` и в консоль:

- timestamp, method, URL
- request headers (значение `Authorization` маскируется: `***`)
- request body
- response status
- response headers
- response body целиком

## 9. Статус-страница

- `GET /` — HTML: время последнего прохода, режим (normal/stale/missing), сколько обновлено, список не прошедших / несмапленных, число retry, путь к логу.
- `GET /health` — `{ "ok": true }`.
- `GET /api/status` — то же состояние в JSON.

## 10. Режимы запуска

```bash
npm start          # цикл раз в SYNC_INTERVAL_MS + статус-страница
npm run start:once # один проход sync и выход (для бота «Проверка»)
```

## 11. Критерии готовности

- Сервис стартует одной командой после `npm install` и заполнения `.env`.
- Раз в минуту читает CSV и обновляет остатки на WB.
- Параллельная отправка батчами с concurrency 20.
- Stale/missing → всем 1.
- Ошибка WB → полный retry файла.
- Есть подробный HTTP-лог и страница статуса.
- README описывает запуск, сделанное и допущения.

## 12. Структура кода

```
src/
  index.ts              # вход
  config/               # env и пути
  domain/               # types, mapper barcode→chrtId
  services/             # sync-воркер, состояние прохода
  infra/
    csv/                # парсер выгрузки
    wb/                 # клиент WB API
    logger.ts
  web/                  # Express: статус / health / JSON
data/stocks.csv
docs/
```
