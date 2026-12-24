/**
 * BINGO 75 V7 — Configuração centralizada & Motor Offline-First (4 camadas)
 *
 * IMPORTANTE:
 * Se você já possui um config-V7.js funcionando no seu repositório GitHub com o apiKey
 * completo (39 caracteres), MANTENHA o seu arquivo original ou copie as credenciais do
 * Console do Firebase (Configurações do projeto -> Seus aplicativos -> Web) para baixo.
 */

window.BINGO_CONFIG = {
  version: 'V7',
  dbNode: 'bingo_evento',
  firebaseSdkVersion: '10.12.2',
  firebaseConfig: {
    apiKey: '',
    authDomain: 'bingo-f3c70.firebaseapp.com',
    databaseURL: 'https://bingo-f3c70-default-rtdb.firebaseio.com',
    projectId: 'bingo-f3c70',
    storageBucket: 'bingo-f3c70.firebasestorage.app',
    messagingSenderId: '',
    appId: ''
  }
};

(function () {
  'use strict';

  const STORAGE_STATE_KEY = 'bingo75_v7_state';
  const STORAGE_QUEUE_KEY = 'bingo75_v7_queue';
  const STORAGE_LAYOUT_PREFIX = 'bingo75_v7_layout_';
  const STORAGE_MUTE_KEY = 'bingo75_v7_muted';
  const IDB_NAME = 'bingo75_v7_db';
  const IDB_VERSION = 1;
  const CHANNEL_NAME = 'bingo75_v7_sync';
  const MAX_APPLIED_OPS = 80;

  // ---------- Utilidades B-I-N-G-O ----------
  function getLetter(num) {
    const n = Number(num);
    if (!Number.isFinite(n) || n < 1 || n > 75) return '-';
    if (n <= 15) return 'B';
    if (n <= 30) return 'I';
    if (n <= 45) return 'N';
    if (n <= 60) return 'G';
    return 'O';
  }

  function getLetterColor(letter) {
    switch (letter) {
      case 'B': return { main: '#2563eb', light: '#60a5fa', glow: 'rgba(37,99,235,.55)' };
      case 'I': return { main: '#dc2626', light: '#f87171', glow: 'rgba(220,38,38,.55)' };
      case 'N': return { main: '#059669', light: '#34d399', glow: 'rgba(5,150,105,.55)' };
      case 'G': return { main: '#d97706', light: '#fbbf24', glow: 'rgba(217,119,6,.55)' };
      case 'O': return { main: '#7c3aed', light: '#a78bfa', glow: 'rgba(124,58,237,.55)' };
      default:  return { main: '#334155', light: '#94a3b8', glow: 'rgba(51,65,85,.35)' };
    }
  }

  function padBall(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v < 1 || v > 75) return '--';
    return String(Math.floor(v)).padStart(2, '0');
  }

  function sanitizeName(name, fallback) {
    const cleaned = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 28);
    return cleaned || fallback;
  }

  function sanitizeAction(a) {
    return String(a || 'update').slice(0, 30);
  }

  function makeOpId(prefix) {
    const p = String(prefix || 'op').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8);
    const ts = Date.now().toString(36);
    const rnd = Math.random().toString(36).slice(2, 10);
    return (p + '_' + ts + '_' + rnd).slice(0, 40);
  }

  function defaultState() {
    return {
      modo: 'bingo',
      sorteadas: [],
      ultimaAtualizacao: 0,
      resetToken: 0,
      ultimaAcao: 'init',
      appliedOps: [],
      desempate: {
        status: 'idle',
        participantes: [],
        duracaoSegundos: 5,
        rodadaId: 0
      }
    };
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== 'object') return base;

    base.modo = raw.modo === 'desempate' ? 'desempate' : 'bingo';

    // sorteadas: somente inteiros 1..75 únicos preservando ordem
    const seen = new Set();
    const arr = [];
    if (Array.isArray(raw.sorteadas)) {
      for (const x of raw.sorteadas) {
        const n = Math.floor(Number(x));
        if (n >= 1 && n <= 75 && !seen.has(n)) {
          seen.add(n);
          arr.push(n);
        }
      }
    } else if (raw.sorteadas && typeof raw.sorteadas === 'object') {
      const keys = Object.keys(raw.sorteadas).sort((a, b) => Number(a) - Number(b));
      for (const k of keys) {
        const n = Math.floor(Number(raw.sorteadas[k]));
        if (n >= 1 && n <= 75 && !seen.has(n)) {
          seen.add(n);
          arr.push(n);
        }
      }
    }
    base.sorteadas = arr.slice(0, 75);

    const b = Math.floor(Number(raw.bolaAtual));
    if (b >= 1 && b <= 75) {
      base.bolaAtual = b;
    } else if (base.sorteadas.length > 0) {
      base.bolaAtual = base.sorteadas[base.sorteadas.length - 1];
    }

    base.ultimaAtualizacao = Number.isFinite(Number(raw.ultimaAtualizacao)) ? Number(raw.ultimaAtualizacao) : 0;
    base.resetToken = Number.isFinite(Number(raw.resetToken)) && Number(raw.resetToken) >= 0 ? Math.floor(Number(raw.resetToken)) : 0;
    base.ultimaAcao = sanitizeAction(raw.ultimaAcao || 'sync');

    if (Array.isArray(raw.appliedOps)) {
      base.appliedOps = raw.appliedOps.map((s) => String(s).slice(0, 40)).slice(-MAX_APPLIED_OPS);
    } else if (raw.appliedOps && typeof raw.appliedOps === 'object') {
      const ok = Object.keys(raw.appliedOps).sort((a, b) => Number(a) - Number(b));
      base.appliedOps = ok.map((k) => String(raw.appliedOps[k]).slice(0, 40)).slice(-MAX_APPLIED_OPS);
    }

    const d = raw.desempate && typeof raw.desempate === 'object' ? raw.desempate : {};
    const validStatus = ['idle', 'preparado', 'contagem', 'revelado'];
    const ds = {
      status: validStatus.includes(d.status) ? d.status : 'idle',
      participantes: [],
      duracaoSegundos: Math.min(30, Math.max(1, Math.floor(Number(d.duracaoSegundos) || 5))),
      rodadaId: Number.isFinite(Number(d.rodadaId)) && Number(d.rodadaId) >= 0 ? Math.floor(Number(d.rodadaId)) : 0
    };
    const rawParts = Array.isArray(d.participantes)
      ? d.participantes
      : (d.participantes && typeof d.participantes === 'object'
          ? Object.keys(d.participantes).sort((a, b) => Number(a) - Number(b)).map((k) => d.participantes[k])
          : []);
    ds.participantes = rawParts.slice(0, 12).map((p, idx) => {
      const item = { nome: sanitizeName(p && p.nome, 'Jogador ' + (idx + 1)) };
      const num = Math.floor(Number(p && p.numero));
      if (num >= 1 && num <= 75) item.numero = num;
      return item;
    });
    const vi = Number(d.vencedorIndice);
    if (Number.isInteger(vi) && vi >= 0 && vi <= 11) ds.vencedorIndice = vi;
    const vn = Number(d.vencedorNumero);
    if (Number.isInteger(vn) && vn >= 1 && vn <= 75) ds.vencedorNumero = vn;
    if (Number.isFinite(Number(d.iniciadoEm)) && Number(d.iniciadoEm) > 0) ds.iniciadoEm = Math.floor(Number(d.iniciadoEm));
    base.desempate = ds;

    return base;
  }

  // Sanitiza payload para obedecer estritamente regras-firebase-V7.json ($other: false)
  function toFirebasePayload(state) {
    const s = normalizeState(state);
    const payload = {
      modo: s.modo,
      sorteadas: s.sorteadas.slice(0, 75),
      ultimaAtualizacao: Math.floor(s.ultimaAtualizacao || Date.now()),
      resetToken: Math.max(0, Math.floor(s.resetToken || 0)),
      ultimaAcao: sanitizeAction(s.ultimaAcao),
      appliedOps: s.appliedOps.slice(-MAX_APPLIED_OPS),
      desempate: {
        status: s.desempate.status,
        participantes: s.desempate.participantes.slice(0, 12).map((p, i) => {
          const obj = { nome: sanitizeName(p.nome, 'Jogador ' + (i + 1)) };
          if (Number.isInteger(p.numero) && p.numero >= 1 && p.numero <= 75) {
            obj.numero = p.numero;
          }
          return obj;
        }),
        duracaoSegundos: s.desempate.duracaoSegundos,
        rodadaId: s.desempate.rodadaId
      }
    };
    if (Number.isInteger(s.bolaAtual) && s.bolaAtual >= 1 && s.bolaAtual <= 75) {
      payload.bolaAtual = s.bolaAtual;
    }
    if (Number.isInteger(s.desempate.vencedorIndice) && s.desempate.vencedorIndice >= 0 && s.desempate.vencedorIndice <= 11) {
      payload.desempate.vencedorIndice = s.desempate.vencedorIndice;
    }
    if (Number.isInteger(s.desempate.vencedorNumero) && s.desempate.vencedorNumero >= 1 && s.desempate.vencedorNumero <= 75) {
      payload.desempate.vencedorNumero = s.desempate.vencedorNumero;
    }
    if (Number.isFinite(s.desempate.iniciadoEm) && s.desempate.iniciadoEm > 0) {
      payload.desempate.iniciadoEm = Math.floor(s.desempate.iniciadoEm);
    }
    return payload;
  }

  // ---------- Camada 2: IndexedDB ----------
  let idbPromise = null;
  function openIDB() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve) => {
      if (!('indexedDB' in window)) return resolve(null);
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return idbPromise;
  }

  async function idbGet(key) {
    const db = await openIDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function idbSet(key, val) {
    const db = await openIDB();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_) {
        resolve();
      }
    });
  }

  // ---------- Camada 1: localStorage ----------
  function readLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_STATE_KEY);
      if (!raw) return null;
      return normalizeState(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }

  function writeLocalState(state) {
    const norm = normalizeState(state);
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(norm));
    } catch (_) {}
    idbSet('state', norm).catch(() => {});
    return norm;
  }

  function readLocalQueue() {
    try {
      const raw = localStorage.getItem(STORAGE_QUEUE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalQueue(queue) {
    try {
      localStorage.setItem(STORAGE_QUEUE_KEY, JSON.stringify(queue));
    } catch (_) {}
    idbSet('queue', queue).catch(() => {});
  }

  // ---------- Motor de Operações Idempotentes ----------
  function applyOperationToState(currentRaw, op, serverNowMs) {
    const state = normalizeState(currentRaw);
    if (!op || !op.id) return state;

    if (state.appliedOps.includes(op.id)) {
      return state; // já aplicada — idempotente
    }

    const now = Math.floor(serverNowMs || op.ts || Date.now());
    const pushOp = () => {
      state.appliedOps = state.appliedOps.concat([op.id]).slice(-MAX_APPLIED_OPS);
      state.ultimaAtualizacao = now;
    };

    switch (op.type) {
      case 'ENVIAR_BOLA': {
        const num = Math.floor(Number(op.numero));
        if (num >= 1 && num <= 75 && !state.sorteadas.includes(num)) {
          state.sorteadas.push(num);
          state.bolaAtual = num;
          state.modo = 'bingo';
          // Ao enviar uma bola do bingo, encerra de vez qualquer desempate pendente
          if (state.desempate.status !== 'idle') {
            state.desempate.status = 'idle';
            state.desempate.rodadaId += 1;
            delete state.desempate.iniciadoEm;
          }
          state.ultimaAcao = sanitizeAction(op.origem === 'manual' ? 'manual' : 'sortear');
          pushOp();
        }
        break;
      }

      case 'DESFAZER_ULTIMA': {
        if (state.sorteadas.length > 0) {
          state.sorteadas.pop();
          if (state.sorteadas.length > 0) {
            state.bolaAtual = state.sorteadas[state.sorteadas.length - 1];
          } else {
            delete state.bolaAtual;
          }
          state.modo = 'bingo';
          state.ultimaAcao = 'desfazer';
          pushOp();
        }
        break;
      }

      case 'REINICIAR': {
        const nextToken = Math.max(state.resetToken + 1, Number(op.resetToken) || (state.resetToken + 1));
        const fresh = defaultState();
        fresh.resetToken = nextToken;
        fresh.ultimaAtualizacao = now;
        fresh.ultimaAcao = 'reiniciar';
        fresh.appliedOps = [op.id];
        fresh.desempate.rodadaId = (state.desempate.rodadaId || 0) + 1;
        return fresh;
      }

      case 'DESEMPATE_PREPARAR': {
        const parts = Array.isArray(op.participantes) ? op.participantes.slice(0, 12) : [];
        if (parts.length < 2) break;
        state.modo = 'desempate';
        state.desempate = {
          status: 'preparado',
          participantes: parts.map((p, idx) => {
            const obj = { nome: sanitizeName(p.nome, 'Jogador ' + (idx + 1)) };
            if (Number.isInteger(p.numero) && p.numero >= 1 && p.numero <= 75) {
              obj.numero = p.numero;
            }
            return obj;
          }),
          duracaoSegundos: Math.min(30, Math.max(1, Math.floor(Number(op.duracaoSegundos) || 5))),
          rodadaId: Number.isFinite(Number(op.rodadaId)) ? Math.floor(Number(op.rodadaId)) : (state.desempate.rodadaId + 1)
        };
        if (Number.isInteger(op.vencedorIndice)) state.desempate.vencedorIndice = op.vencedorIndice;
        if (Number.isInteger(op.vencedorNumero)) state.desempate.vencedorNumero = op.vencedorNumero;
        state.ultimaAcao = 'desempate_preparar';
        pushOp();
        break;
      }

      case 'DESEMPATE_INICIAR': {
        if (state.desempate.participantes.length < 2) break;
        if (Number.isFinite(Number(op.rodadaId)) && op.rodadaId !== state.desempate.rodadaId) break;
        state.modo = 'desempate';
        state.desempate.status = 'contagem';
        state.desempate.iniciadoEm = now;
        state.desempate.duracaoSegundos = Math.min(30, Math.max(1, Math.floor(Number(op.duracaoSegundos) || state.desempate.duracaoSegundos || 5)));
        state.ultimaAcao = 'desempate_contagem';
        pushOp();
        break;
      }

      case 'DESEMPATE_REVELAR': {
        // Somente revela se ainda estiver no modo desempate, em contagem E na mesma rodada!
        if (
          state.modo === 'desempate' &&
          state.desempate.status === 'contagem' &&
          (!Number.isFinite(Number(op.rodadaId)) || op.rodadaId === state.desempate.rodadaId)
        ) {
          state.desempate.status = 'revelado';
          state.ultimaAcao = 'desempate_revelado';
          pushOp();
        }
        break;
      }

      case 'VOLTAR_BINGO': {
        state.modo = 'bingo';
        state.desempate.status = 'idle';
        state.desempate.rodadaId = (state.desempate.rodadaId || 0) + 1;
        delete state.desempate.iniciadoEm;
        state.ultimaAcao = 'voltar_bingo';
        pushOp();
        break;
      }
    }

    return state;
  }

  // ---------- Camada 3 e 4: Store + Fila FIFO + Transaction Firebase ----------
  class BingoStore {
    constructor() {
      this.state = readLocalState() || defaultState();
      this.queue = readLocalQueue();
      this.listeners = new Set();
      this.statusListeners = new Set();
      this.connected = false;
      this.firebaseConfigured = false;
      this.firebaseReady = false;
      this.modeLabel = 'Conectando ao Firebase...';
      this.serverTimeOffset = 0;
      this.dbRef = null;
      this.flushing = false;
      this.channel = ('BroadcastChannel' in window) ? new BroadcastChannel(CHANNEL_NAME) : null;

      if (this.channel) {
        this.channel.onmessage = (ev) => {
          const msg = ev.data;
          if (msg && msg.type === 'state' && msg.payload) {
            const incoming = normalizeState(msg.payload);
            if (!this.connected && (incoming.resetToken > this.state.resetToken || incoming.ultimaAtualizacao >= this.state.ultimaAtualizacao)) {
              this.state = incoming;
              writeLocalState(this.state);
              this._emit();
            }
          }
        };
      }

      window.addEventListener('storage', (ev) => {
        if (ev.key === STORAGE_STATE_KEY && ev.newValue) {
          try {
            const incoming = normalizeState(JSON.parse(ev.newValue));
            if (!this.connected && (incoming.resetToken > this.state.resetToken || incoming.ultimaAtualizacao > this.state.ultimaAtualizacao)) {
              this.state = incoming;
              this._emit();
            }
          } catch (_) {}
        }
      });

      window.addEventListener('online', () => {
        if (this.firebaseReady) this.flushQueue();
        this._emitStatus();
      });
      window.addEventListener('offline', () => {
        this.connected = false;
        this.modeLabel = 'Sem internet (offline)';
        this._emitStatus();
      });

      this._hydrateIDB();
      this._initFirebase();
    }

    serverNow() {
      return Math.floor(Date.now() + this.serverTimeOffset);
    }

    async _hydrateIDB() {
      const [idbState, idbQueue] = await Promise.all([idbGet('state'), idbGet('queue')]);
      if (idbState) {
        const s = normalizeState(idbState);
        if (s.resetToken > this.state.resetToken || s.ultimaAtualizacao > this.state.ultimaAtualizacao) {
          this.state = s;
          writeLocalState(s);
          this._emit();
        }
      }
      if (Array.isArray(idbQueue) && idbQueue.length > this.queue.length) {
        this.queue = idbQueue;
        writeLocalQueue(this.queue);
        this._emitStatus();
      }
    }

    _initFirebase() {
      const cfg = window.BINGO_CONFIG && window.BINGO_CONFIG.firebaseConfig;
      const hasValidKey = cfg && typeof cfg.apiKey === 'string' && cfg.apiKey.trim().length >= 35 && !cfg.apiKey.includes('COLE_');

      if (!hasValidKey) {
        this.firebaseConfigured = false;
        this.connected = false;
        this.modeLabel = 'Modo local (sem apiKey em config-V7.js)';
        this._emitStatus();
        return;
      }

      this.firebaseConfigured = true;
      if (typeof window.firebase === 'undefined' || !window.firebase.database) {
        this.connected = false;
        this.modeLabel = 'Offline (SDK Firebase indisponível)';
        this._emitStatus();
        return;
      }

      try {
        if (!firebase.apps.length) {
          firebase.initializeApp(cfg);
        }
        const db = firebase.database();
        this.dbRef = db.ref(window.BINGO_CONFIG.dbNode || 'bingo_evento');
        this.firebaseReady = true;

        db.ref('.info/serverTimeOffset').on('value', (snap) => {
          const val = snap.val();
          if (Number.isFinite(val)) this.serverTimeOffset = val;
        });

        db.ref('.info/connected').on('value', (snap) => {
          this.connected = snap.val() === true;
          this.modeLabel = this.connected
            ? 'Online • Firebase (' + cfg.projectId + ')'
            : (navigator.onLine ? 'Reconectando...' : 'Sem internet (offline)');
          this._emitStatus();
          if (this.connected) {
            this.flushQueue();
          }
        });

        this.dbRef.on('value', (snap) => {
          const val = snap.val();
          if (val) {
            this.state = normalizeState(val);
            writeLocalState(this.state);
            this._emit();
          }
        }, () => {
          this.connected = false;
          this.modeLabel = 'Erro de permissão/regras no Firebase';
          this._emitStatus();
        });
      } catch (_) {
        this.connected = false;
        this.modeLabel = 'Falha ao iniciar Firebase (usando offline)';
        this._emitStatus();
      }
    }

    onState(cb) {
      this.listeners.add(cb);
      cb(this.state, { initial: true });
      return () => this.listeners.delete(cb);
    }

    onStatus(cb) {
      this.statusListeners.add(cb);
      cb(this.getStatus());
      return () => this.statusListeners.delete(cb);
    }

    getStatus() {
      return {
        connected: this.connected,
        firebaseConfigured: this.firebaseConfigured,
        online: navigator.onLine,
        label: this.modeLabel,
        queueLength: this.queue.length,
        flushing: this.flushing
      };
    }

    _emit() {
      for (const cb of this.listeners) {
        try { cb(this.state, { initial: false }); } catch (_) {}
      }
      this._emitStatus();
    }

    _emitStatus() {
      const st = this.getStatus();
      for (const cb of this.statusListeners) {
        try { cb(st); } catch (_) {}
      }
    }

    async enqueueAndApply(opInput) {
      const op = Object.assign({}, opInput, {
        id: opInput.id || makeOpId(opInput.type),
        ts: this.serverNow()
      });

      // Atualização otimista local (Camadas 1 e 2)
      this.state = applyOperationToState(this.state, op, op.ts);
      writeLocalState(this.state);
      if (this.channel) {
        try { this.channel.postMessage({ type: 'state', payload: this.state }); } catch (_) {}
      }
      this._emit();

      // Se não há apiKey configurado, não acumula fila infinita — opera sincronizado por abas
      if (!this.firebaseConfigured) {
        return { ok: true, localOnly: true };
      }

      // Camada 3: Fila FIFO persistente
      this.queue.push(op);
      writeLocalQueue(this.queue);
      this._emitStatus();

      if (this.connected && this.firebaseReady) {
        await this.flushQueue();
      }
      return { ok: true, queued: this.queue.length > 0 };
    }

    async flushQueue() {
      if (this.flushing || !this.firebaseReady || !this.dbRef || !navigator.onLine) return;
      if (this.queue.length === 0) return;

      this.flushing = true;
      this._emitStatus();

      try {
        while (this.queue.length > 0) {
          const head = this.queue[0];
          const applied = await this._runTransaction(head);
          if (applied) {
            this.queue.shift();
            writeLocalQueue(this.queue);
            this._emitStatus();
          } else {
            break;
          }
        }
      } finally {
        this.flushing = false;
        this._emitStatus();
      }
    }

    _runTransaction(op) {
      return new Promise((resolve) => {
        if (!this.dbRef) return resolve(false);
        this.dbRef.transaction((current) => {
          const next = applyOperationToState(current || defaultState(), op, this.serverNow());
          return toFirebasePayload(next);
        }, (err, committed, snap) => {
          if (err) {
            return resolve(false);
          }
          if (snap && snap.val()) {
            this.state = normalizeState(snap.val());
            writeLocalState(this.state);
            this._emit();
          }
          resolve(true);
        }, false);
      });
    }

    clearQueue() {
      this.queue = [];
      writeLocalQueue(this.queue);
      this._emitStatus();
    }
  }

  // ---------- Detecção de Layout Adaptativo ----------
  function detectLayout(pageType) {
    const allowed = pageType === 'controle'
      ? ['celular', 'tablet', 'pc']
      : ['celular', 'tablet', 'tv', 'projetor'];

    const params = new URLSearchParams(window.location.search);
    const paramLayout = (params.get('layout') || '').toLowerCase();
    if (allowed.includes(paramLayout)) {
      try { localStorage.setItem(STORAGE_LAYOUT_PREFIX + pageType, paramLayout); } catch (_) {}
      return { layout: paramLayout, source: 'url' };
    }

    try {
      const saved = (localStorage.getItem(STORAGE_LAYOUT_PREFIX + pageType) || '').toLowerCase();
      if (allowed.includes(saved)) return { layout: saved, source: 'salvo' };
    } catch (_) {}

    const ua = navigator.userAgent || '';
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const minDim = Math.min(window.innerWidth || 0, window.innerHeight || 0);
    const maxDim = Math.max(window.innerWidth || 0, window.innerHeight || 0);
    const isTVBox = /SmartTV|SMART-TV|Tizen|Web0S|BRAVIA|AFT|Android TV|GoogleTV|MiBOX|KM2|TV Box/i.test(ua);
    const isMobileUA = /Android.*Mobile|iPhone|iPod/i.test(ua);
    const isTabletUA = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));

    if (pageType === 'controle') {
      if (isMobileUA || (coarse && minDim < 600)) return { layout: 'celular', source: 'auto' };
      if (isTabletUA || (coarse && maxDim <= 1366)) return { layout: 'tablet', source: 'auto' };
      return { layout: 'pc', source: 'auto' };
    }

    // Telão: TV x projetor
    if (isTVBox) return { layout: 'tv', source: 'auto' };
    if (isMobileUA || (coarse && minDim < 600)) return { layout: 'celular', source: 'auto' };
    if (isTabletUA || (coarse && maxDim <= 1366)) return { layout: 'tablet', source: 'auto' };
    if (window.screen && window.screen.width >= 2560) return { layout: 'tv', source: 'auto' };
    return { layout: 'projetor', source: 'auto' };
  }

  function saveLayout(pageType, layout) {
    try { localStorage.setItem(STORAGE_LAYOUT_PREFIX + pageType, layout); } catch (_) {}
  }

  // ---------- Áudio Sintetizado (Web Audio API) ----------
  let audioCtx = null;
  let audioMuted = false;
  try { audioMuted = localStorage.getItem(STORAGE_MUTE_KEY) === '1'; } catch (_) {}

  function ensureAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function isAudioReady() {
    return !!(audioCtx && audioCtx.state === 'running');
  }

  function isMuted() {
    return audioMuted;
  }

  function setMuted(flag) {
    audioMuted = !!flag;
    try { localStorage.setItem(STORAGE_MUTE_KEY, audioMuted ? '1' : '0'); } catch (_) {}
  }

  function tone(freq, duration, type, gainPeak, whenOffset) {
    if (audioMuted) return;
    const ctx = ensureAudioCtx();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + (whenOffset || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak || 0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const Sound = {
    unlock: ensureAudioCtx,
    isReady: isAudioReady,
    isMuted,
    setMuted,
    playRoulette() {
      if (audioMuted) return;
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        tone(380 + i * 38, 0.055, 'triangle', 0.08, i * 0.065);
      }
      tone(587.33, 0.18, 'sine', 0.16, steps * 0.065 + 0.02);
      tone(880.0, 0.34, 'triangle', 0.18, steps * 0.065 + 0.14);
    },
    playTick(finalBeat) {
      tone(finalBeat ? 980 : 520, finalBeat ? 0.25 : 0.1, 'sine', finalBeat ? 0.18 : 0.11, 0);
    },
    playFanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => tone(f, idx === 3 ? 0.65 : 0.18, 'triangle', 0.17, idx * 0.12));
    }
  };

  function registerSW() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw-V7.js').catch(() => {});
    }
  }

  function uniqueNumbers(count) {
    const pool = [];
    for (let i = 1; i <= 75; i++) pool.push(i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    return pool.slice(0, count);
  }

  window.BingoCore = {
    BingoStore,
    getLetter,
    getLetterColor,
    padBall,
    sanitizeName,
    detectLayout,
    saveLayout,
    Sound,
    registerSW,
    uniqueNumbers
  };
})();
