// ---------- MOTOR MATEMÁTICO PROPIO (sin eval): lee, dibuja y compara expresiones ----------
const FN={sin:Math.sin,sen:Math.sin,cos:Math.cos,tan:Math.tan,ln:Math.log,exp:Math.exp,sqrt:Math.sqrt};
function parse(src,vars='x'){
 const s=String(src).toLowerCase().replace(/²/g,'^2').replace(/³/g,'^3').replace(/[·×∗]/g,'*').replace(/÷/g,'/').replace(/[−–]/g,'-').replace(/√/g,'sqrt').replace(/π/g,'pi').replace(/(\d),(\d)/g,'$1.$2').replace(/\s+/g,'');
 if(!s)throw'Escribe una respuesta.';if(s.length>160)throw'La expresión es muy larga.';let i=0,dep=0;const N=Object.keys(FN);
 const sum=()=>{if(++dep>25)throw'Hay demasiados paréntesis.';let a=s[i]==='-'?(i++,['neg',term()]):(s[i]==='+'&&i++,term());while(s[i]==='+'||s[i]==='-'){const o=s[i++];a=[o,a,term()]}dep--;return a};
 const term=()=>{let a=un();for(;;){if(s[i]==='*'||s[i]==='/'){const o=s[i++];a=[o,a,un()]}else if(i<s.length&&/[0-9a-z(]/.test(s[i]))a=['*',a,pow()];else return a}};
 const un=()=>s[i]==='-'?(i++,['neg',un()]):s[i]==='+'?(i++,un()):pow();
 const pow=()=>{const b=at();if(s[i]!=='^')return b;i++;return['^',b,un()]};
 const at=()=>{if(s[i]==='('){i++;const a=sum();if(s[i++]!==')')throw'Falta cerrar un paréntesis.';return a}
  const n=/^\d+(\.\d+)?/.exec(s.slice(i));if(n){i+=n[0].length;return['n',+n[0]]}
  const f=N.find(k=>s.startsWith(k,i));if(f){i+=f.length;let a;if(s[i]==='('){i++;a=sum();if(s[i++]!==')')throw'Falta cerrar un paréntesis.'}else a=pow();return['f',f==='sen'?'sin':f,a]}
  if(s.startsWith('pi',i)){i+=2;return['pi']}if(s[i]==='e'){i++;return['e']}if(s[i]&&vars.includes(s[i]))return['v',s[i++]];
  throw i>=s.length?'La expresión está incompleta.':`No entiendo “${s[i]}”.`};
 const a=sum();if(i<s.length)throw`No entiendo “${s[i]}”.`;return a}
function ev(a,x){switch(a[0]){case'n':return a[1];case'v':return typeof x==='object'?x[a[1]]:x;case'pi':return Math.PI;case'e':return Math.E;case'neg':return-ev(a[1],x);case'+':return ev(a[1],x)+ev(a[2],x);case'-':return ev(a[1],x)-ev(a[2],x);case'*':return ev(a[1],x)*ev(a[2],x);case'/':return ev(a[1],x)/ev(a[2],x);case'^':return Math.pow(ev(a[1],x),ev(a[2],x));case'f':return FN[a[1]](ev(a[2],x))}}
const LP='<mo stretchy="false" form="prefix" lspace="0" rspace="0">(</mo>',RP='<mo stretchy="false" form="postfix" lspace="0" rspace="0">)</mo>';
const PR={'+':1,'-':1,neg:1,'*':2,'/':4,'^':3};
function mm(a,p=0){const w=(x,q)=>{const h=mm(x,q);return (PR[x[0]]||9)<q?`<mrow>${LP}${h}${RP}</mrow>`:h};
 switch(a[0]){case'n':return`<mn>${a[1]}</mn>`;case'v':return a[1].length>1?vr(a[1]):`<mi>${a[1]}</mi>`;case'pi':return'<mi>π</mi>';case'e':return'<mi>e</mi>';case'neg':return`<mrow><mo>−</mo>${w(a[1],2)}</mrow>`;case'+':return`<mrow>${mm(a[1])}<mo>+</mo>${w(a[2],2)}</mrow>`;case'-':return`<mrow>${mm(a[1])}<mo>−</mo>${w(a[2],2)}</mrow>`;
 case'*':{const r=a[2],d=r[0]==='n'||(r[0]==='^'&&r[1][0]==='n');return`<mrow>${w(a[1],2)}${d?'<mo>·</mo>':'<mspace width=".08em"/>'}${w(r,2)}</mrow>`}
 case'/':return`<mfrac><mrow>${mm(a[1])}</mrow><mrow>${mm(a[2])}</mrow></mfrac>`;case'^':return`<msup><mrow>${w(a[1],5)}</mrow><mrow>${mm(a[2])}</mrow></msup>`;
 case'f':return a[1]==='sqrt'?`<msqrt>${mm(a[2])}</msqrt>`:a[1]==='exp'?`<msup><mi>e</mi><mrow>${mm(a[2])}</mrow></msup>`:`<mrow><mi mathvariant="normal">${a[1]==='sin'?'sen':a[1]}</mi>${LP}${mm(a[2])}${RP}</mrow>`}}
// Dibuja "3x+5=11" o una expresión; si no se entiende, devuelve ''
const M=(t,v='x',big)=>{try{return`<math ${big?'display="block"':''}><mrow>${String(t).split('=').map(p=>mm(parse(p,v))).join('<mo>=</mo>')}</mrow></math>`}catch(e){return''}};
const XS=[-2.71,-1.37,-.62,.43,.88,1.46,2.23,3.17];
function same(a,b,v='x'){a=parse(a,v);b=parse(b,v);let n=0;for(const x of XS){const p=ev(a,x),q=ev(b,x);if(!Number.isFinite(p)&&!Number.isFinite(q))continue;if(!Number.isFinite(p)||!Number.isFinite(q)||Math.abs(p-q)>1e-7*(1+Math.abs(q)))return false;n++}return n>2}
const isC=a=>a[0]!=='v'&&a.slice(1).every(c=>!Array.isArray(c)||isC(c));
const strip=a=>a[0]==='neg'?strip(a[1]):a;
// ¿está factorizada? producto de 2 o más factores con variable, sin sumas sueltas
function factored(a){a=strip(a);const F=[];const go=n=>{n=strip(n);if(n[0]==='*'){go(n[1]);go(n[2])}else if(n[0]==='^'&&n[2][0]==='n'){for(let i=0;i<n[2][1];i++)F.push(n[1])}else F.push(n)};go(a);const f=F.filter(x=>!isC(x));
 const deg1=n=>{const e=x=>ev(n,x);return Math.abs(e(3)-2*e(2)+e(1))<1e-9};return f.length>=2?f.every(deg1):f.length===1&&F.length>1&&deg1(f[0])}
const expanded=a=>{if(a[0]==='*'&&!isC(a)&&[a[1],a[2]].some(c=>'+-'.includes(strip(c)[0])))return false;if(a[0]==='^'&&'+-'.includes(strip(a[1])[0]))return false;return a.slice(1).every(c=>!Array.isArray(c)||expanded(c))};
// Ecuación: ¿la línea conserva la solución?
function eqLine(t,sol){const p=t.split('=');if(p.length!==2)throw'Escribe una igualdad, por ejemplo 2x = 8.';const L=parse(p[0]),R=parse(p[1]),d=x=>ev(L,x)-ev(R,x);const ok=Math.abs(d(sol))<1e-7&&XS.some(x=>Math.abs(d(x))>1e-7);const A=strip(L),done=ok&&((L[0]==='v'&&isC(R))||(R[0]==='v'&&isC(L)));return{ok,done,d}}
const val=t=>{const a=parse(t,'');return ev(a,0)};
