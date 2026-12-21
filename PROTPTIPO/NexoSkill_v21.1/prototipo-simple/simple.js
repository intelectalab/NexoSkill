// ---------- PROTOTIPO SIMPLE: se queda lo de aprender y enseñar; sale lo comercial y administrativo ----------
// 1. Tipos de actividad: fuera los de una sola especialidad
{const fuera=['Tocar los latidos','Escuchar el corazón','Medir en el trazo','Armar la caja','Recta tangente','Integral con constante','Raíces y números complejos','Verdadero o falso con caso','Superficie en 3D','Dibujar el diagrama','Escribir y graficar f(t)','Función que cumple una ecuación','Intervalo','Matriz','Fórmula con varias letras','Valor y unidad separados','Opciones con errores típicos'];
 for(let i=0;i<TY.length;){if(fuera.includes(TY[i][1])){const c=TY[i][0];TY.splice(i,1);if(c&&TY[i]&&!TY[i][0])TY[i][0]=c}else i++}}
// 2. Qué se puede poner en un curso
IXG[0][2].splice(IXG[0][2].indexOf('scorm'),1);
// 3. Menús: una lista corta por rol
const SMN={
est:['inicio','cursos','camino:Mi ruta','quipu:Practicar','notas:Mis notas','calend','miscer'],
doc:['dpanel:Inicio','dcursos','calificar','banco:Banco de preguntas','tipos:Tipos de actividad','alumnos','calend'],
ins:['resumen:Inicio','dcursos','banco:Banco de preguntas','alumnos','docentes','grupos','reportes','marca:Apariencia']};
SBM.est[0][1].push(['camino','Mi ruta','rep','Tu avance, tema por tema']);tabs.est.push(['camino','Mi ruta']);
SBM.doc[0][1].push(['tipos','Tipos de actividad','tipos','Pruébalos todos']);
sbG=function(){const D=itD(S.v);return[['',(SMN[S.v]||[]).map(m=>{const[i,n]=m.split(':');return D[i]&&[i,n||D[i][1],D[i][2],D[i][3]]}).filter(Boolean)]]};
Object.assign(PAR,{enredos:'quipu',manta:'quipu',logros:'miscer',tipos:'banco',crear:'banco',ia:'banco',usuarios:'alumnos'});
EXT.est=['examenes','enredos','manta','logros','anuncios','perfil'];
EXT.doc=['crear','ia','examenes','libro','clases','asist','reportes','anuncios','perfil'];
EXT.ins=['crear','ia','tipos','examenes','libro','clases','asist','calificar','matriculas','usuarios','calend','anuncios'];
// 4. Barra del prototipo: solo tres roles
vwOp=()=>`<select id="vw" aria-label="Ver como">${[['est','Ver como alumno'],['doc','Ver como docente'],['ins','Ver como administrador']].map(([v,n])=>`<option value="${v}" ${S.v===v?'selected':''}>${n}</option>`).join('')}</select>`;
// 5. Mi ruta: un nodo por tema, con el mismo avance que Practicar
V.camino=()=>{const E={listo:['✓','Dominado'],pas:['↻','Por repasar'],ahora:['▶','En curso'],'':['','Sin empezar']};
 return`<div class="w g"><div><h1>Mi ruta</h1><p>Toca un tema para seguir donde te quedaste.</p></div><div class="cmn">${S.mine.map((t,i)=>{const k=[1,2,3,4,5].map(l=>kind(cell(t,l))),f=k.filter(x=>x==='f').length,e=f===5?'listo':k.includes('e')?'pas':k.some(x=>x)?'ahora':'';
 return`<div class="cnd ${e}"><button class="cnb" data-a="go|${t}|${nxL(t)}" aria-label="${TP[t]}. ${E[e][1]}. ${f} de 5 niveles">${E[e][0]||i+1}</button><div class="cnt"><h3>${TP[t]}</h3><span class="cnl" aria-hidden="true">${k.map(x=>`<i class="${x==='f'?'f':x?'s':''}"></i>`).join('')}</span><span class="tag">${E[e][1]} · ${f} de 5 niveles</span></div></div>`}).join('')}</div><div>${btn('tab|quipu','Agregar temas','o')}</div></div>`};
// 6. Inicio del administrador, sin cifras de ventas
V.resumen=()=>{const al=usV().filter(u=>u.ro.includes('alu')),C=csV().filter(c=>c.pub),R_=C.flatMap(c=>mtL(c.id).map(u=>avU(c,u.id))),av=R_.length?Math.round(R_.reduce((a,b)=>a+b,0)/R_.length*100):0;
 return panV([kpi('Alumnos',al.length,'<span class="s m">Con cuenta activa</span>',0,'alumnos','alum'),kpi('Cursos publicados',C.length,'<span class="s m">Abiertos a los alumnos</span>',0,'dcursos','libro'),kpi('Avance promedio',av+'%','<span class="s m">De todos los cursos</span>',0,'reportes','rep'),kpi('En riesgo',rieL().length,'<span class="s m">Con dos alertas o más</span>',0,'reportes','alerta')])};
// 7. Crear, cuenta y sesión
A.g_cr=()=>dlg(`<div class="g pkd"><div class="r sp"><h2>Crear</h2><button class="ck x" data-a="x" aria-label="Cerrar">×</button></div><div class="ata">${creL().filter(x=>/curso|pregunta|persona|anuncio|evento/i.test(x[1])&&!/IA$/.test(x[1])).map(x=>`<button data-a="g_ir|${x[0]}">${ico(x[2])}<b>${x[1]}</b></button>`).join('')}</div></div>`);
A.g_yo=()=>dlg(`<div class="g"><div class="r">${ava(yoN(),54)}<div><h2>${esc(yoN())}</h2><p class="m">${rolT()}</p></div></div><div class="g" style="gap:7px">${[...(S.v==='ins'?[]:[['g_ir|g_to|perfil','Mi perfil']]),...(S.v==='est'?[['g_ir|g_to|logros','Mis insignias']]:[]),['ncf','Qué avisos recibo'],['x','Cerrar']].map(x=>`<button class="op k" data-a="${x[0]}">${x[1]}</button>`).join('')}</div></div>`);
A.g_sal=()=>A.x();
// 8. Cursos de ejemplo: uno por área, sin repetir ingeniería avanzada
S.cs=S.cs.filter(c=>c.id!=='k3');for(const c of S.cs)for(const z of c.sec)z.it=z.it.filter(i=>i.k!=='scorm');S.mt=S.mt.filter(i=>i!=='k3');if(!S.sim){S.sim=1;S.mt.push('k4');const n=Date.now(),H=36e5;
 S.nt=[{id:1,k:'re',t:'2.ª práctica calificada ya está abierta',d:'Circuitos eléctricos I.',go:'ex',ts:n-H/3},{id:2,k:'su',t:'Tienes una clase en vivo',d:'Dudas de potencia trifásica.',go:'clases',ts:n-2*H},{id:3,k:'in',t:'Curso nuevo: Ciencias, el viaje del agua',d:'Ya está en Mis cursos.',go:'clases',ts:n-5*H,r:1}]}
{const r=new Set(S.cs.flatMap(c=>c.sec.flatMap(z=>z.it.map(i=>i.ref)))),q=(L,...F)=>L.filter(x=>!F.includes(x.id)||r.has(x.id));
 S.ex=q(S.ex,'x1','x3','x4','x7');S.tk=q(S.tk,'t2','t3');S.en=S.en.filter(e=>S.tk.some(t=>t.id===e.t));S.cl=q(S.cl,'c1','c3')}
// 9. Panel sin ventas, soporte ni reclamos; módulos comerciales apagados
DWS.ins=['pend','cur','age','rie','hor','anu','doce'];DWS.doc=['pend','cur','age','rie','hor','anu'];
S.mf=[1,2,4,5,6,11,12];S.g.tt=[];S.g.md.reclamos=[];
if(!SMN[S.v]){S.v='est';S.tab='inicio'}
render();
