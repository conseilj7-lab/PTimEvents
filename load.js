'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createWindow } = require('./dom');

function extractApp(file){
  const src = fs.readFileSync(file, 'utf8');
  const i = src.indexOf("<script>\n'use strict';");
  const end = src.indexOf('\n</script>', i);
  const js = src.slice(i + '<script>'.length, end);
  // corps de <body> sans les scripts
  const bStart = src.indexOf('<body');
  const bodyOpen = src.indexOf('>', bStart) + 1;
  let body = src.slice(bodyOpen, src.lastIndexOf('</body>'));
  body = body.replace(/<script[\s\S]*?<\/script>/g, '');
  return { js, body };
}

function boot(opts = {}){
  const file = opts.file || path.join(__dirname, '..', 'index.html');
  const { js, body } = extractApp(file);
  const win = createWindow(opts);
  win.document.body.innerHTML = body;
  if(opts.storage) Object.keys(opts.storage).forEach(k => win.localStorage.setItem(k, opts.storage[k]));
  if(opts.session) Object.keys(opts.session).forEach(k => win.sessionStorage.setItem(k, opts.session[k]));

  const sandbox = win;
  sandbox.global = sandbox;
  vm.createContext(sandbox);
  const errors = [];
  sandbox.onerror = e => errors.push(String(e));
  try {
    vm.runInContext(js, sandbox, { filename: 'app.js', displayErrors: true });
  } catch (e) {
    errors.push(e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e));
  }
  win.errors = errors;
  // exécuter un handler inline comme le ferait le navigateur
  win.run = (code) => vm.runInContext(code, sandbox);
  win.click = (id) => {
    const el = win.document.getElementById(id);
    if(!el) throw new Error('élément introuvable : #' + id);
    const oc = el.getAttribute('onclick');
    if(oc) return vm.runInContext(oc, sandbox);
    el.click();
  };
  return win;
}

module.exports = { boot };
