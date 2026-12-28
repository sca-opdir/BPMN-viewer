'use strict';

const byId = id => document.getElementById(id);
const fileInput = byId('file-input');
const dropZone = byId('drop-zone');
const status = byId('status');
const diagramPanel = byId('diagram-panel');
const canvasElement = byId('canvas');
const xmlEditor = byId('xml');

let modeler = null;
let busy = false;
let syncedXml = '';
let graphDirty = false;
let unsaved = false;
let procedureName = 'Nouvelle procédure';

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function xmlDirty() {
  return xmlEditor.value !== syncedXml;
}

function selectedElements() {
  if (!modeler) return [];
  return [...new Set(modeler.get('selection').get().map(e => e.labelTarget || e))];
}

function selectedTimer() {
  const elements = selectedElements();
  if (elements.length !== 1) return null;
  const element = elements[0];
  const definition = element.businessObject?.eventDefinitions?.find(
    d => d.$type === 'bpmn:TimerEventDefinition'
  );
  return definition ? { element, definition } : null;
}

function updateControls() {
  const ready = !!modeler && !busy;
  byId('browse').disabled = busy;
  byId('new-diagram').disabled = busy;
  fileInput.disabled = busy;
  canvasElement.inert = busy;
  xmlEditor.disabled = !ready;
  ['zoom-in', 'zoom-out', 'fit', 'fullscreen', 'copy-xml',
    'update-xml', 'update-graph', 'download-bpmn', 'download-svg', 'print-pdf']
    .forEach(id => { byId(id).disabled = !ready; });
  byId('undo').disabled = !ready || !modeler.get('commandStack').canUndo();
  byId('redo').disabled = !ready || !modeler.get('commandStack').canRedo();
  byId('timer-properties').disabled = !ready || !selectedTimer();
  const hasSelection = ready && selectedElements().length > 0;
  ['fill-color', 'stroke-color', 'apply-color', 'reset-color'].forEach(
    id => { byId(id).disabled = !hasSelection; }
  );

  const sync = byId('sync-state');
  const textDirty = !!modeler && xmlDirty();
  sync.classList.toggle('pending', graphDirty || textDirty);
  sync.textContent = !modeler ? 'Aucun diagramme ouvert'
    : graphDirty && textDirty ? 'Graphe et XML modifiés séparément — choisissez la version à conserver.'
    : graphDirty ? 'Graphe modifié — actualisez le XML.'
    : textDirty ? 'XML modifié — actualisez le graphe.'
    : 'Graphe et XML synchronisés.';
}

function setBusy(value) {
  busy = value;
  if (modeler) {
    const keyboard = modeler.get('keyboard');
    if (value) keyboard.unbind();
    else keyboard.bind(document);
  }
  updateControls();
}

function completeLabel() {
  const editing = modeler?.get('directEditing');
  if (editing?.isActive()) editing.complete();
}

function fitDiagram() {
  if (!modeler) return;
  const canvas = modeler.get('canvas');
  canvas.resized();
  const { inner, outer } = canvas.viewbox();
  if (!outer.width || !outer.height || !inner.width || !inner.height) return;
  // Laisser la palette visible sans masquer les premières tâches.
  const palette = canvasElement.querySelector('.djs-palette');
  const left = (palette?.getBoundingClientRect().width || 0) + 38;
  const right = 24;
  const vertical = 24;
  const availableWidth = Math.max(40, outer.width - left - right);
  const availableHeight = Math.max(40, outer.height - 2 * vertical);
  const scale = Math.min(1, availableWidth / inner.width, availableHeight / inner.height);
  canvas.viewbox({
    x: inner.x - (left + (availableWidth - inner.width * scale) / 2) / scale,
    y: inner.y - (vertical + (availableHeight - inner.height * scale) / 2) / scale,
    width: outer.width / scale,
    height: outer.height / scale
  });
}

function readProcedure(content, filename) {
  const text = content.replace(/^\uFEFF/, '');
  const defaultName = filename.replace(/\.(bpmn|xml|json)$/i, '');
  if (/\.json$/i.test(filename) || text.trimStart().startsWith('{')) {
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error('Le fichier JSON est invalide.'); }
    if (!data || typeof data.bpmnXml !== 'string' || !data.bpmnXml.trim()) {
      throw new Error('Le fichier JSON ne contient pas de diagramme dans le champ bpmnXml.');
    }
    return { xml: data.bpmnXml, name: typeof data.name === 'string' && data.name.trim()
      ? data.name.trim() : defaultName };
  }
  if (!text.trim()) throw new Error('Le fichier est vide.');
  return { xml: text, name: defaultName };
}

// Importer dans une instance temporaire. En cas d’erreur, le graphe
// actuel (et son historique Annuler/Rétablir) restent intacts.
async function replaceDiagram(xml, name, filename, newDocument = false) {
  const staging = document.createElement('div');
  staging.className = 'staging-canvas';
  staging.setAttribute('aria-hidden', 'true');
  staging.inert = true;
  document.body.appendChild(staging);
  let candidate;
  try {
    if (typeof window.BpmnJS !== 'function') throw new Error('Bibliothèque BPMN indisponible.');
    candidate = new window.BpmnJS({ container: staging });
    const { warnings = [] } = xml === null
      ? await candidate.createDiagram()
      : await candidate.importXML(xml);
    if (warnings.length && !window.confirm(
      'Le document comporte ' + warnings.length + ' avertissement(s) BPMN. Certains éléments peuvent être ignorés. Continuer ?'
    )) return false;
    const source = xml === null ? (await candidate.saveXML({ format: true })).xml : xml;
    candidate.attachTo(canvasElement);
    if (modeler) modeler.destroy();
    modeler = candidate;
    candidate = null;

    modeler.on('commandStack.changed', () => {
      graphDirty = true;
      unsaved = true;
      updateControls();
    });
    modeler.on('selection.changed', updateControls);

    procedureName = name;
    graphDirty = false;
    syncedXml = source;
    xmlEditor.value = source;
    unsaved = newDocument;
    byId('procedure-name').textContent = name;
    byId('file-name').textContent = filename || 'Nouveau diagramme';
    byId('file-name').hidden = false;
    byId('empty').hidden = true;
    fitDiagram();
    setStatus(warnings.length ? 'Import terminé avec avertissement(s).' :
      'Diagramme prêt. Les modifications restent dans votre navigateur.');
    return true;
  } finally {
    if (candidate) candidate.destroy();
    staging.remove();
  }
}

function mayReplaceDocument() {
  completeLabel();
  return !(unsaved || xmlDirty()) ||
    window.confirm('Des modifications ne sont pas téléchargées. Voulez-vous remplacer ce diagramme ?');
}

async function openFile(file) {
  if (!file || busy) return;
  if (!/\.(bpmn|xml|json)$/i.test(file.name)) {
    setStatus('Format non pris en charge. Choisissez un fichier BPMN, XML ou JSON.', true);
    return;
  }
  if (!mayReplaceDocument()) return;
  setBusy(true);
  setStatus('Chargement de ' + file.name + '…');
  try {
    const { xml, name } = readProcedure(await file.text(), file.name);
    if (!await replaceDiagram(xml, name, file.name)) setStatus('Import annulé.');
  } catch (error) {
    setStatus('Impossible d’ouvrir le fichier : ' + error.message, true);
  } finally { setBusy(false); }
}

byId('browse').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  openFile(file);
});

byId('new-diagram').addEventListener('click', async () => {
  if (busy || !mayReplaceDocument()) return;
  const name = window.prompt('Nom de la procédure :', 'Nouvelle procédure');
  if (!name?.trim()) return;
  setBusy(true);
  try { await replaceDiagram(null, name.trim(), '', true); }
  catch (error) { setStatus('Création impossible : ' + error.message, true); }
  finally { setBusy(false); }
});

window.addEventListener('dragover', event => {
  if (Array.from(event.dataTransfer?.types || []).includes('Files')) {
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    dropZone.classList.add('dragging');
  }
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) dropZone.classList.remove('dragging');
});
window.addEventListener('drop', event => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
  const files = event.dataTransfer?.files;
  if (!files?.length) return;
  if (files.length !== 1) {
    setStatus('Veuillez déposer un seul fichier à la fois.', true);
    return;
  }
  openFile(files[0]);
});

xmlEditor.addEventListener('input', updateControls);

byId('update-xml').addEventListener('click', async () => {
  if (!modeler || busy) return;
  completeLabel();
  if (xmlDirty() && !window.confirm('Les modifications manuelles du XML seront remplacées par le graphe. Continuer ?')) return;
  setBusy(true);
  try {
    syncedXml = (await modeler.saveXML({ format: true })).xml;
    xmlEditor.value = syncedXml;
    graphDirty = false;
    setStatus('XML actualisé depuis le graphe.');
  } catch (error) { setStatus('Actualisation impossible : ' + error.message, true); }
  finally { setBusy(false); }
});

byId('update-graph').addEventListener('click', async () => {
  if (!modeler || busy) return;
  completeLabel();
  if (!xmlEditor.value.trim()) { setStatus('Le XML est vide.', true); return; }
  if (!xmlDirty() && !graphDirty) { setStatus('Le graphe est déjà synchronisé.'); return; }
  if (graphDirty && !window.confirm('Les modifications du graphe non répercutées dans le XML seront perdues. Continuer ?')) return;
  setBusy(true);
  try {
    if (await replaceDiagram(xmlEditor.value, procedureName, byId('file-name').textContent, true)) {
      setStatus('Graphe actualisé depuis le XML. L’historique Annuler/Rétablir a été réinitialisé.');
    } else setStatus('Actualisation annulée.');
  } catch (error) {
    setStatus('XML invalide : ' + error.message + ' Le graphe précédent est conservé.', true);
  } finally { setBusy(false); }
});

byId('undo').addEventListener('click', () => {
  if (modeler && !busy) modeler.get('commandStack').undo();
});
byId('redo').addEventListener('click', () => {
  if (modeler && !busy) modeler.get('commandStack').redo();
});

function changeZoom(factor) {
  if (!modeler || busy) return;
  const canvas = modeler.get('canvas');
  canvas.zoom(Math.max(0.02, Math.min(8, canvas.zoom() * factor)), 'auto');
}
byId('zoom-in').addEventListener('click', () => changeZoom(1.2));
byId('zoom-out').addEventListener('click', () => changeZoom(1 / 1.2));
byId('fit').addEventListener('click', fitDiagram);
byId('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement === diagramPanel) await document.exitFullscreen();
    else await diagramPanel.requestFullscreen();
  } catch { setStatus('Le plein écran est indisponible dans ce navigateur.', true); }
});
document.addEventListener('fullscreenchange', () => {
  byId('fullscreen').textContent = document.fullscreenElement === diagramPanel
    ? 'Quitter le plein écran' : 'Plein écran';
  requestAnimationFrame(fitDiagram);
});
new ResizeObserver(() => {
  if (modeler) modeler.get('canvas').resized();
}).observe(canvasElement);

byId('copy-xml').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(xmlEditor.value);
    setStatus('Le XML affiché a été copié dans le presse-papiers.');
  } catch {
    xmlEditor.focus();
    xmlEditor.select();
    setStatus('XML sélectionné. Appuyez sur Ctrl+C pour le copier.');
  }
});

function safeName() {
  return procedureName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().replace(/[. ]+$/, '') || 'diagramme';
}
function download(content, extension, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName() + extension;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function canExport() {
  if (!modeler || busy) return false;
  completeLabel();
  if (xmlDirty()) {
    setStatus('Le XML a été modifié. Actualisez le graphe ou rétablissez le XML avant l’export.', true);
    return false;
  }
  return true;
}

byId('download-bpmn').addEventListener('click', async () => {
  if (!canExport()) return;
  setBusy(true);
  try {
    const { xml } = await modeler.saveXML({ format: true });
    download(xml, '.bpmn', 'application/xml;charset=utf-8');
    syncedXml = xml;
    xmlEditor.value = xml;
    graphDirty = false;
    unsaved = false;
    setStatus('Téléchargement BPMN demandé. Vérifiez le fichier dans vos téléchargements.');
  } catch (error) { setStatus('Export impossible : ' + error.message, true); }
  finally { setBusy(false); }
});

byId('download-svg').addEventListener('click', async () => {
  if (!canExport()) return;
  setBusy(true);
  try {
    const { svg } = await modeler.saveSVG();
    download(svg, '.svg', 'image/svg+xml;charset=utf-8');
    setStatus('Téléchargement SVG demandé.');
  } catch (error) { setStatus('Export impossible : ' + error.message, true); }
  finally { setBusy(false); }
});

byId('print-pdf').addEventListener('click', async () => {
  if (!canExport()) return;
  setBusy(true);
  let url;
  try {
    const { svg } = await modeler.saveSVG();
    url = URL.createObjectURL(new Blob([svg], { type:'image/svg+xml' }));
    byId('print-title').textContent = procedureName;
    byId('print-image').src = url;
    await byId('print-image').decode();
    if (document.fullscreenElement) await document.exitFullscreen();
    document.body.classList.add('printing');
    window.print();
  } catch (error) { setStatus('Impression impossible : ' + error.message, true); }
  finally {
    document.body.classList.remove('printing');
    byId('print-image').removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    setBusy(false);
  }
});

function applyColors(colors) {
  if (!modeler || busy) return;
  try { modeler.get('modeling').setColor(selectedElements(), colors); }
  catch (error) { setStatus('Couleurs non applicables : ' + error.message, true); }
}
byId('apply-color').addEventListener('click', () => applyColors({
  fill: byId('fill-color').value, stroke: byId('stroke-color').value
}));
byId('reset-color').addEventListener('click', () => applyColors({ fill: null, stroke: null }));

const timerDialog = byId('timer-dialog');
let editedTimer = null;
function updateTimerExample() {
  const examples = {
    timeDate: 'Exemple : 2027-04-01T08:00:00+02:00',
    timeDuration: 'Exemple : P14D (14 jours), PT2H (2 heures)',
    timeCycle: 'Exemple : R/P7D (tous les 7 jours), R5/P1D (5 répétitions)'
  };
  byId('timer-example').textContent = examples[byId('timer-type').value];
}
byId('timer-type').addEventListener('change', updateTimerExample);
byId('timer-properties').addEventListener('click', () => {
  if (!modeler || busy) return;
  editedTimer = selectedTimer();
  if (!editedTimer) return;
  const { element, definition } = editedTimer;
  const type = ['timeDate','timeDuration','timeCycle'].find(key => definition[key]) || 'timeDuration';
  byId('timer-type').value = type;
  byId('timer-value').value = definition[type]?.body || '';
  byId('timer-label').value = element.businessObject.name || '';
  byId('timer-error').hidden = true;
  updateTimerExample();
  timerDialog.showModal();
});
byId('timer-cancel').addEventListener('click', () => timerDialog.close());
byId('timer-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!editedTimer || !modeler || busy) return;
  const { element, definition } = editedTimer;
  try {
    const value = byId('timer-value').value.trim();
    if (!value) throw new Error('Renseignez une expression BPMN.');
    const type = byId('timer-type').value;
    const expression = modeler.get('moddle').create('bpmn:FormalExpression', { body: value });
    expression.$parent = definition;
    const props = { timeDate: undefined, timeDuration: undefined, timeCycle: undefined };
    props[type] = expression;
    const modeling = modeler.get('modeling');
    modeling.updateModdleProperties(element, definition, props);
    const label = byId('timer-label').value.trim();
    if (label !== (element.businessObject.name || '')) modeling.updateLabel(element, label);
    timerDialog.close();
    setStatus('Paramètres temporels modifiés.');
  } catch (error) {
    byId('timer-error').textContent = error.message;
    byId('timer-error').hidden = false;
  }
});

window.addEventListener('beforeunload', event => {
  if (unsaved || xmlDirty()) {
    event.preventDefault();
    event.returnValue = '';
  }
});

// ============================================================
// REDIMENSIONNEMENT DES PANNEAUX XML ET BPMN
// ============================================================

const editorSplit = byId('editor-split');
const panelSeparator = byId('panel-separator');
let xmlPanelWidth = 35;

function setXmlPanelWidth(value) {
  xmlPanelWidth = Math.max(30, Math.min(55, value));
  editorSplit.style.setProperty('--xml-width', xmlPanelWidth + '%');
  panelSeparator.setAttribute('aria-valuenow', String(Math.round(xmlPanelWidth)));
  panelSeparator.setAttribute('aria-valuetext', Math.round(xmlPanelWidth) + ' %');
  // Le ResizeObserver existant notifie le canvas BPMN
  // sans réinitialiser le zoom ni modifier le diagramme.
}

let activeResizePointer = null;
let resizeStartX = 0;
let resizeStartWidth = 35;

panelSeparator.addEventListener('pointerdown', event => {
  if (event.button !== 0 || activeResizePointer !== null) return;
  event.preventDefault();
  panelSeparator.focus({ preventScroll: true });
  activeResizePointer = event.pointerId;
  resizeStartX = event.clientX;
  resizeStartWidth = xmlPanelWidth;
  panelSeparator.setPointerCapture(event.pointerId);
  editorSplit.classList.add('is-resizing');
});

panelSeparator.addEventListener('pointermove', event => {
  if (event.pointerId !== activeResizePointer) return;
  const width = editorSplit.getBoundingClientRect().width;
  if (width > 0) {
    setXmlPanelWidth(resizeStartWidth + (event.clientX - resizeStartX) / width * 100);
  }
});

function finishPanelResize(event) {
  if (event.pointerId !== activeResizePointer) return;
  activeResizePointer = null;
  editorSplit.classList.remove('is-resizing');
}

panelSeparator.addEventListener('pointerup', finishPanelResize);
panelSeparator.addEventListener('pointercancel', finishPanelResize);
panelSeparator.addEventListener('lostpointercapture', finishPanelResize);
panelSeparator.addEventListener('dblclick', () => setXmlPanelWidth(35));

panelSeparator.addEventListener('keydown', event => {
  // Ne pas transmettre les raccourcis du séparateur au modeler.
  event.stopPropagation();
  const step = event.shiftKey ? 5 : 2;
  switch (event.key) {
    case 'ArrowLeft': setXmlPanelWidth(xmlPanelWidth - step); break;
    case 'ArrowRight': setXmlPanelWidth(xmlPanelWidth + step); break;
    case 'Home': setXmlPanelWidth(30); break;
    case 'End': setXmlPanelWidth(55); break;
    default: return;
  }
  event.preventDefault();
});

updateControls();
