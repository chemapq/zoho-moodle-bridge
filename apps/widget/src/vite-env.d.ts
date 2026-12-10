/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** URL pública de la API (https://…), sin barra final. */
  readonly VITE_API_URL?: string
  /** Nombre del enlace de la conexión de Zoho que añade la clave. */
  readonly VITE_ZOHO_CONEXION?: string
}
