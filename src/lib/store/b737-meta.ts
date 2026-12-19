export const B737_DIC_2026 = "FP_B737_DIC_2026";
export const B737_TOTAL = 460;
export const B737_TITLE = "Boeing 737 NG/MAX · Diciembre 2026";
export const B737_EXAMPLE_ASSET = "assets/b737-027-ejemplo.svg";
export const B737_EXAMPLE_PATH = "/flightdeck/b737-dic-2026/b737-027-ejemplo.svg";
export type B737Evidence = {
  evidence: {
    authority: string;
    locator: string;
    url: string;
    excerpt?: string | null;
    excerptType?: string;
  };
  assetsBeforeAnswer: string[];
  assetsAfterAnswer: string[];
  revisionEditorial?: string | number;
};

export function b737Available(rows?: readonly { fuente: string; total: number }[]) {
  return rows?.filter((row) => row.fuente === B737_DIC_2026)
    .reduce((sum, row) => sum + Number(row.total), 0) === B737_TOTAL;
}

/** Versioned cohort only; an intentionally scoped caller must opt in. */
export function b737ScopeMatches(fuente?: string, scope?: string) {
  return scope === B737_DIC_2026 ? fuente === scope : fuente !== B737_DIC_2026;
}


/** The B737 pack carries figure metadata separately from legacy `imagenes`. */
export function b737Illustration(fuente?: string, detail?: B737Evidence) {
  return fuente === B737_DIC_2026 && detail?.assetsBeforeAnswer?.includes(B737_EXAMPLE_ASSET)
    ? B737_EXAMPLE_PATH
    : undefined;
}

/** Route progress remains distinct even if data predates an attempt title. */
export function isB737Attempt(attempt: {
  titulo?: string;
  answers?: readonly { fuente?: string }[];
}) {
  return attempt.titulo === B737_TITLE ||
    (!!attempt.answers?.length && attempt.answers.every((answer) => answer.fuente === B737_DIC_2026));
}
