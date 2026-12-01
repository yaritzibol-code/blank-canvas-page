/**
 * Banco de transmisiones ATC grabadas.
 *
 * Dos tipos de entrada:
 *  - "ai" (por defecto): voz generada con IA. Se reconstruye con
 *    `buildAtcItem(seed, level)`: transcripción, opciones y distractores salen
 *    del generador determinista y el audio en `/audio/atc/<id>.mp3` dice
 *    exactamente ese texto (verificado con reconocimiento de voz). Niveles 1-2:
 *    voces claras; niveles 3-5: acentos no nativos marcados (indio, árabe,
 *    ruso, francés, italiano, español de México, japonés, chino, portugués de
 *    Brasil, coreano), más fuertes y variados en 4-5. La prueba
 *    `tests/english-atc-bank.cjs` falla si el generador deja de coincidir.
 *  - "real": grabación real con transcripción fija. Los distractores se
 *    generan desde la transcripción (`buildAtcItemFromTranscript`) cambiando
 *    solo datos concretos, o se dan a mano en `distractors`.
 *
 * Degradación de radio (`atcDegrade`): desde nivel 3, parte de las
 * transmisiones de IA suenan con algo de estática, cortes breves y banda más
 * estrecha. Se decide de forma determinista por id; las reales nunca se
 * degradan (ya traen su propio ruido).
 */
import type { EnglishLevel } from "./types";

/** Transmisión con voz de IA, reconstruida por el generador desde su seed. */
export interface AtcAiEntry {
  id: string;
  level: EnglishLevel;
  /** Por defecto "ai". */
  kind?: "ai";
  seed: number;
}

/** Grabación real con transcripción fija (la añade el coordinador). */
export interface AtcRealEntry {
  id: string;
  level: EnglishLevel;
  kind: "real";
  /** Transcripción escrita exacta: es la opción correcta. */
  transcript: string;
  /**
   * Origen de los distractores: tres alternativas escritas a mano, o se
   * generan desde la transcripción con `distractorSeed` (por defecto, un hash
   * del id).
   */
  distractors?: readonly [string, string, string];
  distractorSeed?: number;
  /** Texto para la voz sintética de respaldo si el audio no carga. */
  speech?: string;
  /** URL del audio si no está en `/audio/atc/<id>.mp3`. */
  audio?: string;
  /** Fuente / licencia de la grabación. */
  source?: string;
}

export type AtcBankEntry = AtcAiEntry | AtcRealEntry;

export function isRealAtc(e: AtcBankEntry): e is AtcRealEntry {
  return e.kind === "real";
}

export const ATC_BANK: readonly AtcBankEntry[] = [
  { id: "atc-1-01", level: 1, seed: 49091618 },
  { id: "atc-1-02", level: 1, seed: 1027029848 },
  { id: "atc-1-03", level: 1, seed: 1097801824 },
  { id: "atc-1-04", level: 1, seed: 685372943 },
  { id: "atc-1-05", level: 1, seed: 1651749529 },
  { id: "atc-1-06", level: 1, seed: 1976152201 },
  { id: "atc-1-07", level: 1, seed: 1766778389 },
  { id: "atc-1-08", level: 1, seed: 1141542119 },
  { id: "atc-1-09", level: 1, seed: 1096727887 },
  { id: "atc-1-10", level: 1, seed: 384967544 },
  { id: "atc-1-11", level: 1, seed: 592318944 },
  { id: "atc-1-12", level: 1, seed: 230469677 },
  { id: "atc-1-13", level: 1, seed: 1036487018 },
  { id: "atc-1-14", level: 1, seed: 190838083 },
  { id: "atc-1-15", level: 1, seed: 1387742521 },
  { id: "atc-1-16", level: 1, seed: 1261830331 },
  { id: "atc-1-17", level: 1, seed: 733227851 },
  { id: "atc-1-18", level: 1, seed: 963609425 },
  { id: "atc-1-19", level: 1, seed: 2042243813 },
  { id: "atc-1-20", level: 1, seed: 914281799 },
  { id: "atc-1-21", level: 1, seed: 360290043 },
  { id: "atc-1-22", level: 1, seed: 1238092258 },
  { id: "atc-1-23", level: 1, seed: 1628973566 },
  { id: "atc-1-24", level: 1, seed: 2069269492 },
  { id: "atc-1-25", level: 1, seed: 1948259079 },
  { id: "atc-1-26", level: 1, seed: 115220791 },
  { id: "atc-1-27", level: 1, seed: 1987640289 },
  { id: "atc-1-28", level: 1, seed: 110009664 },
  { id: "atc-1-29", level: 1, seed: 1696915571 },
  { id: "atc-1-30", level: 1, seed: 342780231 },
  { id: "atc-1-31", level: 1, seed: 143908539 },
  { id: "atc-1-32", level: 1, seed: 1475407712 },
  { id: "atc-1-33", level: 1, seed: 1919375989 },
  { id: "atc-1-34", level: 1, seed: 328007638 },
  { id: "atc-1-35", level: 1, seed: 1029608282 },
  { id: "atc-1-36", level: 1, seed: 807436626 },
  { id: "atc-1-37", level: 1, seed: 1886411335 },
  { id: "atc-1-38", level: 1, seed: 627984611 },
  { id: "atc-1-39", level: 1, seed: 888146825 },
  { id: "atc-1-40", level: 1, seed: 1498213280 },
  { id: "atc-1-41", level: 1, seed: 669975733 },
  { id: "atc-1-42", level: 1, seed: 1344354658 },
  { id: "atc-1-43", level: 1, seed: 2129510383 },
  { id: "atc-1-44", level: 1, seed: 1951906731 },
  { id: "atc-1-45", level: 1, seed: 619510581 },
  { id: "atc-1-46", level: 1, seed: 2024189656 },
  { id: "atc-1-47", level: 1, seed: 2009205288 },
  { id: "atc-1-48", level: 1, seed: 329278208 },
  { id: "atc-1-49", level: 1, seed: 898058973 },
  { id: "atc-1-50", level: 1, seed: 1034944807 },
  { id: "atc-1-51", level: 1, seed: 752626556 },
  { id: "atc-1-52", level: 1, seed: 1539780025 },
  { id: "atc-1-53", level: 1, seed: 273894645 },
  { id: "atc-1-54", level: 1, seed: 608039007 },
  { id: "atc-1-55", level: 1, seed: 713658239 },
  { id: "atc-1-56", level: 1, seed: 1531058454 },
  { id: "atc-1-57", level: 1, seed: 913816998 },
  { id: "atc-1-58", level: 1, seed: 952848189 },
  { id: "atc-1-59", level: 1, seed: 711840135 },
  { id: "atc-1-60", level: 1, seed: 210524658 },
  { id: "atc-2-01", level: 2, seed: 97362618 },
  { id: "atc-2-02", level: 2, seed: 1096713853 },
  { id: "atc-2-03", level: 2, seed: 1855015977 },
  { id: "atc-2-04", level: 2, seed: 1998080466 },
  { id: "atc-2-05", level: 2, seed: 1556620233 },
  { id: "atc-2-06", level: 2, seed: 1309942271 },
  { id: "atc-2-07", level: 2, seed: 1714861184 },
  { id: "atc-2-08", level: 2, seed: 1159555613 },
  { id: "atc-2-09", level: 2, seed: 895219726 },
  { id: "atc-2-10", level: 2, seed: 1485448823 },
  { id: "atc-2-11", level: 2, seed: 1768645361 },
  { id: "atc-2-12", level: 2, seed: 1067834357 },
  { id: "atc-2-13", level: 2, seed: 1529751464 },
  { id: "atc-2-14", level: 2, seed: 1407716660 },
  { id: "atc-2-15", level: 2, seed: 1213336497 },
  { id: "atc-2-16", level: 2, seed: 644542067 },
  { id: "atc-2-17", level: 2, seed: 2094522079 },
  { id: "atc-2-18", level: 2, seed: 1145174660 },
  { id: "atc-2-19", level: 2, seed: 349455444 },
  { id: "atc-2-20", level: 2, seed: 79690150 },
  { id: "atc-2-21", level: 2, seed: 580018884 },
  { id: "atc-2-22", level: 2, seed: 1347243636 },
  { id: "atc-2-23", level: 2, seed: 550271266 },
  { id: "atc-2-24", level: 2, seed: 2066535001 },
  { id: "atc-2-25", level: 2, seed: 948146485 },
  { id: "atc-2-26", level: 2, seed: 807492582 },
  { id: "atc-2-27", level: 2, seed: 1960451163 },
  { id: "atc-2-28", level: 2, seed: 1753070353 },
  { id: "atc-2-29", level: 2, seed: 865899639 },
  { id: "atc-2-30", level: 2, seed: 1367252619 },
  { id: "atc-2-31", level: 2, seed: 220790666 },
  { id: "atc-2-32", level: 2, seed: 1386423153 },
  { id: "atc-2-33", level: 2, seed: 1299848965 },
  { id: "atc-2-34", level: 2, seed: 1490918829 },
  { id: "atc-2-35", level: 2, seed: 445490180 },
  { id: "atc-2-36", level: 2, seed: 2128116245 },
  { id: "atc-2-37", level: 2, seed: 74228382 },
  { id: "atc-2-38", level: 2, seed: 168465945 },
  { id: "atc-2-39", level: 2, seed: 1547304407 },
  { id: "atc-2-40", level: 2, seed: 1970687526 },
  { id: "atc-2-41", level: 2, seed: 1094697642 },
  { id: "atc-2-42", level: 2, seed: 330729742 },
  { id: "atc-2-43", level: 2, seed: 1974090770 },
  { id: "atc-2-44", level: 2, seed: 2002476846 },
  { id: "atc-2-45", level: 2, seed: 1631420719 },
  { id: "atc-2-46", level: 2, seed: 125847063 },
  { id: "atc-2-47", level: 2, seed: 1178563636 },
  { id: "atc-2-48", level: 2, seed: 1445553027 },
  { id: "atc-2-49", level: 2, seed: 1128501951 },
  { id: "atc-2-50", level: 2, seed: 754659303 },
  { id: "atc-2-51", level: 2, seed: 931081861 },
  { id: "atc-2-52", level: 2, seed: 626392753 },
  { id: "atc-2-53", level: 2, seed: 820289185 },
  { id: "atc-2-54", level: 2, seed: 1541621289 },
  { id: "atc-2-55", level: 2, seed: 1879201471 },
  { id: "atc-2-56", level: 2, seed: 607754439 },
  { id: "atc-2-57", level: 2, seed: 1829579036 },
  { id: "atc-2-58", level: 2, seed: 1837561019 },
  { id: "atc-2-59", level: 2, seed: 1100585346 },
  { id: "atc-2-60", level: 2, seed: 877335734 },
  { id: "atc-3-01", level: 3, seed: 145633618 },
  { id: "atc-3-02", level: 3, seed: 1166397858 },
  { id: "atc-3-03", level: 3, seed: 464746483 },
  { id: "atc-3-04", level: 3, seed: 1163304342 },
  { id: "atc-3-05", level: 3, seed: 1461490937 },
  { id: "atc-3-06", level: 3, seed: 643732341 },
  { id: "atc-3-07", level: 3, seed: 1662943979 },
  { id: "atc-3-08", level: 3, seed: 1177569107 },
  { id: "atc-3-09", level: 3, seed: 693711565 },
  { id: "atc-3-10", level: 3, seed: 438446455 },
  { id: "atc-3-11", level: 3, seed: 797488131 },
  { id: "atc-3-12", level: 3, seed: 1905199037 },
  { id: "atc-3-13", level: 3, seed: 2023015910 },
  { id: "atc-3-14", level: 3, seed: 477111590 },
  { id: "atc-3-15", level: 3, seed: 1038930473 },
  { id: "atc-3-16", level: 3, seed: 27253803 },
  { id: "atc-3-17", level: 3, seed: 1308332660 },
  { id: "atc-3-18", level: 3, seed: 1326739895 },
  { id: "atc-3-19", level: 3, seed: 804150722 },
  { id: "atc-3-20", level: 3, seed: 1392582148 },
  { id: "atc-3-21", level: 3, seed: 799747725 },
  { id: "atc-3-22", level: 3, seed: 2095517538 },
  { id: "atc-3-23", level: 3, seed: 1952335815 },
  { id: "atc-3-24", level: 3, seed: 1029760928 },
  { id: "atc-3-25", level: 3, seed: 1589907653 },
  { id: "atc-3-26", level: 3, seed: 1809225135 },
  { id: "atc-3-27", level: 3, seed: 1389019047 },
  { id: "atc-3-28", level: 3, seed: 603991114 },
  { id: "atc-3-29", level: 3, seed: 1470105087 },
  { id: "atc-3-30", level: 3, seed: 1993023120 },
  { id: "atc-3-31", level: 3, seed: 2055909055 },
  { id: "atc-3-32", level: 3, seed: 249504143 },
  { id: "atc-3-33", level: 3, seed: 1366776016 },
  { id: "atc-3-34", level: 3, seed: 858023606 },
  { id: "atc-3-35", level: 3, seed: 1554548253 },
  { id: "atc-3-36", level: 3, seed: 1315674597 },
  { id: "atc-3-37", level: 3, seed: 494842155 },
  { id: "atc-3-38", level: 3, seed: 1829825224 },
  { id: "atc-3-39", level: 3, seed: 556170881 },
  { id: "atc-3-40", level: 3, seed: 406730966 },
  { id: "atc-3-41", level: 3, seed: 226998630 },
  { id: "atc-3-42", level: 3, seed: 1172582507 },
  { id: "atc-3-43", level: 3, seed: 1822117151 },
  { id: "atc-3-44", level: 3, seed: 739259577 },
  { id: "atc-3-45", level: 3, seed: 669334418 },
  { id: "atc-3-46", level: 3, seed: 420508071 },
  { id: "atc-3-47", level: 3, seed: 1596511871 },
  { id: "atc-3-48", level: 3, seed: 1298260809 },
  { id: "atc-3-49", level: 3, seed: 663116855 },
  { id: "atc-3-50", level: 3, seed: 505329628 },
  { id: "atc-3-51", level: 3, seed: 1174060765 },
  { id: "atc-3-52", level: 3, seed: 1534492117 },
  { id: "atc-3-53", level: 3, seed: 555667442 },
  { id: "atc-3-54", level: 3, seed: 1687437296 },
  { id: "atc-3-55", level: 3, seed: 951018182 },
  { id: "atc-3-56", level: 3, seed: 1408552785 },
  { id: "atc-3-57", level: 3, seed: 223429205 },
  { id: "atc-3-58", level: 3, seed: 1624454757 },
  { id: "atc-3-59", level: 3, seed: 1530387835 },
  { id: "atc-3-60", level: 3, seed: 1523366875 },
  { id: "atc-4-01", level: 4, seed: 193904618 },
  { id: "atc-4-02", level: 4, seed: 1236081863 },
  { id: "atc-4-03", level: 4, seed: 1221960636 },
  { id: "atc-4-04", level: 4, seed: 328528218 },
  { id: "atc-4-05", level: 4, seed: 1366361641 },
  { id: "atc-4-06", level: 4, seed: 2125006058 },
  { id: "atc-4-07", level: 4, seed: 1611026774 },
  { id: "atc-4-08", level: 4, seed: 1195582601 },
  { id: "atc-4-09", level: 4, seed: 492203404 },
  { id: "atc-4-10", level: 4, seed: 1538927734 },
  { id: "atc-4-11", level: 4, seed: 1973814548 },
  { id: "atc-4-12", level: 4, seed: 595080070 },
  { id: "atc-4-13", level: 4, seed: 368796709 },
  { id: "atc-4-14", level: 4, seed: 1693990167 },
  { id: "atc-4-15", level: 4, seed: 864524449 },
  { id: "atc-4-16", level: 4, seed: 1557449186 },
  { id: "atc-4-17", level: 4, seed: 522143241 },
  { id: "atc-4-18", level: 4, seed: 1508305130 },
  { id: "atc-4-19", level: 4, seed: 1258846000 },
  { id: "atc-4-20", level: 4, seed: 557990499 },
  { id: "atc-4-21", level: 4, seed: 1019476566 },
  { id: "atc-4-22", level: 4, seed: 1565546392 },
  { id: "atc-4-23", level: 4, seed: 540350313 },
  { id: "atc-4-24", level: 4, seed: 2061066019 },
  { id: "atc-4-25", level: 4, seed: 1095404944 },
  { id: "atc-4-26", level: 4, seed: 949695401 },
  { id: "atc-4-27", level: 4, seed: 413289173 },
  { id: "atc-4-28", level: 4, seed: 1906072911 },
  { id: "atc-4-29", level: 4, seed: 1256114824 },
  { id: "atc-4-30", level: 4, seed: 1865379917 },
  { id: "atc-4-31", level: 4, seed: 406639978 },
  { id: "atc-4-32", level: 4, seed: 1921281313 },
  { id: "atc-4-33", level: 4, seed: 53195502 },
  { id: "atc-4-34", level: 4, seed: 425217423 },
  { id: "atc-4-35", level: 4, seed: 31032139 },
  { id: "atc-4-36", level: 4, seed: 1947622664 },
  { id: "atc-4-37", level: 4, seed: 376374798 },
  { id: "atc-4-38", level: 4, seed: 1756345625 },
  { id: "atc-4-39", level: 4, seed: 248990362 },
  { id: "atc-4-40", level: 4, seed: 216302882 },
  { id: "atc-4-41", level: 4, seed: 949195020 },
  { id: "atc-4-42", level: 4, seed: 20816297 },
  { id: "atc-4-43", level: 4, seed: 1761273657 },
  { id: "atc-4-44", level: 4, seed: 610802240 },
  { id: "atc-4-45", level: 4, seed: 1110839165 },
  { id: "atc-4-46", level: 4, seed: 1991742721 },
  { id: "atc-4-47", level: 4, seed: 1994997938 },
  { id: "atc-4-48", level: 4, seed: 1672335716 },
  { id: "atc-4-49", level: 4, seed: 138331459 },
  { id: "atc-4-50", level: 4, seed: 1006061443 },
  { id: "atc-4-51", level: 4, seed: 987034221 },
  { id: "atc-4-52", level: 4, seed: 2110710107 },
  { id: "atc-4-53", level: 4, seed: 747750652 },
  { id: "atc-4-54", level: 4, seed: 4892598 },
  { id: "atc-4-55", level: 4, seed: 982778314 },
  { id: "atc-4-56", level: 4, seed: 1483169678 },
  { id: "atc-4-57", level: 4, seed: 1658782775 },
  { id: "atc-4-58", level: 4, seed: 864588465 },
  { id: "atc-4-59", level: 4, seed: 1882913488 },
  { id: "atc-4-60", level: 4, seed: 653410524 },
  { id: "atc-5-01", level: 5, seed: 242175618 },
  { id: "atc-5-02", level: 5, seed: 1305765868 },
  { id: "atc-5-03", level: 5, seed: 1979174789 },
  { id: "atc-5-04", level: 5, seed: 1641235741 },
  { id: "atc-5-05", level: 5, seed: 1271232345 },
  { id: "atc-5-06", level: 5, seed: 1458796128 },
  { id: "atc-5-07", level: 5, seed: 1559109569 },
  { id: "atc-5-08", level: 5, seed: 1213596095 },
  { id: "atc-5-09", level: 5, seed: 290695243 },
  { id: "atc-5-10", level: 5, seed: 491925366 },
  { id: "atc-5-11", level: 5, seed: 1002657318 },
  { id: "atc-5-12", level: 5, seed: 1432444750 },
  { id: "atc-5-13", level: 5, seed: 862061155 },
  { id: "atc-5-14", level: 5, seed: 763385097 },
  { id: "atc-5-15", level: 5, seed: 690118425 },
  { id: "atc-5-16", level: 5, seed: 940160922 },
  { id: "atc-5-17", level: 5, seed: 1689870365 },
  { id: "atc-5-18", level: 5, seed: 1713541278 },
  { id: "atc-5-19", level: 5, seed: 1239205407 },
  { id: "atc-5-20", level: 5, seed: 1674697770 },
  { id: "atc-5-21", level: 5, seed: 1609131660 },
  { id: "atc-5-22", level: 5, seed: 2058331528 },
  { id: "atc-5-23", level: 5, seed: 95292350 },
  { id: "atc-5-24", level: 5, seed: 2094538634 },
  { id: "atc-5-25", level: 5, seed: 1944301065 },
  { id: "atc-5-26", level: 5, seed: 1878883785 },
  { id: "atc-5-27", level: 5, seed: 922321995 },
  { id: "atc-5-28", level: 5, seed: 1921534699 },
  { id: "atc-5-29", level: 5, seed: 287774216 },
  { id: "atc-5-30", level: 5, seed: 1224951751 },
  { id: "atc-5-31", level: 5, seed: 569033665 },
  { id: "atc-5-32", level: 5, seed: 1889259788 },
  { id: "atc-5-33", level: 5, seed: 2091931383 },
  { id: "atc-5-34", level: 5, seed: 2008597247 },
  { id: "atc-5-35", level: 5, seed: 1416703862 },
  { id: "atc-5-36", level: 5, seed: 1584944430 },
  { id: "atc-5-37", level: 5, seed: 123854513 },
  { id: "atc-5-38", level: 5, seed: 915036973 },
  { id: "atc-5-39", level: 5, seed: 2050948008 },
  { id: "atc-5-40", level: 5, seed: 1828798198 },
  { id: "atc-5-41", level: 5, seed: 1750676879 },
  { id: "atc-5-42", level: 5, seed: 1836870619 },
  { id: "atc-5-43", level: 5, seed: 294365662 },
  { id: "atc-5-44", level: 5, seed: 1282617513 },
  { id: "atc-5-45", level: 5, seed: 303585933 },
  { id: "atc-5-46", level: 5, seed: 260075425 },
  { id: "atc-5-47", level: 5, seed: 854773451 },
  { id: "atc-5-48", level: 5, seed: 1294472109 },
  { id: "atc-5-49", level: 5, seed: 1768350551 },
  { id: "atc-5-50", level: 5, seed: 1141187826 },
  { id: "atc-5-51", level: 5, seed: 144577312 },
  { id: "atc-5-52", level: 5, seed: 681455189 },
  { id: "atc-5-53", level: 5, seed: 1638438282 },
  { id: "atc-5-54", level: 5, seed: 900896421 },
  { id: "atc-5-55", level: 5, seed: 326962388 },
  { id: "atc-5-56", level: 5, seed: 681920812 },
  { id: "atc-5-57", level: 5, seed: 173518242 },
  { id: "atc-5-58", level: 5, seed: 847104901 },
  { id: "atc-5-59", level: 5, seed: 1185439086 },
  { id: "atc-5-60", level: 5, seed: 1533900646 },
  // Grabaciones reales de controladores de la FAA (obra del gobierno federal
  // de EE. UU., dominio público). Sólo la voz del controlador; sin
  // emergencias. No se degradan al reproducir.
  {
    id: "atc-3-r01",
    level: 3,
    kind: "real",
    transcript: "Virgin 1 heavy, turn right heading 140, descend and maintain 4,000.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-01",
  },
  {
    id: "atc-3-r02",
    level: 3,
    kind: "real",
    transcript:
      "FedEx 367 heavy, Bradley Tower, good evening, wind 210 at 5, runway 24, cleared to land.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-06",
  },
  {
    id: "atc-3-r03",
    level: 3,
    kind: "real",
    transcript: "Virgin 1 Kilo heavy, turn right heading 210, intercept the localizer.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-08",
  },
  {
    id: "atc-3-r04",
    level: 3,
    kind: "real",
    transcript: "Cactus 1776, cross runway 15R.",
    source:
      "FAA public-domain ATC recording · Boston Logan (BOS) Tower, ground control, 2010-11-15 · origin bos-gnd-01",
  },
  {
    id: "atc-3-r05",
    level: 3,
    kind: "real",
    transcript: "Northwest 180, L.A. Tower, runway 24L, cleared for takeoff, wind 230 at 6.",
    source:
      "FAA public-domain ATC recording · Los Angeles (LAX) Tower, local control, 2007-08-16 · origin lax-twr-04",
  },
  {
    id: "atc-3-r06",
    level: 3,
    kind: "real",
    transcript: "FedEx 785 heavy, descend and maintain 4,000.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) approach, north departure radar, 2013-11-12 · origin rdu-app-01",
  },
  {
    id: "atc-3-r07",
    level: 3,
    kind: "real",
    transcript: "FedEx 785 heavy, turn left heading 090, join the 5L localizer.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) approach, north departure radar, 2013-11-12 · origin rdu-app-02",
  },
  {
    id: "atc-3-r08",
    level: 3,
    kind: "real",
    transcript: "SkyWest 5226, reduce speed to 200 knots.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) approach, north departure radar, 2013-11-12 · origin rdu-app-04",
  },
  {
    id: "atc-3-r09",
    level: 3,
    kind: "real",
    transcript:
      "Flexjet 264, Raleigh Tower, turn left heading 035, runway 5L, cleared for takeoff.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-01",
  },
  {
    id: "atc-3-r10",
    level: 3,
    kind: "real",
    transcript: "United 1161, Raleigh Tower, runway 5L, line up and wait.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-02",
  },
  {
    id: "atc-3-r11",
    level: 3,
    kind: "real",
    transcript: "Flexjet 264, heading 035, contact departure, good day.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-03",
  },
  {
    id: "atc-3-r12",
    level: 3,
    kind: "real",
    transcript: "United 1161, heading 035, contact departure, good day.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-04",
  },
  {
    id: "atc-3-r13",
    level: 3,
    kind: "real",
    transcript: "November 497EC, Raleigh Tower, runway 5R, cleared to land.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-05",
  },
  {
    id: "atc-3-r14",
    level: 3,
    kind: "real",
    transcript:
      "November 7EC, continue down the runway, turn left at taxiway Charlie, contact ground point niner, good day.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-06",
    distractors: [
      "November 7EC, continue down the runway, turn right at taxiway Charlie, contact ground point niner, good day.",
      "November 7EC, continue down the runway, turn left at taxiway Delta, contact ground point niner, good day.",
      "November 7EC, continue down the runway, turn left at taxiway Charlie, contact ground point five, good day.",
    ],
  },
  {
    id: "atc-3-r15",
    level: 3,
    kind: "real",
    transcript: "JetBlue 1423, contact Los Angeles Center 132.6.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-02",
  },
  {
    id: "atc-3-r16",
    level: 3,
    kind: "real",
    transcript: "Southwest 2546, descend and maintain flight level 370.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-03",
  },
  {
    id: "atc-3-r17",
    level: 3,
    kind: "real",
    transcript: "JetBlue 1423, descend and maintain flight level 200.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-04",
  },
  {
    id: "atc-3-r18",
    level: 3,
    kind: "real",
    transcript: "Options 827, descend and maintain flight level 200.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-07",
  },
  {
    id: "atc-3-r19",
    level: 3,
    kind: "real",
    transcript: "Southwest 1445, contact SoCal Approach 124.5, good day.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-09",
  },
  {
    id: "atc-3-r20",
    level: 3,
    kind: "real",
    transcript: "Virgin 21, contact New York Center 132.1.",
    source:
      "FAA public-domain ATC recording · New York ARTCC (ZNY), sector R42, 2010-06-22 · origin zny-01",
  },
  {
    id: "atc-4-r01",
    level: 4,
    kind: "real",
    transcript:
      "Virgin 1 Kilo heavy, Bradley Tower, good evening, wind 200 at 5, traffic short final runway 33, runway 24, cleared to land.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-03",
  },
  {
    id: "atc-4-r02",
    level: 4,
    kind: "real",
    transcript:
      "Brickyard 3370, Bradley Tower, good evening, caution wake turbulence, heavy Airbus 340 short final, wind 200 at 5, runway 24, cleared to land.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-04",
  },
  {
    id: "atc-4-r03",
    level: 4,
    kind: "real",
    transcript:
      "Virgin 1 Kilo heavy, turn left at taxiway Sierra, then right onto taxiway Charlie, contact ground 121.9 and he'll give you progressive to parking, we'll see you later.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-05",
  },
  {
    id: "atc-4-r04",
    level: 4,
    kind: "real",
    transcript: "Okay, 3370, reduce speed now to 170, then descend and maintain 4,000.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-09",
  },
  {
    id: "atc-4-r05",
    level: 4,
    kind: "real",
    transcript:
      "Virgin 1 Kilo heavy, you're 4 miles from the final approach fix, maintain 2,500 until you're established on the localizer, cleared ILS runway 24 approach.",
    source: "FAA public-domain ATC recording · Bradley (BDL) ATCT/TRACON · origin bdl-10",
  },
  {
    id: "atc-4-r06",
    level: 4,
    kind: "real",
    transcript:
      "American 1191, cross runway 4L, traffic will line up, and then contact ground point eight.",
    source:
      "FAA public-domain ATC recording · Newark (EWR) Tower, local control, 2017-07-30 · origin ewr-twr-01",
  },
  {
    id: "atc-4-r07",
    level: 4,
    kind: "real",
    transcript:
      "Brickyard 3758, caution wake turbulence, runway 4L, wind 050 at 5, cleared for takeoff.",
    source:
      "FAA public-domain ATC recording · Newark (EWR) Tower, local control, 2017-07-30 · origin ewr-twr-02",
  },
  {
    id: "atc-4-r08",
    level: 4,
    kind: "real",
    transcript: "Cactus 104, cross runway 24L, contact ground point 65.",
    source:
      "FAA public-domain ATC recording · Los Angeles (LAX) Tower, local control, 2007-08-16 · origin lax-twr-02",
  },
  {
    id: "atc-4-r09",
    level: 4,
    kind: "real",
    transcript: "WestJet 900, cross 24L, ground point 65.",
    source:
      "FAA public-domain ATC recording · Los Angeles (LAX) Tower, local control, 2007-08-16 · origin lax-twr-03",
  },
  {
    id: "atc-4-r10",
    level: 4,
    kind: "real",
    transcript: "5226, contact tower 127.45.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) approach, north departure radar, 2013-11-12 · origin rdu-app-05",
  },
  {
    id: "atc-4-r11",
    level: 4,
    kind: "real",
    transcript: "FedEx 785 heavy, right turn there, contact ground point niner, good day.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-07",
  },
  {
    id: "atc-4-r12",
    level: 4,
    kind: "real",
    transcript: "Southwest 3426, turn left when able, taxi via Alpha, monitor ground point niner.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-08",
  },
  {
    id: "atc-4-r13",
    level: 4,
    kind: "real",
    transcript:
      "Flagship 2933, Raleigh Tower, wind 040 at 10, gust 15, runway 5R, cleared to land.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-09",
  },
  {
    id: "atc-4-r14",
    level: 4,
    kind: "real",
    transcript:
      "American 1079, Raleigh Tower, good evening, wind 040 at 9, gust 15, runway 5L, cleared to land.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-10",
  },
  {
    id: "atc-4-r15",
    level: 4,
    kind: "real",
    transcript: "SkyWest 5226, turn right when able, contact ground point niner, good day.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-11",
  },
  {
    id: "atc-4-r16",
    level: 4,
    kind: "real",
    transcript: "Flagship 2933, turn left when able, contact ground point niner, good day.",
    source:
      "FAA public-domain ATC recording · Raleigh-Durham (RDU) Tower, local control, 2013-11-12 · origin rdu-twr-12",
  },
  {
    id: "atc-4-r17",
    level: 4,
    kind: "real",
    transcript: "WestJet 1422, contact SoCal Approach 132, make that Los Angeles Center 132.6.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-01",
  },
  {
    id: "atc-4-r18",
    level: 4,
    kind: "real",
    transcript: "Options 827, descend and maintain flight level 210.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-06",
  },
  {
    id: "atc-4-r19",
    level: 4,
    kind: "real",
    transcript: "Options 827, contact SoCal Approach 127.4, good day.",
    source:
      "FAA public-domain ATC recording · Los Angeles ARTCC (ZLA), sectors 26/13, 2010-10-20 · origin zla-08",
  },
  {
    id: "atc-4-r20",
    level: 4,
    kind: "real",
    transcript: "128 Alpha Bravo, reset transponder, squawk 4627.",
    source:
      "FAA public-domain ATC recording · New York ARTCC (ZNY), sector R26, 2010-06-23 · origin zny-02",
  },
  {
    id: "atc-5-r01",
    level: 5,
    kind: "real",
    transcript:
      "47 Charlie, once you get on taxiway Lima, I want you to make a left turn on Tango 5, that's about 3,000 feet down, left at T5 and cross 31.",
    source:
      "FAA public-domain ATC recording · Nashville (BNA) Tower, ground control, 2015-12-15 · origin bna-gnd-01",
  },
];

export function atcAudioUrl(id: string): string {
  return `/audio/atc/${id}.mp3`;
}

/** URL del audio de una entrada (las reales pueden traer la suya). */
export function atcEntryAudio(e: AtcBankEntry): string {
  return (isRealAtc(e) && e.audio) || atcAudioUrl(e.id);
}

/** Hash FNV-1a de 32 bits (estable entre plataformas). */
export function atcHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Proporción de transmisiones degradadas por nivel y rango de intensidad
 * (0-1): nivel 3 ligera, nivel 4 media, nivel 5 media-fuerte.
 */
export const ATC_DEGRADE_SCHEDULE: Record<
  EnglishLevel,
  { share: number; min: number; max: number }
> = {
  1: { share: 0, min: 0, max: 0 },
  2: { share: 0, min: 0, max: 0 },
  3: { share: 0.35, min: 0.25, max: 0.4 },
  4: { share: 0.55, min: 0.45, max: 0.6 },
  5: { share: 0.7, min: 0.6, max: 0.8 },
};

/**
 * Intensidad de degradación de radio (0 = limpia) para una transmisión de IA,
 * determinista por id. Las grabaciones reales y los niveles 1-2 devuelven 0.
 */
export function atcDegrade(id: string, level: EnglishLevel, kind: "ai" | "real" = "ai"): number {
  const rule = ATC_DEGRADE_SCHEDULE[level];
  if (kind === "real" || !rule || rule.share <= 0) return 0;
  const h = atcHash(`degrade:${id}`);
  if ((h % 10000) / 10000 >= rule.share) return 0;
  const t = (Math.floor(h / 10000) % 1000) / 999;
  return Math.round((rule.min + (rule.max - rule.min) * t) * 100) / 100;
}

/** Semilla del ruido de radio de una transmisión (repetirla suena igual). */
export function atcDegradeSeed(id: string): number {
  return atcHash(`radio:${id}`) || 1;
}
