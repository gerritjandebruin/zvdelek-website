import { describe, expect, it } from "vitest";
import echteConfig from "../seizoen.json" with { type: "json" };
import {
  controleerKeuze, dagSoort, dienstDagen, magZelfWijzigen, plusDagen, ruilFout, telKeuze, vandaag, zelfdeSoort,
} from "../public/regels.js";

// Vaste testconfig, los van het echte seizoen, zodat de tests niet breken als
// seizoen.json voor een nieuw jaar wordt aangepast.
const config = {
  jaar: 2027,
  seizoen: { van: "2027-04-17", tot: "2027-09-27" },
  feestdagen: { "2027-04-27": "Koningsdag", "2027-05-06": "Hemelvaartsdag", "2027-05-16": "Eerste Pinksterdag" },
  geenDienst: { "2027-06-12": "Clubfeest" },
  tijden: { weekend: { van: "16:00", tot: "21:00" }, doordeweeks: { van: "19:00", tot: "21:00" } },
  pakketten: [
    { id: "a", naam: "2 weekend + 1 doordeweeks", weekend: 2, doordeweeks: 1 },
    { id: "b", naam: "1 weekend + 4 doordeweeks", weekend: 1, doordeweeks: 4 },
    { id: "c", naam: "6 doordeweeks", weekend: 0, doordeweeks: 6 },
  ],
  wijzigenTotDagenVooraf: 14,
};

// Za 17 apr, zo 18 apr, Koningsdag di 27 apr; doordeweeks ma 19 t/m vr 23 apr, ma 26 apr.
const WE = ["2027-04-17", "2027-04-18", "2027-04-27"];
const DW = ["2027-04-19", "2027-04-20", "2027-04-21", "2027-04-22", "2027-04-23", "2027-04-26"];

describe("dagSoort", () => {
  it("zaterdag en zondag zijn weekend", () => {
    expect(dagSoort("2027-04-17", config)).toBe("weekend");
    expect(dagSoort("2027-04-18", config)).toBe("weekend");
  });
  it("vrijdag is doordeweeks", () => expect(dagSoort("2027-04-23", config)).toBe("doordeweeks"));
  it("een feestdag door de week telt als weekend", () => {
    expect(dagSoort("2027-04-27", config)).toBe("weekend");
    expect(dagSoort("2027-05-06", config)).toBe("weekend");
  });
});

describe("dienstDagen", () => {
  const dagen = dienstDagen(config);
  it("loopt van begin t/m eind van het seizoen", () => {
    expect(dagen[0].datum).toBe("2027-04-17");
    expect(dagen.at(-1).datum).toBe("2027-09-27");
  });
  it("slaat geenDienst over", () => {
    expect(dagen.some((d) => d.datum === "2027-06-12")).toBe(false);
    expect(dagen.length).toBe(164 - 1);
  });
  it("geeft de juiste tijden per soort", () => {
    expect(dagen.find((d) => d.datum === "2027-04-17")).toMatchObject({ van: "16:00", tot: "21:00" });
    expect(dagen.find((d) => d.datum === "2027-04-19")).toMatchObject({ van: "19:00", tot: "21:00" });
    expect(dagen.find((d) => d.datum === "2027-04-27")).toMatchObject({ van: "16:00", feestdag: "Koningsdag" });
  });
});

describe("controleerKeuze: geldige pakketten", () => {
  it("pakket a: 2 weekend + 1 doordeweeks", () => {
    expect(controleerKeuze("a", [WE[0], WE[1], DW[0]], config).ok).toBe(true);
  });
  it("pakket a met een feestdag als weekenddag", () => {
    expect(controleerKeuze("a", ["2027-04-27", "2027-05-06", DW[0]], config).ok).toBe(true);
  });
  it("pakket b: 1 weekend + 4 doordeweeks", () => {
    expect(controleerKeuze("b", [WE[2], ...DW.slice(0, 4)], config).ok).toBe(true);
  });
  it("pakket c: 6 doordeweeks", () => {
    expect(controleerKeuze("c", DW, config).ok).toBe(true);
  });
  it("volgorde van de datums maakt niet uit", () => {
    expect(controleerKeuze("a", [DW[0], WE[1], WE[0]], config).ok).toBe(true);
  });
});

describe("controleerKeuze: onvolledig of te veel", () => {
  it("te weinig dagen", () => {
    const r = controleerKeuze("a", [WE[0], DW[0]], config);
    expect(r.ok).toBe(false);
    expect(r.fouten[0]).toMatch(/2 weekend/);
  });
  it("te veel dagen", () => expect(controleerKeuze("c", [...DW, "2027-04-28"], config).ok).toBe(false));
  it("juiste aantal maar verkeerde verdeling", () => {
    expect(controleerKeuze("a", [WE[0], DW[0], DW[1]], config).ok).toBe(false);
  });
  it("pakket c accepteert geen weekenddag", () => {
    expect(controleerKeuze("c", [WE[0], ...DW.slice(0, 5)], config).ok).toBe(false);
  });
  it("lege keuze", () => expect(controleerKeuze("b", [], config).ok).toBe(false));
});

describe("controleerKeuze: ongeldige invoer", () => {
  it("onbekend pakket", () => expect(controleerKeuze("x", DW, config).fouten).toEqual(["Kies een pakket."]));
  it("datums geen lijst", () => expect(controleerKeuze("c", "2027-04-19", config).ok).toBe(false));
  it("dubbele datum", () => {
    const r = controleerKeuze("a", [WE[0], WE[0], DW[0]], config);
    expect(r.ok).toBe(false);
    expect(r.fouten.join()).toMatch(/dubbel/);
  });
  it("datum buiten het seizoen", () => {
    expect(controleerKeuze("a", ["2027-04-10", WE[0], DW[0]], config).ok).toBe(false);
    expect(controleerKeuze("a", ["2027-10-02", WE[0], DW[0]], config).ok).toBe(false);
  });
  it("datum waarop geen dienst is", () => {
    expect(controleerKeuze("a", ["2027-06-12", WE[0], DW[0]], config).ok).toBe(false);
  });
  it("onzin als datum", () => expect(controleerKeuze("a", ["morgen", WE[0], DW[0]], config).ok).toBe(false));
});

describe("controleerKeuze: bezet en verleden", () => {
  it("een al geboekte datum mag niet", () => {
    const r = controleerKeuze("a", [WE[0], WE[1], DW[0]], config, { bezet: new Set([WE[1]]) });
    expect(r.ok).toBe(false);
    expect(r.fouten.join()).toMatch(/iemand anders/);
  });
  it("vandaag en eerder mogen niet", () => {
    expect(controleerKeuze("a", [WE[0], WE[1], DW[0]], config, { vandaag: "2027-04-17" }).ok).toBe(false);
    expect(controleerKeuze("a", [WE[1], WE[2], DW[0]], config, { vandaag: "2027-04-17" }).ok).toBe(true);
  });
});

describe("telKeuze", () => {
  it("telt per soort", () => expect(telKeuze([WE[0], WE[2], DW[0]], config)).toEqual({ weekend: 2, doordeweeks: 1 }));
});

describe("magZelfWijzigen", () => {
  const datums = ["2027-05-01", "2027-06-01", "2027-07-01"];
  it("kan tot 14 dagen voor de eerste dienst", () => {
    expect(magZelfWijzigen(datums, "2027-04-17", config)).toBe(true);
    expect(magZelfWijzigen(datums, "2027-04-18", config)).toBe(false);
  });
  it("kijkt naar de vroegste datum, ook als de lijst ongesorteerd is", () => {
    expect(magZelfWijzigen(["2027-07-01", "2027-05-01"], "2027-04-18", config)).toBe(false);
  });
  it("zonder diensten mag het altijd", () => expect(magZelfWijzigen([], "2027-09-01", config)).toBe(true));
});

describe("zelfdeSoort (ruilen en verplaatsen)", () => {
  it("weekend met feestdag mag", () => expect(zelfdeSoort(WE[0], "2027-04-27", config)).toBe(true));
  it("weekend met doordeweeks niet", () => expect(zelfdeSoort(WE[0], DW[0], config)).toBe(false));
});

describe("ruilFout (ruilen en verplaatsen door leden)", () => {
  const nu = "2027-04-16";
  it("weekend met weekend mag", () => expect(ruilFout(WE[0], WE[1], config, nu)).toBeNull());
  it("weekend met feestdag mag", () => expect(ruilFout(WE[0], "2027-04-27", config, nu)).toBeNull());
  it("doordeweeks met doordeweeks mag", () => expect(ruilFout(DW[0], DW[3], config, nu)).toBeNull());
  it("weekend met doordeweeks niet", () => expect(ruilFout(WE[0], DW[0], config, nu)).toMatch(/dezelfde soort/));
  it("dezelfde datum niet", () => expect(ruilFout(WE[0], WE[0], config, nu)).toMatch(/verschillende/));
  it("een dienst die al geweest is of vandaag is niet", () => {
    expect(ruilFout(WE[0], WE[1], config, "2027-04-17")).toMatch(/nog moeten komen/);
    expect(ruilFout(WE[1], WE[2], config, "2027-04-17")).toBeNull();
  });
  it("buiten het seizoen of op een dag zonder dienst niet", () => {
    expect(ruilFout(WE[0], "2027-10-02", config, nu)).toMatch(/geen dienst/);
    expect(ruilFout("2027-06-13", "2027-06-12", config, nu)).toMatch(/geen dienst/);
  });
});

describe("hulpfuncties", () => {
  it("plusDagen over de maandgrens en zomertijd", () => {
    expect(plusDagen("2027-03-27", 2)).toBe("2027-03-29");
    expect(plusDagen("2027-04-30", 1)).toBe("2027-05-01");
  });
  it("vandaag is in Nederlandse tijd", () => {
    expect(vandaag(new Date("2027-06-30T22:30:00Z"))).toBe("2027-07-01");
  });
});

describe("seizoen.json", () => {
  it("is consistent", () => {
    const c = echteConfig;
    expect(c.seizoen.van < c.seizoen.tot).toBe(true);
    expect(c.seizoen.van.slice(0, 4)).toBe(String(c.jaar));
    for (const d of Object.keys(c.feestdagen)) expect(d.slice(0, 4)).toBe(String(c.jaar));
    for (const p of c.pakketten) expect(p.weekend + p.doordeweeks).toBeGreaterThan(0);
    expect(new Set(c.pakketten.map((p) => p.id)).size).toBe(c.pakketten.length);
    expect(dienstDagen(c).length).toBeGreaterThan(100);
  });
});
