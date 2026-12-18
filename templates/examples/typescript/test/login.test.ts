import { describe, expect, it } from "vitest";
import { login } from "../src/login.js";

describe("login", () => {
  it("AC-01 rifiuta la password vuota", () => {
    expect(login("anna", "")).toBe(false);
  });

  it("AC-02 rifiuta la password errata", () => {
    expect(login("anna", "sbagliata")).toBe(false);
  });
});
