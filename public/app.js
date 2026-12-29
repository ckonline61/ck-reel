(function () {
  var $ = function (i) { return document.getElementById(i); };
  // खुला है या बंद: भारत के समय से
  var o = $('open');
  if (o) {
    var n = new Date(Date.now() + 198e5), d = n.getUTCDay(), h = n.getUTCHours(), on = d && h >= 9 && h < 19;
    var next = d && h < 9 ? 'आज सुबह 9 बजे खुलेगा' : d === 6 || d === 0 ? 'सोमवार सुबह 9 बजे खुलेगा' : 'कल सुबह 9 बजे खुलेगा';
    o.textContent = on ? 'अभी खुला है, शाम 7 बजे तक' : 'अभी बंद है, ' + next; o.className = 'open ' + (on ? 'yes' : 'no');
  }
  // कागज़ की सूची
  var sel = $('svc'), data = $('svcdata');
  if (sel && data) {
    data = JSON.parse(data.textContent);
    var draw = function () {
      var s = data[sel.value], ul = $('docs'); ul.textContent = '';
      s.d.forEach(function (t) { var li = document.createElement('li'), l = document.createElement('label'), c = document.createElement('input'), sp = document.createElement('span'); c.type = 'checkbox'; sp.textContent = t; l.append(c, sp); li.append(l); ul.append(li); });
      $('extra').textContent = s.x; $('ask').href = '/order?s=' + sel.value; $('more').href = '/sewayen/' + sel.value;
    };
    sel.addEventListener('change', draw); draw();
    $('sheet').addEventListener('submit', function (e) { e.preventDefault(); });
  }
  // सेवा खोजना: हिंदी या English, दोनों से
  var q = $('q');
  if (q) {
    q.closest('.search').hidden = false;
    var rows = [].slice.call(document.querySelectorAll('[data-k]')), secs = [].slice.call(document.querySelectorAll('.dir'));
    q.addEventListener('input', function () {
      var w = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean), n = 0;
      rows.forEach(function (r) { var ok = w.every(function (x) { return r.dataset.k.indexOf(x) > -1; }); r.hidden = !ok; if (ok) n++; });
      secs.forEach(function (d) { d.hidden = w.length > 0 && !d.querySelector('[data-k]:not([hidden])'); });
      $('none').hidden = n > 0;
    });
  }
  // Order का button दो बार न दबे
  document.querySelectorAll('.oform').forEach(function (f) { f.addEventListener('submit', function () { var b = f.querySelector('button'); setTimeout(function () { b.disabled = true; }, 0); setTimeout(function () { b.disabled = false; }, 8000); }); });
  // Resume में लिखा नाम और mobile, इसी browser से, खबर वाले फॉर्म में
  var kf = $('kform');
  if (kf) { try { var rs = JSON.parse(sessionStorage.getItem('ckresume') || '{}'); if (!kf.elements.name.value && rs.name) kf.elements.name.value = rs.name; if (!kf.phone.value && rs.phone) kf.phone.value = rs.phone; } catch (e) {} }
  var al = $('allsel');
  if (al) { al.hidden = false; al.addEventListener('click', function () { var c = [].slice.call(document.querySelectorAll('.pickrow input')), on = c.some(function (x) { return !x.checked; }); c.forEach(function (x) { x.checked = on; }); }); }
  window.addEventListener('pageshow', function () { document.querySelectorAll('.pickrow input').forEach(function (x) { x.checked = false; }); document.querySelectorAll('.oform button').forEach(function (b) { b.disabled = false; }); });
})();
