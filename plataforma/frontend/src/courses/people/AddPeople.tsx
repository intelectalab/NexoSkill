import { useState } from 'react';

import { asApiError } from '../../http';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { More } from '../../ui/More';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { TextArea } from '../../ui/TextArea';
import { useSubmit } from '../../ui/useSubmit';
import { type AddResult, courses, type CourseRole, type InParts } from '../api';
import { PersonPicker } from '../PersonPicker';
import { texts } from '../texts';
import { useByHand, usePaying } from './ByHand';
import { type Period, PeriodFields } from './DatesDialog';
import { peopleTexts as t } from './texts';

type Role = CourseRole | 'STUDENT';

/** Con qué papel entra y quién es. La ventana queda abierta para agregar a varios seguidos. */
export function AddPeople({
  courseId,
  staff,
  students,
  inside,
  inParts,
  onAdded,
  onClose,
}: {
  courseId: string;
  /** Puede elegir a quienes dictan. */
  staff: boolean;
  students: boolean;
  inside: string[];
  /** Se paga por partes: en cuotas se avisa que entra sin pagar; por módulos se elige cómo paga. */
  inParts?: InParts | undefined;
  onAdded: (result: AddResult) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const roles = (['STUDENT', 'TEACHER', 'ASSISTANT', 'TUTOR'] as const).filter((r) =>
    r === 'STUDENT' ? students : staff,
  );
  const [role, setRole] = useState<Role>(roles[0] ?? 'STUDENT');
  const [period, setPeriod] = useState<Period>({ starts_on: '', ends_on: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<string[]>([]);
  const [list, setList] = useState('');
  const dates = { starts_on: period.starts_on || null, ends_on: period.ends_on || null };
  // Por módulos se elige aquí mismo; en cuotas, se avisa
  const [ask, asking] = useByHand(inParts === 'MODULES' ? null : inParts, courseId);
  const [paying, payFields, receipt] = usePaying(inParts, courseId);
  const paste = useSubmit(async () => {
    setErrors({});
    onAdded(await courses.enroll(courseId, { list, ...dates, ...paying }));
    onClose();
  });
  const wrong = { ...errors, ...paste.fields };
  const problem =
    wrong.problem ??
    wrong.seats ??
    wrong.order ??
    wrong.method ??
    wrong.paid ??
    wrong.receipt ??
    paste.message;
  return (
    <Dialog title={t.add} onClose={onClose}>
      <div className="grid gap-5">
        {roles.length > 1 && (
          // Con qué papel y desde cuándo no se pierden: se usan al agregar a cada persona
          <div data-saved className="grid gap-1">
            <Select
              label={t.role}
              options={Object.fromEntries(roles.map((r) => [r, say(t.roles[r])]))}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            />
            <p className="text-muted">{say(t.rolesAre[role])}</p>
          </div>
        )}
        {role === 'STUDENT' && payFields}
        {problem && <Notice>{problem}</Notice>}
        <PersonPicker
          key={role === 'STUDENT' ? 'STUDENT' : 'TEACHER'}
          role={role === 'STUDENT' ? 'STUDENT' : 'TEACHER'}
          label={role === 'STUDENT' ? say(texts.people.search) : t.findStaff}
          exclude={[...inside, ...added]}
          action={t.addOne}
          onPick={(p) => {
            setErrors({});
            if (receipt.sending) {
              setErrors({ problem: t.paying.receiptWait });
              return;
            }
            const add = () =>
              (role === 'STUDENT'
                ? courses.enroll(courseId, { student_ids: [p.id], ...dates, ...paying })
                : courses
                    .setStaff(courseId, p.id, role)
                    .then((): AddResult => ({ added: 0, unknown: [] }))
              ).then(
                (result) => {
                  setAdded((now) => [...now, p.id]);
                  receipt.clear();
                  onAdded(result);
                },
                (e: unknown) => {
                  const { fields, message } = asApiError(e);
                  setErrors(Object.keys(fields).length > 0 ? fields : { problem: message });
                },
              );
            if (role === 'STUDENT') ask(() => void add(), p);
            else void add();
          }}
        />
        <p role="status" className={added.length > 0 ? 'text-ok font-semibold' : 'sr-only'}>
          {added.length > 0 && t.count(added.length)}
        </p>
        {role === 'STUDENT' && (
          <More wrong={Boolean(wrong.starts_on ?? wrong.ends_on ?? wrong.list)}>
            <div data-saved className="grid gap-5">
              <PeriodFields value={period} onChange={setPeriod} errors={wrong} />
            </div>
            <TextArea
              label={texts.people.paste}
              rows={4}
              value={list}
              onChange={(e) => setList(e.target.value)}
              error={wrong.list}
            />
            <Button
              look="plain"
              className="justify-self-start"
              disabled={paste.busy || receipt.sending || list.trim() === ''}
              onClick={() => ask(paste.run)}
            >
              {texts.people.addList}
            </Button>
          </More>
        )}
        <Button className="justify-self-start" onClick={onClose}>
          {t.close}
        </Button>
      </div>
      {asking}
    </Dialog>
  );
}
