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
      $('extra').textContent = s.x; $('ask').href = s.w; $('more').href = '/sewayen/' + sel.value;
    };
    sel.addEventListener('change', draw); draw();
    $('sheet').addEventListener('submit', function (e) { e.preventDefault(); });
  }
})();
