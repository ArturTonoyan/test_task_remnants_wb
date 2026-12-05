/** Человекочитаемые ошибки для UI (русский). */

export function csvReasonRu(reason: string): string {
  if (reason === "empty barcode") return "пустой баркод";
  if (reason.startsWith("invalid amount:")) {
    const raw = reason.slice("invalid amount:".length).trim();
    return `некорректный остаток: ${raw}`;
  }
  if (reason.startsWith("amount out of range:")) {
    const raw = reason.slice("amount out of range:".length).trim();
    return `остаток вне диапазона: ${raw}`;
  }
  return reason;
}

export function httpStatusRu(status: number): string {
  switch (status) {
    case 400:
      return "неверный запрос";
    case 401:
      return "нет авторизации (токен)";
    case 403:
      return "доступ запрещён";
    case 404:
      return "не найдено";
    case 409:
      return "конфликт обновления";
    case 429:
      return "слишком много запросов (лимит)";
    case 500:
    case 502:
    case 503:
      return "ошибка сервера WB";
    default:
      return `код ${status}`;
  }
}

export function formatBatchErrorRu(
  index: number,
  total: number,
  status: number,
  data: unknown,
): string {
  const detail = extractWbDetail(data);
  return `Пакет ${index}/${total}: ${httpStatusRu(status)}${detail ? ` — ${detail}` : ""}`;
}

function extractWbDetail(data: unknown): string | null {
  if (!data) return null;
  if (typeof data === "string") return data.slice(0, 160);
  if (typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const parts = [obj.title, obj.detail, obj.message, obj.code]
      .filter((v) => typeof v === "string" && v.trim())
      .map((v) => String(v));
    if (parts.length) return parts.join(". ").slice(0, 160);
    try {
      return JSON.stringify(data).slice(0, 160);
    } catch {
      return null;
    }
  }
  return String(data).slice(0, 160);
}

export function translateThrownErrorRu(message: string): string {
  if (message.includes("No seller warehouses found")) {
    return "У продавца нет складов в WB";
  }
  if (message.includes("GET warehouses failed")) {
    return `Не удалось получить склады WB (${message})`;
  }
  if (message.includes("cards/list failed")) {
    return `Не удалось загрузить карточки товаров (${message})`;
  }
  if (message.includes("No stock items to send") || message.includes("нечего отправлять")) {
    return "После нормализации нечего отправлять в WB";
  }
  if (message.includes("no known barcode list")) {
    return "Нет списка баркодов и карты Content API, чтобы выставить остаток 1";
  }
  if (message.includes("Unexpected warehouses response")) {
    return "Неожиданный ответ списка складов WB";
  }
  return message;
}
