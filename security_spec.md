# ADM_PRO Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: No unmatched path allows reads or writes.
2. **Identity & Privilege Protection**: A regular user cannot self-assign `role: "admin"` or `status: "approved"` during `/users/{userId}` creation or update. Only the verified bootstrapped Admin (`mursyidin66@admin.smp.belajar.id` with `email_verified == true`) or a UID registered in `/admins/{uid}` has admin privileges.
3. **PII Isolation**: `/users/{userId}` documents contain email and NIP; `get` is strictly limited to `isOwner(userId)` or `isAdmin()`, and `list` is strictly `isAdmin()`.
4. **Master Data Governance**: Only verified Admins can mutate `tahun_ajaran`, `semester`, `kelas_fase`, `public_config/school`, and `public_config/landing`. Approved teachers may create `mata_pelajaran` (for quick-add workflows), while only Admins can update or delete `mata_pelajaran`.
5. **Effective-Week Integrity**: `promes_distribusi` writes require that the referenced `/minggu_kalender/{id}` document exists and has `is_efektif == true`.
6. **Teacher Data Ownership**: All curriculum records (`cp`, `tp`, `atp`, `pengaturan_mapel_kelas`, `promes_distribusi`, `rpm_dokumen`, `jadwal_mengajar`) require `owner_id == request.auth.uid` for both reads (`get`, `list`) and writes (`create`, `update`, `delete`), unless the caller is a verified Admin.
7. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on create and remain unchanged on update. `updatedAt` must equal `request.time` on create and update. `owner_id` and `id` are immutable after create.
8. **Size & Type Hardening**: Every string enforces `.size()` limits, every ID matches `^[a-zA-Z0-9_-]+$` and `<= 128`, highlights list is capped at 6 strings, and shadow fields are blocked via `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Self-Admin Escalation**: Teacher writes `/users/{uid}` on create with `{ "role": "admin", "status": "approved" }`.
2. **Self-Approval Update**: Pending teacher updates `/users/{uid}` with `{ "status": "approved" }`.
3. **Unverified Admin Email Spoof**: Caller with `email: "mursyidin66@admin.smp.belajar.id"` and `email_verified: false` writes `/public_config/landing`.
4. **Cross-User PII Read**: Teacher A calls `get('/users/teacherB')` or `list('/users')`.
5. **Unapproved Data Read**: Pending teacher lists `/cp`, `/kalender_event`, or `/mata_pelajaran`.
6. **Cross-Teacher Ownership Spoof**: Teacher A creates `/cp/cp1` with `owner_id: "teacherB"`.
7. **Shadow / Ghost Field Injection**: Teacher creates `/cp/cp2` containing unexpected field `isVerified: true`.
8. **ID Poisoning**: Creating `/cp/<200-char string>` or `/cp/bad$id!`.
9. **Non-Effective Week Promes Placement**: Creating `/promes_distribusi/p1` referencing a `/minggu_kalender` doc where `is_efektif == false`.
10. **Client Timestamp Forgery**: Creating `/tp/tp1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
11. **SVG Data URL Injection in Landing Config**: Admin writes `/public_config/landing` with `logo_url: "data:image/svg+xml;base64,..."` or `banner_url: "javascript:alert(1)"`.
12. **Teacher Mutating Admin Master Data**: Approved teacher tries to delete `/mata_pelajaran/m1` or create `/tahun_ajaran/ta1`.
