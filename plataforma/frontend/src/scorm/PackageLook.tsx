import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { scorm, type ScormSettings } from './api';
import { Cover } from './PackageItem';
import { texts } from './texts';
import { Viewer } from './Viewer';

/** El paquete abierto por quien arma el curso. Nada de lo que haga se guarda. */
export function OpenPackage({
  courseId,
  packageId,
  title,
  onLeave,
}: {
  courseId: string;
  packageId: string;
  title: string;
  /** Sin esto, está dentro de otra ventana. */
  onLeave?: () => void;
}) {
  const [launch, error] = useLoad(() => scorm.look(courseId, packageId), packageId);
  if (launch === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  return (
    <Viewer
      title={title}
      launch={launch}
      save={null}
      still={onLeave === undefined}
      onLeave={() => onLeave?.()}
    />
  );
}

/** La portada, como la verá el alumno, y debajo el paquete. */
export function PackageLook({
  courseId,
  value,
  title,
}: {
  courseId: string;
  value: ScormSettings;
  title: string;
}) {
  const max = Number(value.attempts) || null;
  return (
    <div className="grid gap-5">
      <div inert>
        <Cover
          cover={{
            text: value.text,
            attempts_max: max,
            attempts_left: max,
            policy: value.policy,
            closed: false,
            state: 'NEW',
            attempts: [],
            percent: null,
          }}
          onOpen={() => Promise.resolve()}
        />
      </div>
      {value.package_id !== null && value.package?.status === 'READY' ? (
        <OpenPackage courseId={courseId} packageId={value.package_id} title={title} />
      ) : (
        <p className="text-muted">{texts.form.wait}</p>
      )}
    </div>
  );
}
