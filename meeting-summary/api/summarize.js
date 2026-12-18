// Серверная часть: принимает текст встречи, обращается к языковой модели, возвращает { summary, tasks }.
// Работает с любым OpenAI-совместимым API (по умолчанию DeepSeek).
// Ключ живёт только здесь, в переменных окружения, и никогда не попадает в браузер.

const BASE_URL = (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '');
const MODEL = process.env.LLM_MODEL || 'deepseek-chat';
const MAX_CHARS = 30000;
const demoSummarize = require('./demo');

const SYSTEM = `Ты помощник, который превращает расшифровку рабочей встречи в краткий протокол.
Отвечай на языке расшифровки. Опирайся только на текст: ничего не додумывай.

Резюме: 2–5 предложений о том, что обсуждали и о чём договорились.

Задачи: только то, что участники явно поручили или взяли на себя.
- assignee: имя исполнителя, только если его назвали. Иначе null.
- due: срок выполнения именно этой задачи, только если его назвали. Иначе null.
- Не переноси на задачу дату, которая относится к другому событию. Пример: «выпускаем в пятницу, Аня сделает макет» — пятница это дата релиза (её место в резюме), а у задачи Ани срока нет, due = null.
- Если задач не обсуждали, верни пустой массив tasks.

Верни только JSON без пояснений и без markdown, строго такого вида:
{"summary": "...", "tasks": [{"title": "что сделать, без имени исполнителя", "assignee": "имя или null", "due": "срок или null"}]}

Пример. Вход: «Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму.»
Выход: {"summary":"Команда договорилась выпустить первую версию в пятницу.","tasks":[{"title":"Подготовить макет","assignee":"Аня","due":null},{"title":"Проверить форму","assignee":"Борис","due":null}]}`;

function fail(res, status, error) {
  return res.status(status).json({ error });
}

// Модель иногда оборачивает JSON в ```-блок: достаём сам объект.
function parseJson(raw) {
  const s = String(raw || '');
  return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'Метод не поддерживается.');

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return fail(res, 400, 'Вставьте текст встречи.');
  if (text.length > MAX_CHARS)
    return fail(res, 413, `Текст слишком длинный: максимум ${MAX_CHARS} символов.`);
  // Ключа нет: работаем в демо-режиме (простые правила вместо модели), чтобы приложение можно было запустить.
  if (!process.env.LLM_API_KEY) return res.status(200).json(demoSummarize(text));

  try {
    const upstream = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        max_tokens: 2000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `Расшифровка встречи:\n\n${text}` },
        ],
      }),
      signal: AbortSignal.timeout(55000),
    });

    if (!upstream.ok) {
      console.error('LLM error', upstream.status, await upstream.text());
      const msg = upstream.status === 429
        ? 'Сервис сейчас перегружен. Повторите через минуту.'
        : upstream.status === 401 || upstream.status === 402
          ? 'Проблема с доступом к языковой модели (ключ или баланс). Сообщите администратору.'
          : 'Не удалось получить ответ от языковой модели. Попробуйте ещё раз.';
      return fail(res, 502, msg);
    }

    const data = await upstream.json();
    const out = parseJson(data.choices?.[0]?.message?.content);
    if (typeof out.summary !== 'string' || !Array.isArray(out.tasks))
      throw new Error('Unexpected model output');

    const clean = (v) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim() : null);
    const tasks = out.tasks
      .filter((t) => t && typeof t.title === 'string' && t.title.trim())
      .map((t) => ({ title: t.title.trim(), assignee: clean(t.assignee), due: clean(t.due) }));

    return res.status(200).json({ summary: out.summary.trim(), tasks });
  } catch (err) {
    console.error(err);
    const timeout = err.name === 'TimeoutError';
    return fail(res, timeout ? 504 : 500,
      timeout ? 'Обработка заняла слишком много времени. Попробуйте ещё раз.'
              : 'Не удалось обработать ответ модели. Попробуйте ещё раз.');
  }
};
