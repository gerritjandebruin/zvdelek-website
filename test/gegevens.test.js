import { describe, expect, it } from "vitest";
import { adresTekst, controleerAdres, mailFout, naamFout, normaalMail, normaalPostcode } from "../public/gegevens.js";

describe("mail", () => {
  it("normaliseert hoofdletters en spaties", () => expect(normaalMail("  Anna@Example.COM ")).toBe("anna@example.com"));
  it("accepteert een gewoon adres", () => expect(mailFout("anna@example.com")).toBeNull());
  it("weigert leeg en onzin", () => {
    expect(mailFout("")).toMatch(/Vul/);
    expect(mailFout("anna@")).toMatch(/geldig/);
    expect(mailFout("anna example.com")).toMatch(/geldig/);
  });
});

describe("naam", () => {
  it("weigert leeg", () => expect(naamFout("  ")).toMatch(/Vul/));
  it("weigert te lang", () => expect(naamFout("x".repeat(81))).toMatch(/lang/));
  it("accepteert een naam", () => expect(naamFout("Anna de Vries")).toBeNull());
});

describe("adres", () => {
  it("zet een Nederlandse postcode goed", () => {
    expect(normaalPostcode("3431aa")).toBe("3431 AA");
    expect(normaalPostcode("3431  aa")).toBe("3431 AA");
  });
  it("laat een buitenlandse postcode staan", () => {
    expect(normaalPostcode("B-2000")).toBe("B-2000");
    expect(controleerAdres({ straat: "Meir", huisnummer: "1", postcode: "2000", plaats: "Antwerpen" }).fouten).toEqual([]);
  });
  it("accepteert een volledig adres en schoont op", () => {
    const r = controleerAdres({ straat: " Lekboulevard ", huisnummer: "31", postcode: "3433zz", plaats: "Nieuwegein" });
    expect(r.fouten).toEqual([]);
    expect(r.adres).toEqual({ straat: "Lekboulevard", huisnummer: "31", postcode: "3433 ZZ", plaats: "Nieuwegein" });
    expect(adresTekst(r.adres)).toBe("Lekboulevard 31, 3433 ZZ Nieuwegein");
  });
  it("meldt ontbrekende velden", () => {
    expect(controleerAdres({ straat: "A", huisnummer: "", postcode: "", plaats: "" }).fouten).toHaveLength(3);
  });
  it("weigert een halve Nederlandse postcode", () => {
    expect(controleerAdres({ straat: "A", huisnummer: "1", postcode: "3431 A", plaats: "B" }).fouten.join()).toMatch(/vier cijfers/);
  });
});
