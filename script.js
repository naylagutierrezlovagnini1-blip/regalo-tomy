/* Para Tomy — navegación, sonido, mini juego estilo GTA y lluvia final */
(() => {
  'use strict';

  /* ==========================================================
     CONFIGURACIÓN DEL JUEGO
     ========================================================== */
  const ESTRELLAS_NECESARIAS = 6;
  const TIEMPO_MISION = 50;        // segundos
  const W = 640;                   // tamaño del mapa (en píxeles del canvas)
  const CALLE = 26;                // semiancho de cada calle
  const CENTROS = [110, 320, 530]; // posición de las calles horizontales y verticales
  const INICIO = { x: 320, y: 320 };
  const RADIO_JUGADOR = 12;        // radio de colisión
  const RADIO_DIBUJO = 17;
  const VEL_JUGADOR = 3.2;         // píxeles por cuadro
  const VEL_PATRULLA = 1.0;
  const VEL_PERSECUCION = 1.6;
  const DIST_ALERTA = 100;         // a esta distancia la policía te persigue
  const DIST_ESTRELLA = 26;        // distancia para recoger una estrella

  const movimientoReducido = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Sonido ----------
     Todo se genera con Web Audio, sin archivos.
     Arranca apagado y solo suena con el botón. */
  const Sonido = (() => {
    let ctx = null;
    let activo = false;

    function contexto() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function nota(frecuencia, inicio, duracion, volumen) {
      const t = ctx.currentTime + inicio;
      const osc = ctx.createOscillator();
      const ganancia = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frecuencia, t);
      ganancia.gain.setValueAtTime(0.0001, t);
      ganancia.gain.exponentialRampToValueAtTime(volumen, t + 0.03);
      ganancia.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
      osc.connect(ganancia).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duracion + 0.05);
    }

    function suena() {
      return activo && contexto();
    }

    return {
      alternar() {
        activo = !activo;
        if (activo && contexto()) nota(660, 0, 0.5, 0.05);
        return activo;
      },
      carpeta() {
        if (suena()) nota(523.25, 0, 0.12, 0.04);
      },
      estrella() {
        if (!suena()) return;
        nota(1318.5, 0, 0.08, 0.04);
        nota(1760, 0.07, 0.1, 0.04);
      },
      chocar() {
        if (!suena()) return;
        nota(196, 0, 0.35, 0.06);
        nota(146, 0.3, 0.45, 0.06);
      },
      tiempo() {
        if (!suena()) return;
        nota(261.63, 0, 0.3, 0.05);
        nota(220, 0.28, 0.4, 0.05);
      },
      victoria() {
        if (!suena()) return;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => nota(f, i * 0.16, 1.6, 0.05));
      }
    };
  })();

  /* ---------- Navegación entre pantallas ---------- */
  const pantallas = document.querySelectorAll('.pantalla');
  const btnVolver = document.getElementById('btnVolver');

  function irA(id) {
    const destino = document.getElementById(id);
    if (!destino) return;

    // Si salís del juego a mitad de la misión, vuelve a empezar al regresar
    if (id !== 'sorpresa' && estado === 'jugando') volverAlInicio();

    pantallas.forEach((p) => p.classList.toggle('is-active', p === destino));
    destino.scrollTop = 0;
    btnVolver.classList.toggle('is-visible', id !== 'portada' && id !== 'menu');

    const titulo = destino.querySelector('h1, h2');
    if (titulo) {
      titulo.setAttribute('tabindex', '-1');
      titulo.focus({ preventScroll: true });
    }
  }

  document.getElementById('btnCamara').addEventListener('click', () => irA('menu'));
  btnVolver.addEventListener('click', () => irA('menu'));

  document.querySelectorAll('.control-carpeta').forEach((control) => {
    control.addEventListener('click', () => {
      Sonido.carpeta();
      control.classList.add('is-pulsada');
      const retraso = movimientoReducido.matches ? 0 : 380;
      setTimeout(() => {
        control.classList.remove('is-pulsada');
        irA(control.dataset.destino);
      }, retraso);
    });
  });

  const btnSonido = document.getElementById('btnSonido');
  const textoSonido = document.getElementById('textoSonido');

  btnSonido.addEventListener('click', () => {
    const encendido = Sonido.alternar();
    btnSonido.setAttribute('aria-pressed', String(encendido));
    textoSonido.textContent = encendido ? 'Sonido activado' : 'Sonido apagado';
  });

  /* ==========================================================
     MINI JUEGO
     ========================================================== */
  const canvas = document.getElementById('ciudad');
  const ctx = canvas.getContext('2d');
  const estrellasEl = document.getElementById('estrellas');
  const tiempoEl = document.getElementById('tiempo');
  const capaPanel = document.getElementById('capaPanel');
  const tituloPanel = document.getElementById('tituloPanel');
  const textoPanel = document.getElementById('textoPanel');
  const btnAccion = document.getElementById('btnAccion');
  const respetoEl = document.getElementById('respeto');
  const finalEl = document.getElementById('final');

  canvas.width = W;
  canvas.height = W;

  const imgCabeza = new Image();
  imgCabeza.src = 'assets/cabeza-cj.png';

  // Bloques de la ciudad: son los espacios que quedan entre las calles
  const bandas = CENTROS.map((c) => [c - CALLE, c + CALLE]);
  const tramos = [
    [0, bandas[0][0]],
    [bandas[0][1], bandas[1][0]],
    [bandas[1][1], bandas[2][0]],
    [bandas[2][1], W]
  ];
  const manzanas = [];
  tramos.forEach(([x0, x1]) => {
    tramos.forEach(([y0, y1]) => {
      const m = { x0, x1, y0, y1, ventanas: [] };
      for (let x = x0 + 12; x < x1 - 12; x += 18) {
        for (let y = y0 + 12; y < y1 - 12; y += 18) {
          if (Math.random() < 0.45) {
            m.ventanas.push({ x, y, color: Math.random() < 0.6 ? '#F5B42A' : '#2BDDEB' });
          }
        }
      }
      manzanas.push(m);
    });
  });

  // Estado de la misión
  let estado = 'listo';   // 'listo' | 'jugando' | 'perdido' | 'tiempo' | 'ganado'
  let jugador = { x: INICIO.x, y: INICIO.y };
  let estrellas = [];
  let autos = [];
  let recogidas = 0;
  let tiempoRestante = TIEMPO_MISION;
  let ultimoSegundo = null;
  let graciaRestante = 0;     // segundos sin que la policía te persiga

  const teclas = { arriba: false, abajo: false, izq: false, der: false };

  function crearEstrellas() {
    const lista = [];
    let intentos = 0;
    while (lista.length < ESTRELLAS_NECESARIAS && intentos < 3000) {
      intentos++;
      const calle = CENTROS[Math.floor(Math.random() * CENTROS.length)];
      const pos = 40 + Math.random() * (W - 80);
      const x = Math.random() < 0.5 ? pos : calle;
      const y = x === pos ? calle : pos;
      if (Math.hypot(x - INICIO.x, y - INICIO.y) < 110) continue;
      if (lista.some((e) => Math.hypot(e.x - x, e.y - y) < 90)) continue;
      lista.push({ x, y, viva: true, fase: Math.random() * Math.PI * 2 });
    }
    return lista;
  }

  function crearAutos() {
    return [
      { eje: 'h', linea: CENTROS[0], pos: 120, dir: 1 },
      { eje: 'h', linea: CENTROS[2], pos: 480, dir: -1 },
      { eje: 'v', linea: CENTROS[0], pos: 470, dir: -1 },
      { eje: 'v', linea: CENTROS[2], pos: 170, dir: 1 }
    ].map((a) => ({ ...a, alerta: false }));
  }

  function rectAuto(a) {
    const horizontal = a.eje === 'h';
    const w = horizontal ? 30 : 16;
    const h = horizontal ? 16 : 30;
    const cx = horizontal ? a.pos : a.linea;
    const cy = horizontal ? a.linea : a.pos;
    return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy };
  }

  function circuloToca(cx, cy, r, rect) {
    const px = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const py = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    return Math.hypot(cx - px, cy - py) < r;
  }

  function chocaConManzana(x, y, r) {
    return manzanas.some((m) => x + r > m.x0 && x - r < m.x1 && y + r > m.y0 && y - r < m.y1);
  }

  function actualizarHUD() {
    estrellasEl.textContent = String(recogidas);
    const seg = Math.max(0, Math.ceil(tiempoRestante));
    if (seg !== ultimoSegundo) {
      ultimoSegundo = seg;
      tiempoEl.textContent = String(seg);
    }
  }

  function mostrarPanel(titulo, texto, boton) {
    tituloPanel.textContent = titulo;
    textoPanel.textContent = texto;
    btnAccion.textContent = boton;
    capaPanel.hidden = false;
  }

  function reiniciarMapa() {
    jugador = { x: INICIO.x, y: INICIO.y };
    estrellas = crearEstrellas();
    autos = crearAutos();
    recogidas = 0;
    tiempoRestante = TIEMPO_MISION;
    ultimoSegundo = null;
    graciaRestante = 2.5;
    actualizarHUD();
  }

  function volverAlInicio() {
    estado = 'listo';
    reiniciarMapa();
    mostrarPanel('Recogé las estrellas',
      `Juntá las ${ESTRELLAS_NECESARIAS} estrellas antes de que se acabe el tiempo. La policía te persigue.`,
      'Empezar misión');
  }

  function empezar() {
    reiniciarMapa();
    estado = 'jugando';
    capaPanel.hidden = true;
    respetoEl.hidden = true;
    finalEl.classList.remove('is-visible');
  }

  function perder(motivo) {
    estado = motivo;
    if (motivo === 'perdido') {
      Sonido.chocar();
      mostrarPanel('Wasted', 'La policía te atrapó. Probá de nuevo.', 'Reintentar');
    } else {
      Sonido.tiempo();
      mostrarPanel('Se acabó el tiempo', 'Juntá las estrellas más rápido en el próximo intento.', 'Reintentar');
    }
  }

  function ganar() {
    estado = 'ganado';
    Sonido.victoria();
    respetoEl.hidden = false;
    setTimeout(() => {
      finalEl.classList.add('is-visible');
      finalEl.scrollIntoView({
        behavior: movimientoReducido.matches ? 'auto' : 'smooth',
        block: 'center'
      });
      lanzarLluvia();
    }, movimientoReducido.matches ? 300 : 1100);
  }

  btnAccion.addEventListener('click', empezar);

  /* ---------- Entradas: teclado y botones en pantalla ---------- */
  const mapaTeclas = {
    ArrowUp: 'arriba', w: 'arriba', W: 'arriba',
    ArrowDown: 'abajo', s: 'abajo', S: 'abajo',
    ArrowLeft: 'izq', a: 'izq', A: 'izq',
    ArrowRight: 'der', d: 'der', D: 'der'
  };

  function sorpresaActiva() {
    return document.getElementById('sorpresa').classList.contains('is-active');
  }

  document.addEventListener('keydown', (e) => {
    if (!sorpresaActiva()) return;
    const dir = mapaTeclas[e.key];
    if (!dir) return;
    if (e.key.startsWith('Arrow')) e.preventDefault();
    teclas[dir] = true;
  });

  document.addEventListener('keyup', (e) => {
    const dir = mapaTeclas[e.key];
    if (dir) teclas[dir] = false;
  });

  window.addEventListener('blur', () => {
    Object.keys(teclas).forEach((k) => { teclas[k] = false; });
  });

  document.querySelectorAll('.mando').forEach((boton) => {
    const dir = boton.dataset.dir;
    const encender = (e) => {
      e.preventDefault();
      teclas[dir] = true;
      boton.classList.add('is-activo');
    };
    const apagar = () => {
      teclas[dir] = false;
      boton.classList.remove('is-activo');
    };
    boton.addEventListener('pointerdown', encender);
    boton.addEventListener('pointerup', apagar);
    boton.addEventListener('pointerleave', apagar);
    boton.addEventListener('pointercancel', apagar);
  });

  /* ---------- Actualización ----------
     f = cuadros transcurridos (16,67 ms cada uno), dtMs = milisegundos. */
  function actualizar(f, dtMs) {
    // Movimiento del personaje, sin atravesar edificios
    let dx = (teclas.der ? 1 : 0) - (teclas.izq ? 1 : 0);
    let dy = (teclas.abajo ? 1 : 0) - (teclas.arriba ? 1 : 0);
    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    const paso = VEL_JUGADOR * f;
    const nx = jugador.x + dx * paso;
    if (!chocaConManzana(nx, jugador.y, RADIO_JUGADOR)) jugador.x = nx;
    const ny = jugador.y + dy * paso;
    if (!chocaConManzana(jugador.x, ny, RADIO_JUGADOR)) jugador.y = ny;
    jugador.x = Math.max(RADIO_JUGADOR, Math.min(W - RADIO_JUGADOR, jugador.x));
    jugador.y = Math.max(RADIO_JUGADOR, Math.min(W - RADIO_JUGADOR, jugador.y));

    // Policía: patrulla por su calle y, si te ve cerca, acelera hacia vos
    if (graciaRestante > 0) graciaRestante -= dtMs / 1000;
    const enGracia = graciaRestante > 0;
    autos.forEach((a) => {
      const r = rectAuto(a);
      a.alerta = !enGracia && Math.hypot(jugador.x - r.cx, jugador.y - r.cy) < DIST_ALERTA;
      const velocidad = (a.alerta ? VEL_PERSECUCION : VEL_PATRULLA) * f;
      if (a.alerta) {
        const objetivo = a.eje === 'h' ? jugador.x : jugador.y;
        const diferencia = objetivo - a.pos;
        if (Math.abs(diferencia) > 2) a.dir = Math.sign(diferencia);
      }
      a.pos += a.dir * velocidad;
      if (a.pos < 12) { a.pos = 12; a.dir = 1; }
      if (a.pos > W - 12) { a.pos = W - 12; a.dir = -1; }
    });

    if (autos.some((a) => circuloToca(jugador.x, jugador.y, RADIO_JUGADOR, rectAuto(a)))) {
      perder('perdido');
      return;
    }

    // Estrellas
    estrellas.forEach((e) => {
      if (e.viva && Math.hypot(jugador.x - e.x, jugador.y - e.y) < DIST_ESTRELLA) {
        e.viva = false;
        recogidas += 1;
        Sonido.estrella();
      }
    });

    actualizarHUD();
    if (recogidas >= ESTRELLAS_NECESARIAS) {
      ganar();
      return;
    }

    // Tiempo
    tiempoRestante -= dtMs / 1000;
    if (tiempoRestante <= 0) {
      tiempoRestante = 0;
      actualizarHUD();
      perder('tiempo');
      return;
    }

    actualizarHUD();
  }

  /* ---------- Dibujo ---------- */
  function trazarEstrella(cx, cy, radioExterior) {
    const radioInterior = radioExterior * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? radioExterior : radioInterior;
      const angulo = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = cx + Math.cos(angulo) * r;
      const y = cy + Math.sin(angulo) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function dibujar(t) {
    // Fondo de la ciudad
    ctx.fillStyle = '#2B1A33';
    ctx.fillRect(0, 0, W, W);

    // Calles
    ctx.fillStyle = '#4A4858';
    CENTROS.forEach((c) => {
      ctx.fillRect(0, c - CALLE, W, CALLE * 2);
      ctx.fillRect(c - CALLE, 0, CALLE * 2, W);
    });

    // Líneas centrales de las calles
    ctx.strokeStyle = 'rgba(245, 180, 42, .75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 12]);
    CENTROS.forEach((c) => {
      ctx.beginPath();
      ctx.moveTo(0, c);
      ctx.lineTo(W, c);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c, 0);
      ctx.lineTo(c, W);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Edificios con ventanas
    manzanas.forEach((m) => {
      ctx.fillStyle = '#3B2748';
      ctx.fillRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0);
      ctx.strokeStyle = '#5A3F6A';
      ctx.lineWidth = 3;
      ctx.strokeRect(m.x0 + 1.5, m.y0 + 1.5, m.x1 - m.x0 - 3, m.y1 - m.y0 - 3);
      m.ventanas.forEach((v) => {
        ctx.fillStyle = v.color;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(v.x, v.y, 7, 9);
      });
      ctx.globalAlpha = 1;
    });

    // Estrellas para recoger
    estrellas.forEach((e) => {
      if (!e.viva) return;
      const pulso = 1 + 0.12 * Math.sin(t / 220 + e.fase);
      ctx.save();
      ctx.shadowColor = '#F5B42A';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#F5B42A';
      trazarEstrella(e.x, e.y, 11 * pulso);
      ctx.fill();
      ctx.restore();
    });

    // Autos de la policía
    const parpadeo = Math.floor(t / 130) % 2 === 0;
    autos.forEach((a) => {
      const r = rectAuto(a);
      ctx.fillStyle = 'rgba(0, 0, 0, .35)';
      ctx.fillRect(r.x + 2, r.y + 3, r.w, r.h);
      ctx.fillStyle = '#E9E4EC';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = '#2A2A36';
      if (a.eje === 'h') {
        ctx.fillRect(r.x + r.w * 0.45, r.y + 3, r.w * 0.22, r.h - 6);
      } else {
        ctx.fillRect(r.x + 3, r.y + r.h * 0.45, r.w - 6, r.h * 0.22);
      }
      // Luces: encendidas si la policía te persigue
      const rojo = a.alerta && parpadeo ? '#FF3B3B' : '#8A2A2A';
      const azul = a.alerta && !parpadeo ? '#3B8BFF' : '#2A3A6A';
      ctx.fillStyle = rojo;
      ctx.fillRect(a.eje === 'h' ? r.x + 2 : r.x + 2, a.eje === 'h' ? r.y + 1 : r.y + 2, 5, 4);
      ctx.fillStyle = azul;
      ctx.fillRect(a.eje === 'h' ? r.x + r.w - 7 : r.x + 2, a.eje === 'h' ? r.y + 1 : r.y + r.h - 6, 5, 4);
    });

    // Personaje (la cabeza de CJ)
    ctx.save();
    ctx.beginPath();
    ctx.arc(jugador.x, jugador.y, RADIO_DIBUJO, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (imgCabeza.complete && imgCabeza.naturalWidth) {
      ctx.drawImage(imgCabeza, jugador.x - RADIO_DIBUJO, jugador.y - RADIO_DIBUJO, RADIO_DIBUJO * 2, RADIO_DIBUJO * 2);
    } else {
      ctx.fillStyle = '#B8794A';
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#F5B42A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(jugador.x, jugador.y, RADIO_DIBUJO, 0, Math.PI * 2);
    ctx.stroke();
  }

  /* ---------- Bucle principal ---------- */
  let ultimo = performance.now();

  function bucle(t) {
    const dtMs = Math.min(t - ultimo, 50);
    ultimo = t;
    if (estado === 'jugando') actualizar(dtMs / 16.67, dtMs);
    dibujar(t);
    requestAnimationFrame(bucle);
  }

  // Estado inicial: el mapa listo y el panel de inicio
  reiniciarMapa();
  volverAlInicio();
  requestAnimationFrame(bucle);

  /* ---------- Lluvia final: estrellas ---------- */
  const ESTRELLA = '<svg viewBox="0 0 24 24"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3l-6.2 3.6 1.6-7L2 9.2l7.1-.6z"/></svg>';
  const COLORES = ['#F5B42A', '#FFD58A', '#2480B5', '#86AACB', '#2BDDEB'];

  function lanzarLluvia() {
    if (movimientoReducido.matches) return;

    const capa = document.getElementById('lluvia');
    for (let i = 0; i < 44; i++) {
      const pieza = document.createElement('span');
      pieza.className = 'pieza';
      pieza.innerHTML = ESTRELLA;
      pieza.style.setProperty('--x', `${(Math.random() * 100).toFixed(1)}vw`);
      pieza.style.setProperty('--tam', `${(16 + Math.random() * 14).toFixed(0)}px`);
      pieza.style.setProperty('--dur', `${(3.8 + Math.random() * 3.2).toFixed(2)}s`);
      pieza.style.setProperty('--retraso', `${(Math.random() * 1.6).toFixed(2)}s`);
      pieza.style.setProperty('--deriva', `${(Math.random() * 120 - 60).toFixed(0)}px`);
      pieza.style.setProperty('--giro', `${(Math.random() * 540 - 270).toFixed(0)}deg`);
      pieza.style.setProperty('--color', COLORES[Math.floor(Math.random() * COLORES.length)]);
      pieza.addEventListener('animationend', () => pieza.remove());
      capa.appendChild(pieza);
    }
  }
})();
