const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./PackageConfigurationPreview-D80j_1SJ.js","./check-circuit-json-assembly-explosion-collisions-CDCU43YZ-CzH01eoh.js","../assets/check-circuit-json-assembly-explosion-collisions-CDCU43YZ-C17URIQf.css","./use-package-preview-parameters-C-V1HkmU.js","./HeaderNavigation-DPbN6lL_.js","./use-packages-base-api-url-D7FD4JHx.js","../assets/HeaderNavigation-4TUFLHxe.css","./use-current-package-release-CuBI9d8V.js","./use-current-package-id-BDammfRR.js","./use-package-by-package-id-BrSuiugl.js","./use-package-by-package-name-CBCwuPia.js","./use-package-release-BPfZ_koA.js","./use-package-files-DNJuWKlq.js","./PackagePreviewToolbar-BGiaEOFi.js","./use-shiki-highlighter-D2Bay1Ks.js","./index-CEkGO7HN.js","./package-model-assets-GjUubyFx.js","./copy-CKYjYMXc.js","./switch-DU1Vq6Ze.js","./schematic-view-BRXB2iyw.js","./use-package-configuration-DUEELH3R.js","./skeleton-D-w9DKdG.js"])))=>i.map(i=>d[i]);
import{cC as te,cD as re,j as n,B as P,ak as ae,r as h,c as ie,bv as se,a as oe,b as ce,f as le,H as pe}from"./check-circuit-json-assembly-explosion-collisions-CDCU43YZ-CzH01eoh.js";import{S as me}from"./SuspenseRunFrame-skOHZz_r.js";import{q as de,I as ue,u as he}from"./HeaderNavigation-DPbN6lL_.js";import{g as be,u as xe,a as y}from"./use-package-preview-parameters-C-V1HkmU.js";import{P as fe}from"./use-current-package-release-CuBI9d8V.js";import{S as D}from"./skeleton-D-w9DKdG.js";import{g as H,u as ge}from"./use-package-configuration-DUEELH3R.js";import{L as Ne}from"./label-CS0YEplg.js";import{H as we}from"./Header-CF39Wxob.js";import{u as Ve}from"./use-packages-base-api-url-D7FD4JHx.js";import"./use-package-files-DNJuWKlq.js";import"./use-current-package-id-BDammfRR.js";import"./use-package-by-package-id-BrSuiugl.js";import"./use-package-by-package-name-CBCwuPia.js";import"./use-package-release-BPfZ_koA.js";function ve(e,t){const r=te(re(e)),a=de(r);return`${window.location.origin}/editor?#data:application/gzip;base64,${a}`}function q({chip:e,datasheetUrl:t,manufacturer:r,action:a}){return n.jsxs("div",{className:"grid min-h-[72px] gap-3 px-5 py-4 [@container(min-width:760px)]:flex [@container(min-width:760px)]:flex-wrap [@container(min-width:760px)]:items-center [@container(min-width:760px)]:justify-between",children:[n.jsxs("div",{children:[n.jsx("h2",{id:"design-preview-heading",tabIndex:-1,className:"text-xl font-semibold tracking-tight",children:e}),r&&n.jsx("p",{className:"text-sm text-slate-600",children:r})]}),n.jsxs("div",{className:"flex flex-wrap items-center gap-2",children:[n.jsx(P,{variant:"outline",className:"h-9 gap-1.5 px-2 text-xs sm:px-3 sm:text-sm",asChild:!0,children:n.jsxs("a",{href:t,target:"_blank",rel:"noopener noreferrer",children:["Datasheet",n.jsx(ae,{className:"h-3.5 w-3.5","aria-hidden":"true"})]})}),a]})]})}function Pe({reference:e,view:t,onViewChange:r,onReady:a,revealRequest:o}){const[s,f]=h.useState(!1),[b,i]=h.useState(!1),m=h.useMemo(()=>({"index.tsx":e.source}),[e.source]);h.useEffect(()=>{s&&!b&&a()},[s,b,a,o]);const d=t==="3d"?"cad":t==="pcb"||t==="bom"?t:"schematic";return n.jsxs("section",{id:"design-preview","aria-labelledby":"design-preview-heading","aria-busy":!s&&!b,children:[n.jsx(q,{chip:e.chip,datasheetUrl:e.datasheetUrl,manufacturer:e.manufacturer,action:n.jsx(P,{variant:"outline",className:"h-9 px-2 text-xs sm:px-3 sm:text-sm",asChild:!0,children:n.jsx("a",{href:ve(e.source),target:"_blank",rel:"noopener noreferrer",children:"Open in Editor"})})}),n.jsx("div",{className:"border-t border-slate-200 px-5 pt-3",children:n.jsx("div",{"data-preview-stage":!0,className:"h-[620px] min-w-0 overflow-hidden",children:n.jsx(me,{fsMap:m,mainComponentPath:"index.tsx",showFileMenu:!1,availableTabs:["schematic","pcb","cad","bom","errors"],activeTab:b?"errors":d,onActiveTabChange:u=>{u==="errors"?i(!0):(u==="cad"||u==="schematic"||u==="pcb"||u==="bom")&&(i(!1),r(u==="cad"?"3d":u))},onRenderFinished:()=>f(!0),onError:()=>i(!0)})})})]})}function Y(e){return[e.inputMinVolts,e.inputMaxVolts,e.outputVolts,e.maxLoadAmps].some(t=>!Number.isFinite(t)||t<=0)?"Enter a positive number in every field.":e.inputMinVolts>e.inputMaxVolts?"Input minimum must be less than or equal to input maximum.":null}function W(e){const t={inputMinVolts:Number(e.inputMinVolts),inputMaxVolts:Number(e.inputMaxVolts),outputVolts:Number(e.outputVolts),maxLoadAmps:Number(e.maxLoadAmps)};if(Object.keys(t).some(a=>typeof e[a]!="number"))throw new Error("Published electrical limits must be numbers");const r=Y(t);if(r)throw new Error(r);return t}function B({references:e,requirements:t}){return Y(t)?[]:e.filter(r=>I({reference:r,requirements:t}))}function I({reference:e,requirements:t}){return e.configurations.find(r=>t.inputMinVolts>=r.inputMinVolts&&t.inputMaxVolts<=r.inputMaxVolts&&Math.abs(t.outputVolts-r.outputVolts)<=1e-9&&t.maxLoadAmps<=r.maxLoadAmps)}function Se({reference:e,selection:t}){const[r,a]=e.name.split("/");return`https://tscircuit.com${be({author:r,packageName:a,customize:!0,selection:{...t,release:e.package_release_id}})}`}function je({name:e,file:t,search:r}){const a=new URLSearchParams(r);return a.set("design",e),a.delete("package_release_id"),t?a.set("preview_file",t):a.delete("preview_file"),`/power-design?${a}`}function Te({references:e,requirements:t,matchingCount:r,totalCount:a,showAll:o,selectedName:s,selectedFile:f,search:b,isLoading:i,isError:m,onRetry:d,onToggleShowAll:u}){return n.jsxs("section",{"aria-labelledby":"matching-heading",children:[n.jsxs("div",{className:"flex h-14 items-center justify-between gap-3 border-b border-slate-200 px-5",children:[n.jsx("h2",{id:"matching-heading","aria-live":"polite",className:"text-sm font-semibold",children:t&&!o?`${r} Matching ${r===1?"Circuit":"Circuits"}`:"Reference Circuits"}),t&&n.jsx("button",{type:"button",className:"rounded px-1 py-2 text-sm text-slate-600 underline-offset-4 hover:text-slate-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",onClick:u,children:o?`Matches (${r})`:`Browse All ${a}`})]}),(e.length>0||i)&&n.jsxs("div",{"aria-hidden":"true",className:"grid grid-cols-[1.2fr_1fr_.8fr_.65fr] gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-2.5 text-xs font-medium text-slate-600",children:[n.jsx("span",{children:"Chip"}),n.jsx("span",{className:"text-right",children:"Input (V)"}),n.jsx("span",{className:"text-right",children:"Output (V)"}),n.jsx("span",{className:"text-right",children:"Load (A)"})]}),n.jsxs("div",{children:[e.map(p=>{const c=p.name===s,S=c&&f?p.configurations.find(k=>k.circuitJsonPath===f):t&&!o?I({reference:p,requirements:t}):void 0,V=S??p;return n.jsxs(ie,{"data-reference-id":p.name,href:je({name:p.name,file:S==null?void 0:S.circuitJsonPath,search:b}),"aria-label":`${p.chip}, input ${V.inputMinVolts} to ${V.inputMaxVolts} volts, output ${V.outputVolts} volts, maximum load ${V.maxLoadAmps} amps`,"aria-current":c?"true":void 0,className:`grid min-h-12 grid-cols-[1.2fr_1fr_.8fr_.65fr] items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-[13px] tabular-nums transition-colors last:border-b-0 hover:bg-slate-50 focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${c?"bg-blue-50 font-medium text-slate-900 shadow-[inset_3px_0_0_0_#2563eb]":"text-slate-600"}`,children:[n.jsx("span",{className:`font-medium ${c?"text-blue-700":"text-slate-700"}`,children:p.chip}),n.jsxs("span",{className:"text-right",children:[V.inputMinVolts,"–",V.inputMaxVolts]}),n.jsx("span",{className:"text-right",children:V.outputVolts}),n.jsx("span",{className:"text-right",children:V.maxLoadAmps})]},p.name)}),i&&n.jsx("p",{role:"status",className:"px-5 py-10 text-sm text-slate-600",children:"Loading reference circuits…"}),m&&n.jsxs("div",{role:"alert",className:"space-y-3 px-5 py-6 text-sm",children:[n.jsx("p",{children:"Unable to load published references."}),n.jsx(P,{variant:"outline",onClick:d,children:"Retry Catalog"})]}),!i&&!m&&!e.length&&n.jsx("p",{className:"px-4 py-10 text-sm text-slate-600",children:a?"No reference circuit matches all four requirements.":"No published power references were found."})]})]})}function Q({hideHeader:e=!1}){return n.jsxs("div",{className:"min-w-0 bg-white [container-type:inline-size]",role:"status","aria-label":"Loading reference circuit",children:[!e&&n.jsxs("div",{className:"grid min-h-[72px] gap-3 px-5 py-4 [@container(min-width:760px)]:flex [@container(min-width:760px)]:items-center [@container(min-width:760px)]:justify-between",children:[n.jsx(D,{className:"h-7 w-32"}),n.jsxs("div",{className:"flex gap-2",children:[n.jsx(D,{className:"h-9 w-36"}),n.jsx(D,{className:"h-9 w-32"})]})]}),n.jsxs("div",{className:e?void 0:"border-t border-slate-200 px-5 pt-3 [container-type:inline-size]",children:[n.jsx("div",{className:"mb-4 min-h-20 [@container(min-width:480px)]:min-h-10",children:n.jsx(D,{className:"h-10 w-64 max-w-full"})}),n.jsx("div",{"data-preview-stage":!0,className:"flex h-[620px] items-center justify-center rounded-md bg-gray-50 text-sm text-slate-500",children:"Loading circuit preview…"}),n.jsx("div",{className:"flow-root min-h-[312px]",children:n.jsx(D,{className:"mt-6 h-64 w-full"})})]})]})}const Re=h.lazy(()=>se(()=>import("./PackageConfigurationPreview-D80j_1SJ.js"),__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21]),import.meta.url).then(e=>({default:e.PackageConfigurationPreview})));function ye({reference:e,selection:t,onSelectionChange:r,revealRequest:a,onReady:o,configuration:s}){var p;const f=H(s.circuitJson??[]),b=f.some(c=>c.id===s.view)?s.view:"schematic",i=s.manifest&&t.file&&!s.manifest.variants.some(c=>c.circuitJsonPath===t.file),m=s.metadataReady&&t.release&&t.release!==e.package_release_id,d=i||m?new Error("This configuration is not available in the selected release."):s.error,u=Se({reference:e,selection:{file:(p=s.variant)==null?void 0:p.circuitJsonPath,view:b}});return h.useEffect(()=>{s.ready&&!d&&(o==null||o())},[s.ready,a,o,d]),n.jsxs("section",{id:"design-preview","aria-labelledby":"design-preview-heading","aria-busy":!s.circuitReady&&!d,className:"min-w-0 bg-white [container-type:inline-size] [overflow-anchor:none]",children:[n.jsx(q,{chip:e.chip,datasheetUrl:e.datasheetUrl,action:u&&n.jsx(P,{variant:"outline",className:"h-9 px-2 text-xs sm:px-3 sm:text-sm",asChild:!0,children:n.jsx("a",{href:u,target:"_blank",rel:"noopener noreferrer",children:"Open Reference"})})}),n.jsx("div",{className:"min-h-16 border-t border-slate-200 px-5 pt-3",children:i||m?n.jsxs("div",{role:"alert",className:"flex h-[700px] flex-col items-center justify-center gap-4 text-sm",children:[n.jsx("p",{children:"This configuration is unavailable in the current reference package."}),n.jsx(P,{variant:"outline",onClick:()=>{var c;return r({release:e.package_release_id,file:(c=s.variant)==null?void 0:c.circuitJsonPath,view:"schematic"})},children:"Open Current Configuration"})]}):n.jsx(fe,{value:s.scope,children:n.jsx(h.Suspense,{fallback:n.jsx(Q,{hideHeader:!0}),children:n.jsx(Re,{configuration:{...s,view:b,error:d,ready:s.ready&&!d},layout:"workspace",hasConfigurableParameters:e.configurations.length>1,hidePackageLink:!0,views:f.length?f:[{id:"schematic",label:"Schematic"}],onSelectionChange:r})})})})]})}const Z=[{id:"inputMinVolts",label:"Input Minimum (V)",shortLabel:"Input Min",unit:"V"},{id:"inputMaxVolts",label:"Input Maximum (V)",shortLabel:"Input Max",unit:"V"},{id:"outputVolts",label:"Output Voltage (V)",shortLabel:"Output",unit:"V"},{id:"maxLoadAmps",label:"Maximum Load (A)",shortLabel:"Max Load",unit:"A"}];function De({form:e,onChange:t,onSubmit:r,disabled:a,error:o}){return n.jsxs("form",{noValidate:!0,onSubmit:s=>{s.preventDefault(),r({inputMinVolts:Number(e.inputMinVolts),inputMaxVolts:Number(e.inputMaxVolts),outputVolts:Number(e.outputVolts),maxLoadAmps:Number(e.maxLoadAmps)})},children:[n.jsxs("div",{className:"grid grid-cols-2 items-end gap-x-3 gap-y-4",children:[Z.map(({id:s,label:f,shortLabel:b,unit:i})=>n.jsxs("div",{children:[n.jsx(Ne,{htmlFor:s,className:"mb-2 block text-sm font-medium text-slate-600",children:b}),n.jsxs("div",{className:"relative",children:[n.jsx(ue,{id:s,name:s,"aria-label":f,type:"number",min:"0",step:"any",required:!0,value:e[s],"aria-invalid":!!o,"aria-describedby":o?"requirements-error":void 0,className:"h-10 rounded-md border-slate-200 bg-white pr-9 text-sm tabular-nums shadow-sm focus-visible:ring-blue-600",onChange:m=>{t({...e,[s]:m.target.value})}}),n.jsx("span",{className:"pointer-events-none absolute right-3 top-2.5 text-sm text-slate-500",children:i})]})]},s)),n.jsx(P,{disabled:a,type:"submit",className:"col-span-2 mt-1 h-10 rounded-md bg-blue-600 px-5 shadow-none hover:bg-blue-700",children:"Find Circuits"})]}),o&&n.jsx("p",{id:"requirements-error",role:"alert",className:"mt-3 text-sm text-red-700",children:o})]})}const ke=`// Diodes Incorporated AP63203, 3.3 V synchronous buck.\r
// https://www.diodes.com/assets/Datasheets/AP63200-AP63201-AP63203-AP63205.pdf\r
export default function Ap63203Buck() {\r
  return (\r
    <board\r
      width="32mm"\r
      height="16mm"\r
      layers={2}\r
      autorouter={{ local: true, allowViaInPad: false }}\r
      defaultTraceWidth="0.25mm"\r
      minTraceToPadEdgeClearance="0.15mm"\r
      minBoardEdgeClearance="0.4mm"\r
    >\r
      <schematicsheet name="Power" />\r
      <net name="VIN" isPowerNet nominalTraceWidth={0.45} />\r
      <net name="VOUT" isPowerNet nominalTraceWidth={0.5} />\r
      <net name="SW" nominalTraceWidth={0.45} />\r
      <net name="GND" isGroundNet nominalTraceWidth={0.5} />\r
      <chip\r
        name="U1"\r
        pcbX={0}\r
        pcbY={0}\r
        pcbRotation={0}\r
        manufacturerPartNumber="AP63203WU-7"\r
        footprint="sot23_6"\r
        schSheetName="Power"\r
        pinLabels={{\r
          pin1: "FB",\r
          pin2: "EN",\r
          pin3: "VIN",\r
          pin4: "GND",\r
          pin5: "SW",\r
          pin6: "BST",\r
        }}\r
        schPinArrangement={{\r
          leftSide: { pins: ["VIN", "EN"], direction: "top-to-bottom" },\r
          rightSide: { pins: ["BST", "SW", "FB"], direction: "top-to-bottom" },\r
          bottomSide: { pins: ["GND"], direction: "left-to-right" },\r
        }}\r
        connections={{\r
          VIN: "net.VIN",\r
          EN: "net.EN",\r
          GND: "net.GND",\r
          FB: "net.VOUT",\r
          SW: "net.SW",\r
          BST: "net.BST",\r
        }}\r
      />\r
      <resistor\r
        name="R1"\r
        pcbX={-3.6}\r
        pcbY={-0.8}\r
        pcbRotation={90}\r
        resistance="100k"\r
        footprint="0603"\r
        schSheetName="Power"\r
        schX={-3.3}\r
        schY={-1.5}\r
        connections={{ pin1: "net.VIN", pin2: "net.EN" }}\r
      />\r
      <capacitor\r
        name="C1"\r
        pcbX={0}\r
        pcbY={-2.9}\r
        pcbRotation={0}\r
        capacitance="10uF"\r
        maxVoltageRating="50V"\r
        footprint="1206"\r
        schSheetName="Power"\r
        schX={-5.7}\r
        schY={0}\r
        schRotation={270}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C2"\r
        pcbX={3.2}\r
        pcbY={0.82}\r
        pcbRotation={270}\r
        capacitance="100nF"\r
        maxVoltageRating="25V"\r
        footprint="0603"\r
        schSheetName="Power"\r
        schX={2.6}\r
        schY={2.8}\r
        schRotation={270}\r
        connections={{ pin1: "net.BST", pin2: "net.SW" }}\r
      />\r
      <inductor\r
        name="L1"\r
        pcbX={7.0}\r
        pcbY={0.15}\r
        pcbRotation={0}\r
        inductance="4.7uH"\r
        maxCurrentRating="3A"\r
        footprint="1812"\r
        schSheetName="Power"\r
        schX={5.2}\r
        schY={1.6}\r
        connections={{ pin1: "net.SW", pin2: "net.VOUT" }}\r
      />\r
      <capacitor\r
        name="C3"\r
        pcbX={11.3}\r
        pcbY={-3.4}\r
        pcbRotation={270}\r
        capacitance="22uF"\r
        maxVoltageRating="10V"\r
        footprint="0805"\r
        schSheetName="Power"\r
        schX={6.8}\r
        schY={-0.8}\r
        schRotation={270}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C4"\r
        pcbX={13.65}\r
        pcbY={-2.35}\r
        pcbRotation={270}\r
        capacitance="22uF"\r
        maxVoltageRating="10V"\r
        footprint="0805"\r
        schSheetName="Power"\r
        schX={8.7}\r
        schY={-0.8}\r
        schRotation={270}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
\r
      <pinheader\r
        name="J1"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={-12.8}\r
        pcbY={-0.4}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={-8.4}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VIN", pin2: "GND" }}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VIN" pcbX={-12.8} pcbY={2.6} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={-12.8} pcbY={-3.4} fontSize={0.8} />\r
      <pinheader\r
        name="J2"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={13.9}\r
        pcbY={3.7}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={11.5}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VOUT", pin2: "GND" }}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VOUT" pcbX={13.9} pcbY={6.7} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={13.9} pcbY={0.7} fontSize={0.8} />\r
      <copperpour\r
        layer="bottom"\r
        connectsTo="net.GND"\r
        clearance="0.2mm"\r
        boardEdgeMargin="0.4mm"\r
        coveredWithSolderMask\r
      />\r
    </board>\r
  )\r
}\r
`,Me=`// TI LM2596 fixed 5 V buck, based on the datasheet's fixed-output application.\r
// https://www.ti.com/lit/ds/symlink/lm2596.pdf\r
export default function Lm2596Buck() {\r
  return (\r
    <board\r
      width="48mm"\r
      height="36mm"\r
      layers={2}\r
      autorouter={{ local: true, allowViaInPad: false }}\r
      defaultTraceWidth="0.25mm"\r
      minTraceToPadEdgeClearance="0.15mm"\r
      minBoardEdgeClearance="0.4mm"\r
    >\r
      <schematicsheet name="Power" />\r
      <net name="VIN" isPowerNet nominalTraceWidth={0.7} />\r
      <net name="VOUT" isPowerNet nominalTraceWidth={0.75} />\r
      <net name="SW" nominalTraceWidth={0.55} />\r
      <net name="GND" isGroundNet nominalTraceWidth={0.75} />\r
      <chip\r
        name="U1"\r
        pcbX={12}\r
        pcbY={0}\r
        pcbRotation={0}\r
        manufacturerPartNumber="LM2596S-5.0/NOPB"\r
        footprint="to263_5_p1.7"\r
        schSheetName="Power"\r
        pinLabels={{\r
          pin1: "VIN",\r
          pin2: "SW",\r
          pin3: "GND",\r
          pin4: "FB",\r
          pin5: "ON_OFF",\r
          pin6: "TAB",\r
        }}\r
        schPinArrangement={{\r
          leftSide: { pins: ["VIN", "ON_OFF"], direction: "top-to-bottom" },\r
          rightSide: { pins: ["SW", "FB"], direction: "top-to-bottom" },\r
          bottomSide: { pins: ["GND", "TAB"], direction: "left-to-right" },\r
        }}\r
        connections={{\r
          VIN: "net.VIN",\r
          ON_OFF: "net.GND",\r
          SW: "net.SW",\r
          FB: "net.VOUT",\r
          GND: "net.GND",\r
          TAB: "net.GND",\r
        }}\r
      />\r
      <capacitor\r
        name="C1"\r
        pcbX={-1.5}\r
        pcbY={5.8}\r
        pcbRotation={180}\r
        capacitance="470uF"\r
        manufacturerPartNumber="EEU-FR1V471"\r
        maxVoltageRating="35V"\r
        polarized\r
        footprint="radial_p5_electrolytic"\r
        schSheetName="Power"\r
        schX={-4}\r
        schY={0}\r
        schRotation={270}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <inductor\r
        name="L1"\r
        pcbX={-13.8}\r
        pcbY={-1.55}\r
        pcbRotation={180}\r
        inductance="33uH"\r
        maxCurrentRating="3A"\r
        manufacturerPartNumber="MSS1260-333MLD"\r
        schSheetName="Power"\r
        schX={4.3}\r
        schY={2}\r
        footprint={\r
          <footprint>\r
            <smtpad\r
              portHints={["pin1"]}\r
              shape="rect"\r
              pcbX={-4.65}\r
              width={4.2}\r
              height={9.5}\r
            />\r
            <smtpad\r
              portHints={["pin2"]}\r
              shape="rect"\r
              pcbX={4.65}\r
              width={4.2}\r
              height={9.5}\r
            />\r
            <courtyardrect width={14} height={13} />\r
          </footprint>\r
        }\r
        connections={{ pin1: "net.SW", pin2: "net.VOUT" }}\r
      />\r
      <diode\r
        name="D1"\r
        pcbX={-0.4}\r
        pcbY={-2.2}\r
        pcbRotation={180}\r
        manufacturerPartNumber="SS34"\r
        footprint="smb"\r
        schSheetName="Power"\r
        schX={2.9}\r
        schY={-1.75}\r
        schRotation={90}\r
        connections={{ anode: "net.GND", cathode: "net.SW" }}\r
      />\r
      <capacitor\r
        name="C2"\r
        pcbX={-13.8}\r
        pcbY={-13}\r
        pcbRotation={0}\r
        capacitance="220uF"\r
        manufacturerPartNumber="EEU-FR1E221"\r
        maxVoltageRating="25V"\r
        polarized\r
        footprint="radial_p3.5_electrolytic"\r
        schSheetName="Power"\r
        schX={7}\r
        schY={-1.75}\r
        schRotation={270}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
\r
      <pinheader\r
        name="J1"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={-10}\r
        pcbY={12}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={-7.2}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VIN", pin2: "GND" }}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VIN" pcbX={-10} pcbY={15} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={-10} pcbY={9} fontSize={0.8} />\r
      <pinheader\r
        name="J2"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={-20}\r
        pcbY={-12.5}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={9.6}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VOUT", pin2: "GND" }}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VOUT" pcbX={-20} pcbY={-9.5} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={-20} pcbY={-15.5} fontSize={0.8} />\r
      <copperpour\r
        layer="bottom"\r
        connectsTo="net.GND"\r
        clearance="0.2mm"\r
        boardEdgeMargin="0.4mm"\r
        coveredWithSolderMask\r
      />\r
      <copperpour\r
        layer="top"\r
        connectsTo="net.GND"\r
        clearance="0.25mm"\r
        boardEdgeMargin="0.4mm"\r
        useThermalReliefs={false}\r
        coveredWithSolderMask\r
      />\r
      <via\r
        name="GND1"\r
        pcbX={22}\r
        pcbY={2.3}\r
        holeDiameter="0.3mm"\r
        outerDiameter="0.65mm"\r
        fromLayer="top"\r
        toLayer="bottom"\r
        connectsTo="net.GND"\r
      />\r
      <via\r
        name="GND2"\r
        pcbX={22}\r
        pcbY={-2.3}\r
        holeDiameter="0.3mm"\r
        outerDiameter="0.65mm"\r
        fromLayer="top"\r
        toLayer="bottom"\r
        connectsTo="net.GND"\r
      />\r
    </board>\r
  )\r
}\r
`,_e=`// Microchip MCP1700 fixed 3.3 V low-dropout regulator.\r
// https://ww1.microchip.com/downloads/en/DeviceDoc/MCP1700-Data-Sheet-20001826F.pdf\r
export default function Mcp1700Ldo() {\r
  return (\r
    <board\r
      width="18mm"\r
      height="11mm"\r
      layers={2}\r
      autorouter={{ local: true, allowViaInPad: false }}\r
      defaultTraceWidth="0.25mm"\r
      minTraceToPadEdgeClearance="0.15mm"\r
      minBoardEdgeClearance="0.4mm"\r
    >\r
      <schematicsheet name="Power" />\r
      <net name="VIN" isPowerNet nominalTraceWidth={0.35} />\r
      <net name="VOUT" isPowerNet nominalTraceWidth={0.35} />\r
      <net name="GND" isGroundNet nominalTraceWidth={0.35} />\r
      <chip\r
        name="U1"\r
        pcbX={0}\r
        pcbY={0}\r
        pcbRotation={180}\r
        manufacturerPartNumber="MCP1700T-3302E/TT"\r
        footprint="sot23"\r
        schSheetName="Power"\r
        pinLabels={{ pin1: "GND", pin2: "VOUT", pin3: "VIN" }}\r
        schPinArrangement={{\r
          leftSide: { pins: ["VIN"], direction: "top-to-bottom" },\r
          rightSide: { pins: ["VOUT"], direction: "top-to-bottom" },\r
          bottomSide: { pins: ["GND"], direction: "left-to-right" },\r
        }}\r
        connections={{ VIN: "net.VIN", VOUT: "net.VOUT", GND: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C1"\r
        pcbX={-3.4}\r
        pcbY={-0.45}\r
        pcbRotation={270}\r
        capacitance="1uF"\r
        maxVoltageRating="16V"\r
        footprint="0603"\r
        schSheetName="Power"\r
        schX={-3.1}\r
        schY={-1}\r
        schRotation={270}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <capacitor\r
        name="C2"\r
        pcbX={3.4}\r
        pcbY={0}\r
        pcbRotation={270}\r
        capacitance="1uF"\r
        maxVoltageRating="16V"\r
        footprint="0603"\r
        schSheetName="Power"\r
        schX={3.1}\r
        schY={-1}\r
        schRotation={270}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
\r
      <pinheader\r
        name="J1"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={-6.7}\r
        pcbY={0}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={-6}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VIN", pin2: "GND" }}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VIN" pcbX={-6.7} pcbY={3} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={-6.7} pcbY={-3} fontSize={0.8} />\r
      <pinheader\r
        name="J2"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={6.7}\r
        pcbY={0}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={6}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VOUT", pin2: "GND" }}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VOUT" pcbX={6.7} pcbY={3} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={6.7} pcbY={-3} fontSize={0.8} />\r
      <copperpour\r
        layer="bottom"\r
        connectsTo="net.GND"\r
        clearance="0.2mm"\r
        boardEdgeMargin="0.4mm"\r
        coveredWithSolderMask\r
      />\r
    </board>\r
  )\r
}\r
`,Le=`// TI TLV62569, 3.3 V synchronous buck.\r
// https://www.ti.com/lit/ds/symlink/tlv62569.pdf\r
export default function Tlv62569Buck() {\r
  return (\r
    <board\r
      width="28mm"\r
      height="16mm"\r
      layers={2}\r
      autorouter={{ local: true, allowViaInPad: false }}\r
      defaultTraceWidth="0.25mm"\r
      minTraceToPadEdgeClearance="0.15mm"\r
      minBoardEdgeClearance="0.4mm"\r
    >\r
      <schematicsheet name="Power" />\r
      <net name="VIN" isPowerNet nominalTraceWidth={0.45} />\r
      <net name="VOUT" isPowerNet nominalTraceWidth={0.5} />\r
      <net name="SW" nominalTraceWidth={0.45} />\r
      <net name="GND" isGroundNet nominalTraceWidth={0.5} />\r
      <chip\r
        name="U1"\r
        pcbX={0}\r
        pcbY={0}\r
        pcbRotation={180}\r
        manufacturerPartNumber="TLV62569DBVR"\r
        footprint="sot23_5"\r
        schSheetName="Power"\r
        pinLabels={{\r
          pin1: "EN",\r
          pin2: "GND",\r
          pin3: "SW",\r
          pin4: "VIN",\r
          pin5: "FB",\r
        }}\r
        schPinArrangement={{\r
          leftSide: { pins: ["VIN", "EN"], direction: "top-to-bottom" },\r
          rightSide: { pins: ["SW", "FB"], direction: "top-to-bottom" },\r
          bottomSide: { pins: ["GND"], direction: "left-to-right" },\r
        }}\r
        connections={{\r
          VIN: "net.VIN",\r
          EN: "net.VIN",\r
          GND: "net.GND",\r
          SW: "net.SW",\r
          FB: "net.FB",\r
        }}\r
      />\r
      <capacitor\r
        name="C1"\r
        pcbX={-3.8}\r
        pcbY={0.65}\r
        pcbRotation={270}\r
        capacitance="10uF"\r
        maxVoltageRating="16V"\r
        footprint="0805"\r
        schSheetName="Power"\r
        schX={-3}\r
        schY={0}\r
        schRotation={270}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <inductor\r
        name="L1"\r
        pcbX={4.7}\r
        pcbY={0.95}\r
        pcbRotation={0}\r
        inductance="2.2uH"\r
        maxCurrentRating="3A"\r
        footprint="1210"\r
        schSheetName="Power"\r
        schX={3.4}\r
        schY={2}\r
        connections={{ pin1: "net.SW", pin2: "net.VOUT" }}\r
      />\r
      <capacitor\r
        name="C2"\r
        pcbX={8.0}\r
        pcbY={0.2}\r
        pcbRotation={270}\r
        capacitance="22uF"\r
        maxVoltageRating="10V"\r
        footprint="0805"\r
        schSheetName="Power"\r
        schX={6.6}\r
        schY={0}\r
        schRotation={270}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
      <resistor\r
        name="R1"\r
        pcbX={0.8}\r
        pcbY={-3.25}\r
        pcbRotation={180}\r
        resistance="450k"\r
        tolerance="1%"\r
        footprint="0603"\r
        schSheetName="Power"\r
        schX={3.6}\r
        schY={0}\r
        schRotation={270}\r
        connections={{ pin1: "net.VOUT", pin2: "net.FB" }}\r
      />\r
      <resistor\r
        name="R2"\r
        pcbX={-2.7}\r
        pcbY={-3.25}\r
        pcbRotation={180}\r
        resistance="100k"\r
        tolerance="1%"\r
        footprint="0603"\r
        schSheetName="Power"\r
        schX={3.6}\r
        schY={-2.8}\r
        schRotation={270}\r
        connections={{ pin1: "net.FB", pin2: "net.GND" }}\r
      />\r
\r
      <pinheader\r
        name="J1"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={-9}\r
        pcbY={0}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={-6}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VIN", pin2: "GND" }}\r
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VIN" pcbX={-9} pcbY={3} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={-9} pcbY={-3} fontSize={0.8} />\r
      <pinheader\r
        name="J2"\r
        pinCount={2}\r
        pitch="2.54mm"\r
        pcbX={11}\r
        pcbY={0}\r
        pcbRotation={270}\r
        schSheetName="Power"\r
        schX={9}\r
        schY={2.8}\r
        pinLabels={{ pin1: "VOUT", pin2: "GND" }}\r
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}\r
      />\r
      <silkscreentext text="VOUT" pcbX={11} pcbY={3} fontSize={0.8} />\r
      <silkscreentext text="GND" pcbX={11} pcbY={-3} fontSize={0.8} />\r
      <copperpour\r
        layer="bottom"\r
        connectsTo="net.GND"\r
        clearance="0.2mm"\r
        boardEdgeMargin="0.4mm"\r
        coveredWithSolderMask\r
      />\r
    </board>\r
  )\r
}\r
`;function G({chip:e,manufacturer:t,datasheetUrl:r,source:a,...o}){const s=[o];return{name:`example:${e.toLowerCase()}`,chip:e,manufacturer:t,datasheetUrl:r,source:a,...o,configurations:s}}const Xe=[G({chip:"LM2596",manufacturer:"Texas Instruments",datasheetUrl:"https://www.ti.com/lit/ds/symlink/lm2596.pdf",source:Me,inputMinVolts:10,inputMaxVolts:14,outputVolts:5,maxLoadAmps:1}),G({chip:"TLV62569",manufacturer:"Texas Instruments",datasheetUrl:"https://www.ti.com/lit/ds/symlink/tlv62569.pdf",source:Le,inputMinVolts:4.5,inputMaxVolts:5.5,outputVolts:3.3,maxLoadAmps:1}),G({chip:"AP63203",manufacturer:"Diodes Incorporated",datasheetUrl:"https://www.diodes.com/assets/Datasheets/AP63200-AP63201-AP63203-AP63205.pdf",source:ke,inputMinVolts:6,inputMaxVolts:18,outputVolts:3.3,maxLoadAmps:1}),G({chip:"MCP1700",manufacturer:"Microchip Technology",datasheetUrl:"https://ww1.microchip.com/downloads/en/DeviceDoc/MCP1700-Data-Sheet-20001826F.pdf",source:_e,inputMinVolts:3.8,inputMaxVolts:5.5,outputVolts:3.3,maxLoadAmps:.1})];function z(e){if(!e||typeof e!="object"||Array.isArray(e))throw new Error("Expected a published JSON object");return e}function Ge(e){if(typeof e!="string"||!["http:","https:"].includes(new URL(e).protocol))throw new Error("Expected an HTTP or HTTPS URL");return e}function Ye(e){if(typeof e!="string"||!/^dist\/[a-zA-Z0-9_./-]+$/.test(e)||e.split("/").includes(".."))throw new Error("Expected a release artifact path");return e}function Ce(e){const t=z(JSON.parse(e)),{chip:r,configurations:a}=t;if(t.version!==1||typeof r!="string"||!r.trim()||!Array.isArray(a)||!a.length)throw new Error("Invalid published power metadata");return{...W(t),chip:r,datasheetUrl:Ge(t.datasheetUrl),configurations:a.map(o=>{const s=z(o);return{...W(s),circuitJsonPath:Ye(s.circuitJsonPath)}})}}function J({chipName:e,listings:t},r){let a=t.get(e);return a||(a=r({route:"datasheets/list_reference_designs",searchParams:{chip_name:e}}).then(o=>o.reference_designs),t.set(e,a)),a}async function $({package_release_id:e},t){const r=await t({route:"package_files/get",searchParams:{package_release_id:e,file_path:"dist/power-reference.json"}});if(typeof r.package_file.content_text!="string")throw new Error("Missing published package metadata");return Ce(r.package_file.content_text)}async function Ue({request:e,query:t="power reference",chip:r,isNotFound:a}){if(!t.trim())throw new Error("Registry search query must not be empty");const o=new Map,s=r?(await J({chipName:r,listings:o},e)).map(i=>({name:i.name,package_release_id:i.package_release_id})):(await e({route:"packages/search",body:{query:t}})).packages.filter(i=>i.is_public&&!i.is_private&&!i.is_unlisted&&i.last_built_release_id).map(i=>({name:i.name,package_release_id:i.last_built_release_id})),f=[],b=[...new Map(s.map(i=>[i.name,i])).values()];for(let i=0;i<b.length;i+=4){const m=await Promise.all(b.slice(i,i+4).map(async d=>{let u;try{u=await $(d,e)}catch(c){if(a(c))return null;throw c}const p=(await J({chipName:u.chip,listings:o},e)).find(c=>c.name===d.name);return p?(p.package_release_id!==d.package_release_id&&(u=await $({package_release_id:p.package_release_id},e)),{...u,name:p.name,package_release_id:p.package_release_id}):null}));f.push(...m.filter(d=>d!==null))}return f.sort((i,m)=>i.name.localeCompare(m.name))}function Ie(){const e=he(),t=Ve(),r=oe(a=>{var o;return(o=a.session)==null?void 0:o.token});return ce(["powerReferences",t,r],()=>Ue({request:async({route:a,body:o,searchParams:s})=>(o?await e.post(`/${a}`,o):await e.get(`/${a}`,{params:s})).data,isNotFound:a=>!!(a&&typeof a=="object"&&"status"in a&&a.status===404)}),{staleTime:6e4,retry:!1,refetchOnWindowFocus:!1})}function nn(){const e=le(),t=new URLSearchParams(e),r=xe(),a=h.useRef(!1),[o,s]=h.useState(0),f=()=>{window.matchMedia("(max-width: 1023px)").matches&&(a.current=!0,s(l=>l+1))},b=h.useCallback(()=>{var l,x;a.current&&(a.current=!1,(l=document.getElementById("design-preview"))==null||l.scrollIntoView({block:"start"}),(x=document.getElementById("design-preview-heading"))==null||x.focus({preventScroll:!0}))},[]),i=Ie(),m=i.isLoading?[]:[...i.data??[],...Xe],d=t.get("design"),u=m.find(l=>l.name===d),p=u==null?void 0:u.configurations.find(l=>r.file&&l.circuitJsonPath===r.file),c={inputMinVolts:t.get("inputMinVolts")??"10",inputMaxVolts:t.get("inputMaxVolts")??"14",outputVolts:t.get("outputVolts")??String((p==null?void 0:p.outputVolts)??"3.3"),maxLoadAmps:t.get("maxLoadAmps")??"0.5"},[S,V]=h.useState(c),k=h.useRef(c);h.useEffect(()=>{const l=Object.fromEntries(Z.filter(({id:x})=>k.current[x]!==c[x]).map(({id:x})=>[x,c[x]]));k.current=c,Object.keys(l).length&&V(x=>({...x,...l}))},[c.inputMinVolts,c.inputMaxVolts,c.outputVolts,c.maxLoadAmps]);const[M,_]=h.useState(),[L,j]=h.useState(!0),[K,E]=h.useState(null),C=t.get("matched")==="1",A=t.get("browse")==="all";h.useEffect(()=>{const l={inputMinVolts:Number(c.inputMinVolts),inputMaxVolts:Number(c.inputMaxVolts),outputVolts:Number(c.outputVolts),maxLoadAmps:Number(c.maxLoadAmps)};_(C&&!Y(l)?l:void 0),j(!C||A)},[C,A,c.inputMinVolts,c.inputMaxVolts,c.outputVolts,c.maxLoadAmps]);const O=M?B({references:m,requirements:M}):[],F=L||!M?m:O,N=d?m.find(l=>l.name===d):F[0],w=N&&"package_release_id"in N?N:void 0,U=ge({name:(w==null?void 0:w.name)??"",selection:w?{...r,release:r.release||w.package_release_id}:{}}),ee=h.useCallback(l=>{var X;if(!w)return;const x=(X=U.circuitBundle)==null?void 0:X[l.file??""],T={...l,view:x&&!H(x).some(v=>v.id===l.view)?"schematic":l.view},g=w.configurations.find(v=>v.circuitJsonPath===T.file),R=T.file!==r.file&&!!(r.file||(g==null?void 0:g.outputVolts)!==w.outputVolts)||!!(r.release&&T.release!==r.release);R&&g&&(V(v=>({...v,outputVolts:String(g.outputVolts)})),_(void 0),j(!0)),y(T,{design:w.name,...R&&g?{outputVolts:String(g.outputVolts),matched:void 0,browse:void 0}:{}})},[w,r.file,r.release,U.circuitBundle]);function ne(l){const x=Y(l);if(E(x),_(x?void 0:l),x)return;const T=B({references:m,requirements:l});j(!1);const g=T[0],R=g?I({reference:g,requirements:l}):void 0;g&&f(),y({file:R==null?void 0:R.circuitJsonPath,view:"schematic"},{design:g==null?void 0:g.name,matched:"1",browse:void 0,...Object.fromEntries(Object.entries(l).map(([X,v])=>[X,String(v)]))})}return n.jsxs("div",{"data-power-design-page":!0,className:"min-h-screen bg-[#f5f6f8] text-slate-900",children:[n.jsx(pe,{children:n.jsx("title",{children:"Power Design - tscircuit"})}),n.jsx(we,{}),n.jsxs("main",{className:"mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8",style:{fontFamily:"Geist, ui-sans-serif, system-ui, sans-serif"},children:[n.jsx("div",{className:"mb-5 flex h-9 items-center",children:n.jsx("h1",{className:"text-2xl font-semibold tracking-[-0.025em] text-slate-950",children:"Power Design"})}),n.jsxs("div",{className:"grid overflow-hidden rounded-md border border-slate-200 bg-white lg:h-[calc(100dvh-174px)] lg:grid-cols-[360px_minmax(0,1fr)]",children:[n.jsxs("div",{className:"min-h-0 min-w-0 border-b border-slate-200 bg-[#fafbfc] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:[scrollbar-gutter:stable]",children:[n.jsxs("section",{"aria-label":"Power Requirements",className:"border-b border-slate-200 p-5",children:[n.jsx("h2",{className:"mb-4 text-sm font-semibold text-slate-900",children:"Requirements"}),n.jsx(De,{form:S,onChange:l=>{V(l),_(void 0),j(!0),E(null)},onSubmit:ne,disabled:i.isLoading||!m.length,error:K})]}),n.jsx(Te,{references:F,requirements:M,matchingCount:O.length,totalCount:m.length,showAll:L,selectedName:N==null?void 0:N.name,selectedFile:r.file,search:e,isLoading:i.isLoading,isError:i.isError,onRetry:()=>void i.refetch(),onToggleShowAll:()=>{j(!L),y(r,{browse:L?void 0:"all"})}})]}),n.jsxs("div",{className:"min-h-0 min-w-0 bg-white lg:overflow-y-auto lg:[scrollbar-gutter:stable]",children:[!i.isLoading&&!i.isError&&d&&!N&&n.jsx("p",{role:"alert",className:"p-6 text-sm",children:"That reference is unavailable in this catalog."}),w&&n.jsx(ye,{reference:w,configuration:U,selection:r,revealRequest:o,onReady:b,onSelectionChange:ee},w.name),N&&"source"in N&&n.jsx(Pe,{reference:N,view:r.view,onViewChange:l=>y({view:l},{design:N.name}),onReady:b,revealRequest:o},N.name),i.isLoading&&n.jsx(Q,{}),!i.isLoading&&!N&&!d&&n.jsxs("div",{className:"flex min-h-[560px] flex-col items-center justify-center gap-5 p-8",children:[n.jsx("h2",{className:"text-lg font-medium text-slate-800",children:"No Matching Circuit"}),n.jsx(P,{variant:"outline",onClick:()=>{j(!0),y(r,{browse:"all"})},children:"Browse Catalog"})]})]})]})]})]})}export{nn as default};
