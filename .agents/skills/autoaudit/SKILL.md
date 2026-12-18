---
name: autoaudit
description: Automated syntax, integrity, glossary/signing engine, dual-theme WCAG AA contrast, and responsive overflow audit for Viva Surdo / kuzayIA Signer and web projects.
---

# AutoAudit Skill

Use this skill whenever you need to run a full automated quality & visual audit after code or UI edits.

## Checklist
1. **Syntax verification** (`node --check` on all edited `.js` files).
2. **Integrity & Engine tests**:
   - `node tools/integridade-test.cjs` (HTML/SW version sync, route count, glossary & LGA coverage, safe fetch allowlist).
   - `node tools/engine-test.cjs` (glossing & lemmatization sanity).
3. **Platform packaging** (if `app/` or `extension/` changed):
   - `node tools/package-platforms.cjs` (syncs `android/.build/web/app` and rebuilds `app/extensao/agatha-signer.zip`).
4. **Dual-Theme WCAG AA & Overflow Audit** across Desktop (`1280×800`) and Mobile (`390×844`) in both `claro` (Light) and `escuro` (Dark):
   ```powershell
   foreach ($m in @(
     @{ w=1280; h=800; t="claro"; p=8131 },
     @{ w=1280; h=800; t="escuro"; p=8132 },
     @{ w=390; h=844; t="claro"; p=8133 },
     @{ w=390; h=844; t="escuro"; p=8134 }
   )) {
     node tools/auditoria-visual.cjs --rotas=/,/cursos,/video,/dicionario --largura=$($m.w) --altura=$($m.h) --tema=$($m.t) --porta=$($m.p)
     if ($LASTEXITCODE -ne 0) { throw "Audit failed for $($m.w)x$($m.h) $($m.t)" }
   }
   ```
5. **Fix & Re-run**: If any contrast (<4.5:1), touch-target, or horizontal overflow failure is reported, fix the CSS/DOM immediately and re-run until all 4 audit modes pass with `0 com problemas`.
