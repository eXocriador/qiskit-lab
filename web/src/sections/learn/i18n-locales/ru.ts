import { list } from '../i18n-helpers';

import type EN from './en';

type Shape = typeof EN;

const ru: Shape = {
  title: 'Изучайте квантовые вычисления',
  lead: 'Десять коротких опытов на схеме — от одного кубита до телепортации и поиска. Физика не нужна; прогресс остаётся в этом браузере.',
  path: 'Опыты',
  progress: (done, total) => `Выполнено ${done} из ${total}`,
  start: (title) => `Начать: ${title}`,
  resume: (title) => `Продолжить: ${title}`,
  allDone: 'Все опыты выполнены. Каждый можно пройти снова.',
  done: 'Выполнено',
  next: 'Далее',
  locked: 'Закрыто',
  opensAfter: (titles) => `Откроется после: ${list(titles, 'или')}`,
  back: 'Все опыты',
  step: (n, total) => `${n} из ${total}`,
  goal: 'Цель.',
  uses: (gates) => `Гейты: ${gates.join(', ')}`,
  match: 'Совпадение с целью',
  hint: 'Подсказка',
  moreHint: 'Ещё подсказка',
  showHow: 'Показать как',
  reset: 'Сбросить',
  notHere: (gate, gates) => `${gate} не входит в этот опыт. Используйте ${list(gates, 'или')}.`,
  fixedQubits: 'В этом опыте число кубитов задано.',
  reached: 'Цель достигнута',
  goNext: (title) => `Далее: ${title}`,
  toPath: 'Ко всем опытам',
  openInBuild: 'Открыть эту схему в конструкторе',
  lockedLead: 'Сначала выполните один из этих:',
  leaked: (pct) => `${pct} запусков дали 01 или 10, которых идеальная пара никогда не даёт: это ошибки чипа.`,
};

export default ru;
