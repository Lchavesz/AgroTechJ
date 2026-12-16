import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isOriginAllowed } from "../src/config/cors";

describe("Configuração de CORS", () => {
  it("permite qualquer origem quando CORS_ORIGIN está vazio ou '*'", () => {
    assert.equal(isOriginAllowed("https://agrotech.vercel.app", undefined), true);
    assert.equal(isOriginAllowed("https://agrotech.vercel.app", ""), true);
    assert.equal(isOriginAllowed("https://agrotech.vercel.app", "*"), true);
  });

  it("permite requisições sem cabeçalho Origin (healthcheck / IoT / curl)", () => {
    assert.equal(isOriginAllowed(undefined, "https://agrotech.vercel.app"), true);
  });

  it("permite origens exatas e múltiplas separadas por vírgula ignorando barra final", () => {
    const allowed = "https://agrotech.vercel.app/, http://localhost:5173";
    assert.equal(isOriginAllowed("https://agrotech.vercel.app", allowed), true);
    assert.equal(isOriginAllowed("http://localhost:5173", allowed), true);
    assert.equal(isOriginAllowed("https://outro-site.com", allowed), false);
  });

  it("permite domínios de preview da Vercel via curinga", () => {
    const allowed = "https://agrotech.vercel.app,https://*.vercel.app";
    assert.equal(isOriginAllowed("https://agrotech-git-main-user.vercel.app", allowed), true);
    assert.equal(isOriginAllowed("https://evil.com/fake.vercel.app", allowed), false);
    assert.equal(isOriginAllowed("https://evil.com", allowed), false);
  });
});
