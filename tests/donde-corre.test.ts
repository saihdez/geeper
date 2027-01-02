import { describe, expect, it } from "vitest";
import { dondeCorre, nombreDondeCorre } from "@/lib/donde-corre";

describe("qué Geeper es", () => {
  const sinRepo = () => false;
  it("la app instalada dice su sistema", () => {
    expect(dondeCorre({ GEEPER_ESCRITORIO: "1", GEEPER_REPO: "C:\\Geeper\\resources\\app" }, "win32", sinRepo)).toBe("windows");
    expect(dondeCorre({ GEEPER_ESCRITORIO: "1", GEEPER_REPO: "/tmp/app" }, "linux", sinRepo)).toBe("linux");
    expect(dondeCorre({ GEEPER_ESCRITORIO: "1" }, "darwin", sinRepo)).toBe("mac");
  });
  it("Geeper en vivo (desde el repo, aunque use el entorno de la app) y la web", () => {
    expect(dondeCorre({ GEEPER_ESCRITORIO: "1", GEEPER_REPO: "/home/x/geeper" }, "linux", () => true)).toBe("en-vivo");
    expect(dondeCorre({}, "linux", sinRepo)).toBe("en-vivo");
    expect(dondeCorre({ NEXT_PUBLIC_GEEPER_WEB: "1" }, "linux", sinRepo)).toBeNull();
    expect(nombreDondeCorre("en-vivo", "En vivo")).toBe("En vivo");
    expect(nombreDondeCorre("windows", "En vivo")).toBe("Windows");
  });
});
