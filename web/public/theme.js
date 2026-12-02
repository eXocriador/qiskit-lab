// A separate file because the site's CSP has no inline scripts; it runs before the first paint.
try {
  var t = localStorage.getItem('qiskit-lab.theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}
