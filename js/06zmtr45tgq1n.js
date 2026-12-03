(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,184976,e=>{"use strict";e.s(["optionalEnv",0,function(e,t){return void 0===e||""===e?t:e},"requireEnv",0,function(e,t){if(void 0===e||""===e)throw Error(`[env] Required environment variable "${t}" is not set. Defina no .env.local (dev) ou no env do CI/runtime (prod). N\xe3o h\xe1 fallback hardcoded — ver lib/env.ts para a pol\xedtica.`);return e}])},833703,e=>{"use strict";let t,n=!1,o=[],a=Promise.resolve();function r(){if(n)return;n=!0,t&&clearTimeout(t),t=void 0;let e=o;o=[],e.forEach(e=>e())}function i(){return n?Promise.resolve():(t||(t=setTimeout(r,8e3)),new Promise(e=>o.push(e)))}function s(){return new Promise(e=>{"function"==typeof window.requestIdleCallback?window.requestIdleCallback(()=>e(),{timeout:1500}):setTimeout(e,0)})}e.s(["releaseSecondaryWcs",0,r,"scheduleSecondaryBoot",0,function(e){let t=!1;return a=a.then(i).then(s).then(()=>{t||e()}),()=>{t=!0}}])},674334,204283,e=>{"use strict";e.i(432632);var t=e.i(513994),n=e.i(184976),o=e.i(833703);let a=(0,n.requireEnv)("https://modules.privacy.com.br","NEXT_PUBLIC_WC_CDN_URL"),r={};function i(e){return r[e]??`${a}/webcomponents`}let s=new Set,l="wc-components-css",d=[400,500,600,700];e.s(["resolveWcUrlBase",0,i,"useWcBootstrap",0,function(e){let n=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},a=!0===n.defer,r=(0,t.useRef)(!1),c=(0,t.useRef)(a);c.current=a;let u=(0,t.useRef)(!1),p=(0,t.useRef)(null),m=(0,t.useCallback)(()=>{u.current||(u.current=!0,p.current?.(),p.current=null,s.add(e),window.WC_AUTO_LOADER.run({urlBase:i(e),componentName:e}))},[e]);(0,t.useEffect)(()=>{!a&&p.current&&m()},[a,m]),(0,t.useEffect)(()=>()=>p.current?.(),[]);let h=(0,t.useCallback)(()=>{!function e(){if(r.current)return;if(!window.WC_AUTO_LOADER)return void requestAnimationFrame(e);r.current=!0;let t=document.getElementById(l),n=t?t.sheet?Promise.resolve():new Promise(e=>{t.addEventListener("load",()=>e(),{once:!0}),t.addEventListener("error",()=>e(),{once:!0})}):Promise.resolve();Promise.race([Promise.all(["u">typeof document&&document.fonts?.load?Promise.all(d.map(e=>document.fonts.load(`${e} 1em Poppins`).catch(()=>void 0))):Promise.resolve(),n]),new Promise(e=>setTimeout(e,3e3))]).then(()=>{if(c.current){p.current=(0,o.scheduleSecondaryBoot)(m);return}m()})}()},[m]);(0,t.useEffect)(()=>{h()},[h]),(0,t.useEffect)(()=>{let t=t=>{!t.persisted||window.WC_AUTO_LOADER&&window.WC_AUTO_LOADER.run({urlBase:i(e),componentName:e})};return window.addEventListener("pageshow",t),()=>window.removeEventListener("pageshow",t)},[e])},"useWcCustomEvents",0,function(e,n,o){let a=(0,t.useRef)(o);(0,t.useEffect)(()=>{a.current=o},[o]),(0,t.useEffect)(()=>{let t=n.current??document.getElementById(`privacy-${e}`);if(!t)return;let o=Object.keys(a.current).map(e=>{let n=t=>{a.current[e]?.(t)};return t.addEventListener(e,n),{eventName:e,wrapped:n}});return()=>{o.forEach(e=>{let{eventName:n,wrapped:o}=e;return t.removeEventListener(n,o)})}},[e,n])},"useWcDeferredReady",0,function(e,n,o){(0,t.useEffect)(()=>{if(!o)return;let t=n.current??document.getElementById(`privacy-${e}`);if(!t)return;let a=requestAnimationFrame(()=>{t.setAttribute("ready","true"),t.ready="true"});return()=>cancelAnimationFrame(a)},[e,o,n])},"useWcReady",0,function(e){let{wcName:n,idSlug:o,readyEvents:a,readySelector:r,skeletonId:i,contentRef:s,wcRef:d}=e,[c,u]=(0,t.useState)(()=>{let e;return null!=customElements.get(n)&&(!r||(e=document.getElementById(l),e?.sheet!=null))});return(0,t.useEffect)(()=>{let e=d.current??document.getElementById(`privacy-${o}`);if(!e)return;let t=e=>!!e&&(r?null!==e.querySelector(r):e.childNodes.length>0);if(t(e.shadowRoot))return void u(e=>!e||e);let l=null,c=()=>{if(r&&!t(e.shadowRoot))return;l?.disconnect();let n=s.current,o=r?n?.previousElementSibling:document.getElementById(i);n&&(n.style.display="block",r&&(n.style.removeProperty("visibility"),n.style.removeProperty("height"),n.style.removeProperty("overflow"))),o?.id===i&&(o.style.display="none"),u(e=>!e||e)};if(a.forEach(t=>e.addEventListener(t,c)),r){let o=!1,r=()=>{let n=e.shadowRoot;if(!o&&n){if(t(n))return void c();(l=new MutationObserver(()=>{t(n)&&c()})).observe(n,{childList:!0,subtree:!0,attributes:!0})}};return r(),e.shadowRoot||customElements.whenDefined(n).then(r),()=>{o=!0,l?.disconnect(),a.forEach(t=>e.removeEventListener(t,c))}}let p=null,m=null,h=()=>{p&&clearInterval(p),m&&clearTimeout(m),p=null,m=null};return p=setInterval(()=>{t(e.shadowRoot)&&(u(e=>!e||e),h())},100),m=setTimeout(h,1e4),()=>{a.forEach(t=>e.removeEventListener(t,c)),h()}},[o,i,r,n]),(0,t.useEffect)(()=>{c&&performance.mark(`wc-ready:${n}`)},[c,n]),c},"useWcTokenSync",0,function(e,n,o,a){(0,t.useEffect)(()=>{if(void 0===o)return;let t=n.current??document.getElementById(`privacy-${e}`);t&&(t.token=o)},[o,e,a,n])}],674334);var c=e.i(629171);let u={"privacy-web-user-info":["https://cdnjs.cloudflare.com/ajax/libs/axios/1.20.0/axios.min.js","https://cdnjs.cloudflare.com/ajax/libs/photoswipe/5.3.8/umd/photoswipe.umd.min.js"],"privacy-web-auth":[]};e.s(["preloadWcAssets",0,function(e){let t,n,o=(t="20261130172619",n=`${"https://modules.privacy.com.br".replace(/\/$/,"")}/webcomponents/${e}`,{settings:`${n}/wc-settings.json?v=${t}`,scripts:[...u[e]??[],`${n}/${e}.umd.js?v=${t}`]});if(o)for(let e of((0,c.preload)(o.settings,{as:"fetch",crossOrigin:"anonymous",fetchPriority:"low"}),o.scripts))(0,c.preload)(e,{as:"script",fetchPriority:"low"})}],204283)},380879,e=>{"use strict";let t="data-splash-theme";e.s(["SPLASH_FROM_LOGIN_KEY",0,"splashFromLogin","SPLASH_THEME_ATTR",0,t,"applySplashTheme",0,function(){window.__privacyApplySplashTheme?.()},"clearSplashTheme",0,function(){document.documentElement.removeAttribute(t)}])},50149,(e,t,n)=>{"use strict";Object.defineProperty(n,"__esModule",{value:!0});var o={formatUrl:function(){return s},formatWithValidation:function(){return d},urlObjectKeys:function(){return l}};for(var a in o)Object.defineProperty(n,a,{enumerable:!0,get:o[a]});let r=e.r(744066)._(e.r(912772)),i=/https?|ftp|gopher|file/;function s(e){let{auth:t,hostname:n}=e,o=e.protocol||"",a=e.pathname||"",s=e.hash||"",l=e.query||"",d=!1;t=t?encodeURIComponent(t).replace(/%3A/i,":")+"@":"",e.host?d=t+e.host:n&&(d=t+(~n.indexOf(":")?`[${n}]`:n),e.port&&(d+=":"+e.port)),l&&"object"==typeof l&&(l=String(r.urlQueryToSearchParams(l)));let c=e.search||l&&`?${l}`||"";return o&&!o.endsWith(":")&&(o+=":"),e.slashes||(!o||i.test(o))&&!1!==d?(d="//"+(d||""),a&&"/"!==a[0]&&(a="/"+a)):d||(d=""),s&&"#"!==s[0]&&(s="#"+s),c&&"?"!==c[0]&&(c="?"+c),a=a.replace(/[?#]/g,encodeURIComponent),c=c.replace("#","%23"),`${o}${d}${a}${c}${s}`}let l=["auth","hash","host","hostname","href","path","pathname","port","protocol","query","search","slashes"];function d(e){return s(e)}},337863,(e,t,n)=>{"use strict";Object.defineProperty(n,"__esModule",{value:!0}),Object.defineProperty(n,"useMergedRef",{enumerable:!0,get:function(){return a}});let o=e.r(513994);function a(e,t){let n=(0,o.useRef)(null),a=(0,o.useRef)(null);return(0,o.useCallback)(o=>{if(null===o){let e=n.current;e&&(n.current=null,e());let t=a.current;t&&(a.current=null,t())}else e&&(n.current=r(e,o)),t&&(a.current=r(t,o))},[e,t])}function r(e,t){if("function"!=typeof e)return e.current=t,()=>{e.current=null};{let n=e(t);return"function"==typeof n?n:()=>e(null)}}("function"==typeof n.default||"object"==typeof n.default&&null!==n.default)&&void 0===n.default.__esModule&&(Object.defineProperty(n.default,"__esModule",{value:!0}),Object.assign(n.default,n),t.exports=n.default)},327504,(e,t,n)=>{"use strict";Object.defineProperty(n,"__esModule",{value:!0}),Object.defineProperty(n,"isLocalURL",{enumerable:!0,get:function(){return r}});let o=e.r(656891),a=e.r(938016);function r(e){if(!(0,o.isAbsoluteUrl)(e))return!0;try{let t=(0,o.getLocationOrigin)(),n=new URL(e,t);return n.origin===t&&(0,a.hasBasePath)(n.pathname)}catch(e){return!1}}},687298,(e,t,n)=>{"use strict";Object.defineProperty(n,"__esModule",{value:!0}),Object.defineProperty(n,"errorOnce",{enumerable:!0,get:function(){return o}});let o=e=>{}},572924,(e,t,n)=>{"use strict";Object.defineProperty(n,"__esModule",{value:!0});var o={default:function(){return g},useLinkStatus:function(){return v}};for(var a in o)Object.defineProperty(n,a,{enumerable:!0,get:o[a]});let r=e.r(744066),i=e.r(878275),s=r._(e.r(513994)),l=e.r(50149),d=e.r(172101),c=e.r(337863),u=e.r(656891),p=e.r(877980);e.r(293239);let m=e.r(461450),h=e.r(413531),f=e.r(327504),x=e.r(660147);function g(t){var n,o;let a,r,g,[v,b]=(0,s.useOptimistic)(h.IDLE_LINK_STATUS),y=(0,s.useRef)(null),{href:w,as:k,children:j,prefetch:E=null,passHref:N,replace:C,shallow:P,scroll:L,onClick:U,onMouseEnter:S,onTouchStart:R,legacyBehavior:A=!1,onNavigate:T,transitionTypes:O,ref:I,unstable_dynamicOnHover:B,...$}=t;a=j,A&&("string"==typeof a||"number"==typeof a)&&(a=(0,i.jsx)("a",{children:a}));let F=s.default.useContext(d.AppRouterContext),W=!1!==E,q=!1!==E?null===(o=E)||"auto"===o?x.FetchStrategy.PPR:x.FetchStrategy.Full:x.FetchStrategy.PPR,D="string"==typeof(n=k||w)?n:(0,l.formatUrl)(n);if(A){if(a?.$$typeof===Symbol.for("react.lazy"))throw Object.defineProperty(Error("`<Link legacyBehavior>` received a direct child that is either a Server Component, or JSX that was loaded with React.lazy(). This is not supported. Either remove legacyBehavior, or make the direct child a Client Component that renders the Link's `<a>` tag."),"__NEXT_ERROR_CODE",{value:"E863",enumerable:!1,configurable:!0});r=s.default.Children.only(a)}let M=A?r&&"object"==typeof r&&r.ref:I,z=s.default.useCallback(e=>(null!==F&&(y.current=(0,h.mountLinkInstance)(e,D,F,q,W,b)),()=>{y.current&&((0,h.unmountLinkForCurrentNavigation)(y.current),y.current=null),(0,h.unmountPrefetchableInstance)(e)}),[W,D,F,q,b]),H={ref:(0,c.useMergedRef)(z,M),onClick(t){A||"function"!=typeof U||U(t),A&&r.props&&"function"==typeof r.props.onClick&&r.props.onClick(t),!F||t.defaultPrevented||function(t,n,o,a,r,i,l){if("u">typeof window){let d,{nodeName:c}=t.currentTarget;if("A"===c.toUpperCase()&&((d=t.currentTarget.getAttribute("target"))&&"_self"!==d||t.metaKey||t.ctrlKey||t.shiftKey||t.altKey||t.nativeEvent&&2===t.nativeEvent.which)||t.currentTarget.hasAttribute("download"))return;if(!(0,f.isLocalURL)(n)){a&&(t.preventDefault(),location.replace(n));return}if(t.preventDefault(),i){let e=!1;if(i({preventDefault:()=>{e=!0}}),e)return}let{dispatchNavigateAction:u}=e.r(943811);s.default.startTransition(()=>{u(n,a?"replace":"push",!1===r?m.ScrollBehavior.NoScroll:m.ScrollBehavior.Default,o.current,l)})}}(t,D,y,C,L,T,O)},onMouseEnter(e){A||"function"!=typeof S||S(e),A&&r.props&&"function"==typeof r.props.onMouseEnter&&r.props.onMouseEnter(e),F&&W&&(0,h.onNavigationIntent)(e.currentTarget,!0===B)},onTouchStart:function(e){A||"function"!=typeof R||R(e),A&&r.props&&"function"==typeof r.props.onTouchStart&&r.props.onTouchStart(e),F&&W&&(0,h.onNavigationIntent)(e.currentTarget,!0===B)}};return(0,u.isAbsoluteUrl)(D)?H.href=D:A&&!N&&("a"!==r.type||"href"in r.props)||(H.href=(0,p.addBasePath)(D)),g=A?s.default.cloneElement(r,H):(0,i.jsx)("a",{...$,...H,children:a}),(0,i.jsx)(_.Provider,{value:v,children:g})}e.r(687298);let _=(0,s.createContext)(h.IDLE_LINK_STATUS),v=()=>(0,s.useContext)(_);("function"==typeof n.default||"object"==typeof n.default&&null!==n.default)&&void 0===n.default.__esModule&&(Object.defineProperty(n.default,"__esModule",{value:!0}),Object.assign(n.default,n),t.exports=n.default)},369492,976986,e=>{"use strict";let t=["pt","en","es"],n={"pt-BR":"pt",en:"en",es:"es"};function o(e){return n[e]??"pt"}function a(e){return t.includes(e)}e.s(["isKbLocale",0,a,"toKbLocale",0,o],976986);let r=/^\/help\/(pt|en|es)(?=\/|$)/,i=/^\/help\/(pt|en|es)(?:\/categories\/[^/]+)?$/,s=/^\/help\/(pt|en|es)\/articles\/[^/]+$/;function l(e){let t=r.exec(e)?.[1];return a(t)?t:null}function d(e){let t=a(e)?e:o(e);return`/help/${t}`}e.s(["HELP_SEARCH_MAX_LENGTH",0,200,"SEARCH_ID_PARAM",0,"sid","SEARCH_POSITION_PARAM",0,"pos","helpArticlePath",0,function(e,t){return`${d(t)}/articles/${encodeURIComponent(e)}`},"helpCategoryPath",0,function(e,t){return`${d(t)}/categories/${encodeURIComponent(e)}`},"helpHomePath",0,d,"helpLocaleFromPath",0,l,"helpSearchPath",0,function(e,t){return`${d(t)}/search?${new URLSearchParams({q:e}).toString()}`},"isHelpArticlePath",0,function(e){return s.test(e)},"isHelpListingPath",0,function(e){return i.test(e)},"localizedHelpPath",0,function(e,t){let n=arguments.length>2&&void 0!==arguments[2]?arguments[2]:"";if(!l(e))return null;let o=new URLSearchParams(n);o.delete("sid"),o.delete("pos");let a=e.replace(r,d(t));return o.size>0?`${a}?${o.toString()}`:a}],369492)},962597,e=>{"use strict";var t=e.i(878275),n=e.i(513994),o=e.i(939460),a=e.i(369492);let r=[{code:"pt-BR",label:"Português",short:"BR"},{code:"es",label:"Español",short:"ES"},{code:"en",label:"English",short:"EN"}],i=`
  .lang-dropdown {
    position: relative;
    display: inline-block;
  }

  .lang-dropdown__trigger {
    background: transparent;
    border: none;
    padding: 0;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    color: inherit;
    font: inherit;
  }
  .lang-dropdown__trigger:focus-visible {
    outline: 2px solid var(--color-privacy, #ff1d68);
    outline-offset: 2px;
    border-radius: 4px;
  }
  .lang-dropdown__trigger:disabled {
    cursor: default;
    opacity: 0.65;
  }
  /* Wrapper dos SVGs vindos do server: inline-flex pra transform/tamanho valerem. */
  .lang-dropdown__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
  }
  .lang-dropdown__icon > svg {
    height: 1em;
  }
  /* Spinner durante o router.refresh (troca de idioma). */
  .lang-dropdown__spin {
    animation: lang-dropdown-spin 0.8s linear infinite;
    transform-origin: center;
  }
  @keyframes lang-dropdown-spin {
    to { transform: rotate(360deg); }
  }

  /* Header — icon-only globe */
  .lang-dropdown--header .lang-dropdown__trigger {
    width: 32px;
    height: 32px;
    justify-content: center;
    border-radius: 50%;
    transition: background-color 0.15s ease;
  }
  .lang-dropdown--header .lang-dropdown__trigger:hover {
    background-color: rgba(0, 0, 0, 0.05);
  }
  .lang-dropdown__globe {
    width: 20px;
    height: 20px;
    pointer-events: none;
  }
  .lang-dropdown__globe > svg {
    width: 20px;
    height: 20px;
  }

  /* Footer — pill with globe + label */
  .lang-dropdown--footer .lang-dropdown__trigger {
    border: 1px solid var(--color-privacy-7, rgba(255, 255, 255, 0.5));
    border-radius: 24px;
    padding: 6px 14px;
    gap: 8px;
    color: var(--color-privacy-7, rgba(255, 255, 255, 0.7));
    font-size: 0.875rem;
  }
  .lang-dropdown--footer .lang-dropdown__trigger:hover {
    background-color: rgba(255, 255, 255, 0.05);
  }
  .lang-dropdown__globe-i { font-size: 0.95em; }
  .lang-dropdown__caret { font-size: 0.7em; opacity: 0.7; }

  /* Menu panel */
  .lang-dropdown__menu {
    position: absolute;
    z-index: 1000;
    margin: 6px 0 0;
    padding: 6px;
    list-style: none;
    min-width: 180px;
    background: #fff;
    border: 1px solid rgba(0, 0, 0, 0.08);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    color: #1a1a1a;
    font-size: 0.9rem;
  }
  .lang-dropdown--header .lang-dropdown__menu { right: 0; }
  .lang-dropdown--footer .lang-dropdown__menu {
    left: 0;
    bottom: 100%;
    margin: 0 0 6px;
  }

  .lang-dropdown__item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
  }
  .lang-dropdown__item:hover,
  .lang-dropdown__item:focus-visible {
    background-color: rgba(0, 0, 0, 0.05);
    outline: none;
  }
  .lang-dropdown__item.is-active {
    background-color: rgba(255, 29, 104, 0.06);
    color: var(--color-privacy, #ff1d68);
    font-weight: 600;
  }
  .lang-dropdown__item-short {
    display: inline-block;
    min-width: 28px;
    font-weight: 700;
    font-size: 0.75rem;
    letter-spacing: 0.5px;
    color: #6b7280;
  }
  .lang-dropdown__item.is-active .lang-dropdown__item-short {
    color: var(--color-privacy, #ff1d68);
  }
  .lang-dropdown__item-label { flex: 1; }
  .lang-dropdown__item-check { color: var(--color-privacy, #ff1d68); }
`;e.s(["LanguageDropdown",0,function(e){let{currentLocale:s,variant:l,icons:d}=e,c=(0,o.useRouter)(),[u,p]=(0,n.useTransition)(),[m,h]=(0,n.useState)(!1),f=(0,n.useRef)(null),x=(0,n.useRef)(null),g=r.find(e=>e.code===s)??r[0],_=(0,n.useCallback)(()=>{h(!1),x.current?.focus()},[]);function v(e){document.cookie=`lang=${e}; path=/; max-age=31536000; SameSite=Lax`,h(!1);let t=(0,a.localizedHelpPath)(window.location.pathname,e,window.location.search);if(t)return void p(()=>c.push(t));if("footer"===l){window.scrollTo(0,0),window.location.reload();return}p(()=>c.refresh())}return(0,n.useEffect)(()=>{if(m)return document.addEventListener("mousedown",e),document.addEventListener("keydown",t),()=>{document.removeEventListener("mousedown",e),document.removeEventListener("keydown",t)};function e(e){f.current?.contains(e.target)||h(!1)}function t(e){"Escape"===e.key&&_()}},[m,_]),(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)("style",{children:i}),(0,t.jsxs)("div",{ref:f,className:`lang-dropdown lang-dropdown--${l}`,children:[(0,t.jsx)("button",{ref:x,type:"button",className:"lang-dropdown__trigger","aria-haspopup":"listbox","aria-expanded":m,"aria-busy":u,disabled:u,"aria-label":`Idioma atual: ${g.label}. Clique para alterar.`,onClick:()=>h(e=>!e),children:"header"===l?(0,t.jsx)("span",{className:`lang-dropdown__icon lang-dropdown__globe${u?" lang-dropdown__spin":""}`,"aria-hidden":"true",children:u?d.pending:d.globe}):(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)("span",{className:`lang-dropdown__icon lang-dropdown__globe-i${u?" lang-dropdown__spin":""}`,"aria-hidden":"true",children:u?d.pending:d.globe}),(0,t.jsx)("span",{className:"lang-dropdown__label",children:g.label}),(0,t.jsx)("span",{className:"lang-dropdown__icon lang-dropdown__caret","aria-hidden":"true",children:d.caret})]})}),m&&(0,t.jsx)("ul",{role:"listbox","aria-label":"Idiomas disponíveis",className:"lang-dropdown__menu",children:r.map(e=>{let n=e.code===s;return(0,t.jsxs)("li",{role:"option","aria-selected":n,tabIndex:0,className:`lang-dropdown__item ${n?"is-active":""}`,onClick:()=>v(e.code),onKeyDown:t=>{("Enter"===t.key||" "===t.key)&&(t.preventDefault(),v(e.code))},children:[(0,t.jsx)("span",{className:"lang-dropdown__item-short",children:e.short}),(0,t.jsx)("span",{className:"lang-dropdown__item-label",children:e.label}),n&&(0,t.jsx)("span",{className:"lang-dropdown__icon lang-dropdown__item-check","aria-hidden":"true",children:d.check})]},e.code)})})]})]})}])},479300,e=>{"use strict";var t=e.i(878275),n=e.i(513994);let o="cookie-consent-hidden",a=`
  .${o} .cookie-container {
    display: none;
  }
  .cookie-container {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    padding: 40px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background-color: #f1f1f1;
    box-shadow: 0 2px 5px -2px #0d0b0b69;
    z-index: 9999;
  }
  .cookie-description {
    color: #212529;
    text-align: left;
  }
  /* Link da pol\xedtica: #fe754f (privacy.css, !important) sobre #f1f1f1 d\xe1 2,4:1.
     S\xf3 tokens da paleta: --color-privacy-5 (#333) d\xe1 12,6:1. Sublinhado pra n\xe3o
     depender s\xf3 da cor. Fallback = valor do token em privacy.components.css, que
     carrega sem bloquear a pintura (ver os tokens de 1\xaa pintura em globals.css). */
  .cookie-description a {
    color: var(--color-privacy-5, #333333) !important;
    text-decoration: underline;
  }
  /* P\xedlula no laranja da marca com texto creme, s\xf3 tokens da paleta (decis\xe3o de
     marca, 04/11/2026): fundo laranja leva texto creme. Contraste 2,07:1 — abaixo
     dos 4,5:1 do WCAG AA; o Lighthouse de acessibilidade mant\xe9m o n\xf3 reprovado
     (nota 96, n\xe3o 100). Antes era gradiente p\xeassego com texto branco (1,8–2,5:1),
     que s\xf3 escapava do auditor porque o axe n\xe3o mede fundo em gradiente. */
  .cookie-button {
    width: 100%;
    max-width: 250px;
    font-size: 14px;
    font-weight: 500; /* mesmo peso do bot\xe3o de assinatura */
    outline: none;
    box-shadow: none;
    border-radius: 30px;
    padding: 8px 18px 9px;
    background: var(--color-privacy, #f68d3d);
    color: var(--color-privacy-4, #f4eee5);
    border: none;
    margin-left: 32px;
    cursor: pointer;
  }
  .cookie-button:hover {
    background: var(--color-privacy-3, #fd7350);
  }
  .cookie-button:active {
    background: var(--color-privacy, #f68d3d);
  }
  @media (max-width: 768px) {
    .cookie-container {
      flex-direction: column;
      padding: 20px;
    }
    .cookie-button {
      margin-top: 24px;
      margin-left: 0px;
      max-width: 100%;
    }
  }
`;e.s(["CookieConsentBanner",0,function(e){let{description:r,acceptLabel:i}=e,[s,l]=(0,n.useState)(!1);return s?null:(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)("style",{children:a}),(0,t.jsxs)("div",{className:"cookie-container",children:[r,(0,t.jsx)("button",{type:"button",className:"cookie-button",onClick:()=>{try{localStorage.setItem("privacy_disclaimer","accepted")}catch{}document.documentElement.classList.add(o),l(!0)},children:i})]})]})}],479300)},823315,e=>{"use strict";var t=e.i(878275),n=e.i(513994),o=e.i(674334),a=e.i(204283),r=e.i(380879);let i=new Set;function s(e){let{hidden:n}=e;return(0,t.jsxs)("div",{id:"wc-skeleton-auth",className:"row","aria-hidden":"true",style:{display:n?"none":"flex"},children:[(0,t.jsx)("div",{className:"col-12",style:{marginBottom:"8px"},children:(0,t.jsx)("div",{className:"skeleton-content",children:(0,t.jsx)("div",{className:"animated-background",style:{height:"24px"}})})}),[0,1,2].map(e=>(0,t.jsx)("div",{className:"col-12",style:{marginBottom:"18px"},children:(0,t.jsx)("div",{className:"skeleton-content",children:(0,t.jsx)("div",{className:"animated-background",style:{height:"44px"}})})},e)),(0,t.jsxs)("div",{className:"col-12 d-flex justify-content-between",children:[(0,t.jsx)("div",{className:"w-25",children:(0,t.jsx)("div",{className:"skeleton-content",children:(0,t.jsx)("div",{className:"animated-background",style:{height:"24px"}})})}),(0,t.jsx)("div",{className:"w-25",children:(0,t.jsx)("div",{className:"skeleton-content",children:(0,t.jsx)("div",{className:"animated-background",style:{height:"24px"}})})})]}),(0,t.jsx)("div",{className:"col-12",style:{paddingTop:"4rem",paddingBottom:"3rem"},children:[0,1].map(e=>(0,t.jsx)("div",{className:"col-12",style:{marginBottom:"18px"},children:(0,t.jsx)("div",{className:"skeleton-content",children:(0,t.jsx)("div",{className:"animated-background",style:{height:"44px"}})})},e))})]})}function l(e){let{hidden:n,text:o}=e;return(0,t.jsxs)("div",{id:"wc-skeleton-auth",className:"auth-skel auth-skel--sign-up","aria-hidden":"true",style:{display:n?"none":"flex"},children:[(0,t.jsx)("div",{className:"animated-background auth-skel__segmented"}),(0,t.jsx)("div",{className:"animated-background auth-skel__title"}),(0,t.jsx)("div",{className:"animated-background auth-skel__subtitle-block"}),(0,t.jsx)("div",{className:"auth-skel__fields",children:[0,1,2].map(e=>(0,t.jsx)("div",{className:"animated-background auth-skel__input"},e))}),(0,t.jsxs)("div",{className:"auth-skel__terms",children:[(0,t.jsx)("span",{className:"animated-background auth-skel__checkbox"}),(0,t.jsx)("p",{className:"auth-skel__lcp auth-skel__terms-text",children:o})]}),(0,t.jsx)("div",{className:"animated-background auth-skel__button auth-skel__button--signup"}),(0,t.jsx)("div",{className:"auth-skel__social"})]})}function d(e){let{hidden:n,title:o,text:a}=e;return(0,t.jsxs)("div",{id:"wc-skeleton-auth",className:"auth-skel auth-skel--recovery","aria-hidden":"true",style:{display:n?"none":"flex"},children:[(0,t.jsxs)("div",{className:"auth-skel__lcp auth-skel__recovery-head",children:[(0,t.jsx)("span",{className:"auth-skel__recovery-narrow"}),(0,t.jsx)("span",{className:"auth-skel__recovery-title",children:o}),(0,t.jsx)("span",{className:"auth-skel__recovery-gap"}),(0,t.jsx)("span",{className:"auth-skel__recovery-sub",children:a})]}),(0,t.jsx)("div",{className:"animated-background auth-skel__input"}),(0,t.jsx)("div",{className:"animated-background auth-skel__button auth-skel__button--recovery"}),(0,t.jsx)("div",{className:"auth-skel__links"})]})}function c(e){let{hidden:n}=e;return(0,t.jsxs)("div",{id:"wc-skeleton-auth",className:"auth-modal-skeleton","aria-hidden":"true",style:{visibility:n?"hidden":"visible",pointerEvents:"none"},children:[(0,t.jsx)("div",{className:"animated-background auth-modal-skeleton__input"}),(0,t.jsx)("div",{className:"animated-background auth-modal-skeleton__input"}),(0,t.jsx)("div",{className:"animated-background auth-modal-skeleton__recovery"}),(0,t.jsx)("div",{className:"animated-background auth-modal-skeleton__submit"}),(0,t.jsx)("div",{className:"auth-modal-skeleton__divider",children:(0,t.jsx)("span",{className:"animated-background"})}),(0,t.jsx)("div",{className:"auth-modal-skeleton__social",children:[0,1,2,3].map(e=>(0,t.jsx)("span",{className:"animated-background"},e))}),(0,t.jsx)("div",{className:"animated-background auth-modal-skeleton__signup"})]})}let u=`
  /* Esqueletos por rota (cadastro, recupera\xe7\xe3o). Medidas da privacy.web.auth:
     Title.vue (.title-container mb 12, .subtitle-container mb 24, 328 px at\xe9
     425 px de tela) e SignUp.vue (.accept-terms-container pt 8 / mb 16,
     checkbox 20 px + 12 px). */
  /* Par\xe1grafo do LCP espera a Poppins (font-display: block). O navegador mede
     a \xe1rea do texto na 1\xaa pintura e n\xe3o remede quando a fonte troca: pintado
     com a fonte reserva, os termos do cadastro ocupam 3 linhas (16,5 mil px\xb2)
     e a WC, em Poppins com 4 linhas (22 mil px\xb2), tomava o LCP de volta
     (~7 s no Lighthouse). Mesmo arquivo do @font-face global, j\xe1 pr\xe9-carregado
     no layout: n\xe3o baixa nada a mais. Se a fonte passar de 3 s, o texto pinta
     com a reserva e o resultado \xe9 o de antes deste esqueleto. */
  @font-face {
    font-family: 'Poppins Esqueleto';
    src: url('/assets/fonts/Poppins/Poppins-400-latin.v24.woff2') format('woff2');
    font-weight: 400;
    font-style: normal;
    font-display: block;
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
  }
  /* T\xedtulo da recupera\xe7\xe3o (peso 500, tamb\xe9m pr\xe9-carregado no layout). */
  @font-face {
    font-family: 'Poppins Esqueleto';
    src: url('/assets/fonts/Poppins/Poppins-500-latin.v24.woff2') format('woff2');
    font-weight: 500;
    font-style: normal;
    font-display: block;
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
  }
  .auth-skel__lcp { font-family: 'Poppins Esqueleto', Poppins, sans-serif; }
  .auth-skel {
    flex-direction: column;
    width: 100%;
    font-family: Poppins, sans-serif;
    font-weight: 400;
    color: var(--color-privacy-5, #333333);
  }
  /* Abaixo do formul\xe1rio a WC ocupa mais espa\xe7o (o .mb-4 de 24 px do
     .app-wc; na recupera\xe7\xe3o, 32 px no total). Sem esta reserva, a vitrine
     abaixo descia ao montar a WC (CLS de 0,016 na recupera\xe7\xe3o). Medido como
     altura do .router com a WC menos a do esqueleto, celular e desktop. */
  .auth-skel--sign-up { padding-bottom: 24px; }
  .auth-skel--recovery { padding-bottom: 32px; }
  .auth-skel__segmented { height: 54px; margin-bottom: 24px; border-radius: 100px; }
  .auth-skel__title { height: 22px; width: 55%; margin-bottom: 12px; }
  .auth-skel__subtitle-block { height: 48px; margin-bottom: 24px; }
  .auth-skel__fields { display: flex; flex-direction: column; gap: 13px; margin-bottom: 12px; }
  .auth-skel__input { height: 56px; }
  .auth-skel__terms { display: flex; padding-top: 8px; margin-bottom: 16px; }
  .auth-skel__checkbox { flex: 0 0 20px; height: 20px; margin-right: 12px; }
  .auth-skel__terms-text { flex: 1; margin: 0; font-size: 14px; line-height: 16px; }
  .auth-skel__button { border-radius: 100px; }
  /* PwtButton md do toolkit (o "Confirmar" sem degrad\xea, privacy.web.auth #413). */
  .auth-skel__button--signup { height: 44px; }
  .auth-skel__social { height: 169px; }
  /* Recupera\xe7\xe3o: t\xedtulo (H2 da WC, 20/22 peso 500) + 12 px + subt\xedtulo em
     linhas de 24 px (o span 14 px da WC fica no strut 16/24 do
     .subtitle-container). Bloco sem strut (font-size/line-height 0) e tudo
     alinhado no topo, para cada linha ter exatamente a altura da WC. */
  .auth-skel__recovery-head { margin-bottom: 24px; font-size: 0; line-height: 0; }
  .auth-skel__recovery-title { font-size: 20px; line-height: 22px; font-weight: 500; letter-spacing: -0.5px; vertical-align: top; }
  .auth-skel__recovery-gap { display: inline-block; width: 100%; height: 12px; vertical-align: top; }
  .auth-skel__recovery-sub { font-size: 14px; line-height: 24px; vertical-align: top; }
  .auth-skel > .auth-skel__input + .auth-skel__button--recovery { margin-top: 13px; }
  .auth-skel__button--recovery { height: 44px; }
  .auth-skel__links { height: 20px; margin-top: 48px; }
  @media (max-width: 425px) {
    .auth-skel__recovery-head, .auth-skel__subtitle-block { width: 328px; }
  }
  /* Na WC o t\xedtulo usa a largura da coluna (100vw - 32 px) e s\xf3 o subt\xedtulo
     fica em 328 px. Abaixo de 360 px a coluna fica mais estreita que 328: o
     float vazio estreita a 1\xaa linha do t\xedtulo para a mesma largura, e ele
     quebra no mesmo ponto da WC (es "Confirma tu correo electr\xf3nico" em
     320 px). O texto continua inline no bloco, no mesmo candidato a LCP. */
  .auth-skel__recovery-narrow { display: none; }
  @media (max-width: 359px) {
    .auth-skel__recovery-narrow { display: block; float: right; width: calc(360px - 100vw); height: 22px; }
  }
  .skeleton-content {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .animated-background {
    background-color: #e0e0e0;
    border-radius: 4px;
    animation: privacy-skeleton-pulse 1.5s ease-in-out infinite;
  }
`;e.s(["AuthWC",0,function(e){let{locale:p,appSettings:m,view:h="",showLoginSocial:f="",profileName:x="",returnUrl:g="",federated:_="",allowRouteManipulation:v=!0,waitForStyles:b=!1,loadFailedLabel:y="",preloadAssets:w=!1,skeleton:k}=e;w&&(0,a.preloadWcAssets)("privacy-web-auth");let[j,E]=(0,n.useState)(!1),[N,C]=(0,n.useState)(!1),P=(0,n.useRef)(!1),L=(0,n.useCallback)(()=>{!function e(){P.current||(window.WC_AUTO_LOADER?(P.current=!0,i.has("privacy-web-auth")||(i.add("privacy-web-auth"),window.WC_AUTO_LOADER.run({urlBase:(0,o.resolveWcUrlBase)("privacy-web-auth"),componentName:"privacy-web-auth"}))):requestAnimationFrame(e))}()},[]);(0,n.useEffect)(()=>{let e=document.getElementById("privacy-web-auth");if(!e)return;let t=null,n=null,o=null,a=()=>{t&&clearInterval(t),n&&clearTimeout(n),o&&clearTimeout(o),t=n=o=null},r=!1,i=!1,s=[],l=()=>{r||(E(!0),a())},d=()=>{r||(a(),C(!0))},c=()=>{if(!b)return void l();let t=e.shadowRoot,n=!!t?.querySelector("input");t&&n&&!i&&(i=!0,(function(e,t){let n=new Set;for(let t of e.querySelectorAll("style"))for(let e of t.textContent?.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)??[])n.add(new URL(e[1],document.baseURI).href);return Promise.all([...n].map(e=>new Promise((n,o)=>{let a=document.createElement("link");a.rel="preload",a.as="style",a.href=e,a.onload=()=>n(),a.onerror=()=>o(Error("auth_styles_unavailable")),t.push(a),document.head.append(a)})))})(t,s).then(()=>requestAnimationFrame(()=>requestAnimationFrame(l))).catch(d))};return e.addEventListener("ready",c),e.addEventListener("loaded",c),b?t=setInterval(c,100):n=setTimeout(()=>{t=setInterval(()=>{e.shadowRoot&&e.shadowRoot.childNodes.length>0&&c()},100)},3e3),o=setTimeout(()=>{a(),b&&d()},2e4),()=>{r=!0,e.removeEventListener("ready",c),e.removeEventListener("loaded",c),s.forEach(e=>e.remove()),a()}},[b]),(0,n.useEffect)(()=>{L()},[L]),(0,n.useEffect)(()=>{let e=document.getElementById("privacy-web-auth");if(!e)return;let t=()=>{try{sessionStorage.setItem(r.SPLASH_FROM_LOGIN_KEY,String(Date.now()))}catch{}};return e.addEventListener("success-login",t),()=>e.removeEventListener("success-login",t)},[]),(0,n.useEffect)(()=>{if(!b||!j)return;let e=document.getElementById("privacy-web-auth")?.shadowRoot?.querySelector('input:not([type="hidden"]):not([type="password"]):not([disabled])');e?.focus({preventScroll:!0})},[j,b]);let U=n.default.createElement("privacy-web-auth",{id:"privacy-web-auth","app-settings":m,locale:p,view:h,"show-login-social":f,"profile-name":x,"return-url":g,federated:_,"allow-route-manipulation":String(v)},n.default.createElement("div",{key:"captcha-slot",slot:"captcha",id:"captcha-container",className:"d-flex justify-content-center"}));return N?(0,t.jsx)("a",{href:`/auth?route=sign-in&returnUrl=${encodeURIComponent(g)}`,children:y}):b?(0,t.jsxs)("div",{className:"auth-modal-stage","data-loading":j?void 0:"true",children:[(0,t.jsx)(c,{hidden:j}),(0,t.jsx)("div",{id:"wc-content-auth","aria-hidden":!j,inert:!j,style:{display:"block",position:j?"relative":"absolute",width:"100%",visibility:j?"visible":"hidden",pointerEvents:j?"auto":"none"},children:U}),(0,t.jsx)("style",{children:u})]}):(0,t.jsxs)(t.Fragment,{children:[k?.route==="sign-up"?(0,t.jsx)(l,{hidden:j,text:k.text}):k?.route==="recovery-password"?(0,t.jsx)(d,{hidden:j,title:k.title,text:k.text}):(0,t.jsx)(s,{hidden:j}),(0,t.jsx)("div",{id:"wc-content-auth","aria-hidden":!j,inert:!j,style:{display:j?"block":"none"},children:U}),(0,t.jsx)("style",{children:u})]})}])},709761,e=>{"use strict";var t=e.i(878275),n=e.i(513994);let o=(0,e.i(184976).requireEnv)("https://modules.privacy.com.br","NEXT_PUBLIC_WC_CDN_URL"),a=new Set,r=`
  .open-feed-skeleton {
    box-sizing: border-box;
    margin: 0 auto;
    padding: 0 0.5rem 50px;
    max-width: 95%;
    min-width: 200px;
  }
  .open-feed-skeleton__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 1.5rem 0;
  }
  .open-feed-skeleton__title {
    /* Mesmos valores do h2 da WC (OpenFeedTitle.vue). Mudou l\xe1, muda aqui:
       t\xedtulo maior na WC rouba o LCP — ver nota em app/(public)/auth/page.tsx. */
    font-size: 28px;
    font-weight: 600;
    line-height: 1.2;
    margin: 0;
    min-width: 170px;
    color: var(--color-outline-border, #23201f);
  }
  .open-feed-skeleton__creators {
    display: flex;
    align-items: center;
    max-width: 100%;
  }
  .open-feed-skeleton__creators img {
    display: block;
    width: 190px;
    height: 46px;
  }
  .open-feed-skeleton__description {
    display: none;
  }
  .open-feed-skeleton__post {
    padding: 16px 0 0;
    margin-bottom: 1rem;
  }
  .open-feed-skeleton__post-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
  }
  .open-feed-skeleton__avatar {
    flex: none;
    width: 64px;
    height: 64px;
    border-radius: 50%;
  }
  .open-feed-skeleton__lines {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
  }
  .open-feed-skeleton__lines span {
    height: 14px;
  }
  .open-feed-skeleton__text {
    height: 40px;
    margin: 12px 18px;
  }
  .open-feed-skeleton__media {
    aspect-ratio: 4 / 5;
  }
  .open-feed-skeleton .animated-background {
    display: block;
    background-color: #e0e0e0;
    border-radius: 4px;
    animation: privacy-skeleton-pulse 1.5s ease-in-out infinite;
  }
  @media (max-width: 500px) {
    .open-feed-skeleton__creators {
      margin-right: -16px;
      overflow: hidden;
    }
  }
  @media (min-width: 992px) {
    .open-feed-skeleton__head {
      display: block;
      max-width: 600px;
      margin: 0;
    }
    .open-feed-skeleton__title {
      font-size: 56px;
      font-weight: 400;
    }
    .open-feed-skeleton__creators {
      display: none;
    }
    .open-feed-skeleton__description {
      display: block;
      margin: 16px 0 0;
      font-size: 24px;
      color: var(--color-privacy-5, #333333);
    }
    .open-feed-skeleton__post {
      max-width: 524px;
    }
  }
  @media (min-width: 1024px) {
    .open-feed-skeleton {
      max-width: 50%;
      min-width: 800px;
    }
  }
`;e.s(["OpenFeedWC",0,function(e){let{locale:i,appSettings:s,title:l,description:d,creatorsImageUrl:c}=e,[u,p]=(0,n.useState)(!1),m=(0,n.useRef)(!1),h=(0,n.useCallback)(()=>{!function e(){m.current||(window.WC_AUTO_LOADER?(m.current=!0,a.has("privacy-web-open-feed")||(a.add("privacy-web-open-feed"),window.WC_AUTO_LOADER.run({urlBase:`${o}/webcomponents`,componentName:"privacy-web-open-feed"}))):requestAnimationFrame(e))}()},[]);(0,n.useEffect)(()=>{let e=document.getElementById("privacy-web-open-feed");if(!e)return;let t=()=>p(!0);e.addEventListener("ready",t);let n=null,o=null,a=()=>{n&&clearInterval(n),o&&clearTimeout(o),n=null,o=null};return n=setInterval(()=>{let t=e.shadowRoot;t&&t.childNodes.length>0&&(p(!0),a())},100),o=setTimeout(a,1e4),()=>{e.removeEventListener("ready",t),a()}},[]),(0,n.useEffect)(()=>{h()},[h]);let f=n.default.createElement("privacy-web-open-feed",{id:"privacy-web-open-feed","app-settings":s,locale:i});return(0,t.jsxs)("div",{id:"wc-slot-open-feed",style:{minHeight:800,display:"flow-root"},children:[(0,t.jsx)("style",{children:r}),(0,t.jsx)("div",{id:"wc-skeleton-open-feed",style:{display:u?"none":"block"},children:(0,t.jsxs)("div",{className:"open-feed-skeleton",children:[(0,t.jsxs)("div",{className:"open-feed-skeleton__head",children:[(0,t.jsx)("h2",{className:"open-feed-skeleton__title",children:l}),c?(0,t.jsx)("div",{className:"open-feed-skeleton__creators","aria-hidden":"true",children:(0,t.jsx)("img",{src:c,alt:"",width:190,height:46,decoding:"async"})}):null,(0,t.jsx)("p",{className:"open-feed-skeleton__description",children:d})]}),(0,t.jsx)("div",{className:"open-feed-skeleton__posts","aria-hidden":"true",children:[0,1].map(e=>(0,t.jsxs)("div",{className:"open-feed-skeleton__post",children:[(0,t.jsxs)("div",{className:"open-feed-skeleton__post-header",children:[(0,t.jsx)("span",{className:"animated-background open-feed-skeleton__avatar"}),(0,t.jsxs)("span",{className:"open-feed-skeleton__lines",children:[(0,t.jsx)("span",{className:"animated-background",style:{width:"40%"}}),(0,t.jsx)("span",{className:"animated-background",style:{width:"25%"}})]})]}),(0,t.jsx)("div",{className:"animated-background open-feed-skeleton__text"}),(0,t.jsx)("div",{className:"animated-background open-feed-skeleton__media"})]},e))})]})}),(0,t.jsx)("div",{id:"wc-content-open-feed",style:{display:u?"block":"none"},children:f})]})}])}]);