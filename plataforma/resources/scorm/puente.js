// Vive en el dominio de contenido, nunca en el del aula. Ofrece al paquete la API de SCORM y conversa con el aula por mensajes.
// El paquete la encuentra en window.parent, como en cualquier aula, pero no alcanza sus cookies ni su página.
(() => {
  // La escribe el servidor
  const APP = document.documentElement.dataset.app;
  const READ_ONLY =
    /^cmi\.(core\.(student_id|student_name|credit|lesson_mode|entry|total_time)|student_data\..*|learner_id|learner_name|credit|mode|entry|total_time|launch_data|scaled_passing_score|(.*\.)?_(children|count|version))$/;
  const WRITE_ONLY = /^cmi\.(core\.)?(session_time|exit)$/;
  const CHILDREN = {
    'cmi.core._children':
      'student_id,student_name,lesson_location,credit,lesson_status,entry,score,total_time,lesson_mode,exit,session_time',
    'cmi.core.score._children': 'raw,min,max',
    'cmi.objectives._children': 'id,score,status',
    'cmi.interactions._children':
      'id,objectives,time,type,correct_responses,weighting,student_response,result,latency',
    'cmi.student_data._children': 'mastery_score,max_time_allowed,time_limit_action',
    'cmi.score._children': 'scaled,raw,min,max',
    'cmi._version': '1.0',
  };
  const TEXTS = {
    0: 'Sin error',
    101: 'No se pudo completar',
    103: 'Ya estaba abierto',
    104: 'Ya se cerró',
    112: 'Todavía no se abre',
    122: 'Todavía no se abre',
    132: 'Todavía no se abre',
    142: 'Todavía no se abre',
    301: 'Todavía no se abre',
    403: 'Ese dato lo pone el sistema',
    404: 'Ese dato lo pone el sistema',
    405: 'Ese dato no se puede leer',
  };
  let data = {};
  let dirty = {};
  let error = '0';
  let state = 'NEW';

  const send = (type, extra = {}) => window.parent.postMessage({ scorm: 1, type, ...extra }, APP);
  const fail = (code, result) => {
    error = String(code);
    return result;
  };
  const push = (ended) => {
    if (ended || Object.keys(dirty).length) send('commit', { data: dirty, ended });
    dirty = {};
  };

  /** Las dos versiones hacen lo mismo con otros nombres y otros números de error. */
  const api = (is2004) => ({
    init() {
      if (state === 'OPEN') return fail(is2004 ? 103 : 101, 'false');
      if (state === 'OVER' && is2004) return fail(104, 'false');
      state = 'OPEN';
      return fail(0, 'true');
    },
    get(key) {
      if (state !== 'OPEN') return fail(is2004 ? 122 : 301, '');
      if (WRITE_ONLY.test(key)) return fail(is2004 ? 405 : 404, '');
      error = '0';
      if (/\._count$/.test(key)) {
        const base = key.slice(0, -6);
        const found = Object.keys(data)
          .filter((k) => k.startsWith(base))
          .map((k) => Number(k.slice(base.length).split('.')[0]));
        return String(found.length ? Math.max(...found) + 1 : 0);
      }
      return data[key] ?? CHILDREN[key] ?? '';
    },
    set(key, value) {
      if (state !== 'OPEN') return fail(is2004 ? 132 : 301, 'false');
      if (READ_ONLY.test(key)) return fail(is2004 ? 404 : 403, 'false');
      data[key] = dirty[key] = String(value);
      return fail(0, 'true');
    },
    commit() {
      if (state !== 'OPEN') return fail(is2004 ? 142 : 301, 'false');
      push(false);
      return fail(0, 'true');
    },
    finish() {
      if (state !== 'OPEN') return fail(is2004 ? 112 : 301, 'false');
      push(true);
      state = 'OVER';
      return fail(0, 'true');
    },
  });
  const last = () => error;
  const text = (code) => TEXTS[code] ?? '';

  const v1 = api(false);
  window.API = {
    LMSInitialize: v1.init,
    LMSFinish: v1.finish,
    LMSGetValue: v1.get,
    LMSSetValue: v1.set,
    LMSCommit: v1.commit,
    LMSGetLastError: last,
    LMSGetErrorString: text,
    LMSGetDiagnostic: text,
  };
  const v2 = api(true);
  window.API_1484_11 = {
    Initialize: v2.init,
    Terminate: v2.finish,
    GetValue: v2.get,
    SetValue: v2.set,
    Commit: v2.commit,
    GetLastError: last,
    GetErrorString: text,
    GetDiagnostic: text,
  };

  window.addEventListener('message', (e) => {
    if (e.origin !== APP || e.source !== window.parent || e.data?.scorm !== 1) return;
    // Antes de que el aula lo cierre, manda lo que falte
    if (e.data.type === 'stop') {
      if (state === 'OPEN') push(false);
      return send('stopped');
    }
    if (e.data.type !== 'start' || document.querySelector('iframe')) return;
    const base = new URL('p/', location.href).href;
    const entry = new URL(String(e.data.entry), base).href;
    if (!entry.startsWith(base)) return;
    data = { ...e.data.data };
    const frame = document.createElement('iframe');
    frame.title = 'Contenido';
    frame.allow = 'fullscreen; autoplay';
    frame.src = entry;
    document.body.append(frame);
  });
  // Muchos paquetes escriben y nunca llaman a guardar
  setInterval(() => state === 'OPEN' && push(false), 15000);
  addEventListener('pagehide', () => state === 'OPEN' && push(false));
  send('ready');
})();
