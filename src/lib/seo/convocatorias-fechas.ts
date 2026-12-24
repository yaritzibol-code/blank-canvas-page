// Primera incorporación de los tres artículos a main (PR #112). La fecha de
// edición es editorial y no se recalcula al renderizar o desplegar.
export const PUBLICACION_CONVOCATORIAS = "2026-12-20T01:44:37-06:00";
export const EDICION_CONVOCATORIAS = "2026-12-23T22:27:31-06:00";

export const fechasConvocatorias = {
  published: PUBLICACION_CONVOCATORIAS,
  updated: EDICION_CONVOCATORIAS,
  updated_txt: new Date(EDICION_CONVOCATORIAS).toLocaleDateString("es-MX", {
    timeZone: "America/Mexico_City",
    dateStyle: "long",
  }),
};
