import { list } from '../i18n-helpers';

import type EN from './en';

type Shape = typeof EN;

const uk: Shape = {
  title: 'Вивчайте квантові обчислення',
  lead: 'Десять коротких дослідів на схемі — від одного кубіта до телепортації й пошуку. Фізика не потрібна; поступ лишається в цьому браузері.',
  path: 'Досліди',
  progress: (done, total) => `Виконано ${done} з ${total}`,
  start: (title) => `Почати: ${title}`,
  resume: (title) => `Продовжити: ${title}`,
  allDone: 'Усі досліди виконано. Кожен можна пройти знову.',
  done: 'Виконано',
  next: 'Далі',
  locked: 'Закрито',
  opensAfter: (titles) => `Відкриється після: ${list(titles, 'або')}`,
  back: 'Усі досліди',
  step: (n, total) => `${n} з ${total}`,
  goal: 'Мета.',
  uses: (gates) => `Гейти: ${gates.join(', ')}`,
  match: 'Збіг із метою',
  hint: 'Підказка',
  moreHint: 'Ще підказка',
  showHow: 'Показати як',
  reset: 'Скинути',
  notHere: (gate, gates) => `${gate} не входить у цей дослід. Використайте ${list(gates, 'або')}.`,
  fixedQubits: 'У цьому досліді кількість кубітів задана.',
  reached: 'Мету досягнуто',
  goNext: (title) => `Далі: ${title}`,
  toPath: 'До всіх дослідів',
  openInBuild: 'Відкрити цю схему в конструкторі',
  lockedLead: 'Спершу виконайте один із цих:',
  leaked: (pct) => `${pct} запусків дали 01 або 10, яких ідеальна пара ніколи не дає: це помилки чипа.`,
};

export default uk;
