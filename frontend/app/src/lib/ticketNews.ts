/** Incidentes que no estaban en la consulta anterior: deciden el aviso de la campana y el sonido. */
export interface TicketNews { fresh: number[]; critical: boolean; first: boolean }

export function ticketNews(seen: ReadonlySet<number> | null, tickets: ReadonlyArray<{ id: number; severity: string }>): TicketNews {
  const nuevos = tickets.filter((t) => !seen?.has(t.id));
  return {
    fresh: nuevos.map((t) => t.id),
    critical: nuevos.some((t) => t.severity === "critical"),
    first: seen === null, // primera carga: se avisa con la campana, sin sonido
  };
}
