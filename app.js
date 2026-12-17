/**
 * FRONTEND PWA - CONTROL DIARIO DE CARRETILLAS
 * Sin credenciales, tokens ni PIN almacenados en el código público.
 */
const API_URL = 'https://script.google.com/macros/s/AKfycbyjdkufumCYpmEbSAYf-q3Gyy_r6lRtlcqUB7osDJdq9rA2nnpD-GxtV3CBLkQA8Gzb6w/exec';

const CHECKLIST_ITEMS = [
  { id: 'frenos', punto: 'Freno de servicio y freno de estacionamiento', critico: true },
  { id: 'direccion', punto: 'Dirección, holgura de volante y ruedas/neumáticos', critico: true },
  { id: 'horquillas', punto: 'Horquillas, mástil, cadenas y cilindros hidráulicos (sin fugas)', critico: true },
  { id: 'cinturon', punto: 'Cinturón de seguridad, asiento y pórtico de protección', critico: true },
  { id: 'bateria', punto: 'Nivel de carga de batería / combustible y conexiones', critico: false },
  { id: 'luces', punto: 'Luces de trabajo, girofaro, claxon y avisador acústico de marcha atrás', critico: true },
  { id: 'limpieza', punto: 'Limpieza general, ausencia de objetos sueltos y visibilidad', critico: false }
];

let currentSession = null;
let appData = null;
const checklistState = {};

// Elementos DOM
const welcomeEl = document.getElementById('welcome');
const loginEl = document.getElementById('login');
const dashboardEl = document.getElementById('dashboard');
const userSelect = document.getElementById('user-select');
const pinInput = document.getElementById('pin');
const loginMsg = document.getElementById('message');
const dashAlert = document.getElementById('dash-alert');

// Navegación inicial
document.getElementById('enter').addEventListener('click', async () => {
  welcomeEl.classList.add('hidden');
  loginEl.classList.remove('hidden');
  await loadPublicUsers();
});

document.getElementById('back').addEventListener('click', () => {
  loginEl.classList.add('hidden');
  welcomeEl.classList.remove('hidden');
});

pinInput.addEventListener('input', e => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
});

// Llamadas seguras al backend Google Apps Script
async function apiGet(params) {
  const url = new URL(API_URL);
  Object.keys(params).forEach(k => url.searchParams.append(k, params[k]));
  const res = await fetch(url.toString(), { method: 'GET' });
  return await res.json();
}

async function apiPost(body) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (data.code === 'UNAUTHORIZED') {
    handleForceLogout();
  }
  return data;
}

function showMsg(el, text, type = '') {
  el.textContent = text;
  el.className = 'alert-box ' + type;
  el.classList.remove('hidden');
}

// Cargar nombres de usuarios activos (sin datos sensibles)
async function loadPublicUsers() {
  try {
    userSelect.innerHTML = '<option value="">Cargando usuarios...</option>';
    const res = await apiGet({ action: 'public_users' });
    if (!res.ok) throw new Error(res.error || 'No se pudieron cargar los usuarios.');
    userSelect.innerHTML = '<option value="">Seleccionar usuario...</option>';
    res.users.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = `${u.nombre} (${u.id})`;
      userSelect.appendChild(opt);
    });
  } catch (err) {
    userSelect.innerHTML = '<option value="">Error de conexión</option>';
    showMsg(loginMsg, err.message, 'error');
  }
}

// Login con PIN
document.getElementById('btn-login').addEventListener('click', async () => {
  const userId = userSelect.value;
  const pin = pinInput.value;
  if (!userId || pin.length !== 4) {
    showMsg(loginMsg, 'Selecciona tu usuario e introduce tu PIN de 4 dígitos.', 'error');
    return;
  }
  const btn = document.getElementById('btn-login');
  btn.disabled = true;
  btn.textContent = 'Verificando...';
  try {
    const res = await apiPost({ action: 'login', userId, pin });
    pinInput.value = '';
    if (!res.ok) {
      showMsg(loginMsg, res.error, 'error');
      return;
    }
    currentSession = res.session;
    sessionStorage.setItem('carretillas_session', JSON.stringify(currentSession));
    loginMsg.classList.add('hidden');
    await openDashboard();
  } catch (err) {
    showMsg(loginMsg, err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Continuar';
  }
});

// Logout
document.getElementById('btn-logout').addEventListener('click', async () => {
  if (currentSession) {
    await apiPost({ action: 'logout', token: currentSession.token }).catch(() => {});
  }
  handleForceLogout();
});

function handleForceLogout() {
  currentSession = null;
  sessionStorage.removeItem('carretillas_session');
  dashboardEl.classList.add('hidden');
  loginEl.classList.remove('hidden');
}

// Inicializar panel tras login
async function openDashboard() {
  loginEl.classList.add('hidden');
  welcomeEl.classList.add('hidden');
  dashboardEl.classList.remove('hidden');

  document.getElementById('user-name-title').textContent = currentSession.nombre;
  document.getElementById('user-role-badge').textContent = 'ROL: ' + currentSession.rol.toUpperCase();

  // Mostrar pestañas según rol
  const esAdmin = currentSession.rol === 'administracion';
  const esMant = currentSession.rol === 'mantenimiento';
  document.getElementById('nav-incidencias').classList.toggle('hidden', !(esAdmin || esMant));
  document.getElementById('nav-admin').classList.toggle('hidden', !esAdmin);
  document.getElementById('rectify-box').classList.toggle('hidden', !(esAdmin || esMant));

  renderChecklist();
  await refreshDashboardData();
}

// Pestañas
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.tab).classList.remove('hidden');
    dashAlert.classList.add('hidden');
  });
});

// Renderizar Checklist
function renderChecklist() {
  const container = document.getElementById('checklist-container');
  container.innerHTML = '';
  CHECKLIST_ITEMS.forEach(item => {
    checklistState[item.id] = { estado: 'OK', nota: '' };
    const div = document.createElement('div');
    div.className = 'check-item';
    div.innerHTML = `
      <div class="check-header">
        <div>
          <span>${item.punto}</span>
          ${item.critico ? '<span class="badge-crit">CRÍTICO</span>' : ''}
        </div>
        <div class="radio-group">
          <button type="button" class="selected-ok" data-id="${item.id}" data-val="OK">OK</button>
          <button type="button" data-id="${item.id}" data-val="MAL">MAL</button>
        </div>
      </div>
      <input type="text" class="check-note hidden" id="note-${item.id}" placeholder="Describe el defecto detectado..." />
    `;
    container.appendChild(div);
  });

  container.querySelectorAll('.radio-group button').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const val = btn.dataset.val;
      checklistState[id].estado = val;
      const group = btn.parentElement;
      group.querySelectorAll('button').forEach(b => b.className = '');
      btn.className = val === 'OK' ? 'selected-ok' : 'selected-mal';
      const noteInput = document.getElementById('note-' + id);
      noteInput.classList.toggle('hidden', val === 'OK');
    });
  });
}

// Cargar datos del servidor
async function refreshDashboardData() {
  const res = await apiPost({ action: 'get_dashboard', token: currentSession.token });
  if (!res.ok) {
    showMsg(dashAlert, res.error, 'error');
    return;
  }
  appData = res;
  document.getElementById('shift-select').value = res.turnoSugerido || 'MAÑANA';

  // Selector carretillas
  const fkSelect = document.getElementById('forklift-select');
  fkSelect.innerHTML = '<option value="">Selecciona carretilla...</option>';
  res.carretillas.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.codigo} - ${c.marca} ${c.modelo} [${c.estado}]`;
    fkSelect.appendChild(opt);
  });

  fkSelect.onchange = () => {
    const sel = res.carretillas.find(c => c.id === fkSelect.value);
    const hint = document.getElementById('horometro-prev-hint');
    if (sel) {
      hint.textContent = `Último horómetro registrado: ${sel.horometro} h`;
      document.getElementById('horometro-input').min = sel.horometro;
    } else {
      hint.textContent = '';
    }
  };

  // Flota
  const fleetList = document.getElementById('fleet-list');
  fleetList.innerHTML = res.carretillas.map(c => `
    <div class="item-card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${c.codigo} — ${c.marca} ${c.modelo}</strong>
        <span class="status-pill ${c.estado === 'OPERATIVA' ? 'status-operativa' : 'status-bloqueada'}">${c.estado}</span>
      </div>
      <p class="hint">Horómetro actual: <strong>${c.horometro} h</strong> | Último operario: ${c.ultimoOperario || 'N/D'}</p>
      ${c.motivoBloqueo ? `<p style="color:#fca5a5;font-size:0.85rem;margin-top:6px;">Motivo bloqueo: ${c.motivoBloqueo}</p>` : ''}
    </div>
  `).join('');

  // Incidencias abiertas
  const incList = document.getElementById('incidents-list');
  if (res.incidencias.length === 0) {
    incList.innerHTML = '<p class="hint">No hay incidencias abiertas pendientes de liberación.</p>';
  } else {
    incList.innerHTML = res.incidencias.map(inc => `
      <div class="item-card">
        <strong>${inc.codigoCarretilla} — Severidad: ${inc.severidad}</strong>
        <p style="font-size:0.88rem;margin:6px 0;">${inc.descripcion}</p>
        <p class="hint">Detectada por: ${inc.operario} (${inc.fecha})</p>
        <input type="text" id="rel-note-${inc.idCarretilla}" placeholder="Justificación técnica de reparación/liberación..." style="margin-top:8px;" />
        <button type="button" class="btn-primary" style="margin-top:8px;padding:10px;" onclick="releaseForklift('${inc.idCarretilla}')">
          Liberar Carretilla ${inc.codigoCarretilla}
        </button>
      </div>
    `).join('');
  }

  // Documentación
  const docsList = document.getElementById('docs-list');
  if (res.documentos.length === 0) {
    docsList.innerHTML = '<p class="hint">No hay documentos asignados a tu rol actualmente.</p>';
  } else {
    docsList.innerHTML = res.documentos.map(d => `
      <div class="item-card" style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <strong>${d.titulo}</strong>
          <p class="hint">Equipo: ${d.codigoCarretilla} | Tipo: ${d.tipo}</p>
        </div>
        <button type="button" class="btn-secondary" onclick="openMachineDoc('${d.id}')">Abrir PDF</button>
      </div>
    `).join('');
  }
}

// Enviar inspección
document.getElementById('inspection-form').addEventListener('submit', async e => {
  e.preventDefault();
  const idCarretilla = document.getElementById('forklift-select').value;
  const turno = document.getElementById('shift-select').value;
  const horometro = Number(document.getElementById('horometro-input').value);
  const observaciones = document.getElementById('obs-input').value;
  const idInspeccionRectificada = document.getElementById('rectify-id').value;

  const checklistPayload = CHECKLIST_ITEMS.map(item => ({
    id: item.id,
    punto: item.punto,
    critico: item.critico,
    estado: checklistState[item.id].estado,
    nota: document.getElementById('note-' + item.id).value.trim()
  }));

  const btn = document.getElementById('btn-submit-insp');
  btn.disabled = true;
  btn.textContent = 'Guardando parte y enviando PDF...';

  try {
    const res = await apiPost({
      action: 'submit_inspection',
      token: currentSession.token,
      idCarretilla,
      turno,
      horometro,
      checklist: checklistPayload,
      observaciones,
      idInspeccionRectificada
    });
    if (!res.ok) {
      showMsg(dashAlert, res.error, 'error');
      return;
    }
    showMsg(
      dashAlert,
      `Inspección ${res.idInspeccion} registrada (${res.resultadoGlobal}). PDF generado y enviado por correo a administración.`,
      res.estadoCarretilla === 'BLOQUEADA' ? 'error' : 'success'
    );
    document.getElementById('inspection-form').reset();
    renderChecklist();
    await refreshDashboardData();
  } catch (err) {
    showMsg(dashAlert, err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Registrar Inspección y Generar PDF';
  }
});

// Liberación administrativa de carretilla
window.releaseForklift = async function(idCarretilla) {
  const input = document.getElementById('rel-note-' + idCarretilla);
  const notas = input ? input.value.trim() : '';
  if (!notas) {
    showMsg(dashAlert, 'Escribe la justificación técnica antes de liberar la carretilla.', 'error');
    return;
  }
  try {
    const res = await apiPost({
      action: 'release_forklift',
      token: currentSession.token,
      idCarretilla,
      notas
    });
    if (!res.ok) {
      showMsg(dashAlert, res.error, 'error');
      return;
    }
    showMsg(dashAlert, res.mensaje, 'success');
    await refreshDashboardData();
  } catch (err) {
    showMsg(dashAlert, err.message, 'error');
  }
};

// Acceso controlado a documentos
window.openMachineDoc = async function(idDocumento) {
  try {
    const res = await apiPost({
      action: 'get_document',
      token: currentSession.token,
      idDocumento
    });
    if (!res.ok) {
      showMsg(dashAlert, res.error, 'error');
      return;
    }
    window.open(res.url, '_blank', 'noopener');
  } catch (err) {
    showMsg(dashAlert, err.message, 'error');
  }
};

// Alta de usuario desde panel Admin
document.getElementById('new-user-form').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const res = await apiPost({
      action: 'manage_user',
      token: currentSession.token,
      subAction: 'create',
      id: document.getElementById('new-user-id').value,
      nombre: document.getElementById('new-user-name').value,
      rol: document.getElementById('new-user-role').value,
      pin: document.getElementById('new-user-pin').value
    });
    if (!res.ok) {
      showMsg(dashAlert, res.error, 'error');
      return;
    }
    showMsg(dashAlert, res.mensaje, 'success');
    document.getElementById('new-user-form').reset();
  } catch (err) {
    showMsg(dashAlert, err.message, 'error');
  }
});

// Restaurar sesión si sigue activa en la pestaña
window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
  const saved = sessionStorage.getItem('carretillas_session');
  if (saved) {
    try {
      currentSession = JSON.parse(saved);
      openDashboard();
    } catch (_) {
      sessionStorage.removeItem('carretillas_session');
    }
  }
});
