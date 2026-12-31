import type { Paying } from '../courses/api';
import { request } from '../http';
import type { KidWay } from '../kids/api';
import type { Limits } from '../limits';
import type { Permission } from '../permissions';
import { hrefOf } from '../router';
import type { Feature, Template } from '../template';
import type { Look } from '../theme/look';
import type { Level, SiteStyle } from '../theme/palette';
import type { PhoneSetup } from '../ui/SecondStep';
import type { Site } from '../ui/text/sites';

export type Role = 'STUDENT' | 'TEACHER' | 'COORDINATOR' | 'PARENT';
export type Relationship = 'MADRE' | 'PADRE' | 'TUTOR';

/** Un alumno en la cuenta de su familia. Sin confirmar, la familia no lo ve. */
export interface Child {
  id: string;
  name: string;
  relationship: Relationship;
  confirmed: boolean;
  /** Es mayor de edad: hace falta que esté de acuerdo. */
  adult: boolean;
}

/** Con qué cuenta de fuera se puede entrar. */
export type OutsideDoor = 'google' | 'microsoft';

export interface Institution {
  name: string;
  brand_color: string;
  level: Level;
  style?: SiteStyle;
  /** Lo que cambió del aspecto de su tipo. */
  look?: Look;
  /** Existía antes de la letra y los bordes de ahora: conserva los suyos. */
  classic_look?: boolean;
  /** También da cursos para otras edades: al armarlos se ofrecen todos los aspectos. */
  other_ages?: boolean;
  template?: Template;
  /** Su administrador todavía no pasó por «Crea tu sitio». */
  needs_setup?: boolean;
  logo: string | null;
  /** Su entrada: sin escribir nada, se ve lo de su nivel. */
  login_title?: string | null;
  login_text?: string | null;
  photo?: string | null;
  /** Cualquiera puede ver sus cursos y precios. */
  web?: boolean;
  /** Cualquiera puede crear su cuenta de alumno. */
  signup?: boolean;
  /** Se puede entrar con la cuenta de Google. */
  google?: boolean;
  /** Y con la de su Microsoft 365. */
  microsoft?: boolean;
  /** Cómo entran los niños del jardín, en el orden en que se ofrece. */
  kid_doors?: KidWay[] | null;
  /** Se puede crear con IA. */
  ai?: boolean;
  /** Lo que su plan no trae, y de eso, lo que no ven el alumno ni su familia. */
  beyond_plan?: Feature[];
  hidden_by_plan?: Feature[];
  /** Su plan trae marca propia: sin ella se ve con el aspecto de su tipo. */
  own_brand?: boolean;
  /** Es la cuenta personal de un docente: una sola persona, sin administración. */
  personal?: boolean;
  legal?: { name: string | null; tax_id: string | null; address: string | null };
  /** Cuánto puede pesar lo que se sube, en MB. */
  file_limits?: Limits;
  /** De dónde es, y en qué moneda están sus precios. */
  country?: string;
  currency?: string;
  /** De qué sitios se puede incrustar algo en un texto. */
  embed_sites?: Site[];
}

/** Quien ingresó. */
export interface Me {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  role: Role;
  /** El nombre de su rol en la institución. */
  role_name?: string;
  /** Null: su rol no tiene límites. */
  permissions?: Permission[] | null;
  /** Solo quien tiene dos: enseña o administra, y además estudia. `role` es con el que mira ahora. */
  roles?: { role: Role; name: string; permissions: Permission[] | null }[];
  min_password: number;
  /** Ve la pantalla de los niños. */
  child?: boolean;
  /** Entró con un apodo, por el enlace de su docente. */
  guest?: boolean;
  /** Llegó desde su curso de Moodle: aquí no tiene contraseña ni nombre. */
  moodle?: boolean;
  /** Es de NexoSkill y mira el aula para ayudar, hasta esa hora. */
  visit?: { until: string | null } | null;
  /** El dibujo con el que entró, si no usó contraseña. */
  drawing?: string | null;
  /** Por dónde entró un niño sin contraseña: tocando su dibujo en el aula o desde la cuenta de su familia. */
  entrance?: 'DOOR' | 'HOME' | null;
}

/** Los cursos de quien hace las dos cosas. */
export interface Places {
  teaches: { id: string; title: string }[];
  studies: { id: string; title: string }[];
}

/** Quien demostró que la cuenta es suya, pero todavía no tiene contraseña. */
export interface Welcome {
  first_name: string;
  min_password: number;
}

/** La contraseña está bien; falta el código del teléfono. */
export interface NeedsCode {
  second_step: true;
  setup: PhoneSetup | null;
}

export interface Person {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  code: string | null;
  birth_date: string | null;
  role: Role;
  role_id: string;
  role_name: string;
  /** Todos los suyos, el de alumno primero. */
  roles?: { id: string; name: string; role: Role }[];
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED';
  needs_authorization: boolean;
  guardian: { name: string; relationship: string; document: string } | null;
  /** Solo en la cuenta de una familia. */
  children: Child[];
  phone: string | null;
  /** Con su país, solo dígitos. Null: no se sabe de qué país es. */
  phone_full?: string | null;
  document_type: DocumentType | null;
  document_number: string | null;
  last_seen_at: string | null;
  created_at: string;
  /** Los datos que agregó la institución: id del campo → valor. */
  own: Record<string, string>;
}
export type DocumentType = 'DNI' | 'CE' | 'PASSPORT';
/** Un dato que la institución pide a sus personas o a sus interesados. */
export interface OwnField {
  id: string;
  name: string;
  kind: 'TEXT' | 'NUMBER' | 'DATE' | 'CHOICE';
  choices: string[];
  required: boolean;
  /** Lo ve la propia persona. */
  seen: boolean;
  /** Dice qué quiere estudiar: con sus opciones se recomiendan cursos. Solo uno, y de elegir de una lista. */
  recommends?: boolean;
  /** De qué categorías de cursos es cada opción. */
  links?: { choice: string; category: string }[];
}
export interface OwnFieldsPage {
  data: OwnField[];
  categories?: { id: string; name: string }[];
  asks_birth_date: boolean;
}
/** Vacío: no se filtra por eso. */
export interface PeopleFilter {
  role: Role | '';
  role_id: string;
  q: string;
  status: '' | Person['status'];
  seen: '' | 'NEVER' | '30' | '90' | '180';
  since: string;
  own: Record<string, string>;
  pending: boolean;
  sort: 'name' | 'seen' | 'since' | 'status' | 'document' | 'phone';
  down: boolean;
}

export interface PersonInput {
  first_name: string;
  last_name: string;
  email: string;
  code: string;
  birth_date: string;
  phone: string;
  phone_country: string;
  document_type: DocumentType;
  document_number: string;
  own: Record<string, string>;
}

export interface GuardianInput {
  guardian_name: string;
  guardian_relationship: string;
  guardian_document: string;
  signed: boolean;
}

export interface PersonPage {
  data: Person[];
  meta: { total: number; page: number; pages: number };
}

export interface AccessKey {
  name: string;
  code: string | null;
  key: string;
}

export interface ImportResult {
  created: number;
  /** Quienes ya tenían cuenta y solo se matricularon. */
  known: number;
  sections: { name: string; added: number; created: boolean }[];
  courses: { title: string; added: number }[];
  errors: { row: number; name: string; message: string }[];
  keys: AccessKey[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const api = {
  institution: (signal: AbortSignal) =>
    request<Data<Institution>>('GET', '/institution', { signal }).then(data),
  me: () => request<Data<Me | null>>('GET', '/session').then(data),
  signIn: (identifier: string, password: string) =>
    request<Data<Me | NeedsCode | (Welcome & { choose_password: true })>>('POST', '/session', {
      body: { identifier, password },
    }).then(data),
  confirm: (code: string) =>
    request<Data<Me>>('POST', '/session/code', { body: { code } }).then(data),
  /** Quien acaba de elegir su contraseña al registrarse. Ese permiso sirve una vez. */
  enterWithLink: (link: string) =>
    request<Data<Me | NeedsCode>>('POST', '/session/link', { body: { link } }).then(data),
  enterVisit: (link: string) =>
    request<Data<Me>>('POST', '/session/visit', { body: { link } }).then(data),
  /** Pasa a otro de sus roles sin volver a entrar. */
  turn: (role: Role) => request<Data<Me>>('PUT', '/session/role', { body: { role } }).then(data),
  places: (signal: AbortSignal) =>
    request<Data<Places>>('GET', '/me/places', { signal }).then(data),
  signOut: () => request<undefined>('DELETE', '/session'),
  forgot: (email: string) => request<undefined>('POST', '/password/forgot', { body: { email } }),
  signUp: (body: { first_name: string; last_name: string; email: string; birth_date: string }) =>
    request<undefined>('POST', '/signup', { body }),
  /** A dónde ir para elegir la cuenta. */
  outside: (door: OutsideDoor) =>
    request<Data<{ url: string }>>('POST', `/session/${door}`, {
      body: { from: `${location.origin}${hrefOf('')}` },
    }).then(({ data: { url } }) => url),
  enterFromOutside: (door: OutsideDoor, code: string, state: string) =>
    request<Data<Me | NeedsCode>>('POST', `/session/${door}/enter`, {
      body: { code, state },
    }).then(data),
  checkLink: (link: string) =>
    request<Data<Welcome>>('POST', '/password/link', { body: { link } }).then(data),
  choosePassword: (password: string, link: string | null) =>
    request<Data<Me | NeedsCode>>('POST', '/password', {
      body: link === null ? { password } : { password, link },
    }).then(data),
  changePassword: (current: string, password: string) =>
    request<Data<Me>>('PUT', '/me/password', { body: { current, password } }).then(data),

  people: (filter: PeopleFilter, page: number, signal: AbortSignal, per = 25) => {
    const { own, pending, down, ...rest } = filter;
    const chosen = Object.entries({ ...rest, page: String(page), per: String(per) }).filter(
      ([, value]) => value !== '',
    );
    const query = new URLSearchParams(chosen);
    for (const [id, value] of Object.entries(own)) if (value) query.set(`own[${id}]`, value);
    if (pending) query.set('pending', '1');
    if (down) query.set('down', '1');
    return request<PersonPage>('GET', `/people?${query.toString()}`, { signal });
  },
  personCourses: (id: string, signal: AbortSignal) =>
    request<
      Data<{ id: string; title: string; role: 'TEACHER' | 'ASSISTANT' | 'TUTOR' | 'STUDENT' }[]>
    >('GET', `/people/${id}/courses`, { signal }).then(data),
  ownFields: (about: 'people' | 'leads', signal?: AbortSignal) =>
    request<OwnFieldsPage>('GET', `/own-fields/${about}`, signal ? { signal } : {}),
  saveOwnFields: (about: 'people' | 'leads', fields: (Omit<OwnField, 'id'> & { id?: string })[]) =>
    request<OwnFieldsPage>('PUT', `/own-fields/${about}`, { body: { fields } }),
  mineOwn: (signal: AbortSignal) =>
    request<Data<{ name: string; value: string; kind: OwnField['kind'] }[]>>(
      'GET',
      '/me/own-fields',
      {
        signal,
      },
    ).then(data),
  askBirthDate: (asks_birth_date: boolean) =>
    request<OwnFieldsPage>('PUT', '/people-rules', { body: { asks_birth_date } }),
  importStaff: (file: File) => {
    const body = new FormData();
    body.set('file', file);
    return request<Data<ImportResult>>('POST', '/people/import/staff', { body }).then(data);
  },
  create: (role: Role, input: PersonInput, role_id?: string) =>
    request<{ data: Person; key: string | null }>('POST', '/people', {
      body: { role, ...input, ...(role_id ? { role_id } : {}) },
    }),
  update: (id: string, input: PersonInput) =>
    request<Data<Person>>('PUT', `/people/${id}`, { body: input }).then(data),
  changeRole: (id: string, role_id: string) =>
    request<Data<Person>>('PUT', `/people/${id}/role`, { body: { role_id } }).then(data),
  giveRole: (id: string, role: 'STUDENT' | 'TEACHER', birth_date = '') =>
    request<Data<Person>>('POST', `/people/${id}/roles`, {
      body: { role, ...(birth_date ? { birth_date } : {}) },
    }).then(data),
  takeRole: (id: string, role: Role) =>
    request<Data<Person>>('DELETE', `/people/${id}/roles/${role}`).then(data),
  changeStatus: (id: string, action: 'suspend' | 'reactivate') =>
    request<Data<Person>>('POST', `/people/${id}/${action}`).then(data),
  renewAccess: (id: string) =>
    request<{ key: string | null }>('POST', `/people/${id}/access`).then(({ key }) => key),
  forgetPhone: (id: string) => request<undefined>('DELETE', `/people/${id}/phone`),
  authorize: (id: string, input: GuardianInput) =>
    request<Data<Person>>('PUT', `/people/${id}/authorization`, { body: input }).then(data),
  withdrawAuthorization: (id: string) =>
    request<Data<Person>>('DELETE', `/people/${id}/authorization`).then(data),
  addChild: (id: string, student_id: string, relationship: string) =>
    request<Data<Person>>('POST', `/people/${id}/children`, {
      body: { student_id, relationship },
    }).then(data),
  confirmChild: (id: string, student: string) =>
    request<Data<Person>>('POST', `/people/${id}/children/${student}/confirm`).then(data),
  removeChild: (id: string, student: string) =>
    request<Data<Person>>('DELETE', `/people/${id}/children/${student}`).then(data),
  importStudents: (
    file: File,
    signed: boolean,
    onlyFit: boolean,
    free = false,
    paying: Paying = {},
  ) => {
    const body = new FormData();
    body.set('file', file);
    if (signed) body.set('signed', '1');
    if (onlyFit) body.set('only_fit', '1');
    if (free) body.set('free', '1');
    for (const [key, value] of Object.entries(paying)) body.set(key, String(value));
    return request<Data<ImportResult>>('POST', '/people/import', { body }).then(data);
  },
};
