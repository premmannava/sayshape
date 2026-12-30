import type { ComponentDef } from "../component";
import { chart } from "./chart";
import { table, tableColumn } from "./table";
import { chartLine, chartRule, chartBand, chartNote } from "./chart-layers";
import { select } from "./select";
import { datePicker } from "./date-picker";
import { avatar, badge, code, icon, progress, stat, text } from "./content";
import { empty, skeleton } from "./feedback";
import { button, check, input, link, radio, rating, slider, stepper, switchToggle } from "./input";
import { accordion, card, column, divider, each, grid, list, listItem, row, spacer, overlap } from "./layout";
import { image } from "./media";
import { qr } from "./qr";
import { breadcrumb, pagination, screen, tab, tabs } from "./navigation";
import { callout } from "./callout";
import { step, timeline } from "./timeline";
import { segmented } from "./segmented";
import { carousel } from "./carousel";
import { compare, compareRow } from "./compare";
import { meter } from "./meter";
import { detail, details } from "./details";
import { schedule } from "./schedule";
import { board } from "./board";
import { tree } from "./tree";
import { flow } from "./flow";
import { tile } from "./tile";
import { scroll } from "./scroll";
import { dialog } from "./dialog";
import { menu, menuItem } from "./menu";
import { design } from "./design/design";
import { infographic, part } from "./infographic/infographic";
import { deck } from "./slides/deck";
import { slide } from "./slides/slide";

export {
  column, row, overlap, grid, card, list, listItem, accordion, divider, spacer, each, timeline, step, carousel,
  text, image, code, badge, avatar, callout, icon,
  stat, rating, chart, chartLine, chartRule, chartBand, chartNote, meter, table, tableColumn, compare, compareRow, details, detail,
  button, link, check, switchToggle, radio, select, datePicker, stepper, slider, input, segmented,
  screen, tabs, tab, breadcrumb, pagination,
  progress, skeleton, empty,
  schedule,
  board,
  tree,
  flow,
  tile,
  scroll,
  dialog,
  menu,
  menuItem,
  deck,
  design, infographic, part,
  slide,
  qr,
};

/** The built-in components (everything except the opt-in scenes and devices). */
export const coreComponents: ComponentDef[] = [
  column, row, overlap, grid, card, list, listItem, accordion, divider, spacer, each, timeline, step, carousel,
  text, image, code, badge, avatar, callout, icon,
  stat, rating, chart, chartLine, chartRule, chartBand, chartNote, meter, table, tableColumn, compare, compareRow, details, detail,
  button, link, check, switchToggle, radio, select, datePicker, stepper, slider, input, segmented,
  screen, tabs, tab, breadcrumb, pagination,
  progress, skeleton, empty,
  schedule,
  board,
  tree,
  flow,
  tile,
  scroll,
  dialog,
  menu,
  menuItem,
  deck,
  design, infographic, part,
  slide,
  qr,
];
