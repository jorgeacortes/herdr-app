import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

// Render the shipped pane header against a recording Element, without a window or a core.
type Handler = (event: unknown, cx: unknown) => void;
class Element {
  nodes: Element[] = [];
  calls: Record<string, unknown[]> = {};
  findById(id: string): Element | undefined {
    if (this.calls.id?.[0] === id) return this;
    for (const child of this.nodes) {
      const found = child?.findById?.(id);
      if (found) return found;
    }
  }
  constructor() {
    const proxy: Element = new Proxy(this, {
      get: (target, key: string) => key in target ? Reflect.get(target, key) : (...args: unknown[]) => {
        if (key === "child") target.nodes.push(args[0] as Element);
        else if (key === "children") target.nodes.push(...(args[0] as Element[]));
        else if (key === "when") { if (args[0]) (args[1] as (el: Element) => void)(proxy); }
        else target.calls[key] = args;
        return proxy;
      },
    });
    return proxy;
  }
}

const source = await readFile(new URL("../defaults/mods/pane/main.js", import.meta.url), "utf8");
const element = () => new Element();

function render(scroll: unknown) {
  const commands: [string, unknown][] = [];
  const values: Record<string, unknown> = {
    View: class {}, div: element, svg: element, image: element, h_flex: element,
    panes: () => [{ pane: "p1", terminal: "t1", tab: "a", title: "sh", name: null, cwd: "/tmp", status: null, program: {}, zoomed: false, scroll }],
    props: () => ({ pane: "p1", terminal: "t1" }),
    run: (command: string, args: unknown) => { commands.push([command, args]); },
    theme: () => new Proxy({}, { get: () => "#000000" }), home: () => "/home/u", layout: () => null,
  };
  const Pane = new Function(...Object.keys(values), source.replace(/^import .*;\n/gm, "").replace("export default class Pane", "return class Pane"))(...Object.values(values));
  const view = new Pane();
  view.init();
  const root = view.render({}) as Element;
  return { root, commands, indicator: root.findById("ph-bottom-p1") };
}

const scrolled = (from_bottom: number) => ({ total: 500, offset: 400 - from_bottom, len: 100, from_bottom });

test("pane header shows no scroll indicator at the live screen", () => {
  for (const scroll of [undefined, null, scrolled(0)]) expect(render(scroll).indicator).toBeUndefined();
});

test("pane header shows an arrow, without a count, for a scrolled-up view", () => {
  const { indicator } = render(scrolled(37));
  expect(indicator).toBeDefined();
  expect(indicator!.nodes).toEqual(["↓"] as unknown as Element[]);
});

test("the scroll indicator scrolls that terminal to the bottom and stops the header click", () => {
  const { indicator, commands } = render(scrolled(5));
  let stopped = 0;
  (indicator!.calls.on_click[0] as Handler)({}, { stop_propagation: () => { stopped++; } });
  expect(commands).toEqual([["terminal.scroll", { to: "bottom", terminal: "t1" }]]);
  expect(stopped).toBe(1);
});
