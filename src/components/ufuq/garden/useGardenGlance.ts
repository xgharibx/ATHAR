/** Keeps the glance of the garden behind the page (gardenInk.ts) in step with its light, its size and its trees. */
import * as React from "react";
import { GLANCE, readGlance, showGlance } from "@/components/ufuq/garden/gardenInk";
import { hourKey, type HourBlend } from "@/components/ufuq/garden/gardenHours";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { orchardKey, type Orchard } from "@/components/ufuq/garden/orchard";
import { orderLight } from "@/components/ufuq/garden/paintOrders";
import { paintShop } from "@/components/ufuq/garden/paintShop";

type Sight = { hour: HourBlend; orchard: Orchard; dates: boolean; fruit: boolean; live: boolean };

/**
 * `on`: words stand on the garden that must choose their ink. `there`: it can be seen; until then only the sky is
 * behind them. `apart`: only a worker may paint the glance, and never the page itself.
 */
export function useGardenGlance({ on, there, apart }: { on: boolean; there: boolean; apart: boolean }, { hour, orchard, dates, fruit, live }: Sight) {
  const [screen, setScreen] = React.useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  React.useEffect(() => {
    const resize = () => setScreen((was) => {
      const { innerWidth: w, innerHeight: h } = window;
      // The on-screen keyboard shrinks the window, and the garden stays as it is.
      return w === was.w && (h === was.h || (h < was.h && h > was.h * 0.55)) ? was : { w, h };
    });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const light = orderLight(hour);
  const key = `glance:${screen.w}x${screen.h}:${hourKey(hour)}:${light.moon}:${orchardKey(orchard)}:${dates}:${fruit}:${live}`;
  React.useEffect(() => {
    const shop = on ? paintShop() : null;
    if (!shop || (apart && !shop.apart)) return;
    const who = {};
    const look = () => {
      const image = shop.get(key, who, () => ({ what: "glance", light, screen: { ...screen, dpr: 1 / GLANCE }, orchard, dates, fruit, live }));
      if (image === undefined) return;
      off();
      if (!image || !there) return;
      // The sky low over the garden, where the trees stand before it: the edge that some words have is of its colour.
      document.documentElement.style.setProperty("--u-ink-edge", sceneLight(light.hour, light.moon).sky[3]![1]);
      showGlance(readGlance(image));
    };
    const off = shop.onCome(look);
    look();
    return () => {
      off();
      shop.forget(who);
    };
  }, [on, there, apart, key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key says all that the order does
  const wanted = on && there;
  React.useEffect(() => (wanted ? () => showGlance(null) : undefined), [wanted]);
}
