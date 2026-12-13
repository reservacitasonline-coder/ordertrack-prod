# Biblioteca de estilo: Mavo → OrderTrack

Fuente: https://brainy.ink/studio/wall/mavo (Brainy Studio, concepto de IA para facturas).
Uso: referencia de diseño para OrderTrack. Primero el orden y la estructura, después tokens y componentes.

---

## 1. Idea central

Una sola regla gobierna toda la UI:

> **Teal = lo que el sistema leyó/hizo/decidió. Ámbar = lo que una persona debe revisar.**

La confianza se gana mostrando el trabajo: el sistema marca lo que encontró, dice qué tan seguro está y solo pide a un humano cuando algo no cuadra.

**Traducción a OrderTrack:**

| Mavo | OrderTrack |
|---|---|
| Teal: leído / archivado | Teal: OT en curso normal, cumplido, validado, automático |
| Ámbar: revisar | Ámbar: SLA en riesgo, falta evidencia, repuesto sin stock, desviación |
| Rojo: rechazado | Rojo: OT rechazada, SLA vencido, cancelada |
| "37 archivadas sin persona hoy" | "37 OT cerradas sin intervención hoy" / "12 dentro de SLA" |

---

## 2. Layout global (izquierda → derecha)

Ventana de referencia: **1280 × 800**. Tres columnas fijas + un riel.

```
┌──────┬─────────────┬───────────────────────────┬──────────────┐
│ RIEL │   BANDEJA   │        DOCUMENTO          │ PANEL DATOS  │
│ 64px │   272px     │        flexible           │    392px     │
│      │             │                           │              │
│ logo │ lista de    │ el objeto abierto,        │ lo que el    │
│ nav  │ elementos   │ tal cual es               │ sistema leyó │
│      │             │                           │ + checks     │
└──────┴─────────────┴───────────────────────────┴──────────────┘
```

Lectura natural: **qué llegó → qué es → qué entendió el sistema → qué debe hacer una persona.**

### Mapeo a OrderTrack

| Columna | Mavo | OrderTrack |
|---|---|---|
| Riel (64) | Logo + iconos | Logo, OT, Kanban, Técnicos, Inventario, Reportes, Admin |
| Bandeja (272) | Facturas por revisar | Lista de OT (filtros: asignadas, en riesgo SLA, hoy) |
| Documento (flex) | La factura (PDF) | La OT: descripción, cliente, sitio, checklist, fotos, firma |
| Panel (392) | Datos leídos + checks | Estado, SLA, técnico, repuestos, checks, acción primaria |

---

## 3. Orden vertical (arriba → abajo) dentro de cada columna

### 3.1 Bandeja (lista)
1. Título de sección ("Bandeja") + contador destacado (**5** por revisar)
2. Filtros / orden (chips o menú: "Llegadas hoy", "Más nuevas")
3. Filas, de la más nueva a la más vieja
4. Pie fijo: métrica de automatización ("37 archivadas sin persona hoy")

**Anatomía de una fila** (izq → der, arriba → abajo):
- Punto de estado (teal/ámbar) a la izquierda
- Línea 1: **Nombre** (cliente/proveedor) · monto o dato clave a la derecha
- Línea 2: referencia (INV-4471 · 1 página) · hora o pill de estado a la derecha

Para OT: punto de estado → **Cliente / sitio** · prioridad → `OT-1182 · tipo` · hora/SLA o pill.

### 3.2 Documento (centro)
1. Barra superior del documento: nombre de archivo, páginas, zoom (100%)
2. El documento renderizado, **sin alterarlo**; sobre él, contornos teal en los campos que el sistema leyó
3. Estado vacío cuando no hay nada abierto: título corto + una frase de qué pasará ("Abre una OT y OrderTrack la lee")

Orden interno del documento (así está la factura, y sirve de molde para la OT):
1. Cabecera: marca + tipo de documento + número
2. Metadatos en fila: fecha, vencimiento, términos, referencia (PO)
3. Partes: De / Para
4. Tabla de líneas: Descripción · Cant. · Precio · Importe
5. Totales (alineados a la derecha, el total en negrita)
6. Términos / notas
7. Pie: agradecimiento + paginación

**OT:** cabecera (cliente, nº OT) → metadatos (fecha, SLA, prioridad, técnico) → sitio/contacto → tabla de tareas/repuestos → totales/horas → notas → firma.

### 3.3 Panel de datos (derecha)
Orden fijo, separado por líneas finas (`---`):
1. Título del panel + estado ("Leído por Mavo" / "Esperando")
2. **Campos clave** (proveedor, número, fecha), cada uno con su **% de confianza** a la derecha
3. Divisor
4. **Líneas** (cada una con importe, confianza y cálculo `4,000 × $0.62`)
5. Divisor
6. **Total** (con confianza)
7. Divisor
8. **Checks** (lista con ✓: proveedor registrado, no duplicado, líneas suman el total)
9. **Tarjeta de alerta ámbar** (solo si hay problema): qué pasa + dato de contraste + botón
10. **Acción primaria** al final ("Aprobar de todos modos")
11. Tras aprobar: pill de estado ("Programada para el 28 nov")

**OT:** campos (estado, técnico, SLA) → tareas/checklist con avance → repuestos usados → total horas/costo → checks (evidencia fotográfica, firma, checklist completo, stock) → alerta ámbar → acción primaria ("Cerrar OT" / "Aprobar").

---

## 4. Flujo narrativo de un registro (el "orden de las cosas" en el tiempo)

1. **Llega** un elemento (cae en la bandeja, animación *Drop*).
2. Se **abre**; el sistema lo "lee" de arriba abajo.
3. Lo encontrado se **marca en teal** y viaja al panel con su confianza.
4. Corren los **checks**. Si pasan todos → se archiva solo. Si falla uno → **flag ámbar**.
5. Una **persona decide** (aprobar / corregir).
6. El sistema **programa/ejecuta** lo siguiente y deja registro (log de auditoría).

Regla de oro: **la persona solo aparece en el paso 5, y solo cuando algo está mal.**

---

## 5. Tokens

### Color
| Token | Hex | Uso |
|---|---|---|
| Teal | `#0D6A66` | Lo que el sistema leyó / hizo |
| Teal profundo | `#0B4F4C` | Lo que el sistema decidió; botón primario |
| Teal tint | `#E0EFEC` | Fondo de campo leído |
| Teal tint 2 | `#EEF6F4` | Fondo suave |
| Ámbar | `#B26B12` | Lo que una persona revisa |
| Flag (fondo) | `#FFF5DC` | Tarjeta de alerta |
| Flag línea | `#F2DCA6` | Borde de la alerta |
| Punto ámbar | `#E0A23A` | Indicador |
| Rojo | `#B3412F` | Estado negativo (rechazado) |
| Blanco cálido | `#FAF9F6` | Fondo del escritorio (app) |
| Hoja | `#FFFFFF` | Paneles/tarjetas |
| Papel doc | `#F1EFEA` | Fondo de bandeja del documento |
| Línea | `#E9E6E0` | Reglas / divisores |
| Tinta | `#121A19` | Texto principal |
| Gris | `#6B7472` | Texto secundario |
| Gris 2 | `#9AA19F` | Texto terciario |
| Fondo oscuro (marketing) | `#0a0b0d` | Solo portada/landing |

### Tipografía
Dos voces en la misma pantalla:
- **Hanken Grotesk** = la voz de la app (sistema).
- **Zilla Slab 600 + IBM Plex Sans** = la voz del documento del cliente. Se ve como "papel de otra empresa".

| Elemento | Spec |
|---|---|
| Contador grande | Hanken 600, 46px |
| Etiqueta de contador | Hanken 400, 15px |
| Tab | Hanken 400, 13px |
| Título de fila | Hanken 500, 14.5px |
| Cuerpo | Hanken 400, 14px |

> Para OrderTrack: Hanken para toda la app; el documento de OT (hoja imprimible/PDF del cliente) puede usar una slab/plex distinta para separar "lo del sistema" de "lo del cliente".

### Radios
| Valor | Dónde |
|---|---|
| 19 | Pill "Programada" |
| 14 | Tarjeta de alerta |
| 11 | Botones y riel |
| 9 | Chips y búsqueda |
| 5 | Campo leído (contorno) |
| 50% | Avatares y puntos |

### Espaciado
- Riel 64 · Bandeja 272 · Panel 392
- Padding lateral de bandeja: 24
- Ventana de diseño: 1280 × 800

### Elevación (4 niveles)
Menú → Tarjeta → Documento → Contorno de campo. Sombras suaves, nunca duras.

---

## 6. Componentes

| Componente | Descripción |
|---|---|
| **Logo tile** | Cuadro con marca en el riel |
| **Rail button** | Icono 11px radio, estado activo en teal |
| **Fila de bandeja** | Punto + nombre + ref + monto + hora/pill |
| **Estado "Leído por…"** | Etiqueta pequeña con punto teal |
| **Campo leído** | Contorno teal, radio 5, fondo teal tint |
| **Confianza** | `99%` junto al campo; si es baja (`64%`) cambia a ámbar y pide verificación |
| **Check** | ✓ + texto corto ("Proveedor registrado") |
| **Tarjeta flag** | Fondo `#FFF5DC`, borde `#F2DCA6`, radio 14: titular + dato de contraste |
| **Botón primario** | Teal profundo, radio 11 |
| **Pill "Programada"** | Radio 19, teal tint |
| **Toast** | "Archivo guardado en Descargas", entra 300 ms |
| **Menú** | Ordenar/filtrar, abre 160 ms |

### Reglas visuales (Do / Don't)
1. **Teal = hecho por el sistema; ámbar = revisión humana.** Nunca invertir ni mezclar (no usar ámbar de decoración).
2. **El documento del cliente nunca usa la tipografía/colores de la app.** Debe verse como papel de otra empresa.
3. Un solo contorno teal por campo leído; no resaltar el documento completo.
4. La alerta ámbar aparece **solo** cuando hay problema; sin problema no hay tarjeta, hay checks en verde.
5. Siempre mostrar de dónde sale la alerta con un dato de contraste ("OC por $4,180.00, facturado $4,420.00").

---

## 7. Movimiento

Nueve animaciones, todas cortas y con propósito (orden en que ocurren):

| # | Nombre | Duración | Easing | Para qué |
|---|---|---|---|---|
| 1 | Pulse | 2400 ms, loop | — | Punto vivo junto al contador |
| 2 | Drop | 450 ms | `cubic-bezier(.2,.8,.2,1)` | Llega un elemento a la bandeja |
| 3 | Field highlight | 500 ms | `ease-out` | Se contornea un campo leído |
| 4 | Pop | 350 ms | `cubic-bezier(.2,.8,.2,1)` | El valor aterriza en el panel |
| 5 | Fade | 280 ms | `ease-out` | Aparece "Leído por…" |
| 6 | Hover | 150 ms | `ease` | Rail y botones |
| 7 | Menu | 160 ms | `ease-out` | Abrir menú |
| 8 | Toast | 300 ms | `cubic-bezier(.2,.8,.2,1)` | Confirmación |
| 9 | Row highlight | 1600 ms | `ease-out` | Fila nueva en otra lista |

Curva signature: `cubic-bezier(.2,.8,.2,1)` para todo lo que "aterriza".

---

## 8. Marca (referencia)

- Logo: tres trazos verticales + dos hombros; la tercera pata termina en un **punto** (full stop).
- Zona de respeto: 1/4 del logo por cada lado.
- Se usa sobre blanco cálido, teal e ink.
- Tamaños de icono: 1024 (master), 120, 87, 60, 40, 29.

---

## 9. Orden de la página de presentación del caso (por si haces landing)

De arriba abajo, cada bloque con etiqueta "Line 0X":

1. Hero: titular corto + subtítulo + metadatos (categoría, plataforma)
2. Captura principal de la app (3 columnas)
3. Demo viva ("Click and it is yours")
4. Películas/videos cortos
5. Tipografía (las dos voces)
6. Color (estados)
7. Log de animaciones
8. Marca
9. Anatomía de la app: cada parte con su clase CSS y número de línea
10. Renders 3D
11. Estado final ("Approved, then scheduled")
12. Créditos + CTA

---

## 10. Checklist para aplicar en OrderTrack

- [ ] Layout 4 zonas: riel · lista de OT · detalle de OT · panel de estado
- [ ] Contador grande arriba de la lista ("5 por revisar") + métrica automática al pie
- [ ] Panel derecho en orden fijo: campos → líneas → total → checks → alerta → acción
- [ ] Confianza/validación visible por dato, no solo al final
- [ ] Una sola semántica de color (teal sistema / ámbar persona / rojo negativo)
- [ ] Documento del cliente con tipografía distinta a la app
- [ ] Alerta ámbar con dato de contraste, solo cuando hay problema
- [ ] Animaciones cortas (150–500 ms) con la curva `(.2,.8,.2,1)`
- [ ] Estado vacío útil en cada columna
- [ ] Log de auditoría por OT (qué hizo el sistema, qué hizo la persona, cuándo)
