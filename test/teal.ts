/**
 * render() on the Teal theme (lightTheme). Most tests were written against
 * Teal's numbers (its colors, its 14 px body, its compact list rows), from
 * before the system theme became the default; they render with Teal by name
 * here, so the default can change without rewriting them. A test can still
 * pass its own theme. Tests of the default itself import render from
 * src/testing.
 */
import { lightTheme } from "../src/theme";
import { render as renderDefault, type RenderOptions, type Rendered } from "../src/testing";

export function render(spec: string, opts: RenderOptions = {}): Rendered {
  return renderDefault(spec, { theme: lightTheme, ...opts });
}
