import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { CertificatePage, codeIn } from '../certificates/CertificatePage';
import { asApiError } from '../http';
import { type Faces, kids, type Remembered } from '../kids/api';
import { FacesPage, GardenDoor, RememberedPage } from '../kids/FacesPage';
import { KidsHome } from '../kids/KidsHome';
import { texts as kidsTexts } from '../kids/texts';
import { setCountry } from '../countries';
import { setLimits } from '../limits';
import { setCurrency } from '../money';
import { moodle } from '../moodle/api';
import { ChooseForMoodle } from '../moodle/ChooseForMoodle';
import { landingUrl } from '../place';
import { currentPath, hrefOf, navigate, usePath } from '../router';
import { fileToInstitution } from '../support/api';
import { CompanyDoorPage } from '../sales/CompanyDoor';
import { forgetBuy, keepBuy, pendingBuy } from '../sales/pendingBuy';
import { DOOR_PATH, WEB_PATH } from '../sales/texts';
import { Popups } from '../notices/popups/Popups';
import { Visit } from '../web/Visit';
import { BookPage } from '../support/Book';
import { BOOK_PATH, texts as supportTexts } from '../support/texts';
import { guest as guestDoor } from '../teachers/api';
import { GuestDoor } from '../teachers/GuestDoor';
import { PresentationPage } from '../teachers/PresentationPage';
import { texts as teacherTexts } from '../teachers/texts';
import { applyBrand, applyNeutral } from '../theme/brand';
import { applyAges, applyLevel } from '../theme/level';
import { applyTab } from '../theme/tab';
import { childLook, drawnAs } from '../theme/look';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import type { PhoneSetup } from '../ui/SecondStep';
import { allSites, type Site, SitesContext } from '../ui/text/sites';
import {
  api,
  type Institution,
  type Me,
  type NeedsCode,
  type OutsideDoor,
  type Welcome,
} from './api';
import { ChooseWithKey, ChooseWithLink } from './ChoosePassword';
import { Forgot } from './Forgot';
import { Home } from './Home';
import { PhoneCode } from './PhoneCode';
import { Setup } from './Setup';
import { SignIn } from './SignIn';
import { SignUp } from './SignUp';
import { texts } from './texts';

type State =
  | { kind: 'loading' | 'missing' | 'suspended' | 'error' }
  | { kind: 'ready'; institution: Institution };

type View =
  | { kind: 'forgot' | 'sign-up' }
  /** La entrada del jardín en un equipo sin autorizar. */
  | { kind: 'garden' }
  | { kind: 'sign-in'; problem?: string }
  | { kind: 'link'; link: string }
  /** El enlace que repartió un docente. */
  | { kind: 'guest'; link: string; me: Me | null }
  | { kind: 'key'; welcome: Welcome }
  | { kind: 'code'; setup: PhoneSetup | null }
  /** Un equipo del aula: los dibujos de los niños, o su código ya vencido. */
  | { kind: 'faces'; faces: Faces }
  /** Un equipo de la casa que ya conoce a su niño. */
  | { kind: 'remembered'; child: Remembered }
  | { kind: 'expired'; message: string; title?: string }
  | { kind: 'home'; me: Me };

const problems: Record<string, State> = {
  INSTITUTION_NOT_FOUND: { kind: 'missing' },
  INSTITUTION_SUSPENDED: { kind: 'suspended' },
  // Quien estudia no tiene por qué saber que es por un pago
  INSTITUTION_ENDED: { kind: 'suspended' },
};

/** Los correos apuntan a /activar#… y /restablecer#… */
function linkFromAddress(): string | null {
  const isAccess = currentPath() === '/activar' || currentPath() === '/restablecer';
  return isAccess && location.hash.length > 1 ? location.hash.slice(1) : null;
}

type Answer = [door: OutsideDoor, code: string, state: string];

/** Lo que trae quien vuelve de Google o de Microsoft. Se borra de la dirección apenas se lee: el código es suyo y de un solo uso. */
function outsideAnswer(): Answer | null {
  const [, door, code, state] = /^#(google|microsoft)=([^&]*)&?(.*)$/.exec(location.hash) ?? [];
  if (!door) return null;
  history.replaceState(null, '', hrefOf('/'));
  // Vacío: eligió no continuar
  return code && state
    ? [door as OutsideDoor, decodeURIComponent(code), decodeURIComponent(state)]
    : null;
}

/** Entra con lo que contestaron; si no se puede, dice por qué. */
async function fromOutside(answer: Answer): Promise<View> {
  try {
    const next = await api.enterFromOutside(...answer);
    return 'second_step' in next ? { kind: 'code', setup: next.setup } : { kind: 'home', me: next };
  } catch (e) {
    return { kind: 'sign-in', problem: asApiError(e).message };
  }
}

/** Lo que va tras el «#» en una de las direcciones que se abren con un enlace. */
const secretAt = (path: string) =>
  currentPath() === path && location.hash.length > 1 ? location.hash.slice(1) : null;

/** Quien acaba de registrarse entra sin escribir otra vez su contraseña. Un docente llega a traer sus preguntas. */
async function withEntry(link: string, personal: boolean): Promise<View> {
  history.replaceState(personal ? { open: 'import' } : null, '', hrefOf(personal ? '/banco' : '/'));
  try {
    const next = await api.enterWithLink(link);
    return 'second_step' in next ? { kind: 'code', setup: next.setup } : { kind: 'home', me: next };
  } catch (e) {
    return { kind: 'sign-in', problem: asApiError(e).message };
  }
}

/** Alguien de NexoSkill entra a mirar, con el permiso que le dieron. */
async function withVisit(link: string): Promise<View> {
  history.replaceState(null, '', hrefOf('/'));
  try {
    return { kind: 'home', me: await api.enterVisit(link) };
  } catch (e) {
    return { kind: 'sign-in', problem: asApiError(e).message };
  }
}

/** Un alumno llega desde su curso de Moodle, directo a su actividad. */
async function withMoodle(code: string): Promise<View> {
  history.replaceState(null, '', hrefOf('/'));
  try {
    const { path } = await moodle.enter(code);
    const me = await api.me();
    if (me) history.replaceState(null, '', hrefOf(path));
    return me ? { kind: 'home', me } : { kind: 'sign-in' };
  } catch (e) {
    return { kind: 'sign-in', problem: asApiError(e).message };
  }
}

/** Un invitado que vuelve en el mismo equipo sigue donde estaba, sin buscar su enlace. */
const knownGuest = () =>
  guestDoor.back().then(
    () => api.me(),
    () => null,
  );

/** Los dibujos, si este equipo está autorizado. /aula#… lo autoriza. Cualquier otro sigue en el ingreso de siempre. */
async function classroom(): Promise<View | null> {
  const code = currentPath() === '/aula' ? location.hash.slice(1) : '';
  // La tarjeta de un niño, leída con la cámara de la tablet del aula
  if (code.startsWith('tarjeta-')) {
    try {
      return { kind: 'home', me: await kids.withCard(code.slice('tarjeta-'.length)) };
    } catch (e) {
      return { kind: 'expired', message: asApiError(e).message, title: kidsTexts.expired.card };
    }
  }
  try {
    const faces = await (code ? kids.authorize(code) : kids.faces());
    return faces && { kind: 'faces', faces };
  } catch (e) {
    return code ? { kind: 'expired', message: asApiError(e).message } : null;
  }
}

/** El enlace que la maestra mandó a la casa: se abre una vez y el equipo recuerda al niño. */
async function rememberHere(link: string): Promise<View> {
  history.replaceState(null, '', hrefOf('/'));
  try {
    return { kind: 'remembered', child: await kids.remember(link) };
  } catch (e) {
    return { kind: 'expired', message: asApiError(e).message, title: kidsTexts.expired.home };
  }
}

/** La entrada de los niños en este equipo: el aula que abrió su maestra o, si no, su casa. */
async function kidsDoor(institution: Institution): Promise<View | null> {
  const room = await classroom();
  if (room || !institution.kid_doors?.includes('REMEMBERED')) return room;
  const child = await kids.remembered().catch(() => null);
  return child && { kind: 'remembered', child };
}

export function InstitutionPage() {
  const [sites, setSites] = useState(allSites);
  return (
    <SitesContext value={sites}>
      <Pages onSites={setSites} />
    </SitesContext>
  );
}

function Pages({ onSites }: { onSites: (sites: Site[]) => void }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [view, setView] = useState<View>({ kind: 'sign-in' });
  const [attempt, setAttempt] = useState(0);
  const path = usePath();
  const [outsider] = useState(outsideAnswer);
  const [entry] = useState(() => secretAt('/entrar'));
  const [visit] = useState(() => secretAt('/ver-aula'));
  const [shown] = useState(() => secretAt('/presentacion'));
  const [home] = useState(() => secretAt('/hola'));
  const [company] = useState(() => secretAt('/empresa'));
  const [fromMoodle] = useState(() => secretAt('/moodle'));
  const [picking, setPicking] = useState(() => secretAt('/elegir-para-moodle'));
  const answered = useRef<Promise<View> | null>(null);
  const code = codeIn(path);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const link = linkFromAddress();
      const invited = secretAt('/invitado');
      const [institution, found] = await Promise.all([
        api.institution(controller.signal),
        link === null && home === null && currentPath() !== '/aula' ? api.me() : null,
      ]);
      const known =
        institution.personal &&
        !found &&
        !entry &&
        !visit &&
        !fromMoodle &&
        !invited &&
        link === null;
      const me = entry || visit || fromMoodle ? null : known ? await knownGuest() : found;
      // Una sola vez aunque la pantalla se monte dos: el código ya no serviría
      const entered = entry
        ? await (answered.current ??= withEntry(entry, institution.personal === true))
        : visit
          ? await (answered.current ??= withVisit(visit))
          : fromMoodle
            ? await (answered.current ??= withMoodle(fromMoodle))
            : home !== null
              ? await (answered.current ??= rememberHere(home))
              : outsider && !me
                ? await (answered.current ??= fromOutside(outsider))
                : null;
      const room =
        link === null && !me && !entered && !institution.personal
          ? await kidsDoor(institution)
          : null;
      if (controller.signal.aborted) return;
      if (link !== null) setView({ kind: 'link', link });
      else if (invited !== null) setView({ kind: 'guest', link: invited, me });
      else if (me) setView({ kind: 'home', me });
      else if (entered) setView(entered);
      else if (room) {
        if (currentPath() === '/aula') history.replaceState(null, '', hrefOf('/'));
        setView(room);
      } else if (
        institution.level === 'KINDER' &&
        !entered &&
        ['/', DOOR_PATH].includes(currentPath())
      )
        setView({ kind: 'garden' });
      setLimits(institution.file_limits);
      setCurrency(institution.currency);
      setCountry(institution.country);
      if (institution.embed_sites) onSites(institution.embed_sites);
      setState({ kind: 'ready', institution });
    };
    load().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setState(problems[asApiError(error).code ?? ''] ?? { kind: 'error' });
    });
    return () => controller.abort();
  }, [attempt, outsider, entry, visit, fromMoodle, home, onSites]);

  const look = state.kind === 'ready' ? state.institution : null;
  // La pantalla de los niños se ve así aunque la institución tenga también colegio
  const child =
    view.kind === 'faces' ||
    view.kind === 'garden' ||
    view.kind === 'remembered' ||
    (view.kind === 'home' && view.me.child === true);
  const staff = view.kind === 'home' && view.me.role !== 'STUDENT';
  const setup =
    state.kind === 'ready' &&
    view.kind === 'home' &&
    view.me.role === 'COORDINATOR' &&
    !view.me.visit &&
    (state.institution.needs_setup === true || path === '/crear-sitio');
  const { name, logo, brand_color } = look ?? {};
  useEffect(() => {
    if (name && brand_color) applyTab(name, logo ?? null, brand_color);
  }, [name, logo, brand_color]);
  useLayoutEffect(() => {
    if (look === null) return;
    applyAges(look.level, look.other_ages);
    // «Crea tu sitio» va en neutro: los colores de la institución se ven solo en la muestra
    if (setup) return applyNeutral();
    // La pantalla de los niños conserva su letra y sus formas
    const own = child && look.look ? childLook(look.look) : look.look;
    applyBrand(look.brand_color, look.style, own);
    applyLevel(child ? 'KINDER' : drawnAs(look.level, look.look), staff, look.classic_look);
  }, [look, setup, staff, child]);

  // El enlace ya se usó o no sirve: que no quede en la dirección ni en el historial.
  const go = useCallback((next: View) => {
    if (currentPath() === '/activar' || currentPath() === '/restablecer')
      history.replaceState(null, '', hrefOf('/'));
    if (next.kind === 'home' && currentPath() === DOOR_PATH)
      history.replaceState(null, '', hrefOf('/'));
    setView(next);
  }, []);
  // Quien quiso comprar sin haber ingresado sigue con esa compra, no con el inicio
  useEffect(() => {
    if (state.kind !== 'ready' || view.kind !== 'home' || !['/', DOOR_PATH].includes(currentPath()))
      return;
    const { role, roles, child, visit } = view.me;
    const studies = role === 'STUDENT' || roles?.some((r) => r.role === 'STUDENT');
    const course = studies && !child && !visit ? pendingBuy() : null;
    if (course === null) return;
    forgetBuy();
    navigate('/catalogo', { replace: true, open: course });
  }, [state.kind, view]);
  const web = look?.web === true;
  /** En la dirección principal se vería la página pública: quien sale o quiere entrar va a la puerta. */
  const toDoor = useCallback(() => {
    if (web && currentPath() === '/') history.replaceState(null, '', hrefOf(DOOR_PATH));
  }, [web]);
  const toSignIn = useCallback(() => {
    toDoor();
    go({ kind: 'sign-in' });
  }, [go, toDoor]);
  const garden = look?.level === 'KINDER';
  /** Al salir un niño, el equipo del aula vuelve a mostrar los dibujos. */
  const leaveChild = useCallback(() => {
    history.replaceState(null, '', hrefOf('/'));
    void api
      .signOut()
      .catch(() => undefined)
      .then(() => (look ? kidsDoor(look) : classroom()))
      .then((room) => {
        if (!room) toDoor();
        setView(room ?? { kind: garden ? 'garden' : 'sign-in' });
      });
  }, [garden, look, toDoor]);
  /** «Con mamá o papá»: después de ingresar llega a «Jugar en casa», para elegir quién juega. */
  const toFamily = useCallback(() => {
    history.replaceState(null, '', hrefOf('/tareas'));
    toSignIn();
  }, [toSignIn]);

  if (state.kind === 'loading') {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <p role="status">{texts.loading}</p>
      </main>
    );
  }

  if (state.kind !== 'ready') {
    const [title = '', detail] = texts.states[state.kind];
    return (
      <Card
        title={title}
        {...(state.kind !== 'missing' && { owner: { name: texts.states.unnamed } })}
      >
        <p className="text-muted text-lg">{detail}</p>
        {state.kind === 'error' && (
          <Button
            onClick={() => {
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            {texts.retry}
          </Button>
        )}
        {/* Solo cuando la dirección no es de nadie: quien estudia aquí no tiene otra a dónde ir */}
        {state.kind === 'missing' && (
          <a href={landingUrl()} className="flex min-h-11 items-center underline">
            {texts.signIn.other}
          </a>
        )}
      </Card>
    );
  }

  const { institution } = state;
  const ways = institution.kid_doors ?? null;
  const onHome = ways === null || ways.includes('FAMILY') ? toFamily : undefined;
  const enter = (next: Me | NeedsCode) =>
    go('second_step' in next ? { kind: 'code', setup: next.setup } : { kind: 'home', me: next });

  // La abre cualquiera, con cuenta o sin ella
  if (code !== null)
    return (
      <CertificatePage
        key={code}
        code={code}
        logo={institution.logo}
        signedIn={
          view.kind === 'home' && (view.me.role === 'STUDENT' || view.me.role === 'TEACHER')
        }
      />
    );

  if (path === '/presentacion' && shown !== null) return <PresentationPage link={shown} />;

  if (path === '/empresa' && company !== null) return <CompanyDoorPage link={company} />;

  // La dirección principal es la página pública para quien no ingresó; un enlace a otra pantalla sigue pidiendo ingresar
  const outside = view.kind === 'garden' || (view.kind === 'sign-in' && !view.problem);
  if (institution.web && (path === WEB_PATH || (path === '/' && outside)))
    return (
      <>
        <Visit
          institution={institution}
          onEnter={() => navigate(DOOR_PATH)}
          onBuy={
            view.kind !== 'home'
              ? (course) => {
                  keepBuy(course);
                  navigate(DOOR_PATH);
                }
              : view.me.role === 'STUDENT' && !view.me.child
                ? (course) => navigate('/catalogo', { open: course })
                : undefined
          }
        />
        {(view.kind !== 'home' || !(view.me.child || view.me.guest || view.me.moodle)) && (
          <Popups
            viewer={view.kind === 'home' ? view.me.role : null}
            place={{ page: 'WEB', course: null }}
          />
        )}
      </>
    );

  if (path === BOOK_PATH)
    return (
      <BookPage
        owner={institution.name}
        logo={institution.logo}
        about={[
          supportTexts.book.institution(institution.legal?.name ?? institution.name),
          institution.legal?.tax_id && supportTexts.book.taxId(institution.legal.tax_id),
          institution.legal?.address,
        ]
          .filter(Boolean)
          .join(' ')}
        home={hrefOf('/')}
        send={fileToInstitution}
      />
    );

  switch (view.kind) {
    case 'home':
      if (picking && view.me.role !== 'STUDENT')
        return (
          <ChooseForMoodle
            code={picking}
            onLeave={() => {
              navigate('/cursos', { replace: true });
              setPicking(null);
            }}
          />
        );
      if (setup)
        return (
          <Setup
            institution={institution}
            onSaved={(changes) =>
              setState({ kind: 'ready', institution: { ...institution, ...changes } })
            }
            onClose={() => {
              if (currentPath() === '/crear-sitio') navigate('/', { replace: true });
              setState({ kind: 'ready', institution: { ...institution, needs_setup: false } });
            }}
          />
        );
      if (view.me.child)
        return (
          <KidsHome
            me={view.me}
            institution={{ name: institution.name, logo: institution.logo ?? null }}
            onLeave={leaveChild}
          />
        );
      return (
        <Home
          key={view.me.role}
          institution={institution}
          me={view.me}
          onLeave={toSignIn}
          onTurn={(me) => go({ kind: 'home', me })}
          onLook={(changes) =>
            setState({ kind: 'ready', institution: { ...institution, ...changes } })
          }
        />
      );
    case 'link':
      return (
        <ChooseWithLink
          institution={institution}
          link={view.link}
          onEnter={enter}
          onBack={toSignIn}
        />
      );
    case 'guest':
      return (
        <GuestDoor
          institution={institution}
          link={view.link}
          me={view.me}
          onEnter={async (course) => {
            const me = await api.me();
            if (me === null) throw new Error(teacherTexts.door.closed);
            history.replaceState(null, '', hrefOf(`/cursos/${course}`));
            setView({ kind: 'home', me });
          }}
          onBack={() => {
            history.replaceState(null, '', hrefOf('/'));
            setView(view.me ? { kind: 'home', me: view.me } : { kind: 'sign-in' });
          }}
        />
      );
    case 'key':
      return (
        <ChooseWithKey
          institution={institution}
          welcome={view.welcome}
          onEnter={enter}
          onBack={toSignIn}
        />
      );
    case 'code':
      return (
        <PhoneCode institution={institution} setup={view.setup} onEnter={enter} onBack={toSignIn} />
      );
    case 'faces':
      return (
        <FacesPage
          institution={{ name: institution.name, logo: institution.logo ?? null }}
          faces={view.faces}
          onEnter={(me) => setView({ kind: 'home', me })}
          onRoom={(faces) => setView({ kind: 'faces', faces })}
          onHome={onHome}
          onAdult={toSignIn}
        />
      );
    case 'remembered':
      return (
        <RememberedPage
          institution={{ name: institution.name, logo: institution.logo ?? null }}
          child={view.child}
          onEnter={(me) => setView({ kind: 'home', me })}
          onForget={() => setView({ kind: garden ? 'garden' : 'sign-in' })}
          onHome={onHome}
          onAdult={toSignIn}
        />
      );
    case 'garden':
      return (
        <GardenDoor
          institution={{ name: institution.name, logo: institution.logo ?? null }}
          room={ways === null || ways.some((w) => w !== 'FAMILY' && w !== 'REMEMBERED')}
          onRoom={(faces) => setView({ kind: 'faces', faces })}
          onHome={onHome}
          onAdult={toSignIn}
        />
      );
    case 'expired':
      return (
        <Card owner={institution} title={view.title ?? kidsTexts.expired.title}>
          <p className="text-lg">{view.message}</p>
          {view.title ? (
            <Button onClick={() => location.assign(hrefOf('/'))}>
              {kidsTexts.expired.cardBack}
            </Button>
          ) : (
            <Button onClick={toSignIn}>{kidsTexts.expired.button}</Button>
          )}
        </Card>
      );
    case 'forgot':
      return <Forgot institution={institution} onBack={toSignIn} />;
    case 'sign-up':
      return <SignUp institution={institution} onBack={toSignIn} />;
    case 'sign-in':
      return (
        <>
          <SignIn
            institution={institution}
            onEnter={enter}
            onChoose={(welcome) => go({ kind: 'key', welcome })}
            onForgot={() => go({ kind: 'forgot' })}
            onSignUp={() => go({ kind: 'sign-up' })}
            problem={view.problem ?? null}
          />
          <Popups viewer={null} place={{ page: 'LOGIN', course: null }} />
        </>
      );
  }
}
