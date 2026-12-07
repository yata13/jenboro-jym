/*
 * Jenboro Gym & Spa — page renderer.
 *
 * Renders the components exported from Claude Design (design/*.dc.html) with
 * Preact. tools/build.mjs uses the same code to pre-render every page to
 * static HTML, so the site is readable before (and without) JavaScript; in
 * the browser this file then takes over that HTML and makes it interactive
 * (language switch, menus, tabs, filters, gallery viewer, booking form).
 *
 * A template is a JSON tree: a string is text, an array is
 * [tag, attributes, ...children]. Holes are written {{ path }}.
 */
(function (root) {
  'use strict';

  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  var WHOLE = /^\{\{\s*([^}]+?)\s*\}\}$/;
  var BOOLEAN_ATTRS = {
    checked: 1, disabled: 1, selected: 1, hidden: 1, required: 1, readonly: 1,
    multiple: 1, autofocus: 1, open: 1, novalidate: 1, playsinline: 1,
    muted: 1, autoplay: 1, loop: 1, controls: 1, inert: 1
  };
  var LANG_KEY = 'jenboro-lang';

  function lookup(path, scope) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (path === 'undefined') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^'[^']*'$|^"[^"]*"$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.');
    var v = scope[parts[0]];
    for (var i = 1; i < parts.length && v != null; i++) v = v[parts[i]];
    return v;
  }

  function text(str, scope) {
    return str.replace(HOLE, function (_, p) {
      var v = lookup(p, scope);
      return v == null || v === false ? '' : String(v);
    });
  }

  function value(str, scope) {
    if (typeof str !== 'string' || str.indexOf('{{') < 0) return str;
    var m = WHOLE.exec(str);
    return m ? lookup(m[1], scope) : text(str, scope);
  }

  function camel(name) {
    return name.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
  }

  function createRuntime(preact, defs, opts) {
    opts = opts || {};
    var h = preact.h, Component = preact.Component, Fragment = preact.Fragment;
    var store = { lang: opts.lang || 'en', live: [] };
    var classes = {};
    var links = opts.links || {};

    // Links between design screens (Gym.dc.html) point at site pages (gym.html).
    function link(href) {
      var m = /^(?:\.?\/)?([\w-]+)\.dc\.html(#.*)?$/.exec(href);
      return m && links[m[1]] ? links[m[1]] + (m[2] || '') : href;
    }

    function setLang(lang) {
      if (!lang || lang === store.lang) return;
      store.lang = lang;
      if (opts.onLang) opts.onLang(lang);
      store.live.slice().forEach(function (c) {
        Component.prototype.setState.call(c, { lang: lang });
      });
    }

    function push(out, node) {
      if (node == null || node === false || node === '') return;
      var last = out.length - 1;
      if (typeof node === 'string' && typeof out[last] === 'string') out[last] += node;
      else out.push(node);
    }

    function walk(node, scope, out, owner) {
      if (typeof node === 'string') {
        push(out, node.indexOf('{{') < 0 ? node : text(node, scope));
        return;
      }
      var tag = node[0], attrs = node[1] || {}, kids = node.slice(2), i;

      if (tag === 'sc-if') {
        if (value(attrs.value, scope)) for (i = 0; i < kids.length; i++) walk(kids[i], scope, out);
        return;
      }
      if (tag === 'sc-for') {
        var list = value(attrs.list, scope) || [];
        var as = attrs.as || 'item';
        for (var n = 0; n < list.length; n++) {
          var s = Object.create(scope);
          s[as] = list[n];
          s.$index = n;
          for (i = 0; i < kids.length; i++) walk(kids[i], s, out);
        }
        return;
      }
      if (tag === 'dc-import') {
        var cprops = {};
        for (var a in attrs) {
          if (a === 'name' || a.indexOf('hint-') === 0) continue;
          cprops[camel(a)] = value(attrs[a], scope);
        }
        out.push(h(get(attrs.name), cprops));
        return;
      }

      var props = {};
      for (var k in attrs) {
        if (k.indexOf('hint-') === 0) continue;
        var v = value(attrs[k], scope);
        var name = k === 'className' ? 'class' : k === 'htmlFor' ? 'for' : k;
        if (BOOLEAN_ATTRS[name.toLowerCase()] && v === '') v = true;
        if (name === 'href' && typeof v === 'string') v = link(v);
        if (name === 'onChange' && (tag === 'textarea' || (tag === 'input' && !/^(checkbox|radio|file)$/.test(attrs.type || '')))) name = 'onInput';
        props[name] = v;
      }
      if (owner) props['data-dc'] = owner;
      var children = [];
      for (i = 0; i < kids.length; i++) walk(kids[i], scope, children);
      out.push(h(tag, props, children));
    }

    function DCLogic(props, context) {
      Component.call(this, props, context);
      this.state = { lang: store.lang };
    }
    DCLogic.prototype = Object.create(Component.prototype);
    DCLogic.prototype.constructor = DCLogic;
    DCLogic.prototype.renderVals = function () { return {}; };
    DCLogic.prototype.setState = function (update, cb) {
      if (update && typeof update === 'object' && 'lang' in update) {
        var rest = {}, any = false;
        for (var key in update) if (key !== 'lang') { rest[key] = update[key]; any = true; }
        setLang(update.lang);
        if (any) Component.prototype.setState.call(this, rest, cb);
        else if (cb) cb();
        return;
      }
      Component.prototype.setState.call(this, update, cb);
    };
    DCLogic.prototype.render = function () {
      var name = this.constructor.dcName;
      var vals = this.renderVals() || {};
      var out = [];
      var tpl = defs[name].tpl;
      for (var i = 0; i < tpl.length; i++) walk(tpl[i], vals, out, typeof tpl[i] === 'string' ? null : name);
      while (out.length && typeof out[0] === 'string' && !out[0].trim()) out.shift();
      while (out.length && typeof out[out.length - 1] === 'string' && !out[out.length - 1].trim()) out.pop();
      return out.length === 1 ? out[0] : h(Fragment, null, out);
    };
    DCLogic.prototype.componentDidMount = function () { store.live.push(this); };
    DCLogic.prototype.componentWillUnmount = function () {
      var i = store.live.indexOf(this);
      if (i >= 0) store.live.splice(i, 1);
    };

    function get(name) {
      if (classes[name]) return classes[name];
      var def = defs[name];
      if (!def) throw new Error('Unknown component: ' + name);
      var Cls = def.logic && def.logic(DCLogic);
      if (!Cls) {
        Cls = function (props, context) { DCLogic.call(this, props, context); };
        Cls.prototype = Object.create(DCLogic.prototype);
        Cls.prototype.constructor = Cls;
      }
      Cls.dcName = name;
      Cls.displayName = name;
      classes[name] = Cls;
      return Cls;
    }

    return { get: get, setLang: setLang, store: store };
  }

  function storedLang() {
    try { return root.localStorage.getItem(LANG_KEY) === 'am' ? 'am' : 'en'; } catch (e) { return 'en'; }
  }

  // Browser entry point: each page's script calls DCRuntime.boot(...).
  function boot(defs, mounts, links) {
    var preact = root.preact;
    var rt = createRuntime(preact, defs, {
      links: links,
      lang: storedLang(),
      onLang: function (lang) {
        try { root.localStorage.setItem(LANG_KEY, lang); } catch (e) { /* private mode */ }
        root.document.documentElement.lang = lang;
      }
    });
    for (var id in mounts) {
      var el = root.document.getElementById(id);
      if (el) preact.render(preact.h(rt.get(mounts[id]), {}), el);
    }
    // A link such as index.html#about points at the desktop layout; on a
    // phone, scroll to the same section of the mobile layout instead.
    var hash = root.location.hash.slice(1);
    if (hash) {
      var target = root.document.getElementById(hash);
      var alt = root.document.getElementById('m-' + hash);
      if (alt && (!target || !target.offsetParent)) alt.scrollIntoView();
    }
    return rt;
  }

  root.DCRuntime = { createRuntime: createRuntime, boot: boot, LANG_KEY: LANG_KEY };
})(typeof window !== 'undefined' ? window : globalThis);
