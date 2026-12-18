// Демо-режим без языковой модели: простые правила, чтобы приложение запускалось без ключа.
// Это НЕ замена модели: находит только фразы вида «Имя глагол-в-будущем-времени ...».

const FUTURE = /^([А-ЯЁ][а-яё]+)\s+([а-яё]+(?:ит|ет|ёт|ут|ют|ат|ят))\s+(.+)$/;

function toInfinitive(v) {
  return v.replace(/ает$/, 'ать').replace(/яет$/, 'ять').replace(/ит$/, 'ить');
}

module.exports = function demoSummarize(text) {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const tasks = [];
  for (const sentence of sentences) {
    for (const part of sentence.replace(/[.!?]+$/, '').split(/,\s*|\s+и\s+(?=[А-ЯЁ])/)) {
      const m = part.trim().match(FUTURE);
      if (!m) continue;
      const title = `${toInfinitive(m[2])} ${m[3]}`;
      tasks.push({ title: title[0].toUpperCase() + title.slice(1), assignee: m[1], due: null });
    }
  }
  const summary = sentences.slice(0, 3).join(' ');
  return { summary: summary.length > 400 ? summary.slice(0, 400) + '…' : summary, tasks, demo: true };
};
