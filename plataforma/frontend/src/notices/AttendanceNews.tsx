import { useState } from 'react';

import { asApiError } from '../http';
import { useFeature } from '../template';
import { Check } from '../ui/Check';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { attendanceNews, type AttendanceNews as News } from './mailsApi';
import { texts } from './mailsTexts';

const t = texts.attendance;

/** Qué se le avisa a la familia cuando el alumno llega o falta. Nace apagado. */
export function AttendanceNews() {
  return useFeature('families') ? <Section /> : null;
}

function Section() {
  const [news, error, setNews] = useLoad((signal) => attendanceNews.get(signal), 'attendance-news');
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (next: News, before: News) => {
    setNews(next);
    setSaid(null);
    setProblem(null);
    try {
      setNews(await attendanceNews.save(next));
      setSaid(t.saved);
    } catch (e) {
      setNews(before);
      setProblem(asApiError(e).message);
    }
  };
  return (
    <section className="border-line grid gap-4 border-t pt-6">
      <div className="grid gap-1">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p className="text-muted">{t.detail}</p>
      </div>
      <Loaded value={news} error={error}>
        {(value) => (
          <div className="grid gap-3">
            <Check
              checked={value.arrival}
              hint={t.arrivalHint}
              onChange={(e) => void save({ ...value, arrival: e.target.checked }, value)}
            >
              {t.arrival}
            </Check>
            <Check
              checked={value.absence}
              hint={t.absenceHint}
              onChange={(e) => void save({ ...value, absence: e.target.checked }, value)}
            >
              {t.absence}
            </Check>
          </div>
        )}
      </Loaded>
      {problem && <Notice>{problem}</Notice>}
      <p role="status" className={said ? 'text-ok font-semibold' : 'sr-only'}>
        {said}
      </p>
    </section>
  );
}
