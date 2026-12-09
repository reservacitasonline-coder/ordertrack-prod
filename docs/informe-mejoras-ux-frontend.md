# Informe de Auditoría y Optimización UX/UI del Frontend — OrderTrack

**Fecha:** 8 de diciembre de 2026  
**Alcance:** Frontend completo (`src/app`, `src/components` — ~11,690 líneas auditadas en 33 vistas y componentes)  
**Roles evaluados:** Operador (Coordinador / Despachador), Técnico de Campo y Administrador de Empresa (+ Superadmin)  
**Marco metodológico:** 10 Heurísticas de Usabilidad de Jakob Nielsen (H1–H10), escala de severidad Nielsen Norman Group (S0–S3), ergonomía móvil en campo (WCAG 2.2 / Apple HIG) y eficiencia operativa (clics/taps por tarea y naturalidad del flujo).

---

## 1. Resumen Ejecutivo

### Fortalezas actuales de la base
1. **Cero pop-ups nativos del navegador:** Las 14 confirmaciones críticas del sistema ya utilizan `ConfirmDialog` (`useConfirm`) y notificaciones no bloqueantes con `ToastProvider` (`useToast`).
2. **Arquitectura de ejecución en campo resiliente:** Flujo del técnico modularizado en 5 pasos (`StepTraslado`, `StepSeguridad`, `StepChecklist`, `StepRepuestos`, `StepCierre`) con detección `offline` y autoguardado híbrido (`localStorage` + `/progreso`).
3. **Cálculo real de SLA y vistas adaptativas:** Evaluación de SLA descontando pausas por repuestos, atajos iniciales (`Ctrl+K` y `/` en órdenes) y vistas duales tabla/tarjetas en pantallas principales.

### Métricas del diagnóstico
* **Total de hallazgos priorizados:** **24**
  * **S3 (Crítico / Bloqueo o fuga de regla de negocio):** 2
  * **S2 (Mayor / Fricción alta, clics innecesarios o error inducido):** 13
  * **S1 (Menor / Inconsistencia visual, legibilidad o escalabilidad):** 7
  * **S0 (Superficial / Copy e higiene):** 2
* **Estado general:** **REQUIERE ATENCIÓN** — El sistema es funcional, pero presenta fricciones directas en la velocidad de despacho del Operador, ergonomía a una mano para el Técnico en terreno, desconexión entre catálogos (`Equipos`) y órdenes, una fuga de datos financieros en contratos y enlaces rotos en breadcrumbs.

### Escala de Severidad Utilizada
* **S3 (Catastrófico / Crítico):** Rompe una regla de negocio/seguridad (ej. visibilidad financiera prohibida), provoca error 404 en navegación o pérdida de trabajo.
* **S2 (Mayor):** Obstaculiza la rapidez o naturalidad del flujo diario; exige pasos extra, memoria del usuario o induce errores operativos.
* **S1 (Menor):** Frustración leve, falta de buscadores en catálogos medianos o problemas de legibilidad/tamaño táctil.
* **S0 (Superficial):** Detalles de redacción (copy), textos residuales o componentes huérfanos.

---

## 2. Matriz Consolidada de Hallazgos (MECE)

| Código | Rol Principal | Heurística | Hallazgo Detectado | Evidencia en Código | Sev. |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **F-01** | Operador | H5 · Prevención / Regla de rol | Fuga de información financiera: el Operador puede ver `Tarifa Mensual` y `Condiciones de Pago` en la ficha de contrato del cliente. | `src/app/(protected)/clientes/[id]/page.tsx:284-307` | **S3** |
| **F-02** | Técnico / Todos | H3 · Control y navegación | Breadcrumbs generan enlaces rotos (`404 Not Found`) hacia `/tecnico/ordenes` e `/inventario`, y exponen IDs internos (`Detalle #42`). | `src/components/layout/TopBar.tsx:43-58` | **S3** |
| **F-03** | Operador | H7 · Eficiencia y flujo natural | Punto de entrada incorrecto: el login y la raíz envían al Operador a `/dashboard` (KPIs ejecutivos) en vez de `/ordenes` (Agenda Despacho). `app/page.tsx` también envía al Superadmin a `/dashboard`. | `src/app/login/page.tsx:26-32, 58-64`<br>`src/app/page.tsx:15` | **S2** |
| **F-04** | Operador | H1 / H7 · Visibilidad y rapidez | Falta una franja de **Colas de Atención Inmediata** (*Sin asignar*, *SLA vencido/riesgo*, *Esperando repuesto*, *Precierre*) y falta filtro por **Técnico asignado** en `/ordenes`. | `src/app/(protected)/ordenes/page.tsx:578-649` | **S2** |
| **F-05** | Operador | H6 · Reconocer vs. Recordar | Asignación "a ciegas": `AsignarModal` solo muestra `Nombre (email)` sin indicar cuántas OTs activas tiene el técnico hoy ni su estado en campo. | `src/components/ordenes/AsignarModal.tsx:81-84` | **S2** |
| **F-06** | Operador | H7 · Eficiencia de despacho | `DespachoAgendaView` es estática: no permite arrastrar y soltar (drag & drop) para asignar/reprogramar, no alerta sobrecarga diaria ni permite abrir `Notas` desde la tarjeta. | `src/components/ordenes/DespachoAgendaView.tsx:74-120` | **S2** |
| **F-07** | Operador / Admin | H2 / H6 · Modelo de dominio | Catálogo de `/equipos` desconectado de la creación/edición de OT: el formulario pide escribir el equipo en texto libre en vez de seleccionar un activo del cliente. | `src/app/(protected)/ordenes/page.tsx:980-990`<br>`src/components/ordenes/EditarOtModal.tsx:196-206` | **S2** |
| **F-08** | Operador / Técnico | H5 · Prevención de errores | Al crear o editar una OT, `Fecha Programada` usa `<input type="date">` sin hora, pero la app del técnico muestra hora programada (generando `00:00` o desfases horarios). | `src/app/(protected)/ordenes/page.tsx:1044-1049`<br>`src/app/(protected)/tecnico/page.tsx:191-193` | **S2** |
| **F-09** | Operador | H4 / H5 · Consistencia | Comportamiento opuesto en notas: en `/ordenes/[id]` la casilla *"Nota interna"* inicia marcada (`true`), ocultando por error instrucciones al técnico; en `NotasOtModal` inicia desmarcada (`false`). | `src/app/(protected)/ordenes/[id]/page.tsx:100`<br>`src/components/ordenes/NotasOtModal.tsx:32` | **S2** |
| **F-10** | Operador | H1 / H6 · Control de calidad | En `/ordenes/[id]` no existe un bloque compacto de **Validación de Cierre** que resuma seguridad, checklist, ítems observados, fotos y firma para aprobar o reabrir rápido. | `src/app/(protected)/ordenes/[id]/page.tsx:415-660` | **S2** |
| **F-11** | Técnico | H8 / H3 · Ergonomía móvil | Triple barra inferior apilada en Paso 5 (`BottomNav` + barra fija `"Paso anterior"` + botones de cierre inline), restando ~136 px verticales al lienzo de firma en pantallas pequeñas. | `src/app/(protected)/tecnico/ordenes/[id]/page.tsx:1149-1172`<br>`src/components/tecnico/StepCierre.tsx:289-308` | **S2** |
| **F-12** | Técnico | H7 · Fluidez del flujo | Doble acción redundante en Paso 1: tras pulsar *"Confirmar Llegada al Sitio"*, el sistema deja al técnico en la misma vista y le exige pulsar abajo *"Guardar y continuar"*. | `src/components/tecnico/StepTraslado.tsx:108-129` | **S2** |
| **F-13** | Técnico | H5 · Prevención de pérdida | El acelerador *"Marcar todos OK"* sobrescribe todos los ítems del checklist, borrando sin confirmación los que el técnico ya había marcado como *"Observado / Pendiente"*. | `src/app/(protected)/tecnico/ordenes/[id]/page.tsx:1015-1022` | **S2** |
| **F-14** | Técnico | H7 · Ergonomía en campo | En `StepRepuestos`, los botones `−` / `+` miden `36×36 px` (< `44 px` recomendados con guantes) y no permiten escribir cantidades directas (ej. `15` metros = 15 toques). | `src/components/tecnico/StepRepuestos.tsx:93-113` | **S2** |
| **F-15** | Todos | H7 / H1 · Búsqueda global | `CommandPalette` (`Ctrl+K`) solo descarga `page_size=40` órdenes al abrirse y filtra en memoria: cualquier OT anterior a las 40 más recientes no aparece jamás en la búsqueda. | `src/components/layout/CommandPalette.tsx:82` | **S2** |
| **F-16** | Admin / Operador | H7 · Accionabilidad | El `Dashboard` es pasivo: las tarjetas del `Ciclo Operativo` y sub-métricas de SLA no son clicables, y el botón *"Revisar en Órdenes"* no aplica `?sla=critical`. | `src/app/(protected)/dashboard/page.tsx:642-647, 710-738` | **S1** |
| **F-17** | Admin | H4 · Consistencia | Inconsistencia monetaria: el Dashboard en escritorio y `EditarOtModal` muestran `S/.`, pero el Dashboard en móvil y el catálogo de `/repuestos` muestran `$`. | `src/app/(protected)/dashboard/page.tsx:534, 869, 916`<br>`src/app/(protected)/repuestos/page.tsx:218, 282` | **S1** |
| **F-18** | Admin / Operador | H7 · Escalabilidad | Los directorios de `/repuestos`, `/clientes` y `/usuarios` carecen de barra de búsqueda, filtros rápidos (activo/rol) y paginación; además `/repuestos` no bloquea doble clic al guardar. | `src/app/(protected)/repuestos/page.tsx:172-245, 258`<br>`src/app/(protected)/clientes/page.tsx:115-201`<br>`src/app/(protected)/usuarios/page.tsx:230-307` | **S1** |
| **F-19** | Operador / Técnico | H4 / H7 · Consistencia UI | `Kit Vehicular` (`/inventario/transferir`) usa carcasa móvil forzada en escritorio, abre un `<Modal>` bloqueante por cada ítem transferido, mantiene emojis (`📦`, `⚠️`) y etiqueta `"Administración"` para el Operador. | `src/app/(protected)/inventario/transferir/page.tsx:149, 162, 167, 241` | **S1** |
| **F-20** | Técnico | H7 · Contexto en campo | En `StepTraslado` la ubicación es texto plano sin enlace directo a Google Maps / Waze, y en `StepCierre` el campo DNI no usa `inputMode="numeric"`. | `src/components/tecnico/StepTraslado.tsx:47-49`<br>`src/components/tecnico/StepCierre.tsx:175-181` | **S1** |
| **F-21** | Técnico | H1 / H7 · Control en bandeja | La bandeja `/tecnico` no tiene botón visible de actualización manual (*Actualizar*), buscador rápido ni ordenamiento explícito por urgencia / hora programada. | `src/app/(protected)/tecnico/page.tsx:79-140` | **S1** |
| **F-22** | Todos | H8 / Accesibilidad | Uso intensivo de micro-tipografía `text-[9px]` y `text-[10px]` (**183 ocurrencias** en 26 archivos), dificultando lectura bajo luz solar en móvil y monitores densos. | Transversal (`InformePdfModal`, `ordenes/[id]`, `dashboard`, `ordenes`, etc.) | **S1** |
| **F-23** | Operador | H2 / H4 · Higiene de copy | Textos que mencionan finanzas al Operador: *"con estado operacional y valor financiero"* en Dashboard y *"piezas, códigos y precios"* en menú móvil `BottomNav`. | `src/app/(protected)/dashboard/page.tsx:799`<br>`src/components/layout/BottomNav.tsx:108` | **S0** |
| **F-24** | Todos | H2 / H8 · Coherencia | `CommandPalette` anuncia *"Tabla, Kanban y Agenda de despacho"*, pero `KanbanBoard` / `KanbanCard` son componentes huérfanos no disponibles en `/ordenes`; además en móvil (`<640px`) no hay botón de búsqueda en `TopBar`. | `src/components/layout/CommandPalette.tsx:125`<br>`src/components/layout/TopBar.tsx:94` | **S0** |

---

## 3. Análisis Profundo y Mejoras por Rol

---

### 3.1. Rol Operador (Coordinador / Despachador)

**Objetivo del rol:** Recibir demanda, planificar y asignar al técnico idóneo, desbloquear incidencias de campo (repuestos, instrucciones) y auditar la calidad de cierre sin exposición financiera.

#### Flujo actual vs. flujo optimizado (rapidez y naturalidad)

| Tarea Frecuente | Hoy (Pasos / Fricción) | Propuesta Optimizada | Ahorro / Mejora |
| :--- | :--- | :--- | :--- |
| **Entrar a despachar el día** | Inicia en `/dashboard` (KPIs) → clic en `Órdenes` → clic en `Agenda Despacho` (3 vistas). | Aterriza directo en `/ordenes` con `Agenda Despacho` activa por defecto. | **De 3 pantallas a 0 clics.** |
| **Detectar OTs sin asignar o bloqueadas** | Combinar selectores `Estado` / `SLA` manualmente uno por uno; no existe filtro *"Sin asignar"*. | Franja superior de **Colas de Atención** con contadores en vivo (`Sin asignar`, `SLA crítico/riesgo`, `Esperando repuesto`, `Precierre`). | **1 clic** con visibilidad permanente. |
| **Asignar técnico con criterio** | Abrir `Dashboard` para memorizar carga → volver a `Órdenes` → abrir `AsignarModal` (`Nombre + email`). | `AsignarModal` muestra en cada opción: `OTs hoy`, `total abiertas` y `estado actual` (ordenados de menor a mayor carga). | Elimina cambios de pantalla y asignaciones a sobrecargados. |
| **Reprogramar fecha y técnico** | Clic en `Editar` → cambiar selector técnico → cambiar fecha → `Guardar`. | **Drag & Drop** directo de la tarjeta sobre la celda `(Técnico × Día)` en `Agenda Despacho`. | **1 gesto** en lugar de abrir formulario completo. |
| **Validar una OT en Precierre** | Hacer scroll por toda la página `/ordenes/[id]` revisando seguridad, ítems, fotos y firma. | Tarjeta superior **Validación de Cierre** con semáforo de completitud y botones `Cerrar OT` / `Solicitar corrección`. | Revisión de auditoría en **< 5 segundos**. |

#### Mejoras concretas recomendadas para el Operador
1. **Aterrizaje y jerarquía de navegación (`F-03`):**
   * Redirigir al rol `operador` tras login (y desde `/`) a `/ordenes?vista=agenda`.
   * Invertir el orden en `Sidebar` y `BottomNav` para el Operador: **1.º Órdenes de Trabajo**, **2.º Dashboard** (renombrado o subtitulado como *Métricas Operativas*).
2. **Blindaje total de confidencialidad financiera (`F-01`, `F-23`):**
   * Ocultar `Tarifa Mensual` y `Condiciones de Pago` en `/clientes/[id]` cuando `user.rol === 'operador'`.
   * Ajustar los textos de `/dashboard` y `BottomNav` para no mencionar *"valor financiero"* ni *"precios"* al Operador.
3. **Franja de Colas de Atención + Filtro por Técnico (`F-04`):**
   * Incorporar encima de la barra de búsqueda en `/ordenes` 4 píldoras accionables con contador en tiempo real: **Sin asignar**, **SLA vencido / en riesgo**, **Esperando repuesto** y **En precierre**.
   * Agregar el selector `Técnico` (con opción `Sin asignar` en primer lugar) sincronizado con URL query params (`?cola=sin_asignar`, `?sla=critical`, `?tecnico=unassigned`).
4. **Despacho inteligente y Agenda interactiva (`F-05`, `F-06`, `F-08`):**
   * Enriquecer `AsignarModal` con indicadores de carga por técnico (`X hoy · Y activas · En sitio / Libre`).
   * Habilitar **Drag & Drop** en `DespachoAgendaView` (reutilizando `@dnd-kit`, ya instalado o patrón nativo presente en el proyecto), agregar indicador visual de capacidad diaria por técnico (ej. `> 4 OTs/día` en ámbar) y botón rápido `Notas` en cada tarjeta.
   * Permitir definir **hora programada** opcional (o bloque horario Mañana / Tarde / Hora exacta) al crear y editar una OT.
5. **Vinculación real con Equipos del Cliente (`F-07`):**
   * Al seleccionar `Cliente` en Crear/Editar OT, cargar un selector buscable con los **Equipos registrados de ese cliente** (con opción *"Otro / No inventariado"*). Si elige un equipo, autocompletar ubicación y sugerir plantillas compatibles.
6. **Comunicación segura con campo y Validación de Cierre (`F-09`, `F-10`):**
   * Cambiar el valor inicial de `notaInterna` en `/ordenes/[id]` a `false` (compartida con el técnico por defecto) con selector segmentado claro: `Compartida con Técnico` vs. `Solo Interna (Coordinación)`.
   * Añadir en `/ordenes/[id]` (cuando el estado sea `PRECIERRE` o `COMPLETADA`) un resumen compacto: `Seguridad (OK/Alertas)` · `Checklist (X/Y OK, Z observados)` · `Evidencia fotográfica` · `Firma cliente`, con botón directo de cierre definitivo o reapertura con nota.

---

### 3.2. Rol Técnico de Campo

**Objetivo del rol:** Consultar su hoja de ruta en el móvil, trasladarse al sitio, ejecutar el protocolo de seguridad y el checklist técnico con una sola mano (a menudo con luz solar intensa o conectividad intermitente), registrar repuestos y capturar la firma del cliente en el menor tiempo posible.

#### Mejoras concretas de UX móvil, rapidez y ergonomía
1. **Despejar el Paso 5 (Cierre y Firma) eliminando la triple barra inferior (`F-11`):**
   * En `/tecnico/ordenes/[id]`, ocultar el `BottomNav` global mientras el técnico está dentro de la ejecución activa de una OT (tiene el botón `Volver` en el flujo), e integrar la acción principal de cada paso en **una única barra inferior fija** con `safe-area-inset-bottom`, evitando solapar el canvas de firma.
2. **Transición fluida en Paso 1 (`F-12`):**
   * Al pulsar *"Confirmar Llegada al Sitio"* y recibir confirmación del servidor, avanzar automáticamente al **Paso 2 (Protocolo de Seguridad)** mostrando un toast breve (`"Llegada registrada"`), ahorrando un toque innecesario.
3. **Protección en *"Marcar todos OK"* del Checklist (`F-13`):**
   * Hacer que *"Marcar todos OK"* complete **únicamente los ítems aún sin responder** (respetando los que el técnico ya marcó como *"Observado / Pendiente"*), o mostrar opción `"Deshacer"` en el toast durante 5 segundos.
4. **Controles táctiles de 44 px e ingreso directo de cantidades en Repuestos (`F-14`):**
   * Ampliar los botones `−` y `+` de `36×36 px` (`w-9 h-9`) a `44×44 px` (`w-11 h-11`) y convertir el número central en un `<input type="number" inputMode="decimal">` editable para ingresar `15` o `2.5` directamente sin pulsar `+` repetidamente. Añadir buscador rápido cuando haya más de 6 materiales en lista.
5. **Atajos de mundo real en terreno (`F-20`, `F-21`):**
   * Convertir la dirección/ubicación en `StepTraslado` en un botón/enlace directo **"Cómo llegar (Mapa)"** (`https://www.google.com/maps/search/?api=1&query=...`), igual que ya funciona `tel:` para el teléfono.
   * Añadir `inputMode="numeric"` al campo DNI/Documento en `StepCierre`.
   * En la bandeja `/tecnico`, ordenar por defecto las órdenes activas por **urgencia operativa** (`En curso` primero → `SLA crítico/próximo` → `Hora programada`), y agregar un botón de refresco manual en el encabezado junto con la hora de última sincronización.
6. **Reparación de Breadcrumbs (`F-02`):**
   * En `TopBar`, mapear `/tecnico/ordenes/[id]` a `Mis Órdenes > OT-XXXXX` (sin eslabón intermedio roto `/tecnico/ordenes`).

---

### 3.3. Rol Administrador de Empresa (y Superadmin)

**Objetivo del rol:** Controlar la salud operativa y financiera del negocio, configurar contratos y políticas SLA, administrar catálogos maestros (clientes, equipos, plantillas, repuestos con precios) y gestionar cuentas/permisos.

#### Mejoras concretas de gestión, analítica y escalabilidad
1. **Dashboard Ejecutivo 100% interactivo (Drill-Down) (`F-16`):**
   * Convertir cada tarjeta del **Ciclo Operativo (MECE)**, las píldoras de `vencidas activas` / `en riesgo` y el botón rojo *"Revisar en Órdenes"* en enlaces directos a `/ordenes` con los filtros correspondientes ya aplicados (`?estado=...`, `?sla=critical`).
   * Hacer clicable cada barra/nombre de técnico en `WorkloadChart` y en el ranking para abrir `/ordenes?tecnico=<id>`.
2. **Unificación de moneda en toda la plataforma (`F-17`):**
   * Centralizar un formateador `formatCurrency(monto, monedaEmpresa)` en `src/lib/` para eliminar la mezcla actual entre `S/.` (Dashboard escritorio / Editar OT) y `$` (Dashboard móvil / Catálogo de Repuestos).
3. **Buscador, filtros y prevención de doble envío en Catálogos y Usuarios (`F-18`):**
   * Incorporar una barra estándar de búsqueda instantánea (por código, nombre, RUC o correo) y filtro de estado (`Activos` / `Inactivos` / `Rol`) en `/repuestos`, `/clientes` y `/usuarios`.
   * En `/repuestos`, pasar `isLoading={saving}` y `disabled={saving}` al botón primario del modal para impedir registros duplicados por doble clic, separando el estado `saving` del `loading` de la tabla completa.
4. **Rediseño de `Kit Vehicular` acorde al sistema de diseño (`F-19`):**
   * Adaptar `/inventario/transferir` en escritorio a layout de dos columnas (izquierda: formulario de carga rápida con buscador de material + opción de cargar varios ítems seguidos; derecha: tabla de stock actual del técnico con alertas de `cantidad < cantidad_minima`).
   * Reemplazar el `<Modal>` de éxito por un `toast.success` para permitir cargas consecutivas rápidas sin clics de cierre, eliminar emojis residuales y mostrar la etiqueta de rol real (`Coordinación` vs. `Administración`).
5. **Corrección de redirección raíz para Superadmin (`F-03`):**
   * Alinear `src/app/page.tsx` con `src/app/login/page.tsx` para que `superadmin` vaya siempre a `/empresas`.

---

## 4. Mejoras Transversales de Sistema de Diseño (UI, Accesibilidad y Velocidad)

1. **Búsqueda Global (`Ctrl+K`) con consulta al servidor y acceso móvil (`F-15`, `F-24`):**
   * En `CommandPalette`, cuando el usuario escriba 2+ caracteres, consultar al endpoint con filtro de búsqueda (`debounce` 250 ms) en lugar de limitar a las últimas 40 órdenes cargadas en memoria.
   * Habilitar un botón de lupa visible también en pantallas `< 640 px` en `TopBar` y actualizar el subtítulo eliminando la referencia a `"Kanban"` (o retirar `KanbanBoard.tsx` / `KanbanCard.tsx` si no se utilizarán).
2. **Breadcrumbs semánticos y sin rutas huérfanas (`F-02`):**
   * Marcar segmentos contenedores sin página propia (`/inventario`, `/tecnico/ordenes`) como no clicables o redirigirlos a su índice válido, y permitir que las vistas de detalle inyecten el identificador legible (`OT-00042`, nombre del cliente o empresa) en lugar de `Detalle #42`.
3. **Escala tipográfica legible (`F-22`):**
   * Establecer `11px` (`text-[11px]`) como tamaño mínimo para etiquetas secundarias/badges y `12px–14px` (`text-xs` / `text-sm`) para datos operativos, reduciendo gradualmente las 183 instancias de `text-[9px]` y `text-[10px]`.
4. **Selectores buscables (`Combobox`) reutilizables:**
   * Crear un componente ligero `SearchableSelect` en `src/components/ui/` para selección de Clientes, Equipos, Técnicos y Materiales cuando las listas superen los 10 registros.

---

## 5. Hoja de Ruta Sugerida de Implementación

### Fase 1 — Correcciones Críticas y Quick Wins (Impacto inmediato, bajo esfuerzo)
* **[F-01 / F-23]** Ocultar `Tarifa Mensual` y `Condiciones de Pago` al Operador en `/clientes/[id]` y limpiar textos financieros en `Dashboard` y `BottomNav`.
* **[F-02]** Corregir enlaces rotos `404` en `TopBar` breadcrumbs (`/tecnico/ordenes`, `/inventario`).
* **[F-03]** Redirigir al Operador directo a `/ordenes` (vista `Agenda Despacho`) y al Superadmin a `/empresas` en `/` y `/login`, reordenando `Sidebar` y `BottomNav`.
* **[F-09]** Estandarizar notas en `/ordenes/[id]` como **compartidas con campo por defecto** (`es_interna = false`).
* **[F-13 / F-17 / F-20]** Proteger *"Marcar todos OK"* para no pisar ítems observados, unificar símbolo de moneda, añadir enlace a Google Maps en `StepTraslado` e `inputMode="numeric"` en DNI.

### Fase 2 — Velocidad de Despacho y Flujo Natural en Campo (Impacto alto en productividad diaria)
* **[F-04]** Franja de **Colas de Atención** en vivo + filtro por Técnico / Sin asignar en `/ordenes` + drill-down clicable desde `/dashboard` (`[F-16]`).
* **[F-05 / F-06]** Carga activa de cada técnico en `AsignarModal` + **Drag & Drop**, alerta de sobrecarga diaria y acceso rápido a `Notas` en `DespachoAgendaView`.
* **[F-10]** Bloque compacto de **Validación de Cierre** en `/ordenes/[id]`.
* **[F-11 / F-12 / F-14]** Unificación de barra inferior en Paso 5 (sin solapar firma), auto-avance al confirmar llegada en Paso 1 y controles de `44 px` + edición numérica directa en `StepRepuestos`.

### Fase 3 — Cohesión de Dominio y Escalabilidad de Catálogos
* **[F-07 / F-08]** Selector de **Equipo del Cliente** y **Hora Programada** en creación/edición de OT.
* **[F-15 / F-18 / F-19 / F-22]** Búsqueda dinámica en `CommandPalette`, buscadores/filtros en `/repuestos`, `/clientes` y `/usuarios`, rediseño de escritorio para `Kit Vehicular` y ajuste de escala tipográfica mínima.
