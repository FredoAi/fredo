# Fixture AC2 negative — an override with no `why:` (#3304)

Expected reading: exit 1, and the refusal text contains the `apps/ui/...` path.
An override without a reason is NO override (REQ-2).

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

N/A
**Design override:** apps/ui/src/applications/settings-app/components/SettingsSurface.tsx

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC2 | fixture row only | n/a | n/a |
