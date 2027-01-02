import React from 'react';
import { Progress } from '../ui/common.jsx';
import { t, tn } from '../i18n.js';

const LESSONS = 14;
const STUDENTS = [['Lina', 12, 'Done'], ['Omar', 9, 'Done'], ['Yousef', 11, 'Done late'], ['Sara', 4, 'Late']];

/** What a coach sees in the Studio's class page, with an example class. Only things that page really shows. */
export default function ClassView() {
  return (
    <figure className="tc-class">
      <div className="tc-class-card">
        <header>
          <b>{t('Sunday group')}</b>
          <span>{t('Homework: how to break a pin')}</span>
        </header>
        <table>
          <thead><tr><th scope="col">{t('Student')}</th><th scope="col">{t('Lessons done')}</th><th scope="col">{t('Homework')}</th></tr></thead>
          <tbody>{STUDENTS.map(([name, done, state]) => (
            <tr key={name}>
              <th scope="row">{t(name)}</th>
              <td><span className="tc-class-done"><Progress small value={done / LESSONS * 100} label={t('Lessons done')} /><span>{t('{done} of {total}', { done, total: LESSONS })}</span></span></td>
              <td className={state === 'Late' ? 'is-late' : ''}>{t(state)}</td>
            </tr>
          ))}</tbody>
        </table>
        <div className="tc-class-stuck">
          <span>{t('Where your students get stuck')}</span>
          <b>{t('Which move frees the knight?')}</b>
          <span>{tn(3, 'one student', '{n} students')}{t(', ')}{tn(5, 'one wrong answer', '{n} wrong answers')}</span>
        </div>
      </div>
      <figcaption>{t('An example class')}</figcaption>
    </figure>
  );
}
