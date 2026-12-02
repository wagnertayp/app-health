---
name: User access policy
description: User-approved role permissions and preservation of the existing password login
---

The system has Administrador, Colaborador and Estagiário. The user explicitly chose operational create/edit access for both Colaboradores and Estagiários, without financial or system-administration access. Do not assume interns must be read-only because of the role's name.

**Why:** The user chose “Operação sem financeiro” for collaborators and “Criar e editar dados operacionais” for interns. Existing local email/password access and the current administrator must remain usable.

**How to apply:** Preserve this baseline when adding operational modules; decide deliberately whether a new endpoint is operational or administrative. Do not grant all authenticated accounts administrative access or silently switch authentication providers.
