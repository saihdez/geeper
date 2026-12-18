import type es from "./mensajes-es";
import type { Idioma } from "./idiomas";

// Las claves en español son las válidas: t("clave-que-no-existe") no compila.
declare module "next-intl" {
  interface AppConfig {
    Locale: Idioma;
    Messages: typeof es;
  }
}

// Tipos explícitos para el namespace shady
declare module "next-intl" {
  interface AppConfig {
    Messages: {
      shady: {
        reintentar: string;
        plugins: string;
        nueva: string;
        cerrar: string;
        historial: string;
        apagado: string;
        encender: string;
        encendiendo: string;
        buscando: string;
        borrarConfirmar: string;
        cancelar: string;
        yaDescartada: string;
        entregas: {
          titulo: string;
          ayuda: string;
          pendiente: string;
          verPlan: string;
          aprobar: string;
          enviando: string;
          alcance: string;
          cambio: string;
          sinPermiso: string;
          falloAprobar: string;
          enviado: string;
          actualizar: string;
          error: string;
          cargando: string;
          sinAgente: string;
          ultima: string;
          atrasado: string;
          buscar: string;
          estado: string;
          todas: string;
          sinResultados: string;
          vacio: string;
          sinTickets: string;
          verificar: string;
          cola: string;
          desarrollo: string;
          pruebas: string;
          publicacion: string;
          bloqueada: string;
          cerrada: string;
          detalle: Record<string, string>;
          pasos: Record<string, string>;
        };
        cambios: Record<string, string>;
        detalle: Record<string, string>;
        historial: Record<string, string>;
        packs: Record<string, string>;
        plugins: Record<string, string>;
        contexto: Record<string, string>;
        flotante: Record<string, string>;
        programas: Record<string, string>;
        integrado: Record<string, string>;
        chatPrograma: Record<string, string>;
        estado: Record<string, string>;
        repos: Record<string, string>;
        tiempo: Record<string, string>;
        menu: Record<string, string>;
        voz: Record<string, string>;
        estadoTarea: Record<string, string>;
        compositor: Record<string, string>;
        modo: Record<string, string>;
        charla: Record<string, string>;
        adjunto: Record<string, string>;
        olvido: Record<string, string>;
        espera: Record<string, string>;
        respuesta: Record<string, string>;
        motores: Record<string, string>;
        grupos: Record<string, string>;
        voto: Record<string, string>;
        rendimiento: Record<string, string>;
        red: Record<string, string>;
        charlaTexto: Record<string, string>;
      };
    };
  }
}
