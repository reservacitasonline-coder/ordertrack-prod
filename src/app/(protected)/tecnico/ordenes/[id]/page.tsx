'use client';

import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { urlDeArchivo } from '@/lib/files';
import { useAuth } from '@/app/(protected)/layout';
import { useToast } from '@/components/ui/ToastProvider';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StepTraslado } from '@/components/tecnico/StepTraslado';
import { StepSeguridad } from '@/components/tecnico/StepSeguridad';
import { StepChecklist } from '@/components/tecnico/StepChecklist';
import { StepRepuestos } from '@/components/tecnico/StepRepuestos';
import { StepCierre } from '@/components/tecnico/StepCierre';
import { VistaOtCerrada } from '@/components/tecnico/VistaOtCerrada';
import { DrawerRepuestoFaltante } from '@/components/tecnico/DrawerRepuestoFaltante';
import { DrawerNotasCampo } from '@/components/tecnico/DrawerNotasCampo';
import {
  STEP_LABELS,
  mensajeDeError,
  soloIdsDeMaterial,
  type FieldOT,
  type ProgressState,
  type SafetyItemField,
  type ChecklistItemField,
  type RepuestoDisponible,
  type CatalogoRepuesto,
  type RepuestoFaltanteLocal,
} from '@/components/tecnico/types';
import { OrdenTrabajo, OTNota } from '@/types';

export default function TecnicoOrdenDetallePage() {
  const params = useParams();
  const router = useRouter();
  const id = Number(params?.id);
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [ot, setOt] = useState<FieldOT | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saved' | 'synced'>('idle');

  // Step 1: Traslado & Llegada
  const [aceptada, setAceptada] = useState<boolean>(false);
  const [aceptadaInfo, setAceptadaInfo] = useState<{ fecha: string; hora: string; gps: string } | null>(null);
  const [step1Submitting, setStep1Submitting] = useState(false);

  // Step 2: Seguridad
  const [safetyItems, setSafetyItems] = useState<SafetyItemField[]>([]);
  const [seguridadRespuestas, setSeguridadRespuestas] = useState<Record<number, 'si' | 'no' | 'na'>>({});
  const [seguridadJustificaciones, setSeguridadJustificaciones] = useState<Record<number, string>>({});
  const [cargaSeguridadFallida, setCargaSeguridadFallida] = useState('');

  // Step 3: Checklist
  const [checklistItems, setChecklistItems] = useState<ChecklistItemField[]>([]);
  const [checklistRespuestas, setChecklistRespuestas] = useState<Record<number, 'correcto' | 'pendiente'>>({});
  const [checklistNotas, setChecklistNotas] = useState<Record<number, string>>({});
  const [checklistFotosAntes, setChecklistFotosAntes] = useState<Record<number, string>>({});
  const [checklistFotosDespues, setChecklistFotosDespues] = useState<Record<number, string>>({});
  const [cargaChecklistFallida, setCargaChecklistFallida] = useState('');
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // Step 4: Repuestos
  const [repuestosDisponibles, setRepuestosDisponibles] = useState<RepuestoDisponible[]>([]);
  const [origenRepuestos, setOrigenRepuestos] = useState<'kit' | 'catalogo' | 'vacio'>('vacio');
  const [catalogoRepuestos, setCatalogoRepuestos] = useState<CatalogoRepuesto[]>([]);
  const [repuestosCantidades, setRepuestosCantidades] = useState<Record<string, number>>({});
  const [noRepuestosUsed, setNoRepuestosUsed] = useState<boolean>(false);
  const [faltantesLocales, setFaltantesLocales] = useState<RepuestoFaltanteLocal[]>([]);
  const [enviandoFaltantes, setEnviandoFaltantes] = useState(false);
  const [showRepuestoModal, setShowRepuestoModal] = useState(false);

  // Step 5: Firma & Encuesta
  const [firmaSaved, setFirmaSaved] = useState<boolean>(false);
  const [firmaDataUrl, setFirmaDataUrl] = useState<string | null>(null);
  const [firmaNombreCliente, setFirmaNombreCliente] = useState<string>('');
  const [firmaDocumentoCliente, setFirmaDocumentoCliente] = useState<string>('');
  const [firmaFotoEvidencia, setFirmaFotoEvidencia] = useState<string>('');
  const [encuestaPuntuacion, setEncuestaPuntuacion] = useState<number>(0);
  const [encuestaComentario, setEncuestaComentario] = useState<string>('');
  const [submittingCierre, setSubmittingCierre] = useState(false);

  // Notas & Post-cierre
  const [notas, setNotas] = useState<OTNota[]>([]);
  const [showNotasModal, setShowNotasModal] = useState(false);
  const [savingNota, setSavingNota] = useState(false);
  const [horasLimite, setHorasLimite] = useState<number>(24);
  const [reabriendo, setReabriendo] = useState(false);

  // UI Errors
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState('');
  const [savingStep, setSavingStep] = useState(false);

  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Online / Offline detector for field resilience
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load company post-close edit window
  useEffect(() => {
    if (!user?.empresa_id) return;
    apiFetch<{ horas_edicion_post_cierre?: number }>(`/empresas/${user.empresa_id}/config`)
      .then((cfg) => {
        if (cfg && typeof cfg.horas_edicion_post_cierre === 'number') {
          setHorasLimite(cfg.horas_edicion_post_cierre);
        }
      })
      .catch(() => {});
  }, [user?.empresa_id]);

  // Apply progress snapshot cleanly (respecting explicit null clears)
  const applyProgress = useCallback((parsed: Partial<ProgressState>) => {
    if (typeof parsed.currentStep === 'number' && parsed.currentStep >= 1 && parsed.currentStep <= 5) {
      setCurrentStep(parsed.currentStep);
    }
    if (typeof parsed.aceptada === 'boolean') setAceptada(parsed.aceptada);
    if (parsed.aceptadaFecha || parsed.aceptadaHora) {
      setAceptadaInfo({
        fecha: parsed.aceptadaFecha || '',
        hora: parsed.aceptadaHora || '',
        gps: parsed.aceptadaGps || 'Sin GPS',
      });
    }
    if (parsed.seguridadRespuestas) setSeguridadRespuestas(parsed.seguridadRespuestas);
    if (parsed.seguridadJustificaciones) setSeguridadJustificaciones(parsed.seguridadJustificaciones);
    if (parsed.checklistRespuestas) setChecklistRespuestas(parsed.checklistRespuestas);
    if (parsed.checklistNotas) setChecklistNotas(parsed.checklistNotas);
    if (parsed.checklistFotosAntes) setChecklistFotosAntes(parsed.checklistFotosAntes);
    if (parsed.checklistFotosDespues) setChecklistFotosDespues(parsed.checklistFotosDespues);
    if (parsed.repuestosCantidades) setRepuestosCantidades(soloIdsDeMaterial(parsed.repuestosCantidades));
    if (typeof parsed.noRepuestosUsed === 'boolean') setNoRepuestosUsed(parsed.noRepuestosUsed);
    if (typeof parsed.firmaSaved === 'boolean') setFirmaSaved(parsed.firmaSaved);
    if ('firmaDataUrl' in parsed) setFirmaDataUrl(parsed.firmaDataUrl ?? null);
    if (typeof parsed.firmaNombreCliente === 'string') setFirmaNombreCliente(parsed.firmaNombreCliente);
    if (typeof parsed.firmaDocumentoCliente === 'string') setFirmaDocumentoCliente(parsed.firmaDocumentoCliente);
    if (typeof parsed.firmaFotoEvidencia === 'string') setFirmaFotoEvidencia(parsed.firmaFotoEvidencia);
    if (typeof parsed.encuestaPuntuacion === 'number') setEncuestaPuntuacion(parsed.encuestaPuntuacion);
    if (typeof parsed.encuestaComentario === 'string') setEncuestaComentario(parsed.encuestaComentario);
  }, []);

  // Save draft to localStorage + debounced sync to backend
  const saveProgress = useCallback(
    (updatedFields: Partial<ProgressState>, immediateSync = false) => {
      if (!id) return;
      const progressKey = `ot_progress_${id}`;
      let current: Partial<ProgressState> = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(progressKey);
          if (raw) current = JSON.parse(raw);
        } catch {}
      }

      const nextState: ProgressState = {
        currentStep: updatedFields.currentStep ?? current.currentStep ?? currentStep,
        aceptada: updatedFields.aceptada ?? current.aceptada ?? aceptada,
        aceptadaFecha: updatedFields.aceptadaFecha ?? current.aceptadaFecha ?? aceptadaInfo?.fecha,
        aceptadaHora: updatedFields.aceptadaHora ?? current.aceptadaHora ?? aceptadaInfo?.hora,
        aceptadaGps: updatedFields.aceptadaGps ?? current.aceptadaGps ?? aceptadaInfo?.gps,
        seguridadRespuestas: updatedFields.seguridadRespuestas ?? current.seguridadRespuestas ?? seguridadRespuestas,
        seguridadJustificaciones:
          updatedFields.seguridadJustificaciones ?? current.seguridadJustificaciones ?? seguridadJustificaciones,
        checklistRespuestas: updatedFields.checklistRespuestas ?? current.checklistRespuestas ?? checklistRespuestas,
        checklistNotas: updatedFields.checklistNotas ?? current.checklistNotas ?? checklistNotas,
        checklistFotosAntes: updatedFields.checklistFotosAntes ?? current.checklistFotosAntes ?? checklistFotosAntes,
        checklistFotosDespues:
          updatedFields.checklistFotosDespues ?? current.checklistFotosDespues ?? checklistFotosDespues,
        repuestosCantidades: updatedFields.repuestosCantidades ?? current.repuestosCantidades ?? repuestosCantidades,
        noRepuestosUsed: updatedFields.noRepuestosUsed ?? current.noRepuestosUsed ?? noRepuestosUsed,
        firmaSaved: updatedFields.firmaSaved ?? current.firmaSaved ?? firmaSaved,
        // Fix: allow explicit null clearing of signature instead of ?? preserving stale value
        firmaDataUrl:
          'firmaDataUrl' in updatedFields ? updatedFields.firmaDataUrl : (current.firmaDataUrl ?? firmaDataUrl),
        firmaNombreCliente: updatedFields.firmaNombreCliente ?? current.firmaNombreCliente ?? firmaNombreCliente,
        firmaDocumentoCliente:
          updatedFields.firmaDocumentoCliente ?? current.firmaDocumentoCliente ?? firmaDocumentoCliente,
        firmaFotoEvidencia: updatedFields.firmaFotoEvidencia ?? current.firmaFotoEvidencia ?? firmaFotoEvidencia,
        encuestaPuntuacion: updatedFields.encuestaPuntuacion ?? current.encuestaPuntuacion ?? encuestaPuntuacion,
        encuestaComentario: updatedFields.encuestaComentario ?? current.encuestaComentario ?? encuestaComentario,
        savedAt: new Date().toISOString(),
      };

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(progressKey, JSON.stringify(nextState));
          setDraftStatus('saved');
        } catch {}
      }

      const sendToServer = () => {
        apiFetch(`/tecnico/ordenes/${id}/progreso`, {
          method: 'POST',
          body: JSON.stringify({ progreso: nextState }),
        })
          .then(() => setDraftStatus('synced'))
          .catch(() => {});
      };

      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      if (immediateSync) {
        sendToServer();
      } else {
        syncTimeoutRef.current = setTimeout(sendToServer, 700);
      }
    },
    [
      id,
      currentStep,
      aceptada,
      aceptadaInfo,
      seguridadRespuestas,
      seguridadJustificaciones,
      checklistRespuestas,
      checklistNotas,
      checklistFotosAntes,
      checklistFotosDespues,
      repuestosCantidades,
      noRepuestosUsed,
      firmaSaved,
      firmaDataUrl,
      firmaNombreCliente,
      firmaDocumentoCliente,
      firmaFotoEvidencia,
      encuestaPuntuacion,
      encuestaComentario,
    ]
  );

  // Coordinated initial load (no race condition between OT, progress, safety, checklist, kit)
  const loadOrderBundle = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    setCargaSeguridadFallida('');
    setCargaChecklistFallida('');

    try {
      const apiOt = await apiFetch<OrdenTrabajo>(`/ordenes/${id}`);
      const mapped: FieldOT = {
        id: apiOt.id,
        codigo_interno: apiOt.codigo_interno,
        equipo: apiOt.titulo || 'Servicio Técnico',
        tipo_mantenimiento:
          apiOt.plantillas && apiOt.plantillas.length > 0
            ? apiOt.plantillas.map((p) => p.titulo).join(', ')
            : apiOt.plantilla?.titulo || 'Mantenimiento General',
        ubicacion: apiOt.cliente?.direccion || apiOt.cliente?.nombre || 'Sede de Cliente',
        prioridad: apiOt.prioridad || 'media',
        estado: apiOt.estado,
        fecha_recepcion: apiOt.fecha_recepcion,
        fecha_programada: apiOt.fecha_programada || undefined,
        fecha_salida: apiOt.fecha_salida || undefined,
        fecha_llegada: apiOt.fecha_llegada || undefined,
        fecha_cierre: apiOt.fecha_cierre || undefined,
        created_at: apiOt.created_at,
        updated_at: apiOt.updated_at,
        firma_cliente: apiOt.firma_cliente || undefined,
        firma_nombre_cliente: apiOt.firma_nombre_cliente || undefined,
        firma_documento_cliente: apiOt.firma_documento_cliente || undefined,
        firma_foto_evidencia: apiOt.firma_foto_evidencia || undefined,
        cliente: apiOt.cliente,
      };
      setOt(mapped);

      if (apiOt.firma_nombre_cliente) setFirmaNombreCliente(apiOt.firma_nombre_cliente);
      if (apiOt.firma_documento_cliente) setFirmaDocumentoCliente(apiOt.firma_documento_cliente);
      if (apiOt.firma_foto_evidencia) setFirmaFotoEvidencia(apiOt.firma_foto_evidencia);

      if (apiOt.fecha_salida || apiOt.estado === 'EN_EJECUCION') {
        setAceptada(true);
        const dt = apiOt.fecha_salida ? new Date(apiOt.fecha_salida) : new Date();
        setAceptadaInfo({
          fecha: dt.toLocaleDateString('es-PE'),
          hora: dt.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
          gps:
            apiOt.latitud_salida !== null && apiOt.longitud_salida !== null
              ? `${apiOt.latitud_salida.toFixed(4)}, ${apiOt.longitud_salida.toFixed(4)}`
              : 'Sin GPS',
        });
      }

      // Parallel fetch of safety, templates, notes, saved server answers, and server progress
      const plantillaList =
        apiOt.plantillas && apiOt.plantillas.length > 0
          ? apiOt.plantillas
          : apiOt.plantilla
            ? [apiOt.plantilla]
            : [];

      const [segRes, notasRes, progRes, segAnsRes, chkAnsRes, repAnsRes, ...tplResults] = await Promise.all([
        apiFetch<SafetyItemField[]>(`/tecnico/ordenes/${id}/seguridad`).catch((e) => {
          setCargaSeguridadFallida(mensajeDeError(e, 'Error al cargar protocolo de seguridad.'));
          return [] as SafetyItemField[];
        }),
        apiFetch<OTNota[]>(`/ordenes/${id}/notas`).catch(() => [] as OTNota[]),
        apiFetch<{ progreso: ProgressState | null }>(`/tecnico/ordenes/${id}/progreso`).catch(() => ({
          progreso: null,
        })),
        apiFetch<{ seguridad_item_id: number; cumple: boolean | null; motivo_no_cumplimiento?: string | null }[]>(
          `/ordenes/${id}/seguridad-respuestas`
        ).catch(() => []),
        apiFetch<
          {
            plantilla_item_id: number;
            valor_booleano?: boolean | null;
            valor_texto?: string | null;
            foto_antes?: string | null;
            foto_despues?: string | null;
          }[]
        >(`/ordenes/${id}/checklist-respuestas`).catch(() => []),
        apiFetch<{ material_id: number; cantidad: number | string }[]>(`/ordenes/${id}/repuestos-usados`).catch(
          () => []
        ),
        ...plantillaList.map((p) =>
          apiFetch<{ id: number; titulo: string; items?: { id: number; pregunta: string; requerido: boolean }[] }>(
            `/plantillas/${p.id}`
          ).catch((e) => {
            setCargaChecklistFallida(mensajeDeError(e, 'Error al cargar plantilla técnica.'));
            return null;
          })
        ),
      ]);

      setSafetyItems(Array.isArray(segRes) ? segRes : []);
      setNotas(Array.isArray(notasRes) ? notasRes : []);

      // Build checklist items from templates
      const mergedChecklist: ChecklistItemField[] = [];
      const seenItemIds = new Set<number>();
      for (const tpl of tplResults) {
        if (!tpl || !Array.isArray(tpl.items)) continue;
        for (const it of tpl.items) {
          if (seenItemIds.has(it.id)) continue;
          seenItemIds.add(it.id);
          mergedChecklist.push({
            id: it.id,
            pregunta: it.pregunta,
            requerido: it.requerido !== false,
            plantilla_titulo: tpl.titulo,
          });
        }
      }
      setChecklistItems(mergedChecklist);

      // Hydrate persisted DB answers first
      if (segAnsRes.length > 0) {
        const sMap: Record<number, 'si' | 'no' | 'na'> = {};
        const jMap: Record<number, string> = {};
        for (const a of segAnsRes) {
          sMap[a.seguridad_item_id] = a.cumple === true ? 'si' : a.cumple === false ? 'no' : 'na';
          if (a.motivo_no_cumplimiento) jMap[a.seguridad_item_id] = a.motivo_no_cumplimiento;
        }
        setSeguridadRespuestas(sMap);
        setSeguridadJustificaciones(jMap);
      }

      if (chkAnsRes.length > 0) {
        const cMap: Record<number, 'correcto' | 'pendiente'> = {};
        const nMap: Record<number, string> = {};
        const faMap: Record<number, string> = {};
        const fdMap: Record<number, string> = {};
        for (const a of chkAnsRes) {
          cMap[a.plantilla_item_id] = a.valor_booleano ? 'correcto' : 'pendiente';
          if (a.valor_texto) nMap[a.plantilla_item_id] = a.valor_texto;
          if (a.foto_antes) faMap[a.plantilla_item_id] = a.foto_antes;
          if (a.foto_despues) fdMap[a.plantilla_item_id] = a.foto_despues;
        }
        setChecklistRespuestas(cMap);
        setChecklistNotas(nMap);
        setChecklistFotosAntes(faMap);
        setChecklistFotosDespues(fdMap);
      }

      if (repAnsRes.length > 0) {
        const rMap: Record<string, number> = {};
        for (const r of repAnsRes) {
          rMap[String(r.material_id)] = Number(r.cantidad) || 0;
        }
        setRepuestosCantidades(rMap);
      }

      // Apply local / server draft (newest wins by savedAt)
      let localDraft: ProgressState | null = null;
      if (typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem(`ot_progress_${id}`);
          if (cached) localDraft = JSON.parse(cached) as ProgressState;
        } catch {}
      }
      const serverDraft = progRes?.progreso ?? null;
      const chosenDraft =
        localDraft && serverDraft
          ? new Date(localDraft.savedAt || 0).getTime() >= new Date(serverDraft.savedAt || 0).getTime()
            ? localDraft
            : serverDraft
          : localDraft || serverDraft;

      if (chosenDraft) {
        applyProgress(chosenDraft);
      } else if (apiOt.fecha_llegada) {
        setCurrentStep(2);
      }
    } catch (err) {
      setLoadError(mensajeDeError(err, 'No se pudo cargar la orden de trabajo.'));
    } finally {
      setLoading(false);
    }
  }, [id, applyProgress]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setNowMs(Date.now());
      loadOrderBundle();
    });
  }, [loadOrderBundle]);

  // Load technician vehicle kit + enterprise spare catalog
  useEffect(() => {
    if (!user?.id) return;
    let active = true;

    Promise.all([
      apiFetch<
        { material_id: number; cantidad: number; material?: { id: number; nombre: string; unidad_medida: string } }[]
      >(`/inventario/tecnico/${user.id}`).catch(() => []),
      apiFetch<CatalogoRepuesto[]>('/repuestos').catch(() => []),
    ]).then(([kit, catalogo]) => {
      if (!active) return;
      setCatalogoRepuestos(Array.isArray(catalogo) ? catalogo : []);

      const kitConStock = (Array.isArray(kit) ? kit : [])
        .filter((k) => Number(k.cantidad) > 0 && k.material)
        .map((k) => ({
          material_id: k.material_id,
          nombre: k.material!.nombre,
          unidad: k.material!.unidad_medida || 'unidades',
          stock: Number(k.cantidad),
        }));

      if (kitConStock.length > 0) {
        setRepuestosDisponibles(kitConStock);
        setOrigenRepuestos('kit');
      } else if (Array.isArray(catalogo) && catalogo.length > 0) {
        setRepuestosDisponibles(
          catalogo.map((c) => ({
            material_id: c.id,
            nombre: c.nombre,
            unidad: c.unidad_medida || 'unidades',
            stock: null,
          }))
        );
        setOrigenRepuestos('catalogo');
      } else {
        setRepuestosDisponibles([]);
        setOrigenRepuestos('vacio');
      }
    });

    return () => {
      active = false;
    };
  }, [user?.id]);

  // Helpers: GPS & File Upload
  const getCoordinates = (): Promise<{ latitude: number | null; longitude: number | null }> =>
    new Promise((resolve) => {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          () => resolve({ latitude: null, longitude: null }),
          { timeout: 7000, enableHighAccuracy: true }
        );
      } else {
        resolve({ latitude: null, longitude: null });
      }
    });

  const handleUploadFile = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiFetch<{ ruta: string; url?: string }>(`/tecnico/ordenes/${id}/upload-foto`, {
      method: 'POST',
      body: formData,
    });
    return urlDeArchivo(res.ruta || res.url || '');
  };

  // Step 1 handlers
  const handleIniciarTraslado = async () => {
    setStep1Submitting(true);
    setErrorGuardado('');
    try {
      const coords = await getCoordinates();
      await apiFetch(`/tecnico/ordenes/${id}/salida`, {
        method: 'POST',
        body: JSON.stringify({ latitud_salida: coords.latitude, longitud_salida: coords.longitude }),
      });
      const now = new Date();
      const info = {
        fecha: now.toLocaleDateString('es-PE'),
        hora: now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
        gps:
          coords.latitude !== null && coords.longitude !== null
            ? `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`
            : 'Sin GPS',
      };
      setAceptada(true);
      setAceptadaInfo(info);
      setOt((prev) => (prev ? { ...prev, fecha_salida: now.toISOString(), estado: 'EN_EJECUCION' } : prev));
      saveProgress(
        { aceptada: true, aceptadaFecha: info.fecha, aceptadaHora: info.hora, aceptadaGps: info.gps },
        true
      );
      toast.success('Traslado registrado.');
    } catch (err) {
      setErrorGuardado(mensajeDeError(err, 'No se pudo registrar el inicio de traslado.'));
    } finally {
      setStep1Submitting(false);
    }
  };

  const handleConfirmarLlegada = async () => {
    setStep1Submitting(true);
    setErrorGuardado('');
    try {
      const coords = await getCoordinates();
      await apiFetch(`/tecnico/ordenes/${id}/llegada`, {
        method: 'POST',
        body: JSON.stringify({ latitud_llegada: coords.latitude, longitud_llegada: coords.longitude }),
      });
      const nowIso = new Date().toISOString();
      setOt((prev) => (prev ? { ...prev, fecha_llegada: nowIso, estado: 'EN_EJECUCION' } : prev));
      setCurrentStep(2);
      saveProgress({ currentStep: 2, aceptada: true }, true);
      toast.success('Llegada confirmada en sitio.');
    } catch (err) {
      setErrorGuardado(mensajeDeError(err, 'No se pudo confirmar la llegada.'));
    } finally {
      setStep1Submitting(false);
    }
  };

  // Validation checks
  const isStep1Valid = aceptada && Boolean(ot?.fecha_llegada);

  const isStep2Valid = useMemo(() => {
    if (cargaSeguridadFallida) return false;
    return safetyItems.every((item) => {
      const val = seguridadRespuestas[item.id];
      if (item.requerido && !val) return false;
      if (val === 'no' && !String(seguridadJustificaciones[item.id] ?? '').trim()) return false;
      return true;
    });
  }, [safetyItems, seguridadRespuestas, seguridadJustificaciones, cargaSeguridadFallida]);

  const isStep3Valid = useMemo(() => {
    if (cargaChecklistFallida) return false;
    return checklistItems.every((item) => !item.requerido || Boolean(checklistRespuestas[item.id]));
  }, [checklistItems, checklistRespuestas, cargaChecklistFallida]);

  const totalSparesQty = useMemo(
    () => Object.values(repuestosCantidades).reduce((acc, q) => acc + (Number(q) || 0), 0),
    [repuestosCantidades]
  );
  const isStep4Valid = noRepuestosUsed || totalSparesQty > 0 || repuestosDisponibles.length === 0;

  // Step navigation + server persistence
  const handleNext = async () => {
    setErrorGuardado('');

    if (currentStep === 1 && !isStep1Valid) {
      setShowValidationErrors(true);
      setErrorGuardado('Debe iniciar el traslado y confirmar llegada antes de continuar.');
      return;
    }

    if (currentStep === 2) {
      if (!isStep2Valid) {
        setShowValidationErrors(true);
        return;
      }
      setSavingStep(true);
      try {
        if (safetyItems.length > 0) {
          const respuestasPayload = safetyItems.map((item) => ({
            seguridad_item_id: item.id,
            cumple: seguridadRespuestas[item.id] === 'si' ? true : seguridadRespuestas[item.id] === 'no' ? false : null,
            justificacion: seguridadJustificaciones[item.id] || null,
          }));
          await apiFetch(`/tecnico/ordenes/${id}/seguridad`, {
            method: 'POST',
            body: JSON.stringify({ respuestas: respuestasPayload }),
          });
        }
      } catch (e) {
        setErrorGuardado(`No se pudo guardar seguridad: ${mensajeDeError(e, 'intente de nuevo.')}`);
        setSavingStep(false);
        return;
      } finally {
        setSavingStep(false);
      }
    }

    if (currentStep === 3) {
      if (!isStep3Valid) {
        setShowValidationErrors(true);
        return;
      }
      setSavingStep(true);
      try {
        if (checklistItems.length > 0) {
          const respuestasPayload = checklistItems.map((item) => ({
            plantilla_item_id: item.id,
            valor_booleano: checklistRespuestas[item.id] === 'correcto',
            valor_texto: checklistNotas[item.id] || null,
            foto_antes: checklistFotosAntes[item.id] || null,
            foto_despues: checklistFotosDespues[item.id] || null,
          }));
          await apiFetch(`/tecnico/ordenes/${id}/checklist`, {
            method: 'POST',
            body: JSON.stringify({ respuestas: respuestasPayload }),
          });
        }
      } catch (e) {
        setErrorGuardado(`No se pudo guardar el checklist: ${mensajeDeError(e, 'intente de nuevo.')}`);
        setSavingStep(false);
        return;
      } finally {
        setSavingStep(false);
      }
    }

    if (currentStep === 4) {
      if (!isStep4Valid) {
        setShowValidationErrors(true);
        return;
      }
      setSavingStep(true);
      try {
        // Fix: send [] when "No utilicé repuestos" is toggled so previous stock deductions are properly reverted
        const repuestosPayload = noRepuestosUsed
          ? []
          : Object.keys(soloIdsDeMaterial(repuestosCantidades)).map((key) => ({
              material_id: Number(key),
              cantidad: repuestosCantidades[key],
              foto_antes: null,
              foto_despues: null,
            }));
        await apiFetch(`/tecnico/ordenes/${id}/repuestos`, {
          method: 'POST',
          body: JSON.stringify(repuestosPayload),
        });
      } catch (e) {
        setErrorGuardado(`No se pudieron guardar los repuestos: ${mensajeDeError(e, 'intente de nuevo.')}`);
        setSavingStep(false);
        return;
      } finally {
        setSavingStep(false);
      }
    }

    if (currentStep < 5) {
      const next = currentStep + 1;
      setCurrentStep(next);
      setShowValidationErrors(false);
      saveProgress({ currentStep: next }, true);
    }
  };

  const handlePrev = () => {
    setShowValidationErrors(false);
    setErrorGuardado('');
    if (currentStep > 1) {
      const prev = currentStep - 1;
      setCurrentStep(prev);
      saveProgress({ currentStep: prev }, true);
    } else {
      router.push('/tecnico');
    }
  };

  // Send missing parts request & pause OT
  const handleEnviarFaltantes = async () => {
    if (faltantesLocales.length === 0) return;
    setEnviandoFaltantes(true);
    setErrorGuardado('');
    try {
      for (const f of faltantesLocales) {
        await apiFetch(`/tecnico/ordenes/${id}/solicitar-repuesto`, {
          method: 'POST',
          body: JSON.stringify({
            material_id: f.material_id,
            nombre_otro: f.material_id ? null : f.nombre,
            cantidad: f.cantidad,
          }),
        });
      }
      setFaltantesLocales([]);
      setOt((prev) => (prev ? { ...prev, estado: 'ESPERANDO_REPUESTO' } : prev));
      toast.success('Solicitud de repuesto enviada a coordinación.');
    } catch (err) {
      setErrorGuardado(mensajeDeError(err, 'No se pudo enviar la solicitud de repuestos.'));
    } finally {
      setEnviandoFaltantes(false);
    }
  };

  // Finalize OT (+ optional satisfaction survey)
  const handleFinalizar = async () => {
    if (!firmaDataUrl || !firmaNombreCliente.trim() || !firmaDocumentoCliente.trim()) {
      setErrorGuardado('Complete nombre, documento y firma del cliente antes de finalizar.');
      return;
    }
    setSubmittingCierre(true);
    setErrorGuardado('');
    try {
      await apiFetch(`/tecnico/ordenes/${id}/cerrar`, {
        method: 'POST',
        body: JSON.stringify({
          firma_base64: firmaDataUrl,
          comentario: 'Orden de trabajo finalizada en terreno con firma de conformidad.',
          firma_nombre_cliente: firmaNombreCliente.trim(),
          firma_documento_cliente: firmaDocumentoCliente.trim(),
          firma_foto_evidencia: firmaFotoEvidencia || null,
        }),
      });

      if (encuestaPuntuacion >= 1 && encuestaPuntuacion <= 5) {
        await apiFetch(`/tecnico/ordenes/${id}/encuesta`, {
          method: 'POST',
          body: JSON.stringify({
            puntuacion: encuestaPuntuacion,
            comentario: encuestaComentario.trim() || null,
          }),
        }).catch(() => {});
      }

      if (typeof window !== 'undefined') {
        localStorage.removeItem(`ot_progress_${id}`);
      }
      toast.success('Orden de trabajo finalizada correctamente.');
      router.push('/tecnico');
    } catch (err) {
      setErrorGuardado(mensajeDeError(err, 'No se pudo finalizar la orden.'));
    } finally {
      setSubmittingCierre(false);
    }
  };

  const handlePrecierre = async () => {
    setSubmittingCierre(true);
    setErrorGuardado('');
    try {
      await apiFetch(`/ordenes/${id}/transicion`, {
        method: 'POST',
        body: JSON.stringify({
          estado_nuevo: 'PRECIERRE',
          comentario: 'Orden guardada en precierre desde campo.',
        }),
      });
      toast.success('Orden guardada en estado Precierre.');
      router.push('/tecnico');
    } catch (err) {
      setErrorGuardado(mensajeDeError(err, 'No se pudo pasar a precierre.'));
    } finally {
      setSubmittingCierre(false);
    }
  };

  const handleReabrirParaEditar = async () => {
    const ok = await confirm({
      title: 'Reabrir orden para edición',
      description: 'La orden volverá a estado En Ejecución para que pueda actualizar checklist, repuestos o evidencias y volver a cerrarla.',
      confirmLabel: 'Reabrir orden',
    });
    if (!ok) return;
    setReabriendo(true);
    try {
      await apiFetch(`/ordenes/${id}/transicion`, {
        method: 'POST',
        body: JSON.stringify({
          estado_nuevo: 'EN_EJECUCION',
          comentario: 'Reapertura dentro de la ventana de edición post-cierre.',
        }),
      });
      setOt((prev) => (prev ? { ...prev, estado: 'EN_EJECUCION', fecha_cierre: undefined } : prev));
      setCurrentStep(3);
      toast.success('Orden reabierta para edición.');
    } catch (err) {
      toast.error(mensajeDeError(err, 'No se pudo reabrir la orden.'));
    } finally {
      setReabriendo(false);
    }
  };

  const handleSaveNota = async (contenido: string) => {
    setSavingNota(true);
    try {
      const created = await apiFetch<OTNota>(`/ordenes/${id}/notas`, {
        method: 'POST',
        body: JSON.stringify({ contenido, es_interna: false }),
      });
      setNotas((prev) => [created, ...prev]);
      toast.success('Nota guardada en bitácora.');
    } catch (err) {
      toast.error(mensajeDeError(err, 'No se pudo guardar la nota.'));
    } finally {
      setSavingNota(false);
    }
  };

  // Post-close edit window calculation
  const postCloseWindow = useMemo(() => {
    if (!ot || !['COMPLETADA', 'CERRADA'].includes(ot.estado)) {
      return { isEditable: false, texto: '' };
    }
    const fechaRef = ot.fecha_cierre || ot.updated_at;
    if (!fechaRef || horasLimite <= 0) return { isEditable: false, texto: '' };
    const elapsedHours = (nowMs - new Date(fechaRef).getTime()) / (1000 * 60 * 60);
    if (elapsedHours > horasLimite) return { isEditable: false, texto: '' };
    const h = Math.max(0, Math.floor(horasLimite - elapsedHours));
    const m = Math.max(0, Math.floor((horasLimite - elapsedHours - h) * 60));
    return { isEditable: true, texto: `${h}h ${m}m restantes` };
  }, [ot, horasLimite, nowMs]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <Spinner size="lg" />
        <span className="text-xs text-zinc-500 mt-3">Cargando orden de campo...</span>
      </div>
    );
  }

  if (loadError || !ot) {
    return <ErrorMessage message={loadError || 'Orden no encontrada.'} retry={loadOrderBundle} />;
  }

  const isClosed = ot.estado === 'COMPLETADA' || ot.estado === 'CERRADA';
  const isWaitingParts = ot.estado === 'ESPERANDO_REPUESTO';

  return (
    <>
      {isClosed ? (
        <VistaOtCerrada
          ot={ot}
          horasLimite={horasLimite}
          isEditable={postCloseWindow.isEditable}
          tiempoRestanteTexto={postCloseWindow.texto}
          reabriendo={reabriendo}
          safetyItems={safetyItems}
          seguridadRespuestas={seguridadRespuestas}
          checklistItems={checklistItems}
          checklistRespuestas={checklistRespuestas}
          checklistNotas={checklistNotas}
          repuestosDisponibles={repuestosDisponibles}
          repuestosCantidades={repuestosCantidades}
          notas={notas}
          onReabrirParaEditar={handleReabrirParaEditar}
          onOpenNotas={() => setShowNotasModal(true)}
        />
      ) : isWaitingParts ? (
        <div className="w-full max-w-lg mx-auto bg-white border border-amber-200 rounded-2xl p-6 flex flex-col gap-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
          </div>
          <div>
            <span className="font-mono text-xs text-zinc-500">{ot.codigo_interno}</span>
            <h1 className="text-base font-bold text-zinc-950 mt-1">Orden en espera de repuesto</h1>
            <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
              Su solicitud fue enviada a coordinación. Cuando el repuesto sea entregado, la orden volverá automáticamente a En Ejecución.
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowNotasModal(true)}>
              Ver o agregar notas ({notas.length})
            </Button>
            <Link href="/tecnico" className="text-xs font-semibold text-teal-700 hover:underline py-2">
              Volver a Mis Órdenes
            </Link>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-lg mx-auto flex flex-col gap-4 pb-28">
          {/* Offline / Draft Banner */}
          {!isOnline && (
            <div role="status" className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
              Sin conexión a internet. Sus avances se guardan automáticamente como borrador local en este dispositivo.
            </div>
          )}

          {/* Header & Stepper */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs font-semibold text-zinc-500">{ot.codigo_interno}</span>
                <h1 className="text-sm font-bold text-zinc-950 truncate">{ot.equipo}</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {draftStatus !== 'idle' && (
                  <span className="text-[10px] font-medium text-zinc-400">
                    {draftStatus === 'synced' ? 'Borrador sincronizado' : 'Guardado local'}
                  </span>
                )}
                <Button variant="secondary" size="sm" onClick={() => setShowNotasModal(true)}>
                  Bitácora ({notas.length})
                </Button>
              </div>
            </div>

            {/* 5-step progress stepper */}
            <ol className="grid grid-cols-5 gap-1 pt-2 border-t border-zinc-100" aria-label="Pasos de ejecución">
              {STEP_LABELS.map((label, idx) => {
                const stepNum = idx + 1;
                const isActive = currentStep === stepNum;
                const isDone = currentStep > stepNum;
                return (
                  <li key={label} className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      disabled={stepNum > 1 && !isStep1Valid}
                      onClick={() => {
                        if (stepNum <= currentStep || isStep1Valid) {
                          setCurrentStep(stepNum);
                          saveProgress({ currentStep: stepNum });
                        }
                      }}
                      className={`w-full h-1.5 rounded-full transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        isActive ? 'bg-teal-600' : isDone ? 'bg-emerald-500' : 'bg-zinc-200'
                      }`}
                      aria-label={`Paso ${stepNum}: ${label}`}
                    />
                    <span
                      className={`text-[10px] font-semibold truncate ${
                        isActive ? 'text-teal-700' : isDone ? 'text-zinc-700' : 'text-zinc-400'
                      }`}
                    >
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Step Body */}
          {currentStep === 1 && (
            <StepTraslado
              ot={ot}
              aceptada={aceptada}
              llegadaConfirmada={Boolean(ot.fecha_llegada)}
              aceptadaInfo={aceptadaInfo}
              submitting={step1Submitting}
              onIniciarTraslado={handleIniciarTraslado}
              onConfirmarLlegada={handleConfirmarLlegada}
            />
          )}

          {currentStep === 2 && (
            <StepSeguridad
              items={safetyItems}
              respuestas={seguridadRespuestas}
              justificaciones={seguridadJustificaciones}
              cargaFallida={cargaSeguridadFallida}
              showValidationErrors={showValidationErrors}
              onRetryLoad={loadOrderBundle}
              onRespuesta={(itemId, val) => {
                const next = { ...seguridadRespuestas, [itemId]: val };
                setSeguridadRespuestas(next);
                saveProgress({ seguridadRespuestas: next });
              }}
              onJustificacion={(itemId, text) => {
                const next = { ...seguridadJustificaciones, [itemId]: text };
                setSeguridadJustificaciones(next);
                saveProgress({ seguridadJustificaciones: next });
              }}
            />
          )}

          {currentStep === 3 && (
            <StepChecklist
              items={checklistItems}
              respuestas={checklistRespuestas}
              notas={checklistNotas}
              fotosAntes={checklistFotosAntes}
              fotosDespues={checklistFotosDespues}
              uploadingKey={uploadingKey}
              cargaFallida={cargaChecklistFallida}
              showValidationErrors={showValidationErrors}
              onRetryLoad={loadOrderBundle}
              onMarkAllCorrect={() => {
                const next: Record<number, 'correcto' | 'pendiente'> = { ...checklistRespuestas };
                let marked = 0;
                checklistItems.forEach((i) => {
                  if (!next[i.id]) {
                    next[i.id] = 'correcto';
                    marked += 1;
                  }
                });
                if (marked === 0) {
                  toast.info('Todos los ítems ya están evaluados. Los ítems observados se mantienen.');
                  return;
                }
                setChecklistRespuestas(next);
                saveProgress({ checklistRespuestas: next });
                toast.success(`${marked} ítem(s) pendientes marcados como Conforme / OK.`);
              }}
              onRespuesta={(itemId, val) => {
                const next = { ...checklistRespuestas, [itemId]: val };
                setChecklistRespuestas(next);
                saveProgress({ checklistRespuestas: next });
              }}
              onNota={(itemId, text) => {
                const next = { ...checklistNotas, [itemId]: text };
                setChecklistNotas(next);
                saveProgress({ checklistNotas: next });
              }}
              onUploadPhoto={async (itemId, slot, file) => {
                const key = `chk-${itemId}-${slot}`;
                setUploadingKey(key);
                setErrorGuardado('');
                try {
                  const url = await handleUploadFile(file);
                  if (slot === 'antes') {
                    const next = { ...checklistFotosAntes, [itemId]: url };
                    setChecklistFotosAntes(next);
                    saveProgress({ checklistFotosAntes: next }, true);
                  } else {
                    const next = { ...checklistFotosDespues, [itemId]: url };
                    setChecklistFotosDespues(next);
                    saveProgress({ checklistFotosDespues: next }, true);
                  }
                  toast.success('Evidencia fotográfica subida.');
                } catch (err) {
                  setErrorGuardado(mensajeDeError(err, 'Error al subir la foto. Intente nuevamente.'));
                } finally {
                  setUploadingKey(null);
                }
              }}
            />
          )}

          {currentStep === 4 && (
            <StepRepuestos
              repuestosDisponibles={repuestosDisponibles}
              origenRepuestos={origenRepuestos}
              cantidades={repuestosCantidades}
              noRepuestosUsed={noRepuestosUsed}
              faltantesLocales={faltantesLocales}
              enviandoFaltantes={enviandoFaltantes}
              showValidationErrors={showValidationErrors}
              onQuantityChange={(matId, delta, stockMax) => {
                const key = String(matId);
                const curr = repuestosCantidades[key] || 0;
                const nextVal = Math.max(0, curr + delta);
                const clamped = stockMax !== null ? Math.min(stockMax, nextVal) : nextVal;
                const nextMap = { ...repuestosCantidades, [key]: clamped };
                if (clamped === 0) delete nextMap[key];
                setRepuestosCantidades(nextMap);
                if (clamped > 0 && noRepuestosUsed) setNoRepuestosUsed(false);
                saveProgress({ repuestosCantidades: nextMap, noRepuestosUsed: false });
              }}
              onQuantitySet={(matId, qty, stockMax) => {
                const key = String(matId);
                const clamped = stockMax !== null ? Math.min(stockMax, Math.max(0, qty)) : Math.max(0, qty);
                const nextMap = { ...repuestosCantidades, [key]: clamped };
                if (clamped === 0) delete nextMap[key];
                setRepuestosCantidades(nextMap);
                if (clamped > 0 && noRepuestosUsed) setNoRepuestosUsed(false);
                saveProgress({ repuestosCantidades: nextMap, noRepuestosUsed: false });
              }}
              onToggleNoRepuestos={(val) => {
                setNoRepuestosUsed(val);
                if (val) {
                  setRepuestosCantidades({});
                  saveProgress({ noRepuestosUsed: true, repuestosCantidades: {} });
                } else {
                  saveProgress({ noRepuestosUsed: false });
                }
              }}
              onOpenFaltanteModal={() => setShowRepuestoModal(true)}
              onRemoveFaltante={(idx) => setFaltantesLocales((prev) => prev.filter((_, i) => i !== idx))}
              onEnviarFaltantes={handleEnviarFaltantes}
            />
          )}

          {currentStep === 5 && (
            <StepCierre
              firmaNombre={firmaNombreCliente}
              firmaDocumento={firmaDocumentoCliente}
              firmaFoto={firmaFotoEvidencia}
              firmaDataUrl={firmaDataUrl}
              firmaSaved={firmaSaved}
              encuestaPuntuacion={encuestaPuntuacion}
              encuestaComentario={encuestaComentario}
              notas={notas}
              missingChecklist={!isStep3Valid}
              missingSafety={!isStep2Valid}
              uploadingFoto={uploadingKey === 'firma-foto'}
              submitting={submittingCierre}
              onChangeNombre={(v) => {
                setFirmaNombreCliente(v);
                saveProgress({ firmaNombreCliente: v });
              }}
              onChangeDocumento={(v) => {
                setFirmaDocumentoCliente(v);
                saveProgress({ firmaDocumentoCliente: v });
              }}
              onUploadFotoEvidencia={async (file) => {
                setUploadingKey('firma-foto');
                setErrorGuardado('');
                try {
                  const url = await handleUploadFile(file);
                  setFirmaFotoEvidencia(url);
                  saveProgress({ firmaFotoEvidencia: url }, true);
                  toast.success('Foto evidencia cargada.');
                } catch (err) {
                  setErrorGuardado(mensajeDeError(err, 'No se pudo subir la foto de evidencia.'));
                } finally {
                  setUploadingKey(null);
                }
              }}
              onSignatureChange={(dataUrl, saved) => {
                setFirmaDataUrl(dataUrl);
                setFirmaSaved(saved);
                saveProgress({ firmaDataUrl: dataUrl, firmaSaved: saved });
              }}
              onChangeEncuestaPuntuacion={(n) => {
                setEncuestaPuntuacion(n);
                saveProgress({ encuestaPuntuacion: n });
              }}
              onChangeEncuestaComentario={(s) => {
                setEncuestaComentario(s);
                saveProgress({ encuestaComentario: s });
              }}
              onOpenNotas={() => setShowNotasModal(true)}
              onPrecierre={handlePrecierre}
              onFinalizar={handleFinalizar}
            />
          )}

          {/* Fixed Bottom Navigation & Error Bar */}
          <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xs border-t border-zinc-200 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <div className="max-w-lg mx-auto flex flex-col gap-2">
              {errorGuardado && (
                <div role="alert" className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {errorGuardado}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <Button variant="secondary" onClick={handlePrev} className="flex-1 h-11">
                  {currentStep === 1 ? 'Volver' : 'Paso anterior'}
                </Button>
                {currentStep < 5 && (
                  <Button
                    onClick={handleNext}
                    isLoading={savingStep}
                    disabled={currentStep === 1 && !isStep1Valid}
                    className="flex-1 h-11"
                  >
                    Guardar y continuar
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drawers ALWAYS mounted regardless of OT state (fixes post-close notes bug!) */}
      <DrawerRepuestoFaltante
        isOpen={showRepuestoModal}
        onClose={() => setShowRepuestoModal(false)}
        catalogo={catalogoRepuestos}
        onAdd={(item) => setFaltantesLocales((prev) => [...prev, item])}
      />

      <DrawerNotasCampo
        isOpen={showNotasModal}
        onClose={() => setShowNotasModal(false)}
        notas={notas}
        saving={savingNota}
        onSaveNota={handleSaveNota}
      />
    </>
  );
}
