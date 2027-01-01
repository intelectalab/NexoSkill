import { useState } from 'react';

import { ago } from '../dates';
import { request } from '../http';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Cut } from '../ui/Cut';
import { listed } from '../ui/listed';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { countryNames } from '../countries';
import { type Filters, filterQuery, type LeadsApi } from './api';

type Channel = 'EMAIL' | 'WHATSAPP';
interface Audience {
  total: number;
  can: number;
  without: { refused: number; unasked: number; address: number };
}
interface Sent {
  id: string;
  name: string;
  channel: Channel;
  author: string;
  at: string;
  people: number;
  answered: number;
  failed: number;
  gone: number;
}

const people = (n: number) => (n === 1 ? '1 interesado' : `${String(n)} interesados`);
export const campaignTexts = {
  open: 'Enviar campaña',
  title: 'Enviar una campaña',
  tabs: { new: 'Nueva', sent: 'Enviadas' },
  who: 'Le llega a los interesados que estás viendo, con los filtros que tienes puestos.',
  counting: 'Contando…',
  can: (a: Audience) =>
    `${people(a.total)}: ${a.can === 1 ? 'se puede escribir a 1' : `se puede escribir a ${String(a.can)}`}.`,
  why: {
    refused: (n: number) => `${String(n)} ${n === 1 ? 'pidió' : 'pidieron'} que no los contacten.`,
    unasked: (n: number) =>
      `${String(n)} no ${n === 1 ? 'aceptó' : 'aceptaron'} recibir información: la ley pide su permiso para mandar publicidad.`,
    address: {
      EMAIL: (n: number) => `${String(n)} sin correo, o con uno repetido.`,
      WHATSAPP: (n: number) => `${String(n)} sin teléfono con su país, o con uno repetido.`,
    },
  },
  channel: 'Por dónde',
  channels: { EMAIL: 'Correo, desde aquí', WHATSAPP: 'WhatsApp, con tu herramienta' },
  subject: 'Asunto',
  body: 'Mensaje',
  bodyHint: 'Con {nombre} se saluda a cada uno. Al final lleva cómo darse de baja.',
  send: (n: number) => (n === 1 ? 'Enviar a 1' : `Enviar a ${String(n)}`),
  sentTo: (n: number) => `Va en camino a ${people(n)}.`,
  name: 'Nombre de la campaña',
  whatsapp:
    'Descargas la lista con los teléfonos completos y la subes a tu herramienta de WhatsApp. Aquí queda anotado a quién se le escribió.',
  whatsappLeave:
    'Cada contacto trae su «Enlace de baja». Termina tu mensaje así, y quien ya no quiera recibirlos se da de baja solo:',
  whatsappEnd: 'Si no quieres más mensajes, responde BAJA o entra aquí: {Enlace de baja}',
  take: (n: number) => (n === 1 ? 'Descargar 1 contacto' : `Descargar ${String(n)} contactos`),
  taken:
    'La lista se descargó. Cuando tengas la respuesta de tu herramienta, súbela en «Enviadas».',
  none: 'Todavía no enviaste ninguna.',
  line: (s: Sent) =>
    [
      people(s.people),
      s.answered > 0 && `${String(s.answered)} ${s.answered === 1 ? 'respondió' : 'respondieron'}`,
      s.failed > 0 && `${String(s.failed)} sin entregar`,
      s.gone > 0 && `${String(s.gone)} ${s.gone === 1 ? 'se dio' : 'se dieron'} de baja`,
    ]
      .filter(Boolean)
      .join(' · '),
  list: 'Ver la lista',
  results: 'Subir resultados',
  resultsHint:
    'Un Excel o CSV con «Teléfono» y «Resultado»: entregado, respondió, no entregado o baja. A quien pidió la baja no se le vuelve a escribir.',
  matched: (n: number, unknown: number, gone: number) =>
    `Se anotó en ${n === 1 ? '1 ficha' : `${String(n)} fichas`}.${gone > 0 ? ` ${gone === 1 ? '1 pidió' : `${String(gone)} pidieron`} la baja: ya no se les escribe.` : ''}${unknown > 0 ? ` ${String(unknown)} filas no eran de esta campaña.` : ''}`,
  phones: {
    warn: (n: number) =>
      n === 1
        ? '1 teléfono no dice de qué país es, y así no se le puede escribir por WhatsApp.'
        : `${String(n)} teléfonos no dicen de qué país son, y así no se les puede escribir por WhatsApp.`,
    fix: 'Ponerles su país',
    title: 'Ponerles su país',
    about:
      'Marca los que son del mismo país. No lo adivinamos: con el país equivocado, el mensaje le llega a otra persona.',
    country: 'País',
    all: 'Todos',
    save: (n: number) => (n === 1 ? 'Ponerlo a 1' : `Ponerlo a ${String(n)}`),
    wrong: (n: number) =>
      n === 1
        ? '1 no tiene la forma de un teléfono de ese país: quedó igual.'
        : `${String(n)} no tienen la forma de un teléfono de ese país: quedaron igual.`,
  },
};
const t = campaignTexts;

/** Escribirle a muchos a la vez, solo a quien se puede; y lo que ya se envió. */
export function Campaigns({
  api,
  filters,
  onSent,
  onClose,
}: {
  api: LeadsApi;
  filters: Filters;
  onSent: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'new' | 'sent'>('new');
  return (
    <Dialog title={t.title} size="full" onClose={onClose}>
      <div className="grid gap-5">
        <div role="tablist" className="border-line flex border-b">
          {(['new', 'sent'] as const).map((one) => (
            <button
              key={one}
              type="button"
              role="tab"
              aria-selected={tab === one}
              onClick={() => setTab(one)}
              className="aria-selected:border-brand-ink min-h-12 border-b-4 border-transparent px-4 font-semibold"
            >
              {t.tabs[one]}
            </button>
          ))}
        </div>
        {tab === 'new' ? (
          <New api={api} filters={filters} onSent={onSent} />
        ) : (
          <History api={api} />
        )}
      </div>
    </Dialog>
  );
}

function New({ api, filters, onSent }: { api: LeadsApi; filters: Filters; onSent: () => void }) {
  const [channel, setChannel] = useState<Channel>('EMAIL');
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const query = filterQuery(filters).toString();
  const [who, error] = useLoad(
    (signal) =>
      request<{ data: Audience }>(
        'GET',
        `${api.base}/campaigns/audience?${query}&channel=${channel}`,
        { signal },
      ).then((r) => r.data),
    `${query}/${channel}`,
  );
  const mail = channel === 'EMAIL';
  const form = useSubmit(async () => {
    const { data } = await request<{ data: { id: string | null; count: number } }>(
      'POST',
      `${api.base}/campaigns?${query}`,
      { body: { channel, name, body: mail ? body : null } },
    );
    if (data.id) location.assign(hrefOf(`/api/v1${api.base}/campaigns/${data.id}/sheet`));
    setDone(mail ? t.sentTo(data.count) : t.taken);
    onSent();
  });
  if (done !== null)
    return (
      <p role="status" className="text-lg font-semibold">
        {done}
      </p>
    );
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
      <p>{t.who}</p>
      <Select
        label={t.channel}
        options={t.channels}
        value={channel}
        onChange={(e) => setChannel(e.target.value as Channel)}
      />
      <div className="bg-soft grid gap-1 rounded-xl p-4" role="status">
        {error ? (
          <Notice>{error}</Notice>
        ) : who === null ? (
          <p>{t.counting}</p>
        ) : (
          <>
            <p className="font-semibold">{t.can(who)}</p>
            {who.without.refused > 0 && <p>{t.why.refused(who.without.refused)}</p>}
            {who.without.unasked > 0 && <p>{t.why.unasked(who.without.unasked)}</p>}
            {who.without.address > 0 && <p>{t.why.address[channel](who.without.address)}</p>}
          </>
        )}
      </div>
      {form.message && <Notice>{form.message}</Notice>}
      <Field
        label={mail ? t.subject : t.name}
        maxLength={150}
        value={name}
        error={form.fields.name}
        onChange={(e) => setName(e.target.value)}
      />
      {mail ? (
        <TextEditor
          label={t.body}
          hint={t.bodyHint}
          size="mail"
          rows={8}
          maxLength={4000}
          variables={['nombre']}
          value={body}
          onChange={setBody}
          error={form.fields.body}
        />
      ) : (
        <div className="grid gap-2">
          <p>{t.whatsapp}</p>
          <p>{t.whatsappLeave}</p>
          <p className="bg-soft rounded-xl px-4 py-3">{t.whatsappEnd}</p>
        </div>
      )}
      <Button
        type="submit"
        className="justify-self-start"
        disabled={form.busy || who === null || who.can === 0}
      >
        {mail ? t.send(who?.can ?? 0) : t.take(who?.can ?? 0)}
      </Button>
    </form>
  );
}

function History({ api }: { api: LeadsApi }) {
  const [said, setSaid] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const [sent, error] = useLoad(
    (signal) =>
      request<{ data: Sent[] }>('GET', `${api.base}/campaigns`, { signal }).then((r) => r.data),
    String(version),
  );
  const upload = async (id: string, file: File) => {
    const body = new FormData();
    body.set('file', file);
    const say = (text: string) => setSaid((now) => ({ ...now, [id]: text }));
    try {
      const { data } = await request<{
        data: { matched: number; unknown: number; gone: number };
      }>('POST', `${api.base}/campaigns/${id}/results`, { body });
      say(t.matched(data.matched, data.unknown, data.gone));
      setVersion((n) => n + 1);
    } catch (e) {
      const problem = e as { message: string; fields?: Record<string, string> };
      say(problem.fields?.file ?? problem.message);
    }
  };
  return (
    <Loaded value={sent} error={error}>
      {(list) =>
        list.length === 0 ? (
          <p>{t.none}</p>
        ) : (
          <ul className="sheet divide-line divide-y">
            {list.map((one) => (
              <li key={one.id} className="grid gap-2 px-2 py-4">
                <p>
                  <strong className="break-words">{one.name}</strong>
                  <span className="text-muted block">
                    {t.channels[one.channel].split(',')[0]} · {ago(one.at)} · {one.author}
                  </span>
                </p>
                <p>{t.line(one)}</p>
                <div className="flex flex-wrap items-center gap-4">
                  <a
                    href={hrefOf(`/api/v1${api.base}/campaigns/${one.id}/sheet`)}
                    download
                    className="text-brand-ink inline-flex min-h-11 items-center font-semibold underline"
                  >
                    {t.list}
                  </a>
                  {one.channel === 'WHATSAPP' && (
                    <label className="text-brand-ink inline-flex min-h-11 cursor-pointer items-center font-semibold underline">
                      {t.results}
                      <input
                        type="file"
                        accept=".xlsx,.csv"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void upload(one.id, file);
                        }}
                      />
                    </label>
                  )}
                </div>
                {one.channel === 'WHATSAPP' && <p className="text-muted">{t.resultsHint}</p>}
                {said[one.id] && (
                  <p role="status" className="font-semibold">
                    {said[one.id]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

/** Los teléfonos de antes, que no dicen de qué país son. */
export function Phones({
  api,
  country: usual,
  onDone,
  onClose,
}: {
  api: LeadsApi;
  country: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const p = t.phones;
  const [country, setCountry] = useState(usual);
  const [version, setVersion] = useState(0);
  const [off, setOff] = useState<string[]>([]);
  const [wrong, setWrong] = useState(0);
  const [found, error] = useLoad(
    (signal) =>
      request<{ data: { id: string; name: string; phone: string }[]; total?: number }>(
        'GET',
        `${api.base}/phones`,
        { signal },
      ).then(listed),
    String(version),
  );
  const ids = (found ?? []).map((one) => one.id).filter((id) => !off.includes(id));
  const save = useSubmit(async () => {
    const { data } = await request<{ data: { done: number; wrong: number } }>(
      'PUT',
      `${api.base}/phones`,
      { body: { country, ids } },
    );
    onDone();
    if (data.wrong === 0 && off.length === 0) return onClose();
    setWrong(data.wrong);
    setVersion((n) => n + 1);
  });
  return (
    <Dialog title={p.title} onClose={onClose}>
      <div className="grid gap-5">
        <p>{p.about}</p>
        <Select
          label={p.country}
          options={countryNames}
          value={country}
          onChange={(e) => setCountry(e.target.value)}
        />
        {save.message && <Notice>{save.message}</Notice>}
        {wrong > 0 && <Notice>{p.wrong(wrong)}</Notice>}
        <Loaded value={found} error={error}>
          {(list) => (
            <>
              <Cut shown={list.length} total={list.total} />
              <ul className="border-line max-h-72 overflow-y-auto rounded-xl border px-4 py-2">
                <li className="border-line border-b">
                  <Check
                    checked={off.length === 0}
                    onChange={(e) => setOff(e.target.checked ? [] : list.map((one) => one.id))}
                  >
                    <b>{p.all}</b>
                  </Check>
                </li>
                {list.map((one) => (
                  <li key={one.id}>
                    <Check
                      checked={!off.includes(one.id)}
                      onChange={() =>
                        setOff((now) =>
                          now.includes(one.id) ? now.filter((x) => x !== one.id) : [...now, one.id],
                        )
                      }
                    >
                      {one.phone} <span className="text-muted">{one.name}</span>
                    </Check>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Loaded>
        <Button
          className="justify-self-start"
          disabled={save.busy || ids.length === 0}
          onClick={save.run}
        >
          {p.save(ids.length)}
        </Button>
      </div>
    </Dialog>
  );
}
