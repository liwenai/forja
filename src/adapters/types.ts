/**
 * Cómo se integra cada archivo generado con lo que ya existe en el repo (SPEC §5, §6.4):
 * - markers: Markdown con bloques forja:core / forja:user → fusión por bloques.
 * - owned:   archivo del núcleo, propiedad de Forja → se reemplaza si no se editó a mano.
 * - seed:    contenido del proyecto → solo se crea si no existe; nunca se toca después.
 * - settings: JSON de configuración del runtime → unión con lo que ya hay.
 */
export type Ownership = "markers" | "owned" | "seed" | "settings" | "mcp";

export interface GeneratedFile {
  path: string;
  content: string;
  ownership: Ownership;
}
