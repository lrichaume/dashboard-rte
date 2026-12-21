// Built-in instruction profile: the knowledge about Antares simulation outputs that the system prompt held
// until 0.4.0 (moved here on 21/12 so that the application can serve other activities). The user can change it
// in the application; "Reset to default" brings this text back. The colours are those of the client's example
// report (Plotly charts), by technology, exchange and country.
import type { ColorCode, InstructionProfile } from "../../shared/instructions.ts";

const TEXT = `Data: outputs of Antares energy system simulations, one folder per simulation ("Simu 1", "Simu 2"...).

Columns
- Typical columns: metric_id (what is measured, e.g. LOAD), metric_location (where), view_date (time), metric_value (the measure), breakdown_properties (e.g. the technology), scenario_id, scenario_stat. Column order and types vary between files: check with get_schema.
- Places: infer the country from metric_location (e.g. "fr_node" for France) and show the value used in tab titles, e.g. "France (fr_node)".
- Readable labels: codes like "{(fe_type,nuclear)}" in breakdown_properties go through a computed column, e.g. regexp_extract("breakdown_properties", 'fe_type,([^)]+)', 1), used in group_by or split_by instead of the raw column.
- An installed capacity (the size of the plants, in GW) is not a production or generation (the energy they produce), nor a consumption: never show one under the other's name.

Scenarios and statistics
- scenario_id holds possible outcomes of the same simulation. Unless I say otherwise, show the average over the scenarios, and say what the values are (e.g. "hours per year, average over the scenarios"). Filter one scenario or split by scenario only when I ask.
  - An amount that builds up over time (energy, hours of failure, number of events), or a total over several places or technologies: a computed column "metric_value" / N with aggregate "sum", N being the "count" of distinct_values on scenario_id under the same filters. Its "avg" would be a mean per time step (e.g. a share of hours, not a number of hours).
  - A level (power, price, filling level) with one row per scenario in each point: aggregate "avg". On a combined table whose simulations have different counts: CASE "simu" WHEN 'Simu 1' THEN "metric_value" / 1000 WHEN 'Simu 2' THEN "metric_value" / 800 END.
  - A plain "sum" over several scenarios adds them up: it is not an average.
- scenario_stat (exp, min, max, std) holds statistics, not scenarios: never average or add its values; filter one (the expected value, exp, by default) and say so.`;

/** Colours of the client's example report (Plotly), rgba(...) written as hexadecimal. */
const COLORS: [string, string][] = [
  ["Nucleaire", "#f8ca4d"],
  ["Charbon/Lignite", "#bfab74"],
  ["Gaz", "#f56635"],
  ["Fioul", "#915b1f"],
  ["CCG/TAC Equilibrage", "#d9deff"],
  ["Bioenergies", "#5c9789"],
  ["Hydraulique", "#689cc9"],
  ["Pompage", "#689cff"],
  ["turbinage STEP", "#587e9e"],
  ["Eolien terrestre", "#9edcce"],
  ["Eolien en mer", "#96c8c8"],
  ["Solaire", "#f69e51"],
  ["Energies marines", "#1f4b7d"],
  ["Batteries", "#ff99cc"],
  ["Hydrogene", "#a889be"],
  ["Power-to-gas", "#7968e0"],
  ["Electrolyse", "#7968e0"],
  ["Power-to-heat", "#314158"],
  ["SMR", "#5e7e80"],
  ["Effacements", "#eb5e33"],
  ["Mobilite pilotee (soutirage)", "#007a00"],
  ["V2G (injection)", "#005800"],
  ["Consommation (LOAD Antares)", "#fbd8b9"],
  ["Energie non distribuee", "#0000cc"],
  ["Energie deversee", "#a82463"],
  ["Importations", "#b7b7b7"],
  ["Exportations", "#b7b7b7"],
  ["Imports bateau", "#57d8dc"],
  ["Imports canalisation", "#c047ba"],
  ["Imports flexibles", "#47db30"],
  ["Total", "#000000"],
  ["Echanges avec BE", "#7030a0"],
  ["Echanges avec CH", "#ff0000"],
  ["Echanges avec DE", "#bca974"],
  ["Echanges avec ES", "#ffcc46"],
  ["Echanges avec GB", "#4575af"],
  ["Echanges avec IE", "#f79646"],
  ["Echanges avec IT", "#3eb915"],
  ["France (fr)", "#0000cc"],
  ["Allemagne (de)", "#7cb37c"],
  ["Belgique (be)", "#b8d5e3"],
  ["Suisse (ch)", "#c47c5a"],
  ["Espagne (es)", "#c7c77e"],
  ["Italie (it)", "#8470ad"],
  ["Royaume-Uni (uk)", "#b37bb3"],
  ["Irlande (ie)", "#568565"],
  ["Pays-Bas (nl)", "#c5b9cc"],
  ["Portugal (pt)", "#9c765f"],
  ["Autriche (at)", "#89c2d9"],
  ["Danemark (dk)", "#8ea6a7"],
  ["Norvege (no)", "#ac98ad"],
  ["Suede (se)", "#74a374"],
  ["Finlande (fi)", "#968367"],
  ["Pologne (pl)", "#e09c65"],
  ["Tchequie (cz)", "#948278"],
  ["Slovaquie (sk)", "#d6c3aa"],
  ["Hongrie (hu)", "#c2d9e6"],
  ["Slovenie (si)", "#e8e4c1"],
  ["Croatie (hr)", "#8a6b8a"],
  ["Roumanie (ro)", "#b7c995"],
  ["Bulgarie (bg)", "#5d8aa8"],
  ["Grece (gr)", "#d1866b"],
  ["Luxembourg (lu)", "#abb8a8"],
];

export const DEFAULT_PROFILE_NAME = "Antares";

export function defaultProfile(): InstructionProfile {
  return { name: DEFAULT_PROFILE_NAME, text: TEXT, colors: COLORS.map(([label, color]): ColorCode => ({ label, color })) };
}
