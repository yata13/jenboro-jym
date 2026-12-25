// Builds the Jenboro Gym & Spa website from the Claude Design files.
//
//   npm install      (once)
//   npm run build
//
// Reads design/*.dc.html and writes the finished site to the repository root:
// index.html, gym.html, spa.html, packages.html, schedule.html, gallery.html,
// contact.html and assets/. Each page holds both layouts from the design —
// desktop and mobile — and shows the one that fits the screen.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'htmlparser2';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import * as preact from 'preact';
import renderToString from 'preact-render-to-string';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = path.join(ROOT, 'design');
const BREAKPOINT = 1000; // px: below this the mobile design is used (the desktop navbar hides its links at 980 px)

await import(path.join(ROOT, 'assets/js/dc.js'));
const { createRuntime } = globalThis.DCRuntime;

// Page file names for each design screen.
const SITE = {
  index: {
    desktop: 'Main', mobile: 'HomeMobile',
    title: 'Jenboro Gym & Spa — Train hard. Recover deep. | Addis Ababa',
    description: 'Strength, boxing, taekwondo and dance — then a Moroccan bath that resets your whole week. Gym and spa in one place in Addis Ababa.'
  },
  gym: {
    desktop: 'GymDesktop', mobile: 'Gym',
    title: 'Gym & Classes — Jenboro Gym & Spa',
    description: 'Strength floor, cardio zone, boxing corner and studio. Boxing, taekwondo, dance and coached strength classes at Jenboro, Addis Ababa.'
  },
  spa: {
    desktop: 'SpaDesktop', mobile: 'Spa',
    title: 'Spa & Moroccan Bath — Jenboro Gym & Spa',
    description: 'The Moroccan bath ritual — steam, black-soap scrub, massage and rest — plus massages and treatments at Jenboro Spa, Addis Ababa.'
  },
  packages: {
    desktop: 'PackagesDesktop', mobile: 'Packages',
    title: 'Packages & Prices — Jenboro Gym & Spa',
    description: 'Full, Off-Peak, Ladies & Residence and Couple packages, loyalty rates and day use prices at Jenboro Gym & Spa, Addis Ababa.'
  },
  schedule: {
    desktop: 'ScheduleDesktop', mobile: 'Schedule',
    title: 'Weekly Schedule — Jenboro Gym & Spa',
    description: 'The weekly class schedule at Jenboro: team bicycle, aerobics, boxing, taekwondo and dance. The gym is open 24/7.'
  },
  gallery: {
    desktop: 'GalleryDesktop', mobile: 'Gallery',
    title: 'Gallery — Jenboro Gym & Spa',
    description: 'Photos and videos from the Jenboro gym floor, classes and Moroccan bath.'
  },
  contact: {
    desktop: 'ContactDesktop', mobile: 'Contact',
    title: 'Contact & Booking — Jenboro Gym & Spa',
    description: 'Book a visit to Jenboro Gym & Spa in Addis Ababa by phone, Telegram, WhatsApp or the booking form.'
  }
};

const LINKS = {};
for (const [page, p] of Object.entries(SITE)) {
  LINKS[p.desktop] = page + '.html';
  LINKS[p.mobile] = page + '.html';
}

const warnings = [];
const warn = (msg) => warnings.push(msg);

// ---------------------------------------------------------------- parsing

function parseComponent(name) {
  const file = path.join(DESIGN, name + '.dc.html');
  const doc = parseDocument(fs.readFileSync(file, 'utf8'), {
    lowerCaseTags: false,
    lowerCaseAttributeNames: false,
    recognizeSelfClosing: false,
    decodeEntities: true
  });
  const find = (node, test) => {
    for (const c of node.children || []) {
      if (test(c)) return c;
      const f = find(c, test);
      if (f) return f;
    }
    return null;
  };
  const xdc = find(doc, (n) => n.type === 'tag' && n.name === 'x-dc');
  if (!xdc) throw new Error(name + ': no <x-dc> element');
  const script = find(doc, (n) => n.type === 'script' && n.attribs && n.attribs.type === 'text/x-dc');

  const links = [];
  let css = '';
  const tpl = [];
  for (const c of xdc.children) {
    if (c.type === 'tag' && c.name === 'helmet') {
      for (const hc of c.children) {
        if (hc.type === 'tag' && hc.name === 'link') links.push({ ...hc.attribs });
        else if (hc.type === 'style') css += hc.children.map((t) => t.data).join('') + '\n';
      }
      continue;
    }
    const n = toAst(c);
    if (n !== null) tpl.push(n);
  }
  const logic = script ? script.children.map((t) => t.data).join('').trim() : '';
  return { name, tpl, css, links, logic };
}

function toAst(node) {
  if (node.type === 'text') return node.data;
  if (node.type === 'comment' || node.type === 'directive') return null;
  if (node.type === 'tag' || node.type === 'script' || node.type === 'style') {
    const kids = [];
    for (const c of node.children || []) {
      const k = toAst(c);
      if (k !== null) kids.push(k);
    }
    const attrs = { ...node.attribs };
    return [node.name, Object.keys(attrs).length ? attrs : 0, ...kids];
  }
  return null;
}

function walkAst(nodes, fn) {
  for (const n of nodes) {
    if (typeof n === 'string') continue;
    fn(n);
    walkAst(n.slice(2), fn);
  }
}

function imports(comp) {
  const out = [];
  walkAst(comp.tpl, (n) => {
    if (n[0] === 'dc-import' && n[1] && n[1].name && !out.includes(n[1].name)) out.push(n[1].name);
  });
  return out;
}

// ---------------------------------------------------------- transforms

// Links between design screens become links between site pages.
function rewriteLinks(comp) {
  walkAst(comp.tpl, (n) => {
    const a = n[1];
    if (!a || typeof a.href !== 'string') return;
    const m = /^(?:\.?\/)?([\w-]+)\.dc\.html(#.*)?$/.exec(a.href);
    if (!m) return;
    if (!LINKS[m[1]]) { warn(`${comp.name}: link to ${a.href} has no page`); return; }
    a.href = LINKS[m[1]] + (m[2] || '');
  });
}

// Both layouts live in one document, so ids in the mobile layout get an
// "m-" prefix (otherwise SVG gradients and #anchors would point into the
// hidden desktop layout).
function prefixIds(comps, prefix) {
  const ids = new Set();
  for (const c of comps) walkAst(c.tpl, (n) => { if (n[1] && typeof n[1].id === 'string') ids.add(n[1].id); });
  const ref = (id) => (ids.has(id) ? prefix + id : id);
  for (const c of comps) {
    walkAst(c.tpl, (n) => {
      const a = n[1];
      if (!a) return;
      for (const k of Object.keys(a)) {
        let v = a[k];
        if (typeof v !== 'string') continue;
        if (k === 'id') v = prefix + v;
        else if (k === 'for' || k === 'list' || /^aria-(labelledby|describedby|controls|owns|activedescendant)$/.test(k)) v = v.split(/\s+/).map(ref).join(' ');
        else if ((k === 'href' || k === 'xlink:href') && v.startsWith('#')) v = '#' + ref(v.slice(1));
        v = v.replace(/url\(\s*#([^)\s]+)\s*\)/g, (_, id) => `url(#${ref(id)})`);
        a[k] = v;
      }
    });
  }
}

// Mobile artboards are drawn 390 px wide; on the site they fill the screen.
function fluidMobileRoot(comp) {
  for (const n of comp.tpl) {
    if (typeof n === 'string' || !n[1] || typeof n[1].style !== 'string') continue;
    n[1].style = n[1].style
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d && !/^max-width:\s*390px$/.test(d) && !/^min-height:\s*\d+px$/.test(d))
      .map((d) => (/^width:\s*390px$/.test(d) ? 'width:100%' : d))
      .join(';');
  }
}

// Styles from each component apply only inside that component (and the
// components it imports), so the two layouts on a page cannot clash.
function scopeCss(comp) {
  const root = postcss.parse(comp.css);
  const keyframes = new Set();
  root.walkAtRules(/keyframes$/i, (at) => {
    keyframes.add(at.params.trim());
    at.params = comp.name + '__' + at.params.trim();
  });
  comp.keyframes = keyframes;
  const rename = (v) => v.replace(/-?[A-Za-z_][\w-]*/g, (w) => (keyframes.has(w) ? comp.name + '__' + w : w));
  root.walkDecls(/^(-webkit-)?animation(-name)?$/i, (d) => { d.value = rename(d.value); });

  const scope = `:where([data-dc="${comp.name}"],[data-dc="${comp.name}"] *)`;
  const pageRules = [];
  root.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    const scoped = [];
    const global = [];
    for (const sel of rule.selectors) {
      if (/^\s*(html|body|:root)\b/i.test(sel)) global.push(sel);
      else scoped.push(scopeSelector(sel, scope));
    }
    if (global.length) {
      if (rule.parent.type === 'root') pageRules.push(rule.clone({ selectors: global }).toString());
      else warn(`${comp.name}: page-level rule inside @${rule.parent.name} dropped: ${global.join(', ')}`);
    }
    if (scoped.length) rule.selectors = scoped;
    else rule.remove();
  });
  comp.scopedCss = root.toString().trim();
  comp.pageCss = pageRules.join('\n');

  // Inline style="animation: …" in the template uses the renamed keyframes.
  walkAst(comp.tpl, (n) => {
    if (n[1] && typeof n[1].style === 'string' && /animation/.test(n[1].style)) {
      n[1].style = n[1].style.replace(/(animation(?:-name)?\s*:\s*)([^;]+)/g, (_, k, v) => k + rename(v));
    }
  });
}

function scopeSelector(sel, scope) {
  let insertAt = null;
  selectorParser((selectors) => {
    const s = selectors.first;
    for (const node of s.nodes) {
      const pseudoElement = node.type === 'pseudo' && (node.value.startsWith('::') || /^:(before|after|first-line|first-letter)$/i.test(node.value));
      if (node.type === 'combinator' || pseudoElement) { insertAt = node.sourceIndex; break; }
    }
  }).processSync(sel);
  const s = sel.trim();
  if (insertAt === null) return s + scope;
  const before = sel.slice(0, insertAt).replace(/\s+$/, '');
  return (before.trim() + scope + sel.slice(before.length)).trim();
}

function classesUsed(comp) {
  const used = new Set();
  walkAst(comp.tpl, (n) => {
    const c = n[1] && n[1].class;
    if (typeof c === 'string') c.replace(/\{\{[^}]*\}\}/g, ' ').split(/\s+/).filter(Boolean).forEach((x) => used.add(x));
  });
  return used;
}

function classesDefined(css) {
  const out = new Set();
  css.replace(/\.(-?[_a-zA-Z][\w-]*)/g, (_, c) => out.add(c));
  return out;
}

// ------------------------------------------------------------------ build

const comps = {};
const load = (name) => {
  if (!comps[name]) {
    comps[name] = parseComponent(name);
    comps[name].imports = imports(comps[name]);
    comps[name].imports.forEach(load);
  }
  return comps[name];
};
for (const p of Object.values(SITE)) { load(p.desktop); load(p.mobile); }

const tree = (name, out = []) => {
  if (!out.includes(name)) { out.push(name); comps[name].imports.forEach((c) => tree(c, out)); }
  return out;
};

// Which layout each component belongs to (a component used in both would
// need its ids handled twice — the design keeps them separate).
const role = {};
for (const p of Object.values(SITE)) {
  for (const n of tree(p.desktop)) role[n] = role[n] && role[n] !== 'desktop' ? 'both' : 'desktop';
  for (const n of tree(p.mobile)) role[n] = role[n] && role[n] !== 'mobile' ? 'both' : 'mobile';
}
for (const [n, r] of Object.entries(role)) if (r === 'both') warn(`${n} is used by both layouts`);

for (const c of Object.values(comps)) rewriteLinks(c);
const mobileComps = Object.values(comps).filter((c) => role[c.name] === 'mobile');
prefixIds(mobileComps, 'm-');
for (const p of Object.values(SITE)) {
  fluidMobileRoot(comps[p.mobile]);
  for (const n of comps[p.mobile].imports) if (role[n] === 'mobile') fluidMobileRoot(comps[n]);
}
for (const c of Object.values(comps)) scopeCss(c);

// Report classes a component uses but nobody above it defines.
for (const p of Object.values(SITE)) {
  for (const top of [p.desktop, p.mobile]) {
    const check = (name, inherited) => {
      const defined = new Set([...inherited, ...classesDefined(comps[name].css)]);
      for (const cl of classesUsed(comps[name])) if (!defined.has(cl)) warn(`${name}: class "${cl}" has no style rule in scope`);
      comps[name].imports.forEach((i) => check(i, defined));
    };
    check(top, new Set());
  }
}

const runtimeDefs = {};
for (const c of Object.values(comps)) {
  // eslint-disable-next-line no-new-func
  const logic = c.logic ? new Function('DCLogic', c.logic + '\n;return typeof Component === "undefined" ? null : Component;') : null;
  runtimeDefs[c.name] = { tpl: c.tpl, logic };
}

const fontLinks = (names) => {
  const seen = new Set();
  const out = [];
  for (const n of names) for (const l of comps[n].links) {
    if (!l.href || seen.has(l.href)) continue;
    seen.add(l.href);
    out.push(`<link rel="${l.rel || 'stylesheet'}" href="${escAttr(l.href)}">`);
  }
  return out.join('\n');
};

function escAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Small fixes for things that only show up on a real site.
const SITE_FIXES = [
  '/* The mobile menu opens inside the header; lift the header over the sticky Call/Telegram/Book bar while it is open. */',
  '[data-dc="MobileHeader"]:has(.menu){z-index:70!important}',
  '/* On small laptops keep the desktop navbar on one line. */',
  '.v-desk header a,.v-desk header button{white-space:nowrap}',
  '@media (max-width:1240px){.v-desk header nav{gap:18px!important}.v-desk header>div{gap:18px!important}.v-desk header .lbl{display:none}.v-desk header .nb,.v-desk header .btn-line{padding:0 16px!important}}'
].join('\n');

function pageCss(p) {
  const desk = tree(p.desktop);
  const mob = tree(p.mobile);
  const block = (names) => names.map((n) => comps[n].scopedCss && `/* ${n} */\n${comps[n].scopedCss}`).filter(Boolean).join('\n');
  const pageLevel = (names) => names.map((n) => comps[n].pageCss).filter(Boolean).join('\n');
  return [
    'html{-webkit-text-size-adjust:100%;text-size-adjust:100%}',
    'body{margin:0}',
    `@media (max-width:${BREAKPOINT - 0.02}px){.v-desk{display:none!important}}`,
    `@media (min-width:${BREAKPOINT}px){.v-mob{display:none!important}}`,
    `@media (min-width:${BREAKPOINT}px){\n${pageLevel(desk)}\n}`,
    `@media (max-width:${BREAKPOINT - 0.02}px){\n${pageLevel(mob)}\n}`,
    block(desk),
    block(mob),
    SITE_FIXES
  ].join('\n');
}

function serializeDefs(names) {
  const parts = names.map((n) => {
    const c = comps[n];
    const logic = c.logic ? `function (DCLogic) {\n${c.logic}\nreturn Component;\n}` : 'null';
    return `${JSON.stringify(n)}: {\ntpl: ${JSON.stringify(c.tpl)},\nlogic: ${logic}\n}`;
  });
  return `{\n${parts.join(',\n')}\n}`;
}

function render(name) {
  const rt = createRuntime(preact, runtimeDefs, { lang: 'en', links: LINKS });
  return renderToString(preact.h(rt.get(name), {}));
}

fs.mkdirSync(path.join(ROOT, 'assets/js/pages'), { recursive: true });
{
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/preact/package.json'), 'utf8'));
  const lib = fs.readFileSync(path.join(ROOT, 'node_modules/preact/dist/preact.min.umd.js'), 'utf8');
  fs.writeFileSync(path.join(ROOT, 'assets/js/preact.min.js'), `/*! Preact ${pkg.version} | MIT License | Copyright (c) 2015-present Jason Miller | https://preactjs.com */\n` + lib);
}

for (const [page, p] of Object.entries(SITE)) {
  const names = [...new Set([...tree(p.desktop), ...tree(p.mobile)])];
  const js = `/* Generated by tools/build.mjs from design/*.dc.html — edit the design files, then run npm run build. */\nDCRuntime.boot(${serializeDefs(names)}, ${JSON.stringify({ 'v-desk': p.desktop, 'v-mob': p.mobile })}, ${JSON.stringify(LINKS)});\n`;
  fs.writeFileSync(path.join(ROOT, 'assets/js/pages', page + '.js'), js);

  const html = `<!doctype html>
<!-- Generated by tools/build.mjs from design/${p.desktop}.dc.html and design/${p.mobile}.dc.html. Edit those, then run: npm run build -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escHtml(p.title)}</title>
<meta name="description" content="${escAttr(p.description)}">
<meta name="theme-color" content="#05070C">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Jenboro Gym &amp; Spa">
<meta property="og:title" content="${escAttr(p.title)}">
<meta property="og:description" content="${escAttr(p.description)}">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fontLinks(names)}
<style>
${pageCss(p)}
</style>
<script>try{if(localStorage.getItem('${'jenboro-lang'}')==='am')document.documentElement.lang='am'}catch(e){}</script>
</head>
<body>
<div id="v-desk" class="v-desk">${render(p.desktop)}</div>
<div id="v-mob" class="v-mob">${render(p.mobile)}</div>
<script src="assets/js/preact.min.js" defer></script>
<script src="assets/js/dc.js" defer></script>
<script src="assets/js/pages/${page}.js" defer></script>
</body>
</html>
`;
  fs.writeFileSync(path.join(ROOT, page + '.html'), html);
  console.log(`built ${page}.html  (${Math.round(html.length / 1024)} KB html, ${Math.round(js.length / 1024)} KB js)`);
}

if (warnings.length) {
  console.log('\nNotes:');
  for (const w of [...new Set(warnings)]) console.log('  - ' + w);
}
