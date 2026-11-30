/* SP Image Compressor — all processing happens locally in the browser
   (Canvas API + FileReader). No image is uploaded anywhere. */
(function () {
  'use strict';

  var ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  var QUALITY_STEPS = [0.92, 0.85, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];
  var items = [];
  var selectedId = null;
  var idCounter = 0;

  var $ = function (id) { return document.getElementById(id); };
  var els = {};

  function fmtBytes(n) {
    if (!isFinite(n) || n < 0) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  // Fit (w,h) inside maxW x maxH, keeping aspect ratio. Never upscale.
  function scaleDims(w, h, maxW, maxH) {
    var s = 1;
    if (maxW && w > maxW) s = Math.min(s, maxW / w);
    if (maxH && h > maxH) s = Math.min(s, maxH / h);
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
  }

  function extFor(format) {
    return format === 'jpeg' ? 'jpg' : format;
  }

  function mimeFor(format) {
    return format === 'jpeg' ? 'image/jpeg' : format === 'png' ? 'image/png' : 'image/webp';
  }

  function outName(item) {
    var base = item.name.replace(/\.[^.]+$/, '');
    var suffix = (els.suffix.value || '-compressed').trim() || '-compressed';
    return base + suffix + '.' + extFor(item.format);
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function showNotice(kind, msg) {
    var n = $('notice');
    n.hidden = false;
    n.className = 'notice ' + kind;
    n.textContent = msg;
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read this image file.')); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (b) resolve(b); else reject(new Error('The browser could not encode this image.'));
      }, type, quality);
    });
  }

  function readDefaults() {
    return {
      format: els.gFormat.value,
      quality: parseFloat(els.gQuality.value),
      maxW: parseInt(els.gMaxW.value, 10) || 0,
      maxH: parseInt(els.gMaxH.value, 10) || 0,
      targetKB: parseInt(els.gTarget.value, 10) || 0
    };
  }

  function applyDefaultsToAll() {
    var d = readDefaults();
    items.forEach(function (it) {
      it.format = d.format; it.quality = d.quality;
      it.maxW = d.maxW; it.maxH = d.maxH; it.targetKB = d.targetKB;
    });
    renderList();
    compressAll();
    toast('Settings applied to all images.');
  }

  async function compressItem(it) {
    it.status = 'busy'; it.error = ''; updateCard(it);
    try {
      var dims = scaleDims(it.width, it.height, it.maxW, it.maxH);
      var canvas = document.createElement('canvas');
      canvas.width = dims.w; canvas.height = dims.h;
      var ctx = canvas.getContext('2d');
      if (it.format === 'jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, dims.w, dims.h); }
      ctx.drawImage(it.img, 0, 0, dims.w, dims.h);
      var type = mimeFor(it.format);
      var blob, usedQuality = it.quality, reached = true;

      if (it.format === 'png' || !it.targetKB) {
        blob = await canvasToBlob(canvas, type, it.format === 'png' ? undefined : it.quality);
      } else {
        // Target size: try decreasing quality until the file fits.
        blob = null;
        for (var i = 0; i < QUALITY_STEPS.length; i++) {
          var q = QUALITY_STEPS[i];
          if (q > it.quality) continue;
          var b = await canvasToBlob(canvas, type, q);
          if (b.size <= it.targetKB * 1024) { blob = b; usedQuality = q; break; }
          blob = b; usedQuality = q;
        }
        if (blob && blob.size > it.targetKB * 1024) reached = false;
      }

      if (it.compUrl) URL.revokeObjectURL(it.compUrl);
      it.compBlob = blob;
      it.compUrl = URL.createObjectURL(blob);
      it.compSize = blob.size;
      it.compW = dims.w; it.compH = dims.h;
      it.usedQuality = usedQuality;
      it.reachedTarget = reached;
      it.status = 'done';
    } catch (e) {
      it.status = 'error';
      it.error = e.message || 'Compression failed.';
    }
    updateCard(it);
    updateTotals();
    if (selectedId === it.id) renderCompare();
  }

  function compressAll() {
    items.forEach(function (it) { compressItem(it); });
  }

  async function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var added = 0, skipped = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (ACCEPTED.indexOf(f.type) === -1) { skipped++; continue; }
      try {
        var loaded = await loadImageFromFile(f);
        var d = readDefaults();
        var it = {
          id: ++idCounter, name: f.name, type: f.type, size: f.size,
          width: loaded.img.naturalWidth, height: loaded.img.naturalHeight,
          img: loaded.img, url: loaded.url,
          format: d.format, quality: d.quality, maxW: d.maxW, maxH: d.maxH, targetKB: d.targetKB,
          status: 'pending', compBlob: null, compUrl: '', compSize: 0, compW: 0, compH: 0,
          usedQuality: d.quality, reachedTarget: true, error: ''
        };
        items.push(it);
        added++;
        compressItem(it);
      } catch (e) { skipped++; }
    }
    renderList();
    updateTotals();
    if (added) {
      if (!selectedId && items.length) { selectedId = items[0].id; renderCompare(); }
      showNotice('success', added + ' image' + (added > 1 ? 's' : '') + ' added and compressed locally.' +
        (skipped ? ' ' + skipped + ' file(s) were skipped because they are not JPEG, PNG, WebP or GIF.' : ''));
    } else if (skipped) {
      showNotice('error', 'No images added — only JPEG, PNG, WebP and GIF files are accepted.');
    }
  }

  function removeItem(id) {
    var idx = items.findIndex(function (x) { return x.id === id; });
    if (idx === -1) return;
    var it = items[idx];
    URL.revokeObjectURL(it.url);
    if (it.compUrl) URL.revokeObjectURL(it.compUrl);
    items.splice(idx, 1);
    if (selectedId === id) { selectedId = items.length ? items[0].id : null; }
    renderList(); updateTotals(); renderCompare();
  }

  function clearAll() {
    if (!items.length) return;
    if (!window.confirm('Remove all ' + items.length + ' image(s) from this page? Nothing has been uploaded anywhere.')) return;
    items.forEach(function (it) {
      URL.revokeObjectURL(it.url);
      if (it.compUrl) URL.revokeObjectURL(it.compUrl);
    });
    items = []; selectedId = null;
    renderList(); updateTotals(); renderCompare();
    showNotice('info', 'All images removed.');
  }

  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function downloadItem(it) {
    if (!it.compBlob) { toast('Compress this image first.'); return; }
    downloadBlob(it.compBlob, outName(it));
    toast('Downloading ' + outName(it));
  }

  async function downloadAllZip() {
    var ready = items.filter(function (x) { return x.compBlob; });
    if (!ready.length) { toast('Add and compress at least one image first.'); return; }
    var pending = items.filter(function (x) { return !x.compBlob; });
    if (pending.length) { toast('Compressing the remaining images first…'); await Promise.all(pending.map(compressItem)); }
    try {
      var entries = [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it.compBlob) continue;
        var buf = new Uint8Array(await it.compBlob.arrayBuffer());
        entries.push({ name: outName(it), data: buf });
      }
      var zip = window.SPZip.createZip(entries);
      downloadBlob(zip, 'sp-image-compressor-images.zip');
      toast('ZIP downloaded — ' + entries.length + ' image(s).');
    } catch (e) {
      showNotice('warn', 'The ZIP could not be built (' + (e.message || 'unknown error') + '). Use “Download all separately” instead.');
    }
  }

  function downloadAllSeparate() {
    var ready = items.filter(function (x) { return x.compBlob; });
    if (!ready.length) { toast('Add and compress at least one image first.'); return; }
    ready.forEach(function (it, i) {
      setTimeout(function () { downloadBlob(it.compBlob, outName(it)); }, i * 350);
    });
    toast('Downloading ' + ready.length + ' file(s) one by one.');
  }

  function pctSaved(it) {
    if (!it.compSize || !it.size) return 0;
    return Math.round((1 - it.compSize / it.size) * 100);
  }

  function cardHTML(it) {
    var saved = pctSaved(it);
    var savedPill = '';
    if (it.status === 'done') {
      savedPill = saved >= 0
        ? '<span class="pill good">' + saved + '% smaller</span>'
        : '<span class="pill bad">' + Math.abs(saved) + '% larger</span>';
    }
    var targetNote = '';
    if (it.status === 'done' && it.targetKB && !it.reachedTarget) {
      targetNote = '<span class="pill warn">Target ' + it.targetKB + ' KB not reached — smallest this format allows at these dimensions is ' + fmtBytes(it.compSize) + '</span>';
    }
    var statusText = it.status === 'done' ? '<span class="status done">Compressed</span>'
      : it.status === 'busy' ? '<span class="status busy">Compressing…</span>'
      : it.status === 'error' ? '<span class="status err">' + escapeHtml(it.error) + '</span>'
      : '<span class="status">Waiting…</span>';
    var compInfo = it.status === 'done'
      ? '<b>' + fmtBytes(it.compSize) + '</b> · ' + it.compW + ' × ' + it.compH + ' px · ' + it.format.toUpperCase() +
        (it.format === 'png' ? '' : ' · quality ' + Math.round(it.usedQuality * 100) + '%')
      : '—';
    return '<article class="img-card" data-id="' + it.id + '">' +
      '<div class="img-card-head"><div><h3>' + escapeHtml(it.name) + '</h3>' +
      '<p class="img-meta">Original: <b>' + fmtBytes(it.size) + '</b> · ' + it.width + ' × ' + it.height + ' px · ' + escapeHtml(it.type) + '</p></div>' +
      '<button type="button" class="btn btn-danger btn-remove" data-id="' + it.id + '">Remove</button></div>' +
      '<div class="thumbs"><figure class="thumb"><img src="' + it.url + '" alt="Original preview of ' + escapeHtml(it.name) + '"><figcaption>Original — ' + fmtBytes(it.size) + '</figcaption></figure>' +
      '<figure class="thumb">' + (it.compUrl
        ? '<img src="' + it.compUrl + '" alt="Compressed preview of ' + escapeHtml(it.name) + '"><figcaption>Compressed — ' + fmtBytes(it.compSize) + '</figcaption>'
        : '<div class="empty" style="margin:10px">Compressed preview will appear here.</div><figcaption>Compressed — waiting</figcaption>') +
      '</figure></div>' +
      '<div class="card-controls">' +
      '<div class="field"><label for="fmt-' + it.id + '">Output format</label><select id="fmt-' + it.id + '" data-field="format" data-id="' + it.id + '">' +
      ['jpeg', 'png', 'webp'].map(function (f) { return '<option value="' + f + '"' + (it.format === f ? ' selected' : '') + '>' + f.toUpperCase() + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="q-' + it.id + '">Quality — <span class="q-val">' + Math.round(it.quality * 100) + '%</span></label>' +
      '<input type="range" id="q-' + it.id + '" min="10" max="100" value="' + Math.round(it.quality * 100) + '" data-field="quality" data-id="' + it.id + '">' +
      '<span class="hint">Applies to JPEG and WebP only; PNG is lossless.</span></div>' +
      '<div class="field"><label for="mw-' + it.id + '">Max width (px)</label><input type="number" id="mw-' + it.id + '" min="0" max="8000" step="10" value="' + (it.maxW || '') + '" placeholder="No limit" data-field="maxW" data-id="' + it.id + '"></div>' +
      '<div class="field"><label for="tg-' + it.id + '">Target size (KB)</label><input type="number" id="tg-' + it.id + '" min="0" max="51200" step="10" value="' + (it.targetKB || '') + '" placeholder="Optional" data-field="targetKB" data-id="' + it.id + '"></div>' +
      '</div>' +
      '<div class="result-line">' + statusText + '<span>' + compInfo + '</span>' + savedPill + targetNote + '</div>' +
      '<div class="btn-row">' +
      '<button type="button" class="btn btn-ghost btn-compare" data-id="' + it.id + '">Compare before / after</button>' +
      '<button type="button" class="btn btn-download" data-id="' + it.id + '"' + (it.compBlob ? '' : ' disabled') + '>Download compressed</button>' +
      '</div></article>';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderList() {
    var list = $('imgList');
    if (!items.length) {
      list.innerHTML = '<div class="empty"><p><strong>No images yet.</strong></p><p>Drop images above or choose files to start compressing. Everything stays on your device.</p></div>';
      $('batchActions').style.display = 'none';
      return;
    }
    list.innerHTML = items.map(cardHTML).join('');
    $('batchActions').style.display = 'flex';
  }

  function updateCard(it) {
    var card = document.querySelector('.img-card[data-id="' + it.id + '"]');
    if (!card) { renderList(); return; }
    var tmp = document.createElement('div');
    tmp.innerHTML = cardHTML(it);
    card.replaceWith(tmp.firstChild);
  }

  function updateTotals() {
    var orig = items.reduce(function (s, x) { return s + x.size; }, 0);
    var comp = items.reduce(function (s, x) { return s + (x.compSize || 0); }, 0);
    $('totOrig').textContent = items.length ? fmtBytes(orig) : '—';
    $('totComp').textContent = items.length && comp ? fmtBytes(comp) : '—';
    $('totSaved').textContent = items.length && orig && comp ? Math.round((1 - comp / orig) * 100) + '%' : '—';
    $('totCount').textContent = String(items.length);
  }

  function renderCompare() {
    var box = $('compareBox');
    var it = items.find(function (x) { return x.id === selectedId; });
    if (!it || !it.compUrl) {
      box.innerHTML = '<div class="empty"><p>Select an image and compress it to compare the original with the compressed version here.</p></div>';
      $('compareSlider').disabled = true;
      return;
    }
    $('compareSlider').disabled = false;
    box.innerHTML =
      '<div class="compare-labels"><span>Original — ' + fmtBytes(it.size) + '</span><span>Compressed — ' + fmtBytes(it.compSize) + ' (' + pctSaved(it) + '% smaller)</span></div>' +
      '<div class="compare-wrap" id="compareWrap">' +
      '<img src="' + it.url + '" alt="Original version of ' + escapeHtml(it.name) + '">' +
      '<div class="compare-top" id="compareTop"><img src="' + it.compUrl + '" alt="Compressed version of ' + escapeHtml(it.name) + '"></div>' +
      '<div class="compare-divider" id="compareDivider" style="left:50%"></div>' +
      '</div>' +
      '<p class="small muted" style="margin-top:8px">Drag the slider: left side shows the original, right side shows the compressed image. File: ' + escapeHtml(it.name) + '</p>';
    applyCompareSplit(parseInt($('compareSlider').value, 10));
  }

  function applyCompareSplit(v) {
    var top = $('compareTop'), div = $('compareDivider');
    if (!top || !div) return;
    top.style.clipPath = 'inset(0 0 0 ' + v + '%)';
    div.style.left = v + '%';
  }

  function bindEvents() {
    var dz = $('dropzone'), input = $('fileInput');
    dz.addEventListener('click', function () { input.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    input.addEventListener('change', function () { addFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('drag'); });
    });
    dz.addEventListener('drop', function (e) { addFiles(e.dataTransfer.files); });

    els.gQuality.addEventListener('input', function () { $('gQualityVal').textContent = els.gQuality.value + '%'; });
    $('applyAllBtn').addEventListener('click', applyDefaultsToAll);
    $('compressAllBtn').addEventListener('click', function () { compressAll(); toast('Compressing all images…'); });
    $('zipBtn').addEventListener('click', downloadAllZip);
    $('dlAllBtn').addEventListener('click', downloadAllSeparate);
    $('clearBtn').addEventListener('click', clearAll);

    $('imgList').addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var id = parseInt(btn.getAttribute('data-id'), 10);
      var it = items.find(function (x) { return x.id === id; });
      if (!it) return;
      if (btn.classList.contains('btn-remove')) removeItem(id);
      else if (btn.classList.contains('btn-download')) downloadItem(it);
      else if (btn.classList.contains('btn-compare')) { selectedId = id; renderCompare(); $('compare').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });

    var debounce = {};
    $('imgList').addEventListener('input', function (e) {
      var t = e.target, field = t.getAttribute('data-field');
      if (!field) return;
      var id = parseInt(t.getAttribute('data-id'), 10);
      var it = items.find(function (x) { return x.id === id; });
      if (!it) return;
      if (field === 'format') it.format = t.value;
      else if (field === 'quality') {
        it.quality = parseInt(t.value, 10) / 100;
        var lbl = t.closest('.field').querySelector('.q-val');
        if (lbl) lbl.textContent = t.value + '%';
      } else if (field === 'maxW') it.maxW = parseInt(t.value, 10) || 0;
      else if (field === 'targetKB') it.targetKB = parseInt(t.value, 10) || 0;
      clearTimeout(debounce[id]);
      debounce[id] = setTimeout(function () { compressItem(it); }, 450);
    });

    $('compareSlider').addEventListener('input', function (e) { applyCompareSplit(parseInt(e.target.value, 10)); });
  }

  function init() {
    ['gFormat', 'gQuality', 'gMaxW', 'gMaxH', 'gTarget', 'suffix'].forEach(function (id) { els[id] = $(id); });
    bindEvents();
    renderList();
    updateTotals();
    renderCompare();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // Exposed for the Node test harness only.
  window.__spImageTest = { fmtBytes: fmtBytes, scaleDims: scaleDims, QUALITY_STEPS: QUALITY_STEPS };
})();
