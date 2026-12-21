import{bJ as Z,j as e,a as M,u as ne,r as d,di as pn,d as O,dj as mn,s as pe,cC as un,cD as hn,dk as fn,D as je,v as _e,w as gn,x as Se,y as Pe,ct as xn,cs as bn,B as ie,z as De,ca as be,b as ee,bV as q,S as yn,bI as Nn,dl as wn,dm as Cn,dn as kn,dp as Ie,l as D,dq as Le,dr as vn,ds as Re,dt as Me,ai as jn,du as Ee,dv as Te,dw as Oe,Z as _n,dx as Be,dy as Sn,dz as Ae,a6 as Pn,a8 as me,dA as Dn,ad as Ue,c as R,bY as Ye,dB as In,ae as Ln,bU as ye,G as Rn,cx as Mn}from"./check-circuit-json-assembly-explosion-collisions-CDCU43YZ-DqwH7sQc.js";import{u as $e}from"./use-packages-base-api-url-D7FD4JHx.js";function le({title:n,description:r,variant:t,t:s}){return e.jsxs("div",{className:`rounded-md border p-4 shadow-lg transition-all ${s.visible?"animate-in fade-in slide-in-from-top-full":"animate-out fade-out slide-out-to-right-full"} ${t==="destructive"?"border-red-500 bg-red-500 text-slate-50":"border-slate-200 bg-white text-slate-950 dark:bg-slate-950 dark:text-slate-50"}`,children:[n&&e.jsx("div",{className:"text-sm font-semibold",children:n}),r&&e.jsx("div",{className:"text-sm opacity-90",children:r})]})}const En=({duration:n,description:r,id:t,variant:s="default",title:i})=>r?Z.custom(p=>e.jsx(le,{title:i,description:r,variant:s,t:p}),{duration:n,id:t}):s==="destructive"?Z.error(e.jsx(e.Fragment,{children:i}),{duration:n,id:t}):Z(e.jsx(e.Fragment,{children:i}),{duration:n,id:t});function te(){return{toast:En,dismiss:Z.dismiss,toastLibrary:Z}}function Tn(){const{toast:n}=te();return r=>{n({title:"Not Implemented",description:e.jsxs("div",{children:["The ",r," feature is not implemented yet. Help us out!"," ",e.jsx("a",{className:"text-blue-500 hover:underline font-semibold",href:"https://github.com/tscircuit/tscircuit.com",children:"Check out our Github"})]})})}}const On=n=>{if(!n)return null;try{const r=decodeURIComponent(n);if(r.startsWith("/"))return r;const t=new URL(r);if(t.origin===window.location.origin)return`${t.pathname}${t.search}${t.hash}`}catch{console.warn("Invalid redirect URL:",n)}return null},Bn=n=>n?n.startsWith("/")?n:`/${n}`:"/",An=n=>{const r=Bn(n);return typeof window>"u"?r:`${window.location.pathname}${window.location.search}${window.location.hash}`||r},Ve=n=>`/login?redirect=${encodeURIComponent(An(n))}`,Qt=(n,r)=>{const t=On(n);if(t){window.location.href=t;return}r()},z=()=>{const n=$e(),r=M(o=>o.session),t=M(o=>o.setSession),s=M(o=>o.openTscircuitHandleRequiredDialog),{toastLibrary:i}=te(),[p,m]=ne();return d.useMemo(()=>{const o=pn.create({baseURL:n,headers:r?{Authorization:`Bearer ${r==null?void 0:r.token}`}:{}}),u=o.get.bind(o),g=o.post.bind(o),l=o.put.bind(o),y=o.delete.bind(o),S=o.patch.bind(o),C=a=>{var j,_,h,N;const k=((j=a==null?void 0:a.response)==null?void 0:j.status)??(a==null?void 0:a.status),b=((_=a==null?void 0:a.data)==null?void 0:_.error_code)||((N=(h=a==null?void 0:a.data)==null?void 0:h.error)==null?void 0:N.error_code);if(k===401){const w=b==="session_not_found"||b==="session_expired";w&&t(null),i.custom(E=>e.jsx("div",{onClick:()=>{m(Ve(p))},className:"cursor-pointer",children:e.jsx(le,{title:w?"Session Expired":"Unauthorized",description:w?"Your session has expired. Click here to sign in again":"You may need to sign in. Click here to sign in again",variant:"destructive",t:E})}),{id:"auth-401"})}else k===403?i.custom(w=>e.jsx(le,{title:"Access Forbidden",description:"You don't have permission to perform this action. Check your organization settings.",variant:"destructive",t:w}),{id:"auth-403"}):b==="tscircuit_handle_required"&&s("Please set a tscircuit handle before using this feature.");throw a};return o.get=(async(...a)=>{try{return await u(...a)}catch(k){return C(k)}}),o.post=(async(...a)=>{try{return await g(...a)}catch(k){return C(k)}}),o.put=(async(...a)=>{try{return await l(...a)}catch(k){return C(k)}}),o.delete=(async(...a)=>{try{return await y(...a)}catch(k){return C(k)}}),o.patch=(async(...a)=>{try{return await S(...a)}catch(k){return C(k)}}),o},[r==null?void 0:r.token])},Un={ctrl:"ctrl",cmd:"meta",meta:"meta",alt:"alt",shift:"shift"};function Yn(n){const r=n.toLowerCase().split("+"),t=r[r.length-1].trim(),s={};for(let i=0;i<r.length-1;i++){const p=Un[r[i].trim()];p&&(s[p]=!0)}return{key:t,modifiers:s}}const $n=(n,r,t={},s={})=>{const i=d.useRef(r);i.current=r;const{preventDefault:p=!0,stopPropagation:m=!1,target:o=document}=s;d.useEffect(()=>{if(!o)return;const u=g=>{g.key.toLowerCase()===n.toLowerCase()&&(t.ctrl&&!g.ctrlKey||t.alt&&!g.altKey||t.shift&&!g.shiftKey||t.meta&&!g.metaKey&&!g.ctrlKey||(p&&g.preventDefault(),m&&g.stopPropagation(),i.current(g)))};return o.addEventListener("keydown",u),()=>o.removeEventListener("keydown",u)},[n,t.ctrl,t.alt,t.shift,t.meta,p,m,o])},Ne=(n,r,t={})=>{const{key:s,modifiers:i}=d.useMemo(()=>Yn(n),[n]);$n(s,r,i,t)},Q=(n,r)=>{if(!n)return{score:0,matches:[]};const s=(a=>a.toLowerCase().split(" ").join(""))(n),i=r.toLowerCase(),p=[];let m=0,o=0,u=0,g=0;const l=n.toLowerCase().trim().split(/\s+/);if(l.length>1){let a=0,k=l[0],b=0;for(let j=0;j<i.length&&a<l.length;j++){const _=i[j],h=k[b];_===h?(p.push(j),b++,u++,o+=1+u*.5,(j===0||/[/\-_.]/.test(r[j-1]))&&(o+=2),b>=k.length&&(a++,g+=3,a<l.length&&(k=l[a],b=0,u=0))):b>0&&/[/\-_.]/.test(_)&&a<l.length-1?(a++,a<l.length&&(k=l[a],b=0,u=0,_===k[0]&&(p.push(j),b=1,o+=2))):u=0}if(a<l.length||a===l.length-1&&b<k.length)return{score:-1,matches:[]};o+=g}else{for(let a=0;a<i.length&&m<s.length;a++)i[a]===s[m]?(p.push(a),m++,u++,o+=1+u*.5,(a===0||/[/\-_.]/.test(r[a-1]))&&(o+=2)):u=0;if(m!==s.length)return{score:-1,matches:[]}}o+=Math.max(0,100-r.length)*.1;const S=r.split("/").pop()||r,C=n.replace(/\s+/g,"");return S.toLowerCase().includes(C.toLowerCase())&&(o+=5),{score:o,matches:p}},Vn=n=>()=>{const[r,t]=d.useState(!1),[s,i]=d.useState({});return d.useMemo(()=>({openDialog:p=>{p&&i(p),t(!0)},closeDialog:()=>{t(!1),i({})},Dialog:p=>e.jsx(n,{...p,...s,open:r,onOpenChange:t}),open:r}),[r,s])};/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Xn=[["path",{d:"M5 12h14",key:"1ays0h"}],["path",{d:"m12 5 7 7-7 7",key:"xquz4c"}]],oe=O("arrow-right",Xn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const zn=[["path",{d:"M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z",key:"1b4qmf"}],["path",{d:"M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2",key:"i71pzd"}],["path",{d:"M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2",key:"10jefs"}],["path",{d:"M10 6h4",key:"1itunk"}],["path",{d:"M10 10h4",key:"tcdvrf"}],["path",{d:"M10 14h4",key:"kelpxr"}],["path",{d:"M10 18h4",key:"1ulq68"}]],Xe=O("building-2",zn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Gn=[["line",{x1:"4",x2:"20",y1:"12",y2:"12",key:"1e0a9i"}],["line",{x1:"4",x2:"20",y1:"6",y2:"6",key:"1owob3"}],["line",{x1:"4",x2:"20",y1:"18",y2:"18",key:"yk5zj1"}]],Zt=O("menu",Gn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Fn=[["rect",{width:"20",height:"14",x:"2",y:"3",rx:"2",key:"48i651"}],["line",{x1:"8",x2:"16",y1:"21",y2:"21",key:"1svkeh"}],["line",{x1:"12",x2:"12",y1:"17",y2:"21",key:"vw1qmm"}]],Hn=O("monitor",Fn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Jn=[["path",{d:"M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Z",key:"1ront0"}],["path",{d:"m3 9 2.45-4.9A2 2 0 0 1 7.24 3h9.52a2 2 0 0 1 1.8 1.1L21 9",key:"19h2x1"}],["path",{d:"M12 3v6",key:"1holv5"}]],we=O("package-2",Jn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Wn=[["path",{d:"M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z",key:"4pj2yx"}],["path",{d:"M20 3v4",key:"1olli1"}],["path",{d:"M22 5h-4",key:"1gvqau"}],["path",{d:"M4 17v2",key:"vumght"}],["path",{d:"M5 18H3",key:"zchphs"}]],Ce=O("sparkles",Wn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Kn=[["path",{d:"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",key:"1m0v6g"}],["path",{d:"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",key:"ohrbg2"}]],qn=O("square-pen",Kn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const Qn=[["path",{d:"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",key:"r04s7s"}]],Zn=O("star",Qn);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const et=[["path",{d:"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",key:"975kel"}],["circle",{cx:"12",cy:"7",r:"4",key:"17ys0d"}]],ze=O("user",et);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const nt=[["path",{d:"M18 6 6 18",key:"1bl5f8"}],["path",{d:"m6 6 12 12",key:"d8bk6v"}]],er=O("x",nt);/**
 * @license lucide-react v0.488.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const tt=[["path",{d:"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z",key:"1xq2db"}]],rt=O("zap",tt),st=({open:n,onOpenChange:r,...t})=>{const s=M(o=>o.session),i=$e(),{toastLibrary:p}=te(),m=d.useRef(!1);return d.useEffect(()=>{n&&!m.current&&!s&&(p.error("You must be signed in to import from JLCPCB"),r(!1)),m.current=n},[n,s,r]),s?e.jsx(mn,{isOpen:n,onClose:()=>r(!1),jlcpcbProxyApiBase:i,tscircuitSessionToken:s==null?void 0:s.token,...t}):null},at=Vn(st),ot=({onSuccess:n}={})=>{const r=z(),t=M(s=>s.session);return pe(["createPackage"],async({name:s,description:i,is_private:p,is_unlisted:m,org_id:o})=>{if(!t)throw new Error("No session");const{data:{package:u}}=await r.post("/packages/create",{name:s,description:i,is_private:p,is_unlisted:m,org_id:o});if(!u)throw new Error("Failed to create package");return u},{onSuccess:s=>{n==null||n(s)},onError:s=>{console.error("Error creating package:",s)}})},it=({onSuccess:n}={})=>{const r=z();return pe(["createPackageRelease"],async({package_id:t,version:s,is_latest:i=!0,commit_sha:p,package_name_with_version:m,ready_to_build:o=!1})=>{var y,S;if(!m&&(!t||!s))throw new Error("Must provide either package_id + version or package_name_with_version");let u=s,g=m;if(m&&!s){const[C,a]=m.split("@");u=a,g=C}else if(m){const[C]=m.split("@");g=C}(!u||!/[0-9]/.test(u))&&(u="0.0.1");const l=g&&`${g}@${u}`;try{const{data:{package_release:C}}=await r.post("/package_releases/create",{package_id:t,version:u,is_latest:i,commit_sha:p,package_name_with_version:l,ready_to_build:o});if(!C)throw new Error("Failed to create package release");return C}catch(C){if(C.status===400&&((S=(y=C.data)==null?void 0:y.error)==null?void 0:S.error_code)==="version_already_exists"&&l){await r.post("/package_releases/update",{package_name_with_version:l,is_latest:i,commit_sha:p});const{data:{package_release:a}}=await r.post("/package_releases/get",{package_name_with_version:l});if(!a)throw new Error("Failed to update package release");return a}throw C}},{onSuccess:t=>{n==null||n(t)},onError:t=>{console.error("Error creating package release:",t)}})},ct=({onSuccess:n}={})=>{const r=z();return pe(["createPackageFiles"],async({file_path:t,content_text:s,content_base64:i,content_mimetype:p,package_release_id:m,package_name_with_version:o,is_release_tarball:u=!1,npm_pack_output:g})=>{if(!s&&!i||s&&i)throw new Error("Must provide either content_text or content_base64, but not both");if(!m&&!o)throw new Error("Must provide either package_release_id or package_name_with_version");const{data:{package_file:l}}=await r.post("/package_files/create",{file_path:t,content_text:s,content_base64:i,content_mimetype:p,package_release_id:m,package_name_with_version:o,is_release_tarball:u,npm_pack_output:g});if(!l)throw new Error("Failed to create package file");return l},{onSuccess:t=>{n==null||n(t)},onError:t=>{console.error("Error creating package file:",t)}})},lt=()=>{const{toastLibrary:n}=te(),r=M(g=>g.session),[,t]=ne(),s=z(),i=ot(),p=it(),m=ct(),o=d.useCallback(async({result:g,tsx:l})=>{if(!r)throw new Error("You must be signed in to import from JLCPCB");const y=g.component.partNumber||"component",C=(N=>N.replace(/^@/,"").trim().replace(/\s+/g,"-").replace(/[^a-zA-Z0-9-_/]/g,"-").replace(/--+/g,"-").replace(/-+$/g,"").replace(/^-+/g,"")||"component")(y),a=`${r.github_username}/${C}`,k=async()=>{var N;try{const{data:w}=await s.post("/packages/get",{name:a});return w.package}catch(w){if((((N=w==null?void 0:w.response)==null?void 0:N.status)||(w==null?void 0:w.status))===404)return null;throw w}},b=await k();if(b)return t(`/editor?package_id=${b.package_id}`),{partNumber:y,packageId:b.package_id,existing:!0};const j=g.component.description||`Generated from JLCPCB part number ${y}`;let _;try{_=await i.mutateAsync({name:a,description:j})}catch(N){const w=await k();if(w)return t(`/editor?package_id=${w.package_id}`),{partNumber:y,packageId:w.package_id,existing:!0};throw N}const h=await p.mutateAsync({package_id:_.package_id,version:"0.1.0",is_latest:!0});return await m.mutateAsync({file_path:"index.tsx",content_text:l,package_release_id:h.package_release_id}),t(`/editor?package_id=${_.package_id}`),{partNumber:y,packageId:_.package_id,existing:!1}},[m,i,p,s,t,r]);return{importComponent:d.useCallback(async g=>{const l=o(g);n.promise(l,{loading:"Importing component...",success:({partNumber:y,existing:S})=>e.jsx("p",{children:S?`Component ${y} already exists. Opening package in the editor.`:`Component ${y} imported successfully. Opening package in the editor.`}),error:y=>e.jsx("p",{children:y instanceof Error?y.message:"Failed to import component"})}),await l},[o,n])}},nr=(n,r)=>{const t=dt(n,r);window.open(t,"_blank")},dt=(n,r)=>{const t=`[${n}] Failed to import from JLCPCB`,s=`I tried to import the part number ${n} from JLCPCB, but it failed. Here's the error I got:
\`\`\`
${r}
\`\`\`

Could be an issue in \`fetchEasyEDAComponent\` or \`convertRawEasyEdaToTs\``;return`https://github.com/tscircuit/easyeda-converter/issues/new?title=${encodeURIComponent(t)}&body=${encodeURIComponent(s)}&labels=${encodeURIComponent("snippets,good first issue")}`};function pt(n){const r=String.fromCodePoint(...n);return btoa(r)}function mt(n,r){const t=JSON.stringify(n),s=un(hn(t)),i=pt(s),p=r?`&snippet_type=${r}`:"";return`${window.location.origin}/editor?${p}#data:application/gzip;base64,${i}`}const ke=new Map,A=n=>{const r=ke.get(n);if(r)return r;const t=fn(n);return ke.set(n,t),t},ue=async()=>A("circuit-json-to-gltf"),tr=async()=>(await ue(),A("circuit-json-to-3d-png")),rr=async()=>A("circuit-json-to-bom-csv"),sr=async()=>A("circuit-json-to-gerber"),ar=async()=>ue(),or=async()=>A("circuit-json-to-kicad"),ir=async()=>A("circuit-json-to-pnp-csv"),cr=async()=>A("circuit-json-to-readable-netlist"),lr=async()=>A("circuit-json-to-spice"),dr=async()=>(await ue(),A("circuit-json-to-step")),ut=async()=>A("circuit-json-to-tscircuit"),ht=n=>{try{return JSON.parse(n),!0}catch{return!1}};function ft({open:n,onOpenChange:r}){const[t,s]=d.useState(""),[i,p]=d.useState(null),[m,o]=d.useState(!1),[u,g]=d.useState(null),{toast:l}=te(),y=!!(t.trim()||i),S=async b=>{var _;const j=(_=b.target.files)==null?void 0:_[0];if(j)try{const h=await j.text();JSON.parse(h),p(j),g(null)}catch{p(null),g("Please select a valid JSON file that can be parsed.")}else p(null),g("Please select a file.")},C=async()=>{let b;const j=async N=>{try{return JSON.parse(N)}catch{throw new Error("Invalid JSON format.")}},_=N=>{l({title:"Import Failed",description:N,variant:"destructive"}),o(!1)},h=N=>{l({title:"Success",description:N})};try{if(o(!0),g(null),i){const V=await i.text();b=await j(V)}else if(ht(t))b=await j(t);else{_("Please provide a valid JSON content or file.");return}const{convertCircuitJsonToTscircuit:N}=await ut(),w=N(b,{componentName:"Component"}),E=mt({"index.tsx":w},"package");h("Circuit JSON imported into the editor."),r(!1),window.location.assign(E)}catch(N){console.error("Error importing Circuit Json:",N),_("The Circuit JSON appears to be invalid or malformed. Please check the format and try again.")}finally{o(!1)}},a=b=>{(b.ctrlKey||b.metaKey)&&b.key==="Enter"&&(b.preventDefault(),!m&&y&&C())},k=b=>{b.key==="Enter"&&!b.ctrlKey&&!b.metaKey&&b.target!==document.querySelector("textarea")&&(b.preventDefault(),!m&&y&&C())};return e.jsx(je,{open:n,onOpenChange:r,children:e.jsxs(_e,{onKeyDown:k,children:[e.jsxs(gn,{children:[e.jsx(Se,{children:"Import Circuit JSON"}),e.jsx(Pe,{children:"Use this dialog to import a Circuit JSON file or paste the JSON content directly."})]}),e.jsxs("div",{className:"pb-4",children:[e.jsx(xn,{className:"mt-3",placeholder:"Paste the Circuit JSON.",value:t,onChange:b=>s(b.target.value),onKeyDown:a,disabled:!!i}),e.jsxs("div",{className:"mt-4 flex flex-col gap-2",children:[e.jsx("label",{htmlFor:"file-input",className:"block text-sm font-medium text-gray-700",children:"Upload JSON File"}),e.jsxs("div",{className:"flex items-center gap-4",children:[e.jsx("input",{id:"file-input",type:"file",accept:"application/json",onChange:S,className:"hidden"}),e.jsx("label",{htmlFor:"file-input",className:"px-4 py-2 bg-slate-900 text-slate-50 rounded-lg shadow cursor-pointer hover:bg-slate-900/90 dark:bg-slate-50 dark:text-slate-900 dark:hover:bg-slate-50/90 transition-all duration-200",children:"Choose File"})]}),i&&e.jsxs("p",{className:"text-sm text-gray-600",children:[e.jsx("span",{className:"font-medium text-gray-900",children:"Selected file:"})," ",i.name]})]}),u&&e.jsx("p",{className:"bg-red-100 p-2 mt-2 pre-wrap",children:u})]}),e.jsx(bn,{children:e.jsx(ie,{onClick:C,disabled:m||!y,children:m?"Importing...":"Import"})})]})})}const pr=()=>{const[,n]=ne(),[r,t]=d.useState(!1),[s,i]=d.useState(""),[p,m]=d.useState(!1),[o,u]=d.useState(0),g=Tn(),l=z(),{Dialog:y,openDialog:S}=at(),{importComponent:C}=lt(),a=M(c=>c.session),k=a==null?void 0:a.account_id,b=d.useMemo(()=>a!=null&&a.token?{Authorization:`Bearer ${a.token}`}:void 0,[a==null?void 0:a.token]),j=d.useCallback(async c=>{await C(c)},[C]),_=d.useRef(null),h=d.useMemo(()=>[{name:"Blank Circuit Board",type:"board",icon:e.jsx(De,{className:"w-4 h-4 text-green-500"})},{name:"Blank Circuit Module",type:"package",icon:e.jsx(we,{className:"w-4 h-4 text-blue-500"})}],[]),N=d.useMemo(()=>[{name:"Blinking LED Board",type:"board",icon:e.jsx(Ce,{className:"w-4 h-4 text-yellow-500"})},{name:"USB-C LED Flashlight",type:"board",icon:e.jsx(Ce,{className:"w-4 h-4 text-yellow-500"})}],[]),w=d.useMemo(()=>[{name:"Circuit JSON",type:"package",special:!0,icon:e.jsx(be,{className:"w-4 h-4 text-red-500"})},{name:"JLCPCB Component",type:"package",special:!0,icon:e.jsx(be,{className:"w-4 h-4 text-red-500"})}],[]),{data:E=[],isLoading:V}=ee(["packageSearch",s],async()=>{if(!s)return[];try{const{data:c}=await l.post("/packages/search",{query:s});return c.packages||[]}catch(c){return console.warn("Failed to fetch packages:",c),[]}},{enabled:!!s,retry:!1,refetchOnWindowFocus:!1}),{data:G=[],isLoading:W}=ee(["orgSearch",s],async()=>{var c;if(!s)return[];try{const{data:x}=await l.post("/orgs/search",{query:s,limit:5});return((c=x.orgs)==null?void 0:c.filter(v=>!!v.tscircuit_handle))||[]}catch(x){return console.warn("Failed to fetch orgs:",x),[]}},{enabled:!!s&&!!k,retry:!1,refetchOnWindowFocus:!1}),B=d.useMemo(()=>!s||!E.length?[]:E.map(c=>{const{score:x,matches:v}=Q(s,c.name);return{...c,score:x,matches:v}}).filter(c=>c.score>=0).sort((c,x)=>x.score-c.score).slice(0,6),[E,s]),U=d.useMemo(()=>!s||!G.length?[]:G.map(c=>{const x=c.tscircuit_handle||"",{score:v,matches:f}=Q(s,x);return{...c,score:v,matches:f}}).filter(c=>c.score>=0).sort((c,x)=>x.score-c.score).slice(0,5),[G,s]),{data:X=[]}=ee(["cmdKMenuPackages",k],async()=>{if(!k)return[];try{return(await l.post("/packages/list",{creator_account_id:k,limit:5})).data.packages||[]}catch(c){return console.warn("Failed to fetch recent packages:",c),[]}},{enabled:r&&!!k&&!s,retry:!1,refetchOnWindowFocus:!1,refetchOnMount:!1,cacheTime:1440*60*1e3}),I=d.useMemo(()=>{if(!s)return{blankTemplates:h,templates:N,importOptions:w};const c=h.map(f=>{const{score:P,matches:L}=Q(s,f.name);return{...f,score:P,matches:L}}).filter(f=>f.score>=0).sort((f,P)=>P.score-f.score),x=N.map(f=>{const{score:P,matches:L}=Q(s,f.name);return{...f,score:P,matches:L}}).filter(f=>f.score>=0).sort((f,P)=>P.score-f.score),v=w.map(f=>{const{score:P,matches:L}=Q(s,`Import ${f.name}`);return{...f,score:P,matches:L}}).filter(f=>f.score>=0).sort((f,P)=>P.score-f.score);return{blankTemplates:c,templates:x,importOptions:v}},[s,h,N,w]),F=d.useMemo(()=>{const c=[];return s&&B.length>0&&B.forEach(x=>{c.push({type:"package",item:x})}),s&&U.length>0&&U.forEach(x=>{c.push({type:"org",item:x})}),!s&&X.length>0&&X.slice(0,6).forEach(x=>{c.push({type:"recent",item:x})}),I.blankTemplates.forEach(x=>{c.push({type:"blank",item:x,disabled:x.disabled})}),I.templates.forEach(x=>{c.push({type:"template",item:x})}),I.importOptions.forEach(x=>{c.push({type:"import",item:x})}),c},[s,B,U,X,I]);Ne("cmd+k",()=>{t(c=>!c)}),Ne("cmd+e",()=>{window.location.pathname.startsWith("/editor")||n("/editor")}),d.useEffect(()=>{u(0)},[F.length]),d.useEffect(()=>{_.current&&_.current.scrollIntoView({behavior:"smooth",block:"nearest"})},[o]);const ln=d.useCallback(c=>{c.key==="ArrowDown"?(c.preventDefault(),c.stopPropagation(),u(x=>Math.min(x+1,F.length-1))):c.key==="ArrowUp"?(c.preventDefault(),c.stopPropagation(),u(x=>Math.max(x-1,0))):c.key==="Enter"?(c.preventDefault(),c.stopPropagation(),F[o]&&!F[o].disabled&&H(F[o])):c.key==="Escape"&&(c.preventDefault(),c.stopPropagation(),t(!1))},[o,F.length]),H=d.useCallback(c=>{const{type:x,item:v}=c;switch(x){case"package":case"recent":window.location.href=`/${v.name}`,t(!1);break;case"org":window.location.href=`/${v.tscircuit_handle}`,t(!1);break;case"blank":case"template":v.disabled||(window.location.href=`/editor?template=${v.name.toLowerCase().replace(/ /g,"-")}`,t(!1));break;case"import":if(v.special)switch(v.name){case"Circuit JSON":t(!1),m(!0);break;case"JLCPCB Component":t(!1),S();break}else t(!1),g(`${v.name} Import`);break}},[g]),K=d.useCallback((c,x)=>!s||!c.matches?x:x.split("").map((f,P)=>e.jsx("span",{className:c.matches.includes(P)?"bg-blue-200":"",children:f},P)),[s]),J=d.useCallback((c,x)=>{var fe;const{type:v,item:f,disabled:P}=c,L=x===o,re=`
      group flex items-center justify-between px-2 sm:px-3 py-2 rounded-md cursor-pointer
      transition-all duration-150 border border-transparent text-sm w-full
      ${L?"bg-blue-50 border-blue-200":"hover:bg-gray-50"}
      ${P?"opacity-50 cursor-not-allowed":""}
    `;switch(v){case"package":case"recent":return e.jsxs("div",{ref:L?_:null,className:re,onClick:()=>!P&&H(c),children:[e.jsxs("div",{className:"flex items-center gap-2 min-w-0 flex-1 overflow-hidden",children:[e.jsx(we,{className:"w-4 h-4 text-blue-500 flex-shrink-0"}),e.jsxs("div",{className:"flex flex-col min-w-0 flex-1 overflow-hidden",children:[e.jsx("span",{className:"font-medium text-gray-900 truncate max-w-full",children:v==="package"?K(f,f.name):f.name}),f.description&&e.jsx("span",{className:"text-xs text-gray-500 truncate max-w-full",children:f.description}),v==="recent"&&e.jsx("span",{className:"text-xs text-gray-400 hidden sm:block truncate",children:new Date(f.updated_at).toLocaleDateString()})]})]}),e.jsxs("div",{className:"flex items-center gap-1 sm:gap-2 flex-shrink-0",children:[e.jsxs("div",{className:"flex items-center gap-1 text-gray-500",children:[e.jsx(Zn,{className:"w-3 h-3 fill-yellow-400 text-yellow-400"}),e.jsx("span",{className:"text-xs",children:f.star_count??0})]}),e.jsx("span",{className:"text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded hidden sm:inline",children:"package"}),L&&e.jsx(oe,{className:"w-3 h-3 text-gray-400"})]})]},`${v}-${f.package_id}`);case"org":{const se=f.tscircuit_handle||"",ae=f.avatar_url;return e.jsxs("div",{ref:L?_:null,className:re,onClick:()=>!P&&H(c),children:[e.jsxs("div",{className:"flex items-center gap-2 min-w-0 flex-1",children:[ae?e.jsx("img",{src:ae,alt:`${se} avatar`,className:"w-6 h-6 rounded-full flex-shrink-0",onError:dn=>{var xe;const ge=dn.target;ge.style.display="none",(xe=ge.nextElementSibling)==null||xe.classList.remove("hidden")}}):null,f.is_personal_org?e.jsx("div",{className:`size-6 bg-gray-100 flex-shrink-0 rounded-full flex items-center justify-center ${ae?"hidden":""}`,children:e.jsx(ze,{className:"size-4 text-gray-400"})}):e.jsx("div",{className:`size-6 bg-gray-100 flex-shrink-0 rounded-full flex items-center justify-center ${ae?"hidden":""}`,children:e.jsx(Xe,{className:"size-4 text-gray-400"})}),e.jsxs("div",{className:"flex flex-col min-w-0 flex-1",children:[e.jsx("span",{className:"font-medium text-gray-900 truncate",children:K(f,se)}),f.display_name&&f.display_name!==se&&e.jsx("span",{className:"text-xs text-gray-500 truncate",children:(fe=f.display_name)!=null&&fe.match(/^org-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)?se:f.display_name})]})]}),e.jsxs("div",{className:"flex items-center gap-1 flex-shrink-0",children:[e.jsx("span",{className:"text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded hidden sm:inline",children:f.is_personal_org?"user":"org"}),L&&e.jsx(oe,{className:"w-3 h-3 text-gray-400"})]})]},`org-${f.org_id}`)}case"blank":case"template":return e.jsxs("div",{ref:L?_:null,className:re,onClick:()=>!P&&H(c),children:[e.jsxs("div",{className:"flex items-center gap-2 min-w-0 flex-1",children:[f.icon,e.jsx("span",{className:"font-medium text-gray-900 truncate",children:K(f,f.name)})]}),e.jsxs("div",{className:"flex items-center gap-1 flex-shrink-0",children:[e.jsx("span",{className:"text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded hidden sm:inline",children:f.type}),L&&e.jsx(oe,{className:"w-3 h-3 text-gray-400"})]})]},`${v}-${f.name}`);case"import":return e.jsxs("div",{ref:L?_:null,className:re,onClick:()=>H(c),children:[e.jsxs("div",{className:"flex items-center gap-2 min-w-0 flex-1",children:[f.icon,e.jsxs("span",{className:"font-medium text-gray-900 truncate",children:["Import ",K(f,f.name)]})]}),e.jsxs("div",{className:"flex items-center gap-1 flex-shrink-0",children:[e.jsx("span",{className:"text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded hidden sm:inline",children:f.type}),L&&e.jsx(oe,{className:"w-3 h-3 text-gray-400"})]})]},`import-${f.name}`);default:return null}},[o,H,K]);return r?e.jsxs(e.Fragment,{children:[e.jsx(je,{open:r,onOpenChange:t,children:e.jsxs(_e,{className:"max-w-xl lg:max-w-2xl w-[95vw] bg-white rounded-lg shadow-xl border border-gray-200 p-0 top-[10vh] translate-y-0",children:[e.jsx(Se,{className:"sr-only",children:"Command Menu"}),e.jsx(Pe,{className:"sr-only",children:"Use this menu to search packages and commands."}),e.jsxs(q,{className:"w-full overflow-hidden",loop:!1,onKeyDown:ln,children:[e.jsxs("div",{className:"flex items-center border-b border-gray-200 px-3 sm:px-4 py-3",children:[e.jsx(yn,{className:"w-4 h-4 mr-2 text-gray-400 flex-shrink-0"}),e.jsx(q.Input,{placeholder:"Search packages and commands...",value:s,onValueChange:i,className:"w-full bg-transparent border-none outline-none text-sm text-gray-900 placeholder-gray-500"})]}),e.jsx(q.List,{className:"max-h-[60vh] sm:max-h-[50vh] overflow-y-auto p-2 sm:p-3 space-y-3 no-scrollbar",children:V||W?e.jsx(q.Loading,{className:"p-6 text-center text-gray-500",children:e.jsxs("div",{className:"flex items-center justify-center gap-2",children:[e.jsx("div",{className:"w-3 h-3 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin"}),"Loading..."]})}):e.jsxs(e.Fragment,{children:[s&&B.length>0&&e.jsxs("div",{children:[e.jsx("h3",{className:"text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-2",children:"Packages"}),e.jsx("div",{className:"space-y-1",children:B.slice(0,8).map((c,x)=>J({type:"package",item:c},x))})]}),s&&U.length>0&&e.jsxs("div",{children:[e.jsx("h3",{className:"text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-2",children:"Users & Orgs"}),e.jsx("div",{className:"space-y-1",children:U.slice(0,5).map((c,x)=>{const v=B.length+x;return J({type:"org",item:c},v)})})]}),!s&&X.length>0&&e.jsxs("div",{children:[e.jsxs("h3",{className:"text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-2 flex items-center gap-1",children:[e.jsx(Nn,{className:"w-3 h-3"}),"Recent"]}),e.jsx("div",{className:"space-y-1",children:X.slice(0,6).map((c,x)=>J({type:"recent",item:c},x))})]}),I.blankTemplates.length>0&&e.jsxs("div",{children:[e.jsx("h3",{className:"text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-2",children:"Create"}),e.jsx("div",{className:"space-y-1",children:I.blankTemplates.map((c,x)=>{const v=(s?B.length+U.length:X.length)+x;return J({type:"blank",item:c,disabled:c.disabled},v)})})]}),I.templates.length>0&&e.jsxs("div",{children:[e.jsx("h3",{className:"text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-2",children:"Templates"}),e.jsx("div",{className:"space-y-1",children:I.templates.map((c,x)=>{const v=(s?B.length+U.length:X.length)+I.blankTemplates.length+x;return J({type:"template",item:c},v)})})]}),I.importOptions.length>0&&e.jsxs("div",{children:[e.jsx("h3",{className:"text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-2",children:"Import"}),e.jsx("div",{className:"space-y-1",children:I.importOptions.map((c,x)=>{const v=(s?B.length+U.length:X.length)+I.blankTemplates.length+I.templates.length+x;return J({type:"import",item:c},v)})})]}),s&&!B.length&&!U.length&&!I.blankTemplates.length&&!I.templates.length&&!I.importOptions.length&&!V&&!W&&e.jsxs(q.Empty,{className:"py-8 text-center",children:[e.jsx("div",{className:"text-gray-400 mb-1",children:"No results found"}),e.jsx("div",{className:"text-gray-500 text-xs",children:"Try different search terms"})]})]})}),e.jsx("div",{className:"border-t border-gray-200 px-2 py-2 bg-gray-50/50 rounded-b-lg",children:e.jsxs("div",{className:"flex justify-between items-center text-[11px] sm:text-xs text-gray-500",children:[e.jsxs("div",{className:"flex items-center gap-1.5 sm:gap-3",children:[e.jsxs("div",{className:"flex items-center gap-1",children:[e.jsx("kbd",{className:"px-1 py-0.5 font-mono bg-white border border-gray-200 shadow-sm rounded text-[10px] sm:text-xs",children:"↑↓"}),e.jsx("span",{className:"hidden sm:inline",children:"navigate"})]}),e.jsxs("div",{className:"flex items-center gap-1",children:[e.jsx("kbd",{className:"px-1 py-0.5 font-mono bg-white border border-gray-200 shadow-sm rounded text-[10px] sm:text-xs",children:"↵"}),e.jsx("span",{className:"hidden sm:inline",children:"select"})]})]}),e.jsxs("div",{className:"flex items-center gap-1.5 sm:gap-3",children:[e.jsxs("div",{className:"flex items-center gap-1",children:[e.jsx("kbd",{className:"px-1 py-0.5 font-mono bg-white border border-gray-200 shadow-sm rounded text-[10px] sm:text-xs",children:"⌘E"}),e.jsx("span",{className:"hidden sm:inline",children:"editor"})]}),e.jsxs("div",{className:"flex items-center gap-1",children:[e.jsx("kbd",{className:"px-1 py-0.5 font-mono bg-white border border-gray-200 shadow-sm rounded text-[10px] sm:text-xs",children:"⌘K"}),e.jsx("span",{className:"hidden sm:inline",children:"close"})]})]})]})})]})]})}),e.jsx(y,{onJlcpcbComponentTsxLoaded:j,jlcpcbProxyRequestHeaders:b})]}):e.jsxs(e.Fragment,{children:[e.jsx(y,{onJlcpcbComponentTsxLoaded:j,jlcpcbProxyRequestHeaders:b}),e.jsx(ft,{open:p,onOpenChange:m})]})},Ge=wn,Fe=Cn,gt=vn,He=d.forwardRef(({className:n,inset:r,children:t,...s},i)=>e.jsxs(Me,{ref:i,className:D("flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-slate-100 data-[state=open]:bg-slate-100 dark:focus:bg-slate-800 dark:data-[state=open]:bg-slate-800",r&&"pl-8",n),...s,children:[t,e.jsx(jn,{className:"ml-auto h-4 w-4"})]}));He.displayName=Me.displayName;const Je=d.forwardRef(({className:n,...r},t)=>e.jsx(Ee,{ref:t,className:D("z-50 min-w-[8rem] overflow-hidden rounded-md border border-slate-200 bg-white p-1 text-slate-950 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50",n),...r}));Je.displayName=Ee.displayName;const he=d.forwardRef(({className:n,sideOffset:r=4,...t},s)=>e.jsx(kn,{children:e.jsx(Ie,{ref:s,sideOffset:r,className:D("z-50 min-w-[8rem] overflow-hidden rounded-md border border-slate-200 bg-white p-1 text-slate-950 shadow-md dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50","data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",n),...t})}));he.displayName=Ie.displayName;const T=d.forwardRef(({className:n,inset:r,...t},s)=>e.jsx(Le,{ref:s,className:D("relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-slate-100 focus:text-slate-900 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 dark:focus:bg-slate-800 dark:focus:text-slate-50",r&&"pl-8",n),...t}));T.displayName=Le.displayName;const xt=d.forwardRef(({className:n,children:r,checked:t,...s},i)=>e.jsxs(Te,{ref:i,className:D("relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-slate-100 focus:text-slate-900 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 dark:focus:bg-slate-800 dark:focus:text-slate-50",n),checked:t,...s,children:[e.jsx("span",{className:"absolute left-2 flex h-3.5 w-3.5 items-center justify-center",children:e.jsx(Oe,{children:e.jsx(_n,{className:"h-4 w-4"})})}),r]}));xt.displayName=Te.displayName;const bt=d.forwardRef(({className:n,children:r,...t},s)=>e.jsxs(Be,{ref:s,className:D("relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-slate-100 focus:text-slate-900 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 dark:focus:bg-slate-800 dark:focus:text-slate-50",n),...t,children:[e.jsx("span",{className:"absolute left-2 flex h-3.5 w-3.5 items-center justify-center",children:e.jsx(Oe,{children:e.jsx(Sn,{className:"h-4 w-4 fill-current"})})}),r]}));bt.displayName=Be.displayName;const yt=d.forwardRef(({className:n,inset:r,...t},s)=>e.jsx(Ae,{ref:s,className:D("px-2 py-1.5 text-sm font-semibold",r&&"pl-8",n),...t}));yt.displayName=Ae.displayName;const Nt=d.forwardRef(({className:n,...r},t)=>e.jsx(Re,{ref:t,className:D("-mx-1 my-1 h-px bg-slate-100 dark:bg-slate-800",n),...r}));Nt.displayName=Re.displayName;var wt=Object.defineProperty,$=(n,r)=>wt(n,"name",{value:r,configurable:!0}),We="Avatar",[Ct,mr]=Pn(We),Y={Idle:"idle",Loading:"loading",Loaded:"loaded",Error:"error"},kt=[0,()=>{}],[vt,Ke]=Ct(We),qe=d.forwardRef($(function(r,t){const{__scopeAvatar:s,...i}=r,[p,m]=d.useState(Y.Idle),[o,u]=nn();return e.jsx(vt,{scope:s,imageLoadingStatus:p,setImageLoadingStatus:m,imageCount:o,setImageCount:u,children:e.jsx(me.span,{...i,ref:t})})},"Avatar")),jt="AvatarImage",Qe=d.forwardRef($(function(r,t){const{__scopeAvatar:s,src:i,onLoadingStatusChange:p,...m}=r,o=Ke(jt,s);o.setImageCount;const u=en(i,{referrerPolicy:m.referrerPolicy,crossOrigin:m.crossOrigin,loadingStatus:o.imageLoadingStatus,setLoadingStatus:o.setImageLoadingStatus}),g=Dn(y=>{p==null||p(y)}),l=d.useRef(u);return Ue(()=>{const y=l.current;l.current=u,u!==y&&g(u)},[u,g]),u===Y.Loaded?e.jsx(me.img,{...m,ref:t,src:i}):null},"AvatarImage")),_t="AvatarFallback",Ze=d.forwardRef($(function(r,t){const{__scopeAvatar:s,delayMs:i,...p}=r,m=Ke(_t,s),[o,u]=d.useState(i===void 0);return d.useEffect(()=>{if(i!==void 0){const g=window.setTimeout(()=>u(!0),i);return()=>window.clearTimeout(g)}},[i]),o&&m.imageLoadingStatus!==Y.Loaded?e.jsx(me.span,{...p,ref:t}):null},"AvatarFallback"));function en(n,{loadingStatus:r,setLoadingStatus:t,referrerPolicy:s,crossOrigin:i}){return Ue(()=>{if(!n){t(Y.Error);return}const p=new window.Image,m=$(u=>{const g=u.currentTarget;t(de(g))},"handleLoad"),o=$(()=>t(Y.Error),"handleError");return p.addEventListener("load",m),p.addEventListener("error",o),s&&(p.referrerPolicy=s),p.crossOrigin=i??null,p.src=n,t(de(p)),()=>{p.removeEventListener("load",m),p.removeEventListener("error",o),t(Y.Idle)}},[n,i,s,t]),r}$(en,"useImageLoadingStatus");function de(n){return n.complete?n.naturalWidth>0?Y.Loaded:Y.Error:Y.Loading}$(de,"getImageLoadingStatus");function nn(){return kt}$(nn,"useImageCount");function St(n){}$(St,"useUpdateImageCount");const tn=d.forwardRef(({className:n,...r},t)=>e.jsx(qe,{ref:t,className:D("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full",n),...r}));tn.displayName=qe.displayName;const rn=d.forwardRef(({className:n,...r},t)=>e.jsx(Qe,{ref:t,className:D("aspect-square h-full w-full",n),...r}));rn.displayName=Qe.displayName;const sn=d.forwardRef(({className:n,...r},t)=>e.jsx(Ze,{ref:t,className:D("flex h-full w-full items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800",n),...r}));sn.displayName=Ze.displayName;const Pt=({username:n,fallback:r,className:t,fallbackClassName:s,size:i,colorClassName:p,imageUrl:m})=>{const o=n||r;return e.jsxs(tn,{className:t,children:[e.jsx(rn,{src:m??void 0,alt:`${n||r} avatar`,className:"object-cover"}),e.jsx(sn,{className:`${p||"bg-blue-100 text-blue-600"} ${s}`,children:o?(n||r||"").split(" ").map(u=>u[0]).join("").toUpperCase().slice(0,2):e.jsx(ze,{className:"w-1/2 h-1/2"})})]})},Dt=n=>{const r=z(),t=M(s=>s.session);return ee(["orgs","list",n||(t==null?void 0:t.account_id)],async()=>{const{data:s}=await r.get("/orgs/list",{params:n?{tscircuit_handle:n}:t!=null&&t.account_id?{account_id:t.account_id}:{}});return s.orgs},{retry:!1,refetchOnWindowFocus:!1,enabled:!!(n||t!=null&&t.account_id)})},ur=()=>{const n=M(a=>a.session),r=M(a=>a.setSession),[t,s]=d.useState(!1),i=z(),[p,m]=ne(),{data:o}=Dt(),u=o==null?void 0:o.find(a=>a.is_personal_org),g=o==null?void 0:o.filter(a=>!a.is_personal_org),l=M(a=>a.openTscircuitHandleRequiredDialog),y=()=>{m(Ve(p))},S=!!n,C=async()=>{try{await i.post("/sessions/delete")}catch(a){console.error("Error deleting session from backend:",a)}finally{r(null),s(!1),m("/")}};return S?e.jsx(e.Fragment,{children:e.jsxs(Ge,{open:t,onOpenChange:s,modal:!1,children:[e.jsx(Fe,{asChild:!0,children:e.jsx("button",{type:"button",className:"rounded-full w-fit focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary",children:e.jsx(Pt,{username:u==null?void 0:u.tscircuit_handle,imageUrl:u==null?void 0:u.avatar_url,className:"w-8 h-8 focus:outline-none focus:ring-0 !ring-0",size:40,colorClassName:"text-black"})})}),e.jsxs(he,{className:"site-header-menu ml-1 mr-1 md:ml-0 md:mr-1 !z-[1000]",side:"bottom",align:"end",sideOffset:4,children:[e.jsx(T,{asChild:!0,children:n!=null&&n.tscircuit_handle?e.jsx(R,{href:`/${n==null?void 0:n.tscircuit_handle}`,className:"cursor-pointer",onClick:()=>s(!1),children:"My Profile"}):e.jsx("span",{className:"cursor-pointer",onClick:()=>{l(),s(!1)},children:"My Profile"})}),e.jsx(T,{asChild:!0,children:e.jsx(R,{href:"/my-orders",className:"cursor-pointer",onClick:()=>s(!1),children:"My Orders"})}),e.jsx(T,{asChild:!0,children:e.jsx(R,{href:"/dashboard",className:"cursor-pointer",onClick:()=>s(!1),children:"Dashboard"})}),e.jsx(T,{asChild:!0,children:e.jsx(R,{href:"/settings",className:"cursor-pointer",onClick:()=>s(!1),children:"Settings"})}),g&&g.length>0&&e.jsxs(gt,{children:[e.jsx(He,{children:"Orgs"}),e.jsx(Je,{className:"site-header-menu",children:g.map(a=>e.jsx(T,{asChild:!0,children:e.jsx(R,{href:`/${a.tscircuit_handle}`,className:"cursor-pointer",onClick:()=>s(!1),children:a.display_name||a.tscircuit_handle||"Org"})},a.org_id))})]}),e.jsx(T,{asChild:!0,children:e.jsx(R,{href:"/orgs/new",className:"cursor-pointer",onClick:()=>s(!1),children:"Create Organization"})}),e.jsx(T,{asChild:!0,children:e.jsx(R,{href:"/",className:"cursor-pointer",onClick:a=>{a.preventDefault(),C()},children:"Sign Out"})})]})]})}):e.jsxs("div",{className:"flex items-center md:space-x-2 justify-end",children:[e.jsx(ie,{onClick:y,variant:"ghost",children:"Log In"}),e.jsx(ie,{onClick:y,children:"Get Started"})]})},It={type:"package",fsMap:{"index.tsx":`
import type { ChipProps } from "@tscircuit/props"

const pinLabels = {
  pin1: [],
  pin2: [],
  pin3: [],
  pin4: [],
  pin5: [],
  pin6: [],
  pin7: [],
  pin8: [],
} as const

export const MyChip = (props: ChipProps<typeof pinLabels>) => (
  <chip footprint="soic8" pinLabels={pinLabels} {...props} />
)
`.trim()}},Lt=`import { TYPE_C_31_M_12 as UsbC } from "./imports/TYPE_C_31_M_12"\r
import { AP2112K_3_3TRG1 as AP2112K } from "./imports/AP2112K_3_3TRG1"\r
import { ESP32_C6_WROOM_1_N8 as ESP32C6 } from "./imports/ESP32_C6_WROOM_1_N8"\r
import { HX_3x4x2_2P_1_6N_TACTILE_SWITCH as BootSwitch } from "./imports/HX_3x4x2_2P_1_6N_TACTILE_SWITCH"\r
import { LM4861MX_NOPB as LM4861 } from "./imports/LM4861MX_NOPB"\r
import { CPT_9019S_SMT_TR as Piezo } from "./imports/CPT_9019S_SMT_TR"\r
\r
// Program the ESP32-C6 using the USB-C port (J1) on the left edge of the board.\r
// Drive GPIO10 with a 4 kHz square wave to sound the passive piezo through U3.\r
export default () => (\r
  <board\r
    schMaxTraceDistance={6.5}\r
    isViaInPadAllowed\r
    width="42mm"\r
    height="30mm"\r
    schLayout={{ layoutMode: "none" }}\r
  >\r
    <BoardLayout />\r
    <schematicsheet name="Wi-Fi sounder">\r
      <net name="VBUS" isPowerNet nominalTraceWidth="0.35mm" />\r
      <net name="V3V3" isPowerNet nominalTraceWidth="0.35mm" />\r
      <net name="GND" isGroundNet />\r
      <schematicsection\r
        sectionTitleFontSize={0.23}\r
        name="usb"\r
        displayName="USB-C interface"\r
      />\r
      <schematicsection\r
        sectionTitleFontSize={0.23}\r
        name="power"\r
        displayName="3.3 V supply"\r
      />\r
      <schematicsection\r
        sectionTitleFontSize={0.23}\r
        name="radio"\r
        displayName="ESP32-C6 and boot control"\r
      />\r
      <schematicsection\r
        sectionTitleFontSize={0.23}\r
        name="audio"\r
        displayName="Piezo driver"\r
      />\r
      <UsbPort />\r
      <PowerSupply />\r
      <WifiModule />\r
      {/* Connect the far-side module ground pad to the via array under the shield. */}\r
      <trace\r
        name="GND"\r
        from="U1.GND2"\r
        to="U1.EP"\r
        thickness="0.35mm"\r
        pcbPathRelativeTo="U1"\r
        pcbPath={["U1.GND2", { x: 4.21, y: 8.255 }, "U1.EP"]}\r
      />\r
      <BootCircuit />\r
      <BuzzerAmplifier />\r
      <Piezo\r
        name="Y1"\r
        schSectionName="audio"\r
        schX={10}\r
        schY={-4.1}\r
        pcbX={15.3}\r
        pcbY={7.6}\r
      />\r
      <trace name="AUDIO_IN" from="C6.pin2" to="R7.pin1" />\r
      <trace name="PIEZO_P" from="R9.pin2" to="Y1.pin1" />\r
      <trace name="PIEZO_N" from="U3.OUT2" to="Y1.pin2" />\r
    </schematicsheet>\r
  </board>\r
)\r
\r
function UsbPort() {\r
  return (\r
    <>\r
      {/* USB 2.0 device. Connect both orientations and give each CC its own Rd. */}\r
      <UsbC\r
        name="J1"\r
        schSectionName="usb"\r
        schX={-8}\r
        schY={4}\r
        pcbX={-15.35}\r
        pcbY={-7.1}\r
        pcbRotation={270}\r
        connections={{\r
          VBUS_B: "net.VBUS",\r
          VBUS_A: "net.VBUS",\r
          GND_A: "net.GND",\r
          GND_B: "net.GND",\r
          SHIELD: "net.GND",\r
          B7_DM: "net.DM",\r
          A7_DM: "net.DM",\r
          B6_DP: "net.DP",\r
          A6_DP: "net.DP",\r
        }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R1"\r
        schSectionName="usb"\r
        schX={-4.6}\r
        schY={4.1}\r
        schRotation={180}\r
        resistance="22"\r
        footprint="0603"\r
        pcbRotation={180}\r
        pcbX={-10.4}\r
        pcbY={-6.0}\r
        connections={{ pin1: "net.USB_DM", pin2: "net.DM" }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R2"\r
        schSectionName="usb"\r
        schX={-4.6}\r
        schY={5.2}\r
        schRotation={180}\r
        resistance="22"\r
        footprint="0603"\r
        pcbRotation={180}\r
        pcbX={-10.4}\r
        pcbY={-8.0}\r
        connections={{ pin1: "net.USB_DP", pin2: "net.DP" }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R10"\r
        schSectionName="usb"\r
        schX={-4}\r
        schY={2.5}\r
        schRotation={270}\r
        resistance="5.1k"\r
        footprint="0603"\r
        pcbX={-9.2}\r
        pcbY={-11.3}\r
        connections={{ pin2: "net.GND" }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R11"\r
        schSectionName="usb"\r
        schX={-5.8}\r
        schY={2.5}\r
        schRotation={270}\r
        resistance="5.1k"\r
        footprint="0603"\r
        pcbX={-16.0}\r
        pcbY={-0.1}\r
        connections={{ pin2: "net.GND" }}\r
      />\r
      <trace name="CC1" from="J1.CC1" to="R10.pin1" />\r
      <trace name="CC2" from="J1.CC2" to="R11.pin1" />\r
    </>\r
  )\r
}\r
\r
function PowerSupply() {\r
  return (\r
    <>\r
      {/* AP2112K: 600 mA regulator. C1/C2 stabilize the LDO; C3/C4 bypass U1. */}\r
      <AP2112K\r
        name="U2"\r
        schSectionName="power"\r
        schX={5.5}\r
        schY={4.7}\r
        pcbX={-16}\r
        pcbY={4.5}\r
        pcbRotation={90}\r
        connections={{\r
          VIN: "net.VBUS",\r
          EN: "net.VBUS",\r
          GND: "net.GND",\r
          VOUT: "net.V3V3",\r
        }}\r
      />\r
      <capacitor\r
        name="C1"\r
        schSectionName="power"\r
        schX={2.7}\r
        schY={4}\r
        schRotation={270}\r
        capacitance="1uF"\r
        footprint="0603"\r
        pcbX={-17.7}\r
        pcbY={1.4}\r
        connections={{ pin1: "net.VBUS", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C2"\r
        schSectionName="power"\r
        schX={8.3}\r
        schY={4}\r
        schRotation={270}\r
        capacitance="1uF"\r
        footprint="0603"\r
        pcbRotation={180}\r
        pcbX={-18.2}\r
        pcbY={7.9}\r
        connections={{ pin1: "net.V3V3", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C3"\r
        schSectionName="radio"\r
        schX={-2.3}\r
        schY={-1.8}\r
        schRotation={270}\r
        capacitance="10uF"\r
        footprint="0805"\r
        pcbX={-16}\r
        pcbY={12.1}\r
        connections={{ pin1: "net.V3V3", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C4"\r
        schSectionName="radio"\r
        schX={-1.1}\r
        schY={-1.8}\r
        schRotation={270}\r
        capacitance="100nF"\r
        footprint="0603"\r
        pcbX={-12.5}\r
        pcbY={12.1}\r
        connections={{ pin1: "net.V3V3", pin2: "net.GND" }}\r
      />\r
    </>\r
  )\r
}\r
\r
// Only the antenna overhangs the top edge. All 29 pins land on the PCB.\r
function WifiModule() {\r
  return (\r
    <ESP32C6\r
      name="U1"\r
      schSectionName="radio"\r
      schX={-4.6}\r
      schY={-4}\r
      pcbX={-0.5}\r
      pcbY={5.25}\r
      connections={{\r
        VDD: "net.V3V3",\r
        GND1: "net.GND",\r
        EP: "net.GND",\r
        EN: "net.CHIP_EN",\r
        IO9: "net.BOOT",\r
        IO8: "net.STRAP8",\r
        IO12: "net.USB_DM",\r
        IO13: "net.USB_DP",\r
        IO10: "net.TONE",\r
      }}\r
      allowOffBoard\r
    />\r
  )\r
}\r
\r
function BootCircuit() {\r
  return (\r
    <>\r
      {/* Power-on reset and boot straps. Hold BOOT while plugging in USB for the ROM loader. */}\r
      <resistor\r
        symbolName="resistor"\r
        name="R3"\r
        schSectionName="radio"\r
        schX={-10}\r
        schY={-2.5}\r
        schRotation={270}\r
        resistance="10k"\r
        footprint="0603"\r
        pcbX={-13}\r
        pcbY={9.0}\r
        connections={{ pin1: "net.V3V3", pin2: "net.CHIP_EN" }}\r
      />\r
      <capacitor\r
        name="C5"\r
        schSectionName="radio"\r
        schX={-10}\r
        schY={-5.5}\r
        schRotation={270}\r
        capacitance="1uF"\r
        footprint="0603"\r
        pcbX={-13}\r
        pcbY={7.0}\r
        connections={{ pin1: "net.CHIP_EN", pin2: "net.GND" }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R4"\r
        schSectionName="radio"\r
        schX={-8.2}\r
        schY={-2.5}\r
        schRotation={270}\r
        resistance="10k"\r
        footprint="0603"\r
        pcbX={15.5}\r
        pcbY={-5.2}\r
        connections={{ pin1: "net.V3V3", pin2: "net.BOOT" }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R5"\r
        schSectionName="radio"\r
        schX={-7.2}\r
        schY={-2.5}\r
        schRotation={270}\r
        resistance="10k"\r
        footprint="0603"\r
        pcbX={-12.8}\r
        pcbY={1.45}\r
        connections={{ pin1: "net.V3V3", pin2: "net.STRAP8" }}\r
      />\r
      <BootSwitch\r
        name="SW1"\r
        schSectionName="radio"\r
        schX={-8.2}\r
        schY={-5.5}\r
        schRotation={270}\r
        pcbX={14.5}\r
        pcbY={-0.6}\r
        connections={{ pin1: "net.BOOT", pin2: "net.GND" }}\r
      />\r
    </>\r
  )\r
}\r
\r
function BuzzerAmplifier() {\r
  return (\r
    <>\r
      {/* LM4861 bridge amplifier. Differential gain = 2 × R8/R7 = 2.\r
          C6 blocks GPIO DC. R9 isolates the capacitive load from the output. */}\r
      <LM4861\r
        name="U3"\r
        schSectionName="audio"\r
        schX={5.3}\r
        schY={-4.3}\r
        pcbX={4}\r
        pcbY={-7.85}\r
        connections={{\r
          VDD: "net.VBUS",\r
          GND: "net.GND",\r
          SHDN: "net.GND",\r
          IN_N: "net.SUM",\r
          OUT1: "net.OUT1",\r
          BYP: "net.BIAS",\r
          IN_P: "net.BIAS",\r
        }}\r
      />\r
      <capacitor\r
        name="C6"\r
        schSectionName="audio"\r
        schX={1}\r
        schY={-4.1}\r
        connections={{ pin1: "net.TONE" }}\r
        capacitance="330nF"\r
        footprint="0603"\r
        pcbX={-7.25}\r
        pcbY={-7.2}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R7"\r
        connections={{ pin2: "net.SUM" }}\r
        schSectionName="audio"\r
        schX={2.6}\r
        schY={-4.1}\r
        resistance="20k"\r
        footprint="0603"\r
        pcbX={-1}\r
        pcbY={-11.85}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R8"\r
        connections={{ pin1: "net.SUM", pin2: "net.OUT1" }}\r
        schSectionName="audio"\r
        schX={5.3}\r
        schY={-2.2}\r
        resistance="20k"\r
        footprint="0603"\r
        pcbX={8.5}\r
        pcbY={-9.35}\r
        pcbRotation={90}\r
      />\r
      <capacitor\r
        name="C7"\r
        schSectionName="audio"\r
        schX={3.3}\r
        schY={-5.8}\r
        schRotation={270}\r
        capacitance="1uF"\r
        footprint="0603"\r
        pcbX={3.0}\r
        pcbY={-12.75}\r
        connections={{ pin1: "net.BIAS", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C8"\r
        schSectionName="audio"\r
        schX={7.8}\r
        schY={-6.65}\r
        schRotation={270}\r
        capacitance="100nF"\r
        footprint="0603"\r
        pcbX={10.9}\r
        pcbY={-7.3}\r
        connections={{ pin1: "net.VBUS", pin2: "net.GND" }}\r
      />\r
      <resistor\r
        symbolName="resistor"\r
        name="R9"\r
        connections={{ pin1: "net.OUT1" }}\r
        schSectionName="audio"\r
        schX={8.1}\r
        schY={-3.8}\r
        resistance="100"\r
        footprint="0603"\r
        pcbX={12.3}\r
        pcbY={-5.0}\r
      />\r
    </>\r
  )\r
}\r
\r
function BoardLayout() {\r
  return (\r
    <>\r
      {/* Keep copper back from the edge beneath the start of the antenna. */}\r
      <keepout\r
        shape="rect"\r
        pcbX={-0.5}\r
        pcbY={14.8}\r
        width={19.5}\r
        height={0.4}\r
        excludeRefs={[".U1"]}\r
        layers={["top", "bottom"]}\r
      />\r
      <copperpour\r
        layer="bottom"\r
        connectsTo="net.GND"\r
        clearance="0.25mm"\r
        coveredWithSolderMask\r
      />\r
      <silkscreentext\r
        text="Wi-Fi Sounder"\r
        pcbX={13.4}\r
        pcbY={-12.8}\r
        fontSize={1.5}\r
      />\r
      <silkscreentext text="BOOT" pcbX={14.5} pcbY={-3.2} fontSize={0.9} />\r
      <silkscreentext\r
        text="J1 USB-C"\r
        pcbX={-15.5}\r
        pcbY={-13.6}\r
        fontSize={1.1}\r
      />\r
      <silkscreentext text="PIEZO" pcbX={15.3} pcbY={13.4} fontSize={0.9} />\r
    </>\r
  )\r
}\r
`,Rt=`import type { ConnectorProps } from "@tscircuit/props"\r
\r
const pinLabels = {\r
  pin1: "SHIELD",\r
  pin2: "SBU2",\r
  pin3: "CC1",\r
  pin4: "B7_DM",\r
  pin5: "A6_DP",\r
  pin6: "A7_DM",\r
  pin7: "B6_DP",\r
  pin8: "SBU1",\r
  pin9: "CC2",\r
  pin10: "GND_A",\r
  pin11: "GND_B",\r
  pin12: "VBUS_B",\r
  pin13: "VBUS_A",\r
} as const\r
\r
export const TYPE_C_31_M_12 = (props: ConnectorProps) => (\r
  <connector\r
    pinLabels={pinLabels}\r
    manufacturerPartNumber="TYPE-C-31-M-12"\r
    supplierPartNumbers={{ jlcpcb: ["C165948"] }}\r
    footprint={usbFootprint}\r
    schWidth={1.8}\r
    schPinArrangement={{\r
      leftSide: {\r
        pins: [13, 12, 10, 11, 1, 2, 8],\r
        direction: "top-to-bottom",\r
      },\r
      rightSide: { pins: [5, 7, 6, 4, 3, 9], direction: "top-to-bottom" },\r
    }}\r
    noConnect={["SBU1", "SBU2"]}\r
    pinAttributes={{\r
      VBUS_A: { providesPower: true, providesVoltage: "5V" },\r
      GND_A: { providesGround: true },\r
    }}\r
    cadModel={{\r
      objUrl:\r
        "/api/easyeda_models/assets/C165948.obj?uuid=617b05f9bba7410b96c001093d8189e4",\r
      stepUrl:\r
        "/api/easyeda_models/assets/C165948.step?uuid=617b05f9bba7410b96c001093d8189e4",\r
      pcbRotationOffset: 180,\r
      modelOriginPosition: {\r
        x: 0,\r
        y: -2.7500289000000517,\r
        z: 0.000010999999999872223,\r
      },\r
    }}\r
    {...props}\r
  />\r
)\r
\r
const usbFootprint = (\r
  <footprint insertionDirection="from_bottom">\r
    <hole pcbX={-2.9} pcbY={0.906} diameter={0.6} />\r
    <hole pcbX={2.9} pcbY={0.906} diameter={0.6} />\r
    {[-4.325, 4.325].map((x) => (\r
      <UsbShellTabs key={x} x={x} />\r
    ))}\r
    {[\r
      -1.75, -1.25, -0.75, -0.25, 0.25, 0.75, 1.25, 1.75, -3.2, 3.2, 2.4, -2.4,\r
    ].map((x, i) => (\r
      <UsbContact key={i} pin={i + 2} x={x} />\r
    ))}\r
    <courtyardrect width={10.35} height={8.674} pcbY={-1.263} />\r
  </footprint>\r
)\r
function UsbShellTabs({ x }: { x: number }) {\r
  return (\r
    <>\r
      <platedhole\r
        portHints={["pin1"]}\r
        pcbX={x}\r
        pcbY={1.406}\r
        shape="pill"\r
        holeWidth={0.8}\r
        holeHeight={1.5}\r
        outerWidth={1.2}\r
        outerHeight={2}\r
      />\r
      <platedhole\r
        portHints={["pin1"]}\r
        pcbX={x}\r
        pcbY={-2.774}\r
        shape="pill"\r
        holeWidth={0.8}\r
        holeHeight={1.2}\r
        outerWidth={1.2}\r
        outerHeight={1.8}\r
      />\r
    </>\r
  )\r
}\r
function UsbContact({ pin, x }: { pin: number; x: number }) {\r
  return (\r
    <smtpad\r
      portHints={["pin" + pin]}\r
      shape="rect"\r
      pcbX={x}\r
      pcbY={2.174}\r
      width={pin < 10 ? 0.3 : 0.6}\r
      height={1.3}\r
    />\r
  )\r
}\r
`,Mt=`import type { ChipProps } from "@tscircuit/props"\r
\r
const pinLabels = {\r
  pin1: ["VIN"],\r
  pin2: ["GND"],\r
  pin3: ["EN"],\r
  pin4: ["NC"],\r
  pin5: ["VOUT"],\r
} as const\r
\r
const pinAttributes = {\r
  pin1: {\r
    isInput: true,\r
    requiresPower: true,\r
    mustBeConnected: true,\r
    shouldHaveDecouplingCapacitor: true,\r
    recommendedDecouplingCapacitorCapacitance: "1uF",\r
  },\r
  pin2: { requiresGround: true, mustBeConnected: true },\r
  pin4: { doNotConnect: true },\r
  pin5: {\r
    isOutput: true,\r
    providesPower: true,\r
    providesVoltage: "3.3V",\r
    shouldHaveDecouplingCapacitor: true,\r
    recommendedDecouplingCapacitorCapacitance: "1uF",\r
  },\r
  pin3: { isInput: true },\r
} satisfies NonNullable<ChipProps["pinAttributes"]>\r
\r
export const AP2112K_3_3TRG1 = (props: ChipProps<typeof pinLabels>) => {\r
  return (\r
    <chip\r
      pinLabels={pinLabels}\r
      pinAttributes={pinAttributes}\r
      supplierPartNumbers={{\r
        jlcpcb: ["C51118"],\r
      }}\r
      manufacturerPartNumber="AP2112K-3.3TRG1"\r
      footprint="sot23_5"\r
      cadModel={{\r
        objUrl:\r
          "/api/easyeda_models/assets/C51118.obj?uuid=6d166d1d6c064b99aa79465714e989c1",\r
        stepUrl:\r
          "/api/easyeda_models/assets/C51118.step?uuid=6d166d1d6c064b99aa79465714e989c1",\r
        pcbRotationOffset: -90,\r
        modelOriginPosition: { x: -0.000012700000070253736, y: 0, z: -0.15 },\r
      }}\r
      schPinArrangement={{\r
        leftSide: { pins: [1, 3], direction: "top-to-bottom" },\r
        rightSide: { pins: [5, 4], direction: "top-to-bottom" },\r
        bottomSide: { pins: [2], direction: "left-to-right" },\r
      }}\r
      noConnect={["NC"]}\r
      {...props}\r
    />\r
  )\r
}\r
`,Et=`import type { ChipProps } from "@tscircuit/props"\r
\r
const pinLabels = {\r
  pin1: "GND1",\r
  pin2: "VDD",\r
  pin3: "EN",\r
  pin4: "IO4",\r
  pin5: "IO5",\r
  pin6: "IO6",\r
  pin7: "IO7",\r
  pin8: "IO0",\r
  pin9: "IO1",\r
  pin10: "IO8",\r
  pin11: "IO10",\r
  pin12: "IO11",\r
  pin13: "IO12",\r
  pin14: "IO13",\r
  pin15: "IO9",\r
  pin16: "IO18",\r
  pin17: "IO19",\r
  pin18: "IO20",\r
  pin19: "IO21",\r
  pin20: "IO22",\r
  pin21: "IO23",\r
  pin22: "NC",\r
  pin23: "IO15",\r
  pin24: "RXD0",\r
  pin25: "TXD0",\r
  pin26: "IO3",\r
  pin27: "IO2",\r
  pin28: "GND2",\r
  pin29: "EP",\r
} as const\r
\r
export const ESP32_C6_WROOM_1_N8 = (props: ChipProps<typeof pinLabels>) => (\r
  <chip\r
    pinLabels={pinLabels}\r
    manufacturerPartNumber="ESP32-C6-WROOM-1-N8"\r
    supplierPartNumbers={{ jlcpcb: ["C5366877"] }}\r
    footprint={wifiFootprint}\r
    schPinArrangement={{\r
      leftSide: { pins: [3, 15, 10, 13, 14], direction: "top-to-bottom" },\r
      rightSide: { pins: [11, 1, 28, 29], direction: "top-to-bottom" },\r
      topSide: { pins: [2], direction: "left-to-right" },\r
    }}\r
    internallyConnectedPins={[["GND1", "GND2", "EP"]]}\r
    noConnect={["NC"]}\r
    pinAttributes={{\r
      VDD: { requiresPower: true, requiresVoltage: "3.3V" },\r
      GND1: { requiresGround: true },\r
      GND2: { requiresGround: true },\r
      EP: { requiresGround: true },\r
      IO10: { isGpio: true },\r
    }}\r
    cadModel={{\r
      stepUrl:\r
        "/api/espressif/kicad-libraries/d5b68fd9269c639b3a60681e00b91df33b4db4a3/3dmodels/espressif.3dshapes/ESP32-C6-WROOM-1.STEP",\r
      modelOriginPosition: { x: 9, y: 9.75, z: 0 },\r
    }}\r
    {...props}\r
  />\r
)\r
\r
function CastellatedPad({ pin }: { pin: number }) {\r
  const left = pin <= 14\r
  return (\r
    <smtpad\r
      portHints={["pin" + pin]}\r
      shape="rect"\r
      width={1.5}\r
      height={0.9}\r
      pcbX={left ? -8.75 : 8.75}\r
      pcbY={left ? 8.255 - (pin - 1) * 1.27 : -8.255 + (pin - 15) * 1.27}\r
    />\r
  )\r
}\r
\r
const wifiFootprint = (\r
  <footprint>\r
    {Array.from({ length: 28 }, (_, i) => (\r
      <CastellatedPad key={i} pin={i + 1} />\r
    ))}\r
    {/* Espressif splits exposed pad 29 into nine grounded lands. */}\r
    {Array.from({ length: 9 }, (_, i) => (\r
      <ExposedGroundPad\r
        key={i}\r
        x={-2.755 + 1.25 * (i % 3)}\r
        y={1.29 + 1.25 * Math.floor(i / 3)}\r
      />\r
    ))}\r
    <silkscreenrect pcbY={3} width={18} height={25.5} />\r
    <courtyardrect pcbY={3} width={19.5} height={26.1} />\r
  </footprint>\r
)\r
function ExposedGroundPad({ x, y }: { x: number; y: number }) {\r
  return (\r
    <>\r
      <smtpad\r
        portHints={["pin29"]}\r
        shape="rect"\r
        pcbX={x}\r
        pcbY={y}\r
        width={0.8}\r
        height={0.8}\r
      />\r
      <via\r
        connectsTo="net.GND"\r
        pcbX={x}\r
        pcbY={y}\r
        holeDiameter={0.3}\r
        outerDiameter={0.6}\r
        tented="bottom_tented"\r
      />\r
    </>\r
  )\r
}\r
`,Tt=`import type { PushButtonProps } from "@tscircuit/props"\r
\r
const pinLabels = {\r
  pin1: ["pin1"],\r
  pin2: ["pin2"],\r
} as const\r
\r
export const HX_3x4x2_2P_1_6N_TACTILE_SWITCH = (\r
  props: PushButtonProps<typeof pinLabels>,\r
) => {\r
  const { name = "SW1", ...restProps } = props\r
\r
  return (\r
    <pushbutton\r
      name={name}\r
      pinLabels={pinLabels}\r
      supplierPartNumbers={{\r
        jlcpcb: ["C49234124"],\r
      }}\r
      manufacturerPartNumber="HX 3x4x2-2P-1.6N TACTILE SWITCH"\r
      footprint="smdpads2_p4.318mm_pw1.3mm_ph1.7mm_cyw6.118mm_cyh3.4mm"\r
      cadModel={{\r
        objUrl:\r
          "/api/easyeda_models/assets/C49234124.obj?uuid=167cb812923f4f7cbb49e982a3bb3b9d",\r
        stepUrl:\r
          "/api/easyeda_models/assets/C49234124.step?uuid=167cb812923f4f7cbb49e982a3bb3b9d",\r
        pcbRotationOffset: 0,\r
        modelOriginPosition: { x: 0, y: 0.000012699999956566899, z: -0.01 },\r
      }}\r
      {...restProps}\r
    />\r
  )\r
}\r
`,Ot=`import type { ChipProps } from "@tscircuit/props"\r
\r
const pinLabels = {\r
  pin1: ["SHDN", "SHUTDOWN"],\r
  pin2: ["BYP", "BYPASS"],\r
  pin3: ["IN_P", "IN_POS"],\r
  pin4: ["IN_N", "IN_NEG"],\r
  pin5: ["OUT1", "VO1"],\r
  pin6: ["VDD"],\r
  pin7: ["GND"],\r
  pin8: ["OUT2", "VO2"],\r
} as const\r
\r
const pinAttributes = {\r
  pin6: { requiresPower: true },\r
  pin7: { requiresGround: true },\r
} as const\r
\r
export const LM4861MX_NOPB = (props: ChipProps<typeof pinLabels>) => {\r
  return (\r
    <chip\r
      pinLabels={pinLabels}\r
      pinAttributes={pinAttributes}\r
      supplierPartNumbers={{\r
        jlcpcb: ["C7958"],\r
      }}\r
      manufacturerPartNumber="LM4861MX/NOPB"\r
      footprint="soic8_w7mm_pl1.8mm_pw0.59mm_p1.27mm_widthincludeslegs"\r
      cadModel={{\r
        objUrl:\r
          "/api/easyeda_models/assets/C7958.obj?uuid=ec3b9f9b31a74655be3e55848dbee9c1",\r
        stepUrl:\r
          "/api/easyeda_models/assets/C7958.step?uuid=ec3b9f9b31a74655be3e55848dbee9c1",\r
        pcbRotationOffset: -90,\r
        modelOriginPosition: { x: -0.000012700000070253736, y: 0, z: 0 },\r
      }}\r
      schWidth={1.7}\r
      schPinArrangement={{\r
        leftSide: { pins: [4, 3, 2], direction: "top-to-bottom" },\r
        rightSide: { pins: [5, 8], direction: "top-to-bottom" },\r
        bottomSide: { pins: [1, 7, 6], direction: "left-to-right" },\r
      }}\r
      {...props}\r
    />\r
  )\r
}\r
`,Bt=`import type { ResonatorProps } from "@tscircuit/props"\r
\r
export const CPT_9019S_SMT_TR = (\r
  props: Omit<ResonatorProps, "frequency" | "loadCapacitance">,\r
) => (\r
  <resonator\r
    manufacturerPartNumber="CPT-9019S-SMT-TR"\r
    supplierPartNumbers={{ jlcpcb: ["C95163"] }}\r
    frequency="4kHz"\r
    pinVariant="no_ground"\r
    loadCapacitance="12nF"\r
    displayName="4 kHz piezo"\r
    footprint="smdpads2_p8mm_pw1.6mm_ph3.8mm_cyw10.1mm_cyh9.5mm"\r
    cadModel={{\r
      objUrl:\r
        "/api/easyeda_models/assets/C95163.obj?uuid=d00722379e0c4827877668a7a84ec15f",\r
      stepUrl:\r
        "/api/easyeda_models/assets/C95163.step?uuid=d00722379e0c4827877668a7a84ec15f",\r
      pcbRotationOffset: 180,\r
      modelOriginPosition: { x: 0, y: 0, z: 0 },\r
    }}\r
    symbol={\r
      <symbol>\r
        <port\r
          pinNumber={1}\r
          name="pin1"\r
          direction="left"\r
          schX={-0.55}\r
          schY={0.3}\r
          schStemLength={0.35}\r
        />\r
        <port\r
          pinNumber={2}\r
          name="pin2"\r
          direction="left"\r
          schX={-0.55}\r
          schY={-0.3}\r
          schStemLength={0.35}\r
        />\r
        <schematicpath\r
          points={[\r
            { x: -0.2, y: -0.35 },\r
            { x: -0.2, y: 0.35 },\r
            { x: 0.1, y: 0.35 },\r
            { x: 0.4, y: 0.45 },\r
            { x: 0.4, y: -0.45 },\r
            { x: 0.1, y: -0.35 },\r
            { x: -0.2, y: -0.35 },\r
          ]}\r
        />\r
        <schematictext\r
          text="{NAME}"\r
          schX={0}\r
          schY={0.6}\r
          anchor="bottom_center"\r
          fontSize={0.18}\r
        />\r
        <schematictext\r
          text="4 kHz piezo"\r
          schX={0}\r
          schY={-0.65}\r
          anchor="top_center"\r
          fontSize={0.18}\r
        />\r
      </symbol>\r
    }\r
    {...props}\r
  />\r
)\r
`,an={type:"board",fsMap:{"index.tsx":Lt,"imports/TYPE_C_31_M_12.tsx":Rt,"imports/AP2112K_3_3TRG1.tsx":Mt,"imports/ESP32_C6_WROOM_1_N8.tsx":Et,"imports/HX_3x4x2_2P_1_6N_TACTILE_SWITCH.tsx":Tt,"imports/LM4861MX_NOPB.tsx":Ot,"imports/CPT_9019S_SMT_TR.tsx":Bt}},At={type:"board",fsMap:{"index.tsx":`
export default () => (
  <board schMaxTraceDistance={10} routingDisabled>
    <voltagesource name="V1" voltage="5V" />
    <resistor name="R_base" resistance="10k" schY={2} />
    <switch name="SW1" simSwitchFrequency="1kHz" schX={1.5} schY={2} />
    <transistor
      name="Q1"
      type="npn"
      footprint="sot23"
      schX={2}
      schY={0.3}
      schRotation={180}
    />
    <resistor name="R_collector" resistance="10k" schY={-2} />

    <trace from=".V1 > .pin1" to=".R_base > .pin1" />
    <trace from=".R_base > .pin2" to=".SW1 > .pin1" />
    <trace from=".SW1 > .pin2" to=".Q1 > .base" />
    <trace from=".V1 > .pin1" to=".R_collector > .pin1" />
    <trace from=".R_collector > .pin2" to=".Q1 > .collector" />

    <trace from=".Q1 > .emitter" to=".V1 > .pin2" />

    <voltageprobe name="VP_COLLECTOR" connectsTo=".R_collector > .pin2" />

    <analogsimulation duration="4ms" timePerStep="1us" spiceEngine="ngspice" />
  </board>
)
`.trim()}},Ut={type:"board",fsMap:{"index.tsx":`
import { SmdUsbC } from "@tsci/seveibar.smd-usb-c"
import { RedLed } from "@tsci/seveibar.red-led"
import { A555Timer } from "@tsci/seveibar.a555timer"

export const MyBlinkingLedCircuit = () => {
  return (
    <board width="30mm" height="30mm" schAutoLayoutEnabled>
      <SmdUsbC name="USBC" pcbX={-10} pcbY={-10} />
      <A555Timer
        name="B1"
      />
      <resistor name="R1" resistance="1K" footprint="0805" pcbX={-8} pcbY={8} />
      <resistor
        name="R2"
        resistance="470K"
        footprint="0805"
        pcbX={0}
        pcbY={-8}
      />
      <resistor
        name="R3"
        resistance="1k"
        footprint="0805"
        pcbX={2.5}
        pcbY={8}
      />
    
      <capacitor
        name="C1"
        capacitance="1uF"
        footprint="0805"
        pcbX={-2.5}
        pcbY={8}
      />
      
      <RedLed name="LED" pcbX={5} pcbY={10} />
      
      <trace from=".USBC > .VBUS1" to=".R1 > .left" />
      <trace from=".R1 > .right" to=".R2 > .left" />
      <trace from=".R2 > .right" to=".C1 > .left" />
      <trace from=".C1 > .right" to=".USBC > .GND1" />
      <trace from=".B1 > .pin7" to=".R1 > .right" /> 
      <trace from=".B1 > .pin6" to=".R2 > .right" />
      <trace from=".B1 > .pin2" to=".R2 > .right" />
      <trace from=".B1 > .pin3" to=".R3 > .left" />
      <trace from=".R3 > .right" to=".LED > .pos" />
    </board>
  )
}
`.trim()}},Yt={type:"board",fsMap:{"index.tsx":`
import { RedLed } from "@tsci/seveibar.red-led"
import { PushButton } from "@tsci/seveibar.push-button"
import { SmdUsbC } from "@tsci/seveibar.smd-usb-c"

export default () => {
  return (
    <board width="12mm" height="30mm" schAutoLayoutEnabled>
      <SmdUsbC name="USBC" pcbY={-10} />
      <RedLed name="LED" pcbY={12} />
      <PushButton name="SW1" pcbY={0} />
      <resistor name="R1" footprint="0603" resistance="1k" pcbY={7} />

      {/* USBC Power Connections */}
      <trace from="USBC.GND1" to="net.GND" />
      <trace from="USBC.GND2" to="net.GND" />
      <trace from="USBC.VBUS1" to="net.VBUS" />
      <trace from="USBC.VBUS2" to="net.VBUS" />
      
      <trace from="LED.neg" to="net.GND" />
      <trace from=".R1 > .neg" to="LED.pos" />
      
      <trace from="SW1.pin2" to="R1.pos" />
      <trace from="SW1.pin3" to="net.VBUS" />
    </board>
  )
}`.trim()}},$t=[{name:"New Board",templateKey:"blank-circuit-board",badgeColor:"bg-blue-500",type:"board"},{name:"New Chip Component",templateKey:"blank-chip-component",badgeColor:"bg-green-500",type:"package"},{name:"New Simulation",templateKey:"analog-simulation",badgeColor:"bg-orange-500",type:"board"}],ve={"blank-circuit-board":an,"blank-chip-component":It,"analog-simulation":At,"blinking-led-board":Ut,"usb-c-led-flashlight":Yt},hr=n=>n&&ve[n]?ve[n]:an;function fr(){const[n,r]=d.useState(!1);return e.jsxs(Ge,{open:n,onOpenChange:r,modal:!1,children:[e.jsx(Fe,{asChild:!0,children:e.jsxs(ie,{size:"sm",variant:"default",className:"bg-blue-600 hover:bg-blue-700 text-sm",children:["New ",e.jsx(Ye,{className:"ml-1 h-4 w-4"})]})}),e.jsxs(he,{className:"site-header-menu w-fit",side:"bottom",align:"start",sideOffset:4,children:[e.jsx(T,{asChild:!0,children:e.jsxs(R,{href:"/quickstart",className:"flex items-center cursor-pointer",onClick:()=>r(!1),children:[e.jsx(rt,{className:"mr-2 h-3 w-3"}),"Quickstart Templates"]})}),$t.map(t=>e.jsx(T,{asChild:!0,children:e.jsxs("a",{href:`/editor?template=${t.templateKey}`,className:"flex items-center cursor-pointer",onClick:()=>r(!1),children:[e.jsx("span",{className:`w-2 h-2 rounded-full mr-2 ${t.badgeColor}`}),t.name]})},t.templateKey)),e.jsx(T,{asChild:!0,children:e.jsxs(R,{href:"/quickstart",className:"flex items-center cursor-pointer",onClick:()=>r(!1),children:[e.jsx(In,{className:"mr-2 h-3 w-3"}),"Import Part"]})})]})]})}const on=d.forwardRef(({className:n,type:r,...t},s)=>e.jsx("input",{type:r,className:D("flex h-9 w-full rounded-md border border-slate-200 bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-slate-950 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-950 disabled:cursor-not-allowed disabled:opacity-50",n),ref:s,...t}));on.displayName="Input";const Vt=Ln("relative w-full rounded-lg border border-slate-200 px-4 py-3 text-sm [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-slate-950 [&>svg~*]:pl-7 dark:border-slate-800 dark:[&>svg]:text-slate-50",{variants:{variant:{default:"bg-white text-slate-950 dark:bg-slate-950 dark:text-slate-50",destructive:"border-red-500/50 text-red-500 dark:border-red-500 [&>svg]:text-red-500 dark:border-red-900/50 dark:text-red-900 dark:dark:border-red-900 dark:[&>svg]:text-red-900"}},defaultVariants:{variant:"default"}}),cn=d.forwardRef(({className:n,variant:r,...t},s)=>e.jsx("div",{ref:s,role:"alert",className:D(Vt({variant:r}),n),...t}));cn.displayName="Alert";const Xt=d.forwardRef(({className:n,...r},t)=>e.jsx("h5",{ref:t,className:D("mb-1 font-medium leading-none tracking-tight",n),...r}));Xt.displayName="AlertTitle";const zt=d.forwardRef(({className:n,...r},t)=>e.jsx("div",{ref:t,className:D("text-sm [&_p]:leading-relaxed",n),...r}));zt.displayName="AlertDescription";const Gt=({shouldOpenInNewTab:n,href:r,className:t,onClick:s,children:i})=>n?e.jsx("a",{href:r,target:"_blank",rel:"noopener noreferrer",className:t,onClick:s,children:i}):e.jsx(R,{onClick:s,className:t,href:r,children:i}),gr=({onResultsFetched:n,autofocus:r=!1,closeOnClick:t})=>{const[s,i]=d.useState(""),[p,m]=d.useState(!1),[o,u]=d.useState(-1),g=z(),l=d.useRef(null),y=d.useRef(null),[S,C]=ne(),{data:a,isLoading:k}=ee(["packageSearch",s],async()=>{if(!s)return[];const{data:h}=await g.post("/packages/search",{query:s});return n&&n(h.packages),h.packages},{enabled:!!s});d.useEffect(()=>{u(-1)},[a]);const b=h=>{h.preventDefault(),s.trim()&&C(`/search?q=${encodeURIComponent(s.trim())}`)};d.useEffect(()=>{var h;r&&((h=y.current)==null||h.focus())},[]),d.useEffect(()=>{var w;if(o<0)return;const h=(w=l.current)==null?void 0:w.querySelectorAll("li"),N=h==null?void 0:h[o];N==null||N.scrollIntoView({block:"nearest"})},[o]),d.useEffect(()=>{const h=w=>{l.current&&!l.current.contains(w.target)&&m(!1)},N=w=>{w.key==="Escape"&&(m(!1),t&&t())};return document.addEventListener("mousedown",h),document.addEventListener("keydown",N),()=>{document.removeEventListener("mousedown",h),document.removeEventListener("keydown",N)}},[t]);const j=S==="/editor"||S==="/ai",_=S==="/editor"||S==="/ai";return e.jsxs("form",{onSubmit:b,autoComplete:"off",className:"relative w-44",children:[e.jsx(on,{autoComplete:"off",spellCheck:!1,autoCorrect:"off",autoCapitalize:"off",ref:y,type:"search","aria-autocomplete":"none",placeholder:"Search",className:"pl-4 focus:border-blue-500 placeholder-gray-400 text-sm select-none",value:s,onChange:h=>{i(h.target.value),m(!!h.target.value)},onKeyDown:h=>{if(h.key==="Backspace"&&!s&&t){t();return}if(a){if(h.key==="ArrowDown")h.preventDefault(),m(!0),u(N=>Math.min(N+1,a.length-1));else if(h.key==="ArrowUp")h.preventDefault(),u(N=>Math.max(N-1,0));else if(h.key==="Enter"&&o>=0){h.preventDefault();const N=a[o];if(N){const w=_?`/editor?package_id=${N.package_id}`:`/${N.name}`;j?window.open(w,"_blank"):C(w),m(!1),t&&t()}}}},"aria-label":"Search packages",role:"searchbox"}),k&&e.jsx("div",{style:{zIndex:ye.searchDropdown},className:"absolute top-full w-lg left-0 right-0 mt-1 bg-white shadow-lg rounded-lg border w-80 grid place-items-center py-4 p-3",children:e.jsxs("div",{className:"flex items-center space-x-2",children:[e.jsx("div",{className:"w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"}),e.jsx("span",{className:"text-gray-600 text-sm",children:"Searching..."})]})}),p&&a&&e.jsx("div",{ref:l,style:{zIndex:ye.searchDropdown},className:"absolute top-full md:left-0 right-0 no-scrollbar mt-2 bg-white shadow-lg rounded-md w-80 max-h-screen overflow-y-auto overflow-x-visible",children:a.length>0?e.jsx("ul",{className:"divide-y divide-gray-200 no-scrollbar",children:a.map((h,N)=>{const w=h.latest_pcb_preview_image_url??h.latest_cad_preview_image_url??h.latest_sch_preview_image_url??void 0,E=!!w;return e.jsx("li",{className:D("p-2 hover:bg-gray-50",N===o&&"bg-gray-100"),children:e.jsxs(Gt,{href:_?`/editor?package_id=${h.package_id}`:`/${h.name}`,shouldOpenInNewTab:j,className:"flex",onClick:()=>{m(!1),t&&t()},children:[e.jsxs("div",{className:"w-12 h-12 overflow-hidden mr-2 flex-shrink-0 rounded-sm bg-gray-50 border flex items-center justify-center",children:[E?e.jsx("img",{src:w,alt:`PCB preview for ${h.name}`,draggable:!1,className:"w-12 h-12 object-contain p-1 scale-[4] rotate-45",onError:V=>{var G,W;V.currentTarget.style.display="none",(G=V.currentTarget.nextElementSibling)==null||G.classList.remove("hidden"),(W=V.currentTarget.nextElementSibling)==null||W.classList.add("flex")}}):null,e.jsx("div",{className:`w-12 h-12 ${E?"hidden":"flex"} items-center justify-center`,children:e.jsx(De,{className:"w-6 h-6 text-gray-300"})})]}),e.jsxs("div",{className:"flex-grow",children:[e.jsx("div",{className:"font-medium text-blue-600 break-words text-xs",children:h.name}),(h.description||h.ai_description)&&e.jsx("div",{className:"text-xs text-gray-500 break-words h-8 overflow-hidden",children:h.description||h.ai_description})]})]})},h.package_id)})}):e.jsxs(cn,{variant:"default",className:"p-4 text-center",children:['No results found for "',s,'"']})})]})},xr=()=>null,Ft=[{label:"Professional Support",href:"/professional-support"},{label:"Verified Chips Program",href:"/verified-chips"}],Ht=[{label:"Blog",href:"https://blog.tscircuit.com"},{label:"Discord",href:"/join"},{label:"Knowledge Base",href:"https://community.tscircuit.com"}];function Jt({className:n}){return e.jsx("svg",{viewBox:"0 0 18 7",className:n,"aria-hidden":"true",children:e.jsx("path",{fill:"currentColor",d:"M0 0v6h5v1h4V6h9V0H0zm5 5H4V2H3v3H1V1h4v4zm4 0H7v1H6V1h4v4H9zm8 0h-1V2h-1v3h-1V2h-1v3h-2V1h6v4zM7 2h2v2H7V2z"})})}const Wt=[{label:"Online Playground",href:"/playground",Icon:qn},{label:"NPM Package",href:"https://www.npmjs.com/package/tscircuit",Icon:Jt},{label:"tscircuit Skill",href:"https://github.com/tscircuit/skill",Icon:Rn},{label:"Datasheets",href:"/datasheets",Icon:Mn},{label:"tscircuit Desktop",href:"/desktop",Icon:Hn},{label:"tscircuit Enterprise",href:"/enterprise",Icon:Xe}];function ce({label:n,links:r,onNavigate:t}){return e.jsxs("details",{className:"header-nav-dropdown",children:[e.jsxs("summary",{children:[n,e.jsx(Ye,{className:"h-3 w-3","aria-hidden":"true"})]}),e.jsx("div",{className:"header-nav-panel",children:r.map(({label:s,href:i,Icon:p})=>e.jsxs("a",{href:i,onClick:t,children:[p&&e.jsx(p,{className:"h-4 w-4 shrink-0","aria-hidden":"true"}),s]},i))})]})}function br({mobile:n=!1,onNavigate:r}){const t=M(i=>!!i.session),s=d.useRef(null);return d.useEffect(()=>{const i=s.current;if(!i)return;const p=Array.from(i.querySelectorAll("details")),m=window.matchMedia("(hover: hover) and (pointer: fine)"),o=l=>{for(const y of p)y!==l&&(y.open=!1)},u=p.map(l=>{const y=()=>{n||!m.matches||(o(l),l.open=!0)},S=()=>{!n&&m.matches&&!l.matches(":focus-within")&&(l.open=!1)},C=()=>{l.open&&o(l)},a=b=>{!n&&!l.contains(b.relatedTarget)&&(l.open=!1)},k=b=>{var j;b.key==="Escape"&&l.open&&(b.preventDefault(),l.open=!1,(j=l.querySelector("summary"))==null||j.focus())};return l.addEventListener("pointerenter",y),l.addEventListener("pointerleave",S),l.addEventListener("toggle",C),l.addEventListener("focusout",a),l.addEventListener("keydown",k),()=>{l.removeEventListener("pointerenter",y),l.removeEventListener("pointerleave",S),l.removeEventListener("toggle",C),l.removeEventListener("focusout",a),l.removeEventListener("keydown",k)}}),g=l=>{i.contains(l.target)||o()};return document.addEventListener("pointerdown",g),()=>{u.forEach(l=>l()),document.removeEventListener("pointerdown",g)}},[n]),e.jsxs("nav",{ref:s,"aria-label":"Primary navigation",className:D("header-navigation",n&&"header-navigation-mobile"),children:[t&&e.jsx(R,{href:"/dashboard",onClick:r,children:"Dashboard"}),e.jsx(ce,{label:"Product",links:Wt,onNavigate:r}),e.jsx("a",{href:"https://docs.tscircuit.com/",children:"Docs"}),e.jsx("a",{href:"https://shop.tscircuit.com/",children:"Shop"}),e.jsx(ce,{label:"Solutions",links:Ft,onNavigate:r}),e.jsx(ce,{label:"Community",links:Ht,onNavigate:r}),n&&e.jsx(R,{href:"/search",onClick:r,children:"Search"})]})}export{Ve as $,oe as A,Xe as B,pr as C,Ge as D,cr as E,lr as F,Pt as G,br as H,on as I,dr as J,Tn as K,gt as L,Zt as M,He as N,Je as O,we as P,Nt as Q,Ce as R,gr as S,qn as T,ze as U,Ne as V,it as W,er as X,cn as Y,zt as Z,mt as _,Fe as a,ot as a0,hr as a1,nr as a2,he as b,T as c,te as d,Vn as e,fr as f,On as g,Qt as h,ur as i,xr as j,at as k,lt as l,ft as m,Q as n,Zn as o,Dt as p,pt as q,sr as r,rr as s,$t as t,z as u,ir as v,ar as w,or as x,tr as y,En as z};
